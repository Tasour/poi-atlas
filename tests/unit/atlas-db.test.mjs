/**
 * La base commune : une entité, un identifiant, plusieurs pays. Sans elle, un même temple vu
 * par deux campagnes est compté deux fois et rien ne dit « je connais déjà ce lieu ».
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

// l'import lit des fichiers : on construit une racine minimale avec deux projets
const racine = mkdtempSync(join(tmpdir(), 'atlas-db-'));
mkdirSync(join(racine, 'projets', 'cambodge'), { recursive: true });
mkdirSync(join(racine, 'projets', 'thailande'), { recursive: true });

writeFileSync(
  join(racine, 'projets', 'cambodge', 'master.json'),
  JSON.stringify({
    pois: [
      { id: 'Q43473', nom: 'Angkor Vat', coord: [103.8667, 13.4125], tier: 'A', sitelinks: 140, media_src: { thumb: 'x' } },
      { id: 'Q1', nom: 'Sans image', coord: [104, 12], tier: 'C', sitelinks: 2 },
    ],
  }),
);
writeFileSync(
  join(racine, 'projets', 'thailande', 'master.json'),
  JSON.stringify({
    pois: [
      // même QID que le Cambodge : c'est la même entité physique
      { id: 'Q43473', nom: 'Angkor Wat', coord: [103.8667, 13.4125], tier: 'B', resume: 'Temple khmer.' },
      { id: 'Q2', nom: 'Wat Pho', coord: [100.49, 13.74], tier: 'A', sitelinks: 60 },
    ],
  }),
);

const { importer, stats, modeCampagne, aEnrichir } = await import('../../scripts/atlas-db.mjs');

test('une entité vue par deux pays reste une seule ligne', () => {
  const dossier = join(racine, 'atlas');
  mkdirSync(dossier, { recursive: true });
  const db = new DatabaseSync(join(dossier, 'atlas.db'));
  db.exec(`CREATE TABLE IF NOT EXISTS entites (
    id TEXT PRIMARY KEY, nom TEXT, nom_en TEXT, coord TEXT, cat TEXT, tier TEXT,
    resume TEXT, resume_src TEXT, media TEXT, sitelinks INTEGER DEFAULT 0,
    pageviews INTEGER DEFAULT 0, vu_le TEXT, maj_le TEXT)`);
  db.exec(`CREATE TABLE IF NOT EXISTS appartenance (entite_id TEXT, pays TEXT, statut TEXT,
    distance_frontiere_km REAL, PRIMARY KEY (entite_id, pays))`);
  db.exec('CREATE TABLE IF NOT EXISTS apports (run TEXT, entite_id TEXT, type TEXT, PRIMARY KEY (run, entite_id))');
  db.exec('CREATE TABLE IF NOT EXISTS sources (racine TEXT PRIMARY KEY, pays TEXT, pages INTEGER, lieux INTEGER, premiere TEXT, derniere TEXT)');
  db.exec('CREATE TABLE IF NOT EXISTS runs (id TEXT PRIMARY KEY, pays TEXT, mode TEXT, etat TEXT, pages INTEGER, entites INTEGER, nouveaux INTEGER, debut TEXT, fin TEXT)');

  importer({ racine, db });
  const s = stats({ db });
  assert.equal(s.total, 3, `3 entités distinctes, pas 4 : ${JSON.stringify(s.tiers)}`);
  assert.equal(s.partagees, 1, 'Angkor Vat appartient à deux pays');

  // la fusion ne perd rien : le nom anglais vient de Thaïlande, l'image du Cambodge
  const angkor = db.prepare("SELECT nom, media, resume FROM entites WHERE id = 'Q43473'").get();
  assert.ok(angkor.media, 'l’image du Cambodge est conservée');
  assert.ok(angkor.resume, 'le résumé thaïlandais est conservé');

  assert.deepEqual(modeCampagne('cambodge', { db }), { mode: 'expansion', connues: 2 });
  assert.deepEqual(modeCampagne('laos', { db }), { mode: 'creation', connues: 0 });

  const trous = aEnrichir('cambodge', 10, { db });
  assert.ok(trous.some((t) => t.id === 'Q1' && t.sans_media === 1), 'Q1 manque d’image');
  db.close();
});
