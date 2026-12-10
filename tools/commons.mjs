/**
 * tools/commons.mjs — la seule porte vers Wikimedia Commons. I/O.
 *
 * Un User-Agent identifiable, un cache disque, aucun téléchargement répété :
 * une image récupérée reste récupérée.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

const UA = 'poi-atlas/0.1 (+https://github.com/Tasour/poi-atlas; tassier.vincent@gmail.com)';

const empreinte = (texte) => createHash('sha1').update(texte).digest('hex').slice(0, 16);

/**
 * Télécharge une image de Commons, redimensionnée à la volée par Wikimedia.
 * @returns {Promise<Buffer>}
 */
export async function telecharger(fichierCommons, { largeur = 1600, cache } = {}) {
  const url =
    `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(fichierCommons)}` +
    `?width=${largeur}`;

  if (cache) {
    mkdirSync(cache, { recursive: true });
    const chemin = join(cache, `${empreinte(fichierCommons)}-${largeur}.img`);
    if (existsSync(chemin)) return readFileSync(chemin);
    const buf = await recuperer(url);
    writeFileSync(chemin, buf);
    return buf;
  }
  return recuperer(url);
}

async function recuperer(url) {
  let derniere;
  for (let tentative = 0; tentative < 3; tentative++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA } });
      if (r.status === 429 || r.status >= 500) {
        derniere = new Error(`HTTP ${r.status} — ${url}`);
        await new Promise((res) => setTimeout(res, 1000 * (tentative + 1)));
        continue;
      }
      if (!r.ok) throw new Error(`HTTP ${r.status} — ${url}`);
      return Buffer.from(await r.arrayBuffer());
    } catch (e) {
      derniere = e;
      await new Promise((res) => setTimeout(res, 500 * (tentative + 1)));
    }
  }
  throw derniere;
}
