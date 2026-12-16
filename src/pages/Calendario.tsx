import { useMemo, useState } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  MapPin,
  FileText,
  BookOpen,
  Landmark,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/EmptyState";
import { EnCursoModal } from "@/components/materia/EnCursoModal";
import { EditMateriaDialog, type PrellenadoMateria } from "@/components/materia/EditMateriaDialog";
import { cn } from "@/lib/utils";
import { CalendarioAcademicoCard, useEventosAcademicos } from "@/components/calendario/CalendarioAcademico";
import { horarioPara } from "@/lib/parsers/parseCalendario";
import { abrirSincronizar } from "@/store/useSincronizarCalendario";
import { useActiveCarrera, useAppStore } from "@/store/useAppStore";
import { usePreferencias } from "@/store/usePreferencias";
import { useTurnos } from "@/store/useCatalogo";
import type { EventoAcademico, Materia } from "@/types";

const MESES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];
const DOW = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const DIAS_LARGOS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];

// Nombre de día (como se guarda en `dias`) → índice getDay() (0=Dom..6=Sáb).
const DIA_IDX: Record<string, number> = {
  Domingo: 0, Lunes: 1, Martes: 2, Miércoles: 3, Jueves: 4, Viernes: 5, Sábado: 6,
};

/** "DD/MM/YYYY" → {d,m,y} o null. */
function parseFecha(s?: string): { d: number; m: number; y: number } | null {
  if (!s) return null;
  const parts = s.split("/").map((x) => parseInt(x, 10));
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  const [d, m, y] = parts;
  return { d, m, y: y < 100 ? 2000 + y : y };
}

/** getDay() (0=Dom) → columna de la grilla que empieza en Lunes (0=Lun..6=Dom). */
const colLunes = (getDay: number) => (getDay + 6) % 7;

/** "DD/MM/YYYY" → clave comparable YYYYMMDD, o null. */
function fechaANum(s?: string): number | null {
  const f = parseFecha(s);
  return f ? f.y * 10000 + f.m * 100 + f.d : null;
}

interface Examen {
  mat: Materia;
  label: string; // "P1", "Final", ...
  nombreLargo: string; // "Parcial 1", ...
}

type Abierta = { materia: Materia; seccion: "info" | "examenes" } | null;

