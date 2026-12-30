import { schoolDate, SCHOOL_TIME_ZONE } from "@shared/school-date";
// Módulo 5: Fiscal y contable - CFDI 4.0, integración PAC (sandbox), reportes
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiRequest } from "@/lib/queryClient";
import { hasPermission, MODULES, ACTIONS, type UserRole } from "@shared/permissions";
import {
  FileText,
  Download,
  Shield,
  AlertCircle,
  CheckCircle,
  Receipt,
  Database,
  RefreshCw,
} from "lucide-react";

type PacStatus = {
  pac: string | null;
  estado: "sin_configurar" | "pendiente" | "activo" | "error" | "vencido";
  ambiente: "sandbox" | "produccion" | null;
  rfc?: string | null;
  razon_social?: string | null;
  fecha_vencimiento_csd?: string | null;
  organizacion_id: string | null;
  timbres_disponibles?: number | null;
  timbres_usados?: number | null;
};

type CfdiStats = {
  emitidos: number;
  monto_emitido: number;
  pendientes: number;
  cancelados: number;
};

type PagoPendiente = {
  id: number;
  estudiante: string;
  guardian_nombre: string | null;
  email: string | null;
  monto_centavos: number;
  created_at: string;
};

type StampResultItem = { payment_id: number; status: "ok" | "error"; uuid?: string; motivo?: string };
type StampResult = { timbrados: number; errores: number; total: number; resultados: StampResultItem[] };

/** Mismo tope que el servidor (MAX_STAMP_BATCH). */
const MAX_LOTE = 100;

const MOTIVOS_TIMBRADO: Record<string, string> = {
  pago_no_encontrado: "El pago no existe en este campus.",
  ya_tiene_factura: "El pago ya tiene una factura.",
  pago_no_exitoso: "El pago no está en estado exitoso.",
  en_proceso: "Otra solicitud está timbrando este pago; revisa de nuevo en unos segundos.",
  datos_iedu_incompletos: "Faltan o son inválidos la CURP, el nivel educativo o la clave de autorización (CCT/RVOE) del alumno.",
  datos_invalidos: "El proveedor rechazó los datos del comprobante.",
  error_sat: "El SAT rechazó el timbrado.",
  error_red: "No hubo conexión con el proveedor de timbrado. Intenta de nuevo.",
  timbrado_sin_registro: "El proveedor timbró el CFDI pero EduPay no pudo guardarlo. Avisa a soporte con el UUID.",
  error_interno: "Error interno al timbrar este pago.",
};

const MESES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

/** Últimos 12 meses (incluye el actual), del más reciente al más antiguo. */
function ultimosMeses(cantidad = 12): Array<{ value: string; label: string }> {
  const [anio, mes] = schoolDate().slice(0, 7).split("-").map(Number);
  const items: Array<{ value: string; label: string }> = [];
  for (let i = 0; i < cantidad; i++) {
    const indice = (mes - 1) - i;
    const y = anio + Math.floor(indice / 12);
    const m = ((indice % 12) + 12) % 12;
    items.push({ value: `${y}-${String(m + 1).padStart(2, "0")}`, label: `${MESES[m]} ${y}` });
  }
  return items;
}

