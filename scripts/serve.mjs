#!/usr/bin/env node
/**
 * scripts/serve.mjs — serveur statique minimal, pour le développement et les tests.
 *
 * Sert la racine du dépôt : /app/index.html, /data/..., /kml/...
 * MIME explicites (dont AVIF), pas de cache, pas de listing, pas de traversée de chemin.
 */
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join, extname, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const RACINE = join(fileURLToPath(import.meta.url), '..', '..');

export const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.avif': 'image/avif',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.kmz': 'application/vnd.google-earth.kmz',
  '.txt': 'text/plain; charset=utf-8',
};

/** Résout une URL vers un fichier, en refusant toute sortie de la racine. */
export async function resoudre(urlPath) {
  const propre = decodeURIComponent(urlPath.split('?')[0]);
  const relatif = normalize(propre).replace(/^(\.\.[/\\])+/, '').replace(/^[/\\]+/, '');
  const candidats = [join(RACINE, relatif)];
  if (!extname(relatif)) candidats.push(join(RACINE, relatif + '.html'));
  if (relatif === '' || relatif.endsWith('/')) candidats.push(join(RACINE, relatif, 'index.html'));
  if (!candidats.every((c) => c === RACINE || c.startsWith(RACINE + sep))) return null;

  for (const c of candidats) {
    try {
      const st = await stat(c);
      if (st.isFile()) return { chemin: c, taille: st.size };
    } catch {
      /* on essaie le candidat suivant */
    }
  }
  return null;
}

export function servir({ port = 4173, host = '127.0.0.1', journal = () => {} } = {}) {
  const serveur = createServer(async (req, res) => {
    const trouve = await resoudre(req.url ?? '/');
    if (!trouve) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('404 — ' + (req.url ?? ''));
      journal(`404 ${req.url}`);
      return;
    }
    try {
      const corps = await readFile(trouve.chemin);
      res.writeHead(200, {
        'content-type': MIME[extname(trouve.chemin)] ?? 'application/octet-stream',
        'content-length': corps.length,
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      });
      res.end(corps);
      journal(`200 ${req.url}`);
    } catch (e) {
      res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('500 — ' + e.message);
    }
  });

  return new Promise((resolve) => {
    serveur.listen(port, host, () => {
      const { port: p } = serveur.address();
      resolve({
        url: `http://${host}:${p}`,
        port: p,
        fermer: () => new Promise((r) => serveur.close(r)),
      });
    });
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 4173);
  const { url } = await servir({ port, journal: (m) => console.log(m) });
  console.log(`poi-atlas — ${url}/app/`);
  console.log(`catalogue : ${url}/app/index.html`);
}
