// Sincronización con Firebase (Auth con Google + Firestore). Este módulo se
// carga con import() dinámico desde `@/store/useCuenta`: así el SDK no entra
// al bundle inicial y la app sigue andando 100% local sin cuenta.
//
// Modelo en Firestore (cada usuario es dueño de su rama, ver firestore.rules):
//
//   usuarios/{uid}                    → { alumno, updatedAt, version }
//   usuarios/{uid}/carreras/{id}      → Carrera (plan + estados + cursadas)
//   usuarios/{uid}/datos/historia     → { entradas: EntradaHistoria[] }
//   usuarios/{uid}/datos/oferta       → { json: string }  (filas crudas del XLS)
//
// Un doc por carrera: editar una no pisa la otra entre dispositivos.
//
// Flujo:
// - El store local (zustand + localStorage) sigue siendo la fuente para la UI.
// - Cambios locales → debounce → se escribe solo lo que difiere de la nube.
// - Cambios remotos (onSnapshot) → se aplican al store si no hay cambios
//   locales pendientes de subir.
// - Primer login en un dispositivo con datos distintos a la nube → el usuario
//   elige qué conservar (nunca se pisa en silencio).

import { initializeApp } from "firebase/app";
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth";
import {
  collection,
  doc,
  initializeFirestore,
  onSnapshot,
  persistentLocalCache,
  persistentMultipleTabManager,
  waitForPendingWrites,
  writeBatch,
  type Unsubscribe,
} from "firebase/firestore";
import { normalizarCarrera, useAppStore } from "@/store/useAppStore";
import { useCuenta, type ResumenDatos } from "@/store/useCuenta";
import type { Alumno, Carrera, EntradaHistoria, MateriaOferta } from "@/types";

const app = initializeApp({
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
});
const auth = getAuth(app);
// Caché persistente: anda sin señal y encola escrituras hasta que vuelve la
// conexión. `ignoreUndefinedProperties`: los campos opcionales vacíos no se guardan.
const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
  ignoreUndefinedProperties: true,
});

const DEBOUNCE_MS = 800;
const VERSION = 1;
/** Marca local: este dispositivo ya quedó sincronizado con esta cuenta. */
const CLAVE_MARCA = "unigram-sync";

// ─── Utilidades ──────────────────────────────────────────────────────────────

/** JSON con claves ordenadas: Firestore no conserva el orden de las claves. */
function canon(x: unknown): string {
  return JSON.stringify(x, (_k, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, (v as Record<string, unknown>)[k]]))
      : v,
  );
}

interface Marca {
  uid: string;
  updatedAt: string;
}
function leerMarca(): Marca | null {
  try {
    return JSON.parse(localStorage.getItem(CLAVE_MARCA) ?? "null");
  } catch {
    return null;
  }
}
function guardarMarca(uid: string, updatedAt: string) {
  try {
    localStorage.setItem(CLAVE_MARCA, JSON.stringify({ uid, updatedAt }));
  } catch {
    /* storage no disponible */
  }
}
function borrarMarca() {
  try {
    localStorage.removeItem(CLAVE_MARCA);
  } catch {
    /* storage no disponible */
  }
}

// ─── Estado de la sesión de sync ─────────────────────────────────────────────

type Fuente = "usuario" | "carreras" | "datos";
const FUENTES: Fuente[] = ["usuario", "carreras", "datos"];

interface Valor<T> {
  obj: T;
  canon: string;
}

interface Sesion {
  uid: string;
  cortes: Unsubscribe[];
  timer: ReturnType<typeof setTimeout> | null;
  /** Lotes enviados todavía sin confirmar por el servidor. */
  enVuelo: number;
  reconciliado: boolean;
  enConflicto: boolean;
  recibido: Set<Fuente>;
  delServidor: Set<Fuente>;
  pendientes: Record<Fuente, boolean>;
  /** Lo que hay (o habrá, tras escribir) en la nube. */
  nube: {
    usuario: { alumno: Alumno | null; updatedAt: string } | null;
    carreras: Map<string, Valor<Carrera>>;
    historia: Valor<EntradaHistoria[]> | null;
    oferta: Valor<MateriaOferta[]> | null;
  };
}

let sesion: Sesion | null = null;
/** True mientras se escribe en el store lo que vino de la nube (evita ecos). */
let aplicando = false;
let iniciado = false;

const refs = (uid: string) => ({
  usuario: doc(db, "usuarios", uid),
  carreras: collection(db, "usuarios", uid, "carreras"),
  carrera: (id: string) => doc(db, "usuarios", uid, "carreras", id),
  historia: doc(db, "usuarios", uid, "datos", "historia"),
  oferta: doc(db, "usuarios", uid, "datos", "oferta"),
  datos: collection(db, "usuarios", uid, "datos"),
});

