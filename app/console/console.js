/**
 * console/console.js — vue de la console d'acquisition.
 *
 * Le journal est la vérité ; cette page n'est qu'une projection. Elle sait faire
 * deux choses : suivre un run en direct par SSE, ou rejouer un journal terminé à
 * une vitesse choisie — et l'état affiché est le même dans les deux cas.
 */
import { casRestants, histogramme, projeter, repartitionTiers, rejouerDecisions } from '../js/projection.mjs';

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
  vue: 'campagne',
  local: null,
  fileActive: 'doublon',
  decisions: [],
  seuils: { A: 7.5, B: 4.5 },
};

const VUES = ['campagne', 'apercu', 'pool', 'crawl', 'mentions', 'revue', 'enrich', 'score', 'build', 'certificat'];
const el = (balise, classe, texte) => {
  const n = document.createElement(balise);
  if (classe) n.className = classe;
  if (texte !== undefined) n.textContent = texte;
  return n;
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

/** Ce qui se passe maintenant : étage, avancement, dernier événement. */
function rendreEtatFlux(etat) {
  const zone = $('#flux-etat');
  if (!zone) return;
  zone.replaceChildren();

  const etageActif = (etat.etages ?? []).find((e) => e.etat === 'en cours') ?? null;
  const dernier = etat.derniers?.[0] ?? null;
  const depuis = dernier ? Math.max(0, Math.round((Date.now() - new Date(dernier.le).getTime()) / 1000)) : null;

  const morceau = (texte, fort = false) => {
    const el = document.createElement(fort ? 'strong' : 'span');
    el.textContent = texte;
    zone.append(el, document.createTextNode(' · '));
  };

  if (etat.run?.etat === 'terminé') morceau('terminé', true);
  else if (etageActif) morceau(`${etageActif.id} ${etageActif.faits}/${etageActif.total}`, true);
  else morceau('en attente', true);

  morceau(`${etat.compteurs?.pages ?? 0} pages`);
  if (etat.compteurs?.poi != null) morceau(`${etat.compteurs.poi} POI`);
  if (depuis !== null) morceau(depuis < 90 ? `dernier événement il y a ${depuis} s` : `dernier il y a ${Math.round(depuis / 60)} min`);

  // dernier événement en clair : une URL, une erreur, une décision
  if (dernier?.id) {
    const el = document.createElement('strong');
    el.textContent = dernier.id;
    zone.append(el);
  }
}

/** Le bouton de publication, là où on regarde la fin d'une campagne. */
/**
 * Le tableau de bord est la vue de référence pendant une collecte ; la console reste la vue
 * détaillée. Le lien doit porter le run courant, sinon il ouvre une page vide.
 */
function rendreLienDash() {
  const a = $('#lien-dash');
  if (!a || !etatUI.run) return;
  a.href = `/app/console/dash.html?run=${encodeURIComponent(etatUI.run)}`;
}

function rendreBandeauPublier(etat) {
  const bandeau = $('#bandeau-publier');
  if (!bandeau) return;
  const termine = etat.run?.etat === 'terminé';
  const local = Boolean(window.__POI_ATLAS_LOCAL__);
  bandeau.hidden = !(termine && local);
}

/**
 * L'historique des campagnes du projet : chaque run avec ses chiffres, pour comparer.
 * Sans cela, on ne sait jamais si un réglage (requêtes, pré-filtre, seuils) a amélioré
 * quelque chose — on ne voit que le dernier état.
 */
let historiqueCharge = false;

async function rendreHistorique(etat) {
  const ul = $('#historique');
  if (!ul) return;
  const slug = (etat.run?.id ?? '').replace(/^[0-9]{8}T[0-9]{6}-/, '');
  let runs = [];
  try {
    const r = await fetch('/api/runs', { headers: { accept: 'application/json' } });
    if (!r.ok || !(r.headers.get('content-type') ?? '').includes('json')) return;
    runs = (await r.json()).runs ?? [];
  } catch {
    return; // mode publié : pas d'API, la section reste vide sans erreur
  }

  const duProjet = runs.filter((x) => !slug || x.id.endsWith(`-${slug}`)).slice(0, 8);
  ul.replaceChildren();
  for (const x of duProjet) {
    const li = document.createElement('li');
    li.className = 'historique-item';
    const id = document.createElement('span');
    id.className = 'historique-id';
    id.textContent = x.id;
    const chiffres = document.createElement('span');
    chiffres.className = 'historique-chiffres';
    chiffres.textContent =
      `${x.pages ?? 0} pages · ${x.entites ?? 0} entités · ` +
      `A ${x.tiers?.A ?? 0} / B ${x.tiers?.B ?? 0} / C ${x.tiers?.C ?? 0}`;
    const etatEl = document.createElement('span');
    etatEl.className = 'historique-etat';
    etatEl.textContent = x.etat ?? '';
    li.append(id, chiffres, etatEl);
    ul.append(li);
  }
  if (!duProjet.length) {
    const li = document.createElement('li');
    li.className = 'note';
    li.textContent = 'Aucune campagne enregistrée pour ce projet.';
    ul.append(li);
  }
}

function rendreFlux(etat) {
  const ul = $('#flux');
  ul.replaceChildren();
  rendreEtatFlux(etat);
  for (const d of etat.derniers) {
    const li = document.createElement('li');
    const heureEl = document.createElement('span');
    heureEl.className = 'flux-heure';
    heureEl.textContent = heure(d.le);
    const idEl = document.createElement('span');
    idEl.className = 'flux-id';
    idEl.textContent = d.id;
    li.append(heureEl, idEl);
    if (d.poi) {
      const bonus = document.createElement('span');
      bonus.className = 'flux-poi';
      bonus.textContent = `+${d.poi} POI`;
      li.append(bonus);
    }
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

// ---------------------------------------------------------------- vivier

const SOURCES_NOMS = {
  wikidata: 'Wikidata',
  osm: 'OpenStreetMap',
  wikivoyage: 'Wikivoyage',
  unesco: 'UNESCO',
  crawl: 'Collecte',
  review: 'Revue',
};

function rendrePool(etat) {
  $('#compte-pool').textContent = String(etat.pool.length);

  const statut = $('#filtre-pool-statut').value;
  const source = $('#filtre-pool-source').value;
  const lignes = etat.pool.filter(
    (p) => (!statut || p.statut === statut) && (!source || p.source === source),
  );

  $('#pool-compte').textContent = `${lignes.length} candidat(s) affiché(s) sur ${etat.pool.length}`;

  const corps = $('#corps-pool');
  corps.replaceChildren();
  for (const p of lignes.slice(0, 400)) {
    const tr = el('tr');
    tr.dataset.statut = p.statut;
    tr.append(
      el('td', null, p.nom),
      el('td', null, SOURCES_NOMS[p.source] ?? p.source),
      el('td', 't-statut', p.statut),
      el('td', null, p.raison ?? '—'),
      el('td', 't-statut', Array.isArray(p.coord) ? `${p.coord[1].toFixed(4)}, ${p.coord[0].toFixed(4)}` : '—'),
    );
    corps.append(tr);
  }
  if (!lignes.length) {
    const tr = el('tr');
    const td = el('td', 'message', 'Aucun candidat ne correspond au filtre.');
    td.colSpan = 5;
    tr.append(td);
    corps.append(tr);
  }

  const dl = $('#pool-raisons');
  dl.replaceChildren();
  const raisons = Object.entries(etat.poolResume.raisons).sort((a, b) => b[1] - a[1]);
  const lignesResume = [
    ['admis', etat.poolResume.admis],
    ['exclus', etat.poolResume.exclus],
    ...raisons,
  ];
  for (const [k, v] of lignesResume) {
    dl.append(el('dt', null, k), el('dd', null, fmt(v)));
  }
}

// ---------------------------------------------------------------- collecte

function rendreCrawl(etat) {
  $('#compte-crawl').textContent = String(etat.crawl.pages);

  const domaines = Object.entries(etat.crawl.domaines).slice(0, 12);
  const max = Math.max(1, ...domaines.map(([, d]) => d.ok + d.erreur + d.cap));

  const zone = $('#colonnes-crawl');
  zone.replaceChildren();

  if (!domaines.length) {
    zone.append(el('p', 'message', 'Aucune page collectée pour le moment.'));
  } else {
    const colonne = el('div', 'colonne');
    colonne.append(el('h3', null, 'Domaines'));
    for (const [nom, d] of domaines) {
      const ligne = el('div', 'barre-domaine');
      ligne.append(el('span', 'd-nom', nom));
      ligne.append(el('span', 'd-chiffres', `${d.ok}${d.erreur ? ` · ${d.erreur} err` : ''}${d.cap ? ` · ${d.cap} cap` : ''}`));
      const barre = el('span', 'd-barre');
      for (const [classe, n] of [
        ['d-ok', d.ok],
        ['d-err', d.erreur],
        ['d-cap', d.cap],
      ]) {
        if (!n) continue;
        const part = el('span', classe);
        part.style.width = `${(n / max) * 100}%`;
        barre.append(part);
      }
      ligne.append(barre);
      colonne.append(ligne);
    }
    zone.append(colonne);

    const statut = el('div', 'colonne');
    statut.append(el('h3', null, 'Statut'));
    const ok = domaines.reduce((n, [, d]) => n + d.ok, 0);
    const err = domaines.reduce((n, [, d]) => n + d.erreur, 0);
    const cap = domaines.reduce((n, [, d]) => n + d.cap, 0);
    const liste = el('ul', 'flux-liste');
    for (const [k, v] of [
      ['pages collectées', etat.crawl.pages],
      ['succès', ok],
      ['erreurs', err],
      ['domaines plafonnés', cap],
      ['file d’attente', etat.crawl.file],
    ]) {
      liste.append(el('li', null, `${k} : ${fmt(v)}`));
    }
    statut.append(liste);
    zone.append(statut);
  }

  const dl = $('#crawl-resume');
  dl.replaceChildren();
  for (const [k, v] of [
    ['domaines', Object.keys(etat.crawl.domaines).length],
    ['file d’attente', etat.crawl.file],
    ['cap atteint', etat.crawl.capAtteint],
    ['mentions trouvées', etat.mentionsResume.spans],
  ]) {
    dl.append(el('dt', null, k), el('dd', null, fmt(v)));
  }
}

// ---------------------------------------------------------------- mentions

function rendreMentions(etat) {
  $('#compte-mentions').textContent = String(etat.mentionsResume.spans);
  $('#compte-revue').textContent = String(
    casRestants(etat.revue.cas, etatUI.decisions).length,
  );

  const filtre = $('#filtre-mentions').value;
  const pages = etat.mentions.filter((m) => {
    if (filtre === 'ambigu') return m.entites.some((e) => e.ambigu);
    if (filtre === 'vide') return m.entites.length === 0;
    return true;
  });

  $('#mentions-compte').textContent =
    `${pages.length} page(s) · ${fmt(etat.mentionsResume.spans)} mentions · ${fmt(etat.mentionsResume.ambigus)} ambiguë(s)`;

  const zone = $('#liste-mentions');
  zone.replaceChildren();

  if (!pages.length) {
    zone.append(el('p', 'message', 'Aucune page avec mention pour le moment.'));
    return;
  }

  for (const page of pages.slice(0, 60)) {
    const carte = el('article', 'mention');
    carte.append(el('p', 'mention-url', page.url));

    const texte = el('p', 'mention-texte');
    if (!page.entites.length || !page.texte) {
      texte.append(el('span', 'mention-vide', page.texte || 'page sans entité connue'));
    } else {
      // on découpe le texte selon les bornes des entités : aucun innerHTML, donc
      // aucune injection possible depuis une page collectée
      let curseur = 0;
      const triees = [...page.entites].sort((a, b) => a.debut - b.debut);
      for (const e of triees) {
        const debut = Math.max(curseur, Math.min(e.debut, page.texte.length));
        const fin = Math.max(debut, Math.min(e.fin, page.texte.length));
        if (debut > curseur) texte.append(document.createTextNode(page.texte.slice(curseur, debut)));
        const marque = el('mark', null, page.texte.slice(debut, fin) || e.nom);
        marque.dataset.ambigu = String(Boolean(e.ambigu));
        marque.title = e.qid ? `${e.nom} (${e.qid})` : e.nom;
        texte.append(marque);
        curseur = fin;
      }
      if (curseur < page.texte.length) texte.append(document.createTextNode(page.texte.slice(curseur)));
    }
    carte.append(texte);
    zone.append(carte);
  }
}

// ---------------------------------------------------------------- revue

const TYPES_FILES = [
  ['doublon', 'Doublons'],
  ['hors_pool', 'Hors-pool'],
  ['manquant', 'Manquants'],
];

async function chargerDecisions() {
  if (!etatUI.run) return;
  try {
    const r = await fetch(`/api/decisions?run=${encodeURIComponent(etatUI.run)}`);
    if (!r.ok) return;
    const d = await r.json();
    etatUI.decisions = d.lignes ?? [];
  } catch {
    /* hors ligne : on garde ce qu'on a */
  }
}

function casDeLaFile(etat) {
  // la projection empile dans l'ordre d'émission : la file se vide par le plus ancien
  return etat.revue.cas.filter((c) => c.type === etatUI.fileActive);
}

function rendreRevue(etat) {
  const cas = casDeLaFile(etat);
  const pris = rejouerDecisions(etatUI.decisions);
  const restants = casRestants(cas, etatUI.decisions);
  const arbitres = cas.length - restants.length;

  $('#compte-revue').textContent = String(restants.length);

  const files = $('#files-revue');
  files.replaceChildren();
  for (const [type, libelle] of TYPES_FILES) {
    const n = etat.revue.cas.filter((c) => c.type === type).length;
    const b = el('button', null, `${libelle} ${n}`);
    b.type = 'button';
    b.setAttribute('aria-pressed', String(type === etatUI.fileActive));
    b.addEventListener('click', () => {
      etatUI.fileActive = type;
      rendre(true);
    });
    files.append(b);
  }

  $('#revue-compte').textContent = `${arbitres} arbitré(s) sur ${cas.length} · ${restants.length} restant(s) dans cette file`;

  const zone = $('#carte-revue');
  zone.replaceChildren();

  if (!restants.length) {
    const p = el('p', 'message', cas.length ? 'File vide : tout est arbitré.' : 'Aucun cas dans cette file.');
    zone.append(p);
    return;
  }

  const c = restants[0];
  const duel = el('div', 'duel');
  // identifiant du cas : permet aux tests (et au debug) de savoir quel cas est à l'écran
  // sans dépendre de son libellé
  duel.dataset.cas = c.id;
  for (const cote of [c.a, c.b].filter(Boolean)) {
    const boite = el('div', 'duel-cote');
    boite.append(el('h3', null, cote.nom));
    const dl = el('dl');
    for (const [k, v] of [
      ['identifiant', cote.id],
      ['source', SOURCES_NOMS[cote.source] ?? cote.source],
      ['mentions', cote.mentions ?? '—'],
      ['domaines', cote.domaines ?? '—'],
      ['image', cote.image ? 'oui' : 'non'],
      ['résumé', cote.resume ? 'oui' : 'non'],
    ]) {
      dl.append(el('dt', null, k), el('dd', null, String(v)));
    }
    boite.append(dl);
    duel.append(boite);
  }
  zone.append(duel);

  const mesure = el('p', 'duel-mesure');
  if (c.similarite !== null) {
    mesure.append(
      document.createTextNode('similarité '),
      el('strong', null, c.similarite.toFixed(2).replace('.', ',')),
      document.createTextNode(` · seuil ${String(c.seuil).replace('.', ',')}`),
    );
  }
  if (c.distance_m !== null) {
    mesure.append(document.createTextNode(` · écart ${fmt(c.distance_m)} m`));
  }
  if (c.type === 'hors_pool') {
    mesure.append(document.createTextNode('candidat hors vivier structuré · décision attendue : intégrer ou rejeter'));
  }
  zone.append(mesure);

  const actions = el('div', 'revue-actions');
  for (const [action, libelle] of [
    ['fusionner', 'Fusionner'],
    ['garder', 'Garder distincts'],
    ['partiel', 'Fusion partielle'],
    ['rejeter', 'Rejeter'],
    ['annuler', 'Annuler la dernière'],
  ]) {
    const b = el('button', null, libelle);
    b.type = 'button';
    b.dataset.action = action;
    b.addEventListener('click', () => decider(action));
    actions.append(b);
  }
  zone.append(actions);
  void pris;
}

async function decider(action) {
  const etat = etatUI.dernierEtat;
  if (!etat || !etatUI.run) return;
  const restants = casRestants(casDeLaFile(etat), etatUI.decisions);

  if (action === 'annuler') {
    // on annule la dernière décision de cette file, sans effacer le journal
    const derniere = [...etatUI.decisions]
      .reverse()
      .find((d) => casDeLaFile(etat).some((c) => c.id === d.cas));
    if (!derniere) return;
    await envoyerDecision(derniere.cas, 'annuler');
    return;
  }

  const cible = restants[0];
  if (!cible) return;
  await envoyerDecision(cible.id, action);
}

async function envoyerDecision(cas, action) {
  const r = await fetch('/decision', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ run: etatUI.run, cas, action }),
  });
  if (!r.ok) return;
  const { ecrit, decision } = await r.json();
  if (ecrit) etatUI.decisions.push(decision);
  rendre(true);
}

