import type { ComisionOferta, Franja } from "@/types";
import type { Row } from "./xls";

// Lector de la oferta de comisiones (Excel que genera el bot al scrapear la
// inscripción). Una hoja por carrera, una fila por comisión:
//
//   Materia | Código | Comisión | Turno | Horario | Tipo Clase
//   Sistemas operativos | 757 | Comisión 1 | Noche |
//     "Mar 18:00 a 22:00 - Sab 10:00 a 12:00" | "Combinada - Combinada"
//
// Las columnas se buscan por nombre, así un cambio de orden no rompe nada.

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

const DIAS: Record<string, number> = { lun: 1, mar: 2, mie: 3, jue: 4, vie: 5, sab: 6 };

const sinTildes = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "");
const hhmm = (h: string) => {
  const [a, b = "00"] = h.split(":");
  return `${a.padStart(2, "0")}:${b.padStart(2, "0")}`;
};

/** "Mar 18:00 a 22:00" → franja. null si no se entiende. */
function parseFranja(texto: string, modalidad: string): Franja | null {
  const m = sinTildes(texto.trim().toLowerCase()).match(
    /^(lun|mar|mie|jue|vie|sab)\w*\s+(\d{1,2}(?::\d{2})?)\s*a\s*(\d{1,2}(?::\d{2})?)/,
  );
  if (!m) return null;
  return { dia: DIAS[m[1]], inicio: hhmm(m[2]), fin: hhmm(m[3]), modalidad: modalidad.trim() };
}

export interface ResultadoOferta {
  comisiones: ComisionOferta[];
  /** Filas que no se pudieron leer (para mostrarlas al admin). */
  problemas: string[];
}

export function parseComisiones(filas: Row[]): ResultadoOferta {
  const iHeader = filas.findIndex((r) =>
    r.some((c) => /^materia$/i.test(String(c).trim())),
  );
  if (iHeader < 0) return { comisiones: [], problemas: ["No se encontró la fila de títulos (Materia, Código…)."] };

  const head = filas[iHeader].map((c) => sinTildes(String(c).trim().toLowerCase()));
  const col = (...nombres: string[]) => head.findIndex((h) => nombres.some((n) => h.startsWith(n)));
  const c = {
    materia: col("materia"),
    codigo: col("codigo"),
    comision: col("comision"),
    turno: col("turno"),
    horario: col("horario"),
    tipo: col("tipo", "modalidad"),
  };
  if (c.materia < 0 || c.codigo < 0 || c.horario < 0)
    return { comisiones: [], problemas: ["Faltan columnas: se necesitan Materia, Código y Horario."] };

  const comisiones: ComisionOferta[] = [];
  const problemas: string[] = [];
  const vistas = new Set<string>();
  const letras = new Map<string, number>();

  for (const r of filas.slice(iHeader + 1)) {
    const get = (i: number) => (i < 0 ? "" : String(r[i] ?? "").trim());
    const materia = get(c.materia);
    const codigo = get(c.codigo);
    if (!materia && !codigo) continue;

    const comisionRaw = get(c.comision);
    // "Comisión 3" → "3". Los nombres largos (electivas AU) pasan a "A", "B"…
    let comision = comisionRaw.match(/^comisi[oó]n\s+(\S+)$/i)?.[1] ?? "";
    if (!comision) {
      const n = (letras.get(codigo) ?? 0) + 1;
      letras.set(codigo, n);
      comision = String.fromCharCode(64 + n);
    }
    const partes = get(c.horario).split(/\s+-\s+/).filter(Boolean);
    const tipos = get(c.tipo).split(/\s+-\s+/);
    const franjas = partes
      .map((p, i) => parseFranja(p, tipos[i] ?? tipos[0] ?? ""))
      .filter((f): f is Franja => f != null);

    if (!codigo || franjas.length === 0 || franjas.length !== partes.length) {
      problemas.push(`${materia || codigo} · ${comisionRaw || "sin comisión"}: horario "${get(c.horario)}"`);
      if (!codigo || franjas.length === 0) continue;
    }

    const clave = `${codigo}#${comision}`;
    if (vistas.has(clave)) continue;
    vistas.add(clave);
    comisiones.push({ codigo, materia, comision, turno: get(c.turno), franjas });
  }
  return { comisiones, problemas };
}

/** "Oferta Lic. Informática 2C 2026" → "2026-2C". */
export function cuatrimestreDeNombre(nombre: string): string | null {
  const m = nombre.match(/([12])\s*C\s*(20\d\d)/i) ?? nombre.match(/(20\d\d)\s*[-_ ]?\s*([12])\s*C/i);
  if (!m) return null;
  return /^20/.test(m[1]) ? `${m[1]}-${m[2]}C` : `${m[2]}-${m[1]}C`;
}