function setEstado(estado: ReturnType<typeof useCuenta.getState>["estado"], error: string | null = null) {
  useCuenta.setState({ estado, error });
}

// ─── Local ⇄ nube ────────────────────────────────────────────────────────────

function local() {
  const s = useAppStore.getState();
  return { carreras: s.carreras, historia: s.historia, oferta: s.oferta, alumno: s.alumno, updatedAt: s.updatedAt };
}

const localVacio = () => {
  const l = local();
  return l.carreras.length === 0 && l.historia.length === 0;
};

function nubeVacia(s: Sesion): boolean {
  return !s.nube.usuario && s.nube.carreras.size === 0 && !s.nube.historia && !s.nube.oferta;
}

/** ¿Local y nube tienen exactamente los mismos datos? */
function iguales(s: Sesion): boolean {
  const l = local();
  if (l.carreras.length !== s.nube.carreras.size) return false;
  for (const c of l.carreras) if (s.nube.carreras.get(c.id)?.canon !== canon(c)) return false;
  return (
    canon(l.historia) === (s.nube.historia?.canon ?? canon([])) &&
    canon(l.oferta) === (s.nube.oferta?.canon ?? canon([])) &&
    canon(l.alumno) === canon(s.nube.usuario?.alumno ?? null)
  );
}

function resumen(
  carreras: Carrera[],
  historia: EntradaHistoria[],
  updatedAt: string,
): ResumenDatos {
  return {
    carreras: carreras.map((c) => c.nombre),
    materias: carreras.reduce(
      (n, c) => n + c.materias.filter((m) => m.estado === "aprobado" || m.estado === "equivalencia").length,
      0,
    ),
    historia: historia.length,
    updatedAt,
  };
}

function programar() {
  const s = sesion;
  if (!s || !s.reconciliado) return;
  if (s.timer) clearTimeout(s.timer);
  s.timer = setTimeout(subir, DEBOUNCE_MS);
}

/** Sube a Firestore solo lo que difiere de la nube, en un único lote. */
function subir() {
  const s = sesion;
  if (!s) return;
  s.timer = null;
  const r = refs(s.uid);
  const l = local();
  const lote = writeBatch(db);
  let cambios = 0;

  const ids = new Set<string>();
  for (const c of l.carreras) {
    ids.add(c.id);
    const cc = canon(c);
    if (s.nube.carreras.get(c.id)?.canon !== cc) {
      lote.set(r.carrera(c.id), c);
      s.nube.carreras.set(c.id, { obj: c, canon: cc });
      cambios++;
    }
  }
  for (const id of [...s.nube.carreras.keys()]) {
    if (!ids.has(id)) {
      lote.delete(r.carrera(id));
      s.nube.carreras.delete(id);
      cambios++;
    }
  }

  const ch = canon(l.historia);
  if ((s.nube.historia?.canon ?? canon([])) !== ch) {
    lote.set(r.historia, { entradas: l.historia });
    s.nube.historia = { obj: l.historia, canon: ch };
    cambios++;
  }

  const co = canon(l.oferta);
  if ((s.nube.oferta?.canon ?? canon([])) !== co) {
    // La oferta trae columnas crudas del XLS con claves arbitrarias: va como texto.
    lote.set(r.oferta, { json: JSON.stringify(l.oferta) });
    s.nube.oferta = { obj: l.oferta, canon: co };
    cambios++;
  }

  const alumnoCambio = canon(l.alumno) !== canon(s.nube.usuario?.alumno ?? null);
  if (cambios === 0 && !alumnoCambio) {
    if (s.enVuelo === 0) setEstado("sincronizado");
    return;
  }
  const usuarioDoc = { alumno: l.alumno ?? null, updatedAt: l.updatedAt, version: VERSION };
  lote.set(r.usuario, usuarioDoc);
  s.nube.usuario = { alumno: usuarioDoc.alumno, updatedAt: usuarioDoc.updatedAt };

  s.enVuelo++;
  setEstado("guardando");
  const uid = s.uid;
  lote
    .commit()
    .then(() => {
      if (sesion !== s) return;
      s.enVuelo--;
      guardarMarca(uid, l.updatedAt);
      if (s.enVuelo === 0 && !s.timer) setEstado("sincronizado");
    })
    .catch((e: Error) => {
      if (sesion !== s) return;
      s.enVuelo--;
      setEstado("error", "No se pudieron guardar los cambios en la nube: " + e.message);
    });
}

