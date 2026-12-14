import { useEffect, useRef, useState } from "react";
import { BadgeCheck, Download, Flag, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  claveCodigo,
  cuatrimestreDeNombre,
  leerHojas,
  parseComisiones,
  type ResultadoOferta,
} from "@/lib/parsers/parseOfertaComisiones";
import { esPlantillaOferta, parsePlantillaOferta } from "@/lib/parsers/plantillaOferta";
import { slugify, useAppStore } from "@/store/useAppStore";
import {
  borrarOferta,
  nombreCuatrimestre,
  ofertasDePlan,
  publicarOferta,
  useCatalogo,
  verificarOferta,
} from "@/store/useCatalogo";
import { useCuenta } from "@/store/useCuenta";
import { ReclamoDialog, type ObjetivoReclamo } from "@/components/ReclamoDialog";
import type { OfertaCatalogo, PlanCatalogo } from "@/types";

const fecha = (iso: string) =>
  iso ? new Date(iso).toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric" }) : "—";

/**
 * Horarios (comisiones por cuatrimestre) de un plan del catálogo. Los carga el
 * admin o cualquier usuario con sesión: la planilla de la facultad, si sabemos
 * leerla, o la plantilla de horarios de Unigram. Una oferta ajena solo la pisa
 * el admin; la propia, mientras el admin no la verificó.
 */
