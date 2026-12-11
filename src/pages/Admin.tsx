import { useEffect, useRef, useState } from "react";
import { Pencil, Plus, RefreshCw, Trash2, Upload } from "lucide-react";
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
import { parsePlanEstudios } from "@/lib/parsers/parsePlanEstudios";
import { carreraId } from "@/store/useAppStore";
import {
  borrarPlanCatalogo,
  borrarUniversidad,
  guardarUniversidad,
  moverPlanCatalogo,
  publicarPlan,
  recargarCatalogo,
  universidadDe,
  useCatalogo,
} from "@/store/useCatalogo";
import type { Carrera, PlanCatalogo, Universidad } from "@/types";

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

const contarCorrelativas = (p: PlanCatalogo) =>
  Object.values(p.correlatividades ?? {}).filter((l) => l.length > 0).length;

export function Admin() {
  const planes = useCatalogo((s) => s.planes);
  const universidades = useCatalogo((s) => s.universidades);
  const estado = useCatalogo((s) => s.estado);
  const errorCatalogo = useCatalogo((s) => s.error);
  const [borrando, setBorrando] = useState<PlanCatalogo | null>(null);
  const [moviendo, setMoviendo] = useState<PlanCatalogo | null>(null);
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

  const subirXls = (uniId: string) => {
    setSubiendoPara(uniId);
    setError(null);
    setAviso(null);
    fileRef.current?.click();
  };

  const leerXls = async (file: File) => {
    try {
      const { carrera: base } = await parsePlanEstudios(file);
      if (base.materias.length === 0) throw new Error("el archivo no tiene materias");
      const id = carreraId(base.nombre, base.version);
      // El XLS del SIU no trae correlativas: si el plan ya estaba, se conservan.
      const correlatividades = planes.find((p) => p.id === id)?.correlatividades ?? {};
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
              <TableHead>Actualizado</TableHead>
              <TableHead className="w-20" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {lista.map((p) => (
              <TableRow key={p.id}>
                <TableCell>
                  <div className="font-medium">{p.nombre}</div>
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

  return (
    <div className="space-y-6">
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
            del plan de estudios del SIU: se publican materias y créditos, nunca notas ni datos
            personales. Las correlativas se editan activando la carrera y usando el mapa de
            Correlatividades; se publican al guardar.
          </p>
          {errorCatalogo && estado === "error" && (
            <p className="text-sm text-destructive">No se pudo leer el catálogo: {errorCatalogo}</p>
          )}
          {error && <p className="text-sm text-destructive">{error}</p>}
          {aviso && <p className="text-sm">{aviso}</p>}

          <input
            ref={fileRef}
            type="file"
            accept=".xls,.xlsx"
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
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      {u.facultades.length > 0 ? u.facultades.join(" · ") : "Sin facultades cargadas"}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button variant="outline" size="sm" onClick={() => subirXls(u.id)}>
                      <Upload className="size-3.5" /> Subir plan (XLS)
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
      await publicarPlan(carreraAPlan(origen, uni, facultad));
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
                placeholder="Universidad Nacional de Hurlingham"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="uni-sigla">Sigla</Label>
              <Input
                id="uni-sigla"
                value={sigla}
                onChange={(e) => setSigla(e.target.value)}
                placeholder="UNAHUR"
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
