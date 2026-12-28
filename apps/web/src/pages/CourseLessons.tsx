import { formatClock, lessonPlaybackPatch, lessonStart, courseResume, currentLesson, ACTIVITY_KINDS, ACTIVITY_KIND_LABEL, activityCount, type ActivityKind, type LessonActivity, unitWord, addUnitPatch, courseUnits, nextUnitNumber, numberedUnit, formatLength, lessonsByUnit, removeUnitPatch, renameUnitPatch, lessonsFromPlaylist, lessonsPatch, normalizeCourseUrl, validCourseUrl, youtubeRef, lessonKind, type CourseLesson, type LegacyCourse } from '@dyc/core';
import { useIsMutating } from '@tanstack/react-query';
import { AudioLines, BookOpenText, Bookmark, ChartColumnBig, Check, ClipboardCheck, ExternalLink, FolderPlus, Layers, ListChecks, ListVideo, NotebookPen, Pencil, Play, Plus, Target, Trash2, X, type LucideIcon } from 'lucide-react';
import { useId, useRef, useState, type FormEvent } from 'react';
import { newId, useLegacyData, useLegacyList, type ChangeOpts } from '../app/legacy';
import { TextField } from '../components/Form';
import { CoursePlayer } from '../components/CoursePlayer';
import { writeDraft } from '../lib/courseDraft';
import { readYouTubeLength } from '../lib/youtubeLength';

/**
 * Unidades y lecciones de un curso: se marcan como vistas, se añaden a mano o
 * se traen de la lista de YouTube del curso. El avance del curso sale de aquí.
 */
