import type { Materia } from "@/types";
import { cuatrimestreDe } from "@/lib/parsers/plantillaPlan";

// Reemplazar un plan con la plantilla editada: mezclar lo nuevo sobre lo que
// había (sin perder datos que la plantilla no trae) y resumir qué cambió.

/**
 * Materias de la plantilla sobre las actuales, por código. De la plantilla
 * salen nombre, año, cuatrimestre, tipo, créditos y título intermedio; de lo
 * actual se conserva el resto (estado y nota del alumno, módulo, categoría ACA,
 * nombre anterior). El orden es el de la plantilla.
 */
export function fusionarMaterias(actuales: Materia[], nuevas: Materia[]): Materia[] {
  const porCodigo = new Map(actuales.map((m) => [m.codigo, m]));
  return nuevas.map((n) => {
    const a = porCodigo.get(n.codigo);
    if (!a) return n;
    return {
      ...a,
      nombre: n.nombre,
      anio: n.anio,
      // Mismo cuatrimestre escrito distinto (el SIU dice "1° Cuatrimestre"): se conserva.
      periodo: cuatrimestreDe(a.periodo) === cuatrimestreDe(n.periodo) ? a.periodo : n.periodo,
      esPrincipal: n.esPrincipal,
      // Las actividades de crédito siguen siéndolo mientras no pasen a obligatorias.
      tipo: n.esPrincipal ? "materia" : a.tipo,
      creditos: n.creditos,
      tituloIntermedio: n.tituloIntermedio,
      modulo: a.anio === n.anio && a.modulo ? a.modulo : n.modulo,
    };
  });
}

// Cada campo comparable, normalizado (undefined = false / vacío).
const CAMPOS: [(m: Materia) => unknown, string][] = [
  [(m) => m.nombre, "nombre"],
  [(m) => m.anio ?? null, "año"],
  [(m) => cuatrimestreDe(m.periodo ?? ""), "cuatrimestre"],
  [(m) => !!m.esPrincipal, "tipo"],
  [(m) => m.creditos || 0, "créditos"],
  [(m) => !!m.tituloIntermedio, "título intermedio"],
];

export interface DiffPlan {
  agregadas: Materia[];
  quitadas: Materia[];
  cambiadas: { materia: Materia; campos: string[] }[];
  /** Materias cuya lista de correlativas cambió. */
  correlativas: number;
}

export function diffPlan(
  actuales: Materia[],
  correlActuales: Record<string, string[]>,
  fusion: Materia[],
  correlNuevas: Record<string, string[]>,
): DiffPlan {
  const antes = new Map(actuales.map((m) => [m.codigo, m]));
  const despues = new Set(fusion.map((m) => m.codigo));
  const agregadas = fusion.filter((m) => !antes.has(m.codigo));
  const quitadas = actuales.filter((m) => !despues.has(m.codigo));
  const cambiadas = fusion
    .filter((m) => antes.has(m.codigo))
    .map((m) => {
      const a = antes.get(m.codigo)!;
      const campos = CAMPOS.filter(([v]) => v(a) !== v(m)).map(([, t]) => t);
      return { materia: m, campos };
    })
    .filter((c) => c.campos.length > 0);
  const lista = (map: Record<string, string[]>, c: string) => [...(map[c] ?? [])].sort().join(",");
  const codigos = new Set([...Object.keys(correlActuales), ...Object.keys(correlNuevas)]);
  const correlativas = [...codigos].filter(
    (c) => despues.has(c) && lista(correlActuales, c) !== lista(correlNuevas, c),
  ).length;
  return { agregadas, quitadas, cambiadas, correlativas };
}
