import { test } from 'node:test';
import assert from 'node:assert/strict';
import { categorie, nomExploitable } from '../../tools/categories.mjs';

test('un nom generique mais notable reste publiable', () => {
  // « Baray » désigne le réservoir : c'est un nom d'usage, pas une étiquette vide
  assert.equal(nomExploitable('Baray', { sitelinks: 19 }), true);
  assert.equal(nomExploitable('Baray', { sitelinks: 0 }), false);
  assert.equal(nomExploitable('Temple', { sitelinks: 2 }), false);
  assert.equal(nomExploitable('Buddha', { sitelinks: 30 }), true);
});

test('un nom generique est ecarte, un nom precis est garde', () => {
  for (const mauvais of ['Temple', 'Buddha', 'Baray', 'Wat', 'Prasat', 'Musée', 'Lac', 'abc']) {
    assert.equal(nomExploitable(mauvais), false, mauvais);
  }
  for (const bon of ['Angkor Vat', 'Ta Prohm', 'Banteay Srei', 'Koh Ker', 'Musée national du Cambodge']) {
    assert.equal(nomExploitable(bon), true, bon);
  }
});

test('la categorie s ancre sur des mots entiers', () => {
  // « Chamkrong » contient « krong » mais n'est pas une ville : c'était le bug
  assert.equal(categorie('Baksei Chamkrong'), 'patrimoine');
  // seuls les noms contenant explicitement « ville » sont classés ainsi : les villes
  // cambodgiennes s'appellent Phnom Penh ou Siem Reap, et resteront en « patrimoine ».
  // C'est une limite connue, documentée, pas un oubli.
  assert.equal(categorie('Sihanoukville'), 'ville');
  assert.equal(categorie('Musée national du Cambodge'), 'musee');
  assert.equal(categorie('parc national de Preah Monivong'), 'nature');
});

test('les reservoirs et etendues d eau sont classees en eau', () => {
  assert.equal(categorie('Baray occidental'), 'eau');
  assert.equal(categorie('Mebon oriental'), 'eau');
  assert.equal(categorie('Tonlé Sap'), 'eau');
});

test('les sites funeraires et memorials ne sont pas des temples', () => {
  assert.equal(categorie('Tuol Sleng'), 'memoire');
  assert.equal(categorie('Choeung Ek'), 'memoire');
  assert.equal(categorie('Angkor Vat'), 'temple');
});
