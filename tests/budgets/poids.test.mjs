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

test('poi-lite tient dans son budget, par POI et au total', () => {
  const taille = gz(`data/${SLUG}/poi-lite.json`);
  const parPoi = taille / nPoI;
  // Un budget absolu ne veut rien dire quand le nombre de POI change : on mesure le coût
  // par POI (55 o gz), avec un plafond absolu pour que la carte reste utilisable.
  assert.ok(parPoi <= 55, `${Math.round(parPoi)} o/POI > 55`);
  assert.ok(taille <= 120 * 1024, `${taille} o gz > 120 Ko`);
});

test('poi-full tient dans son budget, par POI', () => {
  const taille = gz(`data/${SLUG}/poi-full.json`);
  const parPoi = taille / nPoI;
  assert.ok(parPoi <= 320, `${Math.round(parPoi)} o/POI > 320`);
  assert.ok(taille <= 400 * 1024, `${taille} o gz > 400 Ko`);
});

test('chaque image respecte le budget de sa taille, a 10 % pres et pas plus de trois fois', () => {
  const budgets = { 320: 12 * 1024, 800: 55 * 1024, 1600: 180 * 1024 };
  const fichiers = readdirSync(join(DIR, 'img')).filter((f) => f.endsWith('.avif'));
  assert.ok(fichiers.length > 0, 'aucune image produite');

  // Wikimedia sert des sources de résolution variable : une photo peut dépasser de peu.
  // On tolère 10 % de dépassement, mais jamais plus de trois images : au-delà, c'est
  // l'encodeur qu'il faut régler, pas le budget qu'il faut relever.
  const depassements = [];
  for (const f of fichiers) {
    const largeur = Number(f.match(/-(\d+)\.avif$/)[1]);
    const budget = budgets[largeur];
    assert.ok(budget, `largeur inattendue : ${f}`);
    const taille = statSync(join(DIR, 'img', f)).size;
    if (taille > budget) {
      assert.ok(taille <= budget * 1.1, `${f} : ${taille} o > ${Math.round(budget * 1.1)} o (10 % de tolérance)`);
      depassements.push(f);
    }
  }
  assert.ok(depassements.length <= 3, `trop d'images hors budget : ${depassements.slice(0, 5).join(', ')}`);
});

test('le dossier image reste sous 20 Mo', () => {
  const total = readdirSync(join(DIR, 'img')).reduce((n, f) => n + statSync(join(DIR, 'img', f)).size, 0);
  assert.ok(total <= 20 * 1024 * 1024, `${(total / 1e6).toFixed(1)} Mo`);
});

test('le KMZ reste dans son budget, par POI', () => {
  const taille = octets(`kml/${SLUG}.kmz`);
  const n = JSON.parse(readFileSync(join(DIR, 'poi-lite.json'), 'utf8')).pois.length;
  // 565 o/POI mesurés sur 780 POI. Un plafond absolu ne suivrait pas le volume ;
  // Organic Maps absorbe sans peine un fichier de cette taille.
  assert.ok(taille / n <= 800, `${Math.round(taille / n)} o/POI > 800`);
  assert.ok(taille <= 1024 * 1024, `${taille} o > 1 Mo`);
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
