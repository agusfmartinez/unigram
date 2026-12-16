import { create } from "zustand";
import { persist } from "zustand/middleware";

// Preferencias que quedan solo en este dispositivo (no van a la nube).

interface Preferencias {
  /**
   * Paridad del DNI, para los turnos de inscripción que van por DNI par/impar.
   * Nunca se guarda el DNI: solo si es par o impar.
   */
  paridadDni: "par" | "impar" | null;
}

export const usePreferencias = create<Preferencias>()(
  persist(() => ({ paridadDni: null }) as Preferencias, { name: "unigram-preferencias", version: 1 }),
);

export const setParidadDni = (paridadDni: Preferencias["paridadDni"]) =>
  usePreferencias.setState({ paridadDni });
