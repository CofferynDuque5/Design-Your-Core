import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { fakeMailer, db, testConfig } from './helpers.js';

// Paquete de cPanel: la API sirve también la app web desde public/.
function withWeb() {
  const root = mkdtempSync(join(tmpdir(), 'dyc-web-'));
  mkdirSync(join(root, 'assets'));
  writeFileSync(join(root, 'index.html'), '<!doctype html><title>Design Your Core</title><script>/*tema*/</script>');
  writeFileSync(join(root, 'assets', 'index-abc123.js'), 'console.log(1)');
  writeFileSync(join(root, 'sw.js'), 'self.addEventListener("fetch",()=>{})');
  return request(createApp({ db, config: testConfig(), mailer: fakeMailer(), webRoot: root }));
}

describe('web en el mismo dominio', () => {
  it('sirve la web y devuelve index.html en las rutas de la app', async () => {
    const api = withWeb();
    for (const path of ['/', '/entrar', '/habitos/nuevo']) {
      const res = await api.get(path).set('Accept', 'text/html').expect(200);
      expect(res.text).toContain('<title>Design Your Core</title>');
      expect(res.headers['cache-control']).toBe('no-cache');
      // Solo scripts propios, el del tema por su huella y YouTube; nadie la carga dentro de otra página.
      const hash = createHash('sha256').update('/*tema*/').digest('base64');
      expect(res.headers['content-security-policy']).toBe(
        `script-src 'self' 'sha256-${hash}' https://www.youtube.com https://s.ytimg.com; object-src 'none'; base-uri 'self'; frame-ancestors 'self'`,
      );
      expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
      // Sin esto YouTube no deja ver los videos de los cursos (error 153).
      expect(res.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    }
  });

  it('cachea para siempre los archivos con huella y nunca el service worker', async () => {
    const api = withWeb();
    expect((await api.get('/assets/index-abc123.js').expect(200)).headers['cache-control']).toBe('public, max-age=31536000, immutable');
    expect((await api.get('/sw.js').expect(200)).headers['cache-control']).toBe('no-cache');
  });

  it('comprime las respuestas grandes', async () => {
    const big = await request(createApp({ db, config: testConfig(), mailer: fakeMailer(), webRoot: (() => {
      const root = mkdtempSync(join(tmpdir(), 'dyc-web-'));
      writeFileSync(join(root, 'index.html'), '<!doctype html>' + 'x'.repeat(5000));
      return root;
    })() })).get('/').set('Accept', 'text/html').set('Accept-Encoding', 'gzip');
    expect(big.headers['content-encoding']).toBe('gzip');
  });

  it('no tapa la API ni la página para elegir contraseña', async () => {
    const api = withWeb();
    expect((await api.get('/api/health').expect(200)).body).toEqual({ ok: true, service: 'core-cloud' });
    const missing = await api.get('/api/no-existe').set('Accept', 'text/html').expect(404);
    expect(missing.body).toEqual({ error: 'Recurso no encontrado' });
    const reset = await api.get('/reset?token=x').set('Accept', 'text/html');
    expect(reset.text).not.toContain('<title>Design Your Core</title>');
  });

  it('un archivo que no existe y no es HTML da 404', async () => {
    await withWeb().get('/logo-que-no-existe.png').set('Accept', 'image/png').expect(404);
  });

  it('un trozo de código que ya no existe da 404, no la página de la app', async () => {
    // import() pide los módulos con Accept: */*; antes recibía index.html y fallaba por el tipo MIME.
    const res = await withWeb().get('/assets/Agenda-version-vieja.js').set('Accept', '*/*');
    expect(res.status).toBe(404);
    expect(res.text).not.toContain('<title>Design Your Core</title>');
  });

  it('sin carpeta web, la raíz no responde con la app', async () => {
    const res = await request(createApp({ db, config: testConfig(), mailer: fakeMailer() })).get('/entrar').set('Accept', 'text/html');
    expect(res.status).toBe(404);
  });
});

describe('cuerpos de petición inválidos', () => {
  it('JSON roto da 400 y uno de más de 8 MB da 413, no un error del servidor', async () => {
    const api = request(createApp({ db, config: testConfig(), mailer: fakeMailer() }));
    const broken = await api.post('/api/auth/login').set('Content-Type', 'application/json').send('{"email":');
    expect(broken.status).toBe(400);
    const huge = await api.post('/api/auth/login').set('Content-Type', 'application/json').send(`{"a":"${'a'.repeat(9 * 1024 * 1024)}"}`);
    expect(huge.status).toBe(413);
  });
});
