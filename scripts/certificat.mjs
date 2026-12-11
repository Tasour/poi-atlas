#!/usr/bin/env node
/**
 * scripts/certificat.mjs — « la carte est-elle complète ? » avec une réponse vérifiable.
 *
 * L'exhaustivité du monde n'est pas prouvable. Ce qui l'est : la complétude contre des
 * références nommées (UNESCO, listings Wikivoyage, notoriété Wikipédia), et la **saturation**
 * du corpus. Le certificat est vert ou rouge ; aucune ligne n'est décorative.
 *
 *   node scripts/certificat.mjs --run <id>
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { listingsLieu } from '../tools/wikivoyage.mjs';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (nom, defaut) => {
  const i = process.argv.indexOf(`--${nom}`);
  return i === -1 ? defaut : process.argv[i + 1];
};

const norm = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/^(le |la |les |the )/, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Deux noms désignent-ils le même lieu ? Préfixe commun suffisant, jamais exact-only. */
export function memeLieu(a, b) {
  const x = norm(a);
  const y = norm(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const court = x.length < y.length ? x : y;
  const long = x.length < y.length ? y : x;
  return court.length >= 6 && long.startsWith(court);
}

export const UNESCO = {
  cambodge: [
    { nom: 'Angkor', inscrit: 1992 },
    { nom: 'Preah Vihear', inscrit: 2008 },
    { nom: 'Sambor Prei Kuk', inscrit: 2017 },
  ],
};

/**
 * Calcule le certificat. Fonction **pure** vis-à-vis des fichiers qu'on lui passe.
 */
export function calculerCertificat({ master, pool, listings = [], saturation = null, khmer = null, slug = 'cambodge', fiche = null }) {
  const pois = master.pois ?? [];
  const lignes = [];
  const admis = (pool?.entites ?? []).filter((e) => e.statut === 'admis');
  const publie = (id, nom) => pois.some((p) => p.id === id || memeLieu(p.nom, nom));

  // --- ce qui dépend de notre travail : bloquant
  // La liste UNESCO vient de la **fiche du projet** (résolue depuis Wikidata), pas d'une
  // table codée en dur qui ne connaissait que le Cambodge : la Thaïlande affichait « 0/0 ».
  const unesco = (fiche?.unesco?.length ? fiche.unesco : UNESCO[slug]) ?? [];
  // Un site UNESCO peut être publié sous un autre identifiant (souvent `osm:…`) : le
  // certifier par QID seul affichait « 0/6 » alors qu'Ayutthaya et Ban Chiang étaient sur
  // la carte. On accepte donc l'identifiant **ou** un nom qui se correspond.
  // Un site UNESCO est « couvert » si un POI publié porte son identifiant, porte son nom,
  // ou se trouve à moins de 2 km de sa coordonnée. Le troisième critère est celui qui
  // compte : le vivier contient souvent le temple voisin, pas l'entité « parc historique »,
  // et exiger l'identifiant affichait « 0/12 » alors qu'Ayutthaya était sur la carte.
  const distanceKm = (a, b) => {
    const [lon1, lat1] = a;
    const [lon2, lat2] = b;
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLon = ((lon2 - lon1) * Math.PI) / 180;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
    return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
  };
  const unescoTrouves = unesco.filter(
    (u) =>
      publie(u.id ?? u.qid ?? null, u.nom) ||
      (Array.isArray(u.coord) && pois.some((p) => Array.isArray(p.coord) && distanceKm(p.coord, u.coord) <= 2)),
  );
  lignes.push({
    id: 'unesco',
    bloquant: true,
    libelle: 'Sites UNESCO sur la carte',
    valeur: `${unescoTrouves.length}/${unesco.length}`,
    ok: unescoTrouves.length === unesco.length,
    detail: unesco.filter((u) => !unescoTrouves.includes(u)).map((u) => `absent : ${u.nom}`),
  });

  const notables = admis.filter((e) => (e.sitelinks ?? 0) >= 5);
  const notablesPresents = notables.filter((e) => publie(e.id, e.nom));
  lignes.push({
    id: 'notoriete',
    bloquant: true,
    libelle: 'Entités notables du vivier publiées',
    valeur: `${notablesPresents.length}/${notables.length}`,
    ok: notables.length > 0 && notablesPresents.length === notables.length,
    // une absence silencieuse est un défaut : chaque notable manquante porte son motif
    detail: notables
      .filter((e) => !notablesPresents.includes(e))
      .slice(0, 20)
      .map((e) => `absente : ${e.nom} (${e.id}, ${e.sitelinks ?? 0} éditions)`),
  });

  const gain = saturation?.gain ?? null;
  lignes.push({
    id: 'saturation',
    // Mesure du corpus, pas de notre travail : elle informe, elle ne bloque pas le label.
    // Avec 100 à 400 lieux, une pente par page ne peut pas atteindre un R² élevé — la ligne
    // resterait rouge après 3 000 pages, ce qui décourage une collecte utile.
    bloquant: false,
    libelle: 'Saturation du corpus (candidats notables)',
    valeur:
      gain === null
        ? 'non mesurée'
        : `${gain >= 0 ? '+' : ''}${gain.toFixed(1)} lieux / 100 pages sur ${saturation.fenetre} pages` +
          (saturation.pages ? ` (${saturation.pages} pages collectées)` : '') +
          (saturation.converge ? ' — convergé' : ' — non convergent'),
    ok: gain !== null && gain < 2,
    detail:
      gain === null
        ? ['le run ne porte pas de mesure de saturation (fenêtre plus longue que la collecte)']
        : [],
  });

  const ab = pois.filter((p) => p.tier === 'A' || p.tier === 'B');
  const avecCoord = ab.filter((p) => p.coord);
  const tauxCoord = ab.length ? avecCoord.length / ab.length : 1;
  lignes.push({
    id: 'coordonnees',
    bloquant: true,
    libelle: 'Fiches A+B géolocalisées',
    valeur: `${avecCoord.length}/${ab.length} (${Math.round(tauxCoord * 100)} %)`,
    ok: tauxCoord >= 0.999,
    detail: ab.filter((p) => !p.coord).slice(0, 10).map((p) => `sans coordonnée : ${p.nom}`),
  });

  // --- ce qui dépend des sources : avertissement, jamais bloquant
  const avecImage = ab.filter((p) => p.media_src);
  const tauxImage = ab.length ? avecImage.length / ab.length : 1;
  lignes.push({
    id: 'images',
    bloquant: false,
    libelle: 'Fiches A+B avec image attribuée',
    valeur: `${avecImage.length}/${ab.length} (${Math.round(tauxImage * 100)} %)`,
    ok: tauxImage >= 0.7,
    detail: ab.filter((p) => !p.media_src).slice(0, 10).map((p) => `sans image sur Commons : ${p.nom}`),
  });

  // Référence : ce que les BASES savent (Wikidata, OSM, UNESCO), jamais les entités
  // Wikivoyage qu'on vient d'ajouter au vivier — sinon on se note sur sa propre entrée.
  const admisBases = admis.filter((e) => !(e.sources ?? []).includes('wikivoyage'));

  // Les listings Wikivoyage incluent des restaurants et des galeries qui n'ont pas leur
  // place dans un atlas de POI : on mesure la couverture de ceux que les bases connaissent,
  // et on compte les autres comme angle mort des sources.
  const listingsDansVivier = listings.filter((l) => admisBases.some((e) => memeLieu(e.nom, l.nom)));
  const listingsCouverts = listingsDansVivier.filter((l) => pois.some((p) => memeLieu(p.nom, l.nom)));
  const tauxListings = listingsDansVivier.length ? listingsCouverts.length / listingsDansVivier.length : 1;
  lignes.push({
    id: 'wikivoyage',
    bloquant: false,
    libelle: 'Listings Wikivoyage présents dans le vivier, et publiés',
    valeur: `${listingsCouverts.length}/${listingsDansVivier.length} (${Math.round(tauxListings * 100)} %)`,
    ok: tauxListings >= 0.95,
    detail: listingsDansVivier
      .filter((l) => !listingsCouverts.includes(l))
      .slice(0, 10)
      .map((l) => `manquant : ${l.nom}`),
  });

  const sansCoord = admis.filter((e) => !e.coord);
  const sourceUnique = admis.filter((e) => (e.sources?.length ?? 0) === 1);
  const nonPubliesVivier = admis.filter((e) => !publie(e.id, e.nom));
  const horsVivier = listings.length - listingsDansVivier.length;

  return {
    genere_le: new Date().toISOString().slice(0, 10),
    slug,
    // « complet » ne veut dire qu'une chose : toutes les lignes qui dépendent de notre
    // travail sont vertes. Les limites des sources sont nommées, pas déguisées.
    complet: lignes.filter((l) => l.bloquant).every((l) => l.ok),
    lignes,
    angles_morts: [
      {
        id: 'listings-hors-vivier',
        libelle: 'Listings Wikivoyage sans entrée dans le vivier (restaurants, galeries, boutiques)',
        valeur: horsVivier,
      },
      {
        id: 'sans-coordonnee',
        libelle: 'Entités du vivier sans coordonnée (non plaçables)',
        valeur: sansCoord.length,
        exemple: sansCoord.slice(0, 5).map((e) => e.nom),
      },
      {
        id: 'source-unique',
        libelle: 'Entités reconnues par une seule source',
        valeur: sourceUnique.length,
      },
      {
        id: 'hors-carte',
        libelle: 'Entités admises mais non publiées',
        valeur: nonPubliesVivier.length,
        exemple: nonPubliesVivier.slice(0, 5).map((e) => e.nom),
      },
      {
        id: 'langues',
        libelle: khmer?.articles
          ? `Corpus : français, anglais et khmer (${khmer.articles} articles Wikipédia en khmer)`
          : 'Corpus : français et anglais seulement — aucun article khmer collecté',
        valeur: khmer?.articles ?? null,
      },
    ],
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const run = arg('run', null);
  // Le master du **pays du run**, pas `src/master.json` : mesuré, les certificats de la
  // Thaïlande et du Vietnam affichaient les chiffres du Cambodge (98/98 coordonnées,
  // 66/98 images) — un certificat faux ne prouve rien.
  const slugRun = String(run ?? '').replace(/^[0-9]{8}T[0-9]{6}-/, '');
  const masterProjet = join(RACINE, 'projets', slugRun, 'master.json');
  const cheminMaster = existsSync(masterProjet) ? masterProjet : join(RACINE, 'src', 'master.json');
  const master = JSON.parse(readFileSync(cheminMaster, 'utf8'));
  const dossier = run ? join(RACINE, 'runs', run) : null;
  const pool = dossier && existsSync(join(dossier, 'pool.json'))
    ? JSON.parse(readFileSync(join(dossier, 'pool.json'), 'utf8'))
    : null;

  let saturation = null;
  let khmer = null;
  if (dossier && existsSync(join(dossier, 'campagne.json'))) {
    const c = JSON.parse(readFileSync(join(dossier, 'campagne.json'), 'utf8'));
    if (c.khmer) khmer = c.khmer;
  }

  // La saturation se **mesure** sur le journal, pas seulement quand la campagne s'est
  // arrêtée d'elle-même : le certificat thaïlandais affichait « non mesurée » sur un run de
  // 626 pages. On reprend la même régression que le tableau de bord (fenêtre, R²).
  if (dossier && existsSync(join(dossier, 'events.jsonl'))) {
    try {
      const { construireSeries } = await import('../tools/series.mjs');
      const evenements = readFileSync(join(dossier, 'events.jsonl'), 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((l) => JSON.parse(l));
      const doc = construireSeries(evenements, { budget: null });
      const s2 = doc.saturation;
      if (doc.total_pages > 0) {
        saturation = {
          gain: s2.pente === null ? null : Number((s2.pente * 100).toFixed(2)),
          pente: s2.pente,
          r2: s2.r2,
          fenetre: s2.fenetre,
          pages: doc.total_pages,
          converge: s2.converge,
          seuil: s2.seuil,
          mesuree: s2.pente !== null,
        };
      }
    } catch {
      /* journal illisible : la ligne restera « non mesurée », ce qui est exact */
    }
  }

  const { listings } = await listingsLieu({ cache: join(RACINE, '.cache', 'wikivoyage') });
  let fiche = null;
  try {
    const f = join(RACINE, 'projets', slugRun, 'projet.json');
    if (existsSync(f)) fiche = JSON.parse(readFileSync(f, 'utf8'));
  } catch {
    /* fiche absente : on retombe sur la table locale */
  }

  const cert = calculerCertificat({
    master,
    pool,
    fiche,
    listings: listings ?? [],
    saturation,
    khmer,
    slug: master.destination.slug,
  });

  // un certificat **par destination** : sans lui, la tuile Thaïlande affiche un nombre de
  // lieux sans dire si elle est complète. `data/certificat.json` reste le dernier calcul,
  // pour ne pas casser les lecteurs existants.
  const slug = String(run).replace(/^[0-9]{8}T[0-9]{6}-/, '');
  mkdirSync(join(RACINE, 'data', slug), { recursive: true });
  writeFileSync(join(RACINE, 'data', slug, 'certificat.json'), JSON.stringify(cert, null, 1));
  writeFileSync(join(RACINE, 'data', 'certificat.json'), JSON.stringify(cert, null, 1));
  console.log(`→ data/${slug}/certificat.json`);
  const bloquantes = cert.lignes.filter((l) => l.bloquant);
  console.log(
    `${cert.complet ? '✓' : '✗'} certificat — ${bloquantes.filter((l) => l.ok).length}/${bloquantes.length} conditions bloquantes vertes`,
  );
  for (const l of cert.lignes) {
    console.log(`  ${l.ok ? '✓' : '✗'} ${l.bloquant ? '[bloquant]' : '[source] '} ${l.libelle} : ${l.valeur}`);
  }
  for (const a of cert.angles_morts) console.log(`  · ${a.libelle} : ${a.valeur ?? '—'}`);
}
