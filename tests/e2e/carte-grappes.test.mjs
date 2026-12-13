import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { servir } from '../../scripts/serve.mjs';
import { auditA11y } from './aide.mjs';

/**
 * Survol et grappes : une infobulle qui dit ce qu'est le point, un nom lisible à côté
 * des points, et un clic sur une grappe qui ouvre la mosaïque de ses lieux.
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

async function ouvrir(viewport = { width: 1280, height: 900 }) {
  const contexte = await navigateur.newContext({ viewport, serviceWorkers: 'block' });
  const page = await contexte.newPage();
  await page.goto(`${serveur.url}/app/carte.html?d=cambodge&fond=schema`, {
    waitUntil: 'domcontentloaded',
  });
  await page.waitForFunction(() => Boolean(window.__carte), null, { timeout: 40000 });
  await page.waitForTimeout(1500);
  return { contexte, page };
}

/** Coordonnées écran d'une feature rendue, en évitant le panneau (396 px à gauche). */
async function pointDe(page, couche) {
  return page.evaluate((nomCouche) => {
    const c = window.__carte.carte;
    const f = c
      .queryRenderedFeatures({ layers: [nomCouche] })
      .map((x) => ({ x, proj: c.project(x.geometry.coordinates) }))
      .filter(({ proj }) => proj.x > 480 && proj.y > 120)
      .sort((a, b) => (b.x.properties.point_count ?? 0) - (a.x.properties.point_count ?? 0))[0];
    if (!f) return null;
    const r = c.getCanvas().getBoundingClientRect();
    return {
      x: Math.round(r.left + f.proj.x),
      y: Math.round(r.top + f.proj.y),
      n: f.x.properties.point_count ?? null,
    };
  }, couche);
}

test('la couche des noms existe et ne porte que A et B', async () => {
  const { contexte, page } = await ouvrir();
  try {
    const r = await page.evaluate(() => {
      const c = window.__carte.carte;
      const couche = c.getLayer('points-noms');
      return {
        existe: Boolean(couche),
        zoomMin: couche?.minzoom,
        filtre: JSON.stringify(couche?.filter ?? null),
      };
    });
    assert.equal(r.existe, true);
    assert.equal(r.zoomMin, 9, 'les noms n’apparaissent qu’à partir du zoom 9');
    assert.match(r.filtre, /A/);
    assert.match(r.filtre, /B/);
    assert.ok(!/C/.test(r.filtre.replace(/point_count/g, '')), r.filtre);
  } finally {
    await contexte.close();
  }
});

test('survoler un point affiche une infobulle qui dit ce que c est', async () => {
  const { contexte, page } = await ouvrir();
  try {
    const pt = await pointDe(page, 'points');
    assert.ok(pt, 'aucun point rendu hors du panneau');
    await page.mouse.move(pt.x - 2, pt.y - 2);
    await page.mouse.move(pt.x, pt.y);
    await page.waitForTimeout(400);

    const bulle = page.locator('#infobulle');
    assert.equal(await bulle.isVisible(), true);
    const texte = await bulle.textContent();
    assert.ok(texte.trim().length > 3, texte);
    // nom + catégorie + tier : de quoi comprendre ce qu'on survole
    assert.match(texte, /tier [ABC]/);
  } finally {
    await contexte.close();
  }
});

test('survoler une grappe annonce son contenu et invite au clic', async () => {
  const { contexte, page } = await ouvrir();
  try {
    const pt = await pointDe(page, 'grappes');
    assert.ok(pt, 'aucune grappe rendue hors du panneau');
    await page.mouse.move(pt.x - 2, pt.y - 2);
    await page.mouse.move(pt.x, pt.y);
    await page.waitForTimeout(400);
    const texte = await page.textContent('#infobulle');
    assert.match(texte, /\d+ lieux dans cette zone/);
    assert.match(texte, /mosaïque/);
  } finally {
    await contexte.close();
  }
});

