/**
 * build/manifeste.mjs — manifestes générés : catalogue, meta, service worker.
 * Pur : on passe des contenus, on reçoit des objets prêts à sérialiser.
 */
import { createHash } from 'node:crypto';
import { statistiques } from './poi.mjs';

export const sha256 = (donnee) => createHash('sha256').update(donnee).digest('hex');

/** Entrée du catalogue : une tuile par destination. */
export function entreeDestination({ destination, pois, maj, cover }) {
  const st = statistiques(pois);
  const out = {
    slug: destination.slug,
    nom: destination.nom,
    bbox: destination.bbox,
    count: st.total,
    tiers: st.tiers,
    maj,
  };
  if (cover) out.cover = cover;
  // un audit géométrique raté se voit sur la tuile : une donnée fausse visible vaut mieux
  // qu'une donnée fausse silencieuse
  if (destination.audit?.verdict === 'invalide') {
    out.invalide = {
      hors_pays: destination.audit.hors,
      entites: destination.audit.entites,
      exemples: (destination.audit.exemples ?? []).slice(0, 3),
    };
  }
  return out;
}

/** Métadonnées d'une destination : ce que la console et le pré-vol lisent. */
export function metaDestination({ destination, pois, maj, packs }) {
  const st = statistiques(pois);
  return {
    version: '1.0',
    slug: destination.slug,
    nom: destination.nom,
    // nom des polygones Natural Earth : sert au masque « hors pays » de la carte
    nom_en: destination.nom_en ?? null,
    bbox: destination.bbox,
    genere_le: maj,
    stats: st,
    packs: packs.map((p) => ({ id: p.id, count: p.count, z_min: p.z_min, z_max: p.z_max })),
    tuiles_total: packs.reduce((n, p) => n + p.count, 0),
  };
}

/**
 * Manifeste du service worker : chaque fichier publié, avec son empreinte.
 * @param {{chemin: string, contenu: string|Uint8Array}[]} fichiers
 */
export function manifesteServiceWorker({ version, fichiers }) {
  const liste = fichiers
    .map((f) => ({ chemin: f.chemin, sha256: sha256(f.contenu).slice(0, 16) }))
    .sort((a, b) => a.chemin.localeCompare(b.chemin));
  // empreinte globale : c'est elle qui nomme le cache du service worker, donc
  // un changement de contenu invalide le cache même si la date ne bouge pas
  const empreinte = sha256(liste.map((f) => f.chemin + ':' + f.sha256).join('|')).slice(0, 12);

  return {
    version,
    empreinte,
    fichiers: fichiers
      .map((f) => ({
        chemin: f.chemin,
        octets: typeof f.contenu === 'string' ? new TextEncoder().encode(f.contenu).length : f.contenu.length,
        sha256: sha256(f.contenu).slice(0, 16),
      }))
      .sort((a, b) => a.chemin.localeCompare(b.chemin)),
    total_octets: fichiers.reduce(
      (n, f) =>
        n + (typeof f.contenu === 'string' ? new TextEncoder().encode(f.contenu).length : f.contenu.length),
      0,
    ),
  };
}