// ---------------------------------------------------------------- enrichissement

function rendreEnrich(etat) {
  const dl = $('#enrich-resume');
  dl.replaceChildren();
  const r = etat.enrichResume;
  const pct = (n) => (r.total ? `${Math.round((n / r.total) * 100)} %` : '—');
  for (const [k, v] of [
    ['lieux enrichis', r.total],
    ['coordonnées', `${r.coord} (${pct(r.coord)})`],
    ['image', `${r.image} (${pct(r.image)})`],
    ['résumé', `${r.resume} (${pct(r.resume)})`],
    ['horaires', `${r.horaires} (${pct(r.horaires)})`],
  ]) {
    dl.append(el('dt', null, k), el('dd', null, fmt(v).replace(/^\s+|\s+$/g, '')));
  }

  const grille = $('#grille-enrich');
  grille.replaceChildren();
  for (const item of etat.enrich.slice(0, 200)) {
    const ligne = el('div', 'pastilles-ligne');
    ligne.append(el('span', 'p-nom', item.id));
    const marques = el('span');
    for (const [cle, symbole] of [
      ['coord', 'c'],
      ['image', 'i'],
      ['resume', 'r'],
      ['horaires', 'h'],
    ]) {
      const pastille = el('span', item[cle] ? 'pastille-ok' : 'pastille-ko', item[cle] ? '●' : '○');
      pastille.title = `${cle} : ${item[cle] ? 'renseigné' : 'manquant'}`;
      marques.append(pastille, document.createTextNode(` ${symbole} `));
    }
    ligne.append(marques);
    grille.append(ligne);
  }
  if (!etat.enrich.length) grille.append(el('p', 'message', 'Aucun enrichissement encore.'));
}

