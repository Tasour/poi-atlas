import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { demarrer, auditA11y, mesures, sondeLcp } from './aide.mjs';

let ctx;

before(async () => {
  ctx = await demarrer();
});

after(async () => {
  await ctx?.fermer();
});

test('le catalogue affiche la destination en etat pret', async () => {
  const { page, catalogue, url } = ctx;
  await page.goto(catalogue, { waitUntil: 'networkidle' });
  // plusieurs destinations cohabitent : on vérifie la première, pas un total figé
  const manifeste0 = await (await fetch(`${url}/data/destinations.json`)).json();
  assert.equal(await page.locator('.cellule .tuile-titre').count(), manifeste0.destinations.length);
  assert.equal(await page.locator('.tuile-titre').first().textContent(), 'Cambodge');
  // le nombre vient du manifeste : une donnée publiée ne doit pas figer un test
  const manifeste = await (await fetch(`${url}/data/destinations.json`)).json();
  const attendu = manifeste.destinations.find((d) => d.slug === 'cambodge').count;
  assert.match(await page.locator('.tuile-sous').first().textContent(), new RegExp(`${attendu} lieux`));
  assert.match(await page.textContent('#etat'), new RegExp(`${manifeste.destinations.length} destination`));
  assert.equal(await page.getAttribute('#grille', 'aria-busy'), 'false');
});

test('les squelettes disparaissent apres le rendu', async () => {
  const { page, catalogue, url } = ctx;
  await page.goto(catalogue, { waitUntil: 'networkidle' });
  await page.waitForSelector('.cellule');
  await page.waitForFunction(() => document.querySelectorAll('.squelette').length === 0);
  assert.equal(await page.locator('.squelette').count(), 0);
});

test('l etat de chargement montre des squelettes, pas un spinner', async () => {
  const { page, catalogue } = ctx;
  let liberer;
  const verrou = new Promise((r) => (liberer = r));
  await page.route('**/destinations.json', async (route) => {
    await verrou;
    await route.continue();
  });
  await page.goto(catalogue, { waitUntil: 'domcontentloaded' });
  assert.equal(await page.locator('.squelette').count(), 3);
  assert.equal(await page.getAttribute('#grille', 'aria-busy'), 'true');
  assert.match(await page.textContent('#etat'), /Chargement/);
  liberer();
  await page.waitForSelector('.cellule');
  assert.equal(await page.locator('.squelette').count(), 0);
  await page.unroute('**/destinations.json');
});

test('l etat d erreur propose une reprise', async () => {
  const { page, catalogue } = ctx;
  await page.route('**/destinations.json', (route) => route.fulfill({ status: 500, body: 'boom' }));
  await page.goto(catalogue, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#etat[data-type="erreur"]');
  const texte = await page.textContent('#etat');
  assert.match(texte, /n'a pas pu être chargé/);
  assert.match(texte, /500|réponse/);
  const bouton = page.locator('#etat button');
  assert.equal(await bouton.count(), 1, 'aucune action de reprise');
  assert.equal(await bouton.textContent(), 'Réessayer');
  assert.equal(await page.locator('.squelette').count(), 0);
  await page.unroute('**/destinations.json');
});

test('l etat vide est explicite', async () => {
  const { page, catalogue } = ctx;
  await page.route('**/destinations.json', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '{"version":"1.0","destinations":[]}' }),
  );
  await page.goto(catalogue, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#etat[data-type="vide"]');
  assert.match(await page.textContent('#etat'), /Aucune destination/);
  assert.equal(await page.locator('.cellule').count(), 0);
  await page.unroute('**/destinations.json');
});

test('hors ligne sans cache, le message le dit', async () => {
  // page dédiée : un init script reste attaché à sa page pour toutes ses navigations
  const page = await ctx.contexte.newPage();
  try {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'onLine', { get: () => false, configurable: true });
    });
    await page.route('**/destinations.json', (route) => route.abort('internetdisconnected'));
    await page.goto(ctx.catalogue, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#etat[data-type="erreur"]');
    assert.match(await page.textContent('#etat'), /Hors ligne/);
  } finally {
    await page.close();
  }
});

