/**
 * tools/projets.mjs — le modèle « projet » : une destination préparée, son état, ses campagnes.
 *
 * Un projet est un dossier autonome :
 *
 *   projets/<slug>/
 *     projet.json      fiche stable (pays, bbox, langues, transport, presets)
 *     master.json      la vérité des lieux (écrit par la production)
 *     campagnes/<id>/  journal, vivier, benchmark, certificat
 *
 * `data/<slug>/` reste **généré**, jamais édité à la main.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const RACINE_PROJETS = 'projets';

/** États terminaux d'une campagne — et d'une tuile. */
export const ETATS = {
  JAMAIS: 'jamais',
  EN_COURS: 'en cours',
  COMPLET: 'complet',
  A_ENRICHIR: 'complet · à enrichir',
  PARTIEL: 'partiel',
  INTERROMPU: 'interrompu',
};

const chemin = (racine, slug) => join(racine, RACINE_PROJETS, slug, 'projet.json');

/** Liste les slugs de projets présents sur le disque. */
export function listerSlugs(racine) {
  const dossier = join(racine, RACINE_PROJETS);
  if (!existsSync(dossier)) return [];
  return readdirSync(dossier, { withFileTypes: true })
    .filter((e) => e.isDirectory() && existsSync(join(dossier, e.name, 'projet.json')))
    .map((e) => e.name)
    .sort();
}

/** Lit la fiche d'un projet, ou null. */
export function lireProjet(racine, slug) {
  const f = chemin(racine, slug);
  if (!existsSync(f)) return null;
  try {
    return JSON.parse(readFileSync(f, 'utf8'));
  } catch {
    return null;
  }
}

/** Écrit la fiche, en créant le dossier. */
export function ecrireProjet(racine, projet) {
  mkdirSync(join(racine, RACINE_PROJETS, projet.slug), { recursive: true });
  writeFileSync(chemin(racine, projet.slug), JSON.stringify(projet, null, 1));
  return projet;
}

/**
 * Valide une fiche de projet. Fonction pure, testable : un projet sans bbox ou sans pays
 * produit un vivier mondial, donc un résultat faux.
 * @returns {{ok: boolean, erreurs: string[]}}
 */
export function validerProjet(p) {
  const erreurs = [];
  if (!p || typeof p !== 'object') return { ok: false, erreurs: ['fiche absente'] };
  if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(p.slug ?? '')) {
    erreurs.push('slug invalide (minuscules, chiffres et tirets, 2 à 41 caractères)');
  }
  if (!p.nom || String(p.nom).trim().length < 2) erreurs.push('nom manquant');
  const b = p.bbox;
  if (!Array.isArray(b) || b.length !== 4 || b.some((x) => typeof x !== 'number')) {
    erreurs.push('bbox invalide (4 nombres : ouest, sud, est, nord)');
  } else if (b[0] >= b[2] || b[1] >= b[3]) {
    erreurs.push('bbox incohérente (ouest ≥ est ou sud ≥ nord)');
  } else if (b[0] < -180 || b[2] > 180 || b[1] < -90 || b[3] > 90) {
    erreurs.push('bbox hors du monde');
  }
  if (!/^Q[1-9][0-9]*$/.test(p.pays_qid ?? '')) erreurs.push('pays_qid invalide (Q…)');
  if (!Array.isArray(p.langues) || !p.langues.length) erreurs.push('aucune langue');
  return { ok: erreurs.length === 0, erreurs };
}

/**
 * État d'une tuile, dérivé des campagnes et du certificat.
 *
 * Trois états terminaux, jamais un seul : une campagne finit souvent dégradée (Valhalla
 * éteint, modèle non lancé, saturation non atteinte). Afficher « Terminé » dans ce cas est
 * pire que pas d'état du tout.
 *
 * @param {object} options
 * @param {boolean} options.enCours        une campagne tourne
 * @param {object|null} options.certificat le certificat de la dernière campagne terminée
 * @param {string|null} options.derniere   id de la dernière campagne terminée
 * @param {number} [options.nbPoi]         lieux publiés
 */
export function etatTuile({ enCours = false, certificat = null, derniere = null, nbPoi = 0 } = {}) {
  if (!derniere && !enCours) return { etat: ETATS.JAMAIS, manques: [], nbPoi };
  if (enCours) return { etat: ETATS.EN_COURS, manques: [], nbPoi };

  const manques = (certificat?.lignes ?? []).filter((l) => !l.ok).map((l) => l.libelle);
  const bloquants = (certificat?.lignes ?? []).filter((l) => l.bloquant && !l.ok);

  // un certificat absent n'est pas un certificat vert
  if (!certificat) return { etat: ETATS.PARTIEL, manques: ['certificat absent'], nbPoi };
  // un bloquant rouge = « partiel » : la carte n'est pas fiable sur ce point
  if (bloquants.length) return { etat: ETATS.PARTIEL, manques, nbPoi };
  // bloquants verts mais lignes informatives rouges (images, listings, saturation) :
  // le solide est là, l'enrichissement ne l'est pas. Le dire sans dégrader le label.
  if (manques.length) return { etat: ETATS.A_ENRICHIR, manques, nbPoi };
  return { etat: ETATS.COMPLET, manques: [], nbPoi };
}

/** Une campagne peut-elle démarrer ? Une seule à la fois par projet. */
export function peutLancer({ enCours = false, pagesEnCours = 0 } = {}) {
  if (!enCours) return { ok: true };
  return {
    ok: false,
    raison: `campagne en cours (${pagesEnCours} pages collectées) — arrête-la ou attends la fin`,
  };
}

/**
 * Résumé d'un projet pour la mosaïque : état, couverture, date, compteurs.
 * @param {object} projet
 * @param {{campagnes?: Array, certificat?: object|null, meta?: object|null}} donnees
 */
export function resumeTuile(projet, donnees = {}) {
  const campagnes = donnees.campagnes ?? [];
  const terminees = campagnes.filter((c) => c.etat && c.etat !== 'en cours');
  const derniere = terminees.at(-1) ?? null;
  const enCours = campagnes.find((c) => c.etat === 'en cours') ?? null;

  const { etat, manques } = etatTuile({
    enCours: Boolean(enCours),
    certificat: donnees.certificat ?? null,
    derniere: derniere?.id ?? null,
    nbPoi: donnees.meta?.stats?.total ?? 0,
  });

  return {
    slug: projet.slug,
    nom: projet.nom,
    etat,
    manques,
    nbPoi: donnees.meta?.stats?.total ?? 0,
    tiers: donnees.meta?.stats?.tiers ?? null,
    maj: donnees.meta?.genere_le ?? projet.genere_le ?? null,
    campagne: enCours?.id ?? derniere?.id ?? null,
    pages: enCours?.pages ?? derniere?.pages ?? 0,
  };
}
