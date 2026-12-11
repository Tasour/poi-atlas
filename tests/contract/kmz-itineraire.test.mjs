import { test } from 'node:test';
import assert from 'node:assert/strict';
import { entreesKmzItineraire } from '../../build/kmz-itineraire.mjs';

const ETAPES = [
  { nom: 'Angkor Vat', tier: 'A', cat: 'temple', coord: [103.8667, 13.4125], jour: 1, trajet_km: 10, trajet_h: 0.3, usd: 5, visite_min: 90, mode: 'taxi' },
  { nom: 'Bayon', tier: 'A', cat: 'temple', coord: [103.859, 13.441], jour: 1, trajet_km: 3, trajet_h: 0.1, usd: 2, visite_min: 60, mode: 'taxi' },
  { nom: 'Ta Prohm', tier: 'B', cat: 'temple', coord: [103.87, 13.435], jour: 2, trajet_km: 4, trajet_h: 0.15, usd: 2, visite_min: 90, mode: 'taxi' },
];
const ITINERAIRE = {
  etapes: ETAPES,
  jours: [
    { jour: 1, nuits: 'Siem Reap', nuit: 'Siem Reap', etapes: 2 },
    { jour: 2, nuit: 'Siem Reap', etapes: 1 },
  ],
};

const decoder = (entree) => new TextDecoder().decode(entree.data);

test('le kmz contient un kml par jour, et chaque jour a son nom', () => {
  const entrees = entreesKmzItineraire(ITINERAIRE);
  assert.equal(entrees.length, 2);
  assert.equal(entrees[0].nom, '01-jour-1.kml');
  assert.match(decoder(entrees[0]), /<name>J1 · Siem Reap<\/name>/);
  assert.match(decoder(entrees[1]), /<name>J2 · Siem Reap<\/name>/);
});

test('chaque etape apparait une fois et une seule, avec son rang', () => {
  const entrees = entreesKmzItineraire(ITINERAIRE);
  const j1 = decoder(entrees[0]);
  assert.equal((j1.match(/<Placemark>/g) ?? []).length, 2);
  assert.match(j1, /<name>1\. Angkor Vat<\/name>/);
  assert.match(j1, /<name>2\. Bayon<\/name>/);
  assert.ok(!j1.includes('Ta Prohm'), 'l’étape du jour 2 ne doit pas être dans le jour 1');
});

test('le style suit le tier, avec une couleur valide AABBGGRR', () => {
  const j1 = decoder(entreesKmzItineraire(ITINERAIRE)[0]);
  assert.match(j1, /<Style id="pm-A">/);
  assert.match(j1, /<color>FF231BE5<\/color>/);
  assert.match(j1, /placemark-red\.png/);
  assert.match(j1, /<styleUrl>#pm-A<\/styleUrl>/);
});

test('le trace d un jour est inclus quand il existe', () => {
  const trace = [
    {
      type: 'Feature',
      properties: { mode: 'taxi', jour: 1 },
      geometry: { type: 'LineString', coordinates: [[103.86, 13.41], [103.87, 13.44]] },
    },
  ];
  const j1 = decoder(entreesKmzItineraire(ITINERAIRE, trace)[0]);
  assert.match(j1, /<LineString>/);
  assert.match(j1, /103\.86,13\.41,0 103\.87,13\.44,0/);
});

test('un itineraire sans etape ne produit aucun fichier', () => {
  assert.deepEqual(entreesKmzItineraire({ etapes: [], jours: [] }), []);
});

test('les noms sont echappes, pas injectes', () => {
  const piege = {
    etapes: [
      { nom: '<script>alert(1)</script>', tier: 'A', coord: [103.86, 13.41], jour: 1 },
    ],
    jours: [{ jour: 1 }],
  };
  const doc = decoder(entreesKmzItineraire(piege)[0]);
  assert.ok(!doc.includes('<script>'), 'balise brute dans le KML');
  assert.match(doc, /&lt;script&gt;/);
});
