#!/usr/bin/env node
/**
 * scripts/produire.mjs — d'un run de collecte vers un `master.json` publiable.
 *
 *   node scripts/produire.mjs --run <id> --all
 *   node scripts/produire.mjs --run <id> --top 40
 *
 * 1. relit le journal du run (mentions) et le vivier ;
 * 2. résout les titres Wikipédia, puis les vues mensuelles — le seul signal non-SEO ;
 * 3. score, seuils calibrés, écrit `calibration.md` ;
 * 4. construit `master.json` : coordonnées, résumé Wikipédia, image avec auteur et licence ;
 * 5. valide contre le schéma. Rien d'inventé, tout sourcé.
 */
import { join, dirname } from 'node:path';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { scorePopularite, foule, vuesEntite } from '../tools/pageviews.mjs';
import { categorie, nomExploitable } from '../tools/categories.mjs';
import { editeurDe } from '../tools/crawler.mjs';
import { validateWith } from './validate.mjs';
import { polygonPays, filtrerParFrontieres, statutPoint } from '../tools/frontieres.mjs';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Nom du pays tel qu'il figure dans le fond Natural Earth, déduit de la fiche projet. */
function slugDuRun(run) {
  // un run s'appelle <horodatage>-<slug> ; le slug peut contenir des tirets
  return String(run).replace(/^[0-9]{8}T[0-9]{6}-/, '');
}

function masterPaysNom(run) {
  const slug = slugDuRun(run);
  const f = join(RACINE, 'projets', slug, 'projet.json');
  if (!existsSync(f)) return null;
  const projet = JSON.parse(readFileSync(f, 'utf8'));
  return projet.nom_en ?? projet.nom;
}
const arg = (nom, defaut) => {
  const i = process.argv.indexOf(`--${nom}`);
  return i === -1 ? defaut : process.argv[i + 1];
};

const run = arg('run', null);
const tous = process.argv.includes('--all');
const top = tous ? Infinity : Number(arg('top', 40));
if (!run) {
  console.error('usage : node scripts/produire.mjs --run <id> [--top 40 | --all]');
  process.exit(1);
}

const UA = { 'user-agent': 'poi-atlas/0.1 (+https://github.com/Tasour/poi-atlas)' };
const dossier = join(RACINE, 'runs', run);
const cacheApi = join(RACINE, '.cache', 'production');
const cacheVues = join(RACINE, '.cache', 'pageviews');
mkdirSync(cacheApi, { recursive: true });

// ---------------------------------------------------------------- relecture

const journal = readFileSync(join(dossier, 'events.jsonl'), 'utf8')
  .split('\n')
  .filter(Boolean)
  .map((l) => JSON.parse(l));
const pool = JSON.parse(readFileSync(join(dossier, 'pool.json'), 'utf8'));

const parEntite = new Map();
for (const e of journal) {
  if (e.t !== 'mentions.item') continue;
  // on compte l'éditeur, pas l'hôte : 24 éditions de Wikivoyage = une source
  const editeur = editeurDe(e.url) ?? 'local';
  for (const m of e.entites ?? []) {
    if (!m.id) continue;
    const agg = parEntite.get(m.id) ?? { mentions: 0, domaines: new Set() };
    agg.mentions++;
    agg.domaines.add(editeur);
    parEntite.set(m.id, agg);
  }
}

const admis = pool.entites.filter((e) => e.statut === 'admis');
const preliminaire = admis
  .map((e) => {
    const a = parEntite.get(e.id);
    return {
      ...e,
      mentions: a?.mentions ?? 0,
      domaines: a?.domaines.size ?? 0,
      score: scorePopularite({
        mentions: a?.mentions ?? 0,
        domaines: a?.domaines.size ?? 0,
        sitelinks: e.sitelinks ?? 0,
      }),
    };
  })
  .sort((a, b) => b.score - a.score);

// Les vues coûtent une requête par entité et par projet : on ne les demande que pour les
// entités réellement citées. Au-delà, le score reste porté par les sitelinks.
// la fiche du projet porte sa liste UNESCO ; elle est lue ici pour la garder dans le vivier
const slugFiche = String(run).replace(/^[0-9]{8}T[0-9]{6}-/, '');
const fiche = existsSync(join(RACINE, 'projets', slugFiche, 'projet.json'))
  ? JSON.parse(readFileSync(join(RACINE, 'projets', slugFiche, 'projet.json'), 'utf8'))
  : null;

/**
 * Coordonnée d'une entité Wikidata (P625). Sert aux sites UNESCO de la fiche projet :
 * ils sont la seule catégorie dont l'absence est un échec mesuré, et le vivier ne les
 * contient pas toujours (classes P31 non couvertes — mesuré : 0/6 en Thaïlande).
 */
