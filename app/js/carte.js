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
  ScaleControl,
  Popup,
  LngLatBounds,
  setWorkerUrl,
} from '../vendor/maplibre/maplibre-gl.mjs';

// le worker est vendorisé à côté du module : on le déclare explicitement plutôt
// que de compter sur une résolution automatique qui dépend du bundler
setWorkerUrl(new URL('../vendor/maplibre/maplibre-gl-worker.mjs', import.meta.url).href);
import { modeleFiche, srcset } from './fiche.mjs';
import { enregistrer } from './enregistrement.mjs';
import { choisirFond as choisirFondPartage, styleSchema } from './fond.mjs';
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
// les couleurs viennent de theme.css via tokens.mjs : elles changent avec le thème
import { calquesDisponibles, libelleCalque } from './calques.mjs';
import { rendrePareto as rendreParetoPartage, nomProfil, textePlan } from './pareto.mjs';
import { token, couleursCarte, couleursModes } from './tokens.mjs';
const COULEURS = couleursCarte;

const params = new URLSearchParams(location.search);
const slugVoyage = params.get('v');
let slug = params.get('d') ?? (slugVoyage ? `voyages/${slugVoyage}` : null);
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
let itineraire = null;
let geometrieIti = null;
let calques = [];
let pretCarte = Promise.resolve();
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

/**
 * Choisit le fond. On ne demande pas à MapLibre de « se débrouiller » : on vérifie le
 * style avant, pour que la bascule soit déterministe et testable.
 * La logique vit dans `fond.mjs` : la page itinéraire en a besoin aussi.
 */


// ---------------------------------------------------------------- couches

const tete = () => {
  const c = COULEURS();
  return ['case', ['==', ['get', 'tier'], 'A'], c.A, ['==', ['get', 'tier'], 'B'], c.B, c.C];
};

let regroupementActif = true;

/**
 * Recrée la source `pois` avec ou sans regroupement.
 * MapLibre ne sait pas basculer `cluster` à chaud : il faut retirer la source — donc les
 * couches qui la lisent — et les remonter dans le même ordre. Le piège est là : sans
 * réapplication des couches, la carte devient vide (même défaut qu'au changement de thème).
 */
async function basculerRegroupement(actif) {
  regroupementActif = actif;
  const source = carte.getSource('pois');
  const donnees = source?._data ?? { type: 'FeatureCollection', features: [] };
  for (const id of ['points-noms', 'grappes-nombre', 'grappes', 'points']) {
    if (carte.getLayer(id)) carte.removeLayer(id);
  }
  if (carte.getSource('pois')) carte.removeSource('pois');
  ajouterCouches();
  carte.getSource('pois')?.setData(donnees);
  appliquerFiltre();
  const bouton = document.getElementById('btn-regroupement');
  if (bouton) {
    bouton.setAttribute('aria-pressed', String(actif));
    const etat = bouton.querySelector('.calque-etat');
    if (etat) etat.textContent = actif ? 'activé' : 'désactivé';
  }
}

function ajouterCouches() {
  const dejaPois = Boolean(carte.getSource('pois'));
  if (!dejaPois) carte.addSource('pois', {
    type: 'geojson',
    data: { type: 'FeatureCollection', features: [] },
    cluster: regroupementActif,
    clusterRadius: 48,
    clusterMaxZoom: 12,
    promoteId: 'id',
    // une grappe qui contient un immanquable doit se voir : sans cela, Angkor et dix
    // bars de nuit se ressemblent. Les compteurs sont agrégés par MapLibre.
    clusterProperties: {
      nA: ['+', ['case', ['==', ['get', 'tier'], 'A'], 1, 0]],
      nB: ['+', ['case', ['==', ['get', 'tier'], 'B'], 1, 0]],
    },
  });

  // le calque de l'itinéraire : source vide au départ, remplie dès que la géométrie arrive.
  // Il est ajouté AVANT les grappes dans le code, mais l'ordre visuel est fixé plus bas par
  // moveLayer : une ligne doit passer sous les points, pas les masquer.
  if (!carte.getSource('iti')) {
    carte.addSource('iti', {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    });
  }

  if (!carte.getLayer('iti-fond')) carte.addLayer({
    id: 'iti-fond',
    type: 'line',
    source: 'iti',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': token('--surface'),
      'line-width': ['interpolate', ['linear'], ['zoom'], 5, 5, 12, 9],
      'line-opacity': 0.85,
    },
  });

  if (!carte.getLayer('iti-trace')) carte.addLayer({
    id: 'iti-trace',
    type: 'line',
    source: 'iti',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': [
        'match',
        ['get', 'mode'],
        'taxi', couleursModes().route,
        'auto', couleursModes().route,
        'bus', couleursModes().bus,
        'bus+accès', couleursModes().bus,
        'train', couleursModes().train,
        'bateau', couleursModes().bateau,
        'bateau+accès', couleursModes().bateau,
        'avion', couleursModes().avion,
        'avion+accès', couleursModes().avion,
        'bicycle', couleursModes().velo,
        'pedestrian', couleursModes().marche,
        'estimation', couleursModes().estimation,
        'non_routable', couleursModes().estimation,
        couleursModes().estimation,
      ],
      'line-width': ['interpolate', ['linear'], ['zoom'], 5, 2.5, 12, 5],
      'line-dasharray': [
        'case',
        ['in', ['get', 'mode'], ['literal', ['estimation', 'non_routable']]],
        ['literal', [2, 2]],
        ['literal', [1, 0]],
      ],
    },
  });

  // Les noms ne s'affichent qu'à partir du zoom 9 et pour A et B : 732 libellés de tier C
  // transforment la carte en bouillie. `text-allow-overlap: false` laisse MapLibre masquer
  // les noms qui se heurtent plutôt que de les empiler.
  carte.addLayer({
    id: 'points-noms',
    type: 'symbol',
    source: 'pois',
    minzoom: 9,
    filter: ['all', ['!', ['has', 'point_count']], ['in', ['get', 'tier'], ['literal', ['A', 'B']]]],
    layout: {
      'text-field': ['get', 'nom'],
      'text-font': ['Noto Sans Regular'],
      'text-size': 11,
      'text-offset': [0, 1.1],
      'text-anchor': 'top',
      'text-allow-overlap': false,
      'text-ignore-placement': false,
      'text-optional': true,
      'symbol-sort-key': ['match', ['get', 'tier'], 'A', 0, 'B', 1, 2],
    },
    paint: {
      'text-color': token('--encre'),
      'text-halo-color': token('--surface'),
      'text-halo-width': 2,
      'text-halo-blur': 0.4,
    },
  });

  // sans regroupement, ces deux couches n'ont aucun objet à dessiner (aucune propriété
  // `point_count`) : les ajouter quand même laisserait une couche fantôme, et un test
  // vérifie qu'elle disparaît vraiment (mesuré : elle restait)
  if (regroupementActif) carte.addLayer({
    id: 'grappes',
    type: 'circle',
    source: 'pois',
    filter: ['has', 'point_count'],
    paint: {
      'circle-color': [
        'case',
        ['>', ['get', 'nA'], 0],
        token('--tier-a'),
        ['>', ['get', 'nB'], 0],
        token('--tier-b'),
        token('--grappe-fond'),
      ],
      'circle-opacity': 0.86,
      'circle-radius': ['step', ['get', 'point_count'], 16, 5, 20, 15, 26],
      'circle-stroke-width': 2,
      'circle-stroke-color': COULEURS().halo,
    },
  });

  if (regroupementActif) carte.addLayer({
    id: 'grappes-nombre',
    type: 'symbol',
    source: 'pois',
    filter: ['has', 'point_count'],
    layout: {
      'text-field': ['get', 'point_count_abbreviated'],
      'text-font': ['Noto Sans Regular'],
      'text-size': 12,
    },
    paint: { 'text-color': token('--grappe-texte') },
  });

  carte.addLayer({
    id: 'points',
    type: 'circle',
    source: 'pois',
    filter: ['!', ['has', 'point_count']],
    paint: {
      'circle-color': tete(),
      // un point « limite » (à moins de 2 km d'une frontière) porte un anneau d'alerte :
      // la donnée existait, la carte l'ignorait
      // Sans regroupement, 1 000 points de 8 px se chevauchent au zoom pays. Le rayon suit
      // le zoom : 2,6 px au niveau pays, 5 px en ville. Un point « limite » garde 1,5 px
      // de plus, pour que l'anneau d'alerte reste visible à toutes les échelles.
      'circle-radius': [
        'interpolate',
        ['linear'],
        ['zoom'],
        4,
        ['case', ['has', 'limite'], 4, 2.6],
        8,
        ['case', ['has', 'limite'], 6.5, 4],
        12,
        ['case', ['has', 'limite'], 9.5, 6.5],
        16,
        ['case', ['has', 'limite'], 12, 9],
      ],
      'circle-stroke-width': [
        'interpolate',
        ['linear'],
        ['zoom'],
        4,
        ['case', ['has', 'limite'], 2, 1],
        10,
        ['case', ['has', 'limite'], 3, 1.6],
      ],
      'circle-stroke-color': [
        'case',
        ['has', 'limite'],
        token('--alerte'),
        COULEURS().halo,
      ],
    },
  });
}

