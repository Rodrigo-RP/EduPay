// Paneles de emisión que viven como pestañas de la pantalla Cargos (antes eran la pantalla Emisión de cargos).
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { schoolDate } from "@shared/school-date";
import { NIVEL_NAMES } from "@shared/academic-levels";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { Calendar, AlertTriangle, CheckCircle, DollarSign, Plus } from "lucide-react";

const mxn = (centavos: number) => `$${(centavos / 100).toLocaleString("es-MX")} MXN`;

/** Colegiaturas del mes: una por alumno según el concepto de su nivel; repetir la emisión no duplica. */
export function GeneracionMensual() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [periodo, setPeriodo] = useState(schoolDate().slice(0, 7));
  const { data: estadisticas } = useQuery<any>({ queryKey: ["/api/admin/cargos/estadisticas", periodo] });

  const generar = useMutation({
    mutationFn: async () =>
      (await apiRequest("/api/admin/cargos/generar-mensual", { method: "POST", body: JSON.stringify({ periodo }) })).json(),
    onSuccess: (result: any) => {
      const partes = [`${result?.cargos_creados ?? 0} cargos generados`];
      if (result?.ya_existian) partes.push(`${result.ya_existian} ya existían para ese periodo`);
      if (result?.omitidos) partes.push(`${result.omitidos} alumnos omitidos por falta de nivel o de concepto de su nivel`);
      toast({ title: "Colegiaturas generadas", description: partes.join("; ") });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/charges"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/cargos/resumen"] });
    },
    onError: (err: any) => toast({ title: "No se generaron las colegiaturas", description: err.message, variant: "destructive" }),
  });

  return (
    <Card className="border-blue-200 bg-blue-50">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-blue-800"><Calendar className="w-5 h-5" />Colegiaturas del mes</CardTitle>
        <p className="text-sm text-blue-700">Cada alumno activo recibe la colegiatura de su nivel. Si ya existe el cargo del periodo, no se duplica.</p>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-center">
          <div><div className="text-2xl font-bold text-blue-600">{estadisticas?.alumnos_activos ?? 0}</div><div className="text-sm text-blue-700">Alumnos activos</div></div>
          <div><div className="text-2xl font-bold text-green-600">{estadisticas?.conceptos_configurados ?? 0}</div><div className="text-sm text-green-700">Conceptos configurados</div></div>
          <div><div className="text-2xl font-bold text-purple-600">{mxn(Number(estadisticas?.monto_estimado ?? 0))}</div><div className="text-sm text-purple-700">Monto estimado</div></div>
        </div>
        <div className="max-w-xs space-y-2">
          <Label htmlFor="periodo-mensual">Periodo a generar</Label>
          <Input id="periodo-mensual" type="month" value={periodo} onChange={(e) => setPeriodo(e.target.value)} />
        </div>
        <Button onClick={() => generar.mutate()} disabled={generar.isPending || !/^\d{4}-(0[1-9]|1[0-2])$/.test(periodo)}>
          <Calendar className="w-4 h-4 mr-2" />{generar.isPending ? "Generando…" : "Generar colegiaturas"}
        </Button>
      </CardContent>
    </Card>
  );
}

