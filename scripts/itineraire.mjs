#!/usr/bin/env node
/**
 * scripts/itineraire.mjs — le chemin et le benchmark de durée.
 *
 *   node scripts/itineraire.mjs --max 45
 *
 * 1. charge les POI A+B publiés ;
 * 2. construit les matrices Valhalla par profil (cache disque) ;
 * 3. balaie les durées de 1 à `max` pour les quatre profils, s'arrête au plateau ;
 * 4. écrit `data/cambodge/itineraire.json` et `runs/<id>/benchmark-itineraire.md`.
 */
import { join, dirname } from 'node:path';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { matrice, disponible, trace } from '../tools/routage.mjs';
import { transportPour, hubLePlusProche } from '../tools/transport.mjs';
import { balayer, construireItineraire, borneSuperieure, valeurTotale, frontierePareto, PROFILS } from '../tools/itineraire.mjs';
import { repartirEnJours } from '../build/jours.mjs';
import { entreesKmzItineraire } from '../build/kmz-itineraire.mjs';
import { zip } from '../build/zip.mjs';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (nom, defaut) => {
  const i = process.argv.indexOf(`--${nom}`);
  return i === -1 ? defaut : process.argv[i + 1];
};

const max = Number(arg('max', 45));
const heuresJour = Number(arg('heures', 9));

// Le master du **pays demandé** : lire `src/master.json` faisait calculer l'itinéraire
// cambodgien pour la Thaïlande, et écraser les plans existants.
const argSlug = (() => {
  const i = process.argv.indexOf('--slug');
  return i === -1 ? null : process.argv[i + 1];
})();
const slugDemande = argSlug ?? 'cambodge';
const cheminMaster = join(RACINE, 'projets', slugDemande, 'master.json');
const master = JSON.parse(
  readFileSync(existsSync(cheminMaster) ? cheminMaster : join(RACINE, 'src', 'master.json'), 'utf8'),
);
// Le transport dépend du pays : une campagne thaïlandaise partait de Phnom Penh (mesuré).
const { AEROPORTS, HUBS, CORRIDORS } = transportPour(master.destination?.slug ?? slug);
const corridor = (de, vers, mode) =>
  CORRIDORS.find(
    (c) =>
      ((c.de === de && c.vers === vers) || (c.de === vers && c.vers === de)) &&
      (!mode || c.mode === mode),
  ) ?? null;

// l'indice dans `points` est indispensable : c'est la clé des matrices Valhalla
const pois = master.pois
  .filter((p) => (p.tier === 'A' || p.tier === 'B') && p.coord)
  .map((p, i) => ({ id: p.id, nom: p.nom, tier: p.tier, cat: p.cat, coord: p.coord, i }));

console.log(`POI A+B : ${pois.length} (A ${pois.filter((p) => p.tier === 'A').length}, B ${pois.filter((p) => p.tier === 'B').length})`);

const st = await disponible();
if (!st) {
  console.error('✗ Valhalla injoignable : docker start poi-valhalla');
  process.exit(1);
}
console.log(`Valhalla ${st.version} — matrices…`);

// points = POI + hubs + aéroports, pour n'appeler le routeur qu'une fois par profil
const points = [
  ...pois.map((p) => p.coord),
  ...HUBS.map((h) => h.coord),
  ...AEROPORTS.map((a) => a.coord),
];
const decalageHubs = pois.length;
const decalageAero = pois.length + HUBS.length;

const cache = join(RACINE, '.cache', 'valhalla', 'matrices');
const t_ok = () => 'routier';
mkdirSync(cache, { recursive: true });

