import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fusionnerWikivoyage, nomsProches } from '../../tools/pool.mjs';

const E = (nom, sources, coord = null, extra = {}) => ({ nom, sources, coord, alias: [], ...extra });

test('Angkor Wat et Angkor Vat se rejoignent', () => {
  assert.equal(nomsProches('Angkor Wat', 'Angkor Vat'), true);
  assert.equal(nomsProches('Musée National', 'musée national du Cambodge'), true);
  assert.equal(nomsProches('Ta Prohm', 'Banteay Kdei'), false);
  assert.equal(nomsProches('Pub Street', 'Angkor Vat'), false);
});

test('une graphie wikivoyage proche fusionne dans l entite des bases', () => {
  const r = fusionnerWikivoyage([
    E('Angkor Vat', ['wikidata'], [103.8667, 13.4125]),
    E('Angkor Wat', ['wikivoyage'], [103.8669, 13.4127]),
  ]);
  assert.equal(r.length, 1, 'le doublon doit disparaître');
  assert.deepEqual(r[0].sources.sort(), ['wikidata', 'wikivoyage']);
  assert.ok(r[0].alias.includes('Angkor Wat'), r[0].alias.join(','));
});

test('deux lieux voisins aux noms differents restent distincts', () => {
  const r = fusionnerWikivoyage([
    E('Banteay Kdei', ['wikidata'], [103.87, 13.43]),
    E('Ta Prohm', ['wikivoyage'], [103.8705, 13.4305]),
  ]);
  assert.equal(r.length, 2);
});

test('un lieu wikivoyage isole est conserve', () => {
  const r = fusionnerWikivoyage([
    E('Angkor Vat', ['wikidata'], [103.8667, 13.4125]),
    E('Bamboo Train', ['wikivoyage'], [102.6, 13.1]),
  ]);
  assert.equal(r.length, 2);
});

test('une entite deja multi-sources n est jamais fusionnee comme source unique', () => {
  const r = fusionnerWikivoyage([
    E('Angkor Vat', ['wikidata', 'osm'], [103.8667, 13.4125]),
    E('Angkor Wat', ['wikivoyage'], [103.8669, 13.4127]),
  ]);
  assert.equal(r.length, 1);
  assert.ok(r[0].sources.includes('wikivoyage'));
});

test('un nom descriptif proche du meme lieu fusionne, meme sans mot commun', () => {
  const r = fusionnerWikivoyage([
    E('Choeung Ek Skull Stupa', ['osm'], [104.9021, 11.4842], { sitelinks: 3 }),
    E('killing fields', ['wikivoyage'], [104.902, 11.484]),
  ]);
  assert.equal(r.length, 1, 'les champs de la mort et le stupa sont le même lieu');
  assert.ok(r[0].alias.includes('killing fields'), r[0].alias.join(','));
});

test('un nom descriptif lointain ne fusionne pas', () => {
  const r = fusionnerWikivoyage([
    E('Angkor Vat', ['osm'], [103.8667, 13.4125]),
    E('killing fields', ['wikivoyage'], [104.902, 11.484]),
  ]);
  assert.equal(r.length, 2);
});

test('une etiquette OSM faible ne fait pas un lieu de voyage', async () => {
  const { etiquetteSolide } = await import('../../tools/pool.mjs');
  assert.equal(etiquetteSolide({ tourism: 'attraction' }), null, 'un garage tagué attraction');
  assert.equal(etiquetteSolide({ tourism: 'attraction', wikidata: 'Q1' }), 'attraction+wikidata');
  assert.equal(etiquetteSolide({ historic: 'temple' }), 'historic');
  assert.equal(etiquetteSolide({ waterway: 'waterfall' }), 'waterfall');
  assert.equal(etiquetteSolide({ tourism: 'museum' }), 'tourism');
  assert.equal(etiquetteSolide({ name: 'x' }), null);
});
