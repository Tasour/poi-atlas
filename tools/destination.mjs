/**
 * tools/destination.mjs — « Malaisie » → une fiche projet complète.
 *
 * Le formulaire ne demande plus qu'un nom. Tout le reste est **déduit**, jamais inventé :
 *
 *   QID       Wikidata `wbsearchentities` filtré sur P31 = pays souverain (Q3624078)
 *   bbox      Nominatim `boundingbox` de la relation pays (exacte, pas estimée)
 *   slug      code ISO 3166-1 alpha-2 (P297), en minuscules
 *   langues   langue officielle (P37) + langues des sitelinks les plus fournis
 *
 * Deux sources, deux politiques d'usage respectées : User-Agent identifiable, une requête
 * Nominatim à la fois (leur politique l'exige), cache disque par nom recherché.
 * Si la résolution échoue, on rend `ok: false` avec la raison — le formulaire complet reste
 * accessible, une déduction ratée ne doit pas bloquer la création.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const UA = 'poi-atlas/1.0 (https://github.com/Tasour/poi-atlas)';
const ATTENTE_NOMINATIM = 1100; // leur politique : au plus 1 requête/seconde

const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

async function json(url, options = {}) {
  const r = await fetch(url, {
    ...options,
    headers: { 'user-agent': UA, accept: 'application/json', ...(options.headers ?? {}) },
    signal: AbortSignal.timeout(20000),
  });
  if (!r.ok) throw new Error(`${url} → HTTP ${r.status}`);
  return r.json();
}

/** Cherche l'entité Wikidata d'un pays par son nom. */
export async function qidDuPays(nom) {
  const url =
    'https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&language=fr&uselang=fr&limit=5&search=' +
    encodeURIComponent(nom);
  const d = await json(url);
  const candidats = d.search ?? [];
  if (!candidats.length) return null;

  // on garde le premier candidat qui est bien un pays (P31 = pays souverain ou État)
  for (const c of candidats.slice(0, 3)) {
    const sparql = `SELECT ?type WHERE { wd:${c.id} wdt:P31 ?type . VALUES ?type { wd:Q3624078 wd:Q6256 wd:Q7275 } } LIMIT 1`;
    const res = await json(
      `https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(sparql)}`,
      { headers: { accept: 'application/sparql-results+json' } },
    );
    if (res.results?.bindings?.length) return { qid: c.id, libelle: c.label ?? nom };
  }
  return null;
}

/** Détails d'une entité : code ISO, langue officielle, langues des sitelinks. */
export async function detailsPays(qid) {
  const url = `https://www.wikidata.org/wiki/Special:EntityData/${qid}.json`;
  const d = await json(url);
  const e = d.entities?.[qid];
  if (!e) return null;

  const premiere = (prop) => e.claims?.[prop]?.[0]?.mainsnak?.datavalue?.value;

  const iso = premiere('P297') ?? premiere('P298') ?? null;

  const languesOfficielles = (e.claims?.P37 ?? [])
    .map((c) => c.mainsnak?.datavalue?.value?.id)
    .filter(Boolean);

  // les langues des sitelinks : celles où le pays est effectivement documenté
  const languesSitelinks = Object.keys(e.sitelinks ?? {})
    .map((k) => k.replace('wiki', '').replace('wikivoyage', '').replace('wikinews', ''))
    .filter((l) => /^[a-z]{2,3}$/.test(l));

  return {
    iso,
    languesOfficielles,
    languesSitelinks,
    libelle: e.labels?.fr?.value ?? null,
    libelleEn: e.labels?.en?.value ?? null,
  };
}

/** Codes de langue Wikidata (Q…) → codes Wikimedia. Table courte, étendue au besoin. */
const LANGUE_WIKI = {
  Q150: 'fr',
  Q1860: 'en',
  Q9217: 'th',
  Q13214: 'km',
  Q9192: 'ms',
  Q9237: 'ms', // malais (langue officielle de la Malaisie, vérifié sur Q833)
  Q9240: 'id',
  Q9176: 'lo',
  Q9091: 'vi',
  Q9610: 'my',
  Q13324: 'ja',
  Q7850: 'zh',
  Q1498: 'es',
  Q652: 'it',
  Q188: 'de',
  Q9288: 'he',
  Q7737: 'ru',
  Q8748: 'ar',
};

/** Bbox réelle via Nominatim, avec cache disque et respect du débit. */
export async function bboxDuPays(nom, { cache } = {}) {
  const fichier = cache ? join(cache, `nominatim-${nom.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`) : null;
  if (fichier && existsSync(fichier)) {
    const d = JSON.parse(readFileSync(fichier, 'utf8'));
    return { bbox: d.bbox, nomOfficiel: d.nomOfficiel, source: 'cache' };
  }

  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&country=${encodeURIComponent(nom)}`;
  await attendre(ATTENTE_NOMINATIM);
  const d = await json(url);
  const premier = Array.isArray(d) ? d[0] : null;
  if (!premier?.boundingbox) return null;

  // Nominatim rend [sud, nord, ouest, est] en chaînes ; notre schéma attend [ouest, sud, est, nord]
  const [sud, nord, ouest, est] = premier.boundingbox.map(Number);
  const bbox = [ouest, sud, est, nord];

  if (fichier) {
    mkdirSync(cache, { recursive: true });
    writeFileSync(fichier, JSON.stringify({ bbox, nomOfficiel: premier.display_name, source: 'nominatim' }, null, 1));
  }
  return { bbox, nomOfficiel: premier.display_name, source: 'nominatim' };
}

/**
 * Résout une destination complète à partir d'un seul nom.
 * @param {string} nom
 * @param {{cache?: string}} [options]
 */
export async function resoudreDestination(nom, options = {}) {
  const propre = String(nom ?? '').trim();
  if (propre.length < 2) return { ok: false, raison: 'nom trop court' };

  try {
    const pays = await qidDuPays(propre);
    if (!pays) return { ok: false, raison: `« ${propre} » n’est pas un pays reconnu par Wikidata` };

    const details = await detailsPays(pays.qid);
    const bbox = await bboxDuPays(details?.libelle ?? propre, options);
    if (!bbox) return { ok: false, raison: 'frontières introuvables (Nominatim)' };

    const officielles = (details?.languesOfficielles ?? [])
      .map((q) => LANGUE_WIKI[q])
      .filter(Boolean);
    const sitelinks = (details?.languesSitelinks ?? []).slice(0, 40);
    // la langue locale d'abord : c'est la seule qu'on risque de perdre en tronquant, et c'est
    // celle qui apporte des lieux que le français et l'anglais ne citent pas
    const langues = [...new Set([...officielles, 'fr', 'en', ...sitelinks])].slice(0, 8);

    // le slug est un nom de dossier qu'on relit : le nom du pays vaut mieux que « my »
    const slug = (details?.libelle ?? propre)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40);

    return {
      ok: true,
      slug,
      nom: details?.libelle ?? propre,
      nom_en: details?.libelleEn ?? null,
      pays_qid: pays.qid,
      bbox,
      langues,
      iso: details?.iso ?? null,
      source: { wikidata: pays.qid, bbox: bbox.source, langues: 'P37 + sitelinks' },
    };
  } catch (e) {
    return { ok: false, raison: String(e.message ?? e) };
  }
}
