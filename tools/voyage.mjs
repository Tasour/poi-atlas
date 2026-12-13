// Voyage : un road trip daté, multi-pays, le long d'un couloir.
//
// Un voyage n'est pas un pays : c'est une suite de tronçons avec un mode imposé, une fenêtre
// de dates, et une règle d'allocation. Ce module ne fait aucune entrée/sortie : tout est
// calculable et testable sans réseau ni fichiers.

export const R_KM = 6371;

export const haversine = (a, b) => {
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b[1] - a[1]);
  const dLon = rad(b[0] - a[0]);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLon / 2) ** 2;
  return 2 * R_KM * Math.asin(Math.sqrt(h));
};

// distance d'un point au segment [p1, p2], par projection équirectangulaire locale
export const distanceSegment = (p, a, b) => {
  const latM = Math.cos((((a[1] + b[1]) / 2) * Math.PI) / 180);
  const ax = a[0] * latM, ay = a[1];
  const bx = b[0] * latM, by = b[1];
  const px = p[0] * latM, py = p[1];
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  let t = l2 === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / l2;
  t = Math.max(0, Math.min(1, t));
  const qx = ax + t * dx, qy = ay + t * dy;
  return haversine(p, [qx / latM, qy]);
};

// distance au couloir + abscisse curviligne (rang le long de l'axe)
export const auCouloir = (p, ligne) => {
  let d = Infinity;
  let s = 0;
  let cumul = 0;
  for (let i = 1; i < ligne.length; i++) {
    const seg = haversine(ligne[i - 1], ligne[i]);
    const dd = distanceSegment(p, ligne[i - 1], ligne[i]);
    if (dd < d) {
      d = dd;
      const reste = distanceSegment(p, ligne[i - 1], ligne[i]);
      // abscisse approchée : le point de projection le plus proche
      let best = 0, bestD = Infinity;
      for (let k = 0; k <= 8; k++) {
        const q = [
          ligne[i - 1][0] + ((ligne[i][0] - ligne[i - 1][0]) * k) / 8,
          ligne[i - 1][1] + ((ligne[i][1] - ligne[i - 1][1]) * k) / 8,
        ];
        const dq = haversine(p, q);
        if (dq < bestD) { bestD = dq; best = k / 8; }
      }
      s = cumul + seg * best;
      void reste;
    }
    cumul += seg;
  }
  return { distance_km: d, abscisse_km: s };
};

// Règle de sélection : tous les A du couloir, plus les B qui leur sont proches ou qui sont
// sur le chemin entre deux A. Les C ne sont jamais retenus par défaut.
export const selectionner = (pois, ligne, { couloirKm = 60, rayonA = 50, detourA = 20 } = {}) => {
  const dans = [];
  for (const p of pois) {
    if (!Array.isArray(p.coord)) continue;
    const c = auCouloir(p.coord, ligne);
    if (c.distance_km <= couloirKm) dans.push({ ...p, _c: c });
  }
  const A = dans.filter((p) => p.tier === 'A');
  const B = dans.filter((p) => p.tier === 'B');
  const retenus = new Map(A.map((p) => [p.id, { ...p, _pourquoi: 'A du couloir' }]));
  for (const b of B) {
    const proche = A.find((a) => haversine(a.coord, b.coord) <= rayonA);
    if (proche) {
      retenus.set(b.id, { ...b, _pourquoi: `à ${Math.round(haversine(proche.coord, b.coord))} km de ${proche.nom}` });
      continue;
    }
    // sur le chemin entre deux A consécutifs : détour estimé en minutes
    for (let i = 0; i + 1 < A.length; i++) {
      const a1 = A[i], a2 = A[i + 1];
      const direct = haversine(a1.coord, a2.coord);
      const via = haversine(a1.coord, b.coord) + haversine(b.coord, a2.coord);
      const detourMin = ((via - direct) / 60) * 60; // 60 km/h
      if (detourMin <= detourA) {
        retenus.set(b.id, { ...b, _pourquoi: `sur le chemin ${a1.nom} → ${a2.nom}` });
        break;
      }
    }
  }
  return {
    retenus: [...retenus.values()],
    ecartes: dans.filter((p) => !retenus.has(p.id)).map((p) => ({ id: p.id, nom: p.nom, tier: p.tier, motif: 'B hors voisinage' })),
    hors_couloir: pois.length - dans.length,
  };
};

// Ordonne les lieux le long de l'axe, du départ vers l'arrivée.
export const ordonnerLeLong = (pois) =>
  [...pois].sort((a, b) => a._c.abscisse_km - b._c.abscisse_km);

// Ordonne par plus proche voisin depuis un point de départ (pour une région sans axe).
export const ordonnerPlusProcheVoisin = (pois, depart) => {
  const reste = [...pois];
  const ordre = [];
  let courant = depart;
  while (reste.length) {
    let best = 0, bestD = Infinity;
    for (let i = 0; i < reste.length; i++) {
      const d = haversine(courant, reste[i].coord);
      if (d < bestD) { bestD = d; best = i; }
    }
    const p = reste.splice(best, 1)[0];
    ordre.push({ ...p, _de: courant, _km: bestD });
    courant = p.coord;
  }
  return ordre;
};

const VISITE_H = 1.5;
const TRAJET_KMH = 55;
const JOUR_H = 9;

// Découpe une liste ordonnée en journées exécutables (9 h utiles par jour).
export const decouperJours = (pois, { depart, jourH = JOUR_H } = {}) => {
  const jours = [];
  let jour = { etapes: [], h: 0, km: 0 };
  let courant = depart;
  for (const p of pois) {
    const km = courant ? haversine(courant, p.coord) : 0;
    const h = km / TRAJET_KMH + VISITE_H;
    if (jour.etapes.length && jour.h + h > jourH) {
      jours.push(jour);
      jour = { etapes: [], h: 0, km: 0 };
    }
    jour.etapes.push({ ...p, km });
    jour.h += h;
    jour.km += km;
    courant = p.coord;
  }
  if (jour.etapes.length) jours.push(jour);
  return jours;
};

// Allocation : jours de transit fixes, repos, puis le reste réparti par densité.
export const allouer = ({ joursTotal, transitJours, volJours = 0, reposTousLes = 7 }) => {
  const repos = Math.floor(joursTotal / reposTousLes);
  const visites = Math.max(0, joursTotal - transitJours - volJours - repos);
  return { joursTotal, transitJours, volJours, repos, visites };
};

// Dates : chaque journée porte sa date réelle, en français.
const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const JOURS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];

export const dateFr = (iso) => {
  const d = new Date(`${iso}T12:00:00Z`);
  return `${JOURS[d.getUTCDay()]} ${d.getUTCDate()} ${MOIS[d.getUTCMonth()]}`;
};

export const ajouterJours = (iso, n) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