// ---------------------------------------------------------------- score

function rendreScore(etat) {
  const seuils = etatUI.seuils;
  $('#seuil-a').value = String(seuils.A);
  $('#seuil-b').value = String(seuils.B);
  $('#seuil-a-valeur').textContent = seuils.A.toFixed(1).replace('.', ',');
  $('#seuil-b-valeur').textContent = seuils.B.toFixed(1).replace('.', ',');

  const tranches = histogramme(etat.scores, 0.5);
  const svg = d3.select('#graphe-score');
  svg.selectAll('*').remove();
  const largeur = svg.node().clientWidth || 800;
  const hauteur = 140;

  if (tranches.length) {
    const x = d3.scaleBand().domain(tranches.map((t) => t.de)).range([0, largeur]).padding(0.15);
    const y = d3.scaleLinear().domain([0, d3.max(tranches, (t) => t.n) || 1]).range([hauteur - 24, 4]);
    svg
      .selectAll('rect')
      .data(tranches)
      .join('rect')
      .attr('x', (t) => x(t.de))
      .attr('y', (t) => y(t.n))
      .attr('width', x.bandwidth())
      .attr('height', (t) => hauteur - 24 - y(t.n))
      .attr('fill', (t) => (t.de + 0.5 >= seuils.A ? 'var(--tier-a)' : t.de + 0.5 >= seuils.B ? 'var(--tier-b)' : 'var(--tier-c)'));
    svg
      .selectAll('text')
      .data(tranches)
      .join('text')
      .attr('x', (t) => x(t.de) + x.bandwidth() / 2)
      .attr('y', hauteur - 8)
      .attr('text-anchor', 'middle')
      .text((t) => t.de.toFixed(1).replace('.', ','));
  }

  const rep = repartitionTiers(etat.scores, seuils);
  const dl = $('#score-repartition');
  dl.replaceChildren();
  for (const [k, v] of Object.entries(rep)) dl.append(el('dt', null, `tier ${k}`), el('dd', null, fmt(v)));
}

