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
import { carreraId, useAppStore } from "@/store/useAppStore";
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
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    recargarCatalogo();
  }, []);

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

  return (
    <div className="max-w-5xl space-y-6">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <CardTitle className="text-base">Planes publicados</CardTitle>
          <Button
            variant="outline"
            size="sm"
            onClick={() => recargarCatalogo()}
            disabled={estado === "cargando"}
          >
            <RefreshCw className={estado === "cargando" ? "size-3.5 animate-spin" : "size-3.5"} />
            Recargar
          </Button>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="max-w-prose text-sm text-pretty text-muted-foreground">
            Todos los usuarios ven estos planes al agregar una carrera, y sus correlativas
            reemplazan las que tengan cargadas. Para editar las correlativas de un plan, activá esa
            carrera y usá el mapa de Correlatividades: los cambios se publican al guardar.
          </p>
          {errorCatalogo && estado === "error" && (
            <p className="text-sm text-destructive">No se pudo leer el catálogo: {errorCatalogo}</p>
          )}
          {error && <p className="text-sm text-destructive">{error}</p>}
          {planes.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Todavía no hay planes en el catálogo.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Plan</TableHead>
                    <TableHead>Facultad / universidad</TableHead>
                    <TableHead className="text-right">Materias</TableHead>
                    <TableHead className="text-right">Con correlativas</TableHead>
                    <TableHead>Actualizado</TableHead>
                    <TableHead className="w-10" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {planes.map((p) => (
                    <TableRow key={p.id}>
                      <TableCell>
                        <div className="font-medium">{p.nombre}</div>
                        <div className="font-mono text-xs text-muted-foreground">
                          {p.codigo} · {p.version}
                        </div>
                      </TableCell>
                      <TableCell className="text-sm">
                        <div>{p.facultad || "—"}</div>
                        <div className="text-xs text-muted-foreground">
                          {universidadDe(p, universidades)?.nombre ?? (
                            <span className="text-destructive">
                              {p.universidad} · sin universidad del catálogo
                            </span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {p.materias.filter((m) => m.esPrincipal).length}
                        <span className="text-muted-foreground">
                          {" "}+ {p.materias.filter((m) => !m.esPrincipal).length}
                        </span>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{contarCorrelativas(p)}</TableCell>
                      <TableCell className="tabular-nums">{fecha(p.actualizadoEn)}</TableCell>
                      <TableCell>
                        <div className="flex">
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
          )}
        </CardContent>
      </Card>

      <PublicarPlan />

      <Universidades />

      <MoverPlan plan={moviendo} onClose={() => setMoviendo(null)} />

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

/** Publicar (o actualizar) un plan desde una carrera propia o desde el XLS del SIU. */
function PublicarPlan() {
  const carreras = useAppStore((s) => s.carreras);
  const planes = useCatalogo((s) => s.planes);
  const universidades = useCatalogo((s) => s.universidades);
  const [origen, setOrigen] = useState<Carrera | null>(null);
  const [facultad, setFacultad] = useState("");
  const [uniId, setUniId] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [mensaje, setMensaje] = useState<{ ok: boolean; texto: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const elegir = (c: Carrera) => {
    setOrigen(c);
    setMensaje(null);
    const existente = planes.find((p) => p.id === c.id);
    setFacultad(existente?.facultad ?? "");
    setUniId(
      (existente && universidadDe(existente, universidades)?.id) ??
        universidades.find((u) => u.nombre.toLowerCase() === c.universidad?.toLowerCase())?.id ??
        (universidades.length === 1 ? universidades[0].id : ""),
    );
  };

  const desdeXls = async (file: File) => {
    setMensaje(null);
    try {
      const { carrera: base } = await parsePlanEstudios(file);
      if (base.materias.length === 0) throw new Error("el archivo no tiene materias");
      const id = carreraId(base.nombre, base.version);
      // El XLS no trae correlativas: se conservan las del catálogo o las de mi carrera.
      const correlatividades =
        planes.find((p) => p.id === id)?.correlatividades ??
        carreras.find((c) => c.id === id)?.correlatividades ??
        {};
      elegir({ ...base, id, correlatividades, cursadas: {}, importadaEn: new Date().toISOString() });
    } catch (e) {
      setMensaje({ ok: false, texto: "No se pudo leer el plan: " + (e as Error).message });
    }
  };

  const yaPublicado = origen ? planes.some((p) => p.id === origen.id) : false;

  const uni = universidades.find((u) => u.id === uniId);

  const publicar = async () => {
    if (!origen || !uni) return;
    setOcupado(true);
    setMensaje(null);
    try {
      await publicarPlan(carreraAPlan(origen, uni, facultad));
      setMensaje({
        ok: true,
        texto: `${origen.nombre} ${yaPublicado ? "actualizado" : "publicado"} en el catálogo.`,
      });
      setOrigen(null);
    } catch (e) {
      setMensaje({ ok: false, texto: "No se pudo publicar: " + (e as Error).message });
    } finally {
      setOcupado(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Publicar un plan</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="max-w-prose text-sm text-pretty text-muted-foreground">
          Tomá una de tus carreras o subí el XLS del plan del SIU. Se publican las materias,
          créditos y correlativas; nunca tus notas, estados ni datos personales.
        </p>

        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-64 flex-1 space-y-1.5">
            <Label>Desde una de mis carreras</Label>
            <Select
              value={origen && carreras.some((c) => c.id === origen.id) ? origen.id : ""}
              onValueChange={(id) => {
                const c = carreras.find((x) => x.id === id);
                if (c) elegir(c);
              }}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Elegí una carrera…" />
              </SelectTrigger>
              <SelectContent>
                {carreras.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.nombre} · {c.version}
                    {planes.some((p) => p.id === c.id) ? " (publicado)" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept=".xls,.xlsx"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) desdeXls(f);
              e.target.value = "";
            }}
          />
          <Button variant="outline" onClick={() => fileRef.current?.click()}>
            <Upload className="size-4" /> Subir XLS del plan
          </Button>
        </div>

        {origen && (
          <div className="space-y-4 rounded-lg bg-muted/40 p-4">
            <div className="text-sm">
              <span className="font-medium">{origen.nombre}</span>{" "}
              <span className="font-mono text-xs text-muted-foreground">
                {origen.codigo} · {origen.version}
              </span>
              <div className="text-xs text-muted-foreground">
                {origen.materias.filter((m) => m.esPrincipal).length} materias,{" "}
                {origen.materias.filter((m) => !m.esPrincipal).length} actividades de crédito,{" "}
                {Object.values(origen.correlatividades).filter((l) => l.length > 0).length} con
                correlativas
                {yaPublicado && " · ya está publicado: se reemplaza"}
              </div>
            </div>
            <CamposUbicacion
              uniId={uniId}
              setUniId={setUniId}
              facultad={facultad}
              setFacultad={setFacultad}
            />
            <div className="flex gap-2">
              <Button onClick={publicar} disabled={ocupado || !uni}>
                {ocupado ? "Publicando…" : yaPublicado ? "Actualizar en el catálogo" : "Publicar"}
              </Button>
              <Button variant="ghost" onClick={() => setOrigen(null)} disabled={ocupado}>
                Cancelar
              </Button>
            </div>
          </div>
        )}

        {mensaje && (
          <p className={mensaje.ok ? "text-sm text-foreground" : "text-sm text-destructive"}>
            {mensaje.texto}
          </p>
        )}
      </CardContent>
    </Card>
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
        Primero cargá una universidad en la sección Universidades, más abajo.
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

/** ABM de universidades del catálogo, con sus facultades. */
function Universidades() {
  const universidades = useCatalogo((s) => s.universidades);
  const planes = useCatalogo((s) => s.planes);
  const [editando, setEditando] = useState<Universidad | "nueva" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const borrar = async (u: Universidad) => {
    setError(null);
    try {
      await borrarUniversidad(u.id);
    } catch (e) {
      setError("No se pudo borrar: " + (e as Error).message);
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-3">
        <CardTitle className="text-base">Universidades</CardTitle>
        <Button variant="outline" size="sm" onClick={() => setEditando("nueva")}>
          <Plus className="size-3.5" /> Agregar
        </Button>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="max-w-prose text-sm text-pretty text-muted-foreground">
          Los usuarios eligen primero su universidad y después su carrera. Las facultades agrupan
          los planes dentro de cada universidad.
        </p>
        {error && <p className="text-sm text-destructive">{error}</p>}
        {universidades.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Todavía no hay universidades.
          </p>
        ) : (
          <ul className="divide-y">
            {universidades.map((u) => {
              const enUso = planes.filter((p) => universidadDe(p, universidades)?.id === u.id).length;
              return (
                <li key={u.id} className="flex items-start justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <div className="font-medium">
                      {u.nombre}
                      {u.sigla && <span className="text-muted-foreground"> · {u.sigla}</span>}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {u.facultades.length > 0 ? u.facultades.join(" · ") : "Sin facultades"}
                      {" · "}
                      {enUso} {enUso === 1 ? "plan" : "planes"}
                    </div>
                  </div>
                  <div className="flex shrink-0">
                    <Button variant="ghost" size="icon" title="Editar" onClick={() => setEditando(u)}>
                      <Pencil className="size-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      title={enUso > 0 ? "Tiene planes: movelos antes de borrarla" : "Borrar"}
                      disabled={enUso > 0}
                      onClick={() => borrar(u)}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
      <EditarUniversidad valor={editando} onClose={() => setEditando(null)} />
    </Card>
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
