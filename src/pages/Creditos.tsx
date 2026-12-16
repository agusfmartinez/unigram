import { useMemo, useState } from "react";
import { Award, Search, ChevronDown } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyState } from "@/components/EmptyState";
import { StatusBadge, NotaCircle } from "@/components/StatusBadge";
import { cn } from "@/lib/utils";
import { estaAprobada } from "@/lib/estado";
import {
  categoriaAcaDe,
  creditosObtenidos,
  META_LICENCIATURA,
  META_TECNICATURA,
  type CreditosObtenidos,
  type MetaSacau,
} from "@/lib/creditos";
import { useActiveCarrera } from "@/store/useAppStore";
import type { Materia } from "@/types";

type Grupo = "UC" | "AU" | "EF" | "Otros";

const rango = (m: Materia) =>
  estaAprobada(m.estado) ? 0 : m.estado === "en_curso" || m.estado === "regularizada" ? 1 : 2;

function grupoDe(m: Materia): Grupo {
  if (m.codigo.startsWith("AU_") || m.nombre.startsWith("AU_")) return "AU";
  const cat = m.categoriaAca ?? categoriaAcaDe(m.codigo);
  if (cat === "UC") return "UC";
  if (cat === "EF") return "EF";
  return "Otros";
}

function Barra({ valor, meta, color }: { valor: number; meta: number; color: string }) {
  const pct = meta > 0 ? Math.min(100, (valor / meta) * 100) : 0;
  return (
    <div className="h-2 overflow-hidden rounded-full bg-muted">
      <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: color }} />
    </div>
  );
}

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace(".", ","));

/**
 * Progreso SACAU de un título: total + mínimos de UC y EF. Lo que excede los
 * mínimos (o no tiene categoría) cuenta como "a elección".
 */
