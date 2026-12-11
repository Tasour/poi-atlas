import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  admission,
  BBOX_CAMBOGE,
  fusionner,
  nomComparable,
  UNESCO,
} from '../../tools/pool.mjs';

test('deux candidats de meme QID fusionnent et gardent leurs sources', () => {
  const r = fusionner([
    { id: 'Q43473', nom: 'Angkor Vat', source: 'wikidata', coord: [103.8667, 13.4125], sitelinks: 140 },
    { id: 'osm:node/1', nom: 'Angkor Wat', source: 'osm', qid: 'Q43473', coord: [103.8667, 13.4125] },
  ]);
  assert.equal(r.length, 1);
  assert.equal(r[0].id, 'Q43473');
  assert.deepEqual(r[0].sources, ['osm', 'wikidata']);
  assert.ok(r[0].alias.includes('Angkor Wat'), 'le nom alternatif doit être conservé');
  assert.equal(r[0].sitelinks, 140);
});

test('meme nom et moins de 500 m : une seule entite', () => {
  const r = fusionner([
    { id: 'a', nom: 'Ta Prohm', source: 'osm', coord: [103.8899, 13.4348] },
    { id: 'b', nom: 'Ta Prohm', source: 'crawl', coord: [103.8900, 13.4349] },
  ]);
  assert.equal(r.length, 1);
  assert.deepEqual(r[0].sources, ['crawl', 'osm']);
});

test('meme nom mais loin : deux entites distinctes', () => {
  const r = fusionner([
    { id: 'a', nom: 'Wat Phnom', source: 'osm', coord: [104.92, 11.57] },
    { id: 'b', nom: 'Wat Phnom', source: 'osm', coord: [103.5, 10.63] },
  ]);
  assert.equal(r.length, 2, 'deux homonymes distants ne sont pas le même lieu');
});

test('deux noms differents au meme endroit restent distincts', () => {
  const r = fusionner([
    { id: 'a', nom: 'Banteay Kdei', source: 'osm', coord: [103.87, 13.43] },
    { id: 'b', nom: 'Ta Prohm', source: 'osm', coord: [103.8701, 13.4301] },
  ]);
  assert.equal(r.length, 2, 'deux temples voisins ne sont pas un doublon');
});

test('un candidat sans coordonnee ne fusionne pas par proximite', () => {
  const r = fusionner([
    { id: 'a', nom: 'Ta Prohm', source: 'wikivoyage', coord: null },
    { id: 'b', nom: 'Ta Prohm', source: 'osm', coord: [103.8899, 13.4348] },
  ]);
  assert.equal(r.length, 2, 'sans coordonnée, on ne rattache pas au hasard');
});

test('le nom comparable ignore article, accents et ponctuation', () => {
  assert.equal(nomComparable('Le Temple de Preah Vihear'), 'temple de preah vihear');
  assert.equal(nomComparable('Angkor Vat'), nomComparable('angkor-vat'));
});

test('l admission refuse sans coordonnee, hors bbox ou nom vide', () => {
  assert.equal(admission({ nom: 'X', coord: null, sources: ['osm'] }).statut, 'exclu');
  assert.match(admission({ nom: 'X', coord: null, sources: ['osm'] }).raison, /coordonnée/);

  assert.equal(admission({ nom: 'X', coord: [2.35, 48.85], sources: ['osm'] }, { bbox: BBOX_CAMBOGE }).statut, 'exclu');
  assert.match(admission({ nom: 'X', coord: [2.35, 48.85], sources: ['osm'] }, { bbox: BBOX_CAMBOGE }).raison, /bbox/);

  assert.equal(admission({ nom: '', coord: [104, 12], sources: ['osm'] }).statut, 'exclu');
  assert.equal(admission({ nom: 'Angkor', coord: [104, 12], sources: ['osm'] }).statut, 'admis');
});

test('les trois sites UNESCO sont declares avec leurs coordonnees', () => {
  assert.equal(UNESCO.length, 3);
  for (const u of UNESCO) {
    assert.ok(u.nom.length > 2);
    assert.equal(u.coord.length, 2);
    assert.equal(admission({ nom: u.nom, coord: u.coord, sources: ['unesco'] }).statut, 'admis');
  }
});

test('les titres en langue locale sont resolus par lots et mis en cache', async () => {
  const { titresLocaux } = await import('../../tools/pool.mjs');
  const { mkdtempSync, readdirSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dossier = mkdtempSync(join(tmpdir(), 'km-'));

  // le cache est écrit même si le réseau échoue : on teste le contrat de forme
  const r = await titresLocaux({ ids: [], langue: 'km', cache: dossier, limite: 10 });
  assert.ok(Array.isArray(r));
  const fichiers = readdirSync(dossier);
  assert.ok(fichiers.includes('titres-km.json'), fichiers.join(','));
});
