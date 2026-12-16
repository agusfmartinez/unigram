import { useCallback, useEffect, useState } from "react";
import { FolderOpen, Loader2, Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { Sidebar } from "@/components/layout/Sidebar";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { PAGE_META, type PageId } from "@/components/layout/nav";
import { Dashboard } from "@/pages/Dashboard";
import { PlanEstudios } from "@/pages/PlanEstudios";
import { Creditos } from "@/pages/Creditos";
import { HistoriaAcademica } from "@/pages/HistoriaAcademica";
import { Correlatividades } from "@/pages/Correlatividades";
import { Calendario } from "@/pages/Calendario";
import { Oferta } from "@/pages/Oferta";
import { Importar } from "@/pages/Importar";
import { Admin } from "@/pages/Admin";
import { useCuenta } from "@/store/useCuenta";
import { InstallPrompt } from "@/components/InstallPrompt";
import { ConflictoSync } from "@/components/cuenta/ConflictoSync";
import { Bienvenida } from "@/components/bienvenida/Bienvenida";
import { useActiveCarrera, useHasData } from "@/store/useAppStore";
import { useFunciones } from "@/store/useCatalogo";
import { SincronizarCalendarioDialog } from "@/components/calendario/SincronizarCalendarioDialog";
import { leerHash } from "@/lib/parsers/parseCalendario";
import { recibirMarcador } from "@/store/useSincronizarCalendario";
import { useCuatrimestreAutomatico } from "@/components/calendario/CalendarioAcademico";

export default function App() {
  const hasData = useHasData();
  const carreraActiva = useActiveCarrera();
  const esAdmin = useCuenta((s) => s.esAdmin);
  const funciones = useFunciones();
  const [page, setPage] = useState<PageId>("importar");
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [booted, setBooted] = useState(false);
  useCuatrimestreAutomatico();

  // Asistente de bienvenida: se abre cuando no hay datos (primera vez, o después
  // de borrar todo), una vez que se sabe si hay sesión y la nube respondió. Queda
  // abierto hasta terminarlo aunque en el medio aparezcan datos (paso 3).
  const cuentaLista = useCuenta((s) => s.listo);
  const cargandoNube = useCuenta((s) => s.estado === "cargando");
  const [asistente, setAsistente] = useState(false);
  useEffect(() => {
    if (!asistente && cuentaLista && !cargandoNube && !hasData) setAsistente(true);
  }, [asistente, cuentaLista, cargandoNube, hasData]);
  const finAsistente = useCallback(() => {
    setAsistente(false);
    setPage("dashboard");
  }, []);

  // Al abrir: si hay datos, ir al dashboard; si no, quedarse en Importar para
  // que el usuario cargue su carrera. No se carga nada por defecto.
  // Si vuelve del marcador de sincronizar el calendario académico, las fechas
  // vienen en el hash (#calendario=…): se abre el diálogo para publicarlas.
  useEffect(() => {
    const d = leerHash(window.location.hash);
    if (!d) return;
    history.replaceState(null, "", window.location.pathname + window.location.search);
    recibirMarcador(d);
  }, []);

  useEffect(() => {
    if (booted) return;
    setPage(hasData ? "dashboard" : "importar");
    setBooted(true);
  }, [booted, hasData]);

  // Créditos y simulador dependen del plan activo (actividades de crédito,
  // oferta cargada): si no los tiene, volver al dashboard.
  useEffect(() => {
    if ((page === "creditos" && !funciones.creditos) || (page === "oferta" && !funciones.simulador))
      setPage("dashboard");
  }, [funciones.creditos, funciones.simulador, page]);

  // Resetear scroll al cambiar de página.
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [page]);

  const navigate = (id: PageId) => {
    setPage(id);
    setMobileOpen(false);
  };

  const meta = PAGE_META[page];

  const renderPage = () => {
    switch (page) {
      case "dashboard":
        return <Dashboard onNavigate={navigate} />;
      case "plan":
        return <PlanEstudios onNavigate={navigate} />;
      case "creditos":
        return funciones.creditos ? <Creditos /> : <Dashboard onNavigate={navigate} />;
      case "historia":
        return <HistoriaAcademica onNavigate={navigate} />;
      case "correlatividades":
        return <Correlatividades onNavigate={navigate} />;
      case "calendario":
        return <Calendario onNavigate={navigate} />;
      case "oferta":
        return funciones.simulador ? <Oferta onNavigate={navigate} /> : <Dashboard onNavigate={navigate} />;
      case "importar":
        return <Importar onNavigate={navigate} />;
      case "admin":
        return esAdmin ? <Admin /> : <Dashboard onNavigate={navigate} />;
    }
  };

  if (asistente) return <Bienvenida onFin={finAsistente} />;
  if (!hasData && (!cuentaLista || cargandoNube))
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    );

  return (
    <div className="flex min-h-screen">
      <InstallPrompt />
      <ConflictoSync />
      <SincronizarCalendarioDialog />
      {/* Desktop sidebar */}
      <aside
        className={cn(
          "hidden shrink-0 border-r border-sidebar-border transition-all lg:block",
          collapsed ? "w-16" : "w-60",
        )}
      >
        <div className="fixed top-0 bottom-0 h-screen" style={{ width: collapsed ? 64 : 240 }}>
          <Sidebar
            page={page}
            onNavigate={navigate}
            collapsed={collapsed}
            onToggleCollapse={() => setCollapsed((c) => !c)}
          />
        </div>
      </aside>

      {/* Main */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b bg-background/80 px-4 backdrop-blur md:px-8">
          {/* Mobile menu */}
          <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="lg:hidden">
                <Menu className="size-5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-64 p-0">
              <SheetTitle className="sr-only">Menú</SheetTitle>
              <Sidebar page={page} onNavigate={navigate} />
            </SheetContent>
          </Sheet>

          <div className="min-w-0 flex-1">
            <h1 className="truncate text-lg font-bold">{meta.title}</h1>
            <p className="truncate text-xs text-muted-foreground">
              {/* En el home, el subtítulo es la carrera completa (el selector la corta). */}
              {page === "dashboard" && carreraActiva ? carreraActiva.nombre : meta.sub}
            </p>
          </div>
          <ThemeToggle />
        </header>

        <main className="flex-1 px-4 py-6 md:px-8">
          {!hasData && page !== "importar" && (
            <div className="mb-6 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl bg-card px-4 py-3 text-sm ring-1 ring-border">
              <FolderOpen className="size-4 text-muted-foreground" />
              Todavía no cargaste datos.
              <button
                onClick={() => navigate("importar")}
                className="font-medium text-primary underline"
              >
                Cargar mis datos →
              </button>
            </div>
          )}
          {renderPage()}
        </main>
      </div>
    </div>
  );
}
