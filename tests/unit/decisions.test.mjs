import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ACTIONS_REVUE,
  casRestants,
  histogramme,
  repartitionTiers,
  rejouerDecisions,
} from '../../app/js/projection.mjs';

const d = (cas, action, le = '2026-12-10T12:00:00.000Z') => ({ cas, action, le });

test('la derniere decision d un cas gagne', () => {
  const m = rejouerDecisions([d('a', 'fusionner'), d('a', 'garder')]);
  assert.equal(m.get('a').action, 'garder');
});

test('rejouer le meme journal donne le meme resultat', () => {
  const lignes = [d('a', 'fusionner'), d('b', 'rejeter'), d('a', 'partiel')];
  const une = rejouerDecisions(lignes);
  const deux = rejouerDecisions([...lignes, ...lignes]);
  assert.deepEqual([...une.entries()], [...deux.entries()]);
});

test('annuler retire le cas sans effacer les autres', () => {
  const m = rejouerDecisions([d('a', 'fusionner'), d('b', 'rejeter'), d('a', 'annuler')]);
  assert.equal(m.has('a'), false);
  assert.equal(m.get('b').action, 'rejeter');
});

test('une action inconnue est ignoree, jamais devinee', () => {
  const m = rejouerDecisions([d('a', 'fusionner'), d('a', 'peut-etre')]);
  assert.equal(m.get('a').action, 'fusionner');
  assert.equal(ACTIONS_REVUE.length, 5);
});

test('une ligne mal formee ne casse pas le rejeu', () => {
  const m = rejouerDecisions([null, {}, d('a', 'garder'), { cas: 42, action: 'garder' }]);
  assert.equal(m.size, 1);
});

test('les cas restants excluent ceux deja arbitres, et reprennent les annules', () => {
  const cas = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  // c a été arbitré puis annulé : il revient dans la file
  const reste = casRestants(cas, [d('a', 'fusionner'), d('c', 'rejeter'), d('c', 'annuler')]);
  assert.deepEqual(reste.map((c) => c.id), ['b', 'c']);
});

test('la repartition suit les seuils, A au-dessus de B', () => {
  assert.deepEqual(repartitionTiers([9, 7, 6, 5, 4, 1], { A: 6, B: 4 }), { A: 3, B: 2, C: 1 });
  assert.deepEqual(repartitionTiers([9, 7, 6, 5, 4, 1], { A: 10, B: 4 }), { A: 0, B: 5, C: 1 });
  assert.deepEqual(repartitionTiers([], { A: 6, B: 4 }), { A: 0, B: 0, C: 0 });
});

test('la repartition accepte des objets score et des nombres', () => {
  const objets = [{ score: 7 }, { score: 5 }, { score: 2 }];
  assert.deepEqual(repartitionTiers(objets, { A: 6, B: 4 }), { A: 1, B: 1, C: 1 });
});

test('les seuils egaux ne perdent aucun point', () => {
  const scores = [6, 5.9, 4, 3.9];
  const total = Object.values(repartitionTiers(scores, { A: 6, B: 4 })).reduce((a, b) => a + b, 0);
  assert.equal(total, scores.length);
});

test('l histogramme couvre toutes les valeurs et se termine sur la plus haute', () => {
  const tranches = histogramme([1, 2.4, 2.6, 5, 5], 1);
  const total = tranches.reduce((n, t) => n + t.n, 0);
  assert.equal(total, 5);
  assert.equal(tranches.at(-1).n, 2, 'les valeurs au maximum tombent dans la dernière tranche');
  assert.deepEqual(histogramme([], 1), []);
});
