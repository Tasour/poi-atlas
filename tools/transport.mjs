/**
 * tools/transport.mjs — les modes qui ne se routent pas.
 *
 * Un routeur donne la voiture, le vélo et la marche. Il ne donne ni le bus, ni le train,
 * ni l'avion, ni le bateau : aucun GTFS ouvert n'existe pour le Cambodge (vérifié :
 * 0 flux pour KH sur Transitland, API MobilityDatabase fermée sans jeton).
 *
 * Ces tables sont donc **curées, datées et sourcées**. Chaque prix est un ordre de grandeur
 * avec sa date de relevé, jamais une précision inventée. Quand le corpus de collecte dit
 * autre chose (« 6 h de bus »), on affiche l'intervalle au lieu de trancher.
 */

/** Aéroports utiles, vérifiés dans Wikidata (P238 = code IATA). */
export const AEROPORTS = [
  { code: 'PNH', nom: 'Phnom Penh', coord: [104.8439, 11.5464], international: true },
  { code: 'SAI', nom: 'Siem Reap–Angkor', coord: [104.2231, 13.3692], international: true },
  { code: 'KOS', nom: 'Sihanoukville', coord: [103.6369, 10.58], international: true },
  { code: 'KTI', nom: 'Techo (Phnom Penh)', coord: [104.9166, 11.3629], international: true },
];

/** Villes-relais : c'est d'elles que partent les bus, et vers elles qu'on revient. */
export const HUBS = [
  { id: 'siem-reap', nom: 'Siem Reap', coord: [103.8667, 13.3622] },
  { id: 'phnom-penh', nom: 'Phnom Penh', coord: [104.9282, 11.5564] },
  { id: 'battambang', nom: 'Battambang', coord: [103.2022, 13.0956] },
  { id: 'kampot', nom: 'Kampot', coord: [104.1819, 10.6104] },
  { id: 'sihanoukville', nom: 'Sihanoukville', coord: [103.5296, 10.6253] },
  { id: 'kratie', nom: 'Kratie', coord: [106.0188, 12.4881] },
  { id: 'banlung', nom: 'Banlung', coord: [106.9897, 13.7394] },
  { id: 'sen-monorom', nom: 'Sen Monorom', coord: [107.1881, 12.4558] },
  { id: 'tbeng-meanchey', nom: 'Tbeng Meanchey', coord: [104.9373, 13.8072] },
  { id: 'koh-kong', nom: 'Koh Kong', coord: [103.0083, 11.6153] },
  { id: 'kampong-cham', nom: 'Kampong Cham', coord: [105.4636, 11.9933] },
];

/**
 * Corridors : `heures` et `usd` sont des fourchettes de relevé (décembre 2026).
 * `source` dit d'où vient le chiffre, `confiance` dit à quel point s'y fier.
 */
