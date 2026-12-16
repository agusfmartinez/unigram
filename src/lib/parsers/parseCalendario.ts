// Calendario académico de la universidad, leído de su página oficial.
//
// La UNLaM lo publica en un acordeón: cada sección ("Segundo Cuatrimestre
// 2026", "Instancia Diciembre 2026"…) tiene una tabla Actividad → Fechas. El
// HTML trae todas las secciones aunque estén cerradas. La UNAHUR, en bloques
// con un título (<h4>) y tablas Actividad → Fechas, bajo el año (<h1>).
//
// La página la lee el navegador del alumno (la de la UNLaM está detrás de
// Cloudflare y no se puede bajar desde un servidor), de dos formas:
//   - el marcador "Sincronizar" (bookmarklet): corre en la página de la
//     universidad y abre Unigram con las secciones en el #hash;
//   - la página guardada con Ctrl+S (.html), que se sube acá.
// Las dos usan `extraerSecciones` y después `eventosDeSecciones`.

import type { EventoAcademico, TipoEventoAcademico, TurnoDni } from "@/types";

export interface SeccionCalendario {
  titulo: string;
  /** Filas de la tabla, celda por celda (los <br> quedan como saltos de línea). */
  filas: string[][];
}

/**
 * Secciones del acordeón con sus tablas. AUTOCONTENIDA: no usa nada de afuera
 * porque el marcador la copia con toString() y la corre en la página de la
 * universidad.
 */
export function extraerSecciones(raiz: ParentNode): SeccionCalendario[] {
  const texto = (el: Element): string => {
    const c = el.cloneNode(true) as Element;
    c.querySelectorAll("br").forEach((b) => b.replaceWith("\n"));
    return (c.textContent || "")
      .replace(/[ \t ]+/g, " ")
      .replace(/ *\n */g, "\n")
      .trim();
  };
  const filasDe = (el: Element): string[][] => {
    const filas: string[][] = [];
    el.querySelectorAll("tr").forEach((tr) => {
      const celdas = Array.from(tr.querySelectorAll("th,td")).map(texto);
      if (celdas.length >= 2) filas.push(celdas);
    });
    return filas;
  };
  const out: SeccionCalendario[] = [];
  // UNLaM: acordeón.
  raiz.querySelectorAll(".accordion-section").forEach((s) => {
    const t = s.querySelector(".accordion-title");
    const c = s.querySelector(".accordion-content");
    const filas = c ? filasDe(c) : [];
    if (t && filas.length) out.push({ titulo: texto(t), filas });
  });
  if (out.length) return out;
  // UNAHUR: bajo "CALENDARIO ACADÉMICO 2026", bloques de una fila cada uno;
  // el que trae título (<h4>) abre una sección y los siguientes se le suman.
  let anio = "";
  let actual: SeccionCalendario | null = null;
  raiz.querySelectorAll("h1, .et_pb_blurb_container").forEach((el) => {
    if (el.tagName.toUpperCase() === "H1") {
      const m = (el.textContent || "").match(/\b(20\d{2})\b/);
      if (m) anio = m[1];
      actual = null;
      return;
    }
    const t = el.querySelector("h2,h3,h4,h5");
    if (t) {
      const titulo = texto(t);
      actual = { titulo: /\b20\d{2}\b/.test(titulo) || !anio ? titulo : `${titulo} ${anio}`, filas: [] };
      out.push(actual);
    }
    if (actual) actual.filas.push(...filasDe(el));
  });
  return out.filter((x) => x.filas.length > 0);
}

/** Secciones de una página guardada (.html). */
export function seccionesDeHtml(html: string): SeccionCalendario[] {
  return extraerSecciones(new DOMParser().parseFromString(html, "text/html"));
}

/**
 * Código del marcador. Lee el calendario de la página abierta y vuelve a
 * Unigram (`origen`) con las secciones en el hash: solo el calendario, que es
 * público; nada de la sesión del alumno.
 */
export function codigoMarcador(origen: string): string {
  const js =
    `(()=>{const s=(${extraerSecciones.toString()})(document);` +
    `if(!s.length){alert("No encontré el calendario en esta página. Abrí el calendario académico y volvé a tocar el marcador.");return}` +
    `location.href=${JSON.stringify(origen + "/#calendario=")}+encodeURIComponent(JSON.stringify({fuente:location.href,secciones:s}))})()`;
  return "javascript:" + encodeURIComponent(js);
}