/** Cargos a partir de un producto del catálogo; el precio sale del catálogo según el nivel de cada alumno. */
export function GeneracionDesdeCatalogo() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [productoId, setProductoId] = useState("");
  const [nivel, setNivel] = useState("todos");
  const [fechaEmision, setFechaEmision] = useState(schoolDate());
  const [fechaVencimiento, setFechaVencimiento] = useState("");

  const { data: productosData, isLoading } = useQuery<any[]>({ queryKey: ["/api/products"] });
  const productos = (productosData ?? []).filter((p: any) => p.activo);
  const producto = productos.find((p: any) => String(p.id) === productoId) ?? null;
  const tabla = producto
    ? ([
        { nivel: "KINDER", label: "Kinder", precio: producto.precio_kinder },
        { nivel: "PRIMARIA", label: "Primaria", precio: producto.precio_primaria },
        { nivel: "SECUNDARIA", label: "Secundaria", precio: producto.precio_secundaria },
        { nivel: "BACHILLERATO", label: "Bachillerato", precio: producto.precio_bachillerato },
      ] as const)
    : [];
  const precioNivel = tabla.find((t) => t.nivel === nivel)?.precio;

  const aplicar = useMutation({
    mutationFn: async () =>
      (await apiRequest("/api/charges/generate", {
        method: "POST",
        body: JSON.stringify({ product_id: Number(productoId), nivel_academico: nivel, fecha_emision: fechaEmision, fecha_vencimiento: fechaVencimiento }),
      })).json(),
    onSuccess: (r: any) => {
      toast({ title: "Cargos aplicados", description: `Se generaron ${r.charges_created} cargo(s) con precios del catálogo` });
      setProductoId(""); setNivel("todos"); setFechaVencimiento("");
      queryClient.invalidateQueries({ queryKey: ["/api/admin/charges"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/cargos/resumen"] });
    },
    onError: (err: any) => toast({ title: "Error al aplicar cargos", description: err.message, variant: "destructive" }),
  });

  return (
    <Card className="border-green-200 bg-green-50">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-green-800"><DollarSign className="w-5 h-5" />Desde catálogo de productos</CardTitle>
        <p className="text-sm text-green-700">El monto se toma del catálogo según el nivel académico del alumno.</p>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label>Producto del catálogo</Label>
            <Select value={productoId} onValueChange={setProductoId} disabled={isLoading}>
              <SelectTrigger><SelectValue placeholder={isLoading ? "Cargando productos…" : "Seleccionar producto…"} /></SelectTrigger>
              <SelectContent>
                {productos.map((p: any) => (
                  <SelectItem key={p.id} value={String(p.id)}>{p.codigo} – {p.nombre} ({(p.categoria ?? "").replace(/_/g, " ")})</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Nivel académico</Label>
            <Select value={nivel} onValueChange={setNivel}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos los niveles</SelectItem>
                <SelectItem value="KINDER">Kinder</SelectItem>
                <SelectItem value="PRIMARIA">Primaria</SelectItem>
                <SelectItem value="SECUNDARIA">Secundaria</SelectItem>
                <SelectItem value="BACHILLERATO">Bachillerato</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2"><Label>Fecha de emisión</Label><Input type="date" value={fechaEmision} onChange={(e) => setFechaEmision(e.target.value)} /></div>
          <div className="space-y-2"><Label>Fecha de vencimiento *</Label><Input type="date" value={fechaVencimiento} onChange={(e) => setFechaVencimiento(e.target.value)} /></div>
        </div>
        {producto && (
          <div className="rounded-lg border border-green-300 bg-white p-4 space-y-3">
            <div className="text-sm font-semibold text-slate-700">Precios del catálogo — <span className="text-green-700">{producto.nombre}</span></div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {tabla.map(({ nivel: n, label, precio }) => {
                const monto = Number(precio ?? 0);
                const activo = nivel === n || nivel === "todos";
                return (
                  <div key={n} className={`rounded-lg p-3 text-center border-2 ${monto <= 0 ? "border-red-200 bg-red-50" : activo ? "border-green-400 bg-green-50" : "border-slate-200 bg-slate-50 opacity-50"}`}>
                    <div className="text-xs font-medium text-slate-600 mb-1">{label}</div>
                    {monto <= 0 ? <div className="text-xs text-red-500 font-medium">Sin precio</div> : <div className="text-sm font-bold">${(monto / 100).toLocaleString("es-MX")}</div>}
                  </div>
                );
              })}
            </div>
            {nivel !== "todos" && (
              <div className={`rounded-md px-4 py-3 text-sm font-medium flex items-center gap-2 ${Number(precioNivel) > 0 ? "bg-green-100 text-green-800" : "bg-red-100 text-red-700"}`}>
                {Number(precioNivel) > 0
                  ? <><CheckCircle className="w-4 h-4" />Precio para {NIVEL_NAMES[nivel as keyof typeof NIVEL_NAMES]}: <strong>{mxn(Number(precioNivel))}</strong></>
                  : <><AlertTriangle className="w-4 h-4" />Este producto no tiene precio para {NIVEL_NAMES[nivel as keyof typeof NIVEL_NAMES]}; no se generarán cargos para ese nivel.</>}
              </div>
            )}
          </div>
        )}
        <Button onClick={() => aplicar.mutate()} disabled={!productoId || !fechaVencimiento || aplicar.isPending}>
          <Plus className="w-4 h-4 mr-2" />{aplicar.isPending ? "Generando cargos…" : "Generar cargos desde catálogo"}
        </Button>
      </CardContent>
    </Card>
  );
}

/** Recargos por mora: lista de alumnos con cargos vencidos y aplicación de recargos. */
export function RecargosYMora() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { data: morosos } = useQuery<any[]>({ queryKey: ["/api/admin/cargos/morosos"] });
  const lista = Array.isArray(morosos) ? morosos : [];
  const totalVencido = lista.reduce((t, m) => t + Number(m.adeudo_centavos || 0), 0);
  const cargosVencidos = lista.reduce((t, m) => t + Number(m.cargos_vencidos || 0), 0);

  const aplicar = useMutation({
    mutationFn: async () => (await apiRequest("/api/admin/cargos/aplicar-recargos", { method: "POST", body: JSON.stringify({}) })).json(),
    onSuccess: () => {
      toast({ title: "Recargos aplicados", description: "Se aplicaron recargos por mora a los pagos vencidos" });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/cargos/morosos"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/charges"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/cargos/resumen"] });
    },
    onError: (err: any) => toast({ title: "No se aplicaron los recargos", description: err.message, variant: "destructive" }),
  });

  return (
    <div className="space-y-6">
      <Card className="border-orange-200 bg-orange-50">
        <CardHeader><CardTitle className="flex items-center gap-2 text-orange-800"><AlertTriangle className="w-5 h-5" />Control de morosidad y recargos</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-center">
            <div><div className="text-2xl font-bold text-red-600">{lista.length}</div><div className="text-sm text-red-700">Alumnos morosos</div></div>
            <div><div className="text-2xl font-bold text-orange-600">{mxn(totalVencido)}</div><div className="text-sm text-orange-700">Monto vencido</div></div>
            <div><div className="text-2xl font-bold text-purple-600">{cargosVencidos}</div><div className="text-sm text-purple-700">Cargos vencidos</div></div>
          </div>
          <Button variant="destructive" onClick={() => aplicar.mutate()} disabled={aplicar.isPending}>
            <AlertTriangle className="w-4 h-4 mr-2" />{aplicar.isPending ? "Aplicando…" : "Aplicar recargos por mora"}
          </Button>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Pagos vencidos</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {lista.map((m) => (
            <div key={m.id} className="flex items-center justify-between p-3 bg-red-50 border border-red-200 rounded">
              <div>
                <div className="font-medium text-red-800">{m.nombre_completo}</div>
                <div className="text-sm text-red-600">{m.cargos_vencidos} cargo(s) vencido(s)</div>
              </div>
              <div className="flex items-center gap-3">
                <div className="font-semibold">{mxn(Number(m.adeudo_centavos || 0))}</div>
                <Badge variant="destructive">Vencido</Badge>
              </div>
            </div>
          ))}
          {lista.length === 0 && <p className="py-4 text-center text-sm text-slate-500">No hay pagos vencidos en este campus.</p>}
        </CardContent>
      </Card>
    </div>
  );
}
