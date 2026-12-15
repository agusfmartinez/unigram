// Lectura de PDFs con pdf.js. Se carga con import() dinámico: la librería y su
// worker solo se descargan cuando alguien sube un PDF.

export interface ItemPdf {
  pagina: number;
  x: number;
  y: number;
  texto: string;
}

/** Textos del PDF con su posición, en el orden en que los escribe el documento. */
export async function leerItemsPdf(file: File): Promise<ItemPdf[]> {
  const [pdfjs, { default: workerUrl }] = await Promise.all([
    // Build "legacy": trae polyfills (Promise.withResolvers y otros) para
    // navegadores de celular que todavía no los tienen.
    import("pdfjs-dist/legacy/build/pdf.mjs"),
    import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url"),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const items: ItemPdf[] = [];
  try {
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      for (const it of await textosDePagina(page)) {
        if (!("str" in it)) continue;
        const texto = it.str.trim();
        if (!texto) continue;
        items.push({ pagina: p, x: it.transform[4], y: it.transform[5], texto });
      }
    }
  } finally {
    await doc.destroy();
  }
  return items;
}

type Pagina = Awaited<ReturnType<Awaited<ReturnType<typeof import("pdfjs-dist/legacy/build/pdf.mjs")["getDocument"]>["promise"]>["getPage"]>>;
type ItemTexto = Awaited<ReturnType<Pagina["getTextContent"]>>["items"][number];

/**
 * Igual que page.getTextContent(), pero leyendo el stream con getReader():
 * getTextContent lo recorre con `for await`, y los navegadores de celular
 * viejos no tienen ReadableStream iterable ("t is not async iterable").
 */
async function textosDePagina(page: Pagina): Promise<ItemTexto[]> {
  const reader = page.streamTextContent().getReader();
  const items: ItemTexto[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    items.push(...(value as { items: ItemTexto[] }).items);
  }
  return items;
}

const MINUSCULAS = new Set(["de", "del", "la", "las", "los", "el", "en", "y", "e", "a", "o", "u", "al", "para", "por", "con"]);
const ROMANO = /^(i{1,3}|iv|v|vi{1,3}|ix|x)$/i;

/** "ALGEBRA Y GEOMETRIA ANALITICA II" → "Algebra y Geometria Analitica II". */
export function capitalizar(s: string): string {
  return s
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((w, i) => {
      if (ROMANO.test(w)) return w.toUpperCase();
      if (i > 0 && MINUSCULAS.has(w)) return w;
      return w.charAt(0).toUpperCase() + w.slice(1);
    })
    .join(" ");
}

/** Códigos numéricos sin ceros a la izquierda: "03621" y "3621" son la misma materia. */
export const codigoNumerico = (c: string) => (/^\d+$/.test(c) ? String(Number(c)) : c);
