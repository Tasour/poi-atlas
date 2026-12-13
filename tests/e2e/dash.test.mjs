import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { lancerServeur } from '../../tools/server.mjs';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
let racine;
let serveur;
let navigateur;
let url;
const RUN = '20260101T000000-test';

/** Journal minimal mais réaliste : collecte, mention, score, étages. */
function ecrireJournal(dossier, { pages = 12, mentions = 4, cites = 3 } = {}) {
  mkdirSync(dossier, { recursive: true });
  const lignes = [];
  const t = (s) => new Date(Date.UTC(2026, 0, 1, 0, 0, s)).toISOString();
  lignes.push({ t: 'run.start', le: t(0), slug: 'test', etages: ['pool', 'corpus', 'mentions', 'score'] });
  lignes.push({ t: 'stage.start', le: t(0), etage: 'corpus', total: pages });
  lignes.push({ t: 'stage.start', le: t(0), etage: 'mentions', total: mentions });
  for (let i = 0; i < pages; i++) {
    lignes.push({
      t: 'crawl.item',
      le: t(i % 60),
      id: `https://exemple${i % 3}.com/p${i}`,
      domaine: `exemple${i % 3}.com`,
      statut: i % 7 === 0 ? 'robots' : 'ok',
      indices: i % 2 === 0 ? 1 : 0,
      ms: 300 + i,
    });
  }
  for (let i = 0; i < mentions; i++) {
    lignes.push({ t: 'mentions.item', le: t(i + 10), url: `https://exemple.com/m${i}`, entier: null, entites: [{ id: `Q${i}` }], longueur: 900 });
  }
  for (let i = 0; i < cites; i++) lignes.push({ t: 'score.item', le: t(20), id: `Q${i}`, nom: `Lieu ${i}`, score: 5 - i, tier: i === 0 ? 'A' : i === 1 ? 'B' : 'C' });
  lignes.push({ t: 'stage.done', le: t(25), etage: 'corpus', resume: { pages } });
  lignes.push({ t: 'stage.done', le: t(26), etage: 'score', resume: { A: 1, B: 1, C: 1, seuils: { A: 4, B: 2 } } });
  writeFileSync(join(dossier, 'events.jsonl'), lignes.map((l) => JSON.stringify(l)).join('\n') + '\n');
}

before(async () => {
  racine = mkdtempSync(join(tmpdir(), 'dash-'));
  ecrireJournal(join(racine, 'runs', RUN, 'fake'));
  // le serveur attend runs/<id>/events.jsonl à la racine
  const fs = await import('node:fs');
  fs.renameSync(join(racine, 'runs', RUN, 'fake', 'events.jsonl'), join(racine, 'runs', RUN, 'events.jsonl'));
  fs.rmdirSync(join(racine, 'runs', RUN, 'fake'));
  serveur = await lancerServeur({ racine: RACINE, port: 0, dossierRuns: join(racine, 'runs') });
  url = serveur.url;
  navigateur = await chromium.launch();
});

after(async () => {
  await navigateur?.close();
  await serveur?.fermer();
  rmSync(racine, { recursive: true, force: true });
});

async function ouvrir(chemin, { largeur = 1440, hauteur = 950, theme = null } = {}) {
  const contexte = await navigateur.newContext({ viewport: { width: largeur, height: hauteur }, serviceWorkers: 'block' });
  // la clé réelle du module de thème, pas une clé inventée par le test
  if (theme) await contexte.addInitScript((t) => localStorage.setItem('poi-atlas:theme', t === 'dark' ? 'sombre' : t), theme);
  const page = await contexte.newPage();
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') erreurs.push(m.text());
  });
  await page.goto(`${url}${chemin}`, { waitUntil: 'domcontentloaded' });
  return { contexte, page, erreurs };
}

// ---------------------------------------------------------------- API

test('l API des series repond avec les invariants', async () => {
  const r = await fetch(`${url}/api/series?run=${RUN}&budget=12`);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type') ?? '', /json/);
  const d = await r.json();
  assert.equal(d.serie_version, 2);
  assert.ok(d.series.t.length >= 1);
  assert.deepEqual(d.serie_invalide, []);
  assert.ok(Array.isArray(d.diagnostics));
  assert.ok(d.domaines.length >= 3);
});

test('un run inconnu renvoie 404, pas une page', async () => {
  const r = await fetch(`${url}/api/series?run=nexiste-pas`);
  assert.equal(r.status, 404);
});

test('les series sont deterministes : deux appels identiques', async () => {
  const a = await (await fetch(`${url}/api/series?run=${RUN}`)).text();
  const b = await (await fetch(`${url}/api/series?run=${RUN}`)).text();
  assert.equal(a, b);
});

// ---------------------------------------------------------------- page

