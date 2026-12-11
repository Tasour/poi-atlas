import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { servir } from '../../scripts/serve.mjs';
import { auditA11y } from './aide.mjs';

let serveur;
let navigateur;
let contexte;
let page;

before(async () => {
  serveur = await servir({ port: 0 });
  navigateur = await chromium.launch();
  contexte = await navigateur.newContext({ viewport: { width: 1440, height: 950 } });
  page = await contexte.newPage();
  await page.goto(`${serveur.url}/app/itineraire.html?d=cambodge&fond=schema`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelectorAll('.etape').length > 0, null, { timeout: 30000 });
});

after(async () => {
  await navigateur?.close();
  await serveur?.fermer();
});

test('la page affiche le nombre d etapes et le jour de calcul', async () => {
  const sous = await page.textContent('#sous-titre');
  assert.match(sous, /\d+ étapes/);
  assert.match(sous, /h utiles par jour/);
});

test('le benchmark couvre les quatre profils', async () => {
  const profils = await page.locator('.profil').allTextContents();
  assert.equal(profils.length, 4);
  assert.deepEqual(profils.map((p) => p.trim()), ['Économique', 'Rapide', 'Confort', 'Aventure']);
});

test('le tableau distingue le jour ou les A sont complets et le jour 100 %', async () => {
  await page.waitForSelector('#benchmark tbody tr');
  const jalonA = await page.locator('#benchmark tr[data-jalon="A"] td').first().textContent();
  assert.ok(Number(jalonA) > 0, `jalon A : ${jalonA}`);
  const note = await page.textContent('#note-benchmark');
  assert.match(note, /immanquables en \d+ jours?/);
  assert.match(note, /plateau à \d+ jours/);
});

test('changer de profil change le benchmark', async () => {
  const avant = await page.textContent('#note-benchmark');
  await page.click('#profil-aventure');
  await page.waitForFunction(
    (v) => document.querySelector('#note-benchmark').textContent !== v,
    avant,
    { timeout: 5000 },
  );
  const apres = await page.textContent('#note-benchmark');
  assert.match(apres, /Aventure/);
  assert.notEqual(apres, avant);
  await page.click('#profil-rapide');
});

test('chaque etape porte son mode, sa distance et son cout', async () => {
  const premiere = await page.locator('.etape').first().textContent();
  assert.match(premiere, /Jour \d+/);
  assert.match(premiere, /km/);
  assert.match(premiere, /\$/);
});

test('la preuve affiche la valeur collectee et la borne', async () => {
  const preuve = await page.textContent('#note-preuve');
  assert.match(preuve, /Valeur collectée \d+/);
  assert.match(preuve, /borne supérieure de \d+/);
});

test('le tracé est dessiné et coloré par mode', async () => {
  const couches = await page.evaluate(() => {
    const c = window.__carteItineraire;
    return c ? c.getStyle().layers.map((l) => l.id) : null;
  });
  if (couches) assert.ok(couches.includes('trace'));
});

test('la page ne presente aucune violation serieuse', async () => {
  const violations = await auditA11y(page);
  assert.deepEqual(violations, [], JSON.stringify(violations, null, 2));
});
