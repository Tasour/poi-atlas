import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const KMZ = join(RACINE, 'kml', 'cambodge.kmz');

/** Lecteur ZIP minimal (méthode « store ») : on vérifie l'artefact livré, pas la fonction. */
function lireZip(buf) {
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const fin = buf.length - 22;
  assert.equal(v.getUint32(fin, true), 0x06054b50, 'ce n’est pas un zip');
  const n = v.getUint16(fin + 10, true);
  const tailleCentrale = v.getUint32(fin + 12, true);
  const offset = v.getUint32(fin + 16, true);

  const entrees = [];
  let p = 0;
  let q = offset;
  for (let i = 0; i < n; i++) {
    const longueur = v.getUint32(p + 18, true);
    const nomLen = v.getUint16(p + 26, true);
    const nom = new TextDecoder().decode(buf.subarray(p + 30, p + 30 + nomLen));
    const data = buf.subarray(p + 30 + nomLen, p + 30 + nomLen + longueur);
    const nomLenC = v.getUint16(q + 28, true);
    entrees.push({ nom, contenu: new TextDecoder().decode(data) });
    p += 30 + nomLen + longueur;
    q += 46 + nomLenC;
  }
  assert.equal(q, offset + tailleCentrale);
  return entrees;
}

const entrees = lireZip(readFileSync(KMZ));
const noms = entrees.map((e) => e.nom);

test('le kmz livre contient une liste par tier', () => {
  assert.deepEqual(noms, ['01-Immanquables.kml', '02-A-voir.kml', '03-Si-sur-place.kml']);
  for (const e of entrees) {
    assert.match(e.contenu, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
    assert.match(e.contenu, /<\/kml>\s*$/);
  }
});

test('chaque liste porte son nom au format lu par organic maps', () => {
  for (const e of entrees) {
    assert.match(
      e.contenu,
      /<mwm:name><mwm:lang code="default">[^<]+<\/mwm:lang><\/mwm:name>/,
      `nom de liste absent dans ${e.nom}`,
    );
  }
});

test('les couleurs sont declarees et referencees, une par tier', () => {
  const attendu = {
    '01-Immanquables.kml': 'placemark-red',
    '02-A-voir.kml': 'placemark-orange',
    '03-Si-sur-place.kml': 'placemark-bluegray',
  };
  for (const e of entrees) {
    const id = attendu[e.nom];
    assert.ok(id, `fichier inattendu : ${e.nom}`);
    assert.match(e.contenu, new RegExp(`<Style id="${id}">`), `style manquant dans ${e.nom}`);
    assert.match(e.contenu, new RegExp(`<styleUrl>#${id}</styleUrl>`), `référence manquante dans ${e.nom}`);
    assert.match(e.contenu, /https:\/\/omaps\.app\/placemarks\/placemark-[a-z]+\.png/);
    // aucun marqueur ne doit rester sans couleur
    const marqueurs = (e.contenu.match(/<Placemark>/g) ?? []).length;
    const references = (e.contenu.match(/<styleUrl>/g) ?? []).length;
    assert.equal(references, marqueurs, `${e.nom} : ${references} styles pour ${marqueurs} marqueurs`);
  }
});

test('chaque marqueur a une description exploitable', () => {
  for (const e of entrees) {
    const descriptions = [...e.contenu.matchAll(/<description><!\[CDATA\[([\s\S]*?)\]\]><\/description>/g)];
    assert.ok(descriptions.length > 0, `aucune description dans ${e.nom}`);
    for (const [, texte] of descriptions) {
      assert.ok(texte.trim().length >= 8, `description vide dans ${e.nom}`);
      assert.match(texte, /Tier [ABC]/, `tier absent de la description dans ${e.nom}`);
    }
  }

  // les fiches complètes portent un résumé : au moins une description doit être riche
  const longues = entrees.flatMap((e) =>
    [...e.contenu.matchAll(/<description><!\[CDATA\[([\s\S]*?)\]\]><\/description>/g)]
      .map(([, t]) => t)
      .filter((t) => t.length > 80),
  );
  assert.ok(longues.length >= 5, `${longues.length} descriptions riches : le résumé ne sort pas`);
});

test('le kmz reste leger, proportionnellement au nombre de lieux', () => {
  const taille = statSync(KMZ).size;
  // on lit le nombre réel plutôt que de le fixer : il change à chaque campagne
  const lite = JSON.parse(readFileSync(join(RACINE, 'data', 'cambodge', 'poi-lite.json'), 'utf8'));
  const n = lite.pois.length;
  assert.ok(taille / n <= 800, `${Math.round(taille / n)} o/POI`);
  assert.ok(taille < 2 * 1024 * 1024, `${taille} octets`);
});
