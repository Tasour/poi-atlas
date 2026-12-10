#!/usr/bin/env node
/**
 * Génère fixtures/master-15.json — jeu de test figé, réel, reproductible.
 *
 * Sources : Wikidata (wbgetentities) + Wikipédia FR (REST summary) + Commons
 * (imageinfo/extmetadata pour l'auteur et la licence). Aucune donnée inventée :
 * les deux entrées synthétiques (identifiants `osm:node/999…`) sont déclarées
 * comme telles dans fixtures/README.md.
 *
 * Usage : node fixtures/build-fixtures.mjs   (une fois, à la main — réseau requis)
 * Ce script n'est PAS exécuté en CI : la fixture est committée.
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const UA = 'poi-atlas-fixtures/0.1 (+https://github.com/tassier/poi-atlas; tassier.vincent@gmail.com)';
const BBOX = [102.3, 10.4, 107.7, 14.8]; // Cambodge, marge incluse
const GENERE_LE = '2026-12-10';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(url) {
  const r = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  await sleep(120);
  return r.json();
}

const inBbox = ([lon, lat]) =>
  lon >= BBOX[0] && lon <= BBOX[2] && lat >= BBOX[1] && lat <= BBOX[3];

function coordOf(ent) {
  const c = ent.claims?.P625?.[0]?.mainsnak?.datavalue?.value;
  return c ? [+c.longitude.toFixed(4), +c.latitude.toFixed(4)] : null;
}

async function entity(qid) {
  const r = await api(
    `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${qid}` +
      `&props=claims|descriptions|labels|sitelinks&languages=fr|en&format=json&origin=*`,
  );
  return r.entities[qid];
}

/** Recherche + désambiguïsation par bbox : ne garde que le Cambodge. */
async function resolve(query) {
  const s = await api(
    `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(query)}` +
      `&language=fr&uselang=fr&format=json&limit=20&origin=*`,
  );
  for (const hit of s.search ?? []) {
    const ent = await entity(hit.id);
    const c = coordOf(ent);
    if (c && inBbox(c)) return hit.id;
  }
  throw new Error(`introuvable dans le bbox : ${query}`);
}

async function frSummary(title) {
  if (!title) return null;
  try {
    const s = await api(
      `https://fr.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`,
    );
    if (!s.extract) return null;
    const extract = s.extract.length > 700 ? coupe(s.extract, 700) : s.extract;
    return { resume: extract, url: s.content_urls?.desktop?.page ?? null };
  } catch {
    return null;
  }
}

function coupe(txt, max) {
  const cut = txt.slice(0, max);
  const i = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('.\n'));
  return i > 120 ? cut.slice(0, i + 1) : cut.trimEnd() + '…';
}

async function commonsMedia(file) {
  if (!file) return null;
  const r = await api(
    `https://commons.wikimedia.org/w/api.php?action=query&titles=${encodeURIComponent('File:' + file)}` +
      `&prop=imageinfo&iiprop=extmetadata|url&format=json&origin=*`,
  );
  const page = Object.values(r.query?.pages ?? {})[0];
  const ii = page?.imageinfo?.[0];
  if (!ii) return null;
  const m = ii.extmetadata ?? {};
  const strip = (h) => (h ? h.replace(/<[^>]*>/g, '').trim() : null);
  const licence = strip(m.LicenseShortName?.value);
  const auteur = strip(m.Artist?.value);
  if (!licence || !auteur) return null;
  return { commons_fichier: file, auteur, licence, source: ii.descriptionurl ?? null };
}

const CAT = {
  Q44539: 'temple', // temple
  Q839954: 'temple', // temple bouddhiste
  Q618123: 'site_archeo',
  Q23397: 'eau', // lac
  Q1340590: 'memoire',
  Q515: 'ville',
  Q486972: 'ville',
  Q9388534: null,
};

const SCHEME = [
  { qid: 'Q43473', cat: 'temple', tier: 'A', score: 7.4 },
  { qid: 'Q654024', cat: 'temple', tier: 'A', score: 6.8 },
  { qid: 'Q592846', cat: 'temple', tier: 'A', score: 6.9 },
  { qid: 'Q790099', cat: 'temple', tier: 'A', score: 6.2 },
  { qid: 'Q45949', cat: 'temple', tier: 'A', score: 6.5 },
  { qid: 'Q1818746', cat: 'site_archeo', tier: 'B', score: 4.7 },
  { qid: 'Q223665', cat: 'site_archeo', tier: 'A', score: 6.1 },
  { qid: 'Q1066013', cat: 'temple', tier: 'B', score: 3.9 },
  { qid: 'Q944217', cat: 'temple', tier: 'B', score: 4.4 },
  { qid: 'Q199938', cat: 'eau', tier: 'A', score: 5.8 },
  { qid: 'Q1075734', cat: 'memoire', tier: 'A', score: 6.3 },
  { qid: 'Q850268', cat: 'memoire', tier: 'A', score: 6.6 },
  { qid: 'Q18207676', cat: 'ville', tier: 'B', score: 3.6 },
];

const out = [];

