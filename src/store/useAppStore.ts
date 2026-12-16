import { create } from "zustand";
import { persist } from "zustand/middleware";
import type {
  Alumno,
  Carrera,
  Cursada,
  EntradaHistoria,
  EscenarioSim,
  Materia,
  PlanParseResult,
} from "@/types";
import { canonCorrelativas, planCatalogo, plantilla } from "@/lib/plantillas";
import { categoriaAcaDe } from "@/lib/creditos";
import { estaAprobada } from "@/lib/estado";

// ─── Helpers ─────────────────────────────────────────────────────────────────

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 60);
}

export function carreraId(nombre: string, version: string): string {
  return slugify(`${nombre}-${version}`) || slugify(nombre) || "carrera";
}

/** Ordena fechas DD/MM/YYYY -> clave comparable YYYYMMDD. */
function fechaKey(f: string): string {
  return f.split("/").reverse().join("");
}

const esEquiv = (h: EntradaHistoria) =>
  /equivalencia/i.test(h.tipo) || /equivalencia/i.test(h.resultado);
// Las ACA sin nota numérica vienen con nota "C" / "C (Aprobado)" o con el
// resultado vacío: también cuentan como aprobadas. ("Desaprobado" no matchea:
// el regex exige que empiece con "aprob" / "promoc").
const esAprobado = (h: EntradaHistoria) =>
  /^(aprobad|promocion)/i.test(h.resultado.trim()) ||
  /^(c\b|aprobad|promocion)/i.test(h.nota.trim());
const esEnCurso = (h: EntradaHistoria) =>
  /en curso/i.test(h.tipo) || /en curso/i.test(h.resultado);
// Solo la plantilla de historia de Unigram marca regularizadas (el SIU no).
const esRegularizada = (h: EntradaHistoria) => h.resultado === "Regularizada";

const masReciente = (a: EntradaHistoria, b: EntradaHistoria) =>
  fechaKey(b.fecha).localeCompare(fechaKey(a.fecha));

/**
 * Descarta datos de cursada de materias que ya no están en curso ni
 * regularizadas (estas guardan ahí los llamados a final).
 */
function prunearCursadas(
  materias: Materia[],
  cursadas: Record<string, Cursada>,
): Record<string, Cursada> {
  const enCurso = new Set(
    materias.filter((m) => m.estado === "en_curso" || m.estado === "regularizada").map((m) => m.id),
  );
  const out: Record<string, Cursada> = {};
  for (const [id, c] of Object.entries(cursadas)) {
    if (enCurso.has(id)) out[id] = c;
  }
  return out;
}

/**
 * Cruza la historia académica sobre las materias de un plan. Solo produce los
 * 4 estados: aprobado, equivalencia, en_curso, pendiente. Prioridad:
 * aprobado-con-nota → equivalencia → aprobado-sin-nota → en curso.
 */
function mergeEstados(materias: Materia[], historia: EntradaHistoria[]): Materia[] {
  return materias.map((m) => {
    if (!m.codigo) return m;
    const entries = historia.filter((h) => h.codigo === m.codigo);

    // La nota manda: si hay una entrada con nota numérica, la materia está
    // aprobada con esa nota (aunque el tipo diga "Equivalencia").
    const conNota = entries.filter((h) => h.notaNum != null).sort(masReciente);
    if (conNota[0])
      return { ...m, estado: "aprobado", nota: conNota[0].notaNum, fecha: conNota[0].fecha || m.fecha };

    const equiv = entries.filter(esEquiv).sort(masReciente);
    if (equiv[0])
      return { ...m, estado: "equivalencia", nota: null, fecha: equiv[0].fecha || m.fecha };

    const aprob = entries.filter(esAprobado).sort(masReciente);
    if (aprob[0])
      return { ...m, estado: "aprobado", nota: aprob[0].notaNum ?? m.nota, fecha: aprob[0].fecha || m.fecha };

    if (entries.some(esRegularizada)) return { ...m, estado: "regularizada" };
    if (entries.some(esEnCurso)) return { ...m, estado: "en_curso" };

    // El import no marca esta materia como cursada/aprobada. La historia nueva
    // manda: si venía "en curso", vuelve a pendiente. Su cursada (aparte) se
    // limpia con prunearCursadas. Aprobadas y equivalencias previas no se tocan.
    if (m.estado === "en_curso") return { ...m, estado: "pendiente" };
    return m;
  });
}

