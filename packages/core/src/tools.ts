import { addDays, diffDays, isDay, periodRange, type Day } from './dates.js';
import { daysLabel, plural, shortDay } from './format.js';
import { moodIcon } from './icons.js';
import {
  type CourseLanguage,
  COURSE_UNITS_MAX,
  PROJECT_CATEGORIES,
  PROJECT_CATEGORIES_MAX,
  PROJECT_CATEGORY_INFO,
  checkItems,
  type LegacyProjectTodo,
  type ProjectCategory,
  BOX_COLORS,
  CARE_KIND_INFO,
  CARE_KINDS,
  CODE_BOX_COLOR,
  CODE_LANGS,
  CONTENT_PLATFORMS,
  CONTENT_STAGES,
  cycleInfo,
  GOAL_CATEGORIES,
  cyclePredictions,
  hhmmToHours,
  IDEA_CATEGORIES,
  NOTE_DEFAULT_SUBJECT,
  NOTE_DEFAULT_TITLE,
  noteTag,
  splitTags,
  WORK_PROJECTS,
  WORK_PROJECT_INFO,
  WORK_STATUSES,
  legacyList,
  legacyObject,
  sleepMinutes,
  waterToday,
  nextDue,
  PERIOD_FLOWS,
  PET_SPECIES,
  PROJECT_STATUSES,
  PROJECT_PRIORITIES,
  PROJECT_PRIORITY_INFO,
  type ProjectPriority,
  SLEEP_QUALITY_LABELS,
  type CareKind,
  type ContentPlatform,
  type ContentStage,
  type GoalCategory,
  type IdeaCategory,
  type LegacyClass,
  type CourseLesson,
  type ActivityKind,
  type LegacyCourse,
  type LegacyContent,
  type LegacyData,
  type LegacyIdea,
  type LegacyJournal,
  type LegacyNote,
  type LegacyNoteBox,
  type LegacyPetCare,
  type LegacyReminder,
  type LegacyRoutine,
  type PeriodFlow,
  type PetSpecies,
  type ProjectStatus,
  type StepState,
  type TxType,
  type WorkProject,
  type WorkStatus,
  type LegacyWorkItem,
  type LegacyProject,
  type LegacyVentureItem,
  type VentureItemKind,
} from './legacy.js';
import { markdownToText } from './markdown.js';
import { legacyVault, vaultSecureOf } from './vault.js';

/**
 * Herramientas de la app anterior que comparten la web y el móvil: el
 * catálogo de «Más» (grupos, textos y cuentas) y las utilidades de fecha,
 * hora y agenda que usan sus pantallas. Sin dependencias de interfaz.
 */

// ---------- Catálogo de «Más» ----------

export type ToolGroup = 'organizacion' | 'estudio' | 'conocimiento' | 'personal' | 'salud';

/** Subgrupos de «Herramientas» en la barra lateral de la web y en «Más». */
export const TOOL_GROUPS: Array<{ id: ToolGroup; label: string }> = [
  { id: 'organizacion', label: 'Organización' },
  { id: 'estudio', label: 'Estudio y trabajo' },
  { id: 'conocimiento', label: 'Conocimiento' },
  { id: 'personal', label: 'Vida personal' },
  { id: 'salud', label: 'Salud' },
];

export type ToolId =
  | 'agenda'
  | 'pendientes'
  | 'calendario'
  | 'horario'
  | 'enfoque'
  | 'materias'
  | 'cursos'
  | 'proyectos'
  | 'roadmaps'
  | 'cuadernos'
  | 'contenido'
  | 'ideas'
  | 'trabajo'
  | 'emprendimientos'
  | 'notas'
  | 'boveda'
  | 'asistente'
  | 'finanzas'
  | 'compras'
  | 'metas'
  | 'mascotas'
  | 'pareja'
  | 'ejercicio'
  | 'sueno'
  | 'diario'
  | 'rutina'
  | 'ciclo';

export interface ToolInfo {
  id: ToolId;
  /** Ruta en la web (y en el móvil, si ya está allí). */
  path: `/${string}`;
  label: string;
  group: ToolGroup;
  description: string;
  /** Cuántos elementos tiene (con su unidad); sin cuenta, se muestra `note`. */
  count?: (d: LegacyData) => number;
  unit?: [string, string];
  note?: string;
  /** Solo aparece en el menú si la persona lo activa (Ciclo, como `showCycle` en la app anterior). */
  optIn?: 'cycle';
}

/** Todas las secciones de la app anterior, reconstruidas en la app nueva (tandas 1 a 4). */
export const TOOL_CATALOG: ToolInfo[] = [
  {
    id: 'agenda',
    path: '/agenda',
    label: 'Agenda',
    group: 'organizacion',
    description: 'Bloques de tu día y tareas por prioridad',
    count: (d) => legacyList(d, 'blocks').length + legacyList(d, 'tasks').length,
    unit: ['elemento', 'elementos'],
  },
  {
    id: 'pendientes',
    path: '/pendientes',
    label: 'Pendientes',
    group: 'organizacion',
    description: 'Tu lista de cosas por hacer, con subtareas',
    count: (d) => legacyList(d, 'todos').filter((t) => !t.done).length,
    unit: ['por hacer', 'por hacer'],
  },
  {
    id: 'calendario',
    path: '/calendario',
    label: 'Calendario',
    group: 'organizacion',
    description: 'Eventos de cada mes, entrenos, metas y diario',
    count: (d) => legacyList(d, 'reminders').length,
    unit: ['evento', 'eventos'],
  },
  {
    id: 'horario',
    path: '/horario',
    label: 'Horario',
    group: 'organizacion',
    description: 'Tus clases de la semana',
    count: (d) => legacyList(d, 'classes').length,
    unit: ['clase', 'clases'],
  },
  {
    id: 'enfoque',
    path: '/enfoque',
    label: 'Pomodoro',
    group: 'organizacion',
    description: 'Temporizador Pomodoro y tus horas de concentración',
    count: (d) => legacyList(d, 'focus').filter((f) => f.mode === 'focus').length,
    unit: ['sesión', 'sesiones'],
  },
  {
    id: 'materias',
    path: '/materias',
    label: 'Materias',
    group: 'estudio',
    description: 'Asignaturas, temas y avance del curso',
    count: (d) => legacyList(d, 'subjects').length,
    unit: ['materia', 'materias'],
  },
  {
    id: 'cursos',
    path: '/cursos',
    label: 'Cursos',
    group: 'estudio',
    description: 'Temas por estudiar con sus enlaces de YouTube u otras plataformas',
    count: (d) => legacyList(d, 'courses').filter((c) => c.status !== 'hecho').length,
    unit: ['por ver', 'por ver'],
  },
  {
    id: 'proyectos',
    path: '/proyectos',
    label: 'Proyectos',
    group: 'estudio',
    description: 'Trabajos y entregas con hitos y progreso',
    count: (d) => legacyList(d, 'projects').filter((p) => p.status !== 'entregado').length,
    unit: ['activo', 'activos'],
  },
  {
    id: 'roadmaps',
    path: '/roadmaps',
    label: 'Roadmaps',
    group: 'estudio',
    description: 'Tu ruta de estudio paso a paso',
    count: (d) => legacyList(d, 'roadmaps').length,
    unit: ['ruta', 'rutas'],
  },
  {
    id: 'cuadernos',
    path: '/cuadernos',
    label: 'Cuadernos',
    group: 'estudio',
    description: 'Apuntes en cajitas de texto y de código',
    count: (d) => legacyList(d, 'notebooks').length,
    unit: ['cuaderno', 'cuadernos'],
  },
  {
    id: 'contenido',
    path: '/contenido',
    label: 'Contenido',
    group: 'estudio',
    description: 'Tus videos: guion, notas y publicación',
    count: (d) => legacyList(d, 'content').length,
    unit: ['video', 'videos'],
  },
  {
    id: 'ideas',
    path: '/ideas',
    label: 'Ideas',
    group: 'estudio',
    description: 'Tu banco de ideas de apps, webs y marketing',
    count: (d) => legacyList(d, 'ideas').length,
    unit: ['idea', 'ideas'],
  },
  {
    id: 'trabajo',
    path: '/trabajo',
    label: 'Trabajo',
    group: 'estudio',
    description: 'Tareas de trabajo por proyecto',
    count: (d) => legacyList(d, 'workItems').filter((w) => !w.done).length,
    unit: ['por hacer', 'por hacer'],
  },
  {
    id: 'emprendimientos',
    path: '/emprendimientos',
    label: 'Emprendimientos',
    group: 'estudio',
    description: 'Tus negocios y proyectos con notas, imágenes, archivos y enlaces',
    count: (d) => legacyList(d, 'ventures').length,
    unit: ['proyecto', 'proyectos'],
  },
  {
    id: 'notas',
    path: '/notas',
    label: 'Notas',
    group: 'conocimiento',
    description: 'Apuntes en Markdown por materia, con imágenes',
    count: (d) => legacyList(d, 'notes').length,
    unit: ['nota', 'notas'],
  },
  {
    id: 'boveda',
    path: '/boveda',
    label: 'Bóveda',
    group: 'conocimiento',
    description: 'Contraseñas cifradas en tu dispositivo',
    count: (d) => (vaultSecureOf(d)?.items.length ?? 0) + legacyVault(d).length,
    unit: ['entrada', 'entradas'],
  },
  {
    id: 'asistente',
    path: '/asistente',
    label: 'Asistente',
    group: 'conocimiento',
    description: 'Chat con Gemini usando tu propia clave',
    note: 'Con tu clave',
  },
  {
    id: 'finanzas',
    path: '/finanzas',
    label: 'Finanzas',
    group: 'personal',
    description: 'Ingresos, gastos por categoría y presupuesto del mes',
    count: (d) => legacyList(d, 'transactions').length,
    unit: ['movimiento', 'movimientos'],
  },
  {
    id: 'compras',
    path: '/compras',
    label: 'Compras',
    group: 'personal',
    description: 'Lo que quieres comprar y un plan para ahorrar sin tocar tu fondo de emergencia',
    count: (d) => legacyList(d, 'wishes').filter((w) => !w.bought).length,
    unit: ['por comprar', 'por comprar'],
  },
  {
    id: 'metas',
    path: '/metas',
    label: 'Metas',
    group: 'personal',
    description: 'Objetivos con progreso y fecha límite',
    count: (d) => legacyList(d, 'goals').filter((g) => !g.done).length,
    unit: ['en curso', 'en curso'],
  },
  {
    id: 'mascotas',
    path: '/mascotas',
    label: 'Mascotas',
    group: 'personal',
    description: 'Tus mascotas y sus cuidados de cada día',
    count: (d) => legacyList(d, 'pets').length,
    unit: ['mascota', 'mascotas'],
  },
  {
    id: 'pareja',
    path: '/pareja',
    label: 'En pareja',
    group: 'personal',
    description: 'Fotos, metas y emprendimientos que comparten',
    note: 'Con tu pareja vinculada',
  },
  {
    id: 'ejercicio',
    path: '/ejercicio',
    label: 'Ejercicio',
    group: 'salud',
    description: 'Planes de entreno y tu historial',
    count: (d) => legacyList(d, 'workouts').length,
    unit: ['entreno', 'entrenos'],
  },
  {
    id: 'sueno',
    path: '/sueno',
    label: 'Sueño',
    group: 'salud',
    description: 'Horas y calidad de tus noches',
    count: (d) => legacyList(d, 'sleep').length,
    unit: ['noche', 'noches'],
  },
  {
    id: 'diario',
    path: '/diario',
    label: 'Diario',
    group: 'salud',
    description: 'Ánimo, gratitud y notas de cada día',
    count: (d) => legacyList(d, 'journal').length,
    unit: ['entrada', 'entradas'],
  },
  {
    id: 'rutina',
    path: '/rutina',
    label: 'Rutina',
    group: 'salud',
    description: 'Rutinas por hora y día, comidas y agua',
    count: (d) => legacyList(d, 'routines').length,
    unit: ['rutina', 'rutinas'],
  },
  {
    id: 'ciclo',
    path: '/ciclo',
    label: 'Ciclo',
    group: 'salud',
    description: 'Registro de tu regla y previsión del próximo periodo',
    count: (d) => legacyList(d, 'period').length,
    unit: ['día registrado', 'días registrados'],
    optIn: 'cycle',
  },
];

