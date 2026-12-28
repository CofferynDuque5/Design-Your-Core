import {
  matchesSearch,
  formatClock,
  parseClock,
  LENGTH_UNITS,
  lengthFromParts,
  lengthParts,
  type LengthParts,
  CLASS_COLORS,
  CLASS_DAY_NAMES,
  COURSE_STATUSES,
  COURSE_STATUS_INFO,
  courseClasses,
  courseName,
  courseProgress,
  courseResume,
  coursePlaybackPatch,
  coursesBySubtopic,
  coursesByTopic,
  courseOrigin,
  COURSE_LANGUAGE_LABEL,
  COURSE_LANGUAGES,
  COURSE_ACADEMIES,
  courseLanguageLabel,
  courseLanguageValue,
  detectLanguage,
  duplicateCourseGroups,
  duplicateExtras,
  findDuplicateCourse,
  unitSummary,
  courseLevel,
  courseRemaining,
  courseRoute,
  COURSE_LEVEL_LABEL,
  handoffClasses,
  lessonsFromPlaylist,
  courseSource,
  courseLengthLabel,
  formatLength,
  HHMM_RE,
  planTopics,
  STUDY_SESSIONS,
  STUDY_WEEKLY,
  normalizeCourseUrl,
  validCourseUrl,
  youtubeRef,
  type CourseLength,
  type CourseLengthFrom,
  type CourseStatus,
  type LegacyCourse,
} from '@dyc/core';
import { CalendarClock, CalendarPlus, CopyCheck, Languages, ExternalLink, Gauge, GraduationCap, Link2, ListChecks, MonitorPlay, Pencil, Play, Plus, Save, X } from 'lucide-react';
import { CourseLessons } from './CourseLessons';
import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { api } from '../app/api';
import { newId, useLegacyData, useLegacyList, useModule, useRemoveCourses, type ChangeOpts } from '../app/legacy';
import { PageHeader } from '../components/AppShell';
import { SearchBox } from '../components/SearchBox';
import { Dialog } from '../components/Dialog';
import { SelectField, TextArea, TextField } from '../components/Form';
import { ChipChoice, OptionPicker } from '../components/OptionPicker';
import { EmptyState, ErrorState, Loading } from '../components/States';
import { FormActions, WeekdayPicker, RemoveButton } from '../components/ToolParts';
import { useToast } from '../app/toast';
import { CoursePlayer } from '../components/CoursePlayer';
import { AlarmPrompt } from '../components/AlarmPrompt';
import { draftPatch, readDrafts, readOpenCourse, writeDraft, writeOpenCourse } from '../lib/courseDraft';
import { readYouTubeLength } from '../lib/youtubeLength';
import { plural } from '../lib/format';

type Filter = 'todos' | CourseStatus;
/** Unidades que se ven en la tarjeta antes de «Ver las N unidades». */
const UNITS_SHOWN = 4;
const NEXT_STATUS: Record<CourseStatus, CourseStatus> = {
  pendiente: 'curso',
  curso: 'hecho',
  hecho: 'pendiente',
};
/** Desde cuántos cursos los temas empiezan cerrados y se muestran por partes. */
const BIG_LIST = 150;
const PAGE = 25;
const statusOf = (c: LegacyCourse): CourseStatus => (COURSE_STATUSES.includes(c.status) ? c.status : 'pendiente');

