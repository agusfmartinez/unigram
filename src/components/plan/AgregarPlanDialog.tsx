import { useEffect, useRef, useState } from "react";
import { Download, FileUp, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { leerPlan } from "@/lib/parsers/leerArchivo";
import { carreraAPlan } from "@/lib/plantillas";
import { slugify, useAppStore } from "@/store/useAppStore";
import {
  carrerasDe,
  guardarUniversidad,
  idPlanNuevo,
  mensajeErrorCatalogo,
  planRepetido,
  publicarPlan,
  useCatalogo,
} from "@/store/useCatalogo";
import { useCuenta } from "@/store/useCuenta";
import type { Carrera, PlanParseResult, Universidad } from "@/types";

const NUEVA = "__nueva__";

const FORMATO: Record<NonNullable<PlanParseResult["formato"]>, string> = {
  siu: "XLS del SIU Guaraní",
  pdf: "PDF (UNLAM)",
  plantilla: "plantilla de Unigram",
};

interface Props {
  open: boolean;
  onClose: () => void;
  /** Universidad preelegida (la que el usuario ya tenía seleccionada). */
  universidadInicial?: string;
  /** Después de publicar y agregar la carrera a la cuenta. */
  onListo: (mensaje: string) => void;
}

/**
 * Alta de un plan de estudios por cualquier usuario: universidad (o una nueva),
 * carrera, versión y el archivo (XLS del SIU, PDF de UNLAM o la plantilla).
 * Con sesión se publica en el catálogo para todos; sin sesión queda solo en
 * este navegador.
 */
export function AgregarPlanDialog({ open, onClose, universidadInicial, onListo }: Props) {
  const universidades = useCatalogo((s) => s.universidades);
  const planes = useCatalogo((s) => s.planes);
  const usuario = useCuenta((s) => s.usuario);
  const esAdmin = useCuenta((s) => s.esAdmin);
  const importPlan = useAppStore((s) => s.importPlan);

  const [uniId, setUniId] = useState("");
  const [uniNombre, setUniNombre] = useState("");
  const [uniSigla, setUniSigla] = useState("");
  const [facultad, setFacultad] = useState("");
  const [carrera, setCarrera] = useState("");
  const [version, setVersion] = useState("");
  const [archivo, setArchivo] = useState<{ nombre: string; result: PlanParseResult } | null>(null);
  const [leyendo, setLeyendo] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const inicial =
      universidadInicial === NUEVA || universidades.some((u) => u.id === universidadInicial)
        ? universidadInicial!
        : "";
    setUniId(inicial);
    setUniNombre("");
    setUniSigla("");
    setFacultad("");
    setCarrera("");
    setVersion("");
    setArchivo(null);
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const esNueva = uniId === NUEVA;
  const uni = universidades.find((u) => u.id === uniId);
  const idUniNueva = slugify(uniSigla.trim() || uniNombre.trim());
  const uniRepetida = esNueva && idUniNueva !== "" && universidades.find((u) => u.id === idUniNueva);
  const idUni = esNueva ? idUniNueva : uniId;
  const carrerasExistentes = uni ? carrerasDe(planes, universidades, uni.id) : [];
  const repetido =
    idUni && carrera.trim() && version.trim()
      ? planRepetido(planes, universidades, idUni, carrera.trim(), version.trim())
      : undefined;

  const leer = async (file: File) => {
    setLeyendo(true);
    setError(null);
    try {
      const result = await leerPlan(file);
      if (result.carrera.materias.length === 0) throw new Error("el archivo no tiene materias");
      setArchivo({ nombre: file.name, result });
      // El XLS del SIU y el PDF traen nombre y versión: completan lo vacío.
      if (!carrera.trim() && result.carrera.nombre) setCarrera(result.carrera.nombre);
      if (!version.trim() && result.carrera.version) setVersion(result.carrera.version);
    } catch (e) {
      setArchivo(null);
      setError("No se pudo leer el archivo: " + (e as Error).message);
    } finally {
      setLeyendo(false);
    }
  };

  const faltan: string[] = [];
  if (!uni && !(esNueva && uniNombre.trim())) faltan.push("la universidad");
  if (!carrera.trim()) faltan.push("la carrera");
  if (!version.trim()) faltan.push("la versión del plan");
  if (!archivo) faltan.push("el archivo");
  const puede = faltan.length === 0 && !repetido && !uniRepetida && !ocupado;

  const agregar = async () => {
    if (!archivo || !puede) return;
    setOcupado(true);
    setError(null);
    const nombre = carrera.trim();
    const ver = version.trim();
    try {
      // Sin sesión: solo en este navegador, como antes.
      if (!usuario) {
        const res = importPlan({
          ...archivo.result,
          carrera: {
            ...archivo.result.carrera,
            nombre,
            version: ver,
            universidad: uni?.nombre ?? uniNombre.trim(),
          },
        });
        if (res.status === "conflict") throw new Error(`"${nombre}" ya está en tu cuenta.`);
        onListo(`${nombre} agregada en este navegador.`);
        onClose();
        return;
      }

      let universidad: Universidad;
      if (esNueva) {
        universidad = {
          id: idUniNueva,
          nombre: uniNombre.trim(),
          sigla: uniSigla.trim(),
          facultades: facultad.trim() ? [facultad.trim()] : [],
          creadoPor: usuario.uid,
          verificado: esAdmin,
        };
        await guardarUniversidad(universidad);
      } else {
        universidad = uni!;
      }

      const id = idPlanNuevo(universidad.id, nombre, ver);
      const base: Carrera = {
        ...archivo.result.carrera,
        id,
        nombre,
        version: ver,
        universidad: universidad.nombre,
        correlatividades: archivo.result.correlatividades ?? {},
        cursadas: {},
        importadaEn: new Date().toISOString(),
      };
      await publicarPlan(
        carreraAPlan(base, universidad, facultad, { creadoPor: usuario.uid, verificado: esAdmin }),
      );
      // A la cuenta del usuario: con los estados que traiga el archivo (el XLS
      // del SIU trae aprobadas y en curso) y cruzado con su historia.
      importPlan(
        { ...archivo.result, carrera: { ...base } },
        false,
        id,
      );
      onListo(`${nombre} quedó publicada para todos y agregada a tu cuenta.`);
      onClose();
    } catch (e) {
      setError(mensajeErrorCatalogo(e));
    } finally {
      setOcupado(false);
    }
  };

  const r = archivo?.result;
  const principales = r?.carrera.materias.filter((m) => m.esPrincipal).length ?? 0;
  const otras = (r?.carrera.materias.length ?? 0) - principales;
  const conCorrelativas = Object.keys(r?.correlatividades ?? {}).length;
  const sinAnio = r?.carrera.materias.filter((m) => m.esPrincipal && m.anio == null).length ?? 0;

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !ocupado && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Agregar plan de estudios</DialogTitle>
          <DialogDescription>
            {usuario
              ? "Queda publicado para todos los estudiantes de esa carrera, y se agrega a tu cuenta."
              : "Sin sesión queda solo en este navegador. Iniciá sesión para compartirlo con el resto."}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* Universidad: de la lista, o una nueva (nombre + sigla) */}
          {esNueva ? (
            <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
                <div className="space-y-1.5">
                  <Label>Nombre de la universidad</Label>
                  <Input
                    autoFocus
                    value={uniNombre}
                    onChange={(e) => setUniNombre(e.target.value)}
                    placeholder="Universidad Nacional de…"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Sigla</Label>
                  <Input value={uniSigla} onChange={(e) => setUniSigla(e.target.value)} placeholder="UNx" />
                </div>
              </div>
              {uniRepetida && (
                <p className="text-xs text-destructive">
                  Ya existe "{uniRepetida.nombre}".{" "}
                  <button type="button" className="underline" onClick={() => setUniId(uniRepetida.id)}>
                    Usar esa
                  </button>
                </p>
              )}
              {universidades.length > 0 && !uniRepetida && (
                <button
                  type="button"
                  className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                  onClick={() => setUniId("")}
                >
                  Mi universidad sí está: elegirla de la lista
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-1.5">
              <Label>Universidad</Label>
              <Select value={uniId} onValueChange={setUniId}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Elegí la universidad…" />
                </SelectTrigger>
                <SelectContent>
                  {universidades.map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.sigla ? `${u.nombre} (${u.sigla})` : u.nombre}
                    </SelectItem>
                  ))}
                  <SelectItem value={NUEVA}>Mi universidad no está…</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="space-y-1.5">
            <Label>
              Facultad o instituto <span className="font-normal text-muted-foreground">(opcional)</span>
            </Label>
            <Input
              list="agregar-plan-facultades"
              value={facultad}
              onChange={(e) => setFacultad(e.target.value)}
              placeholder="Ej. Facultad de Ingeniería"
            />
            <datalist id="agregar-plan-facultades">
              {(uni?.facultades ?? []).map((f) => (
                <option key={f} value={f} />
              ))}
            </datalist>
          </div>

          {/* Carrera + versión */}
          <div className="grid gap-3 sm:grid-cols-[1fr_10rem]">
            <div className="space-y-1.5">
              <Label>Carrera</Label>
              <Input
                list="agregar-plan-carreras"
                value={carrera}
                onChange={(e) => setCarrera(e.target.value)}
                placeholder="Ej. Licenciatura en Informática"
              />
              <datalist id="agregar-plan-carreras">
                {carrerasExistentes.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>
            <div className="space-y-1.5">
              <Label>Versión del plan</Label>
              <Input value={version} onChange={(e) => setVersion(e.target.value)} placeholder="Ej. 2023" />
            </div>
          </div>
          {carrerasExistentes.length > 0 && (
            <p className="-mt-2 text-xs text-muted-foreground">
              Si tu carrera ya figura, escribila igual: lo que cambia es la versión del plan.
            </p>
          )}
          {repetido && (
            <p className="text-sm text-destructive">
              Ese plan ya está cargado ({repetido.nombre} · {repetido.version}). Cerrá este formulario y
              elegilo de la lista de carreras.
            </p>
          )}

          {/* Archivo */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label>Archivo del plan</Label>
              <Button
                type="button"
                variant="link"
                size="sm"
                className="h-auto p-0"
                onClick={() => import("@/lib/parsers/plantillaPlan").then((m) => m.descargarPlantilla())}
              >
                <Download className="size-3.5" /> Descargar plantilla Excel
              </Button>
            </div>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={leyendo}
              className="flex w-full items-center gap-3 rounded-lg border border-dashed px-4 py-3 text-left text-sm transition-colors hover:border-primary hover:bg-primary/5"
            >
              {leyendo ? (
                <Loader2 className="size-5 shrink-0 animate-spin text-primary" />
              ) : (
                <FileUp className="size-5 shrink-0 text-muted-foreground" />
              )}
              <span className="min-w-0">
                <span className="block truncate font-medium">
                  {archivo ? archivo.nombre : "Elegir archivo"}
                </span>
                <span className="block text-xs text-muted-foreground">
                  XLS del SIU Guaraní, PDF de UNLAM o la plantilla completada.
                </span>
              </span>
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".xls,.xlsx,.pdf"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) leer(f);
                e.target.value = "";
              }}
            />

            {r && (
              <div className="space-y-1 rounded-lg bg-muted/40 px-3 py-2 text-sm">
                <div>
                  <strong className="tabular-nums">{principales}</strong> materias
                  {otras > 0 && (
                    <>
                      {" "}+ <strong className="tabular-nums">{otras}</strong> electivas u optativas
                    </>
                  )}
                  , <strong className="tabular-nums">{conCorrelativas}</strong> con correlativas
                  <span className="text-muted-foreground"> · {FORMATO[r.formato ?? "siu"]}</span>
                </div>
                {sinAnio > 0 && (
                  <p className="text-xs text-muted-foreground">
                    {sinAnio === principales ? "El archivo no trae el año de las materias." : `${sinAnio} materias sin año.`}
                  </p>
                )}
                {conCorrelativas === 0 && (
                  <p className="text-xs text-muted-foreground">
                    Sin correlativas: se pueden cargar después desde Correlatividades.
                  </p>
                )}
                {(r.avisos?.length ?? 0) > 0 && (
                  <ul className="list-inside list-disc text-xs text-amber-700 dark:text-amber-400">
                    {r.avisos!.slice(0, 6).map((a) => (
                      <li key={a}>{a}</li>
                    ))}
                    {r.avisos!.length > 6 && <li>y {r.avisos!.length - 6} avisos más.</li>}
                  </ul>
                )}
              </div>
            )}
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}
          {!repetido && !uniRepetida && faltan.length > 0 && (archivo || carrera) && (
            <p className="text-xs text-muted-foreground">Falta {faltan.join(", ")}.</p>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={ocupado}>
            Cancelar
          </Button>
          <Button onClick={agregar} disabled={!puede}>
            {ocupado ? "Guardando…" : usuario ? "Publicar y agregar" : "Agregar en este navegador"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
