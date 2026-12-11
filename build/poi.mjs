/**
 * build/poi.mjs — transformations pures master → lite / full.
 *
 * Règle de séparation : le maître porte les SOURCES (fichier Commons, URL Wikipédia),
 * le résultat porte les ARTEFACTS (chemin AVIF, taille). Confondre les deux rend
 * les médias impossibles à régénérer.
 */

/** `Q43473` → `q43473`, `osm:node/999001` → `osm-node-999001`. */
export const nomFichier = (id) =>
  id
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

/** Tailles d'image à produire selon le tier. */
export const taillesPourTier = (tier) =>
  tier === 'A' ? ['thumb', 'card', 'hero'] : tier === 'B' ? ['thumb', 'card'] : ['thumb'];

/** Largeurs correspondantes, en pixels. */
export const LARGEURS = { thumb: 320, card: 800, hero: 1600 };

/** Un POI sans coordonnée ne peut pas être mis sur la carte : exclu du lite. */
export function versLite(poi) {
  if (!Array.isArray(poi.coord) || poi.coord.length !== 2) return null;
  const out = {
    id: poi.id,
    nom: poi.nom,
    coord: poi.coord,
    tier: poi.tier,
    cat: poi.cat,
  };
  if (poi.media_src) out.thumb = `img/${nomFichier(poi.id)}-320.avif`;
  // un lieu à moins de 2 km d'une frontière est publié mais signalé : la carte doit le savoir
  if (poi.geo?.statut === 'limite') out.limite = Math.round(poi.geo.distance_km ?? 0);
  return out;
}

/**
 * Fiche complète, dans l'ordre de la décision.
 * @param {object} poi
 * @param {{tailles: string[], auteur: string, licence: string, source: string}|null} media
 */
export function versFull(poi, media) {
  const out = {
    id: poi.id,
    nom: poi.nom,
    cat: poi.cat,
    tier: poi.tier,
    score: poi.score,
    foule: poi.foule,
    coord: poi.coord ?? [0, 0],
  };
  if (poi.nom_local) out.nom_local = poi.nom_local;
  if (poi.alias?.length) out.alias = poi.alias;

  if (media && poi.media_src) {
    const base = `img/${nomFichier(poi.id)}`;
    out.media = {
      thumb: `${base}-320.avif`,
      alt: `Photographie de ${poi.nom}`,
      // l'attribution vient du maître, jamais du plan de build
      auteur: poi.media_src.auteur,
      licence: poi.media_src.licence,
      source: poi.media_src.source,
    };
    if (media.tailles.includes('card')) out.media.card = `${base}-800.avif`;
    if (media.tailles.includes('hero')) out.media.hero = `${base}-1600.avif`;
  }

  if (poi.resume) out.resume = poi.resume;
  if (poi.resume_src) out.resume_src = poi.resume_src;
  if (poi.pourquoi) out.pourquoi = poi.pourquoi;
  if (poi.verbatims?.length) out.verbatims = poi.verbatims;
  if (poi.unesco) out.unesco = true;

  const pratique = poi.pratique && Object.keys(poi.pratique).length ? poi.pratique : null;
  if (pratique) out.pratique = pratique;
  if (poi.province) out.province = poi.province;
  if (poi.proche_de) out.proche_de = poi.proche_de;

  const liens = poi.liens && Object.keys(poi.liens).length ? poi.liens : null;
  if (liens) out.liens = liens;

  out.trace = poi.trace;
  out.verifie = poi.verifie;
  return out;
}

/** Comptages pour meta.json et le pré-vol de la console. */
export function statistiques(pois) {
  const tiers = { A: 0, B: 0, C: 0 };
  let sansCoord = 0;
  let sansMedia = 0;
  let sansResume = 0;
  let unesco = 0;
  for (const p of pois) {
    tiers[p.tier] = (tiers[p.tier] ?? 0) + 1;
    if (!p.coord) sansCoord++;
    if (!p.media_src) sansMedia++;
    if (!p.resume) sansResume++;
    if (p.unesco) unesco++;
  }
  return { total: pois.length, tiers, sans_coord: sansCoord, sans_media: sansMedia, sans_resume: sansResume, unesco };
}
