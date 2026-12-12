/**
 * sw.js — service worker de poi-atlas. À la racine du site, donc de portée globale.
 *
 * Trois stratégies, selon la nature de la ressource :
 *   1. **données** (`data/`, manifeste) → stale-while-revalidate : on affiche vite, et la
 *      visite suivante a déjà du frais. C'est ce qui manquait : la carte servait la donnée
 *      du premier jour indéfiniment (mesuré : 15 lieux affichés pour 1 020 publiés).
 *   2. **HTML** → réseau d'abord, cache en secours : une page figée est pire qu'une page lente.
 *   3. **statique** (CSS, JS, polices, images) → cache d'abord : immuable entre deux builds.
 *
 * Le tout est versionné : `VERSION` est injectée au build, et une empreinte de manifeste
 * différente déclenche un nouveau cache + un message aux pages ouvertes.
 */

const PREFIXE_APP = 'poi-atlas-';
const PREFIXE_TUILES = 'tiles-';
const HOTES_TUILES = ['tiles.openfreemap.org', 'assets.openfreemap.com'];

// injectée par tools/build.mjs : tout déploiement produit un fichier différent, donc le
// navigateur installe la nouvelle version au lieu de garder l'ancienne indéfiniment
const VERSION = '7f30a30ff8f6';

let cacheApp = null;

self.addEventListener('install', (event) => {
  event.waitUntil(precacher());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(activer());
});

async function lireManifeste() {
  const r = await fetch('sw-manifest.json', { cache: 'no-store' });
  if (!r.ok) throw new Error(`manifeste ${r.status}`);
  return r.json();
}

const estDonnee = (url) =>
  url.pathname.includes('/data/') ||
  url.pathname.endsWith('destinations.json') ||
  url.pathname.endsWith('certificat.json') ||
  url.pathname.endsWith('sw-manifest.json');

async function precacher() {
  const manifeste = await lireManifeste();
  cacheApp = `${PREFIXE_APP}${manifeste.empreinte}`;
  const cache = await caches.open(cacheApp);

  // addAll échoue en bloc au premier fichier manquant : on ajoute un par un,
  // pour que l'installation ne soit pas annulée par une image oubliée.
  const echecs = [];
  await Promise.all(
    manifeste.fichiers
      .filter((f) => !f.chemin.endsWith('sw.js'))
      .map(async (f) => {
        try {
          const reponse = await fetch(f.chemin, { cache: 'reload' });
          if (reponse.ok) await cache.put(f.chemin, reponse);
          else echecs.push(`${f.chemin} (${reponse.status})`);
        } catch (e) {
          echecs.push(`${f.chemin} (${e.name})`);
        }
      }),
  );
  if (echecs.length) console.warn(`[sw] ${echecs.length} fichier(s) non précaché(s)`, echecs.slice(0, 5));
  await self.skipWaiting();
}

async function activer() {
  const noms = await caches.keys();
  const garder = new Set([cacheApp]);
  for (const nom of noms) {
    // les packs de tuiles sont gérés par l'utilisateur : on n'y touche pas
    if (nom.startsWith(PREFIXE_TUILES)) continue;
    if (nom.startsWith(PREFIXE_APP) && !garder.has(nom)) await caches.delete(nom);
  }
  await self.clients.claim();
}

/**
 * Le manifeste publié a-t-il changé depuis notre cache ? Si oui, on reconstruit un cache
 * neuf et on prévient les pages ouvertes : c'est ce qui rattrape un déploiement sans que
 * l'utilisateur ait à vider quoi que ce soit.
 */
async function verifierVersion() {
  try {
    const manifeste = await lireManifeste();
    const nom = `${PREFIXE_APP}${manifeste.empreinte}`;
    if (nom === cacheApp) return false;

    const cache = await caches.open(nom);
    await Promise.all(
      manifeste.fichiers
        .filter((f) => !f.chemin.endsWith('sw.js'))
        .map(async (f) => {
          try {
            const reponse = await fetch(f.chemin, { cache: 'reload' });
            if (reponse.ok) await cache.put(f.chemin, reponse);
          } catch {
            /* un fichier manquant n'annule pas la mise à jour */
          }
        }),
    );

    const ancien = cacheApp;
    cacheApp = nom;
    if (ancien && ancien !== nom) await caches.delete(ancien).catch(() => {});

    const clients = await self.clients.matchAll({ type: 'window' });
    for (const c of clients) c.postMessage({ type: 'maj', version: manifeste.empreinte });
    return true;
  } catch {
    return false;
  }
}

/** Cache d'abord : le contenu statique est immuable entre deux builds. */
async function statique(requete) {
  const trouve = await caches.match(requete, { ignoreSearch: true });
  if (trouve) return trouve;
  try {
    return await fetch(requete);
  } catch {
    return new Response('Hors ligne, et cette ressource n’est pas dans le cache.', {
      status: 503,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    });
  }
}

/**
 * Réseau d'abord pour le HTML : une page figée est pire qu'une page lente. En cas de
 * coupure, on rend la page en cache, puis la coquille de l'app.
 */
async function page(requete) {
  try {
    const reponse = await fetch(requete);
    if (reponse.ok) {
      const cache = await caches.open(cacheApp ?? `${PREFIXE_APP}${VERSION}`);
      cache.put(requete, reponse.clone());
    }
    return reponse;
  } catch {
    const cache = await caches.match(requete, { ignoreSearch: true });
    if (cache) return cache;
    const coquille = await caches.match('app/index.html', { ignoreSearch: true });
    if (coquille) return coquille;
    return new Response('Hors ligne.', { status: 503, headers: { 'content-type': 'text/plain' } });
  }
}

/**
 * Réseau d'abord, cache en secours. La donnée de carte fait 200 Ko : la justesse vaut
 * mieux que 100 ms. En *stale-while-revalidate*, une donnée modifiée ne s'affichait qu'à
 * la troisième visite — c'est précisément ce qui a laissé 15 lieux sur un téléphone.
 */
async function donnee(requete) {
  try {
    const reponse = await fetch(requete, { cache: 'no-cache' });
    if (reponse.ok && cacheApp) {
      const c = await caches.open(cacheApp);
      c.put(requete, reponse.clone()).catch(() => {});
    }
    return reponse;
  } catch {
    const cache = await caches.match(requete, { ignoreSearch: true });
    if (cache) return cache;
    return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
  }
}

async function depuisCacheTuiles(requete) {
  const noms = (await caches.keys()).filter((n) => n.startsWith(PREFIXE_TUILES)).sort().reverse();
  for (const nom of noms) {
    const trouve = await caches.match(requete, { cacheName: nom });
    if (trouve) return trouve;
  }
  return fetch(requete);
}

self.addEventListener('fetch', (event) => {
  const requete = event.request;
  if (requete.method !== 'GET') return;

  const url = new URL(requete.url);

  if (url.origin === self.location.origin) {
    if (requete.mode === 'navigate') {
      event.respondWith(page(requete));
      return;
    }
    if (estDonnee(url)) {
      event.respondWith(donnee(requete));
      // une navigation est l'occasion de vérifier le déploiement
      event.waitUntil(verifierVersion());
      return;
    }
    event.respondWith(statique(requete));
    return;
  }

  if (HOTES_TUILES.includes(url.hostname)) {
    event.respondWith(depuisCacheTuiles(requete));
  }
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'etat') {
    event.source?.postMessage({ type: 'etat', cacheApp, version: VERSION });
  }
  if (event.data?.type === 'verifier') {
    event.waitUntil(verifierVersion());
  }
});
