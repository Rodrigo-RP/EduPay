/**
 * Frescura de los datos del Dashboard en EduPay: cuándo fue la última sincronización exitosa y si la última corrida
 * quedó abortada por los límites de seguridad. Se deduce de la bitácora (`audit_log`): no requiere tablas nuevas.
 */
import { blockStaleMinutes, staleMinutes } from "./config";

export const SYNC_OK_ACTION = "firebase_bridge.sync";
export const SYNC_ABORTED_ACTION = "firebase_bridge.sync_aborted";

interface Queryable { query(text: string, values?: unknown[]): Promise<{ rows: any[] }> }

export type SyncFreshnessState = "al_dia" | "desactualizado" | "abortado" | "sin_datos";

export interface SyncFreshness {
  estado: SyncFreshnessState;
  ultimaSincronizacion: string | null;
  ultimoAborto: string | null;
  minutosDesdeUltima: number | null;
  /** Minutos a partir de los cuales se marca como desactualizado. */
  umbralMinutos: number;
}

export async function getSyncFreshness(db: Queryable, tenantId: number, env: NodeJS.ProcessEnv = process.env): Promise<SyncFreshness> {
  const rows = (await db.query(
    `SELECT action, max(created_at) AS at, extract(epoch FROM (now() - max(created_at))) / 60 AS minutos
       FROM audit_log
      WHERE tenant_id = $1 AND action IN ($2, $3)
      GROUP BY action`,
    [tenantId, SYNC_OK_ACTION, SYNC_ABORTED_ACTION],
  )).rows;
  const ok = rows.find((r) => r.action === SYNC_OK_ACTION);
  const aborted = rows.find((r) => r.action === SYNC_ABORTED_ACTION);
  const umbralMinutos = staleMinutes(env);
  const lastOk = ok ? new Date(ok.at) : null;
  const lastAbort = aborted ? new Date(aborted.at) : null;
  const minutos = ok ? Math.max(0, Math.round(Number(ok.minutos))) : null;

  let estado: SyncFreshnessState;
  if (!lastOk && !lastAbort) estado = "sin_datos";
  else if (lastAbort && (!lastOk || lastAbort > lastOk)) estado = "abortado";
  else if (minutos !== null && minutos > umbralMinutos) estado = "desactualizado";
  else estado = "al_dia";

  return {
    estado,
    ultimaSincronizacion: lastOk ? lastOk.toISOString() : null,
    ultimoAborto: lastAbort ? lastAbort.toISOString() : null,
    minutosDesdeUltima: minutos,
    umbralMinutos,
  };
}

/**
 * Para la generación de cargos: solo bloquea si `SYNC_BLOCK_STALE_MINUTES` está definido. Con el valor definido se
 * bloquea cuando la última corrida fue abortada, no hay ninguna registrada o la última exitosa es más antigua que el umbral.
 */
export async function syncBlockReason(db: Queryable, tenantId: number, env: NodeJS.ProcessEnv = process.env): Promise<string | null> {
  const limit = blockStaleMinutes(env);
  if (limit === null) return null;
  const f = await getSyncFreshness(db, tenantId, env);
  if (f.estado === "abortado") return "La última sincronización con el Dashboard fue abortada por los límites de seguridad; revisa los cambios antes de generar cargos.";
  if (f.estado === "sin_datos") return "Todavía no hay una sincronización registrada con el Dashboard; no se pueden generar cargos con datos sin confirmar.";
  if ((f.minutosDesdeUltima ?? Infinity) > limit) return `Los datos del Dashboard no se han sincronizado en más de ${limit} minutos; no se generan cargos hasta que se actualicen.`;
  return null;
}
