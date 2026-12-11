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

const DESTINATIONS = [
  { cle: 'cartes', libelle: 'Projets', fichier: 'index.html' },
  { cle: 'carte', libelle: 'Carte', fichier: 'carte.html' },
  { cle: 'console', libelle: 'Campagne', fichier: 'console/index.html' },
  { cle: 'parametres', libelle: 'Paramètres', fichier: 'parametres.html' },
];

const pageCourante = () => {
  const p = location.pathname.replace(/\/+$/, '');
  if (p.endsWith('/console/index.html') || p.endsWith('/console')) return 'console';
  if (p.endsWith('carte.html') || p.endsWith('itineraire.html')) return 'carte';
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

  const marque = document.createElement('a');
  marque.href = urlDe('index.html');
  marque.className = 'nav-app-marque';
  marque.textContent = 'POI-ATLAS';

  const liste = document.createElement('div');
  liste.className = 'nav-app-liens';
  liste.append(...liens());

  const outils = document.createElement('div');
  outils.className = 'nav-app-outils';
  monterSelecteur(outils, { compact: true });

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
