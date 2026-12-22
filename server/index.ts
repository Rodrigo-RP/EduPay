import express, { type Request, Response, NextFunction } from "express";
import { Pool } from "pg";
import { validateProductionStartup, ProductionStartupError } from "./lib/production-startup";
import { DATABASE_MARKER_SQL } from "./lib/database-safety";

async function main() {
// Primero guardas, después módulos de aplicación, workers y servidor.
// Los imports dinámicos impiden que un import estático con efectos se adelante.
await validateProductionStartup(process.env, async () => {
  // El tiempo de espera evita que un arranque fallido se quede colgado esperando a la base.
  const reader = new Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 10_000 });
  try {
    const result = await reader.query(DATABASE_MARKER_SQL);
    return result.rows[0]?.environment_marker;
  } finally {
    await reader.end();
  }
});
const [
  { registerRoutes }, { setupVite, serveStatic, log }, { wsManager },
  { initAuditRetryQueue, startAuditRetryWorker },
  { resendWebhookRateLimit, resendWebhookBodyError },
  { requestMetadataLogger }, { apiNotFound },
] = await Promise.all([
  import("./routes"), import("./vite"), import("./websocket-manager"),
  import("./audit-retry"), import("./routes/email-webhooks"),
  import("./lib/request-log"), import("./lib/api-not-found"),
]);

// Global error handling
process.on('unhandledRejection', () => {
  console.error('Unhandled rejection');
  // Don't exit process, just log the error
});

process.on('uncaughtException', () => {
  console.error('Uncaught exception');
  // Exit process for uncaught exceptions
  process.exit(1);
});

const app = express();
app.use(requestMetadataLogger(log));

// Stripe webhook — raw body ANTES de express.json().
// stripe.webhooks.constructEvent necesita el Buffer original para verificar HMAC.
// Si express.json() lo parsea primero, la firma fallaría (cuerpo mutado).
app.use("/api/webhooks/stripe", express.raw({ type: "application/json" }));
app.use("/api/notifications/webhooks/resend", resendWebhookRateLimit(), express.raw({type:()=>true,limit:"64kb",inflate:false}), resendWebhookBodyError);

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: false, limit: '10mb' }));

// Tras cualquier escritura exitosa de la API se publica un aviso genérico de cambio (LISTEN/NOTIFY, sin datos).
{
  const { pool: noticePool } = await import("./db");
  const { dataChangeMiddleware, createCoalescedPublisher } = await import("./lib/realtime-bus");
  app.use("/api", dataChangeMiddleware(createCoalescedPublisher(noticePool)));
}

  // ── Verificar cola migrada antes de iniciar su worker ──────────────────
  await initAuditRetryQueue();
  startAuditRetryWorker();

  const server = await registerRoutes(app);
  app.use("/api", apiNotFound);

  // Initialize WebSocket manager
  wsManager.initialize(server);

  // Aviso de cambios en vivo entre instancias: cada instancia escucha el canal y avisa a sus navegadores conectados.
  const { pool: realtimePool } = await import("./db");
  const { startRealtimeListener } = await import("./lib/realtime-bus");
  startRealtimeListener(realtimePool, (change) => wsManager.broadcastDataChanged(change.tenantId));

  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    // Q-23: los errores de subida de archivos (tamaño, tipo) son del cliente: 4xx y no 500.
    const status = err.status || err.statusCode || (err.name === "MulterError" ? (err.code === "LIMIT_FILE_SIZE" ? 413 : 400) : 500);
    // Un fallo del servidor (incluidos los de la base de datos) no expone su texto al cliente: se registra abajo.
    const message = status >= 500 ? "Error interno del servidor" : (err.message || "Solicitud inválida");

    res.status(status).json({ message });
    // Antes se volvía a lanzar el error después de responder: Express cerraba el socket y la siguiente petición de la
    // misma conexión recibía ECONNRESET. Solo se registra, y únicamente los fallos del servidor.
    if (status >= 500) console.error(err);
  });

  // importantly only setup vite in development and after
  // setting up all the other routes so the catch-all route
  // doesn't interfere with the other routes
  if (app.get("env") === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  // Sirve la API y el cliente. Replit expone el 5000; Cloud Run asigna PORT.
  const configuredPort = Number.parseInt(process.env.PORT ?? "", 10);
  const port = Number.isInteger(configuredPort) && configuredPort > 0 ? configuredPort : 5000;
  server.listen({
    port,
    host: "0.0.0.0",
    // SO_REUSEPORT no existe en Windows (ENOTSUP); en Linux (Cloud Run, CI) se conserva.
    reusePort: process.platform !== "win32",
  }, () => {
    log(`serving on port ${port}`);
    log(`WebSocket server ready for real-time updates`);
  });
}
void main().catch(error => {
  console.error(error instanceof ProductionStartupError ? error.message : "No se pudo iniciar EduPay. Revisa la configuración y el esquema de la base.");
  // Termina de inmediato: una conexión abierta mantendría vivo el proceso y Cloud Run tardaría en declarar el fallo.
  process.exit(1);
});
