import { test } from 'node:test';
import assert from 'node:assert/strict';
import { retenir, requetesPour, SANS_INTERET } from '../../tools/serp.mjs';
import { canonicaliser as canonicaliseur, editeurDe } from '../../tools/crawler.mjs';

test('les requetes couvrent les deux langues et le vocabulaire du voyage', () => {
  const fr = requetesPour('Cambodge', { langues: ['fr'] });
  const en = requetesPour('Cambodge', { langues: ['en'] });
  assert.equal(fr.length, 4);
  assert.equal(en.length, 4);
  assert.ok(fr.some((q) => /que faire/.test(q)));
  assert.ok(fr.some((q) => /forum/.test(q)), 'les forums sont une source, pas un détail');
  assert.ok(en.some((q) => /itinerary/.test(q)));
});

test('un domaine de reservation est ecarte sans appel au modele', () => {
  assert.equal(retenir({ url: 'https://www.booking.com/hotel/kh/angkor.html', titre: 'Angkor hotel', extrait: 'temple' }), false);
  assert.equal(retenir({ url: 'https://www.agoda.com/x', titre: 'resort', extrait: 'spa' }), false);
  assert.ok(SANS_INTERET.includes('booking.com'));
});

test('une page hors sujet est ecartee, un guide est retenu', () => {
  assert.equal(retenir({ url: 'https://a.com/p', titre: 'Brisbane Airport Parking', extrait: 'Reserve a spot' }), false);
  assert.equal(retenir({ url: 'https://routard.com/cambodge', titre: 'Cambodge : que faire', extrait: 'temples' }), true);
  assert.equal(retenir({ url: 'https://x.com/a', titre: 'Angkor Wat guide', extrait: 'visit' }), true);
});

test('les editions linguistiques de wikivoyage comptent pour un seul editeur', () => {
  const hotes = [
    'https://fr.wikivoyage.org/wiki/Cambodge',
    'https://en.wikivoyage.org/wiki/Cambodia',
    'https://de.wikivoyage.org/wiki/Kambodscha',
    'https://ja.wikivoyage.org/wiki/カンボジア',
  ];
  assert.deepEqual([...new Set(hotes.map(editeurDe))], ['wikivoyage.org']);

  assert.equal(editeurDe('https://fr.wikipedia.org/wiki/Angkor'), 'wikipedia.org');
  assert.equal(editeurDe('https://commons.wikimedia.org/wiki/File:x'), 'wikimedia.org');
  assert.equal(editeurDe('https://www.routard.com/guide'), 'routard.com');
  assert.equal(editeurDe('pas une url'), null);
});

test('deux resultats identiques a la casse et au slash pres ne comptent qu une fois', () => {
  const canonicaliser = canonicaliseur;
  assert.equal(canonicaliser('https://Www.Routard.com/cambodge/'), canonicaliser('https://routard.com/cambodge'));
});
