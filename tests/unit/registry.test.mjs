import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';
import { checkRegistry } from '../../scripts/check-registry.mjs';
import { renderFeaturesMd, chargerRegistre } from '../../scripts/gen-features.mjs';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const feature = (over = {}) => ({
  id: 'FEAT-001',
  phase: 'P0',
  titre: 'Une feature de test suffisamment longue',
  statut: 'done',
  tests: [],
  preuve: null,
  garde: 'Une garde explicite et lisible',
  ...over,
});

/** Fabrique un faux dépôt minimal et renvoie son chemin. */
function fabrique({ phases = [], features = [], fichiers = {} } = {}) {
  const racine = mkdtempSync(join(tmpdir(), 'poi-atlas-reg-'));
  mkdirSync(join(racine, 'tests'), { recursive: true });
  mkdirSync(join(racine, 'docs'), { recursive: true });
  writeFileSync(
    join(racine, 'tests', 'registry.yaml'),
    yaml.dump({ phases_fermees: phases, features }),
  );
  writeFileSync(join(racine, 'docs', 'FEATURES.md'), renderFeaturesMd(features) + '\n');
  for (const [chemin, contenu] of Object.entries(fichiers)) {
    const abs = join(racine, chemin);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, contenu);
  }
  return racine;
}

const messages = (racine) => checkRegistry(racine).errors.map((e) => e.message).join(' | ');

test('feature done sans test refusee', () => {
  const racine = fabrique({ features: [feature({ tests: [] })] });
  assert.match(messages(racine), /feature done sans test/);
});

test('test skip refuse', () => {
  const racine = fabrique({
    features: [feature({ tests: ['tests/x.test.mjs::bidule'] })],
    fichiers: { 'tests/x.test.mjs': "test.skip('bidule', () => {});\n" },
  });
  assert.match(messages(racine), /test désactivé/);
});

test('test inexistant refuse', () => {
  const racine = fabrique({
    features: [feature({ tests: ['tests/absent.test.mjs::quelque chose'] })],
  });
  assert.match(messages(racine), /introuvable/);
});

test('nom de test absent du fichier refuse', () => {
  const racine = fabrique({
    features: [feature({ tests: ['tests/y.test.mjs::nom qui n existe pas'] })],
    fichiers: { 'tests/y.test.mjs': "test('autre chose', () => {});\n" },
  });
  assert.match(messages(racine), /nom de test absent/);
});

test('feature planned en phase fermee refusee', () => {
  const racine = fabrique({
    phases: ['P1'],
    features: [feature({ phase: 'P1', statut: 'planned' })],
  });
  assert.match(messages(racine), /phase P1 fermée/);
});

test('feature planned en phase ouverte acceptee', () => {
  const racine = fabrique({
    phases: ['P1'],
    features: [
      feature({ id: 'FEAT-001', phase: 'P1', statut: 'done', tests: ['tests/z.test.mjs::ok'] }),
      feature({ id: 'FEAT-002', phase: 'P2', statut: 'planned' }),
    ],
    fichiers: { 'tests/z.test.mjs': "test('ok', () => {});\n" },
  });
  assert.equal(checkRegistry(racine).ok, true, messages(racine));
});

test('identifiant duplique refuse', () => {
  const racine = fabrique({
    features: [
      feature({ id: 'FEAT-001' }),
      feature({ id: 'FEAT-001', titre: 'Une autre feature de test' }),
    ],
  });
  assert.match(messages(racine), /identifiant dupliqué/);
});

test('features md a jour', () => {
  const registre = chargerRegistre(RACINE);
  const cible = join(RACINE, 'docs', 'FEATURES.md');
  assert.ok(existsSync(cible), 'docs/FEATURES.md absent');
  assert.equal(
    readFileSync(cible, 'utf8'),
    renderFeaturesMd(registre.features) + '\n',
    'docs/FEATURES.md périmé — lancer npm run gen:features',
  );
});

test('le registre reel est coherent', () => {
  const { ok, errors } = checkRegistry(RACINE);
  assert.equal(ok, true, errors.map((e) => `${e.id} ${e.message}`).join(' | '));
});