// ---------------------------------------------------------------- build

function rendreBuild(etat) {
  const { contrôles, bloquants, avertissements } = etat.build;
  const verdict = $('#build-verdict');
  if (!contrôles.length) {
    verdict.textContent = 'Aucun contrôle exécuté.';
    verdict.dataset.etat = 'attente';
  } else if (bloquants) {
    verdict.textContent = `${bloquants} contrôle(s) bloquant(s) : build impossible`;
    verdict.dataset.etat = 'erreur';
  } else if (avertissements) {
    verdict.textContent = `${avertissements} avertissement(s), aucun bloquant : build possible`;
    verdict.dataset.etat = 'alerte';
  } else {
    verdict.textContent = 'Tous les contrôles passent.';
    verdict.dataset.etat = 'ok';
  }

  const liste = $('#liste-controles');
  liste.replaceChildren();
  for (const c of contrôles) {
    const li = el('li');
    li.dataset.ok = String(c.ok);
    li.dataset.bloquant = String(c.bloquant);
    li.append(
      el('span', 'c-marque', c.ok ? '✓' : c.bloquant ? '✗' : '⚠'),
      el('span', null, c.message),
      el('span', 'c-tag', c.bloquant ? 'bloquant' : 'avertissement'),
    );
    liste.append(li);
  }
}

