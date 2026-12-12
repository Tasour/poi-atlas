/**
 * app/js/dash/index.mjs — tableau de bord de campagne.
 *
 * Règles tenues ici, et vérifiées par les tests :
 *  - le client ne parcourt jamais le journal : il lit `/api/series` (agrégé, invariant-vérifié) ;
 *  - une seule boucle de rendu (rAF), et seulement si les données ont changé ;
 *  - aucune couleur littérale : tout vient des tokens (donc le thème suit sans retouche) ;
 *  - les graphes ont un tableau miroir `sr-only` et une ligne d'état en aria-live throttlée.
 */

const $ = (sel) => document.querySelector(sel);
const etat = { doc: null, evenements: [], figé: false, selection: null, dernierRendu: 0 };
const POLL = 1500;

const nombre = (n) => (n === null || n === undefined ? '—' : new Intl.NumberFormat('fr-FR').format(Math.round(n)));
const minutes = (m) => (m === null || m === undefined ? '—' : m < 1 ? '< 1 min' : `${Math.round(m)} min`);

function token(nom, secours) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(nom).trim();
  return v || secours;
}

// ------------------------------------------------------------------ données

async function chargerSeries() {
  const run = new URLSearchParams(location.search).get('run');
  if (!run) return null;
  const r = await fetch(`/api/series?run=${encodeURIComponent(run)}`, { headers: { accept: 'application/json' } });
  // sur le site publié, `/api/*` n'existe pas : ce n'est pas une panne, c'est le mode lecture
  if (r.status === 404 || !(r.headers.get('content-type') ?? '').includes('json')) {
    return { erreur: 'publié' };
  }
  if (!r.ok) return { erreur: 'api' };
  return r.json();
}

async function chargerEvenements(run) {
  const r = await fetch(`/api/events?run=${encodeURIComponent(run)}`, { headers: { accept: 'application/json' } });
  if (!r.ok || !(r.headers.get('content-type') ?? '').includes('json')) return [];
  const { evenements } = await r.json();
  return evenements ?? [];
}

// ------------------------------------------------------------------ textes

function rendreEtat() {
  const doc = etat.doc;
  const el = $('#etat');
  const texte = $('#etat-texte');
  if (!doc) {
    el.dataset.etat = 'erreur';
    texte.textContent = 'aucune campagne sélectionnée — choisis-en une dans Cartes → Campagnes';
    return;
  }
  const dernier = doc.fin ? new Date(doc.fin) : null;
  const age = dernier ? Math.round((Date.now() - dernier.getTime()) / 1000) : null;
  const s = doc.saturation ?? {};
  const pente = s.pente === null || s.pente === undefined ? '—' : s.pente.toFixed(3);
  const r2 = s.r2 === null || s.r2 === undefined ? '—' : s.r2.toFixed(2);
  const etatRun = s.converge ? 'converge' : 'en cours';
  el.dataset.etat = etatRun === 'converge' ? 'partiel' : 'ok';
  texte.textContent =
    `${nombre(doc.total_pages)} pages · ${nombre(doc.tentatives)} tentées · ` +
    `pente ${pente} (R² ${r2})${age !== null ? ` · dernier événement il y a ${age} s` : ''}`;
}

function rendreEtages() {
  const ol = $('#etages');
  ol.replaceChildren();
  for (const e of etat.doc?.etages ?? []) {
    const li = document.createElement('li');
    li.dataset.etat = e.fin ? 'fini' : e.debut ? 'en cours' : 'attente';
    li.textContent = `${e.id} ${e.fait}/${e.total || '?'}`;
    li.title = e.eta_min ? `reste ≈ ${minutes(e.eta_min)}` : '';
    ol.append(li);
  }
}

function rendreCompteurs() {
  const dl = $('#compteurs');
  dl.replaceChildren();
  const doc = etat.doc;
  const statuts = doc?.series?.statuts ?? {};
  const somme = (k) => statuts[k]?.at(-1) ?? 0;
  const valeurs = [
    ['pages', doc?.total_pages ?? 0],
    ['tentées', doc?.tentatives ?? 0],
    ['utiles', doc?.series?.corpus?.indices?.at(-1) ?? 0],
    ['POI', doc?.series?.mentions?.poi_uniques?.at(-1) ?? 0],
    ['429', somme('429')],
    ['domaines', doc?.domaines?.length ?? 0],
  ];
  for (const [cle, v] of valeurs) {
    const div = document.createElement('div');
    const dt = document.createElement('dt');
    dt.textContent = cle;
    const dd = document.createElement('dd');
    dd.textContent = nombre(v);
    div.append(dt, dd);
    dl.append(div);
  }
}

