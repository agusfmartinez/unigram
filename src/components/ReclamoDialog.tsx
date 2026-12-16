import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { enviarReclamo } from "@/store/useCatalogo";
import { useCuenta } from "@/store/useCuenta";
import type { Reclamo } from "@/types";

export type ObjetivoReclamo = Pick<Reclamo, "tipo" | "objetivoId" | "planId" | "titulo" | "propuesta"> & {
  /** Texto inicial del motivo (para propuestas). */
  motivoInicial?: string;
};

const MAX = 1000;

/**
 * Avisarle al admin que un plan u horarios que cargó otra persona tienen
 * errores. El admin lo revisa y decide (corregir, borrar o dejarlo).
 */
export function ReclamoDialog({ objetivo, onClose }: { objetivo: ObjetivoReclamo | null; onClose: () => void }) {
  const uid = useCuenta((s) => s.usuario?.uid);
  const [motivo, setMotivo] = useState("");
  const [estado, setEstado] = useState<"editando" | "enviando" | "enviado">("editando");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setMotivo(objetivo?.motivoInicial ?? "");
    setEstado("editando");
    setError(null);
  }, [objetivo]);

  const enviar = async () => {
    if (!objetivo || !uid || !motivo.trim()) return;
    setEstado("enviando");
    setError(null);
    try {
      const { motivoInicial: _m, ...datos } = objetivo;
      void _m;
      await enviarReclamo({ ...datos, motivo: motivo.trim().slice(0, MAX), creadoPor: uid });
      setEstado("enviado");
    } catch (e) {
      setError("No se pudo enviar: " + (e as Error).message);
      setEstado("editando");
    }
  };

  const que =
    objetivo?.tipo === "oferta"
      ? "estos horarios"
      : objetivo?.tipo === "calendario"
        ? "este calendario"
        : "este plan";

  return (
    <Dialog open={objetivo != null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{objetivo?.propuesta ? "Proponer un cambio" : "Reportar un error"}</DialogTitle>
          <DialogDescription>{objetivo?.titulo}</DialogDescription>
        </DialogHeader>

        {estado === "enviado" ? (
          <p className="text-sm">
            {objetivo?.propuesta
              ? "Listo, el admin va a revisar tu propuesta. Si la aprueba, la ven todos los que cursan este plan."
              : `Listo, el admin va a revisar ${que}. Si hace falta, los corrige o los borra para que se puedan volver a cargar.`}
          </p>
        ) : !uid ? (
          <p className="text-sm text-muted-foreground">Iniciá sesión para reportar un error.</p>
        ) : (
          <div className="space-y-1.5">
            <label htmlFor="reclamo-motivo" className="text-sm font-medium">
              {objetivo?.propuesta ? "Comentario para el admin" : "¿Qué está mal?"}
            </label>
            <textarea
              id="reclamo-motivo"
              rows={5}
              maxLength={MAX}
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              placeholder={
                objetivo?.tipo === "oferta"
                  ? "Ej.: la comisión 2 de Materia 3 es martes de 18 a 22, no lunes."
                  : objetivo?.tipo === "calendario"
                    ? "Ej.: en la página de la universidad la inscripción es el 29 de julio, no el 28."
                    : "Ej.: Materia 4 tiene como correlativa a Materia 2, no a Materia 1."
              }
              className="w-full resize-y rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
            />
            <p className="text-xs text-muted-foreground">
              Lo lee solo el admin. No pongas datos personales.
            </p>
          </div>
        )}

        {error && <p className="text-sm text-destructive">{error}</p>}

        <DialogFooter>
          {estado === "enviado" || !uid ? (
            <Button onClick={onClose}>Cerrar</Button>
          ) : (
            <>
              <Button variant="ghost" onClick={onClose}>
                Cancelar
              </Button>
              <Button onClick={enviar} disabled={estado === "enviando" || !motivo.trim()}>
                {estado === "enviando" ? "Enviando…" : "Enviar"}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
