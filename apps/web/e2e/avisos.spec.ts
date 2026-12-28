import { expect, test } from '@playwright/test';
import { onboard, register, seedLegacy } from './helpers';

// Avisos en la computadora: con la pestaña detrás de otra o minimizada sale la
// notificación del sistema; con el panel a la vista, la alarma dentro del panel.
test('avisa antes, al empezar y al terminar un curso del horario', async ({ page, context }, info) => {
  test.skip(info.project.name === 'movil', 'Es de la computadora');
  await context.grantPermissions(['notifications']);
  await register(page, 'avisos');
  await onboard(page);
  await seedLegacy(page, {
    courses: [{ id: 'ud1', topic: 'Inglés', title: 'Gramática', url: 'https://www.udemy.com/course/gramatica/', status: 'curso', notes: '' }],
    classes: [{ id: 'k1', day: 1, start: '18:00', end: '19:00', title: 'Gramática', room: 'Udemy', color: '#4F7CFF', subject: '', course: 'ud1' }],
  });
  // Lunes 4 de enero de 2027, 17:49:40 en la zona de las pruebas.
  await page.clock.install({ time: new Date('2027-01-04T17:49:40-06:00') });
  await page.goto('/horario');
  const prompt = page.getByRole('region', { name: 'Avisos en este dispositivo' });
  await prompt.getByRole('button', { name: 'Activar avisos' }).click();
  await expect(prompt.getByText('Avisos activados aquí.')).toBeVisible();
  const shown = () => page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => n.title));
  const see = (v: 'hidden' | 'visible') => page.evaluate((s) => Object.defineProperty(document, 'visibilityState', { value: s, configurable: true }), v);

  await see('hidden');
  await page.clock.runFor(40_000);
  await expect.poll(shown).toContain('Curso en 10 min: Gramática');
  await page.clock.runFor(10 * 60_000);
  await expect.poll(shown).toContain('Empieza ahora: Gramática');

  await see('visible');
  await page.clock.runFor(60 * 60_000);
  const ring = page.getByRole('alertdialog', { name: 'Terminó tu hora de Gramática' });
  await ring.getByRole('link', { name: 'Guardar progreso' }).click();
  await expect(page.getByRole('dialog', { name: '¿Hasta dónde llegaste?' })).toBeVisible();
});
