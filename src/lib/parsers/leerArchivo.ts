import type { PlanParseResult } from "@/types";
import { parsePlanEstudios } from "./parsePlanEstudios";
import { readSheetRows } from "./xls";
import { parseHistoriaAcademica, type HistoriaParseResult } from "./parseHistoriaAcademica";

// Elige el parser según el archivo: XLS del SIU Guaraní o PDF (formato UNLAM).
// Los de PDF se cargan recién cuando hacen falta.

export const esPdf = (file: File) =>
  file.type === "application/pdf" || /\.pdf$/i.test(file.name);

/** Plan de estudios: PDF de UNLAM, plantilla de Unigram o XLS del SIU. */
export async function leerPlan(file: File): Promise<PlanParseResult> {
  if (esPdf(file)) {
    const { parsePlanPdf } = await import("./parsePlanPdf");
    return { ...(await parsePlanPdf(file)), formato: "pdf" };
  }
  const { esPlantilla, parsePlantilla } = await import("./plantillaPlan");
  const rows = await readSheetRows(file);
  if (esPlantilla(rows)) return { ...parsePlantilla(rows), formato: "plantilla" };
  return { ...(await parsePlanEstudios(file)), formato: "siu" };
}

export async function leerHistoria(file: File): Promise<HistoriaParseResult> {
  if (!esPdf(file)) return parseHistoriaAcademica(file);
  const { parseHistoriaPdf } = await import("./parseHistoriaPdf");
  return parseHistoriaPdf(file);
}
