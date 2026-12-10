#!/usr/bin/env node
/**
 * validate.mjs — validation de `master.json`.
 *
 * Deux couches :
 *   1. Ajv (JSON Schema 2020-12) : forme, enums, bornes.
 *   2. Règles sémantiques que JSON Schema ne sait pas exprimer : bbox, précision
 *      des coordonnées, unicité des identifiants, provenance, attribution.
 *
 * Chaque erreur porte un `rule` stable : les tests de mutation ciblent ces règles une par une.
 *
 * CLI : node scripts/validate.mjs <fichier.json> [...]
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import Ajv2020 from 'ajv/dist/2020.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const SCHEMAS = join(HERE, '..', 'schemas');

const ajv = new Ajv2020({ allErrors: true, strict: false, verbose: true });

const load = (nom) => JSON.parse(readFileSync(join(SCHEMAS, nom), 'utf8'));

const validateurs = {};
export function schemaValidator(nom) {
  if (!validateurs[nom]) {
    validateurs[nom] = ajv.compile(load(nom));
  }
  return validateurs[nom];
}

/** Parcours récursif : renvoie les chemins qui portent un null explicite. */
export function cheminsNull(valeur, chemin = '') {
  const out = [];
  if (valeur === null) {
    out.push(chemin || 'racine');
    return out;
  }
  if (Array.isArray(valeur)) {
    valeur.forEach((v, i) => out.push(...cheminsNull(v, `${chemin}[${i}]`)));
    return out;
  }
  if (typeof valeur === 'object') {
    for (const [k, v] of Object.entries(valeur)) {
      out.push(...cheminsNull(v, chemin ? `${chemin}.${k}` : k));
    }
  }
  return out;
}

const quatreDecimales = (n) => Math.round(n * 1e4) / 1e4 === n;

const dedans = (c, bbox) => {
  const [o, s, e, n] = bbox;
  return c[0] >= o && c[0] <= e && c[1] >= s && c[1] <= n;
};

/**
 * Valide un document maître.
 * @returns {{ ok: boolean, errors: Array<{rule: string, path: string, message: string}> }}
 */
export function validateMaster(doc) {
  const errors = [];

  // --- couche 1 : schéma
  const ok = schemaValidator('master.schema.json')(doc);
  if (!ok) {
    for (const e of schemaValidator('master.schema.json').errors ?? []) {
      errors.push({
        rule: 'schema',
        path: e.instancePath || '/',
        message: `${e.keyword}: ${e.message}`,
      });
    }
  }

  // --- null explicite : la règle est normative, elle doit être lisible même si Ajv la refuse déjà
  for (const p of cheminsNull(doc)) {
    errors.push({ rule: 'null/interdit', path: p, message: 'champ null explicite : omettre la clé' });
  }

  const dest = doc?.destination ?? {};
  const bbox = dest.bbox;

  // --- cohérence du bbox de la destination
  if (Array.isArray(bbox) && bbox.length === 4) {
    const [o, s, e, n] = bbox;
    if (!(o < e && s < n)) {
      errors.push({ rule: 'destination/bbox', path: 'destination.bbox', message: `bbox incohérent : ${bbox}` });
    }
    if (o < -180 || e > 180 || s < -90 || n > 90) {
      errors.push({ rule: 'destination/bbox', path: 'destination.bbox', message: 'bbox hors du monde' });
    }
  }

  const poi = Array.isArray(doc?.pois) ? doc.pois : [];

  // --- unicité des identifiants
  const vus = new Map();
  poi.forEach((p, i) => {
    if (!p || typeof p !== 'object') return;
    if (typeof p.id !== 'string') return;
    if (vus.has(p.id)) {
      errors.push({ rule: 'id/unique', path: `pois[${i}].id`, message: `${p.id} déjà utilisé en pois[${vus.get(p.id)}]` });
    } else {
      vus.set(p.id, i);
    }
  });

  poi.forEach((p, i) => {
    if (!p || typeof p !== 'object') return;
    const at = (champ) => `pois[${i}].${champ}`;

    // --- précisi  on des coordonnées + bbox
    if (Array.isArray(p.coord) && p.coord.length === 2) {
      const [lon, lat] = p.coord;
      if (!quatreDecimales(lon) || !quatreDecimales(lat)) {
        errors.push({
          rule: 'coord/precision',
          path: at('coord'),
          message: `plus de 4 décimales : [${lon}, ${lat}]`,
        });
      }
      if (Array.isArray(bbox) && bbox.length === 4 && !dedans(p.coord, bbox)) {
        errors.push({
          rule: 'coord/bbox',
          path: at('coord'),
          message: `[${lon}, ${lat}] hors bbox ${JSON.stringify(bbox)}`,
        });
      }
    }

    // --- un résumé doit avoir sa source
    if (typeof p.resume === 'string' && !p.resume_src) {
      errors.push({ rule: 'resume/src', path: at('resume'), message: 'resume sans resume_src' });
    }
    if (p.resume_src && typeof p.resume !== 'string') {
      errors.push({ rule: 'resume/src', path: at('resume_src'), message: 'resume_src sans resume' });
    }

    // --- attribution média complète
    if (p.media_src && typeof p.media_src === 'object') {
      for (const k of ['commons_fichier', 'auteur', 'licence', 'source']) {
        const v = p.media_src[k];
        if (typeof v !== 'string' || v.trim() === '') {
          errors.push({ rule: 'media/attributs', path: at(`media_src.${k}`), message: `attribution incomplète : ${k}` });
        }
      }
    }

    // --- verbatims sourcés
    if (Array.isArray(p.verbatims)) {
      p.verbatims.forEach((v, j) => {
        for (const k of ['txt', 'src', 'date']) {
          if (!v || typeof v[k] !== 'string' || v[k].trim() === '') {
            errors.push({
              rule: 'verbatim/source',
              path: at(`verbatims[${j}].${k}`),
              message: `verbatim sans ${k}`,
            });
          }
        }
      });
    }
  });

  return { ok: errors.length === 0, errors };
}

/** Valide un document contre un schéma nommé (contrats secondaires). */
export function validateWith(nom, doc) {
  const v = schemaValidator(nom);
  const ok = v(doc);
  return {
    ok,
    errors: (v.errors ?? []).map((e) => ({
      rule: 'schema',
      path: e.instancePath || '/',
      message: `${e.keyword}: ${e.message}`,
    })),
  };
}

// ---------------------------------------------------------------- CLI
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const fichiers = process.argv.slice(2);
  if (fichiers.length === 0) {
    console.error('usage: node scripts/validate.mjs <master.json> [...]');
    process.exit(2);
  }
  let total = 0;
  for (const f of fichiers) {
    const doc = JSON.parse(readFileSync(f, 'utf8'));
    const { ok, errors } = validateMaster(doc);
    if (ok) {
      console.log(`✓ ${f} — ${doc.pois.length} POI`);
    } else {
      total += errors.length;
      console.error(`✗ ${f} — ${errors.length} erreur(s)`);
      for (const e of errors) console.error(`   [${e.rule}] ${e.path} — ${e.message}`);
    }
  }
  process.exit(total === 0 ? 0 : 1);
}
