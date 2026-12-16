import { useMemo, useState, useRef, useEffect } from "react";
import { Network, Pencil, Check, ChevronsUpDown, X, ListChecks } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { EmptyState } from "@/components/EmptyState";
import { VistaToggle, type Vista } from "@/components/VistaToggle";
import { cn } from "@/lib/utils";
import { estadoMeta, habilitaCursar } from "@/lib/estado";
import { useActiveCarrera, useAppStore } from "@/store/useAppStore";
import { guardarCorrelativasCatalogo, usePermisoPlan } from "@/store/useCatalogo";
import type { Materia } from "@/types";

interface Node extends Materia {
  x: number;
  y: number;
  width: number;
  height: number;
}

const COL_X0 = 110;
const YEAR_GAP = 430; // separación entre años
const SUB_GAP = 190; // separación entre las 2 subcolumnas de un mismo año
const NODE_W = 150;
const NODE_H = 56;
const ROW_H = 84;
/** x del centro de un nodo según año (idx) y subcolumna (0 = izq, 1 = der). */
const xPos = (yearIdx: number, sub: number) => COL_X0 + yearIdx * YEAR_GAP + sub * SUB_GAP;

/** Parte un nombre en hasta `maxLines` renglones de ~`maxChars`, con … si sobra. */
function wrapLabel(text: string, maxChars = 20, maxLines = 2): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const t = cur ? `${cur} ${w}` : w;
    if (t.length <= maxChars) cur = t;
    else {
      if (cur) lines.push(cur);
      cur = w;
      if (lines.length === maxLines) break;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  if (lines.length === maxLines && lines.join(" ").length < text.length) {
    let last = lines[maxLines - 1];
    if (last.length > maxChars - 1) last = last.slice(0, maxChars - 1);
    lines[maxLines - 1] = last.replace(/\s*\S*$/, "").trim() + "…";
  }
  return lines;
}