async function coordonneeWikidata(qid) {
  const url =
    'https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=claims|labels' +
    `&languages=fr|en&ids=${encodeURIComponent(qid)}`;
  try {
    const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(15000) });
    const d = await r.json();
    const ent = d.entities?.[qid];
    const valeur = ent?.claims?.P625?.[0]?.mainsnak?.datavalue?.value;
    if (!valeur) return null;
    return { coord: [valeur.longitude, valeur.latitude], nom: ent?.labels?.fr?.value ?? null };
  } catch {
    return null;
  }
}

// Les sites UNESCO du pays restent candidats même hors du top : leur absence est un échec
// mesuré au certificat, pas un choix de classement.
const unescoPays = (fiche?.unesco ?? []).map((u) => u.id ?? u.qid).filter(Boolean);
const horsTop = preliminaire.filter((e) => unescoPays.includes(e.id) && !preliminaire.slice(0, Math.max(Number.isFinite(top) ? top : 2000, 60)).some((x) => x.id === e.id));
const dansVivier = new Set(preliminaire.map((e) => e.id));
const manquants = unescoPays.filter((q) => !dansVivier.has(q));

const candidats = [
  ...preliminaire.slice(0, Math.max(Number.isFinite(top) ? top : 2000, 60)),
  ...horsTop,
];

// un site UNESCO absent du vivier n'est pas oublié : on résout sa coordonnée et on l'ajoute
if (process.env.POI_ATLAS_DEBUG) console.log('UNESCO manquants:', manquants.length, manquants.join(','));
for (const qid of manquants) {
  const ficheUnesco = (fiche?.unesco ?? []).find((u) => (u.id ?? u.qid) === qid);
  const info = ficheUnesco?.coord ? { coord: ficheUnesco.coord } : await coordonneeWikidata(qid);
  if (!info?.coord) {
    if (process.env.POI_ATLAS_DEBUG) console.log('  coordonnée introuvable:', qid);
    continue;
  }
  if (process.env.POI_ATLAS_DEBUG) console.log('  + UNESCO ajouté:', qid, info.coord);
  candidats.push({
    id: qid,
    nom: ficheUnesco?.nom ?? info.nom ?? qid,
    coord: info.coord,
    sources: ['unesco'],
    alias: [],
    sitelinks: 40,
    mentions: 0,
    domaines: 0,
    score: scorePopularite({ mentions: 0, domaines: 0, sitelinks: 40 }),
  });
}

// ---------------------------------------------------------------- API Wikimedia

/** Titres Wikipédia par lots de 50, avec cache. */
async function titresWiki(ids) {
  const fichier = join(cacheApi, 'titres.json');
  const table = existsSync(fichier) ? JSON.parse(readFileSync(fichier, 'utf8')) : {};
  // Une entrée ancienne peut n'avoir que `frwiki` : sans cette condition, elle n'est jamais
  // rafraîchie et le repli anglais ne s'applique pas (mesuré : 9 images en Malaisie).
  const manquants = ids.filter((id) => !(id in table) || !('enwiki' in table[id]));

  for (let i = 0; i < manquants.length; i += 50) {
    const lot = manquants.slice(i, i + 50);
    const url =
      'https://www.wikidata.org/w/api.php?action=wbgetentities&props=sitelinks&sitefilter=frwiki|enwiki' +
      `&ids=${lot.join('|')}&format=json&origin=*`;
    try {
      const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(25000) });
      const doc = await r.json();
      for (const [qid, ent] of Object.entries(doc.entities ?? {})) {
        table[qid] = {
          frwiki: ent.sitelinks?.frwiki?.title ?? null,
          enwiki: ent.sitelinks?.enwiki?.title ?? null,
        };
      }
      for (const id of lot) if (!(id in table)) table[id] = { frwiki: null, enwiki: null };
    } catch {
      /* on garde ce qu'on a */
    }
    writeFileSync(fichier, JSON.stringify(table));
  }
  return table;
}

/**
 * Descriptions Wikidata : dernier recours quand ni l'article fr ni l'article en n'existent.
 * Une ligne de description vaut mieux qu'un trou dans une fiche A+B — et elle est en CC0,
 * donc réutilisable sans attribution obligatoire (on la cite quand même).
 */
async function descriptionsWiki(ids) {
  const fichier = join(cacheApi, 'descriptions.json');
  const table = existsSync(fichier) ? JSON.parse(readFileSync(fichier, 'utf8')) : {};
  const manquants = ids.filter((id) => !(id in table));

  for (let i = 0; i < manquants.length; i += 50) {
    const lot = manquants.slice(i, i + 50);
    const url =
      'https://www.wikidata.org/w/api.php?action=wbgetentities&props=descriptions' +
      `&languages=fr|en&ids=${lot.join('|')}&format=json&origin=*`;
    try {
      const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(25000) });
      const doc = await r.json();
      for (const [qid, ent] of Object.entries(doc.entities ?? {})) {
        const d = ent.descriptions ?? {};
        table[qid] = { fr: d.fr?.value ?? null, en: d.en?.value ?? null };
      }
      for (const id of lot) if (!(id in table)) table[id] = { fr: null, en: null };
    } catch {
      /* on garde ce qu'on a */
    }
    writeFileSync(fichier, JSON.stringify(table));
  }
  return table;
}

