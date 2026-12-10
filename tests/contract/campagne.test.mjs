import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Le rapport de campagne est un artefact de preuve : il doit rester lisible et complet.
 * On teste celui qui est archivé, pas une exécution réseau.
 */
const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const RAPPORT = join(RACINE, 'docs', 'evidence', 'P12-campagne-rapport.md');

test('le rapport de campagne porte les volumes et les tiers', () => {
  assert.ok(existsSync(RAPPORT), 'rapport archivé absent');
  const texte = readFileSync(RAPPORT, 'utf8');

  for (const attendu of ['candidats du vivier', 'admis', 'pages collectées', 'écartées', 'arrêt']) {
    assert.match(texte, new RegExp(attendu), `section manquante : ${attendu}`);
  }
  assert.match(texte, /A \d+ · B \d+ · C \d+/, 'répartition des tiers absente');

  // le tableau du classement doit porter ses mesures, pas seulement des noms
  assert.match(texte, /\| # \| Lieu \| score \| mentions \| domaines \| sitelinks \|/);
  const lignes = texte.split('\n').filter((l) => /^\| \d+ \|/.test(l));
  assert.ok(lignes.length >= 10, `${lignes.length} lignes de classement`);
});

test('les entites jamais citees sont listees, pas cachees', () => {
  const texte = readFileSync(RAPPORT, 'utf8');
  assert.match(texte, /## Jamais cités \(\d+\)/);
  assert.match(texte, /faux négatifs/i, 'la section doit dire ce que cela signifie');
});
