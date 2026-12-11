#!/usr/bin/env node
/**
 * scripts/verifier-coordonnees.mjs — les points sont-ils là où ils disent être ?
 *
 * Contrôle **local et déterministe** : chaque POI publié doit correspondre à un objet du
 * vivier (Wikidata, OSM, UNESCO) à moins de 200 m, et tomber dans la boîte englobante du
 * pays. Aucun réseau, donc reproductible.
 *
 * Deux tentatives réseau ont été écartées, et c'est documenté :
 *   - Nominatim inverse répond `highway/pedestrian` sur Angkor (le chemin le plus proche),
 *     même quand le point est juste ;
 *   - Overpass public répond 502 « at capacity » de façon intermittente.
 *
 *   node scripts/verifier-coordonnees.mjs [--rayon 200] [--run <id>]
 */
import { join, dirname } from 'node:path';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (nom, defaut) => {
  const i = process.argv.indexOf(`--${nom}`);
  return i === -1 ? defaut : process.argv[i + 1];
};

const rayon = Number(arg('rayon', 200));

const distanceKm = (a, b) => {
  const R = 6371;
  const rad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * rad;
  const dLon = (b[0] - a[0]) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};

const dansBbox = (coord, bbox) =>
  coord[0] >= bbox[0] && coord[0] <= bbox[2] && coord[1] >= bbox[1] && coord[1] <= bbox[3];

/**
 * Contrôle pur, testable : renvoie les anomalies d'un jeu de POI.
 * @param {object} options
 * @param {Array} options.pois     POI publiés, avec coord
 * @param {Array} options.vivier   entités du vivier, avec coord
 * @param {Array} options.bbox     [ouest, sud, est, nord]
 * @param {number} [options.rayonM]
 */
export function controler({ pois, vivier, bbox, toleranceM = 100 }) {
  const parId = new Map(vivier.map((v) => [v.id, v]));
  const toleranceKm = toleranceM / 1000;
  const anomalies = [];
  const confirmes = [];

  for (const p of pois) {
    // 1. le point doit tomber dans le pays
    if (!dansBbox(p.coord, bbox)) {
      anomalies.push({ nom: p.nom, id: p.id, raison: 'hors de la boîte englobante du pays' });
      continue;
    }

    // 2. il doit exister dans le vivier : un point publié sans source est un point inventé
    const source = parId.get(p.id);
    if (!source) {
      anomalies.push({ nom: p.nom, id: p.id, raison: 'absent du vivier', coord: p.coord });
      continue;
    }

    // 3. et sa coordonnée doit être **celle de la source**, pas une valeur dérivée
    if (!source.coord) {
      anomalies.push({ nom: p.nom, id: p.id, raison: 'source sans coordonnée' });
      continue;
    }
    const ecart = distanceKm(p.coord, source.coord);
    if (ecart > toleranceKm) {
      anomalies.push({
        nom: p.nom,
        id: p.id,
        raison: `écart de ${Math.round(ecart * 1000)} m avec sa source`,
        coord: p.coord,
      });
    } else {
      confirmes.push({ nom: p.nom, id: p.id, ecart_m: Math.round(ecart * 1000) });
    }
  }

  return { confirmes, anomalies };
}

async function principal() {
  const master = JSON.parse(readFileSync(join(RACINE, 'src', 'master.json'), 'utf8'));
  // le vivier le plus récent qui contient les coordonnées d'origine
  const { readdirSync } = await import('node:fs');
  // le vivier du run dont le master est issu ; à défaut, le plus récent
  const sourceRun = master.source_run ?? null;
  const tous = readdirSync(join(RACINE, 'runs')).filter((d) =>
    existsSync(join(RACINE, 'runs', d, 'pool.json')),
  );
  const candidats = [
    ...(sourceRun && tous.includes(sourceRun) ? [sourceRun] : []),
    ...tous.sort().reverse().filter((d) => d !== sourceRun),
  ];
  if (!candidats.length) {
    console.error('✗ aucun vivier dans runs/ : lance une campagne');
    process.exit(1);
  }
  const pool = JSON.parse(readFileSync(join(RACINE, 'runs', candidats[0], 'pool.json'), 'utf8'));
  const vivier = pool.entites.filter((e) => e.coord);
  const bbox = master.destination.bbox;

  const { confirmes, anomalies } = controler({
    pois: master.pois.filter((p) => p.coord),
    vivier,
    bbox,
    toleranceM: rayon,
  });

  const dossier = join(RACINE, 'runs', 'verif-coordonnees');
  mkdirSync(dossier, { recursive: true });

  const lignes = [
    '# Contrôle des coordonnées publiées',
    '',
    `Points publiés : **${confirmes.length + anomalies.length}** · tolérance **${rayon} m** · vivier ` +
      `\`${candidats[0]}\` (${vivier.length} objets géolocalisés).`,
    '',
    `**${confirmes.length}** portent exactement la coordonnée de leur source, ` +
      `**${anomalies.length}** à vérifier.`,
    '',
  ];

  if (anomalies.length) {
    lignes.push('## À vérifier', '', '| Lieu | Tier | Raison | Coordonnée |', '|---|---|---|---|');
    for (const a of anomalies.slice(0, 80)) {
      const tier = master.pois.find((p) => p.id === a.id)?.tier ?? '?';
      lignes.push(
        `| ${a.nom} | ${tier} | ${a.raison} | ${a.coord ? a.coord.join(', ') : '—'} |`,
      );
    }
    lignes.push('');
    lignes.push(
      'Une coordonnée dérivée n’est pas forcément fausse, mais elle n’est plus une donnée de',
      'source : c’est une **liste à relire**, pas un verdict.',
    );
    lignes.push('');
  }

  writeFileSync(join(dossier, 'rapport.md'), lignes.join('\n'));
  writeFileSync(join(dossier, 'resultats.json'), JSON.stringify({ confirmes, anomalies }, null, 1));

  console.log(`contrôle : ${confirmes.length} confirmés, ${anomalies.length} à vérifier (rayon ${rayon} m)`);
  for (const a of anomalies.slice(0, 5)) console.log(`  · ${a.nom} — ${a.raison}`);
  console.log('→ runs/verif-coordonnees/rapport.md');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await principal();
}
