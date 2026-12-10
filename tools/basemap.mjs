#!/usr/bin/env node
/**
 * tools/basemap.mjs — fond de carte schématique, embarqué et hors ligne.
 *
 * Source : Natural Earth 1:50m (domaine public). On ne garde que la zone utile
 * autour de la destination, on arrondit à 3 décimales (~100 m) et on supprime
 * les propriétés inutiles : le fichier doit tenir en quelques centaines de Ko,
 * parce qu'il est précaché avec l'application.
 *
 * Exécution manuelle (réseau requis), une fois par destination :
 *   node tools/basemap.mjs
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..');
const UA = 'poi-atlas/0.1 (+https://github.com/Tasour/poi-atlas; tassier.vincent@gmail.com)';
const BASE = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson';

const BBOX = [100.5, 8.5, 109.5, 16.5]; // Cambodge + marge

const recup = async (fichier) => {
  const r = await fetch(`${BASE}/${fichier}`, { headers: { 'User-Agent': UA } });
  if (!r.ok) throw new Error(`${r.status} ${fichier}`);
  return r.json();
};

const rond = (n) => Math.round(n * 1000) / 1000;

const dansLaZone = (coords) => {
  const [o, s, e, n] = BBOX;
  let touche = false;
  const visiter = (c) => {
    if (touche) return;
    if (typeof c[0] === 'number') {
      if (c[0] >= o && c[0] <= e && c[1] >= s && c[1] <= n) touche = true;
      return;
    }
    for (const x of c) visiter(x);
  };
  visiter(coords);
  return touche;
};

/** Arrondit, supprime les points consécutifs identiques et les anneaux trop courts. */
const nettoyer = (coords) => {
  if (typeof coords[0] === 'number') return [rond(coords[0]), rond(coords[1])];
  const points = coords.map(nettoyer);
  const out = [];
  for (const p of points) {
    const dernier = out[out.length - 1];
    if (!dernier || dernier[0] !== p[0] || dernier[1] !== p[1]) out.push(p);
  }
  return out;
};

const anneauValide = (anneau) => anneau.length >= 4;

const nettoyerGeometrie = (geom) => {
  if (geom.type === 'LineString') {
    const l = nettoyer(geom.coordinates);
    return l.length >= 2 ? { type: 'LineString', coordinates: l } : null;
  }
  if (geom.type === 'MultiLineString') {
    const ls = geom.coordinates.map(nettoyer).filter((l) => l.length >= 2);
    return ls.length ? { type: 'MultiLineString', coordinates: ls } : null;
  }
  if (geom.type === 'Polygon') {
    const p = geom.coordinates.map(nettoyer).filter(anneauValide);
    return p.length ? { type: 'Polygon', coordinates: p } : null;
  }
  if (geom.type === 'MultiPolygon') {
    const ps = geom.coordinates
      .map((poly) => poly.map(nettoyer).filter(anneauValide))
      .filter((poly) => poly.length);
    return ps.length ? { type: 'MultiPolygon', coordinates: ps } : null;
  }
  return null;
};

const features = [];

// ---- pays
const pays = await recup('ne_50m_admin_0_countries.geojson');
for (const f of pays.features) {
  if (!dansLaZone(f.geometry.coordinates)) continue;
  const geom = nettoyerGeometrie(f.geometry);
  if (!geom) continue;
  features.push({
    type: 'Feature',
    properties: { kind: 'pays', nom: f.properties.NAME ?? f.properties.ADMIN ?? '' },
    geometry: geom,
  });
}

// ---- fleuves
try {
  const fleuves = await recup('ne_50m_rivers_lake_centerlines.geojson');
  for (const f of fleuves.features) {
    if (!dansLaZone(f.geometry.coordinates)) continue;
    const geom = nettoyerGeometrie(f.geometry);
    if (!geom) continue;
    features.push({
      type: 'Feature',
      properties: { kind: 'fleuve', nom: f.properties.name ?? '' },
      geometry: geom,
    });
  }
} catch (e) {
  console.warn(`fleuves ignorés : ${e.message}`);
}

// ---- lacs
try {
  const lacs = await recup('ne_50m_lakes.geojson');
  for (const f of lacs.features) {
    if (!dansLaZone(f.geometry.coordinates)) continue;
    const geom = nettoyerGeometrie(f.geometry);
    if (!geom) continue;
    features.push({
      type: 'Feature',
      properties: { kind: 'lac', nom: f.properties.name ?? '' },
      geometry: geom,
    });
  }
} catch (e) {
  console.warn(`lacs ignorés : ${e.message}`);
}

// le Cambodge en dernier : il se dessine par-dessus ses voisins
features.sort((a, b) => (a.properties.nom === 'Cambodia') - (b.properties.nom === 'Cambodia'));

const geojson = { type: 'FeatureCollection', features };
const texte = JSON.stringify(geojson);

const dir = join(RACINE, 'app', 'basemap');
mkdirSync(dir, { recursive: true });
const cible = join(dir, 'cambodge-natural-earth.geojson');
writeFileSync(cible, texte + '\n');

console.log(
  `${cible}\n${features.length} entités (${features.filter((f) => f.properties.kind === 'pays').length} pays, ` +
    `${features.filter((f) => f.properties.kind === 'fleuve').length} fleuves, ` +
    `${features.filter((f) => f.properties.kind === 'lac').length} lacs) — ${(texte.length / 1024).toFixed(0)} Ko`,
);