/**
 * Les itinéraires du pays de la campagne. Le dashboard ne dessine pas le tracé (c'est la
 * carte), il dit ce qui existe : combien de plans, le meilleur, et le lien pour les voir.
 */
async function rendreItineraires() {
  const liste = document.getElementById('iti-plans');
  const note = document.getElementById('iti-note');
  const valeur = document.getElementById('v-iti');
  if (!liste) return;
  // le slug se lit dans l'identifiant du run : `20261212T001122-laos` → `laos`
  const runId = etat.runId ?? new URLSearchParams(location.search).get('run') ?? '';
  const slug = etat.slug ?? runId.replace(/^[0-9]{8}T[0-9]{6}-/, '');
  if (!slug) return;
  if (!liste.dataset.charge || liste.dataset.slug !== slug) {
    liste.dataset.slug = slug;
    liste.dataset.charge = '1';
    let plans = [];
    try {
      // on vérifie d'abord que la destination est publiée : demander `plans.json` d'un slug
      // inconnu produisait un 404 dans la console à chaque ouverture (mesuré sur un run de test)
      const rd = await fetch('../../data/destinations.json', { cache: 'no-cache' });
      const publiee = rd.ok
        ? ((await rd.json()).destinations ?? []).some((d) => d.slug === slug)
        : false;
      if (publiee) {
        const r = await fetch(`../../data/${slug}/plans.json`, { cache: 'no-cache' });
        if (r.ok) plans = (await r.json()).plans ?? [];
      }
    } catch {
      plans = [];
    }
    liste.replaceChildren();
    if (!plans.length) {
      valeur.textContent = 'aucun plan';
      note.textContent = 'Valhalla éteint ou itinéraire non calculé : la campagne reste valide.';
      return;
    }
    const titre = plans.find((p) => (p.couverture ?? 0) >= 99.9) ?? plans[0];
    valeur.textContent = `${plans.length} plans · meilleur ${titre.jours} j`;
    note.replaceChildren();
    const a = document.createElement('a');
    a.href = `../carte.html?d=${encodeURIComponent(slug)}&vue=itineraire`;
    a.textContent = 'Voir le tracé sur la carte';
    note.append(a);
    for (const p of plans.slice(0, 4)) {
      const li = document.createElement('li');
      li.textContent = `${p.profil} · ${p.jours} j · ${Math.round(p.couverture ?? 0)} % · ${p.usd ?? '—'} $`;
      liste.append(li);
    }
  }
}

/**
 * Chaque diagnostic ouvre ce qu'il faut corriger. Sans cela, « 86 % des pages perdues »
 * reste une phrase : on sait qu'il y a un problème et pas où regarder.
 */
function actionsDiagnostic(d) {
  const ouvrirJournal = (motif) => () => {
    const champ = document.getElementById('j-filtre');
    if (champ) champ.value = motif;
    document.getElementById('btn-journal')?.click();
    // le filtre est appliqué après ouverture : on laisse la frame se peindre
    setTimeout(() => chargerJournal(), 60);
  };

  switch (d.code) {
    case 'pertes_subies':
      return ouvrirJournal('robots');
    case 'taux_429':
      return ouvrirJournal('429');
    case 'plafonds_satures':
      // relever le plafond se fait en relançant une campagne : le panneau explique où
      return () => document.getElementById('btn-lancer')?.click();
    case 'convergence':
    case 'non_convergence':
      return () => {
        const zone = document.getElementById('dash-principal');
        zone?.scrollTo({ top: 0, behavior: 'smooth' });
        // la courbe de saturation n'est pas focusable par nature : on la rend atteignable
        // pour que l'action amène réellement le lecteur (clavier ou lecteur d'écran) dessus
        const sat = document.getElementById('g-sat');
        if (sat) {
          sat.setAttribute('tabindex', '-1');
          sat.focus();
        }
      };
    case 'source_incomplete':
    case 'score_non_significatif':
      return () => document.getElementById('btn-publier')?.click();
    default:
      return null;
  }
}