const CURSADA_KEYS = [
  "comision", "dias", "turno", "aula", "profesores",
  "parcial1", "parcial2", "fechaParcial1", "fechaParcial2", "fechaExamen",
] as const;

/**
 * Normaliza una carrera al modelo con `cursadas` aparte. Migra el modelo viejo
 * (campos de cursada dentro de cada materia) moviéndolos a `carrera.cursadas`
 * por id de materia, y los quita de la materia. Idempotente.
 */
function migrarCarrera(c: Carrera): Carrera {
  if (c.cursadas && typeof c.cursadas === "object") return c;
  const cursadas: Record<string, Cursada> = {};
  const materias = (c.materias ?? []).map((m) => {
    const mm = m as Materia & Record<string, unknown>;
    const cur: Cursada = {};
    let hasAny = false;
    for (const k of CURSADA_KEYS) {
      if (mm[k] !== undefined) {
        (cur as Record<string, unknown>)[k] = mm[k];
        delete mm[k];
        hasAny = true;
      }
    }
    if (hasAny && m.estado === "en_curso") cursadas[m.id] = cur;
    return mm as Materia;
  });
  return { ...c, materias, cursadas };
}

/**
 * Rellena `nombreAnterior` en las materias de una carrera desde la plantilla
 * del catálogo (por id de carrera + código de materia). Solo completa las que
 * están vacías: nunca pisa un valor cargado por el usuario. Idempotente.
 */
function aplicarNombresAnteriores(c: Carrera): Carrera {
  const plan = plantilla(c.id);
  if (!plan) return c;
  const mapa = new Map(
    plan.materias.filter((m) => m.nombreAnterior).map((m) => [m.codigo, m.nombreAnterior!]),
  );
  if (mapa.size === 0) return c;
  let changed = false;
  const materias = c.materias.map((m) => {
    if (!m.nombreAnterior && mapa.has(m.codigo)) {
      changed = true;
      return { ...m, nombreAnterior: mapa.get(m.codigo) };
    }
    return m;
  });
  return changed ? { ...c, materias } : c;
}

/**
 * Agrega a una carrera precargada las materias que la plantilla del catálogo
 * sumó después (ej. una ACA que faltaba) y les cruza la historia ya importada.
 * Nunca quita ni modifica materias existentes. Idempotente.
 */
function completarDesdePlantilla(c: Carrera, historia: EntradaHistoria[]): Carrera {
  const plan = plantilla(c.id);
  let out = c;
  if (plan) {
    const codigos = new Set(c.materias.map((m) => m.codigo));
    const faltantes = plan.materias.filter((m) => m.codigo && !codigos.has(m.codigo));
    if (faltantes.length > 0) {
      out = { ...c, materias: [...c.materias, ...mergeEstados(faltantes, historia)] };
    }
  }
  return completarCategoriasAca(out, plan);
}

/**
 * Completa `categoriaAca` (UC/EF) en actividades de crédito que no la tienen:
 * primero desde la plantilla, si no por código. No pisa valores existentes.
 */
function completarCategoriasAca(c: Carrera, plan?: Carrera): Carrera {
  const dePlantilla = new Map(
    (plan?.materias ?? []).filter((m) => m.categoriaAca).map((m) => [m.codigo, m.categoriaAca!]),
  );
  let changed = false;
  const materias = c.materias.map((m) => {
    if (m.esPrincipal || m.categoriaAca) return m;
    const cat = dePlantilla.get(m.codigo) ?? categoriaAcaDe(m.codigo);
    if (!cat) return m;
    changed = true;
    return { ...m, categoriaAca: cat };
  });
  return changed ? { ...c, materias } : c;
}

/**
 * Si el plan está en el catálogo compartido, sus correlatividades mandan: las
 * mantiene el admin y reemplazan las locales.
 */
function correlativasDelCatalogo(c: Carrera): Carrera {
  const plan = planCatalogo(c.id);
  if (!plan) return c;
  if (canonCorrelativas(plan.correlatividades) === canonCorrelativas(c.correlatividades ?? {}))
    return c;
  return { ...c, correlatividades: plan.correlatividades };
}

