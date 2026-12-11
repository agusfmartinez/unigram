import type { Carrera, Materia, PlanCatalogo } from "@/types";
import { SEED_PLANES } from "@/data/seedCarrera";

// Plantillas de planes de estudio: el catálogo compartido de Firestore (lo
// mantiene el admin) y, como respaldo sin conexión, los planes precargados en
// el código. Si un plan está en los dos, manda el catálogo.

let catalogo: PlanCatalogo[] = [];

export function setCatalogo(planes: PlanCatalogo[]): void {
  catalogo = planes;
}

export function planCatalogo(id: string): PlanCatalogo | undefined {
  return catalogo.find((p) => p.id === id);
}

export const planACarrera = (p: PlanCatalogo): Carrera => ({
  id: p.id,
  nombre: p.nombre,
  codigo: p.codigo,
  version: p.version,
  universidad: p.universidad,
  materias: p.materias,
  correlatividades: p.correlatividades,
  cursadas: {},
  importadaEn: p.actualizadoEn,
});

/** Plantilla de un plan por id de carrera: catálogo primero, después la precargada. */
export function plantilla(id: string): Carrera | undefined {
  const p = planCatalogo(id);
  return p ? planACarrera(p) : SEED_PLANES.find((s) => s.id === id);
}

/** Todos los planes disponibles para agregar como carrera. */
export function plantillas(): Carrera[] {
  const ids = new Set(catalogo.map((p) => p.id));
  return [...catalogo.map(planACarrera), ...SEED_PLANES.filter((s) => !ids.has(s.id))];
}

/** Correlatividades en forma canónica (claves y listas ordenadas) para comparar. */
export function canonCorrelativas(map: Record<string, string[]>): string {
  return JSON.stringify(
    Object.keys(map)
      .sort()
      .map((k) => [k, [...map[k]].sort()]),
  );
}

/**
 * Convierte una carrera del usuario en plan de catálogo: quita todo lo propio
 * del alumno (estado, nota, fecha, origen, cursadas).
 */
export function carreraAPlan(c: Carrera, facultad: string, universidad: string): PlanCatalogo {
  const materias: Materia[] = c.materias.map((m) => {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { fecha, ...resto } = m;
    return { ...resto, estado: "pendiente", nota: null, origen: "" };
  });
  return {
    id: c.id,
    nombre: c.nombre,
    codigo: c.codigo,
    version: c.version,
    universidad: universidad.trim() || c.universidad,
    facultad: facultad.trim(),
    materias,
    correlatividades: c.correlatividades,
    actualizadoEn: new Date().toISOString(),
  };
}
