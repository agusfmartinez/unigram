import type { Materia, PlanParseResult } from "@/types";
import { capitalizar, codigoNumerico, leerItemsPdf, type ItemPdf } from "./pdf";

// Planes de estudio en PDF. Se reconocen dos formatos:
//
// - "Reporte del SIU": cabecera "PLAN: (201232) INGENIERIA EN INFORMATICA" y
//   tabla Código | Descripción | Correlativas ("(3681)(3682)"). Sin años.
// - "Plan de Estudios" (el publicado en la web de la universidad): cabecera
//   "Carrera (201) - NOMBRE", "Plan/Versión (2) - 2023-2" y tabla Código |
//   Materia | Año | Materias Correlativas | H.Sem | H.Tot. Las correlativas van
//   "03621 - 03629" y pueden ocupar varios renglones (y seguir en la página
//   siguiente); el renglón que sigue termina en "-".

export async function parsePlanPdf(file: File): Promise<PlanParseResult> {
  return planDesdeItems(await leerItemsPdf(file));
}

/** Elige el formato por la cabecera. Separado de la lectura para probarlo. */
export function planDesdeItems(items: ItemPdf[]): PlanParseResult {
  if (items.some((it) => /^PLAN:\s*\(\d+\)/i.test(it.texto))) return planReporte(items);
  if (items.some((it) => /^materias correlativas$/i.test(it.texto))) return planPublicado(items);
  throw new Error(
    "no reconozco el formato de este PDF. Probá con la plantilla Excel (\"Descargar plantilla\").",
  );
}

const materiaBase = (codigo: string, nombre: string, anio: number | null): Materia => ({
  id: codigo,
  codigo,
  nombre: capitalizar(nombre),
  tipo: "materia",
  anio,
  periodo: "",
  nota: null,
  estado: "pendiente",
  origen: "",
  creditos: 0,
  modulo: "",
  esPrincipal: true,
  tituloIntermedio: false,
});

const codigosEn = (t: string) => [...t.matchAll(/\d{3,6}/g)].map((m) => codigoNumerico(m[0]));

