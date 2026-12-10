import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ajouterDecision, etatArbitrage, lireDecisions } from '../../tools/decisions.mjs';
import { rejouerDecisions } from '../../app/js/projection.mjs';

const dossier = () => mkdtempSync(join(tmpdir(), 'poi-atlas-dec-'));

test('une decision valide est ecrite et relue', () => {
  const d = dossier();
  try {
    const r = ajouterDecision(d, { cas: 'cas-a', action: 'fusionner' });
    assert.equal(r.ecrit, true);
    const lignes = lireDecisions(d);
    assert.equal(lignes.length, 1);
    assert.equal(lignes[0].cas, 'cas-a');
    assert.equal(lignes[0].action, 'fusionner');
    assert.match(lignes[0].le, /^\d{4}-\d{2}-\d{2}T/);
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test('la meme decision deux fois n ecrit rien la seconde fois', () => {
  const d = dossier();
  try {
    assert.equal(ajouterDecision(d, { cas: 'a', action: 'fusionner' }).ecrit, true);
    const second = ajouterDecision(d, { cas: 'a', action: 'fusionner' });
    assert.equal(second.ecrit, false);
    assert.equal(second.raison, 'déjà décidé');
    assert.equal(lireDecisions(d).length, 1, 'un double clic ne doit pas polluer la trace');
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test('une decision differente sur le meme cas est acceptee', () => {
  const d = dossier();
  try {
    ajouterDecision(d, { cas: 'a', action: 'fusionner' });
    assert.equal(ajouterDecision(d, { cas: 'a', action: 'garder' }).ecrit, true);
    assert.equal(lireDecisions(d).length, 2);
    assert.equal(rejouerDecisions(lireDecisions(d)).get('a').action, 'garder');
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test('une action inconnue ou un cas vide est refuse', () => {
  const d = dossier();
  try {
    assert.equal(ajouterDecision(d, { cas: 'a', action: 'peut-etre' }).ecrit, false);
    assert.equal(ajouterDecision(d, { cas: '', action: 'rejeter' }).ecrit, false);
    assert.equal(existsSync(join(d, 'decisions.jsonl')), false, 'aucun fichier ne doit être créé');
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test('annuler apres coup remet le cas dans la file', () => {
  const d = dossier();
  try {
    ajouterDecision(d, { cas: 'a', action: 'rejeter' });
    ajouterDecision(d, { cas: 'a', action: 'annuler' });
    const etat = etatArbitrage(d, [{ id: 'a' }, { id: 'b' }]);
    assert.deepEqual(etat.restants, ['a', 'b']);
    assert.equal(etat.arbitres, 0);
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test('le fichier de decisions est append-only et lisible apres redemarrage', () => {
  const d = dossier();
  try {
    ajouterDecision(d, { cas: 'a', action: 'fusionner', motif: 'même temple' });
    ajouterDecision(d, { cas: 'b', action: 'garder' });
    const brut = readFileSync(join(d, 'decisions.jsonl'), 'utf8').trim().split('\n');
    assert.equal(brut.length, 2);
    // relecture comme au démarrage suivant
    const etat = etatArbitrage(d, [{ id: 'c' }]);
    assert.equal(etat.arbitres, 2);
    assert.deepEqual(etat.restants, ['c']);
    assert.equal(etat.decisions.a.motif, 'même temple');
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test('le rejeu des decisions est idempotent, meme fichier lu deux fois', () => {
  const d = dossier();
  try {
    ajouterDecision(d, { cas: 'a', action: 'fusionner' });
    ajouterDecision(d, { cas: 'b', action: 'rejeter' });
    const un = etatArbitrage(d, []);
    const deux = etatArbitrage(d, []);
    assert.deepEqual(un, deux);
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});
