#!/usr/bin/env node
/**
 * tools/export-global.mjs — E/S de l'export Organic Maps de tout l'atlas.
 *
 * Le calcul vit dans `build/kmz-global.mjs` (pur) ; ici on lit les données publiées et on
 * écrit une archive déterministe. Aucun réseau, aucune donnée inventée.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { entreesKmzGlobal } from '../build/kmz-global.mjs';
import { zip } from '../build/zip.mjs';

const lireJson = (chemin) => JSON.parse(readFileSync(chemin, 'utf8'));
const present = (chemin) => existsSync(chemin) ? lireJson(chemin) : null;

/**
 * @param {object} [options]
 * @param {string} [options.racine]
 * @param {string} [options.destination]  nom du KMZ dans kml/
 * @returns {{chemin: string, entrees: number, points: number, lignes: number, octets: number}}
 */
export function sourcesAtlas(racine = process.cwd()) {
  const data = join(racine, 'data');
  const catalogue = lireJson(join(data, 'destinations.json'));
  const cataloguesVoyages = present(join(data, 'voyages.json'))?.voyages ?? [];

  const destinations = (catalogue.destinations ?? []).map((d) => {
    const dossier = join(data, d.slug);
    const plans = present(join(dossier, 'plans.json'))?.plans ?? [];
    return {
      slug: d.slug,
      nom: d.nom ?? d.slug,
      pois: lireJson(join(dossier, 'poi-lite.json')).pois ?? [],
      itineraire: present(join(dossier, 'itineraire.json')),
      trace: present(join(dossier, 'itineraire.geojson')),
      plans: plans
        .map((p) => ({
          id: p.id,
          features: present(join(dossier, 'plans', `${p.id}.geojson`))?.features ?? [],
        }))
        .filter((p) => p.features.length > 0),
    };
  });

  const voyages = cataloguesVoyages.map((v) => {
    const dossier = join(data, 'voyages', v.slug);
    const traces = {};
    for (const cle of ['plan', 'trace', 'route']) {
      const geo = present(join(dossier, `${cle}.geojson`));
      if (geo) traces[cle] = geo;
    }
    return {
      slug: v.slug,
      nom: v.titre ?? v.slug,
      pois: lireJson(join(dossier, 'poi-lite.json')).pois ?? [],
      plan: present(join(dossier, 'plan.json')) ?? {},
      traces,
    };
  });
  return { destinations, voyages };
}

/**
 * @param {object} [options]
 * @param {string} [options.racine]
 * @param {string} [options.destination]  nom du KMZ dans kml/
 * @returns {{chemin: string, entrees: number, points: number, lignes: number, octets: number}}
 */
export function exporterAtlas({
  racine = process.cwd(),
  destination = 'atlas-complet.kmz',
} = {}) {
  const { destinations, voyages } = sourcesAtlas(racine);
  const entrees = entreesKmzGlobal({ destinations, voyages });
  const dossierKml = join(racine, 'kml');
  mkdirSync(dossierKml, { recursive: true });
  const epoch = Number(process.env.SOURCE_DATE_EPOCH ?? 0);
  const archive = zip(entrees, { epoch });
  const chemin = join(dossierKml, destination);
  writeFileSync(chemin, archive);

  const points = entrees.reduce((n, e) => {
    const txt = new TextDecoder().decode(e.data);
    return n + (txt.match(/<Point>/g)?.length ?? 0);
  }, 0);
  const lignes = entrees.reduce((n, e) => {
    const txt = new TextDecoder().decode(e.data);
    return n + (txt.match(/<LineString>/g)?.length ?? 0);
  }, 0);

  return { chemin, entrees: entrees.length, points, lignes, octets: archive.length };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const racine = process.env.POI_ATLAS_RACINE ?? process.cwd();
  try {
    const r = exporterAtlas({ racine });
    console.log(
      `export global — ${r.entrees} collection(s), ${r.points} point(s), ` +
        `${r.lignes} tracé(s), ${(r.octets / 1e6).toFixed(1)} Mo → ${r.chemin}`,
    );
  } catch (e) {
    console.error('export global échoué :', e.message);
    process.exit(1);
  }
}
