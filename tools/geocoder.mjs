/**
 * tools/geocoder.mjs — géocodage Nominatim, avec cache et politesse stricte.
 *
 * Une requête par seconde maximum, un User-Agent identifiable, une seule tentative par
 * adresse : Nominatim est un service bénévole, pas une API commerciale.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

export const NOMINATIM = process.env.NOMINATIM_URL ?? 'https://nominatim.openstreetmap.org';
export const UA = 'poi-atlas/0.1 (+https://github.com/Tasour/poi-atlas)';

const sha = (s) => createHash('sha1').update(s).digest('hex').slice(0, 16);
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

let dernierAppel = 0;

/**
 * Géocode un nom de lieu. Le pays est ajouté à la requête : sans lui, « Bayon » peut
 * désigner un village en France.
 * @returns {Promise<{coord: [number, number], libelle: string, type: string}|null>}
 */
export async function geocoder(nom, { pays = 'Cambodge', cache = null, delaiMs = 1000 } = {}) {
  const requete = `${nom}, ${pays}`;
  const fichier = cache ? join(cache, `geo-${sha(requete)}.json`) : null;

  if (fichier && existsSync(fichier)) {
    const doc = JSON.parse(readFileSync(fichier, 'utf8'));
    return doc.coord ? doc : null;
  }

  // politesse : jamais plus d'une requête par seconde, même en rafale
  const depuis = Date.now() - dernierAppel;
  if (depuis < delaiMs) await attendre(delaiMs - depuis);
  dernierAppel = Date.now();

  try {
    const url = `${NOMINATIM}/search?q=${encodeURIComponent(requete)}&format=json&limit=1&countrycodes=kh`;
    const r = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(20000) });
    if (!r.ok) return null;
    const doc = await r.json();
    const premier = Array.isArray(doc) ? doc[0] : null;
    const resultat = premier
      ? {
          coord: [Number(premier.lon), Number(premier.lat)],
          libelle: premier.display_name?.slice(0, 120) ?? requete,
          type: premier.type ?? null,
        }
      : { coord: null };

    if (fichier) {
      mkdirSync(cache, { recursive: true });
      writeFileSync(fichier, JSON.stringify(resultat));
    }
    return resultat.coord ? resultat : null;
  } catch {
    return null;
  }
}

/** Géocode une liste, en série, avec un compteur de progression. */
export async function geocoderLot(noms, { cache = null, delaiMs = 1100, surProgres = null } = {}) {
  const trouves = new Map();
  let i = 0;
  for (const nom of noms) {
    i++;
    const r = await geocoder(nom, { cache, delaiMs });
    if (r) trouves.set(nom, r);
    surProgres?.(i, noms.length, r ? nom : null);
  }
  return trouves;
}
