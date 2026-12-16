import { useEffect, useRef, useState } from "react";
import { FileUp, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { estaAprobada } from "@/lib/estado";
import { leerPlan } from "@/lib/parsers/leerArchivo";
import { diffPlan, fusionarMaterias, type DiffPlan } from "@/lib/planDiff";
import { useAppStore } from "@/store/useAppStore";
import { mensajeErrorCatalogo, publicarPlan, useCatalogo } from "@/store/useCatalogo";
import type { Carrera, Materia } from "@/types";

interface Props {
  carrera: Carrera | null;
  onClose: () => void;
}

/**
 * Reemplaza el plan con la plantilla editada en Excel (la que se descarga desde
 * Plan de Estudios). Si el plan es del catálogo se publica para todos; si es
 * propio, cambia solo en esta cuenta.
 */
export function ReemplazarPlanDialog({ carrera, onClose }: Props) {
  const plan = useCatalogo((s) => (carrera ? s.planes.find((p) => p.id === carrera.id) : undefined));
  const reemplazarPlanLocal = useAppStore((s) => s.reemplazarPlanLocal);
  const fileRef = useRef<HTMLInputElement>(null);
  const [leyendo, setLeyendo] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nuevo, setNuevo] = useState<{
    archivo: string;
    materias: Materia[];
    correlatividades: Record<string, string[]>;
    diff: DiffPlan;
    avisos: string[];
  } | null>(null);

  useEffect(() => {
    setNuevo(null);
    setError(null);
  }, [carrera]);

  // Base de la comparación: el plan publicado o, si es propio, la carrera.
  const actuales = plan?.materias ?? carrera?.materias ?? [];
  const correlActuales = plan?.correlatividades ?? carrera?.correlatividades ?? {};

  const leer = async (file: File) => {
    setLeyendo(true);
    setError(null);
    try {
      const r = await leerPlan(file);
      if (r.formato !== "plantilla")
        throw new Error("subí la planilla descargada con \"Descargar Excel\" (con sus columnas Código, Materia, Año…)");
      const materias = fusionarMaterias(actuales, r.carrera.materias);
      const correlatividades = r.correlatividades ?? {};
      setNuevo({
        archivo: file.name,
        materias,
        correlatividades,
        diff: diffPlan(actuales, correlActuales, materias, correlatividades),
        avisos: r.avisos ?? [],
      });
    } catch (e) {
      setNuevo(null);
      setError("No se pudo leer el archivo: " + (e as Error).message);
    } finally {
      setLeyendo(false);
    }
  };

  const aplicar = async () => {
    if (!carrera || !nuevo) return;
    setOcupado(true);
    setError(null);
    try {
      if (plan) {
        // Al catálogo va sin nada del alumno; las cuentas se sincronizan solas.
        const materias = nuevo.materias.map((m) => {
          // eslint-disable-next-line @typescript-eslint/no-unused-vars
          const { fecha, ...resto } = m;
          return { ...resto, estado: "pendiente" as const, nota: null, origen: "" };
        });
        await publicarPlan({
          ...plan,
          materias,
          correlatividades: nuevo.correlatividades,
          actualizadoEn: new Date().toISOString(),
          materiasQuitadas: [
            ...new Set([...(plan.materiasQuitadas ?? []), ...nuevo.diff.quitadas.map((m) => m.codigo)]),
          ].filter((c) => !materias.some((m) => m.codigo === c)),
        });
      } else {
        reemplazarPlanLocal(carrera.id, nuevo.materias, nuevo.correlatividades);
      }
      onClose();
    } catch (e) {
      setError("No se pudo guardar: " + mensajeErrorCatalogo(e));
    } finally {
      setOcupado(false);
    }
  };

  const d = nuevo?.diff;
  const sinCambios =
    d && d.agregadas.length + d.quitadas.length + d.cambiadas.length + d.correlativas === 0;
  // Quitadas que este alumno tiene aprobadas o en curso: en su cuenta se conservan.
  const propias = new Map((carrera?.materias ?? []).map((m) => [m.codigo, m.estado]));
  const quitadasConEstado = (d?.quitadas ?? []).filter((m) => {
    const e = propias.get(m.codigo);
    return e && (estaAprobada(e) || e === "en_curso" || e === "regularizada");
  });

  const lista = (ms: Materia[]) =>
    ms.length > 6
      ? `${ms.slice(0, 6).map((m) => m.nombre).join(", ")} y ${ms.length - 6} más`
      : ms.map((m) => m.nombre).join(", ");

  return (
    <Dialog open={carrera != null} onOpenChange={(o) => !o && !ocupado && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Reemplazar plan con Excel</DialogTitle>
          <DialogDescription>
            Subí la planilla que descargaste con "Descargar Excel", ya editada.
            {plan
              ? " Los cambios se publican para todos los que tienen este plan; sus notas y estados no se tocan."
              : " Cambia solo en tu cuenta; tus notas y estados se conservan."}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={leyendo || ocupado}
            className="flex w-full items-center gap-3 rounded-lg border border-dashed px-4 py-3 text-left text-sm transition-colors hover:border-primary hover:bg-primary/5"
          >
            {leyendo ? (
              <Loader2 className="size-5 shrink-0 animate-spin text-primary" />
            ) : (
              <FileUp className="size-5 shrink-0 text-muted-foreground" />
            )}
            <span className="min-w-0 truncate font-medium">{nuevo ? nuevo.archivo : "Elegir archivo"}</span>
          </button>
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

          {d && (
            <div className="space-y-2 rounded-lg bg-muted/40 px-3 py-2 text-sm">
              {sinCambios ? (
                <p>No hay cambios respecto del plan actual.</p>
              ) : (
                <ul className="space-y-1">
                  {d.cambiadas.length > 0 && (
                    <li>
                      <strong className="tabular-nums">{d.cambiadas.length}</strong> materias modificadas
                      <span className="text-muted-foreground">
                        {" "}({[...new Set(d.cambiadas.flatMap((c) => c.campos))].join(", ")})
                      </span>
                    </li>
                  )}
                  {d.agregadas.length > 0 && (
                    <li>
                      <strong className="tabular-nums">{d.agregadas.length}</strong> agregadas:{" "}
                      <span className="text-muted-foreground">{lista(d.agregadas)}</span>
                    </li>
                  )}
                  {d.quitadas.length > 0 && (
                    <li>
                      <strong className="tabular-nums">{d.quitadas.length}</strong> quitadas:{" "}
                      <span className="text-muted-foreground">{lista(d.quitadas)}</span>
                    </li>
                  )}
                  {d.correlativas > 0 && (
                    <li>
                      <strong className="tabular-nums">{d.correlativas}</strong> materias con correlativas
                      cambiadas
                    </li>
                  )}
                </ul>
              )}
              {d.quitadas.length > 0 && (
                <p className="text-xs text-destructive">
                  Las quitadas desaparecen de las cuentas que las tienen pendientes. Si alguien ya las
                  aprobó o las está cursando, en su cuenta se conservan.
                  {quitadasConEstado.length > 0 &&
                    ` Vos tenés ${quitadasConEstado.length === 1 ? "una" : quitadasConEstado.length} así: ${lista(quitadasConEstado)}.`}
                </p>
              )}
              {d.cambiadas.some((c) => c.campos.includes("nombre")) && (
                <p className="text-xs text-muted-foreground">
                  Las materias se cruzan por código: cambiar un nombre es seguro, cambiar un código
                  cuenta como quitar una materia y agregar otra.
                </p>
              )}
              {nuevo.avisos.length > 0 && (
                <ul className="list-inside list-disc text-xs text-amber-700 dark:text-amber-400">
                  {nuevo.avisos.slice(0, 6).map((a) => (
                    <li key={a}>{a}</li>
                  ))}
                  {nuevo.avisos.length > 6 && <li>y {nuevo.avisos.length - 6} avisos más.</li>}
                </ul>
              )}
            </div>
          )}

          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={ocupado}>
            Cancelar
          </Button>
          <Button onClick={aplicar} disabled={!nuevo || !!sinCambios || ocupado}>
            {ocupado ? "Guardando…" : plan ? "Publicar cambios" : "Aplicar cambios"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
