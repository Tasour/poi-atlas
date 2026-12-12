#!/usr/bin/env node
/**
 * scripts/atlas-db.mjs — la base commune des destinations.
 *
 * Pourquoi une base alors que la publication reste en fichiers : les `master.json` de chaque
 * pays se recoupent (un même temple vu par deux campagnes, un site à cheval sur une
 * frontière), et rien ne disait « je connais déjà ce lieu ». La base est la mémoire ; les
 * fichiers `data/<slug>/` restent la sortie publiée, et le site statique n'a pas besoin de
 * SQLite.
 *
 *   node scripts/atlas-db.mjs --importer      # (re)construit depuis projets/<slug>/master.json
 *   node scripts/atlas-db.mjs --stats
 *   node scripts/atlas-db.mjs --a-enrichir <slug> [n]
 *   node scripts/atlas-db.mjs --mode <slug>  # creation | expansion
 *
 * La base vit dans `atlas/atlas.db` et n'est pas publiée : un fichier binaire dans un dépôt
 * public n'apporte rien au site et pèse à chaque commit.
 */
import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..');
const DOSSIER = join(RACINE, 'atlas');
const FICHIER = join(DOSSIER, 'atlas.db');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS entites (
  id TEXT PRIMARY KEY,              -- QID, osm:node/123, modele:<slug>
  nom TEXT NOT NULL,
  nom_en TEXT,
  coord TEXT,                       -- 'lon,lat' à 4 décimales
  cat TEXT,
  tier TEXT,
  resume TEXT,
  resume_src TEXT,                  -- JSON {url, licence, lang}
  media TEXT,                       -- JSON {thumb, card, hero, auteur, licence, source}
  sitelinks INTEGER DEFAULT 0,
  pageviews INTEGER DEFAULT 0,
  vu_le TEXT,
  maj_le TEXT
);

CREATE TABLE IF NOT EXISTS appartenance (
  entite_id TEXT NOT NULL,
  pays TEXT NOT NULL,
  statut TEXT,                      -- admis | limite | hors
  distance_frontiere_km REAL,
  PRIMARY KEY (entite_id, pays)
);

CREATE TABLE IF NOT EXISTS apports (
  run TEXT NOT NULL,
  entite_id TEXT NOT NULL,
  type TEXT,                        -- nouveau | enrichi | inchange
  PRIMARY KEY (run, entite_id)
);

CREATE TABLE IF NOT EXISTS sources (
  racine TEXT PRIMARY KEY,
  pays TEXT,
  pages INTEGER DEFAULT 0,
  lieux INTEGER DEFAULT 0,
  premiere TEXT,
  derniere TEXT
);

CREATE TABLE IF NOT EXISTS runs (
  id TEXT PRIMARY KEY,
  pays TEXT,
  mode TEXT,                        -- creation | expansion
  etat TEXT,
  pages INTEGER DEFAULT 0,
  entites INTEGER DEFAULT 0,
  nouveaux INTEGER DEFAULT 0,
  debut TEXT,
  fin TEXT
);

