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
  // le panneau est replié par défaut : on l'ouvre, comme un utilisateur qui veut la liste
  if (!(await page.evaluate(() => document.querySelector('#panneau').classList.contains('ouvert')))) {
    await page.click('#poignee');
    await page.waitForFunction(() => document.querySelector('#panneau').classList.contains('ouvert'));
  }
  return { contexte, page };
}

test('les deux calques sont actifs par défaut et portent leur compte', async () => {
  const { contexte, page } = await ouvrir();
  try {
    // les boutons de rendu (focus pays, regroupement) ne sont pas des calques de données
    const libelles = await page.locator('.calque[data-calque]').allTextContents();
    assert.equal(libelles.length, 2);
    assert.match(libelles[0], /^Lieux \d/);
    assert.match(libelles[1], /^Itinéraire \d+/);
    assert.equal(await page.locator('.calque[data-calque][aria-pressed="true"]').count(), 2);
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
    // attendre que les couches existent : un clic trop tôt n'applique pas la visibilité
    await page.waitForFunction(
      () => Boolean(window.__carte.carte.getLayer('iti-trace')),
      null,
      { timeout: 20000 },
    );
    await page.click('.calque[data-calque="itineraire"]');
    // `setLayoutProperty` change la propriété avant que le rendu ne l'applique : mesurer
    // juste après donnait 53 segments encore dessinés. On attend l'effet, pas la propriété.
    await page.waitForFunction(
      () => window.__carte.carte.queryRenderedFeatures({ layers: ['iti-trace'] }).length === 0,
      null,
      { timeout: 15000 },
    );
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

test('le plan choisi entre dans l URL et se restaure au rechargement', async () => {
  const { contexte, page } = await ouvrir();
  try {
    await page.click('#onglet-itineraire');
    await page.waitForSelector('.iti-plan');
    await page.click('.iti-plan:nth-child(2)');
    await page.waitForFunction(() => location.hash.includes('plan='), null, { timeout: 10000 });

    const choisi = await page.evaluate(
      () => document.querySelector('.iti-plan[aria-selected="true"]')?.dataset.plan,
    );
    assert.ok(choisi, 'aucun plan sélectionné');
    assert.match(await page.evaluate(() => location.hash), new RegExp(`plan=${choisi}`));

    // rechargement avec le hash : même plan
    await page.goto(`${page.url()}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.__carte), null, { timeout: 30000 });
    await page.click('#onglet-itineraire');
    await page.waitForTimeout(1200);
    assert.equal(
      await page.evaluate(() => document.querySelector('.iti-plan[aria-selected="true"]')?.dataset.plan),
      choisi,
    );
  } finally {
    await contexte.close();
  }
});

test('chaque plan annonce son propre KMZ', async () => {
  const { contexte, page } = await ouvrir();
  try {
    await page.click('#onglet-itineraire');
    await page.waitForSelector('.iti-plan');
    await page.click('.iti-plan:nth-child(2)');
    await page.waitForTimeout(800);
    const id = await page.evaluate(
      () => document.querySelector('.iti-plan[aria-selected="true"]')?.dataset.plan,
    );
    const href = await page.getAttribute('#iti-kmz', 'href');
    assert.match(href, new RegExp(`itineraire-cambodge-${id}\\.kmz$`), href);

    // et le fichier existe réellement
    const r = await page.request.get(`${serveur.url}/kml/itineraire-cambodge-${id}.kmz`);
    assert.equal(r.status(), 200);
    assert.ok((await r.body()).length > 1000, 'KMZ vide');
  } finally {
    await contexte.close();
  }
});

test('la carte porte une echelle', async () => {
  const { contexte, page } = await ouvrir();
  try {
    await page.waitForSelector('.maplibregl-ctrl-scale', { timeout: 15000 });
    assert.match(await page.textContent('.maplibregl-ctrl-scale'), /\d+\s*(m|km)/);
  } finally {
    await contexte.close();
  }
});
