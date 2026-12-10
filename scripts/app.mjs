#!/usr/bin/env node
/**
 * scripts/app.mjs — l'application locale : le poste de pilotage.
 *
 *   npm run app            # http://127.0.0.1:4173/app/console/
 *   npm run app -- --port 4180 --ouvrir
 *
 * Sert le site ET l'API de campagne sur la même origine, ce qui permet à la console
 * publiée de devenir pilotable quand elle tourne ici, et lecture seule sur Pages.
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
const url = `http://127.0.0.1:${port}/app/console/`;

const serveur = await lancerServeur({ racine: RACINE, port });
console.log(`poi-atlas — poste de pilotage : ${url}`);
console.log('les campagnes tournent côté serveur : fermer l’onglet ne les arrête pas.');

if (ouvrir) spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();

const arreter = async () => {
  await serveur.fermer();
  process.exit(0);
};
process.on('SIGINT', arreter);
process.on('SIGTERM', arreter);
