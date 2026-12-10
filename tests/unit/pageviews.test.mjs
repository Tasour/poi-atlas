import { test } from 'node:test';
import assert from 'node:assert/strict';
import { foule, scorePopularite } from '../../tools/pageviews.mjs';

test('le score est monotone : plus de signaux, jamais moins de score', () => {
  const base = { mentions: 3, domaines: 2, sitelinks: 10, pageviews: 1000 };
  const plus = scorePopularite({ ...base, mentions: 6 });
  assert.ok(plus > scorePopularite(base));
  const vues = scorePopularite({ ...base, pageviews: 100000 });
  assert.ok(vues > scorePopularite(base), 'les vues doivent compter');
});

test('le score reste borne et arrondi', () => {
  const s = scorePopularite({ mentions: 0, domaines: 0, sitelinks: 0, pageviews: 0 });
  assert.equal(s, 0);
  const haut = scorePopularite({ mentions: 40, domaines: 20, forums: 5, langues: 4, sitelinks: 200, pageviews: 1_000_000 });
  assert.ok(haut > 10 && haut < 20, `score hors échelle : ${haut}`);
  assert.equal(haut, Number(haut.toFixed(2)));
});

test('les valeurs negatives ou absentes ne cassent pas le score', () => {
  assert.equal(scorePopularite({}), 0);
  assert.equal(scorePopularite({ mentions: -5, sitelinks: NaN }), 0);
});

test('la frequentation suit le score et les mentions', () => {
  assert.equal(foule(8, 20), 'très fréquenté');
  assert.equal(foule(5.5, 2), 'fréquenté');
  assert.equal(foule(3.2, 0), 'modéré');
  assert.equal(foule(0.5, 0), 'confidentiel');
  // beaucoup de mentions suffisent, même avec un score moyen
  assert.equal(foule(2, 16), 'très fréquenté');
});
