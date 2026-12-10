/**
 * server/routes.ts — Índice de rutas
 * ─────────────────────────────────────────────────────────────────────────────
 * Solo orquestación: configura middlewares globales y monta los módulos.
 * La lógica de cada dominio vive en server/routes/<módulo>.ts
 */

import type { Express } from "express";
import { createServer, type Server } from "http";
import {
  rateLimits,
  sanitizeInput,
  secureCors,
  integrityCheck,
} from "./security-middleware";

// ── Módulos de dominio ────────────────────────────────────────────────────────
import { registerAuthRoutes }         from "./routes/auth";
import { registerUserRoutes }         from "./routes/users";
import { registerAdminRoutes }        from "./routes/admin";
import { registerChargesRoutes }      from "./routes/charges";
import { registerPaymentRoutes }      from "./routes/payments";
import { registerSystemRoutes }       from "./routes/system";
import { registerNotificationRoutes } from "./routes/notifications";
import { registerGuardianRoutes }     from "./routes/guardian";
import { registerConciliacionRoutes } from "./routes/conciliacion";
import { registerFiscalRoutes }       from "./routes/fiscal";
import { registerMiscRoutes }         from "./routes/misc";
import { registerAssistantRoutes }    from "./routes/assistant";
import { registerReportesFinancieroRoutes }  from "./routes/reportes-financiero";
import { registerReportesEstudiantesRoutes }  from "./routes/reportes-estudiantes";
import { registerReportesCobranzaRoutes }     from "./routes/reportes-cobranza";
import { registerReportesAdmisionesRoutes }   from "./routes/reportes-admisiones";
import { registerReportesConsejoRoutes }      from "./routes/reportes-consejo";
import { registerReportesContableRoutes }          from "./routes/reportes-contable";
import { registerReportesAntiguedadSaldosRoutes } from "./routes/reportes-antiguedad-saldos";
import { registerReportesRiesgoRoutes }           from "./routes/reportes-riesgo";
import { registerAccionesRoutes }                from "./routes/acciones";
import { registerReceivablesRoutes }             from "./routes/receivables";
import { registerStripeWebhookRoute, registerCampusPaymentRoutes } from "./routes/campus-payment";
import { registerAuditLogRoutes } from "./routes/audit-log";
import { authenticateToken } from "./routes/shared";
import { pool } from "./db";
import { registerEmailWebhookRuntime } from "./lib/email/webhook-runtime";

import { financialRequestValidation } from "./lib/financial-request-validation";
import { registerBootstrapRoute } from "./routes/bootstrap";
import { registerSsoRoutes } from "./routes/sso";
import { registerBridgeNotifyRoute, registerBridgeStatusRoute } from "./routes/bridge-notify";
import { registerStaffCandidateRoutes } from "./routes/staff-candidates";

export async function registerRoutes(app: Express): Promise<Server> {
  // ── Trust proxy (Replit reverse proxy) ──────────────────────────────────────
  app.set("trust proxy", 1);

  // ── Stripe webhook — ANTES de sanitizeInput ──────────────────────────────────
  // El body crudo (Buffer) ya está preservado gracias al express.raw() registrado
  // en server/index.ts antes de express.json(). Registramos la ruta aquí, antes de
  // sanitizeInput, para que el middleware de sanitización no transforme el Buffer en
  // un objeto ordinario (sanitizeInput recorre typeof body === 'object').
  registerStripeWebhookRoute(app);
  registerEmailWebhookRuntime(app,pool);
  // Aviso del Dashboard (token OIDC de Google, apagado por defecto): también antes de sanitizeInput; no usa sesión de usuario.
  registerBridgeNotifyRoute(app);

  // ── Middlewares de seguridad globales ────────────────────────────────────────
  app.use(secureCors);
  app.use(sanitizeInput);
  app.use(financialRequestValidation);
  app.use(integrityCheck);
  registerBootstrapRoute(app, pool);

  // ── Rate limiting por sensibilidad de endpoint ───────────────────────────────
  //
  // • /api/auth/login, /api/auth/guardian-login, /api/auth/magic/*
  //   → públicos, sin JWT previo, objetivo real de fuerza bruta.
  //   → rateLimits.auth: 10 req / 15 min (estricto).
  //
  // • /api/admin, /api/super-admin
  //   → validar JWT ANTES de contabilizar. Así un token vencido no puede
  //     consumir el presupuesto de una sesión administrativa válida.
  //   → rateLimits.apiAuth conserva 300 req / 5 min por usuario autenticado.
  //
  // • /api/security → conserva rateLimits.api (50 req / 5 min).
  app.use("/api/auth/login",          rateLimits.auth);    // 10/15min — endpoint público
  app.use("/api/auth/guardian-login", rateLimits.auth);    // 10/15min — endpoint público
  app.use("/api/auth/magic",          rateLimits.auth);    // 10/15min — endpoint público
  app.use("/api/auth/sso/exchange",   rateLimits.auth);    // 10/15min — canje de la aserción (la elegibilidad es de servidor a servidor)
  app.use("/api/admin",               authenticateToken, rateLimits.apiAuth); // 300/5min — JWT primero
  app.use("/api/super-admin",         authenticateToken, rateLimits.apiAuth); // 300/5min — JWT primero
  app.use("/api/security",            rateLimits.api);     // 50/5min
  // Endpoint de pago del portal de padres — mayor riesgo económico del portal.
  // Limiter específico para /api/guardian/pagar (no el prefijo completo) para no
  // afectar GET /api/guardian/dashboard ni GET/PUT /api/guardian/profile que
  // tienen patrones de uso de lectura frecuente (incompatibles con 20 req/hora).
  app.use("/api/guardian/pagar",      rateLimits.payment); // 20/60min — limiter preexistente

  // ── Montar módulos de dominio (en orden lógico de dependencia) ────────────────
  registerAuthRoutes(app);
  registerSsoRoutes(app);
  registerBridgeStatusRoute(app); // después de app.use("/api/admin", authenticateToken, …)
  registerStaffCandidateRoutes(app);
  registerUserRoutes(app);
  registerAdminRoutes(app);
  registerChargesRoutes(app);
  registerPaymentRoutes(app);
  registerSystemRoutes(app);
  registerNotificationRoutes(app);
  registerGuardianRoutes(app);
  registerConciliacionRoutes(app);
  registerFiscalRoutes(app);
  registerMiscRoutes(app);
  registerAssistantRoutes(app);
  registerReportesFinancieroRoutes(app);
  registerReportesEstudiantesRoutes(app);
  registerReportesCobranzaRoutes(app);
  registerReportesAdmisionesRoutes(app);
  registerReportesConsejoRoutes(app);
  registerReportesContableRoutes(app);
  registerReportesAntiguedadSaldosRoutes(app);
  registerReportesRiesgoRoutes(app);
  registerAccionesRoutes(app);
  registerReceivablesRoutes(app);
  registerAuditLogRoutes(app);
  registerCampusPaymentRoutes(app);

  // ── Servidor HTTP (devuelto a server/index.ts para WebSocket) ─────────────────
  const httpServer = createServer(app);
  return httpServer;
}
