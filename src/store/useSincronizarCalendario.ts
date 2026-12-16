import { create } from "zustand";
import type { SeccionCalendario } from "@/lib/parsers/parseCalendario";

// Diálogo "Sincronizar calendario académico", uno solo para toda la app: se
// abre desde el Calendario, desde el panel de admin o al volver del marcador
// (#calendario=…, que puede caer en cualquier página).

export interface DatosMarcador {
  fuente: string;
  secciones: SeccionCalendario[];
}

interface Estado {
  abierto: boolean;
  /** Lo que trajo el marcador, si volvió de ahí. */
  inicial: DatosMarcador | null;
  /** Universidad elegida (el admin puede elegir cualquiera). */
  uniId: string | null;
}

export const useSincronizarCalendario = create<Estado>()(() => ({
  abierto: false,
  inicial: null,
  uniId: null,
}));

// El marcador sale de Unigram y vuelve: la universidad elegida se recuerda en
// la pestaña para que al volver siga elegida.
const CLAVE = "unigram-calendario-uni";

export function abrirSincronizar(uniId?: string) {
  if (uniId) sessionStorage.setItem(CLAVE, uniId);
  useSincronizarCalendario.setState({
    abierto: true,
    inicial: null,
    uniId: uniId ?? sessionStorage.getItem(CLAVE),
  });
}

export function recibirMarcador(inicial: DatosMarcador) {
  useSincronizarCalendario.setState({ abierto: true, inicial, uniId: sessionStorage.getItem(CLAVE) });
}

export function cerrarSincronizar() {
  useSincronizarCalendario.setState({ abierto: false, inicial: null });
}

/** El admin elige de qué universidad es el calendario. */
export function elegirUniversidad(uniId: string) {
  sessionStorage.setItem(CLAVE, uniId);
  useSincronizarCalendario.setState({ uniId });
}
