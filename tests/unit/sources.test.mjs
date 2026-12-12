import { test } from 'node:test';
import assert from 'node:assert/strict';
import { racineDe, registreVide, enregistrerExploration, racinesVues, rendement } from '../../tools/sources.mjs';

test('la racine est le domaine et son premier dossier', () => {
  assert.equal(
    racineDe('https://www.tourdumondiste.com/thailande/nord/chiang-mai'),
    'tourdumondiste.com/thailande',
  );
});

test('un article à la racine a pour racine le domaine seul', () => {
  // sinon chaque article d'un blog serait une « nouvelle » racine
  assert.equal(racineDe('https://exemple.com/angkor-wat'), 'exemple.com');
  assert.equal(racineDe('https://exemple.com/un-article.html'), 'exemple.com');
});

test('un dossier de premier niveau suffit à arrêter la descente', () => {
  const a = racineDe('https://exemple.com/thailande/a');
  const b = racineDe('https://exemple.com/thailande/b');
  assert.equal(a, b, 'deux pages du même dossier partagent la même racine');
});

test('une URL invalide ne produit pas de racine', () => {
  assert.equal(racineDe('pas une url'), null);
  assert.equal(racineDe(''), null);
});

test('enregistrer une exploration rend les racines visibles', () => {
  const r = registreVide();
  enregistrerExploration(r, [
    { url: 'https://a.com/thailande/x' },
    { url: 'https://a.com/thailande/y' },
    { url: 'https://b.com/cambodge/z' },
  ]);
  const vues = racinesVues(r);
  assert.equal(vues.size, 2);
  assert.ok(vues.has('a.com/thailande'));
  assert.equal(r.racines['a.com/thailande'].pages, 2);
});

test('le rendement par domaine est calculable et arrondi', () => {
  const r = registreVide();
  enregistrerExploration(r, [
    { url: 'https://a.com/x/1', lieux: 1 },
    { url: 'https://a.com/x/2', lieux: 0 },
  ]);
  assert.equal(rendement(r.domaines['a.com']), 0.5);
});

test('un registre illisible ne bloque pas : on repart d un registre vide', () => {
  const r = registreVide();
  assert.deepEqual(Object.keys(r.racines), []);
  assert.equal(rendement(undefined), 0);
});

test('les requetes posees ne sont pas reposees par la campagne suivante', async () => {
  const { requetesPour } = await import('../../tools/serp.mjs');
  const langues = ['fr', 'en', 'th'];
  const c1 = requetesPour('Thaïlande', { langues, graine: 0 });
  const c2 = requetesPour('Thaïlande', { langues, graine: c1.length, dejaPosees: c1 });
  const communes = c1.filter((r) => c2.includes(r));
  assert.equal(communes.length, 0, `requêtes rejouées : ${communes.join(', ')}`);
});

test('le registre retient les requetes et refuse les doublons', async () => {
  const { enregistrerRequetes } = await import('../../tools/sources.mjs');
  const r = registreVide();
  enregistrerRequetes(r, ['a', 'b'], { run: 'r1' });
  enregistrerRequetes(r, ['b', 'c'], { run: 'r2' });
  assert.deepEqual(r.requetes.map((x) => x.requete), ['a', 'b', 'c']);
});

test('un domaine deja vu ne bloque pas ses autres dossiers', () => {
  // mesuré : le Laos avait 157 racines connues, toutes de **domaine**, et plus aucune page
  // n'était visitée — l'expansion ne pouvait rien trouver. Une racine de dossier bloque ce
  // dossier ; une racine de domaine ne bloque que le domaine lui-même, pas ses articles.
  const domaineSeul = racineDe('https://exemple.com/');
  const article = racineDe('https://exemple.com/un-article');
  const dossier = racineDe('https://exemple.com/laos/nord/temple');

  assert.equal(domaineSeul, 'exemple.com');
  assert.equal(article, 'exemple.com'); // un article seul ne crée pas un dossier
  assert.equal(dossier, 'exemple.com/laos');
  assert.notEqual(dossier, domaineSeul, 'un dossier reste distinct du domaine');
});
