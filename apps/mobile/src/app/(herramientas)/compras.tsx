import {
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
  type SavingsPlan,
  type WishPlanItem,
  type WishPriority,
} from '@dyc/core';
import { radius, space } from '@dyc/tokens';
import * as Linking from 'expo-linking';
import { Camera, Check, ExternalLink, MapPin, PiggyBank, Plus, RotateCcw, ShoppingBag, SlidersHorizontal, Trash2 } from 'lucide-react-native';
import { Fragment, useMemo, useState } from 'react';
import { Image, ScrollView, StyleSheet, View } from 'react-native';
import { Sheet } from '../../components/Sheet';
import { Disclosure, FormActions, IconButton, Meter, Pill, RemoveButton, SearchBar, Stats, Suggestions, ToolScreen } from '../../components/tools';
import { Button, Card, Chip, EmptyState, ErrorState, Field, Loading, SectionHeader, Segmented, T } from '../../components/ui';
import { deleteFiles, pickImages, uploadFile, useFiles } from '../../lib/files';
import { newId, useLegacyData, useLegacyList, useLegacyObject, useModule, useModuleObject } from '../../lib/legacy';
import { useTheme } from '../../lib/theme';

const PRIORITY_OPTIONS = WISH_PRIORITIES.map((p) => ({ value: p, label: WISH_PRIORITY_LABEL[p] }));
/** "12,50" → 12.5; vacío → 0; inválido → null. */
const amountOf = (text: string): number | null => (text.trim() ? parseAmount(text) : 0);
const amountText = (n: number) => (n ? String(n).replace('.', ',') : '');
const urlOk = (u: string) => !u.trim() || /^https?:\/\/\S+$/i.test(u.trim());
const open = (url: string) => Linking.openURL(url).catch(() => undefined);

export default function Shopping() {
  const { colors } = useTheme();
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
  const [showBought, setShowBought] = useState(false);
  const [q, setQ] = useState('');
  const bought = wishes.filter((w) => w.bought);
  const shown = plan.items.filter((i) => matchesSearch(q, i.wish.name, i.wish.store, i.wish.address, i.wish.note));
  const cur = plan.currency;

  return (
    <ToolScreen
      title="Compras"
      eyebrow="Vida personal"
      refreshing={legacy.isRefetching}
      onRefresh={() => legacy.refetch()}
      right={<Button small label="Nuevo producto" icon={<Plus size={16} color={colors.onPrimary} />} onPress={() => setEditing('new')} disabled={!legacy.data} />}
    >
      {legacy.isPending ? (
        <Loading label="Cargando tus compras" />
      ) : legacy.isError ? (
        <ErrorState error={legacy.error} retry={() => legacy.refetch()} />
      ) : (
        <>
          <Stats
            items={[
              { value: String(plan.items.length), label: 'Por comprar' },
              { value: shopMoney(plan.totalRemaining, cur), label: 'Te falta' },
              { value: shopMoney(plan.monthly, cur), label: 'Al mes', color: plan.monthly > 0 ? colors.success : colors.danger },
            ]}
          />
          <PlanCard plan={plan} onAdjust={() => setPlanOpen(true)} />
          <SectionHeader title={`Lo que quieres comprar (${plan.items.length})`} />
          {plan.items.length > 0 && <SearchBar label="Buscar productos" value={q} onChange={setQ} placeholder="Buscar por nombre, tienda o nota…" count={shown.length} />}
          {plan.items.length === 0 ? (
            <EmptyState
              title={bought.length ? 'Ya compraste todo lo de tu lista' : 'Tu lista está vacía'}
              action={<Button small variant="secondary" label="Añadir producto" icon={<Plus size={16} color={colors.primary} />} onPress={() => setEditing('new')} />}
            >
              Añade lo que quieres comprar con su foto, precio y la tienda donde lo venden. Te diremos cuánto apartar y cuándo lo tendrás.
            </EmptyState>
          ) : (
            shown.map((item) => <WishCard key={item.wish.id} item={item} planCurrency={cur} onEdit={() => setEditing(item.wish)} onDeposit={() => setDeposit(item.wish)} />)
          )}
          {bought.length > 0 && (
            <Card>
              <Disclosure label="Comprados" count={String(bought.length)} open={showBought} onToggle={() => setShowBought(!showBought)} a11yLabel="Comprados" />
              {showBought && bought.map((w, i) => <BoughtRow key={w.id} wish={w} first={i === 0} />)}
            </Card>
          )}
        </>
      )}
      <Sheet open={editing !== null} onClose={() => setEditing(null)} title={editing === 'new' ? 'Nuevo producto' : 'Editar producto'}>
        {editing !== null && <WishForm wish={editing === 'new' ? null : editing} defaultCurrency={cur} onDone={() => setEditing(null)} />}
      </Sheet>
      <Sheet open={deposit !== null} onClose={() => setDeposit(null)} title={deposit ? `Ahorrar para «${deposit.name}»` : 'Ahorrar'}>
        {deposit && <DepositForm wish={deposit} onDone={() => setDeposit(null)} />}
      </Sheet>
      <Sheet open={planOpen} onClose={() => setPlanOpen(false)} title="Tu plan de ahorro">
        {planOpen && <PlanForm savings={savings} wishes={wishes} today={today} onDone={() => setPlanOpen(false)} />}
      </Sheet>
    </ToolScreen>
  );
}

