import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  canonicaliser,
  domaineDe,
  empreinte,
  explorer,
  liensDeHtml,
  texteDeHtml,
} from '../../tools/crawler.mjs';

test('une url canonique perd fragment, traces et barre finale', () => {
  assert.equal(
    canonicaliser('https://www.Routard.com/angkor/?utm_source=x&page=2#top'),
    'https://routard.com/angkor?page=2',
  );
  assert.equal(canonicaliser('https://routard.com/angkor/'), 'https://routard.com/angkor');
  assert.equal(canonicaliser('https://routard.com/'), 'https://routard.com/');
});

test('les parametres sont tries, pour que deux liens equivalents se rejoignent', () => {
  assert.equal(
    canonicaliser('https://a.com/p?z=1&a=2'),
    canonicaliser('https://a.com/p?a=2&z=1'),
  );
});

test('une url non http est refusee', () => {
  for (const u of ['mailto:a@b.c', 'javascript:void(0)', 'ftp://x/y', 'pas une url']) {
    assert.equal(canonicaliser(u), null, u);
  }
});

test('une url relative est resolue contre sa base', () => {
  assert.equal(canonicaliser('../suite/', 'https://a.com/x/y/'), 'https://a.com/x/suite');
  assert.equal(canonicaliser('/racine', 'https://a.com/x/y'), 'https://a.com/racine');
});

test('le domaine enregistrable ignore www et la casse', () => {
  assert.equal(domaineDe('https://WWW.Routard.com/a'), 'routard.com');
  assert.equal(domaineDe('https://127.0.0.1:4173/a'), '127.0.0.1');
  assert.equal(domaineDe('pas une url'), null);
});

test('les liens sont extraits, canonises et dedupliques', () => {
  const html = `
    <a href="/a">a</a>
    <a href="/a#x">a encore</a>
    <a href="https://www.b.com/p/?utm_source=n">b</a>
    <a href="#ancre">interne</a>
    <a href="mailto:x@y.z">mail</a>
    <a href="javascript:void(0)">js</a>`;
  assert.deepEqual(liensDeHtml(html, 'https://a.com/page'), [
    'https://a.com/a',
    'https://b.com/p',
  ]);
});

test('le texte principal ignore navigation, scripts et pied de page', () => {
  const html = `<!doctype html><html><body>
    <nav>menu à ignorer</nav>
    <script>var x = 1;</script>
    <main><h1>Angkor Vat</h1><p>Le plus grand temple du site.</p></main>
    <footer>pied à ignorer</footer></body></html>`;
  const texte = texteDeHtml(html);
  assert.match(texte, /Angkor Vat/);
  assert.match(texte, /plus grand temple/);
  assert.ok(!texte.includes('menu'), texte);
  assert.ok(!texte.includes('pied'), texte);
  assert.ok(!texte.includes('var x'), texte);
});

test('le texte normalise les blancs et les entites', () => {
  const texte = texteDeHtml('<p>a&nbsp;&nbsp; b &amp; c &#39;d&#39; &eacute;t&eacute;</p>');
  assert.equal(texte, "a b & c 'd' été");
});

test('une empreinte identifie le meme contenu, pas deux contenus differents', () => {
  const a = 'Angkor Vat est le plus grand temple du complexe monumental d’Angkor. '.repeat(5);
  const b = a.replace(/\s+/g, ' ').toUpperCase();
  const c = 'Ta Prohm est un temple du XIIe siècle, laissé en partie à la végétation. '.repeat(5);
  assert.equal(empreinte(a), empreinte(b), 'la casse et les blancs ne changent pas l’identité');
  assert.notEqual(empreinte(a), empreinte(c));
});

test('un texte trop court n a pas d empreinte', () => {
  assert.equal(empreinte('court'), null);
  assert.equal(empreinte(''), null);
});

test('une racine deja explorée arrête la descente sans compter comme un échec', async () => {
  const client = {
    obtenir: async (url) => {
      if (url.endsWith('/racine-vue/a')) {
        throw new Error('ne doit pas être demandé');
      }
      return {
        ok: true,
        statut: 200,
        urlFinale: url,
        corps: '<html><body><p>Angkor Vat</p></main></body></html>',
        ms: 1,
      };
    },
  };
  const journal = { ecrire() {}, erreur() {}, item() {} };
  const r = await explorer({
    graines: ['https://exemple.com/racine-vue/a'],
    client,
    journal,
    bornes: { pages: 5 },
    racinesVues: new Set(['exemple.com/racine-vue']),
  });

  assert.equal(r.pages, 0, 'aucune page ne doit être lue sous une racine déjà vue');
  assert.equal(r.ecartees.deja_explore, 1);
  assert.equal(r.ecartees.echec, 0, 'ce n’est pas un échec : c’est du travail déjà fait');
});
