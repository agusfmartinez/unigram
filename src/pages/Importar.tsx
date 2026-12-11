import { useEffect, useRef, useState } from "react";
import {
  FileText,
  BarChart3,
  CalendarDays,
  Trash2,
  Download,
  Upload,
  CheckCircle2,
  Loader2,
  Plus,
  Cloud,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
import { parsePlanEstudios } from "@/lib/parsers/parsePlanEstudios";
import { parseHistoriaAcademica } from "@/lib/parsers/parseHistoriaAcademica";
import { parseOferta } from "@/lib/parsers/parseOferta";
import { useAppStore, useHasData, type ResumenImportHistoria } from "@/store/useAppStore";
import { planACarrera } from "@/lib/plantillas";
import { universidadDe, useCatalogo } from "@/store/useCatalogo";
import { GoogleIcon } from "@/components/GoogleIcon";
import { EstadoIcono } from "@/components/cuenta/CuentaBoton";
import { entrar, hayFirebase, salir, useCuenta } from "@/store/useCuenta";
import type { PageId } from "@/components/layout/nav";

type Tipo = "plan" | "historia" | "oferta";

export function Importar({ onNavigate }: { onNavigate: (p: PageId) => void }) {
  const importPlan = useAppStore((s) => s.importPlan);
  const importHistoria = useAppStore((s) => s.importHistoria);
  const importOferta = useAppStore((s) => s.importOferta);
  const carreras = useAppStore((s) => s.carreras);
  const removeCarrera = useAppStore((s) => s.removeCarrera);
  const clearAll = useAppStore((s) => s.clearAll);
  const exportBackup = useAppStore((s) => s.exportBackup);
  const importBackup = useAppStore((s) => s.importBackup);
  const loadSeedPlan = useAppStore((s) => s.loadSeedPlan);
  const alumno = useAppStore((s) => s.alumno);
  const setAlumno = useAppStore((s) => s.setAlumno);
  const hasData = useHasData();

  const [nombre, setNombre] = useState("");
  const [legajo, setLegajo] = useState("");
  useEffect(() => {
    setNombre(alumno?.nombre ?? "");
    setLegajo(alumno?.legajo ?? "");
  }, [alumno]);

  const saveAlumno = () => {
    setAlumno(nombre.trim() ? { nombre: nombre.trim(), legajo: legajo.trim() } : null);
  };

  // Diálogos (reemplazan window.alert / window.confirm).
  const [confirmData, setConfirmData] = useState<{
    msg: string;
    resolve: (v: boolean) => void;
    danger?: boolean;
    okLabel?: string;
  } | null>(null);
  const confirmar = (msg: string, opts?: { danger?: boolean; okLabel?: string }) =>
    new Promise<boolean>((resolve) => setConfirmData({ msg, resolve, ...opts }));
  const cerrarConfirm = (v: boolean) => {
    confirmData?.resolve(v);
    setConfirmData(null);
  };
  const [aviso, setAviso] = useState<string | null>(null);
  const [resumen, setResumen] = useState<ResumenImportHistoria | null>(null);

  // Agregar carrera: universidad → plan del catálogo (o importar XLS).
  const [agregando, setAgregando] = useState(false);
  const [showPlanImport, setShowPlanImport] = useState(false);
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
  // Con una sola universidad queda elegida de entrada (igual se ve el selector).
  const grupoSel = uniElegida || (grupos.length === 1 ? grupos[0][0] : "");
  const planesDisponibles = planesCatalogo.filter(
    (p) => grupoDe(p) === grupoSel && !carreras.some((c) => c.id === p.id),
  );

  const elegirPlan = (value: string) => {
    if (value === "__xls__") {
      setShowPlanImport(true);
      setAgregando(false);
      return;
    }
    const plan = planesCatalogo.find((p) => p.id === value);
    if (plan) {
      loadSeedPlan(planACarrera(plan));
      setAgregando(false);
      setShowPlanImport(false);
    }
  };

  const [loading, setLoading] = useState<Record<Tipo, boolean>>({
    plan: false,
    historia: false,
    oferta: false,
  });
  const [done, setDone] = useState<Record<Tipo, boolean>>({
    plan: false,
    historia: false,
    oferta: false,
  });

  const handleFile = async (file: File, tipo: Tipo) => {
    setLoading((p) => ({ ...p, [tipo]: true }));
    try {
      if (tipo === "plan") {
        const result = await parsePlanEstudios(file);
        const pareceHistoria = result.carrera.materias.every((m) => m.anio == null);
        if (result.carrera.materias.length > 0 && pareceHistoria) {
          const seguir = await confirmar(
            "Este archivo no parece un Plan de estudios (ninguna materia tiene año/módulo). " +
              "¿Seguro que no es la Historia académica?",
            { okLabel: "Importar igual" },
          );
          if (!seguir) return;
        }
        let res = importPlan(result);
        if (res.status === "conflict") {
          const ok = await confirmar(
            `La carrera "${res.nombre}" ya está importada. ¿Reemplazar sus datos?`,
            { danger: true, okLabel: "Reemplazar" },
          );
          if (!ok) return;
          res = importPlan(result, true);
        }
        setShowPlanImport(false);
        setAgregando(false);
        onNavigate("dashboard");
      } else if (tipo === "historia") {
        const { entradas, alumno } = await parseHistoriaAcademica(file);
        setResumen(importHistoria(entradas, alumno));
      } else {
        importOferta(await parseOferta(file));
      }
      setDone((p) => ({ ...p, [tipo]: true }));
    } catch (err) {
      setAviso("Error al leer el archivo: " + (err as Error).message);
    } finally {
      setLoading((p) => ({ ...p, [tipo]: false }));
    }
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
      { danger: true, okLabel: "Borrar todo" },
    );
    if (ok) {
      clearAll();
      setDone({ plan: false, historia: false, oferta: false });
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

  const planImportDropzone = (
    <DropZone
      tipo="plan"
      label="Plan de estudios"
      desc="Reportes → Plan de estudios → XLS"
      icon={FileText}
      loading={loading.plan}
      done={done.plan}
      onFile={handleFile}
    />
  );

  const mostrarSelector = carreras.length === 0 || agregando;

  return (
    <div className="space-y-6">
      {/* Perfil: datos del alumno + cuenta */}
      <div className="grid items-start gap-4 lg:grid-cols-2">
      {/* 1) Datos del alumno (el XLS de historia no los trae) */}
      <Card>
        <CardContent className="space-y-3">
          <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Datos del alumno
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex-1 space-y-1.5" style={{ minWidth: 200 }}>
              <Label>Nombre</Label>
              <Input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Nombre y apellido" />
            </div>
            <div className="w-40 space-y-1.5">
              <Label>Legajo</Label>
              <Input value={legajo} onChange={(e) => setLegajo(e.target.value)} placeholder="Legajo" />
            </div>
            <Button variant="outline" onClick={saveAlumno}>
              Guardar
            </Button>
          </div>
        </CardContent>
      </Card>
      {/* 5) Cuenta y sincronización */}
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
                <Button variant="outline" onClick={() => salir()}>
                  Cerrar sesión
                </Button>
              </>
            ) : (
              <>
                <p className="text-xs text-muted-foreground">
                  Iniciá sesión con Google para guardar tus datos en la nube y usarlos en cualquier
                  dispositivo. Sin sesión, todo queda solo en este navegador.
                </p>
                <Button onClick={iniciarSesion} disabled={!cuentaLista || entrando}>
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
      </div>

      {/* 2) Carrera en curso */}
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
                  <Select value={grupoSel} onValueChange={setUniElegida} disabled={grupos.length === 0}>
                    <SelectTrigger className="w-full">
                      <SelectValue
                        placeholder={grupos.length === 0 ? "No hay universidades cargadas" : "Elegí tu universidad…"}
                      />
                    </SelectTrigger>
                    <SelectContent>
                      {grupos.map(([id, label]) => (
                        <SelectItem key={id} value={id}>
                          {label}
                        </SelectItem>
                      ))}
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
                      <SelectItem value="__xls__">Mi carrera no está: importar plan (XLS)…</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              {carreras.length > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setAgregando(false);
                    setShowPlanImport(false);
                  }}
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

      {/* Importar desde el SIU */}
      <section className="space-y-4 pt-2">
        <div>
          <h2 className="text-base font-semibold tracking-tight">Importar datos</h2>
          <p className="text-sm text-muted-foreground">Cargá los XLS exportados del SIU Guaraní. Volvé a importar la historia cuando tengas notas nuevas: el plan no se toca.</p>
        </div>
      {/* 3) Importadores */}
      <div className="grid gap-4 md:grid-cols-2">
        {showPlanImport && <div className="pt-1">{planImportDropzone}</div>}
        <DropZone
          tipo="historia"
          label="Historia académica"
          desc="Reportes → Historia académica → XLS"
          icon={BarChart3}
          loading={loading.historia}
          done={done.historia}
          onFile={handleFile}
        />
        {import.meta.env.DEV && (
          <DropZone
            tipo="oferta"
            label="Oferta de materias"
            desc="XLS con la oferta del cuatrimestre"
            icon={CalendarDays}
            loading={loading.oferta}
            done={done.oferta}
            onFile={handleFile}
          />
        )}
      </div>
      {/* 4) Cómo exportar del SIU */}
      <div className="rounded-xl bg-card px-4 py-3 text-sm ring-1 ring-border">
        <strong className="font-semibold">¿Cómo exportar desde SIU Guaraní?</strong>
        <ol className="mt-1 list-inside list-decimal text-muted-foreground">
          <li>Ingresá a tu SIU Guaraní → Reportes / Mis datos académicos</li>
          <li>Plan de estudios → Exportar a Excel (XLS)</li>
          <li>Historia académica → Exportar a Excel (XLS)</li>
          <li>(Opcional) Pedí a tu facultad el XLS de oferta del cuatrimestre</li>
        </ol>
      </div>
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
      <Dialog open={confirmData != null} onOpenChange={(o) => !o && cerrarConfirm(false)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Confirmar</DialogTitle>
            <DialogDescription className="whitespace-pre-line pt-1">
              {confirmData?.msg}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => cerrarConfirm(false)}>
              Cancelar
            </Button>
            <Button
              variant={confirmData?.danger ? "destructive" : "default"}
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

interface DropZoneProps {
  tipo: Tipo;
  label: string;
  desc: string;
  icon: typeof FileText;
  loading: boolean;
  done: boolean;
  onFile: (file: File, tipo: Tipo) => void;
}

function DropZone({ tipo, label, desc, icon: Icon, loading, done, onFile }: DropZoneProps) {
  const ref = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);

  return (
    <div
      onClick={() => ref.current?.click()}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        const f = e.dataTransfer.files[0];
        if (f) onFile(f, tipo);
      }}
      className={cn(
        "cursor-pointer rounded-xl border-2 border-dashed p-8 text-center transition-colors",
        done
          ? "border-aprobado/40 bg-aprobado/5"
          : dragOver
            ? "border-primary bg-primary/5"
            : "border-border hover:border-primary hover:bg-primary/5",
      )}
    >
      <div className="mb-3 flex justify-center">
        {done ? (
          <CheckCircle2 className="size-9 text-aprobado" />
        ) : loading ? (
          <Loader2 className="size-9 animate-spin text-primary" />
        ) : (
          <Icon className="size-9 text-muted-foreground" />
        )}
      </div>
      <div className="text-sm font-semibold">{done ? `${label} cargado` : label}</div>
      <div className="mt-1 text-xs text-muted-foreground">
        {done ? "Procesado · Clic para reemplazar" : desc}
      </div>
      {!done && !loading && (
        <Badge variant="secondary" className="mt-3">
          Seleccionar archivo
        </Badge>
      )}
      <input
        ref={ref}
        type="file"
        accept=".xls,.xlsx"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.[0]) onFile(e.target.files[0], tipo);
          e.target.value = "";
        }}
      />
    </div>
  );
}
