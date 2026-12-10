/**
 * tools/gazetteer.mjs — détection de mentions par index de n-grammes.
 *
 * Pourquoi pas 2 000 expressions régulières : sur 3 000 pages, c'est 6 millions de scans.
 * Ici on construit un index { n-gramme normalisé → entités } et on parcourt le texte
 * une seule fois. Coût linéaire en taille de texte, pas en nombre d'alias.
 *
 * Ce module est **pur** : aucune I/O, testable sans réseau.
 */

/** Minuscules, sans accents, ponctuation réduite à des espaces. */
export function normaliser(texte) {
  return String(texte ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[’']/g, ' ')
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const longueurMax = 6; // nombre de mots d'un alias ("parc archéologique d'angkor" en fait 4)

/**
 * Construit l'index des alias.
 * @param {Array<{id: string, noms: string[]}>} entites
 * @returns {{index: Map<string, Array<{id: string, alias: string}>>, taille: number}}
 */
export function construireIndex(entites) {
  const index = new Map();
  let taille = 0;
  for (const e of entites) {
    for (const nom of [e.nom, ...(e.alias ?? [])].filter(Boolean)) {
      const n = normaliser(nom);
      if (!n) continue;
      const mots = n.split(' ');
      // un alias d'un seul mot très court est trop ambigu (« wat »)
      if (mots.length === 1 && n.length < 4) continue;
      const cle = mots.slice(0, longueurMax).join(' ');
      const liste = index.get(cle) ?? [];
      if (!liste.some((x) => x.id === e.id)) {
        liste.push({ id: e.id, alias: nom });
        index.set(cle, liste);
        taille++;
      }
    }
  }
  return { index, taille };
}

/**
 * Cherche les entités citées dans un texte.
 * @returns {Array<{id: string, nom: string, debut: number, fin: number, ambigu: boolean}>}
 */
export function trouverMentions(texte, { index }, { maxMots = longueurMax } = {}) {
  const normalise = normaliser(texte);
  if (!normalise) return [];
  const mots = normalise.split(' ');
  const vus = new Map(); // id → mention (on garde la première occurrence)

  for (let i = 0; i < mots.length; i++) {
    for (let n = Math.min(maxMots, mots.length - i); n >= 1; n--) {
      const cle = mots.slice(i, i + n).join(' ');
      const candidats = index.get(cle);
      if (!candidats) continue;
      for (const c of candidats) {
        if (vus.has(c.id)) continue;
        // ambigu si plusieurs entités partagent exactement le même alias
        vus.set(c.id, {
          id: c.id,
          nom: c.alias,
          debut: i,
          fin: i + n,
          ambigu: candidats.length > 1,
        });
      }
      i += n - 1; // on saute l'alias trouvé pour ne pas le recouper
      break;
    }
  }
  return [...vus.values()];
}

/**
 * Contexte lisible autour d'une mention, pour la console.
 * Les bornes sont en **mots** : on reconstruit une fenêtre de mots du texte d'origine.
 */
export function contexte(texte, mention, rayon = 6) {
  const mots = String(texte ?? '').split(/\s+/).filter(Boolean);
  const debut = Math.max(0, mention.debut - rayon);
  const fin = Math.min(mots.length, mention.fin + rayon);
  return mots.slice(debut, fin).join(' ');
}
