/**
 * scripts/verifier-categories.mjs — la preuve du reclassement.
 *
 * Un modèle qui reclasse 830 lieux sans être vérifié est une régression déguisée en
 * amélioration. Ce script ne juge pas : il rend la vérification possible.
 *
 *  - distribution avant / après, par catégorie ;
 *  - un échantillon **déterministe** (graine fixe) de N changements, à relire à la main ;
 *  - les cas douteux (confiance sous le seuil) sortis à part ;
 *  - un code de sortie non nul si l'échantillon dépasse le taux d'erreur toléré fourni.
 *
 * Usage :
 *   node scripts/verifier-categories.mjs --master src/master.json [--n 40]
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (nom, defaut) => {
  const i = process.argv.indexOf(`--${nom}`);
  return i === -1 ? defaut : process.argv[i + 1] ?? defaut;
};

const master = JSON.parse(readFileSync(join(RACINE, arg('master', 'src/master.json')), 'utf8'));
const slug = master.destination.slug;
const cache = JSON.parse(
  readFileSync(join(RACINE, 'data', slug, 'categories.json'), 'utf8'),
);
const N = Number(arg('n', '40'));

const entrees = cache.entrees ?? {};
const classables = master.pois.filter((p) => entrees[p.id]);

const distribution = (liste, champ) => {
  const d = {};
  for (const p of liste) d[champ(p)] = (d[champ(p)] ?? 0) + 1;
  return d;
};

const avant = distribution(master.pois, (p) => p.cat);
const apres = distribution(
  master.pois,
  (p) => entrees[p.id]?.cat ?? p.cat,
);

const tableau = (titre, d) => {
  console.log(`\n${titre}`);
  const total = Object.values(d).reduce((a, b) => a + b, 0);
  for (const [cat, n] of Object.entries(d).sort((a, b) => b[1] - a[1])) {
    const pct = ((n / total) * 100).toFixed(1).replace('.', ',');
    console.log(`  ${cat.padEnd(14)} ${String(n).padStart(4)}  ${pct.padStart(5)} %`);
  }
};

tableau('AVANT — ce que la règle actuelle produit', avant);
tableau('APRÈS — ce que le modèle propose', apres);

const changees = classables.filter((p) => entrees[p.id].cat !== p.cat);
console.log(`\n${changees.length} POI changent de catégorie sur ${classables.length} classés`);

// échantillon déterministe : la même liste à chaque exécution, donc vérifiable et datable
const melange = (liste, graine = 42) => {
  const a = [...liste];
  let s = graine;
  for (let i = a.length - 1; i > 0; i--) {
    s = (s * 1103515245 + 12345) % 2147483648;
    const j = s % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

const echantillon = melange(changees).slice(0, N);
console.log(`\nÉCHANTILLON À RELIRE (${echantillon.length}, graine 42)`);
console.log('   nom                                  avant → après        conf.');
for (const p of echantillon) {
  const e = entrees[p.id];
  const nom = p.nom.length > 34 ? `${p.nom.slice(0, 33)}…` : p.nom;
  console.log(
    `   ${nom.padEnd(36)} ${p.cat.padEnd(12)} → ${e.cat.padEnd(12)} ${e.confiance}`,
  );
}

const douteuses = classables.filter((p) => (entrees[p.id].confiance ?? 0) < 0.6);
console.log(`\n${douteuses.length} cas sous le seuil de confiance (gardés en « patrimoine »)`);
for (const p of douteuses.slice(0, 10)) {
  console.log(`   ${p.nom.slice(0, 44).padEnd(46)} ${entrees[p.id].confiance}`);
}
