import { legacyList, legacyObject, type LegacyData, type LegacySavings, type LegacyTransaction, type LegacyWish, type WishPriority } from './legacy.js';

/**
 * Compras: productos que se quieren comprar y un plan para ahorrar para ellos
 * con lo que sobra cada mes (ingresos − gastos − fondo de emergencia). Igual en
 * la web y en el teléfono.
 */

/** Monedas que se ofrecen en los formularios (se acepta cualquier código de 3 letras). */
export const SHOP_CURRENCIES = ['USD', 'VES', 'EUR', 'COP', 'MXN', 'PEN', 'CLP', 'ARS', 'CRC', 'BOB', 'DOP'] as const;

const SHOP_CURRENCY_INFO: Record<string, { label: string; symbol: string; decimals: number }> = {
  USD: { label: 'Dólares (USD)', symbol: '$', decimals: 2 },
  VES: { label: 'Bolívares (Bs)', symbol: 'Bs', decimals: 2 },
  EUR: { label: 'Euros (EUR)', symbol: '€', decimals: 2 },
  COP: { label: 'Pesos colombianos (COP)', symbol: 'COP', decimals: 0 },
  MXN: { label: 'Pesos mexicanos (MXN)', symbol: 'MXN', decimals: 2 },
  PEN: { label: 'Soles (PEN)', symbol: 'S/', decimals: 2 },
  CLP: { label: 'Pesos chilenos (CLP)', symbol: 'CLP', decimals: 0 },
  ARS: { label: 'Pesos argentinos (ARS)', symbol: 'ARS', decimals: 0 },
  CRC: { label: 'Colones (CRC)', symbol: '₡', decimals: 0 },
  BOB: { label: 'Bolivianos (BOB)', symbol: 'BOB', decimals: 2 },
  DOP: { label: 'Pesos dominicanos (DOP)', symbol: 'RD$', decimals: 2 },
};

export const shopCurrencyLabel = (code: string) => SHOP_CURRENCY_INFO[code]?.label ?? code;

/** «$1.250», «Bs 3.650,50», «€ 99,90», «COP 450.000». */
export function shopMoney(amount: number, currency: string): string {
  const info = SHOP_CURRENCY_INFO[currency] ?? { symbol: currency, decimals: 2 };
  const n = Math.abs(Number.isFinite(amount) ? amount : 0);
  const cents = info.decimals > 0 && Math.round(n * 100) % 100 !== 0;
  const text = new Intl.NumberFormat('es', { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 }).format(info.decimals ? n : Math.round(n));
  const sign = amount < 0 ? '-' : '';
  return info.symbol === '$' ? `${sign}$${text}` : `${sign}${info.symbol} ${text}`;
}

