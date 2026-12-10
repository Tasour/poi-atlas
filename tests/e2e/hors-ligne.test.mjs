import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { demarrer, auditA11y } from './aide.mjs';

let ctx;

/**
 * Contexte sans service worker : indispensable pour les tests de téléchargement,
 * sinon le worker répond depuis son cache et les routes Playwright ne voient rien.
 */
async function contexteSansServiceWorker() {
  const contexte = await ctx.navigateur.newContext({
    viewport: { width: 1280, height: 900 },
    serviceWorkers: 'block',
  });
  return { contexte, page: await contexte.newPage() };
}

before(async () => {
  // ici on autorise le service worker : c'est précisément ce qu'on teste
  ctx = await demarrer({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'allow' });
});

after(async () => {
  await ctx?.fermer();
});

/** Attend que le précache soit complet : autant de fichiers en cache que dans le manifeste. */
async function attendrePrecache(page, attendu) {
  await page.waitForFunction(
    async (n) => {
      const noms = await caches.keys();
      const nom = noms.find((x) => x.startsWith('poi-atlas-'));
      if (!nom) return false;
      const cache = await caches.open(nom);
      return (await cache.keys()).length >= n;
    },
    attendu,
    { timeout: 40000 },
  );
}

test('le service worker s installe et precache tout le contenu', async () => {
  const { page, url } = ctx;
  await page.goto(`${url}/app/index.html`, { waitUntil: 'domcontentloaded' });

  const manifeste = await (await fetch(`${url}/sw-manifest.json`)).json();
  await attendrePrecache(page, manifeste.fichiers.length);

  // au premier chargement la page n'est pas encore contrôlée : c'est l'activation
  // qui prend la main. On recharge, comme le ferait un visiteur qui revient.
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), null, { timeout: 15000 });

  const etat = await page.evaluate(async () => {
    const noms = await caches.keys();
    const nom = noms.find((x) => x.startsWith('poi-atlas-'));
    const cache = await caches.open(nom);
    const cles = (await cache.keys()).map((r) => new URL(r.url).pathname);
    return {
      nom,
      nombre: cles.length,
      aIndex: cles.some((c) => c.endsWith('/app/index.html')),
      aDonnees: cles.some((c) => c.endsWith('/data/cambodge/poi-lite.json')),
      aImage: cles.some((c) => c.endsWith('.avif')),
      controle: Boolean(navigator.serviceWorker.controller),
    };
  });

  assert.match(etat.nom, /^poi-atlas-[0-9a-f]{12}$/, `cache mal nommé : ${etat.nom}`);
  assert.ok(etat.aIndex, 'index non précaché');
  assert.ok(etat.aDonnees, 'données non précachées');
  assert.ok(etat.aImage, 'images non précachées');
  assert.ok(etat.controle, 'la page n’est pas contrôlée par le service worker');
});

test('en mode avion, le catalogue se recharge depuis le cache', async () => {
  const { page, url, contexte } = ctx;
  await page.goto(`${url}/app/index.html`, { waitUntil: 'domcontentloaded' });
  const manifeste = await (await fetch(`${url}/sw-manifest.json`)).json();
  await attendrePrecache(page, manifeste.fichiers.length);

  await contexte.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });

  await page.waitForSelector('.cellule', { timeout: 15000 });
  assert.equal(await page.textContent('.tuile-titre'), 'Cambodge');
  // le nombre vient du manifeste : une donnée publiée ne doit pas figer un test
  const destinations = await (await fetch(`${url}/data/destinations.json`)).json();
  const attendu = destinations.destinations.find((d) => d.slug === 'cambodge').count;
  assert.match(await page.textContent('.tuile-sous'), new RegExp(`${attendu} lieux`));
  await contexte.setOffline(false);
});

test('en mode avion, la carte s ouvre avec le fond schematique et ses lieux', async () => {
  const { page, url, contexte } = ctx;
  await page.goto(`${url}/app/index.html`, { waitUntil: 'domcontentloaded' });
  const manifeste = await (await fetch(`${url}/sw-manifest.json`)).json();
  await attendrePrecache(page, manifeste.fichiers.length);

  await contexte.setOffline(true);
  await page.goto(`${url}/app/carte.html?d=cambodge`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(window.__carte), null, { timeout: 20000 });

  assert.equal(await page.evaluate(() => window.__carte.fond), 'schema');

  // avec 780 points, le rendu n'est pas instantané : on attend que la source soit chargée
  // ET qu'au moins une feature soit peinte, sinon on teste un écran vide
  await page.waitForFunction(
    () => window.__carte?.carte?.isSourceLoaded('pois') === true,
    null,
    { timeout: 20000 },
  );
  const rendus = await page.evaluate(() => {
    const c = window.__carte.carte;
    return c.queryRenderedFeatures({ layers: ['points', 'grappes'] }).length;
  });
  assert.ok(rendus > 0, 'aucun marqueur hors ligne');

  // les images des fiches passent aussi hors ligne
  const image = await page.evaluate(async () => {
    const r = await fetch('../data/cambodge/img/q43473-800.avif');
    return { ok: r.ok, taille: (await r.blob()).size };
  });
  assert.ok(image.ok && image.taille > 1000, `image non servie hors ligne : ${JSON.stringify(image)}`);
  await contexte.setOffline(false);
});