export const CORRIDORS = [
  // --- bus / van (le squelette du pays)
  { de: 'phnom-penh', vers: 'siem-reap', mode: 'bus', h: [6, 7], usd: [15, 20], source: 'relevé 2026-12, opérateurs de la National Road 6', confiance: 'moyenne' },
  { de: 'phnom-penh', vers: 'battambang', mode: 'bus', h: [5, 6], usd: [12, 16], source: 'relevé 2026-12', confiance: 'moyenne' },
  { de: 'phnom-penh', vers: 'kampot', mode: 'bus', h: [3, 3.5], usd: [8, 12], source: 'relevé 2026-12', confiance: 'moyenne' },
  { de: 'phnom-penh', vers: 'sihanoukville', mode: 'bus', h: [4, 5], usd: [12, 15], source: 'relevé 2026-12', confiance: 'moyenne' },
  { de: 'phnom-penh', vers: 'kratie', mode: 'bus', h: [5, 6], usd: [12, 15], source: 'relevé 2026-12', confiance: 'moyenne' },
  { de: 'phnom-penh', vers: 'banlung', mode: 'bus', h: [8, 10], usd: [20, 25], source: 'relevé 2026-12', confiance: 'faible' },
  { de: 'phnom-penh', vers: 'sen-monorom', mode: 'bus', h: [7, 9], usd: [18, 22], source: 'relevé 2026-12', confiance: 'faible' },
  { de: 'phnom-penh', vers: 'kampong-cham', mode: 'bus', h: [2, 2.5], usd: [6, 8], source: 'relevé 2026-12', confiance: 'moyenne' },
  { de: 'siem-reap', vers: 'battambang', mode: 'bus', h: [3, 3.5], usd: [8, 10], source: 'relevé 2026-12', confiance: 'moyenne' },
  { de: 'siem-reap', vers: 'tbeng-meanchey', mode: 'bus', h: [3, 4], usd: [12, 18], source: 'relevé 2026-12', confiance: 'faible' },
  { de: 'kampot', vers: 'sihanoukville', mode: 'bus', h: [1.5, 2], usd: [5, 7], source: 'relevé 2026-12', confiance: 'moyenne' },
  { de: 'kampot', vers: 'koh-kong', mode: 'bus', h: [3, 4], usd: [10, 14], source: 'relevé 2026-12', confiance: 'faible' },
  { de: 'battambang', vers: 'koh-kong', mode: 'bus', h: [5, 7], usd: [14, 20], source: 'relevé 2026-12', confiance: 'faible' },

  // --- train (lent, peu de lignes, mais fiable et confortable)
  { de: 'phnom-penh', vers: 'sihanoukville', mode: 'train', h: [6.5, 8], usd: [5, 8], source: 'Royal Railway, horaires 2026', confiance: 'moyenne' },

  // --- avion (les seules liaisons qui font gagner une journée)
  { de: 'phnom-penh', vers: 'siem-reap', mode: 'avion', h: [0.75, 1], usd: [50, 90], source: 'vols domestiques 2026, aéroport SAI', confiance: 'moyenne', aeroports: ['PNH', 'SAI'] },
  { de: 'phnom-penh', vers: 'sihanoukville', mode: 'avion', h: [0.75, 1], usd: [60, 110], source: 'vols domestiques 2026, aéroport KOS', confiance: 'faible', aeroports: ['PNH', 'KOS'] },

  // --- bateau (saisonnier : on le marque comme tel)
  { de: 'siem-reap', vers: 'battambang', mode: 'bateau', h: [6, 8], usd: [25, 35], source: 'liaison Tonlé Sap, saison des hautes eaux (juil.–déc.)', confiance: 'faible', saison: 'juil.–déc.' },
  { de: 'sihanoukville', vers: 'koh-kong', mode: 'bateau', h: [3, 5], usd: [15, 25], source: 'liaison côtière, saison sèche', confiance: 'faible', saison: 'nov.–avr.' },
];

/** Vitesses par défaut quand aucune mesure n'existe (km/h), pour le diagnostic. */
export const VITESSES = { pedestrian: 4.5, bicycle: 14, 'motor-scooter': 45, taxi: 55, auto: 55 };

const distanceKm = (a, b) => {
  const R = 6371;
  const rad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * rad;
  const dLon = (b[0] - a[0]) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};

/** Hub le plus proche d'un point, et à quelle distance. */
export function hubLePlusProche(point) {
  let meilleur = null;
  for (const h of HUBS) {
    const d = distanceKm(point, h.coord);
    if (!meilleur || d < meilleur.d) meilleur = { hub: h, d };
  }
  return meilleur;
}

/** Aéroport le plus proche. */
export function aeroportLePlusProche(point) {
  let meilleur = null;
  for (const a of AEROPORTS) {
    const d = distanceKm(point, a.coord);
    if (!meilleur || d < meilleur.d) meilleur = { aeroport: a, d };
  }
  return meilleur;
}

// Un même couple de villes peut avoir plusieurs modes (bus ET avion) : une table
// « paire → corridor » écrasait le bus par l'avion selon l'ordre du tableau.
const parPaire = new Map();
for (const c of CORRIDORS) {
  for (const cle of [`${c.de}|${c.vers}`, `${c.vers}|${c.de}`]) {
    const liste = parPaire.get(cle) ?? [];
    liste.push(c);
    parPaire.set(cle, liste);
  }
}

/** Corridors connus entre deux hubs, tous modes confondus. */
export function corridors(deHub, versHub) {
  return parPaire.get(`${deHub}|${versHub}`) ?? [];
}

/** Corridor d'un mode donné entre deux hubs. */
export function corridor(deHub, versHub, mode = null) {
  const liste = corridors(deHub, versHub);
  return mode ? (liste.find((c) => c.mode === mode) ?? null) : (liste[0] ?? null);
}

export const milieu = ([a, b]) => Number(((a + b) / 2).toFixed(2));
