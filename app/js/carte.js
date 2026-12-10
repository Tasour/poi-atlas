/**
 * app/js/carte.js — carte plein écran.
 *
 * Ordre de priorité : les marqueurs avant les tuiles, les tuiles avant le décor.
 * Si le style distant ne répond pas, on bascule sur le fond schématique embarqué :
 * la carte reste lisible, jamais vide.
 */
import {
  Map as CarteMapLibre,
  NavigationControl,
  Popup,
  setWorkerUrl,
} from '../vendor/maplibre/maplibre-gl.mjs';

// le worker est vendorisé à côté du module : on le déclare explicitement plutôt
// que de compter sur une résolution automatique qui dépend du bundler
setWorkerUrl(new URL('../vendor/maplibre/maplibre-gl-worker.mjs', import.meta.url).href);
import { modeleFiche, srcset } from './fiche.mjs';
import { enregistrer } from './enregistrement.mjs';
import {
  categoriesPresentes,
  compterParTier,
  ecrireHash,
  etatParDefaut,
  filtrer,
  libelle,
  lireHash,
  normaliser,
} from './filtres.mjs';

const $ = (sel, racine = document) => racine.querySelector(sel);

const STYLE_DISTANT = 'https://tiles.openfreemap.org/styles/liberty';
const FOND_SCHEMA = 'basemap/cambodge-natural-earth.geojson';
const COULEURS = { A: '#c0392b', B: '#b7791f', C: '#5b6b7c' };

const params = new URLSearchParams(location.search);
const slug = params.get('d');
const fondImpose = params.get('fond');

const etatEl = $('#etat');
const listeEl = $('#liste');
const compteEl = $('#compte');
const panneau = $('#panneau');
const poignee = $('#poignee');
const modeleLigne = $('#modele-ligne');

let carte = null;
let messageFond = '';
let fiches = new Map();
let chargerFichesEnCours = null;
let pois = [];
let etat = lireHash(location.hash);
let filtreActuel = [];

const dire = (texte, type = '') => {
  etatEl.textContent = texte ?? '';
  etatEl.dataset.type = type;
};

const dateFr = (iso) =>
  Number.isNaN(new Date(`${iso}T00:00:00Z`).getTime())
    ? iso
    : new Date(`${iso}T00:00:00Z`).toLocaleDateString('fr-FR', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });

// ---------------------------------------------------------------- fond

/** Style schématique local : aucune tuile, aucun glyphe, donc lisible hors ligne. */
function styleSchema() {
  return {
    version: 8,
    sources: {
      fond: { type: 'geojson', data: new URL(FOND_SCHEMA, location.href).href },
    },
    layers: [
      // mer claire, terre crème : la lecture d'un atlas, pas un fond gris
      { id: 'fond', type: 'background', paint: { 'background-color': '#dbe7ef' } },
      {
        id: 'pays',
        type: 'fill',
        source: 'fond',
        filter: ['==', ['get', 'kind'], 'pays'],
        // la destination se distingue de ses voisins : sans cela, tout est beige
        paint: {
          'fill-color': ['match', ['get', 'nom'], 'Cambodia', '#f7f2e6', '#e3ddcf'],
        },
      },
      {
        id: 'pays-contour',
        type: 'line',
        source: 'fond',
        filter: ['==', ['get', 'kind'], 'pays'],
        paint: { 'line-color': '#b0a68f', 'line-width': 1 },
      },
      {
        id: 'destination-contour',
        type: 'line',
        source: 'fond',
        filter: ['all', ['==', ['get', 'kind'], 'pays'], ['==', ['get', 'nom'], 'Cambodia']],
        paint: { 'line-color': '#9d916f', 'line-width': 1.6 },
      },
      {
        id: 'lacs',
        type: 'fill',
        source: 'fond',
        filter: ['==', ['get', 'kind'], 'lac'],
        paint: { 'fill-color': '#bcd8e8' },
      },
      {
        id: 'fleuves',
        type: 'line',
        source: 'fond',
        filter: ['==', ['get', 'kind'], 'fleuve'],
        paint: { 'line-color': '#93b8cf', 'line-width': 1.4 },
      },
    ],
  };
}

/**
 * Choisit le fond. On ne demande pas à MapLibre de « se débrouiller » : on
 * vérifie le style avant, pour que la bascule soit déterministe et testable.
 */
