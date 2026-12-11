import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { lancerServeur } from '../../tools/server.mjs';
import { auditA11y } from './aide.mjs';

/**
 * Le formulaire de destination : un seul champ, le reste déduit.
 * Le serveur est isolé (dossier temporaire) pour ne pas écrire dans les vrais projets.
 */
let serveur;
let navigateur;
let racine;

before(async () => {
  racine = mkdtempSync(join(tmpdir(), 'destination-'));
  serveur = await lancerServeur({ racine, port: 0 });
  navigateur = await chromium.launch();
});

after(async () => {
  await navigateur?.close();
  await serveur?.fermer();
  rmSync(racine, { recursive: true, force: true });
});

async function ouvrir() {
  const contexte = await navigateur.newContext({
    viewport: { width: 1100, height: 900 },
    serviceWorkers: 'block',
  });
  const page = await contexte.newPage();
  await page.goto(`${serveur.url}/app/nouveau.html`, { waitUntil: 'domcontentloaded' });
  return { contexte, page };
}

test('le formulaire ne demande qu un champ', async () => {
  const { contexte, page } = await ouvrir();
  try {
    // un seul champ visible hors du bloc « modifier »
    const champs = await page.locator('.champ-unique input').count();
    assert.equal(champs, 1);
    assert.equal(await page.locator('#nom').isVisible(), true);
    // le détail est replié par défaut
    assert.equal(await page.locator('#avance').isVisible(), false);
  } finally {
    await contexte.close();
  }
});

test('taper un pays remplit la fiche : QID, bbox, langues', async () => {
  const { contexte, page } = await ouvrir();
  try {
    // la résolution sort sur le réseau (Wikidata + Nominatim) : c'est le contrat qu'on vérifie
    const r = await page.request.post(`${serveur.url}/api/resoudre`, {
      data: { nom: 'Malaisie' },
    });
    const d = await r.json();
    assert.equal(r.status(), 200, JSON.stringify(d));
    assert.equal(d.ok, true);
    assert.match(d.pays_qid, /^Q\d+$/);
    assert.equal(d.bbox.length, 4);
    assert.ok(d.bbox[2] > d.bbox[0] && d.bbox[3] > d.bbox[1], JSON.stringify(d.bbox));
    assert.ok(d.langues.includes('ms'), d.langues.join(','));
  } finally {
    await contexte.close();
  }
});

test('une saisie inconnue ne bloque pas : elle propose de verifier', async () => {
  const { contexte, page } = await ouvrir();
  try {
    const r = await page.request.post(`${serveur.url}/api/resoudre`, {
      data: { nom: 'Atlantide' },
    });
    assert.equal(r.status(), 422);
    const d = await r.json();
    assert.equal(d.ok, false);
    assert.ok(d.raison.length > 3, JSON.stringify(d));
  } finally {
    await contexte.close();
  }
});

test('le formulaire ne presente aucune violation serieuse', async () => {
  const { contexte, page } = await ouvrir();
  try {
    const violations = await auditA11y(page);
    assert.deepEqual(violations, [], JSON.stringify(violations, null, 2));
  } finally {
    await contexte.close();
  }
});