// ---------------------------------------------------------------- campagne

/** Le serveur local répond-il ? Sinon on est sur le site publié, en lecture seule. */
async function detecterMode() {
  try {
    const r = await fetch('/api/health', { cache: 'no-store', signal: AbortSignal.timeout(1500) });
    if (!r.ok) throw new Error('pas de serveur local');
    etatUI.local = await r.json();
  } catch {
    etatUI.local = null;
  }
  const message = $('#mode-message');
  if (!etatUI.local) {
    message.hidden = false;
    message.textContent =
      'Site publié : la console est en lecture seule. Pour lancer une campagne, ouvre l’application locale (raccourci poi-atlas).';
    for (const el of document.querySelectorAll('#form-campagne select, #form-campagne input, #lancer, #reprendre')) {
      el.disabled = true;
    }
    return;
  }
  message.hidden = true;

  // on n'active une option que si le service est réellement disponible
  const serp = etatUI.local.recherche ?? { disponible: false, url: null };
  const caseSerp = $('#s-serp');
  caseSerp.disabled = !serp.disponible;
  caseSerp.checked = Boolean(serp.disponible);
  $('#note-serp').textContent = serp.disponible ? 'SearXNG prêt' : 'SearXNG absent (deploy/searxng)';

  const ia = etatUI.local.modele ?? { disponible: false, nom: null };
  const caseIa = $('#s-ia');
  caseIa.disabled = !ia.disponible;
  $('#note-ia').textContent = ia.disponible ? `${ia.nom} prêt` : 'modèle local absent';

  if (etatUI.local.destinations?.length) {
    const select = $('#c-slug');
    select.replaceChildren();
    for (const d of etatUI.local.destinations) {
      const o = document.createElement('option');
      o.value = d.slug;
      o.textContent = d.nom;
      select.append(o);
    }
  }
}

function decrireCampagne(etat) {
  const pages = Number($('#c-pages').value) || 0;
  const delai = Number($('#c-delai').value) || 0;
  const profondeur = Number($('#c-profondeur').value) || 1;
  // estimation volontairement grossière : elle sert à éviter les valeurs absurdes
  const minutes = Math.round((pages * Math.max(120, delai + 400)) / 60000);
  $('#campagne-estimation').textContent =
    `≈ ${pages} pages · profondeur ${profondeur} · ${delai} ms par hôte · ordre de grandeur : ${minutes} min de collecte, hors vivier.`;
}

async function lancer() {
  const bouton = $('#lancer');
  bouton.disabled = true;
  bouton.textContent = 'Démarrage…';
  try {
    const r = await fetch('/campagne', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        slug: $('#c-slug').value,
        pages: Number($('#c-pages').value),
        profondeur: Number($('#c-profondeur').value),
        parDomaine: Number($('#c-par-domaine').value),
        delaiParHote: Number($('#c-delai').value),
        sources: [
          ...($('#s-wikidata').checked ? ['wikidata'] : []),
          ...($('#s-overpass').checked ? ['overpass'] : []),
          ...($('#s-serp').checked && !$('#s-serp').disabled ? ['serp'] : []),
        ],
        ia: $('#s-ia').checked && !$('#s-ia').disabled,
      }),
    });
    const doc = await r.json();
    if (!r.ok) throw new Error(doc.erreur ?? `HTTP ${r.status}`);

    await chargerRuns();
    $('#runs').value = doc.id;
    $('#vitesse').value = '0';
    await ouvrir(doc.id);
    montrerVue('apercu');
  } catch (e) {
    const message = $('#mode-message');
    message.hidden = false;
    message.textContent = `La campagne n’a pas pu démarrer : ${e.message}`;
  } finally {
    bouton.disabled = false;
    bouton.textContent = 'Lancer la campagne';
  }
}

