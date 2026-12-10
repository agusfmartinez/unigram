import { cn } from "@/lib/utils";

export type Vista = "carrera" | "tecnico";

const OPCIONES: [Vista, string][] = [
  ["carrera", "Carrera completa"],
  ["tecnico", "Título intermedio"],
];

/** Selector segmentado: ver métricas de la carrera completa o del título intermedio. */
export function VistaToggle({
  value,
  onChange,
  className,
}: {
  value: Vista;
  onChange: (v: Vista) => void;
  className?: string;
}) {
  return (
    <div
      role="tablist"
      aria-label="Ver datos de"
      className={cn("inline-flex rounded-lg border bg-muted/40 p-0.5 text-sm", className)}
    >
      {OPCIONES.map(([id, label]) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={value === id}
          onClick={() => onChange(id)}
          className={cn(
            "rounded-md px-3 py-1.5 font-medium whitespace-nowrap transition-colors",
            value === id
              ? "bg-background text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
