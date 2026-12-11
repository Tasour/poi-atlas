/**
 * app/itineraire.js — le chemin, ses profils et sa preuve.
 *
 * Lit `data/<slug>/itineraire.json` (benchmark + itinéraire retenu) et
 * `itineraire.geojson` (tracés réels par mode), dessine la carte et la timeline.
 */
import {
  Map as CarteMapLibre,
  Popup,
  LngLatBounds,
  setWorkerUrl,
} from './vendor/maplibre/maplibre-gl.mjs';

setWorkerUrl(new URL('./vendor/maplibre/maplibre-gl-worker.mjs', import.meta.url).href);

const maplibregl = { Map: CarteMapLibre, Popup, LngLatBounds };
import { enregistrer } from './js/enregistrement.mjs';
import { choisirFond, styleSchema } from './js/fond.mjs';

import { couleursModes, token } from './js/tokens.mjs';

/** Les couleurs de mode viennent de theme.css : elles suivent le thème. */
const COULEURS = () => {
  const m = couleursModes();
  return {
    taxi: m.route,
    auto: m.route,
    'avion+accès': m.avion,
    avion: m.avion,
    'bus+accès': m.bus,
    bus: m.bus,
    'train+accès': m.train,
    train: m.train,
    'bateau+accès': m.bateau,
    bateau: m.bateau,
    estimation: m.estimation,
  };
};

const slug = new URLSearchParams(location.search).get('d') ?? 'cambodge';
const $ = (s) => document.querySelector(s);
const fmt = (n) => new Intl.NumberFormat('fr-FR').format(n);

let carte = null;
let itineraire = null;
let profilActif = 'rapide';

async function charger() {
  const [doc, geo] = await Promise.all([
    fetch(`../data/${slug}/itineraire.json`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)),
    fetch(`../data/${slug}/itineraire.geojson`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)),
  ]);
  return { doc, geo };
}

function couleur(mode) {
  return COULEURS()[mode] ?? couleursModes().estimation;
}

function dessiner(geo) {
  if (!geo) return;
  const source = { type: 'geojson', data: geo };
  carte.addSource('trace', source);
  carte.addLayer({
    id: 'trace-fond',
    type: 'line',
    source: 'trace',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': token('--carte-halo'), 'line-width': 7, 'line-opacity': 0.35 },
  });
  carte.addLayer({
    id: 'trace',
    type: 'line',
    source: 'trace',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': ['match', ['get', 'mode'],
        'avion+accès', COULEURS().avion,
        'avion', COULEURS().avion,
        'bus+accès', COULEURS().bus,
        'bus', COULEURS().bus,
        'train+accès', COULEURS().train,
        'bateau+accès', COULEURS().bateau,
        COULEURS().taxi],
      'line-width': 3,
      'line-dasharray': ['case', ['==', ['get', 'geometrie'], 'vol d’oiseau'], ['literal', [2, 2]], ['literal', [1, 0]]],
    },
  });
}

function dessinerEtapes(liste) {
  const data = {
    type: 'FeatureCollection',
    features: liste.map((e, i) => ({
      type: 'Feature',
      properties: { rang: i + 1, nom: e.nom, tier: e.tier, jour: Math.floor((e.cumul_h ?? 0) / 9) + 1 },
      geometry: { type: 'Point', coordinates: e.coord },
    })),
  };
  if (carte.getSource('etapes')) carte.getSource('etapes').setData(data);
  else {
    carte.addSource('etapes', { type: 'geojson', data });
    carte.addLayer({
      id: 'etapes',
      type: 'circle',
      source: 'etapes',
      paint: {
        'circle-radius': ['match', ['get', 'tier'], 'A', 7, 5],
        'circle-color': ['match', ['get', 'tier'], 'A', token('--tier-a'), 'B', token('--tier-b'), token('--tier-c')],
        'circle-stroke-width': 1.5,
        'circle-stroke-color': token('--carte-halo'),
      },
    });
    carte.on('click', 'etapes', (e) => {
      const p = e.features[0].properties;
      new maplibregl.Popup({ closeButton: true })
        .setLngLat(e.features[0].geometry.coordinates)
        .setHTML(`<strong>${p.rang}. ${p.nom}</strong><br>Tier ${p.tier} · jour ${p.jour}`)
        .addTo(carte);
    });
  }
}

