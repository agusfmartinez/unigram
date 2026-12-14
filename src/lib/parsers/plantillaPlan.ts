import type { Materia, PlanParseResult } from "@/types";
import type { Row } from "./xls";

// Plantilla Excel de plan de estudios: para las carreras que no tienen un
// importador propio (XLS del SIU, PDF de UNLAM). La completa el estudiante a
// mano: una fila por materia.

const COLUMNAS = [
  "Código",
  "Materia",
  "Año",
  "Cuatrimestre",
  "Correlativas",
  "Tipo",
  "Créditos u horas",
  "Título intermedio",
] as const;

// Filas de ejemplo de la hoja Plan: genéricas, sin nombres de ninguna carrera.
const EJEMPLO: (string | number)[][] = [
  ["101", "Materia 1", 1, "1", "", "Obligatoria", 4, "Sí"],
  ["102", "Materia 2", 1, "1", "", "Obligatoria", 6, "Sí"],
  ["103", "Materia 3", 1, "2", "101", "Obligatoria", 6, "Sí"],
  ["201", "Materia 4", 2, "Anual", "102, 103", "Obligatoria", 8, "No"],
  ["202", "Materia 5", 2, "", "", "Electiva", 2, "No"],
];

const INSTRUCCIONES = [
  ["Cómo completar la plantilla"],
  [""],
  ["Una fila por materia, en la hoja \"Plan\". No cambies los títulos de las columnas."],
  [""],
  ["Columna", "Obligatoria", "Qué va"],
  ["Código", "Sí", "El código de la materia en tu universidad. No se puede repetir."],
  ["Materia", "Sí", "El nombre de la materia."],
  ["Año", "Sí", "Año de la carrera en que se cursa: 1, 2, 3…"],
  ["Cuatrimestre", "No", "1, 2 o Anual."],
  ["Correlativas", "No", "Códigos de las materias que necesitás para cursarla, separados por coma."],
  ["Tipo", "No", "Obligatoria, Electiva u Optativa. Vacía = Obligatoria."],
  ["Créditos u horas", "No", "Un número."],
  ["Título intermedio", "No", "Sí si cuenta para el título intermedio."],
  [""],
  ["Borrá las filas de ejemplo (Materia 1, Materia 2…) antes de subirla."],
];

/** Descarga la plantilla como .xlsx: hoja Plan (con filas de ejemplo) + Instrucciones. */
export async function descargarPlantilla(): Promise<void> {
  const XLSX = await import("xlsx");
  const wb = XLSX.utils.book_new();
  const plan = XLSX.utils.aoa_to_sheet([[...COLUMNAS], ...EJEMPLO]);
  plan["!cols"] = [8, 36, 6, 13, 18, 13, 16, 16].map((wch) => ({ wch }));
  XLSX.utils.book_append_sheet(wb, plan, "Plan");
  const ayuda = XLSX.utils.aoa_to_sheet(INSTRUCCIONES);
  ayuda["!cols"] = [{ wch: 20 }, { wch: 12 }, { wch: 80 }];
  XLSX.utils.book_append_sheet(wb, ayuda, "Instrucciones");
  XLSX.writeFile(wb, "plantilla-plan-de-estudios.xlsx");
}

/** "1er cuatrimestre" → "1", "Anual" → "Anual"; lo que no se reconoce, vacío. */
export function cuatrimestreDe(periodo: string): string {
  const p = norm(periodo);
  if (p.includes("anual")) return "Anual";
  if (/^(1|primer)/.test(p)) return "1";
  if (/^(2|segundo)/.test(p)) return "2";
  return "";
}

/**
 * Descarga un plan con el formato de la plantilla, para editarlo en Excel y
 * volver a subirlo.
 */
export async function exportarPlan(
  nombreArchivo: string,
  materias: Materia[],
  correlatividades: Record<string, string[]>,
): Promise<void> {
  const XLSX = await import("xlsx");
  const filas = [...materias]
    .sort((a, b) => (a.anio ?? 99) - (b.anio ?? 99))
    .map((m) => [
      m.codigo,
      m.nombre,
      m.anio ?? "",
      cuatrimestreDe(m.periodo),
      (correlatividades[m.codigo] ?? []).join(", "),
      m.esPrincipal ? "Obligatoria" : "Electiva",
      m.creditos || "",
      m.tituloIntermedio ? "Sí" : "No",
    ]);
  const wb = XLSX.utils.book_new();
  const plan = XLSX.utils.aoa_to_sheet([[...COLUMNAS], ...filas]);
  plan["!cols"] = [8, 40, 6, 13, 18, 13, 16, 16].map((wch) => ({ wch }));
  XLSX.utils.book_append_sheet(wb, plan, "Plan");
  const ayuda = XLSX.utils.aoa_to_sheet(INSTRUCCIONES.slice(0, -2));
  ayuda["!cols"] = [{ wch: 20 }, { wch: 12 }, { wch: 80 }];
  XLSX.utils.book_append_sheet(wb, ayuda, "Instrucciones");
  XLSX.writeFile(wb, `${nombreArchivo}.xlsx`);
}

