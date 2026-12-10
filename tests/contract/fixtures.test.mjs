import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FIXTURE = JSON.parse(readFileSync(join(RACINE, 'fixtures/master-15.json'), 'utf8'));
const README = readFileSync(join(RACINE, 'fixtures/README.md'), 'utf8');

const parId = (id) => FIXTURE.pois.find((p) => p.id === id);

/** Distance en mètres (haversine). */
function metres([lon1, lat1], [lon2, lat2]) {
  const R = 6371000;
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLon = rad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

test('les trous volontaires existent', () => {
  // coordonnée manquante
  assert.equal(parId('Q654024').coord, undefined, 'Bayon doit être sans coordonnée');
  // image absente
  assert.equal(parId('Q592846').media_src, undefined, 'Ta Prohm doit être sans image');
  // résumé absent
  assert.equal(parId('Q790099').resume, undefined, 'Banteay Srei doit être sans résumé');
  assert.equal(parId('Q790099').resume_src, undefined);
  // alias
  assert.ok(parId('Q1066013').alias.includes('Neak Poan'));
  // verbatim sourcé
  const v = parId('Q45949').verbatims;
  assert.equal(v.length, 1);
  assert.ok(v[0].src && v[0].date && v[0].lang);
});

test('les entrees synthetiques sont declarees', () => {
  const doublon = parId('osm:node/999001');
  const horsPool = parId('osm:node/999002');
  assert.ok(doublon, 'doublon synthétique absent');
  assert.ok(horsPool, 'hors-pool synthétique absent');

  // le doublon est à moins de 100 m de son original
  const d = metres(parId('Q592846').coord, doublon.coord);
  assert.ok(d < 100, `le doublon doit être proche, mesuré ${d.toFixed(0)} m`);

  // le hors-pool est pauvre : ni image ni résumé, un seul domaine
  assert.equal(horsPool.media_src, undefined);
  assert.equal(horsPool.resume, undefined);
  assert.equal(horsPool.trace.domaines, 1);

  // les deux sont documentés dans le README des fixtures
  assert.match(README, /osm:node\/999001/);
  assert.match(README, /osm:node\/999002/);
});

test('la fixture est triee par identifiant', () => {
  const ids = FIXTURE.pois.map((p) => p.id);
  assert.deepEqual(ids, [...ids].sort((a, b) => a.localeCompare(b)));
});
