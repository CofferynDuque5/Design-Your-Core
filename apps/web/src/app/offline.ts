import { ApiError } from '@dyc/api-client';
import type { CheckInInput, Day, LegacyKey, LegacyObjectKey, LegacyOp } from '@dyc/core';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { onlineManager, type Mutation, type Query, type QueryClient } from '@tanstack/react-query';
import { type PersistQueryClientOptions } from '@tanstack/react-query-persist-client';
import { createStore, del, get, set } from 'idb-keyval';
import { api } from './api';

/**
 * Sin internet: todo lo que se ha visto queda guardado en este navegador
 * (IndexedDB) y se muestra al abrir la app sin conexión. Los cambios hechos
 * sin conexión esperan en una cola (también guardada) y se envían en orden al
 * volver la conexión, aunque se haya cerrado la pestaña entre medias.
 */

/** Cuánto tiempo sirve la copia guardada (luego se vuelve a pedir todo). */
// 20 días: también es el gcTime de las consultas, y un temporizador no admite más de ~24,8 días
// (con más, se dispara al instante y la caché se vaciaría sola).
export const OFFLINE_MAX_AGE = 20 * 24 * 60 * 60 * 1000;
/** Cambia si cambia la forma de lo guardado, para descartar copias viejas. */
const BUSTER = 'dyc-offline-1';
const KEY = 'consultas';

const store = typeof indexedDB === 'undefined' ? null : createStore('dyc-sin-conexion', 'cache');

export const offlinePersister = createAsyncStoragePersister({
  storage: {
    getItem: async (k: string) => (store ? ((await get<string>(k, store)) ?? null) : null),
    setItem: async (k: string, v: string) => {
      if (store) await set(k, v, store);
    },
    removeItem: async (k: string) => {
      if (store) await del(k, store);
    },
  },
  key: KEY,
  throttleTime: 1500,
});

/** Borra la copia guardada (al cerrar sesión). */
export const clearOfflineCopy = () => (store ? del(KEY, store).catch(() => undefined) : Promise.resolve());

// ---------- Cambios en cola ----------

/** Un cambio de una herramienta (lista u objeto del documento). */
export type LegacyJob<K extends LegacyKey = LegacyKey> = { key: K; op: LegacyOp<K> };
export type LegacyObjectJob = { key: LegacyObjectKey; patch: Record<string, unknown>; object: true };

/** Cambios fuera de las herramientas que también pueden esperar a la conexión. */
export type OutboxJob =
  | { kind: 'checkin'; date: Day; payload: { [K in keyof CheckInInput]?: CheckInInput[K] | null }; /** Se guardó sin conexión: la pantalla ya siguió adelante. */ offline?: boolean }
  | { kind: 'habit'; id: string; date: Day; done: boolean }
  | { kind: 'challenge'; id: string; date: Day; done: boolean };

export function sendLegacy(job: LegacyJob | LegacyObjectJob): Promise<{ updatedAt: string | null; item?: unknown; value?: unknown }> {
  if ('object' in job) return api.modules.patch(job.key, job.patch as never);
  const { key, op } = job;
  switch (op.type) {
    case 'add':
      return api.modules.add(key, op.item);
    case 'update':
      return api.modules.update(key, op.id, op.patch);
    case 'remove':
      return api.modules.remove(key, op.id);
    case 'reorder':
      return api.modules.reorder(key, op.ids);
  }
}

export function sendOutbox(job: OutboxJob): Promise<unknown> {
  switch (job.kind) {
    case 'checkin':
      return api.checkIns.save(job.date, job.payload);
    case 'habit':
      return api.habits.log(job.id, job.date, job.done);
    case 'challenge':
      return api.challenges.log(job.id, job.date, job.done);
  }
}

/** Sin red: se reintenta. Si el servidor contestó (aunque sea con un error), insistir no cambia nada. */
export const isNetworkError = (e: unknown) => (e instanceof ApiError ? e.isNetwork : e instanceof TypeError);

const networkRetry = (n: number, e: unknown) => n < 4 && isNetworkError(e);

/** Funciones de los cambios guardados: hacen falta para enviarlos tras recargar la página. */
export function setOfflineDefaults(qc: QueryClient) {
  qc.setMutationDefaults(['legacy'], {
    mutationFn: (job: LegacyJob | LegacyObjectJob) => sendLegacy(job),
    scope: { id: 'legacy' },
    retry: networkRetry,
  });
  qc.setMutationDefaults(['outbox'], {
    mutationFn: (job: OutboxJob) => sendOutbox(job),
    scope: { id: 'outbox' },
    retry: networkRetry,
  });
}

/**
 * TanStack supone «con conexión» al arrancar y solo cambia con los eventos
 * online/offline. Si la página se abre ya sin internet, los cambios se
 * intentarían enviar y fallarían en vez de quedar en cola: se parte del
 * estado real del navegador.
 */
export function watchNetwork() {
  if (typeof window === 'undefined') return;
  onlineManager.setEventListener((setOnline) => {
    setOnline(navigator.onLine);
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  });
}

const QUEUED = new Set(['legacy', 'outbox']);

/** Qué se guarda en el navegador: los datos vistos y los cambios que esperan conexión. */
export const persistOptions: Omit<PersistQueryClientOptions, 'queryClient'> = {
  persister: offlinePersister,
  maxAge: OFFLINE_MAX_AGE,
  buster: BUSTER,
  dehydrateOptions: {
    shouldDehydrateQuery: (q: Query) => q.state.status === 'success' && q.queryKey[0] !== 'vault',
    shouldDehydrateMutation: (m: Mutation) => m.state.isPaused && QUEUED.has(String(m.options.mutationKey?.[0])),
  },
};

/** Tras recuperar la copia: envía lo que quedó en cola y luego trae lo último del servidor. */
export async function resumeQueued(qc: QueryClient) {
  if (!onlineManager.isOnline()) return;
  await qc.resumePausedMutations().catch(() => undefined);
  await qc.invalidateQueries();
}

/** Cambios que esperan conexión (en cola o enviándose ahora mismo). */
export const pendingFilter = { predicate: (m: Mutation) => QUEUED.has(String(m.options.mutationKey?.[0])) && m.state.status === 'pending' };