const norm = (v: unknown) =>
  String(v ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase();

type Campo = "codigo" | "materia" | "anio" | "cuatrimestre" | "correlativas" | "tipo" | "creditos" | "titulo";

function campoDe(titulo: string): Campo | null {
  const t = norm(titulo);
  if (t.startsWith("codigo")) return "codigo";
  if (t === "materia" || t === "nombre" || t === "asignatura") return "materia";
  if (t === "ano" || t === "año") return "anio";
  if (t.startsWith("cuatrimestre") || t === "periodo") return "cuatrimestre";
  if (t.startsWith("correlativa")) return "correlativas";
  if (t === "tipo") return "tipo";
  if (t.startsWith("credito") || t.startsWith("horas")) return "creditos";
  if (t.startsWith("titulo")) return "titulo";
  return null;
}

/** Fila de títulos de la plantilla (o -1 si el archivo no es la plantilla). */
function filaTitulos(rows: Row[]): { fila: number; cols: Partial<Record<Campo, number>> } | null {
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const cols: Partial<Record<Campo, number>> = {};
    rows[i].forEach((v, j) => {
      const c = campoDe(String(v));
      if (c && cols[c] == null) cols[c] = j;
    });
    if (cols.codigo != null && cols.materia != null && cols.anio != null) return { fila: i, cols };
  }
  return null;
}

export const esPlantilla = (rows: Row[]) => filaTitulos(rows) != null;

/** Lee la plantilla. `avisos` lista lo que se descartó o corrigió, por fila. */
export function parsePlantilla(rows: Row[]): PlanParseResult {
  const t = filaTitulos(rows);
  if (!t) throw new Error("no es la plantilla: faltan las columnas Código, Materia y Año");
  const { cols } = t;
  const get = (row: Row, c: Campo) => (cols[c] == null ? "" : String(row[cols[c]!] ?? "").trim());

  const avisos: string[] = [];
  const materias: Materia[] = [];
  const correlativasCrudas: Record<string, string[]> = {};

  for (let i = t.fila + 1; i < rows.length; i++) {
    const row = rows[i];
    const n = i + 1; // número de fila como lo ve el usuario en Excel
    const codigo = get(row, "codigo");
    const nombre = get(row, "materia");
    if (!codigo && !nombre) continue;
    if (!codigo || !nombre) {
      avisos.push(`Fila ${n}: falta ${!codigo ? "el código" : "el nombre"}, se ignoró.`);
      continue;
    }
    if (materias.some((m) => m.codigo === codigo)) {
      avisos.push(`Fila ${n}: el código ${codigo} está repetido, se ignoró.`);
      continue;
    }
    const anioNum = parseInt(get(row, "anio"), 10);
    const anio = Number.isNaN(anioNum) || anioNum < 1 || anioNum > 10 ? null : anioNum;
    if (anio == null) avisos.push(`Fila ${n} (${nombre}): el año no es un número válido.`);

    const cuat = norm(get(row, "cuatrimestre"));
    const periodo = cuat.startsWith("anual")
      ? "Anual"
      : /^1/.test(cuat)
        ? "1er cuatrimestre"
        : /^2/.test(cuat)
          ? "2do cuatrimestre"
          : "";
    const tipo = norm(get(row, "tipo"));
    const esPrincipal = !tipo || tipo.startsWith("oblig");
    const creditos = parseFloat(get(row, "creditos").replace(",", ".")) || 0;
    const titulo = norm(get(row, "titulo"));

    materias.push({
      id: codigo,
      codigo,
      nombre,
      tipo: "materia",
      anio,
      periodo,
      nota: null,
      estado: "pendiente",
      origen: "",
      creditos,
      modulo: anio ? `${anio}° año` : "",
      esPrincipal,
      tituloIntermedio: titulo.startsWith("s") || titulo === "x",
    });
    const corr = get(row, "correlativas")
      .split(/[,;/\s]+/)
      .map((c) => c.trim())
      .filter(Boolean);
    if (corr.length > 0) correlativasCrudas[codigo] = corr;
  }

  // Correlativas: solo códigos que existan en el plan.
  const codigos = new Set(materias.map((m) => m.codigo));
  const correlatividades: Record<string, string[]> = {};
  for (const [codigo, lista] of Object.entries(correlativasCrudas)) {
    const validas = [...new Set(lista)].filter((c) => c !== codigo && codigos.has(c));
    const malas = lista.filter((c) => !codigos.has(c));
    if (malas.length > 0)
      avisos.push(`${codigo}: la correlativa ${malas.join(", ")} no está en el plan, se ignoró.`);
    if (validas.length > 0) correlatividades[codigo] = validas;
  }

  if (materias.length === 0) throw new Error("la plantilla no tiene materias");

  return {
    carrera: { nombre: "", codigo: "", version: "", universidad: "", materias },
    alumno: null,
    correlatividades,
    avisos,
  };
}
