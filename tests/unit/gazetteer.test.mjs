import { test } from 'node:test';
import assert from 'node:assert/strict';
import { construireIndex, contexte, normaliser, trouverMentions } from '../../tools/gazetteer.mjs';

const ENTITES = [
  { id: 'Q43473', nom: 'Angkor Vat', alias: ['Angkor Wat', 'អង្គរវត្ត'] },
  { id: 'Q1059258', nom: 'Bayon', alias: [] },
  { id: 'Q1803382', nom: 'Ta Prohm', alias: ['Prasat Ta Prohm'] },
  { id: 'Q839954', nom: 'Prasat Kravan', alias: [] },
];

const index = construireIndex(ENTITES);

test('la normalisation ignore accents, casse et ponctuation', () => {
  assert.equal(normaliser('Angkor Vat'), 'angkor vat');
  assert.equal(normaliser('  ÉCOLE   française ! '), 'ecole francaise');
  assert.equal(normaliser("Parc d'Angkor"), 'parc d angkor');
  assert.equal(normaliser(null), '');
});

test('un alias alternatif est trouve comme le nom principal', () => {
  const mentions = trouverMentions('Nous avons visité Angkor Wat au lever du soleil.', index);
  assert.equal(mentions.length, 1);
  assert.equal(mentions[0].id, 'Q43473');
});

test('la casse et les accents ne font pas rater une mention', () => {
  const mentions = trouverMentions('ANGKOR VAT, puis bayon.', index);
  const ids = mentions.map((m) => m.id).sort();
  assert.deepEqual(ids, ['Q1059258', 'Q43473']);
});

test('le nom khmer est reconnu', () => {
  const mentions = trouverMentions('Le temple អង្គរវត្ត est le plus grand.', index);
  assert.equal(mentions[0].id, 'Q43473');
});

test('un alias long gagne sur un nom court contenu dedans', () => {
  const avecChevauchement = construireIndex([
    { id: 'Q1', nom: 'Ta Prohm' },
    { id: 'Q2', nom: 'Prasat Ta Prohm' },
  ]);
  const mentions = trouverMentions('Le Prasat Ta Prohm est envahi par les arbres.', avecChevauchement);
  assert.deepEqual(mentions.map((m) => m.id), ['Q2'], 'le nom le plus long doit gagner');
});

test('chaque entite n est comptee qu une fois par page', () => {
  const texte = 'Angkor Vat, encore Angkor Vat, toujours Angkor Wat.';
  const mentions = trouverMentions(texte, index);
  assert.equal(mentions.filter((m) => m.id === 'Q43473').length, 1);
});

test('une entite absente ne produit aucune mention', () => {
  assert.deepEqual(trouverMentions('Rien de connu ici, juste du texte.', index), []);
  assert.deepEqual(trouverMentions('', index), []);
});

test('un alias ambigu est signale', () => {
  const ambigu = construireIndex([
    { id: 'Q1', nom: 'Angkor' },
    { id: 'Q2', nom: 'Angkor' },
  ]);
  const mentions = trouverMentions('Le site d Angkor est immense.', ambigu);
  assert.equal(mentions.length, 2);
  assert.ok(mentions.every((m) => m.ambigu), 'les deux mentions doivent être marquées ambiguës');
});

test('un alias d un seul mot trop court est ignore', () => {
  const petit = construireIndex([{ id: 'Q1', nom: 'Wat' }]);
  assert.deepEqual(trouverMentions('un wat au bord de la route', petit), []);
});

test('la position de la mention permet de retrouver le nom dans le texte', () => {
  const texte = 'Le site de Ta Prohm se visite tôt.';
  const [m] = trouverMentions(texte, index);
  const mots = texte.split(/\s+/);
  assert.equal(mots.slice(m.debut, m.fin).join(' '), 'Ta Prohm');
});

test('le contexte donne une fenetre lisible autour de la mention', () => {
  const texte = 'Un deux trois quatre cinq six Ta Prohm sept huit neuf dix onze douze';
  const [m] = trouverMentions(texte, index);
  const c = contexte(texte, m, 2);
  assert.match(c, /Ta Prohm/);
  assert.ok(c.split(' ').length < texte.split(' ').length);
});
