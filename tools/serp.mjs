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
/**
 * Les requêtes d'une campagne.
 *
 * Mesure qui a motivé la rotation : la 2ᵉ campagne thaïlandaise a posé **8 requêtes** et
 * ramené **101 domaines déjà visités, 0 nouveau**. Des requêtes identiques donnent des
 * résultats identiques — le registre des sources évitera alors ces domaines, et la campagne
 * ne trouvera plus rien du tout.
 *
 * On fait donc tourner trois leviers :
 *   1. des **modèles** de requête différents (durée, saison, « hors des sentiers battus ») ;
 *   2. des **langues** non encore utilisées (la langue locale apporte des lieux absents du
 *      corpus francophone) ;
 *   3. l'**exclusion** des requêtes déjà posées dans les campagnes précédentes.
 *
 * @param {string} nom
 * @param {{langues?: string[], graine?: number, dejaPosees?: string[]}} [options]
 *   `graine` est le nombre de campagnes déjà faites : à chaque tour, on décale les modèles.
 * @returns {string[]}
 */
export function requetesPour(nom, { langues = ['fr', 'en'], graine = 0, dejaPosees = [], taille = 10 } = {}) {
  const modeles = {
    fr: [
      (n) => `voyage ${n} que faire`,
      (n) => `${n} roadtrip itinéraire`,
      (n) => `${n} à voir incontournables`,
      (n) => `${n} forum voyage conseils`,
      (n) => `que visiter ${n} en 10 jours`,
      (n) => `${n} hors des sentiers battus`,
      (n) => `meilleure période visiter ${n}`,
      (n) => `${n} temples cascades nature`,
      (n) => `${n} blog voyage retour d'expérience`,
    ],
    en: [
      (n) => `${n} itinerary things to do`,
      (n) => `${n} road trip guide`,
      (n) => `${n} best places to visit`,
      (n) => `${n} travel forum reddit`,
      (n) => `${n} off the beaten path`,
      (n) => `${n} hidden gems locals`,
      (n) => `${n} two week itinerary`,
      (n) => `${n} national parks waterfalls`,
      (n) => `${n} trip report blog`,
    ],
    th: [(n) => `${n} ที่เที่ยว`, (n) => `${n} เที่ยวไหนดี`],
    km: [(n) => `${n} កន្លែងទេសចរណ៍`],
    ms: [(n) => `${n} tempat menarik`, (n) => `${n} perjalanan`],
    vi: [(n) => `${n} điểm du lịch`],
    lo: [(n) => `${n} ສະຖານທີ່ທ່ອງທ່ຽວ`],
  };

  // Le pool de modèles est fini : après deux ou trois campagnes, toutes les requêtes ont
  // déjà été posées et la rotation ramenait les **mêmes** domaines — le registre des sources
  // les écartait alors tous et l'expansion ne trouvait plus rien (mesuré : Laos, 157 racines
  // connues, 0 nouveau). On ouvre donc une seconde dimension : chaque modèle reçoit un
  // qualificatif qui tourne d'une campagne à l'autre.
  const qualificatifs = {
    fr: ['', 'en 2026', 'petit budget', 'en famille', 'sans touristes', 'en train et en bus', 'hors saison', 'villages et campagnes', 'gastronomie et artisanat', 'randonnée et nature'],
    en: ['', 'in 2026', 'on a budget', 'with kids', 'away from crowds', 'by bus and train', 'off season', 'villages and countryside', 'food and crafts', 'hiking and nature'],
    th: ['', 'ปี 2569', 'งบประหยัด', 'ธรรมชาติ'],
    km: ['', 'ឆ្នាំ ២០២៦', 'ធម្មជាតិ'],
    ms: ['', '2026', 'bajet rendah', 'alam semula jadi'],
    vi: ['', 'năm 2026', 'tiết kiệm', 'thiên nhiên'],
    lo: ['', 'ປີ 2026', 'ທໍາມະຊາດ'],
  };
  const qualif = (langue, i) => {
    const liste = qualificatifs[langue] ?? [''];
    return liste[i % liste.length];
  };

  const posees = new Set(dejaPosees);
  const toutes = [];

  // les langues locales d'abord : ce sont elles qui apportent du neuf
  const ordre = [...langues].sort((a, b) => (a === 'fr' || a === 'en' ? 1 : -1) - (b === 'fr' || b === 'en' ? 1 : -1));
  for (const langue of ordre) {
    const liste = modeles[langue];
    if (!liste?.length) continue;
    // le décalage dépend du numéro de campagne : deux campagnes ne commencent pas pareil
    for (let i = 0; i < liste.length; i++) {
      const base = liste[(i + graine) % liste.length](nom);
      // `graine` choisit le modèle, `Math.floor(graine / liste.length)` le qualificatif :
      // deux campagnes successives changent donc **le modèle et l'angle**
      const q = qualif(langue, Math.floor(graine / liste.length));
      toutes.push(q ? `${base} ${q}` : base);
    }
  }

  const pool = [...new Set(toutes)];
  const neuves = pool.filter((r) => !posees.has(r));

  // On ne pose pas 20 requêtes à chaque fois : on prend une fenêtre. Les requêtes jamais
  // posées passent d'abord ; s'il n'y en a plus assez, on complète en tournant sur le pool
  // (les domaines déjà vus seront de toute façon écartés par le registre des sources).
  const fenetre = Math.max(4, Math.min(taille, pool.length));
  if (neuves.length >= fenetre) return neuves.slice(0, fenetre);
  const complement = pool.filter((r) => !neuves.includes(r)).slice(0, fenetre - neuves.length);
  return [...neuves, ...complement];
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
  // `requetes` est un compteur ; `posees` liste les requêtes réellement envoyées, ce que la
  // campagne suivante doit éviter de reposer
  const stats = { requetes: 0, posees: [], resultats: 0, retenus: 0, erreurs: [], moteurs: {} };

  for (const q of requetes) {
    stats.requetes++;
    stats.posees.push(q);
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
