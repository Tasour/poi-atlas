import { test } from 'node:test';
import assert from 'node:assert/strict';
import { preFiltre } from '../../tools/ia.mjs';

const guide = {
  url: 'https://exemple.com/que-faire-au-cambodge',
  titre: 'Que faire au Cambodge',
  texte: 'Angkor Vat, Ta Prohm, le Tonlé Sap. '.repeat(20),
};

test('une fiche d hotel est ecartee sans appeler le modele', () => {
  const v = preFiltre({ ...guide, url: 'https://booking.com/hotel/kh/angkor' });
  assert.equal(v.garde, false);
  assert.equal(v.raison, 'reservation');
});

test('un guide de voyage est garde', () => {
  assert.deepEqual(preFiltre(guide), { garde: true });
});

test('parler d hotel dans un guide ne suffit pas a l ecarter', () => {
  // le lexique porte sur l'URL et le titre, pas sur le corps : sinon on jette les guides
  const v = preFiltre({
    url: 'https://exemple.com/itineraires',
    titre: 'Deux semaines au Cambodge',
    texte: 'Nous avons dormi dans un hotel puis un hostel. '.repeat(20),
  });
  assert.equal(v.garde, true);
});

test('une page trop courte est ecartee, ce n est pas une question de modele', () => {
  const v = preFiltre({ url: 'https://exemple.com/a', titre: 'a', texte: 'court' });
  assert.equal(v.garde, false);
  assert.equal(v.raison, 'trop court');
});

test('une agence de voyage est ecartee', () => {
  const v = preFiltre({ url: 'https://exemple.com/agence-de-voyage-cambodge', titre: 'Agence de voyage' });
  assert.equal(v.garde, false);
  assert.equal(v.raison, 'agence');
});
