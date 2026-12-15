import { useRef, useState } from "react";
import { BarChart3, CheckCircle2, Download, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { leerHistoria } from "@/lib/parsers/leerArchivo";
import { slugify, useActiveCarrera, useAppStore, type ResumenImportHistoria } from "@/store/useAppStore";

/**
 * Subir la historia académica: zona para soltar el archivo (XLS del SIU, PDF, CSV
 * o plantilla) y, al lado, de dónde sacarlo. La usan Mis datos y el asistente
 * inicial.
 */
export function CargarHistoria({
  onListo,
  onError,
}: {
  onListo: (resumen: ResumenImportHistoria, avisos: string[]) => void;
  onError: (mensaje: string) => void;
}) {
  const importHistoria = useAppStore((s) => s.importHistoria);
  const carreraActiva = useActiveCarrera();
  const [cargando, setCargando] = useState(false);
  const [hecho, setHecho] = useState(false);

  const leer = async (file: File) => {
    setCargando(true);
    try {
      const { entradas, codigos, avisos } = await leerHistoria(file);
      // La plantilla cubre solo las materias de una carrera: se reemplazan esas
      // y se conserva el resto de la historia (otras carreras, plan anterior).
      const cubiertas = new Set(codigos ?? []);
      const historiaFinal = codigos
        ? [...useAppStore.getState().historia.filter((h) => !cubiertas.has(h.codigo)), ...entradas]
        : entradas;
      onListo(importHistoria(historiaFinal), avisos ?? []);
      setHecho(true);
    } catch (err) {
      onError("Error al leer el archivo: " + (err as Error).message);
    } finally {
      setCargando(false);
    }
  };

  const descargarPlantilla = async () => {
    if (!carreraActiva) return;
    const { descargarPlantillaHistoria } = await import("@/lib/parsers/plantillaHistoria");
    await descargarPlantillaHistoria(`historia-${slugify(carreraActiva.nombre)}`, carreraActiva.materias);
  };

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <ZonaArchivo cargando={cargando} hecho={hecho} onFile={leer} />
      <div className="flex flex-col justify-center gap-3 rounded-xl bg-card px-5 py-4 text-sm ring-1 ring-border">
        <div>
          <strong className="font-semibold">Desde SIU Guaraní</strong>
          <p className="mt-0.5 text-muted-foreground">
            Reportes → Historia académica → Exportar a Excel, y subí ese archivo.
          </p>
        </div>
        <div>
          <strong className="font-semibold">Desde el campus de tu universidad</strong>
          <p className="mt-0.5 text-muted-foreground">
            Si te deja exportar tus notas (PDF o CSV, como la UdeMM), subí ese archivo tal cual.
          </p>
        </div>
        <div>
          <strong className="font-semibold">Desde plantilla</strong>
          <p className="mt-0.5 text-muted-foreground">
            Descargá la plantilla con las materias de tu carrera, completá estado, nota y fecha, y
            subila acá.
          </p>
          <Button
            variant="outline"
            size="sm"
            className="mt-2"
            onClick={descargarPlantilla}
            disabled={!carreraActiva}
            title={carreraActiva ? undefined : "Primero agregá tu carrera"}
          >
            <Download className="size-3.5" /> Descargar plantilla
          </Button>
        </div>
      </div>
    </div>
  );
}

function ZonaArchivo({
  cargando,
  hecho,
  onFile,
}: {
  cargando: boolean;
  hecho: boolean;
  onFile: (file: File) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [encima, setEncima] = useState(false);

  return (
    <div
      onClick={() => ref.current?.click()}
      onDragOver={(e) => {
        e.preventDefault();
        setEncima(true);
      }}
      onDragLeave={() => setEncima(false)}
      onDrop={(e) => {
        e.preventDefault();
        setEncima(false);
        const f = e.dataTransfer.files[0];
        if (f) onFile(f);
      }}
      className={cn(
        "cursor-pointer rounded-xl border-2 border-dashed p-8 text-center transition-colors",
        hecho
          ? "border-aprobado/40 bg-aprobado/5"
          : encima
            ? "border-primary bg-primary/5"
            : "border-border hover:border-primary hover:bg-primary/5",
      )}
    >
      <div className="mb-3 flex justify-center">
        {hecho ? (
          <CheckCircle2 className="size-9 text-aprobado" />
        ) : cargando ? (
          <Loader2 className="size-9 animate-spin text-primary" />
        ) : (
          <BarChart3 className="size-9 text-muted-foreground" />
        )}
      </div>
      <div className="text-sm font-semibold">
        {hecho ? "Historia académica cargada" : "Historia académica"}
      </div>
      {hecho && <div className="mt-1 text-xs text-muted-foreground">Procesada · Clic para reemplazar</div>}
      {!hecho && !cargando && (
        <Badge variant="secondary" className="mt-3">
          Seleccionar archivo
        </Badge>
      )}
      <input
        ref={ref}
        type="file"
        accept=".xls,.xlsx,.pdf,.csv"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.[0]) onFile(e.target.files[0]);
          e.target.value = "";
        }}
      />
    </div>
  );
}