function PlanCard({ plan, onAdjust }: { plan: SavingsPlan; onAdjust: () => void }) {
  const { colors } = useTheme();
  const cur = plan.currency;
  const from = (f: 'manual' | 'finanzas' | 'nada') => (f === 'finanzas' ? `promedio de Finanzas (${plan.financeMonths === 1 ? '1 mes' : `${plan.financeMonths} meses`})` : f === 'manual' ? 'lo que escribiste' : 'sin datos');
  const rows: Array<[string, string, string]> = [
    ['Ingresos al mes', shopMoney(plan.income, cur), from(plan.incomeFrom)],
    ['Gastos al mes', `−${shopMoney(plan.expenses, cur)}`, from(plan.expensesFrom)],
    ['Fondo de emergencia', `−${shopMoney(plan.emergency, cur)}`, 'siempre queda libre, no se usa para comprar'],
  ];
  return (
    <Card style={{ gap: space[2] }}>
      <View style={st.row}>
        <PiggyBank size={20} color={colors.primary} />
        <T v="heading" accessibilityRole="header" style={{ flex: 1, fontSize: 19, lineHeight: 24 }}>
          Tu plan de ahorro
        </T>
        <Button small variant="ghost" label="Ajustar" icon={<SlidersHorizontal size={16} color={colors.primary} />} onPress={onAdjust} />
      </View>
      {plan.income <= 0 && (
        <T v="small" tint="muted">
          Escribe cuánto ganas y gastas al mes (o apunta tus movimientos en Finanzas) y cuánto quieres dejar libre para emergencias.
        </T>
      )}
      {rows.map(([label, value, note]) => (
        <View key={label} style={[st.planRow, { borderBottomColor: colors.line }]}>
          <View style={st.row}>
            <T v="label" style={{ flex: 1 }}>
              {label}
            </T>
            <T v="label">{value}</T>
          </View>
          <T v="small" tint="muted">
            {note}
          </T>
        </View>
      ))}
      <View style={st.row}>
        <T v="heading" style={{ flex: 1, fontSize: 18 }}>
          Para tus compras
        </T>
        <T v="heading" style={{ fontSize: 18, color: plan.monthly > 0 ? colors.success : colors.danger }}>
          {shopMoney(plan.monthly, cur)} al mes
        </T>
      </View>
      {plan.monthly > 0 ? (
        <T v="small" tint="muted">
          Unos {shopMoney(plan.weekly, cur)} por semana. Se ahorra primero lo de prioridad alta.
        </T>
      ) : plan.income > 0 ? (
        <T v="small" tint="danger" accessibilityRole="alert">
          Con estos números no te sobra para ahorrar sin tocar la emergencia. Baja un gasto o el fondo, o espera a tener más ingresos.
        </T>
      ) : null}
      {plan.missingRates.length > 0 && (
        <T v="small" style={{ color: colors.warning }}>
          Escribe la tasa de {plan.missingRates.join(', ')} en «Ajustar» para incluir esos productos en el plan.
        </T>
      )}
    </Card>
  );
}

/** Foto del producto (guardada en la nube) o un dibujo de bolsa. */
function WishPhoto({ wish, height, width }: { wish: Pick<LegacyWish, 'photo' | 'name'>; height: number; width?: number }) {
  const { colors } = useTheme();
  const files = useFiles(wish.photo ? [wish.photo] : []);
  const src = wish.photo ? files.data?.images[wish.photo] : undefined;
  return (
    <View style={[st.photo, { height, width, backgroundColor: colors.surfaceSunken }]}>
      {src ? <Image source={{ uri: src }} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityLabel={`Foto de ${wish.name || 'el producto'}`} /> : <ShoppingBag size={Math.round(height * 0.3)} strokeWidth={1.4} color={colors.primary} />}
    </View>
  );
}

