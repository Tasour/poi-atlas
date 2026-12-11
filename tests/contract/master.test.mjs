import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateMaster } from '../../scripts/validate.mjs';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FIXTURE = JSON.parse(readFileSync(join(RACINE, 'fixtures/master-15.json'), 'utf8'));

const clone = () => structuredClone(FIXTURE);
const regles = (doc) => validateMaster(doc).errors.map((e) => e.rule);

test('fixture valide', () => {
  const { ok, errors } = validateMaster(FIXTURE);
  assert.equal(ok, true, JSON.stringify(errors, null, 2));
  assert.equal(FIXTURE.pois.length, 15);
});

test('coord hors bbox rejetee', () => {
  const doc = clone();
  doc.pois[0].coord = [6.3153, 48.4747]; // Bayon, Meurthe-et-Moselle
  assert.ok(regles(doc).includes('coord/bbox'));
});

test('coordonnee a 5 decimales rejetee', () => {
  const doc = clone();
  doc.pois[0].coord = [103.86675, 13.4125];
  assert.ok(regles(doc).includes('coord/precision'));
});

test('id duplique rejete', () => {
  const doc = clone();
  doc.pois[1].id = doc.pois[0].id;
  assert.ok(regles(doc).includes('id/unique'));
});

test('resume sans resume_src rejete', () => {
  const doc = clone();
  const avecResume = doc.pois.find((p) => p.resume && p.resume_src);
  delete avecResume.resume_src;
  assert.ok(regles(doc).includes('resume/src'));
});

test('media sans licence rejete', () => {
  const doc = clone();
  const avecMedia = doc.pois.find((p) => p.media_src);
  delete avecMedia.media_src.licence;
  assert.ok(regles(doc).includes('media/attributs'));
});

test('verbatim sans source rejete', () => {
  const doc = clone();
  const p = doc.pois.find((x) => x.verbatims && x.verbatims.length);
  delete p.verbatims[0].src;
  assert.ok(regles(doc).includes('verbatim/source'));
});

test('null explicite rejete', () => {
  const doc = clone();
  doc.pois[0].province = null;
  assert.ok(regles(doc).includes('null/interdit'));
});

test('valeur d enum inconnue rejetee', () => {
  const doc = clone();
  doc.pois[0].tier = 'D';
  assert.ok(regles(doc).includes('schema'));
  const doc2 = clone();
  doc2.pois[0].cat = 'temple2';
  assert.ok(regles(doc2).includes('schema'));
});

test('score hors bornes rejete', () => {
  // l'échelle du score est ouverte jusqu'à 20 : au-delà, c'est une erreur de calcul
  const doc = clone();
  doc.pois[0].score = 21;
  assert.ok(regles(doc).includes('schema'));

  const negatif = clone();
  negatif.pois[0].score = -1;
  assert.ok(regles(negatif).includes('schema'));
});

test('identifiant malforme rejete', () => {
  const doc = clone();
  doc.pois[0].id = 'Q0';
  assert.ok(regles(doc).includes('schema'));
});

test('destination bbox incoherent rejete', () => {
  const doc = clone();
  doc.destination.bbox = [107, 10, 102, 14];
  assert.ok(regles(doc).includes('destination/bbox'));
});

test('version malformee rejetee', () => {
  const doc = clone();
  doc.version = '1';
  assert.ok(regles(doc).includes('schema'));
});

test('poi non objet rejete', () => {
  const doc = clone();
  doc.pois.push('Angkor');
  assert.equal(validateMaster(doc).ok, false);
});

test('aucune regle ne se declenche sur la fixture', () => {
  assert.deepEqual(regles(FIXTURE), []);
});

test('chaque destination publiee porte son propre certificat', () => {
  // une tuile sans certificat affiche un nombre de lieux sans dire s'il est complet
  const destinations = JSON.parse(
    readFileSync(join(RACINE, 'data/destinations.json'), 'utf8'),
  ).destinations;
  for (const d of destinations) {
    const f = join(RACINE, 'data', d.slug, 'certificat.json');
    assert.ok(existsSync(f), `certificat absent pour ${d.slug}`);
    const c = JSON.parse(readFileSync(f, 'utf8'));
    // le contrat réel du certificat : un verdict et les lignes qui le justifient
    assert.equal(typeof c.complet, 'boolean', `complet absent pour ${d.slug}`);
    assert.ok(Array.isArray(c.lignes) && c.lignes.length > 0, `lignes absentes pour ${d.slug}`);
    assert.ok(c.lignes.every((l) => typeof l.bloquant === 'boolean'));
    assert.equal(typeof c.slug, 'string');
  }
});