export function Courses() {
  const legacy = useLegacyData();
  const courses = useLegacyList(legacy.data?.data, 'courses');
  const actions = useModule('courses');
  const [filter, setFilter] = useState<Filter>('todos');
  // `topic` sin curso: añadir uno nuevo a ese tema.
  const [editing, setEditing] = useState<LegacyCourse | { topic: string } | null>(null);
  const [q, setQ] = useState('');
  // Con miles de cursos todo se calcula una vez por cambio, no en cada pintada.
  const shown = useMemo(
    () => courses.filter((c) => (filter === 'todos' || statusOf(c) === filter) && matchesSearch(q, c.title, c.topic, c.subtopic, c.source, c.notes, ...(c.lessons ?? []).map((l) => l.title))),
    [courses, filter, q],
  );
  const groups = useMemo(() => coursesByTopic(shown), [shown]);
  const allByTopic = useMemo(() => new Map(coursesByTopic(courses).map((g) => [g.topic.toLocaleLowerCase('es'), g.items])), [courses]);
  const topics = useMemo(() => coursesByTopic(courses).map((g) => g.topic), [courses]);
  const pending = useMemo(() => courses.filter((c) => statusOf(c) !== 'hecho').length, [courses]);
  const dups = useMemo(() => duplicateCourseGroups(courses), [courses]);
  // Muchos cursos: los temas empiezan cerrados (al buscar se abren solos).
  const many = courses.length > BIG_LIST;
  const [watching, setWatching] = useState<string | null>(null);
  const [logging, setLogging] = useState<string | null>(null);
  const [scheduling, setScheduling] = useState<string | null>(null);
  const [planning, setPlanning] = useState(false);
  const [listing, setListing] = useState<string | null>(null);
  const update = useCourseUpdate();
  const [params, setParams] = useSearchParams();
  // Volver de otra pestaña después de abrir un curso de Udemy, Coursera…: pregunta hasta dónde llegaste.
  const away = useRef<string | null>(null);
  // Se recuerda aunque se cierre la pestaña: al volver sigue a mano «Guardar progreso».
  const [openElsewhere, setOpenElsewhere] = useState(readOpenCourse);
  const rememberOpen = (id: string | null) => {
    writeOpenCourse(id);
    setOpenElsewhere(id);
  };
  const leaveFor = (id: string) => {
    away.current = id;
    rememberOpen(id);
  };
  useEffect(() => {
    const back = () => {
      if (document.visibilityState === 'visible' && away.current) {
        setLogging(away.current);
        away.current = null;
      }
    };
    document.addEventListener('visibilitychange', back);
    window.addEventListener('focus', back);
    return () => {
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('focus', back);
    };
  }, []);
  // «/cursos?abrir=<id>» (desde el Horario o un aviso): abre el curso.
  const toOpen = params.get('abrir');
  // «/cursos?guardar=<id>» (el aviso de que terminó la hora): anota hasta dónde llegó.
  const toSave = params.get('guardar');
  useEffect(() => {
    if (!toSave || !legacy.data) return;
    if (courses.some((x) => x.id === toSave)) setLogging(toSave);
    setParams({}, { replace: true });
  }, [toSave, legacy.data, courses, setParams]);
  useEffect(() => {
    if (!toOpen || !legacy.data) return;
    const c = courses.find((x) => x.id === toOpen);
    if (c) {
      if (c.url && youtubeRef(c.url)) setWatching(c.id);
      else setLogging(c.id);
    }
    setParams({}, { replace: true });
  }, [toOpen, legacy.data, courses, setParams]);
  const open = (c: LegacyCourse) => {
    if (youtubeRef(c.url)) setWatching(c.id);
    else {
      leaveFor(c.id);
      actions.update(
        c.id,
        {
          lastAt: new Date().toISOString(),
          ...(statusOf(c) === 'pendiente' ? { status: 'curso' } : {}),
        },
        { undo: false },
      );
    }
  };
  const byId = (id: string | null) => (id ? courses.find((c) => c.id === id) : undefined);
  const watched = byId(watching);
  const logged = byId(logging);
  const scheduled = byId(scheduling);
  const listed = byId(listing);
  const elsewhere = byId(openElsewhere);

  return (
    <div className="page">
      <PageHeader eyebrow="Estudio y trabajo" title="Cursos">
        <button type="button" className="btn" onClick={() => setEditing({ topic: '' })} disabled={!legacy.data}>
          <Plus size={18} aria-hidden="true" /> Nuevo curso
        </button>
        {pending > 0 && (
          <button type="button" className="btn btn--secondary" onClick={() => setPlanning(true)} disabled={!legacy.data}>
            <CalendarClock size={18} aria-hidden="true" /> Crear horario
          </button>
        )}
      </PageHeader>
      {legacy.isPending ? (
        <Loading label="Cargando tus cursos" />
      ) : legacy.isError ? (
        <ErrorState error={legacy.error} retry={() => legacy.refetch()} />
      ) : courses.length === 0 ? (
        <EmptyState
          title="Anota lo que quieres aprender"
          action={
            <button type="button" className="btn" onClick={() => setEditing({ topic: '' })}>
              <Plus size={18} aria-hidden="true" /> Añadir el primero
            </button>
          }
        >
          Escribe un tema y pega el enlace del curso o del video: YouTube, Udemy, Coursera, Platzi o cualquier página. Lo abres desde aquí cuando quieras estudiar.
        </EmptyState>
      ) : (
        <div className="stack-lg">
          <div className="row course-bar">
            <div className="chips" role="group" aria-label="Estado">
              {(['todos', ...COURSE_STATUSES] as Filter[]).map((f) => (
                <button key={f} type="button" className="chip-btn" aria-pressed={filter === f} onClick={() => setFilter(f)}>
                  {f === 'todos' ? 'Todos' : COURSE_STATUS_INFO[f].label}
                </button>
              ))}
            </div>
            <span className="chip numeric">{plural(pending, 'por ver', 'por ver')}</span>
          </div>
          <SearchBox label="Buscar en tus cursos" value={q} onChange={setQ} placeholder="Buscar por curso, tema, canal o lección…" count={shown.length} />
          {elsewhere && statusOf(elsewhere) !== 'hecho' && (
            <section className="course-open" aria-label="Curso abierto">
              <p className="small">
                Dejaste abierto <strong>«{courseName(elsewhere)}»</strong>
                {courseResume(elsewhere) && ` (${courseResume(elsewhere)})`}
              </p>
              <button type="button" className="btn btn--sm" onClick={() => setLogging(elsewhere.id)}>
                <Save size={16} aria-hidden="true" /> Guardar progreso
              </button>
              <button type="button" className="icon-btn" onClick={() => rememberOpen(null)} aria-label="Quitar este recordatorio">
                <X size={18} aria-hidden="true" />
              </button>
            </section>
          )}
          <AlarmPrompt />
          {dups.length > 0 && <DuplicatesNote groups={dups} onOpen={setEditing} />}
          {groups.length === 0 ? (
            q.trim() ? null : (
              <EmptyState title={`Nada en «${COURSE_STATUS_INFO[filter as CourseStatus].label}»`}>Cambia el estado de un curso con el botón que tiene al lado.</EmptyState>
            )
          ) : (
            <div className="card-grid tool-grid">
              {groups.map((g) => (
                <TopicCard
                  key={g.topic}
                  topic={g.topic}
                  items={g.items}
                  all={allByTopic.get(g.topic.toLocaleLowerCase('es')) ?? g.items}
                  startOpen={!many || !!q.trim() || groups.length === 1}
                  classes={(c) => courseClasses(legacy.data?.data, c.id)}
                  onEdit={setEditing}
                  onAdd={() => setEditing({ topic: g.topic })}
                  onStatus={(c) => update(c, { status: NEXT_STATUS[statusOf(c)] })}
                  onOpen={open}
                  onLog={(c) => setLogging(c.id)}
                  onSchedule={(c) => setScheduling(c.id)}
                  onLessons={(c) => setListing(c.id)}
                />
              ))}
            </div>
          )}
        </div>
      )}
      <Dialog open={editing !== null} onClose={() => setEditing(null)} title={editing && 'id' in editing ? 'Editar curso' : 'Nuevo curso'}>
        {editing && <CourseForm course={'id' in editing ? editing : null} topic={editing.topic} topics={topics} courses={courses} onDone={() => setEditing(null)} />}
      </Dialog>
      <Dialog open={!!watched} onClose={() => setWatching(null)} title={watched ? courseName(watched) : 'Curso'} wide>
        {watched && (
          <Watch
            course={watched}
            onAway={() => {
              leaveFor(watched.id);
              setWatching(null);
            }}
          />
        )}
      </Dialog>
      <Dialog open={!!logged} onClose={() => setLogging(null)} title="¿Hasta dónde llegaste?">
        {logged && (
          <ProgressForm
            course={logged}
            onLessons={() => {
              setLogging(null);
              setListing(logged.id);
            }}
            onDone={(saved) => {
              if (saved && openElsewhere === logged.id) rememberOpen(null);
              setLogging(null);
            }}
          />
        )}
      </Dialog>
      <Dialog open={planning} onClose={() => setPlanning(false)} title="Crear horario" wide>
        {planning && <StudyPlanner courses={courses} onDone={() => setPlanning(false)} />}
      </Dialog>
      <Dialog open={!!listed} onClose={() => setListing(null)} title={listed ? `Unidades y lecciones de «${courseName(listed)}»` : 'Unidades y lecciones'} wide>
        {listed && <CourseLessons course={listed} update={update} />}
      </Dialog>
      <Dialog open={!!scheduled} onClose={() => setScheduling(null)} title="Agregar al horario">
        {scheduled && <ScheduleForm course={scheduled} count={(legacy.data?.data.classes as unknown[] | undefined)?.length ?? 0} onDone={() => setScheduling(null)} />}
      </Dialog>
    </div>
  );
}

