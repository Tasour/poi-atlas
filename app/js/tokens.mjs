/**
 * app/js/tokens.mjs — lecture des couleurs de thème depuis le JavaScript.
 *
 * Les valeurs vivent dans `theme.css`. Ce fichier ne contient que des **secours**, utilisés
 * si un token manque : sans eux, MapLibre reçoit une couleur vide et lève une erreur de
 * parsing au milieu d'un rendu.
 *
 * Un test vérifie qu'aucune couleur littérale n'existe ailleurs que dans `theme.css` et ici.
 */

const SECOURS = {
  '--fond': '#fbfaf8',
  '--surface': '#ffffff',
  '--encre': '#17171a',
  '--encre-doux': '#5b5b66',
  '--bord': '#e3e1dc',
  '--tier-a': '#c0392b',
  '--tier-b': '#b7791f',
  '--tier-c': '#5b6b7c',
  '--carte-fond': '#f2efe9',
  '--carte-terre': '#eee9e0',
  '--carte-eau': '#bcd7ea',
  '--carte-trait': '#c9c2b4',
  '--carte-halo': '#ffffff',
  '--grappe-fond': '#17171a',
  '--grappe-texte': '#fbfaf8',
  '--puce-active-fond': '#17171a',
  '--puce-active-texte': '#fbfaf8',
  '--mode-route': '#d1462f',
  '--mode-avion': '#2f6fd1',
  '--mode-bus': '#b7791f',
  '--mode-train': '#1f8a70',
  '--mode-bateau': '#3f7fa8',
  '--mode-velo': '#6a4c93',
  '--mode-marche': '#4a7c59',
  '--mode-estimation': '#8a8a8a',
};

/** Couleur d'un token, lue sur <html>. */
export function token(nom) {
  const valeur = getComputedStyle(document.documentElement).getPropertyValue(nom).trim();
  return valeur || SECOURS[nom] || '#000000';
}

/** Table des couleurs utiles à la carte, relue à chaque bascule de thème. */
export function couleursCarte() {
  return {
    A: token('--tier-a'),
    B: token('--tier-b'),
    C: token('--tier-c'),
    halo: token('--carte-halo'),
    fond: token('--carte-fond'),
    terre: token('--carte-terre'),
    eau: token('--carte-eau'),
    trait: token('--carte-trait'),
    encre: token('--encre'),
    grappe: token('--grappe-fond'),
    grappeTexte: token('--grappe-texte'),
  };
}

/** Couleurs des modes de transport, pour la couche d'itinéraire. */
export function couleursModes() {
  return {
    route: token('--mode-route'),
    avion: token('--mode-avion'),
    bus: token('--mode-bus'),
    train: token('--mode-train'),
    bateau: token('--mode-bateau'),
    estimation: token('--mode-estimation'),
    velo: token('--mode-velo'),
    marche: token('--mode-marche'),
  };
}
