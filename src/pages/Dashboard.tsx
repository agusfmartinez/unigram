import { useMemo, useState } from "react";
import { BookOpen, Clock, Settings, MapPin, Users, Plus } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { DateInput } from "@/components/ui/date-input";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import type { Cursada, Materia, Turno } from "@/types";
import { DIAS, EnCursoModal } from "@/components/materia/EnCursoModal";
import type { TurnoInfo } from "@/lib/turnos";
import { useCalendarioDeCarrera, useTurnos } from "@/store/useCatalogo";
import { cuatrimestresDelCalendario } from "@/lib/calendarioAcademico";
import { proximoLlamado } from "@/lib/finales";
import { EditMateriaDialog, type PrellenadoMateria } from "@/components/materia/EditMateriaDialog";
import { VistaToggle, type Vista } from "@/components/VistaToggle";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyState } from "@/components/EmptyState";
import { ProximosAcademicos } from "@/components/calendario/CalendarioAcademico";
import { notaColorVar, estaAprobada, colorPromedio, habilitaCursar } from "@/lib/estado";
import { useActiveCarrera, useAppStore } from "@/store/useAppStore";
import { GraduationCap } from "lucide-react";


function StatCard({
  title,
  value,
  sub,
  color,
  children,
}: {
  title: string;
  value?: React.ReactNode;
  sub?: React.ReactNode;
  color?: string;
  children?: React.ReactNode;
}) {
  return (
    <Card className="gap-3 py-4 sm:gap-6 sm:py-6">
      <CardHeader className="pb-1 sm:pb-2">
        <CardTitle className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground sm:text-xs">
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {value !== undefined && (
          <div
            className="text-2xl font-semibold leading-none tracking-tight tabular-nums sm:text-3xl"
            style={color ? { color } : undefined}
          >
            {value}
          </div>
        )}
        {sub && <div className="mt-1 text-[11px] text-muted-foreground sm:text-xs">{sub}</div>}
        {children}
      </CardContent>
    </Card>
  );
}

function AvanceCard({ titulo, pct, gradient }: { titulo: string; pct: number; gradient: string }) {
  return (
    <Card className="gap-3 py-4 sm:gap-6 sm:py-6">
      <CardHeader className="pb-1 sm:pb-2">
        <CardTitle className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground sm:text-xs">
          {titulo}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="mb-2 flex items-end justify-between">
          <div className="text-2xl font-semibold leading-none tracking-tight tabular-nums sm:text-3xl">
            {pct}%
            <span className="ml-1 text-sm font-normal text-muted-foreground">logrado</span>
          </div>
          <div className="text-sm text-muted-foreground">{100 - pct}% pendiente</div>
        </div>
        <div className="h-2.5 overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full transition-all"
            style={{ width: `${pct}%`, background: gradient }}
          />
        </div>
      </CardContent>
    </Card>
  );
}