/**
 * Si el plan está en el catálogo, sus datos de plan mandan: nombre, año,
 * cuatrimestre, tipo, créditos y módulo de cada materia (no el estado, la nota
 * ni lo que edita el alumno: título intermedio y nombre anterior). Las materias
 * que el plan quitó se borran, salvo que el alumno las tenga aprobadas o en curso.
 */
function materiasDelCatalogo(c: Carrera): Carrera {
  const plan = planCatalogo(c.id);
  if (!plan) return c;
  const delPlan = new Map(plan.materias.map((m) => [m.codigo, m]));
  const quitadas = new Set(plan.materiasQuitadas ?? []);
  // Si el plan define un título intermedio, manda sobre las marcas a mano; si
  // no define ninguno, cada uno conserva las suyas.
  const defineTitulo = plan.materias.some((m) => m.tituloIntermedio);
  let changed = false;
  const materias: Materia[] = [];
  for (const m of c.materias) {
    if (quitadas.has(m.codigo) && !delPlan.has(m.codigo) && m.estado === "pendiente") {
      changed = true;
      continue;
    }
    const p = delPlan.get(m.codigo);
    if (!p) {
      materias.push(m);
      continue;
    }
    const sync: Materia = {
      ...m,
      nombre: p.nombre,
      anio: p.anio,
      periodo: p.periodo,
      esPrincipal: p.esPrincipal,
      tipo: p.tipo,
      creditos: p.creditos,
      modulo: p.modulo,
      ...(p.categoriaAca ? { categoriaAca: p.categoriaAca } : {}),
      ...(defineTitulo ? { tituloIntermedio: !!p.tituloIntermedio } : {}),
    };
    const distinto =
      sync.nombre !== m.nombre ||
      sync.anio !== m.anio ||
      sync.periodo !== m.periodo ||
      sync.esPrincipal !== m.esPrincipal ||
      sync.tipo !== m.tipo ||
      sync.creditos !== m.creditos ||
      sync.modulo !== m.modulo ||
      sync.categoriaAca !== m.categoriaAca ||
      !!sync.tituloIntermedio !== !!m.tituloIntermedio;
    if (distinto) changed = true;
    materias.push(distinto ? sync : m);
  }
  return changed ? { ...c, materias } : c;
}

/** Migra y completa una carrera venida de afuera (backup, nube o catálogo). */
export const normalizarCarrera = (c: Carrera, historia: EntradaHistoria[] = []): Carrera =>
  correlativasDelCatalogo(
    materiasDelCatalogo(
      aprobarAcaDesdeHistoria(
        completarDesdePlantilla(aplicarNombresAnteriores(migrarCarrera(c)), historia),
        historia,
      ),
    ),
  );

/**
 * Actividades de crédito (no principales) que siguen pendientes pero la
 * historia ya da por aprobadas (ej. ACA con nota "C"): las marca aprobadas.
 * Solo sube de pendiente/en curso a aprobado; nunca baja un estado.
 */
function aprobarAcaDesdeHistoria(c: Carrera, historia: EntradaHistoria[]): Carrera {
  if (historia.length === 0) return c;
  let changed = false;
  const materias = c.materias.map((m) => {
    if (m.esPrincipal || !m.codigo || estaAprobada(m.estado)) return m;
    const ap = historia.filter((h) => h.codigo === m.codigo && esAprobado(h)).sort(masReciente)[0];
    if (!ap) return m;
    changed = true;
    return { ...m, estado: "aprobado" as const, nota: ap.notaNum ?? m.nota, fecha: ap.fecha || m.fecha };
  });
  return changed ? { ...c, materias } : c;
}

/** Qué cambió al importar la historia (por código, sin repetir entre carreras). */
export interface ResumenImportHistoria {
  aprobadas: { nombre: string; nota: Materia["nota"] }[];
  equivalencias: string[];
  nuevasEnCurso: string[];
  dejaronCurso: string[];
}