export function Correlatividades({ onNavigate }: { onNavigate?: (p: "plan") => void }) {
  const setFocusMateria = useAppStore((s) => s.setFocusMateria);
  const focusMateria = useAppStore((s) => s.focusMateria);
  const carrera = useActiveCarrera();
  const { puedeEditar } = usePermisoCorrelativas();
  const [selectedNode, setSelectedNode] = useState<string | null>(null);
  const [editTarget, setEditTarget] = useState<string | null>(null);
  const [vista, setVista] = useState<Vista>("carrera");
  const [soloCursables, setSoloCursables] = useState(false);
  const pressTimer = useRef<number | null>(null);
  const longFired = useRef(false);

  // Pan con arrastre (mouse) sobre el lienzo.
  const scrollRef = useRef<HTMLDivElement>(null);
  const panStart = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const didPan = useRef(false);

  const onCanvasPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse") return; // en touch, scroll nativo
    const el = scrollRef.current;
    if (!el) return;
    panStart.current = { x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop };
    didPan.current = false;
  };
  const onCanvasPointerMove = (e: React.PointerEvent) => {
    const el = scrollRef.current;
    const s = panStart.current;
    if (!el || !s) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (Math.abs(dx) > 6 || Math.abs(dy) > 6) didPan.current = true;
    el.scrollLeft = s.left - dx;
    el.scrollTop = s.top - dy;
  };
  const endPan = () => {
    panStart.current = null;
  };

  const startPress = (codigo: string) => {
    longFired.current = false;
    pressTimer.current = window.setTimeout(() => {
      longFired.current = true;
      setEditTarget(codigo);
    }, 550);
  };
  const endPress = () => {
    if (pressTimer.current) {
      clearTimeout(pressTimer.current);
      pressTimer.current = null;
    }
  };

  const materias = carrera?.materias ?? [];
  const correlatividades = carrera?.correlatividades ?? {};

  // Columnas del mapa: el año de cada materia. Si el plan no trae años (PDF de
  // UNLAM), se arman niveles por correlativas: 1 + el nivel más alto de las que
  // pide. Si solo faltan algunos, esas van a una columna "Sin año" (0) al final.
  const { principales, porNivel } = useMemo(() => {
    const base = materias.filter((m) => m.esPrincipal && m.codigo);
    const porNivel = base.length > 0 && base.every((m) => m.anio == null);
    if (!porNivel) return { principales: base.map((m) => (m.anio == null ? { ...m, anio: 0 } : m)), porNivel };
    const codigos = new Set(base.map((m) => m.codigo));
    const nivel = new Map<string, number>();
    const calcular = (codigo: string, visitando: Set<string>): number => {
      const ya = nivel.get(codigo);
      if (ya != null) return ya;
      if (visitando.has(codigo)) return 1; // ciclo en correlativas: cortar
      visitando.add(codigo);
      const previas = (correlatividades[codigo] ?? []).filter((c) => codigos.has(c));
      const n = 1 + Math.max(0, ...previas.map((c) => calcular(c, visitando)));
      visitando.delete(codigo);
      nivel.set(codigo, n);
      return n;
    };
    return {
      principales: base.map((m) => ({ ...m, anio: calcular(m.codigo, new Set()) })),
      porNivel,
    };
  }, [materias, correlatividades]);

  // Pendientes que ya se pueden cursar (todas sus correlativas aprobadas o por
  // equivalencia) y, para las bloqueadas, qué correlativas les faltan.
  const { habilitadas, faltantes } = useMemo(() => {
    const porCodigo = new Map(materias.map((m) => [m.codigo, m]));
    const hab = new Set<string>();
    const falt = new Map<string, Materia[]>();
    for (const m of principales) {
      if (m.estado !== "pendiente") continue;
      // Una correlativa que no está en el plan cuenta como faltante (por código).
      const faltan = (correlatividades[m.codigo] ?? [])
        .map((c) => porCodigo.get(c) ?? ({ codigo: c, nombre: c, estado: "pendiente" } as Materia))
        .filter((c) => !habilitaCursar(c.estado));
      if (faltan.length === 0) hab.add(m.codigo);
      else falt.set(m.codigo, faltan);
    }
    return { habilitadas: hab, faltantes: falt };
  }, [materias, principales, correlatividades]);

  // Materias que se dibujan en el mapa: todas, o solo las del título intermedio.
  const hayTecnico = principales.some((m) => m.tituloIntermedio);
  const verTecnico = hayTecnico && vista === "tecnico";
  const enMapa = useMemo(
    () => (verTecnico ? principales.filter((m) => m.tituloIntermedio) : principales),
    [principales, verTecnico],
  );

  const anios = useMemo(
    () =>
      [...new Set(enMapa.map((m) => m.anio).filter((a): a is number => a != null))].sort(
        (a, b) => (a || 99) - (b || 99),
      ),
    [enMapa],
  );

  const { nodeList, nodeMap } = useMemo(() => {
    const list: Node[] = [];
    const map: Record<string, Node> = {};

    const ordenarPorBaricentro = (mats: Materia[]) =>
      mats
        .map((m, origIdx) => {
          const prereqs = (correlatividades[m.codigo] ?? [])
            .map((c) => map[c])
            .filter(Boolean) as Node[];
          const bary =
            prereqs.length > 0
              ? prereqs.reduce((s, n) => s + n.y, 0) / prereqs.length
              : 60 + origIdx * ROW_H;
          return { m, bary };
        })
        .sort((a, b) => a.bary - b.bary)
        .map((o) => o.m);

    const place = (mats: Materia[], yearIdx: number, sub: number) => {
      const x = xPos(yearIdx, sub);
      ordenarPorBaricentro(mats).forEach((m, i) => {
        const node: Node = { ...m, x, y: 60 + i * ROW_H, width: NODE_W, height: NODE_H };
        map[m.codigo] = node;
        list.push(node);
      });
    };

    anios.forEach((anio, idx) => {
      const mats = enMapa.filter((m) => m.anio === anio);
      const codigosAnio = new Set(mats.map((m) => m.codigo));
      // Subcolumna: si depende de otra materia del mismo año → derecha (1), sino izq (0).
      const izq = mats.filter(
        (m) => !(correlatividades[m.codigo] ?? []).some((c) => codigosAnio.has(c)),
      );
      const der = mats.filter((m) =>
        (correlatividades[m.codigo] ?? []).some((c) => codigosAnio.has(c)),
      );
      place(izq, idx, 0); // primero la izquierda (para que la derecha use su y)
      place(der, idx, 1);
    });

    return { nodeList: list, nodeMap: map };
  }, [enMapa, anios, correlatividades]);

  const edges = useMemo(() => {
    const result: { from: Node; to: Node; src: string; target: string }[] = [];
    Object.entries(correlatividades).forEach(([target, sources]) => {
      sources.forEach((src) => {
        const from = nodeMap[src];
        const to = nodeMap[target];
        if (from && to) result.push({ from, to, src, target });
      });
    });
    return result;
  }, [correlatividades, nodeMap]);

  // Sugerencias: de las que ya se pueden cursar, cuáles destraban más.
  const sugerencias = useMemo(
    () => sugerirProximas(enMapa, materias, correlatividades, habilitadas),
    [enMapa, materias, correlatividades, habilitadas],
  );

  // Elegir una materia desde las sugerencias: resaltarla y llevar el mapa hasta ella.
  const verEnMapa = (codigo: string) => {
    setSelectedNode(codigo);
    const el = scrollRef.current;
    const n = nodeMap[codigo];
    if (!el || !n) return;
    el.scrollIntoView({ behavior: "smooth", block: "start" });
    el.scrollTo({ left: n.x - el.clientWidth / 2, top: n.y - 80, behavior: "smooth" });
  };

  // Foco pedido desde otra página (Plan de Estudios → "Ver en el mapa").
  useEffect(() => {
    if (!focusMateria || !nodeMap[focusMateria]) return;
    setFocusMateria(null);
    // Si está filtrada (solo título intermedio / cursables), se muestra todo.
    setSoloCursables(false);
    requestAnimationFrame(() => verEnMapa(focusMateria));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusMateria, nodeMap]);

  const svgH = Math.max(400, ...nodeList.map((n) => n.y + n.height + 60));
  const svgW = Math.max(900, xPos(anios.length - 1, 1) + NODE_W / 2 + 50);

  const highlighted = useMemo(() => {
    if (!selectedNode) return null;
    return new Set<string>([
      selectedNode,
      ...(correlatividades[selectedNode] ?? []),
      ...Object.entries(correlatividades)
        .filter(([, srcs]) => srcs.includes(selectedNode))
        .map(([t]) => t),
    ]);
  }, [selectedNode, correlatividades]);

  if (!carrera) {
    return (
      <EmptyState
        icon={Network}
        title="Sin carrera activa"
        text="Importá el plan de estudios para ver el mapa de correlatividades."
      />
    );
  }

  return (
    <div className="space-y-4">
      {/* Alto mínimo fijo: así el mapa no salta al elegir o soltar una materia. */}
      <div className="flex min-h-16 flex-wrap items-center justify-between gap-3 rounded-xl bg-card px-4 py-3 text-sm text-muted-foreground ring-1 ring-border">
        <span className="max-w-prose text-pretty">
          {selectedNode && nodeMap[selectedNode] ? (
            <InfoSeleccion
              materia={nodeMap[selectedNode]}
              habilitada={habilitadas.has(selectedNode)}
              faltan={faltantes.get(selectedNode) ?? []}
            />
          ) : (
            <>
              Hacé click en una materia para resaltar sus correlativas. Mantené presionado para
              ver más info de la materia.
            </>
          )}
        </span>
        <div className="flex flex-wrap gap-2">
          {selectedNode && onNavigate && (
            <Button
              size="sm"
              variant="outline"
              title="Ir a la materia en el plan de estudios"
              onClick={() => {
                setFocusMateria(selectedNode);
                onNavigate("plan");
              }}
            >
              <ListChecks className="size-3.5" /> Ver en el plan
            </Button>
          )}
          {selectedNode && (
            <CorrelativasEditor
              principales={principales}
              fixedTarget={selectedNode}
              label={puedeEditar ? "Editar materia" : "Ver correlativas"}
            />
          )}
          {puedeEditar && (
            <CorrelativasEditor principales={principales} label="Editar correlativas" />
          )}
        </div>
      </div>

      {/* Editor abierto por long-press sobre un nodo del mapa (sin botón). */}
      <CorrelativasEditor
        principales={principales}
        fixedTarget={editTarget ?? undefined}
        showTrigger={false}
        controlledOpen={editTarget != null}
        onControlledOpenChange={(o) => {
          if (!o) setEditTarget(null);
        }}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap gap-2">
        {hayTecnico && (
          <VistaToggle
            value={vista}
            onChange={(v) => {
              setVista(v);
              setSelectedNode(null);
            }}
          />
        )}
        <Segmentado
          value={soloCursables}
          onChange={(v) => {
            setSoloCursables(v);
            setSelectedNode(null);
          }}
          opciones={[
            [false, "Todas"],
            [true, "Puedo cursar"],
          ]}
        />
      </div>
      <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
        {[
          { color: "var(--aprobado)", label: "Aprobada" },
          { color: "var(--en-curso)", label: "En curso" },
          { color: "var(--regularizada)", label: "Regularizada" },
          { color: "var(--warning)", label: "Equivalencia" },
        ].map((l) => (
          <div key={l.label} className="flex items-center gap-2">
            <div className="size-3 rounded" style={{ background: l.color }} />
            {l.label}
          </div>
        ))}
        <div className="flex items-center gap-2">
          <div className="size-3 rounded border-[1.5px] border-foreground bg-card" />
          Habilitada
        </div>
        <div className="flex items-center gap-2">
          <div className="size-3 rounded border border-dashed border-pendiente opacity-60" />
          Bloqueada
        </div>
      </div>
      </div>

      <div
        ref={scrollRef}
        className="overflow-auto rounded-xl border bg-background [cursor:grab] active:[cursor:grabbing]"
        onPointerDown={onCanvasPointerDown}
        onPointerMove={onCanvasPointerMove}
        onPointerUp={endPan}
        onPointerLeave={endPan}
      >
        <svg width={svgW} height={svgH} viewBox={`0 0 ${svgW} ${svgH}`} className="block max-w-none select-none">
          <defs>
            <marker id="arrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L8,3 z" style={{ fill: "var(--aprobado)" }} opacity=".6" />
            </marker>
            <marker id="arrow-falta" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L8,3 z" style={{ fill: "var(--destructive)" }} />
            </marker>
            <marker id="arrow-dim" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M0,0 L0,6 L8,3 z" style={{ fill: "var(--border)" }} />
            </marker>
          </defs>

          {anios.map((anio, idx) => {
            const cx = xPos(idx, 0) + SUB_GAP / 2;
            const x1 = xPos(idx, 0) - NODE_W / 2 - 10;
            const x2 = xPos(idx, 1) + NODE_W / 2 + 10;
            return (
              <g key={anio}>
                <text
                  x={cx}
                  y={28}
                  textAnchor="middle"
                  fontSize="12"
                  fontWeight="600"
                  style={{ fill: "var(--muted-foreground)" }}
                >
                  {anio === 0 ? "Sin año" : porNivel ? `Nivel ${anio}` : `${anio}° Año`}
                </text>
                <line x1={x1} y1={38} x2={x2} y2={38} style={{ stroke: "var(--border)" }} />
              </g>
            );
          })}

          {edges.map((e, i) => {
            // Solo las flechas entrantes/salientes del nodo seleccionado.
            const isHi = selectedNode != null && (e.src === selectedNode || e.target === selectedNode);
            const isDim =
              (selectedNode != null && !isHi) ||
              (selectedNode == null && soloCursables && !habilitadas.has(e.target));
            // Correlativa que todavía falta para cursar la materia seleccionada.
            const isFalta =
              isHi &&
              e.target === selectedNode &&
              (faltantes.get(selectedNode) ?? []).some((f) => f.codigo === e.src);
            const color = isFalta ? "var(--destructive)" : "var(--aprobado)";
            const x1 = e.from.x + e.from.width / 2;
            const y1 = e.from.y + e.from.height / 2;
            const x2 = e.to.x - e.to.width / 2 - 6;
            const y2 = e.to.y + e.to.height / 2;
            const dx = Math.max(40, (x2 - x1) / 2);
            const d = `M ${x1},${y1} C ${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`;
            return (
              <path
                key={i}
                d={d}
                fill="none"
                style={{ stroke: isDim ? "var(--border)" : color }}
                strokeWidth={isHi ? 2 : 1.25}
                strokeDasharray={isFalta ? "6 4" : undefined}
                strokeOpacity={isDim ? 0.25 : highlighted || soloCursables ? 0.9 : 0.35}
                markerEnd={isDim ? "url(#arrow-dim)" : isFalta ? "url(#arrow-falta)" : "url(#arrow)"}
              />
            );
          })}

          {nodeList.map((n) => {
            const habilitada = habilitadas.has(n.codigo);
            const bloqueada = n.estado === "pendiente" && !habilitada;
            const isDim = highlighted
              ? !highlighted.has(n.codigo)
              : soloCursables && !habilitada;
            const isSel = selectedNode === n.codigo;
            // Habilitada: borde oscuro y lleno (es lo próximo para cursar).
            // Bloqueada: gris punteada y apagada.
            const stateColor = habilitada ? "var(--foreground)" : estadoMeta(n.estado).color;
            const relleno = n.estado === "pendiente" ? 0 : 14;
            return (
              <g
                key={n.id}
                style={{ cursor: "pointer" }}
                onPointerDown={() => startPress(n.codigo)}
                onPointerUp={endPress}
                onPointerLeave={endPress}
                onClick={() => {
                  if (didPan.current) {
                    didPan.current = false;
                    return; // fue arrastre/pan: no togglear
                  }
                  if (longFired.current) {
                    longFired.current = false;
                    return; // fue long-press: no togglear selección
                  }
                  setSelectedNode(isSel ? null : n.codigo);
                }}
              >
                <rect
                  x={n.x - n.width / 2}
                  y={n.y}
                  width={n.width}
                  height={n.height}
                  rx={8}
                  style={{
                    // Pendiente: sin relleno propio (queda "detrás" de lo cursado)
                    // y borde punteado = todavía por hacer.
                    fill: isDim
                      ? "var(--muted)"
                      : habilitada
                        ? isSel
                          ? "color-mix(in srgb, var(--foreground) 8%, var(--card))"
                          : "var(--card)"
                        : bloqueada
                          ? isSel
                            ? "color-mix(in srgb, var(--pendiente) 12%, var(--background))"
                            : "var(--background)"
                          : `color-mix(in srgb, ${stateColor} ${isSel ? relleno + 12 : relleno}%, var(--card))`,
                    stroke: isDim ? "var(--muted)" : stateColor,
                  }}
                  strokeDasharray={bloqueada && !isDim ? "5 3" : undefined}
                  strokeWidth={isSel ? 2.5 : habilitada ? 1.75 : 1.5}
                  opacity={isDim ? 0.35 : bloqueada && !isSel ? 0.7 : 1}
                />
                {/* Punto de estado (esquina superior izquierda). */}
                <title>
                  {habilitada
                    ? `${n.nombre}: podés cursarla`
                    : bloqueada
                      ? `${n.nombre}: te falta ${(faltantes.get(n.codigo) ?? []).map((f) => f.nombre).join(", ")}`
                      : n.nombre}
                </title>
                <circle
                  cx={n.x - n.width / 2 + 10}
                  cy={n.y + 10}
                  r={3.5}
                  style={{ fill: stateColor }}
                  opacity={isDim ? 0.35 : bloqueada ? 0.7 : 1}
                />
                {(() => {
                  const lines = wrapLabel(n.nombre);
                  return (
                    <>
                      <text
                        x={n.x}
                        y={n.y + 16}
                        textAnchor="middle"
                        fontSize="11"
                        fontWeight="600"
                        style={{
                          fill:
                            isDim || (bloqueada && !isSel)
                              ? "var(--muted-foreground)"
                              : "var(--foreground)",
                        }}
                      >
                        {lines.map((ln, i) => (
                          <tspan key={i} x={n.x} dy={i === 0 ? 0 : 12}>
                            {ln}
                          </tspan>
                        ))}
                      </text>
                      <text
                        x={n.x}
                        y={n.y + 16 + lines.length * 12 + 2}
                        textAnchor="middle"
                        fontSize="10"
                        fontFamily="var(--font-mono)"
                        style={{ fill: isDim ? "var(--muted-foreground)" : stateColor }}
                      >
                        ({n.codigo})
                      </text>
                    </>
                  );
                })()}
              </g>
            );
          })}
        </svg>
      </div>

      <ProximasSugeridas sugerencias={sugerencias} onVer={verEnMapa} />
    </div>
  );
}

