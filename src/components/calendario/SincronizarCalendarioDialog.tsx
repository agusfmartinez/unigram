import { useEffect, useMemo, useRef, useState } from "react";
import { Bookmark, Copy, ExternalLink, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  codigoMarcador,
  eventosDeSecciones,
  eventosPara,
  seccionesDeHtml,
  type SeccionCalendario,
} from "@/lib/parsers/parseCalendario";
import { fechaEvento, paginaCalendario } from "@/lib/calendarioAcademico";
import { useAppStore } from "@/store/useAppStore";
import { publicarCalendario, useCalendarioDeCarrera, useCatalogo } from "@/store/useCatalogo";
import { useCuenta } from "@/store/useCuenta";
import {
  cerrarSincronizar,
  elegirUniversidad,
  useSincronizarCalendario,
} from "@/store/useSincronizarCalendario";
import type { EventoAcademico } from "@/types";

/**
 * Sincronizar el calendario académico de la universidad desde su página
 * oficial. La página no se puede leer desde un servidor (Cloudflare): la lee el
 * navegador del alumno con el marcador, o subiendo la página guardada. Lo que
 * se publica queda para todos los alumnos de esa universidad.
 *
 * Un alumno sincroniza el de la universidad de su carrera activa; el admin,
 * el de cualquier universidad (la elige acá). Uno solo para toda la app (se
 * monta en App), manejado por `useSincronizarCalendario`.
 */
