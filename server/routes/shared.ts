/**
 * server/routes/shared.ts
 * Middleware, helpers y constantes compartidas por todos los módulos de rutas.
 * Importar desde aquí — nunca duplicar en módulos individuales.
 */

import jwt from "jsonwebtoken";
import { guardianSessionExpired } from "../lib/guardian-session-limits";
import multer from "multer";
import { createRequire } from "module";
import { storage } from "../storage";
import { pool } from "../db";
import { hasPermission } from "@shared/permissions";
export { isSessionInvalidated, passwordVersion } from "../lib/session-version";
import { isSessionInvalidated } from "../lib/session-version";
import { BOOTSTRAP_PASSWORD_PENDING_SQL } from "../lib/bootstrap";
import { staffAccessDenial } from "../lib/staff-session";

// ── createRequire para paquetes CJS en módulo ESM ────────────────────────────
// "type":"module" en package.json rompe require(); usar esmRequire en su lugar.
export const esmRequire = createRequire(import.meta.url);

export function resolveJwtSecret(env: NodeJS.ProcessEnv = process.env): string {
  const secret = env.JWT_SECRET || env.SESSION_SECRET;
  if (!secret) {
    throw new Error("JWT_SECRET o SESSION_SECRET debe estar configurado.");
  }
  return secret;
}

export const JWT_SECRET = resolveJwtSecret();

// ── Multer (upload de archivos) ───────────────────────────────────────────────

/**
 * uploadBinary — acepta cualquier tipo de archivo (PDF, XML, binario).
 * Usar para endpoints que reciben estados de cuenta bancarios.
 */
export const uploadBinary = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB
});

export const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB
  fileFilter: (req, file, cb) => {
    if (req.path === "/api/profile/photo") {
      const allowed = ["image/jpeg", "image/jpg", "image/png", "image/gif", "image/webp"];
      if (allowed.includes(file.mimetype)) {
        cb(null, true);
      } else {
        cb(Object.assign(new Error("Solo imágenes (JPEG, PNG, GIF, WebP)"), { status: 400 }));
      }
    } else {
      const allowed = [
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "application/vnd.ms-excel",
        "text/csv",
      ];
      if (allowed.includes(file.mimetype)) {
        cb(null, true);
      } else {
        cb(Object.assign(new Error("Solo archivos Excel (.xlsx, .xls) o CSV (.csv)"), { status: 400 }));
      }
    }
  },
});

// ── Mensaje canónico de sesión invalidada (#138) ──────────────────────────────
export const MSG_SESSION_INVALIDATED =
  "Tu sesión ya no es válida, tu contraseña cambió. Inicia sesión de nuevo.";

// Se exige igualdad exacta de password_version, también dentro del mismo segundo.

// ── Helper: cargar custom_permissions + password_changed_at en una sola query ─
// ADR-003: fuente de verdad en DB (no JWT). La consulta ya existía para
// custom_permissions (#138 extiende el SELECT para no agregar un round-trip).
interface UserAuthData {
  customPermissions: string[];
  passwordChangedAt: Date | null;
  active: boolean;
  requiresPasswordChange: boolean;
}
export async function loadUserAuthData(
  userId: number | undefined,
): Promise<UserAuthData> {
  if (!userId) return { customPermissions: [], passwordChangedAt: null, active: false, requiresPasswordChange: false };
  try {
    const row = await pool.query(
      `SELECT u.custom_permissions, u.password_changed_at, u.is_active,
              ${BOOTSTRAP_PASSWORD_PENDING_SQL} AS requires_password_change
         FROM users u LEFT JOIN campuses c ON c.id = u.campus_id AND c.tenant_id = u.tenant_id
        WHERE u.id = $1 LIMIT 1`,
      [userId],
    );
    const r = row.rows[0] as any;
    return {
      customPermissions: Array.isArray(r?.custom_permissions) ? r.custom_permissions : [],
      passwordChangedAt: r?.password_changed_at ? new Date(r.password_changed_at) : null,
      // Usuario inexistente o desactivado: la sesión deja de valer de inmediato.
      active: !!r && r.is_active !== false,
      requiresPasswordChange: r?.requires_password_change === true,
    };
  } catch {
    throw new Error("No se pudo validar la versión de sesión");
  }
}

// ── Helper: cargar password_changed_at de guardian ───────────────────────────
// authenticateGuardian no tenía consulta DB previa; esta es la única query
// que se agrega (#138). PK lookup de una sola columna — impacto mínimo.
export async function loadGuardianPasswordChangedAt(
  guardianId: number | undefined,
): Promise<Date | null> {
  if (!guardianId) return null;
  try {
    const row = await pool.query(
      `SELECT password_changed_at FROM guardians WHERE id = $1 LIMIT 1`,
      [guardianId],
    );
    const raw = (row.rows[0] as any)?.password_changed_at;
    return raw ? new Date(raw) : null;
  } catch {
    throw new Error("No se pudo validar la versión de sesión");
  }
}

