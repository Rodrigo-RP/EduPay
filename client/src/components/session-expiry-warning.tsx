import { useEffect, useState, useSyncExternalStore } from "react";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { endSsoSession, extendSsoSession, getSsoWarningDeadline, subscribeSsoWarning } from "@/lib/sso-session";

const formatCountdown = (totalSeconds: number) =>
  `${Math.floor(totalSeconds / 60)}:${String(totalSeconds % 60).padStart(2, "0")}`;

/**
 * Aviso previo al cierre por inactividad de una sesión iniciada desde el Dashboard.
 * El vigilante (lib/sso-session.ts) decide cuándo mostrarlo (últimos 2 min); aquí solo se dibuja la cuenta regresiva.
 * No se puede cerrar con Escape ni con un clic fuera: o se continúa o se sale.
 */
export default function SessionExpiryWarning() {
  const deadline = useSyncExternalStore(subscribeSsoWarning, getSsoWarningDeadline, () => null);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (deadline === null) { setFailed(false); return; }
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [deadline]);

  const secondsLeft = deadline === null ? 0 : Math.max(0, Math.ceil((deadline - now) / 1000));

  const onContinue = async () => {
    setBusy(true);
    setFailed(false);
    const result = await extendSsoSession();
    setBusy(false);
    if (result === "error") setFailed(true);
  };

  return (
    <AlertDialog open={deadline !== null}>
      <AlertDialogContent data-testid="session-expiry-warning" onEscapeKeyDown={(e) => e.preventDefault()}>
        <AlertDialogHeader>
          <AlertDialogTitle>Tu sesión está por cerrarse</AlertDialogTitle>
          <AlertDialogDescription>
            Por seguridad, la sesión se cierra tras 1 hora sin actividad. Se cerrará en{" "}
            <span role="timer" aria-live="off" className="font-semibold tabular-nums" data-testid="session-expiry-countdown">
              {formatCountdown(secondsLeft)}
            </span>{" "}
            y volverás al Dashboard.
          </AlertDialogDescription>
          {failed && (
            <p role="alert" className="text-sm text-red-600" data-testid="session-expiry-error">
              No se pudo extender la sesión. Revisa tu conexión e inténtalo de nuevo.
            </p>
          )}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <Button variant="outline" onClick={() => void endSsoSession()} disabled={busy} data-testid="session-expiry-exit">
            Salir ahora
          </Button>
          <Button onClick={() => void onContinue()} disabled={busy} data-testid="session-expiry-continue">
            {busy ? "Extendiendo..." : "Continuar en EduPay"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
