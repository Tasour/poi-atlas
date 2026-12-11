import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pertinenceLot } from '../../tools/ia.mjs';

/** Le modèle est remplacé : on vérifie le **contrat**, pas l'inférence. */
function stub(corps) {
  const vrai = globalThis.fetch;
  globalThis.fetch = async (url, options = {}) => {
    if (String(url).endsWith('/api/tags')) {
      return { ok: true, json: async () => ({ models: [{ name: 'qwen3:4b' }] }) };
    }
    return { ok: true, json: async () => ({ response: typeof corps === 'function' ? corps(options) : corps }) };
  };
  return () => {
    globalThis.fetch = vrai;
  };
}

const pages = [
  { url: 'https://a.com/1', titre: 'guide 1', texte: 'x'.repeat(50) },
  { url: 'https://a.com/2', titre: 'hotel 2', texte: 'y'.repeat(50) },
  { url: 'https://a.com/3', titre: 'guide 3', texte: 'z'.repeat(50) },
];

test('un lot rend un verdict par page, indexe par URL', async () => {
  const restaurer = stub(
    JSON.stringify({
      verdicts: [
        { page: 1, pertinent: true, raison: 'temple' },
        { page: 2, pertinent: false, raison: 'hôtel' },
        { page: 3, pertinent: true, raison: 'ville' },
      ],
    }),
  );
  try {
    const r = await pertinenceLot(pages);
    assert.equal(r.size, 3);
    assert.equal(r.get('https://a.com/2').pertinent, false);
    assert.equal(r.get('https://a.com/1').raison, 'temple');
  } finally {
    restaurer();
  }
});

test('une reponse decalee est rejetee plutot que devinee', async () => {
  // un seul verdict pour trois pages : la réponse est inutilisable
  const restaurer = stub(JSON.stringify({ verdicts: [{ page: 1, pertinent: true }] }));
  try {
    assert.equal(await pertinenceLot(pages), null);
  } finally {
    restaurer();
  }
});

test('un index hors bornes est ignore sans casser le lot', async () => {
  const restaurer = stub(
    JSON.stringify({
      verdicts: [
        { page: 1, pertinent: true },
        { page: 2, pertinent: false },
        { page: 9, pertinent: true },
      ],
    }),
  );
  try {
    const r = await pertinenceLot(pages);
    assert.equal(r.size, 2);
    assert.ok(!r.has('https://a.com/9'));
  } finally {
    restaurer();
  }
});
