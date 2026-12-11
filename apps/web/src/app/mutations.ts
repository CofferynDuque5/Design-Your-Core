import type { Dashboard } from '@dyc/api-client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from './api';
import { sendOutbox, type OutboxJob } from './offline';

type HabitJob = Extract<OutboxJob, { kind: 'habit' }>;
type ChallengeJob = Extract<OutboxJob, { kind: 'challenge' }>;
import { useRefresh } from './queries';
import { useToast } from './toast';
import { errorMessage } from '../components/States';

/**
 * Marcar un hábito: se ve al instante (optimista) en todos los paneles en
 * caché y se deshace si la API falla.
 */
export function useToggleHabit() {
  const qc = useQueryClient();
  const refresh = useRefresh();
  const toast = useToast();
  const m = useMutation({
    // Sin conexión queda en cola (guardada) y se envía al volver: app/offline.ts.
    mutationKey: ['outbox', 'habit'],
    scope: { id: 'outbox' },
    mutationFn: (job: HabitJob) => sendOutbox(job),
    onMutate: async ({ id, date, done }) => {
      await qc.cancelQueries({ queryKey: ['insights', 'dashboard'] });
      const snapshot = qc.getQueriesData<Dashboard>({ queryKey: ['insights', 'dashboard'] });
      qc.setQueriesData<Dashboard>({ queryKey: ['insights', 'dashboard'] }, (d) =>
        d && d.today === date ? { ...d, todayStatus: { ...d.todayStatus, habits: d.todayStatus.habits.map((h) => (h.id === id ? { ...h, done } : h)) } } : d,
      );
      return { snapshot };
    },
    onError: (e, _v, ctx) => {
      ctx?.snapshot.forEach(([key, data]) => qc.setQueryData(key, data));
      toast(errorMessage(e), { tone: 'error' });
    },
    onSettled: () => refresh('habits'),
  });
  return { ...m, mutate: (v: Omit<HabitJob, 'kind'>) => m.mutate({ kind: 'habit', ...v }) };
}

export function useToggleChallenge() {
  const refresh = useRefresh();
  const toast = useToast();
  const m = useMutation({
    mutationKey: ['outbox', 'challenge'],
    scope: { id: 'outbox' },
    mutationFn: (job: ChallengeJob) => sendOutbox(job) as ReturnType<typeof api.challenges.log>,
    onSuccess: (c) => {
      if (c.doneToday && c.doneDays === c.durationDays) toast(`¡Completaste «${c.title}»!`);
      return refresh('challenges');
    },
    onError: (e) => toast(errorMessage(e), { tone: 'error' }),
  });
  // Sin conexión el cambio espera: la tarjeta no se queda bloqueada mientras tanto.
  return { ...m, isPending: m.isPending && !m.isPaused, mutate: (v: Omit<ChallengeJob, 'kind'>) => m.mutate({ kind: 'challenge', ...v }) };
}