// ── Middleware: autenticación de usuarios (admin/staff) ──────────────────────
export const authenticateToken = async (req: any, res: any, next: any) => {
  // Los prefijos /api/admin y /api/super-admin se autentican antes de su
  // rate-limiter. Las rutas internas conservan este middleware por defensa en
  // profundidad; evitar verificar y consultar la DB dos veces en esa cadena.
  if (req.user) return next();

  const authHeader = req.headers["authorization"];
  const token = authHeader && authHeader.split(" ")[1];
  if (!token) return res.status(401).json({ message: "Token requerido" });
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as any;
    // Un token de tutor nunca autentica rutas del personal, aunque su id coincida con un usuario.
    if (decoded.type === "guardian") {
      return res.status(403).json({
        message: "Acceso no permitido para esta sesión",
        code: "TOKEN_TYPE_INVALID",
      });
    }
    // Una sola query obtiene custom_permissions Y password_changed_at (ADR-003 + #138).
    const { customPermissions, passwordChangedAt, active, requiresPasswordChange } = await loadUserAuthData(decoded.id);
    if (!active || isSessionInvalidated(decoded.password_version, passwordChangedAt)) {
      return res.status(401).json({
        message: MSG_SESSION_INVALIDATED,
        code:    "SESSION_INVALIDATED",
      });
    }
    const ownAuthRead = req.method === "GET" && req.originalUrl.split("?")[0] === "/api/auth/user";
    if (requiresPasswordChange && !ownAuthRead && !(req.method === "PUT" && req.originalUrl.split("?")[0] === "/api/profile/password")) {
      return res.status(403).json({ message: "Cambia tu contraseña temporal antes de continuar.", code: "PASSWORD_CHANGE_REQUIRED" });
    }
    const denial = staffAccessDenial(decoded, req.method, req.originalUrl);
    if (denial) return res.status(denial.code === "SESSION_EXPIRED" ? 401 : 403).json(denial);
    req.user = { ...decoded, custom_permissions: customPermissions, requires_password_change: requiresPasswordChange, requires_twofa_setup: decoded.twofa_verified !== true };
    req.tenantId = decoded.tenant_id ?? null;
    next();
  } catch {
    return res.status(403).json({ message: "Token inválido" });
  }
};

// ── Middleware: autenticación de tutores (guardian JWT) ──────────────────────
// Agrega un PK-lookup ligero para verificar password_changed_at (#138).
// No existía ninguna consulta DB en este middleware antes de #138.
export const authenticateGuardian = async (req: any, res: any, next: any) => {
  const authHeader = req.headers["authorization"];
  const token = authHeader && authHeader.split(" ")[1];
  if (!token) return res.sendStatus(401);
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as any;
    if (decoded.type !== "guardian") return res.sendStatus(403);
    if (guardianSessionExpired(decoded)) return res.status(401).json({ message: "Tu sesión terminó. Solicita una nueva liga de acceso." });
    const passwordChangedAt = await loadGuardianPasswordChangedAt(decoded.id);
    if (isSessionInvalidated(decoded.password_version, passwordChangedAt)) {
      return res.status(401).json({
        message: MSG_SESSION_INVALIDATED,
        code:    "SESSION_INVALIDATED",
      });
    }
    req.guardian = decoded;
    next();
  } catch {
    return res.sendStatus(403);
  }
};

// ── Middleware: autenticación unificada ──────────────────────────────────────
export const requireAuth = async (req: any, res: any, next: any) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({
      error:   "Acceso denegado",
      message: "Token de autenticación requerido",
    });
  }
  const token = authHeader.split(" ")[1];
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as any;
    // Misma fuente de verdad que authenticateToken (ADR-003 + #138).
    const { customPermissions, passwordChangedAt, active, requiresPasswordChange } = await loadUserAuthData(decoded.id);
    if (!active || isSessionInvalidated(decoded.password_version, passwordChangedAt)) {
      return res.status(401).json({
        error:   "Sesión inválida",
        message: MSG_SESSION_INVALIDATED,
        code:    "SESSION_INVALIDATED",
      });
    }
    if (requiresPasswordChange) {
      return res.status(403).json({ message: "Cambia tu contraseña temporal antes de continuar.", code: "PASSWORD_CHANGE_REQUIRED" });
    }
    const denial = staffAccessDenial(decoded, req.method, req.originalUrl);
    if (denial) return res.status(denial.code === "SESSION_EXPIRED" ? 401 : 403).json(denial);
    req.user = { ...decoded, custom_permissions: customPermissions };
    req.tenantId = decoded.tenant_id ?? null;
    next();
  } catch {
    return res.status(403).json({
      error:   "Token inválido",
      message: "Credenciales de acceso no válidas",
    });
  }
};