async function choisirFond() {
  if (fondImpose === 'schema') return { schema: true, raison: 'imposé par l’URL' };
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

// ---------------------------------------------------------------- couches

const tete = [
  'case',
  ['==', ['get', 'tier'], 'A'],
  COULEURS.A,
  ['==', ['get', 'tier'], 'B'],
  COULEURS.B,
  COULEURS.C,
];

function ajouterCouches() {
  carte.addSource('pois', {
    type: 'geojson',
    data: { type: 'FeatureCollection', features: [] },
    cluster: true,
    clusterRadius: 48,
    clusterMaxZoom: 12,
    promoteId: 'id',
  });

  carte.addLayer({
    id: 'grappes',
    type: 'circle',
    source: 'pois',
    filter: ['has', 'point_count'],
    paint: {
      'circle-color': '#17171a',
      'circle-opacity': 0.86,
      'circle-radius': ['step', ['get', 'point_count'], 16, 5, 20, 15, 26],
      'circle-stroke-width': 2,
      'circle-stroke-color': '#ffffff',
    },
  });

  carte.addLayer({
    id: 'grappes-nombre',
    type: 'symbol',
    source: 'pois',
    filter: ['has', 'point_count'],
    layout: {
      'text-field': ['get', 'point_count_abbreviated'],
      'text-font': ['Noto Sans Regular'],
      'text-size': 12,
    },
    paint: { 'text-color': '#ffffff' },
  });

  carte.addLayer({
    id: 'points',
    type: 'circle',
    source: 'pois',
    filter: ['!', ['has', 'point_count']],
    paint: {
      'circle-color': tete,
      'circle-radius': 8,
      'circle-stroke-width': 2,
      'circle-stroke-color': '#ffffff',
    },
  });
}

/** Pousse les POI filtrés dans la source : le clustering se recalcule sur les données réelles. */
function appliquerFiltre() {
  filtreActuel = filtrer(pois, etat);
  const source = carte?.getSource('pois');
  if (source) {
    source.setData({
      type: 'FeatureCollection',
      features: filtreActuel.map((p) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: p.coord },
        properties: { id: p.id, nom: p.nom, tier: p.tier, cat: p.cat },
      })),
    });
  }
  rendreListe();
  rendreCompte();
  if (location.hash !== ecrireHash(etat)) {
    history.replaceState(null, '', `${location.pathname}${location.search}${ecrireHash(etat)}`);
  }
}

// ---------------------------------------------------------------- liste

function rendreCompte() {
  const n = filtreActuel.length;
  compteEl.textContent =
    n === pois.length
      ? `${n} ${n > 1 ? 'lieux' : 'lieu'}`
      : `${n} sur ${pois.length} lieux`;
}

function rendreListe() {
  listeEl.replaceChildren();
  for (const p of filtreActuel) {
    const frag = modeleLigne.content.cloneNode(true);
    const bouton = frag.querySelector('.ligne');
    const tier = frag.querySelector('.ligne-tier');
    tier.textContent = p.tier;
    tier.dataset.tier = p.tier;
    tier.setAttribute('aria-hidden', 'true');
    const lu = document.createElement('span');
    lu.className = 'sr';
    lu.textContent = `tier ${p.tier}, `;
    bouton.append(lu);
    frag.querySelector('.ligne-nom').textContent = p.nom;
    frag.querySelector('.ligne-cat').textContent = libelle(p.cat);
    bouton.addEventListener('click', () => allerA(p));
    listeEl.append(frag);
  }
  if (filtreActuel.length === 0) {
    const li = document.createElement('li');
    const p = document.createElement('p');
    p.className = 'message';
    p.style.padding = '12px 14px';
    p.textContent = 'Aucun lieu ne correspond à ces filtres.';
    li.append(p);
    listeEl.append(li);
  }
}

function allerA(p) {
  carte.easeTo({ center: p.coord, zoom: Math.max(carte.getZoom(), 13), duration: 800 });
  ouvrirFiche(p);
}

// ---------------------------------------------------------------- fiche

