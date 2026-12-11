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
  for (const j of jours) assert.ok(j.minutes <= 6 * 60 + 1, `${j.minutes} min pour 360`);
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
  const totalKm = s.reduce((n, e) => n + e.trajet_km, 0);
  assert.equal(jours.reduce((n, j) => n + j.km, 0), totalKm);
  assert.equal(jours.reduce((n, j) => n + j.etapes, 0), s.length);
});

test('aucune etape perdue ni dupliquee', () => {
  const etapes = Array.from({ length: 12 }, (_, i) => E(`t${i}`, [103.8 + i * 0.02, 13.4]));
  const { etapes: s } = repartirEnJours(etapes, { heuresJour: 7, hubs: HUBS });
  assert.equal(new Set(s.map((x) => x.nom)).size, 12);
});
