import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  depassement,
  formaterDuree,
  formaterOctets,
  gabaritDepuis,
  glyphesDepuis,
  nomCacheTuiles,
  packValide,
  PLAFOND_OCTETS,
  PLAFOND_TUILES,
  reste,
  urlTuile,
} from '../../app/js/hors-ligne.mjs';

test('un gabarit de tuiles produit une url valide', () => {
  const g = 'https://tiles.openfreemap.org/t/{z}/{x}/{y}.pbf';
  assert.equal(urlTuile(g, '12/3210/1654'), 'https://tiles.openfreemap.org/t/12/3210/1654.pbf');
  assert.equal(urlTuile(g, '3/1/2'), 'https://tiles.openfreemap.org/t/3/1/2.pbf');
});

test('le nom de cache de tuiles porte slug et empreinte', () => {
  assert.equal(nomCacheTuiles('cambodge', '9cb9a399d557'), 'tiles-cambodge-9cb9a399d557');
});

test('les tailles sont formatees en francais', () => {
  assert.equal(formaterOctets(512), '512 o');
  assert.equal(formaterOctets(1536), '1,5 Ko');
  assert.equal(formaterOctets(3.5 * 1024 * 1024), '3,5 Mo');
  assert.equal(formaterOctets(-1), '—');
});

test('les durees sont lisibles', () => {
  assert.equal(formaterDuree(42), '42 s');
  assert.equal(formaterDuree(240), '4 min');
  assert.equal(formaterDuree(3900), '1 h 05');
  assert.equal(formaterDuree(-1), '—');
});

test('le reste est calcule et reste honnete quand le debit est inconnu', () => {
  assert.equal(reste(100, 10), 10);
  assert.equal(reste(0, 10), 0);
  assert.equal(reste(100, 0), null, 'sans débit, il ne faut rien annoncer');
  assert.equal(reste(100, NaN), null);
});

test('un paquet mal forme est refuse', () => {
  const bon = { id: 'base', tuiles: ['1/0/0', '2/1/1'], count: 2 };
  assert.equal(packValide(bon), true);
  assert.equal(packValide(null), false);
  assert.equal(packValide({ id: 'x', tuiles: [] }), false);
  assert.equal(packValide({ id: 'x', tuiles: ['1/0/0'], count: 5 }), false, 'compte incohérent');
  assert.equal(packValide({ id: 'x', tuiles: ['bad'] }), false);
});

test('les plafonds du fournisseur sont verifies', () => {
  const petit = { id: 'a', tuiles: Array.from({ length: 10 }, (_, i) => `1/${i}/0`) };
  assert.deepEqual(depassement(petit), []);

  const trop = { id: 'b', tuiles: Array.from({ length: PLAFOND_TUILES + 1 }, (_, i) => `1/${i}/0`) };
  assert.match(depassement(trop)[0], /tuiles >/);

  const lourd = { id: 'c', tuiles: ['1/0/0'], octets_estimes: PLAFOND_OCTETS + 1 };
  assert.match(depassement(lourd)[0], /50 Mo/);
});

test('le gabarit de tuiles est lu dans un style ou un tilejson', () => {
  assert.equal(
    gabaritDepuis({ sources: { o: { tiles: ['https://x/{z}/{x}/{y}.pbf'] } } }),
    'https://x/{z}/{x}/{y}.pbf',
  );
  assert.equal(gabaritDepuis({ tiles: ['https://y/{z}/{x}/{y}.mvt'] }), 'https://y/{z}/{x}/{y}.mvt');
  assert.deepEqual(gabaritDepuis({ sources: { o: { url: 'https://z/tilejson.json' } } }), {
    tilejson: 'https://z/tilejson.json',
  });
  assert.equal(gabaritDepuis({}), null);
  assert.equal(gabaritDepuis(null), null);
});

test('les glyphes des polices utilisees sont listes', () => {
  const style = {
    glyphs: 'https://f/{fontstack}/{range}.pbf',
    layers: [
      { layout: { 'text-font': ['Noto Sans Regular'] } },
      { layout: { 'text-font': ['Noto Sans Regular'] } },
      { layout: { 'text-font': ['Noto Sans Bold'] } },
      { type: 'line' },
    ],
  };
  const urls = glyphesDepuis(style);
  assert.equal(urls.length, 4, '2 polices × 2 plages, sans doublon');
  assert.ok(urls.includes('https://f/Noto%20Sans%20Regular/0-255.pbf'));
  assert.ok(urls.includes('https://f/Noto%20Sans%20Bold/256-511.pbf'));
  assert.deepEqual(glyphesDepuis({}), []);
});