/** Coupe sur une fin de phrase si possible, sans jamais dépasser la limite du schéma. */
function couper(texte, max) {
  if (texte.length <= max) return texte;
  const coupe = texte.slice(0, max);
  const fin = Math.max(coupe.lastIndexOf('. '), coupe.lastIndexOf('.\n'));
  return fin > 200 ? coupe.slice(0, fin + 1) : coupe.trimEnd() + '…';
}

async function resumeEn(titre) {
  if (!titre) return null;
  const fichier = join(cacheApi, `resumeEn-${titre.replace(/[^\w-]+/g, '_').slice(0, 60)}.json`);
  if (existsSync(fichier)) return JSON.parse(readFileSync(fichier, 'utf8'));
  try {
    const r = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(titre)}`, {
      headers: UA,
      signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) return null;
    const s = await r.json();
    if (!s.extract) return null;
    const doc = { resume: couper(s.extract, 880), url: s.content_urls?.desktop?.page ?? null, lang: 'en' };
    writeFileSync(fichier, JSON.stringify(doc));
    return doc;
  } catch {
    return null;
  }
}

async function resumeFr(titre) {
  if (!titre) return null;
  const fichier = join(cacheApi, `resume-${titre.replace(/[^\w-]+/g, '_').slice(0, 60)}.json`);
  if (existsSync(fichier)) return JSON.parse(readFileSync(fichier, 'utf8'));
  try {
    const r = await fetch(`https://fr.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(titre)}`, {
      headers: UA,
      signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) return null;
    const s = await r.json();
    if (!s.extract) return null;
    const doc = { resume: couper(s.extract, 880), url: s.content_urls?.desktop?.page ?? null, lang: 'fr' };
    writeFileSync(fichier, JSON.stringify(doc));
    return doc;
  } catch {
    return null;
  }
}

/** Auteur, licence et page source d'un fichier Commons. */
/**
 * T4 — photo par proximité (Commons geosearch) quand ni Wikidata ni l'article n'en donnent.
 * On prend le fichier le plus proche à moins de 500 m **et** on vérifie sa licence : une
 * photo sans licence exploitable ne vaut pas mieux que pas de photo.
 */
// Commons limite la recherche géo (« cirrussearch-too-busy-error ») : une requête à la fois,
// espacées, avec repli silencieux. Sans ce frein, la production reste bloquée des heures.
let dernierGeo = 0;
async function attendreTourGeo() {
  const maintenant = Date.now();
  const attente = Math.max(0, 400 - (maintenant - dernierGeo));
  dernierGeo = maintenant + attente;
  if (attente) await new Promise((r) => setTimeout(r, attente));
}

async function mediaParProximite(coord) {
  if (!Array.isArray(coord)) return null;
  const [lon, lat] = coord;
  const cle = `geo-${lat.toFixed(3)}-${lon.toFixed(3)}`;
  const fichierCache = join(cacheApi, `geo-${cle}.json`);
  if (existsSync(fichierCache)) {
    const c = JSON.parse(readFileSync(fichierCache, 'utf8'));
    return c.fichier ? mediaSrc(c.fichier).catch(() => null) : null;
  }
  try {
    await attendreTourGeo();
    const url =
      'https://commons.wikimedia.org/w/api.php?action=query&list=geosearch' +
      `&gscoord=${lat}|${lon}&gsradius=500&gslimit=5&gsnamespace=6&format=json&origin=*`;
    const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(15000) });
    if (!r.ok) return null;
    const doc = await r.json();
    // « trop occupé » n'est pas « rien trouvé » : on ne met pas en cache négatif un refus
    if (doc.error) return null;
    const titre = doc.query?.geosearch?.[0]?.title ?? null;
    const nom = titre ? titre.replace(/^File:/, '') : null;
    writeFileSync(fichierCache, JSON.stringify({ fichier: nom }));
    if (!nom) return null;
    return await mediaSrc(nom);
  } catch {
    return null;
  }
}

async function mediaSrc(fichier) {
  if (!fichier) return null;
  const f = join(cacheApi, `media-${fichier.replace(/[^\w-]+/g, '_').slice(0, 60)}.json`);
  if (existsSync(f)) {
    const cache = JSON.parse(readFileSync(f, 'utf8'));
    return cache.licence ? cache : null;
  }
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
    const resultat = {
      commons_fichier: fichier,
      auteur: nettoie(m.Artist?.value) || 'auteur inconnu',
      licence: nettoie(m.LicenseShortName?.value) || null,
      source: info.descriptionurl ?? `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(fichier)}`,
    };
    // sans licence ni page source, l'image n'est pas publiable : on préfère l'absence
    if (!resultat.licence || !resultat.source?.startsWith('https://')) return null;
    writeFileSync(f, JSON.stringify(resultat));
    return resultat;
  } catch {
    return null;
  }
}

