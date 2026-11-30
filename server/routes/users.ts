import type { Express } from "express";
import { isValidEmail, isValidStaffPassword, STAFF_PASSWORD_MESSAGE } from "../lib/password-policy";
import { isValidRfc } from "../lib/config-input";
import { authorizeUserCreation, authorizeUserMutation, userInSessionScope, userUpdateData } from "../lib/user-authorization";
import crypto from "node:crypto";
import bcrypt from "bcrypt";
import { z } from "zod/v4";
import { db, pool } from "../db";
import { eq, and } from "drizzle-orm";
import { users, institutional_info, institutional_credentials, guardians } from "@shared/schema";
import { insertUserSchema, insertGuardianSchema, insertInstitutionalInfoSchema } from "@shared/schema";
import { canEditUser,MODULES, ACTIONS, UserRole } from "@shared/permissions";
import { storage } from "../storage";
import { wsManager } from "../websocket-manager";
import { authenticateToken, authenticateGuardian, requireSuperAdmin, serializeUser, esmRequire, hasPermissionForUser } from "./shared";
import { enqueueAuditLog, type AuditLogPayload } from "../audit-retry";
import { changeInitialPassword, BootstrapError, isInitialPasswordSession } from "../lib/bootstrap";

// ── Generador de contraseñas criptográficamente seguro ────────────────────────
// crypto.randomInt(min, max) usa CSPRNG del SO, sin modulo bias.
// Se excluyen caracteres visualmente ambiguos (O/0/I/l/1) para facilitar
// la comunicación entre el admin y el usuario.
const PASSWORD_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#%";
function generateSecurePassword(length = 16): string {
  return Array.from({ length }, () =>
    PASSWORD_CHARS[crypto.randomInt(0, PASSWORD_CHARS.length)]
  ).join("");
}

