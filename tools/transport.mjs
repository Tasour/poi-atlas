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

/**
 * Aéroports et hubs par pays. Le Cambodge était le seul décrit : une campagne thaïlandaise
 * partait donc de l'aéroport de Phnom Penh, et ses hubs de bus étaient cambodgiens.
 * Coordonnées IATA relevées (Wikidata P238 → coordonnées), décembre 2026.
 */
export const TRANSPORT = {
  thailande: {
    aeroports: [
      { code: 'BKK', nom: 'Bangkok Suvarnabhumi', coord: [100.7501, 13.69], international: true },
      { code: 'DMK', nom: 'Bangkok Don Mueang', coord: [100.6075, 13.9126], international: true },
      { code: 'CNX', nom: 'Chiang Mai', coord: [98.9626, 18.7712], international: true },
      { code: 'HKT', nom: 'Phuket', coord: [98.3169, 8.1132], international: true },
      { code: 'HDY', nom: 'Hat Yai', coord: [100.3929, 6.9332], international: true },
      { code: 'CEI', nom: 'Chiang Rai', coord: [99.8821, 19.9523], international: false },
      { code: 'UTH', nom: 'Udon Thani', coord: [102.7883, 17.3864], international: false },
    ],
    hubs: [
      { id: 'bangkok', nom: 'Bangkok', coord: [100.5018, 13.7563] },
      { id: 'chiang-mai', nom: 'Chiang Mai', coord: [98.9853, 18.7883] },
      { id: 'chiang-rai', nom: 'Chiang Rai', coord: [99.8325, 19.9072] },
      { id: 'sukhothai', nom: 'Sukhothai', coord: [99.8237, 17.0078] },
      { id: 'ayutthaya', nom: 'Ayutthaya', coord: [100.5689, 14.3532] },
      { id: 'kanchanaburi', nom: 'Kanchanaburi', coord: [99.5314, 14.0228] },
      { id: 'phuket', nom: 'Phuket', coord: [98.3923, 7.8804] },
      { id: 'krabi', nom: 'Krabi', coord: [98.9063, 8.0863] },
      { id: 'hat-yai', nom: 'Hat Yai', coord: [100.4747, 7.0084] },
      { id: 'khon-kaen', nom: 'Khon Kaen', coord: [102.8350, 16.4322] },
      { id: 'ubon', nom: 'Ubon Ratchathani', coord: [104.8561, 15.2448] },
      { id: 'nakhon-si', nom: 'Nakhon Si Thammarat', coord: [99.9631, 8.4304] },
    ],
  },
  vietnam: {
    aeroports: [
      { code: 'HAN', nom: 'Hanoi Noi Bai', coord: [105.8042, 21.2212], international: true },
      { code: 'SGN', nom: 'Hô Chi Minh-Ville Tan Son Nhat', coord: [106.6617, 10.8188], international: true },
      { code: 'DAD', nom: 'Da Nang', coord: [108.199, 16.0439], international: true },
      { code: 'CXR', nom: 'Cam Ranh (Nha Trang)', coord: [109.2194, 11.9982], international: true },
      { code: 'HUI', nom: 'Hué Phu Bai', coord: [107.7033, 16.4015], international: false },
      { code: 'PQC', nom: 'Phu Quoc', coord: [103.9633, 10.1697], international: true },
      { code: 'DLI', nom: 'Da Lat Lien Khuong', coord: [108.3669, 11.7503], international: false },
    ],
    hubs: [
      { id: 'hanoi', nom: 'Hanoi', coord: [105.8342, 21.0278] },
      { id: 'hue', nom: 'Hué', coord: [107.5905, 16.4637] },
      { id: 'hoi-an', nom: 'Hoi An', coord: [108.3380, 15.8801] },
      { id: 'da-nang', nom: 'Da Nang', coord: [108.2208, 16.0544] },
      { id: 'nha-trang', nom: 'Nha Trang', coord: [109.1967, 12.2388] },
      { id: 'da-lat', nom: 'Da Lat', coord: [108.4419, 11.9404] },
      { id: 'ho-chi-minh', nom: 'Hô Chi Minh-Ville', coord: [106.6297, 10.8231] },
      { id: 'can-tho', nom: 'Can Tho', coord: [105.7469, 10.0452] },
      { id: 'sapa', nom: 'Sapa', coord: [103.8440, 22.3364] },
      { id: 'ha-giang', nom: 'Ha Giang', coord: [104.9784, 22.8233] },
      { id: 'phong-nha', nom: 'Phong Nha', coord: [106.2833, 17.5333] },
      { id: 'quy-nhon', nom: 'Quy Nhon', coord: [109.2167, 13.7833] },
    ],
  },
  laos: {
    aeroports: [
      { code: 'VTE', nom: 'Vientiane Wattay', coord: [102.5634, 17.9883], international: true },
      { code: 'LPQ', nom: 'Luang Prabang', coord: [102.1614, 19.8975], international: true },
      { code: 'PKZ', nom: 'Pakse', coord: [105.7806, 15.1339], international: true },
      { code: 'XKH', nom: 'Xieng Khouang', coord: [103.1572, 19.45], international: false },
      { code: 'ODY', nom: 'Oudomxay', coord: [101.9944, 20.6828], international: false },
      { code: 'ZVK', nom: 'Savannakhet', coord: [105.0, 16.55], international: false },
    ],
    hubs: [
      { id: 'vientiane', nom: 'Vientiane', coord: [102.6, 17.9667] },
      { id: 'luang-prabang', nom: 'Luang Prabang', coord: [102.135, 19.8856] },
      { id: 'vang-vieng', nom: 'Vang Vieng', coord: [102.4478, 18.9236] },
      { id: 'pakse', nom: 'Pakse', coord: [105.7986, 15.1203] },
      { id: 'savannakhet', nom: 'Savannakhet', coord: [104.75, 16.55] },
      { id: 'luang-namtha', nom: 'Luang Namtha', coord: [101.4, 20.95] },
      { id: 'phonsavan', nom: 'Phonsavan', coord: [103.1833, 19.45] },
      { id: 'thakhek', nom: 'Thakhek', coord: [104.8333, 17.4] },
      { id: 'champasak', nom: 'Champasak', coord: [105.8667, 14.8833] },
      { id: 'nong-khiaw', nom: 'Nong Khiaw', coord: [102.5667, 20.5667] },
    ],
  },
  malaisie: {
    aeroports: [
      { code: 'KUL', nom: 'Kuala Lumpur', coord: [101.6869, 2.7456], international: true },
      { code: 'PEN', nom: 'Penang', coord: [100.2772, 5.2972], international: true },
      { code: 'LGK', nom: 'Langkawi', coord: [99.7286, 6.3297], international: true },
      { code: 'JHB', nom: 'Johor Bahru Senai', coord: [103.6694, 1.6411], international: true },
      { code: 'BKI', nom: 'Kota Kinabalu', coord: [116.0511, 5.9372], international: true },
      { code: 'KCH', nom: 'Kuching', coord: [110.3467, 1.4847], international: true },
      { code: 'SDK', nom: 'Sandakan', coord: [118.0594, 5.9009], international: false },
      { code: 'TWU', nom: 'Tawau', coord: [118.1278, 4.3136], international: false },
      { code: 'IPH', nom: 'Ipoh', coord: [101.0922, 4.5679], international: false },
    ],
    hubs: [
      { id: 'kuala-lumpur', nom: 'Kuala Lumpur', coord: [101.6869, 3.139] },
      { id: 'penang', nom: 'Penang', coord: [100.3288, 5.4141] },
      { id: 'langkawi', nom: 'Langkawi', coord: [99.85, 6.35] },
      { id: 'malacca', nom: 'Malacca', coord: [102.2405, 2.1896] },
      { id: 'johor-bahru', nom: 'Johor Bahru', coord: [103.7618, 1.4927] },
      { id: 'ipoh', nom: 'Ipoh', coord: [101.0901, 4.5975] },
      { id: 'cameron', nom: 'Cameron Highlands', coord: [101.3833, 4.4667] },
      { id: 'kuantan', nom: 'Kuantan', coord: [103.3260, 3.8077] },
      { id: 'kota-bharu', nom: 'Kota Bharu', coord: [102.2386, 6.1254] },
      { id: 'kuching', nom: 'Kuching', coord: [110.3427, 1.5533] },
      { id: 'kota-kinabalu', nom: 'Kota Kinabalu', coord: [116.0735, 5.9804] },
      { id: 'sandakan', nom: 'Sandakan', coord: [118.1172, 5.8394] },
      { id: 'miri', nom: 'Miri', coord: [113.9914, 4.3995] },
    ],
  },
};

/** Transport d'un pays : la table locale, sinon la table cambodgienne par défaut. */
export function transportPour(slug) {
  const local = TRANSPORT[slug];
  if (!local) return { AEROPORTS, HUBS, CORRIDORS };
  return { AEROPORTS: local.aeroports, HUBS: local.hubs, CORRIDORS };
}
