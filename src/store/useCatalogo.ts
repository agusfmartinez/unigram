import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { PlanCatalogo } from "@/types";
import { setCatalogo } from "@/lib/plantillas";
import { useAppStore } from "@/store/useAppStore";
import { hayFirebase } from "@/store/useCuenta";

// Catálogo compartido de planes (Firestore `planes`). Se guarda también en
// localStorage: arranca al instante y sirve sin conexión. Cada vez que cambia,
// se aplica a las carreras del usuario (correlativas y materias nuevas).

interface CatalogoState {
  planes: PlanCatalogo[];
  estado: "inicial" | "cargando" | "listo" | "error";
  error: string | null;
}

export const useCatalogo = create<CatalogoState>()(
  persist(
    () => ({ planes: [] as PlanCatalogo[], estado: "inicial", error: null }) as CatalogoState,
    {
      name: "unigram-catalogo",
      version: 1,
      partialize: (s) => ({ planes: s.planes }),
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
    const planes = await m.cargarPlanes();
    planes.sort((a, b) => a.nombre.localeCompare(b.nombre));
    useCatalogo.setState({ planes, estado: "listo" });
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

/** ¿Esta carrera está en el catálogo compartido? */
export const useEnCatalogo = (carreraId: string | undefined): boolean =>
  useCatalogo((s) => !!carreraId && s.planes.some((p) => p.id === carreraId));
