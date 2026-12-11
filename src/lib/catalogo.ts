// Catálogo compartido de planes de estudio en Firestore. Se carga con import()
// dinámico desde `@/store/useCatalogo`.
//
//   planes/{id} → PlanCatalogo   (lectura pública, escritura solo admin)
//   admins/{uid} → {}            (se crea a mano en la consola de Firebase)

import { collection, deleteDoc, doc, getDocs, setDoc, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import type { PlanCatalogo } from "@/types";

export async function cargarPlanes(): Promise<PlanCatalogo[]> {
  const snap = await getDocs(collection(db, "planes"));
  return snap.docs.map((d) => ({ ...(d.data() as PlanCatalogo), id: d.id }));
}

export async function publicarPlan(plan: PlanCatalogo): Promise<void> {
  await setDoc(doc(db, "planes", plan.id), plan);
}

export async function guardarCorrelativas(
  id: string,
  correlatividades: Record<string, string[]>,
  actualizadoEn: string,
): Promise<void> {
  await updateDoc(doc(db, "planes", id), { correlatividades, actualizadoEn });
}

export async function borrarPlan(id: string): Promise<void> {
  await deleteDoc(doc(db, "planes", id));
}
