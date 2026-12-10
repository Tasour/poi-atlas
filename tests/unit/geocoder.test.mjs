import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';

/**
 * Le géocodeur est testé contre un faux Nominatim local : aucun appel réseau réel,
 * et on vérifie la politesse (1 req/s) ainsi que le cache.
 */
let serveur;
let base;
let appels = 0;
let dossier;

before(async () => {
  dossier = mkdtempSync(join(tmpdir(), 'geo-'));
  serveur = createServer((req, res) => {
    appels++;
    const url = new URL(req.url, 'http://x');
    const q = url.searchParams.get('q') ?? '';
    res.writeHead(200, { 'content-type': 'application/json' });
    if (/Inconnu/.test(q)) return res.end('[]');
    res.end(JSON.stringify([{ lon: '103.8667', lat: '13.4125', display_name: 'Angkor, Siem Reap, Cambodge', type: 'attraction' }]));
  });
  await new Promise((r) => serveur.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${serveur.address().port}`;
  process.env.NOMINATIM_URL = base;
});

after(() => {
  serveur?.close();
  if (dossier) rmSync(dossier, { recursive: true, force: true });
});

test('un lieu connu est geocode avec ses coordonnees', async () => {
  const { geocoder } = await import('../../tools/geocoder.mjs?1');
  const r = await geocoder('Angkor Vat', { cache: dossier, delaiMs: 0 });
  assert.deepEqual(r.coord, [103.8667, 13.4125]);
  assert.match(r.libelle, /Angkor/);
});

test('une reponse vide est mise en cache pour ne pas re-demander', async () => {
  const { geocoder } = await import('../../tools/geocoder.mjs?2');
  const avant = appels;
  const r1 = await geocoder('Lieu Inconnu', { cache: dossier, delaiMs: 0 });
  assert.equal(r1, null);
  const r2 = await geocoder('Lieu Inconnu', { cache: dossier, delaiMs: 0 });
  assert.equal(r2, null);
  assert.equal(appels - avant, 1, 'la seconde demande doit venir du cache');
});

test('deux appels ne partent pas dans la meme seconde', async () => {
  const { geocoder } = await import('../../tools/geocoder.mjs?3');
  const t0 = Date.now();
  await geocoder('Premier', { cache: null, delaiMs: 600 });
  await geocoder('Second', { cache: null, delaiMs: 600 });
  const ecoule = Date.now() - t0;
  assert.ok(ecoule >= 500, `${ecoule} ms : la politesse ne s'applique pas`);
});