interface RowActions {
  onEdit: (c: LegacyCourse) => void;
  onStatus: (c: LegacyCourse) => void;
  onOpen: (c: LegacyCourse) => void;
  onLog: (c: LegacyCourse) => void;
  onSchedule: (c: LegacyCourse) => void;
  onLessons: (c: LegacyCourse) => void;
  classes: (c: LegacyCourse) => Array<{ day: number; start: string }>;
}

function TopicCard({ topic, items, all, onAdd, startOpen, ...row }: { topic: string; items: LegacyCourse[]; all: LegacyCourse[]; onAdd: () => void; startOpen: boolean } & RowActions) {
  const id = useId();
  const [open, setOpen] = useState(startOpen);
  const [limit, setLimit] = useState(PAGE);
  useEffect(() => setOpen(startOpen), [startOpen]);
  // Ruta del tema con todos sus cursos (aunque el filtro oculte algunos).
  const route = useMemo(() => courseRoute(all), [all]);
  const next = route.find((c) => statusOf(c) !== 'hecho');
  const shownAll = useMemo(() => {
    const visible = new Set(items);
    return route.filter((c) => visible.has(c));
  }, [route, items]);
  const shown = shownAll.slice(0, limit);
  const done = all.filter((c) => statusOf(c) === 'hecho').length;
  return (
    <section className="card tool-card course-card" aria-labelledby={`${id}-t`}>
      <div className="tool-card__head">
        <h2 id={`${id}-t`} className="tool-card__title">
          {topic}
        </h2>
        <span className="small muted numeric">
          {done} de {all.length}
        </span>
        <button type="button" className="link-btn small" aria-expanded={open} aria-controls={`${id}-l`} onClick={() => setOpen((v) => !v)}>
          {open ? 'Cerrar' : 'Ver cursos'}
        </button>
      </div>
      {!open ? (
        next && <p className="small muted course-card__route">Sigue: {courseName(next)}</p>
      ) : (
        <div id={`${id}-l`} className="stack-sm">
          {all.length > 2 && <p className="small muted course-card__route">En orden: lo que empezaste y de lo básico a lo avanzado.</p>}
          {coursesBySubtopic(shown).map((g) => (
            <div key={g.subtopic || '-'} className="course-sub">
              {g.subtopic && <h3 className="course-sub__title">{g.subtopic}</h3>}
              <ul className="course-list" aria-label={g.subtopic ? `${topic}: ${g.subtopic}` : `Cursos de ${topic}`}>
                {g.items.map((c) => (
                  <CourseRow key={c.id} course={c} next={all.length > 1 && c === next} {...row} />
                ))}
              </ul>
            </div>
          ))}
          {shownAll.length > shown.length && (
            <button type="button" className="btn btn--secondary btn--sm" onClick={() => setLimit((n) => n + PAGE * 2)}>
              Ver {Math.min(PAGE * 2, shownAll.length - shown.length)} más (quedan {shownAll.length - shown.length})
            </button>
          )}
          <button type="button" className="btn btn--ghost btn--sm" onClick={onAdd}>
            <Plus size={16} aria-hidden="true" /> Añadir a {topic}
          </button>
        </div>
      )}
    </section>
  );
}

/** Aviso de repetidos: una línea, la lista a pedido y un botón para quitar los que sobran. */
function DuplicatesNote({ groups, onOpen }: { groups: LegacyCourse[][]; onOpen: (c: LegacyCourse) => void }) {
  const toast = useToast();
  const removeCourses = useRemoveCourses();
  const [show, setShow] = useState(false);
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const extras = useMemo(() => duplicateExtras(groups), [groups]);
  const quitar = async () => {
    if (!sure) return setSure(true);
    setBusy(true);
    try {
      const n = await removeCourses(extras.map((c) => c.id));
      toast(n === 1 ? 'Se quitó 1 curso repetido' : `Se quitaron ${n} cursos repetidos`);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudieron quitar', { tone: 'error' });
    } finally {
      setBusy(false);
      setSure(false);
    }
  };
  return (
    <div className="dup-note" role="status">
      <CopyCheck size={18} aria-hidden="true" />
      <div className="stack-xs">
        <p className="small">
          <strong>{groups.length === 1 ? 'Tienes un curso repetido' : `Tienes ${groups.length} cursos repetidos`}</strong> (mismo enlace, o mismo nombre en la misma academia). Se queda la copia con más avance.
        </p>
        <div className="row">
          <button type="button" className={sure ? 'btn btn--sm' : 'btn btn--secondary btn--sm'} onClick={quitar} disabled={busy}>
            {busy ? 'Quitando…' : sure ? `Sí, quitar ${extras.length}` : `Quitar ${extras.length} que sobran`}
          </button>
          <button type="button" className="link-btn small" aria-expanded={show} onClick={() => setShow((v) => !v)}>
            {show ? 'Ocultar lista' : 'Ver cuáles'}
          </button>
        </div>
        {show && (
          <ul className="small dup-note__list">
            {groups.slice(0, 60).map((g) => (
              <li key={g.map((c) => c.id).join('-')}>
                «{courseName(g[0])}»: {g.map((c) => (
                  <button key={c.id} type="button" className="link-btn" onClick={() => onOpen(c)}>
                    en {[c.source, c.topic || 'Sin tema'].filter(Boolean).join(' · ')}
                  </button>
                )).reduce<ReactNode[]>((acc, el, i) => (i ? [...acc, ' y ', el] : [el]), [])}
              </li>
            ))}
            {groups.length > 60 && <li>…y {groups.length - 60} más.</li>}
          </ul>
        )}
      </div>
    </div>
  );
}

/** «4 h 30 min» o, si la página solo da una cifra aproximada, «unas 20 h». */
export const lengthLabel = (c: LegacyCourse): string => courseLengthLabel(c);

/**
 * Guarda cambios de un curso. Si con eso se termina, sus clases del Horario
 * pasan solas al siguiente curso del mismo tema.
 */
function useCourseUpdate() {
  const legacy = useLegacyData();
  const courses = useModule('courses');
  const classes = useModule('classes');
  const toast = useToast();
  return (c: LegacyCourse, patch: Partial<LegacyCourse>, opts?: ChangeOpts) => {
    courses.update(c.id, patch, opts);
    if (patch.status !== 'hecho' || c.status === 'hecho') return;
    const { next, patches } = handoffClasses(legacy.data?.data, c.id);
    if (!next || !patches.length) return;
    for (const k of patches) classes.update(k.id, k.patch);
    toast(`Terminaste «${courseName(c)}». Tus clases siguen con «${courseName(next)}».`);
  };
}

/** «Básico», «Intermedio»… para mostrar junto a cada curso. */
const levelLabel = (c: LegacyCourse) => COURSE_LEVEL_LABEL[courseLevel(c).level];

