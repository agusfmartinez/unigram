import { useMemo, useState } from "react";
import { ClipboardList, ChevronDown } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { EmptyState } from "@/components/EmptyState";
import { StatusBadge } from "@/components/StatusBadge";
import { VistaToggle, type Vista } from "@/components/VistaToggle";
import { cn } from "@/lib/utils";
import { notaColorVar, estaAprobada, colorPromedio } from "@/lib/estado";
import { categoriaAcaDe } from "@/lib/creditos";
import { useActiveCarrera, useAppStore } from "@/store/useAppStore";
import type { EstadoMateria, Nota } from "@/types";

interface Logro {
  id: string;
  codigo: string;
  nombre: string;
  fecha: string;
  estado: EstadoMateria;
  nota: Nota;
  /** Si es una actividad ACA: etiqueta ("ACA · UC · 6 cr"). No cuenta en promedio ni conteo. */
  aca?: string;
}

const fechaKey = (f: string) => f.split("/").reverse().join("");
const mesDe = (f: string) => parseInt(f.split("/")[1] ?? "0", 10);
// 1er cuatrimestre: abril–julio (4-7). 2do: agosto–diciembre (8-12).
const cuatriDe = (f: string) => (mesDe(f) >= 8 ? "2do cuatrimestre" : "1er cuatrimestre");

function resumen(todos: Logro[]) {
  // Las ACA se muestran en el timeline pero no son materias del plan.
  const items = todos.filter((i) => !i.aca);
  const notas = items.map((i) => i.nota).filter((n): n is number => typeof n === "number");
  const prom = notas.length > 0 ? (notas.reduce((s, n) => s + n, 0) / notas.length).toFixed(2) : "—";
  return { count: items.length, prom };
}

/** Contenedor con altura animada (abre/cierra con grid-rows). */
function Colapsable({ abierto, children }: { abierto: boolean; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        "grid transition-all duration-300 ease-in-out",
        abierto ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
      )}
    >
      <div className="overflow-hidden">{children}</div>
    </div>
  );
}