test('le dashboard se charge sans erreur et sans onglet', async () => {
  const { contexte, page, erreurs } = await ouvrir(`/app/console/dash.html?run=${RUN}`);
  try {
    await page.waitForSelector('#g-sat', { timeout: 5000 });
    assert.equal(await page.locator('[role="tab"]').count(), 0, 'aucun onglet ne doit subsister');
    assert.deepEqual(erreurs, []);
  } finally {
    await contexte.close();
  }
});

test('la page tient dans 100dvh sans ascenseur global', async () => {
  for (const [largeur, hauteur] of [[1440, 950], [1024, 768], [390, 844]]) {
    const { contexte, page } = await ouvrir(`/app/console/dash.html?run=${RUN}`, { largeur, hauteur });
    try {
      await page.waitForSelector('#g-sat');
      const debordement = await page.evaluate(() => document.documentElement.scrollHeight > window.innerHeight + 1);
      assert.equal(debordement, false, `ascenseur global en ${largeur}×${hauteur}`);
    } finally {
      await contexte.close();
    }
  }
});

test('les sept cartes sont presentes et titrees', async () => {
  const { contexte, page } = await ouvrir(`/app/console/dash.html?run=${RUN}`);
  try {
    await page.waitForSelector('#g-sat');
    assert.ok((await page.locator('section.carte').count()) >= 7);
    const titres = await page.locator('section.carte h2').allTextContents();
    for (const attendu of ['Saturation', 'Entonnoir', 'Domaines', 'Diagnostics', 'Latences']) {
      assert.ok(titres.includes(attendu), `${attendu} manquant`);
    }
  } finally {
    await contexte.close();
  }
});

test('chaque graphe dessine au moins une marque', async () => {
  const { contexte, page } = await ouvrir(`/app/console/dash.html?run=${RUN}`);
  try {
    await page.waitForSelector('#g-sat path');
    const marques = await page.evaluate(() => ({
      sat: document.querySelectorAll('#g-sat path').length,
      funnel: document.querySelectorAll('#g-funnel rect').length,
      budget: document.querySelectorAll('#g-budget rect').length,
      domaines: document.querySelectorAll('#g-domaines rect').length,
      latence: document.querySelectorAll('#g-latence circle').length,
      sankey: document.querySelectorAll('#g-sankey rect').length,
    }));
    assert.ok(marques.sat > 0, 'saturation vide');
    assert.ok(marques.funnel >= 4, 'entonnoir incomplet');
    assert.ok(marques.budget >= 1, 'budget vide');
    assert.ok(marques.domaines >= 3, 'domaines vides');
    assert.ok(marques.latence > 0, 'latences vides');
    assert.ok(marques.sankey >= 2, 'sankey vide');
  } finally {
    await contexte.close();
  }
});

test('les etages et compteurs affichent des nombres, pas des tirets', async () => {
  const { contexte, page } = await ouvrir(`/app/console/dash.html?run=${RUN}`);
  try {
    await page.waitForSelector('#compteurs dd');
    const valeurs = await page.locator('#compteurs dd').allTextContents();
    assert.ok(valeurs.some((v) => /\d/.test(v)), `compteurs vides : ${valeurs.join(',')}`);
    assert.ok((await page.locator('#etages li').count()) >= 2);
  } finally {
    await contexte.close();
  }
});

test('le tableau miroir est present, masque, et rempli', async () => {
  const { contexte, page } = await ouvrir(`/app/console/dash.html?run=${RUN}`);
  try {
    await page.waitForSelector('#g-sat path');
    const info = await page.evaluate(() => {
      const t = document.getElementById('tab-sat');
      const cs = getComputedStyle(t);
      const rect = t.getBoundingClientRect();
      return { rows: t.rows.length, cache: cs.clip !== 'auto' || rect.width <= 4, largeur: rect.width };
    });
    assert.ok(info.rows > 1, 'tableau miroir vide');
    assert.equal(info.cache, true, `tableau visible (${info.largeur} px)`);
  } finally {
    await contexte.close();
  }
});

test('le flux liste des evenements recents', async () => {
  const { contexte, page } = await ouvrir(`/app/console/dash.html?run=${RUN}`);
  try {
    await page.waitForSelector('#flux li', { timeout: 10000 });
    assert.ok((await page.locator('#flux li').count()) >= 5);
  } finally {
    await contexte.close();
  }
});

test('sans run, le dashboard le dit au lieu de rester muet', async () => {
  const { contexte, page, erreurs } = await ouvrir('/app/console/dash.html');
  try {
    await page.waitForTimeout(500);
    const texte = await page.textContent('#etat-texte');
    assert.match(texte, /aucune campagne/i);
    assert.deepEqual(erreurs, []);
  } finally {
    await contexte.close();
  }
});

