import { Check, ExternalLink, Save } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { YouTubePlayer, type PlaybackState, type YouTubePlayerHandle } from './YouTubePlayer';

const clock = () => new Date().toLocaleTimeString('es', { hour: 'numeric', minute: '2-digit' });

/**
 * El video de un curso o lección con «Guardar progreso». Además del botón, se
 * guarda solo: al pausar, cada 15 s, al cambiar de pestaña y al salir.
 */
export function CoursePlayer({
  video,
  list,
  start,
  title,
  url,
  hint,
  onDraft,
  onSave,
  onAway,
}: {
  video: string;
  list: string;
  start: number;
  title: string;
  url: string;
  hint: string;
  /** Copia rápida en este navegador, cada pocos segundos. */
  onDraft: (s: PlaybackState) => void;
  /** Guarda en la cuenta y devuelve por dónde va, para mostrarlo. */
  onSave: (s: PlaybackState) => string;
  /** Se abre en YouTube: allí no podemos leer el minuto. */
  onAway: () => void;
}): ReactNode {
  const player = useRef<YouTubePlayerHandle>(null);
  const [saved, setSaved] = useState<{ at: string; where: string; byHand: boolean } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const save = (s: PlaybackState, byHand: boolean) => {
    onDraft(s);
    const where = onSave(s);
    setNote(null);
    setSaved({ at: clock(), where, byHand });
  };
  return (
    <div className="stack">
      <YouTubePlayer ref={player} video={video} list={list} start={start} title={title} onTick={onDraft} onProgress={(s) => save(s, false)} />
      <div className="course-save">
        <button
          type="button"
          className="btn"
          onClick={() => {
            const s = player.current?.read();
            if (s) save(s, true);
            else setNote('Dale a reproducir primero: todavía no hay un minuto nuevo que guardar.');
          }}
        >
          <Save size={18} aria-hidden="true" /> Guardar progreso
        </button>
        <a className="btn btn--ghost btn--sm" href={url} target="_blank" rel="noopener noreferrer" onClick={onAway}>
          <ExternalLink size={16} aria-hidden="true" /> Abrir en YouTube
        </a>
      </div>
      <p className="small muted course-save__status" role="status">
        {note ??
          (saved ? (
            <>
              <Check size={16} aria-hidden="true" /> {saved.byHand ? 'Progreso guardado' : 'Guardado solo'} a las {saved.at}: {saved.where}.
            </>
          ) : (
            hint
          ))}
      </p>
    </div>
  );
}
