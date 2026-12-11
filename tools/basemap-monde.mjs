#!/usr/bin/env node
/**
 * tools/basemap-monde.mjs — fond mondial simplifié, embarqué.
 *
 * Pourquoi un fond mondial : le masque « hors pays » et le filtre frontières s'appuient
 * sur les polygones Natural Earth. Le fichier local ne contenait que quatre pays
 * (Vietnam, Thaïlande, Laos, Cambodge) — la Malaisie n'y était pas, donc son masque
 * était absent et son filtre frontières silencieusement inactif.
 *
 * Source : Natural Earth 1:50m (domaine public). Arrondi à 2 décimales (~1 km) : suffisant
 * pour un voile et un test point-dans-polygone avec 3 km de marge, et dix fois plus léger
 * qu'un 3 décimales.
 *
 *   node tools/basemap-monde.mjs
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..');
const UA = 'poi-atlas/0.1 (+https://github.com/Tasour/poi-atlas)';
const BASE = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson';

const rond = (n) => Math.round(n * 100) / 100;

const nettoyer = (coords) => {
  if (typeof coords[0] === 'number') return [rond(coords[0]), rond(coords[1])];
  const points = coords.map(nettoyer);
  const out = [];
  for (const p of points) {
    const d = out[out.length - 1];
    if (!d || d[0] !== p[0] || d[1] !== p[1]) out.push(p);
  }
  return out;
};

const aire = (anneau) => {
  let s = 0;
  for (let i = 0, j = anneau.length - 1; i < anneau.length; j = i++) {
    s += (anneau[j][0] - anneau[i][0]) * (anneau[j][1] + anneau[i][1]);
  }
  return Math.abs(s / 2);
};

/** Un anneau de moins de 4 points ou d'une aire négligeable ne dessine rien d'utile. */
const anneauUtile = (a) => a.length >= 4 && aire(a) > 0.01;

const nettoyerGeometrie = (geom) => {
  if (geom.type === 'Polygon') {
    const p = geom.coordinates.map(nettoyer).filter(anneauUtile);
    return p.length ? { type: 'Polygon', coordinates: p } : null;
  }
  if (geom.type === 'MultiPolygon') {
    const ps = geom.coordinates
      .map((poly) => poly.map(nettoyer).filter(anneauUtile))
      .filter((poly) => poly.length);
    return ps.length ? { type: 'MultiPolygon', coordinates: ps } : null;
  }
  return null;
};

const r = await fetch(`${BASE}/ne_110m_admin_0_countries.geojson`, { headers: { 'User-Agent': UA } });
if (!r.ok) throw new Error(`Natural Earth ${r.status}`);
const monde = await r.json();

const features = [];
for (const f of monde.features) {
  const geom = nettoyerGeometrie(f.geometry);
  if (!geom) continue;
  const nom = f.properties.NAME_EN ?? f.properties.ADMIN ?? f.properties.NAME ?? '';
  const iso = f.properties.ISO_A2 ?? f.properties.ISO_A2_EH ?? '';
  features.push({
    type: 'Feature',
    // `nom` = nom anglais : celui du style et du masque ; `iso` sert au garde-fou
    properties: { kind: 'pays', nom, iso },
    geometry: geom,
  });
}

features.sort((a, b) => a.properties.nom.localeCompare(b.properties.nom));
const geojson = { type: 'FeatureCollection', features };
const texte = JSON.stringify(geojson);

const dir = join(RACINE, 'app', 'basemap');
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, 'monde.geojson'), texte + '\n');
console.log(
  `${features.length} pays · ${Math.round(texte.length / 1024)} Ko · app/basemap/monde.geojson`,
);
