/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

// Config de Firebase (sincronización con cuenta de Google). Es pública por
// diseño: identifica al proyecto, no da permisos. Sin ella, la app anda solo local.
interface ImportMetaEnv {
  readonly VITE_FIREBASE_API_KEY?: string;
  readonly VITE_FIREBASE_AUTH_DOMAIN?: string;
  readonly VITE_FIREBASE_PROJECT_ID?: string;
  readonly VITE_FIREBASE_STORAGE_BUCKET?: string;
  readonly VITE_FIREBASE_MESSAGING_SENDER_ID?: string;
  readonly VITE_FIREBASE_APP_ID?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