function rendreDiagnostics() {
  const ul = $('#diagnostics');
  ul.replaceChildren();
  const diags = etat.doc?.diagnostics ?? [];
  if (!diags.length) {
    const li = document.createElement('li');
    li.dataset.gravite = 'info';
    li.textContent = 'rien à signaler pour l’instant';
    ul.append(li);
    return;
  }
  for (const d of diags) {
    const li = document.createElement('li');
    li.dataset.gravite = d.gravite;
    // le message reste du texte : un diagnostic qui se lit en une phrase
    li.append(document.createTextNode(d.message));

    // l'action n'est pas une phrase décorative : chaque code sait quoi ouvrir
    const suite = actionsDiagnostic(d);
    if (suite) {
      const bouton = document.createElement('button');
      bouton.type = 'button';
      bouton.className = 'action';
      bouton.textContent = `→ ${d.action}`;
      bouton.addEventListener('click', suite);
      li.append(bouton);
    } else {
      const action = document.createElement('span');
      action.className = 'action';
      action.textContent = `→ ${d.action}`;
      li.append(action);
    }
    ul.append(li);
  }
}

// ------------------------------------------------------------------ graphes

function vide(svg, message) {
  const d3 = globalThis.d3;
  const sel = d3.select(svg);
  sel.selectAll('*').remove();
  sel
    .append('text')
    .attr('x', '50%')
    .attr('y', '50%')
    .attr('text-anchor', 'middle')
    .attr('fill', token('--encre-doux', ''))
    .attr('font-size', 11)
    .text(message);
}

function dessinerSaturation() {
  const doc = etat.doc;
  const svg = $('#g-sat');
  if (!doc?.series) return vide(svg, 'aucune série');
  const d3 = globalThis.d3;
  const pages = doc.series.corpus.pages;
  const poi = doc.series.mentions.poi_uniques;
  if (!pages.length || pages.at(-1) === 0) return vide(svg, 'la courbe apparaît à la première page collectée');

  const L = 720;
  const H = 260;
  const m = { haut: 14, droite: 44, bas: 28, gauche: 40 };
  const x = d3.scaleLinear().domain([0, Math.max(1, pages.at(-1))]).range([m.gauche, L - m.droite]);
  const y = d3.scaleLinear().domain([0, Math.max(1, d3.max(poi) * 1.15)]).range([H - m.bas, m.haut]);
  const svgSel = d3.select(svg).attr('viewBox', `0 0 ${L} ${H}`);
  svgSel.selectAll('*').remove();

  const axe = token('--bord', '');
  svgSel
    .append('g')
    .attr('transform', `translate(0,${H - m.bas})`)
    .call(d3.axisBottom(x).ticks(5).tickFormat(d3.format('d')))
    .call((g) => g.selectAll('text').attr('fill', token('--encre-doux', '')).attr('font-size', 10))
    .call((g) => g.selectAll('line,path').attr('stroke', axe));
  svgSel
    .append('g')
    .attr('transform', `translate(${m.gauche},0)`)
    .call(d3.axisLeft(y).ticks(4))
    .call((g) => g.selectAll('text').attr('fill', token('--encre-doux', '')).attr('font-size', 10))
    .call((g) => g.selectAll('line,path').attr('stroke', axe));

  const aire = d3
    .area()
    .x((_, i) => x(pages[i]))
    .y0(H - m.bas)
    .y1((v) => y(v));
  const accent = token('--accent', '');
  svgSel
    .append('path')
    .attr('d', aire(poi))
    .attr('fill', accent)
    .attr('opacity', 0.16);
  svgSel
    .append('path')
    .attr('d', d3.line().x((_, i) => x(pages[i])).y((v) => y(v))(poi))
    .attr('fill', 'none')
    .attr('stroke', accent)
    .attr('stroke-width', 2);

  const dernier = poi.length - 1;
  svgSel.append('circle').attr('cx', x(pages[dernier])).attr('cy', y(poi[dernier])).attr('r', 4).attr('fill', accent);

  const s = doc.saturation ?? {};
  const texte = `pente ${s.pente === null || s.pente === undefined ? '—' : s.pente.toFixed(3)} · R² ${s.r2 === null || s.r2 === undefined ? '—' : s.r2.toFixed(2)} · seuil ${s.seuil}`;
  svgSel
    .append('text')
    .attr('x', m.gauche)
    .attr('y', m.haut + 2)
    .attr('fill', token('--encre-doux', ''))
    .attr('font-size', 10)
    .text(texte);

  $('#v-sat').textContent = `${nombre(poi.at(-1))} POI · ${nombre(pages.at(-1))} pages`;

  const tab = $('#tab-sat');
  tab.replaceChildren();
  const entete = document.createElement('tr');
  for (const t of ['pages', 'POI']) {
    const th = document.createElement('th');
    th.textContent = t;
    entete.append(th);
  }
  tab.append(entete);
  for (let i = 0; i < pages.length; i++) {
    const tr = document.createElement('tr');
    const a = document.createElement('td');
    a.textContent = String(pages[i]);
    const b = document.createElement('td');
    b.textContent = String(poi[i]);
    tr.append(a, b);
    tab.append(tr);
  }
}

