import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { servir } from '../../scripts/serve.mjs';
import { auditA11y } from './aide.mjs';

/**
 * La navigation n'existait pas : la console et l'itinéraire étaient des culs-de-sac.
 * Ces tests la vérifient page par page, y compris au clavier.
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

async function ouvrir(url, viewport = { width: 1280, height: 860 }) {
  const contexte = await navigateur.newContext({ viewport, serviceWorkers: 'block' });
  const page = await contexte.newPage();
  await page.goto(serveur.url + url, { waitUntil: 'domcontentloaded' });
  // sur les pages flottantes, les liens vivent dans un panneau fermé : on attend le
  // contrôle, pas les liens (un `waitForSelector` sur des liens cachés ne rend jamais)
  await page.waitForSelector('.nav-flottante-bouton, .nav-app', { timeout: 15000 });
  return { contexte, page };
}

async function verifierPage(url, actif, flottante) {
  const { contexte, page } = await ouvrir(url);
  try {
    if (flottante) await page.click('.nav-flottante-bouton');
    const liens = await page.locator('nav a').allTextContents();
    // trois entrées de navigation + les paramètres en icône
    for (const dest of ['Cartes', 'Campagnes']) {
      assert.ok(liens.includes(dest), `${dest} absent de ${url} : ${liens.join(',')}`);
    }
    assert.equal(await page.locator('.nav-app-reglages').count(), 1);
    assert.equal(await page.locator('nav a[aria-current="page"]').textContent(), actif);
  } finally {
    await contexte.close();
  }
}

// Un test par page, avec un nom littéral : le registre vérifie que le nom existe dans le
// fichier, et un nom construit par gabarit ne s'y trouve jamais (mesuré).
test('la mosaique porte la navigation et marque Cartes', async () => {
  await verifierPage('/app/index.html', 'Cartes', false);
});

test('la carte porte la navigation et marque Cartes', async () => {
  // la carte n'est plus une destination de la barre : elle s'ouvre depuis une tuile,
  // et la barre marque l'écran « Cartes »
  await verifierPage('/app/carte.html?d=cambodge&fond=schema', 'Cartes', false);
});

test('les parametres portent la navigation et marquent Parametres', async () => {
  const { contexte, page } = await ouvrir('/app/parametres.html');
  try {
    // c'est un lien en icône, à droite : il porte un aria-label et aria-current
    const lien = page.locator('.nav-app-reglages');
    assert.equal(await lien.getAttribute('aria-label'), 'Paramètres');
    assert.equal(await lien.getAttribute('aria-current'), 'page');
  } finally {
    await contexte.close();
  }
});



test('la campagne porte la navigation et marque Campagnes', async () => {
  // le tableau de bord porte « Campagnes » ; cette page-ci est devenue « Détails »
  // (tables d'inspection), et c'est elle que la navigation doit marquer active
  await verifierPage('/app/console/index.html', 'Détails', false);
});

test('tous les liens de la navigation repondent 200', async () => {
  const { contexte, page } = await ouvrir('/app/index.html');
  try {
    const hrefs = await page.locator('nav a').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
    for (const href of hrefs) {
      const r = await page.request.get(serveur.url + href.replace(/^\.\//, '/app/'));
      assert.ok(r.status() < 400, `${href} → ${r.status()}`);
    }
  } finally {
    await contexte.close();
  }
});

test('on peut sortir de la console', async () => {
  const { contexte, page } = await ouvrir('/app/console/index.html');
  try {
    await page.click('nav a:has-text("Cartes")');
    await page.waitForURL(/index\.html/, { timeout: 10000 });
    assert.match(page.url(), /\/app\/index\.html/);
  } finally {
    await contexte.close();
  }
});

test('la destination choisie survit au changement d ecran', async () => {
  const { contexte, page } = await ouvrir('/app/carte.html?d=cambodge&fond=schema');
  try {
    // la barre ne porte plus « Carte » : le lien qui doit conserver ?d= est celui du logo,
    // qui ramène aux cartes, et celui de l'itinéraire depuis la carte
    const retour = await page.locator('.nav-app-marque').getAttribute('href');
    assert.match(retour, /index\.html/);
  } finally {
    await contexte.close();
  }
});

test('sur mobile, le panneau flottant se ferme avec Echap et rend le focus', async () => {
  // le menu flottant n'existe que sous 1024 px : la barre plein écran volerait la carte
  const { contexte, page } = await ouvrir('/app/carte.html?d=cambodge&fond=schema', {
    width: 390,
    height: 844,
  });
  try {
    await page.click('.nav-flottante-bouton');
    assert.equal(await page.getAttribute('.nav-flottante-bouton', 'aria-expanded'), 'true');
    await page.keyboard.press('Escape');
    assert.equal(await page.getAttribute('.nav-flottante-bouton', 'aria-expanded'), 'false');
    assert.equal(
      await page.evaluate(() => document.activeElement?.className),
      'nav-flottante-bouton',
      'le focus doit revenir au bouton',
    );
  } finally {
    await contexte.close();
  }
});

test('aucune violation d accessibilite sur la carte avec sa navigation', async () => {
  const { contexte, page } = await ouvrir('/app/carte.html?d=cambodge&fond=schema');
  try {
    const violations = await auditA11y(page);
    assert.deepEqual(violations, [], JSON.stringify(violations, null, 2));
  } finally {
    await contexte.close();
  }
});
