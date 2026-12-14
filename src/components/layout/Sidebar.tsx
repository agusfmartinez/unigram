import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { NAV, type PageId } from "./nav";
import { CarreraSelector } from "./CarreraSelector";
import { PerfilBoton, SalirBoton } from "@/components/cuenta/CuentaBoton";
import { useCuenta } from "@/store/useCuenta";
import { useFunciones } from "@/store/useCatalogo";

interface SidebarProps {
  page: PageId;
  onNavigate: (id: PageId) => void;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
}

const SECTION_LABEL: Record<string, string> = {
  carrera: "Carrera",
  herramientas: "Herramientas",
  admin: "Administración",
};

export function Sidebar({ page, onNavigate, collapsed = false, onToggleCollapse }: SidebarProps) {
  const esAdmin = useCuenta((s) => s.esAdmin);
  const funciones = useFunciones();
  const items = NAV.filter((n) => (!n.soloAdmin || esAdmin) && (!n.requiere || funciones[n.requiere]));
  const sections = [...new Set(items.map((n) => n.section))];

  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      {/* Logo + colapsar (el chevron solo existe en desktop) */}
      <div
        className={cn(
          "flex h-16 items-center gap-2.5 border-b border-sidebar-border",
          collapsed ? "justify-center px-2" : "px-4",
        )}
      >
        {!collapsed && (
          <>
            <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-xs font-bold text-primary-foreground">
              Uni
            </div>
            <div className="flex-1 truncate text-base font-bold tracking-tight">Unigram</div>
          </>
        )}
        {onToggleCollapse && (
          <button
            type="button"
            onClick={onToggleCollapse}
            title={collapsed ? "Expandir menú" : "Colapsar menú"}
            aria-label={collapsed ? "Expandir menú" : "Colapsar menú"}
            className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground"
          >
            {collapsed ? <ChevronRight className="size-4" /> : <ChevronLeft className="size-4" />}
          </button>
        )}
      </div>

      {/* Carrera selector */}
      {!collapsed && (
        <div className="border-b border-sidebar-border px-3 py-3">
          <CarreraSelector />
        </div>
      )}

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto px-2 py-3">
        {sections.map((sec) => (
          <div key={sec} className="mb-1">
            {!collapsed && (
              <div className="px-2.5 pb-1 pt-3 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                {SECTION_LABEL[sec]}
              </div>
            )}
            {items.filter((n) => n.section === sec).map((item) => {
              const Icon = item.icon;
              const active = page === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => onNavigate(item.id)}
                  title={collapsed ? item.label : undefined}
                  className={cn(
                    "mb-0.5 flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors",
                    collapsed && "justify-center",
                    active
                      ? "bg-primary/12 text-primary"
                      : "text-muted-foreground hover:bg-sidebar-accent hover:text-foreground",
                  )}
                >
                  <Icon className="size-4 shrink-0" />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Perfil (lleva a "Mis datos") + cerrar sesión */}
      <div className="space-y-0.5 border-t border-sidebar-border p-2">
        <PerfilBoton
          collapsed={collapsed}
          active={page === "importar"}
          onClick={() => onNavigate("importar")}
        />
        <SalirBoton collapsed={collapsed} />
      </div>
    </div>
  );
}
