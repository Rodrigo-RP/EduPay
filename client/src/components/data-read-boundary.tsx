import { useCallback, useSyncExternalStore, type ReactNode } from "react";
import { useQueryClient, type Query } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";

// Consultas del barrido. Un fallo no equivale a una lista vacía o un saldo cero.
export const degradedReadPrefixes = [
  "/api/admin/dashboard", "/api/scholarships",
  "/api/admin/cargos/resumen", "/api/dashboard/comandos",
  "/api/admin/magic-link/history",
  "/api/caja/movimientos-banco", "/api/caja/estadisticas-conciliacion",
  "/api/fiscal", "/api/fiscal/estadisticas-cfdi", "/api/planes-pago", "/api/receivables", "/api/crm/prospects",
  "/api/caja", "/api/admin/charges", "/api/migration/projects",
  "/api/reportes/admisiones",
];

function isAffected(query: Query): boolean {
  const path = String(query.queryKey[0] ?? "").split("?")[0];
  const matches = degradedReadPrefixes.includes(path)
    || /^\/api\/(?:admin\/dashboard|dashboard\/comandos|planes-pago)\/\d+$/.test(path)
    || /^\/api\/students\/\d+\/estado-cuenta$/.test(path)
    || /^\/api\/admin\/magic-link\/history\/\d+$/.test(path);
  const failedOrRetrying = query.state.status === "error"
    || (query.state.fetchStatus === "fetching"
      && query.state.errorUpdatedAt > 0
      && query.state.errorUpdatedAt >= query.state.dataUpdatedAt);
  return matches && query.isActive() && failedOrRetrying;
}

/** 403 del servidor: el rol no puede ver estos datos; reintentar no cambia nada (BEC-02). */
function isForbidden(query: Query): boolean {
  const message = String((query.state.error as { message?: unknown } | null)?.message ?? "");
  return /^403\b/.test(message) && !message.includes("Token inválido");
}

type ReadState = "ok" | "failed" | "forbidden";

export default function DataReadBoundary({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const cache = client.getQueryCache();
  const subscribe = useCallback((notify: () => void) => cache.subscribe(notify), [cache]);
  const getSnapshot = useCallback((): ReadState => {
    const affected = cache.getAll().filter(isAffected);
    if (affected.length === 0) return "ok";
    return affected.every(isForbidden) ? "forbidden" : "failed";
  }, [cache]);
  const state = useSyncExternalStore(subscribe, getSnapshot, (): ReadState => "ok");
  const failed = state !== "ok";

  return (
    <>
      {state === "forbidden" && (
        <section role="alert" className="rounded-lg border border-red-300 bg-white p-6">
          <h2 className="font-semibold">Tu rol no tiene permiso para ver esta información</h2>
          <p>Pide a un administrador que revise los permisos de tu rol. Volver a intentarlo no cambia el resultado.</p>
        </section>
      )}
      {state === "failed" && (
        <section role="alert" className="rounded-lg border border-red-300 bg-white p-6">
          <h2 className="font-semibold">No se pudieron cargar los datos</h2>
          <p>No es posible mostrar cifras ni resultados mientras exista este error.</p>
          <Button className="mt-3" onClick={() => void client.refetchQueries({ predicate: isAffected })}>
            Reintentar
          </Button>
        </section>
      )}
      {/* Conservar observadores montados permite reintentar sin perder la consulta. */}
      <div data-testid="data-read-content" hidden={failed}>{children}</div>
    </>
  );
}
