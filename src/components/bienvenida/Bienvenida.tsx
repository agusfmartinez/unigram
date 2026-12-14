import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ChevronRight, Loader2, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { GoogleIcon } from "@/components/GoogleIcon";
import { AgregarPlanDialog } from "@/components/plan/AgregarPlanDialog";
import { CargarHistoria } from "@/components/historia/CargarHistoria";
import { planACarrera } from "@/lib/plantillas";
import { estaAprobada } from "@/lib/estado";
import { useAppStore, type ResumenImportHistoria } from "@/store/useAppStore";
import { universidadDe, useCatalogo } from "@/store/useCatalogo";
import { entrar, hayFirebase, useCuenta } from "@/store/useCuenta";
import type { PlanCatalogo } from "@/types";

type Paso = "cuenta" | "carrera" | "historia";

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/**
 * Asistente de la primera vez: cuenta (Google o sin sesión) → universidad y
 * plan de estudios → historia académica (opcional). Si al entrar con Google la
 * cuenta ya tiene carreras, termina ahí.
 */
export function Bienvenida({ onFin }: { onFin: () => void }) {
  const usuario = useCuenta((s) => s.usuario);
  const estadoSync = useCuenta((s) => s.estado);
  const errorCuenta = useCuenta((s) => s.error);
  const cuentaLista = useCuenta((s) => s.listo);
  const carreras = useAppStore((s) => s.carreras);
  const [paso, setPaso] = useState<Paso>(hayFirebase && !usuario ? "cuenta" : "carrera");
  const [entrando, setEntrando] = useState(false);

  // Después de entrar con Google: si la cuenta ya tenía datos, listo; si no, a
  // elegir la carrera.
  useEffect(() => {
    if (paso !== "cuenta" || !usuario || estadoSync === "cargando") return;
    if (carreras.length > 0) onFin();
    else setPaso("carrera");
  }, [paso, usuario, estadoSync, carreras.length, onFin]);

  const iniciarSesion = async () => {
    setEntrando(true);
    try {
      await entrar();
    } finally {
      setEntrando(false);
    }
  };

  const numero = { cuenta: 1, carrera: 2, historia: 3 }[paso] - (hayFirebase ? 0 : 1);
  const total = hayFirebase ? 3 : 2;

  return (
    <div className="flex min-h-dvh items-start justify-center bg-background px-4 py-10 sm:items-center">
      <div className="w-full max-w-2xl space-y-8">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex size-9 items-center justify-center rounded-lg bg-primary text-xs font-bold text-primary-foreground">
              Uni
            </div>
            <div className="text-lg font-bold tracking-tight">Unigram</div>
          </div>
          <div className="flex items-center gap-1.5" aria-label={`Paso ${numero} de ${total}`}>
            {Array.from({ length: total }, (_, i) => (
              <span
                key={i}
                className={cn(
                  "h-1.5 rounded-full transition-all",
                  i + 1 === numero ? "w-6 bg-primary" : i + 1 < numero ? "w-3 bg-primary/50" : "w-3 bg-muted",
                )}
              />
            ))}
          </div>
        </div>

        {paso === "cuenta" && (
          <section className="space-y-6">
            <div className="space-y-2">
              <h1 className="text-2xl font-bold tracking-tight text-balance sm:text-3xl">
                Tu carrera, materia por materia
              </h1>
              <p className="max-w-prose text-pretty text-muted-foreground">
                Seguí lo que aprobaste, lo que podés cursar y cuánto te falta. Con tu cuenta de Google
                tus datos se guardan en la nube y los ves en cualquier dispositivo.
              </p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Button size="lg" onClick={iniciarSesion} disabled={!cuentaLista || entrando || !!usuario}>
                {entrando || (usuario && estadoSync === "cargando") ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <GoogleIcon className="size-4" />
                )}
                {usuario ? "Buscando tus datos…" : "Entrar con Google"}
              </Button>
              <Button size="lg" variant="outline" onClick={() => setPaso("carrera")} disabled={!!usuario}>
                Seguir sin sesión
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Sin sesión, todo queda solo en este navegador. Podés entrar con Google más tarde desde
              Mis datos.
            </p>
            {errorCuenta && <p className="text-sm text-destructive">{errorCuenta}</p>}
          </section>
        )}

        {paso === "carrera" && (
          <PasoCarrera
            onAtras={hayFirebase && !usuario ? () => setPaso("cuenta") : undefined}
            onListo={() => setPaso("historia")}
          />
        )}

        {paso === "historia" && <PasoHistoria onFin={onFin} />}
      </div>
    </div>
  );
}

// ─── Paso 2: universidad y plan ──────────────────────────────────────────────

interface GrupoUni {
  id: string;
  nombre: string;
  sigla: string;
  planes: PlanCatalogo[];
}

