import { test } from 'node:test';
import assert from 'node:assert/strict';
import { controler } from '../../scripts/verifier-coordonnees.mjs';

const BBOX = [102.3, 10.4, 107.6, 14.7];
const V = (id, coord) => ({ id, nom: id, coord });

test('un point qui porte la coordonnee de sa source est confirme', () => {
  const r = controler({
    pois: [{ id: 'Q1', nom: 'Angkor Vat', coord: [103.8667, 13.4125] }],
    vivier: [V('Q1', [103.8667, 13.4125])],
    bbox: BBOX,
  });
  assert.equal(r.confirmes.length, 1);
  assert.equal(r.anomalies.length, 0);
});

test('une coordonnee differente de la source est signalee, avec son ecart', () => {
  const r = controler({
    pois: [{ id: 'Q1', nom: 'Angkor Vat', coord: [103.8667, 13.4125] }],
    vivier: [V('Q1', [103.9, 13.45])],
    bbox: BBOX,
  });
  assert.equal(r.anomalies.length, 1);
  assert.match(r.anomalies[0].raison, /écart de \d+ m/);
});

test('un point absent du vivier est signale : c est un point sans source', () => {
  const r = controler({
    pois: [{ id: 'osm:node/1', nom: 'Pub Street', coord: [103.86, 13.35] }],
    vivier: [],
    bbox: BBOX,
  });
  assert.equal(r.anomalies[0].raison, 'absent du vivier');
});

test('un point hors du pays est rejete avant tout', () => {
  const r = controler({
    pois: [{ id: 'Q9', nom: 'Ailleurs', coord: [2.35, 48.85] }],
    vivier: [V('Q9', [2.35, 48.85])],
    bbox: BBOX,
  });
  assert.match(r.anomalies[0].raison, /hors de la boîte/);
});

test('une source sans coordonnee est signalee', () => {
  const r = controler({
    pois: [{ id: 'Q2', nom: 'Sans coord', coord: [104, 12] }],
    vivier: [{ id: 'Q2', nom: 'Sans coord' }],
    bbox: BBOX,
  });
  assert.equal(r.anomalies[0].raison, 'source sans coordonnée');
});

test('la tolerance est parametrable', () => {
  const pois = [{ id: 'Q1', nom: 'X', coord: [103.8667, 13.4125] }];
  const vivier = [V('Q1', [103.86703, 13.4125])]; // ~35 m
  assert.equal(controler({ pois, vivier, bbox: BBOX, toleranceM: 100 }).confirmes.length, 1);
  assert.equal(controler({ pois, vivier, bbox: BBOX, toleranceM: 10 }).anomalies.length, 1);
});
