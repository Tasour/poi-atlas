#!/usr/bin/env node
// Construit un voyage daté, multi-pays, le long d'un couloir.
//
//   node scripts/voyage.mjs --slug kl-bkk-kh \
//     --depart "Kuala Lumpur" --le 2027-01-03 \
//     --leg "Bangkok>route" --leg "Phnom Penh>avion" \
//     --retour 2027-02-04
//
// Chaque `--leg` est « destination>mode ». Le premier tronçon part du départ.
import fs from 'node:fs';
import path from 'node:path';
import { readFileSync, writeFileSync } from 'node:fs';
const lireJson = (f, def = null) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return def; } };
const ecrireJson = (f, o) => writeFileSync(f, JSON.stringify(o, null, 2) + '\n');
import { trace } from '../tools/routage.mjs';
import { transportPour } from '../tools/transport.mjs';
import {
  haversine, selectionner, ordonnerLeLong, ordonnerPlusProcheVoisin,
  decouperJours, allouer, dateFr, ajouterJours,
} from '../tools/voyage.mjs';

const arg = (nom, def = null) => {
  const i = process.argv.indexOf(`--${nom}`);
  return i > 0 ? process.argv[i + 1] : def;
};
const args = (nom) => process.argv.reduce((a, v, i) => (v === `--${nom}` ? [...a, process.argv[i + 1]] : a), []);

const RACINE = path.resolve(import.meta.dirname, '..');
const slug = arg('slug', 'voyage');
const departNom = arg('depart', 'Kuala Lumpur');
const dateDebut = arg('le', '2027-01-03');
const dateFin = arg('retour', '2027-02-04');
const couloirKm = Number(arg('couloir', 60));
const rayonA = Number(arg('rayon', 50));
const detourA = Number(arg('detour', 20));

const jambes = args('leg').map((v) => {
  const [vers, mode = 'route'] = v.split('>');
  return { vers: vers.trim(), mode: mode.trim() };
});
if (!jambes.length) {
  console.error('✗ au moins un --leg "Ville>mode" est requis');
  process.exit(1);
}

// ---- résolution des villes -------------------------------------------------
const pays = ['malaisie', 'thailande', 'cambodge', 'vietnam', 'laos'];
const projet = (p) => lireJson(path.join(RACINE, 'projets', p, 'projet.json'), null);

const villeParNom = (nom, paysFiltre = pays) => {
  const cible = nom.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  for (const p of paysFiltre) {
    for (const h of transportPour(p).HUBS ?? []) {
      const n = h.nom.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      if (n === cible || n.includes(cible) || cible.includes(n)) return { nom: h.nom, coord: h.coord, pays: p };
    }
  }
  return null;
};

