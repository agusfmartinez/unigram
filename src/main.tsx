import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ThemeProvider } from "@/components/theme-provider";
import App from "@/App";
import { registerSW } from "virtual:pwa-register";
import { iniciarCuenta } from "@/store/useCuenta";
import { recargarCatalogo } from "@/store/useCatalogo";
import "@/index.css";

iniciarCuenta();
recargarCatalogo();

// Service worker (PWA). autoUpdate: cuando hay versión nueva se activa y la
// página se recarga sola. Se busca update al volver a la app y cada hora.
if (import.meta.env.PROD) {
  registerSW({
    immediate: true,
    onRegisteredSW(_url, reg) {
      if (!reg) return;
      const buscar = () => {
        if (navigator.onLine) reg.update().catch(() => {});
      };
      setInterval(buscar, 60 * 60 * 1000);
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") buscar();
      });
    },
  });
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider>
      <App />
    </ThemeProvider>
  </StrictMode>,
);
