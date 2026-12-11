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
