import { useEffect, useRef, useState } from "react";
import { BadgeCheck, CalendarDays, Check, Download, Pencil, Plus, RefreshCw, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { carreraAPlan } from "@/lib/plantillas";
import { cn } from "@/lib/utils";
import { leerPlan } from "@/lib/parsers/leerArchivo";
import { carreraId } from "@/store/useAppStore";
import { CargarOfertaDialog } from "@/components/oferta/CargarOfertaDialog";
import { abrirSincronizar } from "@/store/useSincronizarCalendario";
import {
  borrarCalendario,
  borrarPlanCatalogo,
  borrarReclamo,
  idPlanNuevo,
  cargarReclamos,
  ofertasDePlan,
  borrarUniversidad,
  guardarUniversidad,
  moverPlanCatalogo,
  publicarPlan,
  recargarCatalogo,
  universidadDe,
  useCatalogo,
  verificarPlan,
  verificarUniversidad,
} from "@/store/useCatalogo";
import type { Carrera, PlanCatalogo, Reclamo, Turno, Universidad } from "@/types";
import { IDS_TURNO, TURNOS_BASE, turnosDe } from "@/lib/turnos";

const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 40);

const fecha = (iso: string) =>
  iso ? new Date(iso).toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric" }) : "—";

/** Marca de lo aportado por usuarios que el admin todavía no revisó. */
function MarcaAporte({ texto = "Aportado" }: { texto?: string }) {
  return (
    <span className="ml-2 inline-block rounded bg-amber-500/15 px-1.5 py-0.5 align-middle text-[11px] font-medium text-amber-700 dark:text-amber-400">
      {texto}
    </span>
  );
}

const contarCorrelativas = (p: PlanCatalogo) =>
  Object.values(p.correlatividades ?? {}).filter((l) => l.length > 0).length;