export function Dashboard({ onNavigate }: { onNavigate?: (p: "plan" | "calendario") => void }) {
  const carrera = useActiveCarrera();
  const turnos = useTurnos(carrera?.id);
  const setFocusMateria = useAppStore((s) => s.setFocusMateria);
  const [editCursada, setEditCursada] = useState<Materia | null>(null);
  // "Terminar materia": editor de la materia, ya como aprobada.
  const [terminando, setTerminando] = useState<{ materia: Materia; prellenado: PrellenadoMateria } | null>(null);
  const [cuatriOpen, setCuatriOpen] = useState(false);
  const [vista, setVista] = useState<Vista>("carrera");

  // Ir al Plan de Estudios y resaltar la materia.
  const irAPlan = (codigo: string) => {
    setFocusMateria(codigo);
    onNavigate?.("plan");
  };

  const materias = carrera?.materias ?? [];
  const correlatividades = carrera?.correlatividades ?? {};
  const cursadas = carrera?.cursadas ?? {};

  const stats = useMemo(() => {
    const principales = materias.filter((m) => m.esPrincipal);
    const aprobadas = principales.filter((m) => estaAprobada(m.estado));
    // En curso incluye ACA/AU: son materias que se cursan y ocupan un día.
    const enCurso = materias.filter((m) => m.estado === "en_curso");
    // Regularizadas: cursada aprobada, falta rendir el final.
    const regularizadas = materias.filter((m) => m.estado === "regularizada");
    const pendientes = principales.filter((m) => m.estado === "pendiente");

    // Notas del plan (solo materias con nota numérica). Consistente con el resto.
    const notas = principales
      .map((m) => m.nota)
      .filter((n): n is number => typeof n === "number");
    const promedio =
      notas.length > 0 ? (notas.reduce((s, n) => s + n, 0) / notas.length).toFixed(2) : "—";
    const pct = principales.length > 0 ? Math.round((aprobadas.length / principales.length) * 100) : 0;

    const anios = [
      ...new Set(principales.map((m) => m.anio).filter((a): a is number => a != null)),
    ].sort((a, b) => a - b);
    const porAnio = anios.map((a) => {
      const m = principales.filter((x) => x.anio === a);
      return { anio: a, total: m.length, aprobadas: m.filter((x) => estaAprobada(x.estado)).length };
    });

    // De 10 a 6 siempre; más abajo, solo hasta la nota más baja que haya.
    const minima = Math.max(1, Math.floor(Math.min(6, ...notas)));
    const notasDist = Array.from({ length: 10 - minima + 1 }, (_, i) => 10 - i).map((n) => ({
      nota: n,
      count: notas.filter((x) => Math.floor(x) === n).length,
    }));

    const tecnico = principales.filter((m) => m.tituloIntermedio);
    const tecnicoAprob = tecnico.filter((m) => estaAprobada(m.estado));
    const tecnicoPct = tecnico.length > 0 ? Math.round((tecnicoAprob.length / tecnico.length) * 100) : 0;
    const tecnicoNotas = tecnico
      .map((m) => m.nota)
      .filter((n): n is number => typeof n === "number");
    const tecnicoStats = {
      total: tecnico.length,
      aprobadas: tecnicoAprob.length,
      pendientes: tecnico.filter((m) => m.estado === "pendiente").length,
      enCurso: tecnico.filter((m) => m.estado === "en_curso").length,
      notas: tecnicoNotas.length,
      promedio:
        tecnicoNotas.length > 0
          ? (tecnicoNotas.reduce((s, n) => s + n, 0) / tecnicoNotas.length).toFixed(2)
          : "—",
    };

    return {
      principales,
      aprobadas,
      enCurso,
      regularizadas,
      pendientes,
      notas,
      promedio,
      pct,
      porAnio,
      notasDist,
      tecnico,
      tecnicoAprob,
      tecnicoPct,
      tecnicoStats,
    };
  }, [materias]);

  const hayTecnico = stats.tecnico.length > 0;
  const verTecnico = hayTecnico && vista === "tecnico";
  const metricas = verTecnico
    ? {
        aprobadas: stats.tecnicoStats.aprobadas,
        total: stats.tecnicoStats.total,
        pendientes: stats.tecnicoStats.pendientes,
        enCurso: stats.tecnicoStats.enCurso,
        promedio: stats.tecnicoStats.promedio,
        notas: stats.tecnicoStats.notas,
      }
    : {
        aprobadas: stats.aprobadas.length,
        total: stats.principales.length,
        pendientes: stats.pendientes.length,
        enCurso: stats.enCurso.length,
        promedio: stats.promedio,
        notas: stats.notas.length,
      };

  if (!carrera) {
    return (
      <EmptyState
        icon={GraduationCap}
        title="Sin carrera activa"
        text="Agregá tu carrera desde Mis datos para ver tu progreso."
      />
    );
  }

  return (
    <div className="space-y-6">

      <div className="space-y-3">
        {hayTecnico && <VistaToggle value={vista} onChange={setVista} />}
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <StatCard
            title="Materias aprobadas"
            value={metricas.aprobadas}
            sub={`de ${metricas.total} ${verTecnico ? "del título intermedio" : "del plan"}`}
            color="var(--aprobado)"
          />
          <StatCard
            title="Materias restantes"
            value={metricas.pendientes}
            sub="por cursar"
            color="var(--pendiente)"
          />
          <StatCard
            title="Materias en curso"
            value={metricas.enCurso}
            sub="este cuatrimestre"
            color="var(--en-curso)"
          />
          <StatCard
            title={verTecnico ? "Promedio título intermedio" : "Promedio general"}
            value={metricas.promedio}
            sub={`sobre ${metricas.notas} calificaciones`}
            color={metricas.notas > 0 ? colorPromedio(parseFloat(metricas.promedio)) : undefined}
          />
        </div>
      </div>

      <ProximosAcademicos carreraId={carrera.id} onVer={() => onNavigate?.("calendario")} />

      {(stats.enCurso.length > 0 || stats.regularizadas.length > 0) && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
            <CardTitle className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              <BookOpen className="size-4" /> Materias en curso este cuatrimestre
            </CardTitle>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => setCuatriOpen(true)}
              title="Configurar fechas del cuatrimestre"
            >
              <Settings className="size-4" />
            </Button>
          </CardHeader>
          <CardContent>
            <SemanaCursada
              turnos={turnos}
              materias={stats.enCurso}
              regularizadas={stats.regularizadas}
              cursadas={cursadas}
              onAbrir={setEditCursada}
            />
          </CardContent>
        </Card>
      )}

      {carrera && (
        <ProximosEventos
          materias={[...stats.enCurso, ...stats.regularizadas]}
          cursadas={cursadas}
          carrera={carrera}
        />
      )}

      <div className={cn("grid gap-4", hayTecnico && "lg:grid-cols-2")}>
        <AvanceCard
          titulo={`Avance ${carrera.nombre}`}
          pct={stats.pct}
          gradient="var(--aprobado)"
        />
        {hayTecnico && (
          <AvanceCard
            titulo="Avance título intermedio"
            pct={stats.tecnicoPct}
            gradient="var(--en-curso)"
          />
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Avance por año
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {stats.porAnio.map((a) => (
              <div key={a.anio}>
                <div className="mb-1.5 flex items-center justify-between text-sm">
                  <strong>{a.anio}° año</strong>
                  <span className="text-muted-foreground">
                    {a.aprobadas}/{a.total}
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: a.total > 0 ? `${(a.aprobadas / a.total) * 100}%` : "0%",
                      background: "var(--aprobado)",
                    }}
                  />
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Distribución de notas
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {stats.notasDist.map((d) => (
              <div key={d.nota} className="flex items-center gap-2">
                <div
                  className="w-5 text-right text-sm font-semibold"
                  style={{ color: notaColorVar(d.nota) }}
                >
                  {d.nota}
                </div>
                <div className="h-5 flex-1 overflow-hidden rounded bg-muted">
                  <div
                    className="h-full rounded opacity-80 transition-all"
                    style={{
                      width:
                        stats.notas.length > 0
                          ? `${(d.count / stats.notas.length) * 100}%`
                          : "0%",
                      background: notaColorVar(d.nota),
                    }}
                  />
                </div>
                <div className="w-6 text-xs text-muted-foreground">{d.count}</div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {carrera && (
        <EnCursoModal
          materia={editCursada}
          carreraId={carrera.id}
          cursada={editCursada ? cursadas[editCursada.id] : undefined}
          onClose={() => setEditCursada(null)}
          onTerminar={(materia, prellenado) => setTerminando({ materia, prellenado })}
          onVerEnPlan={(m) => irAPlan(m.codigo)}
        />
      )}

      {carrera && (
        <EditMateriaDialog
          materia={terminando?.materia ?? null}
          carreraId={carrera.id}
          prellenado={terminando?.prellenado}
          onClose={() => setTerminando(null)}
        />
      )}

      {carrera && cuatriOpen && (
        <CuatrimestreModal carrera={carrera} onClose={() => setCuatriOpen(false)} />
      )}

      {stats.pendientes.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              <Clock className="size-4" /> Próximas materias a cursar
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Materia</TableHead>
                  <TableHead>Código</TableHead>
                  <TableHead>Año</TableHead>
                  <TableHead>Correlativas</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {stats.pendientes.slice(0, 8).map((m) => {
                  const corrs = correlatividades[m.codigo] ?? [];
                  const habilitada = corrs.every((c) => {
                    const mat = materias.find((x) => x.codigo === c);
                    return mat ? habilitaCursar(mat.estado) : false;
                  });
                  return (
                    <TableRow
                      key={m.id}
                      className="cursor-pointer"
                      onClick={() => irAPlan(m.codigo)}
                      title={`Ver ${m.nombre} en el Plan`}
                    >
                      <TableCell className="font-medium">{m.nombre}</TableCell>
                      <TableCell>
                        <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-muted-foreground">
                          {m.codigo}
                        </code>
                      </TableCell>
                      <TableCell className="text-muted-foreground">{m.anio}°</TableCell>
                      <TableCell>
                        {habilitada ? (
                          <Badge variant="outline" className="bg-aprobado/15 text-aprobado border-aprobado/20">
                            ✓ Habilitada
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="bg-warning/15 text-warning border-warning/20">
                            Correlativas pendientes
                          </Badge>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

// ─── Próximos eventos ────────────────────────────────────────────────────────

const DIAS_SEMANA = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];

/** "DD/MM/YYYY" → Date (medianoche local) o null. */
function parseFechaDate(s?: string): Date | null {
  if (!s) return null;
  const p = s.split("/").map((x) => parseInt(x, 10));
  if (p.length !== 3 || p.some(Number.isNaN)) return null;
  return new Date(p[2] < 100 ? 2000 + p[2] : p[2], p[1] - 1, p[0]);
}

function ProximosEventos({
  materias,
  cursadas,
  carrera,
}: {
  materias: Materia[];
  cursadas: Record<string, Cursada>;
  carrera: { cuatrimestreInicio?: string; cuatrimestreFin?: string };
}) {
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  const DIA_MS = 86_400_000;

  const inicio = parseFechaDate(carrera.cuatrimestreInicio);
  const fin = parseFechaDate(carrera.cuatrimestreFin);
  const dentroCuatri = (d: Date) => (!inicio || d >= inicio) && (!fin || d <= fin);

  const ddmm = (d: Date) =>
    `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;

  type Ev = { dias: number; fecha: string; texto: string; tipo: "examen" | "cursada" };
  const eventos: Ev[] = [];

  for (const m of materias) {
    const c = cursadas[m.id];
    if (!c) continue;

    // Cursada de hoy (dentro del cuatrimestre).
    if (m.estado === "en_curso" && c.dias?.includes(DIAS_SEMANA[hoy.getDay()]) && dentroCuatri(hoy)) {
      eventos.push({ dias: 0, fecha: ddmm(hoy), texto: `Hoy cursás ${m.nombre}`, tipo: "cursada" });
    }

    // Exámenes futuros.
    const exs: [string | undefined, string][] = [
      [c.fechaParcial1, "Parcial 1"],
      [c.fechaParcial2, "Parcial 2"],
      [c.fechaRecuperatorio1, "Recuperatorio 1"],
      [c.fechaRecuperatorio2, "Recuperatorio 2"],
      [c.fechaExamen, "Final"],
      ...(m.estado === "regularizada"
        ? (c.finales ?? []).filter((l) => !l.nota).map((l): [string | undefined, string] => [l.fecha, "Final"])
        : []),
    ];
    for (const [f, label] of exs) {
      const dt = parseFechaDate(f);
      if (!dt) continue;
      const dias = Math.round((dt.getTime() - hoy.getTime()) / DIA_MS);
      if (dias >= 0)
        eventos.push({ dias, fecha: ddmm(dt), texto: `${label} · ${m.nombre}`, tipo: "examen" });
    }
  }

  eventos.sort((a, b) => a.dias - b.dias);
  const lista = eventos.slice(0, 8);

  if (lista.length === 0) return null;

  // Días restantes → "Faltan 2 meses y 3 semanas" (hasta 2 unidades, redondeado).
  const cuando = (dias: number) => {
    if (dias === 0) return "Hoy";
    if (dias === 1) return "Mañana";
    const meses = Math.floor(dias / 30);
    const resto = dias % 30;
    const semanas = Math.floor(resto / 7);
    const d = resto % 7;
    const partes: string[] = [];
    if (meses) partes.push(`${meses} ${meses === 1 ? "mes" : "meses"}`);
    if (semanas) partes.push(`${semanas} ${semanas === 1 ? "semana" : "semanas"}`);
    if (d) partes.push(`${d} ${d === 1 ? "día" : "días"}`);
    const top = partes.slice(0, 2);
    const verbo = top.length === 1 && top[0].startsWith("1 ") ? "Falta" : "Faltan";
    return `${verbo} ${top.join(" y ")}`;
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          <Clock className="size-4" /> Próximos eventos
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {lista.map((ev, i) => (
          <div
            key={i}
            className="flex items-center justify-between gap-3 rounded-lg border bg-muted/30 px-3 py-2"
          >
            <div className="flex items-center gap-2 text-sm">
              <span
                className="inline-block size-2 shrink-0 rounded-full"
                style={{ background: ev.tipo === "examen" ? "var(--warning)" : "var(--en-curso)" }}
              />
              <span className="break-words">
                <span className="font-mono text-muted-foreground">{ev.fecha}</span> {ev.texto}
              </span>
            </div>
            <Badge
              variant="outline"
              className={cn(
                "shrink-0",
                ev.dias === 0
                  ? "bg-en-curso/15 text-en-curso border-en-curso/20"
                  : "bg-muted text-muted-foreground",
              )}
            >
              {cuando(ev.dias)}
            </Badge>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

// ─── Semana de cursada (materias en curso) ───────────────────────────────────

const ORDEN_TURNO: Record<Turno, number> = { manana: 0, tarde: 1, noche: 2 };

/**
 * Agenda semanal de las materias en curso: una columna por día (en mobile,
 * solo los días con clase). Cada clase abre el modal de la cursada. Las
 * materias sin días/turno cargados aparecen abajo para completarlas.
 */
function SemanaCursada({
  turnos,
  materias,
  regularizadas,
  cursadas,
  onAbrir,
}: {
  turnos: TurnoInfo[];
  materias: Materia[];
  regularizadas: Materia[];
  cursadas: Record<string, Cursada>;
  onAbrir: (m: Materia) => void;
}) {
  const conHorario = materias
    .map((m) => ({ m, c: cursadas[m.id] }))
    .filter((x): x is { m: Materia; c: Cursada & { turno: Turno; dias: string[] } } =>
      Boolean(x.c?.turno && x.c.dias && x.c.dias.length > 0),
    );
  const sinHorario = materias.filter((m) => !conHorario.some((x) => x.m.id === m.id));
  const hoy = DIAS_SEMANA[new Date().getDay()];

  const clasesDe = (dia: string) =>
    conHorario
      .filter((x) => x.c.dias.includes(dia))
      .sort((a, b) => ORDEN_TURNO[a.c.turno] - ORDEN_TURNO[b.c.turno]);

  // Sábado solo si hay alguna clase ese día.
  const dias = DIAS.filter((d) => d !== "Sábado" || clasesDe(d).length > 0);

  return (
    <div className="space-y-4">
      {conHorario.length > 0 && (
        <div
          className={cn(
            "grid gap-2 sm:grid-cols-3",
            dias.length === 6 ? "lg:grid-cols-6" : "lg:grid-cols-5",
          )}
        >
          {dias.map((d) => {
            const clases = clasesDe(d);
            const esHoy = d === hoy;
            return (
              <div
                key={d}
                className={cn(
                  "flex flex-col gap-1.5 rounded-xl border p-2",
                  esHoy ? "border-en-curso/40 bg-en-curso/5" : "bg-muted/20",
                  clases.length === 0 && "hidden sm:flex",
                )}
              >
                <div className="flex items-center justify-between px-1 pt-0.5 pb-1">
                  <span
                    className={cn(
                      "text-xs font-semibold uppercase tracking-wider",
                      esHoy ? "text-en-curso" : "text-muted-foreground",
                    )}
                  >
                    {d}
                  </span>
                  {esHoy && (
                    <span className="rounded-full bg-en-curso px-1.5 py-px text-[10px] font-semibold text-background">
                      Hoy
                    </span>
                  )}
                </div>
                {clases.length === 0 ? (
                  <div className="px-1 pb-1 text-xs text-muted-foreground/70">Sin clases</div>
                ) : (
                  clases.map(({ m, c }) => {
                    const t = turnos.find((x) => x.id === c.turno)!;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onAbrir(m)}
                        className="group w-full rounded-lg bg-card p-2.5 text-left shadow-xs ring-1 ring-border transition hover:ring-en-curso/50 focus-visible:ring-2 focus-visible:ring-en-curso focus-visible:outline-none"
                      >
                        <div className="text-[11px] font-medium text-en-curso">
                          {t.label} · {t.horas}
                        </div>
                        <div className="mt-0.5 line-clamp-2 text-sm leading-snug font-medium group-hover:text-en-curso">
                          {m.nombre}
                        </div>
                        {(c.comision || c.aula) && (
                          <div className="mt-1.5 flex flex-wrap gap-x-2.5 gap-y-0.5 text-[11px] text-muted-foreground">
                            {c.comision && (
                              <span className="inline-flex items-center gap-1">
                                <Users className="size-3" /> Com {c.comision}
                              </span>
                            )}
                            {c.aula && (
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="size-3" /> {c.aula}
                              </span>
                            )}
                          </div>
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            );
          })}
        </div>
      )}

      {regularizadas.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">Regularizadas, con el final pendiente:</p>
          <div className="flex flex-wrap gap-2">
            {regularizadas.map((m) => {
              const f = proximoLlamado(cursadas[m.id])?.fecha;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onAbrir(m)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-regularizada/40 bg-regularizada/10 px-2.5 py-1.5 text-xs transition-colors hover:border-regularizada"
                >
                  {m.nombre}
                  <span className="text-muted-foreground">{f ? `· final ${f.slice(0, 5)}` : "· sin fecha de final"}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {sinHorario.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">
            {conHorario.length === 0
              ? "Cargá días y turno de tus materias para armar la semana:"
              : "Sin horario cargado:"}
          </p>
          <div className="flex flex-wrap gap-2">
            {sinHorario.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onAbrir(m)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-dashed px-2.5 py-1.5 text-xs text-muted-foreground transition-colors hover:border-en-curso hover:text-en-curso"
              >
                <Plus className="size-3.5" /> {m.nombre}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Modal de fechas del cuatrimestre ────────────────────────────────────────

function CuatrimestreModal({
  carrera,
  onClose,
}: {
  carrera: { id: string; cuatrimestreInicio?: string; cuatrimestreFin?: string };
  onClose: () => void;
}) {
  const updateCuatrimestre = useAppStore((s) => s.updateCuatrimestre);
  const [inicio, setInicio] = useState(carrera.cuatrimestreInicio ?? "");
  const [fin, setFin] = useState(carrera.cuatrimestreFin ?? "");
  // Del calendario académico de la universidad (si está sincronizado).
  const { universidad, calendario } = useCalendarioDeCarrera(carrera.id);
  const delCalendario = useMemo(
    () => cuatrimestresDelCalendario(calendario?.eventos ?? []).slice(0, 3),
    [calendario],
  );

  const save = () => {
    updateCuatrimestre(carrera.id, inicio.trim(), fin.trim());
    onClose();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Cuatrimestre en curso</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Inicio</Label>
            <DateInput value={inicio} onChange={setInicio} />
          </div>
          <div className="space-y-2">
            <Label>Fin</Label>
            <DateInput value={fin} onChange={setFin} />
          </div>
          <p className="text-xs text-muted-foreground">
            El calendario muestra las cursadas solo entre estas fechas.
          </p>
          {delCalendario.length > 0 && (
            <div className="space-y-2">
              <Label>Del calendario {universidad?.sigla ? `de la ${universidad.sigla}` : "académico"}</Label>
              <div className="flex flex-wrap gap-1.5">
                {delCalendario.map((q) => {
                  const on = q.inicio === inicio && q.fin === fin;
                  return (
                    <button
                      key={q.nombre}
                      type="button"
                      onClick={() => {
                        setInicio(q.inicio);
                        setFin(q.fin);
                      }}
                      className={cn(
                        "rounded-md border px-2 py-1 text-left text-xs transition-colors",
                        on ? "border-primary bg-primary/10 text-primary" : "hover:bg-accent",
                      )}
                    >
                      <span className="font-medium">{q.nombre}</span>
                      <span className="block text-muted-foreground">
                        {q.inicio.slice(0, 5)} al {q.fin.slice(0, 5)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={save}>Guardar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

