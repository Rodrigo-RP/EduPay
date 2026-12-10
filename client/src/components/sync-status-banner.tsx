import { useQuery } from "@tanstack/react-query";
import { AlertTriangle } from "lucide-react";

interface SyncStatus {
  estado: "al_dia" | "desactualizado" | "abortado" | "sin_datos";
  minutosDesdeUltima: number | null;
  umbralMinutos: number;
}

/** Avisa cuando los datos que llegan del Dashboard (alumnos, tutores) no están al día, antes de generar cargos sobre ellos. */
export function SyncStatusBanner() {
  const { data } = useQuery<SyncStatus | null>({
    queryKey: ["/api/admin/sync-status"],
    queryFn: async () => {
      const res = await fetch("/api/admin/sync-status", { headers: { Authorization: `Bearer ${localStorage.getItem("auth_token")}` } });
      return res.ok ? res.json() : null;
    },
    refetchInterval: 60_000,
  });
  if (!data || (data.estado !== "abortado" && data.estado !== "desactualizado")) return null;

  const texto = data.estado === "abortado"
    ? "La última sincronización con el Dashboard se detuvo por los límites de seguridad (demasiados cambios a la vez). Los datos de alumnos y tutores pueden estar desactualizados; pide a un administrador que revise antes de generar cargos."
    : `Los datos del Dashboard no se han sincronizado en ${data.minutosDesdeUltima ?? "más de"} minutos (límite ${data.umbralMinutos}). Los alumnos y tutores pueden estar desactualizados; verifica antes de generar cargos.`;

  return (
    <div role="alert" data-testid="sync-status-banner" className="mb-4 flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{texto}</span>
    </div>
  );
}
