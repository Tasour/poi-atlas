/**
 * app/js/menu.js — catalogue de tuiles.
 *
 * Cinq états, sans exception : chargement, prêt, vide, erreur, hors ligne.
 * Aucun spinner plein écran : les squelettes du HTML ont le format final.
 */
import { enregistrer } from './enregistrement.mjs';

const $ = (sel, racine = document) => racine.querySelector(sel);

const grille = $('#grille');
const etat = $('#etat');
const modele = $('#modele-tuile');
const boutonInstaller = $('#bouton-installer');

const CATALOGUE = new URL('../../data/destinations.json', import.meta.url);
const VOYAGES = new URL('../../data/voyages.json', import.meta.url);
const VOYAGE = new URL('../voyage.html', import.meta.url);
const CARTE = new URL('../carte.html', import.meta.url);
const CONSOLE = new URL('../console/index.html', import.meta.url);

let destinations = [];
let voyages = [];
let voyagesAjoutes = false;

/** États d'une tuile — trois états terminaux, jamais un seul. */
const ETIQUETTES = {
  complet: 'complet',
  partiel: 'partiel',
  'complet · à enrichir': 'à enrichir',
  interrompu: 'interrompu',
  'en cours': 'en cours',
  jamais: 'à préparer',
};

/** Le pilotage (création de projet) n'existe que sur l'application locale. */
const modeLocal = Boolean(window.__POI_ATLAS_LOCAL__);

/**
 * Préférences de la mosaïque : favoris et tuiles masquées. Elles vivent dans le navigateur
 * (`localStorage`), pas dans le projet : c'est un point de vue de lecture, pas une donnée.
 */
const CLE_PREFS = 'poi-atlas:tuiles';
const lirePrefs = () => {
  try {
    const d = JSON.parse(localStorage.getItem(CLE_PREFS) ?? '{}');
    return { favoris: d.favoris ?? [], masquees: d.masquees ?? [] };
  } catch {
    return { favoris: [], masquees: [] };
  }
};
const ecrirePrefs = (prefs) => {
  try {
    localStorage.setItem(CLE_PREFS, JSON.stringify(prefs));
  } catch {
    /* mode privé : les préférences ne survivront pas, la mosaïque reste utilisable */
  }
};
let prefs = lirePrefs();
let montrerMasquees = false;

/** Runs en cours par projet : une tuile « en cours » doit ouvrir le dashboard du run. */
let runsEnCours = {};

async function chargerRunsEnCours() {
  if (!modeLocal) return;
  try {
    const r = await fetch('/api/runs', { headers: { accept: 'application/json' } });
    if (!r.ok || !(r.headers.get('content-type') ?? '').includes('json')) return;
    const { runs = [] } = await r.json();
    for (const run of runs) {
      if (run.etat !== 'en cours') continue;
      const slug = run.id.replace(/^[0-9]{8}T[0-9]{6}-/, '');
      runsEnCours[slug] ??= run; // le premier rencontré est le plus récent (liste triée)
    }
  } catch {
    /* pas d'API : pas de tuile en cours */
  }
}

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

async function rendreAvecRuns(destinations) {
  await chargerRunsEnCours();
  rendre(destinations);
}

