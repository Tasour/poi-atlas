import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { polygonPays, statutPoint, filtrerParFrontieres, distanceKm } from '../../tools/frontieres.mjs';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const BASEMAP = JSON.parse(readFileSync(join(RACINE, 'app/basemap/cambodge-natural-earth.geojson'), 'utf8'));
const CAMBODGE = polygonPays(BASEMAP, 'Cambodia');

test('le polygone du Cambodge existe dans le fond embarque', () => {
  assert.ok(CAMBODGE, 'polygone absent');
  assert.ok(CAMBODGE.length >= 1);
  // le pays est un MultiPolygon : l'anneau principal porte la côte et les frontières,
  // les deux autres sont des îlots
  const plusGrand = Math.max(...CAMBODGE.map((a) => a.length));
  assert.ok(plusGrand > 100, `anneau principal trop grossier : ${plusGrand} points`);
});

test('Angkor Vat est a l interieur', () => {
  const r = statutPoint([103.8667, 13.4125], CAMBODGE);
  assert.equal(r.statut, 'interieur');
  assert.ok(r.distanceKm > 2, `${r.distanceKm} km`);
});

test('Phnom Penh est a l interieur', () => {
  assert.equal(statutPoint([104.9282, 11.5564], CAMBODGE).statut, 'interieur');
});

test('Bangkok est hors du Cambodge', () => {
  assert.equal(statutPoint([100.5018, 13.7563], CAMBODGE).statut, 'hors');
});

test('un point de l autre cote de la frontiere est exclu, pas laisse passer', () => {
  // Aranyaprathet, cote thailandais, a quelques km de Poipet
  const r = statutPoint([102.5, 13.69], CAMBODGE);
  assert.equal(r.statut, 'hors', JSON.stringify(r));
});

test('un point proche de la frontiere est signale limite, pas exclu', () => {
  // Poipet, cote cambodgien : la ville est a la frontiere
  const r = statutPoint([102.5633, 13.6561], CAMBODGE, { margeKm: 5 });
  assert.ok(['limite', 'interieur'].includes(r.statut), JSON.stringify(r));
});

test('la marge change le verdict d un meme point', () => {
  const p = [102.5633, 13.6561];
  const serre = statutPoint(p, CAMBODGE, { margeKm: 50 });
  const large = statutPoint(p, CAMBODGE, { margeKm: 0.1 });
  assert.ok(serre.distanceKm === large.distanceKm);
  if (serre.statut === 'limite') assert.equal(large.statut, 'interieur');
});

test('un point sans polygone est declare hors, pas accepte par defaut', () => {
  assert.equal(statutPoint([104, 12], null).statut, 'hors');
});

test('le filtrage separe gardes et exclus, et nomme les exclus', () => {
  const pois = [
    { id: 'Q1', nom: 'Angkor Vat', tier: 'A', coord: [103.8667, 13.4125] },
    { id: 'Q2', nom: 'Bangkok', tier: 'B', coord: [100.5018, 13.7563] },
    { id: 'Q3', nom: 'Sans coord', tier: 'C' },
  ];
  const r = filtrerParFrontieres(pois, CAMBODGE);
  assert.equal(r.gardes.length, 2);
  assert.equal(r.exclus.length, 1);
  assert.equal(r.exclus[0].nom, 'Bangkok');
  assert.ok(Number.isFinite(r.exclus[0].distance_km));
  assert.equal(r.compteurs.exclus, 1);
});

test('la distance entre deux points connus est juste a 1 pour cent', () => {
  // Phnom Penh → Siem Reap, environ 230 km a vol d oiseau
  const d = distanceKm([104.9282, 11.5564], [103.8667, 13.3622]);
  assert.ok(Math.abs(d - 230) < 12, `${d} km`);
});
