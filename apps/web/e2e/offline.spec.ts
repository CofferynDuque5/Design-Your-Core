import { expect, test } from '@playwright/test';
import { onboard, readLegacy, register } from './helpers';

// Sin internet: la app se abre con lo guardado (service worker + copia en
// IndexedDB) y los cambios hechos sin conexión se envían al volver, aunque se
// haya recargado la página entre medias.

test('compras sin conexión: abre con lo guardado, guarda en cola y envía al volver internet', async ({ page, context }) => {
  await register(page, 'sin-conexion');
  await onboard(page);

  // Plan y un producto con conexión.
  await page.goto('/compras');
  await page.getByRole('button', { name: 'Ajustar' }).click();
  const plan = page.getByRole('dialog', { name: 'Tu plan de ahorro' });
  await plan.getByLabel('Cuánto ganas al mes').fill('1000');
  await plan.getByLabel('Cuánto gastas al mes').fill('700');
  await plan.getByLabel('Lo que debe sobrar para emergencias').fill('100');
  await plan.getByRole('button', { name: 'Guardar plan' }).click();
  await expect(page.getByText('$200 al mes')).toBeVisible();
  await page.getByRole('button', { name: 'Nuevo producto' }).click();
  const form = page.getByRole('dialog', { name: 'Nuevo producto' });
  await form.getByLabel('Qué quieres comprar').fill('Bicicleta');
  await form.getByLabel('Precio').fill('400');
  await form.getByLabel('Tienda').fill('Ciclo Aragua');
  await form.getByLabel('Dirección').fill('Calle Páez 12, Maracay');
  await form.getByRole('button', { name: 'Añadir producto' }).click();
  const card = page.getByRole('article', { name: 'Bicicleta' });
  await expect(card.getByText(/En 2 meses/)).toBeVisible();
  await expect.poll(async () => ((await readLegacy(page)).wishes as unknown[] | undefined)?.length ?? 0).toBe(1);

  // El service worker ya controla la página y la copia está guardada.
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect(page.getByRole('article', { name: 'Bicicleta' })).toBeVisible();
  await page.waitForTimeout(2000);

  // Sin conexión: recarga y todo sigue ahí, también otras secciones.
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('article', { name: 'Bicicleta' })).toBeVisible();
  await expect(page.getByText(/Estás sin conexión/)).toBeVisible();
  await page.goto('/finanzas');
  await expect(page.getByRole('heading', { level: 1, name: 'Finanzas' })).toBeVisible();
  await page.goto('/compras');

  // Un cambio sin conexión: se ve al momento y queda en cola.
  await page.getByRole('article', { name: 'Bicicleta' }).getByRole('button', { name: /Ahorrar/ }).click();
  const dep = page.getByRole('dialog', { name: 'Ahorrar para «Bicicleta»' });
  await dep.getByLabel(/Cuánto/).fill('150');
  await dep.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('article', { name: 'Bicicleta' }).getByText(/Llevas \$150/)).toBeVisible();
  await expect(page.getByText(/1 cambio se enviará/)).toBeVisible();

  // Se cierra (recarga) sin conexión: el cambio sigue en cola.
  await page.waitForTimeout(2500);
  await page.reload();
  await expect(page.getByRole('article', { name: 'Bicicleta' }).getByText(/Llevas \$150/)).toBeVisible();

  // Vuelve internet: se envía solo.
  await context.setOffline(false);
  await expect.poll(async () => ((await readLegacy(page)).wishes as Array<{ saved: number }> | undefined)?.[0]?.saved, { timeout: 20_000 }).toBe(150);
  await expect(page.getByText(/Estás sin conexión/)).toHaveCount(0);
});
