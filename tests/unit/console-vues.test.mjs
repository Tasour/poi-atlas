import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appliquer, etatVide, projeter } from '../../app/js/projection.mjs';

const ev = (t, extra = {}) => ({ t, le: '2026-12-10T12:00:00.000Z', ...extra });

test('les candidats admis et exclus sont comptes separement', () => {
  const e = projeter([
    ev('pool.item', { id: 'Q1', nom: 'Angkor Vat', source: 'wikidata', statut: 'admis' }),
    ev('pool.item', { id: 'Q2', nom: 'Doublon', source: 'crawl', statut: 'exclu', raison: 'doublon probable' }),
    ev('pool.item', { id: 'Q3', nom: 'Autre', source: 'osm', statut: 'exclu', raison: 'doublon probable' }),
  ]);
  assert.equal(e.pool.length, 3);
  assert.deepEqual(e.poolResume, { admis: 1, exclus: 2, raisons: { 'doublon probable': 2 } });
  // le plus récent d'abord
  assert.equal(e.pool[0].nom, 'Autre');
});

test('un candidat exclu sans raison ne casse rien', () => {
  const e = projeter([ev('pool.item', { id: 'Q1', nom: 'X', source: 'osm', statut: 'exclu' })]);
  assert.equal(e.poolResume.raisons['sans raison'], 1);
});

test('le vivier est borne a 2000 candidats', () => {
  const beaucoup = Array.from({ length: 2100 }, (_, i) =>
    ev('pool.item', { id: `Q${i}`, nom: `n${i}`, source: 'osm', statut: 'admis' }),
  );
  const e = projeter(beaucoup);
  assert.equal(e.pool.length, 2000);
  assert.equal(e.poolResume.admis, 2100, 'le compteur reste exact au-delà de la borne');
});

test('la collecte agrege par domaine et distingue cap et erreur', () => {
  const e = projeter([
    ev('crawl.item', { id: 'a', domaine: 'routard.com', statut: 'ok', ms: 100 }),
    ev('crawl.item', { id: 'b', domaine: 'routard.com', statut: 'ok', ms: 200 }),
    ev('crawl.item', { id: 'c', domaine: 'routard.com', statut: 'cap' }),
    ev('crawl.item', { id: 'd', domaine: 'reddit.com', statut: 'erreur', statut_http: 429 }),
  ]);
  assert.equal(e.crawl.pages, 4);
  assert.equal(e.crawl.capAtteint, 1);
  assert.deepEqual(e.crawl.domaines['routard.com'], { ok: 2, erreur: 0, cap: 1, ms: 300 });
  assert.deepEqual(e.crawl.domaines['reddit.com'], { ok: 0, erreur: 1, cap: 0, ms: 0 });
});

test('les domaines sont tries par volume decroissant', () => {
  const e = projeter([
    ev('crawl.item', { id: 'a', domaine: 'petit.com', statut: 'ok' }),
    ev('crawl.item', { id: 'b', domaine: 'gros.com', statut: 'ok' }),
    ev('crawl.item', { id: 'c', domaine: 'gros.com', statut: 'ok' }),
  ]);
  assert.deepEqual(Object.keys(e.crawl.domaines), ['gros.com', 'petit.com']);
});

test('la file d attente vient de l etage corpus', () => {
  const e = projeter([
    ev('run.start', { slug: 'cambodge', etages: ['corpus'] }),
    ev('stage.start', { etage: 'corpus', total: 10 }),
    ...Array.from({ length: 4 }, (_, i) => ev('item.done', { etage: 'corpus', id: `p${i}`, ms: 10, statut: 'ok' })),
  ]);
  assert.equal(e.crawl.file, 6);
});

test('les mentions comptent pages, spans et ambiguites', () => {
  const e = projeter([
    ev('mentions.item', {
      url: 'routard.com/a',
      texte: 'Le site de Angkor Vat se visite tôt.',
      entites: [
        { nom: 'Angkor Vat', debut: 12, fin: 22 },
        { nom: 'Angkor', debut: 12, fin: 18, ambigu: true },
      ],
    }),
    ev('mentions.item', { url: 'reddit.com/b', texte: 'rien ici', entites: [] }),
  ]);
  assert.equal(e.mentionsResume.pages, 2);
  assert.equal(e.mentionsResume.spans, 2);
  assert.equal(e.mentionsResume.ambigus, 1);
  assert.equal(e.mentions[0].url, 'reddit.com/b', 'la plus récente en tête');
});

test('les mentions gardent le texte necessaire au surlignage', () => {
  const texte = 'On atteint Ta Prohm en tuk-tuk.';
  const e = projeter([ev('mentions.item', { url: 'x', texte, entites: [{ nom: 'Ta Prohm', debut: 11, fin: 19 }] })]);
  assert.equal(e.mentions[0].texte, texte);
  const { debut, fin } = e.mentions[0].entites[0];
  assert.equal(texte.slice(debut, fin), 'Ta Prohm');
});

test('les mentions sont bornees a 500 pages', () => {
  const beaucoup = Array.from({ length: 600 }, (_, i) =>
    ev('mentions.item', { url: `u${i}`, texte: 'x', entites: [] }),
  );
  const e = projeter(beaucoup);
  assert.equal(e.mentions.length, 500);
  assert.equal(e.mentionsResume.pages, 600);
});

test('un etat vide expose des collections utilisables par l interface', () => {
  const e = projeter([]);
  assert.deepEqual(e.pool, []);
  assert.deepEqual(e.poolResume.raisons, {});
  assert.deepEqual(e.crawl.domaines, {});
  assert.equal(e.crawl.file, 0);
  assert.deepEqual(e.mentions, []);
});

test('les nouvelles collections ne cassent pas la purete de la projection', () => {
  const journal = [
    ev('pool.item', { id: 'Q1', nom: 'A', source: 'osm', statut: 'admis' }),
    ev('crawl.item', { id: 'a', domaine: 'x.com', statut: 'ok' }),
    ev('mentions.item', { url: 'u', texte: 'texte', entites: [] }),
  ];
  assert.deepEqual(projeter(journal), projeter(structuredClone(journal)));

  const etat = etatVide();
  const copie = structuredClone(journal[0]);
  appliquer(etat, journal[0]);
  assert.deepEqual(journal[0], copie);
  assert.equal(etat.pool.length, 1);
});
