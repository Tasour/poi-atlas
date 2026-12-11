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

async function ouvrir(url = carte) {
  await ctx.page.goto(url, { waitUntil: 'domcontentloaded' });
  await ctx.page.waitForFunction(() => Boolean(window.__carte), null, { timeout: 20000 });
  // la fiche complète est préchargée au repos : on l'attend pour tester l'état complet
  await ctx.page.waitForTimeout(600);
}

/** Ouvre la fiche du lieu dont le nom contient `morceau`. */
async function ouvrirFicheDe(morceau) {
  // le panneau est replié sur mobile : sans l'ouvrir, aucune ligne n'est cliquable
  if (!(await ctx.page.locator('#panneau.ouvert').count())) {
    await ctx.page.click('#poignee');
    await ctx.page.waitForSelector('#panneau.ouvert', { timeout: 10000 });
  }
  const lignes = ctx.page.locator('.ligne');
  const n = await lignes.count();
  for (let i = 0; i < n; i++) {
    const texte = await lignes.nth(i).textContent();
    if (texte.includes(morceau)) {
      await lignes.nth(i).click();
      await ctx.page.waitForSelector('.fiche-titre', { timeout: 5000 });
      return;
    }
  }
  throw new Error(`lieu introuvable : ${morceau}`);
}

test('la fiche montre photo, credit, titre, tier et resume source', async () => {
  await ouvrir();
  await ouvrirFicheDe('Angkor Vat');

  assert.equal(await ctx.page.textContent('.fiche-titre'), 'Angkor Vat');
  assert.match(await ctx.page.textContent('.badge'), /A · Immanquable/);

  const img = ctx.page.locator('.fiche-heros img');
  assert.equal(await img.count(), 1);
  assert.match(await img.getAttribute('srcset'), /q43473-1600\.avif 1600w/);

  // l'auteur et la licence viennent de la donnée du POI, pas d'un souvenir de fixture
  const pois = (await (await fetch(`${ctx.url}/data/cambodge/poi-full.json`)).json()).pois;
  const poi = pois.find((p) => p.nom === 'Angkor Vat') ?? pois[0];
  const credit = await ctx.page.textContent('.fiche-credit');
  if (poi.media) {
    assert.ok(credit.includes(poi.media.auteur.split(/[,(]/)[0].trim()), credit);
    assert.ok(credit.includes(poi.media.licence), credit);
  }
  // le lien vers Commons est porté par l'élément, pas par son texte
  const lienCredit = await ctx.page.getAttribute('.fiche-credit a', 'href');
  assert.match(lienCredit, /commons\.wikimedia\.org/);

  const source = await ctx.page.textContent('.fiche-source');
  assert.match(source, /Wikipédia/);
  assert.match(source, /CC BY-SA 4\.0/);
  assert.match(await ctx.page.textContent('.fiche-corps'), /plus grand temple/);
});

test('aucun champ absent n est rendu comme un trou', async () => {
  await ouvrir();
  await ouvrirFicheDe('Angkor Vat');
  const texte = await ctx.page.textContent('#fiche');
  assert.ok(!/undefined/.test(texte), 'undefined affiché');
  assert.ok(!/\bnull\b/.test(texte), 'null affiché');
  assert.ok(!/—\s*$/.test(texte.trim()), 'tiret de champ vide affiché');
});

test('une fiche sans image montre un aplat typographique', async () => {
  await ouvrir();
  const pois = (await (await fetch(`${ctx.url}/data/cambodge/poi-full.json`)).json()).pois;
  const sansImage = pois.find((p) => !p.media);
  if (!sansImage) return; // toutes les fiches ont une image : rien à prouver
  await ouvrirFicheDe(sansImage.nom);
  assert.equal(await ctx.page.locator('.fiche-heros img').count(), 0);
  assert.equal(await ctx.page.textContent('.fiche-heros-sans'), sansImage.nom);
  assert.equal(await ctx.page.locator('.fiche-credit').count(), 0, 'aucun crédit sans photo');
});

test('une fiche sans resume est en apercu et le dit', async () => {
  const page = await ctx.contexte.newPage();
  try {
    await page.route('**/poi-full.json', (route) => route.abort());
    await page.goto(carte, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.__carte), null, { timeout: 20000 });
    await page.waitForTimeout(500);
    if (!(await page.locator('#panneau.ouvert').count())) {
      await page.click('#poignee');
      await page.waitForSelector('#panneau.ouvert', { timeout: 10000 });
    }
    const lignes = page.locator('.ligne');
    await lignes.first().click();
    await page.waitForSelector('.fiche-titre');
    const texte = await page.textContent('#fiche');
    assert.match(texte, /Chargement de la fiche complète/);
    assert.equal(await page.locator('.fiche-source').count(), 0, `source affichée : ${texte.slice(0, 120)}`);
    assert.equal(await page.locator('.details').count(), 0);
  } finally {
    await page.close();
  }
});

test('le bouton Liste ramene a la liste', async () => {
  await ouvrir();
  await ouvrirFicheDe('Angkor Vat');
  assert.equal(await ctx.page.isVisible('#liste'), false);
  await ctx.page.click('.fiche-retour');
  await ctx.page.waitForFunction(() => !document.querySelector('#fiche').hidden === false);
  assert.equal(await ctx.page.isVisible('#fiche'), false);
  assert.equal(await ctx.page.isVisible('#liste'), true);
});

test('les details techniques restent replies', async () => {
  await ouvrir();
  await ouvrirFicheDe('Angkor Vat');
  const details = ctx.page.locator('.details');
  assert.equal(await details.count(), 1);
  assert.equal(await details.evaluate((d) => d.open), false, 'les détails ne devraient pas être ouverts');
  assert.match(await details.textContent(), /Détails techniques/);
});

test('le focus passe sur le titre a l ouverture', async () => {
  await ouvrir();
  await ouvrirFicheDe('Angkor Vat');
  const actif = await ctx.page.evaluate(() => document.activeElement?.className ?? '');
  assert.equal(actif, 'fiche-titre');
});

test('aucune violation d accessibilite serieuse sur la fiche', async () => {
  await ouvrir();
  await ouvrirFicheDe('Angkor Vat');
  const violations = await auditA11y(ctx.page);
  assert.deepEqual(violations, [], JSON.stringify(violations, null, 2));
});