const matrices = {};
for (const profil of ['auto', 'bicycle', 'pedestrian']) {
  const t0 = Date.now();
  let m = [];
  try {
    m = await matrice({ points, profil, cache });
  } catch (e) {
    // une matrice impossible ne doit pas emporter le pays entier : on continue avec ce
    // qu'on a, et le plan le dira (segments non routables plutôt que plantage)
    console.warn(`  ${profil} : matrice indisponible (${e.message})`);
    m = [];
  }
  matrices[profil] = m;
  const paires = m.flat().filter(Boolean).length;
  console.log(`  ${profil.padEnd(11)} ${paires} paires mesurées (${Math.round((Date.now() - t0) / 1000)} s)`);
}
// « taxi » n'a pas de matrice propre : c'est l'auto, avec un coût de chauffeur
matrices.taxi = matrices.auto;

/**
 * Composantes routières : union-find sur les paires que la matrice sait relier. Deux points
 * sans chemin routier entre eux (Bornéo ↔ péninsule malaise) ne peuvent pas être enchaînés
 * en voiture ; le solveur doit alors proposer un vol, pas une ligne droite déguisée.
 */
function composantes(n, matriceAuto) {
  const parent = Array.from({ length: n }, (_, i) => i);
  const trouver = (x) => (parent[x] === x ? x : (parent[x] = trouver(parent[x])));
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (matriceAuto?.[i]?.[j]) {
        const a = trouver(i);
        const b = trouver(j);
        if (a !== b) parent[b] = a;
      }
    }
  }
  return parent.map((_, i) => trouver(i));
}

const compIndex = composantes(points.length, matrices.auto);
for (const p of pois) p.comp = compIndex[p.i];
for (const [k, a] of AEROPORTS.entries()) a.comp = compIndex[decalageAero + k];

const hubs = (coord) => hubLePlusProche(coord);
hubs.corridor = corridor;

// composantes routières : Bornéo et la péninsule malaise ne sont pas reliées par la route

const entrees = AEROPORTS.map((a, k) => ({
  id: a.code,
  nom: a.nom,
  coord: a.coord,
  i: decalageAero + k,
}));
const sorties = entrees;

console.log(`balayage 1→${max} jours × ${Object.keys(PROFILS).length} profils…`);
const t1 = Date.now();
let dernier = 0;
const resultats = balayer({
  pois,
  entrees,
  sorties,
  max,
  heuresJour,
  matrices,
  hubs,
  surJours: (profil, ligne) => {
    if (ligne.jours % 5 === 0 || ligne.jours === 1) {
      console.log(`  ${profil.padEnd(10)} J${String(ligne.jours).padStart(2)} → A ${ligne.A}/${pois.filter((p) => p.tier === 'A').length} · A+B ${ligne.A + ligne.B}/${pois.length} · ${ligne.couverture} %`);
    }
  },
});
console.log(`balayage terminé en ${Math.round((Date.now() - t1) / 1000)} s`);

// itinéraire retenu : le premier jour où A est complet, pour le profil « rapide »
const rapide = resultats.rapide ?? Object.values(resultats)[0];
const joursRetenus = rapide.jours_A_complet ?? rapide.courbe.at(-1).jours;
const itineraire = construireItineraire({
  pois,
  entrees,
  sorties,
  jours: joursRetenus,
  heuresJour,
  profil: 'rapide',
  matrices,
  hubs,
});
// le calendrier : jours et nuits, pour que le plan soit exécutable
// date de départ : par défaut dans un mois (le temps de réserver), ou `--depart AAAA-MM-JJ`
const dateDebut =
  arg('--depart', null) ??
  new Date(Date.now() + 30 * 86400e3).toISOString().slice(0, 10);
const calendrier = repartirEnJours(itineraire.etapes, {
  heuresJour,
  hubs: HUBS.map((h) => ({ nom: h.nom, coord: h.coord })),
  depart: entrees[0].coord,
  dateDebut,
});
itineraire.etapes = calendrier.etapes;
itineraire.jours = calendrier.jours;
// la frontière de Pareto : les plans non dominés, triés par couverture puis coût
const candidats = frontierePareto(resultats, pois);
itineraire.candidats = candidats;
itineraire.jours_retenus = calendrier.jours.length;
itineraire.jours_du_benchmark = joursRetenus;
itineraire.borne_valeur = borneSuperieure({ pois, jours: joursRetenus, heuresJour });
itineraire.valeur_collectee =
  (itineraire.total?.A ?? 0) * 10 + (itineraire.total?.B ?? 0) * 4;