function WishCard({ item, planCurrency, onEdit, onDeposit }: { item: WishPlanItem; planCurrency: string; onEdit: () => void; onDeposit: () => void }) {
  const { colors } = useTheme();
  const actions = useModule('wishes');
  const w = item.wish;
  const map = wishMapUrl(w);
  const saved = Math.min(w.price, w.saved || 0);
  const etaColor = item.remaining <= 0 ? colors.success : item.months === null ? colors.warning : colors.ink;
  return (
    <Card style={[st.card, { borderLeftColor: colors.primary }]}>
      <WishPhoto wish={w} height={170} />
      <View style={st.row}>
        <View style={{ flex: 1, gap: 2 }}>
          <T v="heading" accessibilityRole="header" style={{ fontSize: 19, lineHeight: 24 }}>
            {w.name}
          </T>
          <View style={[st.row, { flexWrap: 'wrap' }]}>
            <T v="label" style={{ color: colors.primary, fontSize: 17 }}>
              {shopMoney(w.price, w.currency)}
            </T>
            {w.currency !== planCurrency && item.remainingInPlan !== null && item.remaining > 0 ? (
              <T v="small" tint="muted">
                faltan unos {shopMoney(item.remainingInPlan, planCurrency)}
              </T>
            ) : null}
            <Pill color={w.priority === 'alta' ? colors.primary : undefined}>{`Prioridad ${WISH_PRIORITY_LABEL[w.priority].toLowerCase()}`}</Pill>
          </View>
        </View>
        <IconButton label={`Editar ${w.name}`} onPress={onEdit} style={{ marginRight: -space[2] }}>
          <SlidersHorizontal size={18} color={colors.inkMuted} />
        </IconButton>
        <RemoveButton module="wishes" id={w.id} name={w.name} style={{ marginRight: -space[2] }} />
      </View>
      <Meter value={item.percent} label={`Ahorrado para ${w.name}: ${item.percent} %`} color={colors.primary} />
      <T v="small">
        Llevas {shopMoney(saved, w.currency)}
        {item.remaining > 0 ? ` · faltan ${shopMoney(item.remaining, w.currency)}` : ''} · {item.percent} %
      </T>
      <T v="label" style={{ color: etaColor }}>
        {wishEtaLabel(item)}
      </T>
      {w.store || w.address ? (
        <View style={st.row}>
          <MapPin size={16} color={colors.primary} />
          <T v="small" tint="muted" style={{ flex: 1 }}>
            {[w.store, w.address].filter(Boolean).join(' · ')}
          </T>
        </View>
      ) : null}
      {w.note ? (
        <T v="small" tint="muted">
          {w.note}
        </T>
      ) : null}
      <View style={[st.row, { flexWrap: 'wrap' }]}>
        <Button small variant="secondary" label="Ahorrar" accessibilityLabel={`Ahorrar para ${w.name}`} icon={<PiggyBank size={16} color={colors.primary} />} onPress={onDeposit} />
        <Button small variant="ghost" label="Lo compré" accessibilityLabel={`Lo compré: ${w.name}`} icon={<Check size={16} color={colors.primary} />} onPress={() => actions.update(w.id, { bought: true, saved: w.price })} />
        {map ? <Button small variant="ghost" label="Ver en el mapa" icon={<MapPin size={16} color={colors.primary} />} onPress={() => open(map)} /> : null}
        {w.link ? <Button small variant="ghost" label="Ver en la tienda" icon={<ExternalLink size={16} color={colors.primary} />} onPress={() => open(w.link)} /> : null}
      </View>
    </Card>
  );
}

function BoughtRow({ wish: w, first }: { wish: LegacyWish; first: boolean }) {
  const { colors } = useTheme();
  const actions = useModule('wishes');
  return (
    <Fragment>
      {!first && <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.line }} />}
      <View style={[st.row, { paddingVertical: space[2] }]}>
        <Check size={18} color={colors.success} />
        <View style={{ flex: 1 }}>
          <T v="label">{w.name}</T>
          <T v="small" tint="muted">
            {[shopMoney(w.price, w.currency), w.store].filter(Boolean).join(' · ')}
          </T>
        </View>
        <IconButton label={`Volver a la lista: ${w.name}`} onPress={() => actions.update(w.id, { bought: false })}>
          <RotateCcw size={18} color={colors.inkMuted} />
        </IconButton>
        <RemoveButton module="wishes" id={w.id} name={w.name} />
      </View>
    </Fragment>
  );
}