export function Calendario({ onNavigate }: { onNavigate?: (p: "plan") => void }) {
  const setFocusMateria = useAppStore((s) => s.setFocusMateria);
  const carrera = useActiveCarrera();
  const hoy = new Date();
  const [ver, setVer] = useState({ y: hoy.getFullYear(), m: hoy.getMonth() }); // m: 0-11
  const [diaSel, setDiaSel] = useState<number | null>(hoy.getDate());
  const [abierta, setAbierta] = useState<Abierta>(null);
  // "Terminar materia": editor de la materia, ya como aprobada.
  const [terminando, setTerminando] = useState<{ materia: Materia; prellenado: PrellenadoMateria } | null>(null);
  const { eventos: academicos } = useEventosAcademicos(carrera?.id);
  const paridad = usePreferencias((s) => s.paridadDni);
  const turnos = useTurnos(carrera?.id);

  const materias = carrera?.materias ?? [];
  const cursadas = carrera?.cursadas ?? {};

  // Rango del cuatrimestre (acota las cursadas del calendario). Se configura
  // desde el Dashboard (card de materias en curso).
  const rangoInicio = fechaANum(carrera?.cuatrimestreInicio);
  const rangoFin = fechaANum(carrera?.cuatrimestreFin);
  const dentroDelCuatri = (y: number, m: number, d: number) => {
    const n = y * 10000 + (m + 1) * 100 + d;
    if (rangoInicio != null && n < rangoInicio) return false;
    if (rangoFin != null && n > rangoFin) return false;
    return true;
  };

  // Exámenes con fecha (parciales, recuperatorios, final) en el mes visible.
  const eventos = useMemo(() => {
    const map: Record<number, Examen[]> = {};
    const push = (fechaStr: string | undefined, mat: Materia, label: string, nombreLargo: string) => {
      const f = parseFecha(fechaStr);
      if (!f || f.m - 1 !== ver.m || f.y !== ver.y) return;
      (map[f.d] ??= []).push({ mat, label, nombreLargo });
    };
    for (const mat of materias) {
      const c = cursadas[mat.id];
      if (!c) continue;
      push(c.fechaParcial1, mat, "P1", "Parcial 1");
      push(c.fechaParcial2, mat, "P2", "Parcial 2");
      push(c.fechaRecuperatorio1, mat, "R1", "Recuperatorio 1");
      push(c.fechaRecuperatorio2, mat, "R2", "Recuperatorio 2");
      push(c.fechaExamen, mat, "Final", "Final");
      if (mat.estado === "regularizada")
        (c.finales ?? []).forEach((l, i) => push(l.fecha, mat, "Final", `Final (llamado ${i + 1})`));
    }
    return map;
  }, [materias, cursadas, ver]);

  // Fechas del calendario de la universidad en el mes visible (las de varios
  // días, en cada uno).
  const academicosDelMes = useMemo(() => {
    const map: Record<number, EventoAcademico[]> = {};
    const pre = `${ver.y}-${String(ver.m + 1).padStart(2, "0")}-`;
    const dias = new Date(ver.y, ver.m + 1, 0).getDate();
    for (const e of academicos) {
      if (e.hasta < pre + "01" || e.desde > pre + "31") continue;
      for (let d = 1; d <= dias; d++) {
        const f = pre + String(d).padStart(2, "0");
        if (f >= e.desde && f <= e.hasta) (map[d] ??= []).push(e);
      }
    }
    return map;
  }, [academicos, ver]);

  // Cursadas en curso agrupadas por índice de día de semana (0=Dom..6=Sáb).
  const cursadasPorDow = useMemo(() => {
    const map: Record<number, Materia[]> = {};
    for (const mat of materias) {
      const c = cursadas[mat.id];
      if (mat.estado !== "en_curso" || !c?.dias) continue;
      for (const d of c.dias) {
        const idx = DIA_IDX[d];
        if (idx === undefined) continue;
        (map[idx] ??= []).push(mat);
      }
    }
    return map;
  }, [materias, cursadas]);

  if (!carrera) {
    return (
      <EmptyState
        icon={GraduationCap}
        title="Sin carrera activa"
        text="Importá el plan de estudios para ver el calendario."
      />
    );
  }

  const primerDia = new Date(ver.y, ver.m, 1);
  const diasEnMes = new Date(ver.y, ver.m + 1, 0).getDate();
  const offset = colLunes(primerDia.getDay()); // celdas vacías antes del día 1
  const celdas: (number | null)[] = [
    ...Array(offset).fill(null),
    ...Array.from({ length: diasEnMes }, (_, i) => i + 1),
  ];
  while (celdas.length % 7 !== 0) celdas.push(null);

  const esHoy = (d: number) =>
    d === hoy.getDate() && ver.m === hoy.getMonth() && ver.y === hoy.getFullYear();

  const cursadasDelDia = (d: number) =>
    dentroDelCuatri(ver.y, ver.m, d) ? (cursadasPorDow[new Date(ver.y, ver.m, d).getDay()] ?? []) : [];

  // Límites de navegación: hoy ± 6 meses, ampliado hasta el cuatrimestre
  // configurado si cae más lejos. Evita vagar por meses vacíos.
  const monthIdx = (y: number, m: number) => y * 12 + m;
  const fi = parseFecha(carrera.cuatrimestreInicio);
  const ff = parseFecha(carrera.cuatrimestreFin);
  const baseIdx = monthIdx(hoy.getFullYear(), hoy.getMonth());
  const minIdx = Math.min(baseIdx - 6, fi ? monthIdx(fi.y, fi.m - 1) : baseIdx);
  const maxIdx = Math.max(baseIdx + 6, ff ? monthIdx(ff.y, ff.m - 1) : baseIdx);
  const verIdx = monthIdx(ver.y, ver.m);
  const puedeAtras = verIdx > minIdx;
  const puedeAdelante = verIdx < maxIdx;

  const cambiarMes = (delta: number) => {
    setVer(({ y, m }) => {
      const ni = monthIdx(y, m) + delta;
      if (ni < minIdx || ni > maxIdx) return { y, m };
      return { y: Math.floor(ni / 12), m: ((ni % 12) + 12) % 12 };
    });
    setDiaSel(null);
  };

  const irAHoy = () => {
    setVer({ y: hoy.getFullYear(), m: hoy.getMonth() });
    setDiaSel(hoy.getDate());
  };

  const abrirCursada = (materia: Materia) => setAbierta({ materia, seccion: "info" });
  const abrirExamen = (materia: Materia) => setAbierta({ materia, seccion: "examenes" });

  const selExamenes = diaSel ? (eventos[diaSel] ?? []) : [];
  const selAcademicos = diaSel ? (academicosDelMes[diaSel] ?? []) : [];
  const selCursadas = diaSel ? cursadasDelDia(diaSel) : [];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="icon-sm"
            disabled={!puedeAtras}
            onClick={() => cambiarMes(-1)}
            aria-label="Mes anterior"
          >
            <ChevronLeft className="size-4" />
          </Button>
          <div className="min-w-40 text-center text-sm font-semibold sm:min-w-48 sm:text-base">
            {MESES[ver.m]} {ver.y}
          </div>
          <Button
            variant="outline"
            size="icon-sm"
            disabled={!puedeAdelante}
            onClick={() => cambiarMes(1)}
            aria-label="Mes siguiente"
          >
            <ChevronRight className="size-4" />
          </Button>
        </div>
        <Button variant="outline" size="sm" onClick={irAHoy}>
          Hoy
        </Button>
      </div>

      {/* Referencias */}
      <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
        <div className="flex items-center gap-2">
          <div className="size-2.5 rounded-full" style={{ background: "var(--warning)" }} /> Parcial / Examen
        </div>
        <div className="flex items-center gap-2">
          <div className="size-2.5 rounded-full" style={{ background: "var(--en-curso)" }} /> Cursada
        </div>
        {academicos.length > 0 && (
          <div className="flex items-center gap-2">
            <div className="size-2.5 rounded-full bg-primary" /> Universidad
          </div>
        )}
      </div>

      <Card className="py-3 sm:py-4">
        <CardContent className="px-2 sm:px-4">
          {/* Encabezado días */}
          <div className="grid grid-cols-7 pb-2 text-center text-[10px] font-semibold uppercase tracking-wider text-muted-foreground sm:text-xs">
            {DOW.map((d) => (
              <div key={d}>{d}</div>
            ))}
          </div>

          {/* Celdas */}
          <div className="grid grid-cols-7 gap-1">
            {celdas.map((d, i) => {
              if (d === null) return <div key={i} className="min-h-14 sm:min-h-24" />;
              const evs = eventos[d] ?? [];
              const curs = cursadasDelDia(d);
              const acas = academicosDelMes[d] ?? [];
              const seleccionado = diaSel === d;
              return (
                <div
                  key={i}
                  role="button"
                  tabIndex={0}
                  aria-pressed={seleccionado}
                  aria-label={`${d} de ${MESES[ver.m]}`}
                  onClick={() => setDiaSel(d)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setDiaSel(d);
                    }
                  }}
                  className={cn(
                    "flex min-h-14 cursor-pointer flex-col gap-1 rounded-lg p-1 text-left transition-colors sm:min-h-24 sm:p-1.5",
                    "focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                    seleccionado ? "bg-muted ring-1 ring-border" : "hover:bg-muted/50",
                  )}
                >
                  <span
                    className={cn(
                      "inline-flex size-6 items-center justify-center self-center rounded-full text-xs sm:self-start",
                      esHoy(d)
                        ? "bg-primary font-bold text-primary-foreground"
                        : "text-muted-foreground",
                    )}
                  >
                    {d}
                  </span>

                  {/* Mobile: puntos */}
                  {(evs.length > 0 || curs.length > 0 || acas.length > 0) && (
                    <div className="flex flex-wrap justify-center gap-0.5 sm:hidden">
                      {acas.length > 0 && <span className="size-1.5 rounded-full bg-primary" />}
                      {evs.map((_, k) => (
                        <span key={"e" + k} className="size-1.5 rounded-full bg-warning" />
                      ))}
                      {curs.map((m) => (
                        <span key={"c" + m.id} className="size-1.5 rounded-full bg-en-curso" />
                      ))}
                    </div>
                  )}

                  {/* Desktop: chips clickeables */}
                  <div className="hidden flex-col gap-1 sm:flex">
                    {acas.map((a, k) => (
                      <div
                        key={"a" + k}
                        title={`${a.titulo}${horarioPara(a, paridad) ? ` · ${horarioPara(a, paridad)}` : ""}`}
                        className="w-full truncate rounded-md bg-primary/10 px-1.5 py-1 text-[11px] leading-tight text-primary"
                      >
                        {a.titulo}
                      </div>
                    ))}
                    {evs.map((ev, k) => (
                      <button
                        key={"e" + ev.mat.id + k}
                        type="button"
                        title={`${ev.nombreLargo}: ${ev.mat.nombre}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setDiaSel(d);
                          abrirExamen(ev.mat);
                        }}
                        className="w-full truncate rounded-md bg-warning/15 px-1.5 py-1 text-left text-[11px] leading-tight text-warning transition-colors hover:bg-warning/25"
                      >
                        <span className="font-semibold">{ev.label}</span> {ev.mat.nombre}
                      </button>
                    ))}
                    {curs.map((m) => (
                      <button
                        key={"c" + m.id}
                        type="button"
                        title={`Cursada: ${m.nombre}${cursadas[m.id]?.aula ? ` · Aula ${cursadas[m.id].aula}` : ""}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setDiaSel(d);
                          abrirCursada(m);
                        }}
                        className="w-full truncate rounded-md bg-en-curso/12 px-1.5 py-1 text-left text-[11px] leading-tight text-en-curso transition-colors hover:bg-en-curso/25"
                      >
                        {m.nombre}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Agenda del día seleccionado */}
      {diaSel != null && (
        <Card className="py-4">
          <CardContent className="space-y-3">
            <div className="text-sm font-semibold">
              {DIAS_LARGOS[new Date(ver.y, ver.m, diaSel).getDay()]} {diaSel} de {MESES[ver.m]}
            </div>
            {selExamenes.length === 0 && selCursadas.length === 0 && selAcademicos.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nada agendado para este día.</p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                {selAcademicos.map((a, k) => (
                  <ItemAgenda
                    key={"a" + k}
                    tipo="universidad"
                    titulo={a.titulo}
                    detalle={horarioPara(a, paridad) ?? a.seccion}
                  />
                ))}
                {selExamenes.map((ev, k) => (
                  <ItemAgenda
                    key={"e" + ev.mat.id + k}
                    tipo="examen"
                    titulo={ev.mat.nombre}
                    detalle={ev.nombreLargo}
                    onClick={() => abrirExamen(ev.mat)}
                  />
                ))}
                {selCursadas.map((m) => {
                  const c = cursadas[m.id];
                  const t = turnos.find((x) => x.id === c?.turno);
                  return (
                    <ItemAgenda
                      key={"c" + m.id}
                      tipo="cursada"
                      titulo={m.nombre}
                      detalle={[t && `${t.label} · ${t.horas}`, c?.comision && `Com ${c.comision}`]
                        .filter(Boolean)
                        .join(" · ") || "Cursada"}
                      aula={c?.aula}
                      onClick={() => abrirCursada(m)}
                    />
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <CalendarioAcademicoCard carreraId={carrera.id} onSincronizar={() => abrirSincronizar()} />

      <p className="text-xs text-muted-foreground">
        Tocá una materia del calendario para cambiar sus días de cursada, el aula o las fechas de
        parciales y finales.
      </p>

      {Object.keys(eventos).length === 0 && Object.keys(cursadasPorDow).length === 0 && (
        <div className="flex items-center gap-2 rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
          <CalendarDays className="size-4" /> Todavía no hay exámenes ni cursadas cargadas.
        </div>
      )}

      <EnCursoModal
        materia={abierta?.materia ?? null}
        carreraId={carrera.id}
        cursada={abierta ? cursadas[abierta.materia.id] : undefined}
        seccionInicial={abierta?.seccion}
        onClose={() => setAbierta(null)}
        onTerminar={(materia, prellenado) => setTerminando({ materia, prellenado })}
        onVerEnPlan={
          onNavigate
            ? (m) => {
                setFocusMateria(m.codigo);
                onNavigate("plan");
              }
            : undefined
        }
      />

      <EditMateriaDialog
        materia={terminando?.materia ?? null}
        carreraId={carrera.id}
        prellenado={terminando?.prellenado}
        onClose={() => setTerminando(null)}
      />
    </div>
  );
}

function ItemAgenda({
  tipo,
  titulo,
  detalle,
  aula,
  onClick,
}: {
  tipo: "examen" | "cursada" | "universidad";
  titulo: string;
  detalle: string;
  aula?: string;
  /** Sin onClick (fechas de la universidad), no es clickeable. */
  onClick?: () => void;
}) {
  const Icon = tipo === "examen" ? FileText : tipo === "universidad" ? Landmark : BookOpen;
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      {...(onClick ? { type: "button" as const, onClick } : {})}
      className={cn(
        "flex items-start gap-3 rounded-lg bg-muted/40 p-3 text-left ring-1 ring-border",
        onClick &&
          "transition hover:bg-muted/70 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
      )}
    >
      <span
        className={cn(
          "flex size-8 shrink-0 items-center justify-center rounded-lg",
          tipo === "examen"
            ? "bg-warning/15 text-warning"
            : tipo === "universidad"
              ? "bg-primary/10 text-primary"
              : "bg-en-curso/15 text-en-curso",
        )}
      >
        <Icon className="size-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm leading-snug font-medium">{titulo}</span>
        <span className="mt-0.5 flex flex-wrap gap-x-2.5 text-xs text-muted-foreground">
          <span>{detalle}</span>
          {aula && (
            <span className="inline-flex items-center gap-1">
              <MapPin className="size-3" /> {aula}
            </span>
          )}
        </span>
      </span>
    </Tag>
  );
}
