/**
 * build/jours.mjs — le calendrier d'un itinéraire. Pur, sans E/S.
 *
 * Le solveur raisonne en budget d'heures ; un voyageur raisonne en journées et en nuits.
 * Cette répartition rend le plan **exécutable** : chaque étape porte son jour, et chaque
 * journée se termine par une nuit dans un hub — sinon on dort dans un temple.
 */

const distanceKm = (a, b) => {
  const R = 6371;
  const rad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * rad;
  const dLon = (b[0] - a[0]) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};

const hubLePlusProche = (coord, hubs) => {
  let meilleur = null;
  for (const h of hubs) {
    const d = distanceKm(coord, h.coord);
    if (!meilleur || d < meilleur.d) meilleur = { hub: h, d };
  }
  return meilleur;
};

/**
 * Répartit les étapes en journées.
 *
 * Règle : on ajoute une étape tant que `trajet + visite` tient dans le reste de la journée.
 * Sinon on clôt la journée et on dort au hub le plus proche — le trajet vers ce hub compte
 * dans la journée qui s'achève, et la suivante part de là.
 *
 * @param {Array} etapes     étapes ordonnées, avec coord, trajet_h, visite_min
 * @param {object} options
 * @param {number} options.heuresJour
 * @param {Array} options.hubs            hubs possibles pour la nuit
 * @param {Array} [options.depart]        coordonnée de départ (aéroport)
 * @returns {{etapes: Array, jours: Array}}
 */
export function repartirEnJours(etapes, { heuresJour = 9, hubs = [], depart = null } = {}) {
  const minutesJour = heuresJour * 60;
  const sortie = [];
  const jours = [];

  let jour = 1;
  let reste = minutesJour;
  let position = depart ?? etapes[0]?.coord ?? null;
  let courant = { jour, etapes: [], minutes: 0, km: 0, usd: 0 };

  for (const etape of etapes) {
    const trajetMin = (etape.trajet_h ?? 0) * 60;
    const visiteMin = etape.visite_min ?? 90;
    const cout = trajetMin + visiteMin;

    if (cout > reste && courant.etapes.length) {
      // on clôt la journée : trajet vers le hub de nuit, s'il tient dans ce qui reste
      const hub = hubs.length ? hubLePlusProche(etape.coord, hubs) : null;
      if (hub && hub.d < 40) {
        const versHubMin = Math.round((hub.d / 45) * 60);
        if (versHubMin <= Math.max(0, reste)) {
          courant.minutes += versHubMin;
          reste -= versHubMin;
        }
        courant.nuit = hub.hub.nom;
        position = hub.hub.coord;
      }
      jours.push(courant);
      jour += 1;
      reste = minutesJour;
      courant = { jour, etapes: [], minutes: 0, km: 0, usd: 0 };
    }

    reste -= cout;
    courant.etapes.push({ ...etape, jour });
    courant.minutes += cout;
    courant.km += etape.trajet_km ?? 0;
    courant.usd += etape.usd ?? 0;
    sortie.push({ ...etape, jour });
    position = etape.coord;
  }

  if (courant.etapes.length) {
    const hub = hubs.length && position ? hubLePlusProche(position, hubs) : null;
    if (hub && hub.d < 40) courant.nuit = hub.hub.nom;
    jours.push(courant);
  }

  return {
    etapes: sortie,
    jours: jours.map((j) => ({
      jour: j.jour,
      etapes: j.etapes.length,
      minutes: Math.round(j.minutes),
      km: Math.round(j.km),
      usd: Math.round(j.usd),
      ...(j.nuit ? { nuit: j.nuit } : {}),
      ...(j.etapes[0] ? { de: j.etapes[0].nom } : {}),
      ...(j.etapes.at(-1) ? { vers: j.etapes.at(-1).nom } : {}),
    })),
  };
}
