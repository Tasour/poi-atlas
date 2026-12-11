/**
 * tools/sources.mjs — se souvenir de ce qui a déjà été exploré.
 *
 * Mesure qui a motivé ce module : la 2ᵉ campagne thaïlandaise a visité **101 domaines, tous
 * déjà vus**, et n'a trouvé **aucun** nouveau lieu — pour 26 minutes de calcul.
 *
 * La règle retenue est celle demandée : on **s'arrête à la racine** déjà explorée, sans
 * creuser plus loin dans cette partie du site. Une « racine » est le domaine et les deux
 * premiers segments de chemin : `exemple.com/thailande/nord/…` a pour racine
 * `exemple.com/thailande/nord`. Un article précis déjà lu n'interdit pas de lire un
 * autre article du même dossier ; c'est le **dossier** qui est marqué comme vu.
 *
 * Le registre vit dans `projets/<slug>/sources.json` et reste lisible à la main.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

// Un seul segment : « /thailande/nord/chiang-mai » et « /thailande/sud/krabi » partagent
// la racine « /thailande ». Plus fin, le garde-fou ne servirait à rien — chaque page aurait
// sa propre racine.
const SEGMENTS_RACINE = 1;

/**
 * Racine d'exploration d'une URL : `hote/seg1/seg2`.
 * @param {string} url
 * @returns {string|null}
 */
export function racineDe(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  const hote = u.hostname.replace(/^www\./, '').toLowerCase();
  if (!hote) return null;

  const segments = u.pathname.split('/').filter(Boolean);

  // Un seul segment (`/angkor-wat`, `/un-article.html`) : c'est une page, pas un dossier —
  // sa racine est le domaine. Sans cela, chaque article d'un blog serait une racine neuve
  // et le garde-fou ne servirait à rien.
  if (segments.length <= 1) return hote;

  // plusieurs segments : le premier est le dossier, c'est lui qui est marqué comme vu
  return `${hote}/${segments.slice(0, SEGMENTS_RACINE).join('/')}`;
}

/** Registre vide. */
export const registreVide = () => ({ version: '1.0', domaines: {}, racines: {}, requetes: [] });

/**
 * Charge le registre d'un projet, ou en crée un vide.
 * @param {string} racineProjet  `projets/<slug>`
 */
export function chargerRegistre(racineProjet) {
  const fichier = join(racineProjet, 'sources.json');
  if (!existsSync(fichier)) return { ...registreVide(), fichier };
  try {
    const d = JSON.parse(readFileSync(fichier, 'utf8'));
    return {
      version: d.version ?? '1.0',
      domaines: d.domaines ?? {},
      racines: d.racines ?? {},
      requetes: Array.isArray(d.requetes) ? d.requetes : [],
      fichier,
    };
  } catch {
    // registre illisible : on repart d'un registre neuf plutôt que de bloquer une campagne
    return { ...registreVide(), fichier };
  }
}

/** Les racines déjà explorées, sous forme d'ensemble pour un test O(1). */
export const racinesVues = (registre) => new Set(Object.keys(registre.racines ?? {}));

/**
 * Enregistre ce qu'une campagne a réellement exploré.
 * @param {object} registre
 * @param {Array<{url: string, lieux?: number}>} pages  pages effectivement lues
 * @param {{run?: string, maintenant?: string}} [meta]
 */
export function enregistrerExploration(registre, pages, meta = {}) {
  const maintenant = meta.maintenant ?? new Date().toISOString();
  for (const page of pages) {
    const url = typeof page === 'string' ? page : page.url;
    const racine = racineDe(url);
    if (!racine) continue;
    const lieu = typeof page === 'string' ? 0 : (page.lieux ?? 0);

    const r = (registre.racines[racine] ??= {
      premiere: maintenant,
      derniere: maintenant,
      pages: 0,
      lieux: 0,
      run: meta.run ?? null,
    });
    r.derniere = maintenant;
    r.pages += 1;
    r.lieux += lieu;
    r.run = meta.run ?? r.run;

    // résumé par domaine, pour le rendement : un domaine qui ne donne rien est rétrogradé
    const hote = racine.split('/')[0];
    const d = (registre.domaines[hote] ??= {
      premiere: maintenant,
      derniere: maintenant,
      pages: 0,
      lieux: 0,
    });
    d.derniere = maintenant;
    d.pages += 1;
    d.lieux += lieu;
  }
  return registre;
}

/**
 * Note les requêtes posées : une requête identique ramène les mêmes domaines, donc la
 * prochaine campagne doit en poser d'autres. C'est ce qui évite de payer 26 minutes pour
 * zéro découverte.
 */
export function enregistrerRequetes(registre, requetes, { run, maintenant } = {}) {
  const quand = maintenant ?? new Date().toISOString();
  const deja = new Set(registre.requetes.map((r) => r.requete));
  for (const requete of requetes) {
    if (deja.has(requete)) continue;
    registre.requetes.push({ requete, run: run ?? null, le: quand });
  }
  return registre;
}

/** Écrit le registre sur disque (création du dossier au besoin). */
export function sauverRegistre(registre) {
  if (!registre.fichier) return;
  mkdirSync(dirname(registre.fichier), { recursive: true });
  const { fichier, ...corps } = registre;
  writeFileSync(fichier, JSON.stringify(corps, null, 1));
}

/**
 * Rendement d'un domaine : lieux trouvés par page lue.
 * Sert à rétrograder un domaine qui consomme du budget sans rien apporter.
 */
export const rendement = (domaine) =>
  domaine?.pages ? Number((domaine.lieux / domaine.pages).toFixed(3)) : 0;
