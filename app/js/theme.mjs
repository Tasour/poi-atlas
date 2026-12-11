/**
 * app/js/theme.mjs — clair, sombre, ou automatique.
 *
 * Trois états, un seul stockage (`localStorage`), et une résolution qui produit toujours
 * `data-theme="light"` ou `"dark"` sur <html> : le CSS ne connaît pas la notion d'auto.
 *
 * Le script anti-flash de chaque page applique le thème **avant le premier rendu** ; ce
 * module prend le relais pour la bascule en direct et l'écoute du système.
 */

export const CLE = 'poi-atlas:theme';
export const CHOIX = ['auto', 'clair', 'sombre'];

const media = () => window.matchMedia('(prefers-color-scheme: dark)');

/** Choix enregistré : 'auto' par défaut. */
export function choix() {
  try {
    const v = localStorage.getItem(CLE);
    return CHOIX.includes(v) ? v : 'auto';
  } catch {
    return 'auto';
  }
}

/** Thème effectif pour un choix donné. */
export function resoudre(c = choix(), sombreSysteme = media().matches) {
  if (c === 'sombre') return 'dark';
  if (c === 'clair') return 'light';
  return sombreSysteme ? 'dark' : 'light';
}

/** Applique le thème et met à jour la couleur de barre du navigateur. */
export function appliquer(c = choix()) {
  const theme = resoudre(c);
  document.documentElement.dataset.theme = theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    // la couleur de barre suit le fond réel, lu dans les tokens
    const fond = getComputedStyle(document.documentElement).getPropertyValue('--theme-color').trim();
    if (fond) meta.setAttribute('content', fond);
  }
  document.documentElement.dataset.themeChoix = c;
  return theme;
}

/** Enregistre un choix, applique, et prévient les abonnés. */
export function definir(c) {
  const valeur = CHOIX.includes(c) ? c : 'auto';
  try {
    localStorage.setItem(CLE, valeur);
  } catch {
    /* navigation privée : le choix ne survivra pas, l'affichage reste correct */
  }
  const theme = appliquer(valeur);
  for (const f of abonnes) f({ choix: valeur, theme });
  return { choix: valeur, theme };
}

const abonnes = new Set();

// au chargement, on aligne la barre du navigateur sur le thème déjà posé par le script
// anti-flash : sans cela, un téléphone en mode sombre garde une barre blanche.
if (typeof document !== 'undefined') appliquer();

/**
 * Suit le système **quand le choix est automatique**, et se tait sinon : un choix manuel
 * qui se ferait écraser par le système serait une régression silencieuse.
 */
export function suivre(callback) {
  abonnes.add(callback);
  const onChange = () => {
    if (choix() !== 'auto') return;
    const theme = appliquer('auto');
    callback({ choix: 'auto', theme });
  };
  media().addEventListener('change', onChange);
  return () => {
    abonnes.delete(callback);
    media().removeEventListener('change', onChange);
  };
}

/**
 * Monte un sélecteur à trois états dans un conteneur.
 * Trois options, pas deux : un bouton à deux états rend impossible le retour à l'auto.
 */
export function monterSelecteur(conteneur, { compact = false } = {}) {
  const groupe = document.createElement('div');
  groupe.className = compact ? 'theme-selecteur theme-selecteur--compact' : 'theme-selecteur';
  groupe.setAttribute('role', 'radiogroup');
  groupe.setAttribute('aria-label', 'Thème d’affichage');

  const libelles = { auto: 'Auto', clair: 'Clair', sombre: 'Sombre' };
  const maj = () => {
    for (const b of groupe.querySelectorAll('button')) {
      b.setAttribute('aria-checked', String(b.dataset.choix === choix()));
      b.tabIndex = b.dataset.choix === choix() ? 0 : -1;
    }
  };

  for (const c of CHOIX) {
    const b = document.createElement('button');
    b.type = 'button';
    b.role = 'radio';
    b.dataset.choix = c;
    b.textContent = libelles[c];
    b.className = 'theme-option';
    b.addEventListener('click', () => {
      definir(c);
      maj();
    });
    groupe.append(b);
  }

  groupe.addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    const courant = choix();
    const i = CHOIX.indexOf(courant);
    const suivant = CHOIX[(i + (e.key === 'ArrowRight' ? 1 : CHOIX.length - 1)) % CHOIX.length];
    definir(suivant);
    maj();
    groupe.querySelector(`[data-choix="${suivant}"]`)?.focus();
  });

  conteneur.append(groupe);
  maj();
  suivre(maj);
  return groupe;
}
