/**
 * app/js/nav.mjs — la navigation de l'application, une seule fois pour toutes les pages.
 *
 * Avant : chaque page avait ses propres liens, et deux n'en avaient aucun (console,
 * itinéraire). Depuis la console, il était impossible d'aller ailleurs.
 *
 * Deux formes, selon la page :
 *   - `monterNav()` : barre classique, en haut du document (catalogue, hors ligne, console) ;
 *   - `monterNav({ flottante: true })` : contrôle compact sur les pages plein écran
 *     (carte, itinéraire), pour ne pas voler 60 px de carte utile.
 */

import { monterSelecteur } from './theme.mjs';

const RACINE = new URL('../', import.meta.url);

// Trois destinations : « Carte » n'avait pas de sens sans destination choisie — la carte
// s'ouvre depuis une tuile. Paramètres est rendu en icône, à droite de la barre.
const DESTINATIONS = [
  { cle: 'cartes', libelle: 'Cartes', fichier: 'index.html' },
  // « Campagnes » mène au tableau de bord : c'est là qu'on pilote.
  { cle: 'voyages', libelle: 'Voyages', fichier: 'voyage.html' },
  { cle: 'campagnes', libelle: 'Campagnes', fichier: 'console/dash.html' },
  { cle: 'details', libelle: 'Détails', fichier: 'console/index.html' },
];

const PARAMETRES = { cle: 'parametres', libelle: 'Paramètres', fichier: 'parametres.html' };

const pageCourante = () => {
  const p = location.pathname.replace(/\/+$/, '');
  if (p.endsWith('/console/dash.html')) return 'campagnes';
  if (p.endsWith('voyage.html')) return 'voyages';
  if (p.endsWith('/console/index.html') || p.endsWith('/console')) return 'details';
  if (p.endsWith('carte.html') || p.endsWith('itineraire.html')) return 'cartes';
  if (p.endsWith('parametres.html') || p.endsWith('nouveau.html')) return 'parametres';
  if (p.endsWith('index.html') || p.endsWith('/app')) return 'cartes';
  return null;
};

/** La destination en cours suit d'une page à l'autre : changer d'écran ne doit pas la perdre. */
const destination = () => new URLSearchParams(location.search).get('d');

function urlDe(fichier) {
  const u = new URL(fichier, RACINE);
  const d = destination();
  if (d && (fichier === 'carte.html' || fichier === 'itineraire.html')) {
    u.searchParams.set('d', d);
  }
  return u.pathname + u.search;
}

function liens() {
  const courante = pageCourante();
  return DESTINATIONS.map((dest) => {
    const a = document.createElement('a');
    a.href = urlDe(dest.fichier);
    a.textContent = dest.libelle;
    a.className = 'nav-app-lien';
    if (dest.cle === courante) a.setAttribute('aria-current', 'page');
    return a;
  });
}

/** Barre classique : catalogue, hors ligne, console. */
function monterBarre() {
  const nav = document.createElement('nav');
  nav.className = 'nav-app';
  nav.setAttribute('aria-label', 'Navigation principale');

  // logo seul : le nom accessible le rend utilisable au lecteur d'écran
  const marque = document.createElement('a');
  marque.href = urlDe('index.html');
  marque.className = 'nav-app-marque';
  marque.setAttribute('aria-label', 'Accueil — Cartes');
  const logo = document.createElement('img');
  logo.src = urlDe('icon.svg');
  logo.alt = '';
  logo.width = 26;
  logo.height = 26;
  marque.append(logo);

  const liste = document.createElement('div');
  liste.className = 'nav-app-liens';
  liste.append(...liens());

  // Paramètres en icône, à l'extrême droite ; le thème vit désormais dans la page Paramètres
  const outils = document.createElement('div');
  outils.className = 'nav-app-outils';
  const reglages = document.createElement('a');
  reglages.href = urlDe(PARAMETRES.fichier);
  reglages.className = 'nav-app-reglages';
  reglages.setAttribute('aria-label', PARAMETRES.libelle);
  reglages.title = PARAMETRES.libelle;
  if (pageCourante() === PARAMETRES.cle) reglages.setAttribute('aria-current', 'page');
  reglages.innerHTML =
    '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">' +
    '<path d="M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z" fill="none" stroke="currentColor" stroke-width="1.6"/>' +
    '<path d="M19.4 13.5a7.7 7.7 0 0 0 0-3l1.7-1.3-1.7-3-2 .8a7.6 7.6 0 0 0-2.6-1.5L14.5 3h-3.4l-.3 2.5a7.6 7.6 0 0 0-2.6 1.5l-2-.8-1.7 3 1.7 1.3a7.7 7.7 0 0 0 0 3l-1.7 1.3 1.7 3 2-.8a7.6 7.6 0 0 0 2.6 1.5l.3 2.5h3.4l.3-2.5a7.6 7.6 0 0 0 2.6-1.5l2 .8 1.7-3-1.7-1.3Z" fill="none" stroke="currentColor" stroke-width="1.6"/>' +
    '</svg>';
  // sur grand écran, le sélecteur de thème reste à portée de main ; sur mobile il vit
  // dans la page Paramètres, où il ne prend pas la place d'une destination
  const selecteur = document.createElement('div');
  selecteur.className = 'nav-app-selecteur';
  monterSelecteur(selecteur, { compact: true });
  outils.append(selecteur, reglages);

  nav.append(marque, liste, outils);
  document.body.prepend(nav);
  return nav;
}

