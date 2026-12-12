/**
 * tools/itineraire.mjs — le chemin, et la preuve qu'il est bon.
 *
 * Le problème n'est pas un TSP : 94 points, c'est un mois de voyage. C'est un
 * **orienteering problem** — maximiser la valeur collectée sous un budget de temps —
 * qu'on résout par insertion gloutonne + 2-opt, avec une **borne supérieure** pour dire
 * l'écart. Un itinéraire « optimisé » sans borne est une affirmation, pas une mesure.
 */

export const VALEUR = { A: 10, B: 4 };

/** Durée de visite par défaut (minutes), corrigée par les conseils du corpus quand ils existent. */
export const VISITE_MIN = {
  temple: 90,
  site_archeo: 150,
  patrimoine: 90,
  musee: 75,
  memoire: 60,
  nature: 150,
  eau: 60,
  plage: 120,
  ville: 120,
  marche: 60,
  point_de_vue: 45,
};

/**
 * Profils. `usdParHeure` est la **valeur du temps** : combien de dollars vaut une heure
 * gagnée. Sans ce taux, additionner des dollars et des heures ne veut rien dire — et le
 * profil « rapide » choisissait le bus parce qu'il était « moins cher » (mesuré).
 */
export const PROFILS = {
  economique: { nom: 'Économique', usdParHeure: 4, modes: ['bus', 'train', 'bateau', 'pedestrian', 'bicycle', 'auto'] },
  rapide: { nom: 'Rapide', usdParHeure: 40, modes: ['avion', 'taxi', 'auto', 'bus'] },
  confort: { nom: 'Confort', usdParHeure: 20, modes: ['taxi', 'auto', 'avion', 'train'] },
  aventure: { nom: 'Aventure', usdParHeure: 8, modes: ['bicycle', 'pedestrian', 'bus', 'bateau'] },
};

const distanceKm = (a, b) => {
  const R = 6371;
  const rad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * rad;
  const dLon = (b[0] - a[0]) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};

/**
 * Bornes de viabilité par mode.
 *
 * Mesure qui a motivé cette table : un plan proposait « taxi · 300 km » et « à pied · 100 km ».
 * Ce n'étaient pas des erreurs d'affichage mais des modes **non viables** que rien n'interdisait :
 * au-delà de son rayon, la matrice n'existe pas, et l'estimation à vol d'oiseau prenait le relais
 * en gardant le mode. Un mode hors bornes n'est plus une option, il disparaît.
 */
export const VIABILITE = {
  pedestrian: { maxKm: 5, minKm: 0 },
  bicycle: { maxKm: 45, minKm: 0 },
  taxi: { maxKm: 400, minKm: 0 },
  auto: { maxKm: 400, minKm: 0 },
  'taxi+accès': { maxKm: 400, minKm: 0 },
  bus: { maxKm: 900, minKm: 15 },
  'bus+accès': { maxKm: 900, minKm: 15 },
  train: { maxKm: 900, minKm: 30 },
  bateau: { maxKm: 300, minKm: 2 },
  'bateau+accès': { maxKm: 300, minKm: 2 },
  avion: { maxKm: Infinity, minKm: 150 },
  'avion+accès': { maxKm: Infinity, minKm: 150 },
  estimation: { maxKm: Infinity, minKm: 0 },
};

/** Ce mode peut-il porter ce trajet, compte tenu de la distance à vol d'oiseau ? */
export function modeViable(mode, volKm) {
  const base = mode.split('+')[0];
  const bornes = VIABILITE[mode] ?? VIABILITE[base];
  if (!bornes) return true;
  return volKm >= bornes.minKm && volKm <= bornes.maxKm;
}

/**
 * Coût d'un trajet entre deux points, pour un profil.
 *
 * Prend tout ce qu'on sait : matrices routières mesurées, corridors bus/train/avion/bateau,
 * et la distance à vol d'oiseau en dernier recours (marquée comme estimation).
 *
 * @returns {{mode: string, h: number, usd: number, km: number, source: string}}
 */
