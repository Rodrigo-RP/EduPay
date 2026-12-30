// Centro de Comandos del Contador — pantalla de trabajo diario
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useLocation } from "wouter";
import {
  CheckCircle, FileText, CreditCard, Users, TrendingDown, TrendingUp, Calendar, Zap,
  ArrowRight, RefreshCw, Bell, DollarSign, BarChart3, HandshakeIcon, Receipt, Lock,
} from "lucide-react";
import { hasPermission, MODULES, ACTIONS, type UserRole } from "@shared/permissions";

// Cada cifra llega como número o como null cuando el rol no tiene permiso para verla (nunca se sustituye por otra cifra).
interface ResumenComandos {
  facturado_mes: number | null;
  cobrado_mes: number | null;
  tasa_cobro: number | null;
  mora: number | null;
  estudiantes: number | null;
  spei_pendientes: number | null;
  cfdi_pendientes: number | null;
  deudores_criticos: number | null;
  cuotas_vencidas: number | null;
  becas_por_vencer: number | null;
}

const pesos = (centavos: number | null) =>
  centavos == null ? null : `$${(centavos / 100).toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const porcentaje = (n: number | null) => (n == null ? null : `${n}%`);

export default function CentroComandos() {
  const { user } = useAuth();
  const [, setLocation] = useLocation();
  const userRole = (user?.role as UserRole) || "asistente";

  // El campus sale de la sesión en el servidor; la pantalla no manda campus.
  const { data: comandos, isLoading, refetch } = useQuery<{ resumen: ResumenComandos }>({
    queryKey: ["/api/dashboard/comandos"],
    refetchInterval: 60000,
  });

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full" />
      </div>
    );
  }

  const hoy = new Date().toLocaleDateString("es-MX", { weekday: "long", year: "numeric", month: "long", day: "numeric" });
  const resumen = comandos?.resumen;

  const kpis = [
    { id: "facturado", label: "Facturado este mes (cargos emitidos)", value: pesos(resumen?.facturado_mes ?? null), icon: DollarSign, color: "text-green-600", bg: "bg-green-50" },
    { id: "tasa-cobro", label: "Tasa de cobro", value: porcentaje(resumen?.tasa_cobro ?? null), icon: TrendingUp, color: "text-blue-600", bg: "bg-blue-50" },
    { id: "mora", label: "Índice de mora (ciclo vigente)", value: porcentaje(resumen?.mora ?? null), icon: TrendingDown, color: "text-red-600", bg: "bg-red-50" },
    { id: "estudiantes", label: "Estudiantes activos", value: resumen?.estudiantes == null ? null : String(resumen.estudiantes), icon: Users, color: "text-purple-600", bg: "bg-purple-50" },
  ];

  // Una tarea con cantidad null es una tarea que este rol no puede ver: se muestra como tal, no como atendida.
  const tareas: Array<{ tipo: string; label: string; cantidad: number | null; ruta: string; urgencia: "critico" | "importante" | "normal" }> = [
    { tipo: "conciliacion", label: "Movimientos bancarios sin conciliar", cantidad: resumen?.spei_pendientes ?? null, ruta: "/caja-conciliacion?tab=conciliacion", urgencia: "importante" },
    { tipo: "cfdi", label: "Pagos pendientes de timbrar CFDI", cantidad: resumen?.cfdi_pendientes ?? null, ruta: "/fiscal-contable?tab=timbrado-lote", urgencia: (resumen?.cfdi_pendientes ?? 0) > 10 ? "critico" : "importante" },
    { tipo: "deudores", label: "Alumnos con 30+ días de adeudo", cantidad: resumen?.deudores_criticos ?? null, ruta: "/reporte-riesgo", urgencia: "critico" },
    { tipo: "planes", label: "Cuotas de convenio vencidas", cantidad: resumen?.cuotas_vencidas ?? null, ruta: "/planes-pago", urgencia: "importante" },
    { tipo: "becas", label: "Becas por vencer este mes", cantidad: resumen?.becas_por_vencer ?? null, ruta: "/becas", urgencia: "importante" },
  ];

  // Mismos permisos que el menú lateral: no se ofrece un acceso a una pantalla que el rol no puede abrir.
  const accesos = [
    { icon: CreditCard, label: "Conciliación bancaria", ruta: "/caja-conciliacion?tab=conciliacion", color: "bg-blue-600 hover:bg-blue-700", modulo: MODULES.RECEIVABLES },
    { icon: Receipt, label: "Timbrado masivo CFDI", ruta: "/fiscal-contable?tab=timbrado-lote", color: "bg-purple-600 hover:bg-purple-700", modulo: MODULES.FISCAL },
    { icon: TrendingDown, label: "Riesgo", ruta: "/reporte-riesgo", color: "bg-red-600 hover:bg-red-700", modulo: MODULES.RECEIVABLES },
    { icon: HandshakeIcon, label: "Planes de pago", ruta: "/planes-pago", color: "bg-amber-600 hover:bg-amber-700", modulo: MODULES.RECEIVABLES },
    { icon: Users, label: "Motor de becas", ruta: "/becas", color: "bg-green-600 hover:bg-green-700", modulo: MODULES.SCHOLARSHIPS },
    { icon: Calendar, label: "Calendario fiscal", ruta: "/calendario-financiero", color: "bg-teal-600 hover:bg-teal-700", modulo: MODULES.FISCAL },
    { icon: BarChart3, label: "Reporte consejo", ruta: "/reporte-consejo", color: "bg-indigo-600 hover:bg-indigo-700", modulo: MODULES.FINANCIAL },
    { icon: FileText, label: "Cuentas por cobrar", ruta: "/cuentas-por-cobrar", color: "bg-slate-600 hover:bg-slate-700", modulo: MODULES.RECEIVABLES },
  ].filter(a => hasPermission(userRole, a.modulo, ACTIONS.READ));

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Zap className="w-6 h-6 text-amber-500" />
            Centro de Comandos
          </h1>
          <p className="text-slate-500 text-sm mt-1 capitalize">{hoy}</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => refetch()} className="gap-2">
          <RefreshCw className="w-4 h-4" /> Actualizar
        </Button>
      </div>

      {/* KPIs rápidos */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {kpis.map(kpi => (
          <Card key={kpi.id} className={`${kpi.bg} border-0`} data-testid={`kpi-${kpi.id}`}>
            <CardContent className="p-4 flex items-center gap-3">
              <div className="p-2 rounded-lg bg-white">
                <kpi.icon className={`w-5 h-5 ${kpi.color}`} />
              </div>
              <div>
                <p className="text-xs text-slate-500">{kpi.label}</p>
                {kpi.value == null
                  ? <p className="text-sm font-medium text-slate-500 flex items-center gap-1"><Lock className="w-3 h-3" /> Sin permiso</p>
                  : <p className={`text-xl font-bold ${kpi.color}`}>{kpi.value}</p>}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Tareas del día */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Bell className="w-4 h-4 text-amber-500" />
              Tareas urgentes de hoy
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {tareas.map(t => {
              const sinPermiso = t.cantidad == null;
              return (
                <div
                  key={t.tipo}
                  data-testid={`tarea-${t.tipo}`}
                  data-cantidad={sinPermiso ? "sin-permiso" : String(t.cantidad)}
                  className={`flex items-center justify-between p-3 rounded-lg border transition-colors ${
                    sinPermiso ? "border-slate-200 bg-slate-50 opacity-70" :
                    "cursor-pointer hover:bg-slate-50 " + (
                      t.urgencia === "critico" && t.cantidad! > 0 ? "border-red-200 bg-red-50" :
                      t.urgencia === "importante" && t.cantidad! > 0 ? "border-amber-200 bg-amber-50" :
                      "border-slate-200")
                  }`}
                  onClick={sinPermiso ? undefined : () => setLocation(t.ruta)}
                >
                  <div className="flex items-center gap-3">
                    <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-sm ${
                      sinPermiso ? "bg-slate-200 text-slate-500" :
                      t.cantidad === 0 ? "bg-green-100 text-green-700" :
                      t.urgencia === "critico" ? "bg-red-100 text-red-700" :
                      "bg-amber-100 text-amber-700"
                    }`}>
                      {sinPermiso ? <Lock className="w-4 h-4" /> : t.cantidad === 0 ? <CheckCircle className="w-4 h-4" /> : t.cantidad}
                    </div>
                    <div>
                      <span className="text-sm font-medium text-slate-700">{t.label}</span>
                      {sinPermiso && <p className="text-xs text-slate-500">Sin permiso para ver este dato</p>}
                    </div>
                  </div>
                  {!sinPermiso && <ArrowRight className="w-4 h-4 text-slate-400" />}
                </div>
              );
            })}
          </CardContent>
        </Card>

        {/* Accesos rápidos */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Zap className="w-4 h-4 text-blue-500" />
              Accesos rápidos
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-3">
              {accesos.map(item => (
                <Button
                  key={item.ruta}
                  className={`h-auto py-3 flex-col gap-1 text-white ${item.color}`}
                  onClick={() => setLocation(item.ruta)}
                >
                  <item.icon className="w-5 h-5" />
                  <span className="text-xs leading-tight text-center">{item.label}</span>
                </Button>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
