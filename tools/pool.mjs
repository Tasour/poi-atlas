/**
 * tools/pool.mjs — vivier de candidats, construit sur des sources structurées.
 *
 * Découverte **entité d'abord** (ADR-0002) : on part de ce que les bases savent, puis la
 * collecte textuelle sert à mesurer la popularité et à révéler ce que les bases ignorent.
 *
 * Sources : Wikidata (types + bbox), OpenStreetMap via Overpass, Wikivoyage, UNESCO.
 * Tout passe par le cache disque : une requête faite n'est jamais refaite.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

export const BBOX_CAMBOGE = [102.3, 10.4, 107.6, 14.7];

export const CLASSES = {
  Q44539: 'temple',
  Q839954: 'site archéologique',
  Q697295: 'temple bouddhique',
  Q570116: 'attraction touristique',
  Q33506: 'musée',
  Q34038: 'cascade',
  Q46169: 'parc national',
  Q40080: 'plage',
  Q4989906: 'monument',
  Q23413: 'forteresse',
  Q22698: 'parc urbain',
};

/** Les trois sites cambodgiens inscrits, et leur année. Vérifiable sur whc.unesco.org. */
// Le QID est celui de l'entité ; le numéro UNESCO est conservé à part, sinon il finit
// comme identifiant de POI et casse le schéma (mesuré : « 1224 » sur Preah Vihear).
export const UNESCO = [
  { id: 'Q163607', ref: 'UNESCO:668', nom: 'Angkor', inscrit: 1992, coord: [103.8333, 13.4333] },
  { id: 'Q45949', ref: 'UNESCO:1224', nom: 'Temple de Preah Vihear', inscrit: 2008, coord: [104.6803, 14.3906] },
  { id: 'Q1924302', ref: 'UNESCO:1532', nom: 'Sambor Prei Kuk', inscrit: 2017, coord: [105.0426, 12.8654] },
];

const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Empreinte courte et stable d'une demande de cache. Le nom du fichier ne peut pas être
 * `wikidata.json` : le premier pays remplirait le cache et **tous les suivants recevraient
 * son vivier** — mesuré : la Malaisie a hérité des 1 003 entités du Cambodge.
 */
function empreinteDe(valeur) {
  return createHash('sha1').update(JSON.stringify(valeur)).digest('hex').slice(0, 12);
}

/**
 * Lit un cache **et vérifie son manifeste**. Un cache dont le périmètre ne correspond pas
 * à la demande est ignoré : une reconstruction coûte moins cher qu'une donnée fausse.
 * @returns {object|null}
 */
function lireCacheValide(fichier, attendu) {
  if (!fichier || !existsSync(fichier)) return null;
  try {
    const doc = JSON.parse(readFileSync(fichier, 'utf8'));
    const m = doc?._manifeste;
    if (!m) return null; // ancien cache, sans manifeste : on ne lui fait pas confiance
    if (m.empreinte !== attendu.empreinte) return null;
    if (JSON.stringify(m.bbox) !== JSON.stringify(attendu.bbox)) return null;
    return doc.donnees ?? null;
  } catch {
    return null;
  }
}

async function requete(url, options, { cache, nom, perimetre = {}, tentatives = 3, timeout = 180000 }) {
  // le périmètre (bbox, pays, sources) fait partie du nom **et** du manifeste
  const empreinte = empreinteDe({ nom, ...perimetre });
  const fichier = cache ? join(cache, `${nom}-${empreinte}.json`) : null;
  const attendu = { empreinte, bbox: perimetre.bbox ?? null };

  const enCache = lireCacheValide(fichier, attendu);
  if (enCache) return enCache;

  let derniere = null;
  for (let i = 1; i <= tentatives; i++) {
    try {
      const r = await fetch(url, { ...options, signal: AbortSignal.timeout(timeout) });
      if (!r.ok) {
        derniere = new Error(`HTTP ${r.status}`);
        if (r.status !== 429 && r.status < 500) break;
      } else {
        const texte = await r.text();
        const donnees = JSON.parse(texte);
        if (fichier) {
          mkdirSync(cache, { recursive: true });
          writeFileSync(
            fichier,
            JSON.stringify({
              _manifeste: {
                version: 2,
                nom,
                empreinte,
                bbox: perimetre.bbox ?? null,
                pays_qid: perimetre.pays_qid ?? null,
                construit: new Date().toISOString(),
                url,
              },
              donnees,
            }),
          );
        }
        return donnees;
      }
    } catch (e) {
      derniere = e;
    }
    await attendre(1000 * 2 ** (i - 1));
  }
  throw derniere ?? new Error('échec inconnu');
}