/** Enlace para abrir la tienda en un mapa: el que se pegó o una búsqueda de la dirección. */
export function wishMapUrl(w: Pick<LegacyWish, 'mapUrl' | 'store' | 'address'>): string {
  if (w.mapUrl && /^https?:\/\//i.test(w.mapUrl)) return w.mapUrl;
  const query = [w.store, w.address].map((x) => (x ?? '').trim()).filter(Boolean).join(', ');
  return w.address?.trim() ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}` : '';
}

/** "10.4806,-66.9036" a partir de una posición del GPS. */
export const coordsText = (lat: number, lng: number) => `${lat.toFixed(5)},${lng.toFixed(5)}`;

const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : 0);
const round2 = (n: number) => Math.round(n * 100) / 100;

export interface FinanceAverage {
  income: number;
  expense: number;
  /** Meses usados para el promedio (0 si no hay movimientos). */
  months: number;
}

/**
 * Promedio mensual de Finanzas: los últimos 3 meses terminados que tienen
 * movimientos; si aún no hay ninguno, el mes en curso.
 */
export function financeAverage(list: LegacyTransaction[], today: string): FinanceAverage {
  const current = today.slice(0, 7);
  const byMonth = new Map<string, { income: number; expense: number }>();
  for (const t of list) {
    if (typeof t.date !== 'string' || t.date.length < 7) continue;
    const m = t.date.slice(0, 7);
    const row = byMonth.get(m) ?? { income: 0, expense: 0 };
    if (t.type === 'income') row.income += Math.abs(num(t.amount));
    else row.expense += Math.abs(num(t.amount));
    byMonth.set(m, row);
  }
  const past = [...byMonth.keys()].filter((m) => m < current).sort().reverse().slice(0, 3);
  const use = past.length ? past : byMonth.has(current) ? [current] : [];
  if (!use.length) return { income: 0, expense: 0, months: 0 };
  const sum = use.reduce((a, m) => ({ income: a.income + byMonth.get(m)!.income, expense: a.expense + byMonth.get(m)!.expense }), { income: 0, expense: 0 });
  return { income: round2(sum.income / use.length), expense: round2(sum.expense / use.length), months: use.length };
}

export interface WishPlanItem {
  wish: LegacyWish;
  /** Lo que falta, en la moneda del producto. */
  remaining: number;
  /** Lo que falta, en la moneda del plan (null si falta la tasa). */
  remainingInPlan: number | null;
  /** 0–100. */
  percent: number;
  /** Meses hasta tenerlo, ahorrando en orden de prioridad (null si no se puede calcular). */
  months: number | null;
  /** "AAAA-MM" en que se llega, o null. */
  month: string | null;
  /** Falta la tasa de cambio de su moneda. */
  needsRate: boolean;
}

export interface SavingsPlan {
  currency: string;
  income: number;
  expenses: number;
  emergency: number;
  /** De dónde salen ingresos y gastos. */
  incomeFrom: 'manual' | 'finanzas' | 'nada';
  expensesFrom: 'manual' | 'finanzas' | 'nada';
  /** Meses de Finanzas usados para el promedio. */
  financeMonths: number;
  /** Lo que se puede apartar cada mes para comprar (puede ser ≤ 0). */
  monthly: number;
  /** Lo mismo por semana (mes de 4,33 semanas). */
  weekly: number;
  /** Total que falta de todo lo pendiente, en la moneda del plan (sin los que no tienen tasa). */
  totalRemaining: number;
  items: WishPlanItem[];
  /** Monedas de productos pendientes sin tasa. */
  missingRates: string[];
}

const PRIORITY_ORDER: Record<WishPriority, number> = { alta: 0, media: 1, baja: 2 };

/** Pendientes en el orden en que se ahorra: prioridad y luego el orden de la lista. */
export function wishesInPlanOrder(wishes: LegacyWish[]): LegacyWish[] {
  return wishes
    .map((w, i) => ({ w, i }))
    .filter(({ w }) => !w.bought)
    .sort((a, b) => (PRIORITY_ORDER[a.w.priority] ?? 1) - (PRIORITY_ORDER[b.w.priority] ?? 1) || a.i - b.i)
    .map(({ w }) => w);
}

/** Convierte una cantidad de `from` a la moneda del plan, o null si falta la tasa. */
export function toPlanCurrency(amount: number, from: string, savings: Pick<LegacySavings, 'currency' | 'rates'>): number | null {
  if (!from || from === savings.currency) return amount;
  const rate = num(savings.rates?.[from]);
  return rate > 0 ? amount / rate : null;
}

/** Suma `n` meses a "AAAA-MM". */
export function addMonthsKey(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number);
  const total = y * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
}

/** Plan de ahorro de Compras. `today` es "AAAA-MM-DD". */
export function savingsPlan(wishes: LegacyWish[], savingsIn: Partial<LegacySavings>, transactions: LegacyTransaction[], today: string): SavingsPlan {
  const savings: LegacySavings = { currency: 'USD', income: 0, expenses: 0, emergency: 0, rates: {}, ...savingsIn };
  const avg = financeAverage(transactions, today);
  const income = num(savings.income) > 0 ? num(savings.income) : avg.income;
  const expenses = num(savings.expenses) > 0 ? num(savings.expenses) : avg.expense;
  const emergency = num(savings.emergency);
  const monthly = round2(income - expenses - emergency);
  const items: WishPlanItem[] = [];
  const missing = new Set<string>();
  let cumulative = 0;
  for (const wish of wishesInPlanOrder(wishes)) {
    const price = num(wish.price);
    const saved = Math.min(price, num(wish.saved));
    const remaining = round2(Math.max(0, price - saved));
    const inPlan = toPlanCurrency(remaining, wish.currency, savings);
    const needsRate = inPlan === null;
    if (needsRate) missing.add(wish.currency);
    let months: number | null = null;
    if (inPlan !== null) {
      cumulative += inPlan;
      months = remaining <= 0 ? 0 : monthly > 0 ? Math.ceil(round2(cumulative) / monthly - 1e-9) : null;
    }
    items.push({
      wish,
      remaining,
      remainingInPlan: inPlan === null ? null : round2(inPlan),
      percent: price > 0 ? Math.max(0, Math.min(100, Math.round((saved / price) * 100))) : 0,
      months,
      month: months === null ? null : addMonthsKey(today.slice(0, 7), months),
      needsRate,
    });
  }
  return {
    currency: savings.currency,
    income: round2(income),
    expenses: round2(expenses),
    emergency: round2(emergency),
    incomeFrom: num(savings.income) > 0 ? 'manual' : avg.months ? 'finanzas' : 'nada',
    expensesFrom: num(savings.expenses) > 0 ? 'manual' : avg.months ? 'finanzas' : 'nada',
    financeMonths: avg.months,
    monthly,
    weekly: round2(monthly / 4.33),
    totalRemaining: round2(cumulative),
    items,
    missingRates: [...missing],
  };
}

/** Plan a partir del documento entero. */
export function savingsPlanOf(data: LegacyData | null | undefined, today: string): SavingsPlan {
  return savingsPlan(legacyList(data, 'wishes'), legacyObject(data, 'savings'), legacyList(data, 'transactions'), today);
}

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** "2027-03" → "marzo de 2027". */
export function planMonthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return `${MONTHS[(m - 1 + 12) % 12]} de ${y}`;
}

/** «Ya tienes el dinero», «En 1 mes (enero de 2027)», «En 5 meses (…)». */
export function wishEtaLabel(item: Pick<WishPlanItem, 'months' | 'month' | 'remaining' | 'needsRate'>): string {
  if (item.remaining <= 0) return 'Ya tienes el dinero';
  if (item.needsRate) return 'Falta la tasa de cambio';
  if (item.months === null || !item.month) return 'Sin dinero libre para ahorrar';
  if (item.months <= 1) return `En 1 mes (${planMonthLabel(item.month)})`;
  return `En ${item.months} meses (${planMonthLabel(item.month)})`;
}

