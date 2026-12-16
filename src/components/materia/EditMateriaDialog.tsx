import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DateInput } from "@/components/ui/date-input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { estadoMeta, ESTADOS, notaEnEdicion, notaValida } from "@/lib/estado";
import { useAppStore } from "@/store/useAppStore";
import { useCatalogo } from "@/store/useCatalogo";
import type { EstadoMateria, Materia, Nota } from "@/types";

/** Valores con los que abre el editor en lugar de los de la materia ("Terminar materia"). */
export interface PrellenadoMateria {
  estado: EstadoMateria;
  nota?: string;
  fecha?: string;
}

/**
 * Editor de una materia: estado, nota, fecha, título intermedio y nombre
 * anterior. Se abre desde el plan de estudios (lápiz) y desde "Terminar
 * materia" en el modal de cursada, ya como aprobada con la nota y la fecha.
 */
export function EditMateriaDialog({
  materia,
  carreraId,
  prellenado,
  onClose,
}: {
  materia: Materia | null;
  carreraId: string;
  prellenado?: PrellenadoMateria | null;
  onClose: () => void;
}) {
  const updateMateria = useAppStore((s) => s.updateMateria);
  // El plan compartido define el título intermedio: no se marca a mano.
  const tituloDelPlan = useCatalogo(
    (s) => !!s.planes.find((p) => p.id === carreraId)?.materias.some((m) => m.tituloIntermedio),
  );
  const [estado, setEstado] = useState<EstadoMateria>("pendiente");
  const [notaStr, setNotaStr] = useState("");
  const [fecha, setFecha] = useState("");
  const [tituloInt, setTituloInt] = useState(false);
  const [nombreAnterior, setNombreAnterior] = useState("");

  // Sincroniza el form cuando cambia la materia a editar. Al cerrar se olvida:
  // reabrir la misma recarga lo guardado (y no lo que quedó sin guardar).
  const [lastId, setLastId] = useState<string | null>(null);
  if (!materia && lastId !== null) setLastId(null);
  if (materia && materia.id !== lastId) {
    setLastId(materia.id);
    setEstado(prellenado?.estado ?? materia.estado);
    setNotaStr(
      prellenado
        ? (prellenado.nota ?? "")
        : materia.nota === null || materia.nota === undefined
          ? ""
          : String(materia.nota),
    );
    setFecha(prellenado ? (prellenado.fecha ?? "") : (materia.fecha ?? ""));
    setTituloInt(!!materia.tituloIntermedio);
    setNombreAnterior(materia.nombreAnterior ?? "");
  }

  const notaEditable = estado === "aprobado";
  const notaOk = !notaEditable || notaValida(notaStr, true);

  const parseNota = (): Nota => {
    if (!notaEditable) return null;
    const t = notaStr.trim().toUpperCase();
    if (t === "") return null;
    if (t === "C") return "C";
    // Algunas universidades ponen notas con decimales (UdeMM: 9.88).
    const n = Math.round(parseFloat(t.replace(",", ".")) * 100) / 100;
    return Number.isNaN(n) ? null : Math.min(10, Math.max(1, n));
  };

  const save = () => {
    if (!materia || !notaOk) return;
    updateMateria(carreraId, materia.id, {
      estado,
      nota: parseNota(),
      fecha: fecha.trim() || undefined,
      tituloIntermedio: tituloInt,
      nombreAnterior: nombreAnterior.trim() || undefined,
    });
    onClose();
  };

  return (
    <Dialog open={!!materia} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md" onOpenAutoFocus={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle className="break-words pr-6">{materia?.nombre}</DialogTitle>
          {prellenado && (
            <DialogDescription>
              Completamos la nota y la fecha con lo que cargaste en la cursada. Revisalas y guardá.
            </DialogDescription>
          )}
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Nombre anterior</Label>
            <Input value={nombreAnterior} onChange={(e) => setNombreAnterior(e.target.value)} />
          </div>

          <div className="space-y-2">
            <Label>Estado</Label>
            <Select value={estado} onValueChange={(v) => setEstado(v as EstadoMateria)}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ESTADOS.map((e) => (
                  <SelectItem key={e} value={e}>
                    {estadoMeta(e).label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label>Nota</Label>
            <Input
              value={notaEditable ? notaStr : ""}
              disabled={!notaEditable}
              aria-invalid={!notaOk}
              onChange={(e) => notaEnEdicion(e.target.value, true) && setNotaStr(e.target.value)}
              placeholder={notaEditable ? "1 a 10, o C si no lleva nota" : "solo aplica a aprobadas"}
            />
            {!notaOk && <p className="text-xs text-destructive">La nota va de 1 a 10.</p>}
          </div>

          <div className="space-y-2">
            <Label>Fecha de aprobación</Label>
            <DateInput value={fecha} onChange={setFecha} />
          </div>

          <button
            type="button"
            disabled={tituloDelPlan}
            title={tituloDelPlan ? 'Lo define el plan de estudios. Si está mal, usá "Reportar error".' : undefined}
            onClick={() => setTituloInt((v) => !v)}
            className={
              "flex w-full items-center justify-between rounded-md border px-3 py-2 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-70 " +
              (tituloInt
                ? "border-chart-purple/40 bg-chart-purple/10 text-chart-purple"
                : "border-border text-muted-foreground hover:bg-accent")
            }
          >
            <span>Cuenta para el título intermedio</span>
            <span className="font-mono text-xs">{tituloInt ? "SÍ" : "no"}</span>
          </button>
          {tituloDelPlan && (
            <p className="-mt-2 text-xs text-muted-foreground">
              Lo define el plan de estudios. Si está mal, usá "Reportar error".
            </p>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={save} disabled={!notaOk}>
            Guardar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
