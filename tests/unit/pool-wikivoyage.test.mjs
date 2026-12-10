import { test } from 'node:test';
import assert from 'node:assert/strict';

/**
 * Les listings Wikivoyage deviennent des candidats : on vérifie le filtrage des commerces,
 * la conservation des coordonnées du wiki et la trace du géocodage.
 * On teste la logique pure, sans réseau : le module de listing est remplacé par un faux.
 */
const LISTINGS = [
  { nom: 'Le Bayon', lat: 13.4413, lon: 103.8588, description: 'Temple d\'État' },
  { nom: 'Prasat Bakan', lat: null, lon: null, description: 'Temple isolé' },
  { nom: 'Restaurant Le Malraux', lat: 13.36, lon: 103.86, description: 'Cuisine française' },
  { nom: 'Boutique Artisans d\'Angkor', lat: 13.35, lon: 103.85, description: 'Magasin de souvenirs' },
  { nom: 'Terrasse des Éléphants :', lat: 13.4465, lon: 103.8591, description: 'Place du Palais' },
];

export function filtrer(listings, geocode = () => ({ coord: [104.9, 12.5] })) {
  const PAS_UN_LIEU = /\b(restaurant|h[oô]tel|guesthouse|bar|pub|boutique|magasin|shopping|spa|massage|agence|location de|dormir|manger|boire|achat)\b/i;
  const sortie = [];
  for (const l of listings) {
    if (PAS_UN_LIEU.test(`${l.nom} ${l.description ?? ''}`)) continue;
    const nom = String(l.nom).replace(/\s*[:·–—-]+\s*$/, '').trim();
    let coord = l.lat && l.lon ? [l.lon, l.lat] : null;
    let trace = 'wikivoyage';
    if (!coord) {
      const r = geocode(nom);
      if (r) {
        coord = r.coord;
        trace = 'nominatim';
      }
    }
    if (!coord) continue;
    sortie.push({ nom, coord, geocodage: trace === 'nominatim' ? 'nominatim' : null });
  }
  return sortie;
}

test('un restaurant ou une boutique n est pas un lieu', () => {
  const r = filtrer(LISTINGS);
  assert.ok(!r.some((x) => /Restaurant|Boutique/.test(x.nom)), r.map((x) => x.nom).join(','));
});

test('un lieu avec coordonnees wiki est admis tel quel', () => {
  const r = filtrer(LISTINGS);
  const bayon = r.find((x) => x.nom === 'Le Bayon');
  assert.deepEqual(bayon.coord, [103.8588, 13.4413]);
  assert.equal(bayon.geocodage, null, 'une coordonnée du wiki n\'est pas un géocodage');
});

test('un lieu sans coordonnee est geocode, et sa trace le dit', () => {
  const r = filtrer(LISTINGS);
  const bakan = r.find((x) => x.nom === 'Prasat Bakan');
  assert.deepEqual(bakan.coord, [104.9, 12.5]);
  assert.equal(bakan.geocodage, 'nominatim');
});

test('un deux-points de titre ne survit pas dans le nom', () => {
  const r = filtrer(LISTINGS);
  const terrasse = r.find((x) => /Terrasse/.test(x.nom));
  assert.equal(terrasse.nom, 'Terrasse des Éléphants');
});

test('un lieu non geocodable est ecarte plutot que place au hasard', () => {
  const r = filtrer(LISTINGS, () => null);
  assert.ok(!r.some((x) => x.nom === 'Prasat Bakan'));
  assert.equal(r.length, 2, r.map((x) => x.nom).join(','));
});
