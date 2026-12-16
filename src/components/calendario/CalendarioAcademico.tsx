import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Flag, Landmark, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ReclamoDialog, type ObjetivoReclamo } from "@/components/ReclamoDialog";
import { cn } from "@/lib/utils";
import {
  cuandoEs,
  cuatrimestresDelCalendario,
  fechaEvento,
  hoyIso,
  paginaCalendario,
  proximos,
} from "@/lib/calendarioAcademico";
import { useActiveCarrera, useAppStore } from "@/store/useAppStore";
import { eventosPara, horarioPara } from "@/lib/parsers/parseCalendario";
import { useCalendarioDeCarrera } from "@/store/useCatalogo";
import { useCuenta } from "@/store/useCuenta";
import { setParidadDni, usePreferencias } from "@/store/usePreferencias";
import type { EventoAcademico } from "@/types";

/** Calendario de la universidad de la carrera, filtrado por su facultad. */
export function useEventosAcademicos(carreraId: string | undefined) {
  const { plan, universidad, calendario } = useCalendarioDeCarrera(carreraId);
  const eventos = useMemo(
    () => (calendario ? eventosPara(calendario.eventos, plan?.facultad) : []),
    [calendario, plan?.facultad],
  );
  return { plan, universidad, calendario, eventos, pagina: paginaCalendario(universidad) };
}

function FilaEvento({ e, hoy, paridad }: { e: EventoAcademico; hoy: string; paridad: "par" | "impar" | null }) {
  const horario = horarioPara(e, paridad);
  const ahora = e.desde <= hoy;
  return (
    <li className="flex items-start gap-3 py-2">
      <div className="w-24 shrink-0 text-xs tabular-nums text-muted-foreground">{fechaEvento(e)}</div>
      <div className="min-w-0 flex-1">
        <div className="text-sm leading-snug font-medium">{e.titulo}</div>
        {horario && <div className="text-xs text-muted-foreground">{horario}</div>}
      </div>
      <span
        className={cn(
          "shrink-0 text-xs tabular-nums",
          ahora ? "font-medium text-primary" : "text-muted-foreground",
        )}
      >
        {cuandoEs(e, hoy)}
      </span>
    </li>
  );
}

/** Para elegir DNI par o impar (nunca se pide el DNI). */
function ParidadDni() {
  const paridad = usePreferencias((s) => s.paridadDni);
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      <span>Tu DNI termina en número</span>
      <div className="inline-flex rounded-md bg-muted p-0.5" role="group" aria-label="Paridad del DNI">
        {(["par", "impar"] as const).map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={paridad === p}
            onClick={() => setParidadDni(paridad === p ? null : p)}
            className={cn(
              "rounded px-2.5 py-1 font-medium transition-colors",
              paridad === p ? "bg-background text-foreground shadow-xs" : "hover:text-foreground",
            )}
          >
            {p}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * Tarjeta del calendario académico en la página Calendario: próximas fechas,
 * sincronizar y reportar errores. Solo para universidades cuyo calendario
 * sabemos leer, o que ya lo tienen cargado.
 */
export function CalendarioAcademicoCard({
  carreraId,
  onSincronizar,
}: {
  carreraId: string;
  onSincronizar: () => void;
}) {
  const { universidad, calendario, eventos, pagina } = useEventosAcademicos(carreraId);
  const paridad = usePreferencias((s) => s.paridadDni);
  const uid = useCuenta((s) => s.usuario?.uid);
  const [reclamo, setReclamo] = useState<ObjetivoReclamo | null>(null);
  const hoy = hoyIso();

  if (!universidad || (!calendario && !pagina)) return null;
  const sigla = universidad.sigla || universidad.nombre;
  const lista = proximos(eventos, 6, hoy);

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0">
        <CardTitle className="flex items-center gap-2 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
          <Landmark className="size-4" /> Calendario académico · {sigla}
        </CardTitle>
        <div className="flex items-center gap-1">
          {calendario && uid && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() =>
                setReclamo({
                  tipo: "calendario",
                  objetivoId: calendario.id,
                  planId: carreraId,
                  titulo: `Calendario académico · ${sigla}`,
                })
              }
            >
              <Flag className="size-3.5" /> Reportar error
            </Button>
          )}
          {/* Publicar el calendario para todos pide sesión. */}
          {uid && (
            <Button variant="outline" size="sm" onClick={onSincronizar}>
              <RefreshCw className="size-3.5" /> Sincronizar
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {!calendario ? (
          <p className="max-w-prose text-sm text-pretty text-muted-foreground">
            Todavía nadie cargó el calendario de la {sigla}.{" "}
            {uid
              ? "Sincronizalo desde la página oficial (tarda un minuto) y les aparecen a todos sus días de inscripción y el inicio y fin de clases."
              : "Iniciá sesión para cargarlo desde la página oficial: tarda un minuto y les sirve a todos."}
          </p>
        ) : (
          <>
            <ParidadDni />
            {lista.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No quedan fechas por delante.{" "}
                {uid
                  ? "Si la universidad ya publicó el calendario nuevo, sincronizalo."
                  : "Si la universidad ya publicó el calendario nuevo, iniciá sesión para actualizarlo."}
              </p>
            ) : (
              <ul className="divide-y">
                {lista.map((e, i) => (
                  <FilaEvento key={i} e={e} hoy={hoy} paridad={paridad} />
                ))}
              </ul>
            )}
            <p className="text-xs text-muted-foreground">
              Fechas copiadas del{" "}
              {calendario.fuente ? (
                <a href={calendario.fuente} target="_blank" rel="noreferrer" className="underline underline-offset-2">
                  calendario oficial de la {sigla}
                </a>
              ) : (
                `calendario oficial de la ${sigla}`
              )}{" "}
              el {new Date(calendario.actualizadoEn).toLocaleDateString("es-AR")}. Si alguna no
              coincide, vale la de la {sigla}
              {uid ? ': avisanos con "Reportar error".' : "."}
            </p>
          </>
        )}
      </CardContent>
      <ReclamoDialog objetivo={reclamo} onClose={() => setReclamo(null)} />
    </Card>
  );
}

