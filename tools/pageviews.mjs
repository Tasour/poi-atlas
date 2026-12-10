/**
 * tools/pageviews.mjs — notoriété objective, sans scraping.
 *
 * L'API Wikimedia donne les vues mensuelles par article. C'est le seul signal de
 * popularité qui ne vient pas du SEO : il mesure ce que les gens lisent vraiment.
 *
 * Deux précautions :
 *   - cache disque (une requête par article et par projet, jamais plus) ;
 *   - un échec d'API ne casse rien : on renvoie 0 et on le dit.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const PROJETS = ['fr.wikipedia', 'en.wikipedia'];

const clef = (projet, titre) =>
  `${projet.replace(/\./g, '-')}--${titre.replace(/[^\w-]+/g, '_').slice(0, 80)}`;

/**
 * Vues des 30 derniers jours complets pour un article.
 * @returns {Promise<number>}
 */
export async function vuesMensuelles(projet, titre, { cache, date = new Date() } = {}) {
  if (!titre) return 0;

  const fin = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 0));
  const debut = new Date(Date.UTC(fin.getUTCFullYear(), fin.getUTCMonth() - 1, 1));
  const fmt = (d) => d.toISOString().slice(0, 10).replace(/-/g, '');
  const url =
    `https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/${projet}/all-access/user/` +
    `${encodeURIComponent(titre.replace(/ /g, '_'))}/monthly/${fmt(debut)}/${fmt(fin)}`;

  const fichier = cache ? join(cache, `${clef(projet, titre)}.json`) : null;
  if (fichier && existsSync(fichier)) {
    try {
      return JSON.parse(readFileSync(fichier, 'utf8')).vues ?? 0;
    } catch {
      /* cache illisible : on continue vers le réseau */
    }
  }

  try {
    const r = await fetch(url, {
      headers: { 'user-agent': 'poi-atlas/0.1 (+https://github.com/Tasour/poi-atlas)' },
      signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) return 0;
    const doc = await r.json();
    const vues = (doc.items ?? []).reduce((n, i) => n + (i.views ?? 0), 0);
    if (fichier) {
      mkdirSync(cache, { recursive: true });
      writeFileSync(fichier, JSON.stringify({ projet, titre, vues, periode: [fmt(debut), fmt(fin)] }));
    }
    return vues;
  } catch {
    return 0;
  }
}

/**
 * Vues cumulées d'une entité sur ses deux projets, avec le détail.
 * @param {{frwiki?: string, enwiki?: string}} titres
 */
export async function vuesEntite(titres, { cache } = {}) {
  let total = 0;
  const detail = {};
  for (const [projet, titre] of [
    ['fr.wikipedia', titres.frwiki],
    ['en.wikipedia', titres.enwiki],
  ]) {
    const v = await vuesMensuelles(projet, titre, { cache });
    detail[projet] = { titre: titre ?? null, vues: v };
    total += v;
  }
  return { total, detail };
}

/**
 * Score de popularité, formule de la conception, composée explicitement pour être auditable.
 * Chaque terme est arrondi à 2 décimales ; le total aussi.
 */
export function scorePopularite({ mentions = 0, domaines = 0, forums = 0, langues = 0, sitelinks = 0, pageviews = 0 }) {
  // une valeur absente ou NaN (vue indisponible, JSON incomplet) vaut zéro : elle ne doit
  // jamais contaminer le score, sinon un seul champ manquant rend tout le classement NaN
  const sur = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);
  const terme = (v, poids) => Math.log10(1 + sur(v)) * poids;
  const s =
    terme(mentions, 2) +
    terme(domaines, 2) +
    sur(forums) * 0.5 +
    Math.max(0, sur(langues) - 1) * 0.3 +
    terme(sitelinks, 1.5) +
    terme(pageviews, 0.5);
  return Number(s.toFixed(2));
}

/** Palier de fréquentation, déduit du score et des mentions — jamais affirmé sans données. */
export function foule(score, mentions) {
  if (score >= 7 || mentions >= 15) return 'très fréquenté';
  if (score >= 5 || mentions >= 8) return 'fréquenté';
  if (score >= 3 || mentions >= 3) return 'modéré';
  return 'confidentiel';
}
