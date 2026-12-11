import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  categoriesPresentes,
  compterParTier,
  ecrireHash,
  etatParDefaut,
  filtrer,
  libelle,
  lireHash,
  normaliser,
} from '../../app/js/filtres.mjs';

const POIS = [
  { id: 'Q1', nom: 'Angkor Vat', coord: [103.8667, 13.4125], tier: 'A', cat: 'temple' },
  { id: 'Q2', nom: 'Ta Prohm', coord: [103.8892, 13.435], tier: 'A', cat: 'temple' },
  { id: 'Q3', nom: 'Tonlé Sap', coord: [104.0667, 12.8833], tier: 'A', cat: 'eau' },
  { id: 'Q4', nom: 'Neak Pean', coord: [103.8944, 13.4631], tier: 'B', cat: 'temple' },
  { id: 'Q5', nom: 'Bokor', coord: [104.0173, 10.6304], tier: 'C', cat: 'ville' },
];

test('le hash vide donne le defaut : A, B et C, sans filtre de categorie', () => {
  for (const h of ['', '#', null, undefined]) {
    const e = lireHash(h);
    assert.deepEqual([...e.tiers].sort(), ['A', 'B', 'C']);
    assert.equal(e.cat, '');
    assert.equal(e.q, '');
  }
});

test('le hash est relu dans toutes ses dimensions', () => {
  const e = lireHash('#t=ab&c=temple&q=angkor');
  assert.deepEqual([...e.tiers].sort(), ['A', 'B']);
  assert.equal(e.cat, 'temple');
  assert.equal(e.q, 'angkor');
});

test('un tier inconnu est ignore', () => {
  assert.deepEqual([...lireHash('#t=az').tiers].sort(), ['A']);
});

test('un tier vide retombe sur tous les tiers', () => {
  assert.deepEqual([...lireHash('#t=').tiers].sort(), ['A', 'B', 'C']);
});

test('une categorie inconnue est ignoree', () => {
  assert.equal(lireHash('#c=restaurant').cat, '');
});

test('le hash ecrit ne garde que ce qui s ecarte du defaut', () => {
  const defaut = etatParDefaut();
  assert.equal(ecrireHash(defaut), '');
  defaut.tiers = new Set(['A']);
  assert.equal(ecrireHash(defaut), '#t=a');
  // A+B+C est le défaut : seul le filtre de catégorie s'écrit
  assert.equal(ecrireHash({ tiers: new Set(['A', 'B', 'C']), cat: 'eau', q: '' }), '#c=eau');
  // A+B s'écarte du défaut : le hash doit le dire, sinon on ne peut plus partager « sans les C »
  assert.equal(
    ecrireHash({ tiers: new Set(['A', 'B']), cat: 'temple', q: 'angkor vat' }),
    '#t=ab&c=temple&q=angkor+vat',
  );
});

test('le hash fait un aller-retour sans perte', () => {
  const etats = [
    { tiers: new Set(['A', 'B', 'C']), cat: '', q: '' },
    { tiers: new Set(['A']), cat: '', q: '' },
    { tiers: new Set(['B', 'C']), cat: 'temple', q: 'ta prohm' },
  ];
  for (const e of etats) {
    const relu = lireHash(ecrireHash(e));
    assert.deepEqual([...relu.tiers].sort(), [...e.tiers].sort());
    assert.equal(relu.cat, e.cat);
    assert.equal(relu.q, e.q);
  }
});

test('normaliser ignore accents casse et espaces', () => {
  assert.equal(normaliser('  Tonlé SAP '), 'tonle sap');
  assert.equal(normaliser('Angkor Vat'), normaliser('ANGKOR VAT'));
  assert.equal(normaliser(null), '');
});

test('filtrer applique les trois criteres ensemble', () => {
  // le défaut affiche les trois tiers : les 5 lieux de la fixture
  const defaut = filtrer(POIS, etatParDefaut());
  assert.equal(defaut.length, 5);
  const tous = filtrer(POIS, { tiers: new Set(['A', 'B', 'C']), cat: '', q: '' });
  assert.equal(tous.length, 5);

  const tierA = filtrer(POIS, { tiers: new Set(['A']), cat: '', q: '' });
  assert.deepEqual(
    tierA.map((p) => p.id),
    ['Q1', 'Q2', 'Q3'],
  );

  const temples = filtrer(POIS, { tiers: new Set(['A', 'B']), cat: 'temple', q: '' });
  assert.deepEqual(
    temples.map((p) => p.id),
    ['Q1', 'Q2', 'Q4'],
  );

  const recherche = filtrer(POIS, { tiers: new Set(['A', 'B', 'C']), cat: '', q: 'angkor' });
  assert.deepEqual(
    recherche.map((p) => p.id),
    ['Q1'],
  );

  const sansAccent = filtrer(POIS, { tiers: new Set(['A', 'B', 'C']), cat: '', q: 'tonle' });
  assert.deepEqual(
    sansAccent.map((p) => p.id),
    ['Q3'],
  );

  const aucun = filtrer(POIS, { tiers: new Set(['C']), cat: 'temple', q: '' });
  assert.equal(aucun.length, 0);
});

test('les compteurs par tier sont justes', () => {
  assert.deepEqual(compterParTier(POIS), { A: 3, B: 1, C: 1 });
});

test('seules les categories presentes sont proposees, dans l ordre declare', () => {
  assert.deepEqual(categoriesPresentes(POIS), ['temple', 'ville', 'eau']);
});

test('les categories ont un libelle lisible', () => {
  assert.equal(libelle('site_archeo'), 'Site archéologique');
  assert.equal(libelle('inconnue'), 'inconnue');
});

test('la recherche regarde aussi le résumé et les alias', () => {
  const pois = [
    { id: 'Q1', nom: 'Angkor Vat', coord: [1, 1], tier: 'A', cat: 'temple', resume: 'Le plus grand temple du royaume khmer.' },
    { id: 'Q2', nom: 'Bayon', coord: [1, 1], tier: 'A', cat: 'temple', resume: 'Temple aux visages.' },
  ];
  const parResume = filtrer(pois, { tiers: new Set(['A', 'B', 'C']), cat: '', q: 'royaume khmer' });
  assert.deepEqual(parResume.map((p) => p.id), ['Q1']);
  const parAlias = filtrer(
    [{ ...pois[1], alias: ['Prasat Bayon'] }],
    { tiers: new Set(['A', 'B', 'C']), cat: '', q: 'prasat' },
  );
  assert.equal(parAlias.length, 1);
});