function rendreCampagne(etat) {
  const dl = $('#campagne-etat');
  dl.replaceChildren();
  const lignes = [
    ['run', etat.run.id ?? '—'],
    ['état', etat.run.etat],
    ['pages', fmt(etat.compteurs.pages)],
    ['vivier', fmt(etat.pool.length)],
    ['entités citées', fmt(etat.mentionsResume.spans)],
    ['tiers', `A ${etat.tiers.A} · B ${etat.tiers.B} · C ${etat.tiers.C}`],
  ];
  for (const [k, v] of lignes) dl.append(el('dt', null, k), el('dd', null, String(v)));
}

// ---------------------------------------------------------------- complétude

let certificatCharge = null;

async function chargerCertificat() {
  if (certificatCharge) return certificatCharge;
  try {
    const r = await fetch('../../data/certificat.json', { cache: 'no-store' });
    certificatCharge = r.ok ? await r.json() : null;
  } catch {
    certificatCharge = null;
  }
  return certificatCharge;
}

async function rendreCertificat() {
  const cert = await chargerCertificat();
  const verdict = $('#certificat-verdict');
  const liste = $('#certificat-lignes');
  const angles = $('#angles');
  liste.replaceChildren();
  angles.replaceChildren();

  if (!cert) {
    verdict.textContent = 'Aucun certificat publié : lance une production, puis relance le build.';
    verdict.dataset.etat = 'attente';
    return;
  }

  const bloquantes = cert.lignes.filter((l) => l.bloquant);
  const vertesB = bloquantes.filter((l) => l.ok).length;
  const vertesT = cert.lignes.filter((l) => l.ok).length;
  verdict.textContent = cert.complet
    ? `Complet — ${vertesB}/${bloquantes.length} conditions bloquantes vertes (${vertesT}/${cert.lignes.length} lignes au total).`
    : `Incomplet — ${vertesB}/${bloquantes.length} conditions bloquantes vertes. Ce qui manque est nommé ci-dessous.`;
  verdict.dataset.etat = cert.complet ? 'ok' : 'alerte';

  for (const l of cert.lignes) {
    const li = el('li', 'certificat-ligne');
    li.dataset.ok = String(l.ok);
    li.append(el('span', 'c-marque', l.ok ? '✓' : '✗'), el('span', 'c-nom', l.libelle), el('span', 'c-valeur', l.valeur));
    if (l.detail?.length) {
      const d = el('p', 'c-detail', l.detail.join(' · '));
      li.append(d);
    }
    liste.append(li);
  }

  for (const a of cert.angles_morts ?? []) {
    const li = el('li', null, `${a.libelle} : ${a.valeur ?? '—'}`);
    if (a.exemple?.length) li.append(el('span', 'note', ` (${a.exemple.join(', ')})`));
    angles.append(li);
  }
}

// ---------------------------------------------------------------- onglets

/** Écrit run et vue dans l'URL, sans jamais en perdre un. */
function majUrl() {
  const p = new URLSearchParams();
  if (etatUI.run) p.set('run', etatUI.run);
  p.set('vue', etatUI.vue);
  history.replaceState(null, '', `?${p.toString()}`);
}

function montrerVue(vue) {
  etatUI.vue = vue;
  for (const v of VUES) {
    const onglet = $(`#tab-${v}`);
    const panneau = $(`#vue-${v}`);
    const actif = v === vue;
    onglet.setAttribute('aria-selected', String(actif));
    onglet.tabIndex = actif ? 0 : -1;
    panneau.hidden = !actif;
  }
  majUrl();
  rendre(true);
}

