import type { ComisionOferta, Franja } from "@/types";
import type { Row } from "./xls";

// Lector de la planilla oficial de horarios (Google Sheet de la facultad,
// descargado como .xlsx). Una hoja por cuatrimestre ("2026 1C"), una fila por
// comisión. Las columnas se buscan por nombre; el formato cambió entre
// cuatrimestres y se aceptan las dos variantes:
//
//   Carrera/s | Código | Materia | Com | Día y Horario | Turno | Modalidad | Docente
//     "Martes 16 a 18hs (V) - Miércoles 16 a 18hs (P)"
//
//   Carrera/s | Código | Materia | Comisión | Día | Horario | Turno | Modalidad | Docente
//     "Lunes / Viernes" + "Lu 9 a 13 / Vi 9 a 11"   ó   "Miércoles" + "8 a 12"
//
// Los horarios están escritos a mano: "18 a 22hs", "18 a 22 hs", "de 18 a 22",
// "(P)" / "(V)" para presencial / virtual. "A coordinar" queda sin franjas.

export interface Hoja {
  nombre: string;
  filas: Row[];
}

/** Lee todas las hojas de un Excel (xlsx se carga on-demand). */
export async function leerHojas(file: File): Promise<Hoja[]> {
  const XLSX = await import("xlsx");
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
  return wb.SheetNames.map((nombre) => ({
    nombre,
    filas: XLSX.utils.sheet_to_json<Row>(wb.Sheets[nombre], { header: 1, defval: "" }),
  }));
}

const DIAS: Record<string, number> = { lu: 1, ma: 2, mi: 3, ju: 4, vi: 5, sa: 6 };
const MODALIDAD: Record<string, string> = { p: "Presencial", v: "Virtual" };

const norm = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const hhmm = (h: string, m?: string) => `${h.padStart(2, "0")}:${m ?? "00"}`;
const RE_DIA = /\b(lu|ma|mi|ju|vi|sa)[a-z]*\b/g;

/** Extrae todas las franjas de un texto libre. */
function parseFranjas(texto: string, modalidadFila: string): Franja[] {
  const t = norm(texto).replace(/\bhs?\b|(\d)hs?\b/g, "$1").replace(/\s+/g, " ");
  const re =
    /\b(lu|ma|mi|ju|vi|sa)[a-z]*\.?\s+(?:de\s+)?(\d{1,2})(?:[:.](\d{2}))?\s*a\s*(\d{1,2})(?:[:.](\d{2}))?(?:\s*\((p|v)\))?/g;
  const out: Franja[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(t)) !== null) {
    out.push({
      dia: DIAS[m[1]],
      inicio: hhmm(m[2], m[3]),
      fin: hhmm(m[4], m[5]),
      modalidad: m[6] ? MODALIDAD[m[6]] : modalidadFila,
    });
  }
  return out;
}

/**
 * Variante con día y horario en columnas separadas. Si el horario ya nombra
 * los días ("Lu 9 a 13 / Vi 9 a 11") alcanza con él; si no ("8 a 12"), se
 * antepone a cada día de la columna Día.
 */
function textoHorario(dia: string, horario: string): string {
  if (!horario) return dia;
  if (norm(horario).match(RE_DIA)) return horario.replace(/\//g, " - ");
  return dia
    .split("/")
    .map((d) => `${d.trim()} ${horario}`)
    .join(" - ");
}

export interface ResultadoOferta {
  comisiones: ComisionOferta[];
  /** Filas que no se pudieron leer del todo (para mostrarlas al admin). */
  problemas: string[];
}

export function parseComisiones(filas: Row[]): ResultadoOferta {
  const iHeader = filas.findIndex((r) => r.some((c) => norm(String(c)) === "materia"));
  if (iHeader < 0)
    return { comisiones: [], problemas: ["No se encontró la fila de títulos (Código, Materia…)."] };

  const head = filas[iHeader].map((c) => norm(String(c)));
  const col = (...nombres: string[]) => head.findIndex((h) => nombres.some((n) => h.startsWith(n)));
  const c = {
    codigo: col("codigo"),
    materia: col("materia"),
    comision: col("com"),
    dia: col("dia"),
    horario: col("horario"),
    turno: col("turno"),
    modalidad: col("modalidad", "tipo"),
    docente: col("docente", "profesor"),
  };
  if (c.codigo < 0 || c.materia < 0 || c.dia < 0)
    return { comisiones: [], problemas: ["Faltan columnas: se necesitan Código, Materia y Día."] };

  const comisiones: ComisionOferta[] = [];
  const problemas: string[] = [];
  const vistas = new Set<string>();

  for (const r of filas.slice(iHeader + 1)) {
    const get = (i: number) => (i < 0 ? "" : String(r[i] ?? "").trim());
    const codigo = get(c.codigo);
    const materia = get(c.materia);
    if (!codigo || !materia) continue;

    const comision = get(c.comision).replace(/^comisi[oó]n\s*/i, "") || "1";
    const clave = `${codigo}#${comision}`;
    if (vistas.has(clave)) continue; // misma comisión listada para otra carrera
    vistas.add(clave);

    // En la variante "Día y Horario" la columna Día es la única (horario = -1).
    const texto = c.horario >= 0 ? textoHorario(get(c.dia), get(c.horario)) : get(c.dia);
    const modalidad = get(c.modalidad);
    const franjas = parseFranjas(texto, modalidad);
    const diasNombrados = (norm(texto).match(RE_DIA) ?? []).length;

    if (franjas.length === 0 && !/coordinar/i.test(texto)) {
      problemas.push(`${materia} · Com. ${comision}: "${texto || "sin horario"}"`);
    } else if (franjas.length < diasNombrados) {
      problemas.push(`${materia} · Com. ${comision}: "${texto}" (se leyó en parte)`);
    }

    comisiones.push({
      codigo,
      materia,
      comision,
      turno: get(c.turno),
      franjas,
      docente: get(c.docente) || undefined,
      modalidad: modalidad || undefined,
    });
  }
  return { comisiones, problemas };
}

/** Normaliza un código para cruzar oferta ↔ plan: "004" y "4" son el mismo. */
export const claveCodigo = (codigo: string) =>
  /^\d+$/.test(codigo) ? String(Number(codigo)) : codigo.toUpperCase();

/** "2026 1C", "1C 2026", "Oferta 2C 2026" → "2026-1C". */
export function cuatrimestreDeNombre(nombre: string): string | null {
  const a = nombre.match(/(20\d\d)\s*[-_ ]?\s*([12])\s*C\b/i);
  if (a) return `${a[1]}-${a[2]}C`;
  const b = nombre.match(/\b([12])\s*C\s*[-_ ]?\s*(20\d\d)/i);
  return b ? `${b[2]}-${b[1]}C` : null;
}