// ---------------------------------------------------------------- identité

/**
 * Complète les entités qui portent un QID : nombre d'éditions Wikipédia, image, libellé.
 *
 * Pourquoi ici et pas par SPARQL : mesuré, la requête SPARQL groupée renvoie HTTP 500 sur un
 * grand pays et la version par classe pend plusieurs minutes. `wbgetentities` est une API
 * d'action classique, 50 identifiants par appel, et répond en une seconde.
 *
 * Sans sitelinks, aucune entité ne peut prétendre à A ou B : c'est ce qui a produit une carte
 * thaïlandaise à 828 tier C sur 834.
 */
export async function enrichirIdentites(entites, { cache = null, langues = 'fr,en' } = {}) {
  const avecQid = entites.filter((e) => String(e.id).startsWith('Q') || e.qid);
  const ids = [...new Set(avecQid.map((e) => e.qid ?? e.id))];
  if (!ids.length) return entites;

  const parQid = new Map();
  for (let i = 0; i < ids.length; i += 50) {
    const lot = ids.slice(i, i + 50);
    const url =
      'https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=sitelinks|claims|labels' +
      `&languages=${langues}&ids=${lot.join('|')}`;
    try {
      const doc = await requete(url, { headers: { 'user-agent': 'poi-atlas/0.1 (+https://github.com/Tasour/poi-atlas)' } }, {
        cache,
        nom: 'identites',
        perimetre: { bbox: lot },
        timeout: 30000,
      });
      for (const [qid, ent] of Object.entries(doc.entities ?? {})) {
        const image = ent.claims?.P18?.[0]?.mainsnak?.datavalue?.value ?? null;
        const labelFr = ent.labels?.fr?.value ?? ent.labels?.en?.value ?? null;
        parQid.set(qid, {
          sitelinks: Object.keys(ent.sitelinks ?? {}).length,
          image: image ? decodeURIComponent(String(image).replace(/ /g, '_')) : null,
          label: labelFr,
        });
      }
    } catch {
      /* un lot en échec ne doit pas annuler les autres */
    }
  }

  return entites.map((e) => {
    const qid = e.qid ?? (String(e.id).startsWith('Q') ? e.id : null);
    const info = qid ? parQid.get(qid) : null;
    if (!info) return e;
    return {
      ...e,
      qid,
      sitelinks: Math.max(e.sitelinks ?? 0, info.sitelinks ?? 0),
      image: e.image ?? info.image ?? null,
      nom: e.nom && e.nom.length > 3 ? e.nom : (info.label ?? e.nom),
    };
  });
}

// ---------------------------------------------------------------- sources

/**
 * Wikidata : types retenus (sous-classes incluses), **pays demandé**, avec coordonnées.
 *
 * Le pays était codé en dur (`wd:Q424`, Cambodge) : la Malaisie recevait le vivier
 * cambodgien, 100 % exclu par sa bbox. Le QID fait désormais partie de la requête.
 */
function requeteSparqlPour(valeurs, paysQid, languesCsv) {
  const langues = String(languesCsv ?? 'fr,en').split(',').join('","');
  return `
SELECT ?item ?itemLabel ?coord ?image ?sitelinks ?frwiki ?enwiki WHERE {
  VALUES ?racine { ${valeurs} }
  ?item wdt:P31/wdt:P279* ?racine .
  ?item wdt:P17 wd:${paysQid} ; wdt:P625 ?coord .
  ?item wikibase:sitelinks ?sitelinks . FILTER(?sitelinks >= 1)
  OPTIONAL { ?item wdt:P18 ?image }
  OPTIONAL { ?frwiki schema:about ?item ; schema:isPartOf <https://fr.wikipedia.org/> . }
  OPTIONAL { ?enwiki schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> . }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "${langues}", "fr,en". }
}
LIMIT 2000`;
}