function resumirCambios(antes: Carrera[], despues: Carrera[]): ResumenImportHistoria {
  const prev = new Map<string, Materia>();
  for (const c of antes) for (const m of c.materias) if (m.codigo) prev.set(m.codigo, m);
  const vistos = new Set<string>();
  const r: ResumenImportHistoria = { aprobadas: [], equivalencias: [], nuevasEnCurso: [], dejaronCurso: [] };
  for (const c of despues) {
    for (const m of c.materias) {
      if (!m.codigo || vistos.has(m.codigo)) continue;
      const p = prev.get(m.codigo);
      if (!p || p.estado === m.estado) continue;
      vistos.add(m.codigo);
      if (m.estado === "aprobado") r.aprobadas.push({ nombre: m.nombre, nota: m.nota });
      else if (m.estado === "equivalencia") r.equivalencias.push(m.nombre);
      else if (m.estado === "en_curso") r.nuevasEnCurso.push(m.nombre);
      else if (p.estado === "en_curso") r.dejaronCurso.push(m.nombre);
    }
  }
  return r;
}

export type ImportPlanResult =
  | { status: "imported"; id: string }
  | { status: "replaced"; id: string }
  | { status: "conflict"; id: string; nombre: string };

// ─── Store ───────────────────────────────────────────────────────────────────

interface AppState {
  carreras: Carrera[];
  carreraActivaId: string | null;
  historia: EntradaHistoria[];
  alumno: Alumno | null;
  seedLoaded: boolean;
  /** Código de materia a resaltar al entrar al Plan (navegación entre páginas). */
  focusMateria: string | null;
  /** Última modificación de datos (ISO). Para sincronizar con Drive por fecha. */
  updatedAt: string;

  loadSeedPlan: (plan: Carrera) => "loaded" | "exists";
  setFocusMateria: (codigo: string | null) => void;
  setAlumno: (alumno: Alumno | null) => void;
  /** `idFijo`: el id del plan del catálogo (si no, sale del nombre + versión). */
  importPlan: (result: PlanParseResult, replace?: boolean, idFijo?: string) => ImportPlanResult;
  importHistoria: (entradas: EntradaHistoria[]) => ResumenImportHistoria;
  setCarreraActiva: (id: string) => void;
  updateMateria: (carreraId: string, materiaId: string, patch: Partial<Materia>) => void;
  updateCursada: (carreraId: string, materiaId: string, patch: Partial<Cursada>) => void;
  updateCuatrimestre: (carreraId: string, inicio?: string, fin?: string) => void;
  updateCorrelatividades: (carreraId: string, map: Record<string, string[]>) => void;
  /** Guarda los escenarios del simulador de una oferta. */
  setSimulaciones: (carreraId: string, ofertaId: string, escenarios: EscenarioSim[]) => void;
  /** Aplica el catálogo de planes (recién cargado) a las carreras del usuario. */
  aplicarCatalogo: () => void;
  /**
   * Reemplaza las materias y correlativas de una carrera que no está en el
   * catálogo (plan propio) con la plantilla editada. Conserva estados y notas.
   */
  reemplazarPlanLocal: (cid: string, materias: Materia[], correlatividades: Record<string, string[]>) => void;
  removeCarrera: (id: string) => void;
  clearAll: () => void;
  exportBackup: () => string;
  importBackup: (json: string) => boolean;
}