interface Sugerencia {
  materia: Materia;
  /** Pendientes que quedan habilitadas apenas se apruebe esta. */
  destraba: Materia[];
  /** Pendientes que dependen de esta, directa o indirectamente. */
  abre: number;
}

/**
 * Ordena las materias que ya se pueden cursar por cuántas destraba: primero
 * las que habilitan más materias apenas se aprueban; a igualdad, las que
 * abren camino a más materias en total, y después las de años anteriores.
 */
function sugerirProximas(
  enMapa: Materia[],
  materias: Materia[],
  correlatividades: Record<string, string[]>,
  habilitadas: Set<string>,
): Sugerencia[] {
  const porCodigo = new Map(materias.map((m) => [m.codigo, m]));
  const pendientes = enMapa.filter((m) => m.estado === "pendiente");
  const dependientes = new Map<string, Materia[]>();
  for (const m of pendientes)
    for (const c of correlatividades[m.codigo] ?? []) {
      if (!dependientes.has(c)) dependientes.set(c, []);
      dependientes.get(c)!.push(m);
    }
  const aprobadaSi = (codigo: string, nueva: string) => {
    if (codigo === nueva) return true;
    const m = porCodigo.get(codigo);
    return !!m && habilitaCursar(m.estado);
  };
  return pendientes
    .filter((m) => habilitadas.has(m.codigo))
    .map((m) => {
      const destraba = (dependientes.get(m.codigo) ?? []).filter((d) =>
        (correlatividades[d.codigo] ?? []).every((c) => aprobadaSi(c, m.codigo)),
      );
      const vistas = new Set<string>();
      const pila = [m.codigo];
      while (pila.length) {
        for (const d of dependientes.get(pila.pop()!) ?? [])
          if (!vistas.has(d.codigo)) {
            vistas.add(d.codigo);
            pila.push(d.codigo);
          }
      }
      return { materia: m, destraba, abre: vistas.size };
    })
    .sort(
      (a, b) =>
        b.destraba.length - a.destraba.length ||
        b.abre - a.abre ||
        (a.materia.anio || 99) - (b.materia.anio || 99),
    );
}

