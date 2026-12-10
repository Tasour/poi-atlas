/**
 * app/js/hors-ligne.mjs — helpers du mode hors ligne. Purs, testables sous Node.
 *
 * Le pack de tuiles n'est pas une région : c'est une liste d'identifiants énumérée
 * à la compilation (ADR-0007), rangée en paquets sous les plafonds du fournisseur.
 */

export const PREFIXE_TUILES = 'tiles-';
export const LOTS_PARALLELES = 4;

/** `https://…/{z}/{x}/{y}.pbf` + `12/3210/1654` → URL de la tuile. */
export function urlTuile(gabarit, cle) {
  const [z, x, y] = String(cle).split('/');
  return gabarit.replace('{z}', z).replace('{x}', x).replace('{y}', y);
}

/** `tiles-cambodge-9cb9a399d557` */
export const nomCacheTuiles = (slug, empreinte) => `${PREFIXE_TUILES}${slug}-${empreinte}`;

/** Taille lisible. */
export function formaterOctets(n) {
  if (!Number.isFinite(n) || n < 0) return '—';
  if (n < 1024) return `${Math.round(n)} o`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1).replace('.', ',')} Ko`;
  return `${(n / (1024 * 1024)).toFixed(1).replace('.', ',')} Mo`;
}

/** Durée lisible : 42 s, 4 min, 1 h 05. */
export function formaterDuree(secondes) {
  if (!Number.isFinite(secondes) || secondes < 0) return '—';
  if (secondes < 60) return `${Math.round(secondes)} s`;
  const min = Math.floor(secondes / 60);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  return `${h} h ${String(min % 60).padStart(2, '0')}`;
}

/**
 * Estimation du temps restant, à partir du débit observé.
 * Renvoie null si le débit est inconnu ou nul : mieux vaut ne rien dire qu'inventer.
 */
export function reste(restant, debitParSeconde) {
  if (!Number.isFinite(restant) || restant <= 0) return 0;
  if (!Number.isFinite(debitParSeconde) || debitParSeconde <= 0) return null;
  return restant / debitParSeconde;
}

/** Vérifie qu'un paquet du manifeste est exploitable avant de lancer quoi que ce soit. */
export function packValide(pack) {
  if (!pack || typeof pack !== 'object') return false;
  if (!pack.id || !Array.isArray(pack.tuiles) || pack.tuiles.length === 0) return false;
  if (typeof pack.count === 'number' && pack.count !== pack.tuiles.length) return false;
  return pack.tuiles.every((t) => /^\d+\/\d+\/\d+$/.test(t));
}

/** Plafonds du fournisseur, vérifiés côté client avant de télécharger. */
export const PLAFOND_TUILES = 3000;
export const PLAFOND_OCTETS = 50 * 1024 * 1024;

export function depassement(pack, octetsMoyens = 30000) {
  const raisons = [];
  if (pack.tuiles.length > PLAFOND_TUILES) raisons.push(`${pack.tuiles.length} tuiles > ${PLAFOND_TUILES}`);
  const estime = pack.octets_estimes ?? pack.tuiles.length * octetsMoyens;
  if (estime > PLAFOND_OCTETS) raisons.push(`${formaterOctets(estime)} > 50 Mo`);
  return raisons;
}

/** Extrait le gabarit de tuiles d'un TileJSON ou d'un style MapLibre. */
export function gabaritDepuis(doc) {
  if (!doc) return null;
  if (Array.isArray(doc.tiles) && doc.tiles.length) return doc.tiles[0];
  const sources = doc.sources ?? {};
  for (const source of Object.values(sources)) {
    if (Array.isArray(source.tiles) && source.tiles.length) return source.tiles[0];
    if (typeof source.url === 'string') return { tilejson: source.url };
  }
  return null;
}

/** Gabarits de glyphes à précacher pour que les libellés survivent hors ligne. */
export function glyphesDepuis(style, plages = ['0-255', '256-511']) {
  if (!style?.glyphs) return [];
  const polices = new Set();
  for (const couche of style.layers ?? []) {
    const police = couche.layout?.['text-font'];
    if (Array.isArray(police) && police.length) polices.add(police.join(','));
  }
  const urls = [];
  for (const police of polices) {
    for (const plage of plages) {
      urls.push(style.glyphs.replace('{fontstack}', encodeURIComponent(police)).replace('{range}', plage));
    }
  }
  return urls;
}
