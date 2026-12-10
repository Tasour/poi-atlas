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
const SEUIL = 0.002; // 0,2 % : le canvas tolère un peu d'antialiasing

let ctx;
let url;

before(async () => {
  mkdirSync(BASELINES, { recursive: true });
  mkdirSync(ACTUEL, { recursive: true });
  ctx = await demarrer();
  // fond schématique : aucune tuile distante, donc une image reproductible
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

async function verifier(nom, viewport) {
  const { page } = ctx;
  await page.setViewportSize(viewport);
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(window.__carte), null, { timeout: 20000 });
  await page.evaluate(() => document.fonts.ready);
  // la carte est un canvas : on laisse le rendu se stabiliser (aucune animation programmée)
  await page.waitForTimeout(1200);

  const capture = await page.screenshot({ fullPage: false });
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

test('la carte mobile correspond a sa reference', async () => {
  await verifier('carte-390x844', { width: 390, height: 844 });
});

test('la carte desktop correspond a sa reference', async () => {
  await verifier('carte-1366x768', { width: 1366, height: 768 });
});