itineraire.valeur_totale = valeurTotale(pois);
itineraire.corridors = true;
itineraire.aeroports = AEROPORTS;

// ---- géométrie : le tracé réel par mode, pour la carte et le KML
const cacheTraces = join(RACINE, '.cache', 'valhalla', 'traces');

/**
 * Réduit une polyligne par Douglas-Peucker. Un tracé routier de 4 000 points pour 20 km
 * ne se voit pas à l'écran : 8 plans × 900 Ko alourdiraient la PWA pour rien.
 */
function simplifier(coords, tolerance = 0.0006) {
  if (coords.length <= 2) return coords;
  const [a, b] = [coords[0], coords.at(-1)];
  let maxDist = 0;
  let index = 0;
  for (let i = 1; i < coords.length - 1; i++) {
    const [x, y] = coords[i];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const norme = Math.hypot(dx, dy) || 1e-9;
    const dist = Math.abs(dy * (x - a[0]) - dx * (y - a[1])) / norme;
    if (dist > maxDist) {
      maxDist = dist;
      index = i;
    }
  }
  if (maxDist <= tolerance) return [a, b];
  const gauche = simplifier(coords.slice(0, index + 1), tolerance);
  const droite = simplifier(coords.slice(index), tolerance);
  return [...gauche.slice(0, -1), ...droite];
}

const simplifierTraces = (features) =>
  features.map((f) => ({
    ...f,
    geometry: {
      ...f.geometry,
      coordinates: simplifier(f.geometry.coordinates).map(([x, y]) => [
        Number(x.toFixed(4)),
        Number(y.toFixed(4)),
      ]),
    },
  }));

async function tracer(it) {
  const segments = [];
  let coordPrecedente = entrees[0].coord;
  for (const etape of it.etapes) {
    const vol = etape.mode === 'avion+accès' || etape.mode === 'bateau+accès' || etape.mode === 'avion';
    let coord = [];
    if (vol) {
      // un vol ne suit aucune route : la ligne droite est la seule vérité disponible
      coord = [coordPrecedente, etape.coord];
    } else {
      const t = await trace({ points: [coordPrecedente, etape.coord], profil: 'auto', cache: cacheTraces });
      coord = t?.coordonnees?.length ? t.coordonnees : [coordPrecedente, etape.coord];
    }
    segments.push({
      type: 'Feature',
      properties: {
        mode: etape.mode,
        vers: etape.nom,
        tier: etape.tier,
        km: etape.trajet_km,
        h: etape.trajet_h,
        usd: etape.usd,
        jour: etape.jour ?? null,
        geometrie: vol ? 'vol d’oiseau' : 'routier',
      },
      geometry: { type: 'LineString', coordinates: coord },
    });
    coordPrecedente = etape.coord;
  }
  const retour = await trace({ points: [coordPrecedente, sorties[0].coord], profil: 'auto', cache: cacheTraces });
  segments.push({
    type: 'Feature',
    properties: {
      mode: it.total.retour_mode,
      vers: `retour ${sorties[0].nom}`,
      tier: 'sortie',
      km: Math.round(it.total.retour_h * 60),
      h: it.total.retour_h,
      geometrie: 'routier',
    },
    geometry: {
      type: 'LineString',
      coordinates: retour?.coordonnees?.length ? retour.coordonnees : [coordPrecedente, sorties[0].coord],
    },
  });
  return segments;
}

console.log('tracés…');
const segments = await tracer(itineraire);
console.log(`  ${segments.length} segments tracés`);

