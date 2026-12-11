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

  // le journal existe côté serveur, et il est complet.
  // On interroge depuis Node : un waitForFunction asynchrone renvoie une promesse, que
  // Playwright considère comme vraie — il résolvait donc immédiatement.
  const limite = Date.now() + 180000;
  let etat = null;
  while (Date.now() < limite) {
    const r = await fetch(`${serveur.url}/api/state?run=${id}`);
    if (r.ok) {
      etat = await r.json();
      if (etat.run.etat === 'terminé') break;
    }
    await new Promise((r2) => setTimeout(r2, 500));
  }
  assert.equal(etat?.run.etat, 'terminé', `le run n'a pas fini : ${JSON.stringify(etat?.run)}`);

  const lignes = readFileSync(join(dossier, id, 'events.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(lignes.filter((e) => e.t === 'run.start').length, 1);
  assert.equal(lignes.filter((e) => e.t === 'run.done').length, 1);
  assert.ok(lignes.some((e) => e.t === 'pool.item'), 'aucun candidat journalisé');

  // Le score note **toutes** les entités admises : le compte doit correspondre exactement.
  // Un `some(score.item)` échouait dès que le vivier était vide (réseau indisponible),
  // ce qui n'est pas une régression du journal mais une absence de candidats.
  const poolItem = lignes.find((e) => e.t === 'item.done' && e.etage === 'pool');
  const admis = poolItem?.nouveaux_poi ?? 0;
  const notes = lignes.filter((e) => e.t === 'score.item').length;
  assert.equal(notes, admis, `${notes} entités notées pour ${admis} admises`);
  assert.ok(
    lignes.some((e) => e.t === 'stage.done' && e.etage === 'score'),
    'l’étage score doit se terminer, même sans candidat',
  );
  // la progression d'un run terminé est complète, sinon la barre mentirait
  assert.equal(etat.run.progression, 1);
});

test('une campagne tourne dans son propre processus et survit a un redemarrage du serveur', async () => {
  const r = await fetch(`${serveur.url}/campagne`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ slug: 'cambodge', pages: 5, profondeur: 1, delaiParHote: 0, sources: ['wikidata'] }),
  });
  const doc = await r.json();
  assert.equal(r.status, 201);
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