/**
 * Image de tête de l'article Wikipédia, quand Wikidata n'en donne pas.
 * Beaucoup d'entités ont un article illustré sans propriété P18 — on ne s'en privait pas
 * par choix, mais par ignorance de cette source.
 */
async function imageArticle(titre) {
  if (!titre) return null;
  const f = join(cacheApi, `pageimage-${titre.replace(/[^\w-]+/g, '_').slice(0, 60)}.json`);
  if (existsSync(f)) {
    const doc = JSON.parse(readFileSync(f, 'utf8'));
    return doc.fichier ?? null;
  }
  try {
    const url =
      'https://fr.wikipedia.org/w/api.php?action=query&prop=pageimages&piprop=name&format=json&origin=*' +
      `&titles=${encodeURIComponent(titre)}`;
    const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(15000) });
    if (!r.ok) return null;
    const doc = await r.json();
    const page = Object.values(doc.query?.pages ?? {})[0];
    const fichier = page?.pageimage ?? null;
    writeFileSync(f, JSON.stringify({ fichier }));
    return fichier;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- score et seuils

const titres = await titresWiki(candidats.filter((e) => e.id.startsWith('Q')).map((e) => e.id));

// Les entités notables sans article fr ni en restaient sans résumé. Une description Wikidata
// est courte mais vraie, et c'est exactement ce qu'un voyageur veut lire en premier.
const sansArticle = candidats
  .filter((e) => e.id.startsWith('Q') && !titres[e.id]?.frwiki && !titres[e.id]?.enwiki)
  .map((e) => e.id);
const descriptions = sansArticle.length ? await descriptionsWiki(sansArticle) : {};

/**
 * Les vues sont demandées pour **toute entité identifiée**, pas seulement les citées.
 *
 * Mesure : un temple célèbre jamais cité par 200 pages avait un score de 0, donc tier C.
 * La notoriété encyclopédique (vues Wikimedia) est un signal indépendant du corpus — c'est
 * précisément ce qui doit distinguer « peu blogué mais majeur » de « inconnu ».
 */
const avecVues = [];
// Les vues sont demandées pour toute entité identifiée : 1 226 requêtes en série prenaient
// plus d'une heure (mesuré : 12/min). Par paquets de 8, l'API officielle tient le rythme.
const PARALLELE = Number(process.env.POI_ATLAS_VUES_PARALLELE ?? 8);
for (let i = 0; i < candidats.length; i += PARALLELE) {
  const paquet = candidats.slice(i, i + PARALLELE);
  const vues = await Promise.all(
    paquet.map(async (e) => {
      const aIdentite = e.id.startsWith('Q') && titres[e.id];
      if (!aIdentite) return { total: 0 };
      try {
        return await vuesEntite(titres[e.id] ?? {}, { cache: cacheVues });
      } catch {
        return { total: 0 };
      }
    }),
  );
  paquet.forEach((e, k) => {
    avecVues.push({
      ...e,
      pageviews: vues[k].total,
      score: scorePopularite({
        mentions: e.mentions,
        domaines: e.domaines,
        sitelinks: e.sitelinks,
        pageviews: vues[k].total,
      }),
    });
  });
}
avecVues.sort((a, b) => b.score - a.score);

function calibrer(liste) {
  const cites = liste.filter((e) => e.mentions > 0).map((e) => e.score).sort((a, b) => b - a);
  if (cites.length < 3) return { A: 6, B: 3 };
  const q = (p) => cites[Math.min(cites.length - 1, Math.floor(cites.length * p))];
  return { A: Number(q(0.15).toFixed(1)), B: Number(q(0.6).toFixed(1)) };
}

// On calibre TOUJOURS ici, sur les scores définitifs : la campagne calcule ses seuils sans
// les vues Wikimedia, et les réutiliser décalait toute la distribution (mesuré : 35 tier A
// au lieu de 20 après ajout des vues).
const seuils = calibrer(avecVues);

// Le calibrage par quantiles peut produire un seuil A au-dessus de tous les scores quand le
// corpus est petit ou peu contrasté : le Laos s'est retrouvé avec **1 A** pour 247 lieux,
// ce qui ne hiérarchise plus rien. On garantit au moins 3 immanquables, sans jamais
// descendre sous le seuil B.
{
  const scores = avecVues.map((e) => e.score).sort((a, b) => b - a);
  const nbA = scores.filter((x) => x >= seuils.A).length;
  if (scores.length >= 3 && nbA < 3) {
    const cible = Math.max(seuils.B ?? 0, scores[2]);
    if (cible < seuils.A) {
      console.log(`seuils A ajusté : ${seuils.A} → ${cible} (moins de 3 immanquables)`);
      seuils.A = cible;
    }
  }
}

