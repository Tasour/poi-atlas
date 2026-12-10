/**
 * app/js/enregistrement.mjs — enregistrement du service worker, partagé par les pages.
 *
 * Le service worker vit à la racine du site (et non dans app/) : sa portée couvre
 * ainsi /app/ *et* /data/, ce qui est indispensable pour servir les données hors ligne.
 */

export async function enregistrer() {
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