// ── Middleware: Super Admin ───────────────────────────────────────────────────
// requireSuperAdmin ya carga el usuario completo vía storage.getUser() —
// password_changed_at llega en ese objeto sin round-trip adicional (#138).
export const requireSuperAdmin = async (req: any, res: any, next: any) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({ message: "Token requerido" });
    }
    const token = authHeader.replace("Bearer ", "");
    const decoded = jwt.verify(token, JWT_SECRET) as any;
    if (!decoded?.id) return res.status(401).json({ message: "Token inválido" });
    const user = await storage.getUser(decoded.id);
    if (!user) return res.status(401).json({ message: "Usuario no encontrado" });
    if (user.is_active === false || isSessionInvalidated(decoded.password_version, (user as any).password_changed_at ?? null)) {
      return res.status(401).json({
        message: MSG_SESSION_INVALIDATED,
        code:    "SESSION_INVALIDATED",
      });
    }
    const denial = staffAccessDenial(decoded, req.method, req.originalUrl);
    if (denial) return res.status(denial.code === "SESSION_EXPIRED" ? 401 : 403).json(denial);
    if (!user.is_super_admin) {
      return res.status(403).json({ message: "Acceso denegado - Super Admin requerido" });
    }
    req.user = user;
    next();
  } catch (error: any) {
    console.error("Error en middleware requireSuperAdmin:", error);
    if (error.name === "JsonWebTokenError")
      return res.status(401).json({ message: "Token JWT inválido" });
    if (error.name === "TokenExpiredError")
      return res.status(401).json({ message: "Token expirado" });
    res.status(401).json({ message: "Error de autenticación" });
  }
};

// ── Helper: serialización segura de usuario ──────────────────────────────────
// Nunca exponer password_hash ni twofa_secret en respuestas de API.
export function serializeUser(user: any): any {
  const { password_hash, twofa_secret, twofa_backup_hashes, ...safe } = user ?? {};
  return { ...safe, has_twofa: !!twofa_secret };
}

// ── Helper: verificación campus/tenant ───────────────────────────────────────
// Retorna false y envía 403 si el campus no pertenece al tenant.
// Super admin (sin tenant_id en JWT) tiene acceso irrestricto.
export async function checkCampusTenant(
  campusId: number,
  tenantId: number | null | undefined,
  res: any,
): Promise<boolean> {
  if (!tenantId) return true;
  const owned = await storage.getCampusScoped(campusId, tenantId);
  if (!owned) {
    res.status(403).json({
      message: "Acceso denegado: campus no pertenece a este tenant",
    });
    return false;
  }
  return true;
}

/**
 * Campus de la URL frente a la sesión (Q-08, Q-45): además de que el campus pertenezca a la escuela del usuario,
 * solo la administración general y el superadmin operan otros campus de la escuela; el resto, únicamente el suyo.
 */
export async function checkCampusAccess(campusId: number, user: any, res: any): Promise<boolean> {
  if (!await checkCampusTenant(campusId, user?.tenant_id, res)) return false;
  const schoolWide = user?.is_super_admin === true || user?.role === "super_admin" || user?.role === "administrador_general";
  if (!schoolWide && Number(user?.campus_id) !== Number(campusId)) {
    res.status(403).json({ message: "Acceso denegado: el campus solicitado no es el de tu sesión" });
    return false;
  }
  return true;
}

// ── hasPermissionForUser ─────────────────────────────────────────────────────
// Decisión 2 ADR-003: extiende hasPermission con custom_permissions por usuario.
//
// Orden de evaluación:
//   1. hasPermission(user.role, module, action, scope) — permisos del rol base.
//      Si retorna true, acceso garantizado (comportamiento preexistente intacto).
//   2. Si el rol no concede acceso, busca "${module}.${action}" en
//      user.custom_permissions (array cargado desde DB por authenticateToken).
//      Permite granularidad individual sin cambiar el rol.
export function hasPermissionForUser(
  user: any,
  module: string,
  action: string,
  scope?: Parameters<typeof hasPermission>[3],
): boolean {
  if (hasPermission(user?.role, module, action, scope)) return true;
  const key = `${module}.${action}`;
  return (
    Array.isArray(user?.custom_permissions) &&
    user.custom_permissions.includes(key)
  );
}

// ── 2FA role guard ────────────────────────────────────────────────────────────
export function require2faRole(req: any, res: any, next: any) {
  const role = req.user?.role;
  const allowed = ["administrador_general", "administrador_campus", "contador_general"];
  if (!allowed.includes(role)) {
    return res.status(403).json({
      message: "Solo administradores y contadores pueden gestionar 2FA",
    });
  }
  next();
}