function rendre(liste) {
  videLaGrille();
  voyagesAjoutes = false;
  const visibles = liste
    .filter((d) => montrerMasquees || !prefs.masquees.includes(d.slug))
    .sort((a, b) => {
      const fa = prefs.favoris.includes(a.slug) ? 0 : 1;
      const fb = prefs.favoris.includes(b.slug) ? 0 : 1;
      return fa - fb;
    });
  liste = visibles;
  grille.dataset.nb = String(Math.min(liste.length, 3));
  for (const d of liste) {
    const frag = modele.content.cloneNode(true);
    const lien = frag.querySelector('a.tuile');
    const img = frag.querySelector('img');

    const enCours = runsEnCours[d.slug];
    // une campagne en cours s'observe sur le tableau de bord, pas dans la console détaillée
    lien.href = enCours
      ? `/app/console/dash.html?run=${encodeURIComponent(enCours.id)}`
      : `${CARTE.pathname}?d=${encodeURIComponent(d.slug)}`;
    if (enCours) {
      lien.setAttribute('aria-label', `${d.nom} — campagne en cours, ouvrir le suivi`);
      frag.querySelector('.cellule').classList.add('en-cours');
    }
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

    // audit raté : la tuile le dit, au lieu de laisser croire que la donnée est bonne
    if (d.invalide) {
      frag.querySelector('.cellule').classList.add('invalide');
      const badge = document.createElement('span');
      badge.className = 'tuile-badge-invalide';
      badge.textContent = `données invalides · ${d.invalide.hors}/${d.invalide.entites} hors du pays`;
      frag.querySelector('.tuile-titre').after(badge);
    }
    frag.querySelector('.tuile-sous').textContent = enCours
      ? `campagne en cours · ${enCours.pages ?? 0} pages` +
        (enCours.etage ? ` · ${enCours.etage}` : '') +
        (enCours.dernier
          ? ` · il y a ${Math.max(0, Math.round((Date.now() - new Date(enCours.dernier).getTime()) / 1000))} s`
          : '')
      : d.count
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

    // actions par tuile : favori et masquer
    const actions = frag.querySelector('.tuile-actions');
    if (actions) {
      const favori = document.createElement('button');
      favori.type = 'button';
      favori.className = 'tuile-action';
      const estFavori = prefs.favoris.includes(d.slug);
      favori.setAttribute('aria-pressed', String(estFavori));
      favori.setAttribute('aria-label', `Épingler ${d.nom} en favori`);
      favori.textContent = estFavori ? '★' : '☆';
      favori.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        prefs.favoris = estFavori
          ? prefs.favoris.filter((x) => x !== d.slug)
          : [...prefs.favoris, d.slug];
        ecrirePrefs(prefs);
        rendre(destinations);
      });

      const masquer = document.createElement('button');
      masquer.type = 'button';
      masquer.className = 'tuile-action';
      masquer.setAttribute('aria-label', estFavori ? 'Masquer cette tuile' : `Masquer ${d.nom}`);
      masquer.textContent = montrerMasquees && prefs.masquees.includes(d.slug) ? '↺' : '⤫';
      masquer.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        prefs.masquees = prefs.masquees.includes(d.slug)
          ? prefs.masquees.filter((x) => x !== d.slug)
          : [...prefs.masquees, d.slug];
        ecrirePrefs(prefs);
        rendre(destinations);
      });

      actions.append(favori, masquer);
    }

    grille.append(frag);
  }

  ajouterVoyages();

  // une tuile masquée n'est pas supprimée : on peut la retrouver
  if (prefs.masquees.length) {
    const pied = document.createElement('li');
    pied.className = 'cellule cellule-prefs';
    const bouton = document.createElement('button');
    bouton.type = 'button';
    bouton.className = 'lien-prefs';
    bouton.setAttribute('aria-pressed', String(montrerMasquees));
    bouton.textContent = montrerMasquees
      ? `Masquer les ${prefs.masquees.length} tuile(s) masquée(s)`
      : `${prefs.masquees.length} tuile(s) masquée(s) — afficher`;
    bouton.addEventListener('click', () => {
      montrerMasquees = !montrerMasquees;
      rendre(destinations);
    });
    pied.append(bouton);
    grille.append(pied);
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

function tuileVoyage(v) {
  const li = document.createElement('li');
  li.className = 'cellule cellule-voyage';
  const a = document.createElement('a');
  a.className = 'tuile tuile-voyage';
  a.href = `${VOYAGE.pathname}?v=${encodeURIComponent(v.slug)}`;

  const haut = document.createElement('div');
  haut.className = 'voyage-haut';
  const badge = document.createElement('span');
  badge.className = 'badge-voyage';
  badge.textContent = 'Voyage';
  const etatV = document.createElement('span');
  etatV.className = `etat-voyage ${v.complet ? 'ok' : 'partiel'}`;
  etatV.textContent = v.complet ? 'complet' : 'partiel';
  haut.append(badge, etatV);

  const titre = document.createElement('h3');
  titre.className = 'voyage-titre';
  titre.textContent = v.titre;

  const dates = document.createElement('p');
  dates.className = 'voyage-dates';
  dates.textContent = `${v.jours} jours · ${v.date_debut} → ${v.date_fin}`;

  const pays = document.createElement('p');
  pays.className = 'voyage-pays';
  pays.textContent = v.pays.join(' · ');

  const couv = document.createElement('p');
  couv.className = 'voyage-couverture';
  const barre = document.createElement('span');
  barre.className = 'barre';
  const jauge = document.createElement('span');
  jauge.className = 'jauge';
  jauge.style.width = `${v.a_total ? Math.round((v.a_couverts / v.a_total) * 100) : 0}%`;
  barre.append(jauge);
  const txt = document.createElement('span');
  txt.textContent = `${v.a_couverts}/${v.a_total} A · ${v.etapes} étapes`;
  couv.append(barre, txt);

  a.append(haut, titre, dates, pays, couv);
  li.append(a);
  return li;
}

/** Ajoute les tuiles de voyage sans reconstruire la grille des destinations. */
function ajouterVoyages() {
  if (voyagesAjoutes || !voyages.length) return;
  for (const v of voyages) grille.append(tuileVoyage(v));
  voyagesAjoutes = true;
}

async function chargerVoyages() {
  try {
    const r = await fetch(VOYAGES, { cache: 'no-cache' });
    if (!r.ok) return;
    const j = await r.json();
    voyages = Array.isArray(j.voyages) ? j.voyages : [];
  } catch {
    // un catalogue de voyages absent n'empêche pas d'afficher les destinations
    voyages = [];
  }
}

async function charger() {
  // lu avant tout rendu : le chemin « cache hors ligne » rend aussi des tuiles, et une
  // tuile sans son run en cours pointerait vers la carte au lieu du suivi
  await chargerRunsEnCours();
  const voyagesEnCours = chargerVoyages();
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
          await voyagesEnCours;
          ajouterVoyages();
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

    // les runs en cours sont lus avant le rendu : une tuile « en cours » ouvre le dashboard
    await rendreAvecRuns(destinations);
    await voyagesEnCours;
    ajouterVoyages();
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
