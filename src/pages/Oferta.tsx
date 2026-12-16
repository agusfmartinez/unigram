import { useEffect, useMemo, useState } from "react";
import { CalendarCheck, CalendarClock, CalendarDays, Copy, Plus, Search, Trash2, X } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/EmptyState";
import { CargarOfertaDialog } from "@/components/oferta/CargarOfertaDialog";
import { cn } from "@/lib/utils";
import { estaAprobada, habilitaCursar } from "@/lib/estado";
import { useActiveCarrera, useAppStore } from "@/store/useAppStore";
import { nombreCuatrimestre, ofertasDePlan, useCatalogo } from "@/store/useCatalogo";
import type { ComisionOferta, EscenarioSim, Franja, Materia, Turno } from "@/types";

// Simulador de inscripción: elegís una comisión por materia de la oferta del
// cuatrimestre y se arma la semana. Los armados (escenarios) se guardan en la
// carrera del usuario, así se sincronizan con su cuenta.

const DIAS = ["", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const DIAS_CORTOS = ["", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
type TurnoFiltro = "todos" | "m" | "t" | "n";

/** Turno de la comisión: el de la planilla; si no trae, por la hora de inicio. */
function turnoDe(c: ComisionOferta): "m" | "t" | "n" | null {
  const t = c.turno.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
  if (t.startsWith("m")) return "m";
  if (t.startsWith("t")) return "t";
  if (t.startsWith("n")) return "n";
  const inicio = c.franjas.map((f) => f.inicio).sort()[0];
  if (!inicio) return null;
  const h = Number(inicio.split(":")[0]);
  return h < 13 ? "m" : h < 18 ? "t" : "n";
}

const COLORES = [
  "var(--primary)",
  "var(--chart-blue)",
  "var(--chart-purple)",
  "var(--chart-yellow)",
  "var(--chart-red)",
];
const HORA_PX = 44;

const minutos = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + (m || 0);
};
const horaCorta = (hhmm: string) => (hhmm.endsWith(":00") ? String(Number(hhmm.slice(0, 2))) : hhmm);
const franjaTexto = (f: Franja) => `${DIAS_CORTOS[f.dia]} ${horaCorta(f.inicio)}–${horaCorta(f.fin)}`;
const nuevoId = () => Math.random().toString(36).slice(2, 9);
const ESCENARIO_INICIAL: EscenarioSim = { id: "a", nombre: "Plan 1", seleccion: {} };
/** Alternativas por cuatrimestre. Se muestran numeradas por posición: Plan 1, 2, 3. */
const MAX_ESCENARIOS = 3;
const TURNO_DE: Record<"m" | "t" | "n", Turno> = { m: "manana", t: "tarde", n: "noche" };

interface Bloque {
  codigo: string;
  nombre: string;
  comision: string;
  docente?: string;
  franja: Franja;
  ini: number;
  fin: number;
  color: string;
  choca: boolean;
  carril: number;
  carriles: number;
}

/** Ubica los bloques de un día en carriles para que los que se pisan no se tapen. */
function acomodar(bloques: Omit<Bloque, "carril" | "carriles" | "choca">[]): Bloque[] {
  const orden = [...bloques].sort((a, b) => a.ini - b.ini || a.fin - b.fin);
  const finCarril: number[] = [];
  const conCarril = orden.map((b) => {
    let c = finCarril.findIndex((f) => f <= b.ini);
    if (c < 0) c = finCarril.length;
    finCarril[c] = b.fin;
    return { ...b, carril: c };
  });
  return conCarril.map((b) => ({
    ...b,
    choca: conCarril.some((o) => o !== b && o.ini < b.fin && b.ini < o.fin),
    carriles: finCarril.length,
  }));
}

export function Oferta({ onNavigate }: { onNavigate?: (p: "plan" | "dashboard") => void }) {
  const carrera = useActiveCarrera();
  const setSimulaciones = useAppStore((s) => s.setSimulaciones);
  const updateMateria = useAppStore((s) => s.updateMateria);
  const updateCursada = useAppStore((s) => s.updateCursada);
  const setFocusMateria = useAppStore((s) => s.setFocusMateria);
  const [inscribiendo, setInscribiendo] = useState(false);
  const [inscripto, setInscripto] = useState<number | null>(null);
  const ofertasTodas = useCatalogo((s) => s.ofertas);
  const ofertas = useMemo(() => ofertasDePlan(ofertasTodas, carrera?.id), [ofertasTodas, carrera?.id]);
  const [ofertaId, setOfertaId] = useState("");
  const oferta = ofertas.find((o) => o.id === ofertaId) ?? ofertas[0];
  const plan = useCatalogo((s) => s.planes.find((p) => p.id === carrera?.id));
  const [cargando, setCargando] = useState(false);

  const [busqueda, setBusqueda] = useState("");
  const [soloCursables, setSoloCursables] = useState(true);
  const [suponerEnCurso, setSuponerEnCurso] = useState(true);
  const [turno, setTurno] = useState<TurnoFiltro>("todos");
  const [dia, setDia] = useState("todos");
  const [activoId, setActivoId] = useState("a");

  const escenarios = (oferta && carrera?.simulaciones?.[oferta.id]) || [ESCENARIO_INICIAL];
  const activo = escenarios.find((e) => e.id === activoId) ?? escenarios[0];
  useEffect(() => {
    if (!escenarios.some((e) => e.id === activoId)) setActivoId(escenarios[0].id);
  }, [escenarios, activoId]);

  const guardar = (lista: EscenarioSim[]) => {
    if (carrera && oferta) setSimulaciones(carrera.id, oferta.id, lista);
  };
  const actualizarActivo = (patch: Partial<EscenarioSim>) =>
    guardar(escenarios.map((e) => (e.id === activo.id ? { ...e, ...patch } : e)));

  // Materias del plan, por código.
  const materiaPorCodigo = useMemo(
    () => new Map((carrera?.materias ?? []).map((m) => [m.codigo, m])),
    [carrera],
  );

  // ¿Puede cursarla? Todas sus correlativas aprobadas (o en curso, si se supone
  // que las aprueba antes de la inscripción).
  const faltantesDe = useMemo(() => {
    const ok = (m?: Materia) =>
      !!m && (habilitaCursar(m.estado) || (suponerEnCurso && m.estado === "en_curso"));
    return (codigo: string): Materia[] =>
      (carrera?.correlatividades[codigo] ?? [])
        .map((c) => materiaPorCodigo.get(c) ?? ({ codigo: c, nombre: c, estado: "pendiente" } as Materia))
        .filter((m) => !ok(m));
  }, [carrera, materiaPorCodigo, suponerEnCurso]);

  // Oferta agrupada por materia del plan (las que no están en el plan no se muestran).
  const materias = useMemo(() => {
    const porCodigo = new Map<string, ComisionOferta[]>();
    for (const c of oferta?.comisiones ?? []) {
      if (!materiaPorCodigo.has(c.codigo)) continue;
      porCodigo.set(c.codigo, [...(porCodigo.get(c.codigo) ?? []), c]);
    }
    return [...porCodigo.entries()]
      .map(([codigo, comisiones]) => {
        const m = materiaPorCodigo.get(codigo)!;
        return {
          materia: m,
          comisiones: comisiones.sort((a, b) => a.comision.localeCompare(b.comision, "es", { numeric: true })),
          faltan: faltantesDe(codigo),
        };
      })
      .filter((x) => !estaAprobada(x.materia.estado))
      .sort(
        (a, b) =>
          (a.materia.anio ?? 99) - (b.materia.anio ?? 99) ||
          a.materia.nombre.localeCompare(b.materia.nombre),
      );
  }, [oferta, materiaPorCodigo, faltantesDe]);

  const q = busqueda.trim().toLowerCase();
  const visibles = materias
    .map((x) =>
      turno === "todos" && dia === "todos"
        ? x
        : {
            ...x,
            comisiones: x.comisiones.filter(
              (c) =>
                activo.seleccion[x.materia.codigo] === c.comision ||
                ((turno === "todos" || turnoDe(c) === turno) &&
                  (dia === "todos" || c.franjas.some((f) => f.dia === Number(dia)))),
            ),
          },
    )
    .filter(
      (x) =>
        x.comisiones.length > 0 &&
        (!soloCursables || x.faltan.length === 0 || activo.seleccion[x.materia.codigo]) &&
        (!q || x.materia.nombre.toLowerCase().includes(q) || x.materia.codigo.toLowerCase().includes(q)),
    );
  const principales = visibles.filter((x) => x.materia.esPrincipal);
  const electivas = visibles.filter((x) => !x.materia.esPrincipal);

  // Comisiones elegidas en el escenario activo, con su color.
  const elegidas = useMemo(() => {
    const out: { codigo: string; nombre: string; comision: ComisionOferta; color: string }[] = [];
    Object.entries(activo.seleccion).forEach(([codigo, com], i) => {
      const comision = oferta?.comisiones.find((c) => c.codigo === codigo && c.comision === com);
      if (!comision) return;
      out.push({
        codigo,
        nombre: materiaPorCodigo.get(codigo)?.nombre ?? comision.materia,
        comision,
        color: COLORES[i % COLORES.length],
      });
    });
    return out;
  }, [activo, oferta, materiaPorCodigo]);
  const colorDe = new Map(elegidas.map((e) => [e.codigo, e.color]));

  const bloquesPorDia = useMemo(() => {
    const map = new Map<number, Bloque[]>();
    for (let d = 1; d <= 6; d++) {
      map.set(
        d,
        acomodar(
          elegidas.flatMap((e) =>
            e.comision.franjas
              .filter((f) => f.dia === d)
              .map((f) => ({
                codigo: e.codigo,
                nombre: e.nombre,
                comision: e.comision.comision,
                docente: e.comision.docente,
                franja: f,
                ini: minutos(f.inicio),
                fin: minutos(f.fin),
                color: e.color,
              })),
          ),
        ),
      );
    }
    return map;
  }, [elegidas]);

  const todos = [...bloquesPorDia.values()].flat();
  const conChoque = new Set(todos.filter((b) => b.choca).map((b) => b.codigo));
  const horas = todos.reduce((n, b) => n + (b.fin - b.ini), 0) / 60;
  // La grilla se ajusta a lo elegido (con una hora de margen); vacía muestra 8–22.
  const desde = todos.length
    ? Math.max(0, Math.min(...todos.map((b) => Math.floor(b.ini / 60) * 60)) - 60)
    : 8 * 60;
  const hasta = todos.length
    ? Math.min(24 * 60, Math.max(...todos.map((b) => Math.ceil(b.fin / 60) * 60)) + 60)
    : 22 * 60;
  const dias = [1, 2, 3, 4, 5, ...((bloquesPorDia.get(6)?.length ?? 0) > 0 ? [6] : [])];

  const elegir = (codigo: string, comision: string) => {
    const sel = { ...activo.seleccion };
    if (sel[codigo] === comision) delete sel[codigo];
    else sel[codigo] = comision;
    actualizarActivo({ seleccion: sel });
  };

  const irAPlan = (codigo: string) => {
    setFocusMateria(codigo);
    onNavigate?.("plan");
  };

  // "Me inscribí": las materias del plan elegido pasan a en curso, con la
  // comisión, el docente, los días y el turno de la oferta.
  const inscribirme = () => {
    if (!carrera) return;
    for (const e of elegidas) {
      const m = materiaPorCodigo.get(e.codigo);
      if (!m) continue;
      if (m.estado !== "en_curso") updateMateria(carrera.id, m.id, { estado: "en_curso" });
      const dias = [...new Set(e.comision.franjas.map((f) => f.dia))].sort().map((d) => DIAS[d]);
      const t = turnoDe(e.comision);
      updateCursada(carrera.id, m.id, {
        comision: e.comision.comision,
        profesores: e.comision.docente || undefined,
        dias: dias.length ? dias : undefined,
        turno: t ? TURNO_DE[t] : undefined,
        finales: undefined,
      });
    }
    setInscribiendo(false);
    setInscripto(elegidas.length);
  };

  const agregarEscenario = (copiar: boolean) => {
    if (escenarios.length >= MAX_ESCENARIOS) return;
    const nuevo: EscenarioSim = {
      id: nuevoId(),
      nombre: `Plan ${escenarios.length + 1}`,
      seleccion: copiar ? { ...activo.seleccion } : {},
    };
    guardar([...escenarios, nuevo]);
    setActivoId(nuevo.id);
  };
  const borrarEscenario = () => {
    const resto = escenarios.filter((e) => e.id !== activo.id);
    guardar(resto.length > 0 ? resto : [ESCENARIO_INICIAL]);
  };

  if (!carrera) {
    return (
      <EmptyState
        icon={CalendarDays}
        title="Sin carrera cargada"
        text="Elegí tu carrera en Mis datos para armar tu inscripción."
      />
    );
  }
  if (!oferta) {
    return (
      <EmptyState
        icon={CalendarDays}
        title="Todavía no hay oferta cargada"
        text="Cargá los horarios de tu carrera (comisiones, días y horas) para armar tu semana acá."
        action={
          plan && (
            <>
              <Button onClick={() => setCargando(true)}>
                <CalendarClock className="size-4" /> Cargar horarios
              </Button>
              <CargarOfertaDialog plan={cargando ? plan : null} onClose={() => setCargando(false)} />
            </>
          )
        }
      />
    );
  }

  const tarjetaMateria = ({ materia: m, comisiones, faltan }: (typeof materias)[number]) => {
    const sel = activo.seleccion[m.codigo];
    const color = colorDe.get(m.codigo);
    return (
      <li key={m.codigo} className="space-y-2 py-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-sm font-medium">
              {color && <span className="size-2.5 shrink-0 rounded-full" style={{ background: color }} />}
              {onNavigate ? (
                <button
                  type="button"
                  onClick={() => irAPlan(m.codigo)}
                  title="Ver en el plan de estudios"
                  className="truncate text-left underline-offset-2 hover:text-primary hover:underline"
                >
                  {m.nombre}
                </button>
              ) : (
                <span className="truncate">{m.nombre}</span>
              )}
            </div>
            <div className="text-xs text-muted-foreground">
              <span className="font-mono">{m.codigo}</span>
              {m.anio ? ` · ${m.anio}° año` : ""}
              {m.estado === "en_curso" && " · la estás cursando"}
              {m.estado === "regularizada" && " · regularizada"}
              {faltan.length > 0 && (
                <span className="text-destructive">
                  {" "}· te falta {faltan.map((f) => f.nombre).join(", ")}
                </span>
              )}
            </div>
          </div>
          {sel && (
            <button
              type="button"
              title="Quitar"
              onClick={() => elegir(m.codigo, sel)}
              className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {comisiones.map((c) => {
            const on = sel === c.comision;
            return (
              <button
                key={c.comision}
                type="button"
                onClick={() => elegir(m.codigo, c.comision)}
                title={[
                  ...c.franjas.map((f) => `${DIAS[f.dia]} ${f.inicio}–${f.fin} · ${f.modalidad}`),
                  c.docente ? `Docente: ${c.docente}` : "",
                ]
                  .filter(Boolean)
                  .join("\n")}
                className={cn(
                  "rounded-md px-2 py-1 text-left text-xs ring-1 transition-colors",
                  on
                    ? "font-medium ring-2"
                    : "ring-border hover:bg-muted",
                  on && conChoque.has(m.codigo) && "ring-destructive",
                )}
                style={
                  on && color
                    ? {
                        background: `color-mix(in oklab, ${color} 16%, var(--card))`,
                        ...(conChoque.has(m.codigo) ? {} : { boxShadow: `0 0 0 2px ${color}` }),
                      }
                    : undefined
                }
              >
                <span className="font-medium">Com. {c.comision}</span>
                <span className="text-muted-foreground">
                  {" · "}
                  {c.franjas.length > 0 ? c.franjas.map(franjaTexto).join(" · ") : "horario a coordinar"}
                </span>
                {c.docente && (
                  <span className="block max-w-64 truncate text-[11px] text-muted-foreground">
                    {c.docente}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </li>
    );
  };

  return (
    <div className="space-y-4">
      {/* Cuatrimestre + escenarios */}
      <div className="flex flex-wrap items-center gap-3">
        {ofertas.length > 1 ? (
          <Select value={oferta.id} onValueChange={setOfertaId}>
            <SelectTrigger className="w-56">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ofertas.map((o) => (
                <SelectItem key={o.id} value={o.id}>
                  {nombreCuatrimestre(o.cuatrimestre)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          <span className="text-sm font-medium">{nombreCuatrimestre(oferta.cuatrimestre)}</span>
        )}

        <div role="tablist" aria-label="Escenarios" className="inline-flex flex-wrap rounded-lg border bg-muted/40 p-0.5 text-sm">
          {escenarios.map((e, i) => (
            <button
              key={e.id}
              type="button"
              role="tab"
              aria-selected={e.id === activo.id}
              onClick={() => setActivoId(e.id)}
              className={cn(
                "rounded-md px-3 py-1.5 font-medium whitespace-nowrap transition-colors",
                e.id === activo.id
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Plan {i + 1}
            </button>
          ))}
        </div>
        <div className="flex gap-1">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => agregarEscenario(false)}
            disabled={escenarios.length >= MAX_ESCENARIOS}
            title={escenarios.length >= MAX_ESCENARIOS ? `Hasta ${MAX_ESCENARIOS} planes` : "Nuevo plan vacío"}
          >
            <Plus className="size-3.5" /> Nuevo
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => agregarEscenario(true)}
            disabled={escenarios.length >= MAX_ESCENARIOS}
            title={escenarios.length >= MAX_ESCENARIOS ? `Hasta ${MAX_ESCENARIOS} planes` : "Copiar este plan"}
          >
            <Copy className="size-3.5" /> Duplicar
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={borrarEscenario}
            title="Borrar este plan"
            disabled={escenarios.length === 1 && Object.keys(activo.seleccion).length === 0}
          >
            <Trash2 className="size-3.5" /> {escenarios.length === 1 ? "Vaciar" : "Borrar"}
          </Button>
        </div>
        {plan && (
          <Button
            variant="ghost"
            size="sm"
            className="sm:ml-auto"
            onClick={() => setCargando(true)}
            title="Ver, descargar o cargar los horarios de la carrera"
          >
            <CalendarClock className="size-3.5" /> Horarios
          </Button>
        )}
      </div>
      <CargarOfertaDialog plan={cargando ? (plan ?? null) : null} onClose={() => setCargando(false)} />

      <Dialog open={inscribiendo} onOpenChange={setInscribiendo}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Anotar este plan como tu cuatrimestre</DialogTitle>
            <DialogDescription>
              Para cuando ya te inscribiste: estas materias pasan a en curso, con la comisión, el
              docente, los días y el turno de la oferta. Después podés agregar el aula o el link desde
              el Dashboard.
            </DialogDescription>
          </DialogHeader>
          <ul className="space-y-1.5 text-sm">
            {elegidas.map((e) => (
              <li key={e.codigo} className="flex items-baseline justify-between gap-3">
                <span className="font-medium">{e.nombre}</span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  Com. {e.comision.comision}
                  {e.comision.franjas.length > 0 && ` · ${e.comision.franjas.map(franjaTexto).join(" · ")}`}
                </span>
              </li>
            ))}
          </ul>
          {(() => {
            const otras = (carrera?.materias ?? []).filter(
              (m) => m.estado === "en_curso" && !activo.seleccion[m.codigo],
            ).length;
            return otras > 0 ? (
              <p className="text-xs text-muted-foreground">
                {otras === 1 ? "La otra materia" : `Las otras ${otras} materias`} que tenés en curso no
                cambian.
              </p>
            ) : null;
          })()}
          <DialogFooter>
            <Button variant="outline" onClick={() => setInscribiendo(false)}>
              Cancelar
            </Button>
            <Button onClick={inscribirme}>Anotar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(340px,420px)_1fr]">
        {/* Materias ofertadas */}
        <Card>
          <CardHeader className="space-y-3">
            <CardTitle className="text-base">Materias ofertadas</CardTitle>
            <div className="flex items-center gap-2">
              <div className="relative min-w-0 flex-1">
                <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  className="pl-8"
                  placeholder="Buscar materia o código…"
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                />
              </div>
              <div role="tablist" className="inline-flex shrink-0 rounded-lg border bg-muted/40 p-0.5 text-sm">
                {([
                  [true, "Puedo cursar"],
                  [false, "Todas"],
                ] as const).map(([v, label]) => (
                  <button
                    key={label}
                    type="button"
                    role="tab"
                    aria-selected={soloCursables === v}
                    onClick={() => setSoloCursables(v)}
                    className={cn(
                      "rounded-md px-2.5 py-1 font-medium whitespace-nowrap transition-colors",
                      soloCursables === v
                        ? "bg-background text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Select value={turno} onValueChange={(v) => setTurno(v as TurnoFiltro)}>
                <SelectTrigger size="sm" className="w-full" aria-label="Turno">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todos">Todos los turnos</SelectItem>
                  <SelectItem value="m">Mañana</SelectItem>
                  <SelectItem value="t">Tarde</SelectItem>
                  <SelectItem value="n">Noche</SelectItem>
                </SelectContent>
              </Select>
              <Select value={dia} onValueChange={setDia}>
                <SelectTrigger size="sm" className="w-full" aria-label="Día">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todos">Todos los días</SelectItem>
                  {[1, 2, 3, 4, 5, 6].map((d) => (
                    <SelectItem key={d} value={String(d)}>
                      {DIAS[d]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
              <input
                type="checkbox"
                checked={suponerEnCurso}
                onChange={(e) => setSuponerEnCurso(e.target.checked)}
                className="accent-[var(--primary)]"
              />
              Contar como aprobadas las que estoy cursando
            </label>
          </CardHeader>
          <CardContent className="max-h-[70vh] overflow-y-auto">
            {visibles.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                {turno !== "todos" || dia !== "todos"
                  ? "No hay materias con comisiones en ese turno o día."
                  : soloCursables
                  ? "No hay materias ofertadas que puedas cursar con lo que tenés aprobado."
                  : "No hay materias que coincidan."}
              </p>
            ) : (
              <>
                {principales.length > 0 && <ul className="divide-y">{principales.map(tarjetaMateria)}</ul>}
                {electivas.length > 0 && (
                  <>
                    <div className="pt-4 pb-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                      Electivas y actividades de crédito
                    </div>
                    <ul className="divide-y">{electivas.map(tarjetaMateria)}</ul>
                  </>
                )}
              </>
            )}
          </CardContent>
        </Card>

        {/* Semana */}
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-baseline justify-between gap-2">
            <CardTitle className="text-base">Tu semana</CardTitle>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
              <span>
                <strong className="text-foreground tabular-nums">{elegidas.length}</strong>{" "}
                {elegidas.length === 1 ? "materia" : "materias"}
              </span>
              <span>
                <strong className="text-foreground tabular-nums">{Math.round(horas * 10) / 10}</strong> h por semana
              </span>
              {conChoque.size > 0 && (
                <span className="font-medium text-destructive">
                  {conChoque.size} {conChoque.size === 1 ? "materia superpuesta" : "materias superpuestas"}
                </span>
              )}
            </div>
            {elegidas.length > 0 && (
              <Button size="sm" className="w-full sm:w-auto" onClick={() => setInscribiendo(true)}>
                <CalendarCheck className="size-3.5" /> Anotar cuatrimestre
              </Button>
            )}
          </CardHeader>
          <CardContent>
            {inscripto !== null && (
              <p className="mb-3 rounded-md bg-aprobado/10 px-3 py-2 text-sm">
                Listo: {inscripto} {inscripto === 1 ? "materia pasó" : "materias pasaron"} a en curso.{" "}
                {onNavigate && (
                  <button
                    type="button"
                    className="font-medium underline underline-offset-2"
                    onClick={() => onNavigate("dashboard")}
                  >
                    Ver tu semana
                  </button>
                )}
              </p>
            )}
            {elegidas.some((e) => e.comision.franjas.length === 0) && (
              <p className="pb-3 text-sm text-muted-foreground">
                Horario a coordinar:{" "}
                {elegidas
                  .filter((e) => e.comision.franjas.length === 0)
                  .map((e) => `${e.nombre} (Com. ${e.comision.comision})`)
                  .join(", ")}
              </p>
            )}
            {elegidas.length === 0 && (
              <p className="pb-3 text-sm text-muted-foreground">
                Elegí una comisión de cada materia que quieras cursar y se arma acá.
              </p>
            )}
            <div className="overflow-x-auto">
              <div
                className="grid min-w-[560px]"
                style={{ gridTemplateColumns: `3rem repeat(${dias.length}, minmax(0, 1fr))` }}
              >
                <div />
                {dias.map((d) => (
                  <div key={d} className="pb-2 text-center text-xs font-medium text-muted-foreground">
                    <span className="hidden sm:inline">{DIAS[d]}</span>
                    <span className="sm:hidden">{DIAS_CORTOS[d]}</span>
                  </div>
                ))}

                {/* Columna de horas */}
                <div className="relative" style={{ height: ((hasta - desde) / 60) * HORA_PX }}>
                  {Array.from({ length: (hasta - desde) / 60 + 1 }, (_, i) => (
                    <div
                      key={i}
                      className="absolute right-2 -translate-y-1/2 text-[11px] tabular-nums text-muted-foreground"
                      style={{ top: i * HORA_PX }}
                    >
                      {desde / 60 + i}
                    </div>
                  ))}
                </div>

                {dias.map((d) => (
                  <div
                    key={d}
                    className="relative border-l"
                    style={{
                      height: ((hasta - desde) / 60) * HORA_PX,
                      backgroundImage: `repeating-linear-gradient(to bottom, var(--border) 0 1px, transparent 1px ${HORA_PX}px)`,
                    }}
                  >
                    {(bloquesPorDia.get(d) ?? []).map((b, i) => (
                      <div
                        key={`${b.codigo}-${i}`}
                        title={`${b.nombre} · Com. ${b.comision}\n${b.franja.inicio}–${b.franja.fin} · ${b.franja.modalidad}${b.docente ? `\n${b.docente}` : ""}`}
                        className={cn(
                          "absolute overflow-hidden rounded-md px-1.5 py-1 text-[11px] leading-tight",
                          b.choca && "ring-2 ring-destructive",
                        )}
                        style={{
                          top: ((b.ini - desde) / 60) * HORA_PX + 1,
                          height: ((b.fin - b.ini) / 60) * HORA_PX - 2,
                          left: `calc(${(b.carril / b.carriles) * 100}% + 2px)`,
                          width: `calc(${100 / b.carriles}% - 4px)`,
                          background: `color-mix(in oklab, ${b.color} 18%, var(--card))`,
                          color: `color-mix(in oklab, ${b.color} 70%, var(--foreground))`,
                        }}
                      >
                        <div className="font-semibold">{b.nombre}</div>
                        <div className="opacity-80">
                          Com. {b.comision} · {horaCorta(b.franja.inicio)}–{horaCorta(b.franja.fin)}
                        </div>
                        <div className="opacity-70">{b.franja.modalidad}</div>
                        {b.docente && <div className="truncate opacity-70">{b.docente}</div>}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
