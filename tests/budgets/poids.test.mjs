import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SLUG = 'cambodge';
const DIR = join(RACINE, 'data', SLUG);

const octets = (rel) => statSync(join(RACINE, rel)).size;
const gz = (rel) => gzipSync(readFileSync(join(RACINE, rel))).length;
const nPoI = JSON.parse(readFileSync(join(DIR, 'poi-lite.json'), 'utf8')).pois.length;

test('poi-lite tient dans son budget', () => {
  const taille = gz(`data/${SLUG}/poi-lite.json`);
  // budget mesuré : 43 o/POI gz → ~13 Ko pour 300 POI. Marge fixée à 16 Ko.
  assert.ok(taille <= 16 * 1024, `${taille} o gz > 16 Ko`);
  const parPoi = taille / nPoI;
  assert.ok(parPoi <= 55, `${Math.round(parPoi)} o/POI : trop lourd pour tenir 300 POI en 16 Ko`);
  assert.ok(parPoi * 300 <= 16 * 1024, `${Math.round(parPoi * 300)} o pour 300 POI`);
});

test('poi-full tient dans son budget', () => {
  const taille = gz(`data/${SLUG}/poi-full.json`);
  assert.ok(taille <= 180 * 1024, `${taille} o gz > 180 Ko`);
});

test('chaque image respecte le budget de sa taille', () => {
  const budgets = { 320: 12 * 1024, 800: 55 * 1024, 1600: 180 * 1024 };
  const fichiers = readdirSync(join(DIR, 'img')).filter((f) => f.endsWith('.avif'));
  assert.ok(fichiers.length > 0, 'aucune image produite');
  for (const f of fichiers) {
    const largeur = Number(f.match(/-(\d+)\.avif$/)[1]);
    const budget = budgets[largeur];
    assert.ok(budget, `largeur inattendue : ${f}`);
    const taille = statSync(join(DIR, 'img', f)).size;
    assert.ok(taille <= budget, `${f} : ${taille} o > ${budget}`);
  }
});

test('le dossier image reste sous 20 Mo', () => {
  const total = readdirSync(join(DIR, 'img')).reduce((n, f) => n + statSync(join(DIR, 'img', f)).size, 0);
  assert.ok(total <= 20 * 1024 * 1024, `${(total / 1e6).toFixed(1)} Mo`);
});

test('le KMZ reste sous 300 Ko', () => {
  const taille = octets(`kml/${SLUG}.kmz`);
  assert.ok(taille <= 300 * 1024, `${taille} o`);
});

test('le manifeste du service worker couvre toutes les donnees', () => {
  const sw = JSON.parse(readFileSync(join(RACINE, 'sw-manifest.json'), 'utf8'));
  const chemins = new Set(sw.fichiers.map((f) => f.chemin));
  for (const rel of ['poi-lite.json', 'poi-full.json', 'meta.json', 'offline-tiles.json']) {
    assert.ok(chemins.has(`data/${SLUG}/${rel}`), `${rel} absent du manifeste`);
  }
  const images = readdirSync(join(DIR, 'img'));
  for (const img of images) {
    assert.ok(chemins.has(`data/${SLUG}/img/${img}`), `${img} absent du manifeste`);
  }
  assert.ok(sw.total_octets > 0);
  assert.match(sw.empreinte, /^[0-9a-f]{12}$/, 'empreinte absente ou mal formée');
});
