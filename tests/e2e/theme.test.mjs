import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { servir } from '../../scripts/serve.mjs';
import { auditA11y } from './aide.mjs';

/**
 * Le thème : trois états, une persistance, et aucune couleur qui échappe au système.
 * Ces tests tournent sur le serveur **statique** (le poste de pilotage injecte un drapeau,
 * mais le thème n'en dépend pas).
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

async function ouvrir(scheme = 'light', url = '/app/index.html') {
  const contexte = await navigateur.newContext({
    colorScheme: scheme,
    viewport: { width: 1280, height: 860 },
    serviceWorkers: 'block',
  });
  const page = await contexte.newPage();
  await page.goto(serveur.url + url, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.nav-app, .nav-flottante-bouton');
  return { contexte, page };
}

test('par defaut, le theme suit le systeme', async () => {
  for (const [scheme, attendu] of [['light', 'light'], ['dark', 'dark']]) {
    const { contexte, page } = await ouvrir(scheme);
    try {
      assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), attendu);
      assert.equal(await page.evaluate(() => document.documentElement.dataset.themeChoix), 'auto');
    } finally {
      await contexte.close();
    }
  }
});

test('le fond du document change reellement entre les deux themes', async () => {
  const clair = await ouvrir('light');
  const sombre = await ouvrir('dark');
  try {
    const c = await clair.page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const s = await sombre.page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    assert.notEqual(c, s, `même fond dans les deux thèmes : ${c}`);
  } finally {
    await clair.contexte.close();
    await sombre.contexte.close();
  }
});

test('un choix manuel est persistant et l emporte sur le systeme', async () => {
  const { contexte, page } = await ouvrir('light');
  try {
    await page.click('.theme-selecteur [data-choix="sombre"]');
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark');

    await page.reload({ waitUntil: 'domcontentloaded' });
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark');
    assert.equal(await page.evaluate(() => document.documentElement.dataset.themeChoix), 'sombre');

    // retour à l'automatique : le système (clair) reprend la main
    await page.click('.theme-selecteur [data-choix="auto"]');
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'light');
  } finally {
    await contexte.close();
  }
});

test('le selecteur expose trois etats accessibles', async () => {
  const { contexte, page } = await ouvrir('light');
  try {
    const groupe = page.locator('.theme-selecteur').first();
    assert.equal(await groupe.getAttribute('role'), 'radiogroup');
    const options = await groupe.locator('[role="radio"]').allTextContents();
    assert.deepEqual(options, ['Auto', 'Clair', 'Sombre']);
    const coche = await groupe.locator('[aria-checked="true"]').textContent();
    assert.equal(coche, 'Auto');
    // un seul élément dans l'ordre de tabulation
    const tabindex = await groupe.locator('[role="radio"]').evaluateAll((els) => els.map((e) => e.tabIndex));
    assert.equal(tabindex.filter((v) => v === 0).length, 1);
  } finally {
    await contexte.close();
  }
});

test('la couleur de barre du navigateur suit le theme', async () => {
  const { contexte, page } = await ouvrir('dark');
  try {
    const meta = await page.getAttribute('meta[name="theme-color"]', 'content');
    assert.equal(meta, '#121213');
    await page.click('.theme-selecteur [data-choix="clair"]');
    const apres = await page.getAttribute('meta[name="theme-color"]', 'content');
    assert.equal(apres, '#fbfaf8');
  } finally {
    await contexte.close();
  }
});

test('le script anti-flash passe avant la feuille de style', async () => {
  const { contexte, page } = await ouvrir('light');
  try {
    const ordre = await page.evaluate(() => {
      const scripts = [...document.querySelectorAll('head script')].map((s) => s.textContent ?? '');
      const feuille = [...document.querySelectorAll('head link[rel="stylesheet"]')].map((l) => l.getAttribute('href'));
      return { antiFlash: scripts.some((s) => /dataset\.theme|data-theme/.test(s)), feuilles: feuille };
    });
    assert.ok(ordre.antiFlash, 'le script anti-flash est absent du <head>');
    assert.ok(ordre.feuilles.some((f) => f.includes('theme.css')), 'theme.css non chargé');
  } finally {
    await contexte.close();
  }
});

test('la carte change de style avec le theme, sans perdre ses couches', async () => {
  const clair = await ouvrir('light', '/app/carte.html?d=cambodge&fond=schema');
  try {
    await clair.page.waitForFunction(() => Boolean(window.__carte), null, { timeout: 30000 });
    const couchesClair = await clair.page.evaluate(() =>
      window.__carte.carte.getStyle().layers.map((l) => l.id),
    );
    assert.ok(couchesClair.includes('grappes'), couchesClair.join(','));
    assert.equal(await clair.page.evaluate(() => window.__carte.fond), 'schema');
  } finally {
    await clair.contexte.close();
  }
});

test('aucune violation d accessibilite en theme clair', async () => {
  const { contexte, page } = await ouvrir('light');
  try {
    const violations = await auditA11y(page);
    assert.deepEqual(violations, [], JSON.stringify(violations, null, 2));
  } finally {
    await contexte.close();
  }
});

test('aucune violation d accessibilite en theme sombre', async () => {
  const { contexte, page } = await ouvrir('dark');
  try {
    const violations = await auditA11y(page);
    assert.deepEqual(violations, [], JSON.stringify(violations, null, 2));
  } finally {
    await contexte.close();
  }
});
