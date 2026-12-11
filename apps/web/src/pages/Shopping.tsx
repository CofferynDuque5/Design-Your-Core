import {
  coordsText,
  financeAverage,
  matchesSearch,
  parseAmount,
  savingsPlan,
  SHOP_CURRENCIES,
  shopCurrencyLabel,
  shopMoney,
  utcDayKey,
  WISH_PRIORITIES,
  WISH_PRIORITY_LABEL,
  wishEtaLabel,
  wishMapUrl,
  type LegacySavings,
  type LegacyWish,
  type WishPlanItem,
  type WishPriority,
} from '@dyc/core';
import { Camera, Check, ExternalLink, LocateFixed, MapPin, PiggyBank, Plus, RotateCcw, ShoppingBag, SlidersHorizontal, Trash2 } from 'lucide-react';
import { useId, useMemo, useState, type FormEvent } from 'react';
import { api } from '../app/api';
import { compressImage, uploadImage, useCoreImages } from '../app/images';
import { newId, useLegacyData, useLegacyList, useLegacyObject, useModule, useModuleObject } from '../app/legacy';
import { PageHeader } from '../components/AppShell';
import { Dialog } from '../components/Dialog';
import { Segmented, SelectField, TextArea, TextField } from '../components/Form';
import { SearchBox } from '../components/SearchBox';
import { EmptyState, ErrorState, Loading } from '../components/States';
import { FormActions, Meter, RemoveButton, Stats } from '../components/ToolParts';

const PRIORITY_OPTIONS = WISH_PRIORITIES.map((p) => ({ value: p, label: WISH_PRIORITY_LABEL[p] }));
const ACCENT = '#C8F23A';

/** "12,50" → 12.5; vacío → 0; inválido → null. */
const amountOf = (text: string): number | null => (text.trim() ? parseAmount(text) : 0);
const amountText = (n: number) => (n ? String(n).replace('.', ',') : '');

