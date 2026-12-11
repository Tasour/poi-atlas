import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nomExploitable } from '../../tools/categories.mjs';


test('un commerce ou une clinique n est pas une destination', () => {
  for (const nom of ['Chenda Polyclinic', 'Coffee Berry', 'Kampot Guesthouse', 'Angkor Bank', 'Garage Sokha']) {
    assert.equal(nomExploitable(nom), false, nom);
  }
});

test('un nom generique pluriel ou animalier est ecarte', () => {
  for (const nom of ['Portail', 'Statues', 'Ducks', 'Birds']) {
    assert.equal(nomExploitable(nom), false, nom);
  }
});

test('un vrai lieu garde son nom meme s il contient un mot courant', () => {
  for (const nom of ['Bassac Lane', 'Wat Phnom', 'Baray occidental', 'Tuol Sleng', 'Koh Ker']) {
    assert.equal(nomExploitable(nom), true, nom);
  }
});
