import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crc32, zip } from '../../build/zip.mjs';

const enc = (s) => new TextEncoder().encode(s);

/** Lecteur minimal : vérifie la structure d'une archive « store ». */
function lire(buf) {
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  assert.equal(v.getUint32(0, true), 0x04034b50, 'signature locale');

  const finOffset = buf.length - 22;
  assert.equal(v.getUint32(finOffset, true), 0x06054b50, 'signature de fin');

  const n = v.getUint16(finOffset + 10, true);
  const tailleCentrale = v.getUint32(finOffset + 12, true);
  const offsetCentrale = v.getUint32(finOffset + 16, true);

  const entrees = [];
  let p = 0;
  let q = offsetCentrale;
  for (let i = 0; i < n; i++) {
    const crcLocal = v.getUint32(p + 14, true);
    const longueur = v.getUint32(p + 18, true);
    const nomLen = v.getUint16(p + 26, true);
    const nom = new TextDecoder().decode(buf.subarray(p + 30, p + 30 + nomLen));
    const data = buf.subarray(p + 30 + nomLen, p + 30 + nomLen + longueur);

    assert.equal(v.getUint32(q, true), 0x02014b50, 'signature centrale');
    const nomLenC = v.getUint16(q + 28, true);
    const nomC = new TextDecoder().decode(buf.subarray(q + 46, q + 46 + nomLenC));
    assert.equal(nom, nomC, 'noms cohérents');

    entrees.push({ nom, data: Buffer.from(data), crc: crcLocal });
    p += 30 + nomLen + longueur;
    q += 46 + nomLenC;
  }
  assert.equal(q, offsetCentrale + tailleCentrale, 'taille du répertoire');
  return entrees;
}

test('crc32 est stable et connu', () => {
  assert.equal(crc32(enc('')), 0);
  assert.equal(crc32(enc('a')), 0xe8b7be43);
  assert.equal(crc32(enc('123456789')), 0xcbf43926);
});

test('une archive a un seul fichier se relit', () => {
  const contenu = enc('<?xml version="1.0"?><kml/>');
  const entrees = lire(zip([{ nom: 'a.kml', data: contenu }]));
  assert.equal(entrees.length, 1);
  assert.equal(entrees[0].nom, 'a.kml');
  assert.equal(entrees[0].crc, crc32(contenu));
  assert.deepEqual([...entrees[0].data], [...contenu]);
});

test('les entrees sont triees par nom', () => {
  const entrees = lire(
    zip([
      { nom: '03-c.kml', data: enc('c') },
      { nom: '01-a.kml', data: enc('a') },
      { nom: '02-b.kml', data: enc('b') },
    ]),
  );
  assert.deepEqual(
    entrees.map((e) => e.nom),
    ['01-a.kml', '02-b.kml', '03-c.kml'],
  );
});

test('l archive est deterministe a epoch fixe', () => {
  const faire = () =>
    zip(
      [
        { nom: '01-a.kml', data: enc('alpha') },
        { nom: '02-b.kml', data: enc('beta') },
      ],
      { epoch: 1796860800 },
    );
  assert.deepEqual([...faire()], [...faire()]);
});

test('les noms accentues passent en utf-8', () => {
  const entrees = lire(zip([{ nom: '02-à-voir.kml', data: enc('x') }]));
  assert.equal(entrees[0].nom, '02-à-voir.kml');
});
