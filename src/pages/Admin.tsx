import { useEffect, useRef, useState } from "react";
import { RefreshCw, Trash2, Upload } from "lucide-react";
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
import { seedCorrelatividades } from "@/lib/correlatividades";
import { parsePlanEstudios } from "@/lib/parsers/parsePlanEstudios";
import { carreraId, useAppStore } from "@/store/useAppStore";
import {
  borrarPlanCatalogo,
  publicarPlan,
  recargarCatalogo,
  useCatalogo,
} from "@/store/useCatalogo";
import type { Carrera, PlanCatalogo } from "@/types";

const fecha = (iso: string) =>
  iso ? new Date(iso).toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric" }) : "—";

const contarCorrelativas = (p: PlanCatalogo) =>
  Object.values(p.correlatividades ?? {}).filter((l) => l.length > 0).length;

export function Admin() {
  const planes = useCatalogo((s) => s.planes);
  const estado = useCatalogo((s) => s.estado);
  const errorCatalogo = useCatalogo((s) => s.error);
  const [borrando, setBorrando] = useState<PlanCatalogo | null>(null);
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
                        <div className="text-xs text-muted-foreground">{p.universidad}</div>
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
                        <Button
                          variant="ghost"
                          size="icon"
                          title="Quitar del catálogo"
                          onClick={() => setBorrando(p)}
                        >
                          <Trash2 className="size-4" />
                        </Button>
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
  const [origen, setOrigen] = useState<Carrera | null>(null);
  const [facultad, setFacultad] = useState("");
  const [universidad, setUniversidad] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [mensaje, setMensaje] = useState<{ ok: boolean; texto: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const elegir = (c: Carrera) => {
    setOrigen(c);
    setMensaje(null);
    const existente = planes.find((p) => p.id === c.id);
    setFacultad(existente?.facultad ?? "");
    setUniversidad(existente?.universidad ?? c.universidad ?? "");
  };

  const desdeXls = async (file: File) => {
    setMensaje(null);
    try {
      const { carrera: base } = await parsePlanEstudios(file);
      if (base.materias.length === 0) throw new Error("el archivo no tiene materias");
      const id = carreraId(base.nombre, base.version);
      // El XLS no trae correlativas: se conservan las del catálogo o las conocidas.
      const correlatividades =
        planes.find((p) => p.id === id)?.correlatividades ??
        carreras.find((c) => c.id === id)?.correlatividades ??
        seedCorrelatividades(base.nombre, base.codigo);
      elegir({ ...base, id, correlatividades, cursadas: {}, importadaEn: new Date().toISOString() });
    } catch (e) {
      setMensaje({ ok: false, texto: "No se pudo leer el plan: " + (e as Error).message });
    }
  };

  const yaPublicado = origen ? planes.some((p) => p.id === origen.id) : false;

  const publicar = async () => {
    if (!origen) return;
    setOcupado(true);
    setMensaje(null);
    try {
      await publicarPlan(carreraAPlan(origen, facultad, universidad));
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
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="facultad">Facultad / instituto</Label>
                <Input
                  id="facultad"
                  value={facultad}
                  onChange={(e) => setFacultad(e.target.value)}
                  placeholder="Instituto de Tecnología e Ingeniería"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="universidad">Universidad</Label>
                <Input
                  id="universidad"
                  value={universidad}
                  onChange={(e) => setUniversidad(e.target.value)}
                />
              </div>
            </div>
            <div className="flex gap-2">
              <Button onClick={publicar} disabled={ocupado}>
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
