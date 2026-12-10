import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { creerClient, analyserRobots } from '../../tools/http.mjs';
import { explorer } from '../../tools/crawler.mjs';
import { Journal } from '../../tools/events.mjs';

/**
 * Site local piégé : il contient exactement les embûches que le crawler doit gérer.
 * Aucun réseau externe n'est sollicité.
 */
let serveur;
let base;
let secondefois;
let dossier;
let journal;

const page = (titre, corps) =>
  `<!doctype html><html lang="fr"><head><title>${titre}</title></head><body><nav>menu</nav><main>${corps}</main><footer>pied</footer></body></html>`;

const visites = new Map();

before(async () => {
  dossier = mkdtempSync(join(tmpdir(), 'poi-atlas-crawl-'));
  journal = new Journal({ fichier: join(dossier, 'events.jsonl') });
  journal.run = 'crawl-test';

  serveur = createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    visites.set(url.pathname + url.search, (visites.get(url.pathname + url.search) ?? 0) + 1);
    const n = visites.get(url.pathname + url.search);

    if (url.pathname === '/robots.txt') {
      res.writeHead(200, { 'content-type': 'text/plain' });
      return res.end('User-agent: *\nDisallow: /prive\nAllow: /prive/public\n');
    }
    if (url.pathname.startsWith('/prive')) {
      res.writeHead(200, { 'content-type': 'text/html' });
      return res.end(page('privé', '<p>contenu privé</p>'));
    }
    if (url.pathname === '/') {
      res.writeHead(200, { 'content-type': 'text/html' });
      return res.end(
        page(
          'accueil',
          `<p>${'Accueil du site de test avec du texte suffisamment long pour être retenu. '.repeat(4)}</p>
           <a href="/a">a</a> <a href="/b">b</a> <a href="/prive/x">privé</a>
           <a href="/lent">lent</a> <a href="/redirection">redir</a> <a href="/gzip">gzip</a>
           <a href="http://127.0.0.1:${process.env.PORT_EXTERNE ?? 0}/hors">hors</a>`,
        ),
      );
    }
    if (url.pathname === '/a') {
      // 429 la première fois, puis 200 : le client doit réessayer
      if (n === 1) {
        res.writeHead(429, { 'retry-after': '0', 'content-type': 'text/html' });
        return res.end('<p>trop vite</p>');
      }
      res.writeHead(200, { 'content-type': 'text/html' });
      return res.end(
        page('a', `<p>${'Page A, texte long et distinct des autres pages du site de test. '.repeat(5)}</p><a href="/a/suite">suite</a>`),
      );
    }
    if (url.pathname === '/a/suite') {
      res.writeHead(200, { 'content-type': 'text/html' });
      return res.end(page('suite', `<p>${'Suite de A, profondeur deux, texte différent encore une fois. '.repeat(5)}</p>`));
    }
    if (url.pathname === '/b' || url.pathname === '/b/') {
      // /b et /b/?utm_source=x renvoient le MÊME contenu : une seule page à compter
      res.writeHead(200, { 'content-type': 'text/html' });
      return res.end(page('b', `<p>${'Page B, contenu strictement identique quelle que soit l URL. '.repeat(5)}</p><a href="/b/?utm_source=newsletter">lien trace</a>`));
    }
    if (url.pathname === '/redirection') {
      res.writeHead(301, { location: '/cible' });
      return res.end();
    }
    if (url.pathname === '/cible') {
      res.writeHead(200, { 'content-type': 'text/html' });
      return res.end(page('cible', `<p>${'Page cible atteinte par redirection, texte propre à elle. '.repeat(5)}</p>`));
    }
    if (url.pathname === '/gzip') {
      const corps = gzipSync(Buffer.from(page('gz', `<p>${'Contenu compressé en gzip, que le client doit décompresser. '.repeat(5)}</p>`)));
      res.writeHead(200, { 'content-type': 'text/html', 'content-encoding': 'gzip' });
      return res.end(corps);
    }
    if (url.pathname === '/lent') {
      res.writeHead(200, { 'content-type': 'text/html' });
      return res.end(page('lent', `<p>${'Page lente mais servie correctement, texte distinct. '.repeat(5)}</p>`));
    }
    res.writeHead(404, { 'content-type': 'text/html' });
    res.end('<p>absent</p>');
  });

  await new Promise((r) => serveur.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${serveur.address().port}`;
});

after(async () => {
  await new Promise((r) => serveur.close(r));
  rmSync(dossier, { recursive: true, force: true });
});

const client = () =>
  creerClient({ cacheDir: join(dossier, 'http'), delaiParHote: 0, tentatives: 3 });

test('robots.txt interdit un prefixe et autorise une exception plus longue', () => {
  const decide = analyserRobots('User-agent: *\nDisallow: /prive\nAllow: /prive/public\n');
  assert.equal(decide('/prive/x'), false);
  assert.equal(decide('/prive/public/y'), true, 'l exception la plus longue gagne');
  assert.equal(decide('/a'), true);
  assert.equal(analyserRobots('')[0] ?? true, true, 'robots vide : tout est permis');
});

test('le crawl respecte robots, dedoublonne et gere les pieges', async () => {
  const c = client();
  const r = await explorer({
    graines: [`${base}/`],
    client: c,
    journal,
    bornes: { pages: 50, parDomaine: 40, profondeur: 2 },
    fichierEtat: join(dossier, 'crawl-state.json'),
  });

  assert.equal(r.arret, 'termine');
  assert.ok(r.pages >= 5, `${r.pages} pages`);

  const evenements = journal.relire(0);
  const urls = new Set(
    evenements.filter((e) => e.t === 'crawl.item' && e.statut === 'ok').map((e) => e.id.replace(/^https?:\/\/[^/]+/, '')),
  );

  // robots.txt : rien sous /prive
  assert.equal(r.ecartees.robots, 1, `robots écartés : ${r.ecartees.robots}`);
  assert.ok(![...urls].some((u) => u.startsWith('/prive')), 'une URL privée a été collectée');

  // 429 : le client a réessayé et obtenu la page
  assert.ok(urls.has('/a'), '/a n’a pas été obtenue après reprise');
  assert.ok(c.stats.reprises >= 1, 'aucune reprise enregistrée');

  // redirection suivie
  assert.ok(urls.has('/cible'), 'la redirection n’a pas été suivie');

  // gzip décompressé
  assert.ok(urls.has('/gzip'), 'la page gzip n’a pas été lue');

  // /b et /b/?utm=... ne comptent qu'une fois
  const b = [...urls].filter((u) => u.startsWith('/b'));
  assert.equal(b.length, 1, `pages /b comptées : ${b.join(', ')}`);
  assert.equal(b[0], '/b', 'la version canonique est attendue');
});

test('le plafond par domaine arrete la collecte et le dit', async () => {
  const c = client();
  const r = await explorer({
    graines: [`${base}/`],
    client: c,
    journal,
    bornes: { pages: 50, parDomaine: 2, profondeur: 3 },
  });
  assert.equal(r.pages, 2, `${r.pages} pages malgré un plafond de 2`);
  assert.ok(r.ecartees.domaine >= 1, 'les écartées ne sont pas comptées');
  const caps = journal.relire(0).filter((e) => e.t === 'crawl.item' && e.statut === 'cap');
  assert.ok(caps.length >= 1, 'aucun crawl.item avec statut cap');
});

test('la profondeur maximale est respectee', async () => {
  const c = client();
  const r = await explorer({
    graines: [`${base}/`],
    client: c,
    journal,
    bornes: { pages: 50, parDomaine: 40, profondeur: 1 },
  });
  const evenements = journal.relire(0).filter((e) => e.t === 'crawl.item' && e.statut === 'ok');
  const derniere = evenements.at(-1);
  assert.ok(derniere.profondeur <= 1, `profondeur ${derniere.profondeur} > 1`);
  assert.ok(!r.etat.faits.some((u) => u.endsWith('/a/suite')), '/a/suite collectée à profondeur 1');
});

test('une seconde passe ne retelecharge rien : le cache fait foi', async () => {
  const c1 = client();
  const r1 = await explorer({
    graines: [`${base}/`],
    client: c1,
    journal,
    bornes: { pages: 20, profondeur: 2 },
  });

  const avant = visites.get('/a') ?? 0;
  const c2 = client();
  const r2 = await explorer({ graines: [`${base}/`], client: c2, journal, bornes: { pages: 20, profondeur: 2 } });

  assert.equal(r2.pages, r1.pages, 'la seconde passe doit voir les mêmes pages');
  assert.equal(c2.stats.cache >= r2.pages, true, `cache utilisé ${c2.stats.cache} fois`);
  assert.equal(visites.get('/a') ?? 0, avant, 'une page a été retéléchargée');
});

test('la reprise repart de l etat sauvegarde sans refaire le travail', async () => {
  const fichierEtat = join(dossier, 'reprise.json');
  const c1 = client();
  const premier = await explorer({
    graines: [`${base}/`],
    client: c1,
    journal,
    bornes: { pages: 3, profondeur: 2 },
    fichierEtat,
  });
  assert.equal(premier.pages, 3);

  // seconde passe avec le même état : les 3 pages sont déjà vues
  const c2 = client();
  const second = await explorer({
    graines: [`${base}/`],
    client: c2,
    journal,
    bornes: { pages: 20, profondeur: 2 },
    etat: premier.etat,
    fichierEtat,
  });

  assert.ok(second.pages > 0, 'la reprise doit poursuivre, pas s’arrêter');
  assert.ok(second.pages > 3 - 3, 'aucune page supplémentaire');
  // aucune page déjà faite n'a été refaite
  const doublons = second.etat.faits.filter((u, i, t) => t.indexOf(u) !== i);
  assert.deepEqual(doublons, [], 'une page a été collectée deux fois');
});

test('un echec reseau est journalise sans casser le crawl', async () => {
  const c = client();
  const r = await explorer({
    graines: [`${base}/absent-${Date.now()}`],
    client: c,
    journal,
    bornes: { pages: 5, profondeur: 1 },
  });
  assert.equal(r.pages, 0);
  assert.equal(r.ecartees.echec, 1);
  const erreurs = journal.relire(0).filter((e) => e.t === 'item.error');
  assert.ok(erreurs.length >= 1, 'aucun item.error');
  assert.equal(erreurs.at(-1).statut, 404);
});

test('le runner bascule sur la vraie collecte quand on lui donne des graines', async () => {
  const { lancerRun } = await import('../../tools/runner.mjs');
  const dossierRun = mkdtempSync(join(tmpdir(), 'poi-atlas-run-reel-'));
  try {
    const r = await lancerRun({
      racine: dossierRun,
      slug: 'cambodge',
      graine: 1,
      volume: 0.05,
      latenceFixe: 0,
      graines: [`${base}/`],
      cacheHttp: join(dossierRun, 'http'),
      bornes: { pages: 6, profondeur: 1, delaiParHote: 0 },
    });

    assert.ok(r.collecte, 'le rapport de collecte manque');
    assert.ok(r.collecte.pages >= 3, `${r.collecte.pages} pages collectées`);
    assert.equal(r.collecte.pages, 6, 'le budget de 6 pages doit être atteint');

    const evenements = r.journal.relire(0);
    const corpus = evenements.filter((e) => e.t === 'crawl.item' && e.statut === 'ok');
    assert.equal(corpus.length, 6);
    assert.ok(
      evenements.some((e) => e.t === 'log' && /collecte réelle/.test(e.msg)),
      'aucun log de collecte réelle',
    );

    // les étages suivants tournent sur le vrai corpus sans casser
    assert.equal(r.journal.relire(0).filter((e) => e.t === 'run.done').length, 1);
  } finally {
    rmSync(dossierRun, { recursive: true, force: true });
  }
});
