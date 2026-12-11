import type { PlanParseResult } from "@/types";
import { parsePlanEstudios } from "./parsePlanEstudios";
import { parseHistoriaAcademica, type HistoriaParseResult } from "./parseHistoriaAcademica";

// Elige el parser según el archivo: XLS del SIU Guaraní o PDF (formato UNLAM).
// Los de PDF se cargan recién cuando hacen falta.

export const esPdf = (file: File) =>
  file.type === "application/pdf" || /\.pdf$/i.test(file.name);

export async function leerPlan(file: File): Promise<PlanParseResult> {
  if (!esPdf(file)) return parsePlanEstudios(file);
  const { parsePlanPdf } = await import("./parsePlanPdf");
  return parsePlanPdf(file);
}

export async function leerHistoria(file: File): Promise<HistoriaParseResult> {
  if (!esPdf(file)) return parseHistoriaAcademica(file);
  const { parseHistoriaPdf } = await import("./parseHistoriaPdf");
  return parseHistoriaPdf(file);
}
