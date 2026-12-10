#!/usr/bin/env node
/**
 * scripts/assemble.mjs — construit le site publié, une seule fois, pour tout le monde.
 *
 * Cette liste vivait dans le YAML du workflow : oublier `sw.js` a produit un service
 * worker en 404 en production alors que tous les tests locaux passaient. Elle vit
 * maintenant ici, et un test de contrat la vérifie.
 */
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Fichiers à la racine du site : le service worker doit y être, sa portée en dépend. */
export const FICHIERS_RACINE = ['index.html', '.nojekyll', 'sw.js', 'sw-manifest.json'];

/** Arborescences copiées telles quelles. */
export const DOSSIERS = ['app', 'data', 'kml'];

/**
 * @param {object} [options]
 * @param {string} [options.racine]
 * @param {string} [options.sortie]  relatif à la racine ('_site')
 * @returns {{ok: boolean, sortie: string, manquants: string[], fichiers: number, octets: number}}
 */
export function assembler({ racine = RACINE, sortie = '_site', vide = true } = {}) {
  const destination = join(racine, sortie);
  if (vide && existsSync(destination)) rmSync(destination, { recursive: true, force: true });
  mkdirSync(destination, { recursive: true });

  const manquants = [];
  for (const fichier of FICHIERS_RACINE) {
    const source = join(racine, fichier);
    if (!existsSync(source)) {
      manquants.push(fichier);
      continue;
    }
    cpSync(source, join(destination, fichier));
  }
  for (const dossier of DOSSIERS) {
    const source = join(racine, dossier);
    if (!existsSync(source)) {
      manquants.push(dossier + '/');
      continue;
    }
    cpSync(source, join(destination, dossier), { recursive: true });
  }

  const compter = (dir) => {
    let n = 0;
    let octets = 0;
    for (const nom of readdirSync(dir)) {
      const p = join(dir, nom);
      const st = statSync(p);
      if (st.isDirectory()) {
        const r = compter(p);
        n += r.n;
        octets += r.octets;
      } else {
        n++;
        octets += st.size;
      }
    }
    return { n, octets };
  };
  const { n, octets } = compter(destination);

  return { ok: manquants.length === 0, sortie: destination, manquants, fichiers: n, octets };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const r = assembler();
  if (!r.ok) {
    console.error(`assemblage incomplet — manquants : ${r.manquants.join(', ')}`);
    process.exit(1);
  }
  console.log(`_site — ${r.fichiers} fichiers, ${(r.octets / 1024 / 1024).toFixed(1)} Mo`);
}
