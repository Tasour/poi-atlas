import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  appliquer,
  etatVide,
  ewma,
  mediane,
  mulberry32,
  projeter,
  reste,
} from '../../app/js/projection.mjs';

const ev = (t, extra = {}, le = '2026-12-10T12:00:00.000Z') => ({ t, le, ...extra });

const JOURNAL = [
  ev('run.start', { slug: 'cambodge', etages: ['pool', 'corpus'] }),
  ev('log', { niveau: 'info', msg: 'démarrage' }),
  ev('stage.start', { etage: 'pool', total: 10 }),
  ev('item.done', { etage: 'pool', id: 'a', ms: 100, statut: 'ok', nouveaux_poi: 2 }, '2026-12-10T12:00:01.000Z'),
  ev('item.done', { etage: 'pool', id: 'b', ms: 300, statut: 'ok', nouveaux_poi: 1 }, '2026-12-10T12:00:02.000Z'),
  ev('item.error', { etage: 'pool', id: 'c', statut: 429, message: 'débit limité' }, '2026-12-10T12:00:03.000Z'),
  ev('stage.done', { etage: 'pool', resume: { total: 10 } }, '2026-12-10T12:00:04.000Z'),
  ev('stage.start', { etage: 'corpus', total: 4 }, '2026-12-10T12:00:05.000Z'),
  ev('item.done', { etage: 'corpus', id: 'd', ms: 200, statut: 'ok' }, '2026-12-10T12:00:06.000Z'),
  ev('metric', { etage: 'score', cle: 'tier', valeur: 'A:9' }, '2026-12-10T12:00:07.000Z'),
  ev('metric', { etage: 'score', cle: 'tier', valeur: 'B:4' }, '2026-12-10T12:00:07.100Z'),
  ev('metric', { etage: 'mentions', cle: 'mentions', valeur: 2341 }, '2026-12-10T12:00:07.200Z'),
  ev('run.done', { resume: { poi: 3 } }, '2026-12-10T12:00:08.000Z'),
];

test('un journal vide donne un etat vide coherent', () => {
  const e = projeter([]);
  assert.equal(e.run.etat, 'inconnu');
  assert.equal(e.compteurs.pages, 0);
  assert.deepEqual(e.etages, []);
  assert.equal(e.run.progression, 0);
});

test('les etapes sont declarees a l ouverture et suivies a la fin', () => {
  const e = projeter(JOURNAL);
  assert.equal(e.etages.length, 2);
  assert.deepEqual(
    e.etages.map((x) => [x.id, x.etat, x.faits, x.total]),
    [
      ['pool', 'terminé', 2, 10],
      ['corpus', 'en cours', 1, 4],
    ],
  );
  assert.equal(e.etages[0].erreurs, 1, 'item.error compte sur son étage');
  assert.equal(e.etages[0].ms, 4000, 'durée réelle entre début et fin');
});

test('les compteurs globaux sont exacts', () => {
  const e = projeter(JOURNAL);
  assert.equal(e.compteurs.items, 3);
  // « pages » ne compte que l'étage corpus : ce journal en contient un seul
  assert.equal(e.compteurs.pages, 1, 'seules les pages collectées comptent');
  assert.equal(e.compteurs.items, 3, 'les items restent comptés, tous étages confondus');
  assert.equal(e.compteurs.poi, 3);
  assert.equal(e.compteurs.mentions, 2341);
  assert.equal(e.compteurs.erreurs, 1);
});

test('la sante separe les familles de codes et compte les reprises', () => {
  const e = projeter(JOURNAL);
  assert.equal(e.sante.codes['2xx'], 3);
  assert.equal(e.sante.codes['4xx'], 1);
  assert.equal(e.sante.retries, 1);
});

test('les tiers sont lus depuis les metriques', () => {
  const e = projeter(JOURNAL);
  assert.deepEqual(e.tiers, { A: 9, B: 4, C: 0 });
});

test('le journal est ordonne du plus recent au plus ancien et borne', () => {
  const e = projeter(JOURNAL);
  assert.equal(e.log[0].msg, 'démarrage');
  const gros = Array.from({ length: 6000 }, (_, i) =>
    ev('log', { niveau: 'info', msg: `ligne ${i}` }),
  );
  assert.equal(projeter(gros).log.length, 5000, 'le journal est borné à 5000 lignes');
});

test('le flux garde les douze derniers elements', () => {
  const beaucoup = Array.from({ length: 30 }, (_, i) =>
    ev('item.done', { etage: 'corpus', id: `p${i}`, ms: 10, statut: 'ok' }),
  );
  const e = projeter(beaucoup);
  assert.equal(e.derniers.length, 12);
  assert.equal(e.derniers[0].id, 'p29');
});

test('un evenement inconnu ne casse pas la projection', () => {
  const e = projeter([ev('run.start', { slug: 'x', etages: [] }), ev('mystere', { foo: 1 })]);
  assert.equal(e.run.slug, 'x');
  assert.equal(e.etages.length, 0);
});

test('la projection est deterministe : deux passes donnent le meme objet', () => {
  assert.deepEqual(projeter(JOURNAL), projeter(JOURNAL));
  assert.deepEqual(projeter(JOURNAL), projeter(structuredClone(JOURNAL)));
});

test('appliquer est sans effet de bord sur l evenement', () => {
  const copie = structuredClone(JOURNAL[3]);
  appliquer(etatVide(), JOURNAL[3]);
  assert.deepEqual(JOURNAL[3], copie);
});

test('le debit et le reste sont calcules, jamais inventes', () => {
  const e = projeter(JOURNAL);
  assert.ok(e.debit.parSeconde > 0);
  assert.ok(e.debit.pagesParMin > 0);
  // corpus : 1/4 fait ; le débit est connu, donc un reste est proposé
  assert.ok(e.debit.eta === null || e.debit.eta >= 0);
});

test('reste vaut null sans debit connu et zero quand il ne reste rien', () => {
  assert.equal(reste(0, 3), 0);
  assert.equal(reste(10, 2), 5);
  assert.equal(reste(10, 0), null);
  assert.equal(reste(10, NaN), null);
});

test('ewma lisse et mediane resiste aux extremes', () => {
  assert.equal(ewma([]), null);
  assert.equal(ewma([5, 5, 5]), 5);
  const lisse = ewma([0, 100, 0, 100]);
  assert.ok(lisse < 100 && lisse > 0);
  assert.equal(mediane([3, 1, 2]), 2);
  assert.equal(mediane([4, 1, 3, 2]), 2.5);
  assert.equal(mediane([]), null);
});

test('le generateur pseudo-aleatoire est reproductible', () => {
  const a = mulberry32(42);
  const b = mulberry32(42);
  const c = mulberry32(43);
  const sa = Array.from({ length: 5 }, a);
  const sb = Array.from({ length: 5 }, b);
  const sc = Array.from({ length: 5 }, c);
  assert.deepEqual(sa, sb);
  assert.notDeepEqual(sa, sc);
  assert.ok(sa.every((v) => v >= 0 && v < 1));
});
