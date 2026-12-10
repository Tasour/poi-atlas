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

const SEUIL = 0.001; // 0,1 % de pixels différents

/** Compare deux PNG et renvoie la part de pixels différents. */
async function ecart(bufA, bufB) {
  const a = await sharp(bufA).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const b = await sharp(bufB).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.equal(a.info.width, b.info.width, 'largeurs différentes');
  assert.equal(a.info.height, b.info.height, 'hauteurs différentes');
  const pixels = a.info.width * a.info.height;
  let differents = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      if (Math.abs(a.data[i + c] - b.data[i + c]) > 8) {
        differents++;
        break;
      }
    }
  }
  return differents / pixels;
}

let ctx;

before(async () => {
  mkdirSync(BASELINES, { recursive: true });
  mkdirSync(ACTUEL, { recursive: true });
  ctx = await demarrer();
});

after(async () => {
  await ctx?.fermer();
});

/** Capture, compare à la référence, et échoue proprement. */
async function verifier(nom, viewport) {
  const { page, catalogue } = ctx;
  await page.setViewportSize(viewport);
  await page.goto(catalogue, { waitUntil: 'networkidle' });
  // les polices changent le rendu : on attend qu'elles soient prêtes
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(150);

  const capture = await page.screenshot({ fullPage: true });
  const reference = join(BASELINES, `${nom}.png`);

  if (!existsSync(reference)) {
    writeFileSync(reference, capture);
    writeFileSync(join(ACTUEL, `${nom}.png`), capture);
    assert.fail(`référence créée : ${nom}.png — relire la capture puis relancer`);
  }

  const e = await ecart(readFileSync(reference), capture);
  if (e > SEUIL) {
    writeFileSync(join(ACTUEL, `${nom}.png`), capture);
    assert.fail(
      `${(e * 100).toFixed(2)} % de pixels différents (seuil ${SEUIL * 100} %) — capture dans tests/visual/actual/`,
    );
  }
}

test('la vue catalogue-390x844 correspond a sa reference', async () => {
  await verifier('catalogue-390x844', { width: 390, height: 844 });
});

test('la vue catalogue-1366x768 correspond a sa reference', async () => {
  await verifier('catalogue-1366x768', { width: 1366, height: 768 });
});
