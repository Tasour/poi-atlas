/**
 * scripts/orchestrer.mjs — enchaîne les pays : campagne → production → build → certificat.
 *
 * Pourquoi un orchestrateur plutôt que cinq commandes à la main : chaque étape dépend de la
 * précédente (le build lit le master que la production vient d'écrire), et un échec au milieu
 * doit dire précisément où il s'est arrêté. L'état est écrit dans `runs/orchestration.json`,
 * donc une relance reprend là où elle s'était arrêtée au lieu de tout refaire.
 *
 * Usage :
 *   node scripts/orchestrer.mjs cambodge thailande vietnam laos malaisie
 *   node scripts/orchestrer.mjs --pages 600 vietnam laos
 *   node scripts/orchestrer.mjs --sans-campagne thailande     # refaire production + build
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PAYS_CONNUS } from '../tools/destination.mjs';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..');
const ETAT = join(RACINE, 'runs', 'orchestration.json');

const args = process.argv.slice(2);
const option = (nom, defaut) => {
  const i = args.indexOf(`--${nom}`);
  if (i === -1) return defaut;
  const v = args[i + 1];
  args.splice(i, 2);
  return v;
};
const pages = Number(option('pages', 600));
const sansCampagne = args.includes('--sans-campagne');
const pays = args.filter((a) => !a.startsWith('--'));

if (!pays.length) {
  console.error('usage : node scripts/orchestrer.mjs [--pages N] [--sans-campagne] <pays…>');
  process.exit(2);
}

const etat = existsSync(ETAT) ? JSON.parse(readFileSync(ETAT, 'utf8')) : { pays: {} };
const ecrireEtat = () => {
  mkdirSync(dirname(ETAT), { recursive: true });
  writeFileSync(ETAT, JSON.stringify(etat, null, 1));
};

const log = (msg) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${msg}`);

/** Crée la fiche projet depuis la table locale : aucun appel réseau, données stables. */
function assurerProjet(slug) {
  const dossier = join(RACINE, 'projets', slug);
  const fichier = join(dossier, 'projet.json');
  if (existsSync(fichier)) return JSON.parse(readFileSync(fichier, 'utf8'));

  const p = PAYS_CONNUS[slug];
  if (!p) throw new Error(`pays inconnu de la table locale : ${slug}`);
  const fiche = {
    version: '1.0',
    slug: p.slug,
    nom: p.nom,
    nom_en: p.nom_en,
    pays_qid: p.qid,
    bbox: p.bbox,
    langues: p.langues,
    devise: p.devise ?? null,
    genere_le: new Date().toISOString().slice(0, 10),
    unesco: [],
    transport: { corridors: [], mode: 'route seule' },
  };
  mkdirSync(dossier, { recursive: true });
  writeFileSync(fichier, JSON.stringify(fiche, null, 1));
  log(`fiche créée : projets/${slug}/projet.json`);
  return fiche;
}

function lancer(nom, argsCommande, { timeout = 3 * 3600 * 1000 } = {}) {
  const debut = Date.now();
  try {
    execFileSync(process.execPath, argsCommande, {
      cwd: RACINE,
      stdio: 'inherit',
      timeout,
      env: { ...process.env, POI_ATLAS_SANS_ITINERAIRE: '1' },
    });
    log(`${nom} — terminé en ${Math.round((Date.now() - debut) / 1000)} s`);
    return true;
  } catch (e) {
    log(`${nom} — ÉCHEC (${e.status ?? e.message})`);
    return false;
  }
}

for (const slug of pays) {
  etat.pays[slug] ??= {};
  const p = etat.pays[slug];
  log(`=== ${slug} ===`);

  try {
    assurerProjet(slug);
  } catch (e) {
    log(`projet impossible : ${e.message}`);
    p.etat = 'echec';
    p.raison = e.message;
    ecrireEtat();
    continue;
  }

  // 1. campagne
  if (!sansCampagne && p.etat !== 'build') {
    const sortie = execFileSync(
      process.execPath,
      [
        'scripts/campagne-cli.mjs',
        JSON.stringify({ slug, pages, profondeur: 2, delaiParHote: 120, sources: ['wikidata', 'overpass', 'wikivoyage', 'serp'], ia: false }),
      ],
      { cwd: RACINE, encoding: 'utf8', timeout: 4 * 3600 * 1000, env: { ...process.env, POI_ATLAS_SANS_ITINERAIRE: '1' } },
    );
    const trouve = sortie.match(/campagne (\S+) terminée/);
    if (!trouve) {
      log(`campagne sans identifiant : ${sortie.slice(-200)}`);
      p.etat = 'echec';
      ecrireEtat();
      continue;
    }
    p.run = trouve[1];
    p.etat = 'campagne';
    ecrireEtat();
    log(`run : ${p.run}`);
  }

  if (!p.run) {
    log('aucun run connu : passer --sans-campagne serait inutile');
    continue;
  }

  // Un run dont le score n'est pas significatif (moins de 3 entités citées) ne doit pas
  // écraser un master existant : mesuré, une campagne de 34 pages a ramené le Cambodge de
  // A24/B72 à A0/B53. On refuse la production, on garde l'ancien master.
  try {
    const ev = readFileSync(join(RACINE, 'runs', p.run, 'events.jsonl'), 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((l) => JSON.parse(l));
    const score = [...ev].reverse().find((e) => e.t === 'stage.done' && e.etage === 'score');
    if (score?.resume?.significatif === false) {
      log('production refusée : score non significatif (trop peu d’entités citées)');
      p.etat = 'refuse';
      p.raison = 'score non significatif';
      ecrireEtat();
      continue;
    }
  } catch (e) {
    log(`vérification du score impossible : ${e.message}`);
  }

  // 2. production (toutes les entités admises)
  if (!lancer('production', ['scripts/produire.mjs', '--run', p.run, '--all'])) {
    p.etat = 'echec';
    ecrireEtat();
    continue;
  }
  p.etat = 'production';
  ecrireEtat();

  // 3. build du projet (jamais `src/master.json`)
  if (!lancer('build', ['scripts/build.mjs', '--master', join('projets', slug, 'master.json')])) {
    p.etat = 'echec';
    ecrireEtat();
    continue;
  }
  p.etat = 'build';
  ecrireEtat();

  // 4. itinéraire — recalculé dès que la campagne a apporté des lieux, pour ne plus jamais
  // publier une carte dont l'onglet « Itinéraire » dit « pas encore calculé ».
  if (process.env.POI_ATLAS_SANS_ITINERAIRE !== '1') {
    if (lancer('itineraire', ['scripts/itineraire.mjs', '--slug', slug])) {
      log('itinéraire recalculé');
    } else {
      // Valhalla éteint n'est pas un échec de campagne : la carte reste valide, l'onglet
      // explique l'absence de plan.
      log('itinéraire indisponible (Valhalla ?) — campagne terminée quand même');
    }
  }

  // 5. certificat
  lancer('certificat', ['scripts/certificat.mjs', '--run', p.run]);
  p.etat = 'fini';
  p.fini_le = new Date().toISOString();
  ecrireEtat();
}

log('orchestration terminée');
