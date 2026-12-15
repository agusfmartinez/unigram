import type { PlanParseResult } from "@/types";
import { parsePlanEstudios } from "./parsePlanEstudios";
import { readSheetRows } from "./xls";
import { parseHistoriaAcademica, type HistoriaParseResult } from "./parseHistoriaAcademica";

// Elige el parser según el archivo: XLS del SIU Guaraní, plantilla o PDF
// (reporte del SIU o plan publicado en la web; ver parsePlanPdf).
// Los de PDF se cargan recién cuando hacen falta.

export const esPdf = (file: File) =>
  file.type === "application/pdf" || /\.pdf$/i.test(file.name);

/** Plan de estudios: PDF, plantilla de Unigram o XLS del SIU. */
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

export const esCsv = (file: File) => file.type === "text/csv" || /\.csv$/i.test(file.name);

/** Historia académica: PDF (UNLAM), CSV (UdeMM), plantilla de Unigram o XLS del SIU. */
export async function leerHistoria(file: File): Promise<HistoriaParseResult> {
  if (esCsv(file)) {
    const { parseHistoriaCsv } = await import("./parseHistoriaCsv");
    return parseHistoriaCsv(file);
  }
  if (esPdf(file)) {
    const { parseHistoriaPdf } = await import("./parseHistoriaPdf");
    return parseHistoriaPdf(file);
  }
  const { esPlantillaHistoria, parsePlantillaHistoria } = await import("./plantillaHistoria");
  const rows = await readSheetRows(file);
  if (esPlantillaHistoria(rows)) return parsePlantillaHistoria(rows);
  return parseHistoriaAcademica(file);
}