// ---- les plans de la frontière, pré-calculés : la carte et la page d'étude les lisent
//      directement. Un plan calculé à la demande ne marcherait pas sur le site publié.
const dirPlans = join(RACINE, 'data', master.destination.slug, 'plans');
mkdirSync(dirPlans, { recursive: true });
const plans = [];
for (const c of candidats) {
  const [profil, joursTexte] = c.id.split('-');
  const jours = Number(joursTexte);
  const it = construireItineraire({ pois, entrees, sorties, jours, heuresJour, profil, matrices, hubs });
  const cal = repartirEnJours(it.etapes, {
    heuresJour,
    hubs: HUBS.map((h) => ({ nom: h.nom, coord: h.coord })),
    depart: entrees[0].coord,
    dateDebut,
  });
  it.etapes = cal.etapes;
  it.jours = cal.jours;

  // les modes réellement utilisés, agrégés : le tableau du plan doit les montrer
  const parMode = {};
  for (const e of it.etapes) parMode[e.mode] = (parMode[e.mode] ?? 0) + 1;
  const modes = Object.entries(parMode)
    .sort((a, b) => b[1] - a[1])
    .map(([m]) => m);

  // un plan qui compte des segments non routables n'est pas exécutable : il reste affiché
  // comme information, mais ne peut pas devenir le plan retenu
  const nonRoutables = it.etapes.filter((e) => e.non_routable).length;
  const taux = it.etapes.length ? nonRoutables / it.etapes.length : 0;
  const executable = taux <= 0.10;

  const segs = simplifierTraces(await tracer(it));
  writeFileSync(
    join(dirPlans, `${c.id}.geojson`),
    JSON.stringify({ type: 'FeatureCollection', features: segs }),
  );

  plans.push({
    id: c.id,
    profil: c.profil,
    // `jours` est le chiffre du benchmark (celui qu'on choisit) ; le calendrier peut en
    // compter davantage, parce qu'il découpe en journées de 9 h. Les deux sont affichés.
    jours,
    jours_calendrier: cal.jours.length,
    couverture: c.couverture,
    manquants: c.manquants,
    complet: c.complet,
    usd: it.total.usd,
    km: it.total.km,
    temps_h: it.total.temps_h,
    etapes: it.etapes.length,
    A: it.total.A,
    B: it.total.B,
    modes,
    non_routables: nonRoutables,
    taux_non_routable: Number(taux.toFixed(3)),
    executable,
    // modèle v2 : les journées portent leurs étapes (heures, mode, coût), pas un compte
    jours_detail: cal.jours.map((j) => ({
      jour: j.jour,
      ...(j.date ? { date: j.date, date_lisible: j.date_lisible } : {}),
      ...(j.nuit ? { nuit: j.nuit } : {}),
      budget_min: j.budget_min,
      etapes: j.etapes,
      totaux: j.totaux,
    })),
  });
  console.log(`  plan ${c.id} : ${segs.length} segments, ${jours} j (${cal.jours.length} journées)`);
}
// Le plan « principal » est celui du benchmark, construit pas à pas : ses segments ont été
// routés un par un. Les plans de la frontière repartent d'un itinéraire recalculé par durée,
// et certains de leurs tronçons sortent non routables. On garde donc le principal comme
// référence quand il est plus propre, au lieu d'afficher un tracé dégradé.
{
  const tauxPrincipal = itineraire.etapes.length
    ? (itineraire.etapes.filter((e) => e.non_routable).length / itineraire.etapes.length)
    : 1;
  const tauxMeilleur = plans[0]?.taux_non_routable ?? 1;
  if (tauxPrincipal < tauxMeilleur) {
    // `segments` est le tracé fraîchement calculé de ce run ; `itineraire.geojson` sur disque
    // est encore celui du run précédent à cet instant (mesuré : 55 segments périmés)
    const geoPrincipal = { type: 'FeatureCollection', features: simplifierTraces(segments) };
    writeFileSync(
      join(dirPlans, `principal.geojson`),
      JSON.stringify(geoPrincipal),
    );
    plans.unshift({
      id: 'principal',
      profil: itineraire.profil ?? 'rapide',
      jours: itineraire.jours_du_benchmark ?? joursRetenus,
      jours_calendrier: itineraire.jours_retenus,
      couverture:
        itineraire.total?.A === pois.filter((p) => p.tier === 'A').length
          ? Object.keys(itineraire.non_visites ?? {}).length === 0
            ? 100
            : plans[0]?.couverture ?? 0
          : plans[0]?.couverture ?? 0,
      manquants: plans[0]?.manquants ?? 0,
      complet: plans[0]?.complet ?? false,
      usd: itineraire.total.usd,
      km: itineraire.total.km,
      temps_h: itineraire.total.temps_h,
      etapes: itineraire.etapes.length,
      A: itineraire.total.A,
      B: itineraire.total.B,
      modes: [...new Set(itineraire.etapes.map((e) => e.mode))].filter(Boolean),
      non_routables: itineraire.etapes.filter((e) => e.non_routable).length,
      taux_non_routable: Number(tauxPrincipal.toFixed(3)),
      executable: tauxPrincipal <= 0.1,
      jours_detail: itineraire.jours,
    });
    console.log(
      `  plan principal : ${itineraire.etapes.length} segments · ` +
        `non routables ${itineraire.etapes.filter((e) => e.non_routable).length}`,
    );
  }
}

