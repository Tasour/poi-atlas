import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resoudreDestination } from '../../tools/destination.mjs';

/**
 * La résolution d'une destination : deux sources réseau, donc on les remplace par des
 * réponses figées. Ce qui est testé ici, c'est **le contrat** — l'ordre de la bbox, la
 * langue locale, le slug lisible, et le refus propre quand rien n'est trouvé.
 */
const reponses = {
  'wbsearchentities': { search: [{ id: 'Q833', label: 'Malaisie' }] },
  'query.wikidata.org': {
    results: { bindings: [{ type: { value: 'http://www.wikidata.org/entity/Q3624078' } }] },
  },
  'Special:EntityData': {
    entities: {
      Q833: {
        labels: { fr: { value: 'Malaisie' }, en: { value: 'Malaysia' } },
        claims: {
          P297: [{ mainsnak: { datavalue: { value: 'MY' } } }],
          P37: [{ mainsnak: { datavalue: { value: { id: 'Q9192' } } } }],
        },
        sitelinks: { frwiki: {}, enwiki: {}, mswiki: {}, dewiki: {} },
      },
    },
  },
  'nominatim': [
    {
      display_name: 'Malaysia',
      // Nominatim rend [sud, nord, ouest, est]
      boundingbox: ['0.85', '8.38', '98.73', '119.47'],
    },
  ],
};

function stubFetch() {
  const vrai = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url);
    for (const [cle, corps] of Object.entries(reponses)) {
      if (u.includes(cle)) {
        return {
          ok: true,
          status: 200,
          json: async () => corps,
        };
      }
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };
  return () => {
    globalThis.fetch = vrai;
  };
}

test('un nom de pays donne un QID, une bbox dans l ordre ouest-sud-est-nord', async () => {
  const restaurer = stubFetch();
  try {
    const d = await resoudreDestination('Malaisie', { cache: false });
    assert.equal(d.ok, true, d.raison);
    assert.equal(d.pays_qid, 'Q833');
    // [ouest, sud, est, nord] — le schéma attend cet ordre, Nominatim en rend un autre
    assert.deepEqual(d.bbox.bbox, [98.73, 0.85, 119.47, 8.38]);
    assert.equal(d.nom, 'Malaisie');
    assert.equal(d.nom_en, 'Malaysia');
  } finally {
    restaurer();
  }
});

test('la langue locale deduite est celle du pays, pas une langue par defaut', async () => {
  const restaurer = stubFetch();
  try {
    const d = await resoudreDestination('Malaisie', { cache: false });
    assert.ok(d.langues.includes('ms'), d.langues.join(','));
    assert.ok(d.langues.includes('fr') && d.langues.includes('en'));
  } finally {
    restaurer();
  }
});

test('le slug est lisible : le nom du pays, pas le code ISO', async () => {
  const restaurer = stubFetch();
  try {
    const d = await resoudreDestination('Malaisie', { cache: false });
    assert.equal(d.slug, 'malaisie');
  } finally {
    restaurer();
  }
});

test('un nom trop court ne declenche aucune requete', async () => {
  const d = await resoudreDestination('M', { cache: false });
  assert.equal(d.ok, false);
  assert.match(d.raison, /trop court/);
});

test('une resolution impossible rend une raison, elle ne jette pas', async () => {
  const vrai = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ search: [] }) });
  try {
    const d = await resoudreDestination('Atlantide', { cache: false });
    assert.equal(d.ok, false);
    assert.match(d.raison, /pays/);
  } finally {
    globalThis.fetch = vrai;
  }
});