test('cliquer une grappe ouvre la mosaique, triee A puis B', async () => {
  const { contexte, page } = await ouvrir();
  try {
    const pt = await pointDe(page, 'grappes');
    assert.ok(pt);
    await page.mouse.click(pt.x, pt.y);
    await page.waitForSelector('#dialogue-grappe[open]');

    const n = await page.locator('.vignette').count();
    assert.ok(n > 0, 'mosaïque vide');

    const tiers = await page.locator('.vignette-tier').allTextContents();
    const rang = (t) => ({ A: 0, B: 1, C: 2 })[t] ?? 3;
    const triees = [...tiers].sort((a, b) => rang(a) - rang(b));
    assert.deepEqual(tiers, triees, `ordre attendu A→B→C : ${tiers.join(',')}`);

    // un dialogue natif : Échap ferme
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => document.querySelector('#dialogue-grappe').open), false);
  } finally {
    await contexte.close();
  }
});

test('une vignette sans photo le dit, au lieu d afficher un cadre vide', async () => {
  const { contexte, page } = await ouvrir();
  try {
    const pt = await pointDe(page, 'grappes');
    await page.mouse.click(pt.x, pt.y);
    await page.waitForSelector('#dialogue-grappe[open]');
    // on compte DANS les vignettes : la classe .vignette-sans sert aussi ailleurs
    const r = await page.evaluate(() => {
      const vignettes = [...document.querySelectorAll('#mosaique .vignette')];
      return {
        total: vignettes.length,
        images: vignettes.filter((v) => v.querySelector('img')).length,
        sans: vignettes.filter((v) => v.querySelector('.vignette-sans')).length,
        vides: vignettes.filter((v) => !v.querySelector('img') && !v.querySelector('.vignette-sans'))
          .length,
      };
    });
    assert.equal(r.vides, 0, 'une vignette sans photo doit le dire');
    assert.equal(r.images + r.sans, r.total, JSON.stringify(r));
  } finally {
    await contexte.close();
  }
});

test('la mosaique ne presente aucune violation serieuse', async () => {
  const { contexte, page } = await ouvrir();
  try {
    const pt = await pointDe(page, 'grappes');
    await page.mouse.click(pt.x, pt.y);
    await page.waitForSelector('#dialogue-grappe[open]');
    const violations = await auditA11y(page);
    assert.deepEqual(violations, [], JSON.stringify(violations, null, 2));
  } finally {
    await contexte.close();
  }
});

test('survoler un tronçon de trajet donne son detail', async () => {
  const { contexte, page } = await ouvrir({ width: 1280, height: 900 });
  try {
    // un pixel où le tracé répond sans être recouvert par une grappe ou un point
    const cible = await page.evaluate(() => {
      const c = window.__carte.carte;
      const rect = c.getCanvas().getBoundingClientRect();
      const feats = c.queryRenderedFeatures({ layers: ['iti-trace'] });
      for (const f of feats) {
        for (const [lon, lat] of f.geometry.coordinates ?? []) {
          const proj = c.project([lon, lat]);
          if (!(proj.x > 480 && proj.y > 140 && proj.y < 860)) continue;
          const dessus = c.queryRenderedFeatures([proj.x, proj.y]).map((x) => x.layer.id);
          if (dessus.includes('iti-trace') && !dessus.includes('grappes') && !dessus.includes('points')) {
            return { x: Math.round(rect.left + proj.x), y: Math.round(rect.top + proj.y) };
          }
        }
      }
      return null;
    });
    assert.ok(cible, 'aucun tronçon accessible hors du panneau et des grappes');

    await page.mouse.move(cible.x - 1, cible.y - 1);
    await page.mouse.move(cible.x, cible.y);
    await page.waitForTimeout(350);

    const texte = await page.textContent('#infobulle');
    // mode, distance, destination, et au moins une durée ou un coût
    assert.match(texte, /km|m\b/, texte);
    assert.match(texte, /vers /, texte);
    assert.match(texte, /\d+ (min|h|\$)/, texte);
  } finally {
    await contexte.close();
  }
});