/** Debajo del mapa: qué conviene cursar según cuántas materias destraba. */
function ProximasSugeridas({
  sugerencias,
  onVer,
}: {
  sugerencias: Sugerencia[];
  onVer: (codigo: string) => void;
}) {
  const [todas, setTodas] = useState(false);
  if (sugerencias.length === 0) return null;
  const visibles = todas ? sugerencias : sugerencias.slice(0, 6);
  return (
    <section className="space-y-3 rounded-xl bg-card p-4 ring-1 ring-border">
      <div>
        <h2 className="font-semibold">Qué cursar después</h2>
        <p className="text-sm text-pretty text-muted-foreground">
          Las materias que ya podés cursar, ordenadas por cuántas te destraban. Tocá una para verla
          en el mapa.
        </p>
      </div>
      <ol className="divide-y">
        {visibles.map(({ materia, destraba, abre }, i) => (
          <li key={materia.codigo} className="flex gap-3 py-2.5">
            <span className="w-5 shrink-0 pt-0.5 text-right text-sm tabular-nums text-muted-foreground">
              {i + 1}
            </span>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <button
                  type="button"
                  onClick={() => onVer(materia.codigo)}
                  className="text-left text-sm font-medium underline-offset-2 hover:text-primary hover:underline"
                >
                  {materia.nombre}
                  <span className="ml-1.5 font-mono text-xs text-muted-foreground">({materia.codigo})</span>
                </button>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {destraba.length === 0
                    ? "no destraba otras por ahora"
                    : `destraba ${destraba.length} ${destraba.length === 1 ? "materia" : "materias"}`}
                  {abre > destraba.length && ` · abre camino a ${abre}`}
                </span>
              </div>
              {destraba.length > 0 && (
                <p className="text-xs text-pretty text-muted-foreground">
                  {destraba.map((d) => d.nombre).join(" · ")}
                </p>
              )}
            </div>
          </li>
        ))}
      </ol>
      {sugerencias.length > 6 && (
        <Button variant="ghost" size="sm" onClick={() => setTodas((v) => !v)}>
          {todas ? "Ver menos" : `Ver las ${sugerencias.length}`}
        </Button>
      )}
    </section>
  );
}

