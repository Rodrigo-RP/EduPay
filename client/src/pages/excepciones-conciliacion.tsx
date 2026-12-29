import { useMemo, useState } from "react";
import { useAuth } from "@/hooks/use-auth";
import { StripeReviewCard, type StripeReviewItem } from "@/components/stripe-review-card";
import { FamilyCreditCard } from "@/components/family-credit-card";
import { CreditRefundsPanel } from "@/components/credit-refunds-panel";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { fechaCorta } from "@shared/cobranza-reportes";
import {
  AlertTriangle, CheckCircle, XCircle, Phone, Clock,
  Building2, Search, RefreshCw, DollarSign
} from "lucide-react";

interface Excepcion extends StripeReviewItem {
  id: number;
  fecha: string;
  descripcion: string;
  monto_centavos: number;
  tipo: string;
  referencia: string | null;
  clabe_ordenante: string | null;
  nombre_ordenante: string | null;
  estado_conciliacion: string;
  nota_conciliacion: string | null;
  dias_sin_conciliar?: number;
}

interface CargoDisponible {
  id: number;
  fecha_vencimiento: string;
  alumno: string;
  grado: string;
  monto_neto: number;
  concepto: string | null;
}

interface ExcepcionesResponse {
  puede_resolver_stripe?: boolean;
  excepciones: Excepcion[];
  cargos_disponibles: CargoDisponible[];
  total_pendiente: number;
}

const fmt = (cents: number) =>
  `$${(cents / 100).toLocaleString("es-MX", { minimumFractionDigits: 2 })}`;

/** El mensaje del servidor viene como "403: {json}" o "500: texto". */
function mensajeError(error: unknown): string {
  const raw = error instanceof Error ? error.message : "";
  const cuerpo = raw.includes(": ") ? raw.slice(raw.indexOf(": ") + 2) : raw;
  try {
    const json = JSON.parse(cuerpo);
    return typeof json?.message === "string" ? json.message : cuerpo;
  } catch {
    return cuerpo;
  }
}

type OrigenExcepcion = "banco" | "stripe" | "saldo" | "devolucion";
const origenDe = (e: { origen?: string }): OrigenExcepcion =>
  ["family_credit", "orphan_credit"].includes(e.origen ?? "") ? "saldo"
    : e.origen === "credit_refund" ? "devolucion"
    : e.origen === "stripe" ? "stripe"
    : "banco";
const GRUPOS: { clave: OrigenExcepcion; titulo: string }[] = [
  { clave: "banco", titulo: "Pagos bancarios sin identificar" },
  { clave: "stripe", titulo: "Cobros de Stripe por revisar" },
  { clave: "saldo", titulo: "Saldos a favor" },
  { clave: "devolucion", titulo: "Devoluciones" },
];
const MAX_CARGOS_VISIBLES = 50;

