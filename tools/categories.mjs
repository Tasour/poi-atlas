/**
 * tools/categories.mjs — classement et filtrage des noms. Pur, testable sans I/O.
 *
 * Deux règles apprises à la dure :
 *   - les motifs sont ancrés sur des **mots entiers** : « Chamkrong » contient « krong »
 *     mais n'est pas une ville ;
 *   - un nom générique (« Temple », « Buddha », « Baray ») est une étiquette Wikidata,
 *     pas un lieu : il ne doit jamais être publié.
 */

// Les motifs sont ancrés sur des mots entiers : « Chamkrong » ne doit pas devenir « ville »
// parce qu'il contient « krong », et « baray » est un réservoir, donc de l'eau.
/** Minuscules sans accents : « Tonlé » finit par une lettre non-word, ce qui casse `\b`. */
const sansAccent = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

// Motifs écrits sans accent, appliqués au nom normalisé : les bornes de mot redeviennent fiables.
export const CATS = [
  [/\bmusee?s?\b|\bmuseum\b/, 'musee'],
  [/\bplage\b|\bbeach\b/, 'plage'],
  [/\bcascade\b|\bwaterfall\b|\bparc national\b|\breserve\b/, 'nature'],
  [/\bbaray\b|\bmebon\b|\blac\b|\bfleuve\b|\briviere\b|\btonle\b|\breservoir\b/, 'eau'],
  [/ville\b|\bcity\b/, 'ville'],
  [/\bmarche\b|\bmarket\b/, 'marche'],
  [/\btuol\b|\bsleng\b|\bchoeung\b|\bmemorial\b/, 'memoire'],
  [/\btemple\b|\bprasat\b|\bvat\b|\bwat\b|\bpagode\b/, 'temple'],
  [/archeologique|\bangkor\b|\bruine/, 'site_archeo'],
];

export const categorie = (nom) => {
  const n = sansAccent(nom);
  const trouve = CATS.find(([r]) => r.test(n));
  return Array.isArray(trouve) ? (trouve[1] ?? 'site_archeo') : 'patrimoine';
};

/** Noms génériques ou tronqués : ce ne sont pas des lieux, ce sont des étiquettes. */
export const GENERIQUES =
  /^(le |la |les |the )?(temple|temple[s]?|buddha|bouddha|pagode|wat|prasat|baray|site|monument|mus[ée]e|statue[s]?|lac|colline|portail|porte|pont|tour|ruines?|vestiges?|enceinte|bassin|escalier|terrasse|all[ée]e|duck|ducks|bird|birds|cow|cows|buffalo|monkey|monkeys|gate|entrance|exit|parking|toilet|wc)$/i;

/**
 * Ce qui n'est pas un lieu à visiter, même quand OSM le tague `tourism=attraction`.
 *
 * Mesure à l'origine de cette liste : « Chenda Polyclinic », « Portail », « Ducks » et
 * « Coffee Berry » étaient publiés comme destinations du Cambodge. Ce ne sont pas des erreurs
 * de catégorie — ce sont des objets qui n'auraient jamais dû entrer.
 */
export const NON_LIEUX =
  /(clinique|clinic|polyclinic|hospital|h[ôo]pital|pharmacie|pharmacy|dentist|m[ée]dical|bank|banque|atm|bureau de change|money exchange|supermarket|supermarch[ée]|mini.?mart|convenience|garage|repair|car wash|station.?service|petrol|fuel|essence|school|[ée]cole|university|universit[ée]|office|bureau|company|soci[ée]t[ée]|factory|usine|warehouse|d[ée]p[ôo]t|cargo|logistic|guesthouse|guest house|hotel|hostel|resort|bungalow|spa|massage|restaurant|resto|caf[ée]|coffee|pizzeria|bakery|boulangerie|agency|agence|tour operator)/i;

/**
 * Mots qui décrivent un **type** de lieu, pas un lieu.
 *
 * Mesure : la Thaïlande publiait « Waterfall », « Cave », « View », « Bouddha couché » comme
 * destinations — ce sont des noms OSM sans nom propre. Un nom dont *tous* les mots sont ici
 * n'identifie rien.
 */
export const DESCRIPTEURS = new Set([
  'waterfall', 'cave', 'view', 'viewpoint', 'temple', 'beach', 'museum', 'market', 'bridge',
  'lake', 'mountain', 'park', 'island', 'river', 'statue', 'tower', 'gate', 'entrance',
  'garden', 'palace', 'ruins', 'stupa', 'pagoda', 'buddha', 'reclining', 'lying', 'big',
  'small', 'night', 'day', 'old', 'new', 'north', 'south', 'east', 'west', 'hot', 'spring',
  'national', 'cascade', 'grotte', 'point', 'vue', 'plage', 'marche', 'pont', 'lac',
  'montagne', 'parc', 'ile', 'riviere', 'tour', 'porte', 'jardin', 'palais', 'ruines',
  'bouddha', 'couchй', 'couche', 'couché', 'grand', 'petit', 'vieux', 'nouveau', 'nord',
  'sud', 'est', 'ouest', 'source', 'thermale', 'wat', 'prasat', 'colline', 'baie',
]);

/** Le nom n'est-il fait que de mots descriptifs ? */
export function estDescriptif(nom) {
  const brut = String(nom ?? '');
  // la liste est latine : un nom khmer ou thaï (« ភ្នំក្រោម », « วัด») n'est pas concerné —
  // le tokeniser le réduisait à zéro mot, donc à « descriptif », et le supprimait à tort
  if (!/^[\p{Script=Latin}\s\d'’.,()\-]+$/u.test(brut)) return false;
  const mots = sansAccent(brut)
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  if (!mots.length) return true;
  return mots.every((m) => DESCRIPTEURS.has(m));
}

/** Un commerce ou un service : ce n'est pas une destination. */
export const estNonLieu = (nom) => NON_LIEUX.test(String(nom ?? ''));

/**
 * Un nom est-il exploitable sur une carte de voyage ?
 * Un nom générique (« Temple », « Buddha ») est une étiquette, pas un lieu — sauf s'il
 * désigne une entité réellement notable (≥ 5 éditions Wikipédia) et géolocalisée : « Baray »
 * est alors le nom d'usage du réservoir, pas un mot vide.
 */
export function nomExploitable(nom, { sitelinks = 0 } = {}) {
  if (!nom || nom.trim().length < 4) return false;
  if (GENERIQUES.test(nom.trim()) && sitelinks < 5) return false;
  // « Waterfall », « Bouddha couché » : un type de lieu, pas un lieu — sauf notoriété établie
  if (estDescriptif(nom) && sitelinks < 5) return false;
  // un commerce, une clinique, un garage : jamais une destination, quelle que soit sa notoriété
  if (estNonLieu(nom)) return false;
  return true;
}