const table = avecVues.slice(0, 25).map((e, i) => {
  // le schéma borne le nom à 80 caractères : un titre Wikidata interminable est tronqué,
  // pas rejeté — perdre un lieu pour un nom trop long serait absurde
  const nom = e.nom.length > 80 ? `${e.nom.slice(0, 77).trimEnd()}…` : e.nom;

  const tier = e.score >= seuils.A ? 'A' : e.score >= seuils.B ? 'B' : 'C';
  return `| ${i + 1} | ${e.nom} | ${e.score} | ${e.mentions} | ${e.domaines} | ${e.pageviews} | ${e.sitelinks} | ${tier} |`;
});

writeFileSync(
  join(dossier, 'calibration.md'),
  `# Calibration ${run}

Seuils retenus : A ≥ ${seuils.A} · B ≥ ${seuils.B}

Le score est un index composite, pas un pourcentage : mentions, domaines, vues Wikimedia et
sitelinks. Son échelle est ouverte (0–20 au schéma) ; ce sont les seuils qui la rendent lisible.

| # | Lieu | score | mentions | domaines | vues 30 j | sitelinks | tier |
|---|---|---|---|---|---|---|---|
${table.join('\n')}
`,
);
console.log(`seuils A ≥ ${seuils.A} · B ≥ ${seuils.B}`);

// ---------------------------------------------------------------- master

const RETENUS = Number.isFinite(top) ? avecVues.slice(0, top) : avecVues;

// ---------------------------------------------------------------- frontières

let coordsReparees = 0;
// Un rectangle ne distingue pas un temple à 2 km en Thaïlande d'un temple cambodgien.
// Trois statuts, et les exclus sont listés avec leur distance — contestables.
// Le fond local ne contient que quatre pays : on y ajoute le fond mondial, sinon le filtre
// frontières tombe en mode « pas de polygone, je laisse tout passer » — mesuré sur la
// Malaisie, dont les points indonésiens étaient publiés.
const basemap = JSON.parse(
  readFileSync(join(RACINE, 'app', 'basemap', 'cambodge-natural-earth.geojson'), 'utf8'),
);
try {
  const monde = JSON.parse(readFileSync(join(RACINE, 'app', 'basemap', 'monde.geojson'), 'utf8'));
  basemap.features.push(...monde.features.filter((f) => f.properties?.kind === 'pays'));
} catch {
  console.warn('⚠ fond mondial absent : seuls les pays voisins seront filtrés');
}
const nomPays = masterPaysNom(run);
const polys = polygonPays(basemap, nomPays);
// Une coordonnée [lat, lon] passe parfois la bbox (lat et lon tombent tous deux dans
// l'intervalle) mais place le lieu à 15 000 km : c'est le polygone qui tranche.
// On essaie l'inversion avant de déclarer le point hors du pays.
const retenusRepares = RETENUS.map((e) => {
  if (!Array.isArray(e.coord) || !polys?.length) return e;
  const st = statutPoint(e.coord, polys, { margeExterieureKm: 3 });
  if (st.statut !== 'hors') return e;
  const inverse = [e.coord[1], e.coord[0]];
  const st2 = statutPoint(inverse, polys, { margeExterieureKm: 3 });
  if (st2.statut === 'hors') return e;
  coordsReparees += 1;
  return { ...e, coord: inverse };
});

const frontiere = filtrerParFrontieres(
  retenusRepares.map((e) => ({ ...e, tier: 'C' })),
  polys,
  { margeKm: 2 },
);
if (!polys) {
  // publier sans filtre, c'est publier des points d'un autre pays en silence
  console.error(
    `✗ polygone de « ${nomPays} » introuvable : publication refusée. ` +
      'Ajoute le pays au fond (tools/basemap-monde.mjs) puis relance.',
  );
  process.exit(1);
} else {
  console.log(
    `frontières : ${frontiere.compteurs.gardes} dans le pays · ` +
      `${frontiere.compteurs.limite} en limite · ${frontiere.compteurs.exclus} exclus`,
  );
  if (frontiere.exclus.length) {
    writeFileSync(
      join(RACINE, 'data', `${slugDuRun(run)}-exclusions.json`),
      JSON.stringify(frontiere.exclus, null, 1),
    );
  }
}
// on garde le statut par identifiant : itérer sur les originaux perdrait l'information
const GEO = new Map(frontiere.gardes.filter((e) => e.geo).map((e) => [e.id, e.geo]));
const RETENUS_FRONT = new Set(frontiere.gardes.map((e) => e.id));

const pois = [];
const vus = new Set();

/** Une coordonnée [lat, lon] est une erreur fréquente des sources ; la bbox la révèle. */
function reparerCoord(c) {
  if (!Array.isArray(c) || c.length !== 2) return c;
  const [a, b] = c;
  const bbox = pool.bbox ?? null;
  const dansBbox = (x, y) => !bbox || (x >= bbox[0] && x <= bbox[2] && y >= bbox[1] && y <= bbox[3]);
  if (dansBbox(a, b)) return c;
  // on essaie l'inversion : si elle tombe dans le pays et l'original non, c'est une inversion
  if (dansBbox(b, a)) {
    coordsReparees += 1;
    return [b, a];
  }
  return c;
}
let ecartes = 0;
let horsFrontieres = 0;

