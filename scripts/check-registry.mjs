#!/usr/bin/env node
/**
 * check-registry.mjs — le gate anti-régression.
 *
 * Échoue si :
 *  - une feature `done` n'a aucun test ;
 *  - un test référencé n'existe pas, ou son nom n'apparaît pas dans le fichier ;
 *  - un fichier de test contient .skip / .todo ;
 *  - une feature d'une phase fermée n'est pas `done` ;
 *  - docs/FEATURES.md n'est pas à jour.
 */
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';
import { chargerRegistre, renderFeaturesMd } from './gen-features.mjs';
import { validateWith } from './validate.mjs';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..');

function fichiersDeTest(racine) {
  const out = [];
  const visiter = (dir) => {
    if (!existsSync(dir)) return;
    for (const nom of readdirSync(dir)) {
      const p = join(dir, nom);
      if (statSync(p).isDirectory()) visiter(p);
      else if (nom.endsWith('.mjs')) out.push(p);
    }
  };
  visiter(join(racine, 'tests'));
  return out;
}

export function checkRegistry(racine = RACINE) {
  const errors = [];
  const warnings = [];

  let registre;
  try {
    registre = chargerRegistre(racine);
  } catch (e) {
    return { ok: false, errors: [{ id: '—', message: `registre illisible : ${e.message}` }], warnings };
  }

  // 1. schéma du registre
  const schema = validateWith('registry.schema.json', registre);
  for (const e of schema.errors) {
    errors.push({ id: '—', message: `[registre] ${e.path} — ${e.message}` });
  }

  // 2. ids uniques
  const ids = new Set();
  for (const f of registre.features ?? []) {
    if (ids.has(f.id)) errors.push({ id: f.id, message: 'identifiant dupliqué' });
    ids.add(f.id);
  }

  // 3. tests référencés : existence du fichier + du nom
  const cache = new Map();
  const lire = (p) => {
    if (!cache.has(p)) cache.set(p, existsSync(p) ? readFileSync(p, 'utf8') : null);
    return cache.get(p);
  };

  for (const f of registre.features ?? []) {
    if (f.statut === 'done' && f.tests.length === 0) {
      errors.push({ id: f.id, message: 'feature done sans test' });
    }
    for (const ref of f.tests) {
      if (typeof ref !== 'string' || !ref.includes('::')) {
        errors.push({ id: f.id, message: `référence de test mal formée : ${JSON.stringify(ref)}` });
        continue;
      }
      const [chemin, nom] = ref.split('::');
      const abs = join(racine, chemin);
      const texte = lire(abs);
      if (texte === null) {
        errors.push({ id: f.id, message: `test référencé introuvable : ${chemin}` });
        continue;
      }
      if (!texte.includes(nom)) {
        errors.push({ id: f.id, message: `nom de test absent de ${chemin} : « ${nom} »` });
      }
    }
  }

  // 4. aucun skip/todo committé (ancré en début de ligne : une chaîne qui contient
  //    « test.skip( » n'est pas un test désactivé, c'est un cas de test)
  for (const fichier of fichiersDeTest(racine)) {
    const texte = readFileSync(fichier, 'utf8');
    if (/^[ \t]*(test|describe|it|suite)\.(skip|todo)\s*\(/m.test(texte)) {
      errors.push({
        id: '—',
        message: `test désactivé dans ${fichier.replace(racine + '/', '')}`,
      });
    }
  }

  // 5. phases fermées : rien ne doit rester planned
  for (const phase of registre.phases_fermees ?? []) {
    for (const f of registre.features ?? []) {
      if (f.phase === phase && f.statut !== 'done' && f.statut !== 'retiré') {
        errors.push({ id: f.id, message: `phase ${phase} fermée mais statut ${f.statut}` });
      }
    }
  }

  // 6. docs/FEATURES.md à jour
  const cible = join(racine, 'docs', 'FEATURES.md');
  const attendu = renderFeaturesMd(registre.features ?? []) + '\n';
  if (!existsSync(cible)) {
    errors.push({ id: '—', message: 'docs/FEATURES.md absent — lancer npm run gen:features' });
  } else if (readFileSync(cible, 'utf8') !== attendu) {
    errors.push({ id: '—', message: 'docs/FEATURES.md périmé — lancer npm run gen:features' });
  }

  return { ok: errors.length === 0, errors, warnings, registre };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { ok, errors, registre } = checkRegistry();
  if (ok) {
    const n = registre.features.length;
    const done = registre.features.filter((f) => f.statut === 'done').length;
    console.log(`✓ registre — ${done}/${n} features testées`);
  } else {
    for (const e of errors) console.error(`✗ ${e.id} — ${e.message}`);
    process.exit(1);
  }
}
