/**
 * build/json.mjs — sérialisation déterministe.
 *
 * Deux builds doivent produire des octets identiques : ordre des clés trié,
 * indentation fixe, saut de ligne final. C'est la base du test de reproductibilité.
 */

export function stable(valeur) {
  if (Array.isArray(valeur)) return valeur.map(stable);
  if (valeur && typeof valeur === 'object') {
    const out = {};
    for (const cle of Object.keys(valeur).sort()) out[cle] = stable(valeur[cle]);
    return out;
  }
  return valeur;
}

export const json = (valeur) => JSON.stringify(stable(valeur), null, 2) + '\n';
