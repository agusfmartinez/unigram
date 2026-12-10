import { useState } from "react";
import { AlertCircle, Check, CloudOff, Loader2, LogOut } from "lucide-react";
import { cn } from "@/lib/utils";
import { GoogleIcon } from "@/components/GoogleIcon";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAppStore } from "@/store/useAppStore";
import { entrar, hayFirebase, salir, useCuenta, type EstadoSync } from "@/store/useCuenta";

const ESTADO_LABEL: Record<EstadoSync, string> = {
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

/** Botón de cuenta para el pie del sidebar: login con Google o menú de sesión. */
export function CuentaBoton({ collapsed = false }: { collapsed?: boolean }) {
  const { listo, usuario, estado, error } = useCuenta();
  const alumno = useAppStore((s) => s.alumno);
  const [entrando, setEntrando] = useState(false);

  if (!hayFirebase) return null;

  if (!usuario) {
    return (
      <div className="space-y-1">
        <button
          onClick={async () => {
            setEntrando(true);
            try {
              await entrar();
            } finally {
              setEntrando(false);
            }
          }}
          disabled={!listo || entrando}
          title={collapsed ? "Iniciar sesión para sincronizar" : undefined}
          className={cn(
            "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground disabled:opacity-60",
            collapsed && "justify-center",
          )}
        >
          {entrando || !listo ? (
            <Loader2 className="size-4 shrink-0 animate-spin" />
          ) : (
            <GoogleIcon className="size-4 shrink-0" />
          )}
          {!collapsed && <span className="truncate">Iniciar sesión</span>}
        </button>
        {error && !collapsed && <p className="px-2.5 text-xs text-destructive">{error}</p>}
      </div>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          className={cn(
            "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors hover:bg-sidebar-accent",
            collapsed && "justify-center",
          )}
          title={collapsed ? `${usuario.nombre} · ${ESTADO_LABEL[estado]}` : undefined}
        >
          <span className="relative shrink-0">
            {usuario.foto ? (
              <img
                src={usuario.foto}
                alt=""
                referrerPolicy="no-referrer"
                className="size-6 rounded-full"
              />
            ) : (
              <span className="flex size-6 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground">
                {usuario.nombre.charAt(0).toUpperCase()}
              </span>
            )}
            <span className="absolute -right-1 -bottom-1 rounded-full bg-sidebar p-px">
              <EstadoIcono estado={estado} className="size-3" />
            </span>
          </span>
          {!collapsed && (
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium leading-tight">{usuario.nombre}</span>
              <span className="block truncate text-xs text-muted-foreground">
                {ESTADO_LABEL[estado]}
              </span>
            </span>
          )}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="w-60">
        <DropdownMenuLabel className="font-normal">
          <div className="truncate text-sm font-medium">{usuario.nombre}</div>
          <div className="truncate text-xs text-muted-foreground">{usuario.email}</div>
          {alumno?.legajo && (
            <div className="mt-1 font-mono text-xs text-muted-foreground tabular-nums">
              Legajo {alumno.legajo}
            </div>
          )}
        </DropdownMenuLabel>
        {error && <p className="px-2 pb-1.5 text-xs text-destructive">{error}</p>}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => salir()}>
          <LogOut className="size-4" /> Cerrar sesión
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