// le plan retenu : le plus complet et le plus court **parmi les exécutables**
if (candidats.length) {
  const executables = plans.filter((p) => p.executable !== false);
  const meilleur =
    [...(executables.length ? executables : plans)].sort(
      (a, b) => (b.couverture ?? 0) - (a.couverture ?? 0) || a.jours - b.jours,
    )[0] ?? candidats[0];
  itineraire.candidat_retenu = meilleur.id;
  // le retenu passe en tête : la carte lit `plans[0]` pour le tracé affiché
  plans.sort((a, b) => (a.id === meilleur.id ? -1 : b.id === meilleur.id ? 1 : 0));
  console.log(
    `frontière : ${candidats.length} plans · retenu ${meilleur.id} (${meilleur.couverture} %, ` +
      `${meilleur.jours} j)${meilleur.executable === false ? ' — faute d’exécutable' : ''}`,
  );
}

// un plan sans étape n'est pas un plan : on ne publie pas une coquille vide
const plansUtiles = plans.filter((p) => (p.etapes ?? 0) > 0 && (p.jours ?? 0) > 0);
if (plansUtiles.length !== plans.length) {
  console.warn(`  ${plans.length - plansUtiles.length} plan(s) vide(s) écarté(s)`);
}

writeFileSync(
  join(RACINE, 'data', master.destination.slug, 'plans.json'),
  JSON.stringify(
    {
      version: '1.1',
      slug: master.destination.slug,
      date_debut: dateDebut,
      plans: plansUtiles,
      ...(plansUtiles.length ? {} : { motif: 'aucun itinéraire calculable avec ces données' }),
    },
    null,
    1,
  ),
);

// la carte lit `data/<slug>/itineraire.geojson` pour le plan retenu : sans cette copie,
// l'onglet « Itinéraire » annonçait « aucun tracé calculé » sur quatre pays sur cinq
{
  const retenu = plans[0];
  if (retenu) {
    const geo = JSON.parse(
      readFileSync(join(RACINE, 'data', master.destination.slug, 'plans', `${retenu.id}.geojson`), 'utf8'),
    );
    writeFileSync(
      join(RACINE, 'data', master.destination.slug, 'itineraire.geojson'),
      JSON.stringify(geo),
    );
    console.log(`  itineraire.geojson ← plan ${retenu.id} (${geo.features?.length ?? 0} segments)`);
  }
}