test('le badge hors ligne apparait et disparait selon le reseau', async () => {
  const { page, catalogue, contexte } = ctx;
  await page.goto(catalogue, { waitUntil: 'networkidle' });
  assert.equal(await page.locator('.badge-hors-ligne').count(), 0);

  // vraie coupure réseau : navigator.onLine passe à false, puis on notifie.
  // La restauration est dans un `finally` : une assertion qui échoue laissait le contexte
  // hors ligne, et les huit tests suivants tombaient en cascade (mesuré).
  try {
    await contexte.setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));
    await page.waitForSelector('.badge-hors-ligne');
    // la date de version change à chaque build : on vérifie la forme, pas un jour figé
    assert.match(
      await page.textContent('.badge-hors-ligne'),
      /hors ligne · version du \d{1,2} \S+ \d{4}/,
    );
  } finally {
    await contexte.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
  }
  await page.waitForFunction(() => !document.querySelector('.badge-hors-ligne'));
});

test('la tuile porte les trois tiers en chiffres, pas seulement en couleur', async () => {
  const { page, catalogue, url } = ctx;
  await page.goto(catalogue, { waitUntil: 'networkidle' });
  // on se limite à la tuile du Cambodge : la Thaïlande a ses propres pastilles
  const points = page.locator('.cellule:first-child .point');
  assert.equal(await points.count(), 3);
  const textes = (await points.allTextContents()).map((t) => t.trim());
  const manifeste = await (await fetch(`${url}/data/destinations.json`)).json();
  const tiers = manifeste.destinations.find((d) => d.slug === 'cambodge').tiers;
  assert.deepEqual(
    textes.map((t) => t.split(' ')[0]),
    [String(tiers.A), String(tiers.B), String(tiers.C)],
  );
  // le sens est porté par du texte, pas par la seule couleur
  assert.match(textes.join(' '), /immanquables/);
  assert.match(textes.join(' '), /à voir/);
  assert.match(textes.join(' '), /si sur place/);
});

test('aucune requete hors du serveur local', async () => {
  const { page, catalogue, url } = ctx;
  ctx.requetes.length = 0;
  await page.goto(catalogue, { waitUntil: 'networkidle' });
  const externes = ctx.requetes.filter((u) => !u.startsWith(url) && !u.startsWith('data:'));
  assert.deepEqual(externes, [], `requêtes externes : ${externes.join(', ')}`);
});

test('aucune erreur console', async () => {
  const { page, catalogue, erreurs } = ctx;
  erreurs.length = 0;
  await page.goto(catalogue, { waitUntil: 'networkidle' });
  assert.deepEqual(erreurs, []);
});

test('les cibles tactiles font au moins 44 px', async () => {
  const { page, catalogue, url } = ctx;
  await page.goto(catalogue, { waitUntil: 'networkidle' });
  // le bouton QR a été retiré : on mesure les cibles qui restent
  for (const sel of ['a.tuile', '.nav-app-marque']) {
    const box = await page.locator(sel).first().boundingBox();
    assert.ok(box.height >= 44, `${sel} : ${box.height} px de haut`);
  }
});

test('aucune violation d accessibilite serieuse', async () => {
  const { page, catalogue, url } = ctx;
  await page.goto(catalogue, { waitUntil: 'networkidle' });
  const violations = await auditA11y(page);
  assert.deepEqual(violations, [], JSON.stringify(violations, null, 2));
});

test('la fiche respecte les budgets de chargement sur profil bride', async () => {
  const { page, catalogue } = ctx;
  await page.addInitScript(sondeLcp);
  const cdp = await ctx.contexte.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 150,
    downloadThroughput: (1.6 * 1024 * 1024) / 8,
    uploadThroughput: (750 * 1024) / 8,
  });
  await page.goto(catalogue, { waitUntil: 'networkidle' });
  const m = await mesures(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  assert.ok(m.lcp > 0, 'LCP non mesuré');
  assert.ok(m.lcp < 2500, `LCP ${m.lcp} ms > 2500 ms`);
  assert.ok(m.transfert < 400 * 1024, `transfert ${Math.round(m.transfert / 1024)} Ko > 400 Ko`);
});

test('⌘K ouvre la recherche globale et filtre les destinations', async () => {
  const { page, catalogue } = ctx;
  await page.goto(catalogue, { waitUntil: 'networkidle' });
  await page.keyboard.press('Control+k');
  await page.waitForSelector('.dialogue-recherche[open]');

  await page.fill('#recherche-globale', 'tha');
  await page.waitForFunction(() => document.querySelectorAll('.resultat').length > 0);
  const titres = await page.locator('.resultat-titre').allTextContents();
  assert.ok(
    titres.some((t) => /tha/i.test(t)),
    `aucun résultat pertinent : ${titres.join(',')}`,
  );

  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => document.querySelector('.dialogue-recherche').open), false);
});
