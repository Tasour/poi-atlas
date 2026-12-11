import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fusionnerCatalogue } from '../../tools/build.mjs';

const D = (slug, count = 10) => ({ slug, nom: slug, count, tiers: { A: 1, B: 1, C: 8 } });

test('le premier projet cree le catalogue', () => {
  const c = fusionnerCatalogue(null, D('cambodge'));
  assert.deepEqual(c.map((x) => x.slug), ['cambodge']);
});

test('un second projet s ajoute sans effacer le premier', () => {
  const c = fusionnerCatalogue({ destinations: [D('cambodge')] }, D('thailande'));
  assert.deepEqual(c.map((x) => x.slug), ['cambodge', 'thailande']);
});

test('reconstruire un projet met a jour son entree, sans doublon', () => {
  const avant = { destinations: [D('cambodge', 10), D('thailande', 20)] };
  const c = fusionnerCatalogue(avant, D('cambodge', 830));
  assert.equal(c.length, 2);
  assert.equal(c.find((x) => x.slug === 'cambodge').count, 830);
  assert.equal(c.find((x) => x.slug === 'thailande').count, 20);
});

test('le catalogue est trie, donc le build reste deterministe', () => {
  const c = fusionnerCatalogue({ destinations: [D('zambie'), D('cambodge')] }, D('thailande'));
  assert.deepEqual(c.map((x) => x.slug), ['cambodge', 'thailande', 'zambie']);
});

test('un catalogue illisible ne fait pas echouer le build', () => {
  const c = fusionnerCatalogue({ destinations: 'nope' }, D('cambodge'));
  assert.deepEqual(c.map((x) => x.slug), ['cambodge']);
});
