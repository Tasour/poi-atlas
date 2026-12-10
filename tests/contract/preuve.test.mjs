import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * La preuve est un artefact : elle doit rester mesurée, complète, et dire ses limites.
 * On vérifie celle qui est archivée, pas une exécution réseau.
 */
const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const RAPPORT = join(RACINE, 'docs', 'evidence', 'P14-rapport.md');

test('le rapport de preuve porte ses mesures et ses limites', () => {
  assert.ok(existsSync(RAPPORT), 'rapport de preuve absent');
  const t = readFileSync(RAPPORT, 'utf8');

  for (const section of ['## Volumes', '## Saturation', '## Précision', '## Ce que cette preuve ne dit pas']) {
    assert.ok(t.includes(section), `section manquante : ${section}`);
  }
  assert.match(t, /\| POI publiés \| \d+ \|/);
  assert.match(t, /Précision stricte : \*\*\d+\/\d+/, 'la précision doit être chiffrée');
});

test('le rappel UNESCO est calcule, pas affirme', () => {
  const t = readFileSync(RAPPORT, 'utf8');
  // trois sites, deux compteurs : tier A et A+B
  assert.match(t, /dans le tier A : \*\*\d\/3\*\*/);
  assert.match(t, /dans A\+B : \*\*\d\/3\*\*/);
  // et le rapport dit explicitement ce qui n'est pas prouvable
  assert.match(t, /exhaustivité n est pas prouvable|exhaustivité n'est pas prouvable/i);
});