export async function depuisWikidata({ cache, bbox = BBOX_CAMBOGE, pays_qid = 'Q424' }) {
  const valeurs = Object.keys(CLASSES).map((q) => `wd:${q}`).join(' ');
  // la langue des libellés suit le pays : le khmer n'aide pas pour la Malaisie
  const langues = String(process.env.POI_ATLAS_LANGUES ?? 'fr,en');
  const requeteClasse = (ids) => requeteSparqlPour(ids, pays_qid, langues);

  const enTete = {
    headers: { 'user-agent': 'poi-atlas/0.1 (+https://github.com/Tasour/poi-atlas)', accept: 'application/sparql-results+json' },
  };

  // Une requête **par classe**, jamais une requête groupée : mesuré, la version groupée
  // (11 classes + P279* + libellés + 3 000 lignes) renvoie HTTP 500 ou pend plusieurs minutes
  // sur un grand pays. Onze requêtes légères, mises en cache séparément, sont reprenables.
  const parClasse = Object.keys(CLASSES);
  const bindings = [];
  const echecs = [];
  for (const q of parClasse) {
    try {
      const docClasse = await requete(
        'https://query.wikidata.org/sparql?format=json&query=' +
          encodeURIComponent(requeteClasse(`wd:${q}`)),
        enTete,
        { cache, nom: `wikidata-${q}`, perimetre: { bbox, pays_qid }, timeout: 60000, tentatives: 2 },
      );
      bindings.push(...(docClasse.results?.bindings ?? []));
    } catch (e) {
      echecs.push({ classe: q, message: e.message });
    }
  }

  if (!bindings.length && echecs.length === parClasse.length) {
    throw new Error(`Wikidata indisponible (${echecs.length} classes en échec) : ${echecs[0]?.message}`);
  }
  if (echecs.length) process.env.POI_ATLAS_WIKIDATA_ECHECS = JSON.stringify(echecs);

  const doc = { results: { bindings } };

  // une même entité peut ressortir de plusieurs classes (P279* se recouvre) et de plusieurs
  // éditions : on dédoublonne par identifiant, sinon « palais royal » apparaît 4 fois
  const parId = new Map();
  for (const b of doc.results?.bindings ?? []) {
    const id = b.item.value.split('/').pop();
    if (parId.has(id)) continue;
    parId.set(id, b);
  }

  return [...parId.values()].map((b) => {
    const m = b.coord.value.match(/Point\(([-\d.]+) ([-\d.]+)\)/);
    return {
      id: b.item.value.split('/').pop(),
      nom: b.itemLabel?.value ?? b.item.value.split('/').pop(),
      source: 'wikidata',
      coord: m ? [Number(m[1]), Number(m[2])] : null,
      image: b.image?.value ? decodeURIComponent(b.image.value.split('/').pop()) : null,
      sitelinks: Number(b.sitelinks?.value ?? 0),
      // les libellés alternatifs portent les variantes orthographiques : « Angkor Wat »
      // à côté de « Angkor Vat ». Sans eux, le gazetteer rate la moitié des mentions.
      alias: b.alias?.value ? b.alias.value.split('|').filter(Boolean) : [],
      frwiki: b.frwiki?.value ? decodeURIComponent(b.frwiki.value.split('/wiki/')[1] ?? '').replace(/_/g, ' ') : null,
      enwiki: b.enwiki?.value ? decodeURIComponent(b.enwiki.value.split('/wiki/')[1] ?? '').replace(/_/g, ' ') : null,
    };
  });
}

