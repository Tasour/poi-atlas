/**
 * La revalidation conditionnelle : une page déjà vue ne se re-télécharge pas si le serveur
 * répond 304. Sans cela, une expansion re-télécharge des milliers de pages inchangées.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { creerClient } from '../../tools/http.mjs';

const lancer = async (handler) => {
  const s = createServer(handler);
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  return { s, port: s.address().port };
};

test('une reponse 304 reutilise le corps en cache sans le retelecharger', async () => {
  let appels = 0;
  let corps = 'version 1';
  const { s, port } = await lancer((req, res) => {
    appels++;
    if (req.headers['if-none-match'] === '"v1"' && corps === 'version 1') {
      res.writeHead(304, { etag: '"v1"' });
      return res.end();
    }
    res.writeHead(200, { 'content-type': 'text/html', etag: '"v1"' });
    res.end(corps);
  });
  const cache = mkdtempSync(join(tmpdir(), 'http-rev-'));
  const client = creerClient({ cacheDir: cache, delaiMs: 0, respecterRobots: false });

  const premier = await client.obtenir(`http://127.0.0.1:${port}/page`);
  assert.equal(premier.statut, 200);
  assert.equal(premier.corps, 'version 1');

  const second = await client.obtenir(`http://127.0.0.1:${port}/page`, { ignorerCache: true });
  assert.equal(second.corps, 'version 1', 'le corps en cache doit être réutilisé');
  assert.equal(appels, 2, 'deux requêtes HTTP : la seconde est une revalidation');

  corps = 'version 2';
  const troisieme = await client.obtenir(`http://127.0.0.1:${port}/page`, { ignorerCache: true });
  assert.equal(troisieme.corps, 'version 2', 'un changement doit être vu');
  await new Promise((r) => s.close(r));
});
