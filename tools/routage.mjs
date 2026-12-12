/**
 * tools/routage.mjs — matrices et tracés par Valhalla, hébergé localement.
 *
 * Un profil par mode, et un **rayon par mode** : demander une matrice piétonne sur 320 km
 * bloque le service (mesuré : la requête n'a jamais répondu). Ce n'est pas seulement une
 * garde de performance, c'est sémantique : personne ne marche 300 km pour aller d'un temple
 * à un autre.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

export const VALHALLA = process.env.VALHALLA_URL ?? 'http://127.0.0.1:8002';

/** Rayon utile par profil, en km. Au-delà, le mode n'a pas de sens. */
export const RAYONS = {
  // la marche et le vélo restent locaux : ce sont de vraies limites d'usage, pas des
  // limites techniques. En voiture, une matrice de 900 km est légitime (un trajet de jour).
  pedestrian: 6,
  bicycle: 45,
  motor_scooter: 100,
  // 400 km : au-delà, la requête matricielle dépasse la limite de Valhalla (200 km par
  // défaut) et le service a été tué par une matrice trop grosse (mesuré : exit 139).
  // Les trajets plus longs passent par les corridors (avion, train, bus).
  taxi: 400,
  auto: 400,
};

export const PROFILS = Object.keys(RAYONS);

// Le rayon de recherche fait partie de la clé de cache : changer la façon d'interroger
// Valhalla doit invalider les matrices, sinon on réutilise des paires manquantes calculées
// avec d'anciens réglages (mesuré : 94 segments non routables en Thaïlande).
export const VERSION_CACHE = 'r1500-v3-400km';

const sha = (s) => createHash('sha1').update(s).digest('hex').slice(0, 16);

const distanceKm = (a, b) => {
  const R = 6371;
  const rad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * rad;
  const dLon = (b[0] - a[0]) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};

/** Le service répond-il, et sur quels profils ? */
export async function disponible(url = VALHALLA) {
  try {
    const r = await fetch(`${url}/status`, { signal: AbortSignal.timeout(4000) });
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  }
}

/**
 * Matrice source→cible pour un profil.
 *
 * Les paires sont filtrées par le rayon du mode **avant** l'appel : on n'envoie jamais à
 * Valhalla une paire qu'on jettera, et on découpe en lots pour rester sous ses limites.
 *
 * @param {Array<[number,number]>} points  [lon, lat]
 * @returns {Promise<Array<Array<{km:number, s:number}|null>>>}
 */
/** Le service répond-il ? */
export async function vivant(url = VALHALLA) {
  try {
    const r = await fetch(`${url}/status`, { signal: AbortSignal.timeout(4000) });
    return r.ok;
  } catch {
    return false;
  }
}

/** Relance le conteneur Valhalla (une fois par appel) — le préprocessing n'est pas refait. */
export async function relancer() {
  try {
    execFileSync('docker', ['start', 'poi-valhalla'], { stdio: 'ignore' });
    for (let i = 0; i < 30; i++) {
      await new Promise((r) => setTimeout(r, 2000));
      if (await vivant()) return true;
    }
  } catch {
    /* docker absent ou conteneur inconnu */
  }
  return false;
}