/** Texto del banner cuando hay una materia seleccionada: si se puede cursar o qué le falta. */
function InfoSeleccion({
  materia,
  habilitada,
  faltan,
}: {
  materia: Materia;
  habilitada: boolean;
  faltan: Materia[];
}) {
  const nombre = <strong className="font-semibold text-foreground">{materia.nombre}</strong>;
  const ESTADO_TXT: Record<string, string> = {
    aprobado: "ya la aprobaste",
    equivalencia: "aprobada por equivalencia",
    en_curso: "la estás cursando",
    regularizada: "regularizada, te falta el final (ya habilita las siguientes)",
  };
  if (materia.estado !== "pendiente") return <>{nombre}: {ESTADO_TXT[materia.estado]}.</>;
  if (habilitada) return <>{nombre}: podés cursarla, tenés todas sus correlativas.</>;
  const enCurso = faltan.filter((f) => f.estado === "en_curso");
  const resto = faltan.filter((f) => f.estado !== "en_curso");
  const lista = (ms: Materia[]) => ms.map((m) => m.nombre).join(", ");
  return (
    <>
      {nombre}:{" "}
      {resto.length > 0 && (
        <>
          te falta aprobar <span className="text-destructive">{lista(resto)}</span>.{" "}
        </>
      )}
      {enCurso.length > 0 && <>Se habilita cuando apruebes {lista(enCurso)}.</>}
    </>
  );
}

