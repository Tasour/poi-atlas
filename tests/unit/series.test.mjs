import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  construireSeries,
  verifierSeries,
  diagnostiquer,
  regression,
  quantile,
  debitEwma,
  hash32,
  SEUIL_CONVERGENCE,
} from '../../tools/series.mjs';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Journal synthétique : deux minutes, statuts variés, mentions croissantes. */
function journal() {
  const ev = [];
  const t = (s) => new Date(Date.UTC(2026, 11, 11, 12, 0, s)).toISOString();
  ev.push({ t: 'run.start', le: t(0), slug: 'test' });
  ev.push({ t: 'stage.start', le: t(0), etage: 'corpus', total: 100 });
  for (let i = 0; i < 60; i++) {
    const statut = i % 10 === 0 ? 'robots' : 'ok';
    ev.push({
      t: 'crawl.item',
      le: t(i % 60),
      id: `https://exemple${i % 7}.com/p${i}`,
      domaine: `exemple${i % 7}.com`,
      statut,
      indices: statut === 'ok' && i % 3 === 0 ? 2 : 0,
      ms: 400,
    });
  }
  for (let i = 0; i < 20; i++) {
    ev.push({
      t: 'mentions.item',
      le: t(i + 30),
      url: `https://exemple${i % 7}.com/p${i}`,
      entites: [{ id: `Q${i}` }, { id: `Q${i + 100}` }],
      longueur: 2000,
    });
  }
  return ev;
}

test('les series sont monotones et se terminent sur le total', () => {
  const doc = construireSeries(journal(), { budget: 100 });
  const pages = doc.series.corpus.pages;
  for (let i = 1; i < pages.length; i++) assert.ok(pages[i] >= pages[i - 1], 'pages non monotone');
  assert.equal(pages.at(-1), doc.total_pages);
  assert.ok(doc.tentatives >= doc.total_pages, 'tentatives < pages réussies');
});

test('utiles ne depasse jamais pages, et les series ont la meme longueur', () => {
  const doc = construireSeries(journal());
  const n = doc.series.t.length;
  assert.equal(doc.series.corpus.pages.length, n);
  assert.equal(doc.series.corpus.indices.length, n);
  assert.equal(doc.series.mentions.poi_uniques.length, n);
  for (let i = 0; i < n; i++) {
    assert.ok(doc.series.corpus.indices[i] <= doc.series.corpus.pages[i], 'utiles > pages');
    assert.ok(doc.series.mentions.poi_uniques[i] <= doc.series.mentions.entites[i], 'poi > mentions');
  }
});

test('les sept invariants passent sur un journal synthetique', () => {
  const doc = construireSeries(journal(), { budget: 100, plafondDomaine: 40 });
  assert.deepEqual(verifierSeries(doc), []);
});

test('la somme des statuts et des domaines egale le total', () => {
  const doc = construireSeries(journal());
  const sommeStatuts = Object.values(doc.series.statuts).reduce((a, s) => a + s.at(-1), 0);
  const sommeDomaines = doc.domaines.reduce((a, d) => a + d.pages, 0);
  assert.equal(sommeStatuts, doc.tentatives);
  assert.equal(sommeDomaines, doc.tentatives);
});

test('la saturation se mesure sur une fenetre, avec R2', () => {
  const doc = construireSeries(journal());
  assert.equal(doc.saturation.fenetre, 500);
  assert.ok(doc.saturation.pente === null || typeof doc.saturation.pente === 'number');
  // un run court ne peut pas converger : il faut 500 pages dans la fenêtre
  assert.equal(doc.saturation.converge, false);
});

test('regression retrouve une pente connue et refuse la variance nulle', () => {
  const r = regression([1, 2, 3, 4], [2, 4, 6, 8]);
  assert.equal(Number(r.pente.toFixed(6)), 2);
  assert.equal(Number(r.r2.toFixed(6)), 1);
  assert.equal(regression([1, 1, 1], [1, 2, 3]).pente, null);
});

test('quantile et debit sont bornes, et le hash est stable', () => {
  assert.equal(quantile([3, 1, 2], 0.5), 2);
  assert.equal(quantile([], 0.5), null);
  assert.ok(debitEwma([0, 1, 2, 3]) > 0);
  assert.equal(debitEwma([1]), null);
  assert.equal(hash32('angkor'), hash32('angkor'));
  assert.notEqual(hash32('angkor'), hash32('bayon'));
});

test('un run sans entites citees est signale comme non significatif', () => {
  const ev = journal().filter((e) => e.t !== 'mentions.item');
  const doc = construireSeries(ev);
  const codes = diagnostiquer(doc, { tiers: { A: 0, B: 0, C: 10 } }).map((d) => d.code);
  assert.ok(codes.includes('score_non_significatif'), codes.join(','));
});

test('les diagnostics portent un chiffre et une action', () => {
  const doc = construireSeries(journal(), { plafondDomaine: 5 });
  const diags = diagnostiquer(doc);
  assert.ok(diags.length > 0);
  for (const d of diags) {
    assert.ok(d.code && d.message && d.action, JSON.stringify(d));
    assert.match(d.message, /\d/, `message sans chiffre : ${d.message}`);
  }
});

test('le journal reel archive reste coherent', () => {
  const dossier = join(RACINE, 'runs', '20261211T123015-cambodge', 'events.jsonl');
  if (!existsSync(dossier)) return; // pas d'archive dans cette copie : rien à vérifier
  const ev = readFileSync(dossier, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const doc = construireSeries(ev, { budget: 500, plafondDomaine: 40 });
  assert.deepEqual(verifierSeries(doc), []);
  assert.ok(doc.total_pages > 0);
});

test('un journal de 5000 evenements tient en moins de 40 ms', () => {
  const gros = [];
  for (let i = 0; i < 5000; i++) {
    gros.push({
      t: 'crawl.item',
      le: new Date(Date.UTC(2026, 11, 11, 12, Math.floor(i / 100), 0)).toISOString(),
      id: `https://exemple${i % 50}.com/p${i}`,
      domaine: `exemple${i % 50}.com`,
      statut: i % 17 === 0 ? '404' : 'ok',
      indices: i % 4 === 0 ? 1 : 0,
      ms: 300,
    });
  }
  const debut = Date.now();
  const doc = construireSeries(gros, { budget: 5000 });
  const ms = Date.now() - debut;
  assert.ok(ms < 40, `${ms} ms`);
  assert.ok(JSON.stringify(doc).length < 8 * 1024 * 4, 'séries trop volumineuses');
});