export function HistoriaAcademica({ onNavigate }: { onNavigate?: (p: "plan") => void }) {
  const carrera = useActiveCarrera();
  const setFocusMateria = useAppStore((s) => s.setFocusMateria);
  // Ir al Plan de Estudios y resaltar la materia.
  const irAPlan = (codigo: string) => {
    setFocusMateria(codigo);
    onNavigate?.("plan");
  };
  // Claves colapsadas: "2025" (año) o "2025|1er cuatrimestre" (cuatrimestre).
  const [colapsados, setColapsados] = useState<Set<string>>(new Set());
  const [vista, setVista] = useState<Vista>("carrera");
  const [filtro, setFiltro] = useState<"todas" | "aprobado" | "equivalencia">("todas");

  const hayTecnico = (carrera?.materias ?? []).some((m) => m.esPrincipal && m.tituloIntermedio);
  const verTecnico = hayTecnico && vista === "tecnico";
  const enVista = (m: { esPrincipal: boolean; tituloIntermedio?: boolean }) =>
    m.esPrincipal && (!verTecnico || !!m.tituloIntermedio);

  const principalesTotal = (carrera?.materias ?? []).filter(enVista).length;

  const logros = useMemo<Logro[]>(() => {
    return (carrera?.materias ?? [])
      .filter((m) => m.esPrincipal && (!verTecnico || m.tituloIntermedio) && estaAprobada(m.estado))
      .map((m) => ({ id: m.id, codigo: m.codigo, nombre: m.nombre, fecha: m.fecha ?? "", estado: m.estado, nota: m.nota }));
  }, [carrera, verTecnico]);

  // Actividades ACA aprobadas (créditos SACAU): van al timeline con etiqueta.
  const acas = useMemo<Logro[]>(() => {
    return (carrera?.materias ?? [])
      .filter((m) => !m.esPrincipal && estaAprobada(m.estado))
      .map((m) => {
        const cat = m.categoriaAca ?? categoriaAcaDe(m.codigo);
        const cr = m.creditos ? ` · ${String(m.creditos).replace(".", ",")} cr` : "";
        return {
          id: m.id,
          codigo: m.codigo,
          nombre: m.nombre.replace(/^ACA:?\s*/i, ""),
          fecha: m.fecha ?? "",
          estado: m.estado,
          nota: m.nota,
          aca: `ACA${cat ? ` · ${cat}` : ""}${cr}`,
        };
      });
  }, [carrera]);

  const { porAnio, promedio, pct, calificaciones } = useMemo(() => {
    const map = new Map<string, Logro[]>();
    const pasa = (l: Logro) => filtro === "todas" || l.estado === filtro;
    for (const l of [...logros, ...acas].filter(pasa)) {
      const y = l.fecha?.split("/")[2] || "Sin fecha";
      if (!map.has(y)) map.set(y, []);
      map.get(y)!.push(l);
    }
    const years = [...map.keys()].sort((a, b) => {
      if (a === "Sin fecha") return 1;
      if (b === "Sin fecha") return -1;
      return b.localeCompare(a);
    });
    const porAnio = years.map((year) => {
      const items = map.get(year)!.sort((a, b) => fechaKey(b.fecha).localeCompare(fechaKey(a.fecha)));
      const c1 = items.filter((l) => l.fecha && cuatriDe(l.fecha) === "1er cuatrimestre");
      const c2 = items.filter((l) => l.fecha && cuatriDe(l.fecha) === "2do cuatrimestre");
      const sinFecha = items.filter((l) => !l.fecha);
      return { year, items, c1, c2, sinFecha };
    });

    const notas = logros.map((l) => l.nota).filter((n): n is number => typeof n === "number");
    const promedio =
      notas.length > 0 ? (notas.reduce((s, n) => s + n, 0) / notas.length).toFixed(2) : "—";
    const pct = principalesTotal > 0 ? Math.round((logros.length / principalesTotal) * 100) : 0;
    return { porAnio, promedio, pct, calificaciones: notas.length };
  }, [logros, acas, principalesTotal, filtro]);

  const cuantas = (e: EstadoMateria) => [...logros, ...acas].filter((l) => l.estado === e).length;
  const hayEquivalencias = cuantas("equivalencia") > 0;

  const toggle = (y: string) =>
    setColapsados((prev) => {
      const s = new Set(prev);
      if (s.has(y)) s.delete(y);
      else s.add(y);
      return s;
    });

  if (!carrera) {
    return (
      <EmptyState
        icon={ClipboardList}
        title="Sin carrera activa"
        text="Agregá tu carrera y tu historia académica desde Mis datos."
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        {hayTecnico && <VistaToggle value={vista} onChange={setVista} />}
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <StatCard
            title="Materias aprobadas"
            value={logros.length}
            sub={`de ${principalesTotal} ${verTecnico ? "del título intermedio" : "del plan"}`}
            color="var(--aprobado)"
          />
          <StatCard
            title={verTecnico ? "Promedio título intermedio" : "Promedio general"}
            value={promedio}
            sub={`sobre ${calificaciones} calificaciones`}
            color={calificaciones > 0 ? colorPromedio(parseFloat(promedio)) : undefined}
          />
          <StatCard
            title={verTecnico ? "Avance título intermedio" : "Avance de carrera"}
            value={`${pct}%`}
            className="col-span-2 sm:col-span-1"
          >
            <div className="mt-3">
              <Progress value={pct} />
            </div>
          </StatCard>
        </div>
      </div>

      {hayEquivalencias && logros.length > 0 && (
        <div role="tablist" aria-label="Filtrar materias" className="inline-flex rounded-lg border bg-muted/40 p-0.5 text-sm">
          {([
            ["todas", "Todas", logros.length + acas.length],
            ["aprobado", "Aprobadas", cuantas("aprobado")],
            ["equivalencia", "Equivalencias", cuantas("equivalencia")],
          ] as const).map(([id, label, n]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={filtro === id}
              onClick={() => setFiltro(id)}
              className={cn(
                "rounded-md px-3 py-1.5 font-medium whitespace-nowrap transition-colors",
                filtro === id ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {label} <span className="tabular-nums text-muted-foreground">{n}</span>
            </button>
          ))}
        </div>
      )}

      {logros.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="Sin materias completadas"
          text="Importá tu historia académica desde Mis datos para completar notas y fechas."
        />
      ) : (
        porAnio.map(({ year, items, c1, c2, sinFecha }) => {
          const colapsado = colapsados.has(year);
          const rAnio = resumen(items);
          const rC1 = resumen(c1);
          const rC2 = resumen(c2);
          return (
            <Card key={year}>
              <CardHeader
                className="flex cursor-pointer flex-row items-center justify-between gap-3 space-y-0"
                onClick={() => toggle(year)}
              >
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-sm font-semibold">
                    {year === "Sin fecha" ? "Sin fecha" : `Año ${year}`}
                  </span>
                  <Badge variant="secondary">{rAnio.count}</Badge>
                </div>
                <button
                  className="shrink-0 rounded-md p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                  title={colapsado ? "Abrir" : "Colapsar"}
                >
                  <ChevronDown
                    className={cn("size-4 transition-transform duration-300 ease-in-out", colapsado && "-rotate-90")}
                  />
                </button>
              </CardHeader>
              <Colapsable abierto={!colapsado}>
                  <CardContent>
                    <div className="grid gap-6 lg:grid-cols-[1fr_240px]">
                      {/* Timeline por cuatrimestre (cada uno colapsable) */}
                      <div className="space-y-2">
                        {[
                          { label: "2do cuatrimestre", data: c2 },
                          { label: "1er cuatrimestre", data: c1 },
                          { label: "Sin fecha", data: sinFecha },
                        ]
                          .filter((g) => g.data.length > 0)
                          .map((g) => {
                            const clave = `${year}|${g.label}`;
                            const cerrado = colapsados.has(clave);
                            const r = resumen(g.data);
                            return (
                              <div key={g.label} className="rounded-lg border">
                                <button
                                  type="button"
                                  onClick={() => toggle(clave)}
                                  aria-expanded={!cerrado}
                                  className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-muted/40"
                                >
                                  <span className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                                    <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                                      {g.label}
                                    </span>
                                    <span className="text-xs text-muted-foreground">
                                      {r.count} {r.count === 1 ? "materia" : "materias"}
                                      {r.prom !== "—" && (
                                        <>
                                          {" · prom "}
                                          <strong style={{ color: colorPromedio(parseFloat(r.prom)) }}>
                                            {r.prom}
                                          </strong>
                                        </>
                                      )}
                                    </span>
                                  </span>
                                  <ChevronDown
                                    className={cn(
                                      "size-4 shrink-0 text-muted-foreground transition-transform duration-300",
                                      cerrado && "-rotate-90",
                                    )}
                                  />
                                </button>
                                <Colapsable abierto={!cerrado}>
                                  <div className="px-3 pt-2">
                                    <Timeline items={g.data} onMateria={onNavigate ? irAPlan : undefined} />
                                  </div>
                                </Colapsable>
                              </div>
                            );
                          })}
                      </div>

                      {/* Métricas por año / cuatrimestre */}
                      <div className="space-y-3">
                        <MetricBox titulo={`Año ${year}`} count={rAnio.count} prom={rAnio.prom} destacado />
                        {c2.length > 0 && (
                          <MetricBox titulo="2do cuatrimestre" count={rC2.count} prom={rC2.prom} />
                        )}
                        {c1.length > 0 && (
                          <MetricBox titulo="1er cuatrimestre" count={rC1.count} prom={rC1.prom} />
                        )}
                      </div>
                    </div>
                  </CardContent>
              </Colapsable>
            </Card>
          );
        })
      )}
    </div>
  );
}

function Timeline({ items, onMateria }: { items: Logro[]; onMateria?: (codigo: string) => void }) {
  return (
    <div className="flex flex-col">
      {items.map((l, i) => {
        // ACA sin nota numérica ("C" = cumplido): check verde en vez de "≈".
        const acaSinNota = !!l.aca && typeof l.nota !== "number";
        const color = acaSinNota
          ? "var(--aprobado)"
          : l.estado === "equivalencia"
            ? "var(--warning)"
            : notaColorVar(l.nota);
        return (
          <div key={`${l.id}-${i}`} className="flex gap-4">
            <div className="flex flex-col items-center">
              <div className="mt-1.5 size-2.5 shrink-0 rounded-full" style={{ background: color }} />
              {i < items.length - 1 && <div className="my-1 min-h-5 w-0.5 flex-1 bg-border" />}
            </div>
            <div className="flex-1 pb-4">
              <div className="flex items-center gap-3">
                <span
                  className="flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-bold"
                  style={{ color, background: `color-mix(in srgb, ${color} 15%, transparent)` }}
                >
                  {acaSinNota ? "✓" : (l.nota ?? "≈")}
                </span>
                <div>
                  {onMateria && !l.aca ? (
                    <button
                      type="button"
                      onClick={() => onMateria(l.codigo)}
                      title="Ver en el plan de estudios"
                      className="text-left text-sm font-semibold underline-offset-2 hover:text-primary hover:underline"
                    >
                      {l.nombre}
                    </button>
                  ) : (
                    <div className="text-sm font-semibold">{l.nombre}</div>
                  )}
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    {l.fecha || "sin fecha"}
                    {l.aca ? (
                      <Badge variant="outline" className="bg-muted text-muted-foreground">
                        {l.aca}
                      </Badge>
                    ) : (
                      <StatusBadge estado={l.estado} />
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function MetricBox({
  titulo,
  count,
  prom,
  destacado = false,
}: {
  titulo: string;
  count: number;
  prom: string;
  destacado?: boolean;
}) {
  return (
    <div
      className={cn(
        "rounded-lg border p-3",
        destacado ? "border-primary/20 bg-primary/5" : "bg-muted/30",
      )}
    >
      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        {titulo}
      </div>
      <div className="mt-1 flex items-baseline justify-between">
        <span className="text-sm">
          <strong className="text-lg">{count}</strong> materias
        </span>
        <span className="text-sm text-muted-foreground">
          prom{" "}
          <strong style={{ color: prom === "—" ? undefined : colorPromedio(parseFloat(prom)) }}>
            {prom}
          </strong>
        </span>
      </div>
    </div>
  );
}

function StatCard({
  title,
  value,
  sub,
  color,
  children,
  className,
}: {
  title: string;
  value?: React.ReactNode;
  sub?: React.ReactNode;
  color?: string;
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <Card className={className}>
      <CardHeader className="pb-2">
        <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {value !== undefined && (
          <div className="text-3xl font-bold leading-none" style={color ? { color } : undefined}>
            {value}
          </div>
        )}
        {sub && <div className="mt-1 text-xs text-muted-foreground">{sub}</div>}
        {children}
      </CardContent>
    </Card>
  );
}
