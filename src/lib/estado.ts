import type { EstadoMateria, Nota } from "@/types";

/** Color (CSS var) para una nota, para usar en style inline / SVG. */
export function notaColorVar(nota: Nota | number | null | undefined): string {
  if (nota === null || nota === undefined) return "var(--pendiente)";
  if (typeof nota === "string") return "var(--warning)"; // "C"
  if (nota >= 9) return "var(--aprobado)";
  if (nota >= 7) return "var(--en-curso)";
  if (nota >= 6) return "var(--warning)";
  return "var(--chart-red)";
}

/**
 * Redondeo de promedios: ≥ .5 sube, ≤ .4 baja (redondeo estándar al entero).
 */
export const redondearPromedio = (n: number): number => Math.round(n);

/** Lo que se puede ir escribiendo en un campo de nota: hasta 10, con 2 decimales. */
export const notaEnEdicion = (s: string, conC = false): boolean => {
  const t = s.trim();
  if (conC && /^c$/i.test(t)) return true;
  if (!/^\d{0,2}([.,]\d{0,2})?$/.test(t)) return false;
  const n = parseFloat(t.replace(",", "."));
  return Number.isNaN(n) || n <= 10;
};

/** Nota terminada de escribir: vacía, o entre 1 y 10 (o "C" si se acepta). */
export const notaValida = (s: string, conC = false): boolean => {
  const t = s.trim();
  if (t === "" || (conC && /^c$/i.test(t))) return true;
  const n = parseFloat(t.replace(",", "."));
  return /^\d{1,2}([.,]\d{1,2})?$/.test(t) && n >= 1 && n <= 10;
};

/** Color del promedio: menor a 7 en rojo, si no verde. */
export const colorPromedio = (n: number): string =>
  n < 7 ? "var(--chart-red)" : "var(--aprobado)";

export interface EstadoMeta {
  label: string;
  /** clases tailwind para el <Badge> */
  className: string;
  /** color CSS var (para SVG / gráficos) */
  color: string;
}

export function estadoMeta(estado: EstadoMateria): EstadoMeta {
  switch (estado) {
    case "aprobado":
      return {
        label: "✓ Aprobado",
        className: "bg-aprobado/15 text-aprobado border-aprobado/20",
        color: "var(--aprobado)",
      };
    case "en_curso":
      return {
        label: "● En curso",
        className: "bg-en-curso/15 text-en-curso border-en-curso/20",
        color: "var(--en-curso)",
      };
    case "regularizada":
      return {
        label: "◐ Regularizada",
        className: "bg-regularizada/15 text-regularizada border-regularizada/20",
        color: "var(--regularizada)",
      };
    case "equivalencia":
      return {
        label: "≈ Equivalencia",
        className: "bg-warning/15 text-warning border-warning/20",
        color: "var(--warning)",
      };
    default:
      return {
        label: "○ Pendiente",
        className: "bg-pendiente/15 text-pendiente border-pendiente/20",
        color: "var(--pendiente)",
      };
  }
}

/** Una materia cuenta como cumplida si está aprobada o dada por equivalencia. */
export function estaAprobada(estado: EstadoMateria): boolean {
  return estado === "aprobado" || estado === "equivalencia";
}

/**
 * Cuenta como correlativa cumplida para cursar: aprobada, por equivalencia o
 * regularizada (con el final pendiente se puede cursar la siguiente).
 */
export function habilitaCursar(estado: EstadoMateria): boolean {
  return estaAprobada(estado) || estado === "regularizada";
}

/** Nota con la que se aprueba un final. */
export const NOTA_APROBACION_FINAL = 4;

export const ESTADOS: EstadoMateria[] = ["pendiente", "en_curso", "regularizada", "aprobado", "equivalencia"];
