// Ayudas para mostrar el calendario académico de la universidad.

import type { EventoAcademico, TipoEventoAcademico, Universidad } from "@/types";

/**
 * Página oficial del calendario, de las universidades cuyo formato sabemos
 * leer (ver `parsers/parseCalendario`). Clave: id o sigla en minúsculas.
 */
const PAGINAS: Record<string, string> = {
  unlam: "https://www.unlam.edu.ar/calendario-academico/",
  unahur: "https://unahur.edu.ar/calendario-academico/",
};

export function paginaCalendario(u: Universidad | undefined): string | undefined {
  if (!u) return undefined;
  return PAGINAS[u.id.toLowerCase()] ?? PAGINAS[u.sigla.trim().toLowerCase()];
}

/** Hoy en YYYY-MM-DD (hora local). */
export function hoyIso(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const MESES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

const partes = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return { y, m, d };
};

/** "2026-07-27".."2026-07-30" → "27 al 30 de julio"; un día → "27 de julio". */
export function fechaEvento(e: Pick<EventoAcademico, "desde" | "hasta">, conAnio = false): string {
  const a = partes(e.desde);
  const b = partes(e.hasta);
  const anio = (y: number) => (conAnio ? ` de ${y}` : "");
  if (e.desde === e.hasta) return `${a.d} de ${MESES[a.m - 1]}${anio(a.y)}`;
  if (a.m === b.m && a.y === b.y) return `${a.d} al ${b.d} de ${MESES[b.m - 1]}${anio(b.y)}`;
  if (a.y === b.y) return `${a.d} de ${MESES[a.m - 1]} al ${b.d} de ${MESES[b.m - 1]}${anio(b.y)}`;
  return `${a.d} de ${MESES[a.m - 1]} de ${a.y} al ${b.d} de ${MESES[b.m - 1]} de ${b.y}`;
}

/** Días desde hoy hasta que empieza (negativo = ya empezó). */
export function diasHasta(iso: string, hoy = hoyIso()): number {
  const t = (s: string) => {
    const { y, m, d } = partes(s);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((t(iso) - t(hoy)) / 86_400_000);
}

/** "Hoy", "Mañana", "En 5 días", "En curso". */
export function cuandoEs(e: EventoAcademico, hoy = hoyIso()): string {
  if (e.desde <= hoy && e.hasta >= hoy) return e.desde === e.hasta ? "Hoy" : "En curso";
  const n = diasHasta(e.desde, hoy);
  return n === 1 ? "Mañana" : `En ${n} días`;
}

/** Los que todavía no terminaron, por fecha. */
export const proximos = (eventos: EventoAcademico[], n: number, hoy = hoyIso()) =>
  eventos.filter((e) => e.hasta >= hoy).slice(0, n);

export const NOMBRE_TIPO: Record<TipoEventoAcademico, string> = {
  inscripcion: "Inscripción",
  verificacion: "Verificación",
  clases: "Clases",
  examenes: "Exámenes",
  ingreso: "Ingreso",
  tramite: "Trámite",
};

export interface CuatrimestreCalendario {
  nombre: string; // "Primer Cuatrimestre 2027"
  inicio: string; // DD/MM/YYYY
  fin: string; // DD/MM/YYYY
}

const aDdmm = (iso: string) => iso.split("-").reverse().join("/");

/**
 * Cuatrimestres del calendario académico con su inicio y fin de clases, los
 * que todavía no terminaron (el que está en curso primero). Sirve para
 * completar las fechas del cuatrimestre sin cargarlas a mano.
 */
export function cuatrimestresDelCalendario(
  eventos: EventoAcademico[],
  hoy = hoyIso(),
): CuatrimestreCalendario[] {
  const porSeccion = new Map<string, { inicio?: string; fin?: string }>();
  for (const e of eventos) {
    if (e.tipo !== "clases" || !/cuatrimestre|verano/i.test(e.seccion) || /ingresantes/i.test(e.titulo)) continue;
    if (e.departamentos.includes("Escuelas")) continue;
    const s = porSeccion.get(e.seccion) ?? {};
    if (/^inicio/i.test(e.titulo)) s.inicio = s.inicio && s.inicio < e.desde ? s.inicio : e.desde;
    else if (/^finaliz/i.test(e.titulo)) s.fin = s.fin && s.fin > e.hasta ? s.fin : e.hasta;
    porSeccion.set(e.seccion, s);
  }
  return [...porSeccion.entries()]
    .filter((x): x is [string, { inicio: string; fin: string }] => !!x[1].inicio && !!x[1].fin)
    .filter(([, s]) => s.fin >= hoy)
    .sort((a, b) => a[1].inicio.localeCompare(b[1].inicio))
    .map(([seccion, s]) => ({
      nombre: seccion.replace(/\s*[-–]\s*curso de verano.*$/i, " (verano)"),
      inicio: aDdmm(s.inicio),
      fin: aDdmm(s.fin),
    }));
}
