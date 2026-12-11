/**
 * app/js/menu.js — catalogue de tuiles.
 *
 * Cinq états, sans exception : chargement, prêt, vide, erreur, hors ligne.
 * Aucun spinner plein écran : les squelettes du HTML ont le format final.
 */
import qrcode from '../vendor/qr/qrcode.mjs';
import { enregistrer } from './enregistrement.mjs';

const $ = (sel, racine = document) => racine.querySelector(sel);

const grille = $('#grille');
const etat = $('#etat');
const modele = $('#modele-tuile');
const boutonQr = $('#bouton-qr');
const boutonInstaller = $('#bouton-installer');
const dialogue = $('#dialogue-qr');

const CATALOGUE = new URL('../../data/destinations.json', import.meta.url);
const CARTE = new URL('../carte.html', import.meta.url);

let destinations = [];

/** États d'une tuile — trois états terminaux, jamais un seul. */
const ETIQUETTES = {
  complet: 'complet',
  partiel: 'partiel',
  interrompu: 'interrompu',
  'en cours': 'en cours',
  jamais: 'à préparer',
};

/** Le pilotage (création de projet) n'existe que sur l'application locale. */
const modeLocal = Boolean(window.__POI_ATLAS_LOCAL__);

/** Affiche un état. `reprise` ajoute un bouton d'action à côté du message. */
function dire(texte, { type = '', reprise = null } = {}) {
  etat.replaceChildren();
  etat.dataset.type = type;
  const span = document.createElement('span');
  span.textContent = texte;
  etat.append(span);
  if (reprise) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'bouton';
    b.textContent = reprise.libelle;
    b.addEventListener('click', reprise.action, { once: true });
    etat.append(b);
  }
}

const dateFr = (iso) => {
  const d = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
};

/** Vide la grille, squelettes compris : après le premier rendu, il n'y a plus
 *  de squelette, et en cas d'erreur non plus. */
const videLaGrille = () => {
  grille.replaceChildren();
};

function afficherHorsLigne() {
  const badge = !navigator.onLine;
  for (const cellule of grille.querySelectorAll('.cellule')) {
    const zone = cellule.querySelector('.tuile-actions');
    if (!zone) continue;
    const existe = zone.querySelector('.badge-hors-ligne');
    if (badge && !existe) {
      const b = document.createElement('span');
      b.className = 'badge-hors-ligne';
      b.textContent = `hors ligne · version du ${cellule.dataset.maj ?? ''}`;
      zone.append(b);
    } else if (!badge && existe) {
      existe.remove();
    }
  }
}

function rendre(liste) {
  videLaGrille();
  grille.dataset.nb = String(Math.min(liste.length, 3));
  for (const d of liste) {
    const frag = modele.content.cloneNode(true);
    const lien = frag.querySelector('a.tuile');
    const img = frag.querySelector('img');

    lien.href = `${CARTE.pathname}?d=${encodeURIComponent(d.slug)}`;
    frag.querySelector('.cellule').dataset.maj = dateFr(d.maj);

    if (d.cover) {
      img.src = new URL(`${d.slug}/${d.cover}`, CATALOGUE).pathname;
      img.alt = '';
    } else {
      // sans photo, la tuile ne garde pas un cadre vide de 300 px : elle se compacte
      img.remove();
      frag.querySelector('.cellule').classList.add('sans-image');
    }

    frag.querySelector('.tuile-titre').textContent = d.nom;
    frag.querySelector('.tuile-sous').textContent = d.count
      ? `${d.count} ${d.count > 1 ? 'lieux' : 'lieu'} · mis à jour le ${dateFr(d.maj)}`
      : 'aucune donnée publiée — lance une collecte';

    const tiers = frag.querySelector('.tuile-tiers');
    const noms = { A: 'immanquables', B: 'à voir', C: 'si sur place' };
    for (const [t, n] of Object.entries(d.tiers)) {
      if (!n) continue;
      const p = document.createElement('span');
      p.className = `point point-${t.toLowerCase()}`;
      p.append(document.createTextNode(String(n)));
      const lu = document.createElement('span');
      lu.className = 'sr';
      lu.textContent = ` ${noms[t]}`;
      p.append(lu);
      tiers.append(p);
    }

    // état de la tuile : un projet « complet » ne veut pas dire la même chose qu'un
    // projet « partiel », et une tuile sans campagne n'est pas une tuile en échec
    if (d.etat && d.etat !== 'complet') {
      const badge = document.createElement('span');
      badge.className = `badge-etat badge-${d.etat.replace(' ', '-')}`;
      badge.textContent = ETIQUETTES[d.etat] ?? d.etat;
      if (d.manques?.length) badge.title = d.manques.join(' · ');
      frag.querySelector('.tuile-actions')?.append(badge);
    }

    grille.append(frag);
  }

  if (modeLocal) {
    const cellule = document.createElement('li');
    cellule.className = 'cellule cellule-nouveau';
    const lien = document.createElement('a');
    lien.href = 'nouveau.html';
    lien.className = 'tuile-nouveau';
    lien.innerHTML = '<span class="plus" aria-hidden="true">+</span><span>Nouveau projet</span>';
    cellule.append(lien);
    grille.append(cellule);
  }

  afficherHorsLigne();
}

