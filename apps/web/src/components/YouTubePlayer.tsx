import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';

/**
 * Reproductor de YouTube (API IFrame) que avisa de dónde va el video: al
 * pausar, al terminar, cada 15 s mientras se ve, al cambiar de pestaña y al
 * cerrarse. `onTick` avisa más seguido, para la copia de este navegador.
 */

export interface PlaybackState {
  position: number;
  duration: number;
  video: string;
  index: number;
  count: number;
}

export interface YTPlayer {
  getCurrentTime(): number;
  getDuration(): number;
  getVideoData(): { video_id?: string; author?: string; title?: string };
  getPlaylist(): string[] | null;
  getPlaylistIndex(): number;
  destroy(): void;
}
export interface YTNamespace {
  Player: new (el: HTMLElement, opts: Record<string, unknown>) => YTPlayer;
}
declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let loading: Promise<YTNamespace> | null = null;
export function loadApi(): Promise<YTNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  loading ??= new Promise((resolve, reject) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      if (window.YT) resolve(window.YT);
    };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.async = true;
    s.onerror = () => {
      loading = null;
      reject(new Error('No se pudo cargar YouTube.'));
    };
    document.head.appendChild(s);
  });
  return loading;
}

export interface YouTubePlayerHandle {
  /** Por dónde va ahora mismo; null si aún no se ha reproducido nada. */
  read: () => PlaybackState | null;
}

/** Cada cuánto se copia en el navegador y cada cuántas copias se manda a la cuenta. */
const TICK_MS = 5000;
const TICKS_PER_SAVE = 3;
const PLAYING = 1;
const PAUSED = 2;
const ENDED = 0;

interface Props {
  video: string;
  list: string;
  start: number;
  title: string;
  onProgress: (s: PlaybackState) => void;
  onTick?: (s: PlaybackState) => void;
}

export const YouTubePlayer = forwardRef<YouTubePlayerHandle, Props>(function YouTubePlayer({ video, list, start, title, onProgress, onTick }, ref) {
  const host = useRef<HTMLDivElement>(null);
  const report = useRef(onProgress);
  report.current = onProgress;
  const tick = useRef(onTick);
  tick.current = onTick;
  const readNow = useRef<() => PlaybackState | null>(() => null);
  useImperativeHandle(ref, () => ({ read: () => readNow.current() }), []);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let player: YTPlayer | null = null;
    let timer: ReturnType<typeof setInterval> | undefined;
    let alive = true;
    // Hasta que no se reproduce, YouTube dice que va en 0:00: guardarlo borraría el avance de antes.
    let played = false;
    let last = '';
    const read = (): PlaybackState | null => {
      if (!player || !played) return null;
      try {
        const duration = player.getDuration();
        if (!duration) return null;
        const playlist = player.getPlaylist();
        return { position: player.getCurrentTime(), duration, video: player.getVideoData().video_id ?? video, index: Math.max(0, player.getPlaylistIndex() ?? 0), count: playlist?.length ?? 1 };
      } catch {
        // El reproductor ya no existe.
        return null;
      }
    };
    readNow.current = read;
    const snapshot = () => {
      const s = read();
      if (!s) return;
      // Salir dispara varios avisos seguidos: el mismo segundo se manda una vez.
      const key = `${s.video}@${Math.round(s.position)}`;
      if (key === last) return;
      last = key;
      report.current(s);
    };
    let ticks = 0;
    const beat = () => {
      if (++ticks % TICKS_PER_SAVE === 0) return snapshot();
      const s = read();
      if (s) tick.current?.(s);
    };
    // Cambiar de pestaña, minimizar, recargar o cerrar por error.
    const leaving = () => {
      if (document.visibilityState === 'hidden') snapshot();
    };
    document.addEventListener('visibilitychange', leaving);
    window.addEventListener('pagehide', snapshot);
    loadApi()
      .then((YT) => {
        if (!alive || !host.current) return;
        const el = document.createElement('div');
        host.current.appendChild(el);
        player = new YT.Player(el, {
          width: '100%',
          height: '100%',
          ...(video ? { videoId: video } : {}),
          playerVars: { start: Math.floor(start), rel: 0, playsinline: 1, ...(list ? { list, listType: 'playlist' } : {}) },
          events: {
            onStateChange: (e: { data: number }) => {
              clearInterval(timer);
              if (e.data === PLAYING) {
                played = true;
                timer = setInterval(beat, TICK_MS);
              }
              if (e.data === PAUSED || e.data === ENDED) snapshot();
            },
            onError: () => setError('Este video no se puede ver aquí. Ábrelo en YouTube y al volver te preguntamos en qué minuto vas.'),
          },
        });
        const iframe = el.tagName === 'IFRAME' ? el : host.current.querySelector('iframe');
        iframe?.setAttribute('title', `Video: ${title}`);
      })
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', leaving);
      window.removeEventListener('pagehide', snapshot);
      snapshot();
      player?.destroy();
    };
    // Se monta una vez por curso: cambiar de video lo hace el propio reproductor (listas).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="yt-player">
      <div ref={host} className="yt-player__frame" />
      {error && (
        <p className="alert alert--danger" role="alert">
          {error}
        </p>
      )}
    </div>
  );
});
