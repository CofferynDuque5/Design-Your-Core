import { lookup } from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { isIP, type LookupFunction } from 'node:net';

/** Descarga una página pública (texto) para leer la duración de un curso. */
export type FetchPage = (url: string) => Promise<{ status: number; body: string }>;

const MAX_BYTES = 3 * 1024 * 1024;
const TIMEOUT_MS = 8000;

/** Expande una IPv6 (con «::» o con IPv4 al final) a sus 8 grupos de 16 bits. */
function ipv6Groups(ip: string): number[] | null {
  let v = ip.toLowerCase().replace(/%.*$/, '');
  const tail = /(\d+\.\d+\.\d+\.\d+)$/.exec(v);
  if (tail) {
    if (isIP(tail[1]) !== 4) return null;
    const [a, b, c, d] = tail[1].split('.').map(Number);
    v = v.slice(0, -tail[1].length) + ((a << 8) | b).toString(16) + ':' + ((c << 8) | d).toString(16);
  }
  const halves = v.split('::');
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(':') : [];
  const rest = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const fill = halves.length === 2 ? 8 - head.length - rest.length : 0;
  if (fill < 0) return null;
  const groups = [...head, ...Array(fill).fill('0'), ...rest].map((g) => parseInt(g, 16));
  return groups.length === 8 && groups.every((g) => g >= 0 && g <= 0xffff) ? groups : null;
}

const v4From = (hi: number, lo: number) => `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;

/**
 * true si la dirección es de internet (no la red local, ni el propio servidor).
 * Las IPv6 se expanden antes de mirarlas: así «::ffff:7f00:1», «::127.0.0.1» o
 * «64:ff9b::7f00:1» (formas de escribir 127.0.0.1) también se bloquean.
 */
export function isPublicAddress(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b, c] = ip.split('.').map(Number);
    return !(
      a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0 && (c === 0 || c === 2)) ||
      (a === 198 && (b === 18 || b === 19)) ||
      (a === 198 && b === 51 && c === 100) ||
      (a === 203 && b === 0 && c === 113)
    );
  }
  if (isIP(ip) === 6) {
    const g = ipv6Groups(ip);
    if (!g) return false;
    const zeros = (n: number) => g.slice(0, n).every((x) => x === 0);
    // ::, ::1 y las IPv4 escritas como IPv6 (::a.b.c.d y ::ffff:a.b.c.d).
    if (zeros(6) || (zeros(5) && g[5] === 0xffff)) return isPublicAddress(v4From(g[6], g[7])); // :: y ::1 dan 0.0.0.x: bloqueadas
    // NAT64 (64:ff9b::/96 y 64:ff9b:1::/48): llevan una IPv4 dentro.
    if (g[0] === 0x64 && g[1] === 0xff9b) return g[2] === 1 ? false : isPublicAddress(v4From(g[6], g[7]));
    // 6to4 (2002::/16): la IPv4 va en los grupos 2 y 3.
    if (g[0] === 0x2002) return isPublicAddress(v4From(g[1], g[2]));
    return !(
      (g[0] & 0xfe00) === 0xfc00 || // fc00::/7 red privada
      (g[0] & 0xffc0) === 0xfe80 || // fe80::/10 enlace local
      (g[0] & 0xff00) === 0xff00 || // ff00::/8 multicast
      (g[0] === 0x2001 && g[1] === 0x0db8) || // documentación
      (g[0] === 0x0100 && g[1] === 0 && g[2] === 0 && g[3] === 0) // 100::/64 descarte
    );
  }
  return false;
}

// Se revisa la IP ya resuelta, justo al conectar: así no se cuela una IP interna
// aunque el nombre cambie entre una consulta y otra.
const safeLookup: LookupFunction = (host, options, cb) => {
  lookup(host, { ...options, all: true }, (err, addresses) => {
    if (err) return cb(err, '', 0);
    const list = (addresses as unknown as Array<{ address: string; family: number }>) ?? [];
    const bad = list.find((a) => !isPublicAddress(a.address));
    if (!list.length || bad) return cb(Object.assign(new Error('Dirección no permitida'), { code: 'EBLOCKED' }), '', 0);
    if ((options as { all?: boolean }).all) return (cb as unknown as (e: null, a: typeof list) => void)(null, list);
    cb(null, list[0].address, list[0].family);
  });
};

function getOnce(url: URL): Promise<{ status: number; body: string; location?: string }> {
  return new Promise((resolve, reject) => {
    if (isIP(url.hostname.replace(/^\[|\]$/g, '')) && !isPublicAddress(url.hostname.replace(/^\[|\]$/g, ''))) return reject(new Error('Dirección no permitida'));
    const mod = url.protocol === 'https:' ? https : http;
    const req = mod.get(
      url,
      {
        lookup: safeLookup,
        timeout: TIMEOUT_MS,
        headers: {
          'user-agent': 'Mozilla/5.0 (compatible; DesignYourCore/1.0; +https://designyourcorepanel.nvcorx.com)',
          accept: 'text/html,application/json;q=0.9,*/*;q=0.5',
          'accept-language': 'es,en;q=0.8',
          // La página de YouTube pide aceptar cookies en Europa; esto la salta.
          cookie: 'CONSENT=YES+1; SOCS=CAI',
        },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          return resolve({ status, body: '', location: res.headers.location });
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on('data', (c: Buffer) => {
          size += c.length;
          if (size > MAX_BYTES) {
            res.destroy();
            return resolve({ status, body: Buffer.concat(chunks).toString('utf8') });
          }
          chunks.push(c);
        });
        res.on('end', () => resolve({ status, body: Buffer.concat(chunks).toString('utf8') }));
        res.on('error', reject);
      },
    );
    req.on('timeout', () => req.destroy(new Error('Tiempo agotado')));
    req.on('error', reject);
  });
}

/** GET con hasta 3 redirecciones, solo http(s) y solo a direcciones públicas. */
export const fetchPublicPage: FetchPage = async (url) => {
  let u = new URL(url);
  for (let hop = 0; hop < 4; hop++) {
    if (!/^https?:$/.test(u.protocol)) throw new Error('Solo http y https');
    const r = await getOnce(u);
    if (!r.location) return r;
    u = new URL(r.location, u);
  }
  throw new Error('Demasiadas redirecciones');
};