function dessinerEntonnoir() {
  const doc = etat.doc;
  const svg = $('#g-funnel');
  if (!doc?.series) return vide(svg, 'aucune donnée');
  const d3 = globalThis.d3;
  const n = (k) => doc.series.statuts[k]?.at(-1) ?? 0;
  const paliers = [
    { nom: 'tentées', v: doc.tentatives ?? 0, couleur: token('--encre-doux', '') },
    { nom: 'collectées', v: doc.total_pages ?? 0, couleur: token('--accent', '') },
    { nom: 'citées', v: doc.series.corpus.indices?.at(-1) ?? 0, couleur: token('--succes', '') },
    { nom: 'POI uniques', v: doc.series.mentions.poi_uniques?.at(-1) ?? 0, couleur: token('--tier-b', '') },
  ];
  const L = 420;
  const H = 200;
  svg.setAttribute('viewBox', `0 0 ${L} ${H}`);
  d3.select(svg).selectAll('*').remove();
  const max = Math.max(1, ...paliers.map((p) => p.v));
  const largeurMax = L - 150;
  paliers.forEach((p, i) => {
    const y = 22 + i * 42;
    d3.select(svg)
      .append('rect')
      .attr('x', 140)
      .attr('y', y)
      .attr('width', Math.max(2, (p.v / max) * largeurMax))
      .attr('height', 24)
      .attr('rx', 3)
      .attr('fill', p.couleur)
      .attr('opacity', 0.85);
    d3.select(svg).append('text').attr('x', 0).attr('y', y + 16).attr('font-size', 10).attr('fill', token('--encre-doux', '')).text(p.nom);
    d3.select(svg).append('text').attr('x', 146 + Math.max(2, (p.v / max) * largeurMax)).attr('y', y + 16).attr('font-size', 10).attr('fill', token('--encre', '')).text(nombre(p.v));
  });
  const perdues = n('robots') + n('404') + n('429') + n('plafond') + n('doublon');
  $('#v-funnel').textContent = `${nombre(perdues)} non collectées`;
  const conservation = (doc.tentatives ?? 0) === (doc.total_pages ?? 0) + perdues;
  $('#desc-funnel').textContent = conservation
    ? 'La somme des causes égale le total tenté : le compte est juste.'
    : `Incohérence : ${nombre(doc.tentatives)} tentées ≠ ${nombre((doc.total_pages ?? 0) + perdues)} comptées.`;
}

function dessinerBudget() {
  const doc = etat.doc;
  const svg = $('#g-budget');
  if (!doc?.series) return vide(svg, 'aucune donnée');
  const d3 = globalThis.d3;
  const n = (k) => doc.series.statuts[k]?.at(-1) ?? 0;
  const causes = [
    { nom: 'collectées', v: doc.total_pages ?? 0, couleur: token('--succes', '') },
    { nom: 'robots', v: n('robots'), couleur: token('--encre-doux', '') },
    { nom: '404', v: n('404'), couleur: token('--alerte', '') },
    { nom: '429', v: n('429'), couleur: token('--tier-a', '') },
    { nom: 'plafond', v: n('plafond'), couleur: token('--accent', '') },
    { nom: 'doublon', v: n('doublon'), couleur: token('--tier-c', '') },
  ].filter((c) => c.v > 0);
  const L = 420;
  const H = 200;
  svg.setAttribute('viewBox', `0 0 ${L} ${H}`);
  d3.select(svg).selectAll('*').remove();
  const total = Math.max(1, causes.reduce((a, c) => a + c.v, 0));
  let x = 0;
  causes.forEach((c, i) => {
    const w = (c.v / total) * (L - 20);
    d3.select(svg).append('rect').attr('x', 10 + x).attr('y', 40).attr('width', Math.max(1, w)).attr('height', 60).attr('fill', c.couleur).attr('opacity', 0.85);
    d3.select(svg).append('text').attr('x', 10 + x).attr('y', 120).attr('font-size', 9).attr('fill', token('--encre-doux', '')).text(c.nom);
    d3.select(svg).append('text').attr('x', 10 + x).attr('y', 134).attr('font-size', 10).attr('fill', token('--encre', '')).text(nombre(c.v));
    x += w;
    if (i === causes.length - 1) {
      d3.select(svg).append('line').attr('x1', 10 + x).attr('x2', 10 + x).attr('y1', 34).attr('y2', 104).attr('stroke', token('--encre', '')).attr('stroke-dasharray', '3 3');
    }
  });
}