async function charger() {
  grille.setAttribute('aria-busy', 'true');
  dire('Chargement du catalogue…');
  try {
    if (modeLocal) {
      const rl = await fetch('/api/projets', { cache: 'no-store' });
      if (rl.ok) {
        const doc = await rl.json();
        destinations = (doc.projets ?? []).map((p) => ({
          slug: p.slug,
          nom: p.nom,
          count: p.nbPoi ?? 0,
          tiers: p.tiers ?? {},
          maj: p.maj ?? new Date().toISOString().slice(0, 10),
          etat: p.etat,
          manques: p.manques,
          cover: p.cover,
        }));
        if (destinations.length) {
          rendre(destinations);
          grille.setAttribute('aria-busy', 'false');
          dire(`${destinations.length} projet${destinations.length > 1 ? 's' : ''}`, { type: 'pret' });
          return;
        }
      }
    }

    const r = await fetch(CATALOGUE, { cache: 'no-cache' });
    if (!r.ok) throw new Error(`réponse ${r.status}`);
    const doc = await r.json();
    destinations = doc.destinations ?? [];

    if (destinations.length === 0) {
      videLaGrille();
      grille.setAttribute('aria-busy', 'false');
      dire('Aucune destination pour le moment.', { type: 'vide' });
      return;
    }

    rendre(destinations);
    grille.setAttribute('aria-busy', 'false');
    dire(
      `${destinations.length} ${destinations.length > 1 ? 'destinations' : 'destination'}`,
      { type: 'pret' },
    );
  } catch (e) {
    videLaGrille();
    grille.setAttribute('aria-busy', 'false');
    const horsLigne = !navigator.onLine;
    dire(
      horsLigne
        ? "Hors ligne, et aucune version en cache n'est disponible."
        : `Le catalogue n'a pas pu être chargé (${e.message}).`,
      { type: 'erreur', reprise: { libelle: 'Réessayer', action: charger } },
    );
  }
}

// ---------- installation ----------

let invite = null;
const estInstallee = () =>
  window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  invite = e;
  if (!estInstallee()) boutonInstaller.hidden = false;
});

boutonInstaller?.addEventListener('click', async () => {
  if (!invite) return;
  invite.prompt();
  await invite.userChoice;
  invite = null;
  boutonInstaller.hidden = true;
});

if (estInstallee()) boutonInstaller.hidden = true;

// ---------- QR ----------

function dessinerQr(texte) {
  const cible = $('#qr-cible');
  const q = qrcode(0, 'M');
  q.addData(texte);
  q.make();
  const n = q.getModuleCount();
  const rects = [];
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (q.isDark(y, x)) rects.push(`<rect x="${x}" y="${y}" width="1" height="1"/>`);
    }
  }
  cible.innerHTML =
    `<svg viewBox="0 0 ${n} ${n}" role="img" aria-label="QR code de l'adresse du catalogue" ` +
    `shape-rendering="crispEdges"><g fill="currentColor">${rects.join('')}</g></svg>`;
}

boutonQr?.addEventListener('click', () => {
  const url = new URL('.', location.href).href;
  dessinerQr(url);
  $('#qr-url').textContent = url;
  dialogue.showModal();
});

dialogue?.addEventListener('close', () => {
  $('#qr-cible').replaceChildren();
});

// ---------- réseau ----------

window.addEventListener('online', () => {
  if (destinations.length) charger();
  else afficherHorsLigne();
});
window.addEventListener('offline', afficherHorsLigne);

// ---------- départ ----------

charger();

// hors ligne : le service worker précache tout le contenu au premier chargement
enregistrer();