export function Shopping() {
  const legacy = useLegacyData();
  const data = legacy.data?.data;
  const wishes = useLegacyList(data, 'wishes');
  const transactions = useLegacyList(data, 'transactions');
  const savings = useLegacyObject(data, 'savings');
  const today = utcDayKey();
  const plan = useMemo(() => savingsPlan(wishes, savings, transactions, today), [wishes, savings, transactions, today]);
  const [editing, setEditing] = useState<LegacyWish | 'new' | null>(null);
  const [deposit, setDeposit] = useState<LegacyWish | null>(null);
  const [planOpen, setPlanOpen] = useState(false);
  const [q, setQ] = useState('');
  const bought = wishes.filter((w) => w.bought);
  const shown = plan.items.filter((i) => matchesSearch(q, i.wish.name, i.wish.store, i.wish.address, i.wish.note));
  const cur = plan.currency;

  return (
    <div className="page">
      <PageHeader eyebrow="Vida personal" title="Compras">
        <button type="button" className="btn" onClick={() => setEditing('new')} disabled={!legacy.data}>
          <Plus size={18} aria-hidden="true" /> Nuevo producto
        </button>
      </PageHeader>
      {legacy.isPending ? (
        <Loading label="Cargando tus compras" />
      ) : legacy.isError ? (
        <ErrorState error={legacy.error} retry={() => legacy.refetch()} />
      ) : (
        <div className="stack-lg">
          <Stats
            items={[
              { value: plan.items.length, label: 'Por comprar' },
              { value: <span className="amount">{shopMoney(plan.totalRemaining, cur)}</span>, label: 'Te falta ahorrar' },
              { value: <span className={`amount${plan.monthly > 0 ? ' amount--income' : ' amount--negative'}`}>{shopMoney(plan.monthly, cur)}</span>, label: 'Puedes apartar al mes' },
            ]}
          />
          <div className="finance-layout wish-layout">
            <section className="stack" aria-labelledby="wish-title">
              <h2 id="wish-title" className="list-count">
                Lo que quieres comprar <span className="chip small numeric">{plan.items.length}</span>
              </h2>
              {plan.items.length > 0 && <SearchBox label="Buscar productos" value={q} onChange={setQ} placeholder="Buscar por nombre, tienda o nota…" count={shown.length} />}
              {plan.items.length === 0 ? (
                <EmptyState
                  title={bought.length ? 'Ya compraste todo lo de tu lista' : 'Tu lista está vacía'}
                  action={
                    <button type="button" className="btn btn--secondary" onClick={() => setEditing('new')}>
                      <Plus size={18} aria-hidden="true" /> Añadir producto
                    </button>
                  }
                >
                  Añade lo que quieres comprar con su foto, precio y la tienda donde lo venden. Te diremos cuánto apartar y cuándo lo tendrás.
                </EmptyState>
              ) : (
                <ul className="card-grid tool-grid wish-grid" aria-label="Productos por comprar">
                  {shown.map((item) => (
                    <li key={item.wish.id}>
                      <WishCard item={item} planCurrency={cur} onEdit={() => setEditing(item.wish)} onDeposit={() => setDeposit(item.wish)} />
                    </li>
                  ))}
                </ul>
              )}
              {bought.length > 0 && <BoughtList wishes={bought} />}
            </section>
            <PlanCard plan={plan} onAdjust={() => setPlanOpen(true)} />
          </div>
        </div>
      )}
      <Dialog open={editing !== null} onClose={() => setEditing(null)} title={editing === 'new' ? 'Nuevo producto' : 'Editar producto'}>
        {editing !== null && <WishForm wish={editing === 'new' ? null : editing} defaultCurrency={cur} onDone={() => setEditing(null)} />}
      </Dialog>
      <Dialog open={deposit !== null} onClose={() => setDeposit(null)} title={deposit ? `Ahorrar para «${deposit.name}»` : 'Ahorrar'}>
        {deposit && <DepositForm wish={deposit} onDone={() => setDeposit(null)} />}
      </Dialog>
      <Dialog open={planOpen} onClose={() => setPlanOpen(false)} title="Tu plan de ahorro">
        {planOpen && <PlanForm savings={savings} wishes={wishes} today={today} onDone={() => setPlanOpen(false)} />}
      </Dialog>
    </div>
  );
}

function PlanCard({ plan, onAdjust }: { plan: ReturnType<typeof savingsPlan>; onAdjust: () => void }) {
  const cur = plan.currency;
  const from = (f: 'manual' | 'finanzas' | 'nada') => (f === 'finanzas' ? `promedio de Finanzas (${plan.financeMonths === 1 ? '1 mes' : `${plan.financeMonths} meses`})` : f === 'manual' ? 'lo que escribiste' : 'sin datos');
  const empty = plan.income <= 0;
  return (
    <section className="card stack-sm wish-plan" aria-labelledby="plan-title">
      <div className="section-head">
        <h2 id="plan-title" className="list-count">
          <PiggyBank size={20} aria-hidden="true" /> Tu plan de ahorro
        </h2>
        <button type="button" className="btn btn--ghost btn--sm" onClick={onAdjust}>
          <SlidersHorizontal size={16} aria-hidden="true" /> Ajustar
        </button>
      </div>
      {empty ? (
        <p className="muted small">Escribe cuánto ganas y gastas al mes (o apunta tus movimientos en Finanzas) y cuánto quieres dejar libre para emergencias.</p>
      ) : null}
      <dl className="wish-plan__rows">
        <div>
          <dt>Ingresos al mes</dt>
          <dd className="numeric">{shopMoney(plan.income, cur)}</dd>
          <span className="muted small">{from(plan.incomeFrom)}</span>
        </div>
        <div>
          <dt>Gastos al mes</dt>
          <dd className="numeric">−{shopMoney(plan.expenses, cur)}</dd>
          <span className="muted small">{from(plan.expensesFrom)}</span>
        </div>
        <div>
          <dt>Fondo de emergencia</dt>
          <dd className="numeric">−{shopMoney(plan.emergency, cur)}</dd>
          <span className="muted small">siempre queda libre, no se usa para comprar</span>
        </div>
        <div className="wish-plan__total">
          <dt>Para tus compras</dt>
          <dd className={`numeric${plan.monthly > 0 ? ' amount--income' : ' amount--negative'}`}>{shopMoney(plan.monthly, cur)} al mes</dd>
          {plan.monthly > 0 && <span className="muted small">unos {shopMoney(plan.weekly, cur)} por semana</span>}
        </div>
      </dl>
      {plan.monthly <= 0 && !empty && (
        <p className="small danger-text" role="status">
          Con estos números no te sobra para ahorrar sin tocar la emergencia. Baja un gasto o el fondo, o espera a tener más ingresos.
        </p>
      )}
      {plan.missingRates.length > 0 && (
        <p className="small warning-text" role="status">
          Escribe la tasa de {plan.missingRates.join(', ')} en «Ajustar» para incluir esos productos en el plan.
        </p>
      )}
      <p className="muted small">Se ahorra primero lo de prioridad alta y, a igual prioridad, en el orden de tu lista.</p>
    </section>
  );
}

