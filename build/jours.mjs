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
export function repartirEnJours(etapes, { heuresJour = 9, hubs = [], depart = null, dateDebut = null } = {}) {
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

  // Les journées portent leurs **étapes**, pas leur nombre : « 5 étapes · 15 km » ne se
  // suit pas sur le terrain, et ne se vérifie pas (mesuré : modèle v1).
  const DEPART_MIN = 6 * 60 + 30; // 6 h 30, début de journée réaliste

  // Un plan dit « 21 jours » ; un voyageur réserve des dates. Chaque journée reçoit donc sa
  // date réelle, et le plan porte sa saison — c'est ce qui manquait pour décider.
  const debut = dateDebut ? new Date(`${dateDebut}T00:00:00`) : null;
  const dateDe = (n) => {
    if (!debut || Number.isNaN(debut.getTime())) return null;
    const d = new Date(debut);
    d.setDate(d.getDate() + n);
    return d;
  };
  const JOURS_FR = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
  const MOIS_FR = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  const etiquette = (d) => `${JOURS_FR[d.getDay()]} ${d.getDate()} ${MOIS_FR[d.getMonth()]}`;
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  const joursComplets = jours.map((j) => {
    let horloge = DEPART_MIN;
    let km = 0;
    let usd = 0;
    let trajetMin = 0;
    const etapes = j.etapes.map((e, i) => {
      const trajet = Math.round((e.trajet_h ?? 0) * 60);
      const visite = Math.round(e.visite_min ?? 90);
      horloge += trajet;
      trajetMin += trajet;
      const arrivee = horloge;
      horloge += visite;
      km += e.trajet_km ?? 0;
      usd += e.usd ?? 0;
      const fmt = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
      return {
        rang: i + 1,
        id: e.id,
        nom: e.nom,
        tier: e.tier,
        depuis: e.depuis ?? null,
        mode: e.mode ?? 'route',
        km: Math.round((e.trajet_km ?? 0) * 10) / 10,
        min: trajet,
        usd: Math.round(e.usd ?? 0),
        visite_min: visite,
        arrivee: fmt(arrivee),
        depart: fmt(horloge),
        ...(e.horaires ? { horaires: e.horaires } : {}),
        ...(e.cat ? { cat: e.cat } : {}),
      };
    });

    // faisabilité : une journée qui finit après 19 h n'est pas une journée, c'est deux
    const finMin = horloge;
    const d = dateDe(j.jour - 1);
    return {
      jour: j.jour,
      ...(d ? { date: iso(d), date_lisible: etiquette(d) } : {}),
      ...(j.nuit ? { nuit: j.nuit } : {}),
      budget_min: {
        visite: etapes.reduce((a, e) => a + e.visite_min, 0),
        trajet: trajetMin,
        total: Math.round(j.minutes),
        max: Math.round(minutesJour),
        fin: `${String(Math.floor(finMin / 60)).padStart(2, '0')}:${String(finMin % 60).padStart(2, '0')}`,
        realisable: finMin <= 19 * 60,
      },
      etapes,
      totaux: { km: Math.round(km), usd: Math.round(usd), etapes: etapes.length },
    };
  });

  return {
    etapes: sortie,
    jours: joursComplets,
    // compatibilité : les lecteurs qui attendaient un compte le trouvent dans `totaux`
    jours_resume: joursComplets.map((j) => ({
      jour: j.jour,
      etapes: j.totaux.etapes,
      minutes: j.budget_min.total,
      km: j.totaux.km,
      usd: j.totaux.usd,
      ...(j.nuit ? { nuit: j.nuit } : {}),
    })),
  };
}
