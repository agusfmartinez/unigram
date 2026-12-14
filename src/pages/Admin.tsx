import { useEffect, useRef, useState } from "react";
import { BadgeCheck, CalendarDays, Pencil, Plus, RefreshCw, Trash2, Upload } from "lucide-react";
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
import { leerPlan } from "@/lib/parsers/leerArchivo";
import { carreraId } from "@/store/useAppStore";
import {
  claveCodigo,
  cuatrimestreDeNombre,
  leerHojas,
  parseComisiones,
  type ResultadoOferta,
} from "@/lib/parsers/parseOfertaComisiones";
import {
  borrarOferta,
  borrarPlanCatalogo,
  nombreCuatrimestre,
  ofertasDePlan,
  publicarOferta,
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
import type { Carrera, OfertaCatalogo, PlanCatalogo, Universidad } from "@/types";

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
  const [editandoUni, setEditandoUni] = useState<Universidad | "nueva" | null>(null);
  const [subiendoPara, setSubiendoPara] = useState<string>("");
  const [aPublicar, setAPublicar] = useState<{ carrera: Carrera; uniId: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    recargarCatalogo();
  }, []);

  const planesDe = (uniId: string) =>
    planes.filter((p) => universidadDe(p, universidades)?.id === uniId);
  const sinUniversidad = planes.filter((p) => !universidadDe(p, universidades));
  const planesAportados = planes.filter((p) => p.verificado === false);
  const unisAportadas = universidades.filter((u) => u.verificado === false);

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
      const { carrera: base, correlatividades: delArchivo, formato } = await leerPlan(file);
      if (formato === "plantilla")
        throw new Error(
          "la plantilla no trae carrera ni versión: cargala desde Mis datos → Agregar carrera → \"Mi carrera o plan no está\"",
        );
      if (base.materias.length === 0) throw new Error("el archivo no tiene materias");
      const id = carreraId(base.nombre, base.version);
      // Si el plan ya estaba, se conservan sus correlativas (pueden tener
      // ediciones del admin); si no, las del archivo (el PDF de UNLAM las trae).
      const previas = planes.find((p) => p.id === id)?.correlatividades;
      const correlatividades =
        previas && Object.keys(previas).length > 0 ? previas : (delArchivo ?? {});
      setAPublicar({
        carrera: { ...base, id, correlatividades, cursadas: {}, importadaEn: new Date().toISOString() },
        uniId: subiendoPara,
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
      <p className="py-3 text-sm text-muted-foreground">Todavía no hay planes publicados.</p>
    ) : (
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Carrera / plan</TableHead>
              <TableHead>Facultad</TableHead>
              <TableHead className="text-right">Materias</TableHead>
              <TableHead className="text-right">Con correlativas</TableHead>
              <TableHead>Oferta</TableHead>
              <TableHead>Actualizado</TableHead>
              <TableHead className="w-20" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {lista.map((p) => (
              <TableRow key={p.id}>
                <TableCell>
                  <div className="font-medium">
                    {p.nombre}
                    {p.verificado === false && <MarcaAporte />}
                  </div>
                  <div className="font-mono text-xs text-muted-foreground">
                    {p.codigo} · {p.version}
                  </div>
                </TableCell>
                <TableCell className="text-sm">{p.facultad || "—"}</TableCell>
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

  const hayAportes = planesAportados.length + unisAportadas.length > 0;

  return (
    <div className="space-y-6">
      {hayAportes && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Aportes de la comunidad{" "}
              <span className="font-normal text-muted-foreground tabular-nums">
                · {planesAportados.length + unisAportadas.length} sin revisar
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
              onClick={() => recargarCatalogo()}
              disabled={estado === "cargando"}
            >
              <RefreshCw className={estado === "cargando" ? "size-3.5 animate-spin" : "size-3.5"} />
              Recargar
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
            return (
              <section key={u.id} className="space-y-2 border-t pt-5 first-of-type:border-t-0 first-of-type:pt-0">
                <div className="flex flex-wrap items-start justify-between gap-3">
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
                    <Button variant="outline" size="sm" onClick={() => subirXls(u.id)}>
                      <Upload className="size-3.5" /> Subir plan (XLS o PDF)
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
            <section className="space-y-2 border-t pt-5">
              <div>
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
      <OfertasPlan plan={ofertasDe} onClose={() => setOfertasDe(null)} />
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

/** Confirmar la publicación de un plan leído del XLS: universidad y facultad. */
function PublicarPlan({
  valor,
  onClose,
  onPublicado,
}: {
  valor: { carrera: Carrera; uniId: string } | null;
  onClose: () => void;
  onPublicado: (texto: string) => void;
}) {
  const planes = useCatalogo((s) => s.planes);
  const universidades = useCatalogo((s) => s.universidades);
  const [uniId, setUniId] = useState("");
  const [facultad, setFacultad] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const origen = valor?.carrera ?? null;
  const existente = origen ? planes.find((p) => p.id === origen.id) : undefined;

  useEffect(() => {
    if (!valor) return;
    const u = universidades.find((x) => x.id === valor.uniId);
    setUniId(valor.uniId);
    setFacultad(existente?.facultad ?? u?.facultades[0] ?? "");
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valor]);

  const uni = universidades.find((u) => u.id === uniId);

  const publicar = async () => {
    if (!origen || !uni) return;
    setOcupado(true);
    setError(null);
    try {
      // Lo que publica el admin queda verificado; se conserva quién lo aportó.
      await publicarPlan(
        carreraAPlan(origen, uni, facultad, { verificado: true, creadoPor: existente?.creadoPor }),
      );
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
          <DialogTitle>{origen?.nombre}</DialogTitle>
          <DialogDescription>
            <span className="font-mono">
              {origen?.codigo} · {origen?.version}
            </span>
            {" — "}
            {origen?.materias.filter((m) => m.esPrincipal).length} materias,{" "}
            {origen?.materias.filter((m) => !m.esPrincipal).length} actividades de crédito.
            {existente &&
              " Ya está publicado: se reemplazan las materias y se conservan las correlativas."}
          </DialogDescription>
        </DialogHeader>
        <CamposUbicacion
          uniId={uniId}
          setUniId={setUniId}
          facultad={facultad}
          setFacultad={setFacultad}
        />
        {error && <p className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={ocupado}>
            Cancelar
          </Button>
          <Button onClick={publicar} disabled={ocupado || !uni}>
            {ocupado ? "Publicando…" : existente ? "Actualizar" : "Publicar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Universidad (del catálogo) + facultad (de las de esa universidad). */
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
  const uni = universidades.find((u) => u.id === uniId);
  const facultades = uni?.facultades ?? [];

  if (universidades.length === 0) {
    return (
      <p className="text-sm text-destructive">
        Primero cargá una universidad.
      </p>
    );
  }

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1.5">
        <Label>Universidad</Label>
        <Select
          value={uniId}
          onValueChange={(id) => {
            setUniId(id);
            const u = universidades.find((x) => x.id === id);
            if (u && !u.facultades.includes(facultad)) setFacultad(u.facultades[0] ?? "");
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
        <Label>Facultad / instituto</Label>
        {facultades.length > 0 ? (
          <Select value={facultades.includes(facultad) ? facultad : ""} onValueChange={setFacultad}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Elegí la facultad…" />
            </SelectTrigger>
            <SelectContent>
              {facultades.map((f) => (
                <SelectItem key={f} value={f}>
                  {f}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          <Input
            value={facultad}
            onChange={(e) => setFacultad(e.target.value)}
            placeholder={uni ? "Esta universidad no tiene facultades cargadas" : ""}
            disabled={!uni}
          />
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
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nueva = valor === "nueva";

  useEffect(() => {
    if (!valor) return;
    const u = valor === "nueva" ? null : valor;
    setNombre(u?.nombre ?? "");
    setSigla(u?.sigla ?? "");
    setFacultades(u?.facultades.join("\n") ?? "");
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

/** Ofertas (comisiones y horarios por cuatrimestre) de un plan. */
function OfertasPlan({ plan, onClose }: { plan: PlanCatalogo | null; onClose: () => void }) {
  const ofertas = useCatalogo((s) => s.ofertas);
  const lista = ofertasDePlan(ofertas, plan?.id);
  const fileRef = useRef<HTMLInputElement>(null);
  const [hojas, setHojas] = useState<{ nombre: string; r: ResultadoOferta; enPlan: number }[]>([]);
  const [hoja, setHoja] = useState("");
  // Por defecto, el próximo cuatrimestre: oct–mar → 1C (del año que viene si es
  // fin de año), abr–sep → 2C. Si la hoja lo dice en el nombre, manda la hoja.
  const hoy = new Date();
  const [anio, setAnio] = useState(String(hoy.getFullYear() + (hoy.getMonth() >= 9 ? 1 : 0)));
  const [q, setQ] = useState<"1C" | "2C">(
    hoy.getMonth() >= 3 && hoy.getMonth() < 9 ? "2C" : "1C",
  );
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [verProblemas, setVerProblemas] = useState(false);

  useEffect(() => {
    setHojas([]);
    setHoja("");
    setError(null);
  }, [plan]);

  // Código normalizado → código tal cual está en el plan ("4" ↔ "004").
  const codigosPlan = new Map((plan?.materias ?? []).map((m) => [claveCodigo(m.codigo), m.codigo]));
  /** Solo las comisiones de materias del plan, con el código del plan. */
  const delPlan = (r: ResultadoOferta) =>
    r.comisiones.flatMap((c) => {
      const codigo = codigosPlan.get(claveCodigo(c.codigo));
      return codigo ? [{ ...c, codigo }] : [];
    });

  const elegirHoja = (nombre: string) => {
    setHoja(nombre);
    const c = cuatrimestreDeNombre(nombre);
    if (c) {
      const [a, qq] = c.split("-");
      setAnio(a);
      setQ(qq as "1C" | "2C");
    }
  };

  const leer = async (file: File) => {
    setError(null);
    try {
      const hs = (await leerHojas(file)).map((h) => {
        const r = parseComisiones(h.filas);
        return { nombre: h.nombre, r, enPlan: delPlan(r).length };
      });
      const validas = hs.filter((h) => h.enPlan > 0);
      if (validas.length === 0)
        throw new Error(hs[0]?.r.problemas[0] ?? "ninguna hoja tiene materias de este plan");
      setHojas(validas);
      // Por defecto, el cuatrimestre más reciente según el nombre de la hoja.
      elegirHoja(
        [...validas].sort((a, b) =>
          (cuatrimestreDeNombre(b.nombre) ?? "").localeCompare(cuatrimestreDeNombre(a.nombre) ?? ""),
        )[0].nombre,
      );
    } catch (e) {
      setError("No se pudo leer el Excel: " + (e as Error).message);
    }
  };

  const sel = hojas.find((h) => h.nombre === hoja);
  const cuatrimestre = `${anio}-${q}`;
  const existe = lista.some((o) => o.cuatrimestre === cuatrimestre);

  const publicar = async () => {
    if (!plan || !sel || !/^20\d\d$/.test(anio)) return;
    setOcupado(true);
    setError(null);
    try {
      const o: OfertaCatalogo = {
        id: `${plan.id}__${cuatrimestre}`,
        planId: plan.id,
        cuatrimestre,
        comisiones: delPlan(sel.r),
        publicadoEn: new Date().toISOString(),
      };
      await publicarOferta(o);
      setHojas([]);
      setHoja("");
    } catch (e) {
      setError("No se pudo publicar: " + (e as Error).message);
    } finally {
      setOcupado(false);
    }
  };

  const borrar = async (o: OfertaCatalogo) => {
    setError(null);
    try {
      await borrarOferta(o.id);
    } catch (e) {
      setError("No se pudo borrar: " + (e as Error).message);
    }
  };

  const materias = (o: OfertaCatalogo) => new Set(o.comisiones.map((c) => c.codigo)).size;

  return (
    <Dialog open={plan != null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Oferta de {plan?.nombre}</DialogTitle>
          <DialogDescription>
            Comisiones y horarios por cuatrimestre. Los usuarios los ven en el simulador de
            inscripción.
          </DialogDescription>
        </DialogHeader>

        {lista.length > 0 && (
          <ul className="divide-y rounded-lg ring-1 ring-border">
            {lista.map((o) => (
              <li key={o.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                <div>
                  <div className="font-medium">{nombreCuatrimestre(o.cuatrimestre)}</div>
                  <div className="text-xs text-muted-foreground">
                    {materias(o)} materias · {o.comisiones.length} comisiones · cargada el{" "}
                    {fecha(o.publicadoEn)}
                  </div>
                </div>
                <Button variant="ghost" size="icon" title="Borrar oferta" onClick={() => borrar(o)}>
                  <Trash2 className="size-4" />
                </Button>
              </li>
            ))}
          </ul>
        )}

        <input
          ref={fileRef}
          type="file"
          accept=".xls,.xlsx"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) leer(f);
            e.target.value = "";
          }}
        />

        {hojas.length === 0 ? (
          <div className="space-y-1.5">
            <Button variant="outline" className="w-fit" onClick={() => fileRef.current?.click()}>
              <Upload className="size-4" /> Subir planilla de horarios
            </Button>
            <p className="text-xs text-muted-foreground">
              La planilla oficial de la facultad, descargada como .xlsx. Se toman solo las materias
              de este plan, por código.
            </p>
          </div>
        ) : (
          <div className="space-y-4 rounded-lg bg-muted/40 p-4">
            <div className="space-y-1.5">
              <Label>Hoja</Label>
              <Select value={hoja} onValueChange={elegirHoja}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {hojas.map((h) => (
                    <SelectItem key={h.nombre} value={h.nombre}>
                      {h.nombre.trim()} · {h.enPlan} comisiones del plan
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="of-anio">Año</Label>
                <Input id="of-anio" value={anio} onChange={(e) => setAnio(e.target.value.trim())} />
              </div>
              <div className="space-y-1.5">
                <Label>Cuatrimestre</Label>
                <Select value={q} onValueChange={(v) => setQ(v as "1C" | "2C")}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1C">1er cuatrimestre</SelectItem>
                    <SelectItem value="2C">2do cuatrimestre</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            {sel && (
              <div className="space-y-1 text-sm">
                <p>
                  Se publican {new Set(delPlan(sel.r).map((c) => c.codigo)).size} materias y{" "}
                  {sel.enPlan} comisiones de este plan
                  {delPlan(sel.r).some((c) => c.franjas.length === 0) &&
                    ` (${delPlan(sel.r).filter((c) => c.franjas.length === 0).length} con horario a coordinar)`}
                  .{" "}
                  {sel.r.comisiones.length - sel.enPlan > 0 && (
                    <span className="text-muted-foreground">
                      Se descartan {sel.r.comisiones.length - sel.enPlan} comisiones de materias
                      que no son de este plan.
                    </span>
                  )}
                </p>
                {sel.r.problemas.length > 0 && (
                  <div>
                    <button
                      type="button"
                      className="text-destructive underline-offset-2 hover:underline"
                      onClick={() => setVerProblemas((v) => !v)}
                    >
                      {sel.r.problemas.length} filas con horario que no se pudo leer
                    </button>
                    {verProblemas && (
                      <ul className="mt-1 list-inside list-disc text-xs text-muted-foreground">
                        {sel.r.problemas.map((p, i) => (
                          <li key={i}>{p}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
                {existe && (
                  <p className="text-muted-foreground">
                    Ya hay una oferta de {nombreCuatrimestre(cuatrimestre)}: se reemplaza.
                  </p>
                )}
              </div>
            )}
            <div className="flex gap-2">
              <Button onClick={publicar} disabled={ocupado || !sel || !/^20\d\d$/.test(anio)}>
                {ocupado ? "Publicando…" : existe ? "Reemplazar oferta" : "Publicar oferta"}
              </Button>
              <Button variant="ghost" onClick={() => setHojas([])} disabled={ocupado}>
                Cancelar
              </Button>
            </div>
          </div>
        )}

        {error && <p className="text-sm text-destructive">{error}</p>}
      </DialogContent>
    </Dialog>
  );
}
