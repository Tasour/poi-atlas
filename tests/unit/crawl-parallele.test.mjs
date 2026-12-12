/**
 * Le crawler lit 8 URL en avance (2 par hôte). Sans cela, une expansion de 3 000 pages
 * tient le réseau en attente : mesuré à 17 pages/min sur une campagne réelle.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { creerClient } from '../../tools/http.mjs';
import { explorer } from '../../tools/crawler.mjs';

const lancerSite = async () => {
  const serveur = createServer(async (req, res) => {
    if (req.url === '/robots.txt') {
      res.writeHead(200);
      return res.end('User-agent: *\nAllow: /\n');
    }
    const n = Number(req.url.replace(/\D/g, '')) || 0;
    await new Promise((r) => setTimeout(r, 40)); // latence réseau simulée
    const liens = Array.from({ length: 12 }, (_, i) => n * 12 + i + 1)
      .filter((x) => x <= 400)
      .map((x) => `<a href="/p${x}">lien ${x}</a>`)
      .join('');
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(`<html><body><h1>Page ${n}</h1><p>Un temple ancien.</p>${liens}</body></html>`);
  });
  await new Promise((r) => serveur.listen(0, '127.0.0.1', r));
  return { serveur, port: serveur.address().port };
};

const journal = { ecrire() {}, log() {}, erreur() {}, item() {} };

const mesurer = async (port, concurrence) => {
  process.env.POI_ATLAS_CONCURRENCE = String(concurrence);
  const client = creerClient({
    cacheDir: mkdtempSync(join(tmpdir(), `crawl-${concurrence}-`)),
    delaiParHote: 0,
    respecterRobots: false,
  });
  const t0 = Date.now();
  const r = await explorer({
    graines: [`http://127.0.0.1:${port}/p1`],
    pages: 200,
    profondeur: 3,
    parDomaine: 500,
    delaiParHote: 0,
    client,
    journal,
  });
  return { pages: r.pages, secondes: (Date.now() - t0) / 1000 };
};

test('le crawler lit plusieurs pages en parallele', async () => {
  const { serveur, port } = await lancerSite();
  try {
    const seq = await mesurer(port, 1);
    const par = await mesurer(port, 8);
    const debitSeq = seq.pages / seq.secondes;
    const debitPar = par.pages / par.secondes;
    assert.ok(
      debitPar > debitSeq * 1.5,
      `parallèle ${debitPar.toFixed(1)} p/s contre ${debitSeq.toFixed(1)} p/s séquentiel`,
    );
  } finally {
    await new Promise((r) => serveur.close(r));
    delete process.env.POI_ATLAS_CONCURRENCE;
  }
});