mkdirSync(join(RACINE, 'kml'), { recursive: true });
const dossierKml = join(RACINE, 'kml');

// ---- un KMZ par plan : choisir « aventure · 32 j » doit donner son propre tracé à emporter
for (const plan of plans) {
  const geo = JSON.parse(
    readFileSync(join(RACINE, 'data', master.destination.slug, 'plans', `${plan.id}.geojson`), 'utf8'),
  );
  const itPlan = {
    etapes: itineraire.etapes,
    jours: plan.jours_detail,
    total: itineraire.total,
  };
  const entrees = entreesKmzItineraire(itPlan, geo.features);
  writeFileSync(
    join(dossierKml, `itineraire-${master.destination.slug}-${plan.id}.kmz`),
    zip(entrees, { epoch: 0 }),
  );
}
console.log(`  KMZ par plan : ${plans.length}`);

// ---- KMZ de l'itinéraire : une liste par jour, pour Organic Maps
const traceJours = segments.map((seg, i) => ({
  ...seg,
  properties: { ...seg.properties, jour: itineraire.etapes[i]?.jour ?? 1 },
}));
const entreesItineraire = entreesKmzItineraire(itineraire, traceJours);
writeFileSync(join(dossierKml, `itineraire-${master.destination.slug}.kmz`), zip(entreesItineraire, { epoch: 0 }));
console.log(`  KMZ itinéraire : ${entreesItineraire.length} jour(s)`);

const sortie = {
  genere_le: new Date().toISOString().slice(0, 10),
  slug: master.destination.slug,
  jours_retenus: joursRetenus,
  heures_par_jour: heuresJour,
  profils: resultats,
  itineraire,
};
mkdirSync(join(RACINE, 'data', master.destination.slug), { recursive: true });
writeFileSync(join(RACINE, 'data', master.destination.slug, 'itineraire.json'), JSON.stringify(sortie, null, 1));

// rapport lisible
const lignes = [];
lignes.push('# Benchmark de durée — itinéraire');
lignes.push('');
lignes.push(`${pois.length} points A+B, ${heuresJour} h utiles par jour, entrée et sortie par aéroport.`);
lignes.push('');
lignes.push('| Profil | Jours A complet | Jours 100 % | Plateau |');
lignes.push('|---|---|---|---|');
for (const [nom, r] of Object.entries(resultats)) {
  lignes.push(`| ${PROFILS[nom].nom} | ${r.jours_A_complet ?? '—'} | ${r.jours_complet ?? '—'} | ${r.jours_plateau} |`);
}
lignes.push('');
for (const [nom, r] of Object.entries(resultats)) {
  lignes.push(`## ${PROFILS[nom].nom}`);
  lignes.push('');
  lignes.push('| Jours | A | B | Couverture | km | USD |');
  lignes.push('|---|---|---|---|---|---|');
  for (const l of r.courbe) lignes.push(`| ${l.jours} | ${l.A} | ${l.B} | ${l.couverture} % | ${l.km} | ${l.usd} |`);
  lignes.push('');
}
const dossierRun = join(RACINE, 'runs', `itineraire-${sortie.genere_le}`);
mkdirSync(dossierRun, { recursive: true });
writeFileSync(join(dossierRun, 'benchmark-itineraire.md'), lignes.join('\n'));

console.log('');
console.log(`itinéraire retenu : ${itineraire.jours_retenus} jours calendaires (A complet dès J${joursRetenus}), ${itineraire.total.etapes} étapes, ${itineraire.total.km} km, ${itineraire.total.usd} $`);
console.log(`valeur collectée ${itineraire.total.A * 10 + itineraire.total.B * 4} / borne ${itineraire.borne_valeur} (total disponible ${itineraire.valeur_totale})`);
console.log(`→ data/${master.destination.slug}/itineraire.json`);
console.log(`→ runs/itineraire-${sortie.genere_le}/benchmark-itineraire.md`);
