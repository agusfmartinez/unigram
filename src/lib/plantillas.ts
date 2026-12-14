import type { Carrera, Materia, PlanCatalogo, Universidad } from "@/types";

// Plantillas de planes de estudio: el catálogo compartido de Firestore (lo
// mantiene el admin). Es la única fuente: no hay planes en el código.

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

/** Plantilla de un plan por id de carrera. */
export function plantilla(id: string): Carrera | undefined {
  const p = planCatalogo(id);
  return p ? planACarrera(p) : undefined;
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
export function carreraAPlan(
  c: Carrera,
  universidad: Universidad,
  facultad: string,
  autoria: Pick<PlanCatalogo, "creadoPor" | "verificado"> = { verificado: true },
): PlanCatalogo {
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
    universidadId: universidad.id,
    universidad: universidad.nombre,
    facultad: facultad.trim(),
    materias,
    correlatividades: c.correlatividades,
    actualizadoEn: new Date().toISOString(),
    ...autoria,
  };
}