/** Para el Dashboard: lo próximo del calendario académico (solo si hay algo en 30 días). */
export function ProximosAcademicos({ carreraId, onVer }: { carreraId: string; onVer: () => void }) {
  const { universidad, eventos } = useEventosAcademicos(carreraId);
  const paridad = usePreferencias((s) => s.paridadDni);
  const hoy = hoyIso();
  const en30 = hoyIso(new Date(Date.now() + 30 * 86_400_000));
  const lista = proximos(eventos, 3, hoy).filter((e) => e.desde <= en30);
  if (!universidad || lista.length === 0) return null;

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
        <CardTitle className="flex items-center gap-2 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
          <Landmark className="size-4" /> Próximos eventos {universidad.sigla || universidad.nombre}
        </CardTitle>
        <Button variant="ghost" size="sm" onClick={onVer}>
          Calendario <ArrowRight className="size-3.5" />
        </Button>
      </CardHeader>
      <CardContent>
        <ul className="divide-y">
          {lista.map((e, i) => (
            <FilaEvento key={i} e={e} hoy={hoy} paridad={paridad} />
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

/**
 * Fechas del cuatrimestre sin cargarlas a mano: si la carrera no tiene o el
 * cuatrimestre guardado ya terminó, toma el que sigue del calendario académico
 * de su universidad. Las fechas puestas a mano se respetan mientras duren.
 */
export function useCuatrimestreAutomatico() {
  const carrera = useActiveCarrera();
  const updateCuatrimestre = useAppStore((s) => s.updateCuatrimestre);
  const { calendario } = useCalendarioDeCarrera(carrera?.id);
  const listo = useCuenta((s) => s.listo && s.estado !== "cargando");
  useEffect(() => {
    if (!carrera || !calendario || !listo) return;
    const fin = carrera.cuatrimestreFin?.split("/").reverse().join("-");
    if (carrera.cuatrimestreInicio && fin && fin >= hoyIso()) return;
    // El curso de verano es optativo: solo se elige a mano.
    const q = cuatrimestresDelCalendario(calendario.eventos).find((x) => !/verano/i.test(x.nombre));
    if (!q || (q.inicio === carrera.cuatrimestreInicio && q.fin === carrera.cuatrimestreFin)) return;
    updateCuatrimestre(carrera.id, q.inicio, q.fin);
  }, [carrera, calendario, listo, updateCuatrimestre]);
}
