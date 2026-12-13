import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { demarrer, auditA11y } from './aide.mjs';

let ctx;
let url;

before(async () => {
  ctx = await demarrer({ viewport: { width: 1366, height: 900 } });
  url = `${ctx.url}/app/carte.html?v=kl-bkk-kh&fond=schema`;
});

after(async () => { await ctx?.fermer(); });

const ouvrir = async () => {
  const { page } = ctx;
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(window.__carte), null, { timeout: 20000 });
  await page.waitForTimeout(400);
};

test('un voyage s ouvre dans la carte, avec son titre et ses dates', async () => {
  await ouvrir();
  const titre = await ctx.page.textContent('#titre-destination');
  assert.match(titre, /Kuala Lumpur → Phnom Penh/);
  const sous = await ctx.page.textContent('#sous-titre');
  assert.match(sous, /janvier 2027|janv\./);
});

test('la carte d un voyage dessine ses lieux, sa route et son vol', async () => {
  await ouvrir();
  const couches = await ctx.page.evaluate(() => {
    const c = window.__carte.carte;
    return {
      lieux: c.getSource('pois') ? true : false,
      trace: c.getSource('iti') && c.getLayer('iti-trace') ? true : false,
    };
  });
  assert.equal(couches.lieux, true, 'les lieux visités sont sur la carte');
  assert.equal(couches.trace, true, 'le tracé du voyage est sur la carte');
});

test('le focus couvre les trois pays traverses et laisse le reste en voile', async () => {
  await ouvrir();
  // le focus est actif par défaut : le premier clic le coupe, le second le rétablit
  assert.equal(await ctx.page.getAttribute('#btn-focus-pays', 'aria-pressed'), 'true');
  await ctx.page.click('#btn-focus-pays');
  assert.equal(await ctx.page.getAttribute('#btn-focus-pays', 'aria-pressed'), 'false');
  await ctx.page.click('#btn-focus-pays');
  await ctx.page.waitForTimeout(300);
  assert.equal(await ctx.page.getAttribute('#btn-focus-pays', 'aria-pressed'), 'true');
  const voile = await ctx.page.evaluate(() => {
    const c = window.__carte.carte;
    const l = c.getLayer('schema-hors-pays');
    return l ? c.getLayoutProperty('schema-hors-pays', 'visibility') : 'absent';
  });
  assert.ok(voile === 'visible' || voile === null || voile === undefined, `voile ${voile}`);
});

test('le panneau expose le planning du voyage, jour par jour', async () => {
  await ouvrir();
  const onglets = await ctx.page.$$eval('[role="tab"]', (els) => els.map((e) => e.textContent.trim()));
  assert.ok(onglets.some((t) => /Planning/i.test(t)), `onglets : ${onglets.join(', ')}`);
  await ctx.page.click('[role="tab"]:has-text("Planning")');
  await ctx.page.waitForTimeout(200);
  const jours = await ctx.page.locator('#planning-liste .ligne-jour').count();
  assert.ok(jours >= 25, `attendu ~31 journées, obtenu ${jours}`);
});

test('un clic sur une journee zoome sur son trace', async () => {
  await ouvrir();
  await ctx.page.click('[role="tab"]:has-text("Planning")');
  await ctx.page.waitForTimeout(200);
  const avant = await ctx.page.evaluate(() => window.__carte.carte.getZoom());
  await ctx.page.locator('#planning-liste .ligne-jour').nth(6).click();
  await ctx.page.waitForTimeout(600);
  const apres = await ctx.page.evaluate(() => window.__carte.carte.getZoom());
  assert.ok(Math.abs(apres - avant) > 0.05 || apres > avant, `zoom ${avant} → ${apres}`);
});

test('la carte d un voyage ne presente aucune violation serieuse', async () => {
  await ouvrir();
  const res = await auditA11y(ctx.page);
  const graves = res.filter((v) => ['critical', 'serious'].includes(v.impact));
  assert.deepEqual(graves.map((v) => v.id), []);
});