function WishCard({ item, planCurrency, onEdit, onDeposit }: { item: WishPlanItem; planCurrency: string; onEdit: () => void; onDeposit: () => void }) {
  const actions = useModule('wishes');
  const w = item.wish;
  const titleId = `wish-${w.id}`;
  const map = wishMapUrl(w);
  const saved = Math.min(w.price, w.saved || 0);
  return (
    <article className="card tool-card wish-card" style={{ ['--c' as string]: ACCENT }} aria-labelledby={titleId}>
      <WishPhoto wish={w} />
      <div className="tool-card__head">
        <div className="stack-xs wish-card__title">
          <h3 id={titleId} className="tool-card__title">
            {w.name}
          </h3>
          <p className="wish-card__price">
            <strong className="numeric">{shopMoney(w.price, w.currency)}</strong>
            {w.currency !== planCurrency && item.remainingInPlan !== null && item.remaining > 0 && <span className="muted small">faltan unos {shopMoney(item.remainingInPlan, planCurrency)}</span>}
            <span className={`chip small wish-priority wish-priority--${w.priority}`}>Prioridad {WISH_PRIORITY_LABEL[w.priority].toLowerCase()}</span>
          </p>
        </div>
        <button type="button" className="icon-btn" onClick={onEdit} aria-label={`Editar ${w.name}`}>
          <SlidersHorizontal size={18} aria-hidden="true" />
        </button>
        <RemoveButton module="wishes" id={w.id} name={w.name} />
      </div>
      <div className="stack-xs">
        <div className="meter-row">
          <Meter value={item.percent} label={`Ahorrado para ${w.name}`} color="var(--color-primary)" />
          <span className="numeric small">{item.percent} %</span>
        </div>
        <p className="small">
          Llevas <strong className="numeric">{shopMoney(saved, w.currency)}</strong>
          {item.remaining > 0 ? (
            <>
              {' '}· faltan <span className="numeric">{shopMoney(item.remaining, w.currency)}</span>
            </>
          ) : null}
        </p>
        <p className={`small wish-card__eta${item.remaining <= 0 ? ' success-text' : item.months === null ? ' warning-text' : ''}`}>{wishEtaLabel(item)}</p>
      </div>
      {(w.store || w.address) && (
        <p className="small wish-card__store">
          <MapPin size={16} aria-hidden="true" />
          <span>
            {w.store && <strong>{w.store}</strong>}
            {w.store && w.address ? ' · ' : ''}
            {w.address}
          </span>
        </p>
      )}
      {w.note && <p className="muted small">{w.note}</p>}
      <div className="row wrap wish-card__actions">
        <button type="button" className="btn btn--secondary btn--sm" onClick={onDeposit}>
          <PiggyBank size={16} aria-hidden="true" /> Ahorrar
        </button>
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => actions.update(w.id, { bought: true, saved: w.price })}>
          <Check size={16} aria-hidden="true" /> Lo compré
        </button>
        {map && (
          <a className="btn btn--ghost btn--sm" href={map} target="_blank" rel="noreferrer noopener">
            <MapPin size={16} aria-hidden="true" /> Ver en el mapa
          </a>
        )}
        {w.link && (
          <a className="btn btn--ghost btn--sm" href={w.link} target="_blank" rel="noreferrer noopener">
            <ExternalLink size={16} aria-hidden="true" /> Ver en la tienda
          </a>
        )}
      </div>
    </article>
  );
}