export function trajet(a, b, { profil = 'rapide', matrices = {}, hubs = null } = {}) {
  const p = PROFILS[profil];
  const vol = distanceKm(a.coord, b.coord);
  const options = [];

  // Deux points dans des composantes routières différentes ne sont pas reliés par la route :
  // Bornéo et la péninsule malaise, par exemple. On propose alors le vol — c'est ce qui se
  // fait réellement, et c'est la seule liaison mesurable.
  if (a.comp !== undefined && b.comp !== undefined && a.comp !== b.comp) {
    options.push({
      mode: 'avion',
      km: vol,
      h: 2.5 + vol / 700,
      usd: 45 + vol * 0.09,
      source: 'vol domestique — zones non reliées par la route',
    });
  }

  for (const mode of p.modes) {
    if (!modeViable(mode, vol)) continue;
    const m = matrices[mode];
    // on n'utilise la matrice que si les deux points y sont indexés : sans indice, une
    // entrée manquante donnerait silencieusement « pas de route » (mesuré : 70 trajets
    // « estimation » alors que Valhalla avait répondu)
    if (m && Number.isInteger(a.i) && Number.isInteger(b.i) && a.i >= 0 && b.i >= 0 && m[a.i]?.[b.i]) {
      const { km, s } = m[a.i][b.i];
      options.push({
        mode,
        km,
        h: s / 3600,
        usd: mode === 'taxi' || mode === 'auto' ? km * 0.5 + (km > 30 ? 20 : 4) : 0,
        source: 'Valhalla (mesuré)',
      });
    }
  }

  // bus / train / avion / bateau : corridors connus entre les hubs voisins
  if (hubs) {
    const da = hubs(a.coord);
    const db = hubs(b.coord);
    if (da.d <= 25 && db.d <= 25) {
      for (const mode of p.modes) {
        if (!modeViable(mode, vol)) continue;
        const c = hubs.corridor(da.hub.id, db.hub.id, mode);
        if (!c) continue;
        // un bus ne part pas du temple : il faut rejoindre la gare. On l'ajoute, sinon
        // l'itinéraire paraît plus rapide qu'il ne l'est.
        const accesH = (da.d + db.d) / 40;
        options.push({
          mode: `${c.mode}+accès`,
          km: vol,
          h: (c.h[0] + c.h[1]) / 2 + accesH,
          usd: (c.usd[0] + c.usd[1]) / 2 + (da.d + db.d) * 0.35,
          source: `${c.source} (${c.confiance})`,
        });
      }
    }
  }

  // Bus interurbain sans corridor curé : le bus suit la route, donc la matrice voiture donne
  // une géométrie et un temps crédibles. On le déclare comme estimation sur réseau routier,
  // jamais comme une mesure — mais le tracé suit enfin les routes.
  if (!options.length && p.modes.some((m) => m.startsWith('bus'))) {
    const m = matrices.auto;
    if (m && Number.isInteger(a.i) && Number.isInteger(b.i) && m[a.i]?.[b.i] && vol >= 15) {
      const { km, s: sec } = m[a.i][b.i];
      return {
        mode: 'bus',
        km,
        h: (sec / 3600) * 1.35,
        usd: Math.max(2, km * 0.03),
        source: 'réseau routier, horaire type (estimation)',
      };
    }
  }

  // à moins de 5 km, la marche reste une option même sans matrice : personne n'a besoin
  // d'un itinéraire routier pour traverser un village, et un segment court en ligne droite
  // ne trompe personne sur la nature du trajet
  if (!options.length && vol <= VIABILITE.pedestrian.maxKm) {
    return {
      mode: 'pedestrian',
      km: vol,
      h: vol / 4.5,
      usd: 0,
      source: 'à pied (distance courte)',
    };
  }

  if (!options.length) {
    // Aucun mode viable pour cette distance. On ne fabrique plus un trajet « routier » à vol
    // d'oiseau : c'est ce qui dessinait des lignes droites de 300 km en taxi. Le segment est
    // déclaré non routable, et le solveur doit passer par un hub (le plan le montrera).
    return {
      mode: 'non_routable',
      km: vol,
      // coût volontairement dissuasif : une liaison qu'on ne sait pas router doit être
      // choisie en dernier recours, sinon le plan se remplit de segments non exécutables
      h: vol / 25,
      usd: vol * 1.5,
      source: 'aucun mode viable — passer par un hub',
      nonRoutable: true,
    };
  }

  // un seul score, en heures : temps + coût converti au taux du profil
  const score = (o) => o.h + o.usd / p.usdParHeure;
  options.sort((x, y) => score(x) - score(y));
  return options[0];
}