function dessinerDomaines() {
  const doc = etat.doc;
  const svg = $('#g-domaines');
  const d = (doc?.domaines ?? []).slice(0, 10);
  if (!d.length) return vide(svg, 'aucun domaine visité');
  const d3 = globalThis.d3;
  const L = 420;
  const H = 240;
  svg.setAttribute('viewBox', `0 0 ${L} ${H}`);
  d3.select(svg).selectAll('*').remove();
  const max = Math.max(...d.map((x) => x.pages));
  d.forEach((x, i) => {
    const y = 12 + i * 22;
    d3.select(svg)
      .append('rect')
      .attr('x', 130)
      .attr('y', y)
      .attr('width', Math.max(2, (x.pages / max) * (L - 200)))
      .attr('height', 14)
      .attr('fill', x.plafond ? token('--alerte', '') : token('--accent', ''))
      .attr('opacity', 0.85);
    d3.select(svg)
      .append('text')
      .attr('x', 0)
      .attr('y', y + 11)
      .attr('font-size', 9)
      .attr('fill', token('--encre-doux', ''))
      .text(x.nom.length > 20 ? `${x.nom.slice(0, 19)}…` : x.nom);
    d3.select(svg)
      .append('text')
      .attr('x', L - 62)
      .attr('y', y + 11)
      .attr('font-size', 9)
      .attr('fill', token('--encre', ''))
      .text(`${x.pages} p${x.plafond ? ' ⛔' : ''}`);
  });
  const nbDomaines = doc.domaines.length;
  const auPlafond = doc.domaines.filter((x) => x.plafond).length;
  $('#v-domaines').textContent =
    `${nbDomaines} domaine${nbDomaines > 1 ? 's' : ''} · ${auPlafond} au plafond`;
}

/**
 * G3 — Sankey à deux colonnes : statut de réponse → issue (utile / sans indice / écartée).
 * Deux colonnes suffisent : au-delà, les rubans deviennent illisibles sous 420 px de large.
 */
function dessinerSankey() {
  const doc = etat.doc;
  const svg = $('#g-sankey');
  if (!doc?.series) return vide(svg, 'aucune donnée');
  const d3 = globalThis.d3;
  const n = (k) => doc.series.statuts[k]?.at(-1) ?? 0;
  const utiles = doc.series.corpus.indices?.at(-1) ?? 0;
  const ok = n('ok');
  const sources = [
    { nom: 'ok', v: ok, couleur: token('--accent', '') },
    { nom: 'robots', v: n('robots'), couleur: token('--encre-doux', '') },
    { nom: '404', v: n('404'), couleur: token('--alerte', '') },
    { nom: '429', v: n('429'), couleur: token('--tier-a', '') },
    { nom: 'plafond', v: n('plafond'), couleur: token('--tier-c', '') },
    { nom: 'doublon', v: n('doublon'), couleur: token('--tier-b', '') },
  ].filter((s) => s.v > 0);

  // conservation : ce qui est « utile » sort de ok, le reste de ok est « sans indice »
  const issues = [
    { nom: 'cite un lieu', v: Math.min(utiles, ok), couleur: token('--succes', '') },
    { nom: 'sans indice', v: Math.max(0, ok - utiles), couleur: token('--surface', '') },
    { nom: 'non collectée', v: Math.max(0, (doc.tentatives ?? 0) - ok), couleur: token('--bord', '') },
  ].filter((s) => s.v > 0);

  const L = 420;
  const H = 200;
  svg.setAttribute('viewBox', `0 0 ${L} ${H}`);
  d3.select(svg).selectAll('*').remove();

  const total = Math.max(1, doc.tentatives ?? 0);
  const hauteurUtile = H - 40;
  const poser = (liste, x) => {
    let y = 20;
    return liste.map((s) => {
      const h = Math.max(3, (s.v / total) * hauteurUtile);
      const bloc = { ...s, x, y, h };
      y += h + 5;
      return bloc;
    });
  };
  const gSources = poser(sources, 8);
  const gIssues = poser(issues, L - 120);

  // rubans : chaque source reliée proportionnellement aux issues
  let resteUtile = issues.find((i) => i.nom === 'cite un lieu')?.v ?? 0;
  gSources.forEach((s) => {
    let ySrc = s.y;
    const parts = [];
    if (s.nom === 'ok') {
      if (resteUtile > 0) parts.push({ v: resteUtile, cible: 'cite un lieu' });
      const sans = Math.max(0, s.v - resteUtile);
      if (sans > 0) parts.push({ v: sans, cible: 'sans indice' });
      resteUtile = 0;
    } else parts.push({ v: s.v, cible: 'non collectée' });

    for (const p of parts) {
      const cible = gIssues.find((i) => i.nom === p.cible);
      if (!cible) continue;
      const hSrc = (p.v / total) * hauteurUtile;
      const hDst = (p.v / total) * hauteurUtile;
      const yDst = cible.y + (cible._pris ?? 0);
      const x1 = s.x + 96;
      const y1 = ySrc + hSrc / 2;
      const x2 = cible.x;
      const y2 = yDst + hDst / 2;
      const mx = (x1 + x2) / 2;
      // courbe en S : d3 v7 a retiré `linkHorizontal`, et cette formule n'emprunte plus rien
      const chemin = `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`;
      d3.select(svg)
        .append('path')
        .attr('d', chemin)
        .attr('fill', s.couleur || token('--encre-doux', ''))
        .attr('opacity', 0.28);
      ySrc += hSrc;
      cible._pris = (cible._pris ?? 0) + hDst;
    }
  });

  const bloc = (b, libelle, cote) => {
    d3.select(svg)
      .append('rect')
      .attr('x', b.x)
      .attr('y', b.y)
      .attr('width', 96)
      .attr('height', b.h)
      .attr('rx', 2)
      .attr('fill', b.couleur || token('--encre-doux', ''))
      .attr('opacity', 0.9);
    d3.select(svg)
      .append('text')
      .attr('x', cote === 'gauche' ? b.x + 100 : b.x - 4)
      .attr('y', b.y + b.h / 2 + 3)
      .attr('text-anchor', cote === 'gauche' ? 'start' : 'end')
      .attr('font-size', 9)
      .attr('fill', token('--encre', ''))
      .text(`${libelle} ${nombre(b.v)}`);
  };
  gSources.forEach((b) => bloc(b, b.nom, 'gauche'));
  gIssues.forEach((b) => bloc(b, b.nom, 'droite'));
  $('#v-sankey').textContent = `${nombre(utiles)} page(s) citant un lieu sur ${nombre(ok)} collectées`;
}