/** Lleva al store lo que hay en la nube (solo lo que difiere). */
function aplicarNube(forzar = false) {
  const s = sesion;
  if (!s) return;
  // Cambios locales sin subir o escrituras sin confirmar: gana lo local.
  if (!forzar && (s.timer || FUENTES.some((f) => s.pendientes[f]))) return;

  const st = useAppStore.getState();
  const patch: Partial<ReturnType<typeof useAppStore.getState>> = {};

  const locales = new Map(st.carreras.map((c) => [c.id, c]));
  const difCarreras =
    st.carreras.length !== s.nube.carreras.size ||
    st.carreras.some((c) => s.nube.carreras.get(c.id)?.canon !== canon(c));
  if (difCarreras) {
    // Respeta el orden local; las carreras nuevas van al final.
    const orden = [
      ...st.carreras.map((c) => c.id).filter((id) => s.nube.carreras.has(id)),
      ...[...s.nube.carreras.keys()].filter((id) => !locales.has(id)),
    ];
    // La historia de la nube (si llegó) completa materias nuevas de la plantilla.
    const historiaRef = s.nube.historia?.obj ?? st.historia;
    patch.carreras = orden.map((id) => normalizarCarrera(s.nube.carreras.get(id)!.obj, historiaRef));
    if (!patch.carreras.some((c) => c.id === st.carreraActivaId)) {
      patch.carreraActivaId = patch.carreras[0]?.id ?? null;
    }
  }

  const historia = s.nube.historia?.obj ?? [];
  if (canon(st.historia) !== canon(historia)) patch.historia = historia;
  const oferta = s.nube.oferta?.obj ?? [];
  if (canon(st.oferta) !== canon(oferta)) patch.oferta = oferta;
  const alumno = s.nube.usuario?.alumno ?? null;
  if (canon(st.alumno) !== canon(alumno)) patch.alumno = alumno;

  if (Object.keys(patch).length > 0) {
    patch.updatedAt = s.nube.usuario?.updatedAt || st.updatedAt;
    if (patch.carreras?.length) patch.seedLoaded = true;
    aplicando = true;
    try {
      useAppStore.setState(patch);
    } finally {
      aplicando = false;
    }
  }
  guardarMarca(s.uid, useAppStore.getState().updatedAt);
  // Normalizar pudo completar datos (ej. nombres anteriores): subirlos.
  programar();
}

/** Primera respuesta de la nube: decide quién gana. */
function reconciliar() {
  const s = sesion;
  if (!s || s.reconciliado || s.enConflicto) return;
  if (!FUENTES.every((f) => s.recibido.has(f))) return;

  const marca = leerMarca();
  if (marca?.uid === s.uid) {
    // Este dispositivo ya estaba sincronizado con la cuenta: si hubo cambios
    // locales desde entonces se suben; si no, se trae lo de la nube.
    s.reconciliado = true;
    if ((useAppStore.getState().updatedAt || "") > (marca.updatedAt || "")) subir();
    else aplicarNube(true);
    if (s.enVuelo === 0) setEstado("sincronizado");
    return;
  }

  // Primer login en este dispositivo: esperar datos reales del servidor (no
  // de la caché) antes de comparar, para no decidir sobre datos viejos.
  if (!FUENTES.every((f) => s.delServidor.has(f))) return;

  if (nubeVacia(s)) {
    s.reconciliado = true;
    if (localVacio()) setEstado("sincronizado");
    else subir();
    guardarMarca(s.uid, useAppStore.getState().updatedAt);
  } else if (localVacio() || iguales(s)) {
    s.reconciliado = true;
    aplicarNube(true);
    setEstado("sincronizado");
  } else {
    s.enConflicto = true;
    const l = local();
    const cs = [...s.nube.carreras.values()].map((v) => v.obj);
    useCuenta.setState({
      estado: "conflicto",
      conflicto: {
        local: resumen(l.carreras, l.historia, l.updatedAt),
        nube: resumen(cs, s.nube.historia?.obj ?? [], s.nube.usuario?.updatedAt ?? ""),
      },
    });
  }
}

function alCambiarNube(fuente: Fuente, pendiente: boolean, desdeCache: boolean) {
  const s = sesion;
  if (!s) return;
  s.recibido.add(fuente);
  if (!desdeCache) s.delServidor.add(fuente);
  s.pendientes[fuente] = pendiente;
  if (!s.reconciliado) reconciliar();
  else aplicarNube();
}

