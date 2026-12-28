import { expect, test, type Page } from '@playwright/test';
import { onboard, readLegacy, register, seedLegacy } from './helpers';

// El avance de un curso no se pierde aunque la pestaña se cierre a mitad del
// video. YouTube se sustituye por un reproductor de mentira que avanza solo.

const FAKE_YOUTUBE = `
  window.YT = { Player: function (el, o) {
    var at = null, from = o.playerVars.start || 0;
    window.__start = from;
    var p = {
      getCurrentTime: function () { return at === null ? 0 : from + (Date.now() - at) / 1000; },
      getDuration: function () { return 2400; },
      getVideoData: function () { return { video_id: o.videoId }; },
      getPlaylist: function () { return null; },
      getPlaylistIndex: function () { return -1; },
      destroy: function () {}
    };
    window.__play = function () { at = Date.now(); o.events.onStateChange({ data: 1 }); };
    return p;
  } };
  window.onYouTubeIframeAPIReady && window.onYouTubeIframeAPIReady();
`;
const youtube = (page: Page) => page.context().route('https://www.youtube.com/iframe_api', (r) => r.fulfill({ contentType: 'text/javascript', body: FAKE_YOUTUBE }));

type Saved = { position?: number; status?: string };
const saved = async (page: Page) => ((await readLegacy(page)).courses as Saved[])[0];

async function start(page: Page, tag: string) {
  await youtube(page);
  await register(page, tag);
  await onboard(page);
  await seedLegacy(page, { courses: [{ id: 'yt1', topic: 'Inglés', title: 'Inglés básico', url: 'https://www.youtube.com/watch?v=abcdefghijk', status: 'curso', notes: '', position: 600, duration: 2400, progress: 25 }] });
  await page.goto('/cursos');
}
const watch = async (page: Page) => {
  await page.getByRole('button', { name: 'Continuar «Inglés básico» aquí' }).click();
  await page.waitForFunction(() => '__play' in window);
};
const play = (page: Page) => page.evaluate(() => (window as unknown as { __play: () => void }).__play());

test('el botón guarda, y abrir sin reproducir no borra el avance', async ({ page }) => {
  await start(page, 'avance-boton');
  await watch(page);
  expect(await page.evaluate(() => (window as unknown as { __start: number }).__start)).toBe(597);
  // Se abre y se cierra sin darle a reproducir: sigue en 10:00.
  await page.getByRole('dialog').getByRole('button', { name: 'Cerrar' }).click();
  await page.waitForTimeout(500);
  expect((await saved(page)).position).toBe(600);

  await watch(page);
  await play(page);
  await page.waitForTimeout(4500);
  await page.getByRole('dialog').getByRole('button', { name: 'Guardar progreso' }).click();
  await expect(page.getByRole('dialog').getByText(/Progreso guardado a las/)).toBeVisible();
  await expect.poll(async () => (await saved(page)).position).toBeGreaterThan(600);
});

test('cerrar la pestaña a mitad del video guarda el minuto, también sin internet', async ({ page, context }) => {
  await start(page, 'avance-cierre');
  await watch(page);
  await play(page);
  await page.waitForTimeout(6000);
  // Cierre de golpe, sin pausar.
  const second = await context.newPage();
  await page.close();
  await second.goto('/cursos');
  await expect.poll(async () => (await saved(second)).position).toBeGreaterThan(601);
  const first = (await saved(second)).position!;

  // Ahora sin internet: se queda en este navegador y se envía al volver a entrar.
  await second.evaluate(async () => void (await navigator.serviceWorker.ready));
  await watch(second);
  await play(second);
  await context.setOffline(true);
  await second.waitForTimeout(6000);
  const third = await context.newPage();
  await second.close();
  await context.setOffline(false);
  await third.goto('/cursos');
  await expect.poll(async () => (await saved(third)).position).toBeGreaterThan(first + 2);
});
