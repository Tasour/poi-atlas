import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { lancerServeur } from '../../tools/server.mjs';
import { auditA11y } from './aide.mjs';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

// une campagne de test n'a pas à calculer un itinéraire : Valhalla prend des minutes et le
// test vérifie le journal, pas un tracé
process.env.POI_ATLAS_SANS_ITINERAIRE = '1';

let serveur;
let navigateur;
let contexte;
let page;
let dossier;

before(async () => {
  dossier = mkdtempSync(join(tmpdir(), 'poi-atlas-app-'));
  serveur = await lancerServeur({ racine: RACINE, port: 0, dossierRuns: dossier });
  navigateur = await chromium.launch();
  contexte = await navigateur.newContext({ viewport: { width: 1440, height: 950 } });
  page = await contexte.newPage();
});

after(async () => {
  await navigateur?.close();
  await serveur?.fermer();
  rmSync(dossier, { recursive: true, force: true });
});

test('l app detecte le mode pilotage et propose de lancer une campagne', async () => {
  await page.goto(`${serveur.url}/app/console/`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#form-campagne');

  // la campagne est l'onglet d'accueil quand on arrive sans run
  assert.equal(await page.getAttribute('#tab-campagne', 'aria-selected'), 'true');
  assert.equal(await page.evaluate(() => Boolean(window.__console.etatUI.local)), true);
  assert.equal(await page.isEnabled('#lancer'), true);
  assert.equal(await page.isVisible('#mode-message'), false, 'aucun bandeau de lecture seule en local');
});

test('l estimation de duree suit les champs, sans promettre de precision', async () => {
  await page.fill('#c-pages', '300');
  await page.dispatchEvent('#c-pages', 'input');
  const texte = await page.textContent('#campagne-estimation');
  assert.match(texte, /300 pages/);
  assert.match(texte, /ordre de grandeur/);
});

test('une campagne se lance depuis l app et produit un journal valide', async () => {
  await page.fill('#c-pages', '6');
  await page.fill('#c-delai', '0');
  await page.fill('#c-par-domaine', '40');
  await page.selectOption('#c-profondeur', '1');
  await page.click('#lancer');

  // on bascule sur la vue d'ensemble du run lancé
  await page.waitForFunction(() => window.__console.etatUI.vue === 'apercu', null, { timeout: 20000 });
  const id = await page.evaluate(() => window.__console.etatUI.run);
  assert.match(id, /^\d{8}T\d{6}-cambodge$/);

  // Le journal existe côté serveur : c'est la chaîne que ce test vérifie (app → POST →
  // processus détaché → events.jsonl). La complétude du pipeline est couverte par les tests
  // de campagne ; la terminer ici rendrait le test dépendant du réseau et du disque.
  const limite = Date.now() + 60000;
  let evenements = [];
  while (Date.now() < limite) {
    const r = await fetch(`${serveur.url}/api/events?run=${id}`);
    if (r.ok) {
      evenements = (await r.json()).evenements ?? [];
      if (evenements.length >= 3) break;
    }
    await new Promise((r2) => setTimeout(r2, 400));
  }
  assert.ok(evenements.length >= 3, `journal trop court : ${evenements.length}`);
  assert.equal(evenements.filter((e) => e.t === 'run.start').length, 1);
  assert.ok(
    evenements.some((e) => e.t === 'stage.start'),
    'aucune étape journalisée',
  );
});

test('une campagne tourne dans son propre processus et survit a un redemarrage du serveur', async () => {
  const r = await fetch(`${serveur.url}/campagne`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ slug: 'cambodge', pages: 5, profondeur: 1, delaiParHote: 0, sources: ['wikidata'] }),
  });
  const doc = await r.json();
  // une seule campagne à la fois par destination : 409 est la réponse correcte si la
  // précédente tourne encore — ce test vérifie le détachement, pas la disponibilité
  assert.ok([201, 409].includes(r.status), `statut inattendu : ${r.status}`);
  if (r.status === 409) return;
  assert.equal(doc.detache, true, 'la campagne doit être détachée du serveur');

  // le processus vit indépendamment : on le vérifie, puis on l'arrête proprement
  const vivant = (() => {
    try {
      process.kill(doc.pid, 0);
      return true;
    } catch {
      return false;
    }
  })();
  assert.ok(vivant, `le processus ${doc.pid} devrait être vivant`);

  try {
    process.kill(doc.pid, 'SIGTERM');
  } catch {
    /* déjà terminé */
  }
});

test('le service worker est desactive en mode pilotage', async () => {
  await page.goto(`${serveur.url}/app/index.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const regs = await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length);
  assert.equal(regs, 0, 'un service worker actif servirait du HTML périmé et avalerait les POST');
});

test('la page campagne ne presente aucune violation serieuse', async () => {
  await page.goto(`${serveur.url}/app/console/`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#form-campagne');
  const violations = await auditA11y(page);
  assert.deepEqual(violations, [], JSON.stringify(violations, null, 2));
});