export function SincronizarCalendarioDialog() {
  const { abierto: open, inicial, uniId } = useSincronizarCalendario();
  const onClose = cerrarSincronizar;
  const activaId = useAppStore((s) => s.carreraActivaId);
  const propio = useCalendarioDeCarrera(activaId ?? undefined);
  const esAdmin = useCuenta((s) => s.esAdmin);
  const universidades = useCatalogo((s) => s.universidades);
  const calendarios = useCatalogo((s) => s.calendarios);

  const elegidaId = esAdmin ? (uniId ?? propio.universidad?.id) : propio.universidad?.id;
  const universidad = universidades.find((u) => u.id === elegidaId);
  const calendario = calendarios.find((c) => c.id === elegidaId);
  // El plan del alumno, si es de esa universidad: filtra la vista previa por su
  // facultad y es lo que las reglas comprueban.
  const plan = propio.universidad?.id === elegidaId ? propio.plan : undefined;
  const uid = useCuenta((s) => s.usuario?.uid);
  const pagina = paginaCalendario(universidad);
  const fileRef = useRef<HTMLInputElement>(null);

  const [leido, setLeido] = useState<{ fuente: string; eventos: EventoAcademico[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [estado, setEstado] = useState<"editando" | "publicando" | "publicado">("editando");
  const [copiado, setCopiado] = useState(false);

  const leer = (fuente: string, secciones: SeccionCalendario[]) => {
    const eventos = eventosDeSecciones(secciones);
    if (eventos.length === 0) {
      setLeido(null);
      setError(
        "No encontré fechas. Fijate de estar en la página del calendario académico de tu universidad.",
      );
      return;
    }
    setError(null);
    setLeido({ fuente, eventos });
  };

  useEffect(() => {
    if (!open) return;
    setEstado("editando");
    setCopiado(false);
    if (inicial) leer(inicial.fuente, inicial.secciones);
    else {
      setLeido(null);
      setError(null);
    }
  }, [open, inicial]);

  const subir = async (file: File) => {
    try {
      leer(pagina ?? calendario?.fuente ?? "", seccionesDeHtml(await file.text()));
    } catch (e) {
      setError("No se pudo leer el archivo: " + (e as Error).message);
    }
  };

  const codigo = useMemo(() => codigoMarcador(window.location.origin), []);
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(codigo);
      setCopiado(true);
    } catch {
      setError("No se pudo copiar. Mantené apretado el botón del marcador y copiá el enlace.");
    }
  };

  const publicar = async () => {
    if (!leido || !puedePublicar || !uid || !universidad) return;
    setEstado("publicando");
    setError(null);
    try {
      await publicarCalendario({
        id: universidad.id,
        universidadId: universidad.id,
        planId: plan?.id ?? "",
        eventos: leido.eventos,
        fuente: leido.fuente.slice(0, 500),
        actualizadoEn: new Date().toISOString(),
        creadoPor: uid,
        // Lo que publica el admin queda verificado.
        verificado: esAdmin,
      });
      setEstado("publicado");
    } catch (e) {
      const code = (e as { code?: string })?.code;
      setError(
        code === "permission-denied"
          ? "No tenés permiso para publicarlo: tu carrera tiene que ser de un plan de esta universidad del catálogo."
          : "No se pudo publicar: " + (e as Error).message,
      );
      setEstado("editando");
    }
  };

  const puedePublicar = !!uid && !!universidad && (esAdmin || !!plan);
  const tuyos = leido ? eventosPara(leido.eventos, plan?.facultad) : [];
  const sigla = universidad?.sigla || universidad?.nombre || "tu universidad";

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Sincronizar calendario académico</DialogTitle>
          <DialogDescription>
            Las fechas se leen de la página oficial de la {sigla} y quedan para todos los que usan
            Unigram en la {sigla}.
          </DialogDescription>
        </DialogHeader>

        {esAdmin && estado !== "publicado" && (
          <label className="flex items-center gap-2 text-sm">
            <span className="text-muted-foreground">Universidad</span>
            <select
              value={elegidaId ?? ""}
              onChange={(e) => elegirUniversidad(e.target.value)}
              className="h-9 flex-1 rounded-md border border-input bg-transparent px-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              <option value="" disabled>
                Elegí una…
              </option>
              {universidades.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.nombre}
                  {u.sigla ? ` (${u.sigla})` : ""}
                </option>
              ))}
            </select>
          </label>
        )}

        {!universidad ? (
          <p className="text-sm text-muted-foreground">
            {esAdmin
              ? "Elegí de qué universidad es el calendario."
              : "Tu carrera no está en el catálogo compartido, así que no sabemos de qué universidad es."}
          </p>
        ) : estado === "publicado" ? (
          <p className="text-sm">
            Listo: {leido?.eventos.length} fechas publicadas. Ya las ven todos los de la {sigla} en
            su calendario.
          </p>
        ) : leido ? (
          <div className="space-y-3 text-sm">
            <p>
              Encontré <strong className="tabular-nums">{leido.eventos.length}</strong> fechas, del{" "}
              {fechaEvento({ desde: leido.eventos[0].desde, hasta: leido.eventos[0].desde }, true)}{" "}
              al{" "}
              {fechaEvento(
                { desde: leido.eventos.at(-1)!.hasta, hasta: leido.eventos.at(-1)!.hasta },
                true,
              )}
              .
              {calendario &&
                ` Reemplazan las ${calendario.eventos.length} que había, del ${new Date(calendario.actualizadoEn).toLocaleDateString("es-AR")}.`}
            </p>
            <div>
              <div className="mb-1 text-xs font-medium text-muted-foreground">
                {plan ? `Inscripciones que te tocan (${plan.facultad || "todas"})` : "Inscripciones"}
              </div>
              <ul className="max-h-48 space-y-1 overflow-y-auto rounded-lg bg-muted/40 p-2 text-xs">
                {tuyos
                  .filter((e) => e.tipo === "inscripcion")
                  .slice(0, 8)
                  .map((e, i) => (
                    <li key={i} className="flex gap-2">
                      <span className="w-32 shrink-0 tabular-nums text-muted-foreground">
                        {fechaEvento(e, true)}
                      </span>
                      <span>{e.titulo}</span>
                    </li>
                  ))}
              </ul>
            </div>
            {!uid && <p className="text-muted-foreground">Iniciá sesión para publicarlo.</p>}
          </div>
        ) : (
          <ol className="list-decimal space-y-3 pl-5 text-sm">
            <li>
              <span className="font-medium">Guardá este botón en tus marcadores</span> (una sola vez):
              arrastralo a la barra de marcadores.
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <a
                  // React bloquea los href "javascript:": se pone a mano.
                  ref={(a) => a?.setAttribute("href", codigo)}
                  onClick={(e) => e.preventDefault()}
                  draggable
                  className="inline-flex cursor-grab items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground"
                >
                  <Bookmark className="size-3.5" /> Unigram: calendario
                </a>
                <Button variant="ghost" size="sm" onClick={copiar}>
                  <Copy className="size-3.5" /> {copiado ? "Copiado" : "Copiar código"}
                </Button>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                En el celular: copiá el código, guardá cualquier página en marcadores y editá ese
                marcador: de nombre "Unigram calendario" y de dirección, el código.
              </p>
            </li>
            <li>
              Abrí el calendario académico
              {pagina && (
                <>
                  {" "}
                  <a
                    href={pagina}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-medium underline underline-offset-2"
                  >
                    de la {sigla} <ExternalLink className="size-3" />
                  </a>
                </>
              )}
              .
            </li>
            <li>
              Tocá el marcador. Te trae de vuelta acá con las fechas (en el celular, escribí
              "Unigram calendario" en la barra de direcciones y elegí el marcador).
            </li>
            <li className="text-muted-foreground">
              O guardá esa página con Ctrl+S y subí el archivo:{" "}
              <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
                <Upload className="size-3.5" /> Subir .html
              </Button>
              <input
                ref={fileRef}
                type="file"
                accept=".html,.htm,text/html"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) subir(f);
                }}
              />
            </li>
          </ol>
        )}

        {error && <p className="text-sm text-destructive">{error}</p>}

        <DialogFooter>
          {leido && estado !== "publicado" && puedePublicar ? (
            <>
              <Button variant="ghost" onClick={() => setLeido(null)}>
                Volver
              </Button>
              <Button onClick={publicar} disabled={estado === "publicando"}>
                {estado === "publicando" ? "Publicando…" : "Publicar"}
              </Button>
            </>
          ) : (
            <Button variant={estado === "publicado" ? "default" : "ghost"} onClick={onClose}>
              Cerrar
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