function rendreProfils(doc) {
  const conteneur = $('#profils');
  conteneur.replaceChildren();
  const noms = { economique: 'Économique', rapide: 'Rapide', confort: 'Confort', aventure: 'Aventure' };
  for (const [cle, r] of Object.entries(doc.profils)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.role = 'tab';
    b.id = `profil-${cle}`;
    b.textContent = noms[cle] ?? cle;
    b.setAttribute('aria-selected', String(cle === profilActif));
    b.className = 'profil';
    b.addEventListener('click', () => {
      profilActif = cle;
      for (const autre of conteneur.children) autre.setAttribute('aria-selected', String(autre.id === `profil-${cle}`));
      rendreBenchmark(doc, cle);
    });
    conteneur.append(b);
  }
  rendreBenchmark(doc, profilActif);
}

function rendreBenchmark(doc, cle) {
  const r = doc.profils[cle];
  const tbody = $('#benchmark tbody');
  tbody.replaceChildren();
  // on n'affiche qu'un point sur deux pour rester lisible, plus les lignes décisives
  const clefs = new Set([1, 2, 3, 5, 7, 10, 14, 21, 28, 35, r.jours_A_complet, r.jours_complet].filter(Boolean));
  for (const ligne of r.courbe) {
    if (!clefs.has(ligne.jours) && ligne.jours % 5 !== 0) continue;
    const tr = document.createElement('tr');
    if (ligne.jours === r.jours_A_complet) tr.dataset.jalon = 'A';
    if (ligne.jours === r.jours_complet) tr.dataset.jalon = 'complet';
    for (const v of [ligne.jours, `${ligne.A}/23`, `${ligne.A + ligne.B}/94`, `${ligne.couverture} %`]) {
      const td = document.createElement('td');
      td.textContent = String(v);
      tr.append(td);
    }
    tbody.append(tr);
  }
  $('#note-benchmark').textContent =
    `${nomsProfil(cle)} — les 23 immanquables en ${r.jours_A_complet ?? '—'} jours, ` +
    `les 94 points en ${r.jours_complet ?? '—'} jours, plateau à ${r.jours_plateau} jours.`;
}

const nomsProfil = (c) => ({ economique: 'Économique', rapide: 'Rapide', confort: 'Confort', aventure: 'Aventure' })[c] ?? c;

/** Une distance de 300 m ne s'écrit pas « 0 km », ni 10 minutes « 0 h ». */
function resumeEtape(e) {
  const km = e.trajet_km ?? 0;
  const h = e.trajet_h ?? 0;
  // deux lieux au même endroit (un détail dans un ensemble) : « 0 m · 1 min » n'informe pas
  if (km < 0.05) return `${e.mode} · sur place`;
  const distance = km < 1 ? `${Math.round(km * 1000)} m` : `${Math.round(km)} km`;
  const duree = h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : `${h.toFixed(1)} h`;
  const cout = Math.round(e.usd ?? 0);
  return [e.mode, distance, duree, cout > 0 ? `${cout} $` : null].filter(Boolean).join(' · ');
}

function rendreEtapes(doc) {
  const liste = $('#etapes');
  liste.replaceChildren();
  const jours = doc.itineraire.jours ?? [];
  const parJour = new Map();
  for (const e of doc.itineraire.etapes) {
    const j = e.jour ?? 1;
    if (!parJour.has(j)) parJour.set(j, []);
    parJour.get(j).push(e);
  }

  for (const [jour, etapes] of [...parJour.entries()].sort((a, b) => a[0] - b[0])) {
    const resume = jours.find((x) => x.jour === jour);
    const titre = document.createElement('li');
    titre.className = 'etape-jour';
    // la nuit dit où l'on dort : sans elle, un itinéraire n'est qu'une liste de temples
    titre.textContent = `J${jour}${resume?.nuit ? ` · nuit à ${resume.nuit}` : ''}`;
    liste.append(titre);

    for (const [i, e] of etapes.entries()) {
      const li = document.createElement('li');
      li.className = 'etape';
      li.dataset.tier = e.tier;
      const nom = document.createElement('p');
      nom.className = 'etape-nom';
      nom.textContent = `${i + 1}. ${e.nom}`;
      const detail = document.createElement('p');
      detail.className = 'etape-detail';
      detail.textContent = resumeEtape(e);
      li.append(nom, detail);
      liste.append(li);
    }
  }
}

