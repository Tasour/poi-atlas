import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { encoder, BUDGETS, dimensions } from '../../tools/media.mjs';

const hash = (b) => createHash('sha256').update(b).digest('hex');

/** Source synthétique déterministe : pas de réseau, pas de fichier. */
async function source(largeur = 2400, hauteur = 1600) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${largeur}" height="${hauteur}">
    <rect width="100%" height="100%" fill="#26547c"/>
    <circle cx="${largeur / 3}" cy="${hauteur / 2}" r="${hauteur / 3}" fill="#ef476f"/>
    <rect x="${largeur / 2}" y="${hauteur / 4}" width="${largeur / 4}" height="${hauteur / 2}" fill="#ffd166"/>
  </svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 92 }).toBuffer();
}

test('les trois tailles sont produites aux bonnes largeurs', async () => {
  const src = await source();
  const out = await encoder(src, ['thumb', 'card', 'hero']);
  assert.deepEqual(Object.keys(out).sort(), ['card', 'hero', 'thumb']);
  assert.equal((await dimensions(out.thumb.data)).largeur, 320);
  assert.equal((await dimensions(out.card.data)).largeur, 800);
  assert.equal((await dimensions(out.hero.data)).largeur, 1600);
});

test('l encodage tient les budgets', async () => {
  const src = await source();
  const out = await encoder(src, ['thumb', 'card', 'hero']);
  for (const taille of ['thumb', 'card', 'hero']) {
    assert.ok(out[taille].octets <= BUDGETS[taille], `${taille} : ${out[taille].octets}/${BUDGETS[taille]} o`);
    assert.equal(out[taille].depassement, false);
  }
});

test('l encodage est deterministe', async () => {
  const src = await source(1200, 800);
  const a = await encoder(src, ['thumb']);
  const b = await encoder(src, ['thumb']);
  assert.equal(hash(a.thumb.data), hash(b.thumb.data));
});

test('une image plus petite que la cible n est pas agrandie', async () => {
  const src = await source(500, 400);
  const out = await encoder(src, ['thumb', 'hero']);
  assert.equal((await dimensions(out.hero.data)).largeur, 500);
  assert.equal((await dimensions(out.thumb.data)).largeur, 320);
});

test('les budgets sont ceux du plan', () => {
  assert.equal(BUDGETS.thumb, 12 * 1024);
  assert.equal(BUDGETS.card, 55 * 1024);
  assert.equal(BUDGETS.hero, 180 * 1024);
});
