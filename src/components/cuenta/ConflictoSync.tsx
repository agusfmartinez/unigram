import { useState } from "react";
import { Cloud, Loader2, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { resolverConflicto, useCuenta, type ResumenDatos } from "@/store/useCuenta";

function fecha(iso: string): string {
  if (!iso) return "sin fecha";
  const d = new Date(iso);
  return isNaN(d.getTime())
    ? "sin fecha"
    : d.toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" });
}

function Lado({
  titulo,
  icon: Icon,
  datos,
  onElegir,
  disabled,
}: {
  titulo: string;
  icon: typeof Cloud;
  datos: ResumenDatos;
  onElegir: () => void;
  disabled: boolean;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-lg border p-4">
      <div className="flex items-center gap-2 text-sm font-semibold">
        <Icon className="size-4 text-muted-foreground" /> {titulo}
      </div>
      <dl className="space-y-1 text-xs text-muted-foreground">
        <div>
          <dt className="inline">Carreras: </dt>
          <dd className="inline text-foreground">
            {datos.carreras.length ? datos.carreras.join(", ") : "ninguna"}
          </dd>
        </div>
        <div>
          <dt className="inline">Materias aprobadas: </dt>
          <dd className="inline text-foreground">{datos.materias}</dd>
        </div>
        <div>
          <dt className="inline">Entradas de historia: </dt>
          <dd className="inline text-foreground">{datos.historia}</dd>
        </div>
        <div>
          <dt className="inline">Último cambio: </dt>
          <dd className="inline text-foreground">{fecha(datos.updatedAt)}</dd>
        </div>
      </dl>
      <Button variant="outline" className="mt-auto" onClick={onElegir} disabled={disabled}>
        Conservar estos
      </Button>
    </div>
  );
}

/**
 * Primer login en un dispositivo que ya tenía datos distintos a los de la
 * cuenta: el usuario elige cuáles conservar. Los otros se reemplazan.
 */
export function ConflictoSync() {
  const conflicto = useCuenta((s) => s.conflicto);
  const [busy, setBusy] = useState(false);

  const elegir = async (gana: "nube" | "local") => {
    setBusy(true);
    try {
      await resolverConflicto(gana);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={conflicto != null}>
      <DialogContent
        className="sm:max-w-lg"
        showCloseButton={false}
        onEscapeKeyDown={(e) => e.preventDefault()}
        onPointerDownOutside={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>¿Qué datos conservás?</DialogTitle>
          <DialogDescription>
            Este dispositivo y tu cuenta tienen datos distintos. Elegí cuáles quedan: los otros se
            reemplazan. Si no estás seguro, exportá un backup antes desde Mis datos.
          </DialogDescription>
        </DialogHeader>
        {conflicto && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Lado
              titulo="En la nube"
              icon={Cloud}
              datos={conflicto.nube}
              onElegir={() => elegir("nube")}
              disabled={busy}
            />
            <Lado
              titulo="En este dispositivo"
              icon={Smartphone}
              datos={conflicto.local}
              onElegir={() => elegir("local")}
              disabled={busy}
            />
          </div>
        )}
        {busy && <Loader2 className="mx-auto size-4 animate-spin text-muted-foreground" />}
      </DialogContent>
    </Dialog>
  );
}
