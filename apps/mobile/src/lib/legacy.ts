import {
  applyLegacyOp,
  legacyWithSaved,
  legacyList,
  legacyObject,
  newLegacyId,
  type LegacyData,
  type LegacyItems,
  type LegacyKey,
  type LegacyObjectKey,
  type LegacyObjects,
  type LegacyOp,
  type LegacyPatch,
  legacyChangeLabel,
  undoLegacyObjectPatch,
  undoLegacyOp,
  type LegacyUndoStep,
} from '@dyc/core';
import { onlineManager, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { errorMessage } from '../components/ui';
import { api } from './api';
import { sendLegacy, type LegacyJob, type LegacyObjectJob } from './offline';
import { useToast } from './toast';

/**
 * Datos de la app anterior (un documento JSON por persona), igual que en la
 * web: una sola consulta para todas las herramientas y para «Más», y cambios
 * elemento a elemento por /api/v2/modules que se ven al instante.
 */
export const LEGACY_QUERY = ['legacy'] as const;
type Legacy = { data: LegacyData; updatedAt: string | null };

export const useLegacyData = () => useQuery({ queryKey: LEGACY_QUERY, queryFn: api.modules.get, staleTime: 60_000 });

/** Lista de una clave con la defensa de la app anterior (`x || []`). */
export function useLegacyList<K extends LegacyKey>(data: LegacyData | undefined, key: K): Array<LegacyItems[K]> {
  return useMemo(() => legacyList(data, key), [data, key]);
}

/** Id nuevo como en la app anterior (React Native no siempre tiene `crypto.randomUUID`). */
export const newId = newLegacyId;

function send<K extends LegacyKey>(key: K, op: LegacyOp<K>): Promise<{ updatedAt: string | null; item?: unknown }> {
  return sendLegacy({ key, op } as LegacyJob);
}

/**
 * Si algo falló, al terminar el último cambio en vuelo se vuelve a pedir el
 * documento (para quedar igual que el servidor). Si todo salió bien, no.
 */
let reloadAfterSave = false;
function settle(qc: QueryClient) {
  if (qc.isMutating({ mutationKey: ['legacy'] }) > 1 || !reloadAfterSave) return;
  reloadAfterSave = false;
  return qc.invalidateQueries({ queryKey: LEGACY_QUERY });
}

/** Deshace un cambio: lo aplica en la copia local, lo envía en orden y recarga el documento. */
export async function runUndo(qc: QueryClient, steps: LegacyUndoStep[], fail: (e: unknown) => void) {
  for (const s of steps) qc.setQueryData<Legacy>(LEGACY_QUERY, (prev) => prev && { ...prev, data: applyLegacyOp(prev.data, s.key, s.op) });
  try {
    for (const s of steps) await send(s.key, s.op);
  } catch (e) {
    fail(e);
  }
  return qc.invalidateQueries({ queryKey: LEGACY_QUERY });
}

/** Quita varios cursos de una vez (los repetidos). El servidor guarda una copia antes. */
export function useRemoveCourses() {
  const qc = useQueryClient();
  return async (ids: string[]) => {
    const res = await api.modules.removeCourses(ids);
    const gone = new Set(ids);
    qc.setQueryData<Legacy>(LEGACY_QUERY, (prev) =>
      prev && { updatedAt: res.updatedAt ?? prev.updatedAt, data: { ...prev.data, courses: ((prev.data.courses as Array<{ id: string }> | undefined) ?? []).filter((c) => !gone.has(c.id)) } as typeof prev.data },
    );
    return res.removed;
  };
}

/** Opciones de un cambio: `undo: false` para lo que se guarda solo (avance de un video, notas mientras escribes). */
export type ChangeOpts = { undo?: boolean };

/**
 * Acciones sobre una clave: se ven al instante, se deshacen con un aviso si la
 * API falla y, tras cada cambio hecho a mano, sale «Deshacer» unos segundos.
 */
export function useModule<K extends LegacyKey>(key: K, hook: ChangeOpts = {}) {
  const qc = useQueryClient();
  const toast = useToast();
  const { mutate } = useMutation({
    mutationKey: ['legacy', key],
    // En orden: crear algo y marcarlo enseguida no debe llegar al revés al servidor.
    // Sin conexión el cambio espera en cola (guardada en el teléfono) y sale al volver.
    scope: { id: 'legacy' },
    mutationFn: (job: LegacyJob<K>) => sendLegacy(job as LegacyJob),
    onMutate: async ({ op }) => {
      if (!onlineManager.isOnline()) reloadAfterSave = true;
      await qc.cancelQueries({ queryKey: LEGACY_QUERY });
      const prev = qc.getQueryData<Legacy>(LEGACY_QUERY);
      if (prev) qc.setQueryData<Legacy>(LEGACY_QUERY, { ...prev, data: applyLegacyOp(prev.data, key, op) });
      return { prev };
    },
    onSuccess: (res, { op }) => {
      // La copia del servidor sustituye a la optimista; no se recarga todo el documento.
      const item = 'item' in res ? (res.item as LegacyItems[K]) : null;
      qc.setQueryData<Legacy>(LEGACY_QUERY, (prev) => prev && { data: op.type === 'add' || op.type === 'update' ? legacyWithSaved(prev.data, key, item) : prev.data, updatedAt: res.updatedAt ?? prev.updatedAt });
    },
    onError: (e, _op, ctx) => {
      if (ctx?.prev) qc.setQueryData(LEGACY_QUERY, ctx.prev);
      reloadAfterSave = true;
      toast(errorMessage(e), { tone: 'error' });
    },
    onSettled: () => settle(qc),
  });
  const undoable = hook.undo !== false;
  return useMemo(() => {
    const run = (op: LegacyOp<K>, opts?: ChangeOpts) => {
      const prev = undoable && opts?.undo !== false ? qc.getQueryData<Legacy>(LEGACY_QUERY) : undefined;
      const steps = prev ? undoLegacyOp(prev.data, key, op) : null;
      mutate({ key, op });
      if (steps)
        toast(legacyChangeLabel(op.type), {
          action: {
            label: 'Deshacer',
            run: () => void runUndo(qc, steps, (e) => toast(errorMessage(e), { tone: 'error' })),
          },
        });
    };
    return {
      add: (item: LegacyItems[K], opts?: ChangeOpts) => run({ type: 'add', item }, opts),
      update: (id: string, patch: LegacyPatch<K>, opts?: ChangeOpts) => run({ type: 'update', id, patch }, opts),
      remove: (id: string, opts?: ChangeOpts) => run({ type: 'remove', id }, opts),
      reorder: (ids: string[], opts?: ChangeOpts) => run({ type: 'reorder', ids }, opts),
    };
  }, [mutate, qc, key, toast, undoable]);
}

/** Un objeto del documento (`cycle`, `dayLog`, `budget`) con sus valores por defecto. */
export function useLegacyObject<K extends LegacyObjectKey>(data: LegacyData | undefined, key: K, today?: string): LegacyObjects[K] {
  return useMemo(() => legacyObject(data, key, today), [data, key, today]);
}

/**
 * Cambios en una clave que es un objeto (PATCH /api/v2/modules/:key): se
 * fusionan al instante con lo guardado (conservando lo desconocido), van en
 * la misma cola que las listas y se deshacen con un aviso si la API falla.
 */
export function useModuleObject<K extends LegacyObjectKey>(key: K, hook: ChangeOpts = {}) {
  const qc = useQueryClient();
  const toast = useToast();
  const { mutate } = useMutation({
    mutationKey: ['legacy', key],
    scope: { id: 'legacy' },
    mutationFn: (job: LegacyObjectJob) => sendLegacy(job) as Promise<{ updatedAt: string | null; value: LegacyObjects[K] }>,
    onMutate: async ({ patch }) => {
      if (!onlineManager.isOnline()) reloadAfterSave = true;
      await qc.cancelQueries({ queryKey: LEGACY_QUERY });
      const prev = qc.getQueryData<Legacy>(LEGACY_QUERY);
      if (prev) qc.setQueryData<Legacy>(LEGACY_QUERY, { ...prev, data: { ...prev.data, [key]: { ...legacyObject(prev.data, key), ...patch } } });
      return { prev };
    },
    onSuccess: (res) => {
      qc.setQueryData<Legacy>(LEGACY_QUERY, (prev) => prev && { data: { ...prev.data, [key]: res.value }, updatedAt: res.updatedAt ?? prev.updatedAt });
    },
    onError: (e, _patch, ctx) => {
      if (ctx?.prev) qc.setQueryData(LEGACY_QUERY, ctx.prev);
      reloadAfterSave = true;
      toast(errorMessage(e), { tone: 'error' });
    },
    onSettled: () => settle(qc),
  });
  const undoable = hook.undo !== false;
  return useMemo(
    () => ({
      patch: (patch: Partial<LegacyObjects[K]>, opts?: ChangeOpts) => {
        const prev = undoable && opts?.undo !== false ? qc.getQueryData<Legacy>(LEGACY_QUERY) : undefined;
        const back = prev ? undoLegacyObjectPatch(prev.data, key, patch) : null;
        mutate({ key, patch, object: true });
        if (back)
          toast(legacyChangeLabel('update'), {
            action: { label: 'Deshacer', run: () => mutate({ key, patch: back, object: true }) },
          });
      },
    }),
    [mutate, qc, key, toast, undoable],
  );
}
