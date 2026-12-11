import { test } from 'node:test';
import assert from 'node:assert/strict';
import { construirePool } from '../../tools/pool.mjs';
import { auditerPays } from '../../tools/audit-pays.mjs';

/**
 * Le vivier doit refuser de partir quand il ne peut rien produire.
 *
 * Mesure à l'origine : la campagne malaisienne a crawlé 2 233 pages avec un vivier dont
 * 100 % des entités étaient exclues — même raison, aucun signal.
 */
test('un vivier vide produit des problemes, pas un silence', async () => {
  const pool = await construirePool({ bbox: [10, 10, 10.2, 10.2], sources: [], cache: null });
  const codes = (pool.problemes ?? []).map((p) => p.code);
  assert.ok(codes.includes('vivier_vide'), JSON.stringify(pool.problemes));
  assert.ok(codes.includes('vivier_incoherent'), 'la même raison à 100 % doit alerter');
});

test('un vivier plausible ne produit aucun probleme', async () => {
  // bbox du Cambodge : les 3 sites UNESCO y sont
  const pool = await construirePool({ bbox: [102.3, 10.4, 107.6, 14.7], sources: [], cache: null });
  assert.equal(pool.admis > 0, true, JSON.stringify(pool.problemes));
  assert.deepEqual(pool.problemes, []);
});

test('l audit geometrique refuse un pays dont les lieux sont ailleurs', () => {
  const racine = new URL('../..', import.meta.url).pathname;
  const master = {
    destination: { slug: 'cambodge', nom: 'Cambodge', nom_en: 'Cambodia' },
    pois: [
      { id: 'Q43473', nom: 'Angkor Vat', coord: [103.8667, 13.4125] },
      { id: 'Q1', nom: 'Batu Caves', coord: [101.6877, 3.2379] },
    ],
  };
  const a = auditerPays(master, racine);
  assert.equal(a.polygone, true);
  assert.equal(a.verdict, 'invalide');
  assert.equal(a.hors, 1);
  assert.equal(a.exemples[0].nom, 'Batu Caves');
});

test('l audit geometrique accepte un pays coherent', () => {
  const racine = new URL('../..', import.meta.url).pathname;
  const master = {
    destination: { slug: 'cambodge', nom: 'Cambodge', nom_en: 'Cambodia' },
    pois: [
      { id: 'Q43473', nom: 'Angkor Vat', coord: [103.8667, 13.4125] },
      { id: 'Q1803382', nom: 'Ta Prohm', coord: [103.8892, 13.4347] },
    ],
  };
  const a = auditerPays(master, racine);
  assert.equal(a.verdict, 'ok');
  assert.equal(a.hors, 0);
});