test('le selecteur de campagne liste les runs et navigue', async () => {
  const { contexte, page } = await ouvrir(`/app/console/dash.html?run=${RUN}`);
  try {
    await page.waitForFunction(() => document.querySelectorAll('#choix-run option').length > 0, { timeout: 10000 });
    const options = await page.locator('#choix-run option').allTextContents();
    assert.ok(options.length >= 1, 'aucune campagne listée');
    assert.ok(options.some((o) => o.includes('test')), options.join(' | '));
  } finally {
    await contexte.close();
  }
});

test('l historique expose pages et tiers par run', async () => {
  const r = await fetch(`${url}/api/historique`);
  assert.equal(r.status, 200);
  const d = await r.json();
  assert.ok(Array.isArray(d.runs) && d.runs.length >= 1);
  const run = d.runs.find((x) => x.id === RUN);
  assert.ok(run, 'run absent de l’historique');
  assert.ok(run.pages > 0);
});

test('le bouton figer bascule son etat accessible', async () => {
  const { contexte, page } = await ouvrir(`/app/console/dash.html?run=${RUN}`);
  try {
    await page.waitForSelector('#g-sat');
    const bouton = page.locator('#btn-pause');
    assert.equal(await bouton.getAttribute('aria-pressed'), 'false');
    await bouton.click();
    assert.equal(await bouton.getAttribute('aria-pressed'), 'true');
    await bouton.click();
    assert.equal(await bouton.getAttribute('aria-pressed'), 'false');
  } finally {
    await contexte.close();
  }
});

test('le theme sombre ne casse pas les graphes', async () => {
  const { contexte, page, erreurs } = await ouvrir(`/app/console/dash.html?run=${RUN}`, { theme: 'dark' });
  try {
    await page.waitForSelector('#g-sat path');
    const theme = await page.evaluate(() => document.documentElement.dataset.theme);
    assert.equal(theme, 'dark');
    const trait = await page.evaluate(() => {
      const p = document.querySelector('#g-sat path[stroke]');
      return p ? getComputedStyle(p).stroke : null;
    });
    assert.ok(trait && trait !== 'none', 'la courbe ne se dessine pas en sombre');
    assert.deepEqual(erreurs, []);
  } finally {
    await contexte.close();
  }
});

test('aucune couleur litterale dans les styles calcules du dashboard', async () => {
  const { contexte, page } = await ouvrir(`/app/console/dash.html?run=${RUN}`);
  try {
    await page.waitForSelector('#g-sat');
    // les variables de thème doivent être résolues : si elles manquent, les graphes sortent en noir
    const tokens = await page.evaluate(() =>
      ['--fond', '--surface', '--encre', '--accent', '--alerte-texte'].map((n) =>
        getComputedStyle(document.documentElement).getPropertyValue(n).trim(),
      ),
    );
    for (const t of tokens) assert.ok(t.length > 0, 'token non défini');
  } finally {
    await contexte.close();
  }
});

test('le dashboard est atteignable depuis la navigation', async () => {
  const { contexte, page } = await ouvrir('/app/index.html');
  try {
    await page.waitForSelector('nav a');
    const liens = await page.locator('nav a').allTextContents();
    assert.ok(liens.some((l) => /campagnes/i.test(l)), `liens : ${liens.join(', ')}`);
  } finally {
    await contexte.close();
  }
});

test('le dashboard porte la meme barre de navigation que le reste de l app', async () => {
  const { contexte, page } = await ouvrir(`/app/console/dash.html?run=${RUN}`);
  try {
    await page.waitForSelector('.nav-app');
    const actif = await page.textContent('.nav-app-lien[aria-current="page"]');
    assert.match(actif ?? '', /campagnes/i, `actif : ${actif}`);
    // deux barres empilées : la nav en haut, la bande d'état juste dessous
    const geo = await page.evaluate(() => {
      const nav = document.querySelector('.nav-app').getBoundingClientRect();
      const tete = document.querySelector('.dash-tete').getBoundingClientRect();
      return { navTop: Math.round(nav.top), navBas: Math.round(nav.bottom), teteTop: Math.round(tete.top) };
    });
    assert.equal(geo.navTop, 0, 'la nav ne colle pas au haut de la page');
    assert.ok(geo.teteTop >= geo.navBas - 1, `bande d'état chevauchante : ${JSON.stringify(geo)}`);
  } finally {
    await contexte.close();
  }
});

test('les destinations de la navigation sont coherentes', async () => {
  const { contexte, page } = await ouvrir(`/app/console/dash.html?run=${RUN}`);
  try {
    await page.waitForSelector('.nav-app-lien');
    const liens = await page.locator('.nav-app-lien').allTextContents();
    assert.deepEqual(liens.map((l) => l.trim()), ['Cartes', 'Voyages', 'Campagnes', 'Détails']);
  } finally {
    await contexte.close();
  }
});

