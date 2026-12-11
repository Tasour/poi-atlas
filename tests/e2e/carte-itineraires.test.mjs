import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { servir } from '../../scripts/serve.mjs';
import { auditA11y } from './aide.mjs';

/**
 * L'itinéraire dans la carte : deux calques actifs par défaut, un panneau à deux onglets,
 * et la frontière de Pareto cliquable. Les lieux et le tracé sont visibles **ensemble**.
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

async function ouvrir(fond = 'schema') {
  const contexte = await navigateur.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
  const page = await contexte.newPage();
  await page.goto(`${serveur.url}/app/carte.html?d=cambodge&fond=${fond}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(window.__carte), null, { timeout: 40000 });
  await page.waitForSelector('.calque');
  return { contexte, page };
}

test('les deux calques sont actifs par défaut et portent leur compte', async () => {
  const { contexte, page } = await ouvrir();
  try {
    const libelles = await page.locator('.calque').allTextContents();
    assert.equal(libelles.length, 2);
    assert.match(libelles[0], /^Lieux \d/);
    assert.match(libelles[1], /^Itinéraire \d+/);
    assert.equal(await page.locator('.calque[aria-pressed="true"]').count(), 2);
  } finally {
    await contexte.close();
  }
});

test('le tracé est rendu en même temps que les lieux', async () => {
  const { contexte, page } = await ouvrir();
  try {
    const r = await page.evaluate(() => {
      const c = window.__carte.carte;
      return {
        trace: c.queryRenderedFeatures({ layers: ['iti-trace'] }).length,
        lieux: c.queryRenderedFeatures({ layers: ['points', 'grappes'] }).length,
      };
    });
    assert.ok(r.trace > 0, `tracé vide : ${JSON.stringify(r)}`);
    assert.ok(r.lieux > 0, `aucun lieu rendu : ${JSON.stringify(r)}`);
  } finally {
    await contexte.close();
  }
});

test('éteindre un calque ne touche pas l autre', async () => {
  const { contexte, page } = await ouvrir();
  try {
    await page.click('.calque[data-calque="itineraire"]');
    const r = await page.evaluate(() => {
      const c = window.__carte.carte;
      return {
        trace: c.queryRenderedFeatures({ layers: ['iti-trace'] }).length,
        lieux: c.queryRenderedFeatures({ layers: ['points', 'grappes'] }).length,
        visib: c.getLayoutProperty('iti-trace', 'visibility'),
      };
    });
    assert.equal(r.visib, 'none');
    assert.equal(r.trace, 0);
    assert.ok(r.lieux > 0, 'les lieux doivent rester visibles');
  } finally {
    await contexte.close();
  }
});

test('le panneau a deux onglets et l itineraire porte ses plans et ses journees', async () => {
  const { contexte, page } = await ouvrir();
  try {
    assert.equal(await page.locator('.onglets [role="tab"]').count(), 2);
    await page.click('#onglet-itineraire');
    assert.equal(await page.locator('#vue-itineraire').isVisible(), true);
    assert.equal(await page.locator('#vue-lieux').isVisible(), false);
    assert.match(await page.textContent('#iti-etat'), /\d+ jours/);
    assert.match(await page.textContent('#iti-preuves'), /valeur collectée \d+ \/ borne \d+/);
    assert.ok((await page.locator('#iti-plans li').count()) >= 2);
    assert.ok((await page.locator('#iti-jours li').count()) > 0);
    // le bandeau du panneau suit l'onglet
    assert.match(await page.textContent('#compte'), /Itinéraire/);
  } finally {
    await contexte.close();
  }
});

test('la frontiere est cliquable au clavier et decrit un plan', async () => {
  const { contexte, page } = await ouvrir();
  try {
    await page.click('#onglet-itineraire');
    const points = page.locator('#iti-graphe circle');
    assert.ok((await points.count()) >= 2);
    await points.first().focus();
    await page.keyboard.press('Enter');
    const detail = await page.textContent('#iti-detail');
    assert.match(detail, /jours/);
  } finally {
    await contexte.close();
  }
});

test('aucune violation serieuse avec les deux calques', async () => {
  const { contexte, page } = await ouvrir();
  try {
    await page.click('#onglet-itineraire');
    const violations = await auditA11y(page);
    assert.deepEqual(violations, [], JSON.stringify(violations, null, 2));
  } finally {
    await contexte.close();
  }
});
