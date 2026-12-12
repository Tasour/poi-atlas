import { test } from 'node:test';
import assert from 'node:assert/strict';
import { repartirEnJours } from '../../build/jours.mjs';

const HUBS = [
  { nom: 'Siem Reap', coord: [103.8667, 13.3622] },
  { nom: 'Phnom Penh', coord: [104.9282, 11.5564] },
];

const E = (nom, coord, trajetH = 0.5, visite = 90) => ({
  nom,
  coord,
  trajet_h: trajetH,
  visite_min: visite,
  trajet_km: 10,
  usd: 5,
});

test('une journee se remplit jusqu au budget, pas au dela', () => {
  const etapes = Array.from({ length: 10 }, (_, i) => E(`t${i}`, [103.86 + i * 0.001, 13.41]));
  const { jours } = repartirEnJours(etapes, { heuresJour: 6, hubs: HUBS });
  for (const j of jours) assert.ok(j.budget_min.total <= 6 * 60 + 1, `${j.budget_min.total} min pour 360`);
});

test('chaque journee porte un numero croissant et chaque etape son jour', () => {
  const etapes = Array.from({ length: 8 }, (_, i) => E(`t${i}`, [103.86 + i * 0.001, 13.41]));
  const { etapes: s, jours } = repartirEnJours(etapes, { heuresJour: 4, hubs: HUBS });
  assert.equal(s.length, 8);
  assert.deepEqual(s.map((x) => x.jour), s.map((x) => x.jour).slice().sort((a, b) => a - b));
  assert.equal(jours[0].jour, 1);
  assert.ok(jours.at(-1).jour > 1, 'avec 4 h par jour, sept étapes ne tiennent pas en un jour');
});

test('on dort dans le hub le plus proche, pas dans un temple', () => {
  const etapes = [
    E('Angkor Vat', [103.867, 13.412]),
    E('Bayon', [103.859, 13.441]),
    E('Ta Prohm', [103.87, 13.435]),
  ];
  const { jours } = repartirEnJours(etapes, { heuresJour: 3, hubs: HUBS });
  for (const j of jours) assert.ok(j.nuit, `jour ${j.jour} sans nuit`);
  assert.equal(jours[0].nuit, 'Siem Reap');
});

test('un hub lointain ne sert pas de nuit', () => {
  // un POI au sud, à 300 km des deux hubs : on ne prétend pas y dormir
  const etapes = [E('Loin', [103.5, 10.6]), E('Loin 2', [103.51, 10.61])];
  const { jours } = repartirEnJours(etapes, { heuresJour: 2, hubs: HUBS });
  if (jours.length > 1) assert.equal(jours[0].nuit, undefined);
});

test('les totaux par jour sont coherents avec les etapes', () => {
  const etapes = Array.from({ length: 6 }, (_, i) => E(`t${i}`, [103.86 + i * 0.01, 13.41], 0.4, 60));
  const { etapes: s, jours } = repartirEnJours(etapes, { heuresJour: 5, hubs: HUBS });
  const totalKm = s.reduce((n, e) => n + (e.trajet_km ?? 0), 0);
  // le total par jour est arrondi à l'unité : on compare à l'arrondi du total réel
  assert.equal(jours.reduce((n, j) => n + j.totaux.km, 0), Math.round(totalKm));
  assert.equal(jours.reduce((n, j) => n + j.totaux.etapes, 0), s.length);
  // et chaque journée porte bien ses étapes, pas seulement leur nombre
  for (const j of jours) assert.equal(j.etapes.length, j.totaux.etapes);
});

test('aucune etape perdue ni dupliquee', () => {
  const etapes = Array.from({ length: 12 }, (_, i) => E(`t${i}`, [103.8 + i * 0.02, 13.4]));
  const { etapes: s } = repartirEnJours(etapes, { heuresJour: 7, hubs: HUBS });
  assert.equal(new Set(s.map((x) => x.nom)).size, 12);
});

// ---------------------------------------------------------------- modèle v2 des journées

test('v2 : chaque étape porte son mode, sa distance, sa durée et ses heures', () => {
  const etapes = Array.from({ length: 4 }, (_, i) => E(`t${i}`, [103.86 + i * 0.01, 13.41], 0.4, 60));
  const { jours } = repartirEnJours(etapes, { heuresJour: 8, hubs: HUBS });
  for (const j of jours) {
    assert.ok(j.etapes.length > 0);
    for (const e of j.etapes) {
      assert.equal(typeof e.mode, 'string');
      assert.ok(e.min >= 0 && e.km >= 0 && e.visite_min > 0);
      assert.match(e.arrivee, /^\d{2}:\d{2}$/);
      assert.match(e.depart, /^\d{2}:\d{2}$/);
    }
    assert.equal(j.budget_min.visite, j.etapes.reduce((n, e) => n + e.visite_min, 0));
    assert.equal(j.totaux.usd, j.etapes.reduce((n, e) => n + e.usd, 0));
  }
});

test('v2 : la journée dit si elle est réalisable avant 19 h', () => {
  const etapes = Array.from({ length: 6 }, (_, i) => E(`t${i}`, [103.86 + i * 0.04, 13.41], 1.5, 180));
  const { jours } = repartirEnJours(etapes, { heuresJour: 9, hubs: HUBS });
  for (const j of jours) {
    assert.equal(typeof j.budget_min.realisable, 'boolean');
    assert.match(j.budget_min.fin, /^\d{2}:\d{2}$/);
  }
  // avec 3 h de visite et 1 h 30 de trajet par étape, aucune journée ne peut être « courte »
  assert.ok(jours.every((j) => j.budget_min.total > 0));
});

test('v2 : jours_resume reste lisible pour les anciens lecteurs', () => {
  const etapes = Array.from({ length: 5 }, (_, i) => E(`t${i}`, [103.88 + i * 0.01, 13.42]));
  const { jours, jours_resume } = repartirEnJours(etapes, { heuresJour: 5, hubs: HUBS });
  assert.equal(jours_resume.length, jours.length);
  for (const r of jours_resume) {
    assert.equal(typeof r.etapes, 'number');
    assert.equal(typeof r.minutes, 'number');
  }
});

test('chaque journee porte sa date reelle et sa saison', () => {
  const etapes = [
    { id: 'Q1', nom: 'A', coord: [104.9, 11.5], trajet_h: 1, trajet_km: 40, visite_min: 90, mode: 'bus' },
    { id: 'Q2', nom: 'B', coord: [104.95, 11.6], trajet_h: 0.5, trajet_km: 20, visite_min: 60, mode: 'taxi' },
  ];
  // deux visites de 90 et 60 min plus 90 min de trajet = 4 h : on force 3 h pour obtenir
  // deux journées, ce qui est le cas à tester (une seule journée ne prouve pas l'incrément)
  const { jours } = repartirEnJours(etapes, { heuresJour: 3, dateDebut: '2027-01-15' });
  assert.ok(jours.length >= 2, `une seule journée produite : ${JSON.stringify(jours.map((j) => j.jour))}`);
  assert.equal(jours[0].date, '2027-01-15');
  assert.equal(jours[1].date, '2027-01-16');
  assert.match(jours[0].date_lisible, /15 janv\./);
});