/** Lo que se muestra junto a cada herramienta en «Más»: «3 eventos», «Vacío» o su nota. */
export function toolStatus(tool: Pick<ToolInfo, 'count' | 'unit' | 'note'>, data: LegacyData | undefined): string {
  if (tool.count && tool.unit) {
    const n = data ? tool.count(data) : 0;
    return n ? plural(n, tool.unit[0], tool.unit[1]) : 'Vacío';
  }
  return tool.note ?? '';
}

// ---------- Horas y fechas locales ----------

/** 1.5 → "1 h 30 min"; 0.5 → "30 min". */
export function durationLabel(hours: number): string {
  const total = Math.round(hours * 60);
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** 1.25 → "1,3 h" (una cifra decimal, formato español). */
export const hoursShort = (h: number) => `${new Intl.NumberFormat('es', { maximumFractionDigits: 1 }).format(h)} h`;

/** Hora local actual en horas decimales. */
export const nowHours = (d = new Date()) => d.getHours() + d.getMinutes() / 60;

/** Día de la semana local, 1 = lunes … 7 = domingo. */
export const isoDay = (d = new Date()) => (d.getDay() === 0 ? 7 : d.getDay());

/** "2026-09-25" de una fecha local. */
export const localDayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** "HH:MM" de una fecha local. */
export const localTime = (d = new Date()) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

/** Símbolo de moneda de Finanzas (el mismo en web, móvil y Asistente). */
export const CURRENCY_SYMBOL = '$';

/** Cantidad con moneda: con céntimos, siempre dos decimales (1234.5 → "$1234,50"); sin ellos, ninguno (12345 → "$12.345"; -8 → "-$8"). */
export const money = (n: number) => {
  const cents = Math.round(n * 100) % 100 !== 0;
  const text = new Intl.NumberFormat('es', { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: 2 }).format(Math.abs(n));
  return `${n < 0 ? '-' : ''}${CURRENCY_SYMBOL}${text}`;
};

/** 465 → "7 h 45 min". */
export const minutesLabel = (m: number) => durationLabel(m / 60);

export interface Placed<T> {
  item: T;
  start: number;
  end: number;
  /** Columna dentro de su grupo de solapes y número de columnas del grupo. */
  lane: number;
  lanes: number;
}

/** Reparte en columnas los elementos que se solapan (como un calendario). */
export function layoutLanes<T>(items: Array<{ item: T; start: number; end: number }>): Array<Placed<T>> {
  const sorted = [...items].sort((a, b) => a.start - b.start || b.end - a.end);
  const out: Array<Placed<T>> = [];
  let group: Array<Placed<T>> = [];
  let laneEnds: number[] = [];
  let groupEnd = -Infinity;
  const flush = () => {
    const lanes = laneEnds.length;
    group.forEach((g) => (g.lanes = lanes));
    out.push(...group);
    group = [];
    laneEnds = [];
    groupEnd = -Infinity;
  };
  for (const it of sorted) {
    if (group.length && it.start >= groupEnd) flush();
    let lane = laneEnds.findIndex((e) => e <= it.start);
    if (lane < 0) {
      lane = laneEnds.length;
      laneEnds.push(it.end);
    } else laneEnds[lane] = it.end;
    group.push({ ...it, lane, lanes: 1 });
    groupEnd = Math.max(groupEnd, it.end);
  }
  if (group.length) flush();
  return out;
}

/** Días de un mes en una cuadrícula de lunes a domingo (null = hueco). */
export function monthWeeks(month: string): Array<Array<string | null>> {
  const y = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7));
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const lead = first === 0 ? 6 : first - 1;
  const cells: Array<string | null> = [...Array(lead).fill(null), ...Array.from({ length: n }, (_, i) => `${month.slice(0, 8)}${String(i + 1).padStart(2, '0')}`)];
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
}

/** Cabecera de la semana en los calendarios: letra visible y nombre completo para lectores. */
export const WEEK_HEAD = [
  ['L', 'lunes'],
  ['M', 'martes'],
  ['X', 'miércoles'],
  ['J', 'jueves'],
  ['V', 'viernes'],
  ['S', 'sábado'],
  ['D', 'domingo'],
] as const;

/** Días del mes de `month` ("2026-09-01"). */
export const daysInMonth = (month: Day) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();

/** Primer día del mes `n` meses antes o después. */
export const shiftMonth = (month: Day, n: number): Day => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + n, 1)).toISOString().slice(0, 10);

// ---------- Agenda ----------

/** Pasos de media hora entre `from` y `to` (incluidos). */
export const halfHours = (from: number, to: number) => Array.from({ length: Math.round((to - from) * 2) + 1 }, (_, i) => from + i / 2);

/** Bloques que se pueden dibujar (datos antiguos raros se ignoran, sin cambiarlos). */
export const drawableBlocks = <T extends { start: unknown; dur: unknown }>(blocks: T[]): Array<T & { start: number; dur: number }> =>
  blocks.filter((b): b is T & { start: number; dur: number } => typeof b.start === 'number' && typeof b.dur === 'number' && Number.isFinite(b.start) && Number.isFinite(b.dur) && b.dur > 0);

// ---------- Horario ----------

export const CLASS_DAY_NAMES = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'] as const;

/** "HH:MM" de 00:00 a 23:59, como guarda la app anterior. */
export const HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Una clase con día y horas válidos (fin posterior al inicio). */
export const validClass = (c: LegacyClass) => Number.isInteger(c.day) && c.day >= 1 && c.day <= 7 && HHMM_RE.test(c.start) && HHMM_RE.test(c.end) && c.end > c.start;

/** "8:30" → "08:30"; "0830" → "08:30". Lo que no se entiende se devuelve tal cual. */
export function normalizeHHMM(v: string): string {
  const t = v.trim();
  const m = /^(\d{1,2})[:.h]?(\d{2})$/.exec(t);
  if (!m) return t;
  return `${m[1].padStart(2, '0')}:${m[2]}`;
}

/**
 * Clases que se pueden dibujar. Acepta datos antiguos un poco distintos («8:00»,
 * el día como texto «1») y los muestra con la forma correcta, sin cambiar el dato.
 */
export function showableClasses(list: LegacyClass[]): LegacyClass[] {
  return list
    .map((c) => ({
      ...c,
      day: typeof (c.day as unknown) === 'string' && /^[1-7]$/.test(String(c.day)) ? Number(c.day) : c.day,
      start: typeof (c.start as unknown) === 'string' ? normalizeHHMM(c.start) : c.start,
      end: typeof (c.end as unknown) === 'string' ? normalizeHHMM(c.end) : c.end,
    }))
    .filter(validClass);
}

/** Horas que muestra la cuadrícula del Horario: de 7:00 a 21:00, ampliadas para que quepan todas las clases. */
/**
 * Nombre corto para la cuadrícula del teléfono, donde cada día mide unos 40 px:
 * sin «Curso de», «Clase de»… y, si empieza con un código («BUS206: …»), solo el código.
 */
export function shortClassLabel(title: string): string {
  const t = title.trim();
  const code = /^([A-Za-z]{2,5}\s?\d{2,4}[A-Za-z]?)\s*[:\-–]/.exec(t);
  if (code) return code[1].replace(/\s/g, '');
  const short = t.replace(/^(curso|clase|taller|diplomado|certificado|introducci[oó]n)(\s+(completo|b[aá]sico|gratis))?\s+(de|a|al|en|sobre|para)\s+(la\s+|el\s+|los\s+|las\s+)?/i, '');
  return (short || t).replace(/^./, (c) => c.toLocaleUpperCase('es'));
}

export function scheduleHours(classes: LegacyClass[]): { from: number; to: number } {
  if (!classes.length) return { from: 7, to: 21 };
  // Solo las horas con clases, con una hora libre antes y después (al menos 6 h a la vista).
  let from = Math.max(0, Math.min(...classes.map((c) => Math.floor(hhmmToHours(c.start)))) - 1);
  let to = Math.min(24, Math.max(...classes.map((c) => Math.ceil(hhmmToHours(c.end)))) + 1);
  while (to - from < 6) {
    if (from > 0) from--;
    if (to - from < 6 && to < 24) to++;
  }
  return { from, to };
}

/** La clase en curso o la siguiente de la semana (las clases se repiten cada semana). */
export function nextClass(classes: LegacyClass[], now: Date): { c: LegacyClass; wait: number; ongoing: boolean } | null {
  const nowMin = (isoDay(now) - 1) * 1440 + now.getHours() * 60 + now.getMinutes();
  let best: { c: LegacyClass; wait: number; ongoing: boolean } | null = null;
  for (const c of classes) {
    const start = (c.day - 1) * 1440 + hhmmToHours(c.start) * 60;
    const end = (c.day - 1) * 1440 + hhmmToHours(c.end) * 60;
    const ongoing = nowMin >= start && nowMin < end;
    const wait = ongoing ? -1 : (start - nowMin + 7 * 1440) % (7 * 1440);
    if (!best || wait < best.wait) best = { c, wait, ongoing };
  }
  return best;
}