export function Admin() {
  const planes = useCatalogo((s) => s.planes);
  const universidades = useCatalogo((s) => s.universidades);
  const estado = useCatalogo((s) => s.estado);
  const errorCatalogo = useCatalogo((s) => s.error);
  const [borrando, setBorrando] = useState<PlanCatalogo | null>(null);
  const [moviendo, setMoviendo] = useState<PlanCatalogo | null>(null);
  const [ofertasDe, setOfertasDe] = useState<PlanCatalogo | null>(null);
  const ofertas = useCatalogo((s) => s.ofertas);
  const calendarios = useCatalogo((s) => s.calendarios);
  const [editandoUni, setEditandoUni] = useState<Universidad | "nueva" | null>(null);
  const [subiendoPara, setSubiendoPara] = useState<string>("");
  const [aPublicar, setAPublicar] = useState<APublicar | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const [reclamos, setReclamos] = useState<Reclamo[]>([]);
  const leerReclamos = () =>
    cargarReclamos()
      .then(setReclamos)
      .catch((e) => setError("No se pudieron leer los reclamos: " + (e as Error).message));

  useEffect(() => {
    recargarCatalogo();
    leerReclamos();
  }, []);

  /** Aplica al plan del catálogo el título intermedio propuesto y cierra el reclamo. */
  const aplicarPropuesta = async (r: Reclamo, p: PlanCatalogo) => {
    const codigos = new Set(r.propuesta?.tituloIntermedio ?? []);
    setError(null);
    try {
      await publicarPlan({
        ...p,
        materias: p.materias.map((m) => ({ ...m, tituloIntermedio: codigos.has(m.codigo) })),
        actualizadoEn: new Date().toISOString(),
      });
      await resolverReclamo(r);
      setAviso(`Título intermedio aplicado a ${p.nombre}.`);
    } catch (e) {
      setError("No se pudo aplicar: " + (e as Error).message);
    }
  };

  /** Borra un calendario reclamado: el próximo alumno que sincronice lo vuelve a cargar. */
  const borrarCalendarioReclamado = async (r: Reclamo) => {
    setError(null);
    try {
      await borrarCalendario(r.objetivoId);
      await resolverReclamo(r);
      setAviso("Calendario borrado. Se vuelve a cargar cuando un alumno lo sincronice.");
    } catch (e) {
      setError("No se pudo borrar: " + (e as Error).message);
    }
  };

  const resolverReclamo = async (r: Reclamo) => {
    setError(null);
    try {
      await borrarReclamo(r.id);
      setReclamos((rs) => rs.filter((x) => x.id !== r.id));
    } catch (e) {
      setError("No se pudo cerrar el reclamo: " + (e as Error).message);
    }
  };

  const planesDe = (uniId: string) =>
    planes.filter((p) => universidadDe(p, universidades)?.id === uniId);
  const sinUniversidad = planes.filter((p) => !universidadDe(p, universidades));
  const planesAportados = planes.filter((p) => p.verificado === false);
  const unisAportadas = universidades.filter((u) => u.verificado === false);
  const ofertasAportadas = ofertas.filter((o) => o.verificado === false);

  const verificar = async (tipo: "plan" | "universidad", id: string) => {
    setError(null);
    try {
      if (tipo === "plan") await verificarPlan(id);
      else await verificarUniversidad(id);
    } catch (e) {
      setError("No se pudo verificar: " + (e as Error).message);
    }
  };

  const subirXls = (uniId: string) => {
    setSubiendoPara(uniId);
    setError(null);
    setAviso(null);
    fileRef.current?.click();
  };

  const leerXls = async (file: File) => {
    try {
      const { carrera: base, correlatividades: delArchivo, formato, avisos } = await leerPlan(file);
      if (base.materias.length === 0) throw new Error("el archivo no tiene materias");
      // La plantilla no trae carrera ni versión: se escriben en el diálogo, y
      // sus correlativas son las del archivo.
      if (formato === "plantilla") {
        setAPublicar({
          carrera: {
            ...base,
            id: "",
            correlatividades: delArchivo ?? {},
            cursadas: {},
            importadaEn: new Date().toISOString(),
          },
          uniId: subiendoPara,
          plantilla: true,
          avisos: avisos ?? [],
        });
        return;
      }
      const id = carreraId(base.nombre, base.version);
      // Si el plan ya estaba, se conservan sus correlativas (pueden tener
      // ediciones del admin); si no, las del archivo (el PDF de UNLAM las trae).
      const previas = planes.find((p) => p.id === id)?.correlatividades;
      const correlatividades =
        previas && Object.keys(previas).length > 0 ? previas : (delArchivo ?? {});
      setAPublicar({
        carrera: { ...base, id, correlatividades, cursadas: {}, importadaEn: new Date().toISOString() },
        uniId: subiendoPara,
        plantilla: false,
        avisos: [],
      });
    } catch (e) {
      setError("No se pudo leer el plan: " + (e as Error).message);
    }
  };

  const confirmarBorrado = async () => {
    if (!borrando) return;
    setOcupado(true);
    setError(null);
    try {
      await borrarPlanCatalogo(borrando.id);
      setBorrando(null);
    } catch (e) {
      setError("No se pudo borrar: " + (e as Error).message);
    } finally {
      setOcupado(false);
    }
  };

  const borrarUni = async (u: Universidad) => {
    setError(null);
    try {
      await borrarUniversidad(u.id);
    } catch (e) {
      setError("No se pudo borrar: " + (e as Error).message);
    }
  };

  const tablaPlanes = (lista: PlanCatalogo[]) =>
    lista.length === 0 ? (
      <p className="px-4 py-4 text-sm text-muted-foreground">Todavía no hay planes publicados.</p>
    ) : (
      <div className="overflow-x-auto">
        {/* Anchos fijos: las columnas quedan alineadas entre universidades. */}
        <Table className="min-w-[820px] table-fixed [&_td:first-child]:pl-4 [&_th:first-child]:pl-4 [&_td:last-child]:pr-3">
          <colgroup>
            <col />
            <col className="w-[22%]" />
            <col className="w-24" />
            <col className="w-28" />
            <col className="w-32" />
            <col className="w-28" />
            <col className="w-24" />
          </colgroup>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="text-xs text-muted-foreground">Carrera / plan</TableHead>
              <TableHead className="text-xs text-muted-foreground">Facultad</TableHead>
              <TableHead className="text-right text-xs text-muted-foreground">Materias</TableHead>
              <TableHead className="text-right text-xs text-muted-foreground">Correlativas</TableHead>
              <TableHead className="text-xs text-muted-foreground">Oferta</TableHead>
              <TableHead className="text-xs text-muted-foreground">Actualizado</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {lista.map((p) => (
              <TableRow key={p.id}>
                <TableCell className="whitespace-normal">
                  <div className="font-medium">
                    {p.nombre}
                    {p.verificado === false && <MarcaAporte />}
                  </div>
                  <div className="font-mono text-xs text-muted-foreground">
                    {p.codigo} · {p.version}
                  </div>
                </TableCell>
                <TableCell className="truncate text-sm" title={p.facultad || undefined}>
                  {p.facultad || "—"}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {p.materias.filter((m) => m.esPrincipal).length}
                  <span className="text-muted-foreground">
                    {" "}+ {p.materias.filter((m) => !m.esPrincipal).length}
                  </span>
                </TableCell>
                <TableCell className="text-right tabular-nums">{contarCorrelativas(p)}</TableCell>
                <TableCell>
                  <Button variant="outline" size="sm" onClick={() => setOfertasDe(p)}>
                    <CalendarDays className="size-3.5" />
                    {(() => {
                      const os = ofertasDePlan(ofertas, p.id);
                      return os.length === 0 ? "Cargar" : os[0].cuatrimestre.replace("-", " ");
                    })()}
                  </Button>
                </TableCell>
                <TableCell className="tabular-nums">{fecha(p.actualizadoEn)}</TableCell>
                <TableCell>
                  <div className="flex justify-end">
                    <Button
                      variant="ghost"
                      size="icon"
                      title="Cambiar universidad / facultad"
                      onClick={() => setMoviendo(p)}
                    >
                      <Pencil className="size-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      title="Quitar del catálogo"
                      onClick={() => setBorrando(p)}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    );

  const cantAportes = planesAportados.length + unisAportadas.length + ofertasAportadas.length;
  const hayAportes = cantAportes > 0;

  return (
    <div className="space-y-6">
      {reclamos.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Reclamos{" "}
              <span className="font-normal text-muted-foreground tabular-nums">· {reclamos.length}</span>
            </CardTitle>
            <p className="max-w-prose text-sm text-pretty text-muted-foreground">
              Usuarios que avisan que un plan u horarios cargados por otra persona tienen errores.
              Revisalo, corregilo o borralo, y marcá el reclamo como resuelto.
            </p>
          </CardHeader>
          <CardContent>
            <ul className="divide-y rounded-lg border">
              {reclamos.map((r) => {
                const p = planes.find((x) => x.id === r.planId);
                const sigue =
                  r.tipo === "plan"
                    ? !!p
                    : r.tipo === "calendario"
                      ? calendarios.some((c) => c.id === r.objetivoId)
                      : ofertas.some((o) => o.id === r.objetivoId);
                return (
                  <li key={r.id} className="space-y-2 px-4 py-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-medium">{r.titulo}</div>
                        <div className="text-xs text-muted-foreground">
                          {r.tipo === "oferta" ? "Horarios" : r.tipo === "calendario" ? "Calendario" : "Plan"} ·{" "}
                          {fecha(r.creadoEn)}
                          {!sigue && " · ya no existe"}
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        {r.tipo === "oferta" && p && (
                          <Button variant="outline" size="sm" onClick={() => setOfertasDe(p)}>
                            <CalendarDays className="size-3.5" /> Ver horarios
                          </Button>
                        )}
                        {r.tipo === "calendario" && sigue && (
                          <Button variant="outline" size="sm" onClick={() => borrarCalendarioReclamado(r)}>
                            <Trash2 className="size-3.5" /> Borrar calendario
                          </Button>
                        )}
                        {r.propuesta && p && (
                          <Button size="sm" onClick={() => aplicarPropuesta(r, p)}>
                            <BadgeCheck className="size-3.5" /> Aplicar al plan
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant={r.propuesta ? "outline" : "default"}
                          onClick={() => resolverReclamo(r)}
                        >
                          <Check className="size-3.5" /> {r.propuesta ? "Descartar" : "Resuelto"}
                        </Button>
                      </div>
                    </div>
                    <p className="text-sm whitespace-pre-wrap">{r.motivo}</p>
                    {r.propuesta && p && (
                      <details className="text-sm">
                        <summary className="cursor-pointer text-muted-foreground">
                          {r.propuesta.tituloIntermedio.length} materias propuestas para el título
                          intermedio
                          {p.materias.some((m) => m.tituloIntermedio) &&
                            " (el plan ya tiene uno: se reemplaza)"}
                        </summary>
                        <ul className="mt-1 columns-1 text-xs sm:columns-2">
                          {p.materias
                            .filter((m) => r.propuesta!.tituloIntermedio.includes(m.codigo))
                            .sort((a, b) => (a.anio ?? 99) - (b.anio ?? 99))
                            .map((m) => (
                              <li key={m.codigo}>
                                {m.anio ? `${m.anio}° · ` : ""}
                                {m.nombre} <span className="font-mono text-muted-foreground">({m.codigo})</span>
                              </li>
                            ))}
                        </ul>
                      </details>
                    )}
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>
      )}

      {hayAportes && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Aportes de la comunidad{" "}
              <span className="font-normal text-muted-foreground tabular-nums">
                · {cantAportes} sin revisar
              </span>
            </CardTitle>
            <p className="max-w-prose text-sm text-pretty text-muted-foreground">
              Lo publicaron usuarios y ya lo ven todos. Revisalo: verificar le quita la marca de
              aportado (y su autor ya no puede cambiarlo); si está mal o repetido, borralo.
            </p>
          </CardHeader>
          <CardContent className="space-y-4">
            {unisAportadas.length > 0 && (
              <ul className="divide-y rounded-lg border">
                {unisAportadas.map((u) => {
                  const cant = planesDe(u.id).length;
                  return (
                    <li key={u.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                      <div className="min-w-0">
                        <div className="font-medium">
                          {u.nombre}
                          {u.sigla && <span className="font-normal text-muted-foreground"> · {u.sigla}</span>}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          Universidad nueva · {cant} {cant === 1 ? "plan" : "planes"}
                          {u.facultades.length > 0 && ` · ${u.facultades.join(" · ")}`}
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <Button variant="outline" size="sm" onClick={() => setEditandoUni(u)}>
                          <Pencil className="size-3.5" /> Editar
                        </Button>
                        <Button size="sm" onClick={() => verificar("universidad", u.id)}>
                          <BadgeCheck className="size-3.5" /> Verificar
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          title={cant > 0 ? "Tiene planes: borralos o movelos antes" : "Borrar universidad"}
                          disabled={cant > 0}
                          onClick={() => borrarUni(u)}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            {planesAportados.length > 0 && (
              <ul className="divide-y rounded-lg border">
                {planesAportados.map((p) => {
                  const uni = universidadDe(p, universidades);
                  const sinAnio = p.materias.filter((m) => m.esPrincipal && m.anio == null).length;
                  const porAnio = [...new Set(p.materias.map((m) => m.anio ?? 0))].sort(
                    (a, b) => (a || 99) - (b || 99),
                  );
                  return (
                    <li key={p.id} className="space-y-2 px-4 py-3">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="font-medium">
                            {p.nombre} <span className="font-normal text-muted-foreground">· {p.version}</span>
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {uni ? (uni.sigla || uni.nombre) : p.universidad || "Sin universidad"}
                            {p.facultad && ` · ${p.facultad}`} ·{" "}
                            {p.materias.filter((m) => m.esPrincipal).length} materias
                            {p.materias.some((m) => !m.esPrincipal) &&
                              ` + ${p.materias.filter((m) => !m.esPrincipal).length} electivas`}{" "}
                            · {contarCorrelativas(p)} con correlativas · {fecha(p.actualizadoEn)}
                          </div>
                          {sinAnio > 0 && (
                            <div className="text-xs text-amber-700 dark:text-amber-400">
                              {sinAnio} materias sin año
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-1">
                          <Button size="sm" onClick={() => verificar("plan", p.id)}>
                            <BadgeCheck className="size-3.5" /> Verificar
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            title="Cambiar universidad / facultad"
                            onClick={() => setMoviendo(p)}
                          >
                            <Pencil className="size-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            title="Quitar del catálogo"
                            onClick={() => setBorrando(p)}
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        </div>
                      </div>
                      <details className="text-sm">
                        <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">
                          Ver materias
                        </summary>
                        <div className="mt-2 grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
                          {porAnio.map((a) => (
                            <div key={a}>
                              <div className="text-xs font-medium text-muted-foreground">
                                {a ? `${a}° año` : "Sin año"}
                              </div>
                              <ul className="mt-1 space-y-0.5">
                                {p.materias
                                  .filter((m) => (m.anio ?? 0) === a)
                                  .map((m) => (
                                    <li key={m.codigo} className="flex gap-2">
                                      <span className="w-12 shrink-0 font-mono text-xs text-muted-foreground">
                                        {m.codigo}
                                      </span>
                                      <span className={m.esPrincipal ? "" : "text-muted-foreground"}>
                                        {m.nombre}
                                        {(p.correlatividades?.[m.codigo]?.length ?? 0) > 0 && (
                                          <span className="text-xs text-muted-foreground">
                                            {" "}← {p.correlatividades[m.codigo].join(", ")}
                                          </span>
                                        )}
                                      </span>
                                    </li>
                                  ))}
                              </ul>
                            </div>
                          ))}
                        </div>
                      </details>
                    </li>
                  );
                })}
              </ul>
            )}

            {ofertasAportadas.length > 0 && (
              <ul className="divide-y rounded-lg border">
                {ofertasAportadas.map((o) => {
                  const p = planes.find((x) => x.id === o.planId);
                  return (
                    <li key={o.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                      <div className="min-w-0">
                        <div className="font-medium">{p?.nombre ?? o.planId}</div>
                        <div className="text-xs text-muted-foreground">
                          Horarios · {o.cuatrimestre.replace("-", " ")} · {o.comisiones.length} comisiones
                        </div>
                      </div>
                      {p && (
                        <Button variant="outline" size="sm" onClick={() => setOfertasDe(p)}>
                          <CalendarDays className="size-3.5" /> Revisar
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <CardTitle className="text-base">Universidades y planes de estudio</CardTitle>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                recargarCatalogo();
                leerReclamos();
              }}
              disabled={estado === "cargando"}
            >
              <RefreshCw className={estado === "cargando" ? "size-3.5 animate-spin" : "size-3.5"} />
              Recargar
            </Button>
            <Button
              variant="outline"
              size="sm"
              title="Plantilla Excel para cargar un plan a mano"
              onClick={async () => (await import("@/lib/parsers/plantillaPlan")).descargarPlantilla()}
            >
              <Download className="size-3.5" /> Plantilla
            </Button>
            <Button size="sm" onClick={() => setEditandoUni("nueva")}>
              <Plus className="size-3.5" /> Universidad
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          <p className="max-w-prose text-sm text-pretty text-muted-foreground">
            Los usuarios eligen su universidad y después su carrera. Los planes se cargan con el XLS
            del SIU Guaraní, un PDF compatible o la plantilla de Unigram: se publican materias y
            créditos, nunca notas ni datos personales. Las correlativas se editan activando la
            carrera y usando el mapa de Correlatividades; se publican al guardar.
          </p>
          {errorCatalogo && estado === "error" && (
            <p className="text-sm text-destructive">No se pudo leer el catálogo: {errorCatalogo}</p>
          )}
          {error && <p className="text-sm text-destructive">{error}</p>}
          {aviso && <p className="text-sm">{aviso}</p>}

          <input
            ref={fileRef}
            type="file"
            accept=".xls,.xlsx,.pdf"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) leerXls(f);
              e.target.value = "";
            }}
          />

          {universidades.length === 0 && (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Todavía no hay universidades. Empezá agregando una.
            </p>
          )}

          {universidades.map((u) => {
            const lista = planesDe(u.id);
            const cal = calendarios.find((c) => c.id === u.id);
            return (
              <section key={u.id} className="overflow-hidden rounded-xl border">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b bg-muted/50 px-4 py-3">
                  <div className="min-w-0">
                    <h3 className="font-semibold">
                      {u.nombre}
                      {u.sigla && <span className="font-normal text-muted-foreground"> · {u.sigla}</span>}
                      {u.verificado === false && <MarcaAporte texto="Aportada" />}
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      {u.facultades.length > 0 ? u.facultades.join(" · ") : "Sin facultades cargadas"}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      title={
                        cal
                          ? `Calendario académico: ${cal.eventos.length} fechas, actualizado el ${fecha(cal.actualizadoEn)}`
                          : "Sin calendario académico: sincronizalo desde la página oficial"
                      }
                      onClick={() => abrirSincronizar(u.id)}
                    >
                      <CalendarDays className="size-3.5" /> Calendario
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => subirXls(u.id)}>
                      <Upload className="size-3.5" /> Subir plan
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      title="Editar universidad"
                      onClick={() => setEditandoUni(u)}
                    >
                      <Pencil className="size-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      title={lista.length > 0 ? "Tiene planes: movelos antes de borrarla" : "Borrar universidad"}
                      disabled={lista.length > 0}
                      onClick={() => borrarUni(u)}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </div>
                {tablaPlanes(lista)}
              </section>
            );
          })}

          {sinUniversidad.length > 0 && (
            <section className="overflow-hidden rounded-xl border border-destructive/40">
              <div className="border-b border-destructive/30 bg-destructive/5 px-4 py-3">
                <h3 className="font-semibold text-destructive">Planes sin universidad</h3>
                <p className="text-xs text-muted-foreground">
                  Usá el lápiz para asignarles una universidad del catálogo.
                </p>
              </div>
              {tablaPlanes(sinUniversidad)}
            </section>
          )}
        </CardContent>
      </Card>

      <PublicarPlan
        valor={aPublicar}
        onClose={() => setAPublicar(null)}
        onPublicado={(t) => setAviso(t)}
      />
      <MoverPlan plan={moviendo} onClose={() => setMoviendo(null)} />
      <CargarOfertaDialog plan={ofertasDe} onClose={() => setOfertasDe(null)} />
      <EditarUniversidad valor={editandoUni} onClose={() => setEditandoUni(null)} />

      <Dialog open={borrando != null} onOpenChange={(o) => !o && setBorrando(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Quitar {borrando?.nombre} del catálogo</DialogTitle>
            <DialogDescription>
              Los usuarios que ya lo tienen conservan su carrera y sus correlativas actuales, pero
              dejan de recibir cambios. Nadie nuevo podrá agregarlo desde la lista.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBorrando(null)}>
              Cancelar
            </Button>
            <Button variant="destructive" onClick={confirmarBorrado} disabled={ocupado}>
              {ocupado ? "Quitando…" : "Quitar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

interface APublicar {
  carrera: Carrera;
  uniId: string;
  /** Viene de la plantilla: carrera y versión se escriben acá. */
  plantilla: boolean;
  avisos: string[];
}

/**
 * Confirmar la publicación de un plan leído de un archivo: universidad y
 * facultad (y, si es la plantilla, carrera y versión).
 */
function PublicarPlan({
  valor,
  onClose,
  onPublicado,
}: {
  valor: APublicar | null;
  onClose: () => void;
  onPublicado: (texto: string) => void;
}) {
  const planes = useCatalogo((s) => s.planes);
  const universidades = useCatalogo((s) => s.universidades);
  const [uniId, setUniId] = useState("");
  const [facultad, setFacultad] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nombre, setNombre] = useState("");
  const [version, setVersion] = useState("");
  const plantilla = !!valor?.plantilla;
  // Carrera y versión se pueden corregir (la plantilla no las trae). El id: con
  // la plantilla, universidad + carrera + versión (como los aportes); con
  // XLS/PDF, carrera + versión.
  const origen: Carrera | null = valor
    ? {
        ...valor.carrera,
        nombre: nombre.trim(),
        version: version.trim(),
        id: plantilla
          ? idPlanNuevo(uniId, nombre.trim(), version.trim())
          : carreraId(nombre.trim(), version.trim()),
      }
    : null;
  const existente = origen?.id ? planes.find((p) => p.id === origen.id) : undefined;

  useEffect(() => {
    if (!valor) return;
    const u = universidades.find((x) => x.id === valor.uniId);
    setUniId(valor.uniId);
    setNombre(valor.carrera.nombre);
    setVersion(valor.carrera.version);
    setFacultad(existente?.facultad ?? (u?.facultades.length === 1 ? u.facultades[0] : ""));
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valor]);

  const uni = universidades.find((u) => u.id === uniId);

  const publicar = async () => {
    if (!origen || !uni || !origen.nombre) return;
    setOcupado(true);
    setError(null);
    try {
      // Lo que publica el admin queda verificado; se conserva quién lo aportó.
      await publicarPlan(
        carreraAPlan(origen, uni, facultad, { verificado: true, creadoPor: existente?.creadoPor }),
      );
      await recordarFacultad(uni, facultad);
      onPublicado(`${origen.nombre} ${existente ? "actualizado" : "publicado"} en el catálogo.`);
      onClose();
    } catch (e) {
      setError("No se pudo publicar: " + (e as Error).message);
    } finally {
      setOcupado(false);
    }
  };

  return (
    <Dialog open={valor != null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Publicar plan</DialogTitle>
          <DialogDescription>
            {origen?.materias.filter((m) => m.esPrincipal).length} materias,{" "}
            {origen?.materias.filter((m) => !m.esPrincipal).length} electivas u optativas,{" "}
            {Object.values(origen?.correlatividades ?? {}).filter((l) => l.length > 0).length} con
            correlativas.
            {existente &&
              (plantilla
                ? " Ya está publicado: se reemplazan las materias y las correlativas."
                : " Ya está publicado: se reemplazan las materias y se conservan las correlativas.")}
          </DialogDescription>
        </DialogHeader>
        {valor && (
          <div className="grid gap-3 sm:grid-cols-[1fr_9rem]">
            <div className="space-y-1.5">
              <Label htmlFor="pub-carrera">Carrera</Label>
              <Input
                id="pub-carrera"
                autoFocus={plantilla}
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                placeholder="Nombre de la carrera"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pub-version">Versión</Label>
              <Input
                id="pub-version"
                value={version}
                onChange={(e) => setVersion(e.target.value)}
                placeholder="Ej.: 2023"
              />
            </div>
          </div>
        )}
        <CamposUbicacion
          uniId={uniId}
          setUniId={setUniId}
          facultad={facultad}
          setFacultad={setFacultad}
        />
        {valor && valor.avisos.length > 0 && (
          <ul className="list-inside list-disc text-xs text-amber-700 dark:text-amber-400">
            {valor.avisos.slice(0, 6).map((a) => (
              <li key={a}>{a}</li>
            ))}
            {valor.avisos.length > 6 && <li>y {valor.avisos.length - 6} avisos más.</li>}
          </ul>
        )}
        {error && <p className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={ocupado}>
            Cancelar
          </Button>
          <Button onClick={publicar} disabled={ocupado || !uni || !nombre.trim()}>
            {ocupado ? "Publicando…" : existente ? "Actualizar" : "Publicar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Facultades conocidas de una universidad: las que tiene cargadas y las que
 * usan sus planes publicados.
 */
function facultadesDe(uni: Universidad, planes: PlanCatalogo[], universidades: Universidad[]): string[] {
  const usadas = planes
    .filter((p) => universidadDe(p, universidades)?.id === uni.id)
    .map((p) => p.facultad.trim());
  return [...new Set([...uni.facultades, ...usadas].filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

/** Si la facultad es nueva para la universidad, la suma a su lista. */
async function recordarFacultad(uni: Universidad, facultad: string): Promise<void> {
  const f = facultad.trim();
  if (!f || uni.facultades.some((x) => x.toLowerCase() === f.toLowerCase())) return;
  await guardarUniversidad({ ...uni, facultades: [...uni.facultades, f] });
}

/** Universidad (del catálogo) + facultad (elegida de las conocidas o nueva). */
function CamposUbicacion({
  uniId,
  setUniId,
  facultad,
  setFacultad,
}: {
  uniId: string;
  setUniId: (id: string) => void;
  facultad: string;
  setFacultad: (f: string) => void;
}) {
  const universidades = useCatalogo((s) => s.universidades);
  const planes = useCatalogo((s) => s.planes);
  const uni = universidades.find((u) => u.id === uniId);
  const facultades = uni ? facultadesDe(uni, planes, universidades) : [];

  if (universidades.length === 0) {
    return (
      <p className="text-sm text-destructive">
        Primero cargá una universidad.
      </p>
    );
  }

  return (
    <div className="grid gap-3">
      <div className="space-y-1.5">
        <Label>Universidad</Label>
        <Select
          value={uniId}
          onValueChange={(id) => {
            setUniId(id);
            const u = universidades.find((x) => x.id === id);
            if (u && !facultadesDe(u, planes, universidades).includes(facultad)) setFacultad("");
          }}
        >
          <SelectTrigger className="w-full">
            <SelectValue placeholder="Elegí la universidad…" />
          </SelectTrigger>
          <SelectContent>
            {universidades.map((u) => (
              <SelectItem key={u.id} value={u.id}>
                {u.nombre}
                {u.sigla ? ` (${u.sigla})` : ""}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="ubicacion-facultad">Facultad, instituto o departamento</Label>
        <Input
          id="ubicacion-facultad"
          list="ubicacion-facultades"
          value={facultad}
          onChange={(e) => setFacultad(e.target.value)}
          placeholder={
            facultades.length > 0 ? "Elegí una de la lista o escribí una nueva" : "Escribila (queda guardada para la próxima)"
          }
          disabled={!uni}
          autoComplete="off"
        />
        <datalist id="ubicacion-facultades">
          {facultades.map((f) => (
            <option key={f} value={f} />
          ))}
        </datalist>
        {facultades.length > 0 && facultades.length <= 8 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {facultades.map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFacultad(f)}
                className={cn(
                  "rounded-md px-2 py-1 text-xs ring-1 ring-border transition-colors hover:bg-muted",
                  f === facultad && "bg-primary/10 text-primary ring-primary/30",
                )}
              >
                {f}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** Cambiar la universidad / facultad de un plan ya publicado. */
function MoverPlan({ plan, onClose }: { plan: PlanCatalogo | null; onClose: () => void }) {
  const universidades = useCatalogo((s) => s.universidades);
  const [uniId, setUniId] = useState("");
  const [facultad, setFacultad] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!plan) return;
    setUniId(universidadDe(plan, universidades)?.id ?? "");
    setFacultad(plan.facultad);
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan]);

  const uni = universidades.find((u) => u.id === uniId);

  const guardar = async () => {
    if (!plan || !uni) return;
    setOcupado(true);
    setError(null);
    try {
      await moverPlanCatalogo(plan.id, {
        universidadId: uni.id,
        universidad: uni.nombre,
        facultad: facultad.trim(),
      });
      await recordarFacultad(uni, facultad);
      onClose();
    } catch (e) {
      setError("No se pudo guardar: " + (e as Error).message);
    } finally {
      setOcupado(false);
    }
  };

  return (
    <Dialog open={plan != null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{plan?.nombre}</DialogTitle>
          <DialogDescription>A qué universidad y facultad pertenece este plan.</DialogDescription>
        </DialogHeader>
        <CamposUbicacion
          uniId={uniId}
          setUniId={setUniId}
          facultad={facultad}
          setFacultad={setFacultad}
        />
        {error && <p className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={guardar} disabled={ocupado || !uni}>
            {ocupado ? "Guardando…" : "Guardar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Horario de cada turno de una universidad (el de siempre si no tiene). */
const horariosDe = (u: Universidad | null): Record<Turno, { desde: string; hasta: string }> =>
  Object.fromEntries(turnosDe(u ?? undefined).map((t) => [t.id, { desde: t.desde, hasta: t.hasta }])) as Record<
    Turno,
    { desde: string; hasta: string }
  >;

function EditarUniversidad({
  valor,
  onClose,
}: {
  valor: Universidad | "nueva" | null;
  onClose: () => void;
}) {
  const universidades = useCatalogo((s) => s.universidades);
  const [nombre, setNombre] = useState("");
  const [sigla, setSigla] = useState("");
  const [facultades, setFacultades] = useState("");
  const [turnos, setTurnos] = useState<Record<Turno, { desde: string; hasta: string }>>(() => horariosDe(null));
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nueva = valor === "nueva";

  useEffect(() => {
    if (!valor) return;
    const u = valor === "nueva" ? null : valor;
    setNombre(u?.nombre ?? "");
    setSigla(u?.sigla ?? "");
    setFacultades(u?.facultades.join("\n") ?? "");
    setTurnos(horariosDe(u));
    setError(null);
  }, [valor]);

  const guardar = async () => {
    const n = nombre.trim();
    if (!n) return;
    const id = nueva ? slug(sigla.trim() || n) : (valor as Universidad).id;
    if (nueva && universidades.some((u) => u.id === id)) {
      setError("Ya existe una universidad con esa sigla o nombre.");
      return;
    }
    setOcupado(true);
    setError(null);
    try {
      await guardarUniversidad({
        id,
        nombre: n,
        sigla: sigla.trim(),
        facultades: [...new Set(facultades.split("\n").map((f) => f.trim()).filter(Boolean))],
        // Solo si algún turno no es el de siempre.
        ...(IDS_TURNO.some(
          (t) => turnos[t].desde !== TURNOS_BASE[t].desde || turnos[t].hasta !== TURNOS_BASE[t].hasta,
        )
          ? { turnos }
          : {}),
        // Editar no verifica: se conserva quién la aportó y si está revisada.
        ...(nueva
          ? {}
          : { creadoPor: (valor as Universidad).creadoPor, verificado: (valor as Universidad).verificado }),
      });
      onClose();
    } catch (e) {
      setError("No se pudo guardar: " + (e as Error).message);
    } finally {
      setOcupado(false);
    }
  };

  return (
    <Dialog open={valor != null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{nueva ? "Nueva universidad" : "Editar universidad"}</DialogTitle>
          <DialogDescription>
            Si renombrás la universidad, los planes publicados conservan el nombre anterior hasta
            que los vuelvas a guardar.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
            <div className="space-y-1.5">
              <Label htmlFor="uni-nombre">Nombre</Label>
              <Input
                id="uni-nombre"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                placeholder="Universidad Nacional de…"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="uni-sigla">Sigla</Label>
              <Input
                id="uni-sigla"
                value={sigla}
                onChange={(e) => setSigla(e.target.value)}
                placeholder="UNx"
                disabled={!nueva}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="uni-facultades">Facultades / institutos (uno por línea)</Label>
            <textarea
              id="uni-facultades"
              value={facultades}
              onChange={(e) => setFacultades(e.target.value)}
              rows={4}
              placeholder="Instituto de Tecnología e Ingeniería"
              className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
            />
          </div>
          <fieldset className="space-y-1.5">
            <legend className="text-sm font-medium">Horario de los turnos</legend>
            {IDS_TURNO.map((t) => (
              <div key={t} className="flex items-center gap-2 text-sm">
                <span className="w-16 text-muted-foreground">{TURNOS_BASE[t].label}</span>
                <Input
                  type="time"
                  aria-label={`${TURNOS_BASE[t].label}: desde`}
                  value={turnos[t].desde}
                  onChange={(e) => setTurnos((v) => ({ ...v, [t]: { ...v[t], desde: e.target.value } }))}
                  className="w-28"
                />
                <span className="text-muted-foreground">a</span>
                <Input
                  type="time"
                  aria-label={`${TURNOS_BASE[t].label}: hasta`}
                  value={turnos[t].hasta}
                  onChange={(e) => setTurnos((v) => ({ ...v, [t]: { ...v[t], hasta: e.target.value } }))}
                  className="w-28"
                />
              </div>
            ))}
          </fieldset>
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={guardar} disabled={ocupado || !nombre.trim()}>
            {ocupado ? "Guardando…" : "Guardar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
