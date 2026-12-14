import type { ComisionOferta, Franja, Materia } from "@/types";
import type { ResultadoOferta } from "./parseOfertaComisiones";
import type { Row } from "./xls";

// Plantilla Excel de horarios (oferta de un cuatrimestre): para las carreras
// cuya facultad no publica una planilla que sepamos leer. Una fila por día de
// cursada: una comisión que se cursa lunes y jueves ocupa dos filas.

const COLUMNAS = ["Código", "Materia", "Comisión", "Día", "Desde", "Hasta", "Modalidad", "Docente"] as const;

const DIAS = ["", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];

const INSTRUCCIONES = [
  ["Cómo completar los horarios"],
  [""],
  ["Una fila por día de cursada, en la hoja \"Horarios\". Si una comisión se cursa lunes y jueves, van dos filas"],
  ["con el mismo código y la misma comisión. No cambies los títulos de las columnas."],
  ["Las materias que no se dictan este cuatrimestre: dejalas sin día, o borrá la fila."],
  [""],
  ["Columna", "Obligatoria", "Qué va"],
  ["Código", "Sí", "El código de la materia, igual que en el plan de estudios."],
  ["Materia", "No", "El nombre (es solo para que te ubiques)."],
  ["Comisión", "No", "1, 2, A, Noche… Vacía = 1."],
  ["Día", "Sí", "Lunes a Sábado (alcanza con Lu, Ma, Mi, Ju, Vi, Sa). \"A coordinar\" si no tiene horario fijo."],
  ["Desde", "Sí", "Hora de inicio: 18, 18:00 o 18:30."],
  ["Hasta", "Sí", "Hora de fin."],
  ["Modalidad", "No", "Presencial, Virtual…"],
  ["Docente", "No", "Nombre del docente."],
];

/**
 * Descarga la plantilla de horarios. Si el plan ya tiene una oferta cargada, sale
 * con esas comisiones (para corregirla); si no, con una fila vacía por materia.
 */
export async function descargarPlantillaOferta(
  nombreArchivo: string,
  materias: Materia[],
  comisiones: ComisionOferta[] | null,
): Promise<void> {
  const XLSX = await import("xlsx");
  const nombre = new Map(materias.map((m) => [m.codigo, m.nombre]));
  const filas: (string | number)[][] = comisiones
    ? comisiones.flatMap((c) => {
        const base = [c.codigo, nombre.get(c.codigo) ?? c.materia, c.comision];
        const resto = [c.modalidad ?? "", c.docente ?? ""];
        if (c.franjas.length === 0) return [[...base, "A coordinar", "", "", ...resto]];
        return c.franjas.map((f) => [...base, DIAS[f.dia] ?? "", f.inicio, f.fin, f.modalidad || resto[0], resto[1]]);
      })
    : [...materias]
        .filter((m) => m.esPrincipal)
        .sort((a, b) => (a.anio ?? 99) - (b.anio ?? 99))
        .map((m) => [m.codigo, m.nombre, "1", "", "", "", "", ""]);
  const wb = XLSX.utils.book_new();
  const hoja = XLSX.utils.aoa_to_sheet([[...COLUMNAS], ...filas]);
  hoja["!cols"] = [8, 40, 10, 12, 8, 8, 12, 24].map((wch) => ({ wch }));
  XLSX.utils.book_append_sheet(wb, hoja, "Horarios");
  const ayuda = XLSX.utils.aoa_to_sheet(INSTRUCCIONES);
  ayuda["!cols"] = [{ wch: 12 }, { wch: 12 }, { wch: 90 }];
  XLSX.utils.book_append_sheet(wb, ayuda, "Instrucciones");
  XLSX.writeFile(wb, `${nombreArchivo}.xlsx`);
}