async function chargerFiches() {
  if (chargerFichesEnCours) return chargerFichesEnCours;
  chargerFichesEnCours = (async () => {
    try {
      const r = await fetch(`../data/${slug}/poi-full.json`);
      if (!r.ok) return;
      const doc = await r.json();
      fiches = new Map(doc.pois.map((p) => [p.id, p]));
      if (ficheCourante) rendreFiche(fiches.get(ficheCourante.id) ?? ficheCourante);
    } catch {
      /* la fiche restera en aperçu : ce n'est pas une erreur bloquante */
    }
  })();
  return chargerFichesEnCours;
}

let ficheCourante = null;

const el = (balise, classe, texte) => {
  const n = document.createElement(balise);
  if (classe) n.className = classe;
  if (texte !== undefined) n.textContent = texte;
  return n;
};

/** Construit la fiche dans le panneau, dans l'ordre du modèle. */
function rendreFiche(poi) {
  ficheCourante = poi;
  const modele = modeleFiche(poi);
  const base = `../data/${slug}`;
  const conteneur = $('#fiche');
  conteneur.replaceChildren();

  const entete = el('div', 'fiche-entete');
  const retour = el('button', 'fiche-retour', 'Liste');
  retour.type = 'button';
  retour.addEventListener('click', fermerFiche);
  entete.append(retour);
  conteneur.append(entete);

  for (const bloc of modele.blocs) {
    if (bloc.type === 'entete') {
      if (modele.media) {
        const heros = el('div', 'fiche-heros');
        const img = document.createElement('img');
        img.alt = modele.media.alt ?? '';
        img.src = `${base}/${modele.media.thumb}`;
        const jeu = srcset(modele.media, base);
        if (jeu) {
          img.srcset = jeu;
          img.sizes = '(max-width: 1023px) 100vw, 396px';
        }
        img.loading = 'eager';
        img.decoding = 'async';
        heros.append(img);
        conteneur.append(heros);

        const credit = el('p', 'fiche-credit');
        credit.append(document.createTextNode('Photo : '));
        if (modele.media.source) {
          const a = el('a', null, modele.media.auteur ?? 'auteur inconnu');
          a.href = modele.media.source;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          credit.append(a);
        } else {
          credit.append(document.createTextNode(modele.media.auteur ?? ''));
        }
        credit.append(document.createTextNode(` · ${modele.media.licence ?? ''}`));
        conteneur.append(credit);
      } else {
        const heros = el('div', 'fiche-heros');
        heros.append(el('span', 'fiche-heros-sans', modele.nom));
        conteneur.append(heros);
      }

      const corps = el('div', 'fiche-corps');
      const titre = el('h2', 'fiche-titre', modele.nom);
      titre.tabIndex = -1;
      corps.append(titre);
      if (modele.nom_local) corps.append(el('p', 'fiche-sous', modele.nom_local));
      const badges = el('div', 'fiche-badges');
      const badgeTier = el('span', 'badge', `${modele.tier} · ${modele.tierLibelle}`);
      badgeTier.style.background = COULEURS[modele.tier] ?? '#5b6b7c';
      badges.append(badgeTier);
      if (modele.unesco) badges.append(el('span', 'badge badge-unesco', 'UNESCO'));
      corps.append(badges);
      conteneur.append(corps);
    }

    if (bloc.type === 'resume') {
      const corps = conteneur.querySelector('.fiche-corps');
      corps.append(el('p', null, bloc.texte));
      if (bloc.source) {
        const src = el('span', 'fiche-source');
        src.append(document.createTextNode('Source : '));
        const a = el('a', null, 'Wikipédia');
        a.href = bloc.source.url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        src.append(a, document.createTextNode(` (${bloc.source.licence})`));
        corps.append(src);
      }
    }

    if (bloc.type === 'pourquoi') {
      conteneur.querySelector('.fiche-corps').append(el('p', null, bloc.texte));
    }

    if (bloc.type === 'pratique') {
      const corps = conteneur.querySelector('.fiche-corps');
      corps.append(el('h3', null, 'Pratique'));
      const dl = el('dl', 'pratique');
      for (const e of bloc.elements) {
        dl.append(el('dt', null, e.libelle), el('dd', null, e.valeur));
      }
      corps.append(dl);
    }

    if (bloc.type === 'verbatims') {
      const corps = conteneur.querySelector('.fiche-corps');
      corps.append(el('h3', null, 'Ce qu’en disent les voyageurs'));
      for (const v of bloc.elements) {
        const b = el('blockquote', 'verbatim', `« ${v.txt} »`);
        const cite = el('cite', null, `${v.src}${v.date ? ' · ' + v.date : ''}`);
        b.append(cite);
        corps.append(b);
      }
    }

    if (bloc.type === 'contexte') {
      const corps = conteneur.querySelector('.fiche-corps');
      const dl = el('dl', 'pratique');
      for (const e of bloc.elements) dl.append(el('dt', null, e.libelle), el('dd', null, e.valeur));
      corps.append(dl);
    }

    if (bloc.type === 'liens') {
      const corps = conteneur.querySelector('.fiche-corps');
      corps.append(el('h3', null, 'Pour aller plus loin'));
      const ul = el('ul', 'liens');
      for (const l of bloc.elements) {
        const a = el('a', null, l.libelle);
        a.href = l.url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        const li = document.createElement('li');
        li.append(a);
        ul.append(li);
      }
      corps.append(ul);
    }

    if (bloc.type === 'details') {
      const corps = conteneur.querySelector('.fiche-corps');
      const d = el('details', 'details');
      d.append(el('summary', null, 'Détails techniques'));
      const dl = document.createElement('dl');
      for (const e of bloc.elements) dl.append(el('dt', null, e.libelle), el('dd', null, e.valeur));
      d.append(dl);
      corps.append(d);
    }
  }

  if (modele.mode === 'apercu') {
    const corps = conteneur.querySelector('.fiche-corps');
    corps.append(el('p', 'fiche-chargement', 'Chargement de la fiche complète…'));
  }

  listeEl.hidden = true;
  poignee.hidden = true;
  etatEl.hidden = true;
  conteneur.hidden = false;
  panneau.classList.add('ouvert');
  poignee.setAttribute('aria-expanded', 'true');
  conteneur.scrollTop = 0;
  titreFocus(conteneur);
}

