import { useState } from "react";
import { ChevronDown, ExternalLink, ListChecks, X } from "lucide-react";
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
import { cn } from "@/lib/utils";
import { colorPromedio, notaEnEdicion, notaValida, redondearPromedio } from "@/lib/estado";
import { useAppStore } from "@/store/useAppStore";
import { useTurnos } from "@/store/useCatalogo";
import type { PrellenadoMateria } from "@/components/materia/EditMateriaDialog";
import { aprobacionPorFinal, MAX_LLAMADOS } from "@/lib/finales";
import type { Cursada, LlamadoFinal, Materia, Turno } from "@/types";

// Modal de una materia en curso: info de cursada (comisión, días, turno, aula,
// profesores, link) y exámenes. Se abre desde el Dashboard y el Calendario.

export const DIAS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];

function AddChip({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-md border border-dashed border-border px-2 py-1 text-xs text-muted-foreground transition-colors hover:border-primary hover:text-primary"
    >
      {label}
    </button>
  );
}

function Acordeon({
  titulo,
  open,
  onToggle,
  children,
}: {
  titulo: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-lg border">
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center justify-between px-3 py-2.5 text-sm font-medium"
      >
        {titulo}
        <ChevronDown className={cn("size-4 transition-transform", !open && "-rotate-90")} />
      </button>
      <div
        className={cn(
          "grid transition-all duration-300 ease-in-out",
          open ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
        )}
      >
        <div className="overflow-hidden">
          <div className="space-y-4 px-3 pb-3">{children}</div>
        </div>
      </div>
    </div>
  );
}

/** Fila nota + fecha (parcial/recuperatorio/final), con opción de quitar. */
function ExamRow({
  label,
  nota,
  setNota,
  fecha,
  setFecha,
  onRemove,
}: {
  label: string;
  nota: string;
  setNota: (v: string) => void;
  fecha: string;
  setFecha: (v: string) => void;
  onRemove?: () => void;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <Label>{label}</Label>
        {onRemove && (
          <button
            type="button"
            onClick={onRemove}
            title="Quitar"
            className="rounded-sm p-0.5 text-muted-foreground hover:bg-accent hover:text-destructive"
          >
            <X className="size-3.5" />
          </button>
        )}
      </div>
      <div className="flex gap-2">
        <Input
          className="flex-1"
          inputMode="decimal"
          value={nota}
          aria-invalid={!notaValida(nota)}
          onChange={(e) => notaEnEdicion(e.target.value) && setNota(e.target.value)}
          placeholder="nota (1 a 10)"
        />
        <DateInput className="w-40" value={fecha} onChange={setFecha} />
      </div>
      {!notaValida(nota) && <p className="text-xs text-destructive">La nota va de 1 a 10.</p>}
    </div>
  );
}

// ─── Modal de una materia en curso o regularizada ────────────────────────────

type PropsModal = {
  materia: Materia | null;
  carreraId: string;
  cursada: Cursada | undefined;
  onClose: () => void;
  /** Sección del acordeón abierta al abrir (ej. "examenes" desde un parcial). */
  seccionInicial?: "info" | "examenes";
  /**
   * "Terminar materia": guarda y pasa al editor de la materia, ya como
   * aprobada con la nota y la fecha que salen de la cursada o de los finales.
   */
  onTerminar?: (materia: Materia, prellenado: PrellenadoMateria) => void;
  /** Ir a la materia en el plan de estudios (no se pasa desde el plan mismo). */
  onVerEnPlan?: (materia: Materia) => void;
};

/**
 * Se abre desde el Dashboard, el Calendario y el plan. En curso: la cursada
 * (comisión, días, parciales). Regularizada: los llamados a final.
 */
export function EnCursoModal(props: PropsModal) {
  // Estado actual (no el de cuando se abrió): "+ Final" la regulariza y el
  // modal pasa solo a los llamados a final.
  const estado = useAppStore(
    (s) =>
      s.carreras.find((c) => c.id === props.carreraId)?.materias.find((m) => m.id === props.materia?.id)
        ?.estado,
  );
  return (estado ?? props.materia?.estado) === "regularizada" ? (
    <FinalesModal {...props} />
  ) : (
    <CursadaModal {...props} />
  );
}

