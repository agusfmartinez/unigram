/**
 * ¿La materia pertenece a un título intermedio? Se deduce del módulo que trae
 * el XLS del SIU ("Tecnicatura…", "Título intermedio…"). Si el archivo no lo
 * distingue, se marca en la columna "Título intermedio" de la plantilla o a
 * mano desde el editor ✏ de cada materia.
 */
export function esTituloIntermedio(modulo: string): boolean {
  const m = modulo.toLowerCase();
  return (
    m.includes("tecnicatura") ||
    m.includes("técnico") ||
    m.includes("tecnico") ||
    m.includes("título intermedio") ||
    m.includes("titulo intermedio")
  );
}
