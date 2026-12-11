import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateWith } from '../../scripts/validate.mjs';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const lire = (rel) => {
  const p = join(RACINE, rel);
  return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null;
};

const SLUG = 'cambodge';
const lite = lire(`data/${SLUG}/poi-lite.json`);
const full = lire(`data/${SLUG}/poi-full.json`);
const destinations = lire('data/destinations.json');
const tuiles = lire(`data/${SLUG}/offline-tiles.json`);
const meta = lire(`data/${SLUG}/meta.json`);
// data/ est produit depuis src/master.json : c'est cette source qu'il faut confronter
// `src/master.json` est l'ancien chemin ; la vérité d'un projet est `projets/<slug>/master.json`
const master = existsSync(join(RACINE, 'projets/cambodge/master.json'))
  ? lire('projets/cambodge/master.json')
  : lire('src/master.json');

test('poi-lite respecte son contrat', () => {
  assert.ok(lite, 'data/cambodge/poi-lite.json absent — lancer npm run build');
  const { ok, errors } = validateWith('poi-lite.schema.json', lite);
  assert.ok(ok, JSON.stringify(errors.slice(0, 5), null, 2));
});

test('poi-full respecte son contrat', () => {
  assert.ok(full);
  const { ok, errors } = validateWith('poi-full.schema.json', full);
  assert.ok(ok, JSON.stringify(errors.slice(0, 5), null, 2));
});

test('destinations et offline-tiles respectent leurs contrats', () => {
  const a = validateWith('destinations.schema.json', destinations);
  assert.ok(a.ok, JSON.stringify(a.errors.slice(0, 5)));
  const b = validateWith('offline-tiles.schema.json', tuiles);
  assert.ok(b.ok, JSON.stringify(b.errors.slice(0, 5)));
});

test('aucun poi de la carte n est sans coordonnee', () => {
  for (const p of lite.pois) {
    assert.equal(p.coord.length, 2, `${p.id} sans coordonnée dans le lite`);
  }
});

test('toute image publiee porte son attribution', () => {
  for (const p of full.pois) {
    if (!p.media) continue;
    assert.ok(p.media.auteur && p.media.licence && p.media.source, `${p.id} : attribution incomplète`);
    assert.ok(p.media.alt.length > 3, `${p.id} : alt manquant`);
    assert.ok(existsSync(join(RACINE, 'data', SLUG, p.media.thumb)), `${p.id} : ${p.media.thumb} absent`);
  }
});

test('aucun null ni undefined dans les sorties', () => {
  for (const doc of [lite, full, meta, tuiles]) {
    const s = JSON.stringify(doc);
    assert.ok(!s.includes('null'), 'null présent dans une sortie');
    assert.ok(!s.includes('undefined'));
  }
});

test('chaque pack de tuiles reste sous le plafond du fournisseur', () => {
  for (const p of tuiles.packs) {
    assert.ok(p.count <= 2900, `${p.id} : ${p.count} tuiles`);
    assert.ok(p.octets_estimes <= 50 * 1024 * 1024, `${p.id} : ${p.octets_estimes} octets estimés`);
  }
});

test('le meta compte les trous reels, sans les inventer', () => {
  assert.equal(meta.stats.total, master.pois.length);

  // les compteurs doivent refléter les données, quelles qu'elles soient
  const sansCoord = master.pois.filter((p) => !p.coord).length;
  const sansMedia = master.pois.filter((p) => !p.media_src).length;
  const sansResume = master.pois.filter((p) => !p.resume).length;
  assert.equal(meta.stats.sans_coord, sansCoord);
  assert.equal(meta.stats.sans_media, sansMedia);
  assert.equal(meta.stats.sans_resume, sansResume);

  // et un POI sans coordonnée ne doit pas figurer dans le fichier de carte
  if (sansCoord > 0) {
    const sansCoordIds = master.pois.filter((p) => !p.coord).map((p) => p.id);
    for (const id of sansCoordIds) {
      assert.ok(!lite.pois.some((p) => p.id === id), `${id} est mappable alors qu'il n'a pas de coordonnée`);
    }
  }
});
