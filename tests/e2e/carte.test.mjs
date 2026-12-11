import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { demarrer, auditA11y } from './aide.mjs';

let ctx;
let carte;

before(async () => {
  ctx = await demarrer({ viewport: { width: 1366, height: 900 } });
  carte = `${ctx.url}/app/carte.html?d=cambodge&fond=schema`;
});

after(async () => {
  await ctx?.fermer();
});

/** Ouvre la carte et attend que le moteur ait fini de charger. */
async function ouvrir(url = carte) {
  const { page } = ctx;
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(window.__carte), null, { timeout: 20000 });
  await page.waitForTimeout(250);
}

/** Nombre de lieux après filtrage, via l'API publique exposée par la page. */
const nombreDansLaSource = () => ctx.page.evaluate(() => window.__carte.filtre().length);

/**
 * Les attendus viennent des données publiées, pas d'un souvenir de fixture :
 * le nombre de POI, leurs tiers et leurs catégories changent à chaque campagne.
 */
let attendus;
async function chargerAttendus() {
  if (attendus) return attendus;
  const lite = await (await fetch(`${ctx.url}/data/cambodge/poi-lite.json`)).json();
  const pois = lite.pois;
  attendus = {
    total: pois.length,
    tiers: pois.reduce((a, p) => ({ ...a, [p.tier]: (a[p.tier] ?? 0) + 1 }), {}),
    parCat: pois.reduce((a, p) => ({ ...a, [p.cat]: (a[p.cat] ?? 0) + 1 }), {}),
    parCatAB: pois
      .filter((p) => p.tier !== 'C')
      .reduce((a, p) => ({ ...a, [p.cat]: (a[p.cat] ?? 0) + 1 }), {}),
    // un lieu dont le nom contient « Tonlé » sert au test d'accents, s'il existe
    accent: pois.find((p) => /[éèê]/.test(p.nom))?.nom ?? null,
  };
  return attendus;
}

test('la carte affiche tous les lieux par defaut : A, B et C', async () => {
  await ouvrir();
  assert.equal(await ctx.page.textContent('#titre-destination'), 'Cambodge');
  assert.match(await ctx.page.textContent('#sous-titre'), /mis à jour le /);
  const { total } = await chargerAttendus();
  // masquer les C cachait 80 % de la donnée : le défaut les affiche tous
  // quand rien n'est filtré, le compteur écrit « N lieux », pas « N sur N »
  assert.match(await ctx.page.textContent('#compte'), new RegExp(`(${total} sur ${total}|${total}) lieux`));
  assert.equal(await ctx.page.locator('.ligne').count() > 0, true);
});

test('les marqueurs sont rendus sans aucune tuile', async () => {
  await ouvrir();
  const fond = await ctx.page.evaluate(() => window.__carte.fond);
  assert.equal(fond, 'schema', 'le fond distant ne devrait pas être utilisé en mode test');
  const rendus = await ctx.page.evaluate(
    () => window.__carte.carte.queryRenderedFeatures({ layers: ['points', 'grappes'] }).length,
  );
  assert.ok(rendus > 0, 'aucun marqueur rendu');
});

test('le filtre de tier reduit la source et met a jour le hash', async () => {
  await ouvrir();
  // défaut = A, B et C : éteindre B laisse {A, C}
  await ctx.page.click('.filtres-tiers input[value="B"]');
  await ctx.page.waitForFunction(() => {
    const t = window.__carte.etat().tiers;
    return t.size === 2 && t.has('A') && t.has('C');
  });
  // le panneau s'ouvre au clic sur la poignée : sans ça, les lignes ne sont pas rendues
  if (!(await ctx.page.evaluate(() => document.querySelector('#panneau').classList.contains('ouvert')))) {
    await ctx.page.click('#poignee');
  }

  const { tiers, total } = await chargerAttendus();
  const attendus = tiers.A + tiers.C;
  const n = await nombreDansLaSource();
  assert.equal(n, attendus, `${attendus} attendus, ${n} dans la source`);
  assert.match(await ctx.page.textContent('#compte'), new RegExp(`${attendus} sur ${total} lieux`));
  assert.equal(await ctx.page.evaluate(() => location.hash), '#t=ac');
  // la liste est plafonnée à 60 lignes pour rester fluide ; le compteur, lui, reste exact
  assert.equal(await ctx.page.locator('.ligne').count(), Math.min(60, attendus));
});

test('le hash est restaure au rechargement', async () => {
  await ctx.page.goto(`${carte}#t=ab&q=ta`, { waitUntil: 'domcontentloaded' });
  await ctx.page.waitForFunction(() => Boolean(window.__carte), null, { timeout: 20000 });
  await ctx.page.waitForFunction(() => window.__carte.pois.length > 0);

  assert.equal(await ctx.page.inputValue('#recherche'), 'ta');
  assert.equal(
    await ctx.page.isChecked('.filtres-tiers input[value="C"]'),
    false,
    'le tier C devrait être décoché',
  );
  const noms = await ctx.page.locator('.ligne-nom').allTextContents();
  assert.ok(noms.length > 0 && noms.length < 14, `filtre non appliqué : ${noms.length}`);
  assert.ok(noms.every((n) => n.toLowerCase().includes('ta')), noms.join(', '));
});

