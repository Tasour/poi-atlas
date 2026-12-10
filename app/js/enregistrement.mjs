/**
 * app/js/enregistrement.mjs — enregistrement du service worker, partagé par les pages.
 *
 * Le service worker vit à la racine du site (et non dans app/) : sa portée couvre
 * ainsi /app/ *et* /data/, ce qui est indispensable pour servir les données hors ligne.
 */

/** Le serveur local répond-il ? Si oui, on est en mode pilotage, pas en site publié. */
export async function modeLocal() {
  try {
    const r = await fetch('/api/health', { signal: AbortSignal.timeout(800), cache: 'no-store' });
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  }
}

/**
 * Sommes-nous servis par le poste de pilotage local ?
 * Le drapeau est injecté par le serveur local dans la page ; aucune requête, donc aucune
 * erreur de console sur le site publié ni dans les tests statiques.
 */
export const surHoteLocal = () => globalThis.__POI_ATLAS_LOCAL__ === true;

/**
 * Bandeau de mise à jour : une campagne publiée reste invisible sans ça, puisque le
 * service worker sert la donnée en cache d'abord.
 */
function proposerMiseAJour() {
  if (document.querySelector('#bandeau-maj')) return;
  const barre = document.createElement('div');
  barre.id = 'bandeau-maj';
  barre.setAttribute('role', 'status');
  barre.setAttribute('aria-live', 'polite');
  barre.style.cssText = [
    'position:fixed',
    'left:50%',
    'transform:translateX(-50%)',
    'bottom:calc(16px + env(safe-area-inset-bottom))',
    'z-index:9999',
    'display:flex',
    'gap:12px',
    'align-items:center',
    'padding:10px 14px',
    'border-radius:999px',
    'background:#1b1b1b',
    'color:#fbfaf8',
    'font:500 13px/1.3 system-ui,sans-serif',
    'box-shadow:0 6px 24px rgba(0,0,0,.35)',
  ].join(';');

  const texte = document.createElement('span');
  texte.textContent = 'Nouvelle version disponible.';

  const bouton = document.createElement('button');
  bouton.type = 'button';
  bouton.textContent = 'Recharger';
  bouton.style.cssText = [
    'min-height:44px',
    'min-width:88px',
    'padding:0 14px',
    'border:0',
    'border-radius:999px',
    'background:#fbfaf8',
    'color:#1b1b1b',
    'font:600 13px system-ui,sans-serif',
    'cursor:pointer',
  ].join(';');
  bouton.addEventListener('click', () => location.reload());

  barre.append(texte, bouton);
  document.body.append(barre);
}

/**
 * Détection de version **côté page** : on compare l'empreinte publiée au cache installé.
 * Plus fiable qu'un message du service worker, qui peut partir avant que la page écoute.
 */
async function verifierVersionPage() {
  try {
    const r = await fetch('/sw-manifest.json', { cache: 'no-store' });
    if (!r.ok) return;
    const { empreinte } = await r.json();
    if (!empreinte) return;
    const caches_ = await caches.keys();
    const installe = caches_.find((c) => c.startsWith('poi-atlas-'));
    if (installe && installe !== `poi-atlas-${empreinte}`) proposerMiseAJour();
  } catch {
    /* hors ligne ou pas de cache : rien à signaler */
  }
}

export async function enregistrer() {
  // en local, le service worker sert du HTML périmé et intercepte les POST : il est
  // réservé au site publié. Le test se fait sur l'hôte, sans requête : une sonde 404
  // laisserait une erreur dans la console de chaque page.
  if (surHoteLocal()) return { ok: false, raison: 'mode local : service worker désactivé' };
  if (!('serviceWorker' in navigator)) {
    return { ok: false, raison: 'navigateur sans service worker' };
  }
  try {
    const enregistrement = await navigator.serviceWorker.register('../sw.js', { scope: '../' });
    // on n'attend pas `ready` indéfiniment : l'installeur peut prendre du temps
    await Promise.race([
      navigator.serviceWorker.ready,
      new Promise((r) => setTimeout(r, 8000)),
    ]);
    return { ok: true, enregistrement };
  } catch (e) {
    return { ok: false, raison: e?.message ?? String(e) };
  }
}

/** Nom du cache applicatif, lu depuis le manifeste publié. */
export async function empreinteCourante() {
  try {
    const r = await fetch('../sw-manifest.json', { cache: 'no-store' });
    if (!r.ok) return null;
    const m = await r.json();
    return m.empreinte ?? null;
  } catch {
    return null;
  }
}