const DAY_SHORT = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
/** «Lun y Mié 18:00» */
export function scheduleText(list: Array<{ day: number; start: string }>): string {
  if (!list.length) return '';
  const sorted = [...list].sort((a, b) => a.day - b.day || a.start.localeCompare(b.start));
  const days = [...new Set(sorted.map((k) => DAY_SHORT[k.day - 1]))];
  const times = [...new Set(sorted.map((k) => k.start))];
  const d = days.length > 1 ? `${days.slice(0, -1).join(', ')} y ${days.at(-1)}` : days[0];
  return times.length === 1 ? `${d} ${times[0]}` : d;
}

function CourseRow({ course: c, next, onEdit, onStatus, onOpen, onLog, onSchedule, onLessons, classes }: { course: LegacyCourse; next?: boolean } & RowActions) {
  const source = courseSource(c.url);
  const name = courseName(c);
  const status = statusOf(c);
  const yt = !!youtubeRef(c.url);
  const Icon = !source ? GraduationCap : source.video ? MonitorPlay : Link2;
  const pct = courseProgress(c);
  const resume = courseResume(c);
  const inSchedule = scheduleText(classes(c));
  const units = unitSummary(c);
  return (
    <li className={`course-row course-row--${status}`}>
      <Icon className="course-row__icon" size={18} aria-hidden="true" />
      <div className="course-row__main">
        {c.url && yt ? (
          <button type="button" className="course-row__name course-row__play" onClick={() => onOpen(c)} aria-label={`${pct > 0 && status !== 'hecho' ? 'Continuar' : 'Ver'} «${name}» aquí`}>
            {name}
            <Play size={14} aria-hidden="true" />
          </button>
        ) : c.url ? (
          <a className="course-row__name" href={c.url} target="_blank" rel="noopener noreferrer" onClick={() => onOpen(c)}>
            {name}
            <ExternalLink size={14} aria-hidden="true" />
            <span className="visually-hidden"> (se abre en otra pestaña)</span>
          </a>
        ) : (
          <span className="course-row__name">{name}</span>
        )}
        <span className="small muted course-row__meta">
          {next && <span className="course-row__next">Sigue</span>}
          {[levelLabel(c), courseLanguageLabel(c.language), c.source?.trim(), source?.label, lengthLabel(c), c.notes.split('\n')[0]].filter(Boolean).join(' · ')}
        </span>
        {(pct > 0 || resume) && status !== 'hecho' && (
          <span className="course-progress">
            <span className="course-progress__bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={`Avance de «${name}»`}>
              <span style={{ width: `${pct}%` }} />
            </span>
            <span className="small muted">{resume || `${pct} %`}</span>
          </span>
        )}
        {units.length > 0 && (
          <ul className="course-units" aria-label={`Unidades de «${name}»`}>
            {units.slice(0, UNITS_SHOWN).map((u) => (
              <li key={u.unit} className={u.total && u.done === u.total ? 'is-done' : undefined}>
                <span className="course-units__name">{u.unit}</span>
                <span className="small muted numeric">{u.total ? `${u.done}/${u.total}` : 'sin lecciones'}</span>
              </li>
            ))}
            {units.length > UNITS_SHOWN && (
              <li>
                <button type="button" className="course-units__more small" onClick={() => onLessons(c)}>
                  Ver las {units.length} unidades
                </button>
              </li>
            )}
          </ul>
        )}
        {inSchedule && (
          <Link to="/horario" className="small course-row__when">
            En tu horario: {inSchedule}
          </Link>
        )}
      </div>
      <div className="course-row__actions">
        <button
          type="button"
          className={`course-status course-status--${status}`}
          onClick={() => onStatus(c)}
          aria-label={`Estado de «${name}»: ${COURSE_STATUS_INFO[status].label}. Cambiar a ${COURSE_STATUS_INFO[NEXT_STATUS[status]].label}`}
        >
          {COURSE_STATUS_INFO[status].short}
        </button>
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => onLessons(c)} aria-label={`Unidades y lecciones de «${name}»${c.lessons?.length ? ` (${c.lessons.filter((l) => l.done).length} de ${c.lessons.length} vistas)` : ''}`}>
          <ListChecks size={16} aria-hidden="true" /> {c.lessons?.length ? `Unidades ${c.lessons.filter((l) => l.done).length}/${c.lessons.length}` : units.length ? `Unidades (${units.length})` : 'Unidades'}
        </button>
        {status !== 'hecho' && (
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => onLog(c)} aria-label={`Guardar progreso de «${name}»`}>
            <Gauge size={16} aria-hidden="true" /> Guardar progreso
          </button>
        )}
        <button type="button" className="icon-btn" onClick={() => onSchedule(c)} aria-label={`Agregar «${name}» al horario`}>
          <CalendarPlus size={18} aria-hidden="true" />
        </button>
        <button type="button" className="icon-btn" onClick={() => onEdit(c)} aria-label={`Editar «${name}»`}>
          <Pencil size={18} aria-hidden="true" />
        </button>
        <RemoveButton module="courses" id={c.id} name={name} />
      </div>
    </li>
  );
}

/** El video de YouTube dentro de la app: empieza donde lo dejaste y guarda al pausar. */
function Watch({ course, onAway }: { course: LegacyCourse; onAway: () => void }) {
  const update = useCourseUpdate();
  // Si este navegador tiene un avance más nuevo que aún no llegó a la cuenta, se sigue desde ese.
  const [draft] = useState(() => readDrafts().find((d) => d.course === course.id && !d.lesson));
  const pending = draft ? draftPatch(course, draft) : null;
  const c = pending ? { ...course, ...pending } : course;
  const ref = youtubeRef(c.url)!;
  // Si se guardó un video de la lista, se sigue en ese; si no, en el del enlace.
  const video = c.video || ref.video;
  const start = c.position && (!c.video || c.video === video) && courseProgress({ ...c, lessons: undefined }) < 100 ? Math.max(0, c.position - 3) : ref.start;
  const latest = useRef(c);
  latest.current = c;
  return (
    <CoursePlayer
      video={video}
      list={ref.list}
      start={start}
      title={courseName(c)}
      url={c.url}
      hint={c.position ? `Sigue desde ${formatClock(c.position)}. Se guarda solo al pausar o salir, y con el botón cuando quieras.` : 'Se guarda solo al pausar o salir, y con el botón cuando quieras. Después sigues desde aquí o desde el teléfono.'}
      onDraft={(s) => writeDraft({ ...s, course: c.id, at: new Date().toISOString() })}
      onSave={(s) => {
        const patch = coursePlaybackPatch(latest.current, s);
        update(latest.current, patch, { undo: false });
        latest.current = { ...latest.current, ...patch };
        return s.count > 1 ? `video ${s.index + 1} de ${s.count}, en ${formatClock(s.position)}` : `vas en ${formatClock(s.position)} de ${formatClock(s.duration)}`;
      }}
      onAway={onAway}
    />
  );
}