function dessinerLatence() {
  const doc = etat.doc;
  const svg = $('#g-latence');
  const valeurs = doc?.series?.latence?.corpus ?? [];
  if (!valeurs.length) return vide(svg, 'aucune latence mesurée');
  const d3 = globalThis.d3;
  const L = 420;
  const H = 160;
  svg.setAttribute('viewBox', `0 0 ${L} ${H}`);
  d3.select(svg).selectAll('*').remove();
  const x = d3.scaleLog().domain([Math.max(1, d3.min(valeurs)), Math.max(10, d3.max(valeurs))]).range([40, L - 12]);
  const echantillon = valeurs.slice(-400);
  echantillon.forEach((v, i) => {
    // décalage déterministe : même page, même place, deux captures identiques
    const j = ((i * 2654435761) % 2001) / 2001 - 0.5;
    d3.select(svg)
      .append('circle')
      .attr('cx', x(Math.max(1, v)))
      .attr('cy', H / 2 + j * 90)
      .attr('r', 1.6)
      .attr('fill', token('--accent', ''))
      .attr('opacity', 0.5);
  });
  const p95 = valeurs.slice().sort((a, b) => a - b)[Math.floor(valeurs.length * 0.95)] ?? null;
  if (p95) {
    d3.select(svg).append('line').attr('x1', x(p95)).attr('x2', x(p95)).attr('y1', 10).attr('y2', H - 10).attr('stroke', token('--alerte-texte', '')).attr('stroke-dasharray', '3 3');
    d3.select(svg).append('text').attr('x', Math.max(4, x(p95) - 58)).attr('y', 12).attr('font-size', 9).attr('fill', token('--alerte-texte', '')).text(`p95 ${Math.round(p95)} ms`);
  }
  $('#v-lat').textContent = `${valeurs.length} mesures · médiane ${Math.round(valeurs.slice().sort((a, b) => a - b)[Math.floor(valeurs.length / 2)])} ms`;
}

// ------------------------------------------------------------------ flux

function rendreFlux() {
  const ol = $('#flux');
  ol.replaceChildren();
  const recent = etat.evenements.slice(-40).reverse();
  for (const e of recent.slice(0, 24)) {
    const li = document.createElement('li');
    li.dataset.type = e.t === 'item.error' ? 'erreur' : e.t === 'mentions.item' ? 'poi' : 'info';
    const heure = document.createElement('span');
    heure.className = 'heure';
    heure.textContent = String(e.le ?? '').slice(11, 19);
    const txt = document.createElement('span');
    txt.textContent =
      e.t === 'item.error'
        ? `✗ ${e.id} (${e.statut || 'réseau'})`
        : e.t === 'mentions.item'
          ? `+ ${e.entites?.length ?? 0} entité(s) · ${e.url}`
          : e.t === 'crawl.item'
            ? `${e.statut} · ${e.domaine} · ${e.ms} ms`
            : `${e.t} ${e.etage ?? ''} ${e.msg ?? ''}`;
    li.append(heure, txt);
    ol.append(li);
  }
  $('#flux-compte').textContent = `${etat.evenements.length} événements`;
}