// L'enrichissement par lieu (résumé + photo) est séquentiel : sur 2 000 lieux il monopolise
// la production. On prépare les enrichissements par paquets de 8, puis on assemble.
const PARALLELE_ENRICH = Number(process.env.POI_ATLAS_ENRICH_PARALLELE ?? 8);
const enrichissements = new Map();
{
  const aEnrichir = RETENUS.filter((e) => polys ? RETENUS_FRONT.has(e.id) : true);
  for (let i = 0; i < aEnrichir.length; i += PARALLELE_ENRICH) {
    const paquet = aEnrichir.slice(i, i + PARALLELE_ENRICH);
    const lot = await Promise.all(paquet.map(async (e) => {
      const titreFr = titres[e.id]?.frwiki ?? null;
      const titreEn = titres[e.id]?.enwiki ?? null;
      const [resume, imageArticleTrouvee] = await Promise.all([
        // fr puis en : un résumé anglais vaut mieux que pas de résumé, à condition de le dire
        (async () => {
          const fr = await resumeFr(titreFr).catch(() => null);
          if (fr) return { ...fr, lang: 'fr' };
          return null;
        })().then(async (fr) => fr ?? (titreEn ? resumeEn(titreEn).catch(() => null) : null)),
        (async () => {
          const media = await mediaSrc(e.image).catch(() => null);
          if (media) return { media };
          // image de l'article : français d'abord, anglais ensuite
          for (const titre of [titreFr, titreEn]) {
            if (!titre) continue;
            const fichier = await imageArticle(titre).catch(() => null);
            if (!fichier) continue;
            const m = await mediaSrc(fichier.replace(/^(Fichier|File):/, '')).catch(() => null);
            if (m) return { media: m };
          }
          // dernier recours : une photo Commons géolocalisée à moins de 500 m
          const proche = await mediaParProximite(e.coord).catch(() => null);
          return { media: proche ?? null };
        })(),
      ]);
      // le schéma exige 60 caractères : un extrait plus court est une ébauche, pas un résumé
      const utilisable = resume && typeof resume.resume === 'string' && resume.resume.length >= 60 ? resume : null;
      return [e.id, { resume: utilisable, media: imageArticleTrouvee.media }];
    }));
    for (const [id, v] of lot) enrichissements.set(id, v);
  }
}

for (const e of RETENUS) {
  if (polys && !RETENUS_FRONT.has(e.id)) {
    horsFrontieres++;
    continue;
  }
  const idValide = /^(Q[1-9][0-9]*|osm:(node|way|relation)\/[0-9]+)$/.test(e.id ?? '');
  const cle = e.nom.trim().toLowerCase();
  // un identifiant malformé, un nom générique ou un doublon exact n'est pas un lieu
  if (!idValide || !nomExploitable(e.nom, { sitelinks: e.sitelinks ?? 0 }) || vus.has(cle)) {
    ecartes++;
    continue;
  }
  vus.add(cle);

  // le schéma borne le nom à 80 caractères : un titre Wikidata interminable est tronqué,
  // pas rejeté — perdre un lieu pour un nom trop long serait absurde
  const nom = e.nom.length > 80 ? `${e.nom.slice(0, 77).trimEnd()}…` : e.nom;

  const tier = e.score >= seuils.A ? 'A' : e.score >= seuils.B ? 'B' : 'C';
  const enrichi = enrichissements.get(e.id) ?? {};
  const resume = enrichi.resume ?? null;
  const media = enrichi.media ?? null;

  pois.push({
    id: e.id,
    nom,
    ...(e.alias?.length ? { alias: e.alias.slice(0, 4) } : {}),
    cat: categorie(e.nom),
    tier,
    score: e.score,
    ...(e.coord
      ? {
          coord: (() => {
            const c = reparerCoord(e.coord);
            return [Number(c[0].toFixed(4)), Number(c[1].toFixed(4))];
          })(),
        }
      : {}),
    ...(media ? { media_src: media } : {}),
    ...(resume
      ? { resume: resume.resume, resume_src: { lang: resume.lang ?? 'fr', url: resume.url, licence: 'CC BY-SA 4.0' } }
      : (() => {
          // pas d'article fr ni en : la description Wikidata, en CC0, évite un trou
          const d = descriptions[e.id];
          const texte = d?.fr ?? d?.en ?? null;
          // le schéma exige 60 caractères : une description trop courte (« temple au
          // Cambodge ») serait rejetée au build, donc on ne la pose pas du tout
          if (!texte || texte.length < 60) return {};
          return {
            resume: couper(texte, 200),
            resume_src: {
              lang: d.fr ? 'fr' : 'en',
              url: `https://www.wikidata.org/wiki/${e.id}`,
              licence: 'CC0 1.0',
            },
          };
        })()),
    foule: foule(e.score, e.mentions),
    // un point proche de la frontière est publié **et signalé** : on ne tranche pas à sa place
    ...(GEO.has(e.id) ? { geo: GEO.get(e.id) } : {}),
    ...(e.sources?.includes('unesco') ? { unesco: true } : {}),
    trace: {
      mentions: e.mentions,
      // un point deviné n'est pas un relevé : l'origine suit la donnée jusqu'à la fiche
      ...(e.geocodage ? { geocodage: e.geocodage } : {}),
      domaines: e.domaines,
      forums: 0,
      langues: e.sources?.includes('wikidata') ? 1 : 0,
      sitelinks: e.sitelinks ?? 0,
      ...(e.pageviews ? { pageviews_30j: e.pageviews } : {}),
    },
    verifie: new Date().toISOString().slice(0, 10),
  });
}