function rendreTelechargement() {
  const lien = document.createElement('a');
  lien.href = `../kml/itineraire-${slug}.kmz`;
  lien.className = 'lien-kmz';
  lien.download = `itineraire-${slug}.kmz`;
  lien.textContent = 'Télécharger pour Organic Maps (.kmz)';
  $('#total')?.after(lien);
}

/**
 * La frontière de Pareto, dessinée. Un point = un plan ; un clic dit ce qu'il sacrifie.
 * Aucun nom de lieu n'est inventé : les courbes ne portent que des comptes agrégés, donc on
 * annonce un nombre de lieux manquants, pas une liste.
 */
function rendrePareto(doc) {
  const candidats = doc.itineraire.candidats ?? [];
  const cible = document.querySelector('#graphe-pareto');
  const note = document.querySelector('#note-pareto');
  const detail = document.querySelector('#detail-plan');
  if (!cible || !candidats.length) {
    if (note) note.textContent = 'Aucun plan calculé pour cette campagne.';
    return;
  }

  const noms = { economique: 'Économique', rapide: 'Rapide', confort: 'Confort', aventure: 'Aventure' };
  const complet = candidats.filter((c) => c.complet).length;
  note.textContent =
    `${candidats.length} plans non dominés · ${complet} couvrent tout · ` +
    'un clic décrit le compromis.';

  const largeur = 360;
  const hauteur = 200;
  const marge = { haut: 12, droite: 12, bas: 28, gauche: 42 };
  const x = d3.scaleLinear().domain(d3.extent(candidats, (c) => c.jours)).range([marge.gauche, largeur - marge.droite]);
  const y = d3.scaleLinear().domain([0, d3.max(candidats, (c) => c.usd) * 1.1]).range([hauteur - marge.bas, marge.haut]);
  const r = d3.scaleSqrt().domain(d3.extent(candidats, (c) => c.couverture)).range([4, 9]);

  const svg = d3.select(cible).attr('viewBox', `0 0 ${largeur} ${hauteur}`).attr('width', '100%');
  svg.selectAll('*').remove();

  svg
    .append('g')
    .attr('transform', `translate(0,${hauteur - marge.bas})`)
    .call(d3.axisBottom(x).ticks(5).tickFormat((d) => `${d} j`))
    .call((g) => g.selectAll('text').attr('font-size', 10));
  svg
    .append('g')
    .attr('transform', `translate(${marge.gauche},0)`)
    .call(d3.axisLeft(y).ticks(4).tickFormat((d) => `${d} $`))
    .call((g) => g.selectAll('text').attr('font-size', 10));

  const points = svg
    .append('g')
    .selectAll('circle')
    .data(candidats)
    .join('circle')
    .attr('cx', (c) => x(c.jours))
    .attr('cy', (c) => y(c.usd))
    .attr('r', (c) => r(c.couverture))
    .attr('fill', (c) => (c.complet ? 'var(--succes)' : 'var(--tier-b)'))
    .attr('tabindex', 0)
    .attr('role', 'button')
    .attr('aria-label', (c) =>
      `${noms[c.profil] ?? c.profil}, ${c.jours} jours, ${c.usd} dollars, ${c.couverture} % couverts` +
      (c.complet ? ', complet' : `, ${c.manquants} lieux manquants`),
    )
    .style('cursor', 'pointer');

  const decrire = (c) => {
    detail.textContent =
      `${noms[c.profil] ?? c.profil} · ${c.jours} jours · ${c.usd} $ · ${c.km} km · ` +
      `${c.couverture} % couverts` +
      (c.complet
        ? ' · tous les lieux sont couverts'
        : ` · ${c.manquants} lieu(x) non couverts — ce plan ne peut donc pas être appelé complet`);
  };

  points
    .on('click', (evenement, c) => decrire(c))
    .on('keydown', (evenement, c) => {
      if (evenement.key === 'Enter' || evenement.key === ' ') {
        evenement.preventDefault();
        decrire(c);
      }
    });

  // le meilleur plan est décrit d'emblée : un écran muet oblige à cliquer pour comprendre
  decrire(candidats[0]);
}