/** «Ahora, hasta las 10:00», «Hoy a las 12:00 · en 2 h», «Mañana a las 8:00» o «Jueves a las 9:00». */
export function classWhenLabel(c: LegacyClass, wait: number, ongoing: boolean, now: Date): string {
  if (ongoing) return `Ahora, hasta las ${c.end}`;
  const today = isoDay(now);
  const inDays = (c.day - today + 7) % 7;
  if (inDays === 0 && wait < 1440) return `Hoy a las ${c.start} · en ${durationLabel(Math.max(wait, 1) / 60)}`;
  if (inDays === 1) return `Mañana a las ${c.start}`;
  return `${CLASS_DAY_NAMES[c.day - 1]} a las ${c.start}`;
}

/** Texto para lectores de pantalla de una clase. */
export const classDescription = (c: LegacyClass) => `${c.title}, ${CLASS_DAY_NAMES[c.day - 1].toLowerCase()} de ${c.start} a ${c.end}${c.room ? `, aula ${c.room}` : ''}`;

// ---------- Enfoque ----------

/** 1500000 → "25:00". */
export const focusClock = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

/** 90500 → "1 minuto y 31 segundos" (para lectores de pantalla). */
export const focusSpoken = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return [m && `${m} ${m === 1 ? 'minuto' : 'minutos'}`, r && `${r} ${r === 1 ? 'segundo' : 'segundos'}`].filter(Boolean).join(' y ') || '0 segundos';
};

// ---------- Calendario ----------

/** Marcas de cada día: eventos propios y, de solo lectura, lo que viene de otras secciones. */
export const CALENDAR_MARKS = {
  event: 'Evento',
  workout: 'Entreno',
  goal: 'Meta',
  journal: 'Diario',
  // Solo si Ciclo está activado, como en la app anterior (`user.showCycle`).
  period: 'Regla',
  predicted: 'Regla prevista',
} as const;
export type CalendarMark = keyof typeof CALENDAR_MARKS;

export interface CalendarWorkout {
  date?: unknown;
  plan?: unknown;
  minutes?: unknown;
}
export interface CalendarGoal {
  deadline?: unknown;
  title?: unknown;
}
export interface CalendarJournal {
  date?: unknown;
  mood?: unknown;
  note?: unknown;
  gratitude?: unknown;
}

/** Lista de otra sección leída con cuidado: solo objetos (la app anterior hacía `x || []`). */
export const looseList = <T>(data: Record<string, unknown> | undefined, key: string): T[] =>
  data && Array.isArray(data[key]) ? (data[key] as T[]).filter((x) => !!x && typeof x === 'object') : [];

/** Regla registrada y prevista del mes (misma estimación que Ciclo). Vacío si Ciclo no está activado. */
export function calendarCycleDays(data: LegacyData | undefined, month: Day, today: Day, showCycle: boolean): { period: Set<Day>; predicted: Set<Day> } {
  if (!showCycle) return { period: new Set(), predicted: new Set() };
  const period = legacyList(data, 'period');
  const cycle = legacyObject(data, 'cycle');
  const registered = new Set(period.map((p) => p.date).filter(isDay));
  const end = addDays(month, daysInMonth(month) - 1);
  return { period: registered, predicted: cyclePredictions(cycleInfo(period, cycle, today), cycle, month, end, registered).period };
}

/** Qué hay cada día del mes visible. Los eventos solo guardan el día del mes: se repiten todos los meses. */
export function calendarMarks(data: LegacyData | undefined, month: Day, cycleDays: { period: Set<Day>; predicted: Set<Day> }): Map<Day, Set<CalendarMark>> {
  const byDay = new Map<Day, Set<CalendarMark>>();
  const add = (d: unknown, k: CalendarMark) => {
    if (typeof d !== 'string' || !d.startsWith(month.slice(0, 7))) return;
    const key = d.slice(0, 10);
    byDay.set(key, (byDay.get(key) ?? new Set()).add(k));
  };
  const n = daysInMonth(month);
  for (const r of legacyList(data, 'reminders')) {
    // Un evento del 29, 30 o 31 sale el último día de los meses más cortos.
    if (r.on !== false && Number.isInteger(r.day) && r.day >= 1 && r.day <= 31) add(`${month.slice(0, 8)}${String(Math.min(r.day, n)).padStart(2, '0')}`, 'event');
  }
  looseList<CalendarWorkout>(data, 'workouts').forEach((w) => add(w.date, 'workout'));
  looseList<CalendarGoal>(data, 'goals').forEach((g) => add(g.deadline, 'goal'));
  looseList<CalendarJournal>(data, 'journal').forEach((j) => add(j.date, 'journal'));
  cycleDays.period.forEach((day) => add(day, 'period'));
  cycleDays.predicted.forEach((day) => add(day, 'predicted'));
  return byDay;
}

/**
 * ¿El evento mensual cae en este día? Un evento del 29, 30 o 31 se muestra el
 * último día de los meses más cortos (no desaparece).
 */
export function reminderFallsOn(r: Pick<LegacyReminder, 'day'>, day: Day): boolean {
  if (!Number.isInteger(r.day) || r.day < 1 || r.day > 31) return false;
  return Math.min(r.day, daysInMonth(`${day.slice(0, 7)}-01`)) === Number(day.slice(8, 10));
}

/** «: 2 eventos, entreno» para el nombre accesible de un día. */
export function describeCalendarDay(day: Day, marks: Map<Day, Set<CalendarMark>>, reminders: LegacyReminder[]): string {
  const set = marks.get(day);
  if (!set) return '';
  const events = reminders.filter((r) => r.on !== false && reminderFallsOn(r, day)).length;
  const parts = [...set].map((k) => (k === 'event' ? `${events} ${events === 1 ? 'evento' : 'eventos'}` : CALENDAR_MARKS[k].toLowerCase()));
  return `: ${parts.join(', ')}`;
}

// ---------- Tanda 2: Materias, Proyectos, Roadmaps, Cuadernos, Contenido e Ideas ----------

/** Color guardado si es un hex válido; si no, el de reserva. */
export const safeColor = (c: unknown, fallback: string): string => (typeof c === 'string' && /^#[0-9A-Fa-f]{6}$/.test(c) ? c : fallback);

/** Paleta con el color actual añadido si no está en ella (datos antiguos o copiados de una materia). */
export const paletteWith = (palette: readonly string[], color: string): string[] => (palette.some((c) => c.toLowerCase() === color.toLowerCase()) ? [...palette] : [...palette, color]);

/** Opciones de una lista con el valor actual añadido si no está en ella. */
export const optionsWith = (list: readonly string[], value: string): string[] => (!value || list.includes(value) ? [...list] : [...list, value]);

/** Id de un tema, hito o paso: randomUUID o "x" + 7 caracteres, como la app anterior. */
export function newLegacySubId(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (typeof c?.randomUUID === 'function') return c.randomUUID();
  return `x${Math.random().toString(36).slice(2, 9)}`;
}

/** Textos distintos y no vacíos, en orden alfabético español (filtros y sugerencias de Cuadernos). */
export const uniqueTexts = (list: unknown[]): string[] =>
  Array.from(new Set(list.filter((x): x is string => typeof x === 'string' && !!x.trim()))).sort((a, b) => a.localeCompare(b, 'es'));

/** Nombres de las materias del documento (sugerencias de Cuadernos). */
export function legacySubjectNames(data: Record<string, unknown> | undefined): string[] {
  const list = data?.subjects;
  return Array.isArray(list) ? uniqueTexts(list.map((s) => (s && typeof s === 'object' ? (s as { name?: unknown }).name : null))) : [];
}

// Un valor desconocido se muestra como el de por defecto, sin cambiar el dato.
export const projectPriorityOf = (p: { priority?: unknown }): ProjectPriority => (PROJECT_PRIORITIES.includes(p.priority as ProjectPriority) ? (p.priority as ProjectPriority) : 'media');

/**
 * Orden «terminar primero»: los pendientes en el orden que eligió la persona, y los entregados al final.
 * El orden de la lista es el que se guarda; esta función solo aparta los entregados.
 */
export function projectsInOrder<T extends { status?: unknown }>(list: readonly T[]): T[] {
  return [...list.filter((p) => projectStatusOf(p) !== 'entregado'), ...list.filter((p) => projectStatusOf(p) === 'entregado')];
}

/** Ids reordenados por prioridad (alta, media, baja), sin cambiar el orden dentro de cada prioridad. Entregados al final. */
export function projectIdsByPriority<T extends { id: string; status?: unknown; priority?: unknown }>(list: readonly T[]): string[] {
  const open = list.filter((p) => projectStatusOf(p) !== 'entregado');
  const sorted = open.map((p, i) => ({ p, i })).sort((a, b) => PROJECT_PRIORITY_INFO[projectPriorityOf(a.p)].rank - PROJECT_PRIORITY_INFO[projectPriorityOf(b.p)].rank || a.i - b.i);
  return [...sorted.map((x) => x.p.id), ...list.filter((p) => projectStatusOf(p) === 'entregado').map((p) => p.id)];
}

/** El proyecto que toca terminar primero (el primero sin entregar), o undefined. */
export const firstProject = <T extends { status?: unknown }>(list: readonly T[]): T | undefined => list.find((p) => projectStatusOf(p) !== 'entregado');

export const projectCategoryOf = (p: { category?: unknown }): ProjectCategory | null => (PROJECT_CATEGORIES.includes(p.category as ProjectCategory) ? (p.category as ProjectCategory) : null);

/**
 * Las categorías de un proyecto: la lista nueva (`categories`) o, si es de antes,
 * su única `category`. Sin repetir; las de la lista van con su clave.
 */
export function projectCategoriesOf(p: { category?: unknown; categories?: unknown }): string[] {
  const raw = Array.isArray(p.categories) ? p.categories : projectCategoryOf(p) ? [p.category] : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const c of raw) {
    if (typeof c !== 'string' || !c.trim()) continue;
    const v = projectCategoryKey(c);
    const k = v.toLocaleLowerCase('es');
    if (!seen.has(k)) {
      seen.add(k);
      out.push(v);
    }
  }
  return out.slice(0, PROJECT_CATEGORIES_MAX);
}

/** Una categoría escrita a mano que coincide con una de la lista se guarda con su clave. */
export function projectCategoryKey(c: string): string {
  const t = c.trim().slice(0, 40);
  const known = PROJECT_CATEGORIES.find((k) => k === t || PROJECT_CATEGORY_INFO[k].label.toLocaleLowerCase('es') === t.toLocaleLowerCase('es'));
  return known ?? t;
}

