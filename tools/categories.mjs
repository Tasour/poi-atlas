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
  /^(le )?(temple|buddha|bouddha|pagode|wat|prasat|baray|site|monument|mus[ée]e|statue|lac|colline)$/i;

/**
 * Un nom est-il exploitable sur une carte de voyage ?
 * Un nom générique (« Temple », « Buddha ») est une étiquette, pas un lieu — sauf s'il
 * désigne une entité réellement notable (≥ 5 éditions Wikipédia) et géolocalisée : « Baray »
 * est alors le nom d'usage du réservoir, pas un mot vide.
 */
export function nomExploitable(nom, { sitelinks = 0 } = {}) {
  if (!nom || nom.trim().length < 4) return false;
  if (GENERIQUES.test(nom.trim()) && sitelinks < 5) return false;
  return true;
}
