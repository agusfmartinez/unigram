import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { CalendarioCatalogo, OfertaCatalogo, PlanCatalogo, Reclamo, Universidad } from "@/types";
import { setCatalogo } from "@/lib/plantillas";
import { turnosDe, type TurnoInfo } from "@/lib/turnos";
import { carreraId, useAppStore } from "@/store/useAppStore";
import { hayFirebase, useCuenta } from "@/store/useCuenta";

// Catálogo compartido de planes (Firestore `planes`). Se guarda también en
// localStorage: arranca al instante y sirve sin conexión. Cada vez que cambia,
// se aplica a las carreras del usuario (correlativas y materias nuevas).

interface CatalogoState {
  planes: PlanCatalogo[];
  universidades: Universidad[];
  ofertas: OfertaCatalogo[];
  calendarios: CalendarioCatalogo[];
  estado: "inicial" | "cargando" | "listo" | "error";
  error: string | null;
}

export const useCatalogo = create<CatalogoState>()(
  persist(
    () =>
      ({
        planes: [],
        universidades: [],
        ofertas: [],
        calendarios: [],
        estado: "inicial",
        error: null,
      }) as CatalogoState,
    {
      name: "unigram-catalogo",
      version: 4,
      migrate: (p) =>
        ({ universidades: [], ofertas: [], calendarios: [], ...(p as object) }) as unknown as CatalogoState,
      partialize: (s) => ({
        planes: s.planes,
        universidades: s.universidades,
        ofertas: s.ofertas,
        calendarios: s.calendarios,
      }),
    },
  ),
);

function aplicar(planes: PlanCatalogo[]) {
  setCatalogo(planes);
  useAppStore.getState().aplicarCatalogo();
}

// Lo que ya estaba guardado se aplica apenas arranca (rehidratación síncrona).
aplicar(useCatalogo.getState().planes);
useCatalogo.subscribe((s, prev) => {
  if (s.planes !== prev.planes) aplicar(s.planes);
});

const modulo = () => import("@/lib/catalogo");

/** Trae el catálogo de Firestore (en segundo plano). */
export async function recargarCatalogo(): Promise<void> {
  if (!hayFirebase) return;
  useCatalogo.setState({ estado: "cargando", error: null });
  try {
    const m = await modulo();
    const [planes, universidades, ofertas, calendarios] = await Promise.all([
      m.cargarPlanes(),
      m.cargarUniversidades(),
      m.cargarOfertas(),
      // Si las reglas todavía no tienen `calendarios`, que no tire abajo el resto.
      m.cargarCalendarios().catch(() => useCatalogo.getState().calendarios),
    ]);
    planes.sort((a, b) => a.nombre.localeCompare(b.nombre));
    universidades.sort((a, b) => a.nombre.localeCompare(b.nombre));
    useCatalogo.setState({ planes, universidades, ofertas, calendarios, estado: "listo" });
  } catch (e) {
    useCatalogo.setState({ estado: "error", error: String(e) });
  }
}

// ─── Admin ───────────────────────────────────────────────────────────────────

export async function publicarPlan(plan: PlanCatalogo): Promise<void> {
  const m = await modulo();
  await m.publicarPlan(plan);
  const otros = useCatalogo.getState().planes.filter((p) => p.id !== plan.id);
  useCatalogo.setState({
    planes: [...otros, plan].sort((a, b) => a.nombre.localeCompare(b.nombre)),
  });
}

export async function guardarCorrelativasCatalogo(
  id: string,
  correlatividades: Record<string, string[]>,
): Promise<void> {
  const actualizadoEn = new Date().toISOString();
  const m = await modulo();
  await m.guardarCorrelativas(id, correlatividades, actualizadoEn);
  useCatalogo.setState((s) => ({
    planes: s.planes.map((p) => (p.id === id ? { ...p, correlatividades, actualizadoEn } : p)),
  }));
}

export async function borrarPlanCatalogo(id: string): Promise<void> {
  const m = await modulo();
  await m.borrarPlan(id);
  useCatalogo.setState((s) => ({ planes: s.planes.filter((p) => p.id !== id) }));
}

export async function moverPlanCatalogo(
  id: string,
  datos: Pick<PlanCatalogo, "universidadId" | "universidad" | "facultad">,
): Promise<void> {
  const m = await modulo();
  await m.moverPlan(id, datos);
  useCatalogo.setState((s) => ({
    planes: s.planes.map((p) => (p.id === id ? { ...p, ...datos } : p)),
  }));
}

