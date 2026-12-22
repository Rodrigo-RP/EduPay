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
import { endSsoSession, extendSsoSession, getSsoCapDeadline, getSsoWarningDeadline, subscribeSsoWarning } from "@/lib/sso-session";

/** Con menos de este tiempo el aviso del tope reaparece aunque se haya pulsado "Entendido". */
const CAP_NOTICE_FORCE_SECONDS = 2 * 60;

const formatCountdown = (totalSeconds: number) =>
  `${Math.floor(totalSeconds / 60)}:${String(totalSeconds % 60).padStart(2, "0")}`;

/**
 * Avisos previos al cierre de una sesión iniciada desde el Dashboard. El vigilante (lib/sso-session.ts) decide cuándo
 * mostrarlos; aquí solo se dibujan las cuentas regresivas:
 *  - inactividad (últimos 2 min): diálogo modal; no se cierra con Escape ni con un clic fuera: o se continúa o se sale.
 *  - tope de 8 h del personal (últimos 10 min): aviso no modal que no estorba el trabajo; no se puede extender, solo
 *    avisa para guardar lo pendiente. Se puede ocultar con "Entendido" y reaparece en los últimos 2 minutos.
 */
export default function SessionExpiryWarning() {
  const deadline = useSyncExternalStore(subscribeSsoWarning, getSsoWarningDeadline, () => null);
  const capDeadline = useSyncExternalStore(subscribeSsoWarning, getSsoCapDeadline, () => null);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [capDismissed, setCapDismissed] = useState(false);

  const counting = deadline !== null || capDeadline !== null;
  useEffect(() => {
    if (deadline === null) setFailed(false);
    if (capDeadline === null) setCapDismissed(false);
    if (!counting) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [deadline, capDeadline, counting]);

  const secondsLeft = deadline === null ? 0 : Math.max(0, Math.ceil((deadline - now) / 1000));
  const capSecondsLeft = capDeadline === null ? 0 : Math.max(0, Math.ceil((capDeadline - now) / 1000));
  const showCapNotice = capDeadline !== null && (!capDismissed || capSecondsLeft <= CAP_NOTICE_FORCE_SECONDS);

  const onContinue = async () => {
    setBusy(true);
    setFailed(false);
    const result = await extendSsoSession();
    setBusy(false);
    if (result === "error") setFailed(true);
  };

  return (
    <>
    {showCapNotice && (
      <div
        role="alert"
        data-testid="session-cap-notice"
        className="fixed bottom-4 right-4 z-[60] w-80 rounded-lg border border-amber-300 bg-amber-50 p-4 shadow-lg"
      >
        <p className="text-sm font-semibold text-amber-900">
          Tu jornada de sesión termina en{" "}
          <span role="timer" aria-live="off" className="tabular-nums" data-testid="session-cap-countdown">
            {formatCountdown(capSecondsLeft)}
          </span>
        </p>
        <p className="mt-1 text-sm text-amber-900">
          Por seguridad, la sesión de EduPay dura como máximo 8 horas. Guarda tu trabajo y vuelve a entrar desde el Dashboard.
        </p>
        <div className="mt-3 flex justify-end">
          <Button size="sm" variant="outline" onClick={() => setCapDismissed(true)} data-testid="session-cap-dismiss">
            Entendido
          </Button>
        </div>
      </div>
    )}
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
    </>
  );
}
