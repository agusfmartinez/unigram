import type { EntradaHistoria, Materia } from "@/types";
import type { HistoriaParseResult } from "./parseHistoriaAcademica";
import type { Row } from "./xls";

// Plantilla Excel de historia académica: para las universidades sin un
// importador propio. Se descarga con las materias de la carrera (y lo que ya
// tenga cargado el alumno); se completa estado, nota y fecha, y se vuelve a subir.

const COLUMNAS = ["Código", "Materia", "Estado", "Nota", "Fecha"] as const;

const INSTRUCCIONES = [
  ["Cómo completar la plantilla"],
  [""],
  ["Una fila por materia, en la hoja \"Historia\". No cambies los títulos ni los códigos."],
  [""],
  ["Columna", "Qué va"],
  ["Estado", "Aprobada, Equivalencia, Regularizada o En curso. Vacía = pendiente (no la cursaste o no la aprobaste todavía)."],
  ["Nota", "La nota final, de 1 a 10 (opcional)."],
  ["Fecha", "Fecha de aprobación, DD/MM/AAAA (opcional)."],
  [""],
  ["Al subirla se actualizan solo las materias de esta planilla: lo demás de tu historia no se toca."],
];

const ESTADO_TXT: Partial<Record<Materia["estado"], string>> = {
  aprobado: "Aprobada",
  equivalencia: "Equivalencia",
  en_curso: "En curso",
  regularizada: "Regularizada",
};

/** Descarga la plantilla con las materias del plan y su estado actual. */
export async function descargarPlantillaHistoria(nombreArchivo: string, materias: Materia[]): Promise<void> {
  const XLSX = await import("xlsx");
  const filas = [...materias]
    .filter((m) => m.codigo)
    .sort((a, b) => Number(!a.esPrincipal) - Number(!b.esPrincipal) || (a.anio ?? 99) - (b.anio ?? 99))
    .map((m) => [
      m.codigo,
      m.nombre,
      ESTADO_TXT[m.estado] ?? "",
      typeof m.nota === "number" ? m.nota : "",
      m.fecha ?? "",
    ]);
  const wb = XLSX.utils.book_new();
  const hoja = XLSX.utils.aoa_to_sheet([[...COLUMNAS], ...filas]);
  hoja["!cols"] = [10, 44, 14, 6, 12].map((wch) => ({ wch }));
  XLSX.utils.book_append_sheet(wb, hoja, "Historia");
  const ayuda = XLSX.utils.aoa_to_sheet(INSTRUCCIONES);
  ayuda["!cols"] = [{ wch: 12 }, { wch: 90 }];
  XLSX.utils.book_append_sheet(wb, ayuda, "Instrucciones");
  XLSX.writeFile(wb, `${nombreArchivo}.xlsx`);
}

const norm = (v: unknown) =>
  String(v ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase();

function columnas(rows: Row[]): { fila: number; codigo: number; materia: number; estado: number; nota: number; fecha: number } | null {
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const t = rows[i].map(norm);
    const codigo = t.findIndex((x) => x.startsWith("codigo"));
    const materia = t.findIndex((x) => x === "materia" || x === "nombre");
    const estado = t.findIndex((x) => x === "estado");
    if (codigo >= 0 && materia >= 0 && estado >= 0)
      return { fila: i, codigo, materia, estado, nota: t.indexOf("nota"), fecha: t.indexOf("fecha") };
  }
  return null;
}

export const esPlantillaHistoria = (rows: Row[]) => columnas(rows) != null;

/** Excel guarda las fechas como número de serie: se pasan a DD/MM/AAAA. */
function fechaTexto(v: unknown): string {
  if (typeof v === "number" && v > 20000) {
    const d = new Date(Math.round((v - 25569) * 86400 * 1000));
    const dd = String(d.getUTCDate()).padStart(2, "0");
    const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
    return `${dd}/${mm}/${d.getUTCFullYear()}`;
  }
  return String(v ?? "").trim();
}

/**
 * Lee la plantilla. `codigos` = todas las materias de la planilla: al importar,
 * esas se reemplazan en la historia y el resto se conserva.
 */
export function parsePlantillaHistoria(rows: Row[]): HistoriaParseResult {
  const c = columnas(rows)!;
  const entradas: EntradaHistoria[] = [];
  const codigos: string[] = [];
  const avisos: string[] = [];

  for (let i = c.fila + 1; i < rows.length; i++) {
    const row = rows[i];
    const codigo = String(row[c.codigo] ?? "").trim();
    if (!codigo) continue;
    codigos.push(codigo);
    const nombre = String(row[c.materia] ?? "").trim() || codigo;
    const estado = norm(row[c.estado]);
    if (!estado || estado.startsWith("pend")) continue;

    const notaCruda = c.nota >= 0 ? String(row[c.nota] ?? "").trim() : "";
    const n = Math.round(parseFloat(notaCruda.replace(",", ".")) * 100) / 100;
    const notaNum = Number.isNaN(n) ? null : n;
    if (notaCruda && (notaNum == null || notaNum < 1 || notaNum > 10))
      avisos.push(`Fila ${i + 1} (${nombre}): la nota "${notaCruda}" no es de 1 a 10, se ignoró.`);
    const nota = notaNum != null && notaNum >= 1 && notaNum <= 10 ? String(notaNum) : "";
    const base = { actividad: `${nombre} (${codigo})`, nombre, codigo, fecha: c.fecha >= 0 ? fechaTexto(row[c.fecha]) : "" };

    if (estado.startsWith("aprob") || estado.startsWith("promo")) {
      entradas.push({ ...base, tipo: "Examen", nota: nota || "Aprobado", notaNum: nota ? Number(nota) : null, resultado: "Aprobado" });
    } else if (estado.startsWith("equiv")) {
      entradas.push({ ...base, tipo: "Equivalencia", nota, notaNum: nota ? Number(nota) : null, resultado: "Equivalencia" });
    } else if (estado.startsWith("regular")) {
      entradas.push({ ...base, tipo: "Regularidad", nota: "", notaNum: null, resultado: "Regularizada" });
    } else if (estado.includes("curso")) {
      entradas.push({ ...base, tipo: "En curso", nota: "", notaNum: null, resultado: "En curso" });
    } else {
      avisos.push(`Fila ${i + 1} (${nombre}): no entiendo el estado "${row[c.estado]}", se dejó pendiente.`);
    }
  }

  return { entradas, alumno: null, codigos, avisos };
}