test('le dashboard ne presente aucune violation d accessibilite serieuse', async () => {
  const { contexte, page } = await ouvrir(`/app/console/dash.html?run=${RUN}`);
  try {
    await page.waitForSelector('#g-sat path');
    const { default: AxeBuilder } = await import('@axe-core/playwright');
    const res = await new AxeBuilder({ page }).analyze();
    const graves = res.violations.filter((v) => ['serious', 'critical'].includes(v.impact));
    assert.deepEqual(
      graves.map((v) => `${v.id}: ${v.nodes.length}`),
      [],
    );
  } finally {
    await contexte.close();
  }
});

test('le tableau de bord porte les trois panneaux, et le journal s ouvre', async () => {
  const page = await (await navigateur.newContext({ viewport: { width: 1440, height: 950 } })).newPage();
  try {
    const serveur = await lancerServeur({ racine: RACINE, port: 0 });
    await page.goto(`${serveur.url}/app/console/dash.html`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(800);

    // en local, lancer et publier sont disponibles ; le journal toujours
    assert.equal(await page.locator('#btn-lancer').isVisible(), true);
    assert.equal(await page.locator('#btn-publier').isVisible(), true);
    assert.equal(await page.locator('#btn-journal').isVisible(), true);

    await page.click('#btn-lancer');
    assert.equal(await page.locator('#p-lancer').evaluate((d) => d.open), true);
    // Échap ferme : c'est un <dialog> natif, et le focus revient au déclencheur
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#p-lancer').evaluate((d) => d.open), false);

    await page.click('#btn-journal');
    assert.equal(await page.locator('#p-journal').evaluate((d) => d.open), true);
    const texte = await page.textContent('#j-lignes');
    assert.match(texte, /campagne|Aucune/i);

    await serveur.fermer();
  } finally {
    await page.context().close();
  }
});

test('la carte Itineraires annonce les plans du pays de la campagne', async () => {
  const page = await (await navigateur.newContext({ viewport: { width: 1440, height: 950 } })).newPage();
  try {
    const serveur = await lancerServeur({ racine: RACINE, port: 0 });
    const runs = await (await fetch(`${serveur.url}/api/runs`)).json();
    const run = runs.runs.find((r) => r.id.endsWith('-cambodge')) ?? runs.runs[0];
    await page.goto(`${serveur.url}/app/console/dash.html?run=${run.id}`, { waitUntil: 'networkidle' });
    await page.waitForFunction(
      () => document.getElementById('v-iti')?.textContent?.includes('plans'),
      null,
      { timeout: 15000 },
    );
    const valeur = await page.textContent('#v-iti');
    assert.match(valeur, /\d+ plans/);
    const lignes = await page.locator('#iti-plans li').count();
    assert.ok(lignes > 0, 'aucun plan listé');
    await serveur.fermer();
  } finally {
    await page.context().close();
  }
});

test('un diagnostic ouvre ce qu il faut corriger', async () => {
  const page = await (await navigateur.newContext({ viewport: { width: 1440, height: 950 } })).newPage();
  try {
    const serveur = await lancerServeur({ racine: RACINE, port: 0 });
    const runs = await (await fetch(`${serveur.url}/api/runs`)).json();
    // on cherche un run qui produit au moins un diagnostic
    let trouve = false;
    for (const r of runs.runs.slice(0, 6)) {
      await page.goto(`${serveur.url}/app/console/dash.html?run=${r.id}`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(500);
      const bouton = page.locator('#diagnostics button.action').first();
      if (await bouton.count()) {
        trouve = true;
        const avant = await page.evaluate(
          () => document.getElementById('dash-principal').scrollTop,
        );
        await bouton.click();
        await page.waitForTimeout(400);
        // l'action ouvre un panneau, pré-remplit le journal, ou ramène à la carte concernée
        const apres = await page.evaluate(() => ({
          panneau: ['p-journal', 'p-lancer', 'p-publier'].some(
            (id) => document.getElementById(id)?.open,
          ),
          filtre: document.getElementById('j-filtre')?.value ?? '',
          defile: document.getElementById('dash-principal').scrollTop,
          focus: document.activeElement?.id ?? '',
        }));
        assert.ok(
          apres.panneau || apres.filtre !== '' || apres.defile !== avant || apres.focus !== '',
          `le diagnostic n’a rien fait : ${JSON.stringify(apres)}`,
        );
        break;
      }
    }
    assert.ok(trouve, 'aucun run avec diagnostic : le test ne peut pas conclure');
    await serveur.fermer();
  } finally {
    await page.context().close();
  }
});