function titreFocus(conteneur) {
  const titre = conteneur.querySelector('.fiche-titre');
  if (titre) titre.focus({ preventScroll: true });
}

function fermerFiche() {
  ficheCourante = null;
  $('#fiche').hidden = true;
  $('#fiche').replaceChildren();
  listeEl.hidden = false;
  poignee.hidden = false;
  etatEl.hidden = false;
}

function ouvrirFiche(p) {
  rendreFiche(fiches.get(p.id) ?? p);
  carte.easeTo({ center: p.coord, zoom: Math.max(carte.getZoom(), 13), duration: 800 });
  if (!fiches.size) chargerFiches();
}

// ---------------------------------------------------------------- filtres UI

function brancherFiltres() {
  for (const input of document.querySelectorAll('input[name="tier"]')) {
    input.checked = etat.tiers.has(input.value);
    input.addEventListener('change', () => {
      const ti = new Set([...document.querySelectorAll('input[name="tier"]:checked')].map((i) => i.value));
      etat.tiers = ti.size ? ti : new Set(['A', 'B', 'C']);
      appliquerFiltre();
    });
  }

  const select = $('#categorie');
  select.append(new Option('Toutes les catégories', ''));
  for (const cat of categoriesPresentes(pois)) {
    const n = pois.filter((p) => p.cat === cat).length;
    select.append(new Option(`${libelle(cat)} (${n})`, cat));
  }
  select.value = etat.cat;
  select.addEventListener('change', () => {
    etat.cat = select.value;
    appliquerFiltre();
  });

  const recherche = $('#recherche');
  recherche.value = etat.q;
  let minuteur;
  recherche.addEventListener('input', () => {
    clearTimeout(minuteur);
    minuteur = setTimeout(() => {
      etat.q = recherche.value;
      appliquerFiltre();
    }, 120);
  });

  poignee.addEventListener('click', () => {
    const ouvert = panneau.classList.toggle('ouvert');
    poignee.setAttribute('aria-expanded', String(ouvert));
  });

  window.addEventListener('hashchange', () => {
    etat = lireHash(location.hash);
    synchroniserUi();
    appliquerFiltre();
  });
}

function synchroniserUi() {
  for (const input of document.querySelectorAll('input[name="tier"]')) {
    input.checked = etat.tiers.has(input.value);
  }
  $('#categorie').value = etat.cat;
  $('#recherche').value = etat.q;
}

// ---------------------------------------------------------------- démarrage

