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
let run;

before(async () => {
  dossier = mkdtempSync(join(tmpdir(), 'poi-atlas-revue-'));
  serveur = await lancerServeur({ racine: RACINE, port: 0, dossierRuns: dossier });
  navigateur = await chromium.launch();
  contexte = await navigateur.newContext({ viewport: { width: 1440, height: 950 } });
  page = await contexte.newPage();

  const r = await fetch(`${serveur.url}/run`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ slug: 'cambodge', graine: 7, volume: 0.35, latenceFixe: 6 }),
  });
  run = (await r.json()).id;

  await page.goto(`${serveur.url}/app/console/?run=${encodeURIComponent(run)}&vue=revue`, {
    waitUntil: 'domcontentloaded',
  });
  await page.waitForSelector('.duel', { timeout: 30000 });
});

after(async () => {
  await navigateur?.close();
  await serveur?.fermer();
  rmSync(dossier, { recursive: true, force: true });
});

async function vue(nom) {
  await page.click(`#tab-${nom}`);
  await page.waitForFunction((v) => !document.querySelector(`#vue-${v}`).hidden, nom, { timeout: 5000 });
}

test('la revue montre un cas a comparer, avec ses mesures', async () => {
  assert.equal(await page.locator('.duel-cote').count(), 2, 'deux candidats attendus');
  const mesure = await page.textContent('.duel-mesure');
  assert.match(mesure, /similarité/);
  assert.match(mesure, /écart/);
});

test('les trois files sont proposees avec leur compte', async () => {
  const files = await page.locator('#files-revue button').allTextContents();
  assert.equal(files.length, 3);
  assert.match(files[0], /Doublons/);
  assert.match(files[1], /Hors-pool/);
  assert.match(files[2], /Manquants/);
});

test('la file est FIFO : le cas le plus ancien passe en premier', async () => {
  const premier = await page.locator('.duel-cote h3').first().textContent();
  // Ta Prohm est émis avant Angkor Vat : il doit passer devant
  assert.match(premier, /Ta Prohm/);
});

test('la touche F enregistre une fusion et avance la file', async () => {
  // On n'asserte pas un compte absolu : le run simulé avance pendant le test et fait
  // varier les totaux. On vérifie ce qui compte — le cas à l'écran est arbitré et quitte
  // la file.
  const cas = await page.getAttribute('.duel', 'data-cas');
  assert.ok(cas, 'le cas affiché doit porter son identifiant');

  await page.keyboard.press('f');
  await page.waitForFunction(
    (id) => document.querySelector('.duel')?.dataset.cas !== id,
    cas,
    { timeout: 10000 },
  );

  const d = await (await fetch(`${serveur.url}/api/decisions?run=${run}`)).json();
  const ligne = d.lignes.find((l) => l.cas === cas);
  assert.ok(ligne, `aucune décision enregistrée pour ${cas}`);
  assert.equal(ligne.action, 'fusionner');
});

test('la decision survit a un rechargement de la page', async () => {
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.duel', { timeout: 20000 });
  assert.match(await page.textContent('#revue-compte'), /1 arbitré/);
});

test('U annule la derniere decision et remet le cas dans la file', async () => {
  await page.keyboard.press('u');
  await page.waitForFunction(() => /0 arbitré/.test(document.querySelector('#revue-compte').textContent), null, {
    timeout: 10000,
  });
  const d = await (await fetch(`${serveur.url}/api/decisions?run=${run}`)).json();
  assert.equal(d.arbitres, 0);
  assert.equal(d.lignes.at(-1).action, 'annuler');
});

test('les raccourcis sont inactifs hors de la vue revue', async () => {
  const avant = (await (await fetch(`${serveur.url}/api/decisions?run=${run}`)).json()).lignes.length;
  await vue('enrich');
  await page.keyboard.press('f');
  await page.waitForTimeout(600);
  const apres = (await (await fetch(`${serveur.url}/api/decisions?run=${run}`)).json()).lignes.length;
  assert.equal(apres, avant, 'F ne doit rien faire ailleurs');
});

test('l enrichissement affiche une pastille par champ et les pourcentages', async () => {
  await vue('enrich');
  await page.waitForFunction(() => document.querySelectorAll('.pastilles-ligne').length > 3, null, { timeout: 15000 });
  const lignes = await page.locator('.pastilles-ligne').count();
  assert.ok(lignes >= 5, `${lignes} lignes`);
  const premiere = await page.locator('.pastilles-ligne').first().locator('span.pastille-ok, span.pastille-ko').count();
  assert.equal(premiere, 4, 'quatre champs suivis');
  assert.match(await page.textContent('#enrich-resume'), /coordonnées/);
});

test('les seuils du score recalculent la repartition en direct', async () => {
  await vue('score');
  await page.waitForFunction(() => document.querySelectorAll('#graphe-score rect').length > 2, null, { timeout: 15000 });

  const lire = async () => {
    const t = await page.locator('#score-repartition dd').allTextContents();
    return t.map((x) => Number(x.replace(/\s/g, '')));
  };
  const avant = await lire();
  const somme = avant.reduce((a, b) => a + b, 0);
  assert.ok(somme > 0, `répartition initiale vide : ${avant}`);

  // monter le seuil A ne peut que diminuer le tier A
  await page.locator('#seuil-a').fill('20');
  await page.waitForTimeout(300);
  const apres = await lire();
  assert.ok(apres[0] < avant[0], `A devrait diminuer : ${apres} contre ${avant}`);
  assert.equal(apres[0] + apres[1] + apres[2], somme, 'aucun point perdu');
});

test('le pre-vol du build distingue bloquant et avertissement', async () => {
  await vue('build');
  await page.waitForFunction(() => document.querySelectorAll('.controles li').length >= 5, null, { timeout: 15000 });
  const verdict = await page.textContent('#build-verdict');
  assert.match(verdict, /build possible/);
  const bloquants = await page.locator('.controles li[data-bloquant="true"] .c-tag').allTextContents();
  assert.ok(bloquants.every((t) => t === 'bloquant'), bloquants.join(','));
  const marques = await page.locator('.controles li[data-ok="false"] .c-marque').allTextContents();
  assert.ok(marques.every((m) => m === '⚠' || m === '✗'), marques.join(','));
});

test('les quatre nouvelles vues passent l audit d accessibilite', async () => {
  for (const nom of ['revue', 'enrich', 'score', 'build']) {
    await vue(nom);
    await page.waitForTimeout(300);
    const violations = await auditA11y(page);
    assert.deepEqual(violations, [], `${nom} : ${JSON.stringify(violations, null, 2)}`);
  }
});
