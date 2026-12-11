import {
  LayoutDashboard,
  ListChecks,
  History,
  Network,
  CalendarDays,
  CalendarRange,
  Award,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";

export type PageId =
  | "dashboard"
  | "plan"
  | "creditos"
  | "historia"
  | "correlatividades"
  | "calendario"
  | "oferta"
  | "importar"
  | "admin";

export interface NavItem {
  id: PageId;
  label: string;
  icon: LucideIcon;
  section: "carrera" | "herramientas" | "admin";
  /** Solo visible para usuarios con rol admin. */
  soloAdmin?: boolean;
}

export const NAV: NavItem[] = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard, section: "carrera" },
  { id: "plan", label: "Plan de Estudios", icon: ListChecks, section: "carrera" },
  { id: "creditos", label: "Créditos y electivas", icon: Award, section: "carrera" },
  { id: "historia", label: "Historia Académica", icon: History, section: "carrera" },
  { id: "correlatividades", label: "Correlatividades", icon: Network, section: "carrera" },
  { id: "calendario", label: "Calendario", icon: CalendarRange, section: "carrera" },
  // Oferta de materias: en desarrollo, solo visible en dev.
  ...(import.meta.env.DEV
    ? [{ id: "oferta", label: "Oferta de Materias", icon: CalendarDays, section: "herramientas" } as NavItem]
    : []),
  { id: "admin", label: "Catálogo de planes", icon: ShieldCheck, section: "admin", soloAdmin: true },
];

export const PAGE_META: Record<PageId, { title: string; sub: string }> = {
  dashboard: { title: "Dashboard", sub: "Resumen general de tu carrera" },
  plan: { title: "Plan de Estudios", sub: "Todas las materias del plan" },
  creditos: { title: "Créditos y electivas", sub: "Actividades extracurriculares y materias genéricas" },
  historia: { title: "Historia Académica", sub: "Tus aprobaciones y notas" },
  correlatividades: { title: "Correlatividades", sub: "Mapa de dependencias entre materias" },
  calendario: { title: "Calendario", sub: "Exámenes y días de cursada" },
  oferta: { title: "Oferta de Materias", sub: "Materias disponibles este cuatrimestre" },
  admin: { title: "Administración", sub: "Catálogo de planes de estudio compartido" },
  importar: { title: "Mis datos", sub: "Tu perfil, cuenta y archivos del SIU Guaraní" },
};
