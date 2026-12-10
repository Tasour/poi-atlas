import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculerCertificat, memeLieu } from '../../scripts/certificat.mjs';

const POI = (nom, extra = {}) => ({ id: 'Q1', nom, tier: 'A', coord: [104, 12], media_src: { auteur: 'x', licence: 'CC0', source: 'https://a', commons_fichier: 'f.jpg' }, ...extra });
const master = (pois) => ({ destination: { slug: 'cambodge' }, pois });
const pool = (entites) => ({ entites });

test('deux noms du meme lieu sont reconnus, deux lieux differents non', () => {
  assert.equal(memeLieu('Angkor Vat', 'Angkor Vat'), true);
  assert.equal(memeLieu('Angkor', 'Angkor Vat'), true, 'le préfixe suffit');
  assert.equal(memeLieu('Ta Prohm', 'Banteay Kdei'), false);
  assert.equal(memeLieu('Le Bayon', 'Bayon'), true, 'l article est ignoré');
  assert.equal(memeLieu('Angkor', 'Angkor Thom'), true, 'limite connue : le préfixe rapproche deux sites');
});

test('un site UNESCO absent rend le certificat incomplet et le nomme', () => {
  const cert = calculerCertificat({
    master: master([POI('Angkor')]),
    pool: pool([]),
    listings: [],
    slug: 'cambodge',
  });
  const l = cert.lignes.find((x) => x.id === 'unesco');
  assert.equal(l.ok, false);
  assert.equal(l.valeur, '1/3');
  assert.equal(cert.complet, false);
  assert.ok(l.detail.some((d) => /Preah Vihear/.test(d)));
});

test('les trois UNESCO presents rendent la ligne verte', () => {
  const cert = calculerCertificat({
    master: master([POI('Angkor'), POI('Preah Vihear'), POI('Sambor Prei Kuk')]),
    pool: pool([]),
    listings: [],
  });
  assert.equal(cert.lignes.find((x) => x.id === 'unesco').ok, true);
});

test('une condition qui depend des sources n empeche pas le certificat d etre complet', () => {
  const cert = calculerCertificat({
    master: master([
      POI('Angkor'),
      POI('Preah Vihear'),
      POI('Sambor Prei Kuk'),
      { id: 'Q2', nom: 'Sans image A', tier: 'A', coord: [104, 12] },
      { id: 'Q3', nom: 'Sans image B', tier: 'B', coord: [104, 12] },
      { id: 'Q4', nom: 'Sans image C', tier: 'B', coord: [104, 12] },
    ]),
    pool: pool([
      { id: 'Q1', nom: 'Angkor', statut: 'admis', coord: [104, 12], sources: ['a', 'b'], sitelinks: 91 },
    ]),
    saturation: { gain: 0.5, fenetre: 500 },
    listings: [],
  });
  const images = cert.lignes.find((x) => x.id === 'images');
  assert.equal(images.ok, false, 'l image manquante doit être signalée');
  assert.equal(images.bloquant, false, 'mais elle ne bloque pas : elle dépend de Commons');
  assert.equal(cert.complet, true, 'les conditions de notre travail sont vertes');
});

test('une fiche A+B sans coordonnee bloque le certificat', () => {
  const cert = calculerCertificat({
    master: master([{ id: 'Q1', nom: 'Sans coord', tier: 'A' }]),
    pool: pool([]),
    saturation: { gain: 0.5, fenetre: 500 },
  });
  const l = cert.lignes.find((x) => x.id === 'coordonnees');
  assert.equal(l.bloquant, true);
  assert.equal(l.ok, false);
  assert.equal(cert.complet, false);
});

test('sans mesure de saturation, la ligne est rouge et le dit', () => {
  const cert = calculerCertificat({ master: master([]), pool: pool([]), saturation: null });
  const l = cert.lignes.find((x) => x.id === 'saturation');
  assert.equal(l.ok, false);
  assert.match(l.valeur, /non mesurée/);
});

test('une saturation sous 2 % est verte, au-dessus est rouge', () => {
  const vert = calculerCertificat({ master: master([]), pool: pool([]), saturation: { gain: 1.2, fenetre: 500 } });
  assert.equal(vert.lignes.find((x) => x.id === 'saturation').ok, true);
  const rouge = calculerCertificat({ master: master([]), pool: pool([]), saturation: { gain: 4.1, fenetre: 500 } });
  assert.equal(rouge.lignes.find((x) => x.id === 'saturation').ok, false);
});

test('les angles morts sont comptes, jamais tus', () => {
  const cert = calculerCertificat({
    master: master([]),
    pool: pool([
      { id: 'Q1', nom: 'A', statut: 'admis', coord: null, sources: ['osm'] },
      { id: 'Q2', nom: 'B', statut: 'admis', coord: [104, 12], sources: ['osm', 'wikidata'] },
      { id: 'Q3', nom: 'C', statut: 'exclu', coord: [104, 12], sources: ['osm'] },
    ]),
  });
  const sansCoord = cert.angles_morts.find((a) => a.id === 'sans-coordonnee');
  assert.equal(sansCoord.valeur, 1);
  const sourceUnique = cert.angles_morts.find((a) => a.id === 'source-unique');
  assert.equal(sourceUnique.valeur, 1);
  const horsCarte = cert.angles_morts.find((a) => a.id === 'hors-carte');
  assert.equal(horsCarte.valeur, 2);
});

test('une entite wikivoyage n entre pas dans la reference', () => {
  // sinon le dénominateur grossit avec nos propres ajouts et le certificat se félicite
  const cert = calculerCertificat({
    master: master([POI('Angkor Vat')]),
    pool: pool([
      { id: 'Q1', nom: 'Angkor Vat', statut: 'admis', coord: [104, 12], sources: ['wikidata'], sitelinks: 140 },
      { id: 'osm:node/9', nom: 'Angkor Vat', statut: 'admis', coord: [104, 12], sources: ['wikivoyage'] },
    ]),
    listings: [{ nom: 'Angkor Vat' }],
  });
  const l = cert.lignes.find((x) => x.id === 'wikivoyage');
  assert.equal(l.valeur.startsWith('1/1'), true, l.valeur);
});

test('les listings Wikivoyage non couverts sont listes', () => {
  const cert = calculerCertificat({
    master: master([POI('Angkor Vat')]),
    pool: pool([]),
    listings: [
      { nom: 'Angkor Vat' },
      { nom: 'Banteay Chhmar' },
      { nom: 'Prasat Bakan' },
      { nom: 'Koh Ker' },
      { nom: 'Preah Khan' },
    ],
  });
  const l = cert.lignes.find((x) => x.id === 'wikivoyage');
  // les listings absents du vivier ne comptent pas : on ne peut pas publier ce que les
  // bases ignorent. Ici le vivier est vide, donc la couverture est triviale.
  assert.equal(l.bloquant, false);
  const angles = cert.angles_morts.find((a) => a.id === 'listings-hors-vivier');
  assert.equal(angles.valeur, 5);
});
