import type { Materia, PlanParseResult } from "@/types";
import { capitalizar, codigoNumerico, leerItemsPdf } from "./pdf";

/**
 * Plan de estudios en PDF (formato UNLAM): cabecera "PLAN: (201232) INGENIERIA
 * EN INFORMATICA" y una tabla Código | Descripción | Correlativas, donde las
 * correlativas van como "(3681)(3682)". La descripción puede ocupar dos
 * renglones. No trae año, créditos ni módulos.
 */
export async function parsePlanPdf(file: File): Promise<PlanParseResult> {
  const items = await leerItemsPdf(file);

  let codigoPlan = "";
  let nombrePlan = "";
  for (const it of items) {
    const m = it.texto.match(/^PLAN:\s*\((\d+)\)\s*(.+)$/i);
    if (m) {
      codigoPlan = m[1];
      nombrePlan = m[2].trim();
      break;
    }
  }
  if (!nombrePlan) throw new Error("no encontré la línea \"PLAN: (código) NOMBRE\" en el PDF");

  // Columnas: por la posición de los títulos (o la de este formato si faltan).
  const xDe = (re: RegExp, def: number) => items.find((it) => re.test(it.texto))?.x ?? def;
  const xCodigo = xDe(/^c[oó]digo de materia$/i, 90);
  const xDesc = xDe(/^descripci[oó]n$/i, 230);
  const xCorr = xDe(/^correlativas$/i, 369);
  const corteDesc = (xCodigo + xDesc) / 2;
  const corteCorr = (xDesc + xCorr) / 2;

  const filas: { codigo: string; nombre: string[]; correlativas: string[] }[] = [];
  for (const it of items) {
    const t = it.texto;
    if (/^(fecha:|plan:|cantidad de materias|c[oó]digo de materia$|descripci[oó]n$|correlativas$|p[aá]gina \d)/i.test(t))
      continue;
    if (it.x < corteDesc) {
      if (/^\d{3,6}$/.test(t)) filas.push({ codigo: codigoNumerico(t), nombre: [], correlativas: [] });
      continue;
    }
    const fila = filas[filas.length - 1];
    if (!fila) continue;
    if (it.x < corteCorr) fila.nombre.push(t);
    else fila.correlativas.push(...[...t.matchAll(/\d{3,6}/g)].map((m) => codigoNumerico(m[0])));
  }

  const vistos = new Set<string>();
  const materias: Materia[] = [];
  const correlatividades: Record<string, string[]> = {};
  for (const f of filas) {
    if (vistos.has(f.codigo) || f.nombre.length === 0) continue;
    vistos.add(f.codigo);
    materias.push({
      id: f.codigo,
      codigo: f.codigo,
      nombre: capitalizar(f.nombre.join(" ")),
      tipo: "materia",
      anio: null,
      periodo: "",
      nota: null,
      estado: "pendiente",
      origen: "",
      creditos: 0,
      modulo: "",
      esPrincipal: true,
      tituloIntermedio: false,
    });
    const corr = [...new Set(f.correlativas)].filter((c) => c !== f.codigo);
    if (corr.length > 0) correlatividades[f.codigo] = corr;
  }

  return {
    carrera: {
      nombre: capitalizar(nombrePlan),
      codigo: codigoPlan,
      version: codigoPlan,
      universidad: "", // la pone quien sube el plan (formulario o admin)
      materias,
    },
    alumno: null,
    correlatividades,
  };
}
