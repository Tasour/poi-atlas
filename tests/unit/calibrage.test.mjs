import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calibrer } from '../../tools/ia.mjs';

/**
 * Le calibrage choisit un parallélisme **mesuré**, pas une constante. Le test remplace
 * Ollama par une latence connue par niveau et vérifie que le meilleur débit gagne.
 */
function stubOllama(latenceMs) {
  const vrai = globalThis.fetch;
  let enCours = 0;
  let maxSimultane = 0;
  globalThis.fetch = async (url, options = {}) => {
    if (String(url).endsWith('/api/tags')) {
      return { ok: true, json: async () => ({ models: [{ name: 'qwen3:4b' }] }) };
    }
    enCours++;
    maxSimultane = Math.max(maxSimultane, enCours);
    // la latence dépend du nombre de requêtes simultanées : c'est ce que le calibrage mesure
    await new Promise((r) => setTimeout(r, latenceMs(enCours)));
    enCours--;
    return { ok: true, json: async () => ({ response: '{"ok":true}' }) };
  };
  return {
    restaurer: () => {
      globalThis.fetch = vrai;
    },
    get maxSimultane() {
      return maxSimultane;
    },
  };
}

test('le calibrage retient le niveau au meilleur debit', async () => {
  // à 4 requêtes, le débit par requête est meilleur qu'à 1 : le prefill est amorti
  const stub = stubOllama((n) => 200);
  try {
    const r = await calibrer({ cache: null, niveaux: [1, 2, 4] });
    assert.equal(r.mesure, true);
    assert.ok(r.parallele >= 2, `parallélisme retenu : ${r.parallele}`);
    assert.ok(Object.keys(r.debits).length >= 2);
    for (const v of Object.values(r.debits)) assert.ok(v > 0, String(v));
  } finally {
    stub.restaurer();
  }
});

test('le calibrage s arrete quand le debit baisse', async () => {
  // latence qui explose au-delà de 2 : le débit de 4 doit être pire que celui de 2
  const stub = stubOllama((n) => (n >= 4 ? 4000 : 100));
  try {
    const r = await calibrer({ cache: null, niveaux: [1, 2, 4] });
    assert.equal(r.parallele, 2, JSON.stringify(r.debits));
  } finally {
    stub.restaurer();
  }
});

test('sans modele disponible, le calibrage le dit et ne bloque pas', async () => {
  const vrai = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ models: [] }) });
  try {
    const r = await calibrer({ cache: null, niveaux: [1] });
    assert.equal(r.indisponible, true);
    assert.equal(r.parallele, 1);
  } finally {
    globalThis.fetch = vrai;
  }
});