function BoughtList({ wishes }: { wishes: LegacyWish[] }) {
  const actions = useModule('wishes');
  return (
    <details className="card wish-bought">
      <summary>
        Comprados <span className="chip small numeric">{wishes.length}</span>
      </summary>
      <ul className="tx-list">
        {wishes.map((w) => (
          <li key={w.id} className="tx-row">
            <span className="tx-row__icon tx-row__icon--income" aria-hidden="true">
              <Check size={18} />
            </span>
            <span className="tx-row__text">
              <strong>{w.name}</strong>
              <span className="muted small">{[shopMoney(w.price, w.currency), w.store].filter(Boolean).join(' · ')}</span>
            </span>
            <button type="button" className="icon-btn" onClick={() => actions.update(w.id, { bought: false })} aria-label={`Volver a la lista: ${w.name}`}>
              <RotateCcw size={18} aria-hidden="true" />
            </button>
            <RemoveButton module="wishes" id={w.id} name={w.name} />
          </li>
        ))}
      </ul>
    </details>
  );
}

/** Foto del producto (en la nube) o un dibujo de bolsa. */
function WishPhoto({ wish, large = false }: { wish: Pick<LegacyWish, 'photo' | 'name'>; large?: boolean }) {
  const ref = wish.photo ? `coreimg:${wish.photo}` : '';
  const resolve = useCoreImages(ref);
  const src = ref ? resolve(ref) : null;
  return (
    <div className={`wish-photo${large ? ' wish-photo--form' : ''}${src ? ' has-photo' : ''}`}>
      {src ? <img src={src} alt={`Foto de ${wish.name || 'el producto'}`} /> : <ShoppingBag size={large ? 36 : 44} aria-hidden="true" strokeWidth={1.4} />}
    </div>
  );
}

function CurrencySelect({ label, value, onChange, hint }: { label: string; value: string; onChange: (v: string) => void; hint?: string }) {
  const options = SHOP_CURRENCIES.includes(value as (typeof SHOP_CURRENCIES)[number]) ? SHOP_CURRENCIES : [value, ...SHOP_CURRENCIES];
  return (
    <SelectField label={label} value={value} onChange={(e) => onChange(e.target.value)} hint={hint}>
      {options.map((c) => (
        <option key={c} value={c}>
          {shopCurrencyLabel(c)}
        </option>
      ))}
    </SelectField>
  );
}