// ------------------------------------------------------------------ boucle

function rendreTout() {
  if (!etat.doc) return;
  // un graphe défaillant ne doit pas vider les autres ni le flux : on isole chaque rendu
  const etapes = [
    ['état', rendreEtat],
    ['étages', rendreEtages],
    ['compteurs', rendreCompteurs],
    ['diagnostics', rendreDiagnostics],
    ['itineraires', rendreItineraires],
    ['saturation', dessinerSaturation],
    ['entonnoir', dessinerEntonnoir],
    ['budget', dessinerBudget],
    ['domaines', dessinerDomaines],
    ['sankey', dessinerSankey],
    ['latences', dessinerLatence],
    ['flux', rendreFlux],
  ];
  for (const [nom, f] of etapes) {
    try {
      f();
    } catch (e) {
      if (!etat.panneauxEnEchec?.has(nom)) {
        (etat.panneauxEnEchec ??= new Set()).add(nom);
        console.error(`graphe « ${nom} » en échec :`, e.message);
      }
    }
  }
}

async function rafraichir() {
  const run = new URLSearchParams(location.search).get('run');
  if (!run) {
    // Sans run, la page doit dire quoi faire : un écran muet ressemble à une panne.
    $('#etat').dataset.etat = 'erreur';
    $('#etat-texte').textContent =
      'aucune campagne sélectionnée — ouvre-en une depuis Cartes → Campagnes';
    return;
  }
  try {
    const [doc, ev] = await Promise.all([chargerSeries(), chargerEvenements(run)]);
    if (doc?.erreur === 'publié') {
      $('#etat').dataset.etat = 'erreur';
      $('#etat-texte').textContent =
        'mode publié : le suivi en direct nécessite le poste de pilotage local (npm run app)';
      return;
    }
    if (doc) etat.doc = doc;
    etat.evenements = ev;
    const empreinte = JSON.stringify(doc?.series?.t?.length ?? 0) + (ev.at(-1)?.le ?? '');
    if (empreinte !== etat.dernierRendu) {
      etat.dernierRendu = empreinte;
      if (!etat.figé) rendreTout();
    }
  } catch {
    /* réseau coupé : on garde le dernier état affiché, sans écraser les graphes */
  }
}

/**
 * Sélecteur de campagne : sans lui, on n'atteint un run qu'en tapant son identifiant, et
 * comparer deux collectes demande de jongler avec l'historique du navigateur.
 */
async function remplirChoixRun() {
  const select = $('#choix-run');
  if (!select) return;
  const courant = new URLSearchParams(location.search).get('run') ?? '';
  try {
    const r = await fetch('/api/historique', { headers: { accept: 'application/json' } });
    if (!r.ok || !(r.headers.get('content-type') ?? '').includes('json')) {
      select.hidden = true;
      return;
    }
    const { runs } = await r.json();
    select.replaceChildren();
    if (!runs.length) {
      select.hidden = true;
      return;
    }
    for (const run of runs) {
      const option = document.createElement('option');
      option.value = run.id;
      const tiers = run.tiers ? ` · A${run.tiers.A}/B${run.tiers.B}` : '';
      option.textContent = `${run.slug} · ${run.pages} p${tiers}${run.arret ? ` · ${run.arret}` : ''}`;
      if (run.id === courant) option.selected = true;
      select.append(option);
    }
    select.addEventListener('change', () => {
      location.search = `?run=${encodeURIComponent(select.value)}`;
    });
  } catch {
    select.hidden = true;
  }
}

$('#btn-pause')?.addEventListener('click', (e) => {
  etat.figé = !etat.figé;
  e.currentTarget.setAttribute('aria-pressed', String(etat.figé));
  e.currentTarget.textContent = etat.figé ? 'Reprendre' : 'Figer';
});

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) rafraichir();
});

// le thème peut changer : les graphes lisent des tokens, donc on redessine
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => rendreTout());

/**
 * Trois panneaux : lancer, publier, journal.
 * Les deux premiers n'existent qu'en local — sur le site publié il n'y a pas de serveur
 * pour lancer une collecte, et un bouton inerte serait un mensonge.
 */
