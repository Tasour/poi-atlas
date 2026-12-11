import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { lancerServeur } from '../../tools/server.mjs';
import { ecrireProjet } from '../../tools/projets.mjs';
import { auditA11y } from './aide.mjs';

/**
 * La mosaïque en mode local : états des tuiles, tuile « + », et création d'un projet
 * qui enchaîne sur une campagne. Ces tests tournent sur un serveur **isolé** (dossier
 * de runs temporaire) pour ne pas toucher aux campagnes réelles.
 */
let serveur;
let navigateur;
let racine;
let url;

before(async () => {
  racine = mkdtempSync(join(tmpdir(), 'mosaique-'));
  ecrireProjet(racine, {
    slug: 'cambodge',
    nom: 'Cambodge',
    pays_qid: 'Q424',
    bbox: [102.3, 10.4, 107.6, 14.7],
    langues: ['fr', 'en'],
    presets: { pages: 10, profondeur: 1 },
  });
  // lancerServeur renvoie une promesse qui résout l'objet quand listen a rendu la main :
  // lire `url` avant, c'est naviguer vers « undefined/app/… » (mesuré)
  serveur = await lancerServeur({ racine, port: 0 });
  assert.ok(serveur?.url, 'le serveur de test n’a pas rendu son URL');
  url = serveur.url;
  navigateur = await chromium.launch();
});

after(async () => {
  await navigateur?.close();
  await serveur?.fermer();
  rmSync(racine, { recursive: true, force: true });
});

async function ouvrir(chemin) {
  const contexte = await navigateur.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
  const page = await contexte.newPage();
  await page.goto(url + chemin, { waitUntil: 'domcontentloaded' });
  return { contexte, page };
}

test('la mosaique montre les projets et une tuile de creation', async () => {
  const { contexte, page } = await ouvrir('/app/index.html');
  try {
    await page.waitForSelector('.cellule');
    assert.equal(await page.locator('.tuile-titre').first().textContent(), 'Cambodge');
    assert.equal(await page.locator('.tuile-nouveau').count(), 1);
    // un projet jamais collecté a un état explicite, pas une tuile muette
    const badge = await page.locator('.badge-etat').first().textContent();
    assert.ok(['à préparer', 'partiel'].includes(badge), badge);
  } finally {
    await contexte.close();
  }
});

test('le formulaire ne demande qu un nom et deduit le reste', async () => {
  const { contexte, page } = await ouvrir('/app/nouveau.html');
  try {
    // le contrat a changé : un seul champ, et le bouton reste inactif tant que rien
    // n'est déduit. Les champs slug/bbox sont derrière « Modifier ».
    assert.equal(await page.locator('.champ-unique input').count(), 1);
    assert.equal(await page.locator('#valider').isDisabled(), true);

    // une résolution réelle : « Malaisie » doit remplir la fiche
    const r = await page.request.post(`${url}/api/resoudre`, { data: { nom: 'Malaisie' } });
    assert.equal(r.status(), 200, await r.text());
    const d = await r.json();
    assert.match(d.pays_qid, /^Q\d+$/);
    assert.equal(d.bbox.length, 4);
  } finally {
    await contexte.close();
  }
});

test('creer un projet renvoie 201 et ecrit la fiche', async () => {
  const corps = {
    nom: 'Laos',
    slug: 'laos',
    pays_qid: 'Q819',
    bbox: [100.1, 13.9, 107.7, 22.5],
    langues: ['fr', 'en', 'lo'],
    presets: { pages: 10 },
  };
  const r = await fetch(`${url}/api/projets`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(corps),
  });
  assert.equal(r.status, 201, await r.text());
  const liste = await (await fetch(`${url}/api/projets`)).json();
  assert.ok(liste.projets.some((p) => p.slug === 'laos'));
});

test('un projet en double est refuse avec 409', async () => {
  const corps = { nom: 'Laos', slug: 'laos', pays_qid: 'Q819', bbox: [100.1, 13.9, 107.7, 22.5], langues: ['fr'] };
  const r = await fetch(`${url}/api/projets`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(corps),
  });
  assert.equal(r.status, 409);
});

test('une fiche invalide est refusee avec la liste des erreurs', async () => {
  const r = await fetch(`${url}/api/projets`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ nom: 'X', slug: 'x', pays_qid: 'nope', bbox: [0, 0, 0, 0], langues: [] }),
  });
  assert.equal(r.status, 400);
  const doc = await r.json();
  assert.ok(doc.erreurs.length >= 3, JSON.stringify(doc));
});

test('la mosaique ne presente aucune violation serieuse', async () => {
  const { contexte, page } = await ouvrir('/app/index.html');
  try {
    await page.waitForSelector('.cellule');
    const violations = await auditA11y(page);
    assert.deepEqual(violations, [], JSON.stringify(violations, null, 2));
  } finally {
    await contexte.close();
  }
});