function arrancarSync(uid: string) {
  pararSync();
  const r = refs(uid);
  const s: Sesion = {
    uid,
    cortes: [],
    timer: null,
    enVuelo: 0,
    reconciliado: false,
    enConflicto: false,
    recibido: new Set(),
    delServidor: new Set(),
    pendientes: { usuario: false, carreras: false, datos: false },
    nube: { usuario: null, carreras: new Map(), historia: null, oferta: null },
  };
  sesion = s;
  setEstado("cargando");

  const onError = (e: Error) => {
    if (sesion === s)
      setEstado(
        "error",
        `Error de sincronización (${import.meta.env.VITE_FIREBASE_PROJECT_ID}): ${e.message}`,
      );
  };
  const opts = { includeMetadataChanges: true };

  s.cortes.push(
    onSnapshot(
      r.usuario,
      opts,
      (snap) => {
        const d = snap.data();
        s.nube.usuario = d
          ? { alumno: (d.alumno as Alumno | null) ?? null, updatedAt: (d.updatedAt as string) ?? "" }
          : null;
        alCambiarNube("usuario", snap.metadata.hasPendingWrites, snap.metadata.fromCache);
      },
      onError,
    ),
    onSnapshot(
      r.carreras,
      opts,
      (snap) => {
        s.nube.carreras = new Map(
          snap.docs.map((d) => {
            const c = { ...(d.data() as Carrera), id: d.id };
            return [d.id, { obj: c, canon: canon(c) }];
          }),
        );
        alCambiarNube("carreras", snap.metadata.hasPendingWrites, snap.metadata.fromCache);
      },
      onError,
    ),
    onSnapshot(
      r.datos,
      opts,
      (snap) => {
        s.nube.historia = null;
        s.nube.oferta = null;
        for (const d of snap.docs) {
          if (d.id === "historia") {
            const h = (d.data().entradas as EntradaHistoria[]) ?? [];
            s.nube.historia = { obj: h, canon: canon(h) };
          } else if (d.id === "oferta") {
            let o: MateriaOferta[] = [];
            try {
              o = JSON.parse((d.data().json as string) ?? "[]");
            } catch {
              /* doc corrupto: se trata como vacío */
            }
            s.nube.oferta = { obj: o, canon: canon(o) };
          }
        }
        alCambiarNube("datos", snap.metadata.hasPendingWrites, snap.metadata.fromCache);
      },
      onError,
    ),
  );

  s.cortes.push(
    useAppStore.subscribe((st, prev) => {
      if (aplicando || !s.reconciliado) return;
      if (
        st.carreras !== prev.carreras ||
        st.historia !== prev.historia ||
        st.oferta !== prev.oferta ||
        st.alumno !== prev.alumno
      ) {
        programar();
      }
    }),
  );
}

function pararSync() {
  const s = sesion;
  if (!s) return;
  if (s.timer) clearTimeout(s.timer);
  s.cortes.forEach((c) => c());
  sesion = null;
}

// ─── API (usada desde useCuenta) ─────────────────────────────────────────────

function mapUsuario(u: User) {
  return {
    uid: u.uid,
    nombre: u.displayName ?? u.email ?? "Usuario",
    email: u.email ?? "",
    foto: u.photoURL,
  };
}

export function iniciar(): void {
  if (iniciado) return;
  iniciado = true;
  onAuthStateChanged(auth, (u) => {
    if (u) {
      useCuenta.setState({ usuario: mapUsuario(u), listo: true });
      if (sesion?.uid !== u.uid) arrancarSync(u.uid);
    } else {
      pararSync();
      useCuenta.setState({ usuario: null, listo: true, estado: "desconectado", conflicto: null });
    }
  });
}

function mensajeError(codigo: string): string {
  switch (codigo) {
    case "auth/popup-blocked":
      return "El navegador bloqueó la ventana de Google. Permití las ventanas emergentes y probá de nuevo.";
    case "auth/network-request-failed":
      return "No hay conexión con Google. Revisá internet y volvé a intentar.";
    case "auth/unauthorized-domain":
      return "Este dominio no está autorizado en Firebase Authentication.";
    default:
      return "No se pudo iniciar sesión. Probá de nuevo en un momento.";
  }
}

export async function entrar(): Promise<void> {
  try {
    await signInWithPopup(auth, new GoogleAuthProvider());
  } catch (e) {
    const codigo = (e as { code?: string }).code ?? "";
    if (codigo === "auth/popup-closed-by-user" || codigo === "auth/cancelled-popup-request") return;
    useCuenta.setState({ error: mensajeError(codigo) });
  }
}

export async function salir(): Promise<void> {
  const s = sesion;
  // Subir lo pendiente antes de cortar (sin colgarse si no hay conexión).
  if (s?.timer && s.reconciliado) {
    clearTimeout(s.timer);
    subir();
  }
  await Promise.race([waitForPendingWrites(db), new Promise((r) => setTimeout(r, 3000))]);
  pararSync();
  borrarMarca();
  await signOut(auth);
}

export async function resolverConflicto(gana: "nube" | "local"): Promise<void> {
  const s = sesion;
  if (!s) return;
  s.enConflicto = false;
  s.reconciliado = true;
  useCuenta.setState({ conflicto: null });
  if (gana === "nube") {
    aplicarNube(true);
    setEstado("sincronizado");
  } else {
    // Espeja lo local en la nube (incluye borrar carreras que solo estaban allá).
    subir();
  }
}
