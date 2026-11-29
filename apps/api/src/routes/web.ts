import express, { type Router } from 'express';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * CSP de la app web. Solo se ejecuta JavaScript propio, el script en línea del tema
 * (por su huella sha256) y el reproductor de YouTube de Cursos. Así, si alguna vez se
 * colara HTML ajeno en la página, no podría ejecutar código ni leer la sesión.
 * Estilos, imágenes y conexiones quedan libres: no aportan riesgo de ejecución y
 * restringirlos podría romper fotos, adjuntos o la API en otro dominio.
 */
export function webCsp(indexHtml: string): string {
  const hashes = [...indexHtml.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(
    (m) => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`,
  );
  return [
    `script-src 'self' ${hashes.join(' ')} https://www.youtube.com https://s.ytimg.com`.replace(/\s+/g, ' '),
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'self'",
  ].join('; ');
}

// App web en el mismo dominio que la API (paquete de cPanel): la carpeta public/ trae
// la web compilada. Los archivos se sirven tal cual y cualquier otra ruta que pida HTML
// (/entrar, /progreso…) devuelve index.html para que la resuelva el router de la web.
// Va después de /api y /reset, así que nunca los tapa.
const NO_CACHE = /(^|[\\/])(index\.html|sw\.js|manifest\.webmanifest)$/;
const HASHED = /[\\/]assets[\\/]/;

export function webRoutes(root: string): Router {
  const r = express.Router();
  // La CSP por defecto de helmet bloquearía el script en línea del tema: se usa una
  // propia que lo permite por su huella. frame-ancestors evita el clickjacking.
  const index = join(root, 'index.html');
  const csp = existsSync(index) ? webCsp(readFileSync(index, 'utf8')) : "frame-ancestors 'self'";
  r.use((_req, res, next) => {
    res.setHeader('Content-Security-Policy', csp);
    next();
  });
  r.use(
    express.static(root, {
      setHeaders(res, path) {
        res.setHeader('Cache-Control', NO_CACHE.test(path) ? 'no-cache' : HASHED.test(path) ? 'public, max-age=31536000, immutable' : 'public, max-age=3600');
      },
    }),
  );
  r.get('*', (req, res, next) => {
    // Un archivo que no está (por ejemplo, un trozo de código de una versión anterior) da 404:
    // devolver index.html haría fallar el import() con un error de tipo MIME.
    if (!req.accepts('html') || /\.[a-z0-9]+$/i.test(req.path)) return next();
    res.set('Cache-Control', 'no-cache');
    res.sendFile(join(root, 'index.html'));
  });
  return r;
}