function WishForm({ wish, defaultCurrency, onDone }: { wish: LegacyWish | null; defaultCurrency: string; onDone: () => void }) {
  const actions = useModule('wishes');
  const past = useLegacyList(useLegacyData().data?.data, 'wishes');
  const [name, setName] = useState(wish?.name ?? '');
  const [price, setPrice] = useState(wish ? amountText(wish.price) : '');
  const [currency, setCurrency] = useState(wish?.currency ?? defaultCurrency);
  const [priority, setPriority] = useState<WishPriority>(wish?.priority ?? 'media');
  const [saved, setSaved] = useState(wish ? amountText(wish.saved) : '');
  const [store, setStore] = useState(wish?.store ?? '');
  const [address, setAddress] = useState(wish?.address ?? '');
  const [mapUrl, setMapUrl] = useState(wish?.mapUrl ?? '');
  const [link, setLink] = useState(wish?.link ?? '');
  const [note, setNote] = useState(wish?.note ?? '');
  const [photo, setPhoto] = useState(wish?.photo ?? '');
  const [busy, setBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [locError, setLocError] = useState<string | null>(null);
  const fileId = useId();
  const priceN = amountOf(price);
  const savedN = amountOf(saved);
  const urlOk = (u: string) => !u.trim() || /^https?:\/\/\S+$/i.test(u.trim());
  const valid = !!name.trim() && priceN !== null && priceN > 0 && priceN <= 1e12 && savedN !== null && savedN >= 0 && urlOk(mapUrl) && urlOk(link);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setPhotoError('Para subir la foto necesitas conexión. Guarda el producto y añádela después.');
      return;
    }
    setBusy(true);
    setPhotoError(null);
    try {
      setPhoto(await uploadImage(await compressImage(file, 900, 0.78)));
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'No se pudo subir la foto.');
    } finally {
      setBusy(false);
    }
  };

  const locate = () => {
    if (!('geolocation' in navigator)) {
      setLocError('Este navegador no puede leer tu ubicación.');
      return;
    }
    setLocating(true);
    setLocError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const where = coordsText(pos.coords.latitude, pos.coords.longitude);
        setMapUrl(`https://www.google.com/maps/search/?api=1&query=${where}`);
        if (!address.trim()) setAddress(where);
        setLocating(false);
      },
      () => {
        setLocError('No se pudo leer tu ubicación. Revisa el permiso del navegador o escribe la dirección.');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    const p = Math.round((priceN as number) * 100) / 100;
    const fields = {
      name: name.trim(),
      price: p,
      currency,
      priority,
      saved: Math.min(p, Math.round((savedN as number) * 100) / 100),
      store: store.trim(),
      address: address.trim(),
      mapUrl: mapUrl.trim(),
      link: link.trim(),
      note: note.trim(),
      photo,
    };
    if (wish?.photo && wish.photo !== photo) void api.legacy.deleteImages([wish.photo]).catch(() => undefined);
    if (wish) actions.update(wish.id, fields);
    else actions.add({ id: newId(), ...fields, bought: false });
    onDone();
  };

  return (
    <form className="stack" onSubmit={submit}>
      <div className="pet-photo-field">
        <WishPhoto wish={{ photo, name }} large />
        <div className="stack-xs">
          <span className="field__label">Foto del producto</span>
          <div className="row wrap">
            <label htmlFor={fileId} className={`btn btn--secondary btn--sm${busy ? ' is-disabled' : ''}`}>
              <Camera size={16} aria-hidden="true" /> {busy ? 'Subiendo…' : photo ? 'Cambiar foto' : 'Subir foto'}
            </label>
            <input
              id={fileId}
              type="file"
              accept="image/*"
              className="visually-hidden"
              disabled={busy}
              onChange={(e) => {
                void pick(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            {photo && (
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setPhoto('')}>
                <Trash2 size={16} aria-hidden="true" /> Quitar
              </button>
            )}
          </div>
          {photoError ? (
            <p className="field__error" role="alert">
              {photoError}
            </p>
          ) : (
            <p className="field__hint">Una captura o foto de la tienda.</p>
          )}
        </div>
      </div>
      <TextField label="Qué quieres comprar" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} required autoFocus placeholder="Audífonos inalámbricos" suggestions={past.map((w) => w.name)} />
      <div className="grid-2">
        <TextField
          label="Precio"
          inputMode="decimal"
          autoComplete="off"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          required
          error={!price.trim() || (priceN !== null && priceN > 0) ? null : 'Usa un número mayor que 0, como 49,90.'}
        />
        <CurrencySelect label="Moneda" value={currency} onChange={setCurrency} />
      </div>
      <div className="field">
        <span className="field__label">Prioridad</span>
        <Segmented label="Prioridad" options={PRIORITY_OPTIONS} value={priority} onChange={setPriority} />
      </div>
      <TextField
        label="Ya ahorrado (opcional)"
        inputMode="decimal"
        autoComplete="off"
        value={saved}
        onChange={(e) => setSaved(e.target.value)}
        hint="Lo que ya tienes guardado para esto."
        error={savedN === null ? 'Usa un número, como 20.' : null}
      />
      <fieldset className="stack-sm wish-form__store">
        <legend className="field__label">Dónde lo venden</legend>
        <TextField label="Tienda" value={store} onChange={(e) => setStore(e.target.value)} maxLength={120} placeholder="Tienda Centro" suggestions={past.map((w) => w.store)} />
        <TextField label="Dirección" value={address} onChange={(e) => setAddress(e.target.value)} maxLength={300} placeholder="Av. Bolívar, Maracay" />
        <TextField
          label="Enlace del mapa (opcional)"
          type="url"
          value={mapUrl}
          onChange={(e) => setMapUrl(e.target.value)}
          placeholder="https://maps.app.goo.gl/…"
          hint="Pega el enlace de Google Maps o Waze. Si lo dejas vacío, se busca la dirección."
          error={urlOk(mapUrl) ? null : 'El enlace debe empezar por https://'}
        />
        <div className="row wrap">
          <button type="button" className="btn btn--ghost btn--sm" onClick={locate} disabled={locating}>
            <LocateFixed size={16} aria-hidden="true" /> {locating ? 'Buscando…' : 'Estoy en la tienda: usar mi ubicación'}
          </button>
        </div>
        {locError && (
          <p className="field__error" role="alert">
            {locError}
          </p>
        )}
      </fieldset>
      <TextField label="Enlace del producto (opcional)" type="url" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://…" error={urlOk(link) ? null : 'El enlace debe empezar por https://'} />
      <TextArea label="Nota (opcional)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} rows={2} placeholder="Color, talla, modelo…" />
      <FormActions
        submitLabel={wish ? 'Guardar' : 'Añadir producto'}
        disabled={!valid || busy}
        onDelete={
          wish
            ? () => {
                actions.remove(wish.id);
                onDone();
              }
            : undefined
        }
        confirm={`Se borrará «${wish?.name || 'este producto'}».`}
      />
    </form>
  );
}

