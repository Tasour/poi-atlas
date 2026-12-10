#!/usr/bin/env node
/**
 * scripts/console.mjs — lance la console d'acquisition.
 *
 *   node scripts/console.mjs                # http://127.0.0.1:4173/console/
 *   node scripts/console.mjs --port 4180
 */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { lancerServeur } from '../tools/server.mjs';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..');

const arg = (nom, defaut) => {
  const i = process.argv.indexOf(`--${nom}`);
  return i === -1 ? defaut : process.argv[i + 1];
};

const port = Number(arg('port', 4173));
const ouvrir = process.argv.includes('--ouvrir');

const serveur = await lancerServeur({ racine: RACINE, port });
const url = `${serveur.url}/console/`;
console.log(`console : ${url}`);

if (ouvrir) {
  spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
}

const arreter = async () => {
  await serveur.fermer();
  process.exit(0);
};
process.on('SIGINT', arreter);
process.on('SIGTERM', arreter);