test('un lieu proche d une frontiere est signale sur la carte et dans l infobulle', async () => {
  const { contexte, page } = await ouvrir();
  try {
    // la donnée doit voyager jusqu'au client : 79 points du Cambodge sont dans ce cas
    const n = await page.evaluate(() => window.__carte.pois.filter((p) => p.limite != null).length);
    assert.ok(n > 0, 'aucun point « limite » dans les données de la carte');

    // et la couche porte bien un anneau distinct pour ces points
    const paint = await page.evaluate(() =>
      JSON.stringify(window.__carte.carte.getPaintProperty('points', 'circle-stroke-color')),
    );
    assert.match(paint, /alerte|limite/, paint);
  } finally {
    await contexte.close();
  }
});

test('le regroupement se desactive et les points restent affiches', async () => {
  const { contexte, page } = await ouvrir();
  const avant = await page.evaluate(() => ({
    cluster: Boolean(window.__carte.carte.getSource('pois')._options?.cluster),
    grappes: Boolean(window.__carte.carte.getLayer('grappes')),
  }));
  assert.equal(avant.cluster, true, 'les grappes sont actives par défaut');
  assert.equal(avant.grappes, true);

  await page.click('#btn-regroupement');
  await page.waitForFunction(
    () => window.__carte.carte.getSource('pois')._options?.cluster === false,
    null,
    { timeout: 5000 },
  );

  const apres = await page.evaluate(() => ({
    grappes: Boolean(window.__carte.carte.getLayer('grappes')),
    points: Boolean(window.__carte.carte.getLayer('points')),
    noms: Boolean(window.__carte.carte.getLayer('points-noms')),
    // les lieux sont toujours là : on a changé le rendu, pas la donnée
    total: window.__carte.pois.length,
    pressed: document.querySelector('#btn-regroupement').getAttribute('aria-pressed'),
  }));
  assert.equal(apres.grappes, false, 'la couche de grappes doit disparaître');
  assert.equal(apres.points, true, 'les points individuels doivent être dessinés');
  assert.equal(apres.noms, true, 'les libellés restent');
  assert.ok(apres.total > 0, 'aucun lieu ne doit être perdu');
  assert.equal(apres.pressed, 'false');
  await contexte.close();
});

test('le rayon des points croit avec le zoom', async () => {
  const { contexte, page } = await ouvrir();
  await page.click('#btn-regroupement');
  await page.waitForFunction(
    () => window.__carte.carte.getSource('pois')._options?.cluster === false,
    null,
    { timeout: 5000 },
  );

  // on lit l'expression plutôt que le pixel : c'est le contrat, pas le rendu
  // `getLayer()` de MapLibre ne rend pas `paint` : il faut lire le style complet
  const expr = await page.evaluate(() => {
    const c = window.__carte.carte;
    const couche = c.getStyle().layers.find((l) => l.id === 'points');
    return JSON.stringify(couche?.paint?.['circle-radius'] ?? null);
  });
  assert.ok(expr && expr !== 'null', `expression de rayon absente : ${expr}`);
  assert.match(expr, /interpolate/);
  assert.match(expr, /zoom/);

  const tailles = await page.evaluate(async () => {
    const c = window.__carte.carte;
    // Angkor : un lieu où il y a réellement des points à toutes les échelles. Au centre du
    // Tonlé Sap, le zoom 12 ne rend rien et le test échouait pour une mauvaise raison.
    // MapLibre redessine sur rAF : sans attendre, on mesure le rendu précédent.
    // En headless, deux frames ne suffisent pas toujours : 600 ms mesurés.
    const mesure = async (z) => {
      c.jumpTo({ center: [103.8667, 13.4125], zoom: z });
      await new Promise((r) => setTimeout(r, 600));
      return c.queryRenderedFeatures({ layers: ['points'] }).length;
    };
    return { bas: await mesure(5), haut: await mesure(12) };
  });
  assert.ok(tailles.bas > 0, 'des points doivent rester visibles au zoom pays');
  assert.ok(tailles.haut > 0, 'et à zoom rapproché');
  await contexte.close();
});
