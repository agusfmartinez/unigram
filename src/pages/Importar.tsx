import { useRef, useState } from "react";
import { Trash2, Download, Upload, Loader2, Plus, Cloud } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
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
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useAppStore, useHasData, type ResumenImportHistoria } from "@/store/useAppStore";
import { planACarrera } from "@/lib/plantillas";
import { universidadDe, useCatalogo } from "@/store/useCatalogo";
import { GoogleIcon } from "@/components/GoogleIcon";
import { EstadoIcono } from "@/components/cuenta/CuentaBoton";
import { entrar, hayFirebase, salir, useCuenta } from "@/store/useCuenta";
import type { PageId } from "@/components/layout/nav";
import { AgregarPlanDialog } from "@/components/plan/AgregarPlanDialog";
import { CargarHistoria } from "@/components/historia/CargarHistoria";

export function Importar({ onNavigate }: { onNavigate: (p: PageId) => void }) {
  const carreras = useAppStore((s) => s.carreras);
  const removeCarrera = useAppStore((s) => s.removeCarrera);
  const clearAll = useAppStore((s) => s.clearAll);
  const exportBackup = useAppStore((s) => s.exportBackup);
  const importBackup = useAppStore((s) => s.importBackup);
  const loadSeedPlan = useAppStore((s) => s.loadSeedPlan);
  const hasData = useHasData();

  // Diálogos (reemplazan window.alert / window.confirm).
  const [confirmData, setConfirmData] = useState<{
    msg: string;
    resolve: (v: boolean) => void;
    danger?: boolean;
    okLabel?: string;
    /** Palabra que hay que escribir para habilitar el botón (acciones irreversibles). */
    escribir?: string;
  } | null>(null);
  const [escrito, setEscrito] = useState("");
  const confirmar = (msg: string, opts?: { danger?: boolean; okLabel?: string; escribir?: string }) =>
    new Promise<boolean>((resolve) => {
      setEscrito("");
      setConfirmData({ msg, resolve, ...opts });
    });
  const cerrarConfirm = (v: boolean) => {
    confirmData?.resolve(v);
    setConfirmData(null);
  };
  const [aviso, setAviso] = useState<string | null>(null);
  const [resumen, setResumen] = useState<ResumenImportHistoria | null>(null);
  const [avisosHistoria, setAvisosHistoria] = useState<string[]>([]);
  // Agregar carrera: universidad → plan del catálogo (o importar XLS).
  const [agregando, setAgregando] = useState(false);
  const [nuevoPlan, setNuevoPlan] = useState(false);
  // true = se abrió desde "Mi universidad no está": arranca cargando una nueva.
  const [uniNueva, setUniNueva] = useState(false);
  const planesCatalogo = useCatalogo((s) => s.planes);
  const universidades = useCatalogo((s) => s.universidades);
  // Grupo de cada plan: su universidad del catálogo o, si no tiene, el nombre.
  const grupoDe = (p: (typeof planesCatalogo)[number]) =>
    universidadDe(p, universidades)?.id ?? `n:${p.universidad}`;
  const grupos = [
    ...new Map(
      planesCatalogo.map((p) => {
        const u = universidadDe(p, universidades);
        return [grupoDe(p), u ? (u.sigla ? `${u.nombre} (${u.sigla})` : u.nombre) : p.universidad];
      }),
    ),
  ].sort((a, b) => a[1].localeCompare(b[1]));
  const [uniElegida, setUniElegida] = useState("");
  // Sin universidad por defecto: la elige el usuario.
  const grupoSel = uniElegida;
  const planesDisponibles = planesCatalogo.filter(
    (p) => grupoDe(p) === grupoSel && !carreras.some((c) => c.id === p.id),
  );

  const elegirPlan = (value: string) => {
    if (value === "__nuevo__") {
      setNuevoPlan(true);
      return;
    }
    const plan = planesCatalogo.find((p) => p.id === value);
    if (plan) {
      loadSeedPlan(planACarrera(plan));
      setAgregando(false);
    }
  };
  const elegirUniversidad = (value: string) => {
    if (value === "__nuevo__") {
      setUniNueva(true);
      setNuevoPlan(true);
    } else setUniElegida(value);
  };

  const downloadBackup = () => {
    const blob = new Blob([exportBackup()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `unigram-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const backupRef = useRef<HTMLInputElement>(null);
  const handleBackupFile = async (file: File) => {
    const ok = importBackup(await file.text());
    if (ok) onNavigate("dashboard");
    else setAviso("El archivo de backup no es válido.");
  };

  const handleClear = async () => {
    const ok = await confirmar(
      usuario
        ? "¿Borrar TODOS los datos? Se borran en este dispositivo y en tu cuenta (todos tus dispositivos). Esta acción no se puede deshacer.\n\nSi solo querés limpiar este dispositivo, cerrá sesión antes."
        : "¿Borrar TODOS los datos guardados? Esta acción no se puede deshacer.",
      { danger: true, okLabel: "Borrar todo", escribir: "BORRAR" },
    );
    if (ok) {
      clearAll();
    }
  };

  // ─── Cuenta (sincronización con Firebase) ──────────────────────────────────
  const { usuario, estado: estadoSync, error: errorCuenta, listo: cuentaLista } = useCuenta();
  const [entrando, setEntrando] = useState(false);
  const iniciarSesion = async () => {
    setEntrando(true);
    try {
      await entrar();
    } finally {
      setEntrando(false);
    }
  };

  const mostrarSelector = carreras.length === 0 || agregando;

  return (
    <div className="space-y-6">
      {/* Cuenta + carrera, lado a lado */}
      <div className="grid items-stretch gap-4 lg:grid-cols-2">
      {hayFirebase && (
        <Card>
          <CardContent className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              <Cloud className="size-4" /> Cuenta y sincronización
            </div>
            {usuario ? (
              <>
                <div className="flex items-center gap-2 text-sm">
                  <EstadoIcono estado={estadoSync} className="size-4" />
                  <span>
                    Sincronizando con <strong>{usuario.email || usuario.nombre}</strong>
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">
                  Tus cambios se guardan solos en la nube y aparecen en todos tus dispositivos.
                </p>
                <Button variant="outline" className="w-fit" onClick={() => salir()}>
                  Cerrar sesión
                </Button>
              </>
            ) : (
              <>
                <p className="text-xs text-muted-foreground">
                  Iniciá sesión con Google para guardar tus datos en la nube y usarlos en cualquier
                  dispositivo. Sin sesión, todo queda solo en este navegador.
                </p>
                <Button className="w-fit" onClick={iniciarSesion} disabled={!cuentaLista || entrando}>
                  {entrando ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <GoogleIcon className="size-4" />
                  )}
                  Iniciar sesión con Google
                </Button>
              </>
            )}
            {errorCuenta && <p className="text-xs text-destructive">{errorCuenta}</p>}
          </CardContent>
        </Card>
      )}

      {/* Carrera en curso */}
      <Card>
        <CardContent className="space-y-3">
          <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Carrera en curso
          </div>

          {carreras.map((c) => (
            <div
              key={c.id}
              className="flex items-center justify-between rounded-lg border bg-muted/30 px-3 py-2"
            >
              <div>
                <div className="text-sm font-medium">{c.nombre}</div>
                <div className="text-xs text-muted-foreground">
                  {c.codigo && <>({c.codigo}) · </>}
                  {c.materias.filter((m) => m.esPrincipal).length} materias
                  {(() => {
                    const cred = c.materias.filter((m) => !m.esPrincipal).length;
                    return cred > 0 ? ` · ${cred} créditos/electivas` : "";
                  })()}
                </div>
              </div>
              <Button variant="ghost" size="icon-sm" onClick={() => removeCarrera(c.id)}>
                <Trash2 className="size-4 text-destructive" />
              </Button>
            </div>
          ))}

          {mostrarSelector ? (
            <div className="space-y-2">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Universidad</Label>
                  <Select value={grupoSel} onValueChange={elegirUniversidad}>
                    <SelectTrigger className="w-full">
                      <SelectValue
                        placeholder="Elegí tu universidad…"
                      />
                    </SelectTrigger>
                    <SelectContent>
                      {grupos.map(([id, label]) => (
                        <SelectItem key={id} value={id}>
                          {label}
                        </SelectItem>
                      ))}
                      <SelectItem value="__nuevo__">Mi universidad no está: agregarla…</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Carrera</Label>
                  <Select
                    value=""
                    onValueChange={elegirPlan}
                    disabled={grupos.length > 0 && !grupoSel}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Elegí tu carrera…" />
                    </SelectTrigger>
                    <SelectContent>
                      {planesDisponibles.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.nombre} · {p.version}
                          {p.facultad ? ` — ${p.facultad}` : ""}
                        </SelectItem>
                      ))}
                      <SelectItem value="__nuevo__">Mi carrera o plan no está: agregarlo…</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              {carreras.length > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setAgregando(false)}
                >
                  Cancelar
                </Button>
              )}
            </div>
          ) : (
            <Button variant="outline" size="sm" onClick={() => setAgregando(true)}>
              <Plus className="size-4" /> Agregar carrera
            </Button>
          )}

        </CardContent>
      </Card>
      </div>

      {/* Importar la historia académica */}
      <section className="space-y-4 pt-2">
        <div>
          <h2 className="text-base font-semibold tracking-tight">Historia académica</h2>
          <p className="text-sm text-muted-foreground">
            Cargá tus materias aprobadas y en curso. Volvé a importarla cuando tengas notas nuevas: el
            plan no se toca.
          </p>
        </div>
        <CargarHistoria
          onListo={(r, avisos) => {
            setResumen(r);
            setAvisosHistoria(avisos);
          }}
          onError={setAviso}
        />
      </section>

      {/* Respaldo */}
      <section className="space-y-4 pt-2">
        <div>
          <h2 className="text-base font-semibold tracking-tight">Respaldo</h2>
          <p className="text-sm text-muted-foreground">Descargá o restaurá un archivo con todos tus datos.</p>
        </div>
      {/* 6) Backup + borrar */}
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="outline" onClick={downloadBackup} disabled={!hasData}>
          <Download className="size-4" /> Exportar backup (JSON)
        </Button>
        <Button variant="outline" onClick={() => backupRef.current?.click()}>
          <Upload className="size-4" /> Importar backup
        </Button>
        <input
          ref={backupRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.[0]) handleBackupFile(e.target.files[0]);
            e.target.value = "";
          }}
        />
        {hasData && (
          <Button variant="destructive" onClick={handleClear}>
            <Trash2 className="size-4" /> Borrar todos los datos
          </Button>
        )}
      </div>
      </section>

      {/* Diálogo de confirmación */}
      <AgregarPlanDialog
        open={nuevoPlan}
        onClose={() => {
          setNuevoPlan(false);
          setUniNueva(false);
        }}
        universidadInicial={uniNueva ? "__nueva__" : grupoSel}
        onListo={(msg) => {
          setAviso(msg);
          setAgregando(false);
        }}
      />

      <Dialog open={confirmData != null} onOpenChange={(o) => !o && cerrarConfirm(false)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Confirmar</DialogTitle>
            <DialogDescription className="whitespace-pre-line pt-1">
              {confirmData?.msg}
            </DialogDescription>
          </DialogHeader>
          {confirmData?.escribir && (
            <div className="space-y-1.5">
              <Label htmlFor="confirmar-escribir">
                Escribí <strong>{confirmData.escribir}</strong> para confirmar
              </Label>
              <Input
                id="confirmar-escribir"
                autoFocus
                autoComplete="off"
                value={escrito}
                onChange={(e) => setEscrito(e.target.value)}
              />
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => cerrarConfirm(false)}>
              Cancelar
            </Button>
            <Button
              variant={confirmData?.danger ? "destructive" : "default"}
              disabled={!!confirmData?.escribir && escrito.trim().toUpperCase() !== confirmData.escribir}
              onClick={() => cerrarConfirm(true)}
            >
              {confirmData?.okLabel ?? "Aceptar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Resumen de la importación de historia */}
      <Dialog open={resumen != null} onOpenChange={(o) => !o && setResumen(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Historia académica importada</DialogTitle>
            <DialogDescription>
              {resumen && totalCambios(resumen) === 0
                ? "No hubo cambios: tus materias ya estaban al día."
                : "Estos son los cambios en tus materias:"}
            </DialogDescription>
          </DialogHeader>
          {resumen && totalCambios(resumen) > 0 && (
            <div className="max-h-[60vh] space-y-4 overflow-y-auto text-sm">
              <GrupoResumen
                titulo="Nuevas aprobadas"
                color="text-aprobado"
                items={resumen.aprobadas.map((a) => ({
                  nombre: a.nombre,
                  extra: a.nota != null ? String(a.nota) : undefined,
                }))}
              />
              <GrupoResumen
                titulo="Nuevas equivalencias"
                color="text-warning"
                items={resumen.equivalencias.map((nombre) => ({ nombre }))}
              />
              <GrupoResumen
                titulo="Nuevas en curso"
                color="text-en-curso"
                items={resumen.nuevasEnCurso.map((nombre) => ({ nombre }))}
              />
              <GrupoResumen
                titulo="Dejaron de estar en curso"
                color="text-muted-foreground"
                items={resumen.dejaronCurso.map((nombre) => ({ nombre }))}
              />
            </div>
          )}
          {avisosHistoria.length > 0 && (
            <ul className="list-inside list-disc text-xs text-amber-700 dark:text-amber-400">
              {avisosHistoria.slice(0, 8).map((a) => (
                <li key={a}>{a}</li>
              ))}
              {avisosHistoria.length > 8 && <li>y {avisosHistoria.length - 8} avisos más.</li>}
            </ul>
          )}
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setResumen(null);
                onNavigate("dashboard");
              }}
            >
              Ir al dashboard
            </Button>
            <Button onClick={() => setResumen(null)}>Listo</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Diálogo de aviso */}
      <Dialog open={aviso != null} onOpenChange={(o) => !o && setAviso(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="sr-only">Aviso</DialogTitle>
            <DialogDescription className="whitespace-pre-line pt-1 text-foreground">
              {aviso}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button onClick={() => setAviso(null)}>Entendido</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

const totalCambios = (r: ResumenImportHistoria) =>
  r.aprobadas.length + r.equivalencias.length + r.nuevasEnCurso.length + r.dejaronCurso.length;

function GrupoResumen({
  titulo,
  color,
  items,
}: {
  titulo: string;
  color: string;
  items: { nombre: string; extra?: string }[];
}) {
  if (items.length === 0) return null;
  return (
    <div>
      <div className={cn("mb-1.5 text-xs font-semibold uppercase tracking-wider", color)}>
        {titulo} · {items.length}
      </div>
      <ul className="divide-y rounded-lg border">
        {items.map((it) => (
          <li key={it.nombre} className="flex items-center justify-between gap-3 px-3 py-2">
            <span className="min-w-0 truncate">{it.nombre}</span>
            {it.extra && (
              <span className={cn("shrink-0 font-mono font-semibold tabular-nums", color)}>
                {it.extra}
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