export async function matrice({ points, profil = 'auto', cache = null, lot = 40, url = VALHALLA }) {
  const rayon = RAYONS[profil] ?? 400;
  const n = points.length;
  const sortie = Array.from({ length: n }, () => Array.from({ length: n }, () => null));

  // on ne demande que les paires utiles, par lots de `lot` cibles
  const pairesUtiles = [];
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      if (distanceKm(points[i], points[j]) <= rayon) pairesUtiles.push([i, j]);
    }
  }

  for (let debut = 0; debut < pairesUtiles.length; debut += lot) {
    const tranche = pairesUtiles.slice(debut, debut + lot);
    const sources = [...new Set(tranche.map(([i]) => i))];
    const cibles = [...new Set(tranche.map(([, j]) => j))];
    const cle = `mx-${profil}-${VERSION_CACHE}-${sha(JSON.stringify([sources.map((i) => points[i]), cibles.map((j) => points[j])]))}`;
    const fichier = cache ? join(cache, `${cle}.json`) : null;

    let doc = null;
    if (fichier && existsSync(fichier)) {
      doc = JSON.parse(readFileSync(fichier, 'utf8'));
    } else {
      const corps = {
        // un temple est rarement sur une route : sans rayon de recherche, Valhalla répond
        // « no suitable edges » et la paire manque (mesuré : 56 segments non routables)
        sources: sources.map((i) => ({ lat: points[i][1], lon: points[i][0], search_radius: 1500 })),
        targets: cibles.map((j) => ({ lat: points[j][1], lon: points[j][0], search_radius: 1500 })),
        costing: profil,
        units: 'kilometers',
      };
      try {
        const r = await fetch(`${url}/sources_to_targets`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(corps),
          signal: AbortSignal.timeout(120000),
        });
        if (!r.ok) continue;
        doc = await r.json();
        if (fichier) {
          mkdirSync(cache, { recursive: true });
          writeFileSync(fichier, JSON.stringify(doc));
        }
      } catch (e) {
        // Valhalla a déjà segfaulté sur une matrice (exit 139) : une paire manquante vaut
        // mieux qu'une matrice fausse, mais un service mort bloque tout le pays. On le
        // relance une fois, puis on continue.
        if (!(await vivant(url))) await relancer();
        continue;
      }
    }

    const lignes = doc?.sources_to_targets ?? [];
    for (let a = 0; a < sources.length; a++) {
      for (let b = 0; b < cibles.length; b++) {
        const m = lignes[a]?.[b];
        if (!m || typeof m.time !== 'number' || m.time < 0) continue;
        sortie[sources[a]][cibles[b]] = { km: Number(m.distance.toFixed(2)), s: Math.round(m.time) };
      }
    }
  }

  return sortie;
}

/**
 * Tracé d'un itinéraire pour un profil donné (polyline encodée en précision 6).
 * @returns {Promise<{km:number, s:number, coordonnees: Array<[number,number]>}|null>}
 */
export async function trace({ points, profil = 'auto', cache = null, forme = true, url = VALHALLA }) {
  if (points.length < 2) return null;
  const cle = `tr-${profil}-${VERSION_CACHE}-${sha(JSON.stringify(points))}`;
  const fichier = cache ? join(cache, `${cle}.json`) : null;
  let doc = null;

  if (fichier && existsSync(fichier)) doc = JSON.parse(readFileSync(fichier, 'utf8'));
  else {
    try {
      const r = await fetch(`${url}/route`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          // même raison que pour les matrices : un POI n'est pas sur la route
          locations: points.map(([lon, lat]) => ({ lat, lon, search_radius: 1500 })),
          costing: profil,
          units: 'kilometers',
          directions_options: { units: 'kilometers' },
        }),
        signal: AbortSignal.timeout(120000),
      });
      if (!r.ok) return null;
      doc = await r.json();
      if (fichier) {
        mkdirSync(cache, { recursive: true });
        writeFileSync(fichier, JSON.stringify(doc));
      }
    } catch {
      return null;
    }
  }

  const trip = doc?.trip;
  if (!trip?.summary) return null;
  return {
    km: Number(trip.summary.length.toFixed(1)),
    s: Math.round(trip.summary.time),
    coordonnees: forme ? decoder(trip.legs.flatMap((l) => l.shape)) : [],
  };
}

/** Décode une polyline Valhalla (précision 6) en [lon, lat]. */
export function decoder(encoded) {
  const sortie = [];
  let i = 0;
  let lat = 0;
  let lon = 0;
  const brut = String(encoded ?? '');
  while (i < brut.length) {
    let b;
    let delta;
    let resultat;
    let shift;

    shift = 0;
    resultat = 0;
    do {
      b = brut.charCodeAt(i++) - 63;
      resultat |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    delta = resultat & 1 ? ~(resultat >> 1) : resultat >> 1;
    lat += delta;

    shift = 0;
    resultat = 0;
    do {
      b = brut.charCodeAt(i++) - 63;
      resultat |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    delta = resultat & 1 ? ~(resultat >> 1) : resultat >> 1;
    lon += delta;

    sortie.push([Number((lon * 1e-6).toFixed(6)), Number((lat * 1e-6).toFixed(6))]);
  }
  return sortie;
}
