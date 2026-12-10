# uniGram

Web app para que estudiantes universitarios hagan seguimiento de su carrera académica, importando datos directamente desde el **SIU Guaraní** (sistema de gestión académica usado en universidades argentinas).
![alt text](public/img/unigram.webp)

Funciona 100% en el cliente (`localStorage`), sin cuenta. Opcionalmente, iniciando sesión con Google, los datos se sincronizan solos entre dispositivos vía Firebase (Firestore).

**Referencia actual:** UNAHUR — Tecnicatura Universitaria en Programación (TUP) / Licenciatura en Informática.

## Funcionalidades

- **Importar** plan de estudios, historia académica y oferta de materias desde archivos XLS exportados del SIU Guaraní.
- **Dashboard**: progreso general, avance por año, distribución de notas, materias en curso, próximas habilitadas.
- **Plan de estudios**: tabla con filtros por estado, búsqueda e indicador de correlativas.
- **Historia académica**: timeline de aprobaciones.
- **Correlatividades**: grafo interactivo de correlativas.
- **Oferta de materias**: selección de cursada + vista de horario semanal.
- **Calendario** de eventos académicos.
- **Créditos** extracurriculares.
- Soporte de múltiples carreras.
- Instalable como PWA (acceso directo mobile).

## Stack

- [Vite](https://vitejs.dev/) + React 19 + TypeScript
- [Tailwind CSS 4](https://tailwindcss.com/) + [shadcn/ui](https://ui.shadcn.com/) (radix-ui, cva, lucide-react)
- [Zustand](https://github.com/pmndrs/zustand) para estado global
- [SheetJS (xlsx)](https://sheetjs.com/) para parseo de archivos del SIU
- vite-plugin-pwa

## Estructura

```
src/
├── components/    # componentes UI (layout, shadcn/ui)
├── data/          # datos estáticos (ej. correlatividades hardcodeadas)
├── lib/parsers/   # parsers de XLS (plan de estudios, historia, oferta)
├── pages/         # vistas de la app (Dashboard, PlanEstudios, Oferta, etc.)
├── store/         # estado global (zustand)
└── types/         # tipos TypeScript compartidos
```

## Desarrollo

```bash
npm install
npm run dev       # servidor de desarrollo
npm run build     # build de producción (tsc -b && vite build)
npm run preview   # preview del build
npm run lint      # chequeo de tipos
```

## Cómo usar

1. Exportar desde el SIU Guaraní los XLS de plan de estudios, historia académica y/u oferta de materias.
2. Importarlos desde la sección **Importar** de la app.
3. Los datos quedan guardados en `localStorage` del navegador. Si iniciás sesión con Google, además se sincronizan con tu cuenta.

## Sincronización (Firebase)

Opcional. Sin las variables `VITE_FIREBASE_*` la app anda solo local y no muestra login.

1. Crear un proyecto en [Firebase Console](https://console.firebase.google.com/) y agregar una app **Web**.
2. **Authentication** → Sign-in method → habilitar **Google**. En *Settings → Authorized domains* agregar el dominio de producción, sin `https://` (ej. `webunigram.vercel.app`).
3. **Firestore Database** → crear base. En *Rules* pegar el contenido de [`firestore.rules`](firestore.rules) y publicar.
4. Copiar `.env.example` a `.env.local` y completar con la config del SDK.
5. Para el deploy, cargar las mismas variables en el hosting: en Vercel, *Project → Settings → Environment Variables* (y redeployar); en GitHub Actions, *Settings → Secrets and variables → Actions → Variables*.

Modelo: `usuarios/{uid}` (alumno), `usuarios/{uid}/carreras/{id}` (un doc por carrera), `usuarios/{uid}/datos/{historia|oferta}`. Los cambios se suben solos (debounce) y llegan en vivo a los otros dispositivos. En el primer login, si el dispositivo y la cuenta tienen datos distintos, la app pregunta cuáles conservar.