/**
 * Insertion gloutonne sous budget de temps, puis 2-opt.
 *
 * @param {object} options
 * @param {Array} options.pois          points avec {id, nom, tier, coord, visites_min?}
 * @param {Array} options.entrees       aéroports de départ possibles
 * @param {Array} options.sorties       aéroports d'arrivée possibles
 * @param {number} options.jours        budget en jours
 * @param {number} options.heuresJour   heures utiles par jour
 * @param {string} options.profil
 * @param {object} options.matrices
 * @param {object} options.hubs
 */
export function construireItineraire({
  pois,
  entrees,
  sorties,
  jours,
  heuresJour = 9,
  profil = 'rapide',
  matrices = {},
  hubs = null,
  visiteMin = VISITE_MIN,
  surEtape = null,
}) {
  const budget = jours * heuresJour * 60; // minutes
  const depart = entrees[0];
  const arrivee = sorties[0];

  const A = pois.filter((p) => p.tier === 'A');
  const B = pois.filter((p) => p.tier === 'B');

  const tempsDe = (a, b) => trajet(a, b, { profil, matrices, hubs });
  const coutMin = (p, t) => t.h * 60 + (visiteMin[p.cat] ?? 90);

  // ---- 1. ordre des immanquables : plus proche voisin, puis 2-opt
  // Les A sont une **contrainte** : on ne les « glisse » pas au hasard, on construit
  // d'abord leur chemin, sinon un A lointain se retrouve rejeté à la fin.
  let ordreA = [];
  const restantsA = [...A];
  let courant = depart;
  while (restantsA.length) {
    let meilleur = null;
    for (const c of restantsA) {
      const t = tempsDe(courant, c);
      if (!meilleur || t.h < meilleur.t.h) meilleur = { poi: c, t };
    }
    ordreA.push({ poi: meilleur.poi, t: meilleur.t });
    courant = meilleur.poi;
    restantsA.splice(restantsA.indexOf(meilleur.poi), 1);
  }

  const coutSequence = (seq) => {
    let total = 0;
    let prec = depart;
    for (const etape of seq) {
      total += coutMin(etape.poi, tempsDe(prec, etape.poi));
      prec = etape.poi;
    }
    return total;
  };

  // 2-opt sur une séquence ouverte : on échange deux tronçons quand cela raccourcit
  const ameliorer = (seq, iterations = 200) => {
    let meilleur = [...seq];
    let meilleurCout = coutSequence(meilleur);
    let change = true;
    let tours = 0;
    while (change && tours++ < iterations) {
      change = false;
      for (let i = 0; i < meilleur.length - 1; i++) {
        for (let j = i + 1; j < meilleur.length; j++) {
          const essai = [...meilleur.slice(0, i), ...meilleur.slice(i, j + 1).reverse(), ...meilleur.slice(j + 1)];
          const c = coutSequence(essai);
          if (c < meilleurCout - 0.001) {
            meilleur = essai;
            meilleurCout = c;
            change = true;
          }
        }
      }
    }
    return meilleur;
  };

  ordreA = ameliorer(ordreA);

  // ---- 2. on consomme le budget dans l'ordre des A
  const etapes = [];
  let temps = 0;
  let km = 0;
  let usd = 0;
  courant = depart;
  const nonVisites = [];

  for (const { poi } of ordreA) {
    const t = tempsDe(courant, poi);
    const cout = coutMin(poi, t);
    if (temps + cout > budget) {
      nonVisites.push({ id: poi.id, nom: poi.nom, tier: poi.tier });
      continue;
    }
    temps += cout;
    km += t.km;
    usd += t.usd;
    etapes.push({
      id: poi.id,
      nom: poi.nom,
      tier: poi.tier,
      cat: poi.cat,
      coord: poi.coord,
      mode: t.mode,
      trajet_h: Number(t.h.toFixed(2)),
      trajet_km: Math.round(t.km),
      usd: Math.round(t.usd),
      visite_min: visiteMin[poi.cat] ?? 90,
      source: t.source,
      // un segment sans mode viable est marqué : la carte et la timeline doivent le dire,
      // au lieu de dessiner une droite qui prétend être une route
      ...(t.nonRoutable ? { non_routable: true } : {}),
      cumul_h: Number((temps / 60).toFixed(1)),
    });
    surEtape?.(etapes.at(-1), etapes.length, 0);
    courant = poi;
  }

  // ---- 3. les B s'insèrent là où le détour coûte le moins
  const restantsB = [...B];
  while (restantsB.length) {
    let meilleur = null;
    for (const c of restantsB) {
      for (let pos = 0; pos <= etapes.length; pos++) {
        const avant = pos === 0 ? depart : etapes[pos - 1];
        const apres = pos === etapes.length ? arrivee : etapes[pos];
        const detour =
          coutMin(c, tempsDe(avant, c)) + tempsDe(c, apres).h * 60 - tempsDe(avant, apres).h * 60;
        if (temps + detour > budget) continue;
        if (!meilleur || detour < meilleur.detour) meilleur = { poi: c, pos, detour, avant };
      }
    }
    if (!meilleur) break;

    const c = meilleur.poi;
    const t = tempsDe(meilleur.avant, c);
    temps += meilleur.detour;
    km += t.km;
    usd += t.usd;
    etapes.splice(meilleur.pos, 0, {
      id: c.id,
      nom: c.nom,
      tier: c.tier,
      cat: c.cat,
      coord: c.coord,
      mode: t.mode,
      trajet_h: Number(t.h.toFixed(2)),
      trajet_km: Math.round(t.km),
      usd: Math.round(t.usd),
      visite_min: visiteMin[c.cat] ?? 90,
      source: t.source,
      // un segment sans mode viable est marqué : la carte et la timeline doivent le dire,
      // au lieu de dessiner une droite qui prétend être une route
      ...(t.nonRoutable ? { non_routable: true } : {}),
      cumul_h: Number((temps / 60).toFixed(1)),
    });
    surEtape?.(etapes.at(-1), etapes.length, restantsB.length);
    restantsB.splice(restantsB.indexOf(c), 1);
  }

  for (const p of restantsB) nonVisites.push({ id: p.id, nom: p.nom, tier: p.tier });

  // ---- 4. retour à l'aéroport de sortie : il coûte du temps, il doit être compté.
  // S'il ne tient pas dans le budget, on retire des étapes depuis la fin : un itinéraire
  // qui dépasse son propre budget est un plan qu'on ne peut pas exécuter.
  let retour = trajet(etapes.at(-1) ?? depart, arrivee, { profil, matrices, hubs });
  while (temps + retour.h * 60 > budget && etapes.length) {
    const retiree = etapes.pop();
    nonVisites.push({ id: retiree.id, nom: retiree.nom, tier: retiree.tier });
    temps -= (retiree.trajet_h ?? 0) * 60 + (retiree.visite_min ?? 90);
    km -= retiree.trajet_km ?? 0;
    usd -= retiree.usd ?? 0;
    retour = trajet(etapes.at(-1) ?? depart, arrivee, { profil, matrices, hubs });
  }
  temps += retour.h * 60;
  km += retour.km;
  usd += retour.usd;

  return {
    profil,
    jours,
    etapes,
    non_visites: nonVisites,
    total: {
      etapes: etapes.length,
      A: etapes.filter((e) => e.tier === 'A').length,
      B: etapes.filter((e) => e.tier === 'B').length,
      temps_h: Number((temps / 60).toFixed(1)),
      km: Math.round(km),
      usd: Math.round(usd),
      retour_h: Number(retour.h.toFixed(2)),
      retour_mode: retour.mode,
    },
  };
}

