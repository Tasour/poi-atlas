#!/usr/bin/env node
/**
 * check-docs.mjs — la documentation doit être vivante.
 *
 * 1. Tous les liens relatifs résolvent.
 * 2. Chaque ADR porte un statut et une date.
 * 3. Les fichiers fondateurs existent.
 * 4. Aucun secret en clair.
 */
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const IGNORES = new Set(['node_modules', '.git', 'data', 'runs', '.cache']);
const FICHIERS_FONDATEURS = [
  'README.md',
  'ARCHITECTURE.md',
  'CONTRIBUTING.md',
  'AGENTS.md',
  'LICENSES.md',
  'CHANGELOG.md',
  'docs/DATA-SCHEMA.md',
  'docs/DESIGN.md',
  'docs/PIPELINE.md',
  'docs/OFFLINE.md',
  'docs/TESTING.md',
  'docs/FEATURES.md',
  'tests/registry.yaml',
];

const SECRETS = [
  [/AKIA[0-9A-Z]{16}/, 'clé AWS'],
  [/-----BEGIN (RSA |OPENSSH |EC )?PRIVATE KEY-----/, 'clé privée'],
  [/ghp_[A-Za-z0-9]{36}/, 'jeton GitHub'],
  [/github_pat_[A-Za-z0-9_]{22,}/, 'jeton GitHub fin'],
  [/\bsk-[A-Za-z0-9]{32,}\b/, 'clé API type OpenAI'],
];

function marche(racine, filtre) {
  const out = [];
  const visiter = (dir) => {
    for (const nom of readdirSync(dir)) {
      if (IGNORES.has(nom)) continue;
      const p = join(dir, nom);
      const st = statSync(p);
      if (st.isDirectory()) visiter(p);
      else if (filtre(nom)) out.push(p);
    }
  };
  visiter(racine);
  return out;
}

/** Tous les liens relatifs markdown d'un fichier. */
export function liensRelatifs(texte) {
  const out = [];
  const re = /\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
  let m;
  while ((m = re.exec(texte))) {
    const cible = m[1];
    if (/^(https?:|mailto:|tel:|#|<)/.test(cible)) continue;
    out.push(cible.split('#')[0]);
  }
  return out.filter(Boolean);
}

export function checkDocs(racine) {
  const errors = [];

  for (const f of FICHIERS_FONDATEURS) {
    if (!existsSync(join(racine, f))) {
      errors.push({ fichier: f, message: 'fichier fondateur absent' });
    }
  }

  const md = marche(racine, (n) => n.endsWith('.md'));
  for (const fichier of md) {
    const texte = readFileSync(fichier, 'utf8');
    for (const cible of liensRelatifs(texte)) {
      const abs = resolve(dirname(fichier), cible);
      if (!existsSync(abs)) {
        errors.push({ fichier: relative(racine, fichier), message: `lien cassé vers ${cible}` });
      }
    }
  }

  // ADR : statut + date
  for (const fichier of md.filter((f) => /docs[\\/]ADR[\\/]/.test(f) && f.endsWith('.md'))) {
    const texte = readFileSync(fichier, 'utf8');
    if (!/Statut/i.test(texte)) {
      errors.push({ fichier: relative(racine, fichier), message: 'ADR sans statut' });
    }
    if (!/\b20[0-9]{2}-[0-9]{2}-[0-9]{2}\b/.test(texte)) {
      errors.push({ fichier: relative(racine, fichier), message: 'ADR sans date' });
    }
  }

  // Changelog vivant
  const changelog = join(racine, 'CHANGELOG.md');
  if (existsSync(changelog) && !/^## \[/m.test(readFileSync(changelog, 'utf8'))) {
    errors.push({ fichier: 'CHANGELOG.md', message: 'aucune section de version' });
  }

  // Secrets
  for (const fichier of marche(racine, (n) => /\.(md|json|ya?ml|mjs|js|html|css)$/.test(n))) {
    const texte = readFileSync(fichier, 'utf8');
    for (const [re, nom] of SECRETS) {
      if (re.test(texte)) {
        errors.push({ fichier: relative(racine, fichier), message: `secret probable (${nom})` });
      }
    }
  }

  return { ok: errors.length === 0, errors };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const racine = join(dirname(fileURLToPath(import.meta.url)), '..');
  const { ok, errors } = checkDocs(racine);
  if (ok) {
    console.log('✓ docs');
  } else {
    for (const e of errors) console.error(`✗ ${e.fichier} — ${e.message}`);
    process.exit(1);
  }
}