export default function ExcepcionesConciliacion() {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const token = () => localStorage.getItem("auth_token");

  const [searchTerm, setSearchTerm] = useState("");
  const [busquedaCargo, setBusquedaCargo] = useState("");
  const [resolverModal, setResolverModal] = useState<{ open: boolean; excepcion: Excepcion | null }>({
    open: false,
    excepcion: null,
  });
  const [resolverForm, setResolverForm] = useState({
    accion: "" as "aplicar" | "descartar" | "",
    charge_id: "",
    motivo: "",
    nota: "",
  });

  // ── Queries ──────────────────────────────────────────────────────────────────
  const { data, isLoading, isError, error, refetch } = useQuery<ExcepcionesResponse>({
    queryKey: ["/api/conciliacion/excepciones", user?.id, user?.campus_id],
    enabled: !!user && !!user.campus_id,
    queryFn: async () => (await apiRequest("/api/conciliacion/excepciones")).json(),
  });
  // Sin campus en la sesión la consulta no se lanza: se avisa en lugar de mostrar "todo conciliado".
  const sinCampus = !!user && !user.campus_id;
  const cargando = isLoading || !user;

  const todas = data?.excepciones ?? [];
  const excepciones = todas.filter((e) => {
    if (!searchTerm) return true;
    const q = searchTerm.toLowerCase();
    return (
      e.descripcion?.toLowerCase().includes(q) ||
      e.referencia?.toLowerCase().includes(q) ||
      e.nombre_ordenante?.toLowerCase().includes(q) ||
      e.alumno?.toLowerCase().includes(q) ||
      e.concepto?.toLowerCase().includes(q)
    );
  });
  const porOrigen = (clave: OrigenExcepcion) => todas.filter((e) => origenDe(e) === clave);
  const bancarias = porOrigen("banco");
  const montoBancarioSinIdentificar = bancarias
    .filter((e) => e.tipo !== "debito")
    .reduce((suma, e) => suma + Number(e.monto_centavos), 0);
  const desglose = GRUPOS
    .map((g) => ({ titulo: g.titulo, n: porOrigen(g.clave).length }))
    .filter((g) => g.n > 0)
    .map((g) => `${g.n} ${g.titulo.toLowerCase()}`)
    .join(" · ");

  const cargosDisponibles = data?.cargos_disponibles ?? [];
  const montoExcepcion = Number(resolverModal.excepcion?.monto_centavos ?? 0);
  const cargosOrdenados = useMemo(() => {
    const q = busquedaCargo.trim().toLowerCase();
    const conDiferencia = cargosDisponibles
      .map((c) => ({ ...c, diferencia: Math.abs(Number(c.monto_neto) - montoExcepcion) }))
      .sort((a, b) => a.diferencia - b.diferencia || String(a.fecha_vencimiento).localeCompare(String(b.fecha_vencimiento)));
    const coincidencias = q
      ? conDiferencia.filter((c) => `${c.alumno} ${c.concepto ?? ""}`.toLowerCase().includes(q))
      : conDiferencia;
    return { visibles: coincidencias.slice(0, MAX_CARGOS_VISIBLES), total: coincidencias.length, todos: conDiferencia };
  }, [cargosDisponibles, busquedaCargo, montoExcepcion]);
  const cargoElegido = cargosOrdenados.todos.find((c) => String(c.id) === resolverForm.charge_id);
  const cargosParaMostrar = cargoElegido && !cargosOrdenados.visibles.some((c) => c.id === cargoElegido.id)
    ? [cargoElegido, ...cargosOrdenados.visibles]
    : cargosOrdenados.visibles;
  const diasConciliables = (data?.excepciones ?? [])
    .map((e) => e.dias_sin_conciliar)
    .filter((dias): dias is number => typeof dias === "number" && Number.isFinite(dias));
  const promedioDias = diasConciliables.length
    ? `${Math.round(diasConciliables.reduce((suma, dias) => suma + dias, 0) / diasConciliables.length)}d`
    : "—";

  // ── Mutations ────────────────────────────────────────────────────────────────
  const resolverMutation = useMutation({
    mutationFn: async ({ id, body }: { id: number; body: any }) => {
      // La interfaz usa 'descartar'; el servidor acepta 'descartar' e 'ignorar'.
      const res = await apiRequest(`/api/conciliacion/excepciones/${id}/resolver`, {
        method: "POST",
        body: JSON.stringify(body),
      });
      return res.json();
    },
    onSuccess: (data) => {
      toast({ title: "Excepción resuelta", description: data.message });
      setResolverModal({ open: false, excepcion: null });
      setResolverForm({ accion: "", charge_id: "", motivo: "", nota: "" });
      setBusquedaCargo("");
      queryClient.invalidateQueries({ queryKey: ["/api/conciliacion/excepciones"] });
      queryClient.invalidateQueries({ queryKey: ["/api/caja/estadisticas-conciliacion"] });
      queryClient.invalidateQueries({ queryKey: ["/api/caja/movimientos-banco"] });
      // El tablero se consulta con la llave del campus y con otras variantes: se refrescan todas.
      queryClient.invalidateQueries({
        predicate: (q) => typeof q.queryKey[0] === "string" && (q.queryKey[0] as string).startsWith("/api/admin/dashboard"),
      });
      window.dispatchEvent(new Event("exceptions-updated"));
    },
    onError: (err: unknown) => {
      toast({ title: "Error", description: mensajeError(err) || "No se pudo resolver la excepción", variant: "destructive" });
    },
  });

  const handleResolver = () => {
    if (!resolverModal.excepcion) return;
    if (!resolverForm.accion) {
      toast({ title: "Selecciona una acción", variant: "destructive" });
      return;
    }
    resolverMutation.mutate({
      id: resolverModal.excepcion.id,
      body: {
        accion: resolverForm.accion,
        charge_id: resolverForm.charge_id ? parseInt(resolverForm.charge_id) : undefined,
        motivo: resolverForm.motivo || undefined,
        nota: resolverForm.nota,
      },
    });
  };

  const openModal = (exc: Excepcion) => {
    setResolverModal({ open: true, excepcion: exc });
    setResolverForm({ accion: "", charge_id: "", motivo: "", nota: "" });
    setBusquedaCargo("");
  };

  const MOTIVOS_DESCARTE = [
    "Pago identificado manualmente",
    "Error del banco",
    "Duplicado confirmado",
    "Otro",
  ];

  const diasBadge = (dias: number) => {
    const d = Number(dias);
    if (d <= 3) return <Badge className="bg-yellow-100 text-yellow-800">{d}d</Badge>;
    if (d <= 14) return <Badge className="bg-orange-100 text-orange-800">{d}d</Badge>;
    return <Badge className="bg-red-100 text-red-800">{d}d</Badge>;
  };

  const renderExcepcion = (exc: Excepcion) => {
    const origen = origenDe(exc);
    if (origen === "saldo") {
      return <FamilyCreditCard key={exc.id} item={exc} canApply={data?.puede_resolver_stripe === true} />;
    }
    if (origen === "devolucion") {
      return (
        <Card key={exc.id}><CardContent className="p-4">
          <p>{exc.descripcion}</p><p>{fmt(exc.monto_centavos)} · {fechaCorta(exc.fecha)}</p>
          <a className="underline" href="#devoluciones">Revisar devolución y fondos de la escuela</a>
        </CardContent></Card>
      );
    }
    if (origen === "stripe") {
      return <StripeReviewCard key={exc.id} item={exc} canResolve={data?.puede_resolver_stripe === true} />;
    }
    return (
      <div
        key={exc.id}
        className="border border-red-100 bg-red-50/30 rounded-lg p-4 flex items-center justify-between gap-4"
      >
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <span className="font-semibold text-slate-800">
              {fmt(Number(exc.monto_centavos))}
            </span>
            {typeof exc.dias_sin_conciliar === "number" && diasBadge(exc.dias_sin_conciliar)}
            <Badge variant="outline" className="text-xs capitalize">
              {exc.tipo || "crédito"}
            </Badge>
          </div>
          <p className="text-sm text-slate-700 truncate">{exc.descripcion || "Sin descripción"}</p>
          <div className="flex gap-4 mt-1 text-xs text-slate-500 flex-wrap">
            <span>Fecha: {exc.fecha ? fechaCorta(String(exc.fecha)) : "—"}</span>
            {exc.referencia && <span>Ref: {exc.referencia}</span>}
            {exc.nombre_ordenante && <span>Ordenante: {exc.nombre_ordenante}</span>}
            {exc.clabe_ordenante && <span>CLABE: ••••{String(exc.clabe_ordenante).slice(-4)}</span>}
          </div>
        </div>
        <div className="flex gap-2 shrink-0">
          <Button
            size="sm"
            variant="outline"
            className="text-blue-600 border-blue-200 hover:bg-blue-50"
            onClick={() => openModal(exc)}
          >
            <CheckCircle className="w-4 h-4 mr-1" />
            Resolver
          </Button>
        </div>
      </div>
    );
  };

  // ── Render ────────────────────────────────────────────────────────────────────
  return (
    <div>
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">Bandeja de Excepciones</h1>
          <p className="text-slate-600">Pagos bancarios que no pudieron conciliarse automáticamente, cobros de Stripe por revisar, saldos a favor y devoluciones</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => refetch()} disabled={isLoading || sinCampus}>
            <RefreshCw className={`w-4 h-4 mr-2 ${isLoading ? "animate-spin" : ""}`} />
            Actualizar
          </Button>
        </div>
      </div>

      {["super_admin", "administrador_general"].includes(user?.role ?? "") && <CreditRefundsPanel />}
      {/* KPIs */}
      <div className="grid grid-cols-3 gap-4 mb-6">
        <Card>
          <CardContent className="p-4 text-center">
            <AlertTriangle className="w-8 h-8 text-red-500 mx-auto mb-2" />
            <div className="text-2xl font-bold text-red-600">{data?.total_pendiente ?? 0}</div>
            <div className="text-sm text-slate-600">Excepciones pendientes</div>
            {desglose && <div className="mt-1 text-xs text-slate-500">{desglose}</div>}
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <DollarSign className="w-8 h-8 text-orange-500 mx-auto mb-2" />
            <div className="text-2xl font-bold text-orange-600">
              {fmt(montoBancarioSinIdentificar)}
            </div>
            <div className="text-sm text-slate-600">Monto bancario sin identificar</div>
            <div className="mt-1 text-xs text-slate-500">Solo pagos bancarios (sin retiros)</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <Clock className="w-8 h-8 text-blue-500 mx-auto mb-2" />
            <div className="text-2xl font-bold text-blue-600">
              {promedioDias}
            </div>
            <div className="text-sm text-slate-600">Días promedio sin conciliar</div>
            <div className="mt-1 text-xs text-slate-500">Solo pagos bancarios</div>
          </CardContent>
        </Card>
      </div>

      {/* Lista */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <CardTitle className="flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-red-500" />
              Pendientes de revisión
            </CardTitle>
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <Input
                className="pl-9 w-72"
                placeholder="Buscar por referencia, nombre, alumno…"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {sinCampus ? (
            <div className="text-center py-12" role="status">
              <AlertTriangle className="w-12 h-12 text-amber-500 mx-auto mb-3" />
              <p className="text-lg font-semibold text-slate-700">Tu usuario no tiene un campus asignado</p>
              <p className="text-slate-500 mt-1">La bandeja se consulta por campus: no se puede saber si hay excepciones pendientes.</p>
            </div>
          ) : isError ? (
            <div className="text-center py-12" role="alert">
              <XCircle className="w-12 h-12 text-red-500 mx-auto mb-3" />
              <p className="text-lg font-semibold text-slate-700">No se pudo cargar la bandeja</p>
              <p className="text-slate-500 mt-1">{mensajeError(error) || "Error al cargar excepciones"}</p>
              <Button variant="outline" className="mt-4" onClick={() => refetch()}>Reintentar</Button>
            </div>
          ) : cargando ? (
            <div className="flex justify-center py-12">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
            </div>
          ) : excepciones.length === 0 ? (
            <div className="text-center py-16">
              <CheckCircle className="w-16 h-16 text-green-400 mx-auto mb-4" />
              <p className="text-xl font-semibold text-slate-700">
                {todas.length > 0 ? "Sin resultados para la búsqueda" : "Sin excepciones pendientes"}
              </p>
              <p className="text-slate-500 mt-1">
                {todas.length > 0
                  ? "Ninguna excepción coincide con el texto buscado."
                  : "Todos los pagos bancarios están conciliados o fueron procesados."}
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {GRUPOS.map((grupo) => {
                const items = excepciones.filter((e) => origenDe(e) === grupo.clave);
                if (items.length === 0) return null;
                return (
                  <section key={grupo.clave} aria-label={grupo.titulo}>
                    <h3 className="mb-2 text-sm font-semibold text-slate-600">{grupo.titulo} ({items.length})</h3>
                    <div className="space-y-3">{items.map((exc) => renderExcepcion(exc))}</div>
                  </section>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Modal resolver */}
      <Dialog open={resolverModal.open} onOpenChange={(open) => { if (!open) setResolverModal({ open: false, excepcion: null }); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Resolver excepción</DialogTitle>
            <DialogDescription>
              Transacción de {resolverModal.excepcion ? fmt(Number(resolverModal.excepcion.monto_centavos)) : ""} del{" "}
              {resolverModal.excepcion?.fecha ? fechaCorta(String(resolverModal.excepcion.fecha)) : ""}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            {/* Datos de la transacción */}
            {resolverModal.excepcion && (
              <div className="bg-slate-50 rounded-lg p-3 text-sm space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-500">Descripción</span>
                  <span className="font-medium">{resolverModal.excepcion.descripcion || "—"}</span>
                </div>
                {resolverModal.excepcion.nombre_ordenante && (
                  <div className="flex justify-between">
                    <span className="text-slate-500">Ordenante</span>
                    <span className="font-medium">{resolverModal.excepcion.nombre_ordenante}</span>
                  </div>
                )}
                {resolverModal.excepcion.referencia && (
                  <div className="flex justify-between">
                    <span className="text-slate-500">Referencia</span>
                    <span className="font-medium">{resolverModal.excepcion.referencia}</span>
                  </div>
                )}
              </div>
            )}

            {/* Acción */}
            <div className="space-y-2">
              <Label>Acción *</Label>
              <Select
                value={resolverForm.accion}
                onValueChange={(v) => setResolverForm({ ...resolverForm, accion: v as any })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Selecciona qué hacer con este pago" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="aplicar" disabled={resolverModal.excepcion?.tipo === "debito"}>
                    <div className="flex items-center gap-2">
                      <CheckCircle className="w-4 h-4 text-green-500" />
                      Aplicar a un cargo existente
                      {resolverModal.excepcion?.tipo === "debito" ? " (no disponible para retiros)" : ""}
                    </div>
                  </SelectItem>
                  <SelectItem value="descartar">
                    <div className="flex items-center gap-2">
                      <XCircle className="w-4 h-4 text-gray-500" />
                      Descartar este movimiento
                    </div>
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Motivo de descarte (solo si acción = descartar) */}
            {resolverForm.accion === "descartar" && (
              <div className="space-y-2">
                <p className="text-xs text-amber-700">
                  El movimiento sale de la bandeja y no se registra como pago de ningún cargo. Úsalo solo si no es un pago a la escuela, es un error del banco o es un duplicado.
                </p>
                <Label>Motivo del descarte <span className="text-red-500">*</span></Label>
                <Select
                  value={resolverForm.motivo}
                  onValueChange={(v) => setResolverForm({ ...resolverForm, motivo: v })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Selecciona el motivo" />
                  </SelectTrigger>
                  <SelectContent>
                    {MOTIVOS_DESCARTE.map((m) => (
                      <SelectItem key={m} value={m}>{m}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {/* Selector de cargo (solo si acción = aplicar) */}
            {resolverForm.accion === "aplicar" && (
              <div className="space-y-2">
                <Label>Cargo a aplicar *</Label>
                <p className="text-xs text-slate-500">
                  El importe del banco debe coincidir con el monto del cargo (diferencia máxima de $1.00). Los cargos se ordenan del más cercano al importe.
                </p>
                <Input
                  placeholder="Buscar por alumno o concepto…"
                  value={busquedaCargo}
                  onChange={(e) => setBusquedaCargo(e.target.value)}
                />
                <Select
                  value={resolverForm.charge_id}
                  onValueChange={(v) => setResolverForm({ ...resolverForm, charge_id: v })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Selecciona el cargo del alumno" />
                  </SelectTrigger>
                  <SelectContent>
                    {cargosParaMostrar.map((c) => (
                      <SelectItem key={c.id} value={String(c.id)}>
                        {c.alumno} — {c.concepto || "Sin concepto"} ({fmt(Number(c.monto_neto))}) vence {fechaCorta(String(c.fecha_vencimiento))}
                        {c.diferencia <= 100 ? " · coincide con el importe" : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {cargosOrdenados.total > MAX_CARGOS_VISIBLES && (
                  <p className="text-xs text-slate-500">
                    Mostrando {MAX_CARGOS_VISIBLES} de {cargosOrdenados.total}; escribe en el buscador para acotar.
                  </p>
                )}
                {cargosOrdenados.total === 0 && (
                  <p className="text-xs text-slate-500">
                    {cargosDisponibles.length === 0 ? "No hay cargos pendientes disponibles." : "Ningún cargo coincide con la búsqueda."}
                  </p>
                )}
              </div>
            )}

            {/* Nota */}
            <div className="space-y-2">
              <Label>
                Nota (opcional)
              </Label>
              <Textarea
                rows={3}
                placeholder={
                  resolverForm.accion === "descartar"
                    ? "Ej: Depósito por error de tercero, devolución en proceso…"
                    : "Ej: Confirmado con tesorero, aplicado a colegiatura marzo…"
                }
                value={resolverForm.nota}
                onChange={(e) => setResolverForm({ ...resolverForm, nota: e.target.value })}
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setResolverModal({ open: false, excepcion: null })}>
                Cancelar
              </Button>
              <Button
                onClick={handleResolver}
                disabled={
                  resolverMutation.isPending ||
                  (resolverForm.accion === "descartar" && !resolverForm.motivo)
                }
                className={resolverForm.accion === "descartar" ? "bg-slate-700 hover:bg-slate-800" : "bg-green-600 hover:bg-green-700"}
              >
                {resolverMutation.isPending ? (
                  <><div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2" />Procesando…</>
                ) : resolverForm.accion === "descartar" ? (
                  <><XCircle className="w-4 h-4 mr-2" />Confirmar descarte</>
                ) : (
                  <><CheckCircle className="w-4 h-4 mr-2" />Aplicar pago</>
                )}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