function rendreTotal(doc) {
  const t = doc.itineraire.total;
  const dl = $('#total');
  dl.replaceChildren();
  const lignes = [
    ['étapes', `${t.etapes} (A ${t.A} · B ${t.B})`],
    ['distance', `${fmt(t.km)} km`],
    ['temps', `${t.temps_h} h`],
    ['budget', `${fmt(t.usd)} $`],
    ['retour', `${doc.aeroports?.[0]?.nom ?? 'aéroport'} · ${t.retour_h} h`],
  ];
  for (const [k, v] of lignes) {
    const dt = document.createElement('dt');
    dt.textContent = k;
    const dd = document.createElement('dd');
    dd.textContent = String(v);
    dl.append(dt, dd);
  }
  const valeur = t.A * 10 + t.B * 4;
  $('#note-preuve').textContent =
    `Valeur collectée ${valeur} sur une borne supérieure de ${doc.itineraire.borne_valeur} ` +
    `(total disponible ${doc.itineraire.valeur_totale}). L’écart est la marge du solveur, pas une erreur d’affichage.`;
}

async function demarrer() {
  const { doc, geo } = await charger();
  itineraire = doc;
  if (!doc) {
    $('#sous-titre').textContent = 'Aucun itinéraire calculé : lance « node scripts/itineraire.mjs ».';
    return;
  }

  $('#titre').textContent = doc.slug === 'cambodge' ? 'Cambodge' : doc.slug;
  const nbJours = doc.itineraire.jours?.length ?? doc.itineraire.jours_retenus ?? 0;
  $('#sous-titre').textContent =
    `${nbJours} jours · ${doc.itineraire.etapes.length} étapes · ${doc.heures_par_jour} h utiles par jour · calculé le ${doc.genere_le}`;

  const fond = await choisirFond(new URLSearchParams(location.search).get('fond'));
  const style = fond.schema ? await styleSchema() : fond.style;
  carte = new maplibregl.Map({
    container: 'carte',
    style,
    center: [104.9, 12.6],
    zoom: 6.2,
    attributionControl: { compact: true },
  });
  carte.on('load', () => {
    dessiner(geo);
    dessinerEtapes(doc.itineraire.etapes);
    const bornes = new maplibregl.LngLatBounds();
    for (const e of doc.itineraire.etapes) bornes.extend(e.coord);
    // le cadrage doit tenir compte de ce qui est **couvert** : sans cela, la moitié du
    // tracé passe sous le bandeau ou sous le panneau (constaté sur mobile, 390×844)
    const entete = document.querySelector('.entete-carte')?.offsetHeight ?? 0;
    const panneau = document.querySelector('#panneau')?.offsetHeight ?? 0;
    // les marges sont **plafonnées** : sur mobile, bandeau + panneau dépassaient la hauteur
    // de l'écran et le cadrage zoomait sur un point au lieu du tracé (mesuré : 283 px de
    // carte visible pour 223 + 370 px de marges)
    const vh = window.innerHeight;
    carte.fitBounds(bornes, {
      padding: {
        top: Math.min(entete + 12, vh * 0.22),
        bottom: Math.min(panneau + 12, vh * 0.42),
        left: 24,
        right: 24,
      },
      duration: 0,
    });
  });

  window.__carteItineraire = carte;
  rendreProfils(doc);
  rendrePareto(doc);
  rendreEtapes(doc);
  rendreTotal(doc);
  rendreTelechargement();
}

demarrer().catch((e) => {
  $('#sous-titre').textContent = `Erreur : ${e.message}`;
});
enregistrer();