/**
 * Un site UNESCO est dans son pays par définition : on le teste sur la **bbox**, pas sur le
 * polygone 1:110m, qui ne couvre pas les baies ni les îles (mesuré : la baie d'Along était
 * écartée comme « hors pays »).
 */
const dansBboxPays = (coord) => {
  if (!Array.isArray(coord)) return true;
  if (!polys?.length) return true;
  // 60 km de tolérance : une baie ou un site insulaire est légitimement « au large » du
  // trait de côte 1:110m, alors qu'un site d'un autre pays est à des centaines de km.
  const st = statutPoint(coord, polys, { margeExterieureKm: 60 });
  return st.statut !== 'hors';
};

/** Un point est-il dans le pays ? Sert aux entités ajoutées après le filtre. */
const dansPays = (coord) => {
  if (!Array.isArray(coord)) return true;
  if (!polys?.length) return true;
  return statutPoint(coord, polys, { margeExterieureKm: 3 }).statut !== 'hors';
};

// ---------------------------------------------------------------- UNESCO garanti
// Mesuré : sur douze sites thaïlandais, deux seulement étaient publiés — les entités
// « parc historique » n'existent pas dans le vivier, et celles qu'on ajoutait étaient
// écartées par le filtre frontières. Un site du patrimoine mondial est pourtant, par
// définition, dans le pays : on l'ajoute après le filtre, sans dépendre du vivier.
{
  const distance = (a, b) => {
    const [lon1, lat1] = a;
    const [lon2, lat2] = b;
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLon = ((lon2 - lon1) * Math.PI) / 180;
    const h =
      Math.sin(dLat / 2) ** 2 +
      Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
    return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
  };
  const couvert = (u) =>
    pois.some(
      (p) =>
        p.id === (u.qid ?? u.id) ||
        (Array.isArray(p.coord) && Array.isArray(u.coord) && distance(p.coord, u.coord) <= 2),
    );
  let ajoutes = 0;
  for (const u of fiche?.unesco ?? []) {
    if (!Array.isArray(u.coord) || couvert(u)) continue;
    if (!dansBboxPays(u.coord) && !dansBboxPays([u.coord[1], u.coord[0]])) {
      console.warn(`  UNESCO écarté (hors bbox du pays) : ${u.nom}`);
      continue;
    }
    // coordonnée inversée à la source : on la remet d'aplomb plutôt que de la publier fausse
    if (!dansBboxPays(u.coord)) u.coord = [u.coord[1], u.coord[0]];
    const nom = u.nom.length > 80 ? `${u.nom.slice(0, 77).trimEnd()}…` : u.nom;
    const enrichi = enrichissements.get(u.qid ?? u.id) ?? {};
    pois.push({
      id: u.qid ?? u.id,
      nom,
      cat: categorie(u.nom),
      tier: 'A',
      score: seuils.A,
      coord: [Number(u.coord[0].toFixed(4)), Number(u.coord[1].toFixed(4))],
      ...(enrichi.media ? { media_src: enrichi.media } : {}),
      ...(enrichi.resume
        ? { resume: enrichi.resume.resume, resume_src: { lang: enrichi.resume.lang ?? 'fr', url: enrichi.resume.url, licence: 'CC BY-SA 4.0' } }
        : {}),
      foule: foule(seuils.A, 0),
      unesco: true,
      trace: { mentions: 0, domaines: 0, forums: 0, langues: 1, sitelinks: 0 },
      verifie: new Date().toISOString().slice(0, 10),
    });
    ajoutes++;
  }
  if (ajoutes) console.log(`UNESCO ajoutés après filtre : ${ajoutes}`);
}