function DepositForm({ wish, onDone }: { wish: LegacyWish; onDone: () => void }) {
  const actions = useModule('wishes');
  const [value, setValue] = useState('');
  const [mode, setMode] = useState<'sumar' | 'restar'>('sumar');
  const n = amountOf(value);
  const valid = n !== null && n > 0 && n <= 1e12;
  const saved = wish.saved || 0;
  const next = valid ? Math.max(0, Math.min(wish.price, Math.round((saved + (mode === 'sumar' ? n : -n)) * 100) / 100)) : saved;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    actions.update(wish.id, { saved: next });
    onDone();
  };
  return (
    <form className="stack" onSubmit={submit}>
      <p className="small">
        Llevas <strong className="numeric">{shopMoney(saved, wish.currency)}</strong> de <span className="numeric">{shopMoney(wish.price, wish.currency)}</span>.
      </p>
      <Segmented
        label="Qué hacer"
        options={[
          { value: 'sumar', label: 'Guardé dinero' },
          { value: 'restar', label: 'Lo saqué' },
        ]}
        value={mode}
        onChange={setMode}
      />
      <TextField label={`Cuánto (${shopCurrencyLabel(wish.currency)})`} inputMode="decimal" autoComplete="off" value={value} onChange={(e) => setValue(e.target.value)} required autoFocus hint={valid ? `Quedarás en ${shopMoney(next, wish.currency)}.` : 'Por ejemplo 15 o 12,50.'} />
      <div className="form-actions">
        <button type="submit" className="btn" disabled={!valid}>
          Guardar
        </button>
      </div>
    </form>
  );
}