function SacauCard({ titulo, obt, meta }: { titulo: string; obt: CreditosObtenidos; meta: MetaSacau }) {
  const completo = obt.total >= meta.total && obt.uc >= meta.uc && obt.ef >= meta.ef;
  const libreMeta = meta.total - meta.uc - meta.ef;
  const libre = Math.max(0, obt.total - Math.min(obt.uc, meta.uc) - Math.min(obt.ef, meta.ef));
  const filas: { label: string; hint: string; valor: number; meta: number }[] = [
    { label: "Unidades curriculares", hint: "UC · materias electivas y AU", valor: obt.uc, meta: meta.uc },
    { label: "Experiencias formativas", hint: "EF · cursos, congresos, extensión…", valor: obt.ef, meta: meta.ef },
    { label: "A elección", hint: "UC o EF por encima del mínimo", valor: libre, meta: libreMeta },
  ];
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Créditos ACA · {titulo}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <div className="mb-1.5 flex items-end justify-between">
            <span
              className="text-2xl font-semibold tabular-nums"
              style={{ color: completo ? "var(--aprobado)" : undefined }}
            >
              {fmt(obt.total)}
              <span className="text-sm font-normal text-muted-foreground"> / {meta.total}</span>
            </span>
            {completo && (
              <Badge variant="outline" className="bg-aprobado/15 text-aprobado border-aprobado/20">
                ✓ Completo
              </Badge>
            )}
          </div>
          <Barra valor={obt.total} meta={meta.total} color={completo ? "var(--aprobado)" : "var(--en-curso)"} />
        </div>
        <div className="space-y-3">
          {filas.map((f) => {
            const ok = f.valor >= f.meta;
            return (
              <div key={f.label}>
                <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
                  <span className="min-w-0">
                    <span className="font-medium">{f.label}</span>{" "}
                    <span className="text-xs text-muted-foreground">{f.hint}</span>
                  </span>
                  <span className="shrink-0 tabular-nums" style={{ color: ok ? "var(--aprobado)" : undefined }}>
                    {fmt(Math.min(f.valor, f.meta))}
                    <span className="text-muted-foreground"> / {f.meta}</span>
                  </span>
                </div>
                <Barra valor={f.valor} meta={f.meta} color={ok ? "var(--aprobado)" : "var(--pendiente)"} />
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}

function GrupoCard({
  titulo,
  items,
  defaultOpen = true,
}: {
  titulo: string;
  items: Materia[];
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const obtenidas = items.filter((m) => estaAprobada(m.estado)).length;

  if (items.length === 0) return null;

  return (
    <Card className="gap-3 py-3 sm:gap-6 sm:py-6">
      <CardHeader
        className="flex cursor-pointer flex-row items-center justify-between gap-3 space-y-0 px-3 sm:px-6"
        onClick={() => setOpen((v) => !v)}
      >
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <span className="text-xs font-semibold sm:text-sm">{titulo}</span>
          <div className="flex flex-wrap gap-2">
            <Badge variant="secondary">{items.length} total</Badge>
            {obtenidas > 0 && (
              <Badge variant="outline" className="bg-aprobado/15 text-aprobado border-aprobado/20">
                {obtenidas} obtenidas
              </Badge>
            )}
          </div>
        </div>
        <button
          className="shrink-0 rounded-md p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          title={open ? "Colapsar" : "Abrir"}
        >
          <ChevronDown
            className={cn("size-4 transition-transform duration-300 ease-in-out", !open && "-rotate-90")}
          />
        </button>
      </CardHeader>
      <div
        className={cn(
          "grid transition-all duration-300 ease-in-out",
          open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
        )}
      >
        <div className="overflow-hidden">
          <CardContent className="px-2 sm:px-6">
            <Table className="table-fixed min-w-[560px]">
              <TableHeader>
                <TableRow>
                  <TableHead>Actividad</TableHead>
                  <TableHead className="w-28">Código</TableHead>
                  <TableHead className="w-20">Créditos</TableHead>
                  <TableHead className="w-36">Estado</TableHead>
                  <TableHead className="w-16">Nota</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((m) => (
                  <TableRow key={m.id}>
                    <TableCell className="align-top font-medium">
                      <span className="break-words whitespace-normal">{m.nombre}</span>
                    </TableCell>
                    <TableCell className="align-top">
                      <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-muted-foreground">
                        {m.codigo}
                      </code>
                    </TableCell>
                    <TableCell className="align-top text-muted-foreground">{m.creditos || "—"}</TableCell>
                    <TableCell className="align-top">
                      <StatusBadge estado={m.estado} />
                    </TableCell>
                    <TableCell className="align-top">
                      <NotaCircle nota={m.nota} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </div>
      </div>
    </Card>
  );
}

export function Creditos() {
  const carrera = useActiveCarrera();
  const [soloAprobadas, setSoloAprobadas] = useState(false);
  const [busqueda, setBusqueda] = useState("");

  const noPrincipales = useMemo(
    () => (carrera?.materias ?? []).filter((m) => !m.esPrincipal),
    [carrera],
  );

  const obt = useMemo(() => creditosObtenidos(noPrincipales), [noPrincipales]);

  const { uc, au, ef, otros } = useMemo(() => {
    const base = noPrincipales.filter((m) => {
      const okAprob = !soloAprobadas || estaAprobada(m.estado);
      const okBusqueda = !busqueda || m.nombre.toLowerCase().includes(busqueda.toLowerCase());
      return okAprob && okBusqueda;
    })
      // Lo cursado primero (aprobadas, después en curso): las listas son largas.
      .sort((a, b) => rango(a) - rango(b));
    return {
      uc: base.filter((m) => grupoDe(m) === "UC"),
      au: base.filter((m) => grupoDe(m) === "AU"),
      ef: base.filter((m) => grupoDe(m) === "EF"),
      otros: base.filter((m) => grupoDe(m) === "Otros"),
    };
  }, [noPrincipales, soloAprobadas, busqueda]);

  if (!carrera) {
    return (
      <EmptyState
        icon={Award}
        title="Sin carrera activa"
        text="Importá el plan de estudios para ver créditos y electivas."
      />
    );
  }

  if (noPrincipales.length === 0) {
    return (
      <EmptyState
        icon={Award}
        title="Sin créditos ni electivas"
        text="Esta carrera no tiene actividades extracurriculares ni materias genéricas en el plan."
      />
    );
  }

  const totalFiltrado = uc.length + au.length + ef.length + otros.length;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <SacauCard titulo="Título de grado" obt={obt} meta={META_LICENCIATURA} />
        <SacauCard titulo="Título intermedio" obt={obt} meta={META_TECNICATURA} />
      </div>

      <div className="flex flex-wrap items-center gap-2 sm:gap-3">
        <div className="relative w-full sm:max-w-60 sm:flex-1">
          <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="pl-8"
            placeholder="Buscar..."
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
          />
        </div>
        <div
          role="tablist"
          aria-label="Mostrar"
          className="inline-flex rounded-lg border bg-muted/40 p-0.5 text-sm"
        >
          {(
            [
              [false, "Todas"],
              [true, "Solo aprobadas"],
            ] as const
          ).map(([valor, label]) => (
            <button
              key={label}
              type="button"
              role="tab"
              aria-selected={soloAprobadas === valor}
              onClick={() => setSoloAprobadas(valor)}
              className={cn(
                "rounded-md px-3 py-1.5 font-medium whitespace-nowrap transition-colors",
                soloAprobadas === valor
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {totalFiltrado === 0 ? (
        <div className="py-8 text-center text-sm text-muted-foreground">
          Nada para mostrar con este filtro.
        </div>
      ) : (
        <>
          <GrupoCard titulo="Unidades curriculares (UC)" items={uc} />
          <GrupoCard titulo="Asignaturas electivas (AU · cuentan como UC)" items={au} defaultOpen={false} />
          <GrupoCard titulo="Experiencias formativas (EF)" items={ef} defaultOpen={false} />
          <GrupoCard titulo="Otras actividades" items={otros} />
        </>
      )}
    </div>
  );
}