/** Nombre visible de una categoría (la de la lista o la que escribió la persona). */
export const projectCategoryLabel = (c: string): string => (PROJECT_CATEGORIES.includes(c as ProjectCategory) ? PROJECT_CATEGORY_INFO[c as ProjectCategory].label : c);

/** Todas las categorías para elegir: las de la lista y las propias que ya usan tus proyectos. */
export function projectCategoryChoices(projects: Array<{ category?: unknown; categories?: unknown }>): string[] {
  const own = projects.flatMap((p) => projectCategoriesOf(p)).filter((c) => !PROJECT_CATEGORIES.includes(c as ProjectCategory));
  return [...PROJECT_CATEGORIES, ...[...new Set(own)].sort((a, b) => a.localeCompare(b, 'es'))];
}

/** Lo que se guarda: la lista y, para lo que lee solo una, la primera de la lista conocida. */
export function projectCategoriesPatch(list: string[]): { categories: string[]; category: ProjectCategory | '' } {
  const categories = projectCategoriesOf({ categories: list });
  return { categories, category: (categories.find((c) => PROJECT_CATEGORIES.includes(c as ProjectCategory)) as ProjectCategory | undefined) ?? '' };
}

/** Lo que falta y las mejoras de un proyecto, con ids seguros. */
export function projectTodos(p: { todos?: unknown }, makeId: () => string): LegacyProjectTodo[] {
  return checkItems<LegacyProjectTodo>(p.todos, makeId).map((t) => ({ ...t, kind: t.kind === 'mejora' ? 'mejora' : 'falta' }));
}

/** El enlace para abrir el correo de un proyecto: el que se guardó o el webmail de su dominio (cPanel). */
export function projectMailLink(p: { email?: unknown; mailUrl?: unknown }): string | null {
  if (typeof p.mailUrl === 'string' && /^https?:\/\//i.test(p.mailUrl.trim())) return p.mailUrl.trim();
  const domain = typeof p.email === 'string' ? p.email.trim().split('@')[1] : '';
  return domain && /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(domain) ? `https://${domain.toLowerCase()}/webmail` : null;
}

export const projectStatusOf = (p: { status?: unknown }): ProjectStatus => (PROJECT_STATUSES.includes(p.status as ProjectStatus) ? (p.status as ProjectStatus) : 'curso');
export const contentPlatformOf = (c: Pick<LegacyContent, 'platform'>): ContentPlatform => (CONTENT_PLATFORMS.includes(c.platform) ? c.platform : 'otro');
export const contentStageOf = (c: Pick<LegacyContent, 'stage'>): ContentStage => (CONTENT_STAGES.includes(c.stage) ? c.stage : 'idea');
export const ideaCategoryOf = (i: Pick<LegacyIdea, 'category'>): IdeaCategory => (IDEA_CATEGORIES.includes(i.category) ? i.category : 'otro');

/** Nombre de cada estado de un paso de roadmap. */
export const STEP_STATE_LABEL: Record<StepState, string> = { done: 'Completada', current: 'En curso', next: 'Siguiente', locked: 'Bloqueada' };

/** Clases por día de la semana y hora (la primera es la «próxima» de una materia). */
export const byWeekday = (a: LegacyClass, b: LegacyClass) => a.day - b.day || String(a.start).localeCompare(String(b.start));

/** Tipo de una cajita: cualquier otro valor es de texto, como en la app anterior. */
export const noteBoxKind = (b: Pick<LegacyNoteBox, 'kind'>): 'text' | 'code' => (b.kind === 'code' ? 'code' : 'text');

/** Cajita nueva como la crea la app anterior: amarilla de texto, o de código oscura en `js`. */
export const newNoteBox = (id: string, notebookId: string, kind: 'text' | 'code'): LegacyNoteBox => ({
  id,
  notebookId,
  title: '',
  text: '',
  color: kind === 'code' ? CODE_BOX_COLOR : BOX_COLORS[0],
  kind,
  lang: kind === 'code' ? CODE_LANGS[0] : '',
});

/** Referencia a una imagen de la app anterior (`coreimg:<id>`), guardada en la nube con /api/images. */
export const CORE_IMG = /coreimg:([A-Za-z0-9_-]{1,80})/g;
const DATA_IMG_IN_TEXT = /data:image\/[a-z+.-]+;base64,[A-Za-z0-9+/=]+/g;
/** Imagen en base64 que se puede mostrar sin riesgo (solo formatos de imagen de mapa de bits). */
export const DATA_IMAGE = /^data:image\/(?:png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=]+$/i;

/** Ids `coreimg:` de un texto, sin repetir. */
export const coreImageIds = (text: string): string[] => Array.from(new Set(Array.from(text.matchAll(CORE_IMG), (m) => m[1])));

/** Imágenes incrustadas en base64 en un texto, sin repetir. */
export const inlineImages = (text: string): string[] => Array.from(new Set(text.match(DATA_IMG_IN_TEXT) ?? []));

// ---------- Tanda 3: Finanzas, Metas, Mascotas, Ciclo, Ejercicio, Sueño, Diario y Rutina ----------

/** "12,30" o "12.30" → 12.3 (hasta dos decimales). null si no es una cantidad. */
export function parseAmount(text: string): number | null {
  const t = text.trim().replace(/\s/g, '').replace(/^\$/, ''); // «$12,50» también vale
  if (!/^\d+([.,]\d{1,2})?$/.test(t)) return null;
  return Number(t.replace(',', '.'));
}

/** Todo lo que no es `income` cuenta como gasto, como la app anterior. */
export const txTypeOf = (t: { type?: unknown }): TxType => (t.type === 'income' ? 'income' : 'expense');

/** Del más reciente al más antiguo por `date` (historiales de Finanzas, Ejercicio, Sueño y Diario). */
export const byDateDesc = <T extends { date: string }>(a: T, b: T) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0);

/** Por hora "HH:MM"; sin hora, al final (rutinas, comidas y cuidados). */
export const byTime = <T extends { time?: string }>(a: T, b: T) => (a.time || '99').localeCompare(b.time || '99');

// Un valor desconocido se muestra como el de por defecto, sin cambiar el dato.
export const goalCategoryOf = (g: { category?: unknown }): GoalCategory => (GOAL_CATEGORIES.includes(g.category as GoalCategory) ? (g.category as GoalCategory) : 'personal');
export const petSpeciesOf = (p: { species?: unknown }): PetSpecies => (PET_SPECIES.includes(p.species as PetSpecies) ? (p.species as PetSpecies) : 'other');
export const careKindOf = (c: { kind?: unknown }): CareKind => (CARE_KINDS.includes(c.kind as CareKind) ? (c.kind as CareKind) : 'otro');
export const periodFlowOf = (p: { flow?: unknown }): PeriodFlow => (PERIOD_FLOWS.includes(p.flow as PeriodFlow) ? (p.flow as PeriodFlow) : 'medium');

/** Días de la semana guardados ("1234567", 1 = lunes); si no son válidos, todos (el valor por defecto de la app anterior). */
export const weekdaysOf = (d: unknown): string => (typeof d === 'string' && /^[1-7]{1,7}$/.test(d) ? d : '1234567');

/** «Vence hoy», «Faltan 3 días · 29 sept», «Venció hace 2 días · 24 sept». null sin fecha válida. */
export function goalDeadlineLabel(deadline: unknown, today: Day): { text: string; late: boolean } | null {
  if (!isDay(deadline)) return null;
  const d = diffDays(today, deadline);
  if (d === 0) return { text: 'Vence hoy', late: false };
  if (d > 0) return { text: `${d === 1 ? 'Falta 1 día' : `Faltan ${d} días`} · ${shortDay(deadline)}`, late: false };
  return { text: `Venció hace ${-d === 1 ? '1 día' : `${-d} días`} · ${shortDay(deadline)}`, late: true };
}

/** Nombre de cada día de la semana (1 = lunes): «El jueves» y nombres para lectores del selector de días. */
export const WEEKDAY_LONG_NAMES = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'] as const;

/** Cuándo toca un cuidado: «Hoy a las 08:00 · pendiente», «Mañana a las 18:00», «El jueves», «Los sábados». */
export function careDueLabel(care: Pick<LegacyPetCare, 'days' | 'time' | 'enabled' | 'lastDone'>, now: Date): string {
  const due = nextDue(care, now);
  if (!due) return 'Aviso desactivado';
  const at = due.time ? ` a las ${due.time}` : '';
  if (due.inDays === 0) return `Hoy${at}${due.late ? ' · pendiente' : ''}`;
  if (due.inDays === 1) return `Mañana${at}`;
  // Si solo toca un día a la semana, «Los sábados» ya dice cuándo es el próximo.
  const days = weekdaysOf(care.days);
  if (days.length === 1) return `${daysLabel(days)}${at}`;
  const iso = ((now.getDay() === 0 ? 7 : now.getDay()) - 1 + due.inDays) % 7;
  return `El ${WEEKDAY_LONG_NAMES[iso]}${at}`;
}

/** Línea de un cuidado: «Hecho hoy · Todos los días» o cuándo toca con sus días. */
export function careWhen(care: Pick<LegacyPetCare, 'days' | 'time' | 'enabled' | 'lastDone'>, done: boolean, now: Date): string {
  const days = daysLabel(weekdaysOf(care.days));
  if (done) return `Hecho hoy · ${days}`;
  const due = careDueLabel(care, now);
  return due.startsWith(days) ? due : `${due} · ${days}`;
}

/** «24–28 sept» dentro del mismo mes; si no, «30 sept – 3 oct». */
export const daySpan = (a: Day, b: Day) => (a === b ? shortDay(a) : a.slice(0, 7) === b.slice(0, 7) ? `${Number(a.slice(8))}–${shortDay(b)}` : `${shortDay(a)} – ${shortDay(b)}`);

/** Último día del mes de `month` ("2026-09-01" → "2026-09-30"). */
export const monthEnd = (month: Day): Day => addDays(`${month.slice(0, 7)}-01`, daysInMonth(`${month.slice(0, 7)}-01`) - 1);

/** Nombres de los meses en minúscula, como el `when` de los avisos de Ciclo. */
export const MONTH_NAMES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'] as const;

/** Color del aviso de Ciclo: el rosa de la paleta de eventos (el #E5487D de la app anterior no está en ella). */
export const PERIOD_REMINDER_COLOR = '#EC6A9C';