function brancherOnglets() {
  const onglets = [...document.querySelectorAll('[role="tab"]')];
  for (const onglet of onglets) {
    onglet.addEventListener('click', () => montrerVue(onglet.id.replace('tab-', '')));
    onglet.addEventListener('keydown', (e) => {
      const i = onglets.indexOf(onglet);
      let cible = null;
      if (e.key === 'ArrowRight') cible = onglets[(i + 1) % onglets.length];
      if (e.key === 'ArrowLeft') cible = onglets[(i - 1 + onglets.length) % onglets.length];
      if (e.key === 'Home') cible = onglets[0];
      if (e.key === 'End') cible = onglets.at(-1);
      if (!cible) return;
      e.preventDefault();
      cible.focus();
      montrerVue(cible.id.replace('tab-', ''));
    });
  }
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
  // un run terminé est complet par définition ; sinon on borne, car un étage peut émettre
  // plus d'items que son total déclaré
  const pct =
    etat.run.etat === 'terminé' ? 100 : attendu ? Math.min(100, Math.round((fait / attendu) * 100)) : 0;
  $('#progres-remplie').style.width = `${pct}%`;
  $('#progres').setAttribute('aria-valuenow', String(pct));
  $('#progres-texte').textContent = `${fmt(Math.min(fait, attendu))} / ${fmt(attendu)} · ${pct} %`;

  if (etatUI.vue === 'certificat') {
    rendreCertificat();
  } else if (etatUI.vue === 'campagne') {
    rendreCampagne(etat);
  } else if (etatUI.vue === 'apercu') {
    rendreEtapes(etat);
    rendreCompteurs(etat);
    rendreSante(etat);
    rendreFlux(etat);
  rendreBandeauPublier(etat);
  rendreLienDash();
  if (!historiqueCharge) {
    historiqueCharge = true;
    rendreHistorique(etat);
  }
    rendreJournal(etat);
    grapheDebit(etat);
    grapheSaturation(etat);
    grapheTiers(etat);
  } else if (etatUI.vue === 'pool') {
    rendrePool(etat);
  } else if (etatUI.vue === 'crawl') {
    rendreCrawl(etat);
  } else if (etatUI.vue === 'mentions') {
    rendreMentions(etat);
  } else if (etatUI.vue === 'revue') {
    rendreRevue(etat);
  } else if (etatUI.vue === 'enrich') {
    rendreEnrich(etat);
  } else if (etatUI.vue === 'score') {
    rendreScore(etat);
  } else if (etatUI.vue === 'build') {
    rendreBuild(etat);
  }

  // les compteurs d'onglets sont utiles quelle que soit la vue
  $('#compte-pool').textContent = String(etat.pool.length);
  $('#compte-crawl').textContent = String(etat.crawl.pages);
  $('#compte-mentions').textContent = String(etat.mentionsResume.spans);
  $('#compte-revue').textContent = String(
    casRestants(etat.revue.cas, etatUI.decisions).length,
  );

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
  // sur le site publié, /api/runs n'existe pas : le serveur statique renvoie du HTML,
  // et `r.json()` lève « Unexpected non-whitespace character after JSON »
  const r = await fetch('/api/runs');
  if (!r.ok || !(r.headers.get('content-type') ?? '').includes('json')) return [];
  const tous = (await r.json()).runs ?? [];
  const runs = [...new Map(tous.map((x) => [x.id, x])).values()];
  const select = $('#runs');
  select.replaceChildren();
  for (const r of runs) {
    const o = document.createElement('option');
    o.value = r.id;
    const age = r.dernier
      ? Math.max(0, Math.round((Date.now() - new Date(r.dernier).getTime()) / 1000))
      : null;
    o.textContent =
      `${r.id} · ${r.etat} · ${r.pages} pages · ${r.poi} POI` +
      (r.etat === 'en cours' && age !== null
        ? ` · ${r.etage ?? ''} · dernier il y a ${age < 90 ? `${age} s` : `${Math.round(age / 60)} min`}`
        : '');
    select.append(o);
  }
  return runs;
}

async function rejouer(id, facteur) {
  fermerSource();
  etatUI.evenements = [];
  // Un journal de 13 000 événements rejoué à 200 ms l'événement prenait 24 secondes.
  // On borne le rejeu aux derniers événements : au-delà, c'est le direct qui compte.
  const reponse = await fetch(`/api/events?run=${encodeURIComponent(id)}&limite=1500`);
  if (!reponse.ok || !(reponse.headers.get('content-type') ?? '').includes('json')) return;
  const { evenements } = await reponse.json();
  let precedent = null;
  let vus = 0;
  for (const e of evenements) {
    if (precedent && facteur > 0) {
      const delta = Math.max(0, (new Date(e.le) - new Date(precedent)) / facteur);
      if (delta > 0) await new Promise((r) => setTimeout(r, Math.min(delta, 120)));
    }
    precedent = e.le;
    etatUI.evenements.push(e);
    // rendu groupé : tous les 40 événements, pas tous les 12 — 13 000 rendus figeaient l'onglet
    if (++vus % 40 === 0) rendre();
  }
  rendre(true);
}

async function suivre(id) {
  fermerSource();
  etatUI.evenements = [];

  // Le direct ne rejoue pas 13 000 événements, mais le journal a besoin d'un historique :
  // on charge les 1 500 derniers une fois, puis on se branche sur le flux.
  try {
    const r = await fetch(`/api/events?run=${encodeURIComponent(id)}&limite=1500`);
    if (r.ok && (r.headers.get('content-type') ?? '').includes('json')) {
      const { evenements } = await r.json();
      etatUI.evenements.push(...evenements);
      rendre(true);
    }
  } catch {
    /* pas d'historique : le flux seul suffit */
  }

  // ?depuis=fin : un run vivant n'a pas besoin de rejouer 13 000 événements
  const source = new EventSource(`/events?run=${encodeURIComponent(id)}&depuis=fin`);
  etatUI.source = source;
  source.onmessage = (m) => {
    etatUI.evenements.push(JSON.parse(m.data));
    // Un rendu par message faisait geler la console sur un journal de 3 Mo. On accumule et
    // on rend au plus 4 fois par seconde : l'écran reste vivant sans saturer le navigateur.
    if (!etatUI.renduPrevu) {
      etatUI.renduPrevu = true;
      setTimeout(() => {
        etatUI.renduPrevu = false;
        rendre();
      }, 250);
    }
  };
  source.onerror = () => {
    // erreur réseau : le navigateur retente seul, avec Last-Event-ID
  };
}

