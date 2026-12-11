import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { servir } from '../../scripts/serve.mjs';
import { auditA11y } from './aide.mjs';

/**
 * Les paramètres : un écran qui n'invente rien. Ce qui n'est pas connu s'affiche
 * « inconnu », et ce qui n'existe qu'en local est marqué comme tel.
 */
let serveur;
let navigateur;

before(async () => {
  serveur = await servir({ port: 0 });
  navigateur = await chromium.launch();
});

after(async () => {
  await navigateur?.close();
  await serveur?.fermer();
});

async function ouvrir(scheme = 'light') {
  const contexte = await navigateur.newContext({ colorScheme: scheme, viewport: { width: 1100, height: 900 }, serviceWorkers: 'block' });
  const page = await contexte.newPage();
  await page.goto(`${serveur.url}/app/parametres.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#services li');
  return { contexte, page };
}

test('les cinq sections sont presentes et nommees', async () => {
  const { contexte, page } = await ouvrir();
  try {
    const titres = await page.locator('.parametres h2').allTextContents();
    assert.deepEqual(titres, ['Apparence', 'Services', 'Collecte', 'Données', 'Avancé']);
  } finally {
    await contexte.close();
  }
});

test('le selecteur de theme est monte et fonctionne', async () => {
  const { contexte, page } = await ouvrir();
  try {
    const options = await page.locator('#theme-monte [role="radio"]').allTextContents();
    assert.deepEqual(options, ['Auto', 'Clair', 'Sombre']);
    await page.click('#theme-monte [data-choix="sombre"]');
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark');
    await page.click('#theme-monte [data-choix="auto"]');
  } finally {
    await contexte.close();
  }
});

test('les services sont sondes, pas affirmes', async () => {
  const { contexte, page } = await ouvrir();
  try {
    const etats = await page.locator('.etat-service').allTextContents();
    assert.equal(etats.length, 4);
    // sur le serveur statique, le pilotage n'existe pas : la ligne doit le dire
    assert.match(etats[0], /lecture seule/);
    for (const e of etats) assert.ok(e.trim().length > 3, e);
  } finally {
    await contexte.close();
  }
});

test('aucune valeur inventee : les inconnues sont dites', async () => {
  const { contexte, page } = await ouvrir();
  try {
    const valeurs = (await page.locator('.valeurs dd').allTextContents()).join(' | ');
    assert.ok(!/undefined|null|NaN/.test(valeurs), valeurs);
  } finally {
    await contexte.close();
  }
});

test('l ecran ne presente aucune violation serieuse, en clair comme en sombre', async () => {
  for (const scheme of ['light', 'dark']) {
    const { contexte, page } = await ouvrir(scheme);
    try {
      const violations = await auditA11y(page);
      assert.deepEqual(violations, [], `${scheme} : ${JSON.stringify(violations, null, 2)}`);
    } finally {
      await contexte.close();
    }
  }
});
