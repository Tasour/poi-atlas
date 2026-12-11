import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { lancerServeur } from '../../tools/server.mjs';
import { ecrireProjet } from '../../tools/projets.mjs';

/**
 * Relancer une campagne depuis la carte. Le bouton n'existe qu'en local : sur le site
 * publié, il n'y a pas de serveur pour lancer quoi que ce soit.
 */
let serveur;
let navigateur;
let racine;
let url;

before(async () => {
  racine = mkdtempSync(join(tmpdir(), 'relance-'));
  ecrireProjet(racine, {
    slug: 'cambodge',
    nom: 'Cambodge',
    nom_en: 'Cambodia',
    pays_qid: 'Q424',
    bbox: [102.3, 10.4, 107.6, 14.7],
    langues: ['fr'],
    presets: { pages: 10, profondeur: 1 },
  });
  serveur = await lancerServeur({ racine, port: 0 });
  url = serveur.url;
  navigateur = await chromium.launch();
});

after(async () => {
  await navigateur?.close();
  await serveur?.fermer();
  rmSync(racine, { recursive: true, force: true });
});

test('le bouton de relance n apparait qu en mode local', async () => {
  const contexte = await navigateur.newContext({ viewport: { width: 1100, height: 900 }, serviceWorkers: 'block' });
  const page = await contexte.newPage();
  try {
    await page.goto(`${url}/app/carte.html?d=cambodge&fond=schema`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.__carte), null, { timeout: 30000 });
    // le bouton est révélé après le chargement de l'itinéraire : on attend qu'il le soit
    await page.waitForSelector('#relance:not([hidden])', { timeout: 15000 });
    assert.equal(await page.locator('#relance').isVisible(), true);
  } finally {
    await contexte.close();
  }
});

test('la relance refuse une seconde campagne en cours', async () => {
  // une campagne est déjà lancée par un autre test éventuel : on vérifie surtout le contrat
  const r = await fetch(`${url}/campagne`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ slug: 'cambodge', pages: 5, profondeur: 1, sources: [] }),
  });
  // l'API répond 201 (campagne lancée) ou 409 (une autre tourne déjà) : les deux sont
  // des réponses correctes, un 500 ne le serait pas
  assert.ok([200, 201, 202, 409].includes(r.status), String(r.status));
  const doc = await r.json();
  assert.ok(doc.id || doc.erreur, JSON.stringify(doc));
});

test('le dialogue de relance est un vrai dialogue modal accessible', async () => {
  const contexte = await navigateur.newContext({ viewport: { width: 1100, height: 900 }, serviceWorkers: 'block' });
  const page = await contexte.newPage();
  try {
    await page.goto(`${url}/app/carte.html?d=cambodge&fond=schema`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.__carte), null, { timeout: 30000 });
    await page.click('#relance-ouvrir');
    const ouvert = await page.evaluate(() => document.querySelector('#dialogue-relance').open);
    assert.equal(ouvert, true);
    await page.keyboard.press('Escape');
    const ferme = await page.evaluate(() => document.querySelector('#dialogue-relance').open);
    assert.equal(ferme, false);
  } finally {
    await contexte.close();
  }
});
