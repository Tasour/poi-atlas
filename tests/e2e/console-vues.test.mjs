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
  dossier = mkdtempSync(join(tmpdir(), 'poi-atlas-vues-'));
  serveur = await lancerServeur({ racine: RACINE, port: 0, dossierRuns: dossier });
  navigateur = await chromium.launch();
  contexte = await navigateur.newContext({ viewport: { width: 1440, height: 950 } });
  page = await contexte.newPage();

  const r = await fetch(`${serveur.url}/run`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ slug: 'cambodge', graine: 7, volume: 0.2, latenceFixe: 8 }),
  });
  run = (await r.json()).id;

  // on attend la fin : les trois vues doivent être remplies avant d'être testées
  await page.goto(`${serveur.url}/app/console/?run=${encodeURIComponent(run)}`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.etape');
  await page.waitForFunction(() => document.querySelector('#run-etat')?.dataset.etat === 'terminé', null, {
    timeout: 40000,
  });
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

test('les onglets existent, dans l ordre attendu, et un seul panneau est visible', async () => {
  const onglets = await page.locator('[role="tab"]').allTextContents();
  assert.ok(onglets.length >= 5, `${onglets.length} onglets`);
  assert.match(onglets[0], /Campagne/);
  assert.match(onglets[1], /Vue d'ensemble/);
  assert.match(onglets[2], /Vivier/);
  assert.match(onglets[3], /Collecte/);
  assert.match(onglets[4], /Mentions/);

  // chaque onglet contrôle un panneau qui existe
  const controles = await page.locator('[role="tab"]').evaluateAll((t) => t.map((x) => x.getAttribute('aria-controls')));
  for (const id of controles) {
    assert.equal(await page.locator(`#${id}`).count(), 1, `panneau manquant : ${id}`);
  }

  const visibles = await page.locator('[role="tabpanel"]:not([hidden])').count();
  assert.equal(visibles, 1, 'un seul panneau doit être visible');
});

test('le clavier navigue entre les onglets', async () => {
  await page.focus('#tab-apercu');
  const debut = await page.evaluate(() => document.activeElement?.id ?? 'aucun');
  assert.equal(debut, 'tab-apercu', `le focus n'est pas sur l'onglet : ${debut}`);
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.getAttribute('#tab-pool', 'aria-selected'), 'true');
  // End va au dernier onglet, quel qu'en soit le nombre
  await page.keyboard.press('End');
  const dernier = await page.locator('[role="tab"]').last().getAttribute('id');
  assert.equal(await page.getAttribute(`#${dernier}`, 'aria-selected'), 'true');
  await page.keyboard.press('Home');
  const premier = await page.locator('[role="tab"]').first().getAttribute('id');
  assert.equal(await page.getAttribute(`#${premier}`, 'aria-selected'), 'true');
  // un seul onglet est dans l'ordre de tabulation
  const tabindex = await page.locator('[role="tab"]').evaluateAll((t) => t.map((x) => x.tabIndex));
  assert.equal(tabindex.filter((v) => v === 0).length, 1, tabindex.join(','));
  assert.ok(tabindex.slice(1).every((v) => v === -1), tabindex.join(','));

  await page.keyboard.press('ArrowLeft');
  assert.equal(await page.getAttribute(`#${dernier}`, 'aria-selected'), 'true', 'la boucle doit revenir au dernier');
});

test('le vivier liste les candidats avec source, statut et raison', async () => {
  await vue('pool');
  await page.waitForFunction(() => document.querySelectorAll('#corps-pool tr').length > 3, null, { timeout: 10000 });

  const lignes = await page.locator('#corps-pool tr').evaluateAll((trs) =>
    trs.map((tr) => [...tr.children].map((td) => td.textContent)),
  );
  const admis = lignes.filter((l) => l[2] === 'admis');
  const exclus = lignes.filter((l) => l[2] === 'exclu');
  assert.ok(admis.length > 0, 'aucun admis');
  assert.ok(exclus.length > 0, 'aucun exclu');
  assert.ok(exclus.every((l) => l[3] && l[3] !== '—'), 'un exclu doit porter une raison');
  assert.ok(admis.every((l) => l[4].includes(',')), 'les coordonnées doivent être affichées');
});

test('le filtre du vivier reduit la liste et le dit', async () => {
  await vue('pool');
  const total = await page.locator('#corps-pool tr').count();
  await page.selectOption('#filtre-pool-statut', 'exclu');
  await page.waitForFunction(() => document.querySelectorAll('#corps-pool tr').length < 20, null, { timeout: 5000 });
  const filtres = await page.locator('#corps-pool tr').count();
  assert.ok(filtres < total, `${filtres} >= ${total}`);
  const statuts = await page.locator('#corps-pool tr').evaluateAll((trs) => trs.map((t) => t.dataset.statut));
  assert.ok(statuts.every((s) => s === 'exclu'), statuts.join(','));
  assert.match(await page.textContent('#pool-compte'), /affiché/);
  await page.selectOption('#filtre-pool-statut', '');
});

test('la collecte montre les domaines, les plafonds et la file', async () => {
  await vue('crawl');
  await page.waitForFunction(() => document.querySelectorAll('.barre-domaine').length > 2, null, { timeout: 10000 });

  const domaines = await page.locator('.barre-domaine .d-nom').allTextContents();
  assert.ok(domaines.every((d) => d.includes('.')), domaines.join(','));
  const barres = await page.locator('.barre-domaine .d-ok').count();
  assert.equal(barres, domaines.length, 'chaque domaine doit avoir une barre');

  const resume = await page.textContent('#crawl-resume');
  assert.match(resume, /file d’attente/);
  assert.match(resume, /domaines/);
});

test('les mentions surlignent les entites et signalent les ambiguites', async () => {
  await vue('mentions');
  await page.waitForFunction(() => document.querySelectorAll('.mention').length > 3, null, { timeout: 10000 });

  const marques = await page.locator('.mention mark').count();
  assert.ok(marques > 0, 'aucune entité surlignée');

  const premier = await page.locator('.mention mark').first().textContent();
  assert.ok(premier.length > 2, premier);

  // le surlignage correspond exactement au texte de la page
  const coherent = await page.evaluate(() => {
    const carte = document.querySelector('.mention');
    const texte = carte.querySelector('.mention-texte').textContent;
    const marque = carte.querySelector('mark').textContent;
    return texte.includes(marque);
  });
  assert.ok(coherent, 'la marque ne correspond pas au texte affiché');
});

test('le filtre des mentions se limite aux pages sans entite', async () => {
  await vue('mentions');
  await page.selectOption('#filtre-mentions', 'vide');
  await page.waitForFunction(() => {
    const cartes = [...document.querySelectorAll('.mention')];
    return cartes.length === 0 || cartes.every((c) => !c.querySelector('mark'));
  }, null, { timeout: 5000 });
  assert.ok(true);
  await page.selectOption('#filtre-mentions', '');
});

test('la vue choisie est conservee dans l URL', async () => {
  await page.goto(`${serveur.url}/app/console/?run=${encodeURIComponent(run)}&vue=mentions`, {
    waitUntil: 'domcontentloaded',
  });
  await page.waitForSelector('.mention', { timeout: 15000 });
  assert.equal(await page.getAttribute('#tab-mentions', 'aria-selected'), 'true');
});

test('les trois vues ne presentent aucune violation d accessibilite serieuse', async () => {
  for (const nom of ['pool', 'crawl', 'mentions']) {
    await vue(nom);
    await page.waitForTimeout(400);
    const violations = await auditA11y(page);
    assert.deepEqual(violations, [], `${nom} : ${JSON.stringify(violations, null, 2)}`);
  }
});
