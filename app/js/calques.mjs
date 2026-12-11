/**
 * app/js/calques.mjs — les calques de la carte, décrits par la donnée.
 *
 * Deux calques actifs par défaut : les lieux, et l'itinéraire. Ils ne sont pas codés ici :
 * `data/<slug>/calques.json` les décrit, et la carte les instancie. Ajouter un calque
 * « corridors » plus tard ne touchera pas au code de la carte.
 */

/** États possibles d'un calque. Un calque sans donnée est grisé avec sa raison, jamais absent. */
export const ETAT_CALQUE = {
  ACTIF: 'actif',
  INACTIF: 'inactif',
  VIDE: 'vide',
  INDISPONIBLE: 'indisponible',
};

/**
 * Construit la liste des calques d'une destination à partir de ce qui existe vraiment.
 * @param {{meta: object, pois: Array, itineraire: object|null, geometrie: object|null}} donnees
 */
export function calquesDisponibles({ meta, pois, itineraire, geometrie }) {
  const lieux = {
    id: 'lieux',
    libelle: 'Lieux',
    compte: pois.length,
    actif: true,
    etat: pois.length ? ETAT_CALQUE.ACTIF : ETAT_CALQUE.VIDE,
    raison: pois.length ? null : 'aucun lieu publié',
  };

  const trace = Boolean(geometrie?.features?.length);
  const itineraires = {
    id: 'itineraire',
    libelle: 'Itinéraire',
    compte: geometrie?.features?.length ?? 0,
    actif: trace,
    etat: trace
      ? ETAT_CALQUE.ACTIF
      : itineraire
        ? ETAT_CALQUE.VIDE
        : ETAT_CALQUE.INDISPONIBLE,
    raison: trace
      ? null
      : itineraire
        ? 'aucun tracé calculé'
        : 'itinéraire non calculé pour cette campagne',
  };

  return [lieux, itineraires];
}

/**
 * Le libellé d'un calque, toujours avec son compte : « Lieux 830 ».
 * Un calque sans compte affiche sa raison à la place.
 */
export function libelleCalque(calque) {
  return calque.compte
    ? `${calque.libelle} ${calque.compte.toLocaleString('fr-FR')}`
    : `${calque.libelle} — ${calque.raison ?? 'indisponible'}`;
}