/**
 * Borne supérieure de la valeur collectable sous un budget.
 *
 * Relaxation : on trie les POI par valeur/minute de visite seule (sans transport) et on
 * remplit le budget. C'est optimiste par construction — donc une vraie borne supérieure.
 */
export function borneSuperieure({ pois, jours, heuresJour = 9, visiteMin = VISITE_MIN }) {
  const budget = jours * heuresJour * 60;
  const ratios = pois
    .map((p) => ({ v: VALEUR[p.tier] ?? 1, m: visiteMin[p.cat] ?? 90 }))
    .sort((x, y) => y.v / y.m - x.v / x.m);
  let reste = budget;
  let valeur = 0;
  for (const r of ratios) {
    if (r.m > reste) break;
    reste -= r.m;
    valeur += r.v;
  }
  return valeur;
}

/** Valeur totale disponible (tous les POI). */
export const valeurTotale = (pois) => pois.reduce((n, p) => n + (VALEUR[p.tier] ?? 1), 0);

/**
 * Balayage : pour chaque durée de 1 à `max`, la meilleure couverture, jusqu'au plateau.
 */
export function balayer({
  pois,
  entrees,
  sorties,
  max = 45,
  heuresJour = 9,
  profils = Object.keys(PROFILS),
  matrices = {},
  hubs = null,
  surJours = null,
}) {
  const total = valeurTotale(pois);
  const resultats = {};
  for (const profil of profils) {
    const courbe = [];
    let plateau = 0;
    let precedente = -1;
    for (let j = 1; j <= max; j++) {
      const it = construireItineraire({ pois, entrees, sorties, jours: j, heuresJour, profil, matrices, hubs });
      const valeur = it.total.A * VALEUR.A + it.total.B * VALEUR.B;
      const ligne = {
        jours: j,
        A: it.total.A,
        B: it.total.B,
        valeur,
        couverture: Number(((valeur / total) * 100).toFixed(1)),
        km: it.total.km,
        usd: it.total.usd,
        temps_h: it.total.temps_h,
      };
      courbe.push(ligne);
      surJours?.(profil, ligne);

      // plateau : trois jours consécutifs sans gain d'au moins un demi-point
      if (valeur - precedente < 0.5) plateau++;
      else plateau = 0;
      precedente = valeur;
      if (plateau >= 3) break;
    }
    const complet = courbe.find((l) => l.A === pois.filter((p) => p.tier === 'A').length &&
      l.B === pois.filter((p) => p.tier === 'B').length);
    resultats[profil] = {
      courbe,
      jours_plateau: courbe.at(-1).jours,
      jours_A_complet: courbe.find((l) => l.A === pois.filter((p) => p.tier === 'A').length)?.jours ?? null,
      jours_complet: complet?.jours ?? null,
    };
  }
  return resultats;
}

