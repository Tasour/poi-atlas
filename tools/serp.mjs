/**
 * tools/serp.mjs — découverte d'URLs par SearXNG local.
 *
 * Pourquoi SearXNG et pas une API commerciale : aucune clé, plusieurs moteurs en
 * contrepoint, et le débit est le nôtre. Les instances publiques sont inutilisables
 * (JSON fermé ou corps non-JSON) : l'instance doit tourner en local, voir `deploy/`.
 *
 * Trois garde-fous :
 *   - un **budget de requêtes** par campagne (le long tail vient des liens, pas des requêtes) ;
 *   - un **délai** entre deux requêtes ;
 *   - un **filtre** : les domaines de réservation ne contiennent jamais de listes de lieux.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { canonicaliser } from './crawler.mjs';

export const SEARXNG_URL = process.env.SEARXNG_URL ?? 'http://127.0.0.1:8888';

/** Domaines qui ne produisent jamais de POI : on ne gaspille pas le budget dessus. */
export const SANS_INTERET = [
  'booking.com',
  'agoda.com',
  'expedia.',
  'hotels.com',
  'airbnb.',
  'kayak.',
  'trivago.',
  'hostelworld.',
  'viator.com',
  'getyourguide.',
];

/** Signaux de pertinence dans le titre ou l'extrait. */
const VOYAGE = /\b(voyage|road ?trip|itin[ée]raire|itinera|que faire|à voir|a voir|guide|visit|things to do|travel|temple|angkor|trek|randonn[ée]e|forum)\b/i;

const empreinte = (s) => createHash('sha1').update(s).digest('hex').slice(0, 16);
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

/** Requêtes par destination : variantes FR, EN et locales. */
export function requetesPour(nom, { langues = ['fr', 'en'] } = {}) {
  const base = [];
  if (langues.includes('fr')) {
    base.push(
      `voyage ${nom} que faire`,
      `${nom} roadtrip itinéraire`,
      `${nom} à voir incontournables`,
      `${nom} forum voyage conseils`,
    );
  }
  if (langues.includes('en')) {
    base.push(
      `${nom} itinerary things to do`,
      `${nom} road trip guide`,
      `${nom} best places to visit`,
      `${nom} travel forum reddit`,
    );
  }
  return base;
}

/**
 * Une requête SearXNG, avec cache disque et délai.
 * @returns {Promise<{resultats: Array, depuisCache: boolean, erreur?: string}>}
 */
export async function chercher(requete, { url = SEARXNG_URL, cache = null, delaiMs = 1000 } = {}) {
  const fichier = cache ? join(cache, `serp-${empreinte(requete)}.json`) : null;
  if (fichier && existsSync(fichier)) {
    const doc = JSON.parse(readFileSync(fichier, 'utf8'));
    return { resultats: doc.resultats, depuisCache: true };
  }

  if (delaiMs) await attendre(delaiMs);

  const cible = `${url}/search?q=${encodeURIComponent(requete)}&format=json&language=fr-FR`;
  try {
    const r = await fetch(cible, {
      headers: { 'user-agent': 'poi-atlas/0.1 (+https://github.com/Tasour/poi-atlas)' },
      signal: AbortSignal.timeout(20000),
    });
    if (!r.ok) return { resultats: [], depuisCache: false, erreur: `HTTP ${r.status}` };
    const type = r.headers.get('content-type') ?? '';
    if (!type.includes('json')) {
      return { resultats: [], depuisCache: false, erreur: 'réponse non-JSON : instance publique non utilisable' };
    }
    const doc = await r.json();
    const resultats = (doc.results ?? []).map((x) => ({
      url: x.url,
      titre: x.title ?? '',
      extrait: x.content ?? '',
      moteur: x.engine ?? null,
    }));
    if (fichier) {
      mkdirSync(cache, { recursive: true });
      writeFileSync(fichier, JSON.stringify({ requete, resultats }));
    }
    return { resultats, depuisCache: false };
  } catch (e) {
    return { resultats: [], depuisCache: false, erreur: e.message };
  }
}

/** Un résultat mérite-t-il d'entrer dans le corpus ? */
export function retenir(resultat) {
  const hote = (() => {
    try {
      return new URL(resultat.url).hostname.replace(/^www\./, '');
    } catch {
      return '';
    }
  })();
  if (!hote) return false;
  if (SANS_INTERET.some((d) => hote.includes(d))) return false;
  const texte = `${resultat.titre} ${resultat.extrait}`;
  return VOYAGE.test(texte);
}

/**
 * Graines issues d'un lot de requêtes.
 * @returns {Promise<{urls: string[], stats: object}>}
 */
export async function grainesDepuisSerp({
  requetes,
  url = SEARXNG_URL,
  cache = null,
  delaiMs = 1000,
  parRequete = 20,
  journal = null,
}) {
  const urls = new Map();
  const stats = { requetes: 0, resultats: 0, retenus: 0, erreurs: [], moteurs: {} };

  for (const q of requetes) {
    stats.requetes++;
    const { resultats, erreur, depuisCache } = await chercher(q, { url, cache, delaiMs });
    if (erreur) {
      stats.erreurs.push({ requete: q, erreur });
      journal?.log('warn', `recherche « ${q} » : ${erreur}`);
      continue;
    }
    stats.resultats += resultats.length;

    let pris = 0;
    for (const r of resultats) {
      if (pris >= parRequete) break;
      if (!retenir(r)) continue;
      const canon = canonicaliser(r.url);
      if (!canon || urls.has(canon)) continue;
      urls.set(canon, { ...r, requete: q });
      stats.retenus++;
      pris++;
      if (r.moteur) stats.moteurs[r.moteur] = (stats.moteurs[r.moteur] ?? 0) + 1;
    }
    journal?.log('info', `recherche « ${q} » : ${resultats.length} résultats${depuisCache ? ' (cache)' : ''}, ${pris} retenus`);
  }

  return { urls: [...urls.keys()], stats };
}

/** L'instance répond-elle ? Utilisé pour désactiver proprement l'option dans l'app. */
export async function disponible(url = SEARXNG_URL) {
  try {
    const r = await fetch(`${url}/healthz`, { signal: AbortSignal.timeout(1500) });
    if (r.ok) return true;
  } catch {
    /* on tente la recherche */
  }
  try {
    const r = await fetch(`${url}/search?q=test&format=json`, { signal: AbortSignal.timeout(4000) });
    return r.ok && (r.headers.get('content-type') ?? '').includes('json');
  } catch {
    return false;
  }
}