/** Lo que se ve en otra página no nos dice por dónde va: lo anotas tú al volver o cuando pares. */
function ProgressForm({ course: c, onDone, onLessons }: { course: LegacyCourse; onDone: (saved: boolean) => void; onLessons: () => void }) {
  const update = useCourseUpdate();
  const yt = !!youtubeRef(c.url);
  const byLessons = !!c.lessons?.length;
  const [spot, setSpot] = useState(c.spot || (yt && c.position ? formatClock(c.position) : ''));
  const [pct, setPct] = useState(courseProgress(c));
  const [touched, setTouched] = useState(false);
  // «12:30» en un curso de YouTube es el minuto: al abrirlo aquí empieza desde ahí.
  const minute = yt ? parseClock(spot) : null;
  const known = c.duration && !byLessons && !youtubeRef(c.url)?.list ? c.duration : 0;
  const shownPct = minute !== null && known && !touched ? Math.min(100, Math.round((minute / known) * 100)) : pct;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const done = !byLessons && shownPct >= 100;
    update(c, {
      spot: minute === null ? spot.trim() : '',
      ...(minute === null ? {} : { position: minute }),
      ...(byLessons ? {} : { progress: shownPct }),
      lastAt: new Date().toISOString(),
      status: done ? 'hecho' : 'curso',
    });
    onDone(true);
  };
  return (
    <form className="stack" onSubmit={submit}>
      <p className="muted small">
        {yt
          ? `Si viste «${courseName(c)}» en YouTube, escribe el minuto en el que paraste. Si lo ves aquí dentro, se guarda solo.`
          : `«${courseName(c)}» se abre en ${courseSource(c.url)?.label ?? 'otra página'}, que no le cuenta a Design Your Core cuánto viste. Anótalo aquí y lo verás la próxima vez.`}
      </p>
      <TextField label={yt ? 'Minuto o lección donde lo dejaste (opcional)' : 'Dónde lo dejaste (opcional)'} value={spot} onChange={(e) => setSpot(e.target.value)} maxLength={200} placeholder={yt ? '12:30' : 'Lección 12, módulo 3…'} autoFocus />
      {byLessons ? (
        <p className="small muted">
          El porcentaje sale de tus lecciones: llevas {pct} %.{' '}
          <button type="button" className="link-btn" onClick={onLessons}>
            Marcar las que ya viste
          </button>
        </p>
      ) : (
        <div className="field">
          <label className="field__label" htmlFor="course-pct">
            Avance: <span className="numeric">{shownPct} %</span>
          </label>
          <input
            id="course-pct"
            type="range"
            min={0}
            max={100}
            step={1}
            value={shownPct}
            onChange={(e) => {
              setTouched(true);
              setPct(Number(e.target.value));
            }}
          />
        </div>
      )}
      <div className="form-actions">
        <button type="button" className="btn btn--ghost" onClick={() => onDone(false)}>
          Ahora no
        </button>
        <button type="submit" className="btn">
          <Save size={18} aria-hidden="true" /> Guardar progreso
        </button>
      </div>
    </form>
  );
}

/** Crea clases del Horario para estudiar el curso cada semana. */
function ScheduleForm({ course: c, count, onDone }: { course: LegacyCourse; count: number; onDone: () => void }) {
  const actions = useModule('classes');
  const [days, setDays] = useState('');
  const [start, setStart] = useState('18:00');
  const [end, setEnd] = useState('19:00');
  const badTime = !HHMM_RE.test(start) || !HHMM_RE.test(end) || end <= start;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const color = CLASS_COLORS[count % CLASS_COLORS.length];
    for (const d of days.split('').map(Number)) {
      actions.add({
        id: newId(),
        day: d,
        start,
        end,
        title: courseName(c).slice(0, 120),
        room: courseOrigin(c).slice(0, 60),
        color,
        subject: '',
        course: c.id,
      });
    }
    onDone();
  };
  return (
    <form className="stack" onSubmit={submit}>
      <p className="muted small">Se añade a tu Horario los días que elijas. Desde ahí lo abres con un toque y te avisamos cuando vaya a empezar, si tienes los avisos activados.</p>
      <WeekdayPicker
        legend="Días"
        value={days}
        onChange={setDays}
        hint={
          days
            ? `${days
                .split('')
                .map((d) => CLASS_DAY_NAMES[Number(d) - 1])
                .join(', ')}`
            : 'Elige uno o más días.'
        }
      />
      <div className="grid-2">
        <TextField label="Empieza" type="time" value={start} onChange={(e) => setStart(e.target.value)} required />
        <TextField
          label="Termina"
          type="time"
          value={end}
          onChange={(e) => setEnd(e.target.value)}
          required
          error={HHMM_RE.test(start) && HHMM_RE.test(end) && end <= start ? 'Debe ser después de la hora de inicio.' : null}
        />
      </div>
      <FormActions submitLabel="Agregar al horario" disabled={!days || badTime} />
    </form>
  );
}