function PlanForm({ savings, wishes, today, onDone }: { savings: LegacySavings; wishes: LegacyWish[]; today: string; onDone: () => void }) {
  const actions = useModuleObject('savings');
  const transactions = useLegacyList(useLegacyData().data?.data, 'transactions');
  const avg = useMemo(() => financeAverage(transactions, today), [transactions, today]);
  const [currency, setCurrency] = useState(savings.currency || 'USD');
  const [income, setIncome] = useState(amountText(savings.income));
  const [expenses, setExpenses] = useState(amountText(savings.expenses));
  const [emergency, setEmergency] = useState(amountText(savings.emergency));
  const foreign = [...new Set(wishes.filter((w) => !w.bought && w.currency && w.currency !== currency).map((w) => w.currency))];
  const [rates, setRates] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(savings.rates ?? {}).map(([k, v]) => [k, amountText(v)])));
  const nums = { income: amountOf(income), expenses: amountOf(expenses), emergency: amountOf(emergency) };
  const rateNums = Object.fromEntries(foreign.map((c) => [c, amountOf(rates[c] ?? '')]));
  const valid = Object.values(nums).every((n) => n !== null && n >= 0 && n <= 1e12) && Object.values(rateNums).every((n) => n !== null && n >= 0);
  const fromFinance = (n: number) => (avg.months ? `Vacío = promedio de Finanzas: ${shopMoney(n, currency)}.` : 'Vacío = se calcula con Finanzas cuando apuntes movimientos.');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    const r2 = (n: number | null) => Math.round((n ?? 0) * 100) / 100;
    const keep = Object.fromEntries(Object.entries(savings.rates ?? {}).filter(([k]) => k !== currency && !foreign.includes(k)));
    for (const c of foreign) if ((rateNums[c] ?? 0) > 0) keep[c] = rateNums[c] as number;
    actions.patch({ currency, income: r2(nums.income), expenses: r2(nums.expenses), emergency: r2(nums.emergency), rates: keep });
    onDone();
  };

  return (
    <form className="stack" onSubmit={submit}>
      <CurrencySelect label="Moneda en la que cobras" value={currency} onChange={setCurrency} />
      <TextField label="Cuánto ganas al mes" inputMode="decimal" autoComplete="off" value={income} onChange={(e) => setIncome(e.target.value)} placeholder={avg.income ? amountText(avg.income) : '0'} hint={fromFinance(avg.income)} error={nums.income === null ? 'Usa un número.' : null} autoFocus />
      <TextField label="Cuánto gastas al mes" inputMode="decimal" autoComplete="off" value={expenses} onChange={(e) => setExpenses(e.target.value)} placeholder={avg.expense ? amountText(avg.expense) : '0'} hint={fromFinance(avg.expense)} error={nums.expenses === null ? 'Usa un número.' : null} />
      <TextField
        label="Lo que debe sobrar para emergencias"
        inputMode="decimal"
        autoComplete="off"
        value={emergency}
        onChange={(e) => setEmergency(e.target.value)}
        placeholder="0"
        hint="Cada mes se deja libre esta cantidad y no se usa para tus compras."
        error={nums.emergency === null ? 'Usa un número.' : null}
      />
      {foreign.length > 0 && (
        <fieldset className="stack-sm">
          <legend className="field__label">Tasas de cambio</legend>
          {foreign.map((c) => (
            <TextField
              key={c}
              label={`Cuántos ${c} son 1 ${currency}`}
              inputMode="decimal"
              autoComplete="off"
              value={rates[c] ?? ''}
              onChange={(e) => setRates({ ...rates, [c]: e.target.value })}
              hint="Usa la tasa del día; la puedes cambiar cuando quieras."
              error={rateNums[c] === null ? 'Usa un número.' : null}
            />
          ))}
        </fieldset>
      )}
      <div className="form-actions">
        <button type="submit" className="btn" disabled={!valid}>
          Guardar plan
        </button>
      </div>
    </form>
  );
}
