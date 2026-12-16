// ─── Domain types ──────────────────────────────────────────────────────────

/**
 * regularizada: cursada aprobada, falta rendir el final. Ya habilita las
 * correlativas siguientes para cursar.
 */
export type EstadoMateria = "aprobado" | "en_curso" | "regularizada" | "pendiente" | "equivalencia";
export type Turno = "manana" | "tarde" | "noche";
export type TipoMateria = "materia" | "credito";
export type Nota = number | "C" | null;
export type CategoriaAca = "UC" | "EF";

/** Materia del plan de estudios de una carrera. */
export interface Materia {
  id: string; // código SIU (ej "788") o generado si no tiene
  codigo: string; // código numérico/alfanumérico del SIU
  nombre: string; // nombre limpio, sin el código entre paréntesis
  nombreAnterior?: string; // nombre que tenía antes esta materia (opcional, editable)
  tipo: TipoMateria; // 'credito' = actividades extracurriculares (AU_, CR_, etc.)
  anio: number | null; // 1, 2, 3 (año del plan)
  periodo: string;
  nota: Nota;
  estado: EstadoMateria;
  origen: string; // 'Promoción', 'Regularidad', etc.
  creditos: number;
  modulo: string; // nombre del módulo/sección en el plan
  esPrincipal: boolean; // true si es materia del plan principal (no crédito/genérica)
  fecha?: string; // fecha de aprobación (DD/MM/YYYY), editable a mano
  tituloIntermedio?: boolean; // true si cuenta para el título intermedio de la carrera
  /**
   * Categoría SACAU de una actividad de crédito ACA: "UC" (unidad curricular /
   * materia electiva, incluye las AU) o "EF" (experiencia formativa). Solo en
   * materias no principales.
   */
  categoriaAca?: CategoriaAca;
}

/**
 * Datos de cursada de una materia en curso, cargados a mano. Viven aparte de la
 * Materia (en `Carrera.cursadas`, por id de materia) para no "manchar" el plan:
 * son temporales al cuatrimestre y se borran al dejar de cursar.
 */
export interface Cursada {
  comision?: string;
  dias?: string[]; // "Lunes", "Miércoles", ...
  turno?: Turno;
  aula?: string;
  profesores?: string; // texto libre
  link?: string; // link de clase virtual (Meet/Zoom) u otro recurso
  parcial1?: string; // resultado del 1er parcial ("8", "Ausente")
  parcial2?: string;
  recuperatorio1?: string; // opcional
  recuperatorio2?: string; // opcional
  final?: string; // nota del final (opcional)
  fechaParcial1?: string; // DD/MM/YYYY
  fechaParcial2?: string;
  fechaRecuperatorio1?: string;
  fechaRecuperatorio2?: string;
  fechaExamen?: string; // fecha del examen final (DD/MM/YYYY)
  /** Llamados a final de una materia regularizada (hasta 5), en orden. */
  finales?: LlamadoFinal[];
}

export interface LlamadoFinal {
  fecha?: string; // DD/MM/YYYY
  nota?: string; // vacía = todavía no rendido
}

/** Entrada del historial académico (SIU la exporta sin distinción de carrera). */
export interface EntradaHistoria {
  actividad: string; // nombre completo con código entre paréntesis
  nombre: string; // nombre sin código
  codigo: string;
  fecha: string; // DD/MM/YYYY
  tipo: string; // 'Promocion', 'Regularidad', 'En curso'
  nota: string; // string crudo del SIU ("9", "C", "10", ...)
  notaNum: number | null;
  resultado: string; // 'Aprobado', 'Promocionado', etc.
}

/** Datos del alumno detectados en la cabecera del XLS del plan. */
export interface Alumno {
  nombre: string;
  legajo: string;
}

/** Una carrera importada, con su plan de estudios. */
export interface Carrera {
  id: string; // slug: "tup-v1", "lic-informatica-v2026"
  nombre: string; // "Tecnicatura Universitaria en Programación"
  codigo: string; // código SIU: "033"
  version: string; // versión del plan: "TUP_V1"
  universidad: string;
  materias: Materia[];
  /** Correlatividades por código de materia. Editable por el usuario. */
  correlatividades: Record<string, string[]>;
  /** Datos de cursada por id de materia (solo las que están en curso). */
  cursadas: Record<string, Cursada>;
  /** Cuatrimestre en curso (DD/MM/YYYY): acota las cursadas en el calendario. */
  cuatrimestreInicio?: string;
  cuatrimestreFin?: string;
  /** Escenarios del simulador de inscripción, por id de oferta. */
  simulaciones?: Record<string, EscenarioSim[]>;
  importadaEn: string; // ISO date string
}

/** Resultado del parseo del XLS de plan de estudios. */
export interface PlanParseResult {
  carrera: Omit<Carrera, "id" | "correlatividades" | "cursadas" | "importadaEn">;
  alumno: Alumno | null;
  /** Correlativas que trae el archivo (el PDF de UNLAM sí, el XLS del SIU no). */
  correlatividades?: Record<string, string[]>;
  /** De qué archivo salió. */
  formato?: "siu" | "pdf" | "plantilla";
  /** Filas descartadas o corregidas al leer (solo la plantilla). */
  avisos?: string[];
}

/**
 * Plan de estudios del catálogo compartido (Firestore `planes/{id}`). Lo carga
 * y edita un admin; lo leen todos. Sin datos del alumno: las materias van en
 * estado "pendiente", sin nota ni fecha.
 */
