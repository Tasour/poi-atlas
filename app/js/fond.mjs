/**
 * app/js/fond.mjs — le fond de carte : distant ou schématique, clair ou sombre.
 *
 * Deux principes :
 *   1. on **vérifie** le style avant de le donner à MapLibre, pour que la bascule soit
 *      déterministe et testable ;
 *   2. aucune couleur littérale : le fond schématique lit les tokens de `theme.css`, donc
 *      il suit le thème sans qu'on ait à le redessiner.
 */

import { token } from './tokens.mjs';

export const STYLES = {
  light: 'https://tiles.openfreemap.org/styles/liberty',
  dark: 'https://tiles.openfreemap.org/styles/dark',
};

/** Style distant du thème courant. */
export const styleDistant = (theme = document.documentElement.dataset.theme) =>
  theme === 'dark' ? STYLES.dark : STYLES.light;


/**
 * Choisit le fond. On ne demande pas à MapLibre de « se débrouiller » : on teste le style
 * avant, pour que la bascule soit déterministe et testable.
 * @param {'schema'|null} force  `'schema'` impose le fond embarqué (tests, hors ligne).
 */
export async function choisirFond(force = null, theme = document.documentElement.dataset.theme) {
  if (force === 'schema') return { schema: true, raison: 'imposé' };
  const url = styleDistant(theme);
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (!r.ok) return { schema: true, raison: `style distant : ${r.status}` };
    const j = await r.json();
    if (!j || j.version !== 8) return { schema: true, raison: 'style illisible' };
    return { schema: false, style: url };
  } catch (e) {
    return { schema: true, raison: `style distant injoignable (${e.name})` };
  }
}

/** Style schématique local : aucune tuile, aucun glyphe, donc lisible hors ligne. */
export async function styleSchema() {
  const r = await fetch('basemap/cambodge-natural-earth.geojson');
  if (!r.ok) throw new Error(`fond schématique indisponible (${r.status})`);
  const data = await r.json();
  return {
    version: 8,
    sources: { schema: { type: 'geojson', data } },
    layers: [
      { id: 'fond', type: 'background', paint: { 'background-color': token('--carte-fond') } },
      {
        id: 'schema-eau',
        type: 'fill',
        source: 'schema',
        filter: ['==', ['get', 'kind'], 'lac'],
        paint: { 'fill-color': token('--carte-eau') },
      },
      {
        id: 'schema-terre',
        type: 'fill',
        source: 'schema',
        filter: ['!=', ['get', 'kind'], 'lac'],
        paint: { 'fill-color': token('--carte-terre'), 'fill-outline-color': token('--carte-trait') },
      },
      {
        id: 'schema-fleuves',
        type: 'line',
        source: 'schema',
        filter: ['==', ['get', 'kind'], 'fleuve'],
        paint: { 'line-color': token('--carte-eau'), 'line-width': 1.6 },
      },
    ],
  };
}
