import type { EntradaHistoria } from "@/types";
import type { HistoriaParseResult } from "./parseHistoriaAcademica";

// Historia académica exportada en CSV, una fila por evaluación (UdeMM):
//   "Código Mataria";"Materia";"Fecha Examen";"Tipo Evaluacion";"Nota";"Aprobado";…
// Tipos: "Primer Parcial", "Segundo Parcial", "Recuperatorio Parcial 2", "Final"…
// Se agrupa por materia: un final (o promoción / equivalencia) aprobado = materia
// aprobada con esa nota; si solo hay parciales, queda en curso. Las notas de los
// parciales no se pasan, porque para la app una nota significa materia aprobada.
// El CSV se lee a mano: pasarlo por el lector de Excel convertiría "05/12/2026"
// en fecha (con mes y día cruzados) y "8.8" en número según el idioma.

const norm = (v: string) =>
  v
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase();

/** Separa un CSV con comillas; detecta ";" , "," o tabulación por la cabecera. */
export function leerCsv(texto: string): string[][] {
  const limpio = texto.replace(/^﻿/, "");
  const primera = limpio.slice(0, limpio.search(/\r?\n|$/));
  const sep = [";", "\t", ","].reduce((a, b) => (primera.split(b).length > primera.split(a).length ? b : a));
  const filas: string[][] = [];
  let fila: string[] = [];
  let campo = "";
  let comillas = false;
  for (let i = 0; i < limpio.length; i++) {
    const ch = limpio[i];
    if (comillas) {
      if (ch === '"' && limpio[i + 1] === '"') {
        campo += '"';
        i++;
      } else if (ch === '"') comillas = false;
      else campo += ch;
    } else if (ch === '"') comillas = true;
    else if (ch === sep) {
      fila.push(campo);
      campo = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && limpio[i + 1] === "\n") i++;
      fila.push(campo);
      filas.push(fila);
      fila = [];
      campo = "";
    } else campo += ch;
  }
  if (campo || fila.length) {
    fila.push(campo);
    filas.push(fila);
  }
  return filas.filter((f) => f.some((c) => c.trim()));
}

interface Columnas {
  codigo: number;
  materia: number;
  fecha: number;
  tipo: number;
  nota: number;
  aprobado: number;
}

function columnas(cabecera: string[]): Columnas | null {
  const t = cabecera.map(norm);
  const c: Columnas = {
    codigo: t.findIndex((x) => x.startsWith("codigo")),
    materia: t.findIndex((x) => x === "materia" || x === "nombre" || x === "actividad"),
    fecha: t.findIndex((x) => x.startsWith("fecha")),
    tipo: t.findIndex((x) => x.startsWith("tipo")),
    nota: t.findIndex((x) => x === "nota"),
    aprobado: t.findIndex((x) => x.startsWith("aprobad") || x === "resultado"),
  };
  return c.codigo >= 0 && c.materia >= 0 && c.tipo >= 0 && c.aprobado >= 0 ? c : null;
}

/** "8.8" / "9,88" → número de 1 a 10, o null. */
function notaDe(v: string): number | null {
  const n = Number(v.trim().replace(",", "."));
  return v.trim() && Number.isFinite(n) && n >= 1 && n <= 10 ? n : null;
}

const fechaKey = (f: string) => f.split("/").reverse().join("");

export async function parseHistoriaCsv(file: File): Promise<HistoriaParseResult> {
  const filas = leerCsv(await file.text());
  const iCab = filas.findIndex((f) => columnas(f) != null);
  if (iCab < 0)
    throw new Error(
      "no reconozco este CSV: tiene que tener columnas de código, materia, tipo de evaluación y aprobado.",
    );
  const c = columnas(filas[iCab])!;
  const val = (f: string[], i: number) => (i >= 0 ? (f[i] ?? "").trim() : "");

  const porMateria = new Map<string, { nombre: string; fecha: string; final?: { fecha: string; nota: number | null; equiv: boolean } }>();
  for (const f of filas.slice(iCab + 1)) {
    const codigo = val(f, c.codigo);
    if (!codigo) continue;
    const fecha = val(f, c.fecha);
    const tipo = norm(val(f, c.tipo));
    const aprobado = /^(si|s|aprobad|promocion)/.test(norm(val(f, c.aprobado)));
    const m = porMateria.get(codigo) ?? { nombre: val(f, c.materia) || codigo, fecha: "" };
    if (fechaKey(fecha) > fechaKey(m.fecha)) m.fecha = fecha;
    const cierra = /final|promoc|equival|libre/.test(tipo);
    if (cierra && aprobado && (!m.final || fechaKey(fecha) > fechaKey(m.final.fecha)))
      m.final = { fecha, nota: notaDe(val(f, c.nota)), equiv: tipo.includes("equival") };
    porMateria.set(codigo, m);
  }

  const entradas: EntradaHistoria[] = [];
  for (const [codigo, m] of porMateria) {
    const base = { actividad: `${m.nombre} (${codigo})`, nombre: m.nombre, codigo };
    if (m.final?.equiv) {
      entradas.push({ ...base, fecha: m.final.fecha, tipo: "Equivalencia", nota: "", notaNum: null, resultado: "Equivalencia" });
    } else if (m.final) {
      const { nota } = m.final;
      entradas.push({
        ...base,
        fecha: m.final.fecha,
        tipo: "Examen",
        nota: nota != null ? String(nota) : "Aprobado",
        notaNum: nota,
        resultado: "Aprobado",
      });
    } else {
      entradas.push({ ...base, fecha: m.fecha, tipo: "En curso", nota: "", notaNum: null, resultado: "En curso" });
    }
  }
  if (!entradas.length) throw new Error("el CSV no tiene materias.");
  return { entradas, alumno: null, avisos: [] };
}
