import { describe, expect, it } from 'vitest';
import { financeAverage, legacyItemSchemas, legacyObjectSchemas, savingsPlan, shopMoney, wishEtaLabel, wishMapUrl, type LegacyTransaction, type LegacyWish } from '../src/index.js';

const wish = (p: Partial<LegacyWish>): LegacyWish => ({ id: 'w', name: 'Algo', price: 100, currency: 'USD', photo: '', link: '', store: '', address: '', mapUrl: '', priority: 'media', saved: 0, bought: false, note: '', ...p });
const tx = (date: string, amount: number, type: 'income' | 'expense'): LegacyTransaction => ({ id: date + amount + type, date: date as LegacyTransaction['date'], amount, type, category: 'Otro', note: '' });

describe('Compras', () => {
  it('valida productos y el plan', () => {
    expect(legacyItemSchemas.wishes.parse({ id: 'w1', name: 'Bicicleta', price: 250, currency: 'usd' })).toMatchObject({ currency: 'USD', priority: 'media', saved: 0, bought: false, photo: '', mapUrl: '' });
    expect(() => legacyItemSchemas.wishes.parse({ id: 'w1', name: 'X', price: -1 })).toThrow();
    expect(() => legacyItemSchemas.wishes.parse({ id: 'w1', name: 'X', price: 1, mapUrl: 'javascript:alert(1)' })).toThrow();
    expect(legacyObjectSchemas.savings.parse({ rates: { VES: 40 } })).toMatchObject({ currency: 'USD', emergency: 0, rates: { VES: 40 } });
    expect(() => legacyObjectSchemas.savings.parse({ rates: { VES: 0 } })).toThrow();
  });

  it('promedia los últimos meses terminados de Finanzas', () => {
    const list = [tx('2026-09-03', 1000, 'income'), tx('2026-09-10', 600, 'expense'), tx('2026-10-03', 1200, 'income'), tx('2026-10-10', 800, 'expense'), tx('2026-12-02', 5000, 'income')];
    expect(financeAverage(list, '2026-12-11')).toEqual({ income: 1100, expense: 700, months: 2 });
    expect(financeAverage([tx('2026-12-02', 900, 'income')], '2026-12-11')).toEqual({ income: 900, expense: 0, months: 1 });
    expect(financeAverage([], '2026-12-11').months).toBe(0);
  });

  it('ahorra en orden de prioridad, deja libre la emergencia y convierte monedas', () => {
    const wishes = [wish({ id: 'a', price: 300, priority: 'baja' }), wish({ id: 'b', price: 200, saved: 50, priority: 'alta' }), wish({ id: 'c', price: 7300, currency: 'VES' }), wish({ id: 'd', price: 10, bought: true }), wish({ id: 'e', price: 5, currency: 'EUR' })];
    const plan = savingsPlan(wishes, { income: 1000, expenses: 700, emergency: 200, rates: { VES: 36.5 } }, [], '2026-12-11');
    expect(plan.monthly).toBe(100);
    expect(plan.items.map((i) => i.wish.id)).toEqual(['b', 'c', 'e', 'a']);
    expect(plan.items[0]).toMatchObject({ remaining: 150, months: 2, month: '2027-02', percent: 25 });
    expect(plan.items[1]).toMatchObject({ remainingInPlan: 200, months: 4 });
    expect(plan.items[2]).toMatchObject({ needsRate: true, months: null });
    expect(plan.items[3]).toMatchObject({ months: 7 });
    expect(plan.missingRates).toEqual(['EUR']);
    expect(wishEtaLabel(plan.items[0])).toBe('En 2 meses (febrero de 2027)');
    expect(wishEtaLabel(plan.items[2])).toBe('Falta la tasa de cambio');
  });

  it('sin dinero libre no promete fechas', () => {
    const plan = savingsPlan([wish({})], { income: 500, expenses: 450, emergency: 100 }, [], '2026-12-11');
    expect(plan.monthly).toBe(-50);
    expect(wishEtaLabel(plan.items[0])).toBe('Sin dinero libre para ahorrar');
    expect(savingsPlan([wish({})], {}, [tx('2026-11-01', 800, 'income'), tx('2026-11-05', 300, 'expense')], '2026-12-11')).toMatchObject({ incomeFrom: 'finanzas', income: 800, expenses: 300, monthly: 500 });
  });

  it('da formato al dinero y arma el enlace del mapa', () => {
    expect(shopMoney(1250, 'USD')).toBe('$1250');
    expect(shopMoney(3650.5, 'VES')).toBe('Bs 3650,50');
    expect(wishMapUrl({ mapUrl: '', store: 'Tienda Sol', address: 'Av. Bolívar, Maracay' })).toBe('https://www.google.com/maps/search/?api=1&query=Tienda%20Sol%2C%20Av.%20Bol%C3%ADvar%2C%20Maracay');
    expect(wishMapUrl({ mapUrl: 'https://maps.app.goo.gl/abc', store: '', address: '' })).toBe('https://maps.app.goo.gl/abc');
    expect(wishMapUrl({ mapUrl: '', store: 'Sola', address: '' })).toBe('');
  });
});
