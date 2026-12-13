import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { entreesKmzGlobal } from '../../build/kmz-global.mjs';
import { zip } from '../../build/zip.mjs';
import { sourcesAtlas } from '../../tools/export-global.mjs';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const KMZ = join(RACINE, 'kml', 'atlas-complet.kmz');
const decoder = new TextDecoder();

/** Le ZIP du projet est « store » : les fichiers se lisent directement dans l'archive. */
function lireKmz(buf) {
  const vue = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const entrees = [];
  let p = 0;
  while (p + 30 <= buf.length && vue.getUint32(p, true) === 0x04034b50) {
    const nomOctets = vue.getUint16(p + 26, true);
    const extraOctets = vue.getUint16(p + 28, true);
    const taille = vue.getUint32(p + 18, true);
    const nom = decoder.decode(buf.subarray(p + 30, p + 30 + nomOctets));
    const debut = p + 30 + nomOctets + extraOctets;
    entrees.push({ nom, texte: decoder.decode(buf.subarray(debut, debut + taille)) });
    p = debut + taille;
  }
  assert.ok(entrees.length > 0, 'KMZ illisible');
  return entrees;
}

/** Chaque point publié, compté depuis les sources — pas depuis l'archive qu'on vérifie. */
function pointsAttendus(sources) {
  let n = 0;
  for (const d of sources.destinations) {
    n += (d.pois ?? []).filter((p) => Array.isArray(p.coord)).length;
    const iti = d.itineraire?.itineraire ?? d.itineraire;
    n += (iti?.etapes ?? []).filter((e) => Array.isArray(e.coord)).length;
  }
  for (const v of sources.voyages) {
    n += (v.pois ?? []).filter((p) => Array.isArray(p.coord)).length;
    const parId = new Map((v.pois ?? []).map((p) => [p.id, p]));
    for (const j of v.plan?.jours ?? []) {
      for (const e of j.etapes ?? []) {
        if (Array.isArray(parId.get(e.id)?.coord)) n++;
      }
    }
    n += (v.plan?.waypoints ?? []).filter((w) => Array.isArray(w.coord)).length;
  }
  return n;
}

test('l export contient 100 % des points de toutes les cartes et de tous les itineraires', () => {
  const entrees = lireKmz(readFileSync(KMZ));
  const points = entrees.reduce((n, e) => n + (e.texte.match(/<Point>/g) ?? []).length, 0);
  const sources = sourcesAtlas(RACINE);
  const attendus = pointsAttendus(sources);
  assert.equal(points, attendus, `${points} points exportés pour ${attendus} points publiés`);
  assert.ok(points > 4000, `attendu ~4 800 points, obtenu ${points}`);
});

test('toutes les cartes, tous les voyages et tous les plans sont representes', () => {
  const entrees = lireKmz(readFileSync(KMZ));
  const noms = entrees.map((e) => e.nom).join('\n');
  const sources = sourcesAtlas(RACINE);
  for (const d of sources.destinations) {
    assert.match(noms, new RegExp(`D\\d+-${d.slug}-carte-`), `carte ${d.slug} absente`);
    assert.match(noms, new RegExp(`D\\d+-${d.slug}-itineraire-`), `itinéraire ${d.slug} absent`);
    for (const p of d.plans) assert.match(noms, new RegExp(`plan-${p.id}\\.kml`));
  }
  for (const v of sources.voyages) {
    assert.match(noms, new RegExp(`V\\d+-${v.slug}-carte-`), `voyage ${v.slug} absent`);
    assert.match(noms, new RegExp(`V\\d+-${v.slug}-itineraire-`), `plan ${v.slug} absent`);
  }
});

test('les tracés sont exportés et le XML est échappé', () => {
  const entrees = lireKmz(readFileSync(KMZ));
  const lignes = entrees.reduce((n, e) => n + (e.texte.match(/<LineString>/g) ?? []).length, 0);
  assert.ok(lignes > 1000, `attendu des milliers de tracés, obtenu ${lignes}`);
  for (const e of entrees) {
    assert.match(e.texte, /<mwm:name>/, `${e.nom} sans nom lisible par Organic Maps`);
    assert.ok(!/& (?!amp;|lt;|gt;|quot;)/.test(e.texte), `${e.nom} : & non échappé`);
  }
});

test('l archive livrée est exactement celle que le build reproduit', () => {
  const sources = sourcesAtlas(RACINE);
  const refait = zip(entreesKmzGlobal(sources), { epoch: 0 });
  const livre = readFileSync(KMZ);
  assert.equal(refait.length, livre.length, 'taille différente');
  assert.deepEqual(Buffer.from(refait), livre, 'l archive livrée n est pas reproductible');
});