function CurrencyChips({ legend, value, onChange }: { legend: string; value: string; onChange: (c: string) => void }) {
  const list = SHOP_CURRENCIES.includes(value as (typeof SHOP_CURRENCIES)[number]) ? [...SHOP_CURRENCIES] : [value, ...SHOP_CURRENCIES];
  return (
    <View style={{ gap: space[2] }}>
      <T v="label">{legend}</T>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space[2] }} accessibilityLabel={legend}>
        {list.map((c) => (
          <Chip key={c} label={c} selected={c === value} onPress={() => onChange(c)} />
        ))}
      </ScrollView>
      <T v="small" tint="muted">
        {shopCurrencyLabel(value)}
      </T>
    </View>
  );
}

function WishForm({ wish, defaultCurrency, onDone }: { wish: LegacyWish | null; defaultCurrency: string; onDone: () => void }) {
  const { colors } = useTheme();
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
  const priceN = amountOf(price);
  const savedN = amountOf(saved);
  const valid = !!name.trim() && priceN !== null && priceN > 0 && priceN <= 1e12 && savedN !== null && savedN >= 0 && urlOk(mapUrl) && urlOk(link);

  const pick = async () => {
    setPhotoError(null);
    try {
      const [img] = await pickImages(1, 900);
      if (!img) return;
      setBusy(true);
      setPhoto(await uploadFile(img.data, 'vf'));
    } catch (e) {
      setPhotoError(e instanceof Error ? e.message : 'No se pudo subir la foto. Sin conexión, guárdalo y añádela después.');
    } finally {
      setBusy(false);
    }
  };

  const submit = () => {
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
    if (wish?.photo && wish.photo !== photo) void deleteFiles([wish.photo]);
    if (wish) actions.update(wish.id, fields);
    else actions.add({ id: newId(), ...fields, bought: false });
    onDone();
  };

  return (
    <ScrollView style={{ maxHeight: 640 }} contentContainerStyle={{ gap: space[4] }} keyboardShouldPersistTaps="handled">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[4] }}>
        <WishPhoto wish={{ photo, name }} height={84} width={112} />
        <View style={{ flex: 1, gap: space[2] }}>
          <T v="label">Foto del producto</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
            <Button small variant="secondary" label={busy ? 'Subiendo…' : photo ? 'Cambiar foto' : 'Subir foto'} icon={<Camera size={16} color={colors.primary} />} onPress={pick} disabled={busy} />
            {photo ? <Button small variant="ghost" label="Quitar" icon={<Trash2 size={16} color={colors.inkMuted} />} onPress={() => setPhoto('')} /> : null}
          </View>
          {photoError ? (
            <T v="small" tint="danger" accessibilityRole="alert">
              {photoError}
            </T>
          ) : null}
        </View>
      </View>
      <Field label="Qué quieres comprar" value={name} onChangeText={setName} maxLength={120} placeholder="Audífonos inalámbricos" autoFocus={!wish} />
      <Suggestions field="Qué quieres comprar" values={past.map((w) => w.name)} current={name} onPick={setName} />
      <Field label="Precio" value={price} onChangeText={setPrice} keyboardType="decimal-pad" placeholder="49,90" error={!price.trim() || (priceN !== null && priceN > 0) ? null : 'Usa un número mayor que 0, como 49,90.'} />
      <CurrencyChips legend="Moneda" value={currency} onChange={setCurrency} />
      <View style={{ gap: space[2] }}>
        <T v="label">Prioridad</T>
        <Segmented label="Prioridad" value={priority} options={PRIORITY_OPTIONS} onChange={setPriority} />
      </View>
      <Field label="Ya ahorrado (opcional)" value={saved} onChangeText={setSaved} keyboardType="decimal-pad" hint="Lo que ya tienes guardado para esto." error={savedN === null ? 'Usa un número, como 20.' : null} />
      <View style={[st.box, { borderColor: colors.line }]}>
        <T v="label">Dónde lo venden</T>
        <Field label="Tienda" value={store} onChangeText={setStore} maxLength={120} placeholder="Tienda Centro" />
        <Suggestions field="Tienda" values={past.map((w) => w.store)} current={store} onPick={setStore} />
        <Field label="Dirección" value={address} onChangeText={setAddress} maxLength={300} placeholder="Av. Bolívar, Maracay" />
        <Field
          label="Enlace del mapa (opcional)"
          value={mapUrl}
          onChangeText={setMapUrl}
          autoCapitalize="none"
          keyboardType="url"
          placeholder="https://maps.app.goo.gl/…"
          hint="En Google Maps toca Compartir y pega aquí el enlace. Si lo dejas vacío, se busca la dirección."
          error={urlOk(mapUrl) ? null : 'El enlace debe empezar por https://'}
        />
      </View>
      <Field label="Enlace del producto (opcional)" value={link} onChangeText={setLink} autoCapitalize="none" keyboardType="url" placeholder="https://…" error={urlOk(link) ? null : 'El enlace debe empezar por https://'} />
      <Field label="Nota (opcional)" value={note} onChangeText={setNote} maxLength={2000} multiline placeholder="Color, talla, modelo…" />
      <FormActions
        submitLabel={wish ? 'Guardar' : 'Añadir producto'}
        onSubmit={submit}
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
    </ScrollView>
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
  return (
    <View style={{ gap: space[4] }}>
      <T>
        Llevas {shopMoney(saved, wish.currency)} de {shopMoney(wish.price, wish.currency)}.
      </T>
      <Segmented
        label="Qué hacer"
        value={mode}
        options={[
          { value: 'sumar', label: 'Guardé dinero' },
          { value: 'restar', label: 'Lo saqué' },
        ]}
        onChange={setMode}
      />
      <Field label={`Cuánto (${shopCurrencyLabel(wish.currency)})`} value={value} onChangeText={setValue} keyboardType="decimal-pad" autoFocus hint={valid ? `Quedarás en ${shopMoney(next, wish.currency)}.` : 'Por ejemplo 15 o 12,50.'} />
      <Button
        label="Guardar"
        disabled={!valid}
        onPress={() => {
          actions.update(wish.id, { saved: next });
          onDone();
        }}
      />
    </View>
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
  const submit = () => {
    if (!valid) return;
    const r2 = (n: number | null) => Math.round((n ?? 0) * 100) / 100;
    const keep: Record<string, number> = Object.fromEntries(Object.entries(savings.rates ?? {}).filter(([k]) => k !== currency && !foreign.includes(k)));
    for (const c of foreign) if ((rateNums[c] ?? 0) > 0) keep[c] = rateNums[c] as number;
    actions.patch({ currency, income: r2(nums.income), expenses: r2(nums.expenses), emergency: r2(nums.emergency), rates: keep });
    onDone();
  };
  return (
    <ScrollView style={{ maxHeight: 640 }} contentContainerStyle={{ gap: space[4] }} keyboardShouldPersistTaps="handled">
      <CurrencyChips legend="Moneda en la que cobras" value={currency} onChange={setCurrency} />
      <Field label="Cuánto ganas al mes" value={income} onChangeText={setIncome} keyboardType="decimal-pad" placeholder={avg.income ? amountText(avg.income) : '0'} hint={fromFinance(avg.income)} error={nums.income === null ? 'Usa un número.' : null} />
      <Field label="Cuánto gastas al mes" value={expenses} onChangeText={setExpenses} keyboardType="decimal-pad" placeholder={avg.expense ? amountText(avg.expense) : '0'} hint={fromFinance(avg.expense)} error={nums.expenses === null ? 'Usa un número.' : null} />
      <Field label="Lo que debe sobrar para emergencias" value={emergency} onChangeText={setEmergency} keyboardType="decimal-pad" placeholder="0" hint="Cada mes se deja libre esta cantidad y no se usa para tus compras." error={nums.emergency === null ? 'Usa un número.' : null} />
      {foreign.map((c) => (
        <Field key={c} label={`Cuántos ${c} son 1 ${currency}`} value={rates[c] ?? ''} onChangeText={(t) => setRates({ ...rates, [c]: t })} keyboardType="decimal-pad" hint="Usa la tasa del día; la puedes cambiar cuando quieras." error={rateNums[c] === null ? 'Usa un número.' : null} />
      ))}
      <Button label="Guardar plan" onPress={submit} disabled={!valid} />
    </ScrollView>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  card: { borderLeftWidth: 4, gap: space[3], overflow: 'hidden' },
  photo: { borderRadius: radius.md, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  planRow: { paddingVertical: space[2], borderBottomWidth: StyleSheet.hairlineWidth, gap: 2 },
  box: { gap: space[3], padding: space[3], borderWidth: 1, borderRadius: radius.md },
});