/** Overpass : ce que les contributeurs OSM cartographient vraiment sur le terrain. */
/** Étiquettes OSM qui suffisent à faire un lieu de voyage. */
export function etiquetteSolide(tags = {}) {
  if (tags.historic) return 'historic';
  if (tags.waterway === 'waterfall') return 'waterfall';
  if (tags.tourism === 'museum' || tags.tourism === 'viewpoint') return 'tourism';
  if (tags.natural) return 'natural';
  if (tags.leisure === 'park' || tags.leisure === 'nature_reserve') return 'leisure';
  if (tags.amenity === 'place_of_worship') return 'worship';
  // « attraction » posé sur un garage ou une boutique existe : sans wikidata ni historic,
  // ce n'est pas une preuve
  if (tags.tourism === 'attraction' && tags.wikidata) return 'attraction+wikidata';
  return null;
}

export async function depuisOverpass({ cache, bbox = BBOX_CAMBOGE }) {
  const [o, s, e, n] = bbox;
  const corps = `[out:json][timeout:120];
(
  nwr["historic"~"^(archaeological_site|temple|ruins|monument|castle|memorial)$"]["name"](${s},${o},${n},${e});
  nwr["waterway"="waterfall"]["name"](${s},${o},${n},${e});
  nwr["tourism"~"^(attraction|viewpoint|museum)$"]["name"](${s},${o},${n},${e});
);
out center tags 2000;`;
  const doc = await requete(
    'https://overpass-api.de/api/interpreter',
    { method: 'POST', headers: { 'user-agent': 'poi-atlas/0.1 (+https://github.com/Tasour/poi-atlas)' }, body: 'data=' + encodeURIComponent(corps) },
    { cache, nom: 'overpass', perimetre: { bbox } },
  );
  return (doc.elements ?? [])
    .filter((x) => x.tags?.name && etiquetteSolide(x.tags))
    .map((x) => ({
      id: x.tags.wikidata ? x.tags.wikidata : `osm:${x.type}/${x.id}`,
      nom: x.tags.name,
      source: 'osm',
      coord: x.center ? [x.center.lon, x.center.lat] : x.lon !== undefined ? [x.lon, x.lat] : null,
      qid: x.tags.wikidata ?? null,
      wikidata: Boolean(x.tags.wikidata),
    }));
}

/** Wikivoyage : les listes « À voir » et « À faire », en français et en anglais. */
export async function depuisWikivoyage({ cache }) {
  const resultats = [];
  for (const [langue, page] of [
    ['fr', 'Cambodge'],
    ['en', 'Cambodia'],
  ]) {
    const url =
      `https://${langue}.wikivoyage.org/w/api.php?action=parse&page=${page}` +
      '&prop=text&format=json&formatversion=2&redirects=1';
    let doc;
    try {
      doc = await requete(url, { headers: { 'user-agent': 'poi-atlas/0.1 (+https://github.com/Tasour/poi-atlas)' } }, { cache, nom: `wikivoyage-${langue}` });
    } catch {
      continue; // une langue indisponible ne doit pas annuler l'autre
    }
    const html = doc.parse?.text ?? '';
    // Wikivoyage rend chaque listing en « vcard » avec son nom dans un « fn »
    for (const bloc of html.matchAll(/<div[^>]*class="[^"]*\bvcard\b[^"]*"[\s\S]*?<\/div>/gi)) {
      const nom = bloc[0].match(/class="[^"]*\bfn\b[^"]*"[^>]*>([^<]{2,80})</i)?.[1];
      if (!nom) continue;
      resultats.push({
        id: `wikivoyage:${langue}:${nom.trim().toLowerCase().replace(/\s+/g, '-')}`,
        nom: decoder(nom.trim()),
        source: 'wikivoyage',
        coord: null,
        langue,
      });
    }
  }
  return resultats;
}