export function CourseLessons({ course, update }: { course: LegacyCourse; update: (c: LegacyCourse, patch: Partial<LegacyCourse>, opts?: ChangeOpts) => void }) {
  // Siempre la copia más reciente del curso (la ventana puede conservar la que se abrió).
  const legacy = useLegacyData();
  const c = useLegacyList(legacy.data?.data, 'courses').find((x) => x.id === course.id) ?? course;
  // Lo último guardado desde aquí: dos cambios seguidos no se pisan aunque el curso aún no se haya recargado.
  const mine = useRef<CourseLesson[] | null>(null);
  const mineUnits = useRef<string[] | null>(null);
  // Sin cambios en camino manda lo guardado (otro dispositivo, «Deshacer»…).
  const saving = useIsMutating({ mutationKey: ['legacy'] }) > 0;
  if (!saving) {
    mine.current = null;
    mineUnits.current = null;
  }
  const lessons = mine.current ?? c.lessons ?? [];
  const created = mineUnits.current ?? c.units ?? [];
  const titleRef = useRef<HTMLInputElement>(null);
  const [newUnit, setNewUnit] = useState('');
  const [renaming, setRenaming] = useState<{ from: string; to: string } | null>(null);
  const unitList = useId();
  const newUnitId = useId();
  const [title, setTitle] = useState('');
  const [unit, setUnit] = useState(() => lessons.at(-1)?.unit ?? '');
  const [url, setUrl] = useState('');
  const [newKind, setNewKind] = useState<ActivityKind>('video');
  const [playing, setPlaying] = useState<string | null>(null);
  const [editingLesson, setEditingLesson] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // El curso cambia con cada guardado: se usa siempre el último.
  const latest = useRef(c);
  latest.current = c;
  const current = () => mine.current ?? latest.current.lessons ?? [];
  const now = (): LegacyCourse => ({ ...latest.current, lessons: current(), units: mineUnits.current ?? latest.current.units ?? [] });
  const apply = (patch: Partial<LegacyCourse>, opts?: ChangeOpts) => {
    if (patch.lessons) mine.current = patch.lessons;
    if (patch.units) mineUnits.current = patch.units;
    update(latest.current, patch, opts);
  };
  const save = (next: CourseLesson[], opts?: ChangeOpts) => apply(lessonsPatch(now(), next), opts);
  const addUnit = (e: FormEvent) => {
    e.preventDefault();
    const name = numberedUnit(nextUnitNumber(courseUnits(now())), newUnit, now().language);
    const patch = addUnitPatch(now(), name);
    if (!patch) return setStatus(`Ya tienes una unidad llamada «${name}».`);
    apply(patch);
    setUnit(name);
    setStatus(`Añadida «${name}». Ahora añádele lecciones.`);
    setNewUnit('');
  };
  const rename = (e: FormEvent) => {
    e.preventDefault();
    if (!renaming) return;
    const patch = renameUnitPatch(now(), renaming.from, renaming.to);
    if (!patch) return setStatus(`Ya tienes una unidad llamada «${renaming.to.trim()}».`);
    apply(patch);
    if (unit.trim() === renaming.from) setUnit(renaming.to.trim());
    setRenaming(null);
  };
  const toggle = (id: string, done?: boolean, opts?: ChangeOpts) => {
    const cur = current();
    save(
      cur.map((l) => (l.id === id ? { ...l, done: done ?? !l.done } : l)),
      opts,
    );
  };
  const link = normalizeCourseUrl(url);
  const badUrl = !!url.trim() && !validCourseUrl(link);
  const units = courseUnits({ lessons, units: created });
  const nextNumber = nextUnitNumber(units);
  const done = lessons.filter((l) => l.done).length;
  const list = youtubeRef(c.url)?.list;
  const next = currentLesson({ lessons });
  const played = lessons.find((l) => l.id === playing);
  const playedRef = played?.url ? youtubeRef(played.url) : null;

  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || badUrl) return;
    save([...lessons, { id: newId(), title: title.trim(), kind: newKind, ...(unit.trim() ? { unit: unit.trim() } : {}), ...(link ? { url: link } : {}) }]);
    setTitle('');
    setUrl('');
    setStatus(`Añadida «${title.trim()}».`);
  };

  const importList = async () => {
    if (!list || busy) return;
    setBusy(true);
    setStatus('Leyendo los videos de la lista…');
    try {
      const r = await readYouTubeLength(c.url, (n, total) => setStatus(`Leyendo los videos de la lista: ${n} de ${total}…`));
      const found = lessonsFromPlaylist(r.items ?? [], list, newId);
      const have = new Set(lessons.map((l) => l.url));
      const fresh = found.filter((l) => !have.has(l.url));
      if (!fresh.length) setStatus('Ya tenías todos los videos de la lista.');
      else {
        save([...lessons, ...fresh]);
        setStatus(`Listo: ${fresh.length} ${fresh.length === 1 ? 'lección nueva' : 'lecciones nuevas'} de la lista.`);
      }
    } catch {
      setStatus('No pude leer la lista de YouTube. Añade las lecciones a mano.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack lessons">
      {playedRef && played && (
        <CoursePlayer
          key={played.id}
          video={playedRef.video}
          list=""
          start={lessonStart(played, playedRef.start)}
          title={played.title}
          url={played.url!}
          hint={`${played.position ? `«${played.title}» sigue desde ${formatClock(played.position)}. ` : ''}Se guarda solo al pausar o salir. Al terminar el video, la lección se marca como vista.`}
          onDraft={(s) => writeDraft({ ...s, course: c.id, lesson: played.id, at: new Date().toISOString() })}
          onSave={(s) => {
            // La lección se pudo quitar mientras se veía.
            if (!current().some((x) => x.id === played.id)) return courseResume(now());
            apply(lessonPlaybackPatch(now(), played.id, s), { undo: false });
            const l = current().find((x) => x.id === played.id)!;
            return l.done && !l.position ? `«${l.title}» vista` : `«${l.title}» en ${formatClock(l.position ?? 0)}`;
          }}
          onAway={() => undefined}
        />
      )}
      <p className="small muted" role="status">
        {status ??
          (lessons.length
            ? `${done} de ${lessons.length} vistas${next ? `. Sigue «${next.title}».` : '. Terminaste todas.'}`
            : 'Divide el curso en unidades y lecciones (o videos) y márcalas al verlas. El avance del curso se calcula solo.')}
      </p>
      {list && (
        <button type="button" className="btn btn--secondary btn--sm" onClick={importList} disabled={busy} style={{ alignSelf: 'flex-start' }}>
          <ListVideo size={16} aria-hidden="true" /> {busy ? 'Leyendo…' : lessons.length ? 'Traer los videos nuevos de la lista' : 'Traer los videos de la lista de YouTube'}
        </button>
      )}
      <form className="lessons__new-unit" onSubmit={addUnit}>
        <div className="field">
          <label className="field__label" htmlFor={newUnitId}>
            Nueva unidad
          </label>
          <div className="prefixed-input">
            <span className="prefixed-input__prefix" aria-hidden="true">
              {unitWord(c.language)} {nextNumber}:
            </span>
            <input
              id={newUnitId}
              className="input"
              value={newUnit}
              onChange={(e) => setNewUnit(e.target.value)}
              maxLength={110}
              placeholder="Nombre de la unidad (opcional)"
              aria-describedby={`${newUnitId}-hint`}
            />
            <button type="submit" className="btn btn--secondary btn--sm prefixed-input__action" disabled={units.length >= 100}>
              <FolderPlus size={16} aria-hidden="true" /> Añadir unidad {nextNumber}
            </button>
          </div>
          <p className="field__hint" id={`${newUnitId}-hint`}>
            Se guarda como «{numberedUnit(nextNumber, newUnit, c.language)}».
          </p>
        </div>
      </form>
      {lessonsByUnit(lessons, created).map((g) => (
        <section key={g.unit || '-'} className="lessons__unit" aria-label={g.unit || 'Lecciones'}>
          {g.unit &&
            (renaming?.from === g.unit ? (
              <form className="lessons__unit-head" onSubmit={rename}>
                <TextField label={`Nuevo nombre de «${g.unit}»`} value={renaming.to} onChange={(e) => setRenaming({ ...renaming, to: e.target.value })} maxLength={120} autoFocus />
                <button type="submit" className="icon-btn" aria-label="Guardar el nombre" disabled={!renaming.to.trim()}>
                  <Check size={18} aria-hidden="true" />
                </button>
                <button type="button" className="icon-btn" aria-label="Cancelar" onClick={() => setRenaming(null)}>
                  <X size={18} aria-hidden="true" />
                </button>
              </form>
            ) : (
              <div className="lessons__unit-head">
                <h3 className="course-sub__title">
                  {g.unit} <span className="numeric">· {g.items.filter((l) => l.done).length}/{g.items.length}</span>
                </h3>
                <span className="lessons__unit-actions">
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={() => {
                    setUnit(g.unit);
                    titleRef.current?.focus();
                  }}
                  aria-label={`Añadir lección a «${g.unit}»`}
                >
                  <Plus size={16} aria-hidden="true" /> Lección
                </button>
                <button type="button" className="icon-btn" onClick={() => setRenaming({ from: g.unit, to: g.unit })} aria-label={`Cambiar el nombre de «${g.unit}»`}>
                  <Pencil size={18} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => {
                    apply(removeUnitPatch(now(), g.unit));
                    if (unit.trim() === g.unit) setUnit('');
                    setStatus(g.items.length ? `Quitaste «${g.unit}» y sus ${g.items.length} ${g.items.length === 1 ? 'lección' : 'lecciones'}.` : `Quitaste «${g.unit}».`);
                  }}
                  aria-label={`Quitar la unidad «${g.unit}»${g.items.length ? ` y sus lecciones` : ''}`}
                >
                  <Trash2 size={18} aria-hidden="true" />
                </button>
                </span>
              </div>
            ))}
          {g.items.length === 0 && <p className="small muted">Sin lecciones todavía.</p>}
          <ul className="lessons__list">
            {g.items.map((l) => {
              const yt = l.url ? youtubeRef(l.url) : null;
              const k = lessonKind(l);
              const KindIcon = k ? ACTIVITY_ICON[k] : null;
              return (
                <li key={l.id} className={`check-row lessons__row${l.done ? ' is-done' : ''}`}>
                  <label className="check-row__label">
                    <input type="checkbox" checked={!!l.done} onChange={() => toggle(l.id)} />
                    {KindIcon && k && (
                      <span className={`lesson-kind lesson-kind--${k}`} title={ACTIVITY_KIND_LABEL[k]}>
                        <KindIcon size={17} strokeWidth={1.75} aria-hidden="true" />
                        <span className="visually-hidden">{`${ACTIVITY_KIND_LABEL[k]}: `}</span>
                      </span>
                    )}
                    <span>
                      {l.title}
                      {l.seconds ? <span className="small muted"> · {formatLength(l.seconds)}</span> : null}
                      {l.position && !l.done ? <span className="small lessons__at"> · vas en {formatClock(l.position)}</span> : null}
                      {l.activities?.length ? (
                        <span className="small muted lessons__acts">
                          {' · '}
                          {activityCount(l).done}/{activityCount(l).total} {activityCount(l).total === 1 ? 'actividad' : 'actividades'}
                        </span>
                      ) : null}
                    </span>
                  </label>
                  <button type="button" className="icon-btn" onClick={() => setEditingLesson(editingLesson === l.id ? null : l.id)} aria-label={`Editar «${l.title}» y sus actividades`} aria-expanded={editingLesson === l.id}>
                    <Pencil size={18} aria-hidden="true" />
                  </button>
                  {yt ? (
                    <button type="button" className="icon-btn" onClick={() => setPlaying(l.id)} aria-label={`Ver «${l.title}» aquí`} aria-pressed={playing === l.id}>
                      <Play size={18} aria-hidden="true" />
                    </button>
                  ) : l.url ? (
                    <a className="icon-btn" href={l.url} target="_blank" rel="noopener noreferrer" aria-label={`Abrir «${l.title}» (se abre en otra pestaña)`}>
                      <ExternalLink size={18} aria-hidden="true" />
                    </a>
                  ) : null}
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => {
                      if (playing === l.id) setPlaying(null);
                      save(current().filter((x) => x.id !== l.id));
                    }}
                    aria-label={`Quitar «${l.title}»`}
                  >
                    <Trash2 size={18} aria-hidden="true" />
                  </button>
                  {editingLesson === l.id && (
                    <LessonEditor
                      lesson={l}
                      units={units}
                      onSave={(patch) => save(current().map((x) => (x.id === l.id ? { ...x, ...patch } : x)))}
                      onClose={() => setEditingLesson(null)}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      <form className="stack lessons__add" onSubmit={add}>
        <h3 className="planner__title">Añadir lección</h3>
        <div className="grid-2">
          <TextField label="En la unidad (opcional)" value={unit} onChange={(e) => setUnit(e.target.value)} maxLength={120} placeholder={`${unitWord(c.language)} 1, ${c.language === 'en' ? 'Module' : 'Módulo'} 2…`} list={units.length ? unitList : undefined} />
          <TextField ref={titleRef} label="Lección o video" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder="Introducción, Clase 3…" />
        </div>
        {units.length > 0 && (
          <datalist id={unitList}>
            {units.map((u) => (
              <option key={u} value={u} />
            ))}
          </datalist>
        )}
        <KindChips label="Tipo de lección" value={newKind} onChange={setNewKind} />
        <TextField
          label="Enlace de la lección (opcional)"
          type="url"
          inputMode="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          onBlur={() => setUrl(link)}
          maxLength={2000}
          placeholder="https://youtube.com/watch?v=…"
          error={badUrl ? 'Pega un enlace completo, por ejemplo https://youtube.com/watch?v=…' : null}
        />
        <button type="submit" className="btn btn--sm" disabled={!title.trim() || badUrl || lessons.length >= 500} style={{ alignSelf: 'flex-start' }}>
          <Plus size={16} aria-hidden="true" /> Añadir {ACTIVITY_KIND_LABEL[newKind].toLowerCase()}
        </button>
      </form>
    </div>
  );
}

export const ACTIVITY_ICON: Record<ActivityKind, LucideIcon> = {
  video: Play,
  lectura: BookOpenText,
  infografia: ChartColumnBig,
  audio: AudioLines,
  cuestionario: ListChecks,
  examen: ClipboardCheck,
  tarea: NotebookPen,
  practica: Target,
  proyecto: Layers,
  otro: Bookmark,
};

/** Etiquetas con ícono para elegir el tipo (de lección o de actividad). */
function KindChips({ label, value, onChange }: { label: string; value: ActivityKind; onChange: (k: ActivityKind) => void }) {
  const id = useId();
  return (
    <div className="field">
      <span className="field__label" id={id}>
        {label}
      </span>
      <div className="opt-picker__chips" role="group" aria-labelledby={id}>
        {ACTIVITY_KINDS.map((k) => {
          const Icon = ACTIVITY_ICON[k];
          return (
            <button key={k} type="button" className={`opt-chip${value === k ? ' is-on' : ''}`} aria-pressed={value === k} onClick={() => onChange(k)}>
              <Icon size={15} strokeWidth={1.75} aria-hidden="true" /> {ACTIVITY_KIND_LABEL[k]}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Editar una lección: su nombre, unidad y enlace, y lo que hay que hacer
 * dentro (videos, lecturas, cuestionarios, exámenes…). Al marcar todas las
 * actividades, la lección queda vista.
 */
function LessonEditor({ lesson, units, onSave, onClose }: { lesson: CourseLesson; units: string[]; onSave: (patch: Partial<CourseLesson>) => void; onClose: () => void }) {
  const [name, setName] = useState(lesson.title);
  const [unit, setUnit] = useState(lesson.unit ?? '');
  const [url, setUrl] = useState(lesson.url ?? '');
  const [type, setType] = useState<ActivityKind>(lessonKind(lesson) ?? 'otro');
  const [kind, setKind] = useState<ActivityKind>('video');
  const [what, setWhat] = useState('');
  const unitList = useId();
  const link = normalizeCourseUrl(url);
  const badUrl = !!url.trim() && !validCourseUrl(link);
  const acts = lesson.activities ?? [];
  const changed = name.trim() !== lesson.title || unit.trim() !== (lesson.unit ?? '') || link !== (lesson.url ?? '') || type !== (lessonKind(lesson) ?? 'otro');
  const saveActs = (next: LessonActivity[]) => {
    const all = next.length > 0 && next.every((a) => a.done);
    onSave({ activities: next, ...(next.length ? { done: all } : {}) });
  };
  const addActivity = () => {
    if (!what.trim() || acts.length >= 60) return;
    saveActs([...acts, { id: newId(), kind, title: what.trim() }]);
    setWhat('');
  };
  return (
    <div className="lesson-editor stack-sm" role="region" aria-label={`Editar «${lesson.title}»`}>
      <div className="grid-2">
        <TextField label="Nombre de la lección" value={name} onChange={(e) => setName(e.target.value)} maxLength={200} autoFocus />
        <TextField label="Unidad" value={unit} onChange={(e) => setUnit(e.target.value)} maxLength={120} list={units.length ? unitList : undefined} placeholder="Sin unidad" />
      </div>
      {units.length > 0 && (
        <datalist id={unitList}>
          {units.map((u) => (
            <option key={u} value={u} />
          ))}
        </datalist>
      )}
      <KindChips label="Tipo de lección" value={type} onChange={setType} />
      <TextField
        label="Enlace (opcional)"
        type="url"
        inputMode="url"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        onBlur={() => setUrl(link)}
        maxLength={2000}
        error={badUrl ? 'Pega un enlace completo, por ejemplo https://youtube.com/watch?v=…' : null}
      />
      <div className="row wrap">
        <button
          type="button"
          className="btn btn--sm"
          disabled={!changed || !name.trim() || badUrl}
          onClick={() => {
            onSave({ title: name.trim(), unit: unit.trim() || undefined, url: link || undefined, kind: type });
          }}
        >
          <Check size={16} aria-hidden="true" /> Guardar cambios
        </button>
        <button type="button" className="btn btn--ghost btn--sm" onClick={onClose}>
          Cerrar
        </button>
      </div>

      <h4 className="lesson-editor__title">Actividades de la lección</h4>
      {acts.length === 0 ? (
        <p className="small muted">Anota todo lo que hay que hacer: ver el video, leer, responder el cuestionario, presentar el examen…</p>
      ) : (
        <ul className="lesson-acts" aria-label={`Actividades de «${lesson.title}»`}>
          {acts.map((a) => {
            const Icon = ACTIVITY_ICON[a.kind] ?? Bookmark;
            return (
              <li key={a.id} className={`lesson-act${a.done ? ' is-done' : ''}`}>
                <label className="lesson-act__label">
                  <input type="checkbox" checked={!!a.done} onChange={() => saveActs(acts.map((x) => (x.id === a.id ? { ...x, done: !x.done } : x)))} />
                  <span className={`act-kind act-kind--${a.kind}`}>
                    <Icon size={14} aria-hidden="true" /> {ACTIVITY_KIND_LABEL[a.kind]}
                  </span>
                  <span className="lesson-act__name">{a.title}</span>
                </label>
                <button type="button" className="icon-btn" onClick={() => saveActs(acts.filter((x) => x.id !== a.id))} aria-label={`Quitar la actividad «${a.title}»`}>
                  <Trash2 size={16} aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <div className="lesson-editor__add stack-sm">
        <KindChips label="Tipo de actividad" value={kind} onChange={setKind} />
        <div className="lesson-editor__add-row">
          <TextField
            label="Qué hay que hacer"
            value={what}
            onChange={(e) => setWhat(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addActivity();
              }
            }}
            maxLength={200}
            placeholder={ACTIVITY_PLACEHOLDER[kind]}
          />
          <button type="button" className="btn btn--secondary btn--sm" onClick={addActivity} disabled={!what.trim() || acts.length >= 60}>
            <Plus size={16} aria-hidden="true" /> Añadir {ACTIVITY_KIND_LABEL[kind].toLowerCase()}
          </button>
        </div>
      </div>
    </div>
  );
}

const ACTIVITY_PLACEHOLDER: Record<ActivityKind, string> = {
  video: 'Ver el video de la clase',
  lectura: 'Leer el capítulo 2',
  infografia: 'Revisar la infografía del tema',
  audio: 'Escuchar el pódcast de la clase',
  cuestionario: 'Cuestionario de repaso',
  examen: 'Examen de la unidad',
  tarea: 'Entregar el ejercicio 3',
  practica: 'Practicar con el ejemplo',
  proyecto: 'Proyecto final',
  otro: 'Otra cosa por hacer',
};
