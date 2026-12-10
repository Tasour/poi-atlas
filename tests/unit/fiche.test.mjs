import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  elementsContexte,
  elementsDetails,
  elementsLiens,
  elementsPratique,
  modeleFiche,
  PRATIQUE,
  srcset,
} from '../../app/js/fiche.mjs';

const COMPLET = {
  id: 'Q43473',
  nom: 'Angkor Vat',
  nom_local: 'អង្គរវត្ត',
  cat: 'temple',
  tier: 'A',
  score: 7.4,
  coord: [103.8667, 13.4125],
  media: {
    thumb: 'img/q43473-320.avif',
    card: 'img/q43473-800.avif',
    hero: 'img/q43473-1600.avif',
    alt: 'Photographie de Angkor Vat',
    auteur: 'Bjørn Christian Tørrissen',
    licence: 'CC BY-SA 4.0',
    source: 'https://commons.wikimedia.org/wiki/File:Angkor_Wat.jpg',
  },
  resume: 'Angkor Vat est le plus grand temple du complexe monumental d’Angkor.',
  resume_src: { lang: 'fr', url: 'https://fr.wikipedia.org/wiki/Angkor_Vat', licence: 'CC BY-SA 4.0' },
  pourquoi: 'Le plus grand complexe religieux du monde.',
  verbatims: [
    { txt: 'Le lever de soleil vaut le réveil.', src: 'reddit.com/r/cambodia', date: '2025-11', lang: 'fr' },
  ],
  foule: 'très fréquenté',
  unesco: true,
  pratique: { duree: '3h', tarif: '37 USD', horaires: '05:00–18:00' },
  province: 'Siem Reap',
  proche_de: { nom: 'Siem Reap', km: 6 },
  liens: { wikipedia: 'https://fr.wikipedia.org/wiki/Angkor_Vat', commons: 'https://commons.wikimedia.org/x' },
  trace: { mentions: 214, domaines: 9, forums: 3, langues: 4, sitelinks: 92 },
  verifie: '2026-12-10',
};

const MINIMAL = { id: 'osm:node/999002', nom: 'Prasat Kravan', cat: 'temple', tier: 'C', coord: [103.9129, 13.4218] };

test('une fiche complete ordonne les blocs pour la decision', () => {
  const m = modeleFiche(COMPLET);
  assert.equal(m.mode, 'complet');
  assert.deepEqual(
    m.blocs.map((b) => b.type),
    ['entete', 'resume', 'pourquoi', 'pratique', 'verbatims', 'contexte', 'liens', 'details'],
  );
});

test('une fiche sans resume est en mode apercu, sans bloc resume', () => {
  const m = modeleFiche(MINIMAL);
  assert.equal(m.mode, 'apercu');
  const types = m.blocs.map((b) => b.type);
  assert.ok(!types.includes('resume'));
  assert.ok(!types.includes('pratique'));
  assert.ok(!types.includes('verbatims'));
  assert.ok(!types.includes('details'), 'un aperçu ne montre pas de bloc technique');
});

test('aucun bloc ne contient de valeur vide', () => {
  const parcourir = (o) => {
    if (typeof o === 'string') assert.notEqual(o.trim(), '', 'chaîne vide dans le modèle');
    else if (Array.isArray(o)) o.forEach(parcourir);
    else if (o && typeof o === 'object') Object.values(o).forEach(parcourir);
  };
  for (const poi of [COMPLET, MINIMAL]) parcourir(modeleFiche(poi));
});

test('le pratique ne garde que les champs renseignes, dans l ordre declare', () => {
  const e = elementsPratique({ pratique: { tarif: 'gratuit', duree: '1h', acces: 'à pied' } });
  assert.deepEqual(
    e.map((x) => x.cle),
    ['duree', 'tarif', 'acces'],
  );
  assert.deepEqual(e[0], { cle: 'duree', libelle: 'Durée', valeur: '1h' });
  assert.equal(PRATIQUE.length, 6);
});

test('un champ pratique vide ou blanc ne produit rien', () => {
  assert.deepEqual(elementsPratique({ pratique: { duree: '   ', tarif: '' } }), []);
  assert.deepEqual(elementsPratique({}), []);
});

test('le contexte porte la province, la ville proche, la foule et l unesco', () => {
  const e = elementsContexte(COMPLET);
  assert.deepEqual(
    e.map((x) => x.cle),
    ['province', 'proche', 'foule', 'unesco'],
  );
  assert.equal(e[1].valeur, 'Siem Reap (6 km)');
});

test('un lien absent n est pas rendu', () => {
  const l = elementsLiens({ liens: { wikipedia: 'https://fr.wikipedia.org/x', site: '' } });
  assert.deepEqual(
    l.map((x) => x.cle),
    ['wikipedia'],
  );
  assert.deepEqual(elementsLiens({}), []);
});

test('les details techniques sont complets et lisibles', () => {
  const d = elementsDetails(COMPLET);
  const parLibelle = Object.fromEntries(d.map((x) => [x.libelle, x.valeur]));
  assert.equal(parLibelle.Score, '7.4');
  assert.equal(parLibelle.Domaines, '9');
  assert.equal(parLibelle.Identifiant, 'Q43473');
  assert.equal(parLibelle['Coordonnées'], '13.4125, 103.8667');
});

test('un verbatim sans source est ecarte', () => {
  const m = modeleFiche({
    ...COMPLET,
    verbatims: [
      { txt: 'sans source', src: '' },
      { txt: 'avec source', src: 'reddit.com', date: '2025-11' },
    ],
  });
  const bloc = m.blocs.find((b) => b.type === 'verbatims');
  assert.equal(bloc.elements.length, 1);
  assert.equal(bloc.elements[0].src, 'reddit.com');
});

test('trois verbatims au maximum', () => {
  const v = { txt: 'x', src: 'reddit.com', date: '2025-11' };
  const m = modeleFiche({ ...COMPLET, verbatims: [v, v, v, v, v] });
  assert.equal(m.blocs.find((b) => b.type === 'verbatims').elements.length, 3);
});

test('une fiche sans image n a pas de bloc media, mais garde son nom', () => {
  const m = modeleFiche({ ...COMPLET, media: null });
  assert.equal(m.media, null);
  assert.equal(m.nom, 'Angkor Vat');
});

test('le srcset suit les tailles disponibles', () => {
  assert.equal(
    srcset(COMPLET.media, '../data/cambodge'),
    '../data/cambodge/img/q43473-320.avif 320w, ../data/cambodge/img/q43473-800.avif 800w, ../data/cambodge/img/q43473-1600.avif 1600w',
  );
  const partiel = srcset({ thumb: 'img/a-320.avif' }, '/d');
  assert.equal(partiel, '/d/img/a-320.avif 320w');
  assert.equal(srcset(null, '/d'), null);
});

test('le tier est traduit en libelle lisible', () => {
  assert.equal(modeleFiche({ ...COMPLET, tier: 'B' }).tierLibelle, 'À voir');
  assert.equal(modeleFiche({ ...COMPLET, tier: 'C' }).tierLibelle, 'Si sur place');
});