const decoder = (s) =>
  s
    .replace(/&amp;/g, '&')
    .replace(/&#0?39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&nbsp;/g, ' ')
    .replace(/&eacute;/g, 'é')
    .replace(/&agrave;/g, 'à');

// ---------------------------------------------------------------- fusion

/** Nom comparable : sans accents, sans article, sans ponctuation. */
export function nomComparable(nom) {
  return String(nom ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/^(le|la|les|the|un|une)\s+/, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const distanceM = (a, b) => {
  if (!a || !b) return Infinity;
  const R = 6371000;
  const rad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * rad;
  const dLon = (b[0] - a[0]) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};

/**
 * Fusionne les candidats de toutes les sources. Fonction **pure**.
 *
 * Règles, dans cet ordre :
 *   1. même QID → même entité (la plus fiable) ;
 *   2. même nom comparable **et** moins de 500 m → même entité ;
 *   3. sinon, deux candidats distincts.
 * Un candidat sans coordonnée ne peut pas être fusionné par proximité : il reste séparé
 * et porte la raison, plutôt que d'être rattaché au hasard.
 */
export function fusionner(candidats) {
  const parQid = new Map();
  const fusionnes = [];

  for (const c of candidats) {
    const qid = c.qid ?? (c.id?.startsWith('Q') ? c.id : null);
    if (qid && parQid.has(qid)) {
      const existant = parQid.get(qid);
      existant.sources.add(c.source);
      existant.image ??= c.image ?? null;
      existant.coord ??= c.coord ?? null;
      existing_candidat_nom(existant, c);
      continue;
    }
    const entite = {
      id: qid ?? c.id,
      nom: c.nom,
      coord: c.coord ?? null,
      image: c.image ?? null,
      sources: new Set([c.source]),
      alias: new Set(c.alias ?? []),
      sitelinks: c.sitelinks ?? 0,
      wikidata: Boolean(qid),
      langue: c.langue ?? null,
    };
    if (qid) parQid.set(qid, entite);
    fusionnes.push(entite);
  }

  // seconde passe : proximité + nom comparable
  const resultat = [];
  for (const e of fusionnes) {
    const jumeau = resultat.find(
      (r) =>
        nomComparable(r.nom) === nomComparable(e.nom) && distanceM(r.coord, e.coord) < 500,
    );
    if (jumeau) {
      for (const s of e.sources) jumeau.sources.add(s);
      jumeau.image ??= e.image;
      jumeau.coord ??= e.coord;
      jumeau.sitelinks = Math.max(jumeau.sitelinks, e.sitelinks);
      if (nomComparable(e.nom) !== nomComparable(jumeau.nom)) jumeau.alias.add(e.nom);
      continue;
    }
    resultat.push(e);
  }

  return resultat.map((e) => ({
    ...e,
    sources: [...e.sources].sort(),
    alias: [...e.alias],
  }));
}

function existing_candidat_nom(existant, c) {
  if (nomComparable(c.nom) !== nomComparable(existant.nom)) existant.alias.add(c.nom);
}

/**
 * Similarité de deux noms : jetons communs, et préfixe. « Angkor Wat » et « Angkor Vat »
 * doivent se rejoindre ; « Ta Prohm » et « Banteay Kdei » non.
 */
/** Distance d'édition : « Wat » et « Vat » sont à 1, « Angkor » et « Banteay » à 7. */
export function distanceEdition(a, b) {
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  let precedente = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const courante = [i];
    for (let j = 1; j <= n; j++) {
      courante[j] = Math.min(
        precedente[j] + 1,
        courante[j - 1] + 1,
        precedente[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    precedente = courante;
  }
  return precedente[n];
}

export function nomsProches(a, b) {
  const ja = new Set(nomComparable(a).split(' ').filter((x) => x.length > 1));
  const jb = new Set(nomComparable(b).split(' ').filter((x) => x.length > 1));
  if (!ja.size || !jb.size) return false;
  // deux jetons se correspondent à une faute près : « Wat » / « Vat », « Bayon » / « Bayonn »
  const correspond = (x, y) => x === y || (x.length >= 3 && y.length >= 3 && distanceEdition(x, y) <= 1);
  let communs = 0;
  for (const t of ja) if ([...jb].some((u) => correspond(t, u))) communs++;
  const jaccard = communs / (ja.size + jb.size - communs);
  if (jaccard >= 0.5) return true;
  const [court, long] = nomComparable(a).length < nomComparable(b).length
    ? [nomComparable(a), nomComparable(b)]
    : [nomComparable(b), nomComparable(a)];
  return court.length >= 6 && long.startsWith(court);
}

/**
 * Fusionne les candidats Wikivoyage dans l'entité de base la plus proche.
 *
 * Les listings Wikivoyage arrivent avec des graphies libres (« Angkor Wat », « Musée
 * National », « killing fields ») alors que les bases écrivent « Angkor Vat ». Sans ce
 * passage, la carte publie deux fois le même lieu — mesuré : 36 fiches A+B sans image,
 * dont plusieurs doublons.
 */
const DESCRIPTIF = /\b(fields?|street|market|museum|palace|train|bridge|temple|beach|island|waterfall|park|stupa)\b/i;

export function fusionnerWikivoyage(entites, { rayonM = 1500, rayonDescriptifM = 120 } = {}) {
  const base = entites.filter((e) => !(e.sources ?? []).includes('wikivoyage') || (e.sources ?? []).length > 1);
  const seulementWiki = entites.filter((e) => (e.sources ?? []).length === 1 && e.sources.includes('wikivoyage'));
  const fusionnes = [];

  for (const w of seulementWiki) {
    const cible = base.find((b) => {
      if (!b.coord || !w.coord) return false;
      const d = distanceEntre(b.coord, w.coord);
      if (d <= rayonM && nomsProches(b.nom, w.nom)) return true;
      // « killing fields » et « Choeung Ek Skull Stupa » ne partagent aucun mot mais sont
      // à 44 m : un nom descriptif à moins de 120 m décrit le même lieu
      return d <= rayonDescriptifM && DESCRIPTIF.test(w.nom);
    });
    if (!cible) {
      fusionnes.push(w);
      continue;
    }
    // l'alias peut être un Set (passage interne) ou un tableau (entité déjà construite)
    if (nomComparable(cible.nom) !== nomComparable(w.nom)) {
      if (cible.alias instanceof Set) cible.alias.add(w.nom);
      else cible.alias = [...new Set([...(cible.alias ?? []), w.nom])];
    }
    if (!cible.sources.includes('wikivoyage')) cible.sources.push('wikivoyage');
    cible.image ??= w.image ?? null;
  }

  return [...base, ...fusionnes];
}

const distanceEntre = (a, b) => {
  const R = 6371000;
  const rad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * rad;
  const dLon = (b[0] - a[0]) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};

/** Admet ou exclut un candidat, avec la raison. Fonction pure. */
export function admission(entite, { bbox = BBOX_CAMBOGE, minSources = 1 } = {}) {
  if (!entite.coord) return { statut: 'exclu', raison: 'sans coordonnée' };
  const [lon, lat] = entite.coord;
  const [o, s, e, n] = bbox;
  if (lon < o || lon > e || lat < s || lat > n) return { statut: 'exclu', raison: 'hors de la bbox' };
  if (entite.sources.length < minSources) return { statut: 'exclu', raison: 'moins de 2 domaines indépendants' };
  if (!entite.nom || entite.nom.length < 2) return { statut: 'exclu', raison: 'nom inexploitable' };
  return { statut: 'admis', raison: null };
}

/**
 * Listings Wikivoyage « Voir » et « Faire » : ce sont les lieux qu'un voyageur regrette de
 * ne pas avoir vus, et les bases ne les connaissent pas toujours (galeries, ateliers,
 * marchés locaux). On les admet avec une coordonnée quand le wiki en donne une, sinon par
 * géocodage — et on écarte ceux qui ne sont pas des lieux.
 */
const PAS_UN_LIEU = /\b(restaurant|h[oô]tel|guesthouse|bar|pub|boutique|magasin|shopping|spa|massage|agence|location de|dormir|manger|boire|achat)\b/i;

export async function depuisWikivoyageLieux({ cache, nomPays = 'Cambodge', geocoder = null } = {}) {
  const { listingsLieu } = await import('./wikivoyage.mjs');
  const { listings: trouves } = await listingsLieu({
    slug: 'cambodge',
    cache: cache ? join(cache, '..', 'wikivoyage') : null,
  });

  const candidats = [];
  for (const l of trouves) {
    // un restaurant ou une boutique n'est pas un point d'intérêt de voyage
    if (PAS_UN_LIEU.test(`${l.nom} ${l.description ?? ''}`)) continue;

    let coord = l.lat && l.lon ? [l.lon, l.lat] : null;
    let origine = 'wikivoyage';

    if (!coord && geocoder) {
      const r = await geocoder(l.nom, { pays: nomPays, cache });
      if (r) {
        coord = r.coord;
        origine = 'nominatim';
      }
    }
    if (!coord) continue;

    // les titres de section laissent des deux-points traînants : « Le Bayon : »
    const nom = String(l.nom).replace(/\s*[:·–—-]+\s*$/, '').trim();

    candidats.push({
      id: `osm:node/${Math.abs(parseInt(createHash('sha1').update(nom).digest('hex').slice(0, 8), 16))}`,
      nom,
      source: 'wikivoyage',
      coord,
      description: l.description ?? null,
      // on garde la trace de l'origine pour ne pas faire passer un géocodage pour un relevé
      geocodage: origine === 'nominatim' ? 'nominatim' : null,
    });
  }
  return candidats;
}

/**
 * Titres des articles Wikipédia **en khmer** pour les entités notables.
 *
 * Aucun Wikivoyage khmer n'existe (km.wikivoyage.org renvoie 404), mais km.wikipedia
 * possède les articles des temples. Sans corpus khmer, des lieux entiers peuvent manquer —
 * c'est le dernier angle mort du certificat.
 */
export async function titresLocaux({ ids, langue = 'km', cache, limite = 200 }) {
  const fichier = cache ? join(cache, `titres-${langue}.json`) : null;
  const table = fichier && existsSync(fichier) ? JSON.parse(readFileSync(fichier, 'utf8')) : {};
  const manquants = ids.filter((id) => !(id in table));

  for (let i = 0; i < manquants.length; i += 50) {
    const lot = manquants.slice(i, i + 50);
    const url =
      'https://www.wikidata.org/w/api.php?action=wbgetentities&props=sitelinks' +
      `&sitefilter=${langue}wiki` +
      `&ids=${lot.join('|')}&format=json&origin=*`;
    try {
      const r = await fetch(url, {
        headers: { 'user-agent': 'poi-atlas/0.1 (+https://github.com/Tasour/poi-atlas)' },
        signal: AbortSignal.timeout(25000),
      });
      const doc = await r.json();
      for (const [qid, ent] of Object.entries(doc.entities ?? {})) {
        table[qid] = ent.sitelinks?.[`${langue}wiki`]?.title ?? null;
      }
      for (const id of lot) if (!(id in table)) table[id] = null;
    } catch {
      /* on garde ce qu'on a */
    }
  }

  if (fichier) {
    mkdirSync(cache, { recursive: true });
    writeFileSync(fichier, JSON.stringify(table));
  }

  return Object.entries(table)
    .filter(([, titre]) => titre)
    .slice(0, limite)
    .map(([id, titre]) => ({ id, titre }));
}

/** Construit le vivier complet et l'écrit. I/O : à appeler depuis un script. */
export async function construirePool({
  cache,
  bbox = BBOX_CAMBOGE,
  pays_qid = 'Q424',
  langues = 'fr,en',
  sources = ['wikidata', 'overpass'],
  fiche = null,
} = {}) {
  process.env.POI_ATLAS_LANGUES = langues;

  // En test, le vivier ne doit pas dépendre du réseau : les sources distantes sont ignorées
  // et seuls les repères locaux (UNESCO) restent. Sans cela, une campagne de test attend
  // 200 s de requêtes Wikidata par classe et fait expirer les tests.
  const sourcesEffectives =
    process.env.POI_ATLAS_POOL_HORS_LIGNE === '1'
      ? sources.filter((x) => !['wikidata', 'overpass'].includes(x))
      : sources;
  const bruts = [];
  const erreurs = [];
  const chargeurs = {
    wikidata: () => depuisWikidata({ cache, bbox, pays_qid }),
    overpass: () => depuisOverpass({ cache, bbox }),
    wikivoyage: () =>
      depuisWikivoyageLieux({ cache, geocoder: (nom, o) => import('./geocoder.mjs').then((g) => g.geocoder(nom, o)) }),
  };

  for (const nom of sourcesEffectives) {
    try {
      const lot = await chargeurs[nom]();
      bruts.push(...lot);
    } catch (e) {
      // une source indisponible ne doit pas annuler le vivier
      erreurs.push({ source: nom, message: e.message });
    }
  }

  // Les sites UNESCO du pays sont injectés d'autorité : ce sont les seuls lieux dont
  // l'absence est un échec mesurable. Mesuré : les six sites thaïlandais étaient absents
  // du vivier (classes P31 non couvertes), donc le certificat affichait « 0/6 ».
  const unescoPays = (fiche?.unesco?.length ? fiche.unesco : UNESCO).map((u) => ({
    id: u.id ?? u.qid,
    nom: u.nom,
    source: 'unesco',
    coord: u.coord ?? null,
    qid: u.id ?? u.qid,
  }));
  for (const u of unescoPays) {
    if (!bruts.some((b) => b.id === u.id)) bruts.push(u);
  }

  const premiere = fusionner(bruts);
  // les graphies libres de Wikivoyage rejoignent l'entité des bases la plus proche
  const fusionnes = fusionnerWikivoyage(
    premiere.map((e) => ({ ...e, alias: new Set(e.alias), sources: [...e.sources] })),
  );
  // notoriété : sitelinks et image pour toute entité identifiée, via l'API d'action
  const identifies = await enrichirIdentites(fusionnes, { cache, langues });

  const avecStatut = identifies.map((e) => ({
    ...e,
    alias: [...(e.alias ?? [])],
    ...admission(e, { bbox }),
  }));

  // Invariants vérifiés avant toute requête : un vivier vide ou incohérent ne doit pas
  // lancer un crawl de 2 000 pages. Mesure : la Malaisie a crawlée 2 233 pages sur un
  // vivier dont 100 % des entités étaient exclues pour la même raison.
  const admis = avecStatut.filter((e) => e.statut === 'admis');
  const raisons = {};
  for (const e of avecStatut) {
    if (e.statut === 'admis') continue;
    raisons[e.raison ?? 'inconnu'] = (raisons[e.raison ?? 'inconnu'] ?? 0) + 1;
  }
  const total = avecStatut.length;
  const [raisonDominante, compteDominant] = Object.entries(raisons).sort((a, b) => b[1] - a[1])[0] ?? [null, 0];

  const problemes = [];
  if (total > 0 && admis.length === 0) {
    problemes.push({
      code: 'vivier_vide',
      message: `0 entité admise sur ${total} — ${raisonDominante ?? 'aucune raison'}`,
    });
  }
  if (total > 0 && compteDominant / total > 0.95 && raisonDominante) {
    problemes.push({
      code: 'vivier_incoherent',
      message: `${Math.round((compteDominant / total) * 100)} % des entités exclues pour « ${raisonDominante} » — périmètre probablement faux`,
    });
  }
  const sansCoord = admis.filter((e) => !Array.isArray(e.coord)).length;
  if (admis.length && sansCoord / admis.length > 0.5) {
    problemes.push({
      code: 'vivier_sans_coordonnees',
      message: `${sansCoord}/${admis.length} entités admises sans coordonnées`,
    });
  }

  return {
    bbox,
    admis: admis.length,
    problemes,
    construit: new Date().toISOString(),
    // le nom affiché est celui de la source, pas celui du chargeur (overpass → osm)
    sources: sources.map((s) => ({
      nom: s === 'overpass' ? 'osm' : s,
      bruts: bruts.filter((b) => b.source === (s === 'overpass' ? 'osm' : s)).length,
    })),
    erreurs,
    total: avecStatut.length,
    admis: avecStatut.filter((e) => e.statut === 'admis').length,
    exclus: avecStatut.filter((e) => e.statut === 'exclu').length,
    entites: avecStatut,
  };
}

export function ecrirePool(dossier, pool) {
  mkdirSync(dossier, { recursive: true });
  const fichier = join(dossier, 'pool.json');
  writeFileSync(fichier, JSON.stringify(pool, null, 1));
  return fichier;
}
