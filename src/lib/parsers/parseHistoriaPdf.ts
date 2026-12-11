import type { Alumno, EntradaHistoria } from "@/types";
import type { HistoriaParseResult } from "./parseHistoriaAcademica";
import { capitalizar, codigoNumerico, leerItemsPdf } from "./pdf";

/**
 * Historia académica en PDF (formato UNLAM): "Alumno: APELLIDO, NOMBRE",
 * "Nro Documento: N" y una tabla Nº | Origen | Código | Nombre | Acta /
 * Resolución | Fecha | Nota. El nombre puede ocupar dos renglones. Lista solo
 * lo aprobado (examen, promoción o equivalencia), incluidas las materias del
 * plan anterior: las que no estén en el plan actual simplemente no cruzan.
 */
export async function parseHistoriaPdf(file: File): Promise<HistoriaParseResult> {
  const items = await leerItemsPdf(file);

  let alumno: Alumno | null = null;
  const nombreAlumno = items.find((it) => /^alumno:/i.test(it.texto))?.texto.replace(/^alumno:\s*/i, "");
  const documento = items.find((it) => /^nro\.? documento:/i.test(it.texto))?.texto.replace(/^nro\.? documento:\s*/i, "");
  if (nombreAlumno) {
    // "MARTINEZ, AGUSTIN FELIX" → "Agustin Felix Martinez"
    const [apellido, nombres] = nombreAlumno.split(",").map((s) => s.trim());
    alumno = { nombre: capitalizar(nombres ? `${nombres} ${apellido}` : apellido), legajo: documento?.trim() ?? "" };
  }

  // Columnas por la posición de los títulos (o la de este formato si faltan).
  const xDe = (re: RegExp, def: number) => items.find((it) => re.test(it.texto))?.x ?? def;
  const xOrigen = xDe(/^origen$/i, 69);
  const xCodigo = xDe(/^c[oó]digo$/i, 130);
  const xActa = Math.min(xDe(/^acta/i, 392), xDe(/^resoluci[oó]n$/i, 392));
  const xNota = xDe(/^nota$/i, 533);

  type Fila = { origen: string; codigo: string; nombre: string[]; acta: string; fecha: string; nota: string };
  const filas: Fila[] = [];
  let enTabla = false;
  for (const it of items) {
    const t = it.texto;
    if (/^nota$/i.test(t)) {
      enTabla = true;
      continue;
    }
    if (!enTabla || /^p[aá]gina \d/i.test(t)) continue;

    if (it.x < xOrigen - 15 && /^\d+$/.test(t)) {
      filas.push({ origen: "", codigo: "", nombre: [], acta: "", fecha: "", nota: "" });
      continue;
    }
    const f = filas[filas.length - 1];
    if (!f) continue;
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(t)) f.fecha = t;
    else if (it.x >= xNota - 15) f.nota = t;
    else if (it.x >= xActa - 15) f.acta = t;
    else if (!f.codigo && it.x >= xCodigo - 15 && /^\d{3,6}$/.test(t)) f.codigo = codigoNumerico(t);
    else if (!f.codigo && it.x < xCodigo - 15) f.origen = t;
    else f.nombre.push(t);
  }

  const entradas: EntradaHistoria[] = filas
    .filter((f) => f.codigo)
    .map((f) => {
      const nombre = capitalizar(f.nombre.join(" "));
      const n = parseInt(f.nota, 10);
      const notaNum = Number.isNaN(n) ? null : n;
      const equivalencia = /equivalencia/i.test(f.origen);
      return {
        actividad: `${nombre} (${f.codigo})`,
        nombre,
        codigo: f.codigo,
        fecha: f.fecha,
        tipo: f.origen,
        nota: f.nota,
        notaNum,
        resultado: notaNum != null ? (notaNum >= 4 ? "Aprobado" : "Desaprobado") : equivalencia ? "Equivalencia" : "Aprobado",
      };
    });

  return { entradas, alumno };
}