const resoudre = async (nom) => {
  const local = villeParNom(nom);
  if (local) return { ...local, source: 'table-locale' };
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(nom)}`;
  const r = await fetch(url, { headers: { 'User-Agent': 'poi-atlas/1.0 (usage personnel)' } });
  const j = await r.json();
  if (!j?.[0]) return null;
  return {
    nom: j[0].display_name.split(',')[0],
    coord: [Number(j[0].lon), Number(j[0].lat)],
    pays: null,
    source: 'nominatim',
  };
};

const depart = await resoudre(departNom);
if (!depart) { console.error(`✗ ville de départ introuvable : ${departNom}`); process.exit(1); }

const etapes = [depart];
for (const j of jambes) {
  const v = await resoudre(j.vers);
  if (!v) { console.error(`✗ ville introuvable : ${j.vers}`); process.exit(1); }
  etapes.push({ ...v, mode: j.mode });
}

// ---- couloir : tracé réel de chaque tronçon --------------------------------
const cache = path.join(RACINE, '.cache', 'voyage');
fs.mkdirSync(cache, { recursive: true });

const traceOuCache = async (a, b, profil = 'auto') =>
  trace({ points: [a, b], profil, cache });

const ligne = [];
const tronconsGeo = [];
const tronconsSeg = [];
const troncons = [];
for (let i = 1; i < etapes.length; i++) {
  const a = etapes[i - 1], b = etapes[i];
  const km = haversine(a.coord, b.coord);
  if (b.mode === 'avion') {
    // un vol n'a pas de corridor terrestre : la ligne droite entre les villes ne doit
    // jamais servir à sélectionner des lieux
    troncons.push({ de: a.nom, vers: b.nom, mode: 'avion', km: Math.round(km), h: 1.2 + km / 700, usd: 60 + km * 0.09, source: 'liaison aérienne (estimation)' });
    continue;
  }
  const t = await traceOuCache(a.coord, b.coord);
  const coords = t?.coordonnees?.length ? t.coordonnees : [a.coord, b.coord];
  tronconsSeg.push(coords);
  for (const c of coords) { ligne.push(c); tronconsGeo.push(c); }
  troncons.push({
    de: a.nom, vers: b.nom, mode: 'route',
    km: Math.round(t?.km ?? km), h: Number(((t?.s ? t.s / 3600 : km / 55)).toFixed(1)),
    usd: Math.round((t?.km ?? km) * 0.12),
    source: t?.coordonnees?.length ? 'valhalla' : 'estimation',
  });
}

// ---- vivier : tous les pays traversés --------------------------------------
const paysTraverses = [...new Set(etapes.map((e) => e.pays).filter(Boolean))];
if (!paysTraverses.length) { console.error('✗ impossible de déterminer les pays'); process.exit(1); }

const pool = [];
for (const p of paysTraverses) {
  const m = lireJson(path.join(RACINE, 'projets', p, 'master.json'), null);
  if (!m) continue;
  const poi = Array.isArray(m) ? m : (m.pois ?? m.poi ?? []);
  for (const x of poi) pool.push({ ...x, pays: p });
}
console.log(`vivier : ${pool.length} lieux sur ${paysTraverses.join(', ')}`);

const dernierPays = etapes.at(-1).pays ?? paysTraverses[paysTraverses.length - 1];

// ---- sélection le long du couloir -----------------------------------------
// Les pays traversés EN ROUTE sont filtrés par le couloir ; le pays d'arrivée ne l'est pas
// (on y arrive en avion, il n'y a pas de couloir routier à longer).
const sel = selectionner(pool.filter((p) => p.pays !== dernierPays), ligne, { couloirKm, rayonA, detourA });
const A = sel.retenus.filter((p) => p.tier === 'A').length;
const B = sel.retenus.filter((p) => p.tier === 'B').length;
console.log(`couloir ${couloirKm} km : ${sel.retenus.length} retenus (A ${A}, B ${B}) · ${sel.hors_couloir} hors couloir`);

// Compose un planning qui TIENT dans le budget : les A d'abord, puis les B un à un.
const composer = (listeA, listeB, depart, joursMax, ordonner) => {
  let liste = ordonner(listeA);
  const joursA = decouperJours(liste, { depart }).length;
  if (joursA > joursMax) {
    const gardes = liste.slice(0, Math.max(1, Math.round((liste.length * joursMax) / joursA)));
    return { liste: gardes, sacrifieA: liste.slice(gardes.length), sacrifieB: listeB };
  }
  const ecartes = [];
  for (const b of ordonner(listeB)) {
    const essai = ordonner([...liste, b]);
    if (decouperJours(essai, { depart }).length <= joursMax) liste = essai;
    else ecartes.push(b);
  }
  return { liste, sacrifieA: [], ecartes };
};

// ---- sélection -------------------------------------------------------------
const joursTotal = Math.round((new Date(`${dateFin}T12:00:00Z`) - new Date(`${dateDebut}T12:00:00Z`)) / 86400000) + 1;
const transitJours = 0; // absorbé par les journées de visite du couloir
const volJours = troncons.filter((t) => t.mode === 'avion').length;
const alloc = allouer({ joursTotal, transitJours, volJours, reposTousLes: 7 });

const poolFin = pool.filter((p) => p.pays === dernierPays && Array.isArray(p.coord));
const finA = poolFin.filter((p) => p.tier === 'A');
const finB = poolFin.filter((p) => p.tier === 'B' && finA.some((a) => haversine(a.coord, p.coord) <= rayonA));

const corridorA = sel.retenus.filter((p) => p.tier === 'A');
const corridorB = sel.retenus.filter((p) => p.tier === 'B');

// le pays d'arrivée garde de quoi couvrir ses A ; le couloir prend le reste
const joursFinA = decouperJours(ordonnerPlusProcheVoisin(finA, etapes.at(-1).coord), { depart: etapes.at(-1).coord }).length;
const budgetCouloir = Math.max(1, alloc.visites - Math.min(joursFinA, alloc.visites - 1));

const cc = composer(corridorA, corridorB, depart.coord, budgetCouloir, ordonnerLeLong);
const joursCouloir = decouperJours(cc.liste, { depart: depart.coord });
const ff = composer(finA, finB, etapes.at(-1).coord, Math.max(1, alloc.visites - joursCouloir.length), (l) => ordonnerPlusProcheVoisin(l, etapes.at(-1).coord));
const joursFin = decouperJours(ff.liste, { depart: etapes.at(-1).coord });

// ---- planning --------------------------------------------------------------
const jours = [];
let d = dateDebut;
const pousser = (j) => {
  jours.push({ ...j, date: d, libelle: dateFr(d) });
  d = ajouterJours(d, 1);
};

pousser({ type: 'arrivee', titre: `Arrivée à ${depart.nom}`, mode: null, km: 0, h: 0, etapes: [], nuit: depart.nom });

// l'ordre du voyage : route, visites du couloir, puis vol, puis pays d'arrivée
const tronconsRoute = troncons.filter((t) => t.mode === 'route');
const tronconsVol = troncons.filter((t) => t.mode === 'avion');

const poserTransit = (t) => {
  const n = t.mode === 'route' ? Math.ceil(t.h / 9) : 1;
  for (let i = 0; i < n; i++) {
    pousser({
      type: 'transit',
      titre: `${t.de} → ${t.vers}${n > 1 ? ` (${i + 1}/${n})` : ''}`,
      mode: t.mode, km: Math.round(t.km / n), h: Number((t.h / n).toFixed(1)),
      etapes: [], nuit: i === n - 1 ? t.vers : null,
    });
  }
};

// les journées de visite le long du couloir absorbent la route (le km est compté par jour) :
// un tronçon routier n'a de jour de transit propre que s'il ne traverse aucun lieu retenu
const corridorVide = joursCouloir.length === 0;
if (corridorVide) for (const t of tronconsRoute) poserTransit(t);

const poserVisites = (liste, reposTousLes) => {
  liste.forEach((j, i) => {
    if (i > 0 && i % reposTousLes === 0) {
      pousser({ type: 'repos', titre: 'jour de repos', mode: null, km: 0, h: 0, etapes: [], nuit: j.etapes[0]?.nom ?? null });
    }
    pousser({
      type: 'visites',
      titre: j.etapes.map((e) => e.nom).slice(0, 3).join(' · ') + (j.etapes.length > 3 ? ' …' : ''),
      mode: 'mixte', km: Math.round(j.km), h: Number(j.h.toFixed(1)),
      etapes: j.etapes.map((e) => ({ id: e.id, nom: e.nom, tier: e.tier, km: Math.round(e.km ?? 0), pourquoi: e._pourquoi })),
      nuit: j.etapes.at(-1)?.nom ?? null,
    });
  });
};

poserVisites(joursCouloir, 7);
for (const t of tronconsVol) poserTransit(t);
poserVisites(joursFin, 7);

// ---- sortie ----------------------------------------------------------------
const couverts = [...new Map(jours.flatMap((j) => j.etapes ?? []).map((e) => [e.id, e])).values()];
const idsCouverts = new Set(couverts.map((e) => e.id));
const aTotal = [...corridorA, ...finA];
const aSacrifies = aTotal.filter((p) => !idsCouverts.has(p.id));
const byId = new Map(pool.map((p) => [p.id, p]));

const plan = {
  version: '1.1',
  slug,
  depart: { nom: depart.nom, date: dateDebut },
  arrivee: { nom: etapes.at(-1).nom, date: dateFin },
  joursTotal,
  allocation: alloc,
  troncons,
  waypoints: etapes.map((e, i) => ({ nom: e.nom, coord: e.coord, mode: e.mode ?? 'depart', rang: i + 1 })),
  pays: paysTraverses,
  selection: { couloir_km: couloirKm, rayon_a_km: rayonA, retenus: sel.retenus.length + finA.length, a: aTotal.length, b: sel.retenus.filter((p) => p.tier === 'B').length + finB.length, hors_couloir: sel.hors_couloir },
  couverture: {
    etapes: couverts.length,
    a_couverts: aTotal.length - aSacrifies.length,
    a_total: aTotal.length,
    a_sacrifies: aSacrifies.map((p) => ({ id: p.id, nom: p.nom, pays: p.pays })),
    jours_produits: jours.length,
    decalage_jours: jours.length - joursTotal,
  },
  jours,
};

const geojson = {
  type: 'FeatureCollection',
  features: jours.filter((j) => (j.etapes ?? []).length >= 1).map((j) => ({
    type: 'Feature',
    properties: { jour: j.date, libelle: j.libelle, km: j.km, mode: j.mode },
    geometry: { type: 'LineString', coordinates: j.etapes.map((e) => byId.get(e.id)?.coord).filter(Boolean) },
  })).filter((f) => f.geometry.coordinates.length >= 2),
};

const points = {
  type: 'FeatureCollection',
  features: couverts.map((e) => ({
    type: 'Feature',
    properties: { nom: e.nom, tier: e.tier ?? byId.get(e.id)?.tier ?? 'C', pourquoi: e.pourquoi ?? '' },
    geometry: { type: 'Point', coordinates: byId.get(e.id)?.coord },
  })).filter((f) => Array.isArray(f.geometry.coordinates)),
};

const traceLigne = {
  type: 'FeatureCollection',
  features: tronconsGeo.length
    ? [{ type: 'Feature', properties: { mode: 'route' }, geometry: { type: 'LineString', coordinates: tronconsGeo } }]
    : [],
};

const certificat = {
  complet: aSacrifies.length === 0 && jours.length <= joursTotal + 1,
  lignes: [
    { nom: 'A du trajet couverts', valeur: `${aTotal.length - aSacrifies.length}/${aTotal.length}`, ok: aSacrifies.length === 0, type: 'bloquant' },
    { nom: 'planning dans la fenêtre', valeur: `${jours.length} j pour ${joursTotal} j`, ok: jours.length <= joursTotal + 1, type: 'bloquant' },
    { nom: 'tronçons tracés', valeur: `${troncons.filter((t) => t.source === 'valhalla').length}/${troncons.length}`, ok: true, type: 'source' },
  ],
  angles_morts: [
    `${cc.ecartes.length + ff.ecartes.length} B non placés faute de jours`,
    `${sel.hors_couloir} lieux hors du couloir de ${couloirKm} km`,
    'frontière thaïlando-cambodgienne : risque signalé, traversée en avion',
  ],
};

const dossier = path.join(RACINE, 'projets', 'voyages', slug);
const publie = path.join(RACINE, 'data', 'voyages', slug);
fs.mkdirSync(dossier, { recursive: true });
fs.mkdirSync(publie, { recursive: true });
ecrireJson(path.join(dossier, 'voyage.json'), { slug, depart: departNom, date_debut: dateDebut, date_fin: dateFin, jambes, couloir_km: couloirKm, rayon_a_km: rayonA, detour_min: detourA, pays: paysTraverses });
for (const f of ['plan.json', 'plan.geojson', 'trace.geojson', 'points.geojson', 'certificat.json']) {
  ecrireJson(path.join(dossier, f), { 'plan.json': plan, 'plan.geojson': geojson, 'trace.geojson': traceLigne, 'points.geojson': points, 'certificat.json': certificat }[f]);
  ecrireJson(path.join(publie, f), { 'plan.json': plan, 'plan.geojson': geojson, 'trace.geojson': traceLigne, 'points.geojson': points, 'certificat.json': certificat }[f]);
}

// ---- fichiers au format de la carte : le voyage se lit avec les mêmes composants
const MAPE = { malaisie: 'Malaysia', thailande: 'Thailand', cambodge: 'Cambodia', vietnam: 'Vietnam', laos: 'Laos' };
const bbox = (() => {
  const lons = tronconsGeo.map((c) => c[0]);
  const lats = tronconsGeo.map((c) => c[1]);
  return [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)];
})();

const poiLite = {
  version: '1.0',
  slug,
  genere_le: new Date().toISOString().slice(0, 10),
  nom: `${depart.nom} → ${etapes.at(-1).nom}`,
  nom_en: paysTraverses.map((p2) => MAPE[p2] ?? p2),
  bbox,
  tiers: {
    A: couverts.filter((e) => e.tier === 'A').length,
    B: couverts.filter((e) => e.tier === 'B').length,
    C: couverts.filter((e) => e.tier === 'C').length,
  },
  pois: couverts.map((e) => {
    const src = byId.get(e.id) ?? {};
    return {
      id: e.id,
      nom: e.nom,
      ...(src.cat ? { cat: src.cat } : {}),
      tier: e.tier ?? src.tier,
      coord: src.coord,
      ...(src.resume ? { resume: src.resume } : {}),
      ...(src.media ? { media: src.media } : {}),
    };
  }).filter((x) => Array.isArray(x.coord)),
};

const meta = {
  version: '1.0', nom: poiLite.nom, nom_en: poiLite.nom_en, bbox,
  genere_le: poiLite.genere_le, tiers: poiLite.tiers,
  type: 'voyage', slug,
};

// l'itinéraire au format attendu par la carte : une liste d'étapes datées et un tracé par mode
const etapesIti = [];
let cumul = 0;
for (const j of jours) for (const e of j.etapes ?? []) {
  const src = byId.get(e.id) ?? {};
  const km = e.km ?? 0;
  cumul += km;
  etapesIti.push({
    id: e.id, nom: e.nom, tier: e.tier ?? src.tier, cat: src.cat ?? 'inconnu',
    coord: src.coord, mode: 'route', trajet_h: km / 55, trajet_km: km, usd: Math.round(km * 0.12),
    visite_min: 90, source: 'voyage', cumul_h: 0, jour: jours.indexOf(j) + 1, date: j.date,
  });
}

const itineraire = {
  genere_le: poiLite.genere_le, slug, jours_retenus: jours.length, heures_par_jour: 9,
  profils: {
    voyage: { libelle: 'Voyage daté', jours, couverture: 100, etapes: etapesIti.length },
  },
  itineraire: {
    profil: 'voyage', jours: dateDebut,
    etapes: etapesIti,
    non_visites: aSacrifies.map((p2) => ({ id: p2.id, nom: p2.nom, tier: 'A' })),
    total: {
      etapes: etapesIti.length, A: couverts.filter((e) => e.tier === 'A').length,
      B: couverts.filter((e) => e.tier === 'B').length,
      temps_h: jours.reduce((s2, j) => s2 + (j.h ?? 0), 0),
      km: Math.round(cumul), usd: Math.round(cumul * 0.12 + troncons.filter((t) => t.mode === 'avion').length * 110),
    },
    candidats: [{ id: 'voyage', profil: 'voyage', jours: jours.length, couverture: 100,
      A: couverts.filter((e) => e.tier === 'A').length, B: couverts.filter((e) => e.tier === 'B').length,
      usd: Math.round(cumul * 0.12), km: Math.round(cumul), manquants: aSacrifies.length,
      complet: aSacrifies.length === 0 }],
    jours_retenus: jours.length, jours_du_benchmark: jours.length,
    jours_detail: jours.map((j) => ({ date: j.date, libelle: j.libelle, type: j.type, titre: j.titre,
      mode: j.mode, km: j.km, h: j.h, nuit: j.nuit, etapes: (j.etapes ?? []).map((e) => e.nom) })),
  },
};

const featTrace = (mode, coords, props) => ({
  type: 'Feature',
  properties: { mode, ...props },
  geometry: { type: 'LineString', coordinates: coords },
});

const itiGeo = {
  type: 'FeatureCollection',
  features: [
    // découpé par tronçon : un segment rouge continu entre KL et Bangkok ferait croire à une
    // seule route alors que le plan traverse plusieurs pays à des jours différents
    ...troncons.filter((t) => t.mode === 'route').map((t, i) => featTrace('voiture', tronconsSeg[i] ?? [], {
      de: t.de, vers: t.vers, km: t.km, h: t.h, geometrie: 'routier', jour: 1,
    })),
    ...plan.waypoints.slice(1).filter((w) => w.mode === 'avion').map((w, i) => featTrace('avion', [plan.waypoints[i].coord, w.coord], { vers: w.nom, km: Math.round(haversine(plan.waypoints[i].coord, w.coord)), h: 1.2, geometrie: 'vol', jour: 1 })),
  ],
};

for (const [f, val] of Object.entries({ 'poi-lite.json': poiLite, 'meta.json': meta, 'itineraire.json': itineraire, 'itineraire.geojson': itiGeo })) {
  ecrireJson(path.join(dossier, f), val);
  ecrireJson(path.join(publie, f), val);
}

const catF = path.join(RACINE, 'data', 'voyages.json');
const cat = lireJson(catF, { version: '1.0', voyages: [] });
cat.voyages = [...(cat.voyages ?? []).filter((v) => v.slug !== slug), {
  slug,
  titre: `${depart.nom} → ${etapes.at(-1).nom}`,
  depart: depart.nom, arrivee: etapes.at(-1).nom,
  date_debut: dateDebut, date_fin: dateFin,
  jours: jours.length, fenetre: joursTotal,
  pays: paysTraverses,
  a_couverts: aTotal.length - aSacrifies.length, a_total: aTotal.length,
  etapes: couverts.length,
  complet: certificat.complet,
  maj: new Date().toISOString().slice(0, 10),
}].sort((a, b) => a.date_debut.localeCompare(b.date_debut));
ecrireJson(catF, cat);

console.log(`\nvoyage ${slug} — ${jours.length} jours produits (fenêtre ${joursTotal})`);
console.log(`  A couverts ${aTotal.length - aSacrifies.length}/${aTotal.length} · ${couverts.length} étapes · transit ${transitJours} j · vol ${volJours} j · repos ${alloc.repos} j`);
if (aSacrifies.length) console.log(`  sacrifiés : ${aSacrifies.map((p) => p.nom).slice(0, 5).join(', ')}`);
if (jours.length > joursTotal) console.log(`  ⚠ dépassement de ${jours.length - joursTotal} jour(s)`);
console.log(`→ data/voyages.json — ${cat.voyages.length} voyage(s)`);
