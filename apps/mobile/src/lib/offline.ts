import { ApiError } from '@dyc/api-client';
import type { CheckInInput, Day, LegacyKey, LegacyObjectKey, LegacyOp } from '@dyc/core';
import NetInfo from '@react-native-community/netinfo';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { onlineManager, type Mutation, type Query, type QueryClient } from '@tanstack/react-query';
import type { PersistQueryClientOptions } from '@tanstack/react-query-persist-client';
import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import { api } from './api';

/**
 * Sin internet, igual que en la web: lo que ya se vio queda guardado en el
 * teléfono (un archivo en la carpeta de la app) y se muestra sin conexión.
 * Los cambios hechos sin conexión esperan en una cola, también guardada, y se
 * envían en orden al volver internet aunque se haya cerrado la app.
 */

// 20 días: también es el gcTime de las consultas, y un temporizador no admite más de ~24,8 días
// (con más, se dispara al instante y la caché se vaciaría sola).
export const OFFLINE_MAX_AGE = 20 * 24 * 60 * 60 * 1000;
const BUSTER = 'dyc-offline-1';
const KEY = 'dyc-sin-conexion';

/** Archivo de la copia (en la vista web, que solo es para pruebas, localStorage). */
const fileStorage = {
  getItem: async (k: string): Promise<string | null> => {
    if (Platform.OS === 'web') return globalThis.localStorage?.getItem(k) ?? null;
    const f = new File(Paths.document, `${k}.json`);
    return f.exists ? await f.text() : null;
  },
  setItem: async (k: string, v: string) => {
    if (Platform.OS === 'web') {
      try {
        globalThis.localStorage?.setItem(k, v);
      } catch {
        // Sin espacio en la vista web: no pasa nada, solo no queda copia.
      }
      return;
    }
    const f = new File(Paths.document, `${k}.json`);
    if (!f.exists) f.create();
    f.write(v);
  },
  removeItem: async (k: string) => {
    if (Platform.OS === 'web') return globalThis.localStorage?.removeItem(k);
    const f = new File(Paths.document, `${k}.json`);
    if (f.exists) f.delete();
  },
};

export const offlinePersister = createAsyncStoragePersister({ storage: fileStorage, key: KEY, throttleTime: 1500 });

/** Borra la copia guardada (al cerrar sesión). */
export const clearOfflineCopy = () => fileStorage.removeItem(KEY).catch(() => undefined);

/** El estado de la red lo da el sistema (NetInfo); TanStack Query pausa y reanuda con él. */
export function watchNetwork() {
  if (Platform.OS === 'web') return;
  onlineManager.setEventListener((setOnline) =>
    NetInfo.addEventListener((state) => {
      setOnline(state.isConnected !== false && state.isInternetReachable !== false);
    }),
  );
}

export type LegacyJob<K extends LegacyKey = LegacyKey> = { key: K; op: LegacyOp<K> };
export type LegacyObjectJob = { key: LegacyObjectKey; patch: Record<string, unknown>; object: true };
export type OutboxJob =
  | { kind: 'checkin'; date: Day; payload: { [K in keyof CheckInInput]?: CheckInInput[K] | null }; offline?: boolean }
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

const isNetworkError = (e: unknown) => (e instanceof ApiError ? e.isNetwork : e instanceof TypeError);
const networkRetry = (n: number, e: unknown) => n < 4 && isNetworkError(e);

export function setOfflineDefaults(qc: QueryClient) {
  qc.setMutationDefaults(['legacy'], { mutationFn: (job: LegacyJob | LegacyObjectJob) => sendLegacy(job), scope: { id: 'legacy' }, retry: networkRetry });
  qc.setMutationDefaults(['outbox'], { mutationFn: (job: OutboxJob) => sendOutbox(job), scope: { id: 'outbox' }, retry: networkRetry });
}

const QUEUED = new Set(['legacy', 'outbox']);

export const persistOptions: Omit<PersistQueryClientOptions, 'queryClient'> = {
  persister: offlinePersister,
  maxAge: OFFLINE_MAX_AGE,
  buster: BUSTER,
  dehydrateOptions: {
    shouldDehydrateQuery: (q: Query) => q.state.status === 'success',
    shouldDehydrateMutation: (m: Mutation) => m.state.isPaused && QUEUED.has(String(m.options.mutationKey?.[0])),
  },
};

export async function resumeQueued(qc: QueryClient) {
  if (!onlineManager.isOnline()) return;
  await qc.resumePausedMutations().catch(() => undefined);
  await qc.invalidateQueries();
}

export const pendingFilter = { predicate: (m: Mutation) => QUEUED.has(String(m.options.mutationKey?.[0])) && m.state.status === 'pending' };
