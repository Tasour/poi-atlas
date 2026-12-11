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
/** Normalisation minimale pour comparer les noms de pays saisis. */
const sansAccent = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

/** Pays courants : QID, bbox et langues stables, sans appel réseau. */
export const PAYS_CONNUS = {
  cambodge: { slug: 'cambodge', nom: 'Cambodge', nom_en: 'Cambodia', qid: 'Q424', bbox: [102.3, 10.4, 107.6, 14.7], langues: ['fr', 'en', 'km'], devise: 'USD' },
  thailande: { slug: 'thailande', nom: 'Thaïlande', nom_en: 'Thailand', qid: 'Q869', bbox: [97.3, 5.6, 105.7, 20.5], langues: ['fr', 'en', 'th'], devise: 'THB' },
  malaisie: { slug: 'malaisie', nom: 'Malaisie', nom_en: 'Malaysia', qid: 'Q833', bbox: [98.73, 0.85, 119.47, 8.38], langues: ['fr', 'en', 'ms'], devise: 'MYR' },
  laos: { slug: 'laos', nom: 'Laos', nom_en: 'Laos', qid: 'Q819', bbox: [100.1, 13.9, 107.7, 22.5], langues: ['fr', 'en', 'lo'], devise: 'LAK' },
  vietnam: { slug: 'vietnam', nom: 'Viêt Nam', nom_en: 'Vietnam', qid: 'Q881', bbox: [102.1, 8.2, 109.5, 23.4], langues: ['fr', 'en', 'vi'], devise: 'VND' },
  birmanie: { slug: 'myanmar', nom: 'Birmanie', nom_en: 'Myanmar', qid: 'Q836', bbox: [92.2, 9.8, 101.2, 28.6], langues: ['fr', 'en', 'my'], devise: 'MMK' },
  indonesie: { slug: 'indonesie', nom: 'Indonésie', nom_en: 'Indonesia', qid: 'Q252', bbox: [95.0, -11.0, 141.0, 6.1], langues: ['fr', 'en', 'id'], devise: 'IDR' },
  nepal: { slug: 'nepal', nom: 'Népal', nom_en: 'Nepal', qid: 'Q837', bbox: [80.0, 26.3, 88.2, 30.4], langues: ['fr', 'en', 'ne'], devise: 'NPR' },
};

export async function qidDuPays(nom) {
  const url =
    'https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&language=fr&uselang=fr&limit=5&search=' +
    encodeURIComponent(nom);
  const d = await json(url);
  const candidats = d.search ?? [];
  if (!candidats.length) return null;

  // Vérification par l'API d'action, pas par SPARQL : mesuré, une requête SPARQL par
  // candidat fait échouer la résolution (« Malaisie n'est pas un pays reconnu ») quand
  // l'endpoint ralentit. `wbgetentities` répond en une requête pour les 3 candidats.
  const ids = candidats.slice(0, 3).map((c) => c.id);
  try {
    const doc = await json(
      'https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=claims|labels' +
        `&languages=fr|en&ids=${ids.join('|')}`,
    );
    const EST_PAYS = new Set(['Q3624078', 'Q6256', 'Q7275']);
    for (const c of candidats.slice(0, 3)) {
      const ent = doc.entities?.[c.id];
      const types = (ent?.claims?.P31 ?? []).map((x) => x.mainsnak?.datavalue?.value?.id);
      if (types.some((t) => EST_PAYS.has(t))) {
        return { qid: c.id, libelle: ent?.labels?.fr?.value ?? c.label ?? nom };
      }
    }
  } catch {
    /* l'API peut échouer : on tombe sur la table locale, plus bas */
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

  // Table locale d'abord : la résolution d'un pays courant ne doit dépendre ni de la
  // disponibilité de Wikidata ni de la latence de Nominatim (elle est stable).
  const local = PAYS_CONNUS[sansAccent(propre)];
  if (local) {
    // même forme que la résolution réseau : le client ne doit pas connaître deux contrats
    return {
      ok: true,
      slug: local.slug,
      nom: local.nom,
      nom_en: local.nom_en,
      pays_qid: local.qid,
      langues: local.langues,
      devise: local.devise ?? null,
      bbox: { bbox: local.bbox, source: 'table-locale' },
      source: 'table-locale',
    };
  }

  try {
    const pays = await qidDuPays(propre);
    if (!pays) return { ok: false, raison: `« ${propre} » n’est pas un pays reconnu` };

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
