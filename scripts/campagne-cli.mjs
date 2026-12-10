#!/usr/bin/env node
/**
 * scripts/campagne-cli.mjs — lance une campagne dans son **propre processus**.
 *
 * Pourquoi détaché : une campagne dure des heures, et le poste de pilotage peut être
 * redémarré (mise à jour, `systemctl restart`). Tant qu'elle vivait dans le processus du
 * serveur, un redémarrage la tuait — vérifié à la dure.
 *
 *   node scripts/campagne-cli.mjs '{"slug":"cambodge","pages":6000}'
 */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lancerCampagne } from '../tools/campagne.mjs';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..');

const options = JSON.parse(process.argv[2] ?? '{}');
const { racine = RACINE, ...reste } = options;

try {
  const r = await lancerCampagne({ racine, ...reste });
  console.log(`campagne ${r.id} terminée : ${r.resume.pages} pages, ${r.resume.entites} entités`);
  process.exit(0);
} catch (e) {
  console.error(`campagne interrompue : ${e.message}`);
  process.exit(1);
}
