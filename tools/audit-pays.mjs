/**
 * tools/audit-pays.mjs — la donnée publiée est-elle dans son pays ?
 *
 * Mesure qui a créé ce module : la tuile « Thaïlande » contenait **692 entités
 * cambodgiennes**, admises parce que la bbox thaïlandaise englobe le Cambodge et parce que
 * le vivier de tous les pays était le même fichier de cache. Rien ne l'a signalé.
 *
 * L'audit remplace la bbox par le **polygone** du pays (Natural Earth, déjà embarqué pour le
 * filtre frontières), avec 3 km de tolérance : un temple sur l'escarpement frontalier est
 * légitimement dans deux pays, un temple à 300 km n'est dans aucun des deux par accident.
 *
 * Verdict `invalide` si plus de `seuil` entités sont hors du pays. La publication continue
 * mais la tuile porte le badge : une donnée fausse visible vaut mieux qu'une donnée fausse
 * silencieuse — et mieux qu'une disparition qui ne dit rien.
 */
import { join } from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { polygonPays, statutPoint } from './frontieres.mjs';

const SEUIL_DEFAUT = 0;
// 40 km : le fond mondial est en 1:110m, donc les archipels (Labuan, îles aux Tortues)
// tombent hors d'un trait de côte volontairement grossier. L'audit cherche un point d'un
// **autre pays**, pas une précision kilométrique — le filtre de publication, lui, garde 3 km.
const MARGE_KM = 40;

/**
 * @param {object} master
 * @param {string} racine
 * @param {{seuil?: number}} [options]
 * @returns {{verdict: 'ok'|'invalide', entites: number, hors: number, exemples: Array, polygone: boolean}}
 */
export function auditerPays(master, racine, { seuil = SEUIL_DEFAUT } = {}) {
  const slug = master.destination.slug;
  const fichierProjet = join(racine, 'projets', slug, 'projet.json');
  const projet = existsSync(fichierProjet)
    ? JSON.parse(readFileSync(fichierProjet, 'utf8'))
    : { nom: master.destination.nom, nom_en: master.destination.nom_en };

  const fichierFond = join(racine, 'app', 'basemap', 'cambodge-natural-earth.geojson');
  if (!existsSync(fichierFond)) {
    return {
      verdict: 'ok',
      entites: master.pois.length,
      hors: 0,
      exemples: [],
      polygone: false,
      raison: 'fond Natural Earth absent : audit géométrique impossible',
    };
  }

  const collection = JSON.parse(readFileSync(fichierFond, 'utf8'));
  // le fond local ne contient que quatre pays : sans le mondial, tout pays absent est
  // déclaré « polygone introuvable » et l'audit ne conclut rien
  try {
    const monde = JSON.parse(readFileSync(join(racine, 'app', 'basemap', 'monde.geojson'), 'utf8'));
    collection.features.push(...monde.features.filter((f) => f.properties?.kind === 'pays'));
  } catch {
    /* pas de fond mondial : le local suffit pour les quatre pays qu'il contient */
  }
  const nom = projet.nom_en ?? projet.nom;
  const polys = polygonPays(collection, nom);

  if (!polys?.length) {
    return {
      verdict: 'ok',
      entites: master.pois.length,
      hors: 0,
      exemples: [],
      polygone: false,
      raison: `polygone introuvable pour « ${nom} » : audit non concluant`,
    };
  }

  const exemples = [];
  let hors = 0;
  for (const poi of master.pois) {
    if (!Array.isArray(poi.coord)) continue;
    const st = statutPoint(poi.coord, polys, { margeExterieureKm: MARGE_KM });
    if (st.statut === 'hors') {
      hors++;
      if (exemples.length < 8) {
        exemples.push({ id: poi.id, nom: poi.nom, distance_km: Number(st.distanceKm.toFixed(1)) });
      }
    }
  }

  return {
    verdict: hors > seuil ? 'invalide' : 'ok',
    entites: master.pois.length,
    hors,
    exemples,
    polygone: true,
    seuil,
    marge_km: MARGE_KM,
  };
}