export async function guardarUniversidad(u: Universidad): Promise<void> {
  const m = await modulo();
  await m.guardarUniversidad(u);
  useCatalogo.setState((s) => ({
    universidades: [...s.universidades.filter((x) => x.id !== u.id), u].sort((a, b) =>
      a.nombre.localeCompare(b.nombre),
    ),
  }));
}

export async function borrarUniversidad(id: string): Promise<void> {
  const m = await modulo();
  await m.borrarUniversidad(id);
  useCatalogo.setState((s) => ({ universidades: s.universidades.filter((u) => u.id !== id) }));
}

export async function verificarPlan(id: string): Promise<void> {
  const m = await modulo();
  await m.verificar("planes", id);
  useCatalogo.setState((s) => ({
    planes: s.planes.map((p) => (p.id === id ? { ...p, verificado: true } : p)),
  }));
}

export async function verificarOferta(id: string): Promise<void> {
  const m = await modulo();
  await m.verificar("ofertas", id);
  useCatalogo.setState((s) => ({
    ofertas: s.ofertas.map((o) => (o.id === id ? { ...o, verificado: true } : o)),
  }));
}

export async function verificarUniversidad(id: string): Promise<void> {
  const m = await modulo();
  await m.verificar("universidades", id);
  useCatalogo.setState((s) => ({
    universidades: s.universidades.map((u) => (u.id === id ? { ...u, verificado: true } : u)),
  }));
}

export async function publicarOferta(o: OfertaCatalogo): Promise<void> {
  const m = await modulo();
  await m.publicarOferta(o);
  useCatalogo.setState((s) => ({ ofertas: [...s.ofertas.filter((x) => x.id !== o.id), o] }));
}

export async function borrarOferta(id: string): Promise<void> {
  const m = await modulo();
  await m.borrarOferta(id);
  useCatalogo.setState((s) => ({ ofertas: s.ofertas.filter((o) => o.id !== id) }));
}

export async function publicarCalendario(c: CalendarioCatalogo): Promise<void> {
  const m = await modulo();
  await m.publicarCalendario(c);
  useCatalogo.setState((s) => ({ calendarios: [...s.calendarios.filter((x) => x.id !== c.id), c] }));
}

export async function borrarCalendario(id: string): Promise<void> {
  const m = await modulo();
  await m.borrarCalendario(id);
  useCatalogo.setState((s) => ({ calendarios: s.calendarios.filter((c) => c.id !== id) }));
}

/**
 * Universidad, facultad y calendario académico de la carrera activa (si su
 * plan está en el catálogo).
 */
export function useCalendarioDeCarrera(carreraId: string | undefined): {
  plan?: PlanCatalogo;
  universidad?: Universidad;
  calendario?: CalendarioCatalogo;
} {
  const plan = useCatalogo((s) => (carreraId ? s.planes.find((p) => p.id === carreraId) : undefined));
  const universidades = useCatalogo((s) => s.universidades);
  const calendarios = useCatalogo((s) => s.calendarios);
  const universidad = plan ? universidadDe(plan, universidades) : undefined;
  const calendario = universidad ? calendarios.find((c) => c.id === universidad.id) : undefined;
  return { plan, universidad, calendario };
}

/**
 * Turnos (mañana, tarde, noche) con el horario de la universidad de la
 * carrera: por su plan del catálogo o, si es un plan propio, por el nombre.
 */
export function useTurnos(carreraId: string | undefined): TurnoInfo[] {
  const { universidad } = useCalendarioDeCarrera(carreraId);
  const nombre = useAppStore((s) => s.carreras.find((c) => c.id === carreraId)?.universidad);
  const porNombre = useCatalogo((s) =>
    nombre ? s.universidades.find((u) => u.nombre.trim().toLowerCase() === nombre.trim().toLowerCase()) : undefined,
  );
  return turnosDe(universidad ?? porNombre);
}

/** "2026-1C" → "1er cuatrimestre 2026". */
export const nombreCuatrimestre = (c: string) => {
  const [anio, q] = c.split("-");
  return `${q === "1C" ? "1er" : "2do"} cuatrimestre ${anio}`;
};

/** Ofertas de un plan, la más reciente primero. */
export const ofertasDePlan = (ofertas: OfertaCatalogo[], planId: string | undefined) =>
  ofertas
    .filter((o) => o.planId === planId)
    .sort((a, b) => b.cuatrimestre.localeCompare(a.cuatrimestre));

