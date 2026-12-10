/**
 * app/js/fiche.mjs — modèle de la fiche, pur et testable sans DOM.
 *
 * L'ordre des blocs est l'ordre de la décision, pas l'ordre de la disponibilité :
 * accroche, ce que c'est, est-ce que ça vaut le détour, est-ce praticable,
 * où c'est, puis seulement les détails techniques.
 *
 * Un champ absent est absent : le modèle ne produit ni `null`, ni « — », ni bloc vide.
 */

export const TIERS = {
  A: 'Immanquable',
  B: 'À voir',
  C: 'Si sur place',
};

export const PRATIQUE = [
  ['duree', 'Durée'],
  ['tarif', 'Tarif'],
  ['horaires', 'Horaires'],
  ['acces', 'Accès'],
  ['effort', 'Effort'],
  ['saison', 'Saison'],
];

const nonVide = (v) => typeof v === 'string' && v.trim() !== '';

/** Bloc pratique : seulement les champs renseignés, dans l'ordre déclaré. */
export function elementsPratique(poi) {
  const p = poi?.pratique ?? {};
  return PRATIQUE.filter(([cle]) => nonVide(p[cle])).map(([cle, libelle]) => ({
    cle,
    libelle,
    valeur: p[cle].trim(),
  }));
}

/** Contexte : province, ville proche, fréquentation, UNESCO. */
export function elementsContexte(poi) {
  const out = [];
  if (nonVide(poi?.province)) out.push({ cle: 'province', libelle: 'Province', valeur: poi.province });
  if (poi?.proche_de && nonVide(poi.proche_de.nom) && Number.isFinite(poi.proche_de.km)) {
    out.push({ cle: 'proche', libelle: 'À côté de', valeur: `${poi.proche_de.nom} (${poi.proche_de.km} km)` });
  }
  if (nonVide(poi?.foule)) out.push({ cle: 'foule', libelle: 'Fréquentation', valeur: poi.foule });
  if (poi?.unesco) out.push({ cle: 'unesco', libelle: 'Patrimoine', valeur: 'UNESCO' });
  return out;
}

/** Liens utiles, dans l'ordre où on les ouvre. */
export function elementsLiens(poi) {
  const l = poi?.liens ?? {};
  const ordre = [
    ['wikipedia', 'Wikipédia'],
    ['commons', 'Photos'],
    ['site', 'Site officiel'],
    ['osm', 'OpenStreetMap'],
  ];
  return ordre
    .filter(([cle]) => nonVide(l[cle]))
    .map(([cle, libelle]) => ({ cle, libelle, url: l[cle] }));
}

/** Détails techniques, repliés : ils servent à vérifier, pas à décider. */
export function elementsDetails(poi) {
  const t = poi?.trace ?? {};
  const out = [];
  if (Number.isFinite(poi?.score)) out.push({ libelle: 'Score', valeur: poi.score.toFixed(1) });
  if (Number.isFinite(t.mentions)) out.push({ libelle: 'Mentions', valeur: String(t.mentions) });
  if (Number.isFinite(t.domaines)) out.push({ libelle: 'Domaines', valeur: String(t.domaines) });
  if (Number.isFinite(t.forums)) out.push({ libelle: 'Forums', valeur: String(t.forums) });
  if (Number.isFinite(t.langues)) out.push({ libelle: 'Langues', valeur: String(t.langues) });
  if (nonVide(poi?.id)) out.push({ libelle: 'Identifiant', valeur: poi.id });
  if (Array.isArray(poi?.coord) && poi.coord.length === 2) {
    out.push({ libelle: 'Coordonnées', valeur: `${poi.coord[1].toFixed(4)}, ${poi.coord[0].toFixed(4)}` });
  }
  if (nonVide(poi?.verifie)) out.push({ libelle: 'Vérifié le', valeur: poi.verifie });
  return out;
}

/**
 * Modèle complet d'une fiche.
 * @param {object} poi   POI (lite ou full)
 * @returns {{mode: 'apercu'|'complet', nom: string, tier: string, blocs: object[]}}
 */
export function modeleFiche(poi) {
  const complet = Boolean(poi?.resume || poi?.trace || poi?.pratique);

  const blocs = [{ type: 'entete' }];

  if (nonVide(poi?.resume)) {
    blocs.push({
      type: 'resume',
      texte: poi.resume,
      source: poi.resume_src && nonVide(poi.resume_src.url)
        ? { url: poi.resume_src.url, licence: poi.resume_src.licence ?? '' }
        : null,
    });
  }

  if (nonVide(poi?.pourquoi)) blocs.push({ type: 'pourquoi', texte: poi.pourquoi });

  const pratique = elementsPratique(poi);
  if (pratique.length) blocs.push({ type: 'pratique', elements: pratique });

  const verbatims = (poi?.verbatims ?? []).filter((v) => nonVide(v?.txt) && nonVide(v?.src));
  if (verbatims.length) blocs.push({ type: 'verbatims', elements: verbatims.slice(0, 3) });

  const contexte = elementsContexte(poi);
  if (contexte.length) blocs.push({ type: 'contexte', elements: contexte });

  const liens = elementsLiens(poi);
  if (liens.length) blocs.push({ type: 'liens', elements: liens });

  // les détails techniques n'ont de sens que sur une fiche complète :
  // sur un aperçu, ils afficheraient un identifiant et une coordonnée sans rien dire
  const details = elementsDetails(poi);
  if (complet && details.length) blocs.push({ type: 'details', elements: details });

  return {
    mode: complet ? 'complet' : 'apercu',
    nom: poi?.nom ?? '',
    nom_local: nonVide(poi?.nom_local) ? poi.nom_local : null,
    tier: poi?.tier ?? '',
    tierLibelle: TIERS[poi?.tier] ?? '',
    unesco: Boolean(poi?.unesco),
    cat: poi?.cat ?? '',
    media: poi?.media && nonVide(poi.media.thumb) ? poi.media : null,
    blocs,
  };
}

/** `img/x-800.avif` → srcset sur les trois tailles disponibles. */
export function srcset(media, base) {
  if (!media) return null;
  const tailles = [
    [media.thumb, 320],
    [media.card, 800],
    [media.hero, 1600],
  ].filter(([chemin]) => nonVide(chemin));
  return tailles.map(([chemin, largeur]) => `${base}/${chemin} ${largeur}w`).join(', ');
}