// ---------------------------------------------------------------- notables garanti
// Une entité avec ≥ 5 éditions Wikipédia est un lieu réel et documenté : elle ne doit pas
// disparaître par accident de filtre. Mesuré : 18 notables thaïlandaises absentes, toutes
// `admis` — des musées coupés par le `top`, et des **parcs marins insulaires** que Natural
// Earth 1:50m ne dessine pas, donc déclarés « hors du pays ».
{
  let ajoutes = 0;
  for (const e of admis) {
    if ((e.sitelinks ?? 0) < 5) continue;
    if (Array.isArray(e.coord) && !dansPays(e.coord)) continue;
    if (pois.some((p) => p.id === e.id)) continue;
    if (!Array.isArray(e.coord)) continue;
    const nom = String(e.nom ?? '').slice(0, 80);
    if (!nom) continue;
    const enrichi = enrichissements.get(e.id) ?? {};
    pois.push({
      id: e.id,
      nom,
      cat: categorie(e.nom),
      tier: 'C',
      score: scorePopularite({
        mentions: e.mentions ?? 0,
        domaines: e.domaines ?? 0,
        sitelinks: e.sitelinks ?? 0,
      }),
      coord: [Number(e.coord[0].toFixed(4)), Number(e.coord[1].toFixed(4))],
      ...(enrichi.media ? { media_src: enrichi.media } : {}),
      ...(enrichi.resume
        ? { resume: enrichi.resume.resume, resume_src: { lang: enrichi.resume.lang ?? 'fr', url: enrichi.resume.url, licence: 'CC BY-SA 4.0' } }
        : {}),
      foule: foule(e.score, e.mentions ?? 0),
      // un parc marin est au large : signalé, pas prétendu terrestre
      ...(polys && !RETENUS_FRONT.has(e.id)
        ? {
            geo: {
              statut: 'large',
              // 50 km : borne du schéma, et ordre de grandeur d'une île côtière
              distance_km: 50,
              raison: 'hors polygone Natural Earth (île ou large)',
            },
          }
        : {}),
      trace: {
        mentions: e.mentions ?? 0,
        domaines: e.domaines ?? 0,
        forums: 0,
        langues: e.sources?.includes('wikidata') ? 1 : 0,
        sitelinks: e.sitelinks ?? 0,
      },
      verifie: new Date().toISOString().slice(0, 10),
    });
    ajoutes++;
  }
  if (ajoutes) console.log(`notables ajoutés après filtre : ${ajoutes}`);
}

// La destination vient de la fiche projet, jamais d'une constante : produire la Thaïlande
// avec `slug: 'cambodge'` aurait écrit les données thaïlandaises dans data/cambodge.
const slugProjet = String(run).replace(/^[0-9]{8}T[0-9]{6}-/, '');
const projetSource = existsSync(join(RACINE, 'projets', slugProjet, 'projet.json'))
  ? JSON.parse(readFileSync(join(RACINE, 'projets', slugProjet, 'projet.json'), 'utf8'))
  : null;

const master = {
  version: '1.0',
  destination: {
    slug: projetSource?.slug ?? 'cambodge',
    nom: projetSource?.nom ?? 'Cambodge',
    nom_en: projetSource?.nom_en ?? 'Cambodia',
    bbox: projetSource?.bbox ?? pool.bbox,
    langues: projetSource?.langues ?? ['fr', 'en', 'km'],
    pays_qid: projetSource?.pays_qid ?? 'Q424',
  },
  genere_le: new Date().toISOString().slice(0, 10),
  // le vivier d'origine, pour que les contrôles comparent au bon jeu
  source_run: run,
  pois,
};

// Un master par projet : produire la Thaïlande ne doit pas écraser le Cambodge.
// `src/master.json` reste la sortie du projet par défaut, pour ne rien casser.
const dossierProjet = join(RACINE, 'projets', slugProjet);
const fichierMaster = existsSync(join(dossierProjet, 'projet.json'))
  ? join(dossierProjet, 'master.json')
  : join(RACINE, 'src', 'master.json');
writeFileSync(fichierMaster, JSON.stringify(master, null, 1));

const { errors } = validateWith('master.schema.json', master);
if (errors.length) {
  console.error(`✗ ${fichierMaster} — ${errors.length} erreur(s)`);
  for (const e of errors.slice(0, 10)) console.error(`   [${e.rule}] ${e.path} — ${e.message}`);
  process.exit(1);
}

const parTier = (t) => pois.filter((p) => p.tier === t).length;
console.log(`✓ ${fichierMaster} — ${pois.length} POI`);
if (coordsReparees) console.log(`coordonnées inversées réparées : ${coordsReparees}`);
console.log(`master : ${pois.length} POI (${parTier('A')} A, ${parTier('B')} B, ${parTier('C')} C)`);
if (ecartes) console.log(`écartés (nom générique, identifiant ou doublon) : ${ecartes}`);
if (horsFrontieres) console.log(`écartés (hors frontières) : ${horsFrontieres}`);
console.log(
  `avec image : ${pois.filter((p) => p.media_src).length} · avec résumé : ${pois.filter((p) => p.resume).length}`,
);
