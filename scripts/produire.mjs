#!/usr/bin/env node
/**
 * scripts/produire.mjs — d'un run de collecte vers un `master.json` publiable.
 *
 *   node scripts/produire.mjs --run <id> --top 40
 *
 * Ce que fait ce script, dans l'ordre :
 *   1. relit le journal du run (mentions, pool) ;
 *   2. ajoute les vues Wikimedia des entités citées — le seul signal non-SEO ;
 *   3. calcule le score, propose des seuils, affiche la table de calibration ;
 *   4. construit `master.json` pour les N premiers : coordonnées, résumé Wikipédia,
 *      image avec auteur et licence — rien d'inventé, tout sourcé ;
 *   5. lance le build normal.
 */
import { join, dirname } from 'node:path';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { scorePopularite, foule, vuesEntite } from '../tools/pageviews.mjs';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (nom, defaut) => {
  const i = process.argv.indexOf(`--${nom}`);
  return i === -1 ? defaut : process.argv[i + 1];
};

const run = arg('run', null);
const top = Number(arg('top', 40));
if (!run) {
  console.error('usage : node scripts/produire.mjs --run <id> [--top 40]');
  process.exit(1);
}

const dossier = join(RACINE, 'runs', run);
const journal = readFileSync(join(dossier, 'events.jsonl'), 'utf8')
  .split('\n')
  .filter(Boolean)
  .map((l) => JSON.parse(l));
const pool = JSON.parse(readFileSync(join(dossier, 'pool.json'), 'utf8'));

// 1. agrégation des mentions par entité
const parEntite = new Map();
for (const e of journal) {
  if (e.t !== 'mentions.item') continue;
  let domaine = 'local';
  try {
    domaine = new URL(e.url).hostname.replace(/^www\./, '');
  } catch {
    /* URL locale */
  }
  for (const m of e.entites ?? []) {
    if (!m.id) continue;
    const agg = parEntite.get(m.id) ?? { mentions: 0, domaines: new Set() };
    agg.mentions++;
    agg.domaines.add(domaine);
    parEntite.set(m.id, agg);
  }
}

const admis = pool.entites.filter((e) => e.statut === 'admis');

// 2. pré-score sans pageviews, pour ne payer les vues que là où ça compte
const preliminaire = admis
  .map((e) => {
    const a = parEntite.get(e.id);
    return {
      ...e,
      mentions: a?.mentions ?? 0,
      domaines: a?.domaines.size ?? 0,
      score: scorePopularite({ mentions: a?.mentions ?? 0, domaines: a?.domaines.size ?? 0, sitelinks: e.sitelinks }),
    };
  })
  .sort((a, b) => b.score - a.score);

const candidats = preliminaire.slice(0, Math.max(top, 60));

// 3. vues Wikimedia + score final
const UA = { 'user-agent': 'poi-atlas/0.1 (+https://github.com/Tasour/poi-atlas)' };
const cacheApi = join(RACINE, '.cache', 'production');
mkdirSync(cacheApi, { recursive: true });
const titres = await titresWiki(candidats.filter((e) => e.id.startsWith('Q')).map((e) => e.id));

const cache = join(RACINE, '.cache', 'pageviews');
const avecVues = [];
for (const e of candidats) {
  const vues = await vuesEntite(titres[e.id] ?? {}, { cache });
  const score = scorePopularite({
    mentions: e.mentions,
    domaines: e.domaines,
    sitelinks: e.sitelinks,
    pageviews: vues.total,
  });
  avecVues.push({ ...e, pageviews: vues.total, score });
}
avecVues.sort((a, b) => b.score - a.score);

/** Seuils calibrés : A = 15 % des cités, B = les 45 % suivants. */
function calibrer(liste) {
  const cites = liste.filter((e) => e.mentions > 0).map((e) => e.score).sort((a, b) => b - a);
  if (cites.length < 3) return { A: 6, B: 3 };
  const q = (p) => cites[Math.min(cites.length - 1, Math.floor(cites.length * p))];
  return { A: Number(q(0.15).toFixed(1)), B: Number(q(0.6).toFixed(1)) };
}
const seuils = calibrer(avecVues);

