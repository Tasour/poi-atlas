/**
 * console/console.js — vue de la console d'acquisition.
 *
 * Le journal est la vérité ; cette page n'est qu'une projection. Elle sait faire
 * deux choses : suivre un run en direct par SSE, ou rejouer un journal terminé à
 * une vitesse choisie — et l'état affiché est le même dans les deux cas.
 */
import { projeter } from '../build/console.mjs';

const $ = (sel) => document.querySelector(sel);
const d3 = window.d3;

const etatUI = {
  run: null,
  evenements: [],
  fige: false,
  flux: 0,
  source: null,
  annonceDerniere: 0,
  annonceTexte: '',
};

const fmt = (n) => (Number.isFinite(n) ? new Intl.NumberFormat('fr-FR').format(n) : '—');
const duree = (s) => {
  if (!Number.isFinite(s) || s < 0) return '—';
  if (s < 60) return `${Math.round(s)} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
};
const heure = (iso) => new Date(iso).toLocaleTimeString('fr-FR', { hour12: false });

// ---------------------------------------------------------------- rendu

function rendreEtapes(etat) {
  const liste = $('#liste-etapes');
  liste.replaceChildren();
  for (const e of etat.etages) {
    const li = document.createElement('li');
    li.className = 'etape';
    li.dataset.etat = e.etat;

    const nom = document.createElement('span');
    nom.className = 'etape-nom';
    const point = document.createElement('span');
    point.className = 'etape-point';
    point.setAttribute('aria-hidden', 'true');
    nom.append(point, document.createTextNode(e.nom));

    const barre = document.createElement('span');
    barre.className = 'etape-barre';
    const dedans = document.createElement('span');
    const part = e.total ? Math.min(1, e.faits / e.total) : 0;
    dedans.style.width = `${Math.round(part * 100)}%`;
    barre.append(dedans);

    const chiffres = document.createElement('span');
    chiffres.className = 'etape-chiffres';
    chiffres.textContent =
      (e.total ? `${fmt(e.faits)}/${fmt(e.total)}` : fmt(e.faits)) +
      (e.erreurs ? ` · ${fmt(e.erreurs)} err` : '') +
      (e.ms ? ` · ${duree(e.ms / 1000)}` : '');

    li.append(nom, barre, chiffres);
    liste.append(li);
  }
}

function rendreCompteurs(etat) {
  const c = etat.compteurs;
  const lignes = [
    ['pages', fmt(c.pages)],
    ['POI uniques', fmt(c.poi)],
    ['mentions', fmt(c.mentions)],
    ['entrées LLM', fmt(c.tokens_in)],
    ['sorties LLM', fmt(c.tokens_out)],
    ['erreurs', fmt(c.erreurs)],
  ];
  const dl = $('#compteurs');
  dl.replaceChildren();
  for (const [k, v] of lignes) {
    const dt = document.createElement('dt');
    dt.textContent = k;
    const dd = document.createElement('dd');
    dd.textContent = v;
    dl.append(dt, dd);
  }
}

function rendreSante(etat) {
  const s = etat.sante;
  const codes = Object.entries(s.codes).sort();
  const lignes = [...codes, ['retries', fmt(s.retries)], ['latence médiane', etat.debit.latenceP50 ? `${Math.round(etat.debit.latenceP50)} ms` : '—']];
  const dl = $('#sante');
  dl.replaceChildren();
  for (const [k, v] of lignes) {
    const dt = document.createElement('dt');
    dt.textContent = k;
    const dd = document.createElement('dd');
    dd.textContent = v;
    dl.append(dt, dd);
  }
}

function rendreFlux(etat) {
  const ul = $('#flux');
  ul.replaceChildren();
  for (const d of etat.derniers) {
    const li = document.createElement('li');
    li.textContent = `${heure(d.le)} ${d.id}${d.poi ? ` · +${d.poi} POI` : ''}`;
    ul.append(li);
  }
}

function rendreJournal(etat) {
  const niveau = $('#filtre-niveau').value;
  const ol = $('#log');
  const suivre = $('#suivre').checked;
  const procheFin = ol.scrollTop + ol.clientHeight >= ol.scrollHeight - 24;

  ol.replaceChildren();
  const lignes = etat.log.filter((l) => !niveau || l.niveau === niveau).slice(0, 400);
  for (const l of lignes) {
    const li = document.createElement('li');
    li.dataset.niveau = l.niveau;
    const h = document.createElement('span');
    h.className = 'l-heure';
    h.textContent = heure(l.le);
    const n = document.createElement('span');
    n.className = 'l-niveau';
    n.textContent = l.niveau;
    const m = document.createElement('span');
    m.textContent = (l.etage ? `[${l.etage}] ` : '') + l.msg;
    li.append(h, n, m);
    ol.append(li);
  }
  if (suivre && procheFin) ol.scrollTop = ol.scrollHeight;
}

// ---------------------------------------------------------------- graphes

function grapheDebit(etat) {
  const svg = d3.select('#graphe-debit');
  svg.selectAll('*').remove();
  const serie = etat.series.progres.slice(-120);
  const largeur = svg.node().clientWidth || 260;
  const hauteur = 84;

  if (serie.length < 2) {
    $('#debit-valeur').textContent = '—';
    return;
  }
  $('#debit-valeur').textContent =
    etat.debit.pagesParMin === null ? '—' : `${etat.debit.pagesParMin.toFixed(1)} pages/min`;

  const debit = [];
  for (let i = 1; i < serie.length; i++) {
    const dt = (new Date(serie[i].le) - new Date(serie[i - 1].le)) / 1000;
    if (dt > 0) debit.push({ i, v: 1 / dt });
  }
  if (!debit.length) return;

  const x = d3.scaleLinear().domain([0, debit.length - 1]).range([0, largeur]);
  const y = d3.scaleLinear().domain([0, d3.max(debit, (d) => d.v) || 1]).range([hauteur - 12, 2]);

  svg
    .append('path')
    .datum(debit)
    .attr('fill', 'none')
    .attr('stroke', 'var(--accent)')
    .attr('stroke-width', 1.5)
    .attr('d', d3.line().x((d, i) => x(i)).y((d) => y(d.v)).curve(d3.curveMonotoneX));

  // les étiquettes vont en bas : en haut, elles se superposaient à la courbe
  svg.append('text').attr('x', 0).attr('y', hauteur - 2).text(`${debit.length} mesures`);
  svg
    .append('text')
    .attr('x', largeur)
    .attr('y', hauteur - 2)
    .attr('text-anchor', 'end')
    .text(etat.debit.eta === null ? '' : `reste ≈ ${duree(etat.debit.eta)}`);
}

function grapheSaturation(etat) {
  const svg = d3.select('#graphe-saturation');
  svg.selectAll('*').remove();
  const serie = etat.series.saturation;
  const largeur = svg.node().clientWidth || 260;
  const hauteur = 84;

  if (serie.length < 2) {
    $('#saturation-valeur').textContent = '—';
    return;
  }

  const dernier = serie[serie.length - 1];
  const avant = serie[Math.max(0, serie.length - 21)];
  const gain = avant.pages ? ((dernier.n - avant.n) / Math.max(1, avant.n)) * 100 : 0;
  $('#saturation-valeur').textContent = `${etat.compteurs.poi} POI · +${gain.toFixed(1)} % sur 20 mesures`;

  const x = d3.scaleLinear().domain([0, serie.length - 1]).range([0, largeur]);
  const y = d3.scaleLinear().domain([0, d3.max(serie, (d) => d.n) || 1]).range([hauteur - 10, 2]);

  svg
    .append('path')
    .datum(serie)
    .attr('fill', 'none')
    .attr('stroke', 'var(--ok)')
    .attr('stroke-width', 1.5)
    .attr('d', d3.line().x((d, i) => x(i)).y((d) => y(d.n)).curve(d3.curveMonotoneX));

  svg.append('text').attr('x', 0).attr('y', hauteur - 2).text('1ʳᵉ page');
  svg
    .append('text')
    .attr('x', largeur)
    .attr('y', hauteur - 2)
    .attr('text-anchor', 'end')
    .text(`${dernier.pages} pages`);
}

function grapheTiers(etat) {
  const svg = d3.select('#graphe-tiers');
  svg.selectAll('*').remove();
  const largeur = svg.node().clientWidth || 260;
  const hauteur = 84;
  const donnees = Object.entries(etat.tiers).map(([tier, n]) => ({ tier, n }));
  const total = d3.sum(donnees, (d) => d.n);
  if (!total) return;

  const x = d3.scaleLinear().domain([0, d3.max(donnees, (d) => d.n)]).range([0, largeur - 60]);
  const y = d3.scaleBand().domain(donnees.map((d) => d.tier)).range([4, hauteur - 4]).padding(0.3);
  const couleurs = { A: 'var(--tier-a)', B: 'var(--tier-b)', C: 'var(--tier-c)' };

  const g = svg.selectAll('g').data(donnees).join('g');
  g.append('rect')
    .attr('x', 0)
    .attr('y', (d) => y(d.tier))
    .attr('height', y.bandwidth())
    .attr('width', (d) => Math.max(2, x(d.n)))
    .attr('fill', (d) => couleurs[d.tier]);
  g.append('text')
    .attr('x', (d) => x(d.n) + 6)
    .attr('y', (d) => y(d.tier) + y.bandwidth() - 2)
    .text((d) => `${d.tier} · ${d.n}`);
}

// ---------------------------------------------------------------- état

let dernierRendu = 0;

function rendre(forcer = false) {
  if (etatUI.fige && !forcer) return;
  const etat = projeter(etatUI.evenements);
  etatUI.dernierEtat = etat;

  $('#run-nom').textContent = etat.run.id ?? 'aucun run';
  const pastille = $('#run-etat');
  pastille.textContent = etat.run.etat;
  pastille.dataset.etat = etat.run.etat;

  const attendu = etat.etages.reduce((n, e) => n + (e.total || 0), 0);
  const fait = etat.etages.reduce((n, e) => n + e.faits, 0);
  const pct = attendu ? Math.round((fait / attendu) * 100) : 0;
  $('#progres-remplie').style.width = `${pct}%`;
  $('#progres').setAttribute('aria-valuenow', String(pct));
  $('#progres-texte').textContent = `${fmt(fait)} / ${fmt(attendu)} · ${pct} %`;

  rendreEtapes(etat);
  rendreCompteurs(etat);
  rendreSante(etat);
  rendreFlux(etat);
  rendreJournal(etat);
  grapheDebit(etat);
  grapheSaturation(etat);
  grapheTiers(etat);

  annoncer(etat);
}

/** aria-live throttlé : sans cela un lecteur d'écran est inondé pendant la collecte. */
function annoncer(etat) {
  const maintenant = Date.now();
  const texte = `${etat.run.etat} · ${etat.compteurs.pages} pages · ${etat.compteurs.poi} points`;
  if (texte === etatUI.annonceTexte) return;
  if (maintenant - etatUI.annonceDerniere < 1000) return;
  etatUI.annonceDerniere = maintenant;
  etatUI.annonceTexte = texte;
  $('#annonce').textContent = texte;
}

// ---------------------------------------------------------------- sources

function fermerSource() {
  etatUI.source?.close();
  etatUI.source = null;
}

async function chargerRuns() {
  const { runs } = await (await fetch('/api/runs')).json();
  const select = $('#runs');
  select.replaceChildren();
  for (const r of runs) {
    const o = document.createElement('option');
    o.value = r.id;
    o.textContent = `${r.id} · ${r.etat} · ${r.pages} pages · ${r.poi} POI`;
    select.append(o);
  }
  return runs;
}

async function rejouer(id, facteur) {
  fermerSource();
  etatUI.evenements = [];
  const { evenements } = await (await fetch(`/api/events?run=${encodeURIComponent(id)}`)).json();
  let precedent = null;
  for (const e of evenements) {
    if (precedent && facteur > 0) {
      const delta = Math.max(0, (new Date(e.le) - new Date(precedent)) / facteur);
      if (delta > 0) await new Promise((r) => setTimeout(r, Math.min(delta, 200)));
    }
    precedent = e.le;
    etatUI.evenements.push(e);
    if (etatUI.evenements.length % 12 === 0) rendre();
  }
  rendre(true);
}

function suivre(id) {
  fermerSource();
  etatUI.evenements = [];
  const source = new EventSource(`/events?run=${encodeURIComponent(id)}`);
  etatUI.source = source;
  source.onmessage = (m) => {
    etatUI.evenements.push(JSON.parse(m.data));
    rendre();
  };
  source.onerror = () => {
    // erreur réseau : le navigateur retente seul, avec Last-Event-ID
  };
}

async function ouvrir(id) {
  const facteur = Number($('#vitesse').value);
  etatUI.run = id;
  history.replaceState(null, '', `?run=${encodeURIComponent(id)}`);
  if (facteur > 0) await rejouer(id, facteur);
  else suivre(id);
}

async function demarrerRun() {
  const bouton = $('#nouveau');
  bouton.disabled = true;
  bouton.textContent = 'Démarrage…';
  try {
    const r = await fetch('/run', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ slug: 'cambodge', graine: Date.now() % 100000, volume: 0.34 }),
    });
    const { id, erreur } = await r.json();
    if (erreur) throw new Error(erreur);
    await chargerRuns();
    $('#runs').value = id;
    $('#vitesse').value = '0';
    await ouvrir(id);
  } catch (e) {
    alert(`Le run n'a pas pu démarrer : ${e.message}`);
  } finally {
    bouton.disabled = false;
    bouton.textContent = 'Nouveau run';
  }
}

// ---------------------------------------------------------------- départ

$('#figer').addEventListener('change', (e) => {
  etatUI.fige = e.target.checked;
  if (!etatUI.fige) rendre(true);
});

$('#vitesse').addEventListener('change', () => {
  if (etatUI.run) ouvrir(etatUI.run);
});

$('#runs').addEventListener('change', (e) => ouvrir(e.target.value));
$('#nouveau').addEventListener('click', demarrerRun);
$('#filtre-niveau').addEventListener('change', () => rendre(true));
$('#vider').addEventListener('click', () => {
  etatUI.evenements = etatUI.evenements.filter((e) => e.t !== 'log');
  rendre(true);
});

window.addEventListener('resize', d3.debounce ? () => rendre(true) : () => rendre(true));

(async () => {
  const runs = await chargerRuns();
  const demande = new URLSearchParams(location.search).get('run');
  const id = demande && runs.some((r) => r.id === demande) ? demande : runs[0]?.id;
  if (!id) {
    $('#liste-etapes').innerHTML = '<li class="message">Aucun run. Lance « Nouveau run » pour voir la console en action.</li>';
    return;
  }
  $('#runs').value = id;
  await ouvrir(id);
})();

window.__console = { etatUI, rendre, projeter };