test('la recherche ignore les accents', async () => {
  const { accent } = await chargerAttendus();
  if (!accent) return; // jeu de données sans nom accentué : rien à prouver
  await ctx.page.goto(carte, { waitUntil: 'domcontentloaded' });
  await ctx.page.waitForFunction(() => Boolean(window.__carte), null, { timeout: 20000 });

  const sansAccent = accent.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  await ctx.page.fill('#recherche', sansAccent.slice(0, Math.max(4, sansAccent.length - 2)));
  await ctx.page.waitForFunction(
    (nom) => [...document.querySelectorAll('.ligne-nom')].some((n) => n.textContent === nom),
    accent,
    { timeout: 10000 },
  );
});

test('le filtre de categorie se combine au tier', async () => {
  await ctx.page.goto(carte, { waitUntil: 'domcontentloaded' });
  await ctx.page.waitForFunction(() => Boolean(window.__carte), null, { timeout: 20000 });
  await ctx.page.selectOption('#categorie', 'temple');
  await ctx.page.waitForFunction(() => window.__carte.etat().cat === 'temple');
  // le défaut affiche les trois tiers : le compte des temples les inclut tous
  const { parCat } = await chargerAttendus();
  const n = await nombreDansLaSource();
  assert.equal(n, parCat.temple ?? 0, `${n} temples, ${parCat.temple ?? 0} attendus`);
  assert.match(await ctx.page.evaluate(() => location.hash), /c=temple/);
});

test('cliquer une ligne ouvre la fiche et recentre la carte', async () => {
  await ctx.page.goto(carte, { waitUntil: 'domcontentloaded' });
  await ctx.page.waitForFunction(() => Boolean(window.__carte), null, { timeout: 20000 });
  // le panneau est ouvert sur grand écran et replié sur mobile : on l'ouvre **si besoin**
  // (le cliquer quand il est déjà ouvert le refermait, et le clic suivant expirait)
  if (!(await ctx.page.locator('#panneau.ouvert').count())) {
    await ctx.page.click('#poignee');
  }
  await ctx.page.waitForSelector('#panneau.ouvert');
  const avant = await ctx.page.evaluate(() => window.__carte.carte.getCenter().lng);
  const nomVise = await ctx.page.textContent('.ligne-nom');
  await ctx.page.locator('.ligne').first().click();
  await ctx.page.waitForSelector('.fiche-titre', { timeout: 5000 });
  assert.equal(await ctx.page.textContent('.fiche-titre'), nomVise);
  await ctx.page.waitForTimeout(1000);
  const apres = await ctx.page.evaluate(() => window.__carte.carte.getCenter().lng);
  assert.notEqual(avant.toFixed(3), apres.toFixed(3), 'la carte ne s’est pas recentrée');
});

test('le style distant injoignable bascule sur le fond schematique', async () => {
  const page = await ctx.contexte.newPage();
  try {
    await page.route('**/styles/liberty', (route) => route.abort('failed'));
    await page.goto(`${ctx.url}/app/carte.html?d=cambodge`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.__carte), null, { timeout: 20000 });
    assert.equal(await page.evaluate(() => window.__carte.fond), 'schema');
    assert.match(await page.textContent('#etat'), /Fond schématique/);
    const rendus = await page.evaluate(
      () => window.__carte.carte.queryRenderedFeatures({ layers: ['points', 'grappes'] }).length,
    );
    assert.ok(rendus > 0, 'aucun marqueur malgré le repli');
  } finally {
    await page.close();
  }
});

test('la carte ne peut pas se perdre hors de la destination', async () => {
  await ouvrir();
  // `maxBounds` a été retiré : il relevait le zoom minimal et empêchait de voir le pays
  // entier. La garde est désormais le `minZoom`, calcule depuis la bbox de la destination.
  const vue = await ctx.page.evaluate(() => {
    const c = window.__carte.carte;
    c.setZoom(c.getMinZoom());
    const b = c.getBounds();
    return { min: c.getMinZoom(), ouest: b.getWest(), est: b.getEast(), bbox: window.__carte.meta().bbox };
  });
  assert.ok(vue.min >= 3, `zoom minimal trop bas : ${vue.min}`);
  assert.ok(
    vue.ouest <= vue.bbox[0] + 1 && vue.est >= vue.bbox[2] - 1,
    `le pays n'est pas contenu : ${vue.ouest}–${vue.est} pour ${vue.bbox[0]}–${vue.bbox[2]}`,
  );
});

test('aucune erreur console sur la carte', async () => {
  ctx.erreurs.length = 0;
  await ouvrir();
  assert.deepEqual(ctx.erreurs, []);
});

test('aucune violation d accessibilite serieuse sur la carte', async () => {
  await ouvrir();
  const violations = await auditA11y(ctx.page);
  assert.deepEqual(violations, [], JSON.stringify(violations, null, 2));
});

test('les commandes de la carte font au moins 44 px', async () => {
  await ouvrir();
  const boite = await ctx.page.locator('.maplibregl-ctrl-zoom-in').boundingBox();
  assert.ok(boite.width >= 44 && boite.height >= 44, `${boite.width}x${boite.height}`);
});
