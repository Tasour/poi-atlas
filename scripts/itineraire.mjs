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
import { AEROPORTS, HUBS, hubLePlusProche, corridor } from '../tools/transport.mjs';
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

const master = JSON.parse(readFileSync(join(RACINE, 'src', 'master.json'), 'utf8'));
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
  const m = await matrice({ points, profil, cache });
  matrices[profil] = m;
  const paires = m.flat().filter(Boolean).length;
  console.log(`  ${profil.padEnd(11)} ${paires} paires mesurées (${Math.round((Date.now() - t0) / 1000)} s)`);
}
// « taxi » n'a pas de matrice propre : c'est l'auto, avec un coût de chauffeur
matrices.taxi = matrices.auto;

const hubs = (coord) => hubLePlusProche(coord);
hubs.corridor = corridor;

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
const calendrier = repartirEnJours(itineraire.etapes, {
  heuresJour,
  hubs: HUBS.map((h) => ({ nom: h.nom, coord: h.coord })),
  depart: entrees[0].coord,
});
itineraire.etapes = calendrier.etapes;
itineraire.jours = calendrier.jours;
// la frontière de Pareto : les plans non dominés, triés par couverture puis coût
const candidats = frontierePareto(resultats, pois);
itineraire.candidats = candidats;
if (candidats.length) {
  const meilleur = candidats[0];
  itineraire.candidat_retenu = meilleur.id;
  console.log(
    `frontière : ${candidats.length} plans non dominés · meilleur ${meilleur.couverture} % en ` +
      `${meilleur.jours} j pour ${meilleur.usd} $`,
  );
}

itineraire.jours_retenus = calendrier.jours.length;
itineraire.jours_du_benchmark = joursRetenus;
itineraire.borne_valeur = borneSuperieure({ pois, jours: joursRetenus, heuresJour });
itineraire.valeur_totale = valeurTotale(pois);
itineraire.corridors = true;
itineraire.aeroports = AEROPORTS;

// ---- géométrie : le tracé réel par mode, pour la carte et le KML
console.log('tracés…');
const cacheTraces = join(RACINE, '.cache', 'valhalla', 'traces');
const segments = [];
let precedent = entrees.find((e) => e.coord) ?? entrees[0];
let coordPrecedente = entrees[0].coord;

for (const etape of itineraire.etapes) {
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
      geometrie: vol ? 'vol d’oiseau' : t_ok(cacheTraces),
    },
    geometry: { type: 'LineString', coordinates: coord },
  });
  coordPrecedente = etape.coord;
}
const retourTrace = await trace({ points: [coordPrecedente, sorties[0].coord], profil: 'auto', cache: cacheTraces });
segments.push({
  type: 'Feature',
  properties: { mode: itineraire.total.retour_mode, vers: `retour ${sorties[0].nom}`, tier: 'sortie', km: Math.round(itineraire.total.retour_h * 60), h: itineraire.total.retour_h, geometrie: 'routier' },
  geometry: { type: 'LineString', coordinates: retourTrace?.coordonnees?.length ? retourTrace.coordonnees : [coordPrecedente, sorties[0].coord] },
});

writeFileSync(
  join(RACINE, 'data', master.destination.slug, 'itineraire.geojson'),
  JSON.stringify({ type: 'FeatureCollection', features: segments }),
);
console.log(`  ${segments.length} segments tracés`);

// ---- KMZ de l'itinéraire : une liste par jour, pour Organic Maps
const traceJours = segments.map((seg, i) => ({
  ...seg,
  properties: { ...seg.properties, jour: itineraire.etapes[i]?.jour ?? 1 },
}));
const entreesItineraire = entreesKmzItineraire(itineraire, traceJours);
const dossierKml = join(RACINE, 'kml');
mkdirSync(dossierKml, { recursive: true });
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