/**
 * Universidad a la que pertenece un plan: por id o, en planes publicados antes
 * de existir las universidades, por nombre.
 */
export function universidadDe(p: PlanCatalogo, universidades: Universidad[]): Universidad | undefined {
  return (
    universidades.find((u) => u.id === p.universidadId) ??
    universidades.find((u) => u.nombre.trim().toLowerCase() === p.universidad.trim().toLowerCase())
  );
}

/** ¿Esta carrera está en el catálogo compartido? */
export const useEnCatalogo = (carreraId: string | undefined): boolean =>
  useCatalogo((s) => !!carreraId && s.planes.some((p) => p.id === carreraId));

/**
 * Funciones que dependen de los datos del plan de la carrera activa:
 * - créditos: el plan tiene actividades de crédito (hoy, el XLS del SIU de la UNAHUR);
 * - simulador: hay una oferta de horarios cargada para el plan.
 */
export function useFunciones(): { creditos: boolean; simulador: boolean } {
  const creditos = useAppStore((s) =>
    !!s.carreras.find((c) => c.id === s.carreraActivaId)?.materias.some((m) => m.tipo === "credito"),
  );
  const activaId = useAppStore((s) => s.carreraActivaId);
  const simulador = useCatalogo((s) => !!activaId && s.ofertas.some((o) => o.planId === activaId));
  return { creditos, simulador };
}

/**
 * ¿Puede este usuario cambiar el plan (materias, correlativas)? Un plan propio
 * (fuera del catálogo), siempre. Uno del catálogo: el admin, o quien lo aportó
 * mientras el admin no lo verificó.
 */
export function usePermisoPlan(carreraId: string | undefined): { enCatalogo: boolean; puedeEditar: boolean } {
  const esAdmin = useCuenta((s) => s.esAdmin);
  const uid = useCuenta((s) => s.usuario?.uid);
  const plan = useCatalogo((s) => (carreraId ? s.planes.find((p) => p.id === carreraId) : undefined));
  if (!plan) return { enCatalogo: false, puedeEditar: true };
  const esAutor = !!uid && plan.creadoPor === uid && plan.verificado === false;
  return { enCatalogo: true, puedeEditar: esAdmin || esAutor };
}

// ─── Aportes de usuarios ─────────────────────────────────────────────────────

/** Id de un plan nuevo: universidad + carrera + versión (no se repite). */
export const idPlanNuevo = (uniId: string, nombre: string, version: string) =>
  `${uniId}--${carreraId(nombre, version)}`;

/** Plan ya publicado con la misma universidad, carrera y versión (si hay). */
export function planRepetido(
  planes: PlanCatalogo[],
  universidades: Universidad[],
  uniId: string,
  nombre: string,
  version: string,
): PlanCatalogo | undefined {
  const clave = carreraId(nombre, version);
  return planes.find(
    (p) =>
      (universidadDe(p, universidades)?.id ?? "") === uniId &&
      carreraId(p.nombre, p.version) === clave,
  );
}

/** Nombres de carrera ya publicados en una universidad (para no duplicarlos). */
export function carrerasDe(planes: PlanCatalogo[], universidades: Universidad[], uniId: string): string[] {
  return [
    ...new Set(
      planes.filter((p) => universidadDe(p, universidades)?.id === uniId).map((p) => p.nombre),
    ),
  ].sort((a, b) => a.localeCompare(b));
}

/** Traduce el rechazo de las reglas de Firestore a algo entendible. */
export function mensajeErrorCatalogo(e: unknown): string {
  const code = (e as { code?: string })?.code;
  if (code === "permission-denied")
    return "No tenés permiso: ese plan o universidad ya existe y lo cargó otra persona.";
  return (e as Error)?.message ?? String(e);
}

// ─── Reclamos ────────────────────────────────────────────────────────────────

export async function enviarReclamo(r: Omit<Reclamo, "id" | "creadoEn">): Promise<void> {
  const m = await modulo();
  await m.crearReclamo({ ...r, creadoEn: new Date().toISOString() });
}

export async function cargarReclamos(): Promise<Reclamo[]> {
  const m = await modulo();
  return m.cargarReclamos();
}

export async function borrarReclamo(id: string): Promise<void> {
  const m = await modulo();
  await m.borrarReclamo(id);
}
