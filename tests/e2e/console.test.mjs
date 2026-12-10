import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { lancerServeur } from '../../tools/server.mjs';
import { auditA11y } from './aide.mjs';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

let serveur;
let navigateur;
let contexte;
let page;
let dossier;
let runLent;

before(async () => {
  dossier = mkdtempSync(join(tmpdir(), 'poi-atlas-console-'));
  serveur = await lancerServeur({ racine: RACINE, port: 0, dossierRuns: dossier });
  navigateur = await chromium.launch();
  contexte = await navigateur.newContext({ viewport: { width: 1440, height: 900 } });
  page = await contexte.newPage();

});

/** Démarre un run et renvoie son identifiant. */
async function demarrerRun(options = {}) {
  const r = await fetch(`${serveur.url}/run`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ slug: 'cambodge', graine: 7, volume: 0.08, latenceFixe: 55, ...options }),
  });
  return (await r.json()).id;
}

after(async () => {
  await navigateur?.close();
  await serveur?.fermer();
  rmSync(dossier, { recursive: true, force: true });
});

async function ouvrir(run) {
  await page.goto(`${serveur.url}/app/console/?run=${encodeURIComponent(run)}`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.etape', { timeout: 15000 });
}

test('la console affiche les dix etapes et leurs compteurs', async () => {
  runLent = await demarrerRun();
  await ouvrir(runLent);
  await page.waitForFunction(() => document.querySelectorAll('.etape').length === 10, null, { timeout: 15000 });
  const noms = await page.locator('.etape-nom').allTextContents();
  assert.deepEqual(noms, [
    'Vivier',
    'Priorisation',
    'Collecte',
    'Extraction texte',
    'Mentions',
    'Score',
    'Fusion',
    'Enrichissement',
    'Artefacts',
    'Preuve',
  ]);
});

test('le suivi en direct fait avancer la progression', async () => {
  await ouvrir(await demarrerRun({ latenceFixe: 70 }));
  await page.waitForFunction(
    () => Number(document.querySelector('#progres').getAttribute('aria-valuenow')) > 0,
    null,
    { timeout: 20000 },
  );
  // on échantillonne PENDANT que le run tourne : exiger une valeur finale exacte
  // dépendait d'une frame de rendu, ce qui rendait le test instable
  const valeurs = [];
  for (let i = 0; i < 12; i++) {
    const v = Number(await page.getAttribute('#progres', 'aria-valuenow'));
    valeurs.push(v);
    if (v >= 100) break;
    await page.waitForTimeout(800);
  }
  assert.ok(valeurs.some((v) => v > 0), `la jauge n'a jamais bougé : ${valeurs.join(',')}`);

  // un run terminé affiche 100 %, quel que soit le moment de la lecture
  await page.waitForFunction(
    () => document.querySelector('#run-etat')?.dataset.etat === 'terminé',
    null,
    { timeout: 40000 },
  );
  await page.waitForFunction(
    () => document.querySelector('#progres').getAttribute('aria-valuenow') === '100',
    null,
    { timeout: 20000 },
  );
});

test('figer suspend le rendu sans couper la collecte', async () => {
  await ouvrir(await demarrerRun({ latenceFixe: 70 }));
  await page.waitForFunction(
    () => Number(document.querySelector('#progres').getAttribute('aria-valuenow')) > 0,
    null,
    { timeout: 20000 },
  );
  await page.check('#figer');
  const fige = await page.textContent('#progres-texte');
  await page.waitForTimeout(1600);
  assert.equal(await page.textContent('#progres-texte'), fige, 'le rendu a bougé malgré le gel');

  await page.uncheck('#figer');
  await page.waitForFunction(
    (v) => document.querySelector('#progres-texte').textContent !== v,
    fige,
    { timeout: 20000 },
  );
});

test('le journal affiche des lignes horodatées filtrées par niveau', async () => {
  await ouvrir(runLent);
  await page.waitForFunction(() => document.querySelectorAll('#log li').length > 0, null, { timeout: 20000 });
  const premiere = await page.locator('#log li').first().textContent();
  assert.match(premiere, /\d{2}:\d{2}:\d{2}/, premiere);

  await page.selectOption('#filtre-niveau', 'error');
  const niveaux = await page.locator('#log li').evaluateAll((li) => li.map((n) => n.dataset.niveau));
  assert.ok(niveaux.every((n) => n === 'error'), niveaux.join(','));
  await page.selectOption('#filtre-niveau', '');
});

test('les graphes sont dessines', async () => {
  await ouvrir(runLent);
  await page.waitForFunction(
    () => document.querySelectorAll('#graphe-tiers rect').length === 3,
    null,
    { timeout: 20000 },
  );
  assert.ok((await page.locator('#graphe-debit path').count()) >= 1, 'courbe de débit absente');
  const barres = await page.locator('#graphe-tiers rect').count();
  assert.equal(barres, 3, 'trois tiers attendus');
});

test('la ligne de statut aria-live est throttlee a une seconde', async () => {
  await page.evaluate(() => {
    window.__mutations = 0;
    const cible = document.querySelector('#annonce');
    new MutationObserver(() => {
      window.__mutations++;
    }).observe(cible, { childList: true, characterData: true, subtree: true });
  });
  await page.waitForTimeout(4000);
  const n = await page.evaluate(() => window.__mutations);
  assert.ok(n <= 5, `${n} annonces en 4 s : le throttle ne tient pas`);
});

test('un run termine se rejoue sans perdre l etat final', async () => {
  const id = await demarrerRun({ graine: 9, volume: 0.02, latenceFixe: 0 });
  await page.waitForFunction(async (run) => {
    const e = await (await fetch(`/api/state?run=${run}`)).json();
    return e.run.etat === 'terminé';
  }, id, { timeout: 30000 });

  await page.goto(`${serveur.url}/app/console/?run=${encodeURIComponent(id)}`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.etape');
  await page.selectOption('#vitesse', '60');
  await page.dispatchEvent('#vitesse', 'change');
  await page.waitForFunction(() => document.querySelector('#run-etat').dataset.etat === 'terminé', null, {
    timeout: 30000,
  });
  const pages = await page.textContent('#progres-texte');
  assert.match(pages, /%$/, pages);
  assert.notEqual(pages, '0 / 0 · 0 %', 'le rejeu n’a rien produit');
});

test('la console ne presente aucune violation d accessibilite serieuse', async () => {
  await ouvrir(runLent);
  await page.waitForSelector('.etape');
  const violations = await auditA11y(page);
  assert.deepEqual(violations, [], JSON.stringify(violations, null, 2));
});
