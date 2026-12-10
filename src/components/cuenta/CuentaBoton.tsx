import { AlertCircle, Check, CloudOff, Loader2, LogOut, UserRound } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";
import { hayFirebase, salir, useCuenta, type EstadoSync } from "@/store/useCuenta";

export const ESTADO_LABEL: Record<EstadoSync, string> = {
  desconectado: "Sin sesión",
  cargando: "Conectando…",
  conflicto: "Elegí qué datos conservar",
  guardando: "Guardando…",
  sincronizado: "Sincronizado",
  error: "Error al sincronizar",
};

export function EstadoIcono({ estado, className }: { estado: EstadoSync; className?: string }) {
  if (estado === "cargando" || estado === "guardando")
    return <Loader2 className={cn("animate-spin text-muted-foreground", className)} />;
  if (estado === "sincronizado") return <Check className={cn("text-aprobado", className)} />;
  if (estado === "error" || estado === "conflicto")
    return <AlertCircle className={cn("text-destructive", className)} />;
  return <CloudOff className={cn("text-muted-foreground", className)} />;
}

/**
 * Botón de perfil del pie del sidebar: lleva a "Mis datos". Muestra la cuenta
 * de Google (foto, nombre, estado del sync) o, sin sesión, el alumno.
 */
export function PerfilBoton({
  collapsed = false,
  active = false,
  onClick,
}: {
  collapsed?: boolean;
  active?: boolean;
  onClick: () => void;
}) {
  const { usuario, estado } = useCuenta();
  const alumno = useAppStore((s) => s.alumno);

  const nombre = usuario?.nombre ?? alumno?.nombre ?? "Mis datos";
  const sub = usuario
    ? ESTADO_LABEL[estado]
    : hayFirebase
      ? "Iniciá sesión para sincronizar"
      : "Perfil y archivos";
  const inicial = (usuario?.nombre ?? alumno?.nombre ?? "").trim().charAt(0).toUpperCase();

  return (
    <button
      type="button"
      onClick={onClick}
      title={collapsed ? `${nombre} · ${sub}` : undefined}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors",
        collapsed && "justify-center",
        active ? "bg-primary/12" : "hover:bg-sidebar-accent",
      )}
    >
      <span className="relative shrink-0">
        {usuario?.foto ? (
          <img src={usuario.foto} alt="" referrerPolicy="no-referrer" className="size-7 rounded-full" />
        ) : (
          <span className="flex size-7 items-center justify-center rounded-full bg-muted text-xs font-semibold text-muted-foreground">
            {inicial || <UserRound className="size-4" />}
          </span>
        )}
        {usuario && (
          <span className="absolute -right-1 -bottom-1 rounded-full bg-sidebar p-px">
            <EstadoIcono estado={estado} className="size-3" />
          </span>
        )}
      </span>
      {!collapsed && (
        <span className="min-w-0 flex-1">
          <span className={cn("block truncate font-medium leading-tight", active && "text-primary")}>
            {nombre}
          </span>
          <span className="block truncate text-xs text-muted-foreground">{sub}</span>
        </span>
      )}
    </button>
  );
}

/** Botón "Cerrar sesión" del pie del sidebar (solo con sesión abierta). */
export function SalirBoton({ collapsed = false }: { collapsed?: boolean }) {
  const usuario = useCuenta((s) => s.usuario);
  if (!usuario) return null;
  return (
    <button
      type="button"
      onClick={() => salir()}
      title={collapsed ? "Cerrar sesión" : undefined}
      className={cn(
        "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground",
        collapsed && "justify-center",
      )}
    >
      <LogOut className="size-4 shrink-0" />
      {!collapsed && <span>Cerrar sesión</span>}
    </button>
  );
}