// Rename de clave de storage (tup-tracker-state → unigram-state) sin perder datos.
// Copia la clave vieja una única vez y luego la elimina para no dejar basura.
try {
  if (typeof localStorage !== "undefined") {
    const viejo = localStorage.getItem("tup-tracker-state");
    if (viejo) {
      if (!localStorage.getItem("unigram-state")) {
        localStorage.setItem("unigram-state", viejo);
      }
      localStorage.removeItem("tup-tracker-state");
    }
  }
} catch {
  /* storage no disponible */
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      carreras: [],
      carreraActivaId: null,
      historia: [],
      alumno: null,
      seedLoaded: false,
      focusMateria: null,
      updatedAt: "",

      setFocusMateria: (codigo) => set({ focusMateria: codigo }),

      /** Carga un plan precargado del catálogo (si no está ya) y lo activa. */
      loadSeedPlan: (plan) => {
        const { carreras, historia } = get();
        if (carreras.some((c) => c.id === plan.id)) {
          set({ carreraActivaId: plan.id, seedLoaded: true });
          return "exists";
        }
        const materias = mergeEstados(plan.materias, historia);
        const carrera: Carrera = {
          ...plan,
          importadaEn: new Date().toISOString(),
          // Cruzar la historia ya importada sobre el plan nuevo.
          materias,
          cursadas: prunearCursadas(materias, plan.cursadas ?? {}),
        };
        // Cargar la plantilla NO cuenta como cambio de datos del usuario: no toca
        // `updatedAt`. Así un dispositivo recién abierto (solo seed) no "gana" la
        // sincronización y trae el backup real de Drive.
        set({
          carreras: [...carreras, carrera],
          carreraActivaId: carrera.id,
          seedLoaded: true,
        });
        return "loaded";
      },

      setAlumno: (alumno) => set({ alumno, updatedAt: new Date().toISOString() }),

      importPlan: (result, replace = false, idFijo) => {
        const { carrera: base } = result;
        const id = idFijo ?? carreraId(base.nombre, base.version);
        const { carreras, historia } = get();
        const existe = carreras.find((c) => c.id === id);

        if (existe && !replace) {
          return { status: "conflict", id, nombre: base.nombre };
        }

        const materias = mergeEstados(base.materias, historia);
        const nueva: Carrera = {
          ...base,
          id,
          correlatividades:
            planCatalogo(id)?.correlatividades ??
            existe?.correlatividades ??
            result.correlatividades ??
            {},
          cursadas: prunearCursadas(materias, existe?.cursadas ?? {}),
          importadaEn: new Date().toISOString(),
          materias,
        };

        set({
          carreras: existe
            ? carreras.map((c) => (c.id === id ? nueva : c))
            : [...carreras, nueva],
          carreraActivaId: id,
          updatedAt: new Date().toISOString(),
        });

        return { status: existe ? "replaced" : "imported", id };
      },

      importHistoria: (entradas) => {
        const antes = get().carreras;
        set((s) => ({
          historia: entradas,
          carreras: s.carreras.map((c) => {
            const materias = mergeEstados(c.materias, entradas);
            return { ...c, materias, cursadas: prunearCursadas(materias, c.cursadas) };
          }),
          updatedAt: new Date().toISOString(),
        }));
        return resumirCambios(antes, get().carreras);
      },


      setCarreraActiva: (id) => set({ carreraActivaId: id }),

      updateMateria: (cid, materiaId, patch) =>
        set((s) => ({
          carreras: s.carreras.map((c) => {
            if (c.id !== cid) return c;
            const materias = c.materias.map((m) =>
              m.id === materiaId ? { ...m, ...patch } : m,
            );
            // Si la materia dejó de estar en curso, se borra su cursada.
            const cursadas =
              patch.estado && patch.estado !== "en_curso" && patch.estado !== "regularizada"
                ? prunearCursadas(materias, c.cursadas)
                : c.cursadas;
            return { ...c, materias, cursadas };
          }),
          updatedAt: new Date().toISOString(),
        })),

      updateCursada: (cid, materiaId, patch) =>
        set((s) => ({
          carreras: s.carreras.map((c) =>
            c.id === cid
              ? {
                  ...c,
                  cursadas: {
                    ...c.cursadas,
                    [materiaId]: { ...c.cursadas[materiaId], ...patch },
                  },
                }
              : c,
          ),
          updatedAt: new Date().toISOString(),
        })),

      updateCuatrimestre: (cid, inicio, fin) =>
        set((s) => ({
          carreras: s.carreras.map((c) =>
            c.id === cid
              ? { ...c, cuatrimestreInicio: inicio || undefined, cuatrimestreFin: fin || undefined }
              : c,
          ),
          updatedAt: new Date().toISOString(),
        })),

      updateCorrelatividades: (cid, map) =>
        set((s) => ({
          carreras: s.carreras.map((c) =>
            c.id === cid ? { ...c, correlatividades: map } : c,
          ),
          updatedAt: new Date().toISOString(),
        })),

      setSimulaciones: (cid, ofertaId, escenarios) =>
        set((s) => ({
          carreras: s.carreras.map((c) =>
            c.id === cid ? { ...c, simulaciones: { ...c.simulaciones, [ofertaId]: escenarios } } : c,
          ),
          updatedAt: new Date().toISOString(),
        })),

      aplicarCatalogo: () => {
        const { carreras, historia } = get();
        const nuevas = carreras.map((c) => normalizarCarrera(c, historia));
        // Igual que la plantilla: no es un cambio del usuario, no toca updatedAt.
        if (nuevas.some((c, i) => c !== carreras[i])) set({ carreras: nuevas });
      },

      reemplazarPlanLocal: (cid, materias, correlatividades) =>
        set((s) => ({
          carreras: s.carreras.map((c) => {
            if (c.id !== cid) return c;
            const antes = new Set(c.materias.map((m) => m.codigo));
            // Las nuevas se cruzan con la historia; las que ya estaban traen su estado.
            const nuevas = mergeEstados(materias.filter((m) => !antes.has(m.codigo)), s.historia);
            const porCodigo = new Map(nuevas.map((m) => [m.codigo, m]));
            const lista = materias.map((m) => porCodigo.get(m.codigo) ?? m);
            return {
              ...c,
              materias: lista,
              correlatividades,
              cursadas: prunearCursadas(lista, c.cursadas),
            };
          }),
          updatedAt: new Date().toISOString(),
        })),

      removeCarrera: (id) =>
        set((s) => {
          const carreras = s.carreras.filter((c) => c.id !== id);
          return {
            carreras,
            carreraActivaId:
              s.carreraActivaId === id ? (carreras[0]?.id ?? null) : s.carreraActivaId,
            updatedAt: new Date().toISOString(),
          };
        }),

      clearAll: () =>
        // updatedAt vacío: borrar datos deja el dispositivo "fresco". Así el
        // próximo sync trae de Drive en vez de pisar la nube con el vacío.
        set({
          carreras: [],
          carreraActivaId: null,
          historia: [],
          alumno: null,
          seedLoaded: false,
          updatedAt: "",
        }),

      exportBackup: () => {
        const { carreras, carreraActivaId, historia, alumno, updatedAt } = get();
        return JSON.stringify(
          { version: 2, updatedAt, carreras, carreraActivaId, historia, alumno },
          null,
          2,
        );
      },

      importBackup: (json) => {
        try {
          const data = JSON.parse(json);
          if (!Array.isArray(data.carreras)) return false;
          set({
            carreras: (data.carreras as Carrera[]).map((c) =>
              normalizarCarrera(c, data.historia ?? []),
            ),
            carreraActivaId: data.carreraActivaId ?? data.carreras[0]?.id ?? null,
            historia: data.historia ?? [],
            alumno: null,
            // Conserva la fecha del backup (para comparar en la sincronización).
            updatedAt: data.updatedAt ?? new Date().toISOString(),
          });
          return true;
        } catch {
          return false;
        }
      },
    }),
    {
      name: "unigram-state",
      version: 7,
      // v1→v2: cursada aparte del plan. v2→v3: rellenar `nombreAnterior` desde
      // la plantilla sin perder datos del usuario. v3→v4: sumar materias nuevas
      // de la plantilla (ej. ACA EF_TI19b) cruzadas con la historia. v4→v5:
      // catálogo ACA completo + categoría SACAU (UC/EF) en cada actividad.
      // v5→v6: ACA aprobadas en la historia sin nota numérica ("C").
      // v6→v7: fuera el nombre y legajo del alumno (no se usan más).
      migrate: (persisted) => {
        const s = persisted as { carreras?: Carrera[]; historia?: EntradaHistoria[] } | undefined;
        if (s && Array.isArray(s.carreras)) {
          const historia = s.historia ?? [];
          s.carreras = s.carreras.map((c) => normalizarCarrera(c, historia));
        }
        if (s) (s as { alumno?: unknown }).alumno = null;
        return s as AppState;
      },
    },
  ),
);

// ─── Selectors ───────────────────────────────────────────────────────────────

export const useActiveCarrera = (): Carrera | null =>
  useAppStore((s) => s.carreras.find((c) => c.id === s.carreraActivaId) ?? null);

export const useHasData = (): boolean =>
  useAppStore((s) => s.carreras.length > 0 || s.historia.length > 0);

/**
 * Para las materias de la carrera activa, devuelve qué otras carreras comparten
 * ese código (misma materia / equivalencia por código SIU).
 * codigo -> nombres de otras carreras que también la incluyen.
 */
export function codigosCompartidos(
  carreras: Carrera[],
  activaId: string | null,
): Record<string, string[]> {
  const activa = carreras.find((c) => c.id === activaId);
  if (!activa) return {};
  const map: Record<string, string[]> = {};
  for (const m of activa.materias) {
    if (!m.codigo) continue;
    const otras = carreras
      .filter((c) => c.id !== activa.id && c.materias.some((x) => x.codigo === m.codigo))
      .map((c) => c.nombre);
    if (otras.length) map[m.codigo] = otras;
  }
  return map;
}