export function registerUserRoutes(app: Express): void {
  app.get("/api/profile", authenticateToken, async (req, res) => {
    try {
      const userId = (req as any).user?.id;
      const user = await storage.getUser(userId);
      
      if (!user) {
        return res.status(404).json({ message: "User not found" });
      }
      
      // Return user profile without password or 2FA secret; expose only has_twofa flag
      const { password_hash, twofa_secret, twofa_backup_hashes, ...profile } = user;
      res.json({ ...profile, has_twofa: !!twofa_secret });
    } catch (error: any) {
      res.status(500).json({ message: "Error fetching profile" });
    }
  });

  // Update user profile
  app.put("/api/profile", authenticateToken, async (req, res) => {
    try {
      const userId = (req as any).user?.id;
      const { name, email, telefono, foto_url } = req.body;
      
      // Get current user data
      const currentUser = await storage.getUser(userId);
      if (!userInSessionScope((req as any).user, currentUser)) {
        return res.status(404).json({ message: "User not found" });
      }
      
      const updates: any = {};
      if (name !== undefined) updates.name = name;
      if (telefono !== undefined) updates.telefono = telefono;
      if (foto_url !== undefined) updates.foto_url = foto_url;
      
      // Check if email is being changed and if it's already in use
      if (email !== undefined && email !== currentUser.email) {
        const existingUser = await storage.getUserByEmail(email);
        if (existingUser && existingUser.id !== userId) {
          return res.status(400).json({ 
            message: "Este email ya está en uso por otro usuario" 
          });
        }
        updates.email = email;
      }
      
      await storage.updateUserProfile(userId, updates);
      
      // Get updated user data
      const updatedUser = await storage.getUser(userId);
      if (updatedUser) {
        res.json({ message: "Perfil actualizado exitosamente", profile: serializeUser(updatedUser) });
      } else {
        res.status(404).json({ message: "Usuario no encontrado" });
      }
    } catch (error: any) {
      console.error("Error updating profile:", error);
      res.status(500).json({ 
        message: "Error actualizando perfil: " + (error.message || "Error desconocido")
      });
    }
  });

  // Update user password
  app.put("/api/profile/password", authenticateToken, async (req, res) => {
    try {
      const userId = (req as any).user?.id;
      const { currentPassword, newPassword } = req.body;
      
      if (!currentPassword || !newPassword) {
        return res.status(400).json({ message: "Current password and new password are required" });
      }
      
      // Verify current password
      const user = await storage.getUser(userId);
      if (!userInSessionScope((req as any).user, user)) return res.status(404).json({ message: "Usuario no encontrado" });
      if (!user || !await bcrypt.compare(currentPassword, user.password_hash)) {
        return res.status(401).json({ message: "Current password is incorrect" });
      }
      // Capturado por el middleware en esta petición: no releer la bandera
      // después de verificar la temporal (evita una carrera con otro cambio).
      const requiresPasswordChange = isInitialPasswordSession(req);
      if (requiresPasswordChange && (
        typeof newPassword !== "string" || newPassword.length < 12 ||
        newPassword === currentPassword || Buffer.byteLength(newPassword, "utf8") > 72
      )) {
        return res.status(400).json({ message: "Elige una contraseña distinta de la temporal, de al menos 12 caracteres y máximo 72 bytes." });
      }
      // Q-03: también el cambio voluntario cumple la política (antes aceptaba hasta un carácter).
      if (!isValidStaffPassword(newPassword)) {
        return res.status(400).json({ message: STAFF_PASSWORD_MESSAGE });
      }
      
      // Hash new password
      const hashedPassword = await bcrypt.hash(newPassword, 10);
      if (requiresPasswordChange) {
        if (!user.tenant_id || !user.campus_id) return res.status(403).json({ message: "No se pudo verificar la institución del usuario." });
        await changeInitialPassword(pool, { id: userId, tenantId: user.tenant_id, campusId: user.campus_id }, user.password_hash, hashedPassword);
      } else {
        await storage.updateUserPassword(userId, hashedPassword);
      }
      
      res.json({ message: "Password updated successfully" });
    } catch (error: any) {
      if (error instanceof BootstrapError) return res.status(error.status).json({ message: error.message });
      res.status(500).json({ message: "Error updating password" });
    }
  });

  // Get guardian profile
  app.get("/api/guardian/profile", authenticateGuardian, async (req: any, res) => {
    try {
      const guardianId = req.guardian?.id;
      const tenantId = req.guardian?.tenant_id;
      // getGuardianScoped verifica que el guardián pertenece al tenant del JWT
      const guardian = await storage.getGuardianScoped(guardianId, tenantId);
      if (!guardian) {
        return res.status(404).json({ message: "Guardian not found" });
      }
      // Nunca serializar password_hash
      const { password_hash, ...profile } = guardian as any;
      res.json(profile);
    } catch (error: any) {
      res.status(500).json({ message: "Error fetching profile" });
    }
  });

  // Update guardian profile
  app.put("/api/guardian/profile", authenticateGuardian, async (req: any, res) => {
    try {
      const guardianId = req.guardian?.id;
      const tenantId = req.guardian?.tenant_id;

      // Verificar ownership antes de actualizar
      const existing = await storage.getGuardianScoped(guardianId, tenantId);
      if (!existing) {
        return res.status(403).json({ message: "Acceso denegado" });
      }

      const { nombre_completo, email, telefono, foto_url } = req.body;
      const updates: any = {};
      if (nombre_completo !== undefined) {
        if (typeof nombre_completo !== "string" || !nombre_completo.trim() || nombre_completo.length > 255) {
          return res.status(400).json({ message: "El nombre no puede quedar vacío" });
        }
        updates.nombre_completo = nombre_completo.trim();
      }
      // Q-51: el correo es el usuario de acceso del tutor; vacío o sin formato lo dejaría sin poder entrar (antes: 200 o 500).
      if (email !== undefined) {
        if (!isValidEmail(email)) return res.status(400).json({ message: "El correo no tiene un formato válido" });
        const taken = await pool.query(`SELECT 1 FROM guardians WHERE lower(email) = lower($1) AND id <> $2 AND tenant_id = $3 LIMIT 1`, [email, guardianId, tenantId]);
        if (taken.rows.length) return res.status(409).json({ message: "Ese correo ya está registrado por otro tutor" });
        updates.email = email;
      }
      // Q-50: el perfil muestra `celular`; se actualizan ambas columnas (`telefono` es la heredada).
      if (telefono !== undefined) {
        if (typeof telefono !== "string" || telefono.length > 20) {
          return res.status(400).json({ message: "El teléfono debe tener como máximo 20 caracteres" });
        }
        updates.telefono = telefono;
        updates.celular = telefono;
      }
      if (foto_url !== undefined) updates.foto_url = foto_url;
      
      await storage.updateGuardianProfile(guardianId, updates);
      
      const updatedGuardian = await storage.getGuardianScoped(guardianId, tenantId);
      if (updatedGuardian) {
        const { password_hash, ...profile } = updatedGuardian as any;
        res.json({ message: "Profile updated successfully", profile });
      } else {
        res.status(404).json({ message: "Guardian not found" });
      }
    } catch (error: any) {
      res.status(500).json({ message: "Error updating profile" });
    }
  });

  // Update guardian password
  app.put("/api/guardian/profile/password", authenticateGuardian, async (req: any, res) => {
    try {
      const guardianId = req.guardian?.id;
      const tenantId = req.guardian?.tenant_id;
      const { currentPassword, newPassword } = req.body;
      
      if (!currentPassword || !newPassword) {
        return res.status(400).json({ message: "Current password and new password are required" });
      }
      
      // Verificar ownership y luego contraseña actual
      const guardian = await storage.getGuardianScoped(guardianId, tenantId);
      if (!guardian) {
        return res.status(403).json({ message: "Acceso denegado" });
      }
      const fullGuardian = await storage.getGuardian(guardianId);
      if (!fullGuardian?.password_hash || !await bcrypt.compare(currentPassword, fullGuardian.password_hash)) {
        return res.status(401).json({ message: "Current password is incorrect" });
      }
      
      const hashedPassword = await bcrypt.hash(newPassword, 10);
      await storage.updateGuardianProfile(guardianId, { password_hash: hashedPassword } as any);
      
      res.json({ message: "Password updated successfully" });
    } catch (error: any) {
      res.status(500).json({ message: "Error updating password" });
    }
  });

  // Get users for current campus (for campus admin management)
  app.get("/api/users", authenticateToken, async (req, res) => {
    try {
      const user = (req as any).user;

      if (!hasPermissionForUser(user, MODULES.USERS, ACTIONS.READ)) {
        return res.status(403).json({ message: "No tienes permiso para ver usuarios" });
      }

      const campusId = user.campus_id;
      
      if (!campusId) {
        return res.status(400).json({ message: "Campus ID requerido" });
      }
      
      const users = await storage.getUsersByCampus(campusId);
      res.json(users.map(serializeUser));
    } catch (error: any) {
      res.status(500).json({ message: "Error obteniendo usuarios" });
    }
  });

  // Create new user
  app.post("/api/users", authenticateToken, async (req, res) => {
    try {
      const user = (req as any).user;
      const campusId = user.campus_id;
      const denied = authorizeUserCreation(user, req.body);
      if (denied) return res.status(denied.status).json({ message: denied.message });
      
      if (!campusId) {
        return res.status(400).json({ message: "Campus ID requerido" });
      }

      // Validate request body first
      // twofa_secret se excluye intencionalmente — solo se puede configurar
      // a través del flujo seguro de /api/auth/2fa/setup + /confirm
      const { name, email, password_hash, role, telefono, foto_url, is_active, is_super_admin, platform_permissions, custom_permissions } = req.body;
      
      // SEGURIDAD: Verificar permiso de módulo ANTES de evaluar jerarquía
      if (!hasPermissionForUser(user, MODULES.USERS, ACTIONS.CREATE)) {
        return res.status(403).json({ message: "No tienes permiso para crear usuarios" });
      }

      // SEGURIDAD: Verificar que el usuario actual puede crear usuarios con el rol especificado
      if (!canEditUser(user.role as UserRole, role as UserRole)) {
        return res.status(403).json({ 
          message: "No tienes permisos para crear usuarios con este rol",
          detail: `Un ${user.role} no puede crear usuarios con rol ${role}`
        });
      }
      
      // Q-02: correo con forma válida, contraseña con la política del personal y correo no repetido (antes: 500).
      if (!isValidEmail(email)) {
        return res.status(400).json({ message: "El correo no tiene un formato válido" });
      }
      if (!isValidStaffPassword(password_hash)) {
        return res.status(400).json({ message: STAFF_PASSWORD_MESSAGE });
      }
      const duplicated = await pool.query(`SELECT 1 FROM users WHERE lower(email) = lower($1) LIMIT 1`, [email]);
      if (duplicated.rows.length) {
        return res.status(409).json({ message: "Ya existe un usuario con ese correo" });
      }

      // Prepare user data with required fields
      const userData = {
        name,
        email,
        password_hash,
        role,
        campus_id: campusId,
        tenant_id: user.tenant_id,
        telefono: telefono || null,
        foto_url: foto_url || null,
        twofa_secret: null,   // siempre null — se configura via /api/auth/2fa/setup
        is_active: is_active !== undefined ? is_active : true,
        is_super_admin: false,
        platform_permissions: [],
        custom_permissions: custom_permissions || []
      };

      const newUser = await storage.createUser(userData);
      
      // Notify real-time update
      wsManager.notifyUserUpdate(newUser, 'create', {
        campus_id: campusId,
        tenant_id: user.tenant_id,
        created_by: user.id
      });
      
      res.status(201).json(serializeUser(newUser));
    } catch (error: any) {
      console.error('Error creating user:', error);
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Datos de usuario inválidos", errors: error.issues });
      }
      res.status(500).json({ message: "Error interno del servidor" });
    }
  });

  // Update existing user
  app.put("/api/users/:id", authenticateToken, async (req, res) => {
    try {
      const user = (req as any).user;
      const userId = parseInt(req.params.id);
      
      if (isNaN(userId)) {
        return res.status(400).json({ message: "ID de usuario inválido" });
      }

      // Only allow updating users from the same campus
      const existingUser = await storage.getUser(userId);
      const denied = authorizeUserMutation(user, existingUser, req.body, "edit");
      if (denied) return res.status(denied.status).json({ message: denied.message });
      if (!userInSessionScope(user, existingUser)) {
        return res.status(404).json({ message: "Usuario no encontrado" });
      }
      
      // SEGURIDAD: Verificar permiso de módulo ANTES de evaluar jerarquía
      if (user.id !== userId && !hasPermissionForUser(user, MODULES.USERS, ACTIONS.UPDATE)) {
        return res.status(403).json({ message: "No tienes permiso para editar usuarios" });
      }

      // SEGURIDAD: Verificar que el usuario actual puede editar al usuario objetivo
      if (user.id !== userId && !canEditUser(user.role as UserRole, existingUser.role as UserRole)) {
        return res.status(403).json({ 
          message: "No tienes permisos para editar este usuario",
          detail: `Un ${user.role} no puede editar usuarios con rol ${existingUser.role}`
        });
      }

      // Eliminar campos protegidos del cuerpo de actualización.
      // twofa_secret solo se puede modificar via /api/auth/2fa/* (flujo seguro).
      const updateData = userUpdateData(req.body, existingUser);

      const updatedUser = await storage.updateUser(userId, updateData);
      if (!updatedUser) {
        return res.status(404).json({ message: "Usuario no encontrado" });
      }

      // Notify real-time update
      wsManager.notifyUserUpdate(updatedUser, 'update', {
        campus_id: user.campus_id,
        tenant_id: user.tenant_id,
        created_by: user.id
      });

      res.json(serializeUser(updatedUser));
    } catch (error: any) {
      console.error('Error updating user:', error);
      res.status(500).json({ message: "Error interno del servidor" });
    }
  });

  // Delete user
  app.delete("/api/users/:id", authenticateToken, async (req, res) => {
    try {
      const user = (req as any).user;
      const userId = parseInt(req.params.id);
      
      if (isNaN(userId)) {
        return res.status(400).json({ message: "ID de usuario inválido" });
      }

      // Only allow deleting users from the same campus
      const existingUser = await storage.getUser(userId);
      const denied = authorizeUserMutation(user, existingUser, req.body, "delete");
      if (denied) return res.status(denied.status).json({ message: denied.message });
      if (!userInSessionScope(user, existingUser)) {
        return res.status(404).json({ message: "Usuario no encontrado" });
      }

      // Prevent deleting yourself
      if (userId === user.id) {
        return res.status(400).json({ message: "No puedes eliminar tu propia cuenta" });
      }
      
      // SEGURIDAD: Verificar que el usuario actual puede eliminar al usuario objetivo
      if (!canEditUser(user.role as UserRole, existingUser.role as UserRole)) {
        return res.status(403).json({ 
          message: "No tienes permisos para eliminar este usuario",
          detail: `Un ${user.role} no puede eliminar usuarios con rol ${existingUser.role}`
        });
      }

      const deleted = await storage.deleteUser(userId);
      if (!deleted) {
        return res.status(404).json({ message: "Usuario no encontrado" });
      }

      // Auditoría: fire-and-forget fuera de transacción (ADR-001)
      const auditPayload1: AuditLogPayload = {
        tenant_id:   user.tenant_id,
        user_id:     user.id ?? null,
        action:      "user_deleted",
        entity_type: "user",
        entity_id:   userId,
        metadata: {
          deleted_user_id:    userId,
          deleted_user_role:  existingUser.role,
          deleted_user_email: existingUser.email,
          actor_role:         user.role,
          endpoint:           "DELETE /api/users/:id",
        },
      };
      pool.query(
        `INSERT INTO audit_log (tenant_id, user_id, action, entity_type, entity_id, metadata)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [auditPayload1.tenant_id, auditPayload1.user_id, auditPayload1.action,
         auditPayload1.entity_type, auditPayload1.entity_id, JSON.stringify(auditPayload1.metadata)]
      ).catch((err) => enqueueAuditLog(auditPayload1, err));

      // Notify real-time update
      wsManager.notifyUserUpdate({ id: userId }, 'delete', {
        campus_id: user.campus_id,
        tenant_id: user.tenant_id,
        created_by: user.id
      });

      res.json({ message: "Usuario eliminado exitosamente" });
    } catch (error: any) {
      console.error('Error deleting user:', error);
      res.status(500).json({ message: "Error interno del servidor" });
    }
  });

  // /api/admin/users/:id DELETE — alias usado por usuarios-unificado.tsx
  app.delete("/api/admin/users/:id", authenticateToken, async (req, res) => {
    try {
      const user = (req as any).user;
      const userId = parseInt(req.params.id);
      if (isNaN(userId)) return res.status(400).json({ message: "ID inválido" });
      const existingUser = await storage.getUser(userId);
      if (!existingUser) return res.status(404).json({ message: "Usuario no encontrado" });
      const denied = authorizeUserMutation(user, existingUser, req.body || {}, "delete");
      if (denied) return res.status(denied.status).json({ message: denied.message });
      if (userId === user.id) return res.status(400).json({ message: "No puedes eliminar tu propia cuenta" });
      // SEGURIDAD: Verificar permiso de módulo ANTES de evaluar jerarquía
      if (!hasPermissionForUser(user, MODULES.USERS, ACTIONS.DELETE)) {
        return res.status(403).json({ message: "No tienes permiso para eliminar usuarios" });
      }
      // SEGURIDAD: misma guardia de jerarquía que /api/users/:id (línea 329).
      // Sin este check cualquier usuario autenticado podía borrar a uno de mayor rango.
      if (!canEditUser(user.role as UserRole, existingUser.role as UserRole)) {
        return res.status(403).json({
          message: "No tienes permisos para eliminar este usuario",
          detail: `Un ${user.role} no puede eliminar usuarios con rol ${existingUser.role}`
        });
      }
      const deleted = await storage.deleteUser(userId);
      if (!deleted) return res.status(404).json({ message: "Usuario no encontrado" });

      // Auditoría: fire-and-forget fuera de transacción (ADR-001)
      const auditPayload2: AuditLogPayload = {
        tenant_id:   user.tenant_id,
        user_id:     user.id ?? null,
        action:      "user_deleted",
        entity_type: "user",
        entity_id:   userId,
        metadata: {
          deleted_user_id:    userId,
          deleted_user_role:  existingUser.role,
          deleted_user_email: existingUser.email,
          actor_role:         user.role,
          endpoint:           "DELETE /api/admin/users/:id",
        },
      };
      pool.query(
        `INSERT INTO audit_log (tenant_id, user_id, action, entity_type, entity_id, metadata)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [auditPayload2.tenant_id, auditPayload2.user_id, auditPayload2.action,
         auditPayload2.entity_type, auditPayload2.entity_id, JSON.stringify(auditPayload2.metadata)]
      ).catch((err) => enqueueAuditLog(auditPayload2, err));

      res.json({ message: "Usuario eliminado exitosamente" });
    } catch (error: any) { res.status(500).json({ message: "Error interno del servidor" }); }
  });

  // ── POST /api/admin/users/:id/reset-password ──────────────────────────────
  // El servidor genera la contraseña con CSPRNG y persiste el hash (bcrypt).
  // El texto plano se devuelve UNA SOLA VEZ en la respuesta para que el admin
  // lo comunique al usuario; nunca se almacena ni se registra en audit_log.
  //
  // Guards: mismo orden que PUT /api/users/:id —
  //   1. hasPermission(MODULES.USERS, ACTIONS.UPDATE) — módulo primero
  //   2. canEditUser(actor.role, target.role)          — jerarquía después
  app.post("/api/admin/users/:id/reset-password", authenticateToken, async (req, res) => {
    try {
      const actor    = (req as any).user;
      const targetId = parseInt(req.params.id);

      if (isNaN(targetId)) {
        return res.status(400).json({ message: "ID de usuario inválido" });
      }

      // Solo usuarios del mismo campus
      const targetUser = await storage.getUser(targetId);
      const denied = authorizeUserMutation(actor, targetUser, req.body || {}, "password");
      if (denied) return res.status(denied.status).json({ message: denied.message });
      if (!userInSessionScope(actor, targetUser)) {
        return res.status(404).json({ message: "Usuario no encontrado" });
      }

      // No auto-reset por esta ruta (usar /api/profile/password)
      if (targetId === actor.id) {
        return res.status(400).json({ message: "Usa /api/profile/password para cambiar tu propia contraseña" });
      }

      // SEGURIDAD: Permiso de módulo ANTES de jerarquía
      if (!hasPermissionForUser(actor, MODULES.USERS, ACTIONS.UPDATE)) {
        return res.status(403).json({ message: "No tienes permiso para editar usuarios" });
      }

      // SEGURIDAD: Jerarquía — no se puede resetear a alguien de igual o mayor nivel
      if (!canEditUser(actor.role as UserRole, targetUser.role as UserRole)) {
        return res.status(403).json({
          message: "No tienes permisos para resetear la contraseña de este usuario",
          detail:  `Un ${actor.role} no puede editar usuarios con rol ${targetUser.role}`,
        });
      }

      // Generar contraseña segura en el servidor — nunca en el cliente
      const newPassword    = generateSecurePassword();
      const hashedPassword = await bcrypt.hash(newPassword, 10);

      // Persistir el nuevo hash via storage (actualiza también updated_at)
      await storage.updateUserPassword(targetId, hashedPassword);

      // Auditoría: fire-and-forget fuera de transacción (ADR-001)
      // IMPORTANTE: la contraseña en texto plano NUNCA se incluye en audit_log
      const auditPayload: AuditLogPayload = {
        tenant_id:   actor.tenant_id,
        user_id:     actor.id ?? null,
        action:      "password_reset",
        entity_type: "user",
        entity_id:   targetId,
        metadata: {
          target_user_id:    targetId,
          target_user_email: targetUser.email,
          target_user_role:  targetUser.role,
          actor_id:          actor.id,
          actor_role:        actor.role,
          endpoint:          "POST /api/admin/users/:id/reset-password",
        },
      };
      pool.query(
        `INSERT INTO audit_log (tenant_id, user_id, action, entity_type, entity_id, metadata)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [auditPayload.tenant_id, auditPayload.user_id, auditPayload.action,
         auditPayload.entity_type, auditPayload.entity_id, JSON.stringify(auditPayload.metadata)]
      ).catch((err) => enqueueAuditLog(auditPayload, err));

      // Devolver texto plano UNA SOLA VEZ — nunca más recuperable después de esta respuesta
      res.json({
        password:        newPassword,
        email:           targetUser.email,
        nombre_completo: targetUser.name,
        role:            targetUser.role,
      });
    } catch (error: any) {
      console.error("Error resetting password:", error);
      res.status(500).json({ message: "Error interno del servidor" });
    }
  });


  // Get institutional information
  app.get("/api/institutional-info", authenticateToken, async (req, res) => {
    try {
      const user = (req as any).user;
      const settings = await storage.getInstitutionalSettings(user.campus_id);
      
      res.json(settings || {});
    } catch (error) {
      console.error('Error fetching institutional info:', error);
      res.status(500).json({ message: "Error interno del servidor" });
    }
  });

  // Save institutional information
  app.post("/api/institutional-info", authenticateToken, async (req, res) => {
    try {
      const user = (req as any).user;

      // ── Guard de rol ──────────────────────────────────────────────────────
      // Solo administrador_campus y superior pueden modificar RFC, nombre legal
      // y datos fiscales del plantel. SETTINGS.CONFIGURE ya está asignado a
      // administrador_campus (scope campus), administrador_general y super_admin.
      if (!hasPermissionForUser(user, MODULES.SETTINGS, ACTIONS.CONFIGURE)) {
        return res.status(403).json({ message: "Sin permisos para modificar la información institucional" });
      }

      const {
        rfc,
        direccion_fiscal,
        ciudad,
        codigo_postal,
        telefono_principal,
        email_institucional,
        sitio_web,
        nombre_legal,
        logo_url
      } = req.body;

      // Q-26: RFC y correo con formato válido cuando vienen (antes se guardaba "123" o un correo sin formato).
      if (rfc !== undefined && rfc !== null && String(rfc).trim() !== "" && !isValidRfc(rfc)) {
        return res.status(400).json({ message: "El RFC no tiene un formato válido" });
      }
      if (email_institucional !== undefined && email_institucional !== null && String(email_institucional).trim() !== "" && !isValidEmail(email_institucional)) {
        return res.status(400).json({ message: "El correo institucional no tiene un formato válido" });
      }

      // Get user data to ensure we have tenant_id and campus_id
      const userData = await storage.getUserById(user.id);
      if (!userData || !userData.campus_id || !userData.tenant_id) {
        return res.status(404).json({ message: "Usuario no encontrado o datos incompletos" });
      }

      const institutionalData = {
        campus_id: userData.campus_id,
        tenant_id: userData.tenant_id,
        rfc,
        direccion_fiscal,
        ciudad,
        codigo_postal,
        telefono_principal,
        email_institucional,
        sitio_web,
        nombre_legal,
        logo_url
      };

      const savedSettings = await storage.saveInstitutionalSettings(institutionalData);
      
      res.json({ 
        message: "Información institucional guardada correctamente",
        data: savedSettings
      });
    } catch (error) {
      console.error('Error saving institutional info:', error);
      res.status(500).json({ message: "Error interno del servidor" });
    }
  });
}