/**
 * Voile « hors pays » pour le fond distant : les tuiles OpenFreeMap ne connaissent pas la
 * notion de focus. On pose les polygones des pays voisins au-dessus du fond, sous nos
 * couches — sans masquer la mer, qui n'est pas un polygone.
 */
async function monterVoilePays(nomPays) {
  // un voyage traverse plusieurs pays : le voile épargne leur union
  const gardes = Array.isArray(nomPays) ? nomPays : nomPays ? [nomPays] : [];
  if (!gardes.length || carte.getSource('voile-pays')) return;
  try {
    const r = await fetch('basemap/monde.geojson');
    if (!r.ok) return;
    const monde = await r.json();
    const voisins = {
      type: 'FeatureCollection',
      features: monde.features.filter(
        (f) => f.properties?.kind === 'pays' && !gardes.includes(f.properties.nom),
      ),
    };
    carte.addSource('voile-pays', { type: 'geojson', data: voisins });
    // au-dessus du fond, **sous** nos couches : inséré avant le premier calque qui nous
    // appartient, sinon il passe sous le fond et devient invisible (mesuré à la capture).
    const aNous = ['iti-fond', 'iti-trace', 'points', 'grappes', 'points-noms'].find((id) =>
      carte.getLayer(id),
    );
    carte.addLayer(
      {
        id: 'voile-hors-pays',
        type: 'fill',
        source: 'voile-pays',
        paint: { 'fill-color': token('--carte-hors'), 'fill-opacity': 0.94 },
      },
      aNous,
    );
  } catch {
    /* pas de voile : la carte reste utilisable */
  }
}

/**
 * T9 — minimap : silhouette du pays (Natural Earth, déjà embarquée) + rectangle de la vue.
 * Pas de seconde instance MapLibre : 1 600 points et un moteur WebGL, c'est trop pour 140 px.
 */
