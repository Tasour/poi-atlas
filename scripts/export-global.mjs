#!/usr/bin/env node
/** CLI de l'export Organic Maps global : node scripts/export-global.mjs */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { exporterAtlas } from '../tools/export-global.mjs';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..');

try {
  const r = exporterAtlas({ racine: RACINE });
  console.log(
    `export global — ${r.entrees} collection(s), ${r.points} point(s), ` +
      `${r.lignes} tracé(s), ${(r.octets / 1e6).toFixed(1)} Mo → ${r.chemin}`,
  );
} catch (e) {
  console.error('export global échoué :', e.message);
  process.exit(1);
}