const table = avecVues.slice(0, 25).map((e, i) => {
  const tier = e.score >= seuils.A ? 'A' : e.score >= seuils.B ? 'B' : 'C';
  return `| ${i + 1} | ${e.nom} | ${e.score} | ${e.mentions} | ${e.domaines} | ${e.pageviews} | ${e.sitelinks} | ${tier} |`;
});

const calibration = `# Calibration ${run}

Seuils retenus : A ≥ ${seuils.A} · B ≥ ${seuils.B}

Le score est un index composite, pas un pourcentage : mentions, domaines, vues Wikimedia et
sitelinks. Son échelle est ouverte (0–20 au schéma) ; ce sont les seuils qui la rendent lisible.

| # | Lieu | score | mentions | domaines | vues 30 j | sitelinks | tier |
|---|---|---|---|---|---|---|---|
${table.join('\n')}
`;
writeFileSync(join(dossier, 'calibration.md'), calibration);
console.log(calibration.split('\n').slice(0, 4).join('\n'));

// 4. master.json pour les N premiers
const RETENUS = avecVues.slice(0, top);
const CATS = [
  [/musée|museum/i, 'musee'],
  [/plage|beach/i, 'plage'],
  [/cascade|waterfall|parc national|réserve/i, 'nature'],
  [/lac|fleuve|rivière|tonlé/i, 'eau'],
  [/ville|city|krong/i, 'ville'],
  [/marché|market/i, 'marche'],
  [/tuol|sleng|choeung|mémorial/i, 'memoire'],
  [/temple|prasat|vat|wat|pagode/i, 'temple'],
  [/archéologique|angkor|ruine/i, 'site_archeo'],
];
const categorie = (nom) => CATS.find(([r]) => r.test(nom))?.[1] ?? 'patrimoine';


/** Coupe sur une fin de phrase si possible, sans jamais dépasser la limite du schéma. */
function couper(texte, max) {
  if (texte.length <= max) return texte;
  const coupe = texte.slice(0, max);
  const fin = Math.max(coupe.lastIndexOf('. '), coupe.lastIndexOf('.\n'));
  return fin > 200 ? coupe.slice(0, fin + 1) : coupe.trimEnd() + '…';
}

async function resumeFr(titre) {
  if (!titre) return null;
  const f = join(cacheApi, `resume-${titre.replace(/[^\w-]+/g, '_').slice(0, 60)}.json`);
  if (existsSync(f)) return JSON.parse(readFileSync(f, 'utf8'));
  try {
    const r = await fetch(`https://fr.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(titre)}`, { headers: UA, signal: AbortSignal.timeout(15000) });
    if (!r.ok) return null;
    const s = await r.json();
    if (!s.extract) return null;
    const doc = { resume: couper(s.extract, 880), url: s.content_urls?.desktop?.page ?? null };
    writeFileSync(f, JSON.stringify(doc));
    return doc;
  } catch {
    return null;
  }
}

/** Auteur et licence d'un fichier Commons, par l'API imageinfo.extmetadata. */
async function mediaSrc(fichier) {
  if (!fichier) return null;
  const f = join(cacheApi, `media-${fichier.replace(/[^\w-]+/g, '_').slice(0, 60)}.json`);
  if (existsSync(f)) return JSON.parse(readFileSync(f, 'utf8'));
  try {
    const url =
      'https://commons.wikimedia.org/w/api.php?action=query&prop=imageinfo&iiprop=extmetadata|url' +
      `&titles=File:${encodeURIComponent(fichier)}&format=json&origin=*`;
    const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(15000) });
    if (!r.ok) return null;
    const doc = await r.json();
    const page = Object.values(doc.query?.pages ?? {})[0];
    const info = page?.imageinfo?.[0];
    if (!info) return null;
    const m = info.extmetadata ?? {};
    const nettoie = (s) => String(s ?? '').replace(/<[^>]+>/g, '').trim();
    const doc2 = {
      commons_fichier: fichier,
      auteur: nettoie(m.Artist?.value) || 'auteur inconnu',
      licence: nettoie(m.LicenseShortName?.value) || null,
      source:
        info.descriptionurl ??
        `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(fichier)}`,
    };
    // sans licence ni page source, l'image n'est pas publiable : on préfère l'absence
    if (!doc2.licence || !doc2.source?.startsWith('https://')) return null;
    writeFileSync(f, JSON.stringify(doc2));
    return doc2;
  } catch {
    return null;
  }
}

