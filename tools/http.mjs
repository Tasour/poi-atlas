/**
 * tools/http.mjs — la seule couche réseau du projet.
 *
 * Rien d'autre n'appelle `fetch`. Ici on trouve, et nulle part ailleurs :
 *   - un User-Agent identifiable ;
 *   - un cache disque (une URL téléchargée n'est jamais retéléchargée) ;
 *   - des reprises exponentielles, qui respectent `Retry-After` ;
 *   - un délai minimum par hôte (politesse) ;
 *   - le respect de robots.txt ;
 *   - une borne de taille, pour ne pas avaler un fichier de 300 Mo.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export const AGENT = 'poi-atlas/0.1 (+https://github.com/Tasour/poi-atlas; collecte de POI)';
export const TAILLE_MAX = 4 * 1024 * 1024;

const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

/** URL finale renvoyée par le serveur, débarrassée de ses paramètres de trace. */
const canonicaliserFinale = (u) => {
  try {
    const url = new URL(u);
    url.hash = '';
    url.hostname = url.hostname.toLowerCase().replace(/^www\./, '');
    return url.toString();
  } catch {
    return u;
  }
};
const sha = (s) => createHash('sha256').update(s).digest('hex');

/** Clé de cache stable pour une URL. */
export const cleCache = (url) => sha(url).slice(0, 32);

// ---------------------------------------------------------------- robots.txt

/**
 * Analyse un robots.txt et renvoie une fonction de décision.
 * Règles retenues : celles du groupe `User-agent: *` (et du groupe nommé s'il existe).
 * On ne gère ni les jokers `*` ni `$` : on retient le préfixe, ce qui est plus strict.
 */