async function ouvrir(id) {
  const facteur = Number($('#vitesse').value);
  etatUI.run = id;
  majUrl();
  await chargerDecisions();

  // un run en cours se suit en direct : le rejouer n'aurait aucun sens
  const runs = await chargerRuns().catch(() => []);
  const courant = runs.find((x) => x.id === id);
  if (courant?.etat === 'en cours' || facteur === 0) await suivre(id);
  else await rejouer(id, facteur);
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
for (const sel of ['#filtre-pool-statut', '#filtre-pool-source', '#filtre-mentions']) {
  $(sel).addEventListener('change', () => rendre(true));
}
brancherOnglets();

$('#publier-apercu')?.addEventListener('click', () => $('#publier')?.click());

$('#publier').addEventListener('click', async () => {
  const bouton = $('#publier');
  if (!etatUI.local) {
    $('#publier-note').textContent = 'publication disponible uniquement en mode pilotage';
    return;
  }
  if (!etatUI.run) return;
  bouton.disabled = true;
  bouton.textContent = 'Publication…';

  // Sans animation, on ne sait pas si le clic a été pris en compte : la production prend
  // des minutes (images AVIF, build, certificat). On affiche les trois étapes et on les
  // coche au fil des événements du journal.
  const etapes = ['produire', 'build', 'certificat'];
  const zone = $('#publication-etapes');
  if (zone) {
    zone.hidden = false;
    zone.replaceChildren();
    for (const e of etapes) {
      const li = document.createElement('li');
      li.dataset.etape = e;
      li.textContent = `${e} · en attente`;
      zone.append(li);
    }
  }

  const suivrePublication = setInterval(() => {
    if (!zone) return;
    for (const ligne of etatUI.evenements) {
      const msg = String(ligne.msg ?? '');
      for (const e of etapes) {
        const li = zone.querySelector(`[data-etape="${e}"]`);
        if (!li) continue;
        if (msg.startsWith(`${e} — démarrage`)) {
          li.textContent = `${e} · en cours…`;
          li.className = 'en-cours';
          li.setAttribute('aria-busy', 'true');
        } else if (msg.startsWith(`${e} — terminé`)) {
          const ok = !/code [1-9]/.test(msg);
          li.textContent = `${e} · ${ok ? 'terminé' : 'échec'}`;
          li.className = ok ? 'fait' : 'echec';
          li.removeAttribute('aria-busy');
        }
      }
    }
  }, 500);

  try {
    const r = await fetch('/publier', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ run: etatUI.run }),
    });
    const doc = await r.json();
    if (!r.ok) throw new Error(doc.erreur ?? `HTTP ${r.status}`);
    $('#publier-note').textContent =
      'publication lancée : production, build puis certificat — les étapes se cochent ci-dessous';
  } catch (e) {
    $('#publier-note').textContent = `échec : ${e.message}`;
    clearInterval(suivrePublication);
    if (zone) zone.hidden = true;
  } finally {
    bouton.disabled = false;
    bouton.textContent = 'Publier tout';
  }

  // la barre disparaît une fois la publication terminée
  const fin = setInterval(() => {
    if (etatUI.evenements.some((x) => x.t === 'publication.done')) {
      clearInterval(fin);
      clearInterval(suivrePublication);
      $('#publier-note').textContent = 'publication terminée — recharge la page des cartes';
      setTimeout(() => { if (zone) zone.hidden = true; }, 4000);
    }
  }, 1000);
});

$('#form-campagne').addEventListener('submit', (e) => {
  e.preventDefault();
  if (!etatUI.local) return;
  lancer();
});
for (const sel of ['#c-pages', '#c-profondeur', '#c-par-domaine', '#c-delai']) {
  $(sel).addEventListener('input', decrireCampagne);
  $(sel).addEventListener('change', decrireCampagne);
}
decrireCampagne();
detecterMode();

// raccourcis de la revue : actifs seulement sur cette vue, jamais dans un champ de saisie
const RACCOURCIS = { f: 'fusionner', k: 'garder', s: 'partiel', r: 'rejeter', u: 'annuler' };
document.addEventListener('keydown', (e) => {
  if (etatUI.vue !== 'revue') return;
  const cible = e.target;
  if (cible instanceof HTMLInputElement || cible instanceof HTMLSelectElement || cible instanceof HTMLTextAreaElement) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const action = RACCOURCIS[e.key.toLowerCase()];
  if (!action) return;
  e.preventDefault();
  decider(action);
});

for (const [id, cle] of [['#seuil-a', 'A'], ['#seuil-b', 'B']]) {
  $(id).addEventListener('input', (e) => {
    etatUI.seuils[cle] = Number(e.target.value);
    // A ne peut pas descendre sous B, sinon la répartition n'a plus de sens
    if (etatUI.seuils.A < etatUI.seuils.B) {
      if (cle === 'A') etatUI.seuils.B = etatUI.seuils.A;
      else etatUI.seuils.A = etatUI.seuils.B;
    }
    rendre(true);
  });
}
$('#vider').addEventListener('click', () => {
  etatUI.evenements = etatUI.evenements.filter((e) => e.t !== 'log');
  rendre(true);
});

window.addEventListener('resize', d3.debounce ? () => rendre(true) : () => rendre(true));

(async () => {
  const runs = await chargerRuns();
  const params = new URLSearchParams(location.search);
  const vue = params.get('vue');
  const demande = params.get('run');
  // on arrive avec un run → on le regarde ; on arrive à froid → on propose d'en lancer un
  if (VUES.includes(vue)) montrerVue(vue);
  else montrerVue(demande ? 'apercu' : 'campagne');
  const id = demande && runs.some((r) => r.id === demande) ? demande : runs[0]?.id;
  if (!id) {
    $('#liste-etapes').innerHTML = '<li class="message">Aucun run. Lance « Nouveau run » pour voir la console en action.</li>';
    return;
  }
  $('#runs').value = id;
  await ouvrir(id);
})();

window.__console = { etatUI, rendre, projeter, montrerVue, detecterMode };