async function monterMinimap(nomPays, bbox) {
  const noms = Array.isArray(nomPays) ? nomPays : [nomPays];
  const chemin = document.getElementById('minimap-pays');
  const rect = document.getElementById('minimap-vue');
  if (!chemin || !rect || !noms.length) return;
  let anneau = null;
  try {
    const r = await fetch('basemap/monde.geojson');
    if (r.ok) {
      const monde = await r.json();
      const f = monde.features.find(
        (x) => x.properties?.kind === 'pays' && noms.includes(x.properties.nom),
      );
      if (f) {
        // le plus grand anneau : la silhouette principale, sans les îlots
        const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
        let meilleur = null;
        let aire = 0;
        for (const p of polys) {
          const a = p[0];
          const x = Math.abs(a.reduce((s, pt, i) => s + (i ? pt[0] * a[i - 1][1] - a[i - 1][0] * pt[1] : 0), 0)) / 2;
          if (x > aire) {
            aire = x;
            meilleur = a;
          }
        }
        anneau = meilleur;
      }
    }
  } catch {
    /* pas de silhouette : le rectangle seul suffit */
  }

  const [o, s, e, n] = bbox;
  const L = 140;
  const H = 100;
  const proj = ([lon, lat]) => [((lon - o) / (e - o)) * L, H - ((lat - s) / (n - s)) * H];

  if (anneau) {
    chemin.setAttribute('d', anneau.map((pt) => proj(pt).join(',')).join(' L').replace(/^/, 'M'));
  }

  const majVue = () => {
    const b = carte.getBounds();
    const [x1, y1] = proj([b.getWest(), b.getNorth()]);
    const [x2, y2] = proj([b.getEast(), b.getSouth()]);
    rect.setAttribute('x', String(Math.max(0, Math.min(L, x1))));
    rect.setAttribute('y', String(Math.max(0, Math.min(H, y1))));
    rect.setAttribute('width', String(Math.max(2, Math.min(L, x2) - Math.max(0, x1))));
    rect.setAttribute('height', String(Math.max(2, Math.min(H, y2) - Math.max(0, y1))));
  };
  majVue();
  let dernier = 0;
  carte.on('move', () => {
    const t = performance.now();
    if (t - dernier < 100) return; // 10 Hz suffit pour un aperçu
    dernier = t;
    majVue();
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

/** Le texte du compteur, partagé par le rendu et par le bandeau du panneau. */
function rendreCompteTexte() {
  const n = filtreActuel.length;
  return n === pois.length
    ? `${n} ${n > 1 ? 'lieux' : 'lieu'}`
    : `${n} sur ${pois.length} lieux`;
}

/** C4 — l'effectif de chaque tier, affiché dans son segment. */
function rendreComptesTiers() {
  const parTier = { A: 0, B: 0, C: 0 };
  for (const p of pois) if (parTier[p.tier] !== undefined) parTier[p.tier] += 1;
  for (const [t, n] of Object.entries(parTier)) {
    const el = document.getElementById(`n-tier-${t}`);
    if (el) el.textContent = n > 999 ? `${Math.round(n / 100) / 10}k` : String(n);
  }
}

function rendreCompte() {
  compteEl.textContent = rendreCompteTexte();
}

function rendreListe() {
  listeEl.replaceChildren();
  // 1 664 lignes reconstruites à chaque frappe bloquaient la saisie : on en peint 60 et on
  // annonce le reste. Le compteur, lui, reste exact (il ne ment pas sur le total filtré).
  const PLAFOND = 60;
  const visibles = filtreActuel.slice(0, PLAFOND);
  for (const p of visibles) {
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
  if (filtreActuel.length > visibles.length) {
    const li = document.createElement('li');
    const p = document.createElement('p');
    p.className = 'message';
    p.style.padding = '10px 14px';
    p.textContent = `${filtreActuel.length - visibles.length} autres lieux — affiner la recherche ou la catégorie`;
    li.append(p);
    listeEl.append(li);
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
      badgeTier.style.background = COULEURS()[modele.tier] ?? token('--tier-c');
      badges.append(badgeTier);
      if (modele.unesco) badges.append(el('span', 'badge badge-unesco', 'UNESCO'));
      corps.append(badges);
      conteneur.append(corps);
    }

    if (bloc.type === 'resume') {
      const corps = conteneur.querySelector('.fiche-corps');
      corps.append(el('p', 'fiche-resume', bloc.texte));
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
  document.body.classList.add('panneau-ouvert');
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
  document.body.classList.remove('panneau-ouvert');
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
  // la recherche ouvre le panneau et filtre : la liste ne s'affiche pas au chargement
  recherche.addEventListener('input', () => {
    clearTimeout(minuteur);
    minuteur = setTimeout(() => {
      etat.q = recherche.value;
      appliquerFiltre();
      const saisie = etat.q.trim().length > 0;
      if (saisie) {
        panneau.classList.add('ouvert');
        poignee.setAttribute('aria-expanded', 'true');
        document.body.classList.add('panneau-ouvert');
      } else {
        // vider le champ referme : sinon on retombe sur 830 lignes non demandées
        panneau.classList.remove('ouvert');
        poignee.setAttribute('aria-expanded', 'false');
        document.body.classList.remove('panneau-ouvert');
      }
      appliquerPadding();
      // au-delà de 3 caractères, la description devient utile : on charge le fichier complet
      if (etat.q.trim().length >= 3) {
        enAttenteRecherche = etat.q.trim();
        enrichirPourRecherche().then(() => {
          // une frappe plus récente a pu remplacer celle-ci : on ne rend que la dernière
          if (enAttenteRecherche !== etat.q.trim()) return;
          filtreActuel = filtrer(pois, etat);
          rendreListe();
          rendreCompte();
          appliquerFiltre();
        });
      }
    }, 120);
  });

  poignee.addEventListener('click', () => {
    const ouvert = panneau.classList.toggle('ouvert');
    poignee.setAttribute('aria-expanded', String(ouvert));
    document.body.classList.toggle('panneau-ouvert', ouvert);
    appliquerPadding();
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

// ---------------------------------------------------------------- relance

/**
 * Relancer une campagne depuis la carte, avec d'autres presets.
 * N'existe qu'en local : sur le site publié il n'y a pas de serveur pour lancer quoi que ce soit.
 */
function monterRelance() {
  if (!window.__POI_ATLAS_LOCAL__) return;
  const zone = $('#relance');
  const dialogue = $('#dialogue-relance');
  if (!zone || !dialogue) return;
  zone.hidden = false;

  const erreur = (texte) => {
    const p = $('#rel-erreur');
    p.hidden = !texte;
    p.textContent = texte ?? '';
  };

  $('#relance-ouvrir').addEventListener('click', () => {
    erreur(null);
    dialogue.showModal();
  });
  $('#rel-annuler')?.addEventListener('click', () => dialogue.close());

  $('#form-relance').addEventListener('submit', async (e) => {
    e.preventDefault();
    const bouton = $('#rel-valider');
    bouton.disabled = true;
    bouton.textContent = 'Lancement…';
    try {
      const r = await fetch('/campagne', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          slug,
          pages: Number($('#rel-pages').value),
          profondeur: Number($('#rel-profondeur').value),
          ia: $('#rel-ia').checked,
        }),
      });
      const d = await r.json();
      if (!r.ok) {
        erreur(d.erreur ?? `HTTP ${r.status}`);
        return;
      }
      dialogue.close();
      location.href = `console/index.html?vue=apercu&run=${encodeURIComponent(d.id)}`;
    } catch (err) {
      erreur(`Réseau : ${err.message}`);
    } finally {
      bouton.disabled = false;
      bouton.textContent = 'Lancer';
    }
  });
}

// ---------------------------------------------------------------- démarrage

async function construireCarte(fond, meta) {
  carte = new CarteMapLibre({
    container: 'carte',
    // styleSchema est asynchrone depuis qu'il lit les tokens : une promesse passée à
    // MapLibre provoque « missing required property version » (mesuré)
    style: fond.schema ? await styleSchema(meta.nom_en ?? null) : fond.style,
    center: [(meta.bbox[0] + meta.bbox[2]) / 2, (meta.bbox[1] + meta.bbox[3]) / 2],
    zoom: 6,
    maxZoom: 16,
    minZoom: 5,
    attributionControl: { compact: true },
  });
  carte.addControl(new NavigationControl({ showCompass: false }), 'bottom-right');
  // une carte sans échelle oblige à deviner les distances ; les 79 points « limite » se
  // lisent justement en kilomètres
  carte.addControl(
    new ScaleControl({ maxWidth: 110, unit: 'metric' }),
    'bottom-right',
  );

  // marge volontairement large : on doit pouvoir reculer pour lire la silhouette
  // du pays, sans pour autant se perdre jusqu'à Bangkok
  // 2° de marge : avec 1°, un pays allongé (Malaisie : Bornéo + péninsule) ne tenait pas
  // entier à l'écran, même dézoomé au maximum.
  const marge = 2;
  carte.setMaxBounds([
    [meta.bbox[0] - marge, meta.bbox[1] - marge],
    [meta.bbox[2] + marge, meta.bbox[3] + marge],
  ]);

  // `load` arrive après le retour de cette fonction : on expose une promesse pour que le
  // tracé ne soit pas posé sur une source qui n'existe pas encore (mesuré : data: null)
  pretCarte = new Promise((resolve) => {
  carte.on('load', () => {
    ajouterCouches();
    appliquerFiltre();
    const coins = [
      [meta.bbox[0], meta.bbox[1]],
      [meta.bbox[2], meta.bbox[3]],
    ];
    const large = window.matchMedia('(min-width: 1024px)').matches;
    // `setPadding` déplace le centre optique de MapLibre : fitBounds, easeTo et le zoom
    // molette raisonnent ensuite sur la zone visible, pas sur la fenêtre entière.
    appliquerPadding();
    // A2 : le cadrage tient compte de la largeur **réelle** du panneau quand il est ouvert.
    // 430 px en dur et un `setZoom(-0,4)` faisaient sortir la frontière ouest du cadre.
    const panneauL = document.body.classList.contains('panneau-ouvert')
      ? Math.round(panneau.getBoundingClientRect().width) + 24
      : 0;
    carte.fitBounds(coins, {
      padding: large
        ? { top: 96, bottom: 40, left: Math.max(panneauL, 48), right: 48 }
        : { top: 132, bottom: 96, left: 20, right: 20 },
      duration: 0,
    });
    // un filet d'air lisible, sans perdre le pays : 0,15 niveau suffit
    carte.setZoom(carte.getZoom() - 0.15);
    // le zoom minimal laisse voir **tout** le pays : on le déduit de la vue qui contient la
    // bbox, moins un cran, plutôt que de laisser MapLibre choisir une limite arbitraire
    try {
      const cam = carte.cameraForBounds(coins, { padding: 24 });
      // `maxBounds` relève le zoom minimal autorisé : garder les deux empêchait de voir le
      // pays entier (mesuré : setZoom(4,42) donnait 5,77). On garde donc le seul minZoom,
      // calculé pour que la bbox du pays tienne dans la vue.
      if (cam?.zoom) {
        carte.setMaxBounds(null);
        carte.setMinZoom(Math.max(0, cam.zoom - 0.35));
      }
    } catch {
      /* pas de borne : le zoom par défaut reste */
    }
    // ordre visuel explicite : grappes et points au-dessus, tracé en dessous
    for (const id of ['points-noms', 'grappes', 'grappes-nombre', 'points']) {
      if (carte.getLayer(id)) carte.moveLayer(id);
    }
    carte.getCanvas().setAttribute('aria-label', 'Carte des lieux');
    window.__carte = {
      carte,
      // `etat` est lu à chaque appel : une copie figée au chargement laissait les tests voir
      // l'état d'avant l'initialisation (mesuré : deux timeouts de 33 s)
      etat: () => etat,
      pois,
      filtre: () => filtreActuel,
      fond: fond.schema ? 'schema' : 'distant',
      itineraire: () => itineraire,
      meta: () => meta,
      fermerAuClicExterieur,
    };
    resolve();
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
    rendreComptesTiers();
    $('#titre-destination').textContent = meta.nom;
    $('#sous-titre').textContent = `mis à jour le ${dateFr(meta.genere_le)}`;

    const fond = await choisirFondPartage(fondImpose, document.documentElement.dataset.theme);
    await construireCarte(fond, meta);
    // un voyage ajoute son onglet Planning avant que les onglets soient montés
    if (slugVoyage) await amorcerPlanning(slugVoyage);
    await chargerItineraire();
    // sur grand écran, le panneau est ouvert : la liste est le contenu principal de la page.
    // Sur mobile il reste replié, parce qu'il mange la carte (mesuré : 321 px sur 844).
    if (window.matchMedia('(min-width: 1024px)').matches) {
      document.getElementById('panneau')?.classList.add('ouvert');
    }

    await monterVoilePays(meta.nom_en ?? null);
    await monterMinimap(meta.nom_en ?? null, meta.bbox);
    for (const id of ['dialogue-grappe', 'dialogue-relance', 'mosaique']) {
      fermerAuClicExterieur(document.getElementById(id));
    }
    monterInfobulle();
    monterMosaique();
    monterRelance();
    brancherFiltres();
    // ne pas refermer ici : sur grand écran le panneau vient d'être ouvert, et le refermer
    // juste après masquait la liste — donc aussi les boutons qu'elle contient (mesuré : le
    // bouton « Relancer une campagne » restait invisible sur desktop).
    if (!window.matchMedia('(min-width: 1024px)').matches) {
      panneau.classList.remove('ouvert');
      poignee.setAttribute('aria-expanded', 'false');
      document.body.classList.remove('panneau-ouvert');
    } else {
      poignee.setAttribute('aria-expanded', 'true');
      document.body.classList.add('panneau-ouvert');
    }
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

/** 300 m s'écrit en mètres ; 12,4 km en kilomètres. */
function formatDistance(km) {
  const n = Number(km ?? 0);
  if (!Number.isFinite(n)) return '—';
  if (n < 1) return `${Math.round(n * 1000)} m`;
  return `${n.toFixed(n < 10 ? 1 : 0).replace('.', ',')} km`;
}

/** Une durée courte s'écrit en minutes : « 0 h » pour 25 min était faux. */
function formatDuree(h) {
  const n = Number(h ?? 0);
  if (!Number.isFinite(n) || n <= 0) return 'sur place';
  if (n < 1) return `${Math.round(n * 60)} min`;
  const heures = Math.floor(n);
  const minutes = Math.round((n - heures) * 60);
  return minutes ? `${heures} h ${String(minutes).padStart(2, '0')}` : `${heures} h`;
}

// ---------------------------------------------------------------- infobulle et grappes

/**
 * Infobulle au survol. Un seul élément réutilisé, alimenté au plus toutes les 60 ms :
 * créer un DOM par mouvement de souris fait ramer la carte.
 * Elle est `aria-hidden` — le même contenu est dans la liste, atteignable au clavier.
 */
function monterInfobulle() {
  const bulle = $('#infobulle');
  if (!bulle) return;
  let dernier = 0;
  let position = { x: 0, y: 0 };

  const remplir = (p) => {
    bulle.replaceChildren();
    // la vignette rend le survol reconnaissable d'un coup d'œil ; elle n'est chargée que
    // maintenant, donc elle ne coûte rien au chargement de la carte
    if (p.thumb) {
      const img = document.createElement('img');
      img.className = 'infobulle-image';
      img.src = `../data/${slug}/${p.thumb}`;
      img.alt = '';
      img.width = 120;
      img.height = 80;
      img.loading = 'lazy';
      bulle.append(img);
    }
    const titre = document.createElement('p');
    titre.className = 'infobulle-titre';
    titre.textContent = p.nom;
    const sous = document.createElement('p');
    sous.className = 'infobulle-sous';
    sous.textContent = `${libelle(p.cat) ?? p.cat} · tier ${p.tier}`;
    bulle.append(titre, sous);

    if (p.limite) {
      const alerte = document.createElement('p');
      alerte.className = 'infobulle-etape';
      alerte.textContent = `à ${p.limite} km d’une frontière — à vérifier`;
      bulle.append(alerte);
    }

    // si le lieu est dans le plan affiché, on le dit : c'est ce qui relie carte et itinéraire
    const plan = plansDisponibles.find((x) => x.id === planActif);
    if (plan) {
      const j = plan.jours_detail?.find((jour) => jour.jour && jour.nuit !== undefined);
      const etape = (itineraire?.itineraire?.etapes ?? []).find((e) => e.id === p.id);
      if (etape) {
        const ligne = document.createElement('p');
        ligne.className = 'infobulle-etape';
        ligne.textContent = `J${etape.jour ?? '?'} · ${etape.mode} · ${Math.round(etape.usd ?? 0)} $`;
        bulle.append(ligne);
      } else if (j) {
        /* le tracé du plan n'est pas indexé par id : on n'invente rien */
      }
    }
  };

  /** Détail d'un tronçon : mode, destination, distance, durée, coût, jour. */
  const remplirTrace = (props) => {
    bulle.replaceChildren();
    const titre = document.createElement('p');
    titre.className = 'infobulle-titre';
    titre.textContent = `${props.mode ?? 'trajet'} · ${formatDistance(props.km)}`;
    const ligne2 = document.createElement('p');
    ligne2.className = 'infobulle-sous';
    ligne2.textContent =
      `vers ${props.vers ?? '—'}` +
      (props.h ? ` · ${formatDuree(props.h)}` : '') +
      (props.usd ? ` · ${Math.round(props.usd)} $` : '');
    bulle.append(titre, ligne2);

    if (props.jour) {
      const jour = document.createElement('p');
      jour.className = 'infobulle-etape';
      jour.textContent = `J${props.jour}`;
      bulle.append(jour);
    }
    if (props.geometrie === 'vol d’oiseau') {
      const note = document.createElement('p');
      note.className = 'infobulle-etape';
      note.textContent = 'vol : ligne droite, pas un itinéraire routier';
      bulle.append(note);
    }
  };

  const placer = () => {
    const marge = 14;
    const largeur = bulle.offsetWidth;
    const hauteur = bulle.offsetHeight;
    const x = Math.min(position.x + marge, window.innerWidth - largeur - 8);
    const y = Math.max(8, position.y - hauteur - marge);
    bulle.style.transform = `translate(${Math.max(8, x)}px, ${y}px)`;
  };

  const surTrace = (e) => {
    const maintenant = performance.now();
    if (maintenant - dernier < 60) return;
    dernier = maintenant;
    const f = e.features?.[0];
    if (!f) return;
    remplirTrace(f.properties ?? {});
    position = { x: e.point.x, y: e.point.y };
    bulle.hidden = false;
    placer();
  };

  const surPoint = (e) => {
    const maintenant = performance.now();
    if (maintenant - dernier < 60) return;
    dernier = maintenant;
    const f = e.features?.[0];
    if (!f) return;

    // une grappe n'a pas d'identifiant de lieu : elle annonce son contenu
    if (f.properties.point_count) {
      bulle.replaceChildren();
      const t = document.createElement('p');
      t.className = 'infobulle-titre';
      t.textContent = `${f.properties.point_count} lieux dans cette zone`;
      const s2 = document.createElement('p');
      s2.className = 'infobulle-sous';
      s2.textContent = 'cliquer pour voir la mosaïque';
      bulle.append(t, s2);
    } else {
      const poi = pois.find((p) => p.id === f.properties.id);
      if (!poi) return;
      remplir(poi);
    }
    position = { x: e.point.x, y: e.point.y };
    bulle.hidden = false;
    placer();
    carte.getCanvas().style.cursor = 'pointer';
  };

  const sortir = () => {
    bulle.hidden = true;
    carte.getCanvas().style.cursor = '';
  };

  for (const couche of ['points', 'grappes']) {
    carte.on('mousemove', couche, surPoint);
    carte.on('mouseleave', couche, sortir);
  }
  // les tronçons : un survol doit dire ce qu'est ce trait, sa longueur et son mode
  carte.on('mousemove', 'iti-trace', surTrace);
  carte.on('mouseleave', 'iti-trace', sortir);
}

/**
 * Clic sur une grappe : la mosaïque des lieux qu'elle contient, triés A → B → C puis par
 * score. Le zoom reste disponible via « Agrandir la zone ».
 */
/**
 * T8 — clic sur le fond d'une fenêtre = fermeture.
 * `<dialog>` ne ferme pas au clic extérieur : le clic tombe sur l'élément `dialog` lui-même
 * (le backdrop n'est pas un nœud du DOM), d'où le test sur `event.target === dialog`.
 */
function fermerAuClicExterieur(dialogue) {
  if (!dialogue || dialogue.dataset.fermeturePrete) return;
  dialogue.dataset.fermeturePrete = '1';
  dialogue.addEventListener('click', (e) => {
    if (e.target === dialogue) dialogue.close();
  });
}

function monterMosaique() {
  const dialogue = $('#dialogue-grappe');
  if (!dialogue) return;
  const liste = $('#mosaique');
  const resume = $('#resume-grappe');
  const ordre = { A: 0, B: 1, C: 2 };
  let grappeCourante = null;

  carte.on('click', 'grappes', async (e) => {
    const f = carte.queryRenderedFeatures(e.point, { layers: ['grappes'] })[0];
    if (!f) return;
    const source = carte.getSource('pois');
    const membres = await source.getClusterLeaves(f.properties.cluster_id, 500, 0);
    grappeCourante = f;
    // les vignettes ont besoin des médias : on attend la fiche complète si elle n'est pas là
    if (!fiches.size) await chargerFiches();

    const poisGrappe = membres
      .map((m) => pois.find((p) => p.id === m.properties.id) ?? m.properties)
      .sort((a, b) => (ordre[a.tier] ?? 3) - (ordre[b.tier] ?? 3) || (b.score ?? 0) - (a.score ?? 0));

    resume.textContent = `${poisGrappe.length} lieu(x) · triés immanquables d'abord`;
    liste.replaceChildren();
    for (const p of poisGrappe) {
      const li = document.createElement('li');
      const bouton = document.createElement('button');
      bouton.type = 'button';
      bouton.className = 'vignette';
      bouton.dataset.poi = p.id;

      const img = document.createElement('img');
      img.alt = '';
      img.loading = 'lazy';
      img.width = 160;
      img.height = 120;
      // le media vient de la fiche complète, chargée en tâche de fond
      const fiche = fiches.get(p.id);
      // poi-full expose `media` (pas `media_src`, qui est le nom du master)
      const media = fiche?.media ?? fiche?.media_src;
      // l'image n'est construite que si elle existe : `img.remove()` sur un élément pas
      // encore inséré ne faisait rien, et la vignette portait image ET mention « sans photo »
      let visuel;
      if (media?.thumb) {
        img.src = `../data/${slug}/${media.thumb}`;
        img.alt = media.alt ?? '';
        visuel = img;
      } else {
        const sans = document.createElement('span');
        sans.className = 'vignette-sans';
        sans.textContent = 'sans photo';
        visuel = sans;
      }

      const nom = document.createElement('span');
      nom.className = 'vignette-nom';
      nom.textContent = p.nom;
      const tier = document.createElement('span');
      tier.className = `vignette-tier tier-${p.tier.toLowerCase()}`;
      tier.textContent = p.tier;

      bouton.append(visuel, nom, tier);
      bouton.addEventListener('click', () => {
        dialogue.close();
        ouvrirFiche(p);
      });
      li.append(bouton);
      liste.append(li);
    }
    dialogue.showModal();
  });

  $('#grappe-fermer')?.addEventListener('click', () => dialogue.close());
  $('#grappe-zoom')?.addEventListener('click', async () => {
    if (!grappeCourante) return;
    const source = carte.getSource('pois');
    const zoom = await source.getClusterExpansionZoom(grappeCourante.properties.cluster_id);
    dialogue.close();
    carte.easeTo({
      center: grappeCourante.geometry.coordinates,
      zoom: Number.isFinite(zoom) ? Math.min(zoom, 15) : Math.min(carte.getZoom() + 2, 15),
    });
  });
}

// ---------------------------------------------------------------- cadrage

/** Marge réservée au panneau : le centre de la carte devient le centre de la zone visible. */
function appliquerPadding() {
  if (!carte) return;
  const large = window.matchMedia('(min-width: 1024px)').matches;
  const ouvert = document.body.classList.contains('panneau-ouvert');
  carte.setPadding(
    large
      ? { left: ouvert ? 412 : 0, right: 0, top: 0, bottom: 0 }
      : { left: 0, right: 0, top: 0, bottom: ouvert ? 321 : 0 },
  );
}

// ---------------------------------------------------------------- calques et itinéraire

/**
 * Monte la barre de calques. Les deux calques sont actifs par défaut : les lieux ET le tracé.
 * Un calque sans donnée est grisé avec sa raison, jamais absent.
 */
function monterCalques() {
  const zone = $('#calques');
  if (!zone) return;

  zone.replaceChildren();
  // T6 — focus pays : masque ou révèle les pays voisins, sans recharger la carte
  {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'calque';
    b.id = 'btn-focus-pays';
    const actif = document.body.dataset.focusPays !== 'non';
    b.setAttribute('aria-pressed', String(actif));
    b.append(document.createTextNode('Focus pays'))
    const e = document.createElement('span');
    e.className = 'calque-etat';
    e.textContent = actif ? 'activé' : 'désactivé';
    b.append(e);
    b.addEventListener('click', () => {
      const maintenant = document.body.dataset.focusPays === 'non';
      document.body.dataset.focusPays = maintenant ? 'oui' : 'non';
      const vis = maintenant ? 'visible' : 'none';
      for (const id of ['voile-hors-pays', 'schema-hors-pays']) {
        if (carte.getLayer(id)) carte.setLayoutProperty(id, 'visibility', vis);
      }
      b.setAttribute('aria-pressed', String(maintenant));
      e.textContent = maintenant ? 'activé' : 'désactivé';
    });
    zone.append(b);
  }

  // le regroupement n'est pas un calque de données : il change le rendu de la source
  {
    const b = document.createElement('button');
    b.type = 'button';
    b.id = 'btn-regroupement';
    b.className = 'calque';
    b.setAttribute('aria-pressed', String(regroupementActif));
    b.innerHTML = '';
    b.append(document.createTextNode('Regroupement '));
    const etat = document.createElement('span');
    etat.className = 'calque-etat';
    etat.textContent = regroupementActif ? 'activé' : 'désactivé';
    b.append(etat);
    b.addEventListener('click', () => basculerRegroupement(!regroupementActif));
    zone.append(b);
  }

  for (const calque of calques) {
    const bouton = document.createElement('button');
    bouton.type = 'button';
    bouton.className = 'calque';
    bouton.dataset.calque = calque.id;
    bouton.setAttribute('aria-pressed', String(calque.actif));
    bouton.disabled = calque.etat === 'indisponible' || calque.etat === 'vide';
    bouton.textContent = libelleCalque(calque);
    if (calque.raison && !calque.actif) bouton.title = calque.raison;
    bouton.addEventListener('click', () => basculerCalque(calque, bouton));
    zone.append(bouton);
  }
}

function basculerCalque(calque, bouton) {
  calque.actif = !calque.actif;
  bouton.setAttribute('aria-pressed', String(calque.actif));
  bouton.classList.toggle('calque-eteint', !calque.actif);
  const visibilite = calque.actif ? 'visible' : 'none';
  if (calque.id === 'lieux') {
    for (const id of ['grappes', 'grappes-nombre', 'points']) {
      if (carte.getLayer(id)) carte.setLayoutProperty(id, 'visibility', visibilite);
    }
  } else {
    for (const id of ['iti-fond', 'iti-trace']) {
      if (carte.getLayer(id)) carte.setLayoutProperty(id, 'visibility', visibilite);
    }
  }
}

/** Remplit la source du tracé et affiche la liste des journées. */
async function poserItineraire(doc, geometrie) {
  await pretCarte;
  if (!carte.getSource('iti')) return;
  carte.getSource('iti').setData(geometrie ?? { type: 'FeatureCollection', features: [] });

  const etatEl = $('#iti-etat');
  const preuvesEl = $('#iti-preuves');
  const joursEl = $('#iti-jours');
  if (!etatEl) return;

  if (!doc?.itineraire) {
    etatEl.textContent = 'Aucun itinéraire calculé pour cette campagne.';
    const lien = $('#iti-kmz');
    if (lien) lien.hidden = true;
    return;
  }

  const it = doc.itineraire;
  const total = it.total ?? {};
  etatEl.textContent =
    `${it.jours_retenus ?? it.jours?.length ?? 0} jours · ${it.etapes?.length ?? 0} étapes · ` +
    `${Math.round(total.km ?? 0).toLocaleString('fr-FR')} km · ${Math.round(total.usd ?? 0)} $`;
  preuvesEl.textContent =
    `valeur collectée ${Math.round(it.valeur_collectee ?? 0)} / borne ${Math.round(it.borne_valeur ?? 0)}` +
    (it.non_visites?.length ? ` · ${it.non_visites.length} lieu(x) non couverts` : ' · tous les lieux couverts');

  // journées
  joursEl.replaceChildren();
  for (const j of it.jours ?? []) {
    const li = document.createElement('li');
    const entete = document.createElement('p');
    entete.className = 'iti-jour-entete';
    entete.textContent = `J${j.jour}${j.date_lisible ? ` · ${j.date_lisible}` : ''}${j.nuit ? ` · nuit à ${j.nuit}` : ''}${j.de ? ` · ${j.de} → ${j.vers}` : ''}`;
    const detail = document.createElement('p');
    detail.className = 'iti-jour-detail';
    // `etapes` est un compte, pas une liste : on affiche ce que la donnée contient
    detail.textContent = `${j.etapes ?? 0} étape(s) · ${Math.round(j.km ?? 0)} km · ${Math.round((j.minutes ?? 0) / 60)} h`;
    li.append(entete, detail);
    joursEl.append(li);
  }

  // le KMZ par défaut : celui du plan retenu. `choisirPlan` le remplace par celui du plan
  // sélectionné — ici, `plan` n'existe pas, et le lire faisait échouer toute la pose.
  const lienRetenu = $('#iti-kmz');
  if (lienRetenu) {
    lienRetenu.href = `../kml/itineraire-${slug}.kmz`;
    lienRetenu.setAttribute('download', `itineraire-${slug}.kmz`);
    lienRetenu.hidden = false;
  }
}

/** Les onglets du panneau : Lieux / Itinéraire, au clavier comme à la souris. */
function monterOnglets() {
  const onglets = [...document.querySelectorAll('.onglets [role="tab"]')];
  if (!onglets.length) return;
  const panneaux = onglets.map((o) => document.getElementById(o.getAttribute('aria-controls')));

  const compteEl = $('#compte');
  const libelleCompte = () => {
    const iti = onglets.findIndex((o) => o.id === 'onglet-itineraire');
    if (iti === indexCourant) {
      const plan = plansDisponibles.find((p) => p.id === planActif);
      const j = plan?.jours ?? itineraire?.itineraire?.jours_retenus ?? 0;
      compteEl.textContent = j ? `Itinéraire · ${j} jours` : 'Itinéraire';
    } else {
      compteEl.textContent = rendreCompteTexte();
    }
  };
  let indexCourant = 0;

  const activer = (index, focus = true) => {
    indexCourant = index;
    onglets.forEach((o, i) => {
      const actif = i === index;
      o.setAttribute('aria-selected', String(actif));
      o.tabIndex = actif ? 0 : -1;
      panneaux[i].hidden = !actif;
    });
    if (compteEl) libelleCompte();
    if (focus) onglets[index].focus();
  };

  // bascule programmatique (lien ?plan=…) : on ne vole pas le focus
  window.__activerOnglet = (cle) => {
    const i = onglets.findIndex((o) => o.id === `onglet-${cle}`);
    if (i >= 0) activer(i, false);
  };

  onglets.forEach((onglet, i) => {
    onglet.addEventListener('click', () => activer(i, false));
    onglet.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') activer((i + 1) % onglets.length);
      else if (e.key === 'ArrowLeft') activer((i - 1 + onglets.length) % onglets.length);
      else if (e.key === 'Home') activer(0);
      else if (e.key === 'End') activer(onglets.length - 1);
    });
  });
}

/**
 * Le tableau de la frontière : une ligne par plan, cliquable. Choisir une ligne change le
 * tracé de la carte, les journées et le KMZ — c'est l'étude comparative demandée.
 */
let plansDisponibles = [];
let planActif = null;
const geometriesPlans = new Map();

function rendreTableauPlans() {
  const liste = $('#iti-plans');
  if (!liste) return;
  liste.replaceChildren();

  if (!plansDisponibles.length) {
    const li = document.createElement('li');
    li.className = 'iti-vide';
    li.textContent = 'Aucun plan : l’itinéraire n’a pas encore été calculé.';
    liste.append(li);
    return;
  }

  for (const plan of plansDisponibles) {
    const li = document.createElement('li');
    li.className = 'iti-plan';
    li.dataset.plan = plan.id;
    li.setAttribute('role', 'option');
    li.setAttribute('aria-selected', String(plan.id === planActif));
    li.tabIndex = 0;

    const jours = document.createElement('span');
    jours.className = 'iti-plan-jours';
    jours.textContent = `${plan.jours} j`;

    const couv = document.createElement('span');
    couv.className = 'iti-plan-couv';
    couv.textContent = plan.complet ? `${plan.couverture} %` : `${plan.couverture} % · ${plan.manquants} manque`;

    const cout = document.createElement('span');
    cout.className = 'iti-plan-cout';
    cout.textContent = `${plan.usd} $ · ${Math.round(plan.km / 100) * 100} km`;

    const modes = document.createElement('span');
    modes.className = 'iti-plan-modes';
    modes.textContent = plan.modes.slice(0, 3).join(', ');

    // un plan dont des segments ne sont pas routables est signalé : il reste consultable,
    // mais on ne fait pas croire qu'il est exécutable en l'état
    if (plan.executable === false) {
      const alerte = document.createElement('span');
      alerte.className = 'iti-plan-alerte';
      alerte.textContent = plan.non_routables
        ? `${plan.non_routables} liaison(s) non routable(s)`
        : 'non exécutable';
      alerte.title = 'Segments sans itinéraire connu : le tracé ne suit pas une route';
      li.append(alerte);
    }

    li.append(jours, couv, cout, modes);
    li.addEventListener('click', () => choisirPlan(plan.id));
    li.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        choisirPlan(plan.id);
      }
    });
    liste.append(li);
  }
}

async function choisirPlan(id) {
  const plan = plansDisponibles.find((p) => p.id === id);
  if (!plan) return;
  planActif = id;

  let geo = geometriesPlans.get(id);
  if (!geo) {
    const r = await fetch(`../data/${slug}/plans/${id}.geojson`, { cache: 'no-cache' });
    if (!r.ok) return;
    geo = await r.json();
    geometriesPlans.set(id, geo);
  }
  carte.getSource('iti').setData(geo);

  const etatEl = $('#iti-etat');
  if (etatEl) {
    etatEl.textContent =
      `${plan.jours} jours (${plan.jours_calendrier} journées) · ${plan.etapes} étapes · ` +
      `${Math.round(plan.km).toLocaleString('fr-FR')} km · ${plan.usd} $`;
  }
  const preuves = $('#iti-preuves');
  if (preuves) {
    preuves.textContent =
      `${plan.profil} · ${plan.A} immanquables et ${plan.B} à voir` +
      (plan.complet ? ' · tous les lieux couverts' : ` · ${plan.manquants} lieu(x) non couverts`) +
      ` · modes : ${plan.modes.slice(0, 3).join(', ')}`;
  }

  const joursEl = $('#iti-jours');
  if (joursEl) {
    joursEl.replaceChildren();
    for (const j of plan.jours_detail ?? []) {
      const li = document.createElement('li');
      const entete = document.createElement('p');
      entete.className = 'iti-jour-entete';
      // la date vient avant le lieu : « mar. 14 janv. » se lit avant « nuit à Siem Reap »
      entete.textContent = `J${j.jour}${j.date_lisible ? ` · ${j.date_lisible}` : ''}${j.nuit ? ` · nuit à ${j.nuit}` : ''}`;
      const detail = document.createElement('p');
      detail.className = 'iti-jour-detail';
      const etapes = Array.isArray(j.etapes) ? j.etapes : [];
      const t = j.totaux ?? { km: j.km ?? 0, usd: j.usd ?? 0, etapes: j.etapes ?? 0 };
      const budget = j.budget_min ?? {};
      detail.textContent =
        `${t.etapes} étape(s) · ${Math.round(t.km ?? 0)} km · ` +
        `${Math.floor((budget.total ?? j.minutes ?? 0) / 60)} h` +
        (budget.fin ? ` · fin ${budget.fin}` : '') +
        (budget.realisable === false ? ' · ⚠ journée trop longue' : '');
      li.append(entete, detail);

      // les étapes, telles qu'on les suit sur le terrain : heure, mode, distance, tier
      if (etapes.length) {
        const ol = document.createElement('ol');
        ol.className = 'iti-jour-etapes';
        for (const e of etapes) {
          const eli = document.createElement('li');
          eli.className = 'iti-etape';
          eli.dataset.id = e.id ?? '';
          eli.textContent =
            `${e.arrivee ?? '—'} · ${e.mode} ${e.km} km · ${e.nom}` +
            (e.tier ? ` (${e.tier})` : '') +
            ` · ${Math.round((e.visite_min ?? 0) / 60 * 10) / 10} h` +
            (e.usd ? ` · ${e.usd} $` : '');
          ol.append(eli);
        }
        li.append(ol);
      } else {
        // ancien format : on affiche ce qu'on a sans prétendre mieux
        detail.textContent += ' · étapes non détaillées';
      }
      joursEl.append(li);
    }
  }

  const lien = $('#iti-kmz');
  if (lien) {
    // un KMZ par plan : emporter « aventure · 32 j » ne doit pas donner le tracé d'un autre
    lien.href = `../kml/itineraire-${slug}-${plan.id}.kmz`;
    lien.setAttribute('download', `itineraire-${slug}-${plan.id}.kmz`);
    lien.hidden = false;
  }

  for (const li of document.querySelectorAll('.iti-plan')) {
    li.setAttribute('aria-selected', String(li.dataset.plan === id));
  }
  // le bandeau du panneau suit le plan choisi, pas celui du chargement
  const compteEl = $('#compte');
  if (compteEl) compteEl.textContent = `Itinéraire · ${plan.jours} jours`;

  // le plan affiché fait partie de l'état : un lien doit le rouvrir tel quel
  etat.plan = id;
  const hash = ecrireHash(etat);
  if (location.hash !== hash) history.replaceState(null, '', hash || location.pathname);
}

/** Le graphe et le tableau, alimentés par les plans pré-calculés. */
function monterPlans(doc) {
  const candidats = doc?.itineraire?.candidats ?? [];
  const cible = $('#iti-graphe');
  const note = $('#iti-note');
  const detail = $('#iti-detail');
  if (!cible) return;

  if (!candidats.length) {
    // Un itinéraire absent n'est pas une panne : on dit combien de lieux sont disponibles
    // et pourquoi il n'y a pas de plan, au lieu d'un « aucun plan » sec.
    const ab = pois.filter((p) => p.tier === 'A' || p.tier === 'B').length;
    if (note) {
      note.textContent =
        ab === 0
          ? 'Aucun itinéraire : ce pays n’a pas encore de lieux A ou B.'
          : `Itinéraire pas encore calculé pour ce pays — ${ab} lieux A+B disponibles. ` +
            'Le calcul se lance en local (Valhalla) ; le site publié ne peut lire qu’un itinéraire déjà produit.';
    }
    if (detail) detail.textContent = '';
    rendreTableauPlans();
    return;
  }

  const complet = candidats.filter((c) => c.complet).length;
  if (note) note.textContent = `${candidats.length} plans · ${complet} couvrent tout · clique une ligne pour l’appliquer`;

  rendreParetoPartage({
    cible,
    candidats,
    decrire: (c) => {
      if (detail) {
        detail.textContent =
          `${nomProfil(c.profil)} · ${c.jours} jours · ${c.usd} $ · ${c.km} km · ${c.couverture} % couverts` +
          (c.complet ? ' · complet' : ` · ${c.manquants} lieu(x) non couverts`);
      }
    },
    onChoix: (c) => {
      const correspond = plansDisponibles.find((p) => p.id === c.id);
      if (correspond) choisirPlan(correspond.id);
    },
  });

  rendreTableauPlans();
}

/** Charge l'itinéraire s'il existe : son absence n'est pas une erreur. */
/**
 * Le fichier « lite » ne porte ni résumé ni alias : une recherche sur la description ne peut
 * pas fonctionner dessus. On charge `poi-full` **au premier vrai besoin** (3 caractères),
 * une seule fois, et on enrichit les points en place — le poids n'est payé que par ceux qui
 * cherchent.
 */
async function enrichirPourRecherche() {
  if (window.__fullCharge) return window.__fullCharge;
  window.__fullCharge = (async () => {
    try {
      const r = await fetch(`../data/${slug}/poi-full.json`, { cache: 'force-cache' });
      if (!r.ok) return;
      const d = await r.json();
      const parId = new Map(d.pois.map((x) => [x.id, x]));
      for (const p of pois) {
        const f = parId.get(p.id);
        if (!f) continue;
        if (f.resume) p.resume = f.resume;
        if (f.alias) p.alias = f.alias;
      }
    } catch {
      /* sans résumé, la recherche reste sur le nom */
    }
  })();
  return window.__fullCharge;
}

let enAttenteRecherche = '';

async function chargerItineraire() {
  try {
    const [rJson, rGeo] = await Promise.all([
      fetch(`../data/${slug}/itineraire.json`, { cache: 'no-cache' }),
      fetch(`../data/${slug}/itineraire.geojson`, { cache: 'no-cache' }),
    ]);
    if (rJson.ok) itineraire = await rJson.json();
    if (rGeo.ok) geometrieIti = await rGeo.json();
  } catch {
    itineraire = null;
    geometrieIti = null;
  }

  try {
    const rPlans = await fetch(`../data/${slug}/plans.json`, { cache: 'no-cache' });
    if (rPlans.ok) plansDisponibles = (await rPlans.json()).plans ?? [];
  } catch {
    plansDisponibles = [];
  }
  planActif = plansDisponibles[0]?.id ?? null;

  calques = calquesDisponibles({ meta: {}, pois, itineraire, geometrie: geometrieIti });
  monterCalques();
  await poserItineraire(itineraire, geometrieIti);
  monterPlans(itineraire);
  monterOnglets();

  // le hash peut désigner un plan précis : on l'applique après le premier rendu
  const planDuHash = lireHash(location.hash).plan;
  if (planDuHash && plansDisponibles.some((p) => p.id === planDuHash)) {
    // un lien qui désigne un plan doit l'afficher : panneau ouvert sur l'onglet itinéraire
    panneau.classList.add('ouvert');
    poignee.setAttribute('aria-expanded', 'true');
    document.body.classList.add('panneau-ouvert');
    window.__activerOnglet?.('itineraire');
    appliquerPadding();
    await choisirPlan(planDuHash);
  }
}


// ---------------------------------------------------------------- planning d'un voyage

/**
 * Le voyage est publié au format de la carte : `?v=<slug>` charge `data/voyages/<slug>/`.
 * Le panneau gagne un onglet « Planning » qui liste les journées datées ; cliquer une
 * journée cadre la carte sur son tracé et atténue les lieux des autres jours.
 */
async function amorcerPlanning(slugVoyage) {
  // L'onglet n'existe que pour un voyage : une carte de pays garde ses deux onglets.
  // Il est créé avant `monterOnglets()` (appelé par `chargerItineraire()`), sinon le
  // contrôleur d'onglets ne le connaîtrait pas et le clic ne changerait rien.
  const onglets = document.querySelector('.onglets');
  const itineraireOnglet = document.getElementById('onglet-itineraire');
  const vueItineraire = document.getElementById('vue-itineraire');
  if (!onglets || !itineraireOnglet || !vueItineraire) return;

  const onglet = document.createElement('button');
  onglet.role = 'tab';
  onglet.id = 'onglet-planning';
  onglet.setAttribute('aria-controls', 'vue-planning');
  onglet.setAttribute('aria-selected', 'false');
  onglet.tabIndex = -1;
  onglet.textContent = 'Planning';
  itineraireOnglet.after(onglet);

  const panneau = document.createElement('div');
  panneau.id = 'vue-planning';
  panneau.setAttribute('role', 'tabpanel');
  panneau.setAttribute('aria-labelledby', 'onglet-planning');
  panneau.hidden = true;
  const resume = document.createElement('div');
  resume.id = 'planning-etat';
  resume.className = 'iti-etat';
  const liste = document.createElement('ol');
  liste.id = 'planning-liste';
  liste.className = 'planning-liste';
  panneau.append(resume, liste);
  vueItineraire.after(panneau);

  let plan;
  let geo;
  try {
    const [r1, r2] = await Promise.all([
      fetch(`../data/voyages/${slugVoyage}/plan.json`),
      fetch(`../data/voyages/${slugVoyage}/plan.geojson`),
    ]);
    if (!r1.ok) throw new Error(`plan indisponible (${r1.status})`);
    plan = await r1.json();
    geo = r2.ok ? await r2.json() : { features: [] };
  } catch (e) {
    resume.textContent = `planning indisponible : ${e.message}`;
    return;
  }

  const c = plan.couverture ?? {};
  const premier = plan.jours[0]?.date;
  const dernier = plan.jours.at(-1)?.date;
  if (premier && dernier) {
    $('#sous-titre').textContent =
      `${plan.jours.length} jours · ${dateFr(premier)} → ${dateFr(dernier)} · ${plan.pays.join(', ')}`;
  }
  resume.textContent = `${plan.jours.length} jours · ${c.a_couverts}/${c.a_total} A · ${plan.pays.length} pays`;

  liste.replaceChildren();
  for (const j of plan.jours) {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ligne-jour';
    b.dataset.type = j.type;
    const date = document.createElement('span');
    date.className = 'jour-date';
    date.textContent = j.libelle;
    const titre = document.createElement('span');
    titre.className = 'jour-titre';
    titre.textContent = j.titre;
    const meta = document.createElement('span');
    meta.className = 'jour-meta';
    meta.textContent = j.km ? `${j.km} km` : '';
    b.append(date, titre, meta);
    b.addEventListener('click', () => cadrerJour(j, plan, geo));
    li.append(b);
    liste.append(li);
  }
}

function cadrerJour(jour, plan, geo) {
  const f = (geo.features ?? []).find((x) => x.properties.jour === jour.date);
  if (!f) return;
  const b = new LngLatBounds();
  for (const c of f.geometry.coordinates) b.extend(c);
  carte.fitBounds(b, { padding: { top: 80, bottom: 80, left: 420, right: 60 }, duration: 600 });
  const ids = new Set((jour.etapes ?? []).map((e) => e.id));
  carte.setFilter('points', ['in', ['get', 'id'], ['literal', [...ids]]]);
  compteEl.textContent = `${jour.libelle} · ${jour.etapes?.length ?? 0} étape(s)`;
  void plan;
}