/** Link chico bajo el título: cierra el modal y lleva a la materia en el plan. */
function VerEnPlan({
  materia,
  onVerEnPlan,
  onClose,
}: Pick<PropsModal, "materia" | "onVerEnPlan" | "onClose">) {
  if (!materia || !onVerEnPlan) return null;
  return (
    <button
      type="button"
      onClick={() => {
        onClose();
        onVerEnPlan(materia);
      }}
      className="inline-flex w-fit items-center gap-1 text-xs text-muted-foreground underline-offset-2 hover:text-primary hover:underline"
    >
      <ListChecks className="size-3.5" /> Ver en el plan de estudios
    </button>
  );
}

function FinalesModal({ materia, carreraId, cursada, onClose, onTerminar, onVerEnPlan }: PropsModal) {
  const updateCursada = useAppStore((s) => s.updateCursada);
  const [llamados, setLlamados] = useState<LlamadoFinal[]>([]);
  const [lastId, setLastId] = useState<string | null>(null);
  if (!materia && lastId !== null) setLastId(null);
  if (materia && materia.id !== lastId) {
    setLastId(materia.id);
    setLlamados(cursada?.finales?.length ? cursada.finales : [{}]);
  }

  const cambiar = (i: number, patch: LlamadoFinal) =>
    setLlamados((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const notasOk = llamados.every((l) => notaValida(l.nota ?? ""));

  const guardar = () => {
    if (!materia) return;
    const finales = llamados
      .map((l) => ({ fecha: l.fecha?.trim() || undefined, nota: l.nota?.trim() || undefined }))
      .filter((l) => l.fecha || l.nota);
    updateCursada(carreraId, materia.id, { finales: finales.length ? finales : undefined });
  };
  const save = () => {
    if (!notasOk) return;
    guardar();
    onClose();
  };
  const terminar = () => {
    if (!materia || !onTerminar || !notasOk) return;
    guardar();
    const { nota, fecha } = aprobacionPorFinal(llamados);
    onClose();
    setTimeout(() => onTerminar(materia, { estado: "aprobado", nota, fecha }), 0);
  };

  return (
    <Dialog open={!!materia} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="break-words pr-6">{materia?.nombre}</DialogTitle>
          <VerEnPlan materia={materia} onVerEnPlan={onVerEnPlan} onClose={onClose} />
          <DialogDescription>
            Regularizada: anotá las fechas de los llamados a final y la nota cuando la tengas.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {llamados.map((l, i) => (
            <ExamRow
              key={i}
              label={`Llamado ${i + 1}`}
              nota={l.nota ?? ""}
              setNota={(v) => cambiar(i, { nota: v })}
              fecha={l.fecha ?? ""}
              setFecha={(v) => cambiar(i, { fecha: v })}
              onRemove={llamados.length > 1 ? () => setLlamados((ls) => ls.filter((_, j) => j !== i)) : undefined}
            />
          ))}
          {llamados.length < MAX_LLAMADOS && (
            <AddChip label="+ Otro llamado" onClick={() => setLlamados((ls) => [...ls, {}])} />
          )}
        </div>

        <DialogFooter className="sm:justify-between">
          {onTerminar ? (
            <Button
              variant="ghost"
              onClick={terminar}
              disabled={!notasOk}
              title="Marcarla como aprobada con la nota y la fecha del último final aprobado"
            >
              Terminar materia
            </Button>
          ) : (
            <span />
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button onClick={save} disabled={!notasOk}>
              Guardar
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CursadaModal({
  materia,
  carreraId,
  cursada,
  onClose,
  seccionInicial = "info",
  onTerminar,
  onVerEnPlan,
}: PropsModal) {
  const updateCursada = useAppStore((s) => s.updateCursada);
  const updateMateria = useAppStore((s) => s.updateMateria);
  const turnos = useTurnos(carreraId);
  const [comision, setComision] = useState("");
  const [dias, setDias] = useState<string[]>([]);
  const [turno, setTurno] = useState<Turno | undefined>(undefined);
  const [aula, setAula] = useState("");
  const [profesores, setProfesores] = useState("");
  const [link, setLink] = useState("");
  const [parcial1, setParcial1] = useState("");
  const [parcial2, setParcial2] = useState("");
  const [recuperatorio1, setRecuperatorio1] = useState("");
  const [recuperatorio2, setRecuperatorio2] = useState("");
  const [final, setFinal] = useState("");
  const [fechaParcial1, setFechaParcial1] = useState("");
  const [fechaParcial2, setFechaParcial2] = useState("");
  const [fechaRec1, setFechaRec1] = useState("");
  const [fechaRec2, setFechaRec2] = useState("");
  const [fechaExamen, setFechaExamen] = useState("");
  // Campos opcionales visibles (recuperatorios / final): ocultos salvo que tengan valor.
  const [showRec1, setShowRec1] = useState(false);
  const [showRec2, setShowRec2] = useState(false);
  const [showFinal, setShowFinal] = useState(false);
  // Acordeón: solo una sección abierta a la vez.
  const [seccion, setSeccion] = useState<"info" | "examenes">("info");
  const [lastId, setLastId] = useState<string | null>(null);

  // Al cerrar se olvida la materia: así reabrir la misma recarga lo guardado
  // (y no lo que quedó sin guardar al cancelar).
  if (!materia && lastId !== null) setLastId(null);

  if (materia && materia.id !== lastId) {
    setLastId(materia.id);
    setSeccion(seccionInicial);
    setComision(cursada?.comision ?? "");
    setDias(cursada?.dias ?? []);
    setTurno(cursada?.turno);
    setAula(cursada?.aula ?? "");
    setProfesores(cursada?.profesores ?? "");
    setLink(cursada?.link ?? "");
    setParcial1(cursada?.parcial1 ?? "");
    setParcial2(cursada?.parcial2 ?? "");
    setRecuperatorio1(cursada?.recuperatorio1 ?? "");
    setRecuperatorio2(cursada?.recuperatorio2 ?? "");
    setFinal(cursada?.final ?? "");
    setFechaParcial1(cursada?.fechaParcial1 ?? "");
    setFechaParcial2(cursada?.fechaParcial2 ?? "");
    setFechaRec1(cursada?.fechaRecuperatorio1 ?? "");
    setFechaRec2(cursada?.fechaRecuperatorio2 ?? "");
    setFechaExamen(cursada?.fechaExamen ?? "");
    setShowRec1(!!cursada?.recuperatorio1 || !!cursada?.fechaRecuperatorio1);
    setShowRec2(!!cursada?.recuperatorio2 || !!cursada?.fechaRecuperatorio2);
    setShowFinal(!!cursada?.final || !!cursada?.fechaExamen);
  }

  const quitarRec1 = () => {
    setShowRec1(false);
    setRecuperatorio1("");
    setFechaRec1("");
  };
  const quitarRec2 = () => {
    setShowRec2(false);
    setRecuperatorio2("");
    setFechaRec2("");
  };
  const quitarFinal = () => {
    setShowFinal(false);
    setFinal("");
    setFechaExamen("");
  };

  // Promedio de los dos parciales (redondeado: ≥.5 sube, ≤.4 baja).
  const promedio = (() => {
    const nums = [parcial1, parcial2]
      .map((x) => parseFloat(x.replace(",", ".")))
      .filter((n) => !Number.isNaN(n));
    if (nums.length === 0) return null;
    return redondearPromedio(nums.reduce((a, b) => a + b, 0) / nums.length);
  })();

  // Sin promoción (promedio menor a 7 con los dos parciales): va a final.
  const notasCursada = [recuperatorio1.trim() || parcial1, recuperatorio2.trim() || parcial2]
    .map((x) => parseFloat(x.replace(",", ".")))
    .filter((n) => !Number.isNaN(n));
  const promedioCursada =
    notasCursada.length === 2 ? redondearPromedio((notasCursada[0] + notasCursada[1]) / 2) : null;
  const vaAFinal = promedioCursada !== null && promedioCursada < 7;

  /**
   * "+ Final": la cursada terminó sin promoción. Guarda la cursada, pasa la
   * materia a regularizada y el modal cambia a los llamados a final.
   */
  const irAFinal = () => {
    if (!materia || !notasOk) return;
    guardar();
    // Un final cargado antes en la cursada pasa a ser el primer llamado.
    if (!cursada?.finales?.length && (final.trim() || fechaExamen.trim()))
      updateCursada(carreraId, materia.id, {
        finales: [{ nota: final.trim() || undefined, fecha: fechaExamen.trim() || undefined }],
      });
    updateMateria(carreraId, materia.id, { estado: "regularizada" });
  };

  const toggleDia = (d: string) =>
    setDias((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]));

  /**
   * Nota y fecha con que se aprobó, según lo cargado: la del final si la hay;
   * si no, el promedio de los parciales (el recuperatorio reemplaza a su
   * parcial) y la fecha del último.
   */
  const aprobacion = (): PrellenadoMateria => {
    const num = (x: string) => {
      const n = parseFloat(x.replace(",", "."));
      return Number.isNaN(n) ? null : n;
    };
    const aIso = (f: string) => f.split("/").reverse().join("-"); // DD/MM/YYYY → YYYY-MM-DD
    const ultima = (...fs: string[]) =>
      fs.filter((f) => f.trim()).sort((a, b) => aIso(a).localeCompare(aIso(b))).at(-1);
    // Sin fechas cargadas en la cursada, se aprueba hoy.
    const hoy = new Date().toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric" });
    const fechaCursada = ultima(fechaParcial1, fechaParcial2, fechaRec1, fechaRec2);
    const notaFinal = num(final);
    if (notaFinal !== null)
      return { estado: "aprobado", nota: String(notaFinal), fecha: fechaExamen.trim() || fechaCursada || hoy };
    const notas = [num(recuperatorio1) ?? num(parcial1), num(recuperatorio2) ?? num(parcial2)].filter(
      (n): n is number => n !== null,
    );
    return {
      estado: "aprobado",
      nota: notas.length ? String(redondearPromedio(notas.reduce((a, b) => a + b, 0) / notas.length)) : undefined,
      fecha: fechaExamen.trim() || fechaCursada || hoy,
    };
  };

  const notasOk = [parcial1, parcial2, recuperatorio1, recuperatorio2, final].every((n) => notaValida(n));

  const terminar = () => {
    if (!materia || !onTerminar || !notasOk) return;
    guardar();
    const prellenado = aprobacion();
    onClose();
    // Que el modal de cursada termine de cerrarse antes de abrir el editor.
    setTimeout(() => onTerminar(materia, prellenado), 0);
  };

  const save = () => {
    if (!notasOk) return;
    guardar();
    onClose();
  };

  const guardar = () => {
    if (!materia) return;
    updateCursada(carreraId, materia.id, {
      comision: comision.trim() || undefined,
      dias: dias.length ? dias : undefined,
      turno,
      aula: aula.trim() || undefined,
      profesores: profesores.trim() || undefined,
      link: link.trim() || undefined,
      parcial1: parcial1.trim() || undefined,
      parcial2: parcial2.trim() || undefined,
      recuperatorio1: recuperatorio1.trim() || undefined,
      recuperatorio2: recuperatorio2.trim() || undefined,
      final: final.trim() || undefined,
      fechaParcial1: fechaParcial1.trim() || undefined,
      fechaParcial2: fechaParcial2.trim() || undefined,
      fechaRecuperatorio1: fechaRec1.trim() || undefined,
      fechaRecuperatorio2: fechaRec2.trim() || undefined,
      fechaExamen: fechaExamen.trim() || undefined,
    });
  };

  return (
    <Dialog open={!!materia} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="break-words pr-6">{materia?.nombre}</DialogTitle>
          <VerEnPlan materia={materia} onVerEnPlan={onVerEnPlan} onClose={onClose} />
        </DialogHeader>

        <div className="space-y-2">
          {/* Acordeón 1: info de la materia */}
          <Acordeon
            titulo="Información de la materia"
            open={seccion === "info"}
            onToggle={() => setSeccion("info")}
          >
            <div className="flex gap-3">
              <div className="flex-1 space-y-2">
                <Label>Comisión</Label>
                <Input value={comision} onChange={(e) => setComision(e.target.value)} placeholder="ej: 1" />
              </div>
              <div className="flex-1 space-y-2">
                <Label>Aula</Label>
                <Input value={aula} onChange={(e) => setAula(e.target.value)} placeholder="ej: 12" />
              </div>
            </div>

            <div className="space-y-2">
              <Label>Profesores</Label>
              <Input
                value={profesores}
                onChange={(e) => setProfesores(e.target.value)}
                placeholder="Nombres, separados por coma"
              />
            </div>

            <div className="space-y-2">
              <Label>Link</Label>
              <div className="flex gap-2">
                <Input
                  className="flex-1"
                  value={link}
                  onChange={(e) => setLink(e.target.value)}
                  placeholder="Meet, Zoom, campus…"
                />
                <Button
                  variant="outline"
                  size="icon"
                  disabled={!link.trim()}
                  title="Abrir link"
                  onClick={() => {
                    const url = link.trim();
                    if (url) window.open(/^https?:\/\//i.test(url) ? url : `https://${url}`, "_blank", "noopener");
                  }}
                >
                  <ExternalLink className="size-4" />
                </Button>
              </div>
            </div>

            <div className="space-y-2">
              <Label>Días</Label>
              <div className="flex flex-wrap gap-1.5">
                {DIAS.map((d) => {
                  const on = dias.includes(d);
                  return (
                    <button
                      key={d}
                      onClick={() => toggleDia(d)}
                      className={cn(
                        "rounded-md border px-2 py-1 text-xs transition-colors",
                        on
                          ? "border-en-curso bg-en-curso/15 text-en-curso"
                          : "border-border text-muted-foreground hover:bg-accent",
                      )}
                    >
                      {d.slice(0, 3)}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <Label>Turno</Label>
              <Select value={turno ?? ""} onValueChange={(v) => setTurno(v as Turno)}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Elegí turno" />
                </SelectTrigger>
                <SelectContent>
                  {turnos.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.label} ({t.horas})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </Acordeon>

          {/* Acordeón 2: exámenes */}
          <Acordeon
            titulo="Exámenes"
            open={seccion === "examenes"}
            onToggle={() => setSeccion("examenes")}
          >
            <ExamRow label="Parcial 1" nota={parcial1} setNota={setParcial1} fecha={fechaParcial1} setFecha={setFechaParcial1} />
            <ExamRow label="Parcial 2" nota={parcial2} setNota={setParcial2} fecha={fechaParcial2} setFecha={setFechaParcial2} />

            {promedio !== null && (
              <div className="flex items-center justify-between rounded-md border px-3 py-2 text-sm">
                <span className="text-muted-foreground">Promedio de parciales</span>
                <span className="font-bold" style={{ color: colorPromedio(promedio) }}>
                  {promedio}
                </span>
              </div>
            )}

            {showRec1 && (
              <ExamRow label="Recuperatorio 1" nota={recuperatorio1} setNota={setRecuperatorio1} fecha={fechaRec1} setFecha={setFechaRec1} onRemove={quitarRec1} />
            )}
            {showRec2 && (
              <ExamRow label="Recuperatorio 2" nota={recuperatorio2} setNota={setRecuperatorio2} fecha={fechaRec2} setFecha={setFechaRec2} onRemove={quitarRec2} />
            )}
            {showFinal && (
              <ExamRow label="Final" nota={final} setNota={setFinal} fecha={fechaExamen} setFecha={setFechaExamen} onRemove={quitarFinal} />
            )}

            {(!showRec1 || !showRec2 || !showFinal) && (
              <div className="flex flex-wrap gap-1.5">
                {!showRec1 && <AddChip label="+ Recuperatorio 1" onClick={() => setShowRec1(true)} />}
                {!showRec2 && <AddChip label="+ Recuperatorio 2" onClick={() => setShowRec2(true)} />}
                {!showFinal && <AddChip label="+ Final" onClick={irAFinal} />}
              </div>
            )}
            {!showFinal && vaAFinal && (
              <p className="text-xs text-muted-foreground">
                Con {promedioCursada} de promedio no promocionás: con "+ Final" queda regularizada y anotás los
                llamados a final.
              </p>
            )}
          </Acordeon>
        </div>

        <DialogFooter className="sm:justify-between">
          {onTerminar ? (
            <Button
              variant="ghost"
              onClick={terminar}
              disabled={!notasOk}
              title="Marcarla como aprobada con la nota y la fecha de la cursada"
            >
              Terminar materia
            </Button>
          ) : (
            <span />
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button onClick={save} disabled={!notasOk}>
              Guardar
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