/**
 * Titres Wikipédia des entités retenues, en un seul appel groupé.
 * Le SPARQL ne les renvoie pas de façon fiable selon l'endpoint ; l'API des entités, si.
 */
async function titresWiki(ids) {
  const f = join(cacheApi, 'titres.json');
  if (existsSync(f)) return JSON.parse(readFileSync(f, 'utf8'));
  const url =
    'https://www.wikidata.org/w/api.php?action=wbgetentities&props=sitelinks&sitefilter=frwiki|enwiki' +
    `&ids=${ids.slice(0, 50).join('|')}&format=json&origin=*`;
  try {
    const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(20000) });
    const doc = await r.json();
    const table = {};
    for (const [qid, ent] of Object.entries(doc.entities ?? {})) {
      table[qid] = {
        frwiki: ent.sitelinks?.frwiki?.title ?? null,
        enwiki: ent.sitelinks?.enwiki?.title ?? null,
      };
    }
    writeFileSync(f, JSON.stringify(table));
    return table;
  } catch {
    return {};
  }
}


const pois = [];
for (const e of RETENUS) {
  const tier = e.score >= seuils.A ? 'A' : e.score >= seuils.B ? 'B' : 'C';
  const resume = await resumeFr(titres[e.id]?.frwiki);
  const media = await mediaSrc(e.image);
  pois.push({
    id: e.id,
    nom: e.nom,
    ...(e.alias?.length ? { alias: e.alias.slice(0, 4) } : {}),
    cat: categorie(e.nom),
    tier,
    score: e.score,
    ...(e.coord ? { coord: [Number(e.coord[0].toFixed(4)), Number(e.coord[1].toFixed(4))] } : {}),
    ...(media ? { media_src: media } : {}),
    ...(resume ? { resume: resume.resume, resume_src: { lang: 'fr', url: resume.url, licence: 'CC BY-SA 4.0' } } : {}),
    foule: foule(e.score, e.mentions),
    ...(e.sources.includes('unesco') ? { unesco: true } : {}),
    trace: {
      mentions: e.mentions,
      domaines: e.domaines,
      forums: 0,
      langues: e.sources.includes('wikidata') ? 1 : 0,
      sitelinks: e.sitelinks ?? 0,
      ...(e.pageviews ? { pageviews_30j: e.pageviews } : {}),
    },
    verifie: new Date().toISOString().slice(0, 10),
  });
}

const master = {
  version: '1.0',
  destination: {
    slug: 'cambodge',
    nom: 'Cambodge',
    bbox: pool.bbox,
    langues: ['fr', 'en', 'km'],
    pays_qid: 'Q424',
  },
  genere_le: new Date().toISOString().slice(0, 10),
  pois,
};

const fichierMaster = join(RACINE, 'src', 'master.json');
mkdirSync(join(RACINE, 'src'), { recursive: true });
writeFileSync(fichierMaster, JSON.stringify(master, null, 1));

const r = spawnSync('node', ['scripts/validate.mjs', 'src/master.json'], { cwd: RACINE, encoding: 'utf8' });
console.log(r.stdout.trim() || r.stderr.trim());
if (r.status !== 0) process.exit(1);

console.log(`master : ${pois.length} POI (${pois.filter((p) => p.tier === 'A').length} A, ${pois.filter((p) => p.tier === 'B').length} B, ${pois.filter((p) => p.tier === 'C').length} C)`);
console.log(`avec image : ${pois.filter((p) => p.media_src).length} · avec résumé : ${pois.filter((p) => p.resume).length}`);
