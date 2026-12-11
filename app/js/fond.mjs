/**
 * app/js/fond.mjs — le choix du fond de carte, partagé.
 *
 * Extrait de carte.js : l'itinéraire en a besoin aussi, et importer carte.js exécutait
 * son `demarrer()` qui attend le DOM de la carte (erreur mesurée).
 */
export const STYLE_DISTANT = 'https://tiles.openfreemap.org/styles/liberty';

/**
 * On ne demande pas à MapLibre de « se débrouiller » : on vérifie le style avant, pour
 * que la bascule soit déterministe et testable.
 * @param {'schema'|null} force  `'schema'` impose le fond embarqué (tests, hors ligne).
 */
export async function choisirFond(force = null) {
  if (force === 'schema') return { schema: true, raison: 'imposé' };
  try {
    const r = await fetch(STYLE_DISTANT, { signal: AbortSignal.timeout(4000) });
    if (!r.ok) return { schema: true, raison: `style distant : ${r.status}` };
    const j = await r.json();
    if (!j || j.version !== 8) return { schema: true, raison: 'style illisible' };
    return { schema: false, style: STYLE_DISTANT };
  } catch (e) {
    return { schema: true, raison: `style distant injoignable (${e.name})` };
  }
}

/** Style à donner à MapLibre pour le fond schématique embarqué. */
export async function styleSchema() {
  // chemin relatif à la **page** (les deux pages vivent dans /app/) : un chemin relatif au
  // module donnait /basemap/… et un 404 (mesuré)
  const r = await fetch('basemap/cambodge-natural-earth.geojson');
  if (!r.ok) throw new Error(`fond schématique indisponible (${r.status})`);
  const data = await r.json();
  return {
    version: 8,
    sources: {
      schema: { type: 'geojson', data },
    },
    layers: [
      {
        id: 'fond',
        type: 'background',
        paint: { 'background-color': '#f2efe9' },
      },
      {
        id: 'schema-eau',
        type: 'fill',
        source: 'schema',
        filter: ['==', ['get', 'kind'], 'lac'],
        paint: { 'fill-color': '#bcd7ea' },
      },
      {
        id: 'schema-terre',
        type: 'fill',
        source: 'schema',
        filter: ['!=', ['get', 'kind'], 'lac'],
        paint: { 'fill-color': '#eee9e0', 'fill-outline-color': '#c9c2b4' },
      },
      {
        id: 'schema-fleuves',
        type: 'line',
        source: 'schema',
        filter: ['==', ['get', 'kind'], 'fleuve'],
        paint: { 'line-color': '#9dc4dd', 'line-width': 1.6 },
      },
    ],
  };
}