/** Selector segmentado genérico (mismo estilo que VistaToggle). */
function Segmentado<T extends string | boolean>({
  value,
  onChange,
  opciones,
}: {
  value: T;
  onChange: (v: T) => void;
  opciones: readonly (readonly [T, string])[];
}) {
  return (
    <div role="tablist" className="inline-flex rounded-lg border bg-muted/40 p-0.5 text-sm">
      {opciones.map(([v, label]) => (
        <button
          key={label}
          type="button"
          role="tab"
          aria-selected={value === v}
          onClick={() => onChange(v)}
          className={cn(
            "rounded-md px-3 py-1.5 font-medium whitespace-nowrap transition-colors",
            value === v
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

// ─── Editor de correlativas ──────────────────────────────────────────────────

/**
 * Las correlativas de un plan del catálogo solo las edita un admin (y se
 * publican para todos). Las de un plan propio, fuera del catálogo, el usuario.
 */
function usePermisoCorrelativas() {
  const carrera = useActiveCarrera();
  return usePermisoPlan(carrera?.id);
}

function CorrelativasEditor({
  principales,
  fixedTarget,
  label = "Editar correlativas",
  showTrigger = true,
  controlledOpen,
  onControlledOpenChange,
}: {
  principales: Materia[];
  fixedTarget?: string;
  label?: string;
  showTrigger?: boolean;
  controlledOpen?: boolean;
  onControlledOpenChange?: (o: boolean) => void;
}) {
  const carrera = useActiveCarrera();
  const updateCorrelatividades = useAppStore((s) => s.updateCorrelatividades);
  const { enCatalogo, puedeEditar } = usePermisoCorrelativas();
  const [guardando, setGuardando] = useState(false);
  const [errorGuardar, setErrorGuardar] = useState<string | null>(null);
  const [internalOpen, setInternalOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [targetPickerOpen, setTargetPickerOpen] = useState(false);
  const [target, setTarget] = useState<string>("");
  const [draft, setDraft] = useState<string[]>([]);

  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : internalOpen;
  const setOpen = (o: boolean) => {
    if (isControlled) onControlledOpenChange?.(o);
    else setInternalOpen(o);
  };
  const handleOpenChange = (o: boolean) => setOpen(o);

  const correlatividades = carrera?.correlatividades ?? {};

  const onPickTarget = (codigo: string) => {
    setTarget(codigo);
    setDraft(correlatividades[codigo] ?? []);
  };

  // Precarga la materia fija al abrir y limpia al cerrar (controlado o no).
  useEffect(() => {
    if (open && fixedTarget) onPickTarget(fixedTarget);
    if (!open) {
      setTarget("");
      setDraft([]);
      setErrorGuardar(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, fixedTarget]);

  const targetMateria = principales.find((m) => m.codigo === target);

  const toggle = (codigo: string) => {
    setDraft((prev) =>
      prev.includes(codigo) ? prev.filter((c) => c !== codigo) : [...prev, codigo],
    );
  };

  const save = async () => {
    if (!carrera || !target || !puedeEditar) return;
    const map = { ...correlatividades, [target]: draft };
    // Plan del catálogo (admin, o quien lo aportó): se publica para todos.
    if (enCatalogo) {
      setGuardando(true);
      setErrorGuardar(null);
      try {
        await guardarCorrelativasCatalogo(carrera.id, map);
      } catch (e) {
        setErrorGuardar("No se pudo guardar en el catálogo: " + (e as Error).message);
        return;
      } finally {
        setGuardando(false);
      }
    }
    updateCorrelatividades(carrera.id, map);
    setOpen(false);
    setTarget("");
    setDraft([]);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      {showTrigger && (
        <DialogTrigger asChild>
          <Button size="sm" variant="outline">
            <Pencil className="size-3.5" /> {label}
          </Button>
        </DialogTrigger>
      )}
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {fixedTarget ? targetMateria?.nombre ?? "Editar materia" : "Editar correlativas"}
          </DialogTitle>
          <DialogDescription>
            {!puedeEditar
              ? "Correlativas del plan. Las mantiene el administrador del catálogo."
              : fixedTarget
                ? "Marcá las materias que necesita como requisito previo."
                : "Elegí una materia y marcá las que necesita como requisito previo."}
            {puedeEditar && enCatalogo && " Los cambios se publican para todos los usuarios de este plan."}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {targetMateria?.nombreAnterior && (
            <p className="text-xs text-muted-foreground">
              Nombre anterior:{" "}
              <span className="text-foreground">{targetMateria.nombreAnterior}</span>
            </p>
          )}
          {!fixedTarget && (
            <Popover open={targetPickerOpen} onOpenChange={setTargetPickerOpen}>
              <PopoverTrigger asChild>
                <Button variant="outline" className="w-full justify-between font-normal">
                  <span className={target ? "" : "text-muted-foreground"}>
                    {target
                      ? `${targetMateria?.nombre ?? ""} (${target})`
                      : "Elegí la materia a editar"}
                  </span>
                  <ChevronsUpDown className="size-4 shrink-0 opacity-50" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-(--radix-popover-trigger-width) p-0" align="start">
                <Command>
                  <CommandInput placeholder="Buscar por nombre o código..." />
                  <CommandList>
                    <CommandEmpty>Sin resultados.</CommandEmpty>
                    <CommandGroup>
                      {principales.map((m) => (
                        <CommandItem
                          key={m.codigo}
                          value={`${m.nombre} ${m.codigo}`}
                          onSelect={() => {
                            onPickTarget(m.codigo);
                            setTargetPickerOpen(false);
                          }}
                        >
                          <Check
                            className={cn("size-4", target === m.codigo ? "opacity-100" : "opacity-0")}
                          />
                          <span className="flex-1 truncate">{m.nombre}</span>
                          <span className="font-mono text-xs text-muted-foreground">{m.codigo}</span>
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>
          )}

          {target && !puedeEditar && (
            draft.length > 0 ? (
              <ul className="space-y-1 text-sm">
                {draft.map((c) => (
                  <li key={c} className="flex justify-between gap-3">
                    <span className="truncate">{principales.find((x) => x.codigo === c)?.nombre ?? c}</span>
                    <span className="font-mono text-xs text-muted-foreground">{c}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">No tiene correlativas.</p>
            )
          )}

          {target && puedeEditar && (
            <div className="space-y-2">
              <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
                <PopoverTrigger asChild>
                  <Button variant="outline" className="w-full justify-between font-normal">
                    <span className="text-muted-foreground">
                      {draft.length > 0
                        ? `${draft.length} correlativa(s) seleccionada(s)`
                        : "Agregar correlativas..."}
                    </span>
                    <ChevronsUpDown className="size-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-(--radix-popover-trigger-width) p-0" align="start">
                  <Command>
                    <CommandInput placeholder="Buscar por nombre o código..." />
                    <CommandList>
                      <CommandEmpty>Sin resultados.</CommandEmpty>
                      <CommandGroup>
                        {principales
                          .filter((m) => m.codigo !== target)
                          .map((m) => {
                            const on = draft.includes(m.codigo);
                            return (
                              <CommandItem
                                key={m.codigo}
                                value={`${m.nombre} ${m.codigo}`}
                                onSelect={() => toggle(m.codigo)}
                              >
                                <Check className={cn("size-4", on ? "opacity-100" : "opacity-0")} />
                                <span className="flex-1 truncate">{m.nombre}</span>
                                <span className="font-mono text-xs text-muted-foreground">{m.codigo}</span>
                              </CommandItem>
                            );
                          })}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>

              {draft.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {draft.map((c) => {
                    const m = principales.find((x) => x.codigo === c);
                    return (
                      <Badge key={c} variant="secondary" className="gap-1 pr-1">
                        <span className="max-w-40 truncate">{m?.nombre ?? c}</span>
                        <button
                          onClick={() => toggle(c)}
                          className="rounded-sm hover:bg-muted-foreground/20"
                          title="Quitar"
                        >
                          <X className="size-3" />
                        </button>
                      </Badge>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {errorGuardar && <p className="text-sm text-destructive">{errorGuardar}</p>}

        <DialogFooter>
          <Button variant="outline" onClick={() => handleOpenChange(false)}>
            {puedeEditar ? "Cancelar" : "Cerrar"}
          </Button>
          {puedeEditar && (
            <Button onClick={save} disabled={!target || guardando}>
              {guardando ? "Guardando…" : "Guardar"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
