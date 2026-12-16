// Turnos de cursada (mañana, tarde, noche) y su horario, que depende de la
// universidad: en la UNAHUR la noche es de 18 a 22, en la UNLaM de 19 a 23.

import type { Turno, Universidad } from "@/types";

export interface TurnoInfo {
  id: Turno;
  label: string;
  desde: string; // "HH:MM"
  hasta: string;
  /** Para mostrar: "19–23 hs". */
  horas: string;
}

export const TURNOS_BASE: Record<Turno, { label: string; desde: string; hasta: string }> = {
  manana: { label: "Mañana", desde: "08:00", hasta: "12:00" },
  tarde: { label: "Tarde", desde: "14:00", hasta: "18:00" },
  noche: { label: "Noche", desde: "18:00", hasta: "22:00" },
};

export const IDS_TURNO = Object.keys(TURNOS_BASE) as Turno[];

/** "19:00" → "19"; "18:30" → "18:30". */
const hora = (h: string) => h.replace(/:00$/, "");

/** Los tres turnos con el horario de la universidad (o el de siempre). */
export function turnosDe(u: Universidad | undefined): TurnoInfo[] {
  return IDS_TURNO.map((id) => {
    const base = TURNOS_BASE[id];
    const propio = u?.turnos?.[id];
    const desde = propio?.desde || base.desde;
    const hasta = propio?.hasta || base.hasta;
    return { id, label: base.label, desde, hasta, horas: `${hora(desde)}–${hora(hasta)} hs` };
  });
}
