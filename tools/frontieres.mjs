/**
 * tools/frontieres.mjs — un point est-il dans le pays, près de sa frontière, ou dehors ?
 *
 * Un rectangle ne suffit pas : un temple situé à 2 km en Thaïlande tombe dans la bbox du
 * Cambodge. On teste donc le polygone réel.
 *
 * Mais Natural Earth 1:50m situe les frontières à ±2 km environ : un point à 800 m de la
 * frontière peut être exclu à tort. D'où **trois statuts** plutôt qu'un couperet, et une
 * distance enregistrée pour que chaque exclusion soit contestable.
 *
 *   interieur  au moins `margeKm` à l'intérieur
 *   limite     dans le pays mais à moins de `margeKm` de la frontière, **ou** dehors mais à
 *              moins de `margeExterieureKm` : Natural Earth généralise la côte à environ 2 km,
 *              et une plage de Sihanoukville tombait « hors du pays ». On la garde, signalée.
 *   hors       franchement dehors
 */

const R = 6371;
const rad = Math.PI / 180;

/** Distance approximative entre deux points, en km (suffisante à l'échelle d'un pays). */
export function distanceKm(a, b) {
  const dLat = (b[1] - a[1]) * rad;
  const dLon = (b[0] - a[0]) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Distance d'un point au segment [a, b], en km (projection locale). */
function distanceSegment(p, a, b) {
  const latMoy = ((a[1] + b[1]) / 2) * rad;
  const kx = Math.cos(latMoy) * 111.32;
  const ky = 110.57;
  const px = p[0] * kx;
  const py = p[1] * ky;
  const ax = a[0] * kx;
  const ay = a[1] * ky;
  const bx = b[0] * kx;
  const by = b[1] * ky;
  const dx = bx - ax;
  const dy = by - ay;
  const longueur = dx * dx + dy * dy;
  let t = longueur === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / longueur;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** Test point-dans-polygone (lancer de rayon), anneau extérieur + trous. */
function dansAnneau(point, anneau) {
  const [x, y] = point;
  let dedans = false;
  for (let i = 0, j = anneau.length - 1; i < anneau.length; j = i++) {
    const [xi, yi] = anneau[i];
    const [xj, yj] = anneau[j];
    const croise = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (croise) dedans = !dedans;
  }
  return dedans;
}

/** Polygones d'une géométrie GeoJSON, sous forme d'anneaux. */
function anneaux(geometrie) {
  if (geometrie.type === 'Polygon') return geometrie.coordinates;
  if (geometrie.type === 'MultiPolygon') return geometrie.coordinates.flat();
  return [];
}

/**
 * Extrait le polygone d'un pays depuis une FeatureCollection Natural Earth.
 * @param {object} collection
 * @param {string} nom  nom du pays tel qu'il figure dans `properties.nom`
 */
export function polygonPays(collection, nom) {
  const f = collection.features?.find(
    (x) => x.properties?.kind === 'pays' && x.properties?.nom === nom,
  );
  if (!f) return null;
  return anneaux(f.geometry);
}

/**
 * Statut géographique d'un point.
 * @param {[number,number]} point  [lon, lat]
 * @param {Array} polys            anneaux du pays (issus de polygonPays)
 * @param {{margeKm?: number}} [options]
 * @returns {{statut: 'interieur'|'limite'|'hors', distanceKm: number}}
 */
export function statutPoint(point, polys, { margeKm = 2, margeExterieureKm = 3 } = {}) {
  if (!polys?.length) return { statut: 'hors', distanceKm: Infinity };

  let dedans = false;
  let distance = Infinity;

  for (const anneau of polys) {
    if (!anneau?.length) continue;
    if (dansAnneau(point, anneau)) dedans = true;
    for (let i = 1; i < anneau.length; i++) {
      const d = distanceSegment(point, anneau[i - 1], anneau[i]);
      if (d < distance) distance = d;
    }
  }

  if (!dedans) {
    // la côte est généralisée : un point à moins de `margeExterieureKm` reste plausible
    const statut = distance <= margeExterieureKm ? 'limite' : 'hors';
    return { statut, distanceKm: Number(distance.toFixed(1)) };
  }
  if (distance < margeKm) return { statut: 'limite', distanceKm: Number(distance.toFixed(1)) };
  return { statut: 'interieur', distanceKm: Number(distance.toFixed(1)) };
}

/**
 * Classe une liste de POI. Les « hors » ne sont pas supprimés en silence : ils sortent
 * avec leur distance, pour être listés et contestables.
 * @returns {{gardes: Array, exclus: Array, compteurs: object}}
 */
export function filtrerParFrontieres(
  pois,
  polys,
  { margeKm = 2, margeExterieureKm = 3 } = {},
) {
  const gardes = [];
  const exclus = [];
  for (const p of pois) {
    if (!p.coord) {
      gardes.push(p); // sans coordonnée, la question ne se pose pas
      continue;
    }
    const { statut, distanceKm: d } = statutPoint(p.coord, polys, {
      margeKm,
      margeExterieureKm,
    });
    if (statut === 'hors') {
      exclus.push({ id: p.id, nom: p.nom, tier: p.tier, coord: p.coord, distance_km: d });
    } else {
      gardes.push(statut === 'limite' ? { ...p, geo: { statut, distance_km: d } } : p);
    }
  }
  return {
    gardes,
    exclus,
    compteurs: {
      gardes: gardes.length,
      exclus: exclus.length,
      limite: gardes.filter((p) => p.geo?.statut === 'limite').length,
    },
  };
}
