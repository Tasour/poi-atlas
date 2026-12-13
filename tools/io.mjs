import fs from 'node:fs';
import path from 'node:path';

export const RACINE = path.resolve(import.meta.dirname, '..');

export function lireJson(f, def = undefined) {
  try {
    return JSON.parse(fs.readFileSync(f, 'utf8'));
  } catch {
    if (def !== undefined) return def;
    throw new Error(`fichier illisible : ${f}`);
  }
}

export function ecrireJson(f, obj) {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, `${JSON.stringify(obj, null, 2)}\n`);
}

export function existe(f) {
  return fs.existsSync(f);
}
