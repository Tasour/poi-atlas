import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkDocs } from '../../scripts/check-docs.mjs';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

test('aucun lien relatif casse', () => {
  const { errors } = checkDocs(RACINE);
  const casses = errors.filter((e) => e.message.startsWith('lien cassé'));
  assert.deepEqual(casses, [], JSON.stringify(casses, null, 2));
});

test('chaque adr a un statut et une date', () => {
  const { errors } = checkDocs(RACINE);
  const adr = errors.filter((e) => e.message.includes('ADR'));
  assert.deepEqual(adr, [], JSON.stringify(adr, null, 2));
});

test('les fichiers fondateurs existent', () => {
  const { errors } = checkDocs(RACINE);
  const absents = errors.filter((e) => e.message === 'fichier fondateur absent');
  assert.deepEqual(absents, []);
});

test('aucun secret en clair', () => {
  const { errors } = checkDocs(RACINE);
  const secrets = errors.filter((e) => e.message.startsWith('secret probable'));
  assert.deepEqual(secrets, []);
});
