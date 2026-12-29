import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { useAcademicFilter, generateCiclosList, getCurrentCiclo } from "@/hooks/use-academic-filter";
import { Calendar, GraduationCap, User, Settings, CalendarDays, BotMessageSquare } from "lucide-react";
import { useLocation } from "wouter";
import GlobalSearch from "@/components/GlobalSearch";
import BackToDashboardButton from "@/components/back-to-dashboard-button";

const PERIODOS = [
  { value: "hoy",    label: "Hoy"         },
  { value: "semana", label: "Esta semana"  },
  { value: "mes",    label: "Este mes"     },
  { value: "ciclo",  label: "Este ciclo"   },
];

export default function Header() {
  const { user, guardian } = useAuth();
  const { selectedCiclo, selectedNivel, selectedPeriodo, setSelectedCiclo, setSelectedNivel, setSelectedPeriodo } = useAcademicFilter();
  const [location, setLocation] = useLocation();

  // En Alumnos y Familias los filtros viven dentro de la página; no duplicar en el header
  const hidePageFilters = location === "/estudiantes" || location === "/familias";
  // Ciclo, Nivel y Período solo los lee el Dashboard; en el resto de las pantallas no hacen nada o chocan con sus filtros propios
  const mostrarFiltrosAcademicos = location === "/" || location === "/admin";

  const ciclosEscolares = generateCiclosList();

  const nivelesEscolares = [
    { value: "all", label: "Todos los niveles" },
    { value: "KINDER", label: "Kinder" },
    { value: "PRIMARIA", label: "Primaria" },
    { value: "SECUNDARIA", label: "Secundaria" },
    { value: "BACHILLERATO", label: "Bachillerato" }
  ];

  return (
    <header className="bg-white border-b border-slate-200 h-16 flex-shrink-0">
      <div className="px-6 py-3 flex items-center justify-end h-full">
        <div className="flex items-center gap-4">
          {/* Ciclo, Nivel y Período solo aparecen donde tienen efecto (Dashboard) */}
          {mostrarFiltrosAcademicos && <>
            {/* Selector de Ciclo Escolar */}
            <div className="flex items-center gap-2">
              <Calendar className="hidden 2xl:block w-4 h-4 text-slate-500" />
              <span className="hidden 2xl:inline text-xs text-slate-600">Ciclo:</span>
              <Select value={selectedCiclo} onValueChange={setSelectedCiclo}>
                <SelectTrigger className="w-32 h-8 text-xs" aria-label="Ciclo escolar">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ciclosEscolares.map(ciclo => (
                    <SelectItem key={ciclo} value={ciclo} className="text-xs">
                      {ciclo}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Selector de Nivel Escolar */}
            <div className="flex items-center gap-2">
              <GraduationCap className="hidden 2xl:block w-4 h-4 text-slate-500" />
              <span className="hidden 2xl:inline text-xs text-slate-600">Nivel:</span>
              <Select value={selectedNivel} onValueChange={setSelectedNivel}>
                <SelectTrigger className="w-36 h-8 text-xs" aria-label="Nivel escolar">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {nivelesEscolares.map(nivel => (
                    <SelectItem key={nivel.value} value={nivel.value} className="text-xs">
                      {nivel.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Selector de Período */}
            <div className="flex items-center gap-2">
              <CalendarDays className="hidden 2xl:block w-4 h-4 text-slate-500" />
              <span className="hidden 2xl:inline text-xs text-slate-600">Período:</span>
              <Select value={selectedPeriodo} onValueChange={setSelectedPeriodo}>
                <SelectTrigger className="w-32 h-8 text-xs" aria-label="Período">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PERIODOS.map(p => (
                    <SelectItem key={p.value} value={p.value} className="text-xs">
                      {p.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

          </>}

          {/* Buscador universal: se oculta en páginas que tienen su propio buscador */}
          {!hidePageFilters && <GlobalSearch />}

          {/* Botón del Asistente EduPay */}
          <BackToDashboardButton allowFetch />

          <button
            onClick={() => window.dispatchEvent(new CustomEvent('assistant:toggle'))}
            className="relative flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 active:scale-95 text-white text-xs font-medium transition-all shadow-sm"
            title="Asistente EduPay"
            aria-label="Abrir asistente EduPay"
          >
            <BotMessageSquare className="w-3.5 h-3.5" />
            Asistente
          </button>

          <Button
            variant="ghost"
            size="sm"
            className="text-right p-2 hover:bg-slate-100 rounded-lg transition-colors"
            onClick={() => setLocation('/profile')}
          >
            <div className="flex items-center gap-3">
              {/* Profile Photo */}
              <div className="w-8 h-8 bg-slate-200 rounded-full flex items-center justify-center overflow-hidden">
                {(user?.foto_url || guardian?.foto_url) ? (
                  <img 
                    src={user?.foto_url || guardian?.foto_url} 
                    alt="Profile" 
                    className="w-full h-full object-cover" 
                  />
                ) : (
                  <User className="w-4 h-4 text-slate-500" />
                )}
              </div>
              
              {/* User Info */}
              <div className="text-right">
                <p className="text-sm font-medium text-slate-900">
                  {user?.email || guardian?.email || "Sin correo"}
                </p>
                <p className="text-xs text-slate-500">
                  {user ? (user.role === 'administrador_general' ? 'Administrador General' : 
                          user.role === 'administrador_campus' ? 'Administrador Campus' :
                          user.role === 'contador_general' ? 'Contador General' :
                          user.role === 'auxiliar_contable' ? 'Auxiliar Contable' :
                          user.role === 'admisiones' ? 'Admisiones' :
                          user.role === 'asistente' ? 'Asistente' :
                          'Administrador') : "Padre/Tutor"}
                </p>
              </div>

              {/* Settings Icon */}
              <Settings className="w-4 h-4 text-slate-400" />
            </div>
          </Button>
        </div>
      </div>
    </header>
  );
}