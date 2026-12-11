import { addDays, fromCheckIn, legacyList, mergeToolSignals, parseNumber, PILLAR_IDS, todayIn, toCheckInPayload, toolSignals, type CheckInValues, type Day, type PillarId, type ToolSignals } from '@dyc/core';
import { onlineManager, useMutation, useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { api } from '../app/api';
import { newId, useLegacyData, useModule, useModuleObject } from '../app/legacy';
import { sendOutbox, type OutboxJob } from '../app/offline';

type CheckInJob = Extract<OutboxJob, { kind: 'checkin' }>;
import { keys, useProfile, useRefresh } from '../app/queries';
import { useToast } from '../app/toast';
import { PageHeader } from '../components/AppShell';
import { Scale, TextArea, TextField } from '../components/Form';
import { pillarName } from '../components/Pillar';
import { PillarIcon } from '../components/PillarIcon';
import { ErrorState, errorMessage, Loading } from '../components/States';
import { longDay } from '../lib/format';

type Values = CheckInValues;

export function CheckIn() {
  const profile = useProfile();
  const [params, setParams] = useSearchParams();
  const today = todayIn(profile.data?.timezone ?? 'UTC');
  const param = params.get('fecha');
  const date: Day = param && /^\d{4}-\d{2}-\d{2}$/.test(param) && param <= today ? param : today;

  const existing = useQuery({ queryKey: keys.checkIns(date, date), queryFn: () => api.checkIns.list(date, date) });
  const legacy = useLegacyData();
  const setDate = (d: Day) => setParams(d === today ? {} : { fecha: d }, { replace: true });

  return (
    <div className="page page--narrow">
      <PageHeader eyebrow={date === today ? 'Check-in de hoy' : 'Check-in'} title={longDay(date)}>
        <div className="row">
          <button type="button" className="icon-btn" onClick={() => setDate(addDays(date, -1))} aria-label="Día anterior">
            <ChevronLeft size={20} aria-hidden="true" />
          </button>
          <button type="button" className="icon-btn" onClick={() => setDate(addDays(date, 1))} disabled={date >= today} aria-label="Día siguiente">
            <ChevronRight size={20} aria-hidden="true" />
          </button>
        </div>
      </PageHeader>
      {existing.isPending || legacy.isPending ? (
        <Loading />
      ) : existing.isError ? (
        <ErrorState error={existing.error} retry={() => existing.refetch()} />
      ) : (
        <CheckInForm
          key={date}
          date={date}
          initial={fromCheckIn(existing.data.checkIns[0])}
          signals={legacy.data ? toolSignals(legacy.data.data, date) : {}}
          journalId={legacyList(legacy.data?.data, 'journal').find((j) => j.date === date)?.id}
          chosen={profile.data?.focusPillars ?? []}
          isToday={date === today}
        />
      )}
    </div>
  );
}

function Section({ pillar, title, children }: { pillar: PillarId; title?: string; children: ReactNode }) {
  return (
    <section className="card stack checkin-section" data-pillar={pillar} aria-labelledby={`sec-${pillar}`}>
      <h2 id={`sec-${pillar}`} className="checkin-section__title">
        <PillarIcon pillar={pillar} className="pillar-color" />
        {title ?? pillarName(pillar)}
      </h2>
      {children}
    </section>
  );
}

function CheckInForm({ date, initial, signals, journalId, chosen, isToday }: { date: Day; initial: Values; signals: ToolSignals; journalId?: string; chosen: PillarId[]; isToday: boolean }) {
  const merged = mergeToolSignals(initial, signals);
  const [v, setV] = useState<Values>(merged.values);
  const refresh = useRefresh();
  const toast = useToast();
  const navigate = useNavigate();
  const dayLog = useModuleObject('dayLog');
  const journal = useModule('journal');
  const set = <K extends keyof Values>(k: K) => (value: Values[K]) => setV((s) => ({ ...s, [k]: value }));
  const from = (k: keyof ToolSignals, extra?: string) => [merged.from[k] && v[k] === signals[k] ? `Ya registrado en ${merged.from[k]}.` : null, extra].filter(Boolean).join(' ') || undefined;

  // Después de guardar (o de dejarlo en cola sin conexión): agua y gratitud vuelven a Rutina y Diario.
  const afterSave = async (offline: boolean) => {
    if (isToday && typeof v.water === 'number' && v.water !== signals.water) dayLog.patch({ dateKey: date, water: v.water }, { undo: false });
    const thanks = (v.gratitude ?? '').trim();
    if (thanks && thanks !== signals.gratitude) {
      if (journalId) journal.update(journalId, { gratitude: thanks }, { undo: false });
      else journal.add({ id: newId(), date, mood: '', gratitude: thanks, note: '' }, { undo: false });
    }
    if (!offline) await refresh('checkins');
    toast(offline ? 'Check-in guardado en este dispositivo. Se enviará al volver la conexión.' : 'Check-in guardado.');
    navigate(isToday ? '/' : '/progreso');
  };

  const save = useMutation({
    // Sin conexión queda en cola (guardada) y se envía al volver: app/offline.ts.
    mutationKey: ['outbox', 'checkin'],
    scope: { id: 'outbox' },
    mutationFn: (job: CheckInJob) => sendOutbox(job),
    onSuccess: (_r, job) => (job.offline ? refresh('checkins') : afterSave(false)),
    onError: (e) => toast(errorMessage(e), { tone: 'error' }),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const offline = !onlineManager.isOnline();
    save.mutate({ kind: 'checkin', date, payload: toCheckInPayload(v), offline });
    if (offline) void afterSave(true);
  };

  const sections: Record<Exclude<PillarId, 'enfoque'>, ReactNode> = {
    movimiento: (
      <Section key="movimiento" pillar="movimiento">
        <Scale legend="Energía" value={v.energy} onChange={set('energy')} low="Muy baja" high="Muy alta" />
        <TextField
          label="Minutos de actividad"
          type="number"
          inputMode="numeric"
          min={0}
          max={1440}
          value={v.activeMinutes ?? ''}
          onChange={(e) => set('activeMinutes')(parseNumber(e.target.value))}
          hint={from('activeMinutes', 'Caminar cuenta. La referencia son 30 minutos.')}
        />
      </Section>
    ),
    descanso: (
      <Section key="descanso" pillar="descanso">
        <TextField label="Horas de sueño" type="number" inputMode="decimal" step={0.5} min={0} max={24} value={v.sleepHours ?? ''} onChange={(e) => set('sleepHours')(parseNumber(e.target.value))} hint={from('sleepHours')} />
        <Scale legend="Calidad del sueño" value={v.sleepQuality} onChange={set('sleepQuality')} low="Mala" high="Reparador" />
      </Section>
    ),
    alimentacion: (
      <Section key="alimentacion" pillar="alimentacion">
        <Scale legend="¿Cómo comiste?" value={v.nutrition} onChange={set('nutrition')} low="Desordenado" high="Muy bien" />
        <TextField label="Vasos de agua" type="number" inputMode="numeric" min={0} max={40} value={v.water ?? ''} onChange={(e) => set('water')(parseNumber(e.target.value))} hint={from('water', 'Referencia: 8 vasos.')} />
      </Section>
    ),
    relaciones: (
      <Section key="relaciones" pillar="relaciones">
        <Scale legend="Conexión con tu pareja" value={v.connection} onChange={set('connection')} low="Distantes" high="Muy unidos" />
      </Section>
    ),
    proposito: (
      <Section key="proposito" pillar="proposito" title="Propósito y reflexión">
        <Scale legend="Sentido de lo que hiciste hoy" value={v.purpose} onChange={set('purpose')} low="Poco" high="Mucho" />
        <TextArea label="Algo que agradeces" rows={2} maxLength={1000} value={v.gratitude ?? ''} onChange={(e) => set('gratitude')(e.target.value)} hint={from('gratitude', 'Se guarda también en tu Diario.')} />
        <TextArea label="Reflexión del día" rows={4} maxLength={4000} value={v.note ?? ''} onChange={(e) => set('note')(e.target.value)} hint="Solo tú la ves." />
      </Section>
    ),
  };
  const rest = PILLAR_IDS.filter((p): p is Exclude<PillarId, 'enfoque'> => p !== 'enfoque');
  // Tus pilares primero; los demás, plegados (se abren solos si ya tienen algo).
  const mine = chosen.length ? rest.filter((p) => chosen.includes(p)) : rest;
  const others = rest.filter((p) => !mine.includes(p));
  const FIELDS: Record<Exclude<PillarId, 'enfoque'>, Array<keyof Values>> = {
    movimiento: ['energy', 'activeMinutes'],
    descanso: ['sleepHours', 'sleepQuality'],
    alimentacion: ['nutrition', 'water'],
    relaciones: ['connection'],
    proposito: ['purpose', 'gratitude', 'note'],
  };
  const filled = others.some((p) => FIELDS[p].some((k) => v[k] !== null && v[k] !== undefined && v[k] !== ''));

  return (
    <form className="stack-lg" onSubmit={submit}>
      <p className="muted">Todo es opcional. Registra lo que te sirva hoy; lo que dejes en blanco no cuenta en tu puntuación.</p>

      <Section pillar="enfoque" title="Ánimo y mente">
        <Scale legend="Ánimo" value={v.mood} onChange={set('mood')} low="Bajo" high="Muy bien" />
        <Scale legend="Estrés" value={v.stress} onChange={set('stress')} low="Tranquila/o" high="Mucho" />
      </Section>

      {mine.map((p) => sections[p])}

      {others.length > 0 && (
        <details className="checkin-more" open={filled || undefined}>
          <summary className="btn btn--ghost">
            Otros pilares ({others.length}) <span className="muted small">· no están entre tus prioridades</span>
          </summary>
          <div className="stack-lg checkin-more__body">{others.map((p) => sections[p])}</div>
        </details>
      )}

      <div className="form-actions form-actions--sticky">
        <Link to="/" className="btn btn--ghost">
          Cancelar
        </Link>
        <button type="submit" className="btn" disabled={save.isPending} aria-busy={save.isPending}>
          Guardar check-in
        </button>
      </div>
    </form>
  );
}
