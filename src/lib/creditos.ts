import type { CategoriaAca, Materia } from "@/types";
import { estaAprobada } from "@/lib/estado";

// Sistema de créditos SACAU (UNAHUR). Los créditos ACA son parte del plan:
// - Licenciaturas: 30 créditos = 10 UC (unidades curriculares / electivas,
//   incluye las AU) + 10 EF (experiencias formativas) + 10 a elección.
// - Tecnicaturas / título intermedio: 12 = 4 UC + 4 EF + 4 a elección.

export interface MetaSacau {
  total: number;
  uc: number;
  ef: number;
}
export const META_LICENCIATURA: MetaSacau = { total: 30, uc: 10, ef: 10 };
export const META_TECNICATURA: MetaSacau = { total: 12, uc: 4, ef: 4 };

/**
 * Clasifica una actividad ACA. Usa la columna "Tipo" del XLS del SIU si viene
 * (ACA_UC / ACA_EF); si no, deduce por el código.
 */
export function categoriaAcaDe(codigo: string, tipoSiu = ""): CategoriaAca | undefined {
  const t = tipoSiu.toUpperCase();
  if (t === "ACA_UC") return "UC";
  if (t === "ACA_EF") return "EF";
  const c = codigo.toUpperCase();
  // Experiencias formativas: EF_*, y la designación/diplomatura de estudiante asistente.
  if (c.startsWith("EF_") || c === "ACA_008" || c === "ACA_009") return "EF";
  // Unidades curriculares: AU (asignaturas UNAHUR), UC_*, ACA_TI* (materias ACA).
  if (c.startsWith("AU_") || c.startsWith("UC_") || c.startsWith("ACA_")) return "UC";
  return undefined;
}

export interface CreditosObtenidos {
  uc: number;
  ef: number;
  /** Créditos aprobados sin categoría reconocida (cuentan para el total). */
  otros: number;
  total: number;
}

/** Suma los créditos ACA aprobados por categoría. */
export function creditosObtenidos(materias: Materia[]): CreditosObtenidos {
  const r: CreditosObtenidos = { uc: 0, ef: 0, otros: 0, total: 0 };
  for (const m of materias) {
    if (m.esPrincipal || !estaAprobada(m.estado)) continue;
    const cr = m.creditos || 0;
    const cat = m.categoriaAca ?? categoriaAcaDe(m.codigo);
    if (cat === "UC") r.uc += cr;
    else if (cat === "EF") r.ef += cr;
    else r.otros += cr;
    r.total += cr;
  }
  return r;
}