CREATE INDEX IF NOT EXISTS idx_appartenance_pays ON appartenance(pays);
CREATE INDEX IF NOT EXISTS idx_entites_tier ON entites(tier);
`;

function ouvrir() {
  mkdirSync(DOSSIER, { recursive: true });
  const db = new DatabaseSync(FICHIER);
  db.exec(SCHEMA);
  return db;
}

const jsonOuNull = (v) => (v ? JSON.stringify(v) : null);

/** Importe (ou met à jour) tous les projets dans la base commune. */
export function importer({ racine = RACINE, db: base = null } = {}) {
  const db = base ?? ouvrir();
  const dossierProjets = join(racine, 'projets');
  const projets = existsSync(dossierProjets) ? readdirSync(dossierProjets) : [];

  const insEntite = db.prepare(`
    INSERT INTO entites (id, nom, nom_en, coord, cat, tier, resume, resume_src, media,
                         sitelinks, pageviews, vu_le, maj_le)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      nom = excluded.nom,
      -- on ne remplace jamais un champ par du vide : la base cumule
      nom_en = COALESCE(excluded.nom_en, entites.nom_en),
      coord = COALESCE(excluded.coord, entites.coord),
      cat = COALESCE(excluded.cat, entites.cat),
      tier = COALESCE(excluded.tier, entites.tier),
      resume = COALESCE(excluded.resume, entites.resume),
      resume_src = COALESCE(excluded.resume_src, entites.resume_src),
      media = COALESCE(excluded.media, entites.media),
      sitelinks = MAX(excluded.sitelinks, entites.sitelinks),
      pageviews = MAX(excluded.pageviews, entites.pageviews),
      maj_le = excluded.maj_le
  `);
  const insAppartenance = db.prepare(`
    INSERT INTO appartenance (entite_id, pays, statut, distance_frontiere_km)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(entite_id, pays) DO UPDATE SET
      statut = excluded.statut,
      distance_frontiere_km = COALESCE(excluded.distance_frontiere_km, appartenance.distance_frontiere_km)
  `);

  const bilan = { pays: 0, entites: 0, nouveaux: 0 };

  for (const slug of projets) {
    const fichier = join(dossierProjets, slug, 'master.json');
    if (!existsSync(fichier)) continue;
    const master = JSON.parse(readFileSync(fichier, 'utf8'));
    const maintenant = new Date().toISOString();
    bilan.pays += 1;

    db.exec('BEGIN');
    try {
      for (const p of master.pois ?? []) {
        const avant = db.prepare('SELECT id FROM entites WHERE id = ?').get(p.id);
        insEntite.run(
          p.id,
          p.nom,
          p.nom_en ?? null,
          Array.isArray(p.coord) ? p.coord.join(',') : null,
          p.cat ?? null,
          p.tier ?? null,
          p.resume ?? null,
          jsonOuNull(p.resume_src),
          jsonOuNull(p.media_src ?? p.media),
          p.sitelinks ?? 0,
          p.pageviews ?? 0,
          p.vu_le ?? null,
          maintenant,
        );
        insAppartenance.run(
          p.id,
          slug,
          p.geo?.statut ?? 'admis',
          p.geo?.distance_km ?? null,
        );
        bilan.entites += 1;
        if (!avant) bilan.nouveaux += 1;
      }

      // le registre des sources du projet rejoint la base, pour savoir ce qui est déjà exploré
      const src = join(dossierProjets, slug, 'sources.json');
      if (existsSync(src)) {
        const registre = JSON.parse(readFileSync(src, 'utf8'));
        const insSource = db.prepare(`
          INSERT INTO sources (racine, pays, pages, lieux, premiere, derniere)
          VALUES (?, ?, ?, ?, ?, ?)
          ON CONFLICT(racine) DO UPDATE SET
            pages = MAX(excluded.pages, sources.pages),
            lieux = MAX(excluded.lieux, sources.lieux),
            derniere = excluded.derniere
        `);
        for (const [racineVue, d] of Object.entries(registre.racines ?? {})) {
          insSource.run(
            racineVue,
            slug,
            d.pages ?? 0,
            d.lieux ?? 0,
            d.premiere ?? null,
            d.derniere ?? null,
          );
        }
      }
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  }

  return bilan;
}

/** Combien d'entités la base connaît pour ce pays, et quel mode de campagne en découle. */
export function modeCampagne(slug, { db: base = null } = {}) {
  const db = base ?? ouvrir();
  const r = db.prepare('SELECT COUNT(*) AS n FROM appartenance WHERE pays = ?').get(slug);
  const n = Number(r?.n ?? 0);
  return { mode: n > 0 ? 'expansion' : 'creation', connues: n };
}

/** Les entités connues qui manquent d'image ou de résumé : la cible d'une expansion. */
export function aEnrichir(slug, limite = 50, { db: base = null } = {}) {
  const db = base ?? ouvrir();
  return db
    .prepare(
      `SELECT e.id, e.nom, (e.media IS NULL) AS sans_media, (e.resume IS NULL) AS sans_resume
         FROM entites e
         JOIN appartenance a ON a.entite_id = e.id
        WHERE a.pays = ? AND (e.media IS NULL OR e.resume IS NULL)
        ORDER BY e.sitelinks DESC
        LIMIT ?`,
    )
    .all(slug, limite);
}

export function stats({ db: base = null } = {}) {
  const db = base ?? ouvrir();
  const total = db.prepare('SELECT COUNT(*) AS n FROM entites').get().n;
  const parPays = db
    .prepare(
      `SELECT pays, COUNT(*) AS n,
              SUM(CASE WHEN e.media IS NOT NULL THEN 1 ELSE 0 END) AS avec_image
         FROM appartenance a JOIN entites e ON e.id = a.entite_id
        GROUP BY pays ORDER BY n DESC`,
    )
    .all();
  const tiers = db.prepare('SELECT tier, COUNT(*) AS n FROM entites GROUP BY tier').all();
  const partagees = db
    .prepare('SELECT COUNT(*) AS n FROM (SELECT entite_id FROM appartenance GROUP BY entite_id HAVING COUNT(*) > 1)')
    .get().n;
  return { total, parPays, tiers, partagees };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const arg = process.argv[2];
  if (arg === '--importer') {
    const b = importer();
    console.log(`base : ${b.entites} entités (${b.nouveaux} nouvelles) sur ${b.pays} pays → atlas/atlas.db`);
    const s = stats();
    console.log(`total ${s.total} · partagées entre pays : ${s.partagees}`);
    for (const p of s.parPays) console.log(`  ${p.pays.padEnd(10)} ${p.n} · images ${p.avec_image}`);
  } else if (arg === '--stats') {
    console.log(JSON.stringify(stats(), null, 1));
  } else if (arg === '--mode') {
    console.log(JSON.stringify(modeCampagne(process.argv[3] ?? 'cambodge')));
  } else if (arg === '--a-enrichir') {
    console.log(JSON.stringify(aEnrichir(process.argv[3] ?? 'cambodge', Number(process.argv[4] ?? 20)), null, 1));
  } else {
    console.log('usage : --importer | --stats | --mode <slug> | --a-enrichir <slug> [n]');
  }
}
