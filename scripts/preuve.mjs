#!/usr/bin/env node
/**
 * scripts/preuve.mjs — mesure ce qui peut l'être, et dit ce qui ne peut pas.
 *
 *   node scripts/preuve.mjs --run <id>
 *
 * Sortie : un markdown sur la sortie standard. Aucune invention : chaque chiffre est
 * recalculé depuis le journal, le pool ou le master.
 */
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (nom, defaut) => {
  const i = process.argv.indexOf(`--${nom}`);
  return i === -1 ? defaut : process.argv[i + 1];
};
const run = arg('run', null);
if (!run) {
  console.error('usage : node scripts/preuve.mjs --run <id>');
  process.exit(1);
}

const dossier = join(RACINE, 'runs', run);
const journal = existsSync(join(dossier, 'events.jsonl'))
  ? readFileSync(join(dossier, 'events.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
  : [];
const pool = JSON.parse(readFileSync(join(dossier, 'pool.json'), 'utf8'));
const master = JSON.parse(readFileSync(join(RACINE, 'src', 'master.json'), 'utf8'));

const norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

// ---- couverture UNESCO
const UNESCO = [
  ['Angkor', /^angkor$/i],
  ['Preah Vihear', /preah vihear/i],
  ['Sambor Prei Kuk', /sambor prei kuk/i],
];
const tiers = Object.fromEntries(master.pois.map((p) => [p.id, p.tier]));
const trouve = (r) => master.pois.find((p) => r.test(p.nom));
const unescoA = UNESCO.filter(([, r]) => trouve(r)?.tier === 'A').length;
const unescoAB = UNESCO.filter(([, r]) => ['A', 'B'].includes(trouve(r)?.tier)).length;
const unescoAbsent = UNESCO.filter(([, r]) => !trouve(r)).map(([n]) => n);

// ---- couverture des 20 lieux les plus notables du vivier (sitelinks)
const notables = pool.entites
  .filter((e) => e.statut === 'admis')
  .sort((a, b) => (b.sitelinks ?? 0) - (a.sitelinks ?? 0))
  .slice(0, 20);
const dansMaster = new Set(master.pois.map((p) => p.id));
const couverts = notables.filter((e) => dansMaster.has(e.id));
const couvertsAB = notables.filter((e) => ['A', 'B'].includes(tiers[e.id]));

// ---- saturation : entités uniques découvertes page après page
const pages = journal.filter((e) => e.t === 'mentions.item');
const uniques = new Map();
const courbe = [];
for (const [i, p] of pages.entries()) {
  for (const m of p.entites ?? []) if (m.id && !uniques.has(m.id)) uniques.set(m.id, i);
  courbe.push({ page: i + 1, cumul: uniques.size });
}
const gainDernierTiers = (() => {
  if (courbe.length < 6) return null;
  const n = Math.floor(courbe.length / 3);
  const debut = courbe[courbe.length - n - 1].cumul;
  const fin = courbe[courbe.length - 1].cumul;
  return debut ? ((fin - debut) / debut) * 100 : null;
})();

// ---- complétude des fiches
const pct = (n) => `${Math.round((n / master.pois.length) * 100)} %`;
const avecCoord = master.pois.filter((p) => p.coord).length;
const avecMedia = master.pois.filter((p) => p.media_src).length;
const avecResume = master.pois.filter((p) => p.resume).length;

const l = [];
l.push(`# Preuve — run ${run}`);
l.push('');
l.push('## Volumes');
l.push('');
l.push('| Mesure | Valeur |');
l.push('|---|---|');
l.push(`| candidats du vivier | ${pool.total} |`);
l.push(`| admis | ${pool.admis} |`);
l.push(`| pages collectées | ${pages.length} |`);
l.push(`| POI publiés | ${master.pois.length} |`);
l.push(`| avec coordonnée | ${avecCoord} (${pct(avecCoord)}) |`);
l.push(`| avec image attribuée | ${avecMedia} (${pct(avecMedia)}) |`);
l.push(`| avec résumé sourcé | ${avecResume} (${pct(avecResume)}) |`);
l.push('');
l.push('## Rappel contre l UNESCO');
l.push('');
l.push(`Les trois sites cambodgiens inscrits : ${UNESCO.map(([n]) => n).join(', ')}.`);
l.push('');
l.push(`- dans le tier A : **${unescoA}/3**`);
l.push(`- dans A+B : **${unescoAB}/3**`);
l.push(`- absents : ${unescoAbsent.length ? unescoAbsent.join(', ') : 'aucun'}`);
l.push('');
l.push('## Rappel contre les 20 entités les plus notables du vivier');
l.push('');
l.push(`Classement par nombre d éditions Wikipédia (sitelinks), pas par score.`);
l.push('');
l.push(`- présentes dans le master : **${couverts.length}/20**`);
l.push(`- présentes en A+B : **${couvertsAB.length}/20**`);
const manquants = notables.filter((e) => !dansMaster.has(e.id)).map((e) => e.nom);
if (manquants.length) l.push(`- manquantes : ${manquants.slice(0, 10).join(', ')}`);
l.push('');
l.push('## Saturation');
l.push('');
l.push(`Entités uniques découvertes après ${courbe.length} pages : **${uniques.size}**.`);
if (gainDernierTiers !== null) {
  l.push('');
  l.push(
    `Sur le dernier tiers des pages, le cumul a progressé de **${gainDernierTiers.toFixed(1)} %**. ` +
      (gainDernierTiers > 2
        ? 'La courbe ne s aplatit pas : le corpus est trop petit pour conclure à l exhaustion.'
        : 'La courbe s aplatit : le corpus est saturé pour ce périmètre.'),
  );
}
l.push('');
l.push('| page | cumul |');
l.push('|---|---|');
for (const c of courbe.filter((_, i) => i % Math.max(1, Math.floor(courbe.length / 10)) === 0)) {
  l.push(`| ${c.page} | ${c.cumul} |`);
}
l.push('');
l.push('## Ce que cette preuve ne dit pas');
l.push('');
l.push('- L exhaustivité n est pas prouvable : on mesure une saturation, pas une absence.');
l.push('- Le rappel est calculé sur deux références seulement (UNESCO, notoriété Wikipédia).');
l.push('- Les pages collectées viennent de deux domaines : le signal « plusieurs domaines » est bridé.');
l.push('- Aucune précision n est mesurée ici : elle demande une relecture humaine, faite séparément.');

console.log(l.join('\n'));