export function CargarOfertaDialog({ plan, onClose }: { plan: PlanCatalogo | null; onClose: () => void }) {
  const ofertas = useCatalogo((s) => s.ofertas);
  const lista = ofertasDePlan(ofertas, plan?.id);
  const uid = useCuenta((s) => s.usuario?.uid);
  const esAdmin = useCuenta((s) => s.esAdmin);
  // Solo carga horarios quien cursa ese plan (lo exigen también las reglas).
  const tieneCarrera = useAppStore((s) => !!plan && s.carreras.some((c) => c.id === plan.id));
  const fileRef = useRef<HTMLInputElement>(null);
  const [hojas, setHojas] = useState<{ nombre: string; r: ResultadoOferta; enPlan: number }[]>([]);
  const [hoja, setHoja] = useState("");
  // Por defecto, el próximo cuatrimestre: oct–mar → 1C (del año que viene si es
  // fin de año), abr–sep → 2C. Si la hoja lo dice en el nombre, manda la hoja.
  const hoy = new Date();
  const [anio, setAnio] = useState(String(hoy.getFullYear() + (hoy.getMonth() >= 9 ? 1 : 0)));
  const [q, setQ] = useState<"1C" | "2C">(hoy.getMonth() >= 3 && hoy.getMonth() < 9 ? "2C" : "1C");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [verProblemas, setVerProblemas] = useState(false);
  const [reclamo, setReclamo] = useState<ObjetivoReclamo | null>(null);

  useEffect(() => {
    setHojas([]);
    setHoja("");
    setError(null);
  }, [plan]);

  // Código normalizado → código tal cual está en el plan ("4" ↔ "004").
  const codigosPlan = new Map((plan?.materias ?? []).map((m) => [claveCodigo(m.codigo), m.codigo]));
  /** Solo las comisiones de materias del plan, con el código del plan. */
  const delPlan = (r: ResultadoOferta) =>
    r.comisiones.flatMap((c) => {
      const codigo = codigosPlan.get(claveCodigo(c.codigo));
      return codigo ? [{ ...c, codigo }] : [];
    });

  const elegirHoja = (nombre: string) => {
    setHoja(nombre);
    const c = cuatrimestreDeNombre(nombre);
    if (c) {
      const [a, qq] = c.split("-");
      setAnio(a);
      setQ(qq as "1C" | "2C");
    }
  };

  const leer = async (file: File) => {
    setError(null);
    try {
      const hs = (await leerHojas(file)).map((h) => {
        const r = esPlantillaOferta(h.filas) ? parsePlantillaOferta(h.filas) : parseComisiones(h.filas);
        return { nombre: h.nombre, r, enPlan: delPlan(r).length };
      });
      const validas = hs.filter((h) => h.enPlan > 0);
      if (validas.length === 0)
        throw new Error(hs[0]?.r.problemas[0] ?? "ninguna hoja tiene materias de este plan");
      setHojas(validas);
      // Por defecto, el cuatrimestre más reciente según el nombre de la hoja.
      elegirHoja(
        [...validas].sort((a, b) =>
          (cuatrimestreDeNombre(b.nombre) ?? "").localeCompare(cuatrimestreDeNombre(a.nombre) ?? ""),
        )[0].nombre,
      );
    } catch (e) {
      setError("No se pudo leer el Excel: " + (e as Error).message);
    }
  };

  const descargar = async () => {
    if (!plan) return;
    const { descargarPlantillaOferta } = await import("@/lib/parsers/plantillaOferta");
    const ultima = lista[0];
    await descargarPlantillaOferta(
      `horarios-${slugify(plan.nombre)}${ultima ? "-" + ultima.cuatrimestre : ""}`,
      plan.materias,
      ultima?.comisiones ?? null,
    );
  };

  const sel = hojas.find((h) => h.nombre === hoja);
  const cuatrimestre = `${anio}-${q}`;
  const existente = lista.find((o) => o.cuatrimestre === cuatrimestre);
  const esPropia = (o: OfertaCatalogo) => !!uid && o.creadoPor === uid && o.verificado === false;
  const puedePisar = !existente || esAdmin || esPropia(existente);

  const publicar = async () => {
    if (!plan || !sel || !/^20\d\d$/.test(anio) || !uid || !puedePisar) return;
    setOcupado(true);
    setError(null);
    try {
      const o: OfertaCatalogo = {
        id: `${plan.id}__${cuatrimestre}`,
        planId: plan.id,
        cuatrimestre,
        comisiones: delPlan(sel.r),
        publicadoEn: new Date().toISOString(),
        creadoPor: esAdmin ? existente?.creadoPor : uid,
        verificado: esAdmin,
      };
      await publicarOferta(o);
      setHojas([]);
      setHoja("");
    } catch (e) {
      setError(
        (e as { code?: string })?.code === "permission-denied"
          ? "No tenés permiso: esos horarios los cargó otra persona."
          : "No se pudo publicar: " + (e as Error).message,
      );
    } finally {
      setOcupado(false);
    }
  };

  const borrar = async (o: OfertaCatalogo) => {
    setError(null);
    try {
      await borrarOferta(o.id);
    } catch (e) {
      setError("No se pudo borrar: " + (e as Error).message);
    }
  };

  const verificar = async (o: OfertaCatalogo) => {
    setError(null);
    try {
      await verificarOferta(o.id);
    } catch (e) {
      setError("No se pudo verificar: " + (e as Error).message);
    }
  };

  const materias = (o: OfertaCatalogo) => new Set(o.comisiones.map((c) => c.codigo)).size;

  return (
    <Dialog open={plan != null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Horarios de {plan?.nombre}</DialogTitle>
          <DialogDescription>
            Comisiones y horarios por cuatrimestre. Con ellos se arma la inscripción en el
            simulador, y los ven todos los que cursan este plan.
          </DialogDescription>
        </DialogHeader>

        {lista.length > 0 && (
          <ul className="divide-y rounded-lg ring-1 ring-border">
            {lista.map((o) => (
              <li key={o.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                <div>
                  <div className="font-medium">
                    {nombreCuatrimestre(o.cuatrimestre)}
                    {o.verificado === false && (
                      <span className="ml-2 inline-block rounded bg-amber-500/15 px-1.5 py-0.5 align-middle text-[11px] font-medium text-amber-700 dark:text-amber-400">
                        {esPropia(o) ? "Cargada por vos" : "Aportada"}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {materias(o)} materias · {o.comisiones.length} comisiones · cargada el{" "}
                    {fecha(o.publicadoEn)}
                  </div>
                </div>
                {!esAdmin && uid && !esPropia(o) && plan && (
                  <Button
                    variant="ghost"
                    size="sm"
                    title="Avisarle al admin que estos horarios tienen errores"
                    onClick={() =>
                      setReclamo({
                        tipo: "oferta",
                        objetivoId: o.id,
                        planId: plan.id,
                        titulo: `Horarios de ${plan.nombre} · ${nombreCuatrimestre(o.cuatrimestre)}`,
                      })
                    }
                  >
                    <Flag className="size-3.5" /> Reportar error
                  </Button>
                )}
                {esAdmin && (
                  <div className="flex">
                    {o.verificado === false && (
                      <Button variant="ghost" size="icon" title="Verificar" onClick={() => verificar(o)}>
                        <BadgeCheck className="size-4" />
                      </Button>
                    )}
                    <Button variant="ghost" size="icon" title="Borrar" onClick={() => borrar(o)}>
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}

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

        {!uid ? (
          <p className="text-sm text-muted-foreground">Iniciá sesión para cargar horarios.</p>
        ) : !tieneCarrera && !esAdmin ? (
          <p className="text-sm text-muted-foreground">
            Los horarios los carga quien cursa este plan: agregá la carrera desde Mis datos.
          </p>
        ) : hojas.length === 0 ? (
          <div className="space-y-2">
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" className="w-fit" onClick={() => fileRef.current?.click()}>
                <Upload className="size-4" /> Subir horarios
              </Button>
              <Button variant="ghost" className="w-fit" onClick={descargar}>
                <Download className="size-4" />
                {lista.length > 0 ? "Descargar los horarios en Excel" : "Descargar plantilla"}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              La planilla de horarios de tu facultad o la plantilla completa, en .xlsx. Se toman
              solo las materias de este plan, por código.
            </p>
          </div>
        ) : (
          <div className="space-y-4 rounded-lg bg-muted/40 p-4">
            {hojas.length > 1 && (
              <div className="space-y-1.5">
                <Label>Hoja</Label>
                <Select value={hoja} onValueChange={elegirHoja}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {hojas.map((h) => (
                      <SelectItem key={h.nombre} value={h.nombre}>
                        {h.nombre.trim()} · {h.enPlan} comisiones del plan
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="of-anio">Año</Label>
                <Input id="of-anio" value={anio} onChange={(e) => setAnio(e.target.value.trim())} />
              </div>
              <div className="space-y-1.5">
                <Label>Cuatrimestre</Label>
                <Select value={q} onValueChange={(v) => setQ(v as "1C" | "2C")}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1C">1er cuatrimestre</SelectItem>
                    <SelectItem value="2C">2do cuatrimestre</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            {sel && (
              <div className="space-y-1 text-sm">
                <p>
                  Se publican {new Set(delPlan(sel.r).map((c) => c.codigo)).size} materias y{" "}
                  {sel.enPlan} comisiones de este plan
                  {delPlan(sel.r).some((c) => c.franjas.length === 0) &&
                    ` (${delPlan(sel.r).filter((c) => c.franjas.length === 0).length} con horario a coordinar)`}
                  .{" "}
                  {sel.r.comisiones.length - sel.enPlan > 0 && (
                    <span className="text-muted-foreground">
                      Se descartan {sel.r.comisiones.length - sel.enPlan} comisiones de materias
                      que no son de este plan.
                    </span>
                  )}
                </p>
                {sel.r.problemas.length > 0 && (
                  <div>
                    <button
                      type="button"
                      className="text-destructive underline-offset-2 hover:underline"
                      onClick={() => setVerProblemas((v) => !v)}
                    >
                      {sel.r.problemas.length} filas con horario que no se pudo leer
                    </button>
                    {verProblemas && (
                      <ul className="mt-1 list-inside list-disc text-xs text-muted-foreground">
                        {sel.r.problemas.map((p, i) => (
                          <li key={i}>{p}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
                {existente &&
                  (puedePisar ? (
                    <p className="text-muted-foreground">
                      Ya hay horarios de {nombreCuatrimestre(cuatrimestre)}: se reemplazan.
                    </p>
                  ) : (
                    <p className="text-destructive">
                      Los horarios de {nombreCuatrimestre(cuatrimestre)} ya los cargó otra persona.
                      Si tienen errores, usá "Reportar error" en la lista de arriba.
                    </p>
                  ))}
              </div>
            )}
            <div className="flex gap-2">
              <Button onClick={publicar} disabled={ocupado || !sel || !/^20\d\d$/.test(anio) || !puedePisar}>
                {ocupado ? "Publicando…" : existente ? "Reemplazar horarios" : "Publicar horarios"}
              </Button>
              <Button variant="ghost" onClick={() => setHojas([])} disabled={ocupado}>
                Cancelar
              </Button>
            </div>
          </div>
        )}

        {error && <p className="text-sm text-destructive">{error}</p>}
        <ReclamoDialog objetivo={reclamo} onClose={() => setReclamo(null)} />
      </DialogContent>
    </Dialog>
  );
}