const local = globalThis.__POI_ATLAS_LOCAL__ === true;

function fermerAuClicExterieur(dialogue) {
  dialogue?.addEventListener('click', (e) => {
    if (e.target === dialogue) dialogue.close();
  });
  dialogue?.querySelector('[data-fermer]')?.addEventListener('click', () => dialogue.close());
}

const panneauLancer = document.getElementById('p-lancer');
const panneauPublier = document.getElementById('p-publier');
const panneauJournal = document.getElementById('p-journal');
for (const d of [panneauLancer, panneauPublier, panneauJournal]) fermerAuClicExterieur(d);

$('#btn-lancer').hidden = !local;
$('#btn-publier').hidden = !local;
$('#btn-lancer')?.addEventListener('click', () => {
  document.getElementById('l-note').textContent = '';
  panneauLancer.showModal();
});
$('#btn-publier')?.addEventListener('click', () => {
  document.getElementById('pub-note').textContent = '';
  panneauPublier.showModal();
});
$('#btn-journal')?.addEventListener('click', async () => {
  panneauJournal.showModal();
  await chargerJournal();
});

async function chargerJournal() {
  const zone = document.getElementById('j-lignes');
  if (!zone) return;
  const filtre = (document.getElementById('j-filtre').value ?? '').toLowerCase();
  try {
    const id = etat.runId ?? new URLSearchParams(location.search).get('run');
    if (!id) {
      zone.textContent = 'Aucune campagne sélectionnée.';
      return;
    }
    const r = await fetch(`/api/events?run=${encodeURIComponent(id)}`);
    if (!r.ok || !r.headers.get('content-type')?.includes('json')) {
      zone.textContent = 'Journal disponible seulement en mode local.';
      return;
    }
    const { evenements } = await r.json();
    const lignes = evenements
      .slice(-400)
      .map((e) => {
        const heure = (e.le ?? '').slice(11, 19);
        const etage = e.etage ? `${e.etage} ` : '';
        const detail = e.id ?? e.message ?? e.resume ?? e.statut ?? '';
        return `${heure} ${e.t} ${etage}${typeof detail === 'object' ? JSON.stringify(detail) : detail}`;
      })
      .filter((l) => !filtre || l.toLowerCase().includes(filtre));
    zone.textContent = lignes.length ? lignes.join('\n') : 'Aucune ligne ne correspond.';
    zone.scrollTop = zone.scrollHeight;
  } catch {
    zone.textContent = 'Journal injoignable.';
  }
}

document.getElementById('j-filtre')?.addEventListener('input', () => chargerJournal());

document.getElementById('form-lancer')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const note = document.getElementById('l-note');
  const corps = {
    slug: document.getElementById('l-slug').value,
    pages: Number(document.getElementById('l-pages').value) || 400,
    profondeur: Number(document.getElementById('l-profondeur').value) || 2,
    delaiParHote: Number(document.getElementById('l-delai').value) || 200,
    sources: ['wikidata', 'overpass', 'wikivoyage', 'serp'],
  };
  note.textContent = 'Lancement…';
  try {
    const r = await fetch('/campagne', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(corps),
    });
    const d = await r.json();
    if (!r.ok) {
      note.textContent = d.erreur ?? 'Lancement refusé.';
      return;
    }
    panneauLancer.close();
    location.href = `dash.html?run=${encodeURIComponent(d.id)}`;
  } catch {
    note.textContent = 'Serveur local injoignable.';
  }
});

document.getElementById('lancer-publication')?.addEventListener('click', async () => {
  const note = document.getElementById('pub-note');
  const run = etat.runId ?? new URLSearchParams(location.search).get('run');
  if (!run) {
    note.textContent = 'Aucune campagne sélectionnée.';
    return;
  }
  note.textContent = 'Publication en cours…';
  const etapes = ['et-produire', 'et-build', 'et-certificat'];
  for (const id of etapes) document.getElementById(id).dataset.etat = 'attente';
  try {
    const r = await fetch('/publier', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ run }),
    });
    const d = await r.json();
    if (!r.ok) {
      note.textContent = d.erreur ?? 'Publication refusée.';
      return;
    }
    for (const id of etapes) document.getElementById(id).dataset.etat = 'fait';
    note.textContent = d.resume ?? 'Publié.';
  } catch {
    note.textContent = 'Serveur local injoignable.';
  }
});

const run = new URLSearchParams(location.search).get('run');
$('#btn-pause').hidden = !run;
await remplirChoixRun();
await rafraichir();
setInterval(() => {
  if (!document.hidden && !etat.figé) rafraichir();
}, POLL);