/** «Recordarme el próximo periodo»: un evento del Calendario el día del mes previsto, como la app anterior. */
export const periodReminder = (id: string, nextStart: Day): LegacyReminder => ({
  id,
  day: Number(nextStart.slice(8)),
  // Sin emoji delante (los de antes se muestran sin él con `displayTitle`).
  title: 'Posible inicio del periodo',
  when: MONTH_NAMES[Number(nextStart.slice(5, 7)) - 1],
  color: PERIOD_REMINDER_COLOR,
  icon: 'doc',
  on: true,
});

/** «Agendar» un plan de Ejercicio: una rutina diaria a las 18:00, como la app anterior. */
export const workoutRoutine = (id: string, plan: string): LegacyRoutine => ({ id, title: `Entreno: ${plan}`, time: '18:00', days: '1234567', icon: 'bell', sound: true, enabled: true });

/** Calidad de una noche: «Buena (4/5)» o «Sin calidad». */
export const sleepQualityLabel = (q: unknown) => (typeof q === 'number' && Number.isInteger(q) && q >= 1 && q <= 5 ? `${SLEEP_QUALITY_LABELS[q - 1]} (${q}/5)` : 'Sin calidad');

/** Cifras del Diario: entradas de este mes (UTC), racha de días seguidos y ánimo más frecuente de las últimas 30. */
export function journalStats(list: Array<Pick<LegacyJournal, 'date' | 'mood'>>, today: Day): { month: number; streak: number; top: string | null; topLabel: string | null } {
  const entries = list.filter((j) => isDay(j.date)).sort(byDateDesc);
  const days = new Set(entries.map((e) => e.date));
  let day = days.has(today) ? today : addDays(today, -1);
  let streak = 0;
  while (days.has(day)) {
    streak++;
    day = addDays(day, -1);
  }
  const counts = new Map<string, number>();
  for (const e of entries.slice(0, 30)) if (typeof e.mood === 'string' && e.mood) counts.set(e.mood, (counts.get(e.mood) ?? 0) + 1);
  const top = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  return {
    month: entries.filter((e) => e.date.startsWith(today.slice(0, 7))).length,
    streak,
    top,
    topLabel: moodIcon(top)?.label ?? null,
  };
}

/** Filtro de días de Rutina: 0 = todos, 1 = lunes … 7 = domingo. */
export const ROUTINE_DAY_FILTERS = [
  { iso: 0, short: 'Todos', long: 'Todos los días' },
  { iso: 1, short: 'L', long: 'Lunes' },
  { iso: 2, short: 'M', long: 'Martes' },
  { iso: 3, short: 'X', long: 'Miércoles' },
  { iso: 4, short: 'J', long: 'Jueves' },
  { iso: 5, short: 'V', long: 'Viernes' },
  { iso: 6, short: 'S', long: 'Sábado' },
  { iso: 7, short: 'D', long: 'Domingo' },
] as const;

/** Añadir o quitar un día ("135" + 2 → "1235"). Nunca deja la lista vacía (devuelve la anterior). */
export function toggleWeekday(days: string, iso: string): string {
  const next = days.includes(iso) ? days.replace(iso, '') : [...days, iso].sort().join('');
  return next || days;
}

// ---------- Tanda 4: Notas y Trabajo ----------

/** Orden alfabético español sin distinguir mayúsculas ni tildes. */
export const byNameEs = (a: string, b: string) => a.localeCompare(b, 'es', { sensitivity: 'base' });

/** Texto para buscar: sin tildes y en minúsculas («Física» encuentra «fisica»). */
export const searchFold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/**
 * ¿Coincide con la búsqueda? Sin tildes ni mayúsculas, y cada palabra tiene
 * que aparecer en alguno de los campos («pagar luz» encuentra «Pagar la luz»).
 */
export function matchesSearch(query: string, ...fields: unknown[]): boolean {
  const words = searchFold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = searchFold(fields.filter((f) => typeof f === 'string' || typeof f === 'number').join(' \u0000 '));
  return words.every((w) => hay.includes(w));
}

// Una nota con datos raros se muestra con los valores por defecto, sin cambiar el dato.
/** Nota recién creada que nunca se escribió: sin título propio ni texto. Se borra al salir del editor. */
export const noteIsBlank = (n: { title?: string | null; body?: string | null }): boolean => {
  const t = (n.title ?? '').trim();
  return (!t || t === NOTE_DEFAULT_TITLE) && !(n.body ?? '').trim();
};

export const noteSubjectOf = (n: Pick<LegacyNote, 'subject'>): string => (typeof n.subject === 'string' && n.subject.trim() ? n.subject.trim() : NOTE_DEFAULT_SUBJECT);
export const noteTitleOf = (n: Pick<LegacyNote, 'title'>): string => (typeof n.title === 'string' && n.title.trim() ? n.title : NOTE_DEFAULT_TITLE);
export const noteBodyOf = (n: Pick<LegacyNote, 'body'>): string => (typeof n.body === 'string' ? n.body : '');
/** Color de la nota: el guardado (`tag`) o el calculado de su materia. */
export const noteColorOf = (n: Pick<LegacyNote, 'tag' | 'subject'>): string => safeColor(n.tag, noteTag(noteSubjectOf(n)));
/** Texto de la tarjeta: el principio de la nota sin marcas de Markdown. */
export const notePreview = (n: Pick<LegacyNote, 'body'>): string => markdownToText(noteBodyOf(n).slice(0, 1500)).slice(0, 160);

/** Etiquetas de todas las notas, en minúsculas, sin repetir y en orden alfabético. */
export const noteTagList = (notes: Array<Pick<LegacyNote, 'tags'>>): string[] =>
  Array.from(new Set(notes.flatMap((n) => splitTags(n.tags).map((t) => t.toLowerCase())))).sort(byNameEs);

/** Notas que coinciden con la búsqueda (título, materia, etiquetas y texto) y con la etiqueta elegida. */
export function filterNotes<N extends LegacyNote>(notes: N[], query: string, tag: string): N[] {
  const q = searchFold(query.trim());
  return notes.filter(
    (n) =>
      (!tag || splitTags(n.tags).some((t) => t.toLowerCase() === tag)) &&
      (!q || searchFold(`${noteTitleOf(n)} ${noteSubjectOf(n)} ${n.tags ?? ''} ${noteBodyOf(n).slice(0, 20_000)}`).includes(q)),
  );
}

/** Biblioteca por materia, como la app anterior: materias en orden alfabético. */
export function groupNotesBySubject<N extends LegacyNote>(notes: N[]): Array<[string, N[]]> {
  const map = new Map<string, N[]>();
  for (const n of notes) map.set(noteSubjectOf(n), [...(map.get(noteSubjectOf(n)) ?? []), n]);
  return [...map].sort(([a], [b]) => byNameEs(a, b));
}

// Proyecto y estado desconocidos (datos raros) se muestran como el primero, sin cambiar el dato.
export const workProjectOf = (w: Pick<LegacyWorkItem, 'project'>): WorkProject => (WORK_PROJECTS.includes(w.project as WorkProject) ? (w.project as WorkProject) : 'p1');

export interface WorkProjectView {
  id: string;
  label: string;
  color: string;
  /** true si es un proyecto de la sección Proyectos. */
  real: boolean;
}

const NO_PROJECT: WorkProjectView = { id: '', label: 'Sin proyecto', color: '#8A8F98', real: false };

/** Proyecto al que pertenece una tarea de Trabajo: uno real de Proyectos, uno de los fijos antiguos o ninguno. */
export function workProjectView(w: Pick<LegacyWorkItem, 'project'>, projects: Array<Pick<LegacyProject, 'id' | 'title' | 'color'>>): WorkProjectView {
  const real = projects.find((p) => p.id === w.project);
  if (real) return { id: real.id, label: real.title || 'Proyecto sin nombre', color: real.color || '#8A8F98', real: true };
  if (WORK_PROJECTS.includes(w.project as WorkProject)) return { id: w.project, ...WORK_PROJECT_INFO[w.project as WorkProject], real: false };
  return NO_PROJECT;
}

/** Opciones para elegir proyecto: los de Proyectos sin entregar, «Sin proyecto» y, si la tarea ya lo tiene, su proyecto actual. */
export function workProjectOptions(projects: Array<Pick<LegacyProject, 'id' | 'title' | 'color' | 'status'>>, current = ''): WorkProjectView[] {
  const open = projects.filter((p) => p.status !== 'entregado' || p.id === current).map((p) => workProjectView({ project: p.id }, projects));
  const out = [...open, NO_PROJECT];
  if (current && !out.some((o) => o.id === current)) out.push(workProjectView({ project: current }, projects));
  return out;
}
export const workStatusOf = (w: Pick<LegacyWorkItem, 'status'>): WorkStatus => (WORK_STATUSES.includes(w.status) ? w.status : 'todo');

/** Mismos grupos que la app anterior: en curso, por hacer y hecho. */
export const WORK_BUCKETS: Array<{ id: 'curso' | 'todo' | 'hecho'; label: string }> = [
  { id: 'curso', label: 'En curso' },
  { id: 'todo', label: 'Por hacer' },
  { id: 'hecho', label: 'Hecho' },
];
export const workBucketOf = (w: Pick<LegacyWorkItem, 'done' | 'status'>): 'curso' | 'todo' | 'hecho' => (w.done ? 'hecho' : workStatusOf(w));

// ---------- Cursos ----------