/**
 * Frontière de Pareto des plans possibles.
 *
 * Un benchmark est une **courbe** (jours → couverture → coût), pas une liste. Ce qu'on veut
 * voir, ce sont les plans non dominés : aucun autre plan ne fait mieux sur les trois axes à
 * la fois. Chaque point retenu dit ce qu'il sacrifie — sans cela, deux plans ne sont pas
 * comparables.
 *
 * @param {object} resultats  sortie de `balayer`
 * @param {Array} pois        tous les POI A+B, pour nommer les sacrifiés
 * @returns {Array<{id, profil, jours, couverture, usd, km, A, B, sacrifie: string[]}>}
 */
export function frontierePareto(resultats, pois) {
  const points = [];
  for (const [profil, r] of Object.entries(resultats)) {
    for (const ligne of r.courbe ?? []) {
      points.push({
        id: `${profil}-${ligne.jours}`,
        profil,
        jours: ligne.jours,
        couverture: ligne.couverture,
        A: ligne.A,
        B: ligne.B,
        usd: ligne.usd,
        km: ligne.km,
        temps_h: ligne.temps_h,
      });
    }
  }

  // dominé = un autre plan couvre au moins autant, coûte au plus autant et dure au plus autant
  const dominé = (p, q) =>
    q !== p &&
    q.couverture >= p.couverture &&
    q.usd <= p.usd &&
    q.jours <= p.jours &&
    (q.couverture > p.couverture || q.usd < p.usd || q.jours < p.jours);

  const retenus = points.filter((p) => !points.some((q) => dominé(p, q)));

  // on ne garde qu'un point par (couverture, jours) : le moins cher
  const parCle = new Map();
  for (const p of retenus.sort((a, b) => a.usd - b.usd)) {
    const cle = `${p.couverture}|${p.jours}`;
    if (!parCle.has(cle)) parCle.set(cle, p);
  }

  // On ne nomme pas les sacrifiés ici : les courbes ne portent que des comptes agrégés, et
  // inventer des noms serait pire que de n'en donner aucun. Le plan choisi, lui, est
  // reconstruit avec ses étapes et sa liste `non_visites` réelle.
  return [...parCle.values()]
    .sort((a, b) => b.couverture - a.couverture || a.usd - b.usd || a.jours - b.jours)
    .slice(0, 8)
    .map((p) => ({
      ...p,
      manquants: Math.max(0, pois.length - p.A - p.B),
      complet: p.A + p.B >= pois.length,
    }));
}