const norm = (v: unknown) =>
  String(v ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase();

type Campo = "codigo" | "materia" | "comision" | "dia" | "desde" | "hasta" | "modalidad" | "docente";

function campoDe(titulo: string): Campo | null {
  const t = norm(titulo);
  if (t.startsWith("codigo")) return "codigo";
  if (t === "materia" || t === "nombre" || t === "asignatura") return "materia";
  if (t.startsWith("comision")) return "comision";
  if (t === "dia") return "dia";
  if (t === "desde" || t === "inicio") return "desde";
  if (t === "hasta" || t === "fin") return "hasta";
  if (t === "modalidad") return "modalidad";
  if (t === "docente" || t === "profesor") return "docente";
  return null;
}

function columnas(rows: Row[]): { fila: number; cols: Partial<Record<Campo, number>> } | null {
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const cols: Partial<Record<Campo, number>> = {};
    rows[i].forEach((v, j) => {
      const c = campoDe(String(v));
      if (c && cols[c] == null) cols[c] = j;
    });
    if (cols.codigo != null && cols.dia != null && cols.desde != null && cols.hasta != null)
      return { fila: i, cols };
  }
  return null;
}

/** ¿Las filas son de la plantilla de horarios (columnas Código, Día, Desde, Hasta)? */
export const esPlantillaOferta = (rows: Row[]) => columnas(rows) != null;

const DIA: Record<string, number> = { lu: 1, ma: 2, mi: 3, ju: 4, vi: 5, sa: 6 };

/** "Lunes", "lu", "LUN" → 1. */
function diaDe(v: string): number | null {
  return DIA[norm(v).slice(0, 2)] ?? null;
}

/** 18, "18", "18:30", "18.30", "18 hs" o una hora de Excel (0.75) → "HH:MM". */
function horaDe(v: unknown): string | null {
  if (typeof v === "number") {
    // Excel guarda las horas como fracción del día.
    const min = v < 1 ? Math.round(v * 24 * 60) : Math.round(v * 60);
    if (min < 0 || min > 24 * 60) return null;
    return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
  }
  const m = norm(v).match(/^(\d{1,2})(?:[:.](\d{2}))?\s*(?:h|hs)?$/);
  if (!m || Number(m[1]) > 24 || Number(m[2] ?? 0) > 59) return null;
  return `${m[1].padStart(2, "0")}:${m[2] ?? "00"}`;
}

/** Lee la plantilla de horarios: agrupa las filas por materia y comisión. */
export function parsePlantillaOferta(rows: Row[]): ResultadoOferta {
  const t = columnas(rows);
  if (!t) return { comisiones: [], problemas: ["No se encontraron las columnas Código, Día, Desde y Hasta."] };
  const get = (r: Row, c: Campo) => (t.cols[c] == null ? "" : r[t.cols[c]!]);
  const txt = (r: Row, c: Campo) => String(get(r, c) ?? "").trim();

  const porClave = new Map<string, ComisionOferta>();
  const problemas: string[] = [];

  rows.slice(t.fila + 1).forEach((r, i) => {
    const fila = t.fila + i + 2; // número de fila en Excel
    const codigo = txt(r, "codigo");
    const diaTxt = txt(r, "dia");
    if (!codigo || !diaTxt) return; // fila vacía o materia que no se dicta
    const materia = txt(r, "materia") || codigo;
    const comision = txt(r, "comision").replace(/^comisi[oó]n\s*/i, "") || "1";
    const modalidad = txt(r, "modalidad");
    const clave = `${codigo}#${comision}`;
    const comisionDe = (): ComisionOferta => {
      const c = porClave.get(clave) ?? { codigo, materia, comision, turno: "", franjas: [] };
      c.docente ||= txt(r, "docente") || undefined;
      c.modalidad ||= modalidad || undefined;
      porClave.set(clave, c);
      return c;
    };

    if (/coordinar/i.test(diaTxt)) {
      comisionDe(); // sin franjas = horario a coordinar
      return;
    }
    const dia = diaDe(diaTxt);
    const inicio = horaDe(get(r, "desde"));
    const fin = horaDe(get(r, "hasta"));
    if (dia == null) {
      problemas.push(`Fila ${fila} (${materia}): día "${diaTxt}" no reconocido.`);
      return;
    }
    if (!inicio || !fin || fin <= inicio) {
      problemas.push(`Fila ${fila} (${materia}): horario "${txt(r, "desde")} a ${txt(r, "hasta")}" no válido.`);
      return;
    }
    const franja: Franja = { dia, inicio, fin, modalidad };
    comisionDe().franjas.push(franja);
  });

  const comisiones = [...porClave.values()];
  for (const c of comisiones) c.franjas.sort((a, b) => a.dia - b.dia || a.inicio.localeCompare(b.inicio));
  return { comisiones, problemas };
}