function pesos(centavos: number): string {
  return `$${((centavos || 0) / 100).toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function apiErrorMessage(error: unknown, fallback: string): string {
  const raw = String((error as Error)?.message || "");
  const body = raw.replace(/^\d+:\s*/, "");
  try {
    const parsed = JSON.parse(body);
    if (typeof parsed?.message === "string") return parsed.message;
  } catch {
    // El endpoint puede devolver texto plano; se muestra sin el prefijo HTTP.
  }
  return body || fallback;
}

function EmptyFiscalState({ message }: { message: string }) {
  return (
    <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">
      {message}
    </div>
  );
}

function pacEnvironmentLabel(ambiente: PacStatus["ambiente"]): string {
  if (ambiente === "sandbox") return "Sandbox";
  if (ambiente === "produccion") return "Producción (bloqueada)";
  return "Sin configurar";
}

/** El rol puede consultar el módulo (menú) pero solo algunos pueden timbrar o configurar. */
function usePuedeConfigurarFiscal(): boolean {
  const { user } = useAuth();
  return hasPermission((user?.role ?? "") as UserRole, MODULES.FISCAL, ACTIONS.CONFIGURE);
}

// ── Gestión CFDI ─────────────────────────────────────────────────────────────
function GestionCFDI() {
  const { data: estadisticas } = useQuery<CfdiStats>({
    queryKey: ["/api/fiscal/estadisticas-cfdi"],
  });
  const { data: estadoPAC, isLoading: loadingPAC, isError: pacError } = useQuery<PacStatus>({
    queryKey: ["/api/fiscal/estado-pac"],
  });
  const cifra = (valor: number | undefined) => (estadisticas ? valor ?? 0 : "—");

  return (
    <div className="space-y-6">
      <p className="text-sm text-slate-500">
        Cifras acumuladas del campus. Un pago pendiente de timbrar es un pago exitoso que todavía no tiene factura.
      </p>
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4 text-center">
            <FileText className="w-8 h-8 text-blue-600 mx-auto mb-2" />
            <div className="text-2xl font-bold">{cifra(estadisticas?.emitidos)}</div>
            <div className="text-sm text-slate-600">CFDI emitidos</div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 text-center">
            <CheckCircle className="w-8 h-8 text-green-600 mx-auto mb-2" />
            <div className="text-2xl font-bold">{cifra(estadisticas?.pendientes)}</div>
            <div className="text-sm text-slate-600">Pendientes de timbrar</div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 text-center">
            <AlertCircle className="w-8 h-8 text-red-600 mx-auto mb-2" />
            <div className="text-2xl font-bold">{cifra(estadisticas?.cancelados)}</div>
            <div className="text-sm text-slate-600">Cancelados</div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 text-center">
            <Receipt className="w-8 h-8 text-purple-600 mx-auto mb-2" />
            <div className="text-2xl font-bold">{estadisticas ? pesos(estadisticas.monto_emitido) : "—"}</div>
            <div className="text-sm text-slate-600">Monto facturado</div>
          </CardContent>
        </Card>
      </div>

      <Card className="border-blue-200 bg-blue-50">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-blue-800">
            <Shield className="w-5 h-5" />
            Estado de configuración PAC
          </CardTitle>
        </CardHeader>
        <CardContent>
          {loadingPAC ? (
            <p className="text-sm text-slate-600">Consultando configuración del campus…</p>
          ) : pacError ? (
            <p className="text-sm text-red-700">No se pudo consultar el estado del PAC.</p>
          ) : (
            <div className="mt-1 rounded border bg-white p-3 text-sm text-slate-700">
              <p><strong>Proveedor:</strong> {estadoPAC?.pac || "Sin configurar"}</p>
              <p><strong>Ambiente:</strong> {pacEnvironmentLabel(estadoPAC?.ambiente ?? null)}</p>
              <p><strong>Estado:</strong> {estadoPAC?.estado?.replace("_", " ") || "sin configurar"}</p>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Facturas CFDI recientes</CardTitle>
        </CardHeader>
        <CardContent>
          <EmptyFiscalState
            message={estadoPAC?.estado === "activo"
              ? "EduPay todavía no lista las facturas emitidas. Consúltalas y descárgalas en el panel del proveedor de timbrado."
              : "No hay facturas para mostrar porque este campus no tiene un PAC configurado."}
          />
        </CardContent>
      </Card>
    </div>
  );
}

// ── Facturación automática ───────────────────────────────────────────────────
function FacturacionAutomatica() {
  return (
    <div className="space-y-6">
      <Card className="border-blue-200 bg-blue-50">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-blue-800">
            <RefreshCw className="w-5 h-5" />
            Facturación automática al recibir pago
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="rounded border border-amber-200 bg-amber-50 p-4">
            <p className="font-medium">No disponible por ahora</p>
            <p className="mt-1 text-sm">
              EduPay no emite CFDI al recibir un pago. Los comprobantes se emiten por lote desde la
              pestaña Timbrado masivo, solo en sandbox y solo cuando el campus tiene el PAC configurado.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

// ── Integración PAC ──────────────────────────────────────────────────────────
function IntegracionPAC() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const puedeConfigurar = usePuedeConfigurarFiscal();
  const { data: estadoPAC, isLoading, isError } = useQuery<PacStatus>({
    queryKey: ["/api/fiscal/estado-pac"],
  });
  const [cerFile, setCerFile] = useState<File | null>(null);
  const [keyFile, setKeyFile] = useState<File | null>(null);
  const [keyPassword, setKeyPassword] = useState("");

  const registrarOrganizacion = useMutation({
    mutationFn: async () => {
      if (!cerFile || !keyFile || !keyPassword) {
        throw new Error("Selecciona los archivos .cer y .key e ingresa la contraseña de la llave privada.");
      }
      const formData = new FormData();
      formData.append("cer", cerFile);
      formData.append("key", keyFile);
      formData.append("password", keyPassword);
      formData.append("proveedor", "facturapi");

      const token = localStorage.getItem("auth_token");
      const response = await fetch("/api/fiscal/registrar-organizacion", {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        body: formData,
        credentials: "include",
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.message || `No se pudo registrar el CSD (${response.status}).`);
      }
      return response.json() as Promise<{ rfc: string; razon_social: string }>;
    },
    onSuccess: (result) => {
      toast({
        title: "CSD registrado en sandbox",
        description: result.razon_social || result.rfc,
      });
      setCerFile(null);
      setKeyFile(null);
      setKeyPassword("");
      queryClient.invalidateQueries({ queryKey: ["/api/fiscal/estado-pac"] });
      queryClient.invalidateQueries({ queryKey: ["/api/fiscal/config-automatica"] });
    },
    onError: (error) => toast({
      title: "No se pudo registrar el CSD",
      description: apiErrorMessage(error, "Revisa los datos fiscales e intenta de nuevo."),
      variant: "destructive",
    }),
  });

  const statusText = estadoPAC?.estado?.replace("_", " ") || "sin configurar";
  const isSandboxActive = estadoPAC?.estado === "activo" && estadoPAC?.ambiente === "sandbox";

  return (
    <div className="space-y-6">
      <Card className="border-purple-200 bg-purple-50">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-purple-800">
            <Shield className="w-5 h-5" />
            Proveedor Autorizado de Certificación (PAC)
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-purple-700 mb-2">
            Registra el CSD del campus exclusivamente para validar el flujo de CFDI en sandbox.
            La emisión en producción permanece desactivada.
          </p>
          <p className="text-sm text-purple-700 mb-4">
            Si el proveedor responde que la llave de pruebas actual no permite registrar organizaciones,
            el registro queda pendiente de habilitación y no se guarda nada.
          </p>
          {!puedeConfigurar && (
            <p className="mb-4 rounded border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
              Tu rol puede consultar esta información pero no registrar el CSD.
            </p>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <Label>Proveedor PAC</Label>
              <Select value="facturapi" disabled>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="facturapi">Facturapi</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label>Ambiente</Label>
              <Select value="sandbox" disabled>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="sandbox">Sandbox (Pruebas)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="mt-4 space-y-3">
            <div>
              <Label htmlFor="fiscal-cer">Certificado CSD (.cer)</Label>
              <Input id="fiscal-cer" type="file" accept=".cer" disabled={!puedeConfigurar} onChange={(event) => setCerFile(event.target.files?.[0] || null)} />
            </div>
            <div>
              <Label htmlFor="fiscal-key">Llave privada CSD (.key)</Label>
              <Input id="fiscal-key" type="file" accept=".key" disabled={!puedeConfigurar} onChange={(event) => setKeyFile(event.target.files?.[0] || null)} />
            </div>
            <div>
              <Label htmlFor="fiscal-key-password">Contraseña de la llave privada</Label>
              <Input
                id="fiscal-key-password"
                type="password"
                value={keyPassword}
                disabled={!puedeConfigurar}
                onChange={(event) => setKeyPassword(event.target.value)}
                autoComplete="off"
              />
            </div>
          </div>

          <Button
            onClick={() => registrarOrganizacion.mutate()}
            disabled={!puedeConfigurar || registrarOrganizacion.isPending}
            className="w-full mt-4"
          >
            <Shield className="w-4 h-4 mr-2" />
            {registrarOrganizacion.isPending ? "Registrando CSD…" : "Registrar CSD en sandbox"}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Estado de la conexión PAC</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <p className="text-sm text-slate-600">Consultando estado del PAC…</p>
          ) : isError ? (
            <EmptyFiscalState message="No se pudo consultar el estado de la configuración PAC." />
          ) : (
            <div className={`space-y-3 rounded border p-4 ${isSandboxActive ? "border-green-200 bg-green-50" : "border-amber-200 bg-amber-50"}`}>
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  {isSandboxActive
                    ? <CheckCircle className="w-5 h-5 text-green-600" />
                    : <AlertCircle className="w-5 h-5 text-amber-600" />}
                  <div>
                    <div className="font-medium">{estadoPAC?.pac || "PAC sin configurar"}</div>
                    <div className="text-sm">
                      {isSandboxActive ? "Configurado para pruebas sandbox" : "No hay una configuración activa para timbrar"}
                    </div>
                  </div>
                </div>
                <Badge variant={isSandboxActive ? "default" : "secondary"}>{statusText}</Badge>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
                <div><span className="text-slate-600">Ambiente:</span> {pacEnvironmentLabel(estadoPAC?.ambiente ?? null)}</div>
                <div><span className="text-slate-600">RFC:</span> {estadoPAC?.rfc || "—"}</div>
                <div><span className="text-slate-600">Razón social:</span> {estadoPAC?.razon_social || "—"}</div>
                <div><span className="text-slate-600">Vigencia del CSD:</span> {estadoPAC?.fecha_vencimiento_csd ? String(estadoPAC.fecha_vencimiento_csd).slice(0, 10) : "—"}</div>
                <div><span className="text-slate-600">Timbres disponibles:</span> {estadoPAC?.timbres_disponibles ?? "No disponible"}</div>
                <div><span className="text-slate-600">Timbres usados:</span> {estadoPAC?.timbres_usados ?? "No disponible"}</div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

// ── Timbrado masivo CFDI ─────────────────────────────────────────────────────
function TimbradoMasivo() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const puedeConfigurar = usePuedeConfigurarFiscal();
  const [mesFiltro, setMesFiltro] = useState(schoolDate().slice(0, 7));
  const [seleccionados, setSeleccionados] = useState<Set<number>>(new Set());
  const [resultado, setResultado] = useState<null | { lote: StampResult; etiquetas: Record<number, string> }>(null);
  const pendientesUrl = `/api/fiscal/pendientes-cfdi${mesFiltro ? `?mes=${encodeURIComponent(mesFiltro)}` : ""}`;

  const { data: pendientes, isLoading: loadingPendientes, isError: pendientesError } = useQuery<{
    pagos: PagoPendiente[];
    truncated?: boolean;
  }>({
    queryKey: [pendientesUrl],
  });
  const { data: estadoPAC } = useQuery<PacStatus>({ queryKey: ["/api/fiscal/estado-pac"] });
  const pacListo = estadoPAC?.estado === "activo" && estadoPAC?.ambiente === "sandbox";

  const pagosPendientes = pendientes?.pagos ?? [];

  const timbrarLote = useMutation({
    mutationFn: async (data: { payment_ids: number[]; etiquetas: Record<number, string> }) => {
      const response = await apiRequest("/api/fiscal/timbrar-lote", {
        method: "POST",
        body: JSON.stringify({ payment_ids: data.payment_ids }),
      });
      return response.json() as Promise<StampResult>;
    },
    onSuccess: (lote, variables) => {
      setResultado({ lote, etiquetas: variables.etiquetas });
      toast({
        title: lote.timbrados ? "Timbrado completado" : "Timbrado sin CFDIs emitidos",
        description: `${lote.timbrados} CFDI generados, ${lote.errores} con error`,
        variant: lote.errores ? "destructive" : "default",
      });
      queryClient.invalidateQueries({ queryKey: [pendientesUrl] });
      queryClient.invalidateQueries({ queryKey: ["/api/fiscal/estadisticas-cfdi"] });
      queryClient.invalidateQueries({ queryKey: ["/api/fiscal/estadisticas-sat"] });
      setSeleccionados(new Set());
    },
    onError: (error) => toast({
      title: "No se pudo timbrar el lote",
      description: apiErrorMessage(error, "No fue posible completar el timbrado."),
      variant: "destructive",
    }),
  });

  const toggleSel = (id: number) => setSeleccionados(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const topeVisible = pagosPendientes.slice(0, MAX_LOTE);
  const todosSeleccionados = topeVisible.length > 0 && seleccionados.size === topeVisible.length;
  const toggleTodos = () => setSeleccionados(todosSeleccionados ? new Set() : new Set(topeVisible.map(p => p.id)));
  const excedeLote = seleccionados.size > MAX_LOTE;

  const timbrar = () => {
    const etiquetas: Record<number, string> = {};
    for (const p of pagosPendientes) if (seleccionados.has(p.id)) etiquetas[p.id] = p.estudiante;
    timbrarLote.mutate({ payment_ids: Array.from(seleccionados), etiquetas });
  };

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-xl border p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="font-semibold text-slate-800">Pagos sin CFDI — Timbrado en lote</h3>
            <p className="text-sm text-slate-500">
              Solo pagos exitosos sin factura. Selecciona hasta {MAX_LOTE} pagos por lote.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div>
              <label htmlFor="fiscal-mes" className="text-xs text-slate-500 block mb-1">Filtrar por mes</label>
              <input id="fiscal-mes" type="month" value={mesFiltro} onChange={e => { setMesFiltro(e.target.value); setSeleccionados(new Set()); }}
                className="border rounded px-2 py-1 text-sm" />
            </div>
            <Button
              className="bg-purple-600 hover:bg-purple-700 gap-2"
              disabled={seleccionados.size === 0 || excedeLote || timbrarLote.isPending || !pacListo || !puedeConfigurar}
              onClick={timbrar}
            >
              <Receipt className="w-4 h-4" />
              {timbrarLote.isPending
                ? "Timbrando..."
                : seleccionados.size > 0
                  ? `Timbrar ${seleccionados.size} ${seleccionados.size === 1 ? "CFDI" : "CFDIs"}`
                  : "Timbrar CFDIs"}
            </Button>
          </div>
        </div>

        {estadoPAC && !pacListo && (
          <p role="status" className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            Este campus no tiene un PAC activo en sandbox. Puedes revisar los pagos pendientes, pero el timbrado
            no está disponible hasta registrar el CSD en la pestaña Integración PAC.
          </p>
        )}
        {!puedeConfigurar && (
          <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            Tu rol puede consultar los pagos pendientes pero no timbrar.
          </p>
        )}

        {resultado && (
          <div data-testid="resultado-timbrado" className={`mb-4 p-3 rounded-lg border text-sm ${resultado.lote.errores === 0 ? "bg-green-50 border-green-200 text-green-800" : "bg-amber-50 border-amber-200 text-amber-800"}`}>
            <p className="font-medium">
              {resultado.lote.timbrados} de {resultado.lote.total} CFDI generados
              {resultado.lote.errores > 0 ? ` — ${resultado.lote.errores} con error` : " — sin errores"}
            </p>
            {resultado.lote.resultados.some(r => r.status === "error") && (
              <ul className="mt-2 list-disc pl-5 space-y-1">
                {resultado.lote.resultados.filter(r => r.status === "error").map(r => (
                  <li key={r.payment_id}>
                    Pago {r.payment_id}{resultado.etiquetas[r.payment_id] ? ` (${resultado.etiquetas[r.payment_id]})` : ""}:{" "}
                    {MOTIVOS_TIMBRADO[r.motivo ?? ""] ?? "No se pudo timbrar."}
                    {r.uuid ? ` UUID: ${r.uuid}` : ""}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {loadingPendientes ? (
          <div className="flex items-center justify-center py-8">
            <div className="animate-spin w-6 h-6 border-4 border-purple-600 border-t-transparent rounded-full" />
          </div>
        ) : pendientesError ? (
          <EmptyFiscalState message="No se pudieron consultar los pagos pendientes de timbrar." />
        ) : pagosPendientes.length === 0 ? (
          <div className="text-center py-10 text-slate-500">
            <CheckCircle className="w-10 h-10 mx-auto mb-2 text-green-500 opacity-70" />
            <p className="font-medium">Todos los pagos exitosos tienen CFDI</p>
            <p className="text-sm text-slate-400">No hay pagos pendientes de timbrar{mesFiltro ? ` en ${mesFiltro}` : ""}</p>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-3 mb-3 p-2 bg-slate-50 rounded-lg">
              <input type="checkbox" aria-label="Seleccionar todos" checked={todosSeleccionados} onChange={toggleTodos} className="w-4 h-4" />
              <span className="text-sm text-slate-600">
                {pagosPendientes.length} {pagosPendientes.length === 1 ? "pago sin CFDI" : "pagos sin CFDI"} — {seleccionados.size} {seleccionados.size === 1 ? "seleccionado" : "seleccionados"}
              </span>
            </div>
            {pendientes?.truncated && (
              <p className="mb-3 text-sm text-amber-800">
                Se muestran los primeros {pagosPendientes.length} pagos. Filtra por mes para ver el resto.
              </p>
            )}
            {pagosPendientes.length > MAX_LOTE && (
              <p className="mb-3 text-xs text-slate-500">
                "Seleccionar todos" marca los primeros {MAX_LOTE}; el servidor timbra hasta {MAX_LOTE} por lote.
              </p>
            )}
            <div className="overflow-x-auto max-h-96 border rounded-lg">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 sticky top-0">
                  <tr>
                    <th className="p-3 w-8"></th>
                    <th className="p-3 text-left font-medium text-slate-600">Estudiante</th>
                    <th className="p-3 text-left font-medium text-slate-600">Responsable</th>
                    <th className="p-3 text-right font-medium text-slate-600">Monto</th>
                    <th className="p-3 text-left font-medium text-slate-600">Fecha pago</th>
                  </tr>
                </thead>
                <tbody>
                  {pagosPendientes.map((p) => (
                    <tr key={p.id} className={`border-b hover:bg-slate-50 ${seleccionados.has(p.id) ? "bg-purple-50" : ""}`}
                      onClick={() => toggleSel(p.id)} style={{ cursor: "pointer" }}>
                      <td className="p-3"><input type="checkbox" aria-label={`Seleccionar pago ${p.id}`} checked={seleccionados.has(p.id)} onChange={() => toggleSel(p.id)} onClick={e => e.stopPropagation()} /></td>
                      <td className="p-3 font-medium">{p.estudiante}</td>
                      <td className="p-3 text-slate-500 text-xs">{p.guardian_nombre}<br />{p.email}</td>
                      <td className="p-3 text-right font-bold text-green-700">{pesos(p.monto_centavos)}</td>
                      <td className="p-3 text-slate-500 text-xs">{new Date(p.created_at).toLocaleDateString("es-MX", { timeZone: SCHOOL_TIME_ZONE })}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ── Contadores externos ──────────────────────────────────────────────────────
const ULTIMOS_12 = "ultimos-12";

function IntegracionContadores() {
  const { toast } = useToast();
  const meses = ultimosMeses(12);
  const [periodo, setPeriodo] = useState(ULTIMOS_12);
  const [exporting, setExporting] = useState(false);

  // POST /api/reportes/contable/exportar: resumen mensual de pagos exitosos, ingreso y CFDI emitidos.
  const exportarContable = async () => {
    setExporting(true);
    try {
      const r = await apiRequest("/api/reportes/contable/exportar", {
        method: "POST",
        body: JSON.stringify(periodo === ULTIMOS_12 ? { formato: "excel" } : { formato: "excel", periodo }),
      });
      const blob = await r.blob();
      const url = URL.createObjectURL(blob);
      const nombre = `reporte-contable-${periodo === ULTIMOS_12 ? "ultimos-12-meses" : periodo}.xlsx`;
      const a = document.createElement("a");
      a.href = url;
      a.download = nombre;
      a.click();
      URL.revokeObjectURL(url);
      toast({ title: "Reporte descargado", description: nombre });
    } catch (e) {
      toast({
        title: "No se pudo exportar el reporte",
        description: apiErrorMessage(e, "Intenta de nuevo."),
        variant: "destructive",
      });
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <Card className="border-purple-200 bg-purple-50">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-purple-800">
            <Database className="w-5 h-5" />
            Reportes para contadores externos
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-purple-700 mb-2">
            Descarga un Excel con el resumen mensual del campus: pagos exitosos, ingreso y CFDI emitidos.
          </p>
          <p className="text-sm text-purple-700 mb-4">
            El contador externo no tiene acceso al sistema: recibe este archivo.
          </p>

          <div className="max-w-sm">
            <Label>Período del reporte</Label>
            <Select value={periodo} onValueChange={setPeriodo}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ULTIMOS_12}>Últimos 12 meses</SelectItem>
                {meses.map(m => <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          <Button
            onClick={exportarContable}
            disabled={exporting}
            className="w-full mt-4"
          >
            <Download className="w-4 h-4 mr-2" />
            {exporting ? "Generando…" : "Generar reporte para contador"}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

// ── Reportes SAT ─────────────────────────────────────────────────────────────
function EstadisticasSAT() {
  const { data: estadisticasSAT, isPending, isError, refetch } = useQuery<{
    total_cfdis: number;
    emitidos: number;
    cancelados: number;
    pendientes: number;
    pac: string | null;
    modo: "sandbox" | "produccion" | "sin configurar";
    conexion_verificada: false;
    operacion_habilitada: boolean;
  }>({
    queryKey: ["/api/fiscal/estadisticas-sat"],
  });

  if (isError) return (
    <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">
      <p>No se pudieron obtener las estadísticas SAT. No hay cifras disponibles.</p>
      <Button variant="outline" className="mt-3" onClick={() => void refetch()}>Reintentar</Button>
    </div>
  );
  if (isPending) return <p role="status">Cargando estadísticas SAT…</p>;

  return (
    <div className="space-y-6">
      <div className="rounded-lg border bg-white p-4 text-sm">
        <p>Proveedor: {estadisticasSAT?.pac ?? "Sin configurar"}</p>
        <p>Modo configurado: {estadisticasSAT?.modo === "produccion" ? "producción" : estadisticasSAT?.modo}</p>
        <p>Conexión no verificada. {estadisticasSAT?.operacion_habilitada === false && "Timbrado no habilitado."}</p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardContent className="p-4 text-center">
            <FileText className="w-8 h-8 text-blue-600 mx-auto mb-2" />
            <div className="text-2xl font-bold">{estadisticasSAT?.emitidos || 0}</div>
            <div className="text-sm text-slate-600">Facturas emitidas</div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 text-center">
            <AlertCircle className="w-8 h-8 text-orange-600 mx-auto mb-2" />
            <div className="text-2xl font-bold">{estadisticasSAT?.cancelados || 0}</div>
            <div className="text-sm text-slate-600">Facturas canceladas</div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 text-center">
            <Receipt className="w-8 h-8 text-green-600 mx-auto mb-2" />
            <div className="text-2xl font-bold">{estadisticasSAT?.pendientes || 0}</div>
            <div className="text-sm text-slate-600">Pagos pendientes de timbrar</div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Reporte mensual para el SAT</CardTitle>
        </CardHeader>
        <CardContent>
          <EmptyFiscalState message="No disponible por ahora. EduPay todavía no genera el archivo del reporte mensual para el SAT." />
        </CardContent>
      </Card>
    </div>
  );
}

const PESTANAS_FISCAL = ["gestion-cfdi", "timbrado-lote", "facturacion-automatica", "integracion-pac", "contadores-externos", "reportes-sat"];
/** Permite abrir la pantalla en una pestaña con ?tab= (por ejemplo desde el Centro de Comandos). */
function pestanaInicial(): string {
  const t = new URLSearchParams(window.location.search).get("tab");
  return t && PESTANAS_FISCAL.includes(t) ? t : "gestion-cfdi";
}

export default function FiscalContable() {
  return (
    <div className="min-h-screen bg-slate-50 p-6">
      <div className="max-w-6xl mx-auto">
        <div className="mb-6">
          <h1 className="text-3xl font-bold text-slate-900 mb-2">
            Fiscal y contable
          </h1>
          <p className="text-slate-600">
            Gestión de CFDI, configuración del proveedor fiscal, reportes SAT y conciliación contable
          </p>
        </div>

        <Tabs defaultValue={pestanaInicial()} className="space-y-6">
          <TabsList className="grid w-full grid-cols-2 md:grid-cols-3 xl:grid-cols-6">
            <TabsTrigger value="gestion-cfdi">Gestión CFDI</TabsTrigger>
            <TabsTrigger value="timbrado-lote">Timbrado masivo</TabsTrigger>
            <TabsTrigger value="facturacion-automatica">Facturación Automática</TabsTrigger>
            <TabsTrigger value="integracion-pac">Integración PAC</TabsTrigger>
            <TabsTrigger value="contadores-externos">Contadores Externos</TabsTrigger>
            <TabsTrigger value="reportes-sat">Reportes SAT</TabsTrigger>
          </TabsList>

          <TabsContent value="gestion-cfdi">
            <GestionCFDI />
          </TabsContent>

          <TabsContent value="timbrado-lote">
            <TimbradoMasivo />
          </TabsContent>

          <TabsContent value="facturacion-automatica">
            <FacturacionAutomatica />
          </TabsContent>

          <TabsContent value="integracion-pac">
            <IntegracionPAC />
          </TabsContent>

          <TabsContent value="contadores-externos">
            <IntegracionContadores />
          </TabsContent>
          <TabsContent value="reportes-sat">
            <EstadisticasSAT />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
