import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Check, ChevronsUpDown } from "lucide-react";
import { cn } from "@/lib/utils";

export interface StudentOption {
  id: number;
  nombre_completo?: string | null;
  grado?: string | null;
  grupo?: string | null;
  id_referencia?: string | null;
}

/** Quita acentos y pasa a minúsculas para que "jose" encuentre "José". */
const normalizar = (texto: string) => texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const etiqueta = (s: StudentOption) =>
  `${s.nombre_completo || "Alumno sin nombre"}${s.grado ? ` — ${s.grado}${s.grupo ? ` ${s.grupo}` : ""}` : ""}`;

interface Props {
  students: StudentOption[];
  /** id del alumno elegido, como texto; "" si no hay. */
  value: string;
  onChange: (id: string) => void;
  /** id del botón, para enlazarlo con su <Label htmlFor>. */
  id?: string;
  placeholder?: string;
  /** Texto cuando la lista está vacía (por ejemplo, "No hay alumnos con cargos pendientes"). */
  emptyText?: string;
  isLoading?: boolean;
  /** Si la carga falló, se muestra en lugar de una lista vacía engañosa. */
  errorText?: string;
  disabled?: boolean;
  /** Si se da, cada opción lleva data-testid="<prefijo>-<id>". */
  testIdPrefix?: string;
}

/** Selector de alumno con buscador: filtra por nombre, grado, grupo o matrícula, sin distinguir acentos. */
export function StudentCombobox({
  students, value, onChange, id, placeholder = "Buscar alumno…", emptyText = "No hay alumnos para mostrar",
  isLoading, errorText, disabled, testIdPrefix,
}: Props) {
  const [open, setOpen] = useState(false);
  const elegido = students.find((s) => String(s.id) === value);
  const sinLista = isLoading || Boolean(errorText) || students.length === 0;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          className="w-full justify-between font-normal"
        >
          <span className={cn("truncate", !elegido && "text-slate-500")}>{elegido ? etiqueta(elegido) : placeholder}</span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[--radix-popover-trigger-width] min-w-72 p-0" align="start">
        <Command
          filter={(valor, busqueda) => (normalizar(valor).includes(normalizar(busqueda).trim()) ? 1 : 0)}
        >
          <CommandInput placeholder="Escribe nombre, grado o matrícula…" />
          <CommandList>
            {isLoading && <div className="py-6 text-center text-sm text-slate-500">Cargando alumnos…</div>}
            {!isLoading && errorText && <div role="alert" className="py-6 px-3 text-center text-sm text-red-700">{errorText}</div>}
            {!isLoading && !errorText && students.length === 0 && (
              <div className="py-6 px-3 text-center text-sm text-slate-500">{emptyText}</div>
            )}
            {!sinLista && <CommandEmpty>Ningún alumno coincide con la búsqueda</CommandEmpty>}
            {!sinLista && students.map((s) => (
              <CommandItem
                key={s.id}
                value={`${etiqueta(s)} ${s.id_referencia ?? ""} ${s.id}`}
                data-testid={testIdPrefix ? `${testIdPrefix}-${s.id}` : undefined}
                onSelect={() => { onChange(String(s.id)); setOpen(false); }}
              >
                <Check className={cn("mr-2 h-4 w-4", String(s.id) === value ? "opacity-100" : "opacity-0")} />
                <span className="truncate">{etiqueta(s)}</span>
                {s.id_referencia && <span className="ml-auto pl-2 text-xs text-slate-500">{s.id_referencia}</span>}
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
