import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gainSaturation } from '../../tools/campagne.mjs';

const jalons = (valeurs) => valeurs.map((n, i) => ({ pages: (i + 1) * 100, notables: n }));

test('une fenetre incomplete ne conclut pas', () => {
  assert.equal(gainSaturation(jalons([10, 12, 13]), 300, 500), null);
  assert.equal(gainSaturation([], 1000, 500), null);
});

test('le gain se calcule sur la fenetre, pas sur le total', () => {
  // 100→10, 600→20 : sur 500 pages, +100 %
  const j = [
    { pages: 100, notables: 10 },
    { pages: 600, notables: 20 },
  ];
  assert.equal(gainSaturation(j, 600, 500), 100);
});

test('une courbe qui s aplatit donne un gain faible', () => {
  const j = jalons([10, 30, 50, 80, 82, 83]);
  // dernier jalon = 600 pages, 83 ; jalon <= 100 → 10 : sur la fenêtre de 500, +730 %
  assert.ok(gainSaturation(j, 600, 500) > 100);
  // fenêtre plus courte, sur les 200 dernières pages : 80 → 83 = +3,75 %
  assert.equal(Number(gainSaturation(j, 600, 200).toFixed(2)), 3.75);
});

test('un plateau donne zero', () => {
  const j = [
    { pages: 100, notables: 50 },
    { pages: 400, notables: 50 },
    { pages: 600, notables: 50 },
  ];
  assert.equal(gainSaturation(j, 600, 500), 0);
});

test('une base vide ne divise pas par zero', () => {
  const j = [
    { pages: 100, notables: 0 },
    { pages: 600, notables: 10 },
  ];
  assert.equal(gainSaturation(j, 600, 500), null);
});
