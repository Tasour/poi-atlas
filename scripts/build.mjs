#!/usr/bin/env node
/**
 * scripts/build.mjs — CLI du build.
 *
 *   node scripts/build.mjs                        # src/master.json → data/
 *   node scripts/build.mjs --master fixtures/master-15.json
 *   node scripts/build.mjs --no-media             # sans réseau
 */
import { readFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { construire } from '../tools/build.mjs';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..');

const arg = (nom, defaut) => {
  const i = process.argv.indexOf(`--${nom}`);
  if (i === -1) return defaut;
  const v = process.argv[i + 1];
  return v && !v.startsWith('--') ? v : true;
};

const masterPath = arg('master', 'src/master.json');
const sortie = arg('out', 'data');
const media = !process.argv.includes('--no-media');
const forcer = process.argv.includes('--force-media');

const master = JSON.parse(readFileSync(resolve(RACINE, masterPath), 'utf8'));

try {
  await construire({
    master,
    racine: RACINE,
    sortie: String(sortie),
    media,
    // par défaut on réutilise : un AVIF déjà présent n'est pas réencodé (lent et inutile)
    reutiliserMedia: !forcer,
    log: (m) => console.log(m),
  });
} catch (e) {
  console.error('build échoué :', e.message);
  process.exit(1);
}
