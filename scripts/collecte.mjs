#!/usr/bin/env node
/**
 * scripts/collecte.mjs — campagne de collecte réelle, bornée et mesurée.
 *
 *   node scripts/collecte.mjs --pages 60 --graines wikivoyage
 *
 * Étapes : vivier structuré → collecte bornée → mentions par gazetteer → score → rapport.
 * Tout est mis en cache : relancer ne retélécharge rien.
 */
import { join, dirname } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { construirePool, ecrirePool, BBOX_CAMBOGE } from '../tools/pool.mjs';
import { creerClient } from '../tools/http.mjs';
import { explorer, BORNES, texteDeHtml } from '../tools/crawler.mjs';
import { construireIndex, trouverMentions, contexte } from '../tools/gazetteer.mjs';
import { Journal, idDeRun } from '../tools/events.mjs';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..');

const arg = (nom, defaut) => {
  const i = process.argv.indexOf(`--${nom}`);
  return i === -1 ? defaut : process.argv[i + 1];
};

const pagesMax = Number(arg('pages', 60));
const profondeur = Number(arg('profondeur', 2));
const slug = arg('slug', 'cambodge');

/** Pages Wikivoyage : des guides de voyage, sous licence libre, sans scraping gris. */
const GRAINES = [
  'https://fr.wikivoyage.org/wiki/Cambodge',
  'https://fr.wikivoyage.org/wiki/Siem_Reap',
  'https://fr.wikivoyage.org/wiki/Angkor',
  'https://fr.wikivoyage.org/wiki/Phnom_Penh',
  'https://fr.wikivoyage.org/wiki/Battambang',
  'https://fr.wikivoyage.org/wiki/Kampot_(ville)',
  'https://en.wikivoyage.org/wiki/Cambodia',
  'https://en.wikivoyage.org/wiki/Siem_Reap',
  'https://en.wikivoyage.org/wiki/Angkor_Archaeological_Park',
];

const id = idDeRun(slug);
const dossierRun = join(RACINE, 'runs', id);
mkdirSync(dossierRun, { recursive: true });
const journal = new Journal({ fichier: join(dossierRun, 'events.jsonl') });
journal.run = id;

console.log(`run ${id}`);

// 1. vivier
journal.ecrire({ t: 'run.start', le: new Date().toISOString(), slug, etages: ['pool', 'corpus', 'mentions', 'score', 'proof'] });
journal.ecrire({ t: 'stage.start', le: new Date().toISOString(), etage: 'pool', total: 1 });
const pool = await construirePool({ cache: join(RACINE, '.cache', 'pool'), bbox: BBOX_CAMBOGE });
ecrirePool(dossierRun, pool);
for (const e of pool.entites) {
  journal.ecrire({
    t: 'pool.item',
    le: new Date().toISOString(),
    id: e.id,
    nom: e.nom,
    source: e.sources[0],
    statut: e.statut,
    ...(e.raison ? { raison: e.raison } : {}),
    ...(e.coord ? { coord: e.coord } : {}),
  });
}
journal.ecrire({ t: 'stage.done', le: new Date().toISOString(), etage: 'pool', resume: { total: pool.total, admis: pool.admis } });
console.log(`vivier : ${pool.total} candidats, ${pool.admis} admis`);

// 2. collecte
const client = creerClient({
  cacheDir: join(RACINE, '.cache', 'http'),
  delaiParHote: BORNES.delaiParHote,
  surEvenement: (e) => journal.log('warn', `reprise ${e.statut} sur ${e.url}`),
});
const corpus = new Map();
const collecte = await explorer({
  graines: GRAINES,
  client,
  journal,
  bornes: { pages: pagesMax, profondeur, parDomaine: 40, delaiParHote: 250 },
  fichierEtat: join(dossierRun, 'crawl-state.json'),
  surPage: (url, texte) => corpus.set(url, texte),
  sauverToutes: 10,
});
console.log(`collecte : ${collecte.pages} pages, écartées ${JSON.stringify(collecte.ecartees)}, arrêt ${collecte.arret}`);

// 3. mentions
journal.ecrire({ t: 'stage.start', le: new Date().toISOString(), etage: 'mentions', total: corpus.size });
const admis = pool.entites.filter((e) => e.statut === 'admis');
const { index, taille } = construireIndex(admis);
console.log(`gazetteer : ${taille} alias pour ${admis.length} entités`);