function PasoCarrera({ onAtras, onListo }: { onAtras?: () => void; onListo: () => void }) {
  const planes = useCatalogo((s) => s.planes);
  const universidades = useCatalogo((s) => s.universidades);
  const estadoCatalogo = useCatalogo((s) => s.estado);
  const loadSeedPlan = useAppStore((s) => s.loadSeedPlan);
  const [busqueda, setBusqueda] = useState("");
  const [uniId, setUniId] = useState<string | null>(null);
  const [agregar, setAgregar] = useState<string | null>(null); // universidadInicial del diálogo

  // Universidades con sus planes (las que no tienen planes no sirven acá).
  const grupos = useMemo<GrupoUni[]>(() => {
    const m = new Map<string, GrupoUni>();
    for (const p of planes) {
      const u = universidadDe(p, universidades);
      const id = u?.id ?? `n:${p.universidad}`;
      const g = m.get(id) ?? { id, nombre: u?.nombre ?? p.universidad, sigla: u?.sigla ?? "", planes: [] };
      g.planes.push(p);
      m.set(id, g);
    }
    return [...m.values()].sort((a, b) => a.nombre.localeCompare(b.nombre));
  }, [planes, universidades]);

  const q = norm(busqueda.trim());
  const visibles = q
    ? grupos.filter((g) => norm(g.nombre).includes(q) || norm(g.sigla).includes(q))
    : grupos;
  const uni = grupos.find((g) => g.id === uniId);

  const elegirPlan = (p: PlanCatalogo) => {
    loadSeedPlan(planACarrera(p));
    onListo();
  };

  return (
    <section className="space-y-6">
      <div className="space-y-2">
        {(uni || onAtras) && (
          <button
            type="button"
            onClick={() => (uni ? setUniId(null) : onAtras?.())}
            className="-ml-1 inline-flex items-center gap-1 rounded px-1 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" /> {uni ? "Otra universidad" : "Atrás"}
          </button>
        )}
        <h1 className="text-2xl font-bold tracking-tight text-balance">
          {uni ? "¿Qué carrera cursás?" : "¿En qué universidad estudiás?"}
        </h1>
        {uni && (
          <p className="text-muted-foreground">
            {uni.nombre}
            {uni.sigla && ` · ${uni.sigla}`}
          </p>
        )}
      </div>

      {!uni ? (
        <div className="space-y-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              autoFocus
              className="h-11 pl-9"
              placeholder="Buscá por nombre o sigla"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
            />
          </div>
          {estadoCatalogo === "cargando" && grupos.length === 0 ? (
            <p className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" /> Cargando universidades…
            </p>
          ) : (
            <ul className="max-h-[45vh] divide-y overflow-y-auto rounded-xl ring-1 ring-border">
              {visibles.map((g) => (
                <li key={g.id}>
                  <Opcion
                    onClick={() => {
                      setUniId(g.id);
                      setBusqueda("");
                    }}
                    titulo={g.nombre}
                    detalle={[g.sigla, `${g.planes.length} ${g.planes.length === 1 ? "plan" : "planes"}`]
                      .filter(Boolean)
                      .join(" · ")}
                  />
                </li>
              ))}
              {visibles.length === 0 && (
                <li className="px-4 py-3 text-sm text-muted-foreground">
                  No encontramos “{busqueda.trim()}”.
                </li>
              )}
            </ul>
          )}
          <Button variant="ghost" onClick={() => setAgregar("__nueva__")}>
            <Plus className="size-4" /> Mi universidad no está
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          <ul className="max-h-[50vh] divide-y overflow-y-auto rounded-xl ring-1 ring-border">
            {[...uni.planes]
              .sort((a, b) => a.nombre.localeCompare(b.nombre) || b.version.localeCompare(a.version))
              .map((p) => (
                <li key={p.id}>
                  <Opcion
                    onClick={() => elegirPlan(p)}
                    titulo={p.nombre}
                    detalle={[
                      p.version && `Plan ${p.version}`,
                      p.facultad,
                      `${p.materias.filter((m) => m.esPrincipal).length} materias`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  />
                </li>
              ))}
          </ul>
          <Button variant="ghost" onClick={() => setAgregar(uni.id)}>
            <Plus className="size-4" /> Mi carrera o plan no está
          </Button>
        </div>
      )}

      <AgregarPlanDialog
        open={agregar != null}
        onClose={() => setAgregar(null)}
        universidadInicial={agregar ?? undefined}
        onListo={() => {
          setAgregar(null);
          if (useAppStore.getState().carreras.length > 0) onListo();
        }}
      />
    </section>
  );
}

function Opcion({ titulo, detalle, onClick }: { titulo: string; detalle: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none"
    >
      <span className="min-w-0">
        <span className="block truncate font-medium">{titulo}</span>
        {detalle && <span className="block truncate text-xs text-muted-foreground">{detalle}</span>}
      </span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
    </button>
  );
}

// ─── Paso 3: historia académica ──────────────────────────────────────────────

function PasoHistoria({ onFin }: { onFin: () => void }) {
  const carrera = useAppStore((s) => s.carreras.find((c) => c.id === s.carreraActivaId));
  const [resumen, setResumen] = useState<ResumenImportHistoria | null>(null);
  const [error, setError] = useState<string | null>(null);
  const aprobadas = carrera?.materias.filter((m) => m.esPrincipal && estaAprobada(m.estado)).length ?? 0;
  const enCurso = carrera?.materias.filter((m) => m.esPrincipal && m.estado === "en_curso").length ?? 0;

  return (
    <section className="space-y-6">
      <div className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight text-balance">¿Cargamos tu historia académica?</h1>
        <p className="max-w-prose text-pretty text-muted-foreground">
          Con tus materias aprobadas y en curso, Unigram te muestra cuánto avanzaste y qué podés
          cursar. Podés hacerlo ahora o más tarde desde Mis datos.
        </p>
      </div>

      <CargarHistoria
        onListo={(r) => {
          setResumen(r);
          setError(null);
        }}
        onError={setError}
      />

      {resumen && (
        <p className="text-sm">
          Listo: <strong className="text-aprobado">{aprobadas} aprobadas</strong> y{" "}
          <strong className="text-en-curso">{enCurso} en curso</strong>
          {carrera && <> en {carrera.nombre}</>}.
        </p>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}

      <div className="flex flex-wrap justify-end gap-3">
        {!resumen && (
          <Button variant="ghost" size="lg" onClick={onFin}>
            Ahora no
          </Button>
        )}
        <Button size="lg" onClick={onFin} disabled={!resumen}>
          Entrar a Unigram
        </Button>
      </div>
    </section>
  );
}