function construireCarte(fond, meta) {
  carte = new CarteMapLibre({
    container: 'carte',
    style: fond.schema ? styleSchema() : fond.style,
    center: [(meta.bbox[0] + meta.bbox[2]) / 2, (meta.bbox[1] + meta.bbox[3]) / 2],
    zoom: 6,
    maxZoom: 16,
    minZoom: 5,
    attributionControl: { compact: true },
  });
  carte.addControl(new NavigationControl({ showCompass: false }), 'bottom-right');

  // marge volontairement large : on doit pouvoir reculer pour lire la silhouette
  // du pays, sans pour autant se perdre jusqu'à Bangkok
  const marge = 1;
  carte.setMaxBounds([
    [meta.bbox[0] - marge, meta.bbox[1] - marge],
    [meta.bbox[2] + marge, meta.bbox[3] + marge],
  ]);

  carte.on('load', () => {
    ajouterCouches();
    appliquerFiltre();
    const coins = [
      [meta.bbox[0], meta.bbox[1]],
      [meta.bbox[2], meta.bbox[3]],
    ];
    const large = window.matchMedia('(min-width: 1024px)').matches;
    carte.fitBounds(coins, {
      padding: large
        ? { top: 120, bottom: 48, left: 430, right: 48 }
        : { top: 150, bottom: 90, left: 24, right: 24 },
      duration: 0,
    });
    // un peu d'air autour de la destination : sans cela le pays remplit l'écran
    // et on ne lit plus sa silhouette
    carte.setZoom(carte.getZoom() - 0.4);
    carte.getCanvas().setAttribute('aria-label', 'Carte des lieux');
    window.__carte = { carte, etat, pois, filtre: () => filtreActuel, fond: fond.schema ? 'schema' : 'distant' };
  });

  carte.on('click', 'grappes', async (e) => {
    const f = carte.queryRenderedFeatures(e.point, { layers: ['grappes'] })[0];
    if (!f) return;
    const source = carte.getSource('pois');
    const zoom = await source.getClusterExpansionZoom(f.properties.cluster_id);
    carte.easeTo({
      center: f.geometry.coordinates,
      zoom: Number.isFinite(zoom) ? Math.min(zoom, 15) : Math.min(carte.getZoom() + 2, 15),
    });
  });

  carte.on('click', 'points', (e) => {
    const f = carte.queryRenderedFeatures(e.point, { layers: ['points'] })[0];
    if (!f) return;
    const poi = pois.find((p) => p.id === f.properties.id);
    if (poi) ouvrirFiche(poi);
  });

  for (const couche of ['grappes', 'points']) {
    carte.on('mouseenter', couche, () => (carte.getCanvas().style.cursor = 'pointer'));
    carte.on('mouseleave', couche, () => (carte.getCanvas().style.cursor = ''));
  }

  if (fond.schema) {
    messageFond = 'Fond schématique';
    dire(messageFond);
    etatEl.title = `Fond de carte schématique : ${fond.raison}`;
  }
}

async function demarrer() {
  if (!slug) {
    dire('Aucune destination demandée. Retourne au catalogue pour en choisir une.', 'erreur');
    compteEl.textContent = 'Aucun lieu';
    return;
  }

  dire('Chargement de la carte…');
  try {
    const [rLite, rMeta] = await Promise.all([
      fetch(`../data/${slug}/poi-lite.json`),
      fetch(`../data/${slug}/meta.json`),
    ]);
    if (!rLite.ok || !rMeta.ok) throw new Error(`données introuvables (${rLite.status}/${rMeta.status})`);
    const lite = await rLite.json();
    const meta = await rMeta.json();

    pois = lite.pois;
    filtreActuel = pois;
    $('#titre-destination').textContent = meta.nom;
    $('#sous-titre').textContent = `mis à jour le ${dateFr(meta.genere_le)}`;

    const fond = await choisirFond();
    construireCarte(fond, meta);
    brancherFiltres();
    etat = lireHash(location.hash);
    synchroniserUi();
    dire(messageFond);

    // la fiche complète arrive ensuite : la carte n'attend pas après elle
    if (typeof requestIdleCallback === 'function') requestIdleCallback(() => chargerFiches());
    else setTimeout(() => chargerFiches(), 400);
  } catch (e) {
    dire(`La carte n'a pas pu être chargée (${e.message}).`, 'erreur');
    compteEl.textContent = 'Aucun lieu';
  }
}

demarrer();
enregistrer();
