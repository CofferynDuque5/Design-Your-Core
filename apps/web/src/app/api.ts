import { createClient } from '@dyc/api-client';
import { demoServer } from '../demo/server';
import { read, write } from '../lib/storage';

const TOKEN_KEY = 'dyc.token';
// Versión de prueba (VITE_DEMO): la API es falsa y vive en este navegador (src/demo/), y
// se empieza con la sesión de ejemplo abierta. En la app normal este código no se incluye.
const demo = import.meta.env.VITE_DEMO ? demoServer() : null;
let token: string | null = read(TOKEN_KEY);
if (demo) {
  token = demo.bootToken(token);
  write(TOKEN_KEY, token);
}
const listeners = new Set<() => void>();

export const tokenStore = {
  get: () => token,
  set(next: string | null) {
    token = next;
    write(TOKEN_KEY, next);
    listeners.forEach((l) => l());
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

// `keepalive`: un cambio pequeño termina de guardarse aunque se cierre la pestaña
// justo después (el navegador admite hasta 64 KB en total).
const KEEPALIVE_MAX = 30_000;
const webFetch: typeof fetch = (input, init) => fetch(input, init?.method !== 'GET' && typeof init?.body === 'string' && init.body.length < KEEPALIVE_MAX ? { ...init, keepalive: true } : init);

export const api = createClient({
  baseUrl: import.meta.env.VITE_API_URL ?? '',
  getToken: () => token,
  // Token caducado o revocado: se cierra la sesión y se vuelve al acceso.
  onUnauthorized: () => tokenStore.set(null),
  fetch: demo ? demo.fetch : webFetch,
});