/** «youtube.com/watch?v=…» → «https://youtube.com/watch?v=…». Vacío se queda vacío. */
export function normalizeCourseUrl(v: string): string {
  const t = v.trim();
  if (!t) return '';
  return /^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`;
}

/** Un enlace que se puede guardar y abrir (solo http y https). */
export function validCourseUrl(v: string): boolean {
  if (!v) return true;
  try {
    const u = new URL(v);
    return (u.protocol === 'http:' || u.protocol === 'https:') && u.hostname.includes('.') && v.length <= 2000;
  } catch {
    return false;
  }
}

const COURSE_SITES: Array<{ match: RegExp; label: string; video: boolean }> = [
  { match: /(^|\.)(youtube\.com|youtu\.be)$/, label: 'YouTube', video: true },
  { match: /(^|\.)udemy\.com$/, label: 'Udemy', video: false },
  { match: /(^|\.)coursera\.org$/, label: 'Coursera', video: false },
  { match: /(^|\.)platzi\.com$/, label: 'Platzi', video: false },
  { match: /(^|\.)domestika\.org$/, label: 'Domestika', video: false },
  { match: /(^|\.)edx\.org$/, label: 'edX', video: false },
  { match: /(^|\.)khanacademy\.org$/, label: 'Khan Academy', video: false },
  { match: /(^|\.)crehana\.com$/, label: 'Crehana', video: false },
  { match: /(^|\.)skillshare\.com$/, label: 'Skillshare', video: false },
  { match: /(^|\.)linkedin\.com$/, label: 'LinkedIn Learning', video: false },
  { match: /(^|\.)vimeo\.com$/, label: 'Vimeo', video: true },
  { match: /(^|\.)twitch\.tv$/, label: 'Twitch', video: true },
];

/** De dónde es un enlace: «YouTube», «Udemy»… o el dominio («miweb.com»). */
export function courseSource(url: string): { label: string; video: boolean } | null {
  if (!url) return null;
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
    const site = COURSE_SITES.find((s) => s.match.test(host));
    return site ? { label: site.label, video: site.video } : { label: host, video: false };
  } catch {
    return null;
  }
}

/** Academias y plataformas habituales, para elegirlas sin escribir. */
export const COURSE_ACADEMIES = ['YouTube', 'Platzi', 'Udemy', 'Coursera', 'EDteam', 'Domestika', 'Crehana', 'freeCodeCamp', 'LinkedIn Learning', 'edX', 'Khan Academy', 'Google'] as const;

/** Nombre que se muestra: el título, o la plataforma si solo hay enlace. */
export const courseName = (c: { title?: string; url?: string; topic?: string }) => c.title?.trim() || (c.url ? `Curso en ${courseSource(c.url)?.label ?? 'internet'}` : (c.topic ?? 'Curso'));

/** Cursos agrupados por tema, en el orden en que aparece cada tema por primera vez. */
export function coursesByTopic<T extends { topic: string }>(list: T[]): Array<{ topic: string; items: T[] }> {
  const groups = new Map<string, { topic: string; items: T[] }>();
  for (const c of list) {
    const topic = (c.topic ?? '').trim() || 'Sin tema';
    const key = topic.toLocaleLowerCase('es');
    const g = groups.get(key) ?? groups.set(key, { topic, items: [] }).get(key)!;
    g.items.push(c);
  }
  return [...groups.values()];
}

/**
 * Cursos de un tema por subcategoría, en el orden en que aparece cada una:
 * primero los que no tienen subcategoría (`subtopic: ''`).
 */
export function coursesBySubtopic<T extends { subtopic?: string }>(list: T[]): Array<{ subtopic: string; items: T[] }> {
  const groups = new Map<string, { subtopic: string; items: T[] }>();
  groups.set('', { subtopic: '', items: [] });
  for (const c of list) {
    const subtopic = (c.subtopic ?? '').trim();
    const key = subtopic.toLocaleLowerCase('es');
    const g = groups.get(key) ?? groups.set(key, { subtopic, items: [] }).get(key)!;
    g.items.push(c);
  }
  return [...groups.values()].filter((g) => g.items.length);
}

/** Quién lo dicta: el canal o academia escrito, o si no, la plataforma del enlace. */
export const courseOrigin = (c: { source?: string; url?: string }): string => c.source?.trim() || (c.url ? (courseSource(c.url)?.label ?? '') : '');

/**
 * Video (y lista) de un enlace de YouTube, para verlo dentro de la app y
 * guardar dónde se pausó. `null` si no es de YouTube o no tiene video ni lista.
 */
export function youtubeRef(url: string): { video: string; list: string; start: number } | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase().replace(/^(www|m|music)\./, '');
  const id = (v: string | null | undefined) => (v && /^[\w-]{6,20}$/.test(v) ? v : '');
  let video = '';
  if (host === 'youtu.be') video = id(u.pathname.split('/')[1]);
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const parts = u.pathname.split('/').filter(Boolean);
    video = parts[0] === 'watch' ? id(u.searchParams.get('v')) : ['embed', 'shorts', 'live', 'v'].includes(parts[0]) ? id(parts[1]) : '';
  } else return null;
  const list = u.searchParams.get('list') ?? '';
  const t = u.searchParams.get('t') ?? u.searchParams.get('start') ?? '';
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(t);
  const start = m ? Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) : 0;
  if (!video && !/^[\w-]{10,64}$/.test(list)) return null;
  return { video, list: /^[\w-]{10,64}$/.test(list) ? list : '', start };
}

/** Porcentaje visto (0-100): con YouTube, la posición guardada; si no, lo que anotó la persona. */
export function courseProgress(c: Pick<LegacyCourse, 'progress' | 'position' | 'duration' | 'status'> & { lessons?: LegacyCourse['lessons'] }): number {
  if (c.status === 'hecho') return 100;
  // Con lecciones, el avance es cuántas marcaste como vistas.
  if (c.lessons?.length) return Math.round((c.lessons.filter((l) => l.done).length / c.lessons.length) * 100);
  const p = typeof c.progress === 'number' ? c.progress : c.duration && c.position ? (c.position / c.duration) * 100 : 0;
  return Math.max(0, Math.min(100, Math.round(p)));
}

/** 75 → «1:15», 3725 → «1:02:05». */
export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** Texto corto de dónde se quedó: «Lección 12 · 40 %» o «Vas en 12:05 de 45:10». */
export function courseResume(c: LegacyCourse): string {
  const pct = courseProgress(c);
  if (c.status === 'hecho') return 'Terminado';
  if (c.lessons?.length) {
    const done = c.lessons.filter((l) => l.done).length;
    const next = currentLesson(c);
    const at = next?.position ? ` en ${formatClock(next.position)}` : '';
    const spot = c.spot?.trim() ? ` · ${c.spot.trim()}` : '';
    return `${done} de ${c.lessons.length} lecciones${next && (done || at) ? ` · sigue «${next.title}»${at}` : ''}${spot}`;
  }
  const parts: string[] = [];
  if (c.spot?.trim()) parts.push(c.spot.trim());
  else if (c.position && c.duration) parts.push(`Vas en ${formatClock(c.position)} de ${formatClock(c.duration)}`);
  else if (c.position) parts.push(`Vas en ${formatClock(c.position)}`);
  if (pct > 0 && !(c.position && c.duration && !c.spot)) parts.push(`${pct} %`);
  return parts.join(' · ');
}

/** Dónde va un reproductor: segundo, duración y, en una lista, qué video. */
export interface PlaybackAt {
  position: number;
  duration: number;
  video?: string;
  index?: number;
  count?: number;
}

/** Desde qué parte del video se da por visto. */
const SEEN = 0.97;

/** Lo que se guarda al ver el video de una lección: por dónde va y, al llegar al final, vista. */
export function lessonPlaybackPatch(c: LegacyCourse, lessonId: string, at: PlaybackAt, now = new Date()): Partial<LegacyCourse> {
  const position = Math.max(0, Math.round(at.position));
  const duration = Math.max(0, Math.round(at.duration));
  const seen = duration > 0 && position / duration >= SEEN;
  const lessons = (c.lessons ?? []).map((l) =>
    l.id === lessonId ? { ...l, position: seen ? 0 : position, ...(duration ? { seconds: duration } : {}), done: !!l.done || seen, lastAt: now.toISOString() } : l,
  );
  const patch = lessonsPatch(c, lessons, now);
  return { ...patch, status: patch.status === 'pendiente' ? 'curso' : patch.status, lastAt: now.toISOString() };
}

/** Desde qué segundo sigue una lección (unos segundos antes, para retomar el hilo). */
export const lessonStart = (l: Pick<CourseLesson, 'position' | 'done'>, fallback = 0): number => (l.position ? Math.max(0, l.position - 3) : fallback);

/** «12:05», «1:02:05», «min 12:05» → segundos; si no es una hora del video, null. */
export function parseClock(v: string): number | null {
  const m = /^\s*(?:(?:min(?:uto)?s?\.?|en)\s+)?(?:(\d{1,2}):)?(\d{1,3}):([0-5]\d)\s*$/i.exec(v);
  return m ? Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) : null;
}

/** Lo que se guarda al pausar o cerrar el video. */
export function coursePlaybackPatch(c: LegacyCourse, at: PlaybackAt, now = new Date()): Partial<LegacyCourse> {
  const position = Math.max(0, Math.round(at.position));
  const duration = Math.max(0, Math.round(at.duration));
  const one = duration ? position / duration : 0;
  const count = at.count && at.count > 1 ? at.count : 1;
  const index = count > 1 ? Math.max(0, Math.min(count - 1, at.index ?? 0)) : 0;
  const progress = Math.round(Math.min(1, (index + one) / count) * 100);
  const finished = count === 1 ? one >= SEEN : index === count - 1 && one >= SEEN;
  // Con lecciones, el avance del curso son las lecciones: se anota en la que tiene ese video.
  if (c.lessons?.length) {
    const lesson = at.video ? c.lessons.find((l) => l.url && youtubeRef(l.url)?.video === at.video) : undefined;
    const patch = lesson ? lessonPlaybackPatch(c, lesson.id, at, now) : { lastAt: now.toISOString(), status: c.status === 'pendiente' ? ('curso' as const) : c.status };
    return { ...patch, position, duration, ...(at.video && /^[\w-]{6,20}$/.test(at.video) ? { video: at.video } : {}) };
  }
  return {
    position,
    duration,
    progress: finished ? 100 : progress,
    ...(at.video !== undefined ? { video: /^[\w-]{6,20}$/.test(at.video) ? at.video : '' } : {}),
    lastAt: now.toISOString(),
    status: finished ? 'hecho' : c.status === 'hecho' ? 'hecho' : 'curso',
  };
}

/** La primera lección sin ver. */
/**
 * Qué es la lección: la que eligió la persona o, si no eligió, «video» cuando
 * el enlace es de YouTube. Sin dato, undefined (no se muestra ícono).
 */
export function lessonKind(l: Pick<CourseLesson, 'kind' | 'url'>): ActivityKind | undefined {
  if (l.kind) return l.kind;
  return l.url && youtubeRef(l.url) ? 'video' : undefined;
}

export const nextLesson = (c: Pick<LegacyCourse, 'lessons'>): CourseLesson | undefined => c.lessons?.find((l) => !l.done);

/** Por dónde va: la lección que se quedó a medias más reciente o, si no hay, la primera sin ver. */
export function currentLesson(c: Pick<LegacyCourse, 'lessons'>): CourseLesson | undefined {
  const half = (c.lessons ?? []).filter((l) => !l.done && l.position);
  return half.sort((a, b) => (b.lastAt ?? '').localeCompare(a.lastAt ?? ''))[0] ?? nextLesson(c);
}

/** Lecciones por unidad, en el orden en que aparece cada una (las sin unidad, donde caigan). */
export function lessonsByUnit(lessons: CourseLesson[], units: string[] = []): Array<{ unit: string; items: CourseLesson[] }> {
  const out: Array<{ unit: string; items: CourseLesson[] }> = [];
  const find = (unit: string) => out.find((x) => sameUnit(x.unit, unit));
  // Primero las unidades creadas (aunque estén vacías), en su orden.
  for (const u of units) if (u.trim() && !find(u.trim())) out.push({ unit: u.trim(), items: [] });
  for (const l of lessons) {
    const unit = (l.unit ?? '').trim();
    const g = find(unit);
    if (g) g.items.push(l);
    else out.push({ unit, items: [l] });
  }
  return out;
}

const sameUnit = (a: string, b: string) => a.trim().toLocaleLowerCase('es') === b.trim().toLocaleLowerCase('es');

/** Las unidades de un curso en orden: las creadas y las que solo aparecen en lecciones. */
export function courseUnits(c: Pick<LegacyCourse, 'units' | 'lessons'>): string[] {
  return lessonsByUnit(c.lessons ?? [], c.units ?? [])
    .map((g) => g.unit)
    .filter(Boolean);
}

const UNIT_NUMBER = /^\s*(?:unidad|unit|unidade|unit[eé]|unit[aà]|einheit|m[oó]dulo|module|modul|tema|secci[oó]n|section)\s+(\d{1,3})\b/i;

/** Número que le toca a la próxima unidad: uno más que la mayor ya numerada, o el siguiente en la lista. */
export function nextUnitNumber(units: readonly string[]): number {
  const nums = units.map((u) => Number(UNIT_NUMBER.exec(u)?.[1] ?? 0));
  return Math.max(units.length, ...nums, 0) + 1;
}

const UNIT_WORDS: Record<string, string> = { en: 'Unit', pt: 'Unidade', fr: 'Unité', it: 'Unità', de: 'Einheit' };

/** Palabra para «unidad» según el idioma del curso: «Unit» en inglés, «Unidade» en portugués… */
export function unitWord(language?: string | null): string {
  return (language && UNIT_WORDS[language]) || 'Unidad';
}

// ---- Idioma de un texto ----

const STOPWORDS: Record<'es' | 'en' | 'pt' | 'fr' | 'it' | 'de', string[]> = {
  es: ['el', 'la', 'los', 'las', 'de', 'del', 'y', 'en', 'con', 'para', 'por', 'una', 'un', 'curso', 'desde', 'cero', 'aprende', 'completo', 'qué', 'cómo', 'básico', 'introducción', 'es', 'al', 'tu', 'como', 'que', 'clase', 'nivel'],
  en: ['the', 'and', 'of', 'to', 'in', 'for', 'with', 'how', 'learn', 'course', 'beginners', 'beginner', 'complete', 'guide', 'your', 'from', 'scratch', 'what', 'is', 'an', 'a', 'full', 'tutorial', 'introduction', 'class', 'level', 'english'],
  pt: ['o', 'os', 'do', 'da', 'dos', 'das', 'e', 'em', 'com', 'para', 'por', 'uma', 'um', 'curso', 'aprenda', 'completo', 'não', 'você', 'como', 'que', 'aula', 'iniciantes', 'nível'],
  fr: ['le', 'la', 'les', 'de', 'des', 'du', 'et', 'en', 'avec', 'pour', 'une', 'un', 'cours', 'apprendre', 'complet', 'débutants', 'comment', 'est', 'au', 'aux', 'leçon', 'niveau'],
  it: ['il', 'lo', 'la', 'gli', 'le', 'di', 'del', 'della', 'e', 'in', 'con', 'per', 'una', 'un', 'corso', 'impara', 'completo', 'principianti', 'come', 'che', 'lezione', 'livello'],
  de: ['der', 'die', 'das', 'und', 'in', 'mit', 'für', 'ein', 'eine', 'kurs', 'lernen', 'anfänger', 'wie', 'ist', 'zu', 'den', 'von', 'auf', 'deutsch', 'stufe'],
};

/**
 * Adivina el idioma de un título mientras se escribe: por el alfabeto (japonés,
 * coreano, chino, ruso, árabe) o por las palabras más comunes (español, inglés,
 * portugués, francés, italiano, alemán). Devuelve null si no está claro.
 */
export function detectLanguage(text: string): CourseLanguage | null {
  const t = (text ?? '').trim();
  if (t.length < 3) return null;
  if (/[\u3040-\u30ff]/.test(t)) return 'ja';
  if (/[\uac00-\ud7af]/.test(t)) return 'ko';
  if (/[\u4e00-\u9fff]/.test(t)) return 'zh';
  if (/[\u0400-\u04ff]/.test(t)) return 'ru';
  if (/[\u0600-\u06ff]/.test(t)) return 'ar';
  const words = t.toLocaleLowerCase().match(/[\p{L}']+/gu) ?? [];
  if (!words.length) return null;
  const score: Record<string, number> = { es: 0, en: 0, pt: 0, fr: 0, it: 0, de: 0 };
  for (const [lang, list] of Object.entries(STOPWORDS)) {
    const set = new Set(list);
    for (const w of words) if (set.has(w)) score[lang] += 1;
  }
  // Letras que delatan el idioma.
  if (/ñ|¿|¡/.test(t)) score.es += 2;
  if (/[ãõ]|ção|ções/.test(t)) score.pt += 2;
  if (/[èêëœ]|ç(?!ão)/.test(t)) score.fr += 1.5;
  if (/[äöüß]/.test(t)) score.de += 2;
  if (/\b\w+'s\b|ing\b/.test(t)) score.en += 1;
  if (/ción\b|ciones\b|idad\b/.test(t)) score.es += 1;
  const ranked = Object.entries(score).sort((a, b) => b[1] - a[1]);
  const [best, second] = ranked;
  if (best[1] < 1 || best[1] === second[1]) return null;
  return best[0] as CourseLanguage;
}

// ---- Cursos repetidos ----

const plainTitle = (s: string) =>
  s
    .toLocaleLowerCase('es')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** Clave de un enlace para comparar: el video o la lista de YouTube, o el enlace sin «www», «#» ni «/» final. */
function urlKey(url: string | undefined): string {
  if (!url) return '';
  const yt = youtubeRef(url);
  if (yt) return yt.list ? `yt-list:${yt.list}` : `yt:${yt.video}`;
  try {
    const u = new URL(url);
    return `${u.hostname.replace(/^www\./, '')}${u.pathname.replace(/\/+$/, '')}${u.search}`.toLowerCase();
  } catch {
    return url.trim().toLowerCase();
  }
}

type DupCourse = { id: string; url?: string; title?: string; source?: string };

/** Academia o canal para comparar nombres («» si no se sabe). */
const sourceKey = (s: string | undefined) => plainTitle(s ?? '');

/** Mismo nombre cuenta como repetido solo si es de la misma academia (o si una de las dos no la dice). */
const sameSource = (a: string | undefined, b: string | undefined) => {
  const x = sourceKey(a);
  const y = sourceKey(b);
  return !x || !y || x === y;
};

/** El curso que ya tienes con el mismo enlace, o con el mismo nombre en la misma academia (sin contar `exceptId`). */
export function findDuplicateCourse<T extends DupCourse>(courses: readonly T[], candidate: { url?: string; title?: string; source?: string }, exceptId?: string): { course: T; by: 'enlace' | 'nombre' } | null {
  const key = urlKey(candidate.url);
  const name = plainTitle(candidate.title ?? '');
  for (const c of courses) {
    if (c.id === exceptId) continue;
    if (key && urlKey(c.url) === key) return { course: c, by: 'enlace' };
  }
  if (name.length >= 4)
    for (const c of courses) {
      if (c.id === exceptId) continue;
      if (plainTitle(c.title ?? '') === name && sameSource(c.source, candidate.source)) return { course: c, by: 'nombre' };
    }
  return null;
}

/**
 * Grupos de cursos repetidos, para avisar en la lista: mismo enlace, o mismo
 * nombre en la misma academia. El mismo curso en AWS y en Coursera no cuenta.
 * Lineal: sirve para miles de cursos.
 */
export function duplicateCourseGroups<T extends DupCourse>(courses: readonly T[]): T[][] {
  const parent = courses.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const join = (a: number, b: number) => {
    const x = find(a);
    const y = find(b);
    if (x !== y) parent[Math.max(x, y)] = Math.min(x, y);
  };
  const byUrl = new Map<string, number>();
  // Por nombre: la primera de cada academia y, aparte, la primera sin academia.
  const byName = new Map<string, { any?: number; bySource: Map<string, number> }>();
  courses.forEach((c, i) => {
    const u = urlKey(c.url);
    if (u) {
      const first = byUrl.get(u);
      if (first === undefined) byUrl.set(u, i);
      else join(first, i);
    }
    const name = plainTitle(c.title ?? '');
    if (name.length < 4) return;
    const entry = byName.get(name) ?? { bySource: new Map<string, number>() };
    byName.set(name, entry);
    const src = sourceKey(c.source);
    if (!src) {
      if (entry.any === undefined) entry.any = i;
      else join(entry.any, i);
      for (const j of entry.bySource.values()) join(j, i);
    } else {
      const first = entry.bySource.get(src);
      if (first === undefined) entry.bySource.set(src, i);
      else join(first, i);
      if (entry.any !== undefined) join(entry.any, i);
    }
  });
  const groups = new Map<number, T[]>();
  courses.forEach((c, i) => {
    const r = find(i);
    groups.set(r, [...(groups.get(r) ?? []), c]);
  });
  return [...groups.values()].filter((g) => g.length > 1);
}

/** Cuánto se ha avanzado en un curso: se queda la copia con más avance o más datos. */
function courseWeight(c: DupCourse & { status?: string; progress?: number; lessons?: unknown[]; units?: unknown[]; notes?: string }): number {
  const status = c.status === 'hecho' ? 2 : c.status === 'curso' ? 1 : 0;
  return status * 1e6 + (c.progress ?? 0) * 1e3 + (c.lessons?.length ?? 0) * 10 + (c.units?.length ?? 0) + (c.notes?.trim() ? 1 : 0);
}

/** De cada grupo de repetidos, los que sobran: se queda el que tiene más avance (o el más antiguo). */
export function duplicateExtras<T extends DupCourse>(groups: readonly T[][]): T[] {
  const out: T[] = [];
  for (const g of groups) {
    let keep = g[0];
    for (const c of g) if (courseWeight(c) > courseWeight(keep)) keep = c;
    for (const c of g) if (c !== keep) out.push(c);
  }
  return out;
}

/** Actividades de una lección hechas y en total. */
export function activityCount(l: { activities?: Array<{ done?: boolean }> }): { done: number; total: number } {
  const list = l.activities ?? [];
  return { done: list.filter((a) => a.done).length, total: list.length };
}

/** «Unidad 3: Variables» (o «Unit 3: Variables» en un curso en inglés); si ya se escribió con su número, se respeta. */
export function numberedUnit(n: number, title: string, language?: string | null): string {
  const t = title.trim().replace(/^[:\-–\s]+/, '');
  if (UNIT_NUMBER.test(t)) return t;
  const w = unitWord(language);
  return t ? `${w} ${n}: ${t}` : `${w} ${n}`;
}

/** Para mostrar en la tarjeta: cada unidad con sus lecciones vistas. */
export function unitSummary(c: Pick<LegacyCourse, 'units' | 'lessons'>): Array<{ unit: string; done: number; total: number }> {
  return lessonsByUnit(c.lessons ?? [], c.units ?? [])
    .filter((g) => g.unit)
    .map((g) => ({ unit: g.unit, done: g.items.filter((l) => l.done).length, total: g.items.length }));
}

/** Añade una unidad vacía al final (si no existe ya). */
export function addUnitPatch(c: LegacyCourse, name: string): Partial<LegacyCourse> | null {
  const unit = name.trim();
  const units = courseUnits(c);
  if (!unit || units.some((u) => sameUnit(u, unit)) || units.length >= COURSE_UNITS_MAX) return null;
  return { units: [...units, unit] };
}

/** Cambia el nombre de una unidad, también en sus lecciones. */
export function renameUnitPatch(c: LegacyCourse, from: string, to: string): Partial<LegacyCourse> | null {
  const name = to.trim();
  const units = courseUnits(c);
  if (!name || units.some((u) => sameUnit(u, name) && !sameUnit(u, from))) return null;
  return {
    units: units.map((u) => (sameUnit(u, from) ? name : u)),
    lessons: (c.lessons ?? []).map((l) => (l.unit && sameUnit(l.unit, from) ? { ...l, unit: name } : l)),
  };
}

/** Quita una unidad con sus lecciones; el avance del curso se recalcula. */
export function removeUnitPatch(c: LegacyCourse, unit: string, now = new Date()): Partial<LegacyCourse> {
  const lessons = (c.lessons ?? []).filter((l) => !(l.unit && sameUnit(l.unit, unit)));
  return { ...lessonsPatch(c, lessons, now), units: courseUnits(c).filter((u) => !sameUnit(u, unit)) };
}

/**
 * Lo que se guarda al cambiar las lecciones: el avance sale de las vistas, y
 * el estado sigue: alguna vista → «Viendo», todas → «Terminado».
 */
export function lessonsPatch(c: LegacyCourse, lessons: CourseLesson[], now = new Date()): Partial<LegacyCourse> {
  const done = lessons.filter((l) => l.done).length;
  const all = lessons.length > 0 && done === lessons.length;
  const status: LegacyCourse['status'] = all ? 'hecho' : done > 0 ? 'curso' : c.status === 'hecho' ? 'curso' : c.status;
  const before = c.lessons?.filter((l) => l.done).length ?? 0;
  return {
    lessons,
    progress: lessons.length ? Math.round((done / lessons.length) * 100) : (c.progress ?? 0),
    status,
    ...(done !== before ? { lastAt: now.toISOString() } : {}),
  };
}

/** Clases del Horario que vienen de un curso. */
export const courseClasses = (data: LegacyData | null | undefined, courseId: string): LegacyClass[] => legacyList(data, 'classes').filter((k) => k.course === courseId);

// ---------- Emprendimientos ----------

/** Lo guardado en un emprendimiento, lo más nuevo primero (como se añadió). */
export function ventureItemsOf(data: LegacyData | undefined, ventureId: string, kind?: VentureItemKind): LegacyVentureItem[] {
  return legacyList(data, 'ventureItems')
    .filter((i) => i.ventureId === ventureId && (!kind || i.kind === kind))
    .reverse();
}

/** «3 notas · 2 imágenes · 1 archivo». */
export function ventureSummary(items: LegacyVentureItem[]): string {
  const n = (k: VentureItemKind) => items.filter((i) => i.kind === k).length;
  const parts = [
    [n('note'), 'nota', 'notas'],
    [n('image'), 'imagen', 'imágenes'],
    [n('file'), 'archivo', 'archivos'],
    [n('link'), 'enlace', 'enlaces'],
  ] as const;
  const out = parts.filter(([c]) => c > 0).map(([c, one, many]) => plural(c, one, many));
  return out.length ? out.join(' · ') : 'Vacío';
}

/** Nombre para mostrar de lo guardado: su título, el nombre del archivo o el enlace. */
export const ventureItemName = (i: Pick<LegacyVentureItem, 'title' | 'kind' | 'url'>) =>
  i.title || (i.kind === 'link' ? i.url.replace(/^https?:\/\/(www\.)?/i, '').slice(0, 80) : i.kind === 'note' ? 'Nota sin título' : i.kind === 'image' ? 'Imagen' : 'Archivo');

/**
 * Lo que tus herramientas ya registraron un día y que el check-in también pide:
 * agua (Rutina), sueño (Sueño), gratitud (Diario) y minutos activos (Ejercicio).
 * Así el dato se escribe una sola vez: el check-in lo toma de aquí y las
 * herramientas lo copian al check-in al guardarlo.
 */
export interface ToolSignals {
  water?: number;
  sleepHours?: number;
  sleepQuality?: number;
  gratitude?: string;
  activeMinutes?: number;
}

export const TOOL_SIGNAL_SOURCE: Record<keyof ToolSignals, string> = {
  water: 'Rutina',
  sleepHours: 'Sueño',
  sleepQuality: 'Sueño',
  gratitude: 'Diario',
  activeMinutes: 'Ejercicio',
};

export function toolSignals(data: LegacyData | null | undefined, date: Day): ToolSignals {
  const out: ToolSignals = {};
  const log = legacyObject(data, 'dayLog');
  const water = waterToday(log, date);
  if (water > 0) out.water = Math.min(40, water);
  const night = legacyList(data, 'sleep').find((s) => s.date === date);
  if (night) {
    const m = sleepMinutes(night.bedtime, night.waketime);
    if (m !== null && m > 0) out.sleepHours = Math.round((m / 60) * 2) / 2;
    if (Number.isInteger(night.quality) && night.quality >= 1 && night.quality <= 5) out.sleepQuality = night.quality;
  }
  const page = legacyList(data, 'journal').find((j) => j.date === date);
  if (page?.gratitude?.trim()) out.gratitude = page.gratitude.trim().slice(0, 1000);
  const active = legacyList(data, 'workouts')
    .filter((w) => w.date === date)
    .reduce((sum, w) => sum + (Number.isFinite(w.minutes) && w.minutes > 0 ? w.minutes : 0), 0);
  if (active > 0) out.activeMinutes = Math.min(1440, Math.round(active));
  return out;
}

/** Valores del check-in completados con lo que ya registraron tus herramientas, y de dónde salió cada uno. */
export function mergeToolSignals<V extends Partial<Record<keyof ToolSignals, unknown>>>(values: V, signals: ToolSignals): { values: V; from: Partial<Record<keyof ToolSignals, string>> } {
  const next = { ...values } as Record<string, unknown>;
  const from: Partial<Record<keyof ToolSignals, string>> = {};
  for (const k of Object.keys(signals) as Array<keyof ToolSignals>) {
    const empty = next[k] === null || next[k] === undefined || next[k] === '';
    if (empty) {
      next[k] = signals[k];
      from[k] = TOOL_SIGNAL_SOURCE[k];
    }
  }
  return { values: next as V, from };
}

/**
 * Grupo de un pendiente según cómo lo escribiste: «Login de NV Hotel» → «NV Hotel»,
 * «Logo para Café Luna» → «Café Luna». Sin un nombre propio al final, no hay grupo.
 */
export function todoGroupOf(title: string): string | null {
  const m = /\s(?:de|del|para|en|-|·|:)\s+((?:[A-ZÁÉÍÓÚÑ0-9][\wÁÉÍÓÚÑáéíóúñ&.'-]*)(?:\s+[A-ZÁÉÍÓÚÑ0-9][\wÁÉÍÓÚÑáéíóúñ&.'-]*){0,3})\s*$/.exec((title ?? '').trim());
  return m ? m[1] : null;
}

/** Pendientes agrupados por proyecto (solo grupos de 2 o más, del más grande al más pequeño) y el resto en «Otros». */
export function todoGroups<T extends { title: string }>(todos: T[]): Array<{ label: string; items: T[] }> {
  const map = new Map<string, T[]>();
  for (const t of todos) {
    const g = todoGroupOf(t.title);
    const key = g ? searchFold(g) : '';
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(t);
  }
  const groups: Array<{ label: string; items: T[] }> = [];
  const rest: T[] = [...(map.get('') ?? [])];
  for (const [key, items] of map) {
    if (!key) continue;
    if (items.length >= 2) groups.push({ label: todoGroupOf(items[0].title) as string, items });
    else rest.push(...items);
  }
  groups.sort((a, b) => b.items.length - a.items.length || byNameEs(a.label, b.label));
  const order = new Map(todos.map((t, i) => [t, i]));
  rest.sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
  if (rest.length) groups.push({ label: groups.length ? 'Otros' : 'Pendientes', items: rest });
  return groups;
}

// Duración de un curso en días, horas, minutos y segundos.
export type LengthParts = { d: string; h: string; m: string; s: string };
export const LENGTH_UNITS = [
  { key: 'd', label: 'Días', seconds: 86400, max: 83 },
  { key: 'h', label: 'Horas', seconds: 3600, max: 2000 },
  { key: 'm', label: 'Minutos', seconds: 60, max: 59 },
  { key: 's', label: 'Segundos', seconds: 1, max: 59 },
] as const;
export const LENGTH_MAX = 2000 * 3600;

/** Segundos a días, horas, minutos y segundos (vacío lo que es cero). */
export function lengthParts(total?: number): LengthParts {
  if (!total || total <= 0) return { d: '', h: '', m: '', s: '' };
  let rest = Math.round(total);
  const out = { d: '', h: '', m: '', s: '' };
  for (const u of LENGTH_UNITS) {
    const n = Math.floor(rest / u.seconds);
    rest -= n * u.seconds;
    out[u.key] = n ? String(n) : '';
  }
  return out;
}

/** Lo escrito en días, horas, minutos y segundos a segundos; null si algo no es un entero válido o pasa de 2000 horas. */
export function lengthFromParts(parts: LengthParts): number | null {
  let total = 0;
  for (const u of LENGTH_UNITS) {
    const raw = parts[u.key].trim();
    const n = raw === '' ? 0 : Number(raw);
    if (!Number.isInteger(n) || n < 0) return null;
    total += n * u.seconds;
  }
  return total > LENGTH_MAX ? null : total;
}

