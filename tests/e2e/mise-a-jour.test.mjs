import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Le test qui manquait : le service worker doit servir une donnée **à jour** après un
 * redéploiement. Sans lui, un téléphone affichait 15 lieux pour 1 020 publiés.
 *
 * Le serveur est ici le serveur **statique** (scripts/serve.mjs), pas le poste de pilotage :
 * ce dernier pose un drapeau qui désactive le service worker, et le test ne prouverait rien.
 */
const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

let serveur;
let navigateur;
let contexte;
let page;
let base;
let lite;
let manifeste;
const sw = join(RACINE, 'sw.js');
let swSauve = null;

before(async () => {
  const { servir } = await import('../../scripts/serve.mjs');
  serveur = await servir({ port: 0 });
  base = serveur.url ?? `http://127.0.0.1:${serveur.port}`;
  navigateur = await chromium.launch();
  contexte = await navigateur.newContext({ viewport: { width: 390, height: 844 } });
  page = await contexte.newPage();

  lite = join(RACINE, 'data', 'cambodge', 'poi-lite.json');
  manifeste = join(RACINE, 'sw-manifest.json');
});

after(async () => {
  await navigateur?.close();
  await serveur?.fermer?.();
});

const attendreSw = () =>
  page.waitForFunction(
    async () => Boolean(navigator.serviceWorker.controller),
    null,
    { timeout: 30000 },
  );

test('sw.js porte la version du manifeste : un deploiement produit un fichier different', () => {
  const source = readFileSync(join(RACINE, 'sw.js'), 'utf8');
  const version = source.match(/const VERSION = '([^']*)'/)?.[1];
  const empreinte = JSON.parse(readFileSync(manifeste, 'utf8')).empreinte;
  assert.ok(version && version !== 'dev', `VERSION non injectée : ${version}`);
  assert.equal(version, empreinte, 'le service worker doit porter l’empreinte du manifeste');
});

test('une donnee modifiee apres coup est servie a la visite suivante', async () => {
  await page.goto(`${base}/app/carte.html?d=cambodge&fond=schema`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(window.__carte), null, { timeout: 30000 });
  await attendreSw();

  const original = readFileSync(lite, 'utf8');
  try {
    // on simule un redéploiement : la donnée change sous les pieds du service worker
    const doc = JSON.parse(original);
    doc.pois = doc.pois.slice(0, 3);
    writeFileSync(lite, JSON.stringify(doc));

    // force la vérification de mise à jour : le navigateur la différait (throttle de 24 h),
    // donc `activate` ne tournait pas et l'ancien cache restait
    await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) await reg.update();
    });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.__carte), null, { timeout: 30000 });

    // stale-while-revalidate : la première visite peut servir l'ancien, la suivante doit
    // avoir le nouveau. On laisse le temps au rafraîchissement d'aboutir.
    await page.waitForFunction(() => window.__carte.pois.length === 3, null, { timeout: 20000 });
  } finally {
    writeFileSync(lite, original);
  }
});

test('le cache n est pas fige : la donnee restauree revient', async () => {
  await page.goto(`${base}/app/carte.html?d=cambodge&fond=schema`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(window.__carte), null, { timeout: 30000 });
  await page.waitForFunction(() => window.__carte.pois.length > 3, null, { timeout: 20000 });
});

test('un deploiement remplace le cache installe et purge l ancien', async () => {
  const avant = JSON.parse(readFileSync(manifeste, 'utf8'));

  await page.goto(`${base}/app/carte.html?d=cambodge&fond=schema`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(window.__carte), null, { timeout: 30000 });
  await attendreSw();
  const cachesAvant = await page.evaluate(() => caches.keys());

  try {
    // un déploiement = nouvelle empreinte de manifeste **et** nouveau `sw.js` : c'est le
    // build qui fait les deux, et c'est le changement de `sw.js` qui déclenche `activate`,
    // donc la purge. Simuler le seul manifeste testait un scénario qui n'existe pas.
    const nouvelle = `${avant.empreinte}-deploiement`;
    writeFileSync(manifeste, JSON.stringify({ ...avant, empreinte: nouvelle }));
    // c'est `VERSION` que le build réécrit : la changer est ce qui fait installer un
    // nouveau worker, donc purger l'ancien cache
    const swAvant = readFileSync(sw, 'utf8');
    swSauve = swAvant;
    writeFileSync(sw, swAvant.replace(/const VERSION = '[^']+'/, `const VERSION = '${nouvelle}'`));

    // force la vérification de mise à jour : le navigateur la différait (throttle de 24 h),
    // donc `activate` ne tournait pas et l'ancien cache restait
    await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) await reg.update();
    });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.__carte), null, { timeout: 30000 });

    // le service worker reconstruit un cache et supprime l'ancien : c'est ce qui empêche
    // un téléphone de rester bloqué sur la donnée du premier jour
    await page.waitForFunction(
      (empreinte) => caches.keys().then((noms) => noms.includes(`poi-atlas-${empreinte}`)),
      nouvelle,
      { timeout: 30000 },
    );
    // la purge se fait dans `activate`, après le remplissage : on attend qu'elle ait lieu
    // plutôt que de lire les caches à l'instant où le nouveau apparaît (course mesurée)
    await page.waitForFunction(
      (empreinte) =>
        caches.keys().then((noms) => noms.every((c) => c === `poi-atlas-${empreinte}`)),
      nouvelle,
      { timeout: 20000 },
    );
    // la purge peut suivre l'installation de quelques centaines de ms : un rechargement
    // laisse au worker le temps de terminer `activate` avant de conclure
    let cachesApres = await page.evaluate(() => caches.keys());
    if (cachesApres.some((c) => c !== `poi-atlas-${nouvelle}`)) {
      // force la vérification de mise à jour : le navigateur la différait (throttle de 24 h),
    // donc `activate` ne tournait pas et l'ancien cache restait
    await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) await reg.update();
    });
    await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(1200);
      cachesApres = await page.evaluate(() => caches.keys());
    }
    assert.ok(
      cachesApres.every((c) => c === `poi-atlas-${nouvelle}`),
      `ancien cache non purgé : ${cachesApres.join(',')} (avant : ${cachesAvant.join(',')})`,
    );
  } finally {
    writeFileSync(manifeste, JSON.stringify(avant));
    if (swSauve) writeFileSync(sw, swSauve);
  }
});
