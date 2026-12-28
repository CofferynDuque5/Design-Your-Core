import { coursePlaybackPatch, lessonPlaybackPatch, type LegacyCourse, type PlaybackAt } from '@dyc/core';

/**
 * Copia de seguridad del avance de los videos en este navegador. Se escribe
 * cada pocos segundos mientras se ve el curso: si la pestaña se cierra por
 * error, se va la luz o falla el internet antes de que llegue a la cuenta, al
 * volver a entrar se recupera y se guarda (components/CourseDraftSync.tsx).
 * No se borra al cerrar la sesión: si la sesión caduca a mitad de un video, se
 * guarda al entrar otra vez. Solo tiene ids y segundos, y lo que no es de la
 * cuenta que entra se descarta.
 */
const KEY = 'dyc-avance-cursos';
const OPEN_KEY = 'dyc-curso-abierto';
const MAX = 30;
const OPEN_FOR = 24 * 60 * 60_000;

export interface CourseDraft extends PlaybackAt {
  course: string;
  /** Lección cuyo video se estaba viendo; sin ella, es el video del curso. */
  lesson?: string;
  /** Cuándo (ISO). */
  at: string;
}

function load<T>(key: string, fallback: T): T {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? 'null') as T | null) ?? fallback;
  } catch {
    return fallback;
  }
}
function store(key: string, v: unknown) {
  try {
    if (v === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(v));
  } catch {
    // Sin almacenamiento: queda lo que se guarda en la cuenta.
  }
}

export function readDrafts(): CourseDraft[] {
  const v = load<unknown>(KEY, []);
  return Array.isArray(v) ? v.filter((d): d is CourseDraft => !!d && typeof d.course === 'string' && typeof d.at === 'string' && Number.isFinite(d.position) && Number.isFinite(d.duration)) : [];
}
const same = (a: Pick<CourseDraft, 'course' | 'lesson'>, b: Pick<CourseDraft, 'course' | 'lesson'>) => a.course === b.course && (a.lesson ?? '') === (b.lesson ?? '');

export function writeDraft(d: CourseDraft) {
  store(KEY, [d, ...readDrafts().filter((x) => !same(x, d))].slice(0, MAX));
}
export function dropDraft(d: Pick<CourseDraft, 'course' | 'lesson'>) {
  const rest = readDrafts().filter((x) => !same(x, d));
  store(KEY, rest.length ? rest : null);
}

/** Lo que falta por guardar en el curso, o null si la cuenta ya tiene algo igual o más nuevo. */
export function draftPatch(c: LegacyCourse, d: CourseDraft): Partial<LegacyCourse> | null {
  const lesson = d.lesson ? c.lessons?.find((l) => l.id === d.lesson) : undefined;
  if (d.lesson && !lesson) return null;
  const known = (lesson ? lesson.lastAt : c.lastAt) ?? '';
  const at = new Date(d.at);
  if (Number.isNaN(at.getTime()) || d.at <= known) return null;
  return d.lesson ? lessonPlaybackPatch(c, d.lesson, d, at) : coursePlaybackPatch(c, d, at);
}

// ---------- Curso abierto en otra página (Udemy, Coursera…) ----------

export function readOpenCourse(): string | null {
  const v = load<{ id?: string; at?: number } | null>(OPEN_KEY, null);
  return v?.id && v.at && Date.now() - v.at < OPEN_FOR ? v.id : null;
}
export const writeOpenCourse = (id: string | null) => store(OPEN_KEY, id ? { id, at: Date.now() } : null);
