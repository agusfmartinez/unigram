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
// - "Por años": "TITULO: <CARRERA>", secciones "AÑO: 1º" y tabla CODIGO |
//   MATERIA | 1º C / 2ª C | Cursada | CORRELATIVAS ("H0201-H0013"). Una línea
//   "Título de …" en el medio del plan marca un título intermedio: cuentan las
//   materias de los años anteriores. Al final, la lista de materias electivas.

export async function parsePlanPdf(file: File): Promise<PlanParseResult> {
  return planDesdeItems(await leerItemsPdf(file));
}

/** Elige el formato por la cabecera. Separado de la lectura para probarlo. */
export function planDesdeItems(items: ItemPdf[]): PlanParseResult {
  if (items.some((it) => /^PLAN:\s*\(\d+\)/i.test(it.texto))) return planReporte(items);
  if (items.some((it) => /^materias correlativas$/i.test(it.texto))) return planPublicado(items);
  if (items.some((it) => RE_ANIO.test(it.texto)) && items.some((it) => /^t[ií]tulo:/i.test(it.texto)))
    return planPorAnios(items);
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

const RE_ANIO = /^a[ñn]o:\s*(\d)/i;
const RE_TITULO = /^t[ií]tulo de\s+(.+?)(\s+[–-]\s+R\.?M\.?.*)?$/i;

function planPorAnios(items: ItemPdf[]): PlanParseResult {
  const titulo = items.find((it) => /^t[ií]tulo:/i.test(it.texto))!;
  const nombreCarrera = titulo.texto.replace(/^t[ií]tulo:\s*/i, "");
  const ajuste = items.map((it) => it.texto.match(/\b(?:ajuste|plan)\s+(\d{4})\b/i)).find(Boolean);

  // Columnas, por los títulos de la tabla.
  const xDe = (re: RegExp, def: number) => items.find((it) => re.test(it.texto))?.x ?? def;
  const xMateria = xDe(/^materia$/i, 200);
  const xCursada = xDe(/^cursada$/i, 426);
  const xCorr = xDe(/^correlativas$/i, 478);
  const corteCodigo = 95;
  const finNombre = xDe(/^1º\s*c$/i, 344) - 4; // las columnas de "*" (1º C / 2ª C)
  const corteCursada = xCursada - 25;
  const corteCorr = (xCursada + xCorr) / 2 + 10;
  void xMateria;

  // Recorrido en orden de lectura, para saber el año y la sección de cada texto.
  const orden = [...items].sort((a, b) => a.pagina - b.pagina || b.y - a.y || a.x - b.x);
  type Seccion = "tabla" | "electivas";
  const meta = new Map<ItemPdf, { anio: number | null; seccion: Seccion }>();
  let anio: number | null = null;
  let seccion: Seccion = "tabla";
  const titulos: { anio: number | null; nombre: string }[] = [];
  for (const it of orden) {
    const a = it.texto.match(RE_ANIO);
    if (a) anio = Number(a[1]);
    else if (/^materias electivas$/i.test(it.texto)) seccion = "electivas";
    const t = it.texto.match(RE_TITULO);
    if (t && seccion === "tabla") titulos.push({ anio, nombre: t[1] });
    meta.set(it, { anio, seccion });
  }

  const ignorar = (t: string) =>
    RE_ANIO.test(t) ||
    RE_TITULO.test(t) ||
    /^(total de horas|\(\*\)|del plan de estudios|materias electivas|electivas de|se cursan|c[oó]digos?$|asignatura$|materia$|correlativas$|cursada$)/i.test(t) ||
    /^\(final obligatorio\)$/i.test(t);

  interface Fila {
    item: ItemPdf;
    codigo: string;
    anio: number | null;
    seccion: Seccion;
    nombre: { y: number; x: number; texto: string }[];
    periodo: string;
    correlativas: string;
  }
  const esCodigo = (t: string) => /^[A-Z]{1,3}\s?\d{3,5}$/.test(t) || /^\d{3,6}$/.test(t);
  const filas: Fila[] = orden
    .filter((it) => it.x < corteCodigo && it.x > 45 && (esCodigo(it.texto) || it.texto === "*"))
    .map((it) => ({
      item: it,
      codigo: it.texto.replace(/\s+/g, ""),
      anio: meta.get(it)!.anio,
      seccion: meta.get(it)!.seccion,
      nombre: [],
      periodo: "",
      correlativas: "",
    }));
  if (filas.length === 0) throw new Error("no encontré materias en el PDF");

  // Cada texto va a la fila más cerca en altura (misma página y sección, a
  // menos de un renglón y medio: los nombres largos ocupan dos).
  for (const it of orden) {
    if (it.x < corteCodigo || ignorar(it.texto)) continue;
    const m = meta.get(it)!;
    let mejor: Fila | null = null;
    for (const f of filas) {
      if (f.item.pagina !== it.pagina || f.seccion !== m.seccion) continue;
      if (!mejor || Math.abs(f.item.y - it.y) < Math.abs(mejor.item.y - it.y)) mejor = f;
    }
    if (!mejor || Math.abs(mejor.item.y - it.y) > 12) continue;
    if (m.seccion === "electivas") {
      // Lista de electivas: código | asignatura | correlativas (texto libre).
      if (it.x < 300) mejor.nombre.push({ y: it.y, x: it.x, texto: it.texto });
      else mejor.correlativas += " " + it.texto;
    } else if (it.x < finNombre) mejor.nombre.push({ y: it.y, x: it.x, texto: it.texto });
    else if (it.x >= corteCursada && it.x < corteCorr) mejor.periodo ||= it.texto;
    else if (it.x >= corteCorr) mejor.correlativas += " " + it.texto;
  }

  const limpiarNombre = (partes: Fila["nombre"]) =>
    partes
      .sort((a, b) => b.y - a.y || a.x - b.x)
      .map((p) => p.texto)
      .join(" ")
      .replace(/\(final obligatorio\)/gi, "")
      .replace(/\s\(\d\)/g, "") // llamadas a notas: "Materia Electiva (1)"
      .replace(/(\p{L})-\s+(\p{L})/gu, "$1-$2") // palabra cortada: "Socio- educacional"
      .replace(/\s+-\s*$/, "")
      .replace(/\s+/g, " ")
      .trim();
  const periodoDe = (t: string) =>
    /^1/.test(t) ? "1er cuatrimestre" : /^2/.test(t) ? "2do cuatrimestre" : /anual/i.test(t) ? "Anual" : "";

  // Título intermedio: el primero de los "Título de …" que no es el último.
  const anioIntermedio = titulos.length > 1 ? titulos[0].anio : null;

  const materias: Materia[] = [];
  const correlatividades: Record<string, string[]> = {};
  const vistos = new Set<string>();
  const porAnios: { codigo: string; texto: string }[] = [];
  let electivas = 0;
  for (const f of filas) {
    const nombre = limpiarNombre(f.nombre);
    if (!nombre) continue;
    let codigo = f.codigo;
    if (codigo === "*") codigo = `ELECTIVA-${f.anio ?? ++electivas}`; // lugar para una electiva
    if (vistos.has(codigo)) continue;
    vistos.add(codigo);
    const principal = f.seccion === "tabla";
    const m = materiaBase(codigo, "", principal ? f.anio : null);
    materias.push({
      ...m,
      nombre: f.codigo === "*" ? `${nombre} · ${f.anio}° año` : nombre,
      periodo: periodoDe(f.periodo),
      esPrincipal: principal,
      tituloIntermedio: principal && anioIntermedio != null && f.anio != null && f.anio <= anioIntermedio,
    });
    const corr = [...f.correlativas.matchAll(/\b([A-Z]{1,3})\s?(\d{3,5})\b/g)]
      .map((x) => x[1] + x[2])
      .filter((c) => c !== codigo);
    if (corr.length > 0) correlatividades[codigo] = [...new Set(corr)];
    else if (f.correlativas.trim()) porAnios.push({ codigo, texto: f.correlativas });
  }

  // Correlativas por años ("Todo 1º y 2º", "1º a 4º año", "1ºAño al 1º C de
  // 4ºAño"): todas las materias del plan de esos años (y cuatrimestre).
  for (const { codigo, texto } of porAnios) {
    const r = anosCorrelativos(texto);
    if (!r) continue;
    const corr = materias
      .filter(
        (m) =>
          m.esPrincipal &&
          m.codigo !== codigo &&
          m.anio != null &&
          (r.anios.includes(m.anio) || (m.anio === r.hasta?.anio && cuatriNum(m.periodo) <= r.hasta.cuatri)),
      )
      .map((m) => m.codigo);
    if (corr.length > 0) correlatividades[codigo] = corr;
  }
  // Se dejan solo las del final de cada cadena: si una materia del grupo ya es
  // correlativa (directa o indirecta) de otra del grupo, pedirla es redundante.
  // Mismo requisito, muchas menos flechas en el mapa.
  const completas = { ...correlatividades };
  const previas = new Map<string, Set<string>>();
  const todasLasPrevias = (c: string): Set<string> => {
    const ya = previas.get(c);
    if (ya) return ya;
    const out = new Set<string>();
    previas.set(c, out); // corta ciclos
    for (const d of completas[c] ?? []) {
      out.add(d);
      for (const e of todasLasPrevias(d)) out.add(e);
    }
    return out;
  };
  for (const { codigo } of porAnios) {
    const lista = completas[codigo];
    if (!lista) continue;
    correlatividades[codigo] = lista.filter(
      (c) => !lista.some((d) => d !== c && todasLasPrevias(d).has(c)),
    );
  }

  return {
    carrera: {
      nombre: capitalizar(nombreCarrera),
      codigo: "",
      version: ajuste?.[1] ?? "",
      universidad: "", // la pone quien sube el plan (formulario o admin)
      materias,
    },
    alumno: null,
    correlatividades,
  };
}

const cuatriNum = (periodo: string) => (/^1/.test(periodo) ? 1 : /^2/.test(periodo) ? 2 : 3);

/**
 * Lee correlativas escritas por años. "Todo 1º y 2º" → [1, 2];
 * "Todo 1º, 2º y 3º" → [1, 2, 3]; "1º a 4º año" → [1, 2, 3, 4];
 * "1ºAño al 1º C de 4ºAño" → [1, 2, 3] y el 1er cuatrimestre de 4º.
 */
export function anosCorrelativos(
  texto: string,
): { anios: number[]; hasta?: { anio: number; cuatri: number } } | null {
  const t = texto.replace(/\s+/g, " ").trim();
  const hasta = t.match(/(\d)\s*º?\s*a[ñn]o\s+al\s+(\d)\s*º?\s*c(?:uatrimestre)?\s+de\s+(\d)\s*º?\s*a[ñn]o/i);
  if (hasta) {
    const [desde, cuatri, anio] = [Number(hasta[1]), Number(hasta[2]), Number(hasta[3])];
    return { anios: rango(desde, anio - 1), hasta: { anio, cuatri } };
  }
  const entre = t.match(/(\d)\s*º?\s*(?:a[ñn]o)?\s+a\s+(\d)\s*º/i);
  if (entre) return { anios: rango(Number(entre[1]), Number(entre[2])) };
  const sueltos = [...t.matchAll(/(\d)\s*º/g)].map((m) => Number(m[1]));
  return sueltos.length > 0 && /todo|a[ñn]o/i.test(t) ? { anios: sueltos } : null;
}
const rango = (a: number, b: number) => Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => a + i);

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