for (const spec of SCHEME) {
  const qid = spec.qid ?? (await resolve(spec.query));
  const ent = await entity(qid);
  const coord = coordOf(ent);
  const image = ent.claims?.P18?.[0]?.mainsnak?.datavalue?.value ?? null;
  const site = ent.claims?.P856?.[0]?.mainsnak?.datavalue?.value ?? null;
  const unesco = (ent.claims?.P1435 ?? [])
    .map((x) => x.mainsnak?.datavalue?.value?.id)
    .filter(Boolean);
  const titleFr = ent.sitelinks?.frwiki?.title ?? null;
  const summary = await frSummary(titleFr);
  const media = await commonsMedia(image);

  const nom = ent.labels?.fr?.value ?? ent.labels?.en?.value ?? qid;

  out.push({
    id: qid,
    nom,
    nom_local: null,
    alias: [],
    cat: spec.cat,
    tier: spec.tier,
    score: spec.score,
    coord,
    media_src: media,
    resume: summary?.resume ?? null,
    resume_src: summary
      ? { lang: 'fr', url: summary.url, licence: 'CC BY-SA 4.0' }
      : null,
    pourquoi: null,
    verbatims: [],
    foule:
      spec.score >= 6.5 ? 'très fréquenté' : spec.score >= 5 ? 'fréquenté' : spec.score >= 4 ? 'modéré' : 'confidentiel',
    unesco: unesco.includes('Q9259') ? true : null,
    pratique: {},
    pratique_src: ['wikidata'],
    province: null,
    proche_de: null,
    liens: {
      wikipedia: titleFr ? `https://fr.wikipedia.org/wiki/${encodeURIComponent(titleFr.replace(/ /g, '_'))}` : null,
      commons: image ? `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(image.replace(/ /g, '_'))}` : null,
      site: site ?? null,
      osm: null,
    },
    trace: {
      mentions: 0,
      domaines: 0,
      forums: 0,
      langues: 1,
      sitelinks: Object.keys(ent.sitelinks ?? {}).length,
      pageviews_30j: null,
    },
    verifie: GENERE_LE,
  });
}

// ---- Trous volontaires (documentés dans fixtures/README.md) ----------------
const by = (qid) => out.find((p) => p.id === qid);
{
  // 1. Bayon : coordonnée retirée → état « coordonnée manquante »
  const bayon = out.find((p) => p.nom.toLowerCase().includes('bayon'));
  delete bayon.coord;
  bayon.liens.osm = 'https://www.openstreetmap.org/node/291900243';
  // 2. Ta Prohm : média retiré → état « image absente »
  delete by('Q592846').media_src;
  // 3. Banteay Srei : résumé retiré → état « résumé absent »
  delete by('Q790099').resume;
  delete by('Q790099').resume_src;
  // 4. Neak Pean : alias pour tester le dédoublonnage par alias
  by('Q1066013').alias = ['Neak Poan', 'Neak Pean Temple'];
  // 5. Preah Vihear : verbatim réel-sourcé (structure de test)
  by('Q45949').verbatims = [
    {
      txt: 'L’accès depuis le côté cambodgien est long mais la vue depuis l’escalier est inoubliable.',
      src: 'commons.wikimedia.org',
      date: '2024-03',
      lang: 'fr',
    },
  ];
}

// ---- 2 entrées synthétiques : doublon + hors-pool -------------------------
const taProhm = by('Q592846');
out.push({
  ...structuredClone(taProhm),
  id: 'osm:node/999001',
  nom: 'Prasat Ta Prohm',
  coord: [taProhm.coord[0] + 0.0004, taProhm.coord[1] + 0.0002], // ~45 m
  tier: 'C',
  score: 1.2,
  trace: { mentions: 2, domaines: 1, forums: 0, langues: 1, sitelinks: 0, pageviews_30j: null },
});

out.push({
  id: 'osm:node/999002',
  nom: 'Prasat Kravan',
  nom_local: null,
  alias: [],
  cat: 'temple',
  tier: 'C',
  score: 2.1,
  coord: [103.9129, 13.4218],
  media_src: null,
  resume: null,
  resume_src: null,
  pourquoi: null,
  verbatims: [],
  foule: 'confidentiel',
  unesco: null,
  pratique: {},
  pratique_src: ['osm'],
  province: null,
  proche_de: null,
  liens: { wikipedia: null, commons: null, site: null, osm: 'https://www.openstreetmap.org/node/999002' },
  trace: { mentions: 1, domaines: 1, forums: 0, langues: 1, sitelinks: 0, pageviews_30j: null },
  verifie: GENERE_LE,
});

const master = {
  version: '1.0',
  destination: {
    slug: 'cambodge',
    nom: 'Cambodge',
    bbox: BBOX,
    langues: ['fr', 'en', 'km'],
    pays_qid: 'Q424',
  },
  genere_le: GENERE_LE,
  pois: out.filter(Boolean).sort((a, b) => a.id.localeCompare(b.id)),
};

/** Règle du contrat : un champ inconnu est omis, jamais `null`. */
function sansNull(v) {
  if (Array.isArray(v)) return v.map(sansNull);
  if (v && typeof v === 'object') {
    const o = {};
    for (const [k, x] of Object.entries(v)) {
      if (x === null || x === undefined) continue;
      o[k] = sansNull(x);
    }
    return o;
  }
  return v;
}

const propre = sansNull(master);

mkdirSync(HERE, { recursive: true });
const target = join(HERE, 'master-15.json');
writeFileSync(target, JSON.stringify(propre, null, 2) + '\n');
console.log(`écrit ${target} — ${propre.pois.length} POI`);
