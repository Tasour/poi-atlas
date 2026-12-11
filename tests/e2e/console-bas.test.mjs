import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { servir } from '../../scripts/serve.mjs';

/**
 * Les deux tuiles du bas : flux à gauche, journal à droite, sur la même ligne.
 * Empilées, on ne voyait jamais les deux ensemble — donc jamais « où ça en est ».
 */
let serveur;
let navigateur;

before(async () => {
  serveur = await servir({ port: 0 });
  navigateur = await chromium.launch();
});

after(async () => {
  await navigateur?.close();
  await serveur?.fermer();
});

async function ouvrir(viewport) {
  const contexte = await navigateur.newContext({ viewport, serviceWorkers: 'block' });
  const page = await contexte.newPage();
  await page.goto(`${serveur.url}/app/console/index.html?vue=apercu`, {
    waitUntil: 'domcontentloaded',
  });
  await page.waitForSelector('.rangee-bas');
  return { contexte, page };
}

test('flux et journal sont cote a cote sur grand ecran', async () => {
  const { contexte, page } = await ouvrir({ width: 1440, height: 900 });
  try {
    const r = await page.evaluate(() => {
      const f = document.querySelector('.flux').getBoundingClientRect();
      const j = document.querySelector('.journal').getBoundingClientRect();
      return {
        memeLigne: Math.abs(f.y - j.y) < 4,
        fluxAGauche: f.x < j.x,
        chevauche: f.x + f.width > j.x + 1,
        largeurs: [Math.round(f.width), Math.round(j.width)],
      };
    });
    assert.equal(r.memeLigne, true, 'les deux tuiles doivent être sur la même ligne');
    assert.equal(r.fluxAGauche, true);
    assert.equal(r.chevauche, false, 'les tuiles ne doivent pas se chevaucher');
    assert.ok(r.largeurs[0] > 400 && r.largeurs[1] > 400, JSON.stringify(r.largeurs));
  } finally {
    await contexte.close();
  }
});

test('sur mobile, les deux tuiles sont empilees', async () => {
  const { contexte, page } = await ouvrir({ width: 390, height: 844 });
  try {
    const r = await page.evaluate(() => {
      const f = document.querySelector('.flux').getBoundingClientRect();
      const j = document.querySelector('.journal').getBoundingClientRect();
      return { fluxAuDessus: f.y < j.y, largeurPleine: Math.round(f.width) };
    });
    assert.equal(r.fluxAuDessus, true);
    assert.ok(r.largeurPleine > 300, String(r.largeurPleine));
  } finally {
    await contexte.close();
  }
});

test('le flux porte une ligne d etat qui dit ou on en est', async () => {
  const { contexte, page } = await ouvrir({ width: 1440, height: 900 });
  try {
    const texte = await page.textContent('#flux-etat');
    assert.ok(texte.trim().length > 3, texte);
    // au minimum : un état, un nombre de pages
    assert.match(texte, /(attente|terminé|collecte|vivier|score|mentions)/i);
    assert.match(texte, /\d+ pages/);
  } finally {
    await contexte.close();
  }
});

test('une tuile dont le run tourne mene au dashboard de ce run', async () => {
  const { chromium } = await import('playwright');
  const { mkdtempSync, mkdirSync, writeFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { lancerServeur } = await import('../../tools/server.mjs');

  const dossier = mkdtempSync(join(tmpdir(), 'runs-'));
  const id = '20990101T000000-cambodge';
  mkdirSync(join(dossier, id), { recursive: true });
  writeFileSync(
    join(dossier, id, 'events.jsonl'),
    [
      { t: 'run.start', le: new Date().toISOString(), slug: 'cambodge', run: id },
      { t: 'stage.start', le: new Date().toISOString(), etage: 'corpus', total: 10, run: id },
    ]
      .map((e) => JSON.stringify(e))
      .join('\n') + '\n',
  );

  const s2 = await lancerServeur({ racine: process.cwd(), port: 0, dossierRuns: dossier });
  const nav = await chromium.launch();
  try {
    const page = await (await nav.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    await page.goto(`${s2.url}/app/index.html`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.cellule.en-cours', { timeout: 20000 });
    const href = await page.locator('.cellule.en-cours a.tuile').getAttribute('href');
    // une tuile en cours mène au **tableau de bord** du run (le pilotage), pas à la page
    // « Détails » — c'est là qu'on voit l'avancement et les graphes
    assert.match(href, new RegExp(`/app/console/(index|dash)\\.html\\?run=${id}`));
    const sous = await page.locator('.cellule.en-cours .tuile-sous').textContent();
    assert.match(sous, /campagne en cours/);
    assert.match(sous, /corpus/);
  } finally {
    await nav.close();
    await s2.fermer();
  }
});
