import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, extname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Le thème n'est robuste que si **aucune couleur ne vit hors de son fichier**.
 *
 * Ce test est la pièce qui empêche la récidive : `app.css` avait un thème sombre, les trois
 * autres feuilles non, et rien ne le signalait. Une couleur écrite dans un coin est une
 * couleur qui n'a pas de variante sombre.
 */

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const APP = join(RACINE, 'app');

/** Les deux seuls fichiers autorisés à contenir des couleurs littérales. */
const AUTORISES = new Set(['css/theme.css', 'js/tokens.mjs']);

const EXTENSIONS = new Set(['.css', '.js', '.mjs']);

/** Toutes les sources de `app/`, sauf les bibliothèques tierces. */
function sources(dir = APP, sortie = []) {
  for (const entree of readdirSync(dir)) {
    if (entree === 'vendor' || entree === 'node_modules') continue;
    const chemin = join(dir, entree);
    const st = statSync(chemin);
    if (st.isDirectory()) sources(chemin, sortie);
    else if (EXTENSIONS.has(extname(entree))) sortie.push(chemin);
  }
  return sortie;
}

/** Couleurs littérales d'un texte : hexadécimal et rgb()/hsl(). */
function couleurs(texte) {
  const trouvees = [];
  const lignes = texte.split('\n');
  lignes.forEach((ligne, i) => {
    // on ignore les commentaires purs
    if (/^\s*(\*|\/\/|\/\*)/.test(ligne)) return;
    for (const m of ligne.matchAll(/#[0-9a-fA-F]{3,8}\b/g)) trouvees.push({ ligne: i + 1, valeur: m[0] });
    for (const m of ligne.matchAll(/\b(?:rgba?|hsla?)\([^)]*\)/g)) trouvees.push({ ligne: i + 1, valeur: m[0] });
  });
  return trouvees;
}

test('aucune couleur litterale hors de theme.css et tokens.mjs', () => {
  const fautes = [];
  for (const fichier of sources()) {
    const rel = relative(APP, fichier).split('\\').join('/');
    if (AUTORISES.has(rel)) continue;
    for (const c of couleurs(readFileSync(fichier, 'utf8'))) {
      fautes.push(`${rel}:${c.ligne} — ${c.valeur}`);
    }
  }
  assert.deepEqual(fautes, [], `couleurs en dur (utilise un token) :\n${fautes.join('\n')}`);
});

test('theme.css definit les deux themes avec les memes noms', () => {
  const css = readFileSync(join(APP, 'css', 'theme.css'), 'utf8');
  const bloc = (selecteur) => {
    const debut = css.indexOf(`${selecteur} {`);
    assert.ok(debut !== -1, `${selecteur} absent`);
    const fin = css.indexOf('}', debut);
    return css.slice(debut, fin);
  };
  const noms = (blocCss) => new Set([...blocCss.matchAll(/^\s*(--[a-z0-9-]+):/gm)].map((m) => m[1]));
  const clair = noms(bloc(':root'));
  const sombre = noms(bloc("[data-theme='dark']"));

  // les échelles (espacement, typographie, rayons) n'ont pas de variante : seules les
  // couleurs et les ombres doivent exister dans les deux blocs
  const nonColore = (n) => /^--(e\d|f-|r\d|largeur|tap-min|nav-hauteur)/.test(n);
  const manquantsEnSombre = [...clair].filter((n) => !sombre.has(n) && !nonColore(n));
  assert.deepEqual(manquantsEnSombre, [], `tokens sans variante sombre : ${manquantsEnSombre.join(', ')}`);
});

test('aucune variable utilisee n est indefinie', () => {
  const theme = readFileSync(join(APP, 'css', 'theme.css'), 'utf8');
  const definies = new Set([...theme.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1]));

  const fautes = [];
  const feuilles = sources().filter((f) => f.endsWith('.css'));
  for (const fichier of feuilles) {
    const rel = relative(APP, fichier).split('\\').join('/');
    const texte = readFileSync(fichier, 'utf8');
    for (const m of texte.matchAll(/var\((--[a-z0-9-]+)/g)) {
      if (!definies.has(m[1])) fautes.push(`${rel} — ${m[1]}`);
    }
  }
  assert.deepEqual(fautes, [], `variables non définies :\n${fautes.join('\n')}`);
});

test('les jetons lus en JS ont un secours declare', () => {
  const tokens = readFileSync(join(APP, 'js', 'tokens.mjs'), 'utf8');
  const css = readFileSync(join(APP, 'css', 'theme.css'), 'utf8');
  const utilises = [...tokens.matchAll(/token\('(--[a-z0-9-]+)'\)/g)].map((m) => m[1]);
  const sansSecours = utilises.filter((n) => !tokens.includes(`'${n}':`));
  assert.deepEqual(sansSecours, [], `tokens sans secours JS : ${sansSecours.join(', ')}`);
  for (const n of utilises) assert.ok(css.includes(`${n}:`), `${n} absent de theme.css`);
});