test('un pack se telecharge a 4 requetes paralleles et remplit le cache', async () => {
  const { contexte, page } = await contexteSansServiceWorker();
  const url = ctx.url;

  // style et tuiles simulés : on teste le téléchargeur, pas le fournisseur
  const tuiles = Array.from({ length: 24 }, (_, i) => `8/${280 + i}/150`);
  let enCours = 0;
  let maximum = 0;
  let recues = 0;

  // une seule route, dispatch explicite : Playwright fait gagner la dernière route
  // déclarée, donc empiler deux motifs ici serait une source de bug silencieux
  const style = {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sprite: 'https://tiles.openfreemap.org/sprite',
    sources: { o: { type: 'vector', tiles: ['https://tiles.openfreemap.org/t/{z}/{x}/{y}.pbf'] } },
    layers: [{ layout: { 'text-font': ['Noto Sans Regular'] } }],
  };
  await page.route('https://tiles.openfreemap.org/**', async (route) => {
    const u = route.request().url();
    if (u.includes('/styles/liberty')) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(style) });
    }
    if (u.includes('/t/') && u.endsWith('.pbf')) {
      enCours++;
      maximum = Math.max(maximum, enCours);
      await new Promise((r) => setTimeout(r, 40));
      recues++;
      enCours--;
      return route.fulfill({ status: 200, contentType: 'application/x-protobuf', body: 'tuile' });
    }
    return route.fulfill({ status: 200, body: 'x' });
  });
  await page.route('**/offline-tiles.json', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        version: '1.0',
        slug: 'cambodge',
        style: 'https://tiles.openfreemap.org/styles/liberty',
        packs: [{ id: 'test', z_min: 8, z_max: 8, count: tuiles.length, tuiles, octets_estimes: 720000 }],
      }),
    }),
  );

  await page.goto(`${url}/app/hors-ligne.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.pack', { timeout: 20000 });
  assert.equal(await page.locator('.pack').count(), 1);

  await page.locator('.pack button', { hasText: 'Télécharger' }).first().click();
  await page.waitForFunction(
    () => document.querySelector('.pack-etat')?.dataset.etat === 'complet',
    null,
    { timeout: 40000 },
  );

  assert.equal(recues, tuiles.length, `${recues} tuiles reçues sur ${tuiles.length}`);
  assert.ok(maximum <= 4, `concurrence ${maximum} > 4`);
  assert.ok(maximum >= 2, `concurrence ${maximum} : le parallélisme ne semble pas actif`);

  const cache = await page.evaluate(async () => {
    const noms = (await caches.keys()).filter((n) => n.startsWith('tiles-'));
    const c = await caches.open(noms[0]);
    return { nom: noms[0], nombre: (await c.keys()).length };
  });
  assert.match(cache.nom, /^tiles-cambodge-/, cache.nom);
  assert.ok(cache.nombre >= tuiles.length, `${cache.nombre} entrées en cache`);

  await contexte.close();
});

test('purger vide le cache du pack', async () => {
  const { contexte, page } = await contexteSansServiceWorker();
  const url = ctx.url;
  const tuiles = ['9/1/1', '9/1/2'];
  await page.route('https://tiles.openfreemap.org/**', (route) => {
    const u = route.request().url();
    if (u.includes('/styles/liberty')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          version: 8,
          sources: { o: { tiles: ['https://tiles.openfreemap.org/t/{z}/{x}/{y}.pbf'] } },
          layers: [],
        }),
      });
    }
    return route.fulfill({ status: 200, contentType: 'application/x-protobuf', body: 'tuile' });
  });
  await page.route('**/offline-tiles.json', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        version: '1.0',
        slug: 'cambodge',
        style: 'https://tiles.openfreemap.org/styles/liberty',
        packs: [{ id: 'mini', z_min: 9, z_max: 9, count: tuiles.length, tuiles }],
      }),
    }),
  );

  await page.goto(`${url}/app/hors-ligne.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.pack');
  await page.locator('.pack button', { hasText: 'Télécharger' }).first().click();
  await page.waitForFunction(() => document.querySelector('.pack-etat')?.dataset.etat === 'complet', null, {
    timeout: 30000,
  });

  await page.locator('.pack button', { hasText: 'Purger' }).first().click();
  await page.waitForFunction(() => document.querySelector('.pack-etat')?.dataset.etat === 'absent', null, {
    timeout: 15000,
  });
  const restants = await page.evaluate(async () => {
    const noms = (await caches.keys()).filter((n) => n.startsWith('tiles-'));
    return noms.length;
  });
  assert.equal(restants, 0, 'le cache de tuiles devrait avoir disparu');
  await contexte.close();
});

test('la page hors ligne ne presente aucune violation serieuse', async () => {
  const { page, url } = ctx;
  await page.goto(`${url}/app/hors-ligne.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.pack', { timeout: 20000 });
  const violations = await auditA11y(page);
  assert.deepEqual(violations, [], JSON.stringify(violations, null, 2));
});
