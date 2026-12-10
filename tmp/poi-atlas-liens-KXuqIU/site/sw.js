/**
 * sw.js — service worker de poi-atlas. À la racine du site, donc de portée globale.
 *
 * Deux stratégies, et deux seulement :
 *   1. même origine → cache d'abord (le contenu publié est immuable entre deux déploiements) ;
 *   2. tuiles OpenFreeMap → cache d'abord, mais uniquement ce que l'utilisateur a téléchargé.
 *      Aucun cache opportuniste : ADR-0007.
 */

const PREFIXE_APP = 'poi-atlas-';
const PREFIXE_TUILES = 'tiles-';
const HOTES_TUILES = ['tiles.openfreemap.org', 'assets.openfreemap.com'];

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
  // On relit le manifeste au lieu de compter sur `cacheApp` : le navigateur peut
  // arrêter puis relancer un service worker entre install et activate, et la variable
  // de module serait alors nulle — ce qui supprimait le cache qu'on venait de remplir.
  // Sans nom de cache sûr, on ne supprime rien.
  let garder = cacheApp;
  try {
    const manifeste = await lireManifeste();
    garder = `${PREFIXE_APP}${manifeste.empreinte}`;
    cacheApp = garder;
  } catch {
    /* hors ligne : on garde tout */
  }

  if (garder) {
    for (const nom of await caches.keys()) {
      if (nom.startsWith(PREFIXE_TUILES)) continue; // packs gérés par l'utilisateur
      if (nom.startsWith(PREFIXE_APP) && nom !== garder) await caches.delete(nom);
    }
  }
  await self.clients.claim();
}

async function depuisCacheApp(requete) {
  const navigation = requete.mode === 'navigate';
  const trouve = await caches.match(requete, { ignoreSearch: navigation });
  if (trouve) return trouve;

  try {
    const reponse = await fetch(requete);
    return reponse;
  } catch (e) {
    if (navigation) {
      const secours = await caches.match('app/index.html', { ignoreSearch: true });
      if (secours) return secours;
    }
    return new Response('Hors ligne, et cette ressource n’est pas dans le cache.', {
      status: 503,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    });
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
    event.respondWith(depuisCacheApp(requete));
    return;
  }
  if (HOTES_TUILES.includes(url.hostname)) {
    event.respondWith(depuisCacheTuiles(requete));
  }
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'etat') {
    event.source?.postMessage({ type: 'etat', cacheApp });
  }
});
