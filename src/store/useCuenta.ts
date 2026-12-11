import { create } from "zustand";

// Estado de la cuenta y de la sincronización con Firebase, solo para la UI.
// El SDK de Firebase vive en `@/lib/nube` y se carga recién con import()
// dinámico: sin sesión ni configuración, no entra al bundle inicial.

/** ¿Hay credenciales de Firebase configuradas? Si no, la UI de cuenta se oculta. */
export const hayFirebase = Boolean(
  import.meta.env.VITE_FIREBASE_API_KEY &&
    import.meta.env.VITE_FIREBASE_PROJECT_ID &&
    import.meta.env.VITE_FIREBASE_APP_ID,
);

export interface UsuarioCuenta {
  uid: string;
  nombre: string;
  email: string;
  foto: string | null;
}

export type EstadoSync =
  | "desconectado" // sin sesión
  | "cargando" // sesión abierta, esperando la primera respuesta de la nube
  | "conflicto" // hay datos distintos en el dispositivo y en la nube: decide el usuario
  | "guardando" // hay escrituras sin confirmar por el servidor
  | "sincronizado"
  | "error";

/** Resumen de un lado del conflicto, para mostrarlo en el diálogo. */
export interface ResumenDatos {
  carreras: string[];
  materias: number;
  historia: number;
  updatedAt: string;
}

export interface Conflicto {
  local: ResumenDatos;
  nube: ResumenDatos;
}

interface CuentaState {
  /** True cuando Firebase ya resolvió si había una sesión guardada. */
  listo: boolean;
  usuario: UsuarioCuenta | null;
  estado: EstadoSync;
  error: string | null;
  conflicto: Conflicto | null;
  /** Rol admin (doc `admins/{uid}` en Firestore): edita el catálogo de planes. */
  esAdmin: boolean;
}

export const useCuenta = create<CuentaState>()(() => ({
  listo: !hayFirebase,
  usuario: null,
  estado: "desconectado",
  error: null,
  conflicto: null,
  esAdmin: false,
}));

const nube = () => import("@/lib/nube");

/** Arranca Firebase Auth en segundo plano (restaura la sesión si había). */
export function iniciarCuenta(): void {
  if (!hayFirebase) return;
  nube()
    .then((m) => m.iniciar())
    .catch((e) => useCuenta.setState({ listo: true, estado: "error", error: String(e) }));
}

export async function entrar(): Promise<void> {
  useCuenta.setState({ error: null });
  const m = await nube();
  await m.entrar();
}

export async function salir(): Promise<void> {
  const m = await nube();
  await m.salir();
}

/** Resuelve el conflicto del primer login: conservar la nube o este dispositivo. */
export async function resolverConflicto(gana: "nube" | "local"): Promise<void> {
  const m = await nube();
  await m.resolverConflicto(gana);
}