const parEntite = new Map();
let pages = 0;
for (const [url, texte] of corpus) {
  pages++;
  const mentions = trouverMentions(texte, { index });
  for (const m of mentions) {
    const e = parEntite.get(m.id) ?? { id: m.id, domaines: new Set(), mentions: 0, exemples: [] };
    e.mentions++;
    try {
      e.domaines.add(new URL(url).hostname.replace(/^www\./, ''));
    } catch {
      e.domaines.add('local');
    }
    if (e.exemples.length < 3) {
      const entite = admis.find((x) => x.id === m.id);
      if (entite) e.exemples.push({ url, extrait: contexte(texte, m, 6) });
    }
    parEntite.set(m.id, e);
  }
  journal.ecrire({
    t: 'mentions.item',
    le: new Date().toISOString(),
    url,
    texte: texte.slice(0, 380),
    longueur: texte.length,
    entites: mentions.slice(0, 20).map((m) => ({ id: m.id, nom: m.nom, debut: m.debut, fin: m.fin, ambigu: m.ambigu })),
  });
  journal.item('mentions', url, 0, { nouveaux_poi: 0 });
}
journal.ecrire({ t: 'stage.done', le: new Date().toISOString(), etage: 'mentions', resume: { pages, entites: parEntite.size } });
console.log(`mentions : ${parEntite.size} entités citées sur ${pages} pages`);

// 4. score (formule de la conception, simplifiée faute de pageviews ici)
const scores = admis.map((e) => {
  const m = parEntite.get(e.id);
  const domaines = m?.domaines.size ?? 0;
  const mentions = m?.mentions ?? 0;
  const score = Math.log10(1 + mentions) * 2 + Math.log10(1 + domaines) * 2 + Math.log10(1 + (e.sitelinks ?? 0)) * 1.5;
  return { ...e, mentions, domaines, score: Number(score.toFixed(2)) };
});
scores.sort((a, b) => b.score - a.score);
const tiers = { A: 0, B: 0, C: 0 };
for (const s of scores) {
  const tier = s.score >= 6 ? 'A' : s.score >= 3 ? 'B' : 'C';
  tiers[tier]++;
  journal.ecrire({ t: 'score.item', le: new Date().toISOString(), id: s.id, nom: s.nom, score: s.score, tier });
  journal.ecrire({ t: 'metric', le: new Date().toISOString(), etage: 'score', cle: 'tier', valeur: `${tier}:${tiers[tier]}` });
}
journal.ecrire({ t: 'stage.start', le: new Date().toISOString(), etage: 'proof', total: 1 });

// 5. rapport
const tetes = scores.filter((s) => s.mentions > 0).slice(0, 25);
const jamais = scores.filter((s) => s.mentions === 0);
const rapport = `# Campagne ${slug} — ${id}

## Volumes

| Mesure | Valeur |
|---|---|
| candidats du vivier | ${pool.total} |
| admis | ${pool.admis} |
| pages collectées | ${collecte.pages} |
| écartées | ${JSON.stringify(collecte.ecartees)} |
| arrêt | ${collecte.arret} |
| entités citées au moins une fois | ${parEntite.size} |
| alias au gazetteer | ${taille} |

## Tiers

A ${tiers.A} · B ${tiers.B} · C ${tiers.C} (seuils 6 / 3)

## Top 25 par score

| # | Lieu | score | mentions | domaines | sitelinks |
|---|---|---|---|---|---|
${tetes.map((s, i) => `| ${i + 1} | ${s.nom} | ${s.score} | ${s.mentions} | ${s.domaines} | ${s.sitelinks} |`).join('\n')}

## Jamais cités (${jamais.length})

Ce sont les faux négatifs du corpus, pas du vivier : ils existent dans les bases mais
aucune page collectée n'en parle. À traiter en élargissant les graines, pas en inventant.

${jamais.slice(0, 40).map((s) => `- ${s.nom} (${s.sources.join(', ')})`).join('\n')}
`;
writeFileSync(join(dossierRun, 'rapport.md'), rapport);
journal.ecrire({ t: 'stage.done', le: new Date().toISOString(), etage: 'proof', resume: { rapport: 'rapport.md' } });
journal.ecrire({ t: 'run.done', le: new Date().toISOString(), resume: { poi: parEntite.size, pages: collecte.pages } });

console.log(`rapport : runs/${id}/rapport.md`);
console.log(`tiers : A ${tiers.A} · B ${tiers.B} · C ${tiers.C}`);
