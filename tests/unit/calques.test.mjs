import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ETAT_CALQUE, calquesDisponibles, libelleCalque } from '../../app/js/calques.mjs';

const POIS = [{ id: 'Q1' }, { id: 'Q2' }];
const GEO = { features: [{ geometry: { type: 'LineString' } }, { geometry: { type: 'LineString' } }] };

test('les deux calques sont actifs quand tout existe', () => {
  const c = calquesDisponibles({ meta: {}, pois: POIS, itineraire: {}, geometrie: GEO });
  assert.deepEqual(c.map((x) => x.id), ['lieux', 'itineraire']);
  assert.equal(c.every((x) => x.actif), true);
  assert.deepEqual(c.map((x) => x.compte), [2, 2]);
});

test('sans itinéraire, le calque est indisponible avec sa raison, pas absent', () => {
  const c = calquesDisponibles({ meta: {}, pois: POIS, itineraire: null, geometrie: null });
  const iti = c.find((x) => x.id === 'itineraire');
  assert.equal(iti.etat, ETAT_CALQUE.INDISPONIBLE);
  assert.match(iti.raison, /non calculé/);
  assert.equal(iti.actif, false);
});

test('un itinéraire calculé sans géométrie est vide, pas indisponible', () => {
  const c = calquesDisponibles({ meta: {}, pois: POIS, itineraire: { jours: 18 }, geometrie: null });
  const iti = c.find((x) => x.id === 'itineraire');
  assert.equal(iti.etat, ETAT_CALQUE.VIDE);
  assert.match(iti.raison, /aucun tracé/);
});

test('sans lieux, le calque des lieux est vide', () => {
  const c = calquesDisponibles({ meta: {}, pois: [], itineraire: null, geometrie: null });
  assert.equal(c[0].etat, ETAT_CALQUE.VIDE);
});

test('le libellé porte le compte quand il existe', () => {
  // toLocaleString('fr-FR') insère une espace fine insécable : on normalise avant de comparer
  const lisible = libelleCalque({ libelle: 'Lieux', compte: 1321 }).replace(/[\u202f\u00a0]/g, ' ');
  assert.equal(lisible, 'Lieux 1 321');
});

test('le libellé porte la raison quand le compte est nul', () => {
  const l = libelleCalque({ libelle: 'Itinéraire', compte: 0, raison: 'itinéraire non calculé' });
  assert.match(l, /Itinéraire — itinéraire non calculé/);
});
