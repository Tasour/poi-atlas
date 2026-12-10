import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  LARGEURS,
  nomFichier,
  statistiques,
  taillesPourTier,
  versFull,
  versLite,
} from '../../build/poi.mjs';
import { stable, json } from '../../build/json.mjs';

const poi = {
  id: 'Q43473',
  nom: 'Angkor Vat',
  cat: 'temple',
  tier: 'A',
  score: 7.4,
  foule: 'très fréquenté',
  coord: [103.8667, 13.4125],
  media_src: { commons_fichier: 'Angkor Wat.jpg', auteur: 'X', licence: 'CC BY-SA 4.0', source: 'https://c' },
  resume: 'Un résumé suffisamment long pour passer la contrainte de schéma.',
  resume_src: { lang: 'fr', url: 'https://fr.wikipedia.org/wiki/Angkor_Vat', licence: 'CC BY-SA 4.0' },
  trace: { mentions: 1, domaines: 1, forums: 0, langues: 1, sitelinks: 92 },
  verifie: '2026-12-10',
};

test('le nom de fichier est stable et sur', () => {
  assert.equal(nomFichier('Q43473'), 'q43473');
  assert.equal(nomFichier('osm:node/999001'), 'osm-node-999001');
  assert.equal(nomFichier('A/B C'), 'a-b-c');
});

test('les tailles dependent du tier', () => {
  assert.deepEqual(taillesPourTier('A'), ['thumb', 'card', 'hero']);
  assert.deepEqual(taillesPourTier('B'), ['thumb', 'card']);
  assert.deepEqual(taillesPourTier('C'), ['thumb']);
  assert.deepEqual(LARGEURS, { thumb: 320, card: 800, hero: 1600 });
});

test('un poi sans coordonnee est exclu de la carte', () => {
  const { coord, ...sansCoord } = poi;
  assert.equal(versLite(sansCoord), null);
  assert.ok(versLite(poi));
});

test('lite ne contient que ce qu il faut pour peindre', () => {
  const l = versLite(poi);
  assert.deepEqual(Object.keys(l).sort(), ['cat', 'coord', 'id', 'nom', 'thumb', 'tier']);
  assert.equal(l.thumb, 'img/q43473-320.avif');
});

test('full omet les champs absents, sans null ni undefined', () => {
  const f = versFull(poi, { tailles: ['thumb', 'card', 'hero'] });
  const plat = JSON.stringify(f);
  assert.ok(!plat.includes('null'));
  assert.ok(!plat.includes('undefined'));
  assert.equal(f.media.hero, 'img/q43473-1600.avif');
  assert.ok(!('pourquoi' in f));
  assert.ok(!('province' in f));
  assert.ok(!('pratique' in f));
});

test('full sans media source ne produit pas de bloc media', () => {
  const { media_src, ...sansMedia } = poi;
  const f = versFull(sansMedia, null);
  assert.ok(!('media' in f));
});

test('les statistiques comptent les trous', () => {
  const { coord, ...sansCoord } = poi;
  const { media_src, ...sansMedia } = poi;
  const st = statistiques([poi, sansCoord, sansMedia]);
  assert.equal(st.total, 3);
  assert.equal(st.tiers.A, 3);
  assert.equal(st.sans_coord, 1);
  assert.equal(st.sans_media, 1);
  assert.equal(st.sans_resume, 0);
});

test('json trie les cles en profondeur', () => {
  const a = json({ b: 1, a: { d: 2, c: [3, { f: 4, e: 5 }] } });
  const b = json({ a: { c: [3, { e: 5, f: 4 }], d: 2 }, b: 1 });
  assert.equal(a, b);
  assert.equal(a.indexOf('"a"') < a.indexOf('"b"'), true);
  assert.deepEqual(stable([3, 1, { z: 1, y: 2 }]), [3, 1, { y: 2, z: 1 }]);
});
