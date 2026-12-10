import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assembler, DOSSIERS, FICHIERS_RACINE } from '../../scripts/assemble.mjs';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Chemins critiques : sans eux, le site paraît fonctionner mais ne sert à rien. */
const CRITIQUES = [
  'index.html',
  '.nojekyll',
  'sw.js', // sa portée dépend de sa place : à la racine, pas dans app/
  'sw-manifest.json',
  'app/index.html',
  'app/carte.html',
  'app/hors-ligne.html',
  'app/manifest.webmanifest',
  'app/js/menu.js',
  'app/js/carte.js',
  'app/js/hors-ligne-page.mjs',
  'app/vendor/maplibre/maplibre-gl.mjs',
  'data/destinations.json',
  'data/cambodge/poi-lite.json',
  'data/cambodge/poi-full.json',
  'data/cambodge/offline-tiles.json',
  'kml/cambodge.kmz',
];

test('le site assemble contient tous les fichiers critiques', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'poi-atlas-site-'));
  try {
    const r = assembler({ racine: RACINE, sortie: join(tmp, 'site') });
    assert.ok(r.ok, `fichiers manquants : ${r.manquants.join(', ')}`);
    const absents = CRITIQUES.filter((c) => !existsSync(join(r.sortie, c)));
    assert.deepEqual(absents, [], `absents du site publié : ${absents.join(', ')}`);
    assert.ok(r.fichiers > 40, `${r.fichiers} fichiers assemblés`);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('toute ressource referencee par une page existe dans le site', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'poi-atlas-liens-'));
  try {
    const r = assembler({ racine: RACINE, sortie: join(tmp, 'site') });
    const pages = ['app/index.html', 'app/carte.html', 'app/hors-ligne.html', 'index.html'];
    const manquants = [];

    for (const page of pages) {
      const html = readFileSync(join(r.sortie, page), 'utf8');
      const refs = [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
        .map((m) => m[1])
        .filter((u) => !/^(https?:|data:|mailto:|#)/.test(u));
      for (const ref of refs) {
        const chemin = join(r.sortie, dirname(page), ref.split('?')[0]);
        if (!existsSync(chemin)) manquants.push(`${page} → ${ref}`);
      }
    }
    assert.deepEqual(manquants, [], manquants.join(' | '));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('le service worker est declare une seule fois, a la racine', () => {
  // il est référencé depuis le JS, pas depuis le HTML : on le vérifie explicitement
  assert.ok(FICHIERS_RACINE.includes('sw.js'));
  assert.ok(!DOSSIERS.includes('sw.js'));
  const js = readFileSync(join(RACINE, 'app/js/enregistrement.mjs'), 'utf8');
  assert.match(js, /register\('\.\.\/sw\.js'/);
  assert.ok(existsSync(join(RACINE, 'sw.js')));
});

test('le manifeste du service worker ne cite que des fichiers presents', () => {
  const manifeste = JSON.parse(readFileSync(join(RACINE, 'sw-manifest.json'), 'utf8'));
  const absents = manifeste.fichiers
    .map((f) => f.chemin)
    .filter((c) => !existsSync(join(RACINE, c)));
  assert.deepEqual(absents, [], `précachés mais absents : ${absents.join(', ')}`);
});