/** Lo que trae el hash al volver del marcador, o null. */
export function leerHash(hash: string): { fuente: string; secciones: SeccionCalendario[] } | null {
  const m = hash.match(/^#calendario=(.+)$/s);
  if (!m) return null;
  try {
    const d = JSON.parse(decodeURIComponent(m[1]));
    if (!Array.isArray(d?.secciones)) return null;
    const secciones = (d.secciones as unknown[])
      .filter(
        (s): s is SeccionCalendario =>
          typeof (s as SeccionCalendario)?.titulo === "string" &&
          Array.isArray((s as SeccionCalendario).filas),
      )
      .map((s) => ({
        titulo: s.titulo,
        filas: s.filas.filter(Array.isArray).map((f) => f.map((c) => String(c))),
      }));
    return { fuente: typeof d.fuente === "string" ? d.fuente : "", secciones };
  } catch {
    return null;
  }
}

// ─── Del texto a los eventos ────────────────────────────────────────────────

const MESES: Record<string, number> = {
  enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8,
  septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12,
};

const iso = (y: number, m: number, d: number) =>
  `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

// El año puede venir con "de" o sin ("1 de agosto 2026").
const RANGO =
  /(\d{1,2})(?:\s+de\s+([a-z]+))?(?:\s+(?:de\s+)?(\d{4}))?\s+(?:al|y|a)\s+(\d{1,2})\s+de\s+([a-z]+)(?:\s+(?:de\s+)?(\d{4}))?/i;
const DIA = /(\d{1,2})\s+de\s+([a-z]+)(?:\s+(?:de\s+)?(\d{4}))?/i;

/**
 * Fechas de una celda: "24 de julio de 2026", "27 de julio al 30 de julio de
 * 2026", "14 al 17 de diciembre de 2026", "12 y 13 de noviembre de 2026…". Lo
 * que sigue a la fecha es el horario. Sin año, el de la sección.
 */
export function leerFechas(
  celda: string,
  anioSeccion: number | null,
): { desde: string; hasta: string; resto: string } | null {
  const r = celda.match(RANGO);
  if (r && MESES[r[5].toLowerCase()] && (!r[2] || MESES[r[2].toLowerCase()])) {
    const mh = MESES[r[5].toLowerCase()];
    const md = r[2] ? MESES[r[2].toLowerCase()] : mh;
    const yh = r[6] ? +r[6] : r[3] ? +r[3] : anioSeccion;
    if (!yh) return null;
    // "28 de diciembre al 5 de enero de 2027": el desde es del año anterior.
    const yd = r[3] ? +r[3] : md > mh ? yh - 1 : yh;
    return {
      desde: iso(yd, md, +r[1]),
      hasta: iso(yh, mh, +r[4]),
      resto: celda.slice((r.index ?? 0) + r[0].length),
    };
  }
  const d = celda.match(DIA);
  if (d && MESES[d[2].toLowerCase()]) {
    const y = d[3] ? +d[3] : anioSeccion;
    if (!y) return null;
    const f = iso(y, MESES[d[2].toLowerCase()], +d[1]);
    return { desde: f, hasta: f, resto: celda.slice((d.index ?? 0) + d[0].length) };
  }
  return null;
}

/** Lo que queda después de la fecha: horario general o turnos por DNI. */
export function leerHorario(resto: string): { horario?: string; turnos?: TurnoDni[] } {
  const limpio = resto
    .replace(/^[\s.,;:-]+/, "")
    .replace(/^de\s+(?=\d)/i, "")
    .trim();
  if (!limpio) return {};
  if (!/DNI\s+(par|impar)/i.test(limpio)) {
    const horario = limpio
      .replace(/\s*\n\s*/g, " · ")
      .replace(/^de\s+(?=\d)/i, "")
      .replace(/\.$/, "")
      .trim();
    return horario ? { horario } : {};
  }
  const turnos: TurnoDni[] = [];
  for (const pieza of limpio.split(/(?=DNI\s+(?:par|impar)|Todos\b)/i)) {
    const m = pieza.match(/^(?:DNI\s+(par|impar)|Todos(?:\s+los\s+DNI)?)\s*:?\s*(.+)$/is);
    if (!m) continue;
    const horario = m[2].replace(/[\s|.]+$/, "").replace(/\s+/g, " ").trim();
    if (horario) turnos.push({ dni: m[1] ? (m[1].toLowerCase() as "par" | "impar") : "todos", horario });
  }
  return turnos.length ? { turnos } : {};
}

function tipoDe(titulo: string, seccion: string): TipoEventoAcademico {
  if (/ingres(o|antes)/i.test(seccion)) return "ingreso";
  if (/verificaci/i.test(titulo)) return "verificacion";
  // Avisos y trámites que nombran la inscripción pero no son para anotarse.
  if (/^(publicaci|sistema de inscripci|solicitud)/i.test(titulo)) return "tramite";
  if (/inscripci|repechaje/i.test(titulo)) return "inscripcion";
  if (/^(inicio|finalizaci)/i.test(titulo)) return "clases";
  if (/ex[aá]men/i.test(titulo)) return "examenes";
  return "tramite";
}

const ES_DEPTO = /^(dpto\.?|departamento\b)/i;
const TODOS_DEPTOS = /^todos los departamentos/i;
/** Escuelas y posgrado de la UNLaM: no les tocan a los alumnos de los departamentos. */
const ES_ESCUELA = /\b(EFC|APM|EAM[A-Z]?|Posgrado|Escuelas?)\b/;

/** Pasa las secciones a eventos. Las filas sin fecha se descartan. */
export function eventosDeSecciones(secciones: SeccionCalendario[]): EventoAcademico[] {
  const eventos: EventoAcademico[] = [];
  for (const s of secciones) {
    const seccion = s.titulo.replace(/\s+/g, " ").trim();
    const anio = seccion.match(/\b(20\d{2})\b/);
    const anioSeccion = anio ? +anio[1] : null;
    // Actividad de las filas "Dpto. X" que siguen ("Inscripción a materias").
    let grupo = "";
    for (let i = 0; i < s.filas.length; i++) {
      const [actividadCruda, fechaCruda] = s.filas[i];
      const actividad = actividadCruda.replace(/\s+/g, " ").trim();
      const f = leerFechas(fechaCruda, anioSeccion);
      if (!f) continue;

      const deptoFila = ES_DEPTO.test(actividad);
      const todos = TODOS_DEPTOS.test(actividad);
      const siguienteEsDepto = ES_DEPTO.test((s.filas[i + 1]?.[0] ?? "").trim());
      const porDeptos = / departamentos$/i.test(actividad);

      let titulo = actividad;
      let departamentos: string[] = [];
      if (deptoFila || todos) {
        titulo = grupo || "Inscripción a materias";
        if (todos) titulo += " (todos los departamentos)";
        else
          departamentos = actividadCruda
            .split(/Dpto\.\s*|Departamento de\s*/i)
            .map((d) => d.replace(/\s+/g, " ").trim())
            .filter(Boolean);
      } else {
        if (porDeptos) {
          titulo = actividad.replace(/ departamentos$/i, "");
          grupo = titulo;
          // El rango general ("27 al 30 de julio") se repite fila por fila con
          // los turnos de cada departamento: queda solo el detalle.
          if (siguienteEsDepto) continue;
        } else if (ES_ESCUELA.test(actividad)) {
          departamentos = ["Escuelas"];
        }
      }

      const tipo = tipoDe(titulo, seccion);
      // "Desarrollo del Primer Cuatrimestre 2027: 29 de marzo al 17 de julio"
      // (UNAHUR): inicio y fin de clases, como en las demás.
      if (/^desarrollo de(l| la)\b/i.test(titulo) && tipo !== "ingreso" && f.desde !== f.hasta) {
        const base = { seccion, tipo: "clases" as const, departamentos };
        eventos.push({ ...base, titulo: "Inicio de clases", desde: f.desde, hasta: f.desde });
        eventos.push({ ...base, titulo: "Finalización de clases", desde: f.hasta, hasta: f.hasta });
        continue;
      }
      // Los trámites dicen solo a quién aplican ("Todas las carreras de
      // grado"): el qué está en el nombre de la sección.
      if (tipo === "tramite") titulo = `${seccion}: ${titulo}`;
      else if (/^ex[aá]menes$/i.test(titulo)) titulo = "Exámenes finales";

      eventos.push({
        titulo,
        seccion,
        tipo,
        desde: f.desde,
        hasta: f.hasta,
        departamentos,
        ...leerHorario(f.resto),
      });
    }
  }
  return eventos.sort((a, b) => a.desde.localeCompare(b.desde));
}

// ─── Para mostrar ───────────────────────────────────────────────────────────

const sinTildes = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "");
const VACIAS = new Set(["de", "del", "la", "las", "los", "y", "e", "en", "dpto", "depto", "dto", "departamento"]);
const palabras = (s: string) =>
  sinTildes(s.toLowerCase())
    .split(/[^a-z]+/)
    .filter((w) => w.length > 1 && !VACIAS.has(w));

/**
 * ¿El departamento del calendario es el de la facultad del plan? Compara por
 * palabras, en los dos sentidos: "Ingeniería e Investigaciones Tecnológicas"
 * coincide con "Departamento de Ingeniería e Investigaciones Tecnológicas" y
 * con "Dto. Ingeniería".
 */
export function mismoDepartamento(delCalendario: string, facultad: string): boolean {
  const a = palabras(delCalendario);
  const b = palabras(facultad);
  if (!a.length || !b.length) return false;
  const contiene = (x: string[], y: string[]) => x.every((w) => y.includes(w));
  return contiene(a, b) || contiene(b, a);
}

/**
 * Lo que le importa a un alumno: la inscripción a materias de su departamento,
 * la inscripción a finales y el inicio y fin de clases. Lo demás (mesas,
 * verificaciones, trámites, escuelas, ingreso) queda guardado pero no se muestra.
 *
 * Inscripción: si el calendario indica el día de su departamento, solo ese
 * (sin el día "todos los departamentos" de esa sección); si no lo indica (lo
 * que todavía no está desglosado), la general. Si la facultad no coincide con
 * ningún departamento del calendario (otra forma de escribirla), van todos
 * los días.
 */
export function eventosPara(eventos: EventoAcademico[], facultad: string | undefined): EventoAcademico[] {
  const utiles = eventos.filter(
    (e) =>
      (e.tipo === "inscripcion" || e.tipo === "clases") &&
      !e.departamentos.includes("Escuelas") &&
      !/ingresantes/i.test(e.titulo),
  );
  const esMio = (e: EventoAcademico) =>
    !!facultad && e.departamentos.some((d) => mismoDepartamento(d, facultad));
  // "Inicio de clases" hay varios al año: se aclara de qué cuatrimestre.
  const conCuatri = (e: EventoAcademico, extra = ""): EventoAcademico => ({
    ...e,
    titulo: `${tituloCorto(e.titulo)}${extra} · ${cuatrimestreCorto(e.seccion)}`,
  });
  if (!utiles.some(esMio))
    // Sin saber su departamento: cada día de inscripción dice de cuál es.
    return utiles.map((e) =>
      conCuatri(e, e.departamentos.length ? ` (${e.departamentos.join(", ")})` : ""),
    );
  const seccionesConDiaPropio = new Set(utiles.filter(esMio).map((e) => e.seccion));
  return utiles
    .filter((e) =>
      e.departamentos.length > 0
        ? esMio(e)
        : !(/todos los departamentos/i.test(e.titulo) && seccionesConDiaPropio.has(e.seccion)),
    )
    .map((e) => conCuatri(e));
}

/** "Inscripción a exámenes finales, libres y acreditaciones" → "Inscripción a finales". */
const tituloCorto = (t: string) => {
  // UNAHUR: "Preinscripción a materias Primer Cuatrimestre 2027 para
  // estudiantes" → "Inscripción a materias" (el cuatrimestre va aparte).
  if (/^(pre)?inscripci[oó]n a materias/i.test(t) && !/ingresantes/i.test(t)) return "Inscripción a materias";
  if (/^repechaje/i.test(t)) return "Repechaje de inscripción a materias";
  if (!/inscripci.*ex[aá]men/i.test(t)) return t;
  // "Inscripción a exámenes finales octubre" (UNAHUR) → "… de octubre".
  const mes = t.match(/finales\s+(?:de\s+)?(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)/i);
  return mes ? `Inscripción a finales de ${mes[1].toLowerCase()}` : "Inscripción a finales";
};

/**
 * "Tercer Cuatrimestre 2026 - Curso de verano 2027" → "curso de verano";
 * "Instancia Febrero-Marzo 2027" → "turno febrero-marzo".
 */
function cuatrimestreCorto(seccion: string): string {
  const instancia = seccion.match(/instancia\s+([a-z\u00c0-\u00ff-]+)/i);
  if (instancia) return `turno ${instancia[1].toLowerCase()}`;
  if (/verano/i.test(seccion)) return "curso de verano";
  if (/primer/i.test(seccion)) return "1er cuatrimestre";
  if (/segundo/i.test(seccion)) return "2do cuatrimestre";
  return seccion;
}

/** Horario que le toca según la paridad del DNI (o todos los turnos si no la eligió). */
export function horarioPara(e: EventoAcademico, paridad: "par" | "impar" | null): string | undefined {
  // "Inicio: 10 h. Finalización: 18 h" → "10 a 18 h" (se corrige al mostrar:
  // así sirve también para lo ya publicado).
  if (!e.turnos?.length)
    return e.horario?.replace(/^inicio:\s*(\d+)\s*h\.?\s*finalizaci[oó]n:\s*(\d+)\s*h\.?$/i, "$1 a $2 h");
  const elegidos = paridad ? e.turnos.filter((t) => t.dni === paridad || t.dni === "todos") : e.turnos;
  return elegidos
    .map((t) => `${t.dni === "todos" ? "Todos" : `DNI ${t.dni}`}: ${t.horario}`)
    .join(" · ");
}