/**
 * Barre flottante : pages plein écran. Le panneau s'ouvre au clic, se ferme avec Échap,
 * et rend le focus au bouton — sinon on perd le clavier en pleine carte.
 */
function monterFlottante() {
  const enveloppe = document.createElement('div');
  enveloppe.className = 'nav-flottante';

  const bouton = document.createElement('button');
  bouton.type = 'button';
  bouton.className = 'nav-flottante-bouton';
  bouton.setAttribute('aria-expanded', 'false');
  bouton.setAttribute('aria-controls', 'nav-flottante-panneau');
  bouton.innerHTML = '<span class="nav-flottante-icone" aria-hidden="true">☰</span><span>Menu</span>';

  const panneau = document.createElement('nav');
  panneau.id = 'nav-flottante-panneau';
  panneau.className = 'nav-flottante-panneau';
  panneau.setAttribute('aria-label', 'Navigation principale');
  panneau.hidden = true;
  panneau.append(...liens());
  const pied = document.createElement('div');
  pied.className = 'nav-flottante-theme';
  monterSelecteur(pied, { compact: true });
  panneau.append(pied);

  const fermer = (rendreFocus = true) => {
    panneau.hidden = true;
    bouton.setAttribute('aria-expanded', 'false');
    if (rendreFocus) bouton.focus();
  };

  bouton.addEventListener('click', () => {
    const ouvre = panneau.hidden;
    panneau.hidden = !ouvre;
    bouton.setAttribute('aria-expanded', String(ouvre));
    if (ouvre) panneau.querySelector('a')?.focus();
  });

  panneau.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      fermer();
    }
    if (e.key === 'Tab') {
      // focus piégé tant que le panneau est ouvert
      const items = [...panneau.querySelectorAll('a')];
      const premier = items[0];
      const dernier = items.at(-1);
      if (e.shiftKey && document.activeElement === premier) {
        e.preventDefault();
        dernier.focus();
      } else if (!e.shiftKey && document.activeElement === dernier) {
        e.preventDefault();
        premier.focus();
      }
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !panneau.hidden) fermer();
  });

  document.addEventListener('click', (e) => {
    if (!panneau.hidden && !enveloppe.contains(e.target)) fermer(false);
  });

  enveloppe.append(bouton, panneau);
  document.body.prepend(enveloppe);
  return enveloppe;
}

/**
 * @param {{flottante?: boolean}} [options]
 */
export function monterNav({ flottante = false } = {}) {
  // la classe permet au bandeau de la page de descendre sous le bouton : sans elle, le
  // titre passait dessous (mesuré sur mobile, 390×844)
  // Sur un écran large, la barre est identique partout : c'est le même geste pour changer
  // d'écran. Sur mobile, une page plein écran garde le contrôle compact.
  const flottanteEffective = flottante && window.matchMedia('(max-width: 1023px)').matches;
  document.body.classList.add(flottanteEffective ? 'avec-nav-flottante' : 'avec-nav-barre');
  if (flottante) document.body.classList.add('page-plein-ecran');
  return flottanteEffective ? monterFlottante() : monterBarre();
}
