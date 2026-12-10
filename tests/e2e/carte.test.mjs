import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { demarrer, auditA11y } from './aide.mjs';

let ctx;
let carte;

before(async () => {
  ctx = await demarrer({ viewport: { width: 1366, height: 900 } });
  carte = `${ctx.url}/app/carte.html?d=cambodge&fond=schema`;
});

after(async () => {
  await ctx?.fermer();
});

/** Ouvre la carte et attend que le moteur ait fini de charger. */
async function ouvrir(url = carte) {
  const { page } = ctx;
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(window.__carte), null, { timeout: 20000 });
  await page.waitForTimeout(250);
}

/** Nombre de lieux après filtrage, via l'API publique exposée par la page. */
const nombreDansLaSource = () => ctx.page.evaluate(() => window.__carte.filtre().length);

test('la carte affiche les lieux et la liste', async () => {
  await ouvrir();
  assert.equal(await ctx.page.textContent('#titre-destination'), 'Cambodge');
  assert.match(await ctx.page.textContent('#sous-titre'), /mis à jour le 10 décembre 2026/);
  assert.equal(await ctx.page.textContent('#compte'), '14 lieux');
  assert.equal(await ctx.page.locator('.ligne').count(), 14);
});

test('les marqueurs sont rendus sans aucune tuile', async () => {
  await ouvrir();
  const fond = await ctx.page.evaluate(() => window.__carte.fond);
  assert.equal(fond, 'schema', 'le fond distant ne devrait pas être utilisé en mode test');
  const rendus = await ctx.page.evaluate(
    () => window.__carte.carte.queryRenderedFeatures({ layers: ['points', 'grappes'] }).length,
  );
  assert.ok(rendus > 0, 'aucun marqueur rendu');
});

test('le filtre de tier reduit la source et met a jour le hash', async () => {
  await ouvrir();
  await ctx.page.click('.filtres-tiers input[value="B"]');
  await ctx.page.click('.filtres-tiers input[value="C"]');
  await ctx.page.waitForFunction(() => window.__carte.etat.tiers.size === 1);

  const n = await nombreDansLaSource();
  // 9 POI de tier A dans la fixture, mais Bayon n'a pas de coordonnée : 8 sur la carte
  assert.equal(n, 8, `8 immanquables attendus, ${n} dans la source`);
  assert.match(await ctx.page.textContent('#compte'), /8 sur 14 lieux/);
  assert.equal(await ctx.page.evaluate(() => location.hash), '#t=a');
  assert.equal(await ctx.page.locator('.ligne').count(), 8);
});

test('le hash est restaure au rechargement', async () => {
  await ctx.page.goto(`${carte}#t=ab&q=ta`, { waitUntil: 'domcontentloaded' });
  await ctx.page.waitForFunction(() => Boolean(window.__carte), null, { timeout: 20000 });
  await ctx.page.waitForFunction(() => window.__carte.pois.length > 0);

  assert.equal(await ctx.page.inputValue('#recherche'), 'ta');
  assert.equal(
    await ctx.page.isChecked('.filtres-tiers input[value="C"]'),
    false,
    'le tier C devrait être décoché',
  );
  const noms = await ctx.page.locator('.ligne-nom').allTextContents();
  assert.ok(noms.length > 0 && noms.length < 14, `filtre non appliqué : ${noms.length}`);
  assert.ok(noms.every((n) => n.toLowerCase().includes('ta')), noms.join(', '));
});

test('la recherche ignore les accents', async () => {
  await ctx.page.goto(carte, { waitUntil: 'domcontentloaded' });
  await ctx.page.waitForFunction(() => Boolean(window.__carte), null, { timeout: 20000 });
  await ctx.page.fill('#recherche', 'tonle');
  await ctx.page.waitForFunction(() => document.querySelectorAll('.ligne').length === 1);
  assert.equal(await ctx.page.textContent('.ligne-nom'), 'Tonlé Sap');
});

test('le filtre de categorie se combine au tier', async () => {
  await ctx.page.goto(carte, { waitUntil: 'domcontentloaded' });
  await ctx.page.waitForFunction(() => Boolean(window.__carte), null, { timeout: 20000 });
  await ctx.page.selectOption('#categorie', 'temple');
  await ctx.page.waitForFunction(() => window.__carte.etat.cat === 'temple');
  const n = await nombreDansLaSource();
  assert.equal(n, 8, `${n} temples dans la fixture`);
  assert.match(await ctx.page.evaluate(() => location.hash), /c=temple/);
});

test('cliquer une ligne ouvre une bulle et centre la carte', async () => {
  await ctx.page.goto(carte, { waitUntil: 'domcontentloaded' });
  await ctx.page.waitForFunction(() => Boolean(window.__carte), null, { timeout: 20000 });
  const avant = await ctx.page.evaluate(() => window.__carte.carte.getCenter().lng);
  await ctx.page.locator('.ligne').first().click();
  await ctx.page.waitForSelector('.maplibregl-popup-content .bulle', { timeout: 5000 });
  assert.match(await ctx.page.textContent('.bulle h2'), /Prasat|Angkor|Ta Prohm|Neak|Choeung|Sambor|Sihanouk|Tonlé|Preah|Tuol|Banteay/);
  await ctx.page.waitForTimeout(900);
  const apres = await ctx.page.evaluate(() => window.__carte.carte.getCenter().lng);
  assert.notEqual(avant.toFixed(3), apres.toFixed(3), 'la carte ne s’est pas recentrée');
});

test('le style distant injoignable bascule sur le fond schematique', async () => {
  const page = await ctx.navigateur.newPage();
  try {
    await page.route('**/styles/liberty', (route) => route.abort('failed'));
    await page.goto(`${ctx.url}/app/carte.html?d=cambodge`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.__carte), null, { timeout: 20000 });
    assert.equal(await page.evaluate(() => window.__carte.fond), 'schema');
    assert.match(await page.textContent('#etat'), /Fond schématique/);
    const rendus = await page.evaluate(
      () => window.__carte.carte.queryRenderedFeatures({ layers: ['points', 'grappes'] }).length,
    );
    assert.ok(rendus > 0, 'aucun marqueur malgré le repli');
  } finally {
    await page.close();
  }
});

test('la carte est bornee a la destination', async () => {
  await ouvrir();
  const bornes = await ctx.page.evaluate(() => {
    const b = window.__carte.carte.getMaxBounds();
    return [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
  });
  assert.ok(bornes[0] > 100 && bornes[2] < 111, `bornes horizontales : ${bornes}`);
  assert.ok(bornes[1] > 8 && bornes[3] < 17, `bornes verticales : ${bornes}`);
});

test('aucune erreur console sur la carte', async () => {
  ctx.erreurs.length = 0;
  await ouvrir();
  assert.deepEqual(ctx.erreurs, []);
});

test('aucune violation d accessibilite serieuse sur la carte', async () => {
  await ouvrir();
  const violations = await auditA11y(ctx.page);
  assert.deepEqual(violations, [], JSON.stringify(violations, null, 2));
});

test('les commandes de la carte font au moins 44 px', async () => {
  await ouvrir();
  const boite = await ctx.page.locator('.maplibregl-ctrl-zoom-in').boundingBox();
  assert.ok(boite.width >= 44 && boite.height >= 44, `${boite.width}x${boite.height}`);
});