export interface PlanCatalogo {
  id: string; // mismo slug que Carrera.id: así se cruza con las carreras del usuario
  nombre: string;
  codigo: string;
  version: string;
  /** Id en `universidades`. Opcional: los planes publicados antes no lo tienen. */
  universidadId?: string;
  universidad: string; // nombre, copiado de la universidad para mostrar
  facultad: string;
  materias: Materia[];
  correlatividades: Record<string, string[]>;
  actualizadoEn: string; // ISO
  /**
   * Códigos de materias que se quitaron al editar el plan: se borran de las
   * cuentas que lo tienen (si el alumno no las tiene aprobadas ni en curso).
   */
  materiasQuitadas?: string[];
  /** Uid de quien lo publicó. Los planes viejos no lo tienen. */
  creadoPor?: string;
  /**
   * false = lo aportó un usuario y el admin todavía no lo revisó. Ausente o
   * true = verificado (los que publica el admin).
   */
  verificado?: boolean;
}

/** Universidad del catálogo (Firestore `universidades/{id}`), la carga el admin. */
export interface Universidad {
  id: string; // slug de la sigla o del nombre: "unahur"
  nombre: string;
  sigla: string;
  /** Facultades, institutos o departamentos donde se agrupan sus carreras. */
  facultades: string[];
  /**
   * Horario de cada turno ("HH:MM"), si no es el de siempre (8–12, 14–18,
   * 18–22). Ej.: en la UNLaM la noche es de 19 a 23.
   */
  turnos?: Partial<Record<Turno, { desde: string; hasta: string }>>;
  creadoPor?: string;
  /** Igual que en PlanCatalogo: false = aportada por un usuario, sin revisar. */
  verificado?: boolean;
}

/** Franja horaria de una comisión. `dia`: 1 = lunes … 6 = sábado. */
export interface Franja {
  dia: number;
  inicio: string; // "HH:MM"
  fin: string; // "HH:MM"
  modalidad: string; // "Presencial", "Virtual", "Combinada"…
}

/** Una comisión de una materia ofertada. */
export interface ComisionOferta {
  codigo: string; // código de la materia (cruza con Materia.codigo)
  materia: string; // nombre tal cual viene en la oferta
  comision: string; // "1", "2"… o el texto crudo si no es numérica
  turno: string;
  /** Vacío = horario a coordinar. */
  franjas: Franja[];
  docente?: string;
  modalidad?: string;
}

/**
 * Oferta de un cuatrimestre para un plan (Firestore `ofertas/{id}`). La carga
 * el admin o cualquier usuario (planilla de la facultad o plantilla de
 * horarios); la leen todos.
 */
export interface OfertaCatalogo {
  id: string; // `${planId}__${cuatrimestre}`
  planId: string;
  cuatrimestre: string; // "2026-1C"
  comisiones: ComisionOferta[];
  publicadoEn: string; // ISO
  /** uid de quien la cargó (si la cargó un usuario). */
  creadoPor?: string;
  /** false = aporte de un usuario sin revisar; ausente o true = verificada. */
  verificado?: boolean;
}

/**
 * Reclamo de un usuario sobre algo del catálogo que no puede corregir él mismo
 * (Firestore `reclamos/{id}`). Lo crea cualquiera con sesión; lo ve y lo
 * resuelve solo el admin.
 */
export interface Reclamo {
  id: string;
  tipo: "oferta" | "plan" | "calendario";
  /** Id del doc reclamado (`ofertas/{id}`, `planes/{id}` o `calendarios/{id}`). */
  objetivoId: string;
  planId: string;
  /** Qué se reclama, legible: "Lic. en X · 1er cuatrimestre 2026". */
  titulo: string;
  motivo: string;
  /** Cambio propuesto que el admin puede aplicar con un clic. */
  propuesta?: { tituloIntermedio: string[] };
  creadoPor: string;
  creadoEn: string; // ISO
}

export type TipoEventoAcademico =
  | "inscripcion"
  | "verificacion"
  | "clases"
  | "examenes"
  | "ingreso"
  | "tramite";

/** Horario de un evento según la paridad del DNI ("todos" = cualquier DNI). */
export interface TurnoDni {
  dni: "par" | "impar" | "todos";
  horario: string; // "8 a 11 h"
}

/** Una fila del calendario académico de la universidad. */
export interface EventoAcademico {
  titulo: string; // "Inscripción a materias"
  /** Sección del calendario de donde sale: "Segundo Cuatrimestre 2026". */
  seccion: string;
  tipo: TipoEventoAcademico;
  desde: string; // YYYY-MM-DD
  hasta: string; // YYYY-MM-DD (igual a `desde` si es un solo día)
  /** Departamentos a los que aplica, como los escribe la universidad. Vacío = todos. */
  departamentos: string[];
  /** Horario general ("10 a 18 h"), si no va por DNI. */
  horario?: string;
  turnos?: TurnoDni[];
}

/**
 * Calendario académico de una universidad (Firestore `calendarios/{universidadId}`).
 * Lo sincroniza cualquier alumno con una carrera de esa universidad desde la
 * página oficial; lo leen todos. Sin datos personales.
 */
export interface CalendarioCatalogo {
  id: string; // = universidadId
  universidadId: string;
  /** Plan de quien lo sincronizó: las reglas comprueban que sea de esa universidad. */
  planId: string;
  eventos: EventoAcademico[];
  /** Página de donde se leyó. */
  fuente: string;
  actualizadoEn: string; // ISO
  creadoPor: string;
  verificado: boolean;
}

/** Un armado posible de la inscripción: comisión elegida por código de materia. */
export interface EscenarioSim {
  id: string;
  nombre: string;
  seleccion: Record<string, string>; // codigo → comision
}