export function analyserRobots(texte) {
  const lignes = String(texte ?? '').split('\n');
  const interdits = [];
  let groupeNous = false;
  let groupeEtoile = false;
  const blocs = { nous: [], etoile: [] };
  let courant = null;

  for (const brute of lignes) {
    const ligne = brute.replace(/#.*$/, '').trim();
    if (!ligne) continue;
    const [cle, ...reste] = ligne.split(':');
    const valeur = reste.join(':').trim();
    const k = cle.toLowerCase();

    if (k === 'user-agent') {
      if (valeur === '*') {
        courant = 'etoile';
        groupeEtoile = true;
      } else if (valeur.toLowerCase().includes('poi-atlas')) {
        courant = 'nous';
        groupeNous = true;
      } else {
        courant = null;
      }
      continue;
    }
    if (k === 'disallow' && courant) {
      if (valeur) blocs[courant].push(valeur);
      continue;
    }
    if (k === 'allow' && courant && valeur) {
      // un Allow plus long l'emporte : on le traite comme une exception
      blocs[courant].push('!' + valeur);
    }
  }

  const regles = groupeNous ? blocs.nous : blocs.etoile;
  for (const r of regles) if (r.startsWith('!')) interdits.push({ prefixe: r.slice(1), allow: true });

  return (chemin) => {
    let decision = true;
    let longueur = -1;
    for (const r of regles) {
      const prefixe = r.startsWith('!') ? r.slice(1) : r;
      const autorise = r.startsWith('!');
      if (chemin.startsWith(prefixe) && prefixe.length > longueur) {
        longueur = prefixe.length;
        decision = autorise;
      }
    }
    return decision;
  };
}

// ---------------------------------------------------------------- client

/**
 * @param {object} options
 * @param {string} [options.cacheDir]
 * @param {number} [options.timeoutMs]
 * @param {number} [options.tentatives]
 * @param {number} [options.delaiParHote]  ms minimum entre deux requêtes sur un même hôte
 * @param {boolean} [options.respecterRobots]
 * @param {(e: object) => void} [options.surEvenement]
 */
export function creerClient({
  cacheDir = null,
  timeoutMs = 15000,
  tentatives = 3,
  delaiParHote = 500,
  respecterRobots = true,
  surEvenement = null,
} = {}) {
  if (cacheDir) mkdirSync(cacheDir, { recursive: true });

  const dernierParHote = new Map();
  const robotsParHote = new Map();
  const stats = { requetes: 0, cache: 0, reprises: 0, robotsRefuses: 0 };

  const cheminCache = (url) => (cacheDir ? join(cacheDir, `${cleCache(url)}.json`) : null);

  function lireCache(url) {
    const f = cheminCache(url);
    if (!f || !existsSync(f)) return null;
    try {
      const doc = JSON.parse(readFileSync(f, 'utf8'));
      if (doc.url !== url) return null;
      return doc;
    } catch {
      return null;
    }
  }

  function ecrireCache(url, entree) {
    const f = cheminCache(url);
    if (!f) return;
    if (entree.corps.length > TAILLE_MAX) return;
    mkdirSync(dirname(f), { recursive: true });
    writeFileSync(f, JSON.stringify({ url, ...entree }));
  }

  async function patienter(hote) {
    if (!delaiParHote) return;
    const dernier = dernierParHote.get(hote) ?? 0;
    const reste = delaiParHote - (Date.now() - dernier);
    if (reste > 0) await attendre(reste);
    dernierParHote.set(hote, Date.now());
  }

  async function robotsPour(origine) {
    if (robotsParHote.has(origine)) return robotsParHote.get(origine);
    const url = `${origine}/robots.txt`;
    let decide = () => true;
    try {
      const entree = lireCache(url);
      let texte;
      if (entree) {
        stats.cache++;
        texte = entree.corps;
      } else {
        await patienter(origine);
        const r = await fetch(url, {
          headers: { 'user-agent': AGENT },
          signal: AbortSignal.timeout(timeoutMs),
          redirect: 'follow',
        });
        stats.requetes++;
        texte = r.ok ? await r.text() : '';
        if (r.ok) ecrireCache(url, { statut: r.status, entetes: {}, corps: texte.slice(0, 256 * 1024) });
      }
      decide = analyserRobots(texte);
    } catch {
      // robots.txt injoignable : on continue, c'est le comportement admis
      decide = () => true;
    }
    robotsParHote.set(origine, decide);
    return decide;
  }

  /**
   * @returns {Promise<{ok: boolean, statut: number, corps: string, entetes: object,
   *   ms: number, depuisCache: boolean, redirections: number, erreur?: string}>}
   */
  async function obtenir(url, { ignorerCache = false } = {}) {
    const debut = Date.now();
    const cible = new URL(url);
    const origine = cible.origin;

    // `revalider` : on garde le cache mais on demande au serveur s'il a changé (304 = rien à
    // télécharger). C'est ce qui évite de re-télécharger 3 000 pages lors d'une expansion.
    const cacheExistant = lireCache(url);
    const entetesConditionnels = {};
    if (cacheExistant && ignorerCache) {
      const e = cacheExistant.entetes ?? {};
      if (e.etag) entetesConditionnels['if-none-match'] = e.etag;
      if (e['last-modified']) entetesConditionnels['if-modified-since'] = e['last-modified'];
    }

    if (!ignorerCache) {
      const cache = lireCache(url);
      if (cache) {
        stats.cache++;
        return {
          ok: cache.statut >= 200 && cache.statut < 300,
          statut: cache.statut,
          corps: cache.corps,
          entetes: cache.entetes ?? {},
          ms: Date.now() - debut,
          depuisCache: true,
          redirections: 0,
          urlFinale: cache.urlFinale ?? url,
        };
      }
    }

    if (respecterRobots) {
      const decide = await robotsPour(origine);
      if (!decide(cible.pathname + cible.search)) {
        stats.robotsRefuses++;
        return {
          ok: false,
          statut: 0,
          corps: '',
          entetes: {},
          ms: Date.now() - debut,
          depuisCache: false,
          redirections: 0,
          erreur: `interdit par robots.txt : ${cible.pathname}`,
          robots: false,
        };
      }
    }

    let derniereErreur = null;
    for (let essai = 1; essai <= tentatives; essai++) {
      await patienter(origine);
      try {
        const reponse = await fetch(url, {
          headers: {
            'user-agent': AGENT,
            'accept-language': 'fr,en;q=0.8',
            ...entetesConditionnels,
          },
          redirect: 'follow',
          signal: AbortSignal.timeout(timeoutMs),
        });
        stats.requetes++;

        if (reponse.status === 304 && cacheExistant) {
          stats.revalidations = (stats.revalidations ?? 0) + 1;
          return {
            ok: true,
            statut: 200,
            corps: cacheExistant.corps,
            entetes: cacheExistant.entetes ?? {},
            ms: Date.now() - debut,
            depuisCache: true,
            revalide: true,
            redirections: 0,
            urlFinale: cacheExistant.urlFinale ?? url,
          };
        }

        const type = reponse.headers.get('content-type') ?? '';
        const texte = type.includes('text') || type.includes('json') || type.includes('xml')
          ? (await reponse.text()).slice(0, TAILLE_MAX)
          : '';

        const entree = {
          statut: reponse.status,
          entetes: {
            'content-type': type,
            // conservation des validateurs : c'est ce qui permet une revalidation à coût nul
            ...(reponse.headers.get('etag') ? { etag: reponse.headers.get('etag') } : {}),
            ...(reponse.headers.get('last-modified')
              ? { 'last-modified': reponse.headers.get('last-modified') }
              : {}),
          },
          corps: texte,
          redirections: reponse.redirected ? 1 : 0,
        };

        if (reponse.ok) {
          const finale = canonicaliserFinale(reponse.url);
          const complet = { ...entree, urlFinale: finale };
          ecrireCache(url, complet);
          return { ...complet, ok: true, ms: Date.now() - debut, depuisCache: false };
        }

        // 429 et 5xx : on réessaie ; 4xx : c'est inutile
        const reessayable = reponse.status === 429 || reponse.status >= 500;
        if (!reessayable || essai === tentatives) {
          if (reponse.status !== 429) ecrireCache(url, entree); // un 404 est une information
          return { ...entree, ok: false, ms: Date.now() - debut, depuisCache: false };
        }

        const retryAfter = Number(reponse.headers.get('retry-after'));
        const attente = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 250 * 2 ** (essai - 1);
        stats.reprises++;
        surEvenement?.({ type: 'reprise', url, statut: reponse.status, attente });
        await attendre(Math.min(attente, 30000));
        derniereErreur = `HTTP ${reponse.status}`;
      } catch (e) {
        derniereErreur = e?.name === 'TimeoutError' ? 'délai dépassé' : (e?.message ?? String(e));
        if (essai === tentatives) {
          return {
            ok: false,
            statut: 0,
            corps: '',
            entetes: {},
            ms: Date.now() - debut,
            depuisCache: false,
            redirections: 0,
            erreur: derniereErreur,
          };
        }
        stats.reprises++;
        await attendre(250 * 2 ** (essai - 1));
      }
    }

    return {
      ok: false,
      statut: 0,
      corps: '',
      entetes: {},
      ms: Date.now() - debut,
      depuisCache: false,
      redirections: 0,
      erreur: derniereErreur ?? 'échec inconnu',
    };
  }

  return { obtenir, stats, robotsPour };
}
