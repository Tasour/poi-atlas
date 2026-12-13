import test from 'node:test';
import assert from 'node:assert/strict';
import { entreesKmzGlobal, kmlLignes } from '../../build/kmz-global.mjs';
import { zip } from '../../build/zip.mjs';

const POIS = [
  { id: 'a', nom: 'Angkor & Vat', tier: 'A', cat: 'temple', coord: [103.8, 13.4], score: 9 },
  { id: 'b', nom: 'B proche', tier: 'B', cat: 'musee', coord: [103.81, 13.41], score: 5 },
  { id: 'c', nom: 'C lointain', tier: 'C', cat: 'pause', coord: [104.5, 12], score: 2 },
];

const SOURCES = {
  destinations: [
    {
      slug: 'test',
      nom: 'Test & Co',
      pois: POIS,
      itineraire: {
        itineraire: {
          etapes: [{ ...POIS[0], jour: 1, trajet_km: 3, trajet_h: 0.5, usd: 0 }],
          jours: [{ jour: 1, nuit: 'Siem Reap' }],
        },
      },
      trace: {
        features: [
          {
            type: 'Feature',
            properties: { mode: 'route', de: 'A', vers: 'B' },
            geometry: { type: 'LineString', coordinates: [[103.8, 13.4], [103.81, 13.41]] },
          },
        ],
      },
    },
  ],
  voyages: [
    {
      slug: 'test-voyage',
      nom: 'Test → Ailleurs',
      pois: [POIS[0]],
      plan: {
        jours: [{ date: '2027-01-03', libelle: 'dim. 3 janv.', etapes: [{ id: 'a' }] }],
        waypoints: [{ nom: 'Départ', coord: [103, 13], mode: 'depart', rang: 1 }],
      },
      traces: {},
    },
  ],
};

test('l export global produit une collection par carte, par tier et par itineraires', () => {
  const entrees = entreesKmzGlobal(SOURCES);
  const noms = entrees.map((e) => e.nom);
  for (const attendu of [
    'D01-test-carte-01-Immanquables.kml',
    'D01-test-carte-02-A-voir.kml',
    'D01-test-carte-03-Si-sur-place.kml',
    'D01-test-itineraire-01-jour-1.kml',
    'D01-test-itineraire-traces.kml',
    'V01-test-voyage-carte-01-Immanquables.kml',
    'V01-test-voyage-etapes-imposees.kml',
  ]) {
    assert.ok(noms.includes(attendu), `collection absente : ${attendu}`);
  }
  assert.deepEqual(noms, [...noms].sort((a, b) => a.localeCompare(b)), 'noms non triés');
});

test('une apostrophe ou un & ne casse pas le KML', () => {
  const entrees = entreesKmzGlobal(SOURCES);
  const texte = new TextDecoder().decode(entrees[0].data);
  assert.match(texte, /Angkor &amp; Vat/);
  assert.match(texte, /Test &amp; Co · Immanquables/);
  assert.ok(!texte.includes('Angkor & Vat'), '& non échappé');
});

test('une ligne est produite par tracé, sans point fantôme', () => {
  const data = kmlLignes({ nom: 'Tracé', features: SOURCES.destinations[0].trace.features });
  const texte = new TextDecoder().decode(data);
  assert.equal((texte.match(/<LineString>/g) ?? []).length, 1);
  assert.equal((texte.match(/<Point>/g) ?? []).length, 0);
  assert.match(texte, /103\.8,13\.4,0/);
});

test('les étapes d un voyage retrouvent leur coordonnée et les villes sont exportées', () => {
  const entrees = entreesKmzGlobal(SOURCES);
  const points = entrees.reduce((n, e) => {
    const txt = new TextDecoder().decode(e.data);
    return n + (txt.match(/<Point>/g) ?? []).length;
  }, 0);
  // 3 POI de la carte, 1 étape d'itinéraire, 1 POI du voyage, 1 étape de plan, 1 ville
  assert.equal(points, 7);
});

test('deux constructions donnent la même archive octet pour octet', () => {
  const a = zip(entreesKmzGlobal(SOURCES), { epoch: 0 });
  const b = zip(entreesKmzGlobal(SOURCES), { epoch: 0 });
  assert.deepEqual(a, b);
});
