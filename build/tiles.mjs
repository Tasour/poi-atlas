/**
 * build/tiles.mjs — énumération des tuiles hors ligne. Pur, sans E/S.
 *
 * Le pack n'est pas « le pays » : c'est bbox à bas zoom + un buffer autour de
 * chaque POI à haut zoom. Les identifiants sont énumérés, donc le compte est
 * exact avant tout téléchargement (ADR-0007).
 *
 * Deux plafonds du fournisseur contraignent la taille d'un paquet :
 *   - 3 000 tuiles par téléchargement ;
 *   - 50 Mo par téléchargement, soit ~1 600 tuiles de 30 Ko.
 * C'est le second qui mord, d'où MAX_PAR_PACK par défaut.
 */

const LAT_MAX = 85.05112878;

export const OCTETS_MOYENS_TUILE = 30000;
export const MAX_TUILES_TELECHARGEMENT = 3000;
export const MAX_OCTETS_TELECHARGEMENT = 50 * 1024 * 1024;

/** 50 Mo / 30 Ko ≈ 1 700 : on garde une marge. */
export const MAX_PAR_PACK = Math.floor(MAX_OCTETS_TELECHARGEMENT / OCTETS_MOYENS_TUILE / 100) * 100;

export const lonVersTuile = (lon, z) => Math.floor(((lon + 180) / 360) * 2 ** z);

export const latVersTuile = (lat, z) => {
  const borne = Math.max(-LAT_MAX, Math.min(LAT_MAX, lat));
  const rad = (borne * Math.PI) / 180;
  const y = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * 2 ** z;
  return Math.floor(y);
};

/** Degrés de latitude / longitude pour un rayon en km. */
export const kmEnDegres = (km, lat) => ({
  dlat: km / 111.32,
  dlon: km / (111.32 * Math.cos((lat * Math.PI) / 180)),
});

const cle = (z, x, y) => `${z}/${x}/${y}`;

/** Tuiles couvrant un bbox [ouest, sud, est, nord] à un zoom donné. */
export function tuilesBbox([ouest, sud, est, nord], z) {
  const x0 = lonVersTuile(ouest, z);
  const x1 = lonVersTuile(est, z);
  const y0 = latVersTuile(nord, z);
  const y1 = latVersTuile(sud, z);
  const out = [];
  for (let x = x0; x <= x1; x++) {
    for (let y = y0; y <= y1; y++) out.push(cle(z, x, y));
  }
  return out;
}

/** Tuiles couvrant un rayon (km) autour d'un point. */
export function tuilesAutour([lon, lat], rayonKm, z) {
  const { dlat, dlon } = kmEnDegres(rayonKm, lat);
  return tuilesBbox([lon - dlon, lat - dlat, lon + dlon, lat + dlat], z);
}

/** Découpe une liste de tuiles en paquets ne dépassant pas `max`. */
function decouper(tuiles, max, prefixe, zMin, zMax) {
  if (tuiles.length <= max) {
    return tuiles.length
      ? [{ id: prefixe, z_min: zMin, z_max: zMax, count: tuiles.length, tuiles }]
      : [];
  }
  const n = Math.ceil(tuiles.length / max);
  const taille = Math.ceil(tuiles.length / n);
  const out = [];
  for (let i = 0; i < n; i++) {
    const tranche = tuiles.slice(i * taille, (i + 1) * taille);
    if (tranche.length) {
      out.push({
        id: `${prefixe}-${i + 1}`,
        z_min: zMin,
        z_max: zMax,
        count: tranche.length,
        tuiles: tranche,
      });
    }
  }
  return out;
}

/**
 * Énumère les packs hors ligne d'une destination.
 *
 * @param {object} options
 * @param {number[]} options.bbox          [ouest, sud, est, nord]
 * @param {number[][]} [options.points]    coordonnées (config uniforme)
 * @param {{points: number[][], zMax?: number, rayonKm?: number}[]} [options.groupes]
 *        configuration par groupe — un tier A mérite z14, un tier C se contente de z13
 * @param {number} [options.zMin]          zoom minimal du contexte pays
 * @param {number} [options.zBase]         zoom haut du contexte pays
 * @param {number} [options.zMax]          zoom maximal par défaut
 * @param {number} [options.rayonKm]       rayon du buffer par défaut
 * @param {number} [options.maxParPack]    plafond de tuiles par paquet
 */
export function enumererPacks({
  bbox,
  points = [],
  groupes,
  zMin = 6,
  zBase = 11,
  zMax = 14,
  rayonKm = 2,
  maxParPack = MAX_PAR_PACK,
}) {
  // 1. contexte pays, bas zoom
  const contexte = new Set();
  for (let z = zMin; z <= zBase; z++) {
    for (const t of tuilesBbox(bbox, z)) contexte.add(t);
  }
  const packs = decouper([...contexte].sort(comparerTuile), maxParPack, 'base', zMin, zBase);

  // 2. détail autour des POI, haut zoom
  const groupesEffectifs = groupes ?? [{ points, zMax, rayonKm }];
  const vues = new Set();
  let haut = zBase + 1;
  for (const g of groupesEffectifs) {
    const zGroupe = g.zMax ?? zMax;
    const r = g.rayonKm ?? rayonKm;
    haut = Math.max(haut, zGroupe);
    for (const [lon, lat] of g.points) {
      for (let z = zBase + 1; z <= zGroupe; z++) {
        for (const t of tuilesAutour([lon, lat], r, z)) vues.add(t);
      }
    }
  }
  for (const t of contexte) vues.delete(t);
  packs.push(...decouper([...vues].sort(comparerTuile), maxParPack, 'zones', zBase + 1, haut));

  return { packs, total: packs.reduce((n, p) => n + p.count, 0) };
}

const comparerTuile = (a, b) => {
  const [za, xa, ya] = a.split('/').map(Number);
  const [zb, xb, yb] = b.split('/').map(Number);
  return za - zb || xa - xb || ya - yb;
};

/** Estime le poids d'un pack à partir d'une taille moyenne de tuile. */
export function estimerOctets(packs, octetsMoyensParTuile = OCTETS_MOYENS_TUILE) {
  return packs.map((p) => ({ ...p, octets_estimes: p.count * octetsMoyensParTuile }));
}
