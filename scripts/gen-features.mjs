#!/usr/bin/env node
/**
 * gen-features.mjs — docs/FEATURES.md généré depuis tests/registry.yaml.
 *
 * Un seul registre (la machine), une seule vue (l'humain). check:registry vérifie
 * que la vue est à jour : deux registres divergents valent moins qu'un seul.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..');

export function renderFeaturesMd(features) {
  const parPhase = new Map();
  for (const f of features) {
    if (!parPhase.has(f.phase)) parPhase.set(f.phase, []);
    parPhase.get(f.phase).push(f);
  }
  const phases = [...parPhase.keys()].sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));

  const icon = { done: '✓', wip: '◐', planned: '○', 'retiré': '—' };
  const lignes = [
    '# Registre des features',
    '',
    '> **Généré** depuis `tests/registry.yaml` par `npm run gen:features`. Ne pas éditer à la main.',
    '',
    'Ce registre est la mémoire du projet : une feature `done` sans test fait échouer le gate.',
    '',
  ];

  for (const phase of phases) {
    const liste = parPhase.get(phase);
    const done = liste.filter((f) => f.statut === 'done').length;
    lignes.push(`## ${phase} — ${done}/${liste.length} terminées`, '');
    lignes.push('| | Feature | Garde | Tests | Preuve |');
    lignes.push('|---|---|---|---|---|');
    for (const f of liste) {
      const tests = f.tests.length === 0 ? '—' : f.tests.map((t) => '`' + String(t).split('::')[1] + '`').join('<br>');
      lignes.push(
        `| ${icon[f.statut] ?? '?'} | **${f.id}** ${f.titre} | ${f.garde} | ${tests} | ${f.preuve ? '✓' : '—'} |`,
      );
    }
    lignes.push('');
  }

  return lignes.join('\n');
}

export function chargerRegistre(racine = RACINE) {
  return yaml.load(readFileSync(join(racine, 'tests', 'registry.yaml'), 'utf8'));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const registre = chargerRegistre();
  const cible = join(RACINE, 'docs', 'FEATURES.md');
  writeFileSync(cible, renderFeaturesMd(registre.features) + '\n');
  console.log(`✓ docs/FEATURES.md — ${registre.features.length} features`);
}
