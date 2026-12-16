// Llamados a final de una materia regularizada.

import { NOTA_APROBACION_FINAL } from "@/lib/estado";
import type { Cursada, LlamadoFinal } from "@/types";

export const MAX_LLAMADOS = 5;

const aIso = (f?: string) => (f ? f.split("/").reverse().join("-") : "");
const hoyDdmm = () =>
  new Date().toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric" });

export const notaNum = (s?: string): number | null => {
  if (!s?.trim()) return null;
  const n = parseFloat(s.replace(",", "."));
  return Number.isNaN(n) ? null : n;
};

/** El próximo llamado todavía sin rendir, con fecha de hoy en adelante. */
export function proximoLlamado(c: Cursada | undefined): LlamadoFinal | undefined {
  const hoy = aIso(hoyDdmm());
  return (c?.finales ?? [])
    .filter((l) => l.fecha && notaNum(l.nota) === null && aIso(l.fecha) >= hoy)
    .sort((a, b) => aIso(a.fecha).localeCompare(aIso(b.fecha)))[0];
}

/**
 * Nota y fecha con que se aprobó: las del último final aprobado. Si no hay
 * ninguno aprobado, sin nota y con la fecha de hoy (se completa a mano).
 */
export function aprobacionPorFinal(finales: LlamadoFinal[]): { nota?: string; fecha: string } {
  const aprobado = finales
    .filter((l) => (notaNum(l.nota) ?? 0) >= NOTA_APROBACION_FINAL)
    .sort((a, b) => aIso(a.fecha).localeCompare(aIso(b.fecha)))
    .at(-1);
  if (!aprobado) return { fecha: hoyDdmm() };
  return { nota: String(notaNum(aprobado.nota)), fecha: aprobado.fecha || hoyDdmm() };
}