function CourseForm({ course, topic: initialTopic, topics, courses, onDone }: { course: LegacyCourse | null; topic: string; topics: string[]; courses: LegacyCourse[]; onDone: () => void }) {
  const actions = useModule('courses');
  const [topic, setTopic] = useState(course?.topic ?? initialTopic);
  const [subtopic, setSubtopic] = useState(course?.subtopic ?? '');
  const [origin, setOrigin] = useState(course?.source ?? '');
  // Sugerencias: subcategorías de este tema y canales o academias ya usados.
  const subtopics = uniq(courses.filter((c) => c.topic.trim().toLocaleLowerCase('es') === topic.trim().toLocaleLowerCase('es')).map((c) => c.subtopic ?? ''));
  const origins = uniq(courses.map((c) => c.source ?? ''));
  const [url, setUrl] = useState(course?.url ?? '');
  const [title, setTitle] = useState(course?.title ?? '');
  const [status, setStatus] = useState<CourseStatus>(course ? statusOf(course) : 'pendiente');
  const [notes, setNotes] = useState(course?.notes ?? '');
  const [language, setLanguage] = useState<string>(course?.language ?? '');
  // Sin idioma elegido, se detecta del nombre mientras se escribe.
  const [langAuto, setLangAuto] = useState(!course?.language);
  const guessLanguage = (text: string) => {
    if (!langAuto) return;
    setLanguage(detectLanguage(text) ?? '');
  };
  const duplicate = findDuplicateCourse(courses, { url: normalizeCourseUrl(url), title, source: origin }, course?.id);
  const count = (pick: (c: LegacyCourse) => string | undefined, list: LegacyCourse[] = courses) => {
    const out: Record<string, number> = {};
    for (const c of list) {
      const v = pick(c)?.trim();
      if (v) out[v] = (out[v] ?? 0) + 1;
    }
    return out;
  };
  const topicCounts = count((c) => c.topic);
  const subtopicCounts = count((c) => c.subtopic, courses.filter((c) => sameText(c.topic, topic)));
  const originCounts = count((c) => c.source);
  const academies = [...origins, ...COURSE_ACADEMIES.filter((a: string) => !origins.some((o) => sameText(o, a)))];
  const toast = useToast();
  /** Cambia un campo en todos los cursos que cumplen `match` (renombrar o quitar una opción). */
  const bulk = (match: (c: LegacyCourse) => boolean, patch: Partial<LegacyCourse>, done: string) => {
    const hits = courses.filter(match);
    for (const c of hits) actions.update(c.id, patch, { undo: false });
    toast(hits.length ? `${done} (${plural(hits.length, 'curso', 'cursos')})` : done);
  };
  const link = normalizeCourseUrl(url);
  const badUrl = !validCourseUrl(link);
  const source = !badUrl ? courseSource(link) : null;
  // Una lista de YouTube leída trae sus videos: se guardan como lecciones si el curso no tiene.
  const [found, setFound] = useState<CourseLength['items']>(undefined);
  const length = useCourseLength(course, (r) => {
    if (r.items?.length && !course?.lessons?.length) setFound(r.items);
    // Lo que diga YouTube solo llena lo que está vacío.
    if (r.author) setOrigin((v) => v || r.author!.slice(0, 120));
    if (r.title && !r.videos)
      setTitle((v) => {
        if (v) return v;
        guessLanguage(r.title!);
        return r.title!.slice(0, 200);
      });
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const fields = {
      topic: topic.trim(),
      subtopic: subtopic.trim(),
      source: origin.trim(),
      url: link,
      title: title.trim(),
      ...(found?.length && youtubeRef(link)?.list && !course?.lessons?.length ? { lessons: lessonsFromPlaylist(found, youtubeRef(link)!.list, newId) } : {}),
      status,
      notes,
      language: courseLanguageValue(language),
      ...length.fields(),
    };
    const id = course?.id ?? newId();
    if (course) actions.update(id, fields);
    else actions.add({ id, ...fields });
    if (link && !badUrl) length.later(id, link, actions.update, { source: !fields.source });
    onDone();
  };

  return (
    <form className="stack" onSubmit={submit}>
      <OptionPicker
        label="Tema"
        value={topic}
        onChange={setTopic}
        options={topics}
        counts={topicCounts}
        newLabel="Tema nuevo"
        countLabel={['curso', 'cursos']}
        maxLength={120}
        required
        autoFocus={!initialTopic}
        placeholder="Escribe o elige: Inglés, React, Finanzas…"
        onRename={(from, to) => bulk((c) => sameText(c.topic, from), { topic: to }, `Ahora el tema se llama «${to}».`)}
        onRemove={(o) => bulk((c) => sameText(c.topic, o), { topic: 'Sin tema' }, `Quitaste el tema «${o}». Sus cursos quedan en «Sin tema».`)}
      />
      <OptionPicker
        label="Subcategoría (opcional)"
        value={subtopic}
        onChange={setSubtopic}
        options={subtopics}
        counts={subtopicCounts}
        newLabel="Subcategoría nueva"
        countLabel={['curso', 'cursos']}
        maxLength={120}
        placeholder="Hooks, Gramática, Ahorro…"
        hint="Agrupa los cursos dentro del tema."
        onRename={(from, to) => bulk((c) => sameText(c.topic, topic) && sameText(c.subtopic, from), { subtopic: to }, `Ahora la subcategoría se llama «${to}».`)}
        onRemove={(o) => bulk((c) => sameText(c.topic, topic) && sameText(c.subtopic, o), { subtopic: '' }, `Quitaste la subcategoría «${o}».`)}
      />
      <TextField
        label="Enlace (opcional)"
        type="url"
        inputMode="url"
        value={url}
        onChange={(e) => {
          setUrl(e.target.value);
          setFound(undefined);
        }}
        onBlur={() => {
          setUrl(link);
          // Con solo pegar el enlace se busca cuánto dura.
          if (link && !badUrl) length.lookup(link, false);
        }}
        maxLength={2000}
        autoFocus={!!initialTopic && !course}
        placeholder="https://youtube.com/…"
        error={url.trim() && badUrl ? 'Pega un enlace completo, por ejemplo https://youtube.com/watch?v=…' : null}
        hint={source ? `Se abrirá en ${source.label}.` : 'De YouTube, Udemy, Coursera, Platzi o cualquier página.'}
      />
      <fieldset className="field course-length">
        <legend className="field__label">Duración total (opcional)</legend>
        <div className="course-length__parts">
          {LENGTH_UNITS.map((u) => (
            <TextField
              key={u.key}
              label={u.label}
              type="number"
              inputMode="numeric"
              min={0}
              max={u.max}
              step={1}
              value={length.parts[u.key]}
              onChange={(e) => length.type(u.key, e.target.value)}
              placeholder="0"
            />
          ))}
        </div>
        {length.bad ? (
          <p className="field__error" role="alert">
            Escribe números enteros (sin decimales), hasta 2000 horas en total.
          </p>
        ) : (
          (length.message || '') && (
            <p className="field__hint">{length.message && found?.length && !course?.lessons?.length ? `${length.message} Sus ${found.length} videos quedan como lecciones.` : length.message}</p>
          )
        )}
        <button type="button" className="btn btn--secondary btn--sm" onClick={() => length.lookup(link, true)} disabled={!link || badUrl || length.busy}>
          {length.busy ? 'Buscando…' : 'Leer del enlace'}
        </button>
      </fieldset>
      <TextField
        label="Nombre (opcional)"
        value={title}
        onChange={(e) => {
          setTitle(e.target.value);
          guessLanguage(e.target.value);
        }}
        maxLength={200}
        placeholder="Curso completo de inglés básico"
      />
      {duplicate && (
        <div className="dup-note" role="status">
          <CopyCheck size={18} aria-hidden="true" />
          <p className="small">
            <strong>Ya tienes este curso</strong> ({duplicate.by === 'enlace' ? 'mismo enlace' : 'mismo nombre'}): «{courseName(duplicate.course)}», en {duplicate.course.topic || 'Sin tema'}
            {statusOf(duplicate.course) === 'hecho' ? ', y ya lo terminaste' : statusOf(duplicate.course) === 'curso' ? ', y lo estás viendo' : ''}. Puedes guardarlo igual si es otro.
          </p>
        </div>
      )}
      <OptionPicker
        label="Canal de YouTube o academia (opcional)"
        value={origin}
        onChange={setOrigin}
        options={academies}
        counts={originCounts}
        newLabel="Academia nueva"
        countLabel={['curso', 'cursos']}
        maxLength={120}
        placeholder="Escribe o elige: midudev, Platzi, EDteam…"
        hint={length.busy ? undefined : 'En YouTube se llena solo al leer el enlace.'}
        onRename={(from, to) => bulk((c) => sameText(c.source, from), { source: to }, `Ahora se llama «${to}» en tus cursos.`)}
        onRemove={(o) => bulk((c) => sameText(c.source, o), { source: '' }, `Quitaste «${o}» de tus cursos.`)}
      />
      <ChipChoice
        label="Idioma del curso"
        value={language}
        onChange={(v) => {
          setLanguage(v);
          setLangAuto(false);
        }}
        options={[{ value: '', label: 'Sin indicar' }, ...COURSE_LANGUAGES.map((l) => ({ value: l, label: COURSE_LANGUAGE_LABEL[l] }))]}
        other={{ label: 'Otro idioma…', placeholder: 'Catalán, Neerlandés, Lengua de señas…', maxLength: 40 }}
        hint={
          langAuto && language ? (
            <span className="lang-detected">
              <Languages size={14} aria-hidden="true" /> Detectado por el nombre: {courseLanguageLabel(language)}. Tócalo para cambiarlo.
            </span>
          ) : (
            'Se detecta solo mientras escribes el nombre.'
          )
        }
      />
      <SelectField label="Estado" value={status} onChange={(e) => setStatus(e.target.value as CourseStatus)}>
        {COURSE_STATUSES.map((s) => (
          <option key={s} value={s}>
            {COURSE_STATUS_INFO[s].label}
          </option>
        ))}
      </SelectField>
      <TextArea label="Notas (opcional)" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={5000} rows={3} placeholder="Voy en la lección 4…" />
      <FormActions
        submitLabel={course ? 'Guardar' : 'Añadir curso'}
        disabled={!topic.trim() || (!!url.trim() && badUrl) || length.bad}
        onDelete={
          course
            ? () => {
                actions.remove(course.id);
                onDone();
              }
            : undefined
        }
        confirm={course ? `Se borrará «${courseName(course)}».` : undefined}
      />
    </form>
  );
}

/**
 * Duración del curso en el formulario: se escribe a mano o se lee del enlace
 * (lo hace el servidor). Si la persona ya la escribió, el enlace no la pisa
 * salvo que pulse «Leer del enlace».
 */
function useCourseLength(course: LegacyCourse | null, onFound?: (r: CourseLength) => void) {
  const [parts, setParts] = useState<LengthParts>(() => lengthParts(course?.length));
  const [from, setFrom] = useState<CourseLengthFrom | undefined>(course?.lengthFrom);
  const [message, setMessage] = useState<string | undefined>(course?.length ? undefined : 'Se busca sola al pegar el enlace, si la página la dice.');
  const [busy, setBusy] = useState(false);
  // Una consulta por enlace: si se guarda antes de que responda, se aprovecha la misma.
  const asked = useRef(new Map<string, Promise<CourseLength | null>>());
  const found = useRef(onFound);
  found.current = onFound;
  const ask = (url: string) => {
    let p = asked.current.get(url);
    if (!p) {
      const server = () =>
        api.courses.length(url).catch((e: unknown) => {
          setMessage(e instanceof Error && e.message ? e.message : 'No pude leerla. Escríbela a mano.');
          return null;
        });
      // YouTube se lee aquí mismo con su reproductor; si no se puede, lo intenta el servidor.
      p = youtubeRef(url)
        ? readYouTubeLength(url, (done, total) => total > 1 && setMessage(`Midiendo los videos de la lista: ${done} de ${total}…`)).catch(server)
        : server();
      asked.current.set(url, p);
    }
    return p;
  };
  const empty = LENGTH_UNITS.every((u) => !parts[u.key].trim());
  const total = lengthFromParts(parts);
  const value = total ?? 0;
  const bad = total === null;
  const lookup = async (url: string, force: boolean) => {
    if (busy || (!force && (!empty || asked.current.has(url)))) return;
    if (force) asked.current.delete(url);
    setBusy(true);
    setMessage('Buscando cuánto dura…');
    const r = await ask(url);
    setBusy(false);
    if (!r) return;
    setParts(lengthParts(r.seconds));
    setFrom(r.exact ? 'enlace' : 'aprox');
    setMessage(`${r.exact ? 'Dura' : 'Dura unas'} ${formatLength(r.seconds)}${r.videos ? ` (${r.videos} videos)` : ''}${r.author ? `, de ${r.author}` : ''}, según la página.`);
    found.current?.(r);
  };
  return {
    parts,
    busy,
    bad,
    message,
    lookup,
    type: (key: keyof LengthParts, v: string) => {
      setParts((p) => ({ ...p, [key]: v }));
      setFrom('manual');
      setMessage(undefined);
    },
    /** Lo que se guarda: nada si nunca tuvo duración y sigue vacía. */
    fields: (): Partial<LegacyCourse> => {
      if (bad) return {};
      if (!value) return course?.length ? { length: 0 } : {};
      return { length: value, lengthFrom: from ?? 'manual' };
    },
    /** Guardado sin duración pero con enlace: se busca después y se completa sola. */
    later: (id: string, url: string, save: (id: string, patch: Partial<LegacyCourse>) => void, empty: { source: boolean }) => {
      if (value || bad || !url || (course?.length && course.url === url)) return;
      void ask(url).then((r) => r && save(id, { length: r.seconds, lengthFrom: r.exact ? 'enlace' : 'aprox', ...(empty.source && r.author ? { source: r.author.slice(0, 120) } : {}) }));
    },
  };
}

/** Valores distintos y no vacíos, sin repetir mayúsculas. */
const uniq = (list: string[]) => {
  const seen = new Map<string, string>();
  for (const v of list.map((x) => x.trim()).filter(Boolean)) if (!seen.has(v.toLocaleLowerCase('es'))) seen.set(v.toLocaleLowerCase('es'), v);
  return [...seen.values()];
};

/** Reparte los cursos en las horas libres de la semana y los pone en el Horario. */
function StudyPlanner({ courses, onDone }: { courses: LegacyCourse[]; onDone: () => void }) {
  const legacy = useLegacyData();
  const classes = useModule('classes');
  const toast = useToast();
  const navigate = useNavigate();
  // Por temas: cada tema estudia un curso a la vez, en el orden de su ruta.
  const topics = coursesByTopic(courses)
    .map((g) => ({ topic: g.topic, route: courseRoute(g.items).filter((c) => statusOf(c) !== 'hecho') }))
    .filter((g) => g.route.length);
  // Todos los temas de entrada: un curso de cada uno va al horario.
  const [chosen, setChosen] = useState<string[]>(() => topics.map((g) => g.topic));
  const [days, setDays] = useState('12345');
  const [from, setFrom] = useState('18:00');
  const [to, setTo] = useState('21:00');
  const [session, setSession] = useState(60);
  const [weekly, setWeekly] = useState(5);
  const badTime = !HHMM_RE.test(from) || !HHMM_RE.test(to) || to <= from;
  const plan = badTime ? null : planTopics(legacy.data?.data, chosen, { days, from, to, session, weekly });
  const name = (id: string) => courseName(courses.find((c) => c.id === id) ?? ({ title: '', url: '' } as LegacyCourse));
  const toggle = (topic: string) => setChosen((list) => (list.includes(topic) ? list.filter((x) => x !== topic) : [...list, topic]));
  const short = plan && plan.fits < weekly && plan.sessions.length > 0;
  const fmtDate = (iso: string) => {
    const d = new Date(`${iso}T12:00:00`);
    return d.toLocaleDateString('es', { day: 'numeric', month: 'long', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) });
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!plan?.sessions.length) return;
    const inTopics = new Set(topics.filter((g) => chosen.includes(g.topic)).flatMap((g) => g.route.map((c) => c.id)));
    const old = legacy.data?.data.classes as Array<{ id: string; course?: string }> | undefined;
    for (const k of old ?? []) if (k.course && inTopics.has(k.course)) classes.remove(k.id);
    plan.sessions.forEach((s) => {
      const c = courses.find((x) => x.id === s.courseId)!;
      const color = CLASS_COLORS[Math.max(0, chosen.findIndex((t) => t.toLocaleLowerCase('es') === c.topic.trim().toLocaleLowerCase('es'))) % CLASS_COLORS.length];
      classes.add({ id: newId(), day: s.day, start: s.start, end: s.end, title: courseName(c).slice(0, 120), room: courseOrigin(c).slice(0, 60), color, subject: '', course: c.id });
    });
    toast(`Listo: ${plural(plan.sessions.length, 'sesión', 'sesiones')} de estudio en tu horario.`, { action: { label: 'Ver horario', run: () => navigate('/horario') } });
    onDone();
  };

  return (
    <form className="stack planner" onSubmit={submit}>
      <p className="muted small">
        Pone en tu horario un curso de cada tema, el que sigue en su orden. Elige cuándo tienes tiempo y listo. Cuando terminas un curso, sus clases pasan solas al siguiente del tema.
      </p>
      <fieldset className="field">
        <legend className="field__label">Temas</legend>
        <div className="planner__courses">
          {topics.map((g) => {
            const known = g.route.map(courseRemaining).filter((r): r is number => r !== null);
            const left = known.reduce((a, b) => a + b, 0);
            return (
              <label key={g.topic} className="check-row">
                <input type="checkbox" checked={chosen.includes(g.topic)} onChange={() => toggle(g.topic)} />
                <span>
                  {g.topic}
                  <span className="small muted">
                    {' '}
                    · {plural(g.route.length, 'curso', 'cursos')} · empieza por «{courseName(g.route[0])}»{known.length ? ` · faltan ${formatLength(left)}` : ''}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>
      <WeekdayPicker legend="Días que puedes estudiar" value={days} onChange={setDays} />
      <div className="grid-2">
        <TextField label="Desde" type="time" value={from} onChange={(e) => setFrom(e.target.value)} required />
        <TextField label="Hasta" type="time" value={to} onChange={(e) => setTo(e.target.value)} required error={badTime && HHMM_RE.test(from) && HHMM_RE.test(to) ? 'Debe ser después de «Desde».' : null} />
        <SelectField label="Horas a la semana" value={weekly} onChange={(e) => setWeekly(Number(e.target.value))}>
          {STUDY_WEEKLY.map((h) => (
            <option key={h} value={h}>
              {h} horas
            </option>
          ))}
        </SelectField>
        <SelectField label="Cada sesión" value={session} onChange={(e) => setSession(Number(e.target.value))}>
          {STUDY_SESSIONS.map((m) => (
            <option key={m} value={m}>
              {m < 60 ? `${m} min` : formatLength(m * 60)}
            </option>
          ))}
        </SelectField>
      </div>
      <section className="planner__preview" aria-labelledby="planner-preview" aria-live="polite">
        <h3 id="planner-preview" className="planner__title">
          Así quedaría
        </h3>
        {!chosen.length ? (
          <p className="muted small">Elige al menos un tema.</p>
        ) : !plan?.sessions.length ? (
          <p className="muted small">No hay huecos libres con esos días y horas. Prueba otros días o amplía el horario.</p>
        ) : (
          <>
            {short && <p className="small">En esos días y horas caben {String(plan.fits).replace('.', ',')} h a la semana, así que usamos esas.</p>}
            <ul className="planner__sessions">
              {plan.sessions.map((s) => (
                <li key={`${s.day}-${s.start}`}>
                  <span className="numeric">
                    {DAY_SHORT[s.day - 1]} {s.start}–{s.end}
                  </span>{' '}
                  {name(s.courseId)}
                </li>
              ))}
            </ul>
            <ul className="planner__finish">
              {plan.topics.map((t) => (
                <li key={t.topic} className="small">
                  <strong>{t.topic}:</strong> {plural(t.perWeek, 'sesión', 'sesiones')} a la semana
                  {!t.perWeek
                    ? ' · no cupo esta semana'
                    : t.finish
                      ? ` · ${t.count > 1 ? `los ${t.count} cursos` : 'lo terminas'} hacia el ${fmtDate(t.finish)} (${plural(t.weeks ?? 0, 'semana', 'semanas')})`
                      : ' · agrega la duración de sus cursos para saber cuándo terminas'}
                  {t.unknown > 0 && t.finish ? ` · ${plural(t.unknown, 'curso sin duración no cuenta', 'cursos sin duración no cuentan')}` : ''}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
      <p className="muted small">Las clases que ya tenían estos temas en tu horario se cambian por estas.</p>
      <button type="submit" className="btn" disabled={!plan?.sessions.length}>
        Poner en mi horario
      </button>
    </form>
  );
}

/** Mismo texto sin importar mayúsculas ni espacios de más. */
const sameText = (a: string | undefined, b: string | undefined) => (a ?? '').trim().toLocaleLowerCase('es') === (b ?? '').trim().toLocaleLowerCase('es');