function planPublicado(items: ItemPdf[]): PlanParseResult {
  // Cabecera: el valor está a la derecha de su etiqueta, en el mismo renglón.
  const valorDe = (re: RegExp) => {
    const et = items.find((it) => re.test(it.texto));
    if (!et) return "";
    return (
      items
        .filter((it) => it.pagina === et.pagina && Math.abs(it.y - et.y) < 3 && it.x > et.x)
        .sort((a, b) => a.x - b.x)[0]?.texto ?? ""
    );
  };
  const carrera = valorDe(/^carrera$/i).match(/^\((\w+)\)\s*-\s*(.+)$/);
  if (!carrera) throw new Error("no encontré el nombre de la carrera en la cabecera del PDF");
  const version = valorDe(/^plan\/versi[oó]n$/i).match(/^\((\w+)\)\s*-\s*(.+)$/);

  // Columnas, por los títulos de la tabla.
  const xDe = (re: RegExp, def: number) => items.find((it) => re.test(it.texto))?.x ?? def;
  const xAnio = xDe(/^a[ñn]o$/i, 312);
  const xCorr = xDe(/^materias correlativas$/i, 362);
  const xHoras = xDe(/^h\.?\s*sem$/i, 498);
  const corteCodigo = xDe(/^c[oó]digo$/i, 24) + 36;
  const corteNombre = xAnio - 6;
  const corteAnio = (xAnio + xCorr) / 2 - 10;
  const corteCorr = xHoras - 4;

  const cabecera = /^(plan de estudios|carrera|duraci[oó]n|plan\/versi[oó]n|modalidad:?|cantidad de materias|estado (versi[oó]n|plan)|c[oó]digo|materia|a[ñn]o|materias correlativas|h\.?\s*(sem|tot)|p[aá]gina \d.*|fecha de impresi[oó]n.*)$/i;
  const deTabla = items.filter((it) => {
    if (cabecera.test(it.texto)) return false;
    // Lo de la cabecera de cada página queda arriba de los títulos de la tabla.
    const titulos = items.find((t) => t.pagina === it.pagina && /^c[oó]digo$/i.test(t.texto));
    return !titulos || it.y < titulos.y - 4;
  });

  interface Fila {
    pagina: number;
    y: number;
    codigo: string;
    anio: number | null;
    nombre: { y: number; texto: string }[];
    correlativas: string[];
  }
  const filas: Fila[] = deTabla
    .filter((it) => it.x < corteCodigo && /^\d{3,6}$/.test(it.texto))
    .map((it) => ({ pagina: it.pagina, y: it.y, codigo: codigoNumerico(it.texto), anio: null, nombre: [], correlativas: [] }));
  if (filas.length === 0) throw new Error("no encontré materias en el PDF");

  // Cada texto va a la fila de su página con el código más cerca en altura.
  const filaCercana = (pagina: number, y: number) => {
    let mejor: Fila | null = null;
    for (const f of filas)
      if (f.pagina === pagina && (!mejor || Math.abs(f.y - y) < Math.abs(mejor.y - y))) mejor = f;
    return mejor;
  };

  const renglonesCorr: { pagina: number; y: number; texto: string }[] = [];
  for (const it of deTabla) {
    if (it.x < corteCodigo) continue;
    if (it.x < corteNombre) filaCercana(it.pagina, it.y)?.nombre.push({ y: it.y, texto: it.texto });
    else if (it.x < corteAnio) {
      const f = filaCercana(it.pagina, it.y);
      if (f && /^\d{1,2}$/.test(it.texto)) f.anio = Number(it.texto);
    } else if (it.x < corteCorr && /\d/.test(it.texto))
      // "---" = sin correlativas: no cuenta (y no encadena con el renglón siguiente).
      renglonesCorr.push({ pagina: it.pagina, y: it.y, texto: it.texto });
  }

  // Correlativas: renglones encadenados mientras terminen en "-" (también de
  // una página a la siguiente). El grupo va a la fila más cerca de los
  // renglones que tiene en su primera página.
  renglonesCorr.sort((a, b) => a.pagina - b.pagina || b.y - a.y);
  let grupo: typeof renglonesCorr = [];
  const cerrar = () => {
    if (grupo.length === 0) return;
    const pag = grupo[0].pagina;
    const ys = grupo.filter((r) => r.pagina === pag).map((r) => r.y);
    const f = filaCercana(pag, (Math.max(...ys) + Math.min(...ys)) / 2);
    f?.correlativas.push(...grupo.flatMap((r) => codigosEn(r.texto)));
    grupo = [];
  };
  for (const r of renglonesCorr) {
    grupo.push(r);
    if (!/\d\s*-\s*$/.test(r.texto)) cerrar();
  }
  cerrar();

  const vistos = new Set<string>();
  const materias: Materia[] = [];
  const correlatividades: Record<string, string[]> = {};
  for (const f of filas) {
    if (vistos.has(f.codigo) || f.nombre.length === 0) continue;
    vistos.add(f.codigo);
    const nombre = f.nombre
      .sort((a, b) => b.y - a.y)
      .map((n) => n.texto)
      .join(" ");
    materias.push(materiaBase(f.codigo, nombre, f.anio));
    const corr = [...new Set(f.correlativas)].filter((c) => c !== f.codigo);
    if (corr.length > 0) correlatividades[f.codigo] = corr;
  }

  return {
    carrera: {
      nombre: capitalizar(carrera[2].trim()),
      codigo: carrera[1],
      version: version?.[2].trim() || version?.[1] || carrera[1],
      universidad: "", // la pone quien sube el plan (formulario o admin)
      materias,
    },
    alumno: null,
    correlatividades,
  };
}

function planReporte(items: ItemPdf[]): PlanParseResult {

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
    materias.push(materiaBase(f.codigo, f.nombre.join(" "), null));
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
