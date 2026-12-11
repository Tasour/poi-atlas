import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { demarrer } from '../e2e/aide.mjs';

const ICI = dirname(fileURLToPath(import.meta.url));
const BASELINES = join(ICI, 'baselines');
const ACTUEL = join(ICI, 'actual');
const SEUIL = 0.002;

let ctx;
let url;

before(async () => {
  mkdirSync(BASELINES, { recursive: true });
  mkdirSync(ACTUEL, { recursive: true });
  ctx = await demarrer();
  url = `${ctx.url}/app/carte.html?d=cambodge&fond=schema`;
});

after(async () => {
  await ctx?.fermer();
});

async function ecart(bufA, bufB) {
  const a = await sharp(bufA).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const b = await sharp(bufB).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.equal(a.info.width, b.info.width, 'largeurs différentes');
  assert.equal(a.info.height, b.info.height, 'hauteurs différentes');
  let differents = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      if (Math.abs(a.data[i + c] - b.data[i + c]) > 8) {
        differents++;
        break;
      }
    }
  }
  return differents / (a.info.width * a.info.height);
}

/** Ouvre la fiche d'Angkor Vat dans le viewport demandé. */
async function ouvrirFiche(viewport) {
  const { page } = ctx;
  await page.setViewportSize(viewport);
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(window.__carte), null, { timeout: 20000 });
  await page.waitForTimeout(600);

  // le panneau est replié sur mobile : sans l'ouvrir, aucune ligne n'est cliquable
  if (!(await page.locator('#panneau.ouvert').count())) {
    await page.click('#poignee');
    await page.waitForSelector('#panneau.ouvert', { timeout: 10000 });
  }
  const lignes = page.locator('.ligne');
  const n = await lignes.count();
  for (let i = 0; i < n; i++) {
    if ((await lignes.nth(i).textContent()).includes('Angkor Vat')) {
      await lignes.nth(i).click();
      break;
    }
  }
  await page.waitForSelector('.fiche-titre');
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1600); // fin de l'animation easeTo
}

async function verifier(nom, viewport) {
  await ouvrirFiche(viewport);
  const capture = await ctx.page.screenshot({ fullPage: false });
  const reference = join(BASELINES, `${nom}.png`);

  if (!existsSync(reference)) {
    writeFileSync(reference, capture);
    writeFileSync(join(ACTUEL, `${nom}.png`), capture);
    assert.fail(`référence créée : ${nom}.png — relire la capture puis relancer`);
  }

  const e = await ecart(readFileSync(reference), capture);
  if (e > SEUIL) {
    writeFileSync(join(ACTUEL, `${nom}.png`), capture);
    assert.fail(`${(e * 100).toFixed(2)} % de pixels différents — capture dans tests/visual/actual/`);
  }
}

test('la fiche mobile correspond a sa reference', async () => {
  await verifier('fiche-390x844', { width: 390, height: 844 });
});

test('la fiche desktop correspond a sa reference', async () => {
  await verifier('fiche-1366x768', { width: 1366, height: 768 });
});
