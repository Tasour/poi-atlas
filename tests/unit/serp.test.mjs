import { test } from 'node:test';
import assert from 'node:assert/strict';
import { retenir, requetesPour, SANS_INTERET } from '../../tools/serp.mjs';
import { canonicaliser as canonicaliseur, editeurDe } from '../../tools/crawler.mjs';

test('les requetes couvrent les deux langues et le vocabulaire du voyage', () => {
  const fr = requetesPour('Cambodge', { langues: ['fr'], taille: 20 });
  const en = requetesPour('Cambodge', { langues: ['en'], taille: 20 });
  // une fenêtre de 10 par campagne : on vérifie le vocabulaire, pas un total figé
  assert.ok(fr.length >= 4 && fr.length <= 20, String(fr.length));
  assert.ok(en.length >= 4 && en.length <= 20, String(en.length));
  const tous = requetesPour('Cambodge', { langues: ['fr'], taille: 20 });
  assert.ok(tous.some((q) => /que faire/.test(q)));
  assert.ok(tous.some((q) => /forum/.test(q)), 'les forums sont une source, pas un détail');
  assert.ok(
    requetesPour('Cambodge', { langues: ['en'], taille: 20 }).some((q) => /itinerary/.test(q)),
  );
});

test('les requetes ne sont pas toutes posees a chaque campagne', () => {
  // 20 modèles disponibles, une fenêtre de 10 : on tourne, sinon on ramène les mêmes domaines
  const c1 = requetesPour('Cambodge', { langues: ['fr', 'en'], graine: 0 });
  assert.equal(c1.length, 10);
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

test('deux campagnes successives ne posent pas les mêmes requêtes, même après épuisement du pool', () => {
  // le pool de modèles est fini : sans qualificatif qui tourne, la 3ᵉ campagne reposait
  // exactement les mêmes requêtes et ne trouvait plus aucun domaine neuf
  const c1 = requetesPour('Laos', { langues: ['fr', 'en'], graine: 0, taille: 6 });
  const c2 = requetesPour('Laos', { langues: ['fr', 'en'], graine: 9, taille: 6 });
  const c3 = requetesPour('Laos', { langues: ['fr', 'en'], graine: 18, taille: 6 });
  assert.equal(c1.some((q) => c2.includes(q)), false, `recouvrement 1/2 : ${c1} / ${c2}`);
  assert.equal(c2.some((q) => c3.includes(q)), false, `recouvrement 2/3 : ${c2} / ${c3}`);
});
