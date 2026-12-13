/**
 * tests/e2e/carte-calques.test.mjs — les contrôles de la carte.
 *
 * Chaque test porte sur un comportement observable, pas sur l'existence d'un bouton :
 * un bouton qui ne fait rien passerait un test de présence.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lancerServeur } from '../../tools/server.mjs';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
let serveur;
let navigateur;

test.before(async () => {
  serveur = await lancerServeur({ racine: RACINE, port: 0 });
  navigateur = await chromium.launch();
});

test.after(async () => {
  await navigateur?.close();
  await serveur?.fermer();
});

async function ouvrir(slug = 'malaisie') {
  const page = await (
    await navigateur.newContext({ viewport: { width: 1400, height: 900 } })
  ).newPage();
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message));
  await page.goto(`${serveur.url}/app/carte.html?d=${slug}&fond=schema`, {
    waitUntil: 'networkidle',
  });
  await page.waitForFunction(() => window.__carte?.carte?.getLayer('points'), null, {
    timeout: 20000,
  });
  return { page, erreurs };
}

test('le focus pays masque puis révèle les voisins', async () => {
  const { page } = await ouvrir();
  // le voile du fond schématique existe et est visible
  assert.equal(
    await page.evaluate(() =>
      window.__carte.carte.getLayoutProperty('schema-hors-pays', 'visibility'),
    ) ?? 'visible',
    'visible',
  );
  await page.click('#btn-focus-pays');
  assert.equal(
    await page.evaluate(() => document.body.dataset.focusPays),
    'non',
  );
  assert.equal(
    await page.evaluate(() =>
      window.__carte.carte.getLayoutProperty('schema-hors-pays', 'visibility'),
    ),
    'none',
  );
  await page.click('#btn-focus-pays');
  assert.equal(
    await page.evaluate(() => document.body.dataset.focusPays),
    'oui',
  );
  await page.context().close();
});

test('le regroupement se coupe sans perdre les points ni les couches', async () => {
  const { page, erreurs } = await ouvrir();
  // `cluster` n'est pas exposé directement par MapLibre : on lit la sérialisation de la source
  const lireCluster = () => page.evaluate(() => {
    const src = window.__carte.carte.getSource('pois');
    return src.serialize?.().cluster ?? src._options?.cluster ?? null;
  });
  const avant = await lireCluster();
  assert.equal(avant, true);

  await page.click('#btn-regroupement');
  await page.waitForTimeout(600);

  const cluster = await lireCluster();
  const apres = await page.evaluate(() => ({
    couches: ['points', 'grappes', 'points-noms'].filter((id) =>
      window.__carte.carte.getLayer(id),
    ),
    rendus: window.__carte.carte.queryRenderedFeatures({ layers: ['points'] }).length,
    pressed: document.getElementById('btn-regroupement').getAttribute('aria-pressed'),
  }));
  assert.equal(cluster, false);
  // sans regroupement, la couche `grappes` disparaît volontairement : la garder laisserait
  // une couche fantôme qui ne dessine rien (mesuré pendant la P55).
  assert.deepEqual(apres.couches, ['points', 'points-noms']);
  assert.ok(apres.rendus > 0, 'aucun point rendu après la bascule');
  assert.equal(apres.pressed, 'false');
  assert.deepEqual(erreurs, []);
  await page.context().close();
});

test('la minimap dessine le pays et suit la vue', async () => {
  const { page } = await ouvrir();
  const avant = await page.evaluate(() => document.getElementById('minimap-vue').getAttribute('width'));
  assert.ok(
    await page.evaluate(() => (document.getElementById('minimap-pays').getAttribute('d') ?? '').length > 50),
    'silhouette du pays absente',
  );
  await page.evaluate(() => window.__carte.carte.setZoom(window.__carte.carte.getZoom() + 2));
  await page.waitForTimeout(400);
  const apres = await page.evaluate(() => document.getElementById('minimap-vue').getAttribute('width'));
  assert.notEqual(avant, apres, 'le rectangle de vue ne suit pas le zoom');
  await page.context().close();
});

test('un clic hors de la fenêtre la ferme', async () => {
  const { page } = await ouvrir();
  const ferme = await page.evaluate(() => {
    const d = document.createElement('dialog');
    d.innerHTML = '<p>essai</p>';
    document.body.append(d);
    // on passe par **le mécanisme de la carte**, pas par une copie du handler dans le test
    window.__carte.fermerAuClicExterieur(d);
    d.showModal();
    d.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    const ouvert = d.open;
    d.remove();
    return !ouvert;
  });
  assert.equal(ferme, true, 'le dialogue reste ouvert après un clic sur son fond');
  await page.context().close();
});

test('le dézoom minimal laisse voir tout le pays', async () => {
  const { page } = await ouvrir('malaisie');
  await page.evaluate(() => window.__carte.carte.setZoom(window.__carte.carte.getMinZoom()));
  await page.waitForTimeout(400);
  const vue = await page.evaluate(() => {
    const b = window.__carte.carte.getBounds();
    const meta = window.__carte.meta();
    return {
      ouest: b.getWest(),
      est: b.getEast(),
      contientOuest: b.getWest() <= meta.bbox[0],
      contientEst: b.getEast() >= meta.bbox[2],
    };
  });
  assert.ok(vue.contientOuest && vue.contientEst, `le pays dépasse la vue : ${JSON.stringify(vue)}`);
  await page.context().close();
});
