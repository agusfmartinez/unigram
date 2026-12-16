// Catálogo compartido de planes de estudio en Firestore. Se carga con import()
// dinámico desde `@/store/useCatalogo`.
//
//   universidades/{id} → Universidad (lectura pública, escritura solo admin)
//   planes/{id} → PlanCatalogo   (lectura pública, escritura solo admin)
//   ofertas/{id} → OfertaCatalogo (lectura pública; aportes como los planes)
//   calendarios/{uniId} → CalendarioCatalogo (lectura pública; lo sincroniza
//                         cualquier alumno con una carrera de esa universidad)
//   reclamos/{id} → Reclamo       (crea cualquiera con sesión; lee y borra el admin)
//   admins/{uid} → {}            (se crea a mano en la consola de Firebase)

import { addDoc, collection, deleteDoc, doc, getDocs, setDoc, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import type { CalendarioCatalogo, OfertaCatalogo, PlanCatalogo, Reclamo, Universidad } from "@/types";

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

/** Cambia a qué universidad y facultad pertenece un plan. */
export async function moverPlan(
  id: string,
  datos: Pick<PlanCatalogo, "universidadId" | "universidad" | "facultad">,
): Promise<void> {
  await updateDoc(doc(db, "planes", id), datos);
}

/** Marca como revisado por el admin un plan o una universidad aportados. */
export async function verificar(coleccion: "planes" | "universidades" | "ofertas", id: string): Promise<void> {
  await updateDoc(doc(db, coleccion, id), { verificado: true });
}

export async function cargarOfertas(): Promise<OfertaCatalogo[]> {
  const snap = await getDocs(collection(db, "ofertas"));
  return snap.docs.map((d) => ({ ...(d.data() as OfertaCatalogo), id: d.id }));
}

export async function publicarOferta(o: OfertaCatalogo): Promise<void> {
  await setDoc(doc(db, "ofertas", o.id), o);
}

export async function borrarOferta(id: string): Promise<void> {
  await deleteDoc(doc(db, "ofertas", id));
}

export async function cargarUniversidades(): Promise<Universidad[]> {
  const snap = await getDocs(collection(db, "universidades"));
  return snap.docs.map((d) => ({ ...(d.data() as Universidad), id: d.id }));
}

export async function guardarUniversidad(u: Universidad): Promise<void> {
  await setDoc(doc(db, "universidades", u.id), u);
}

export async function borrarUniversidad(id: string): Promise<void> {
  await deleteDoc(doc(db, "universidades", id));
}

export async function cargarCalendarios(): Promise<CalendarioCatalogo[]> {
  const snap = await getDocs(collection(db, "calendarios"));
  return snap.docs.map((d) => ({ ...(d.data() as CalendarioCatalogo), id: d.id }));
}

export async function publicarCalendario(c: CalendarioCatalogo): Promise<void> {
  await setDoc(doc(db, "calendarios", c.id), c);
}

export async function borrarCalendario(id: string): Promise<void> {
  await deleteDoc(doc(db, "calendarios", id));
}

export async function crearReclamo(r: Omit<Reclamo, "id">): Promise<void> {
  await addDoc(collection(db, "reclamos"), r);
}

/** Solo el admin puede leerlos. */
export async function cargarReclamos(): Promise<Reclamo[]> {
  const snap = await getDocs(collection(db, "reclamos"));
  return snap.docs
    .map((d) => ({ ...(d.data() as Reclamo), id: d.id }))
    .sort((a, b) => b.creadoEn.localeCompare(a.creadoEn));
}

export async function borrarReclamo(id: string): Promise<void> {
  await deleteDoc(doc(db, "reclamos", id));
}
