import { monterNav } from './nav.mjs';

monterNav({ page: 'voyage' });

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const slug = params.get('v') || 'kl-bkk-kh';
const DOSSIER = `../data/voyages/${encodeURIComponent(slug)}`;
// le fond embarqué porte le code ISO de chaque pays
const ISO = { cambodge: 'KH', thailande: 'TH', malaisie: 'MY', vietnam: 'VN', laos: 'LA' };
const CARTE = 'carte';

const elJours = $('jours');
const elResume = $('resume');
const elCert = $('certificat');
const elAngles = $('angles');
const detail = $('detail');

const lire = async (f) => {
  const r = await fetch(`../data/voyages/${encodeURIComponent(slug)}/${f}`, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`${f} : HTTP ${r.status}`);
  return r.json();
};

const stat = (libelle, valeur) => {
  const d = document.createElement('div');
  const dt = document.createElement('dt');
  dt.textContent = libelle;
  const dd = document.createElement('dd');
  dd.textContent = valeur;
  d.append(dt, dd);
  return d;
};

const rendre = (plan, cert) => {
  $('titre').textContent = `${plan.depart.nom} → ${plan.arrivee.nom}`;
  $('sous-titre').textContent =
    `${plan.jours.length} jours · ${plan.joursTotal} j de fenêtre · ` +
    `${plan.troncons.length} tronçon(s) · ${plan.pays.join(', ')}`;

  elResume.replaceChildren(
    stat('A couverts', `${plan.couverture.a_couverts}/${plan.couverture.a_total}`),
    stat('étapes', plan.couverture.etapes),
    stat('visites', `${plan.allocation.visites} j`),
    stat('transit', `${plan.allocation.transitJours} j`),
    stat('distance', `${plan.jours.reduce((s, j) => s + (j.km || 0), 0)} km`),
    stat('sacrifiés', plan.couverture.a_sacrifies.length),
  );

  elJours.replaceChildren(
    ...plan.jours.map((j) => {
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'jour';
      b.dataset.type = j.type;
      const date = document.createElement('span');
      date.className = 'date';
      date.textContent = j.libelle;
      const titre = document.createElement('span');
      titre.className = 'titre';
      titre.textContent = j.titre;
      const meta = document.createElement('span');
      meta.className = 'meta';
      meta.textContent = [j.mode, j.km ? `${j.km} km` : null, j.h ? `${j.h} h` : null]
        .filter(Boolean).join(' · ');
      b.append(date, titre, meta);
      b.addEventListener('click', () => ouvrir(j));
      li.append(b);
      return li;
    }),
  );

  elCert.replaceChildren(
    ...cert.lignes.map((l) => {
      const li = document.createElement('li');
      const m = document.createElement('span');
      m.className = `marque ${l.ok ? 'ok' : 'ko'}`;
      m.textContent = l.ok ? '✓' : '✗';
      m.setAttribute('aria-hidden', 'true');
      const t = document.createElement('span');
      t.textContent = `${l.nom} : ${l.valeur}${l.ok ? '' : ' (à corriger)'}`;
      li.append(m, t);
      return li;
    }),
  );
  elAngles.replaceChildren(
    ...cert.angles_morts.map((a) => {
      const li = document.createElement('li');
      li.textContent = a;
      return li;
    }),
  );

  for (const [id, cle] of [['f-transit', 'transit'], ['f-visites', 'visites'], ['f-repos', 'repos']]) {
    $(id).addEventListener('change', (e) => {
      for (const b of elJours.querySelectorAll('.jour')) {
        if (b.dataset.type === cle) b.parentElement.hidden = !e.target.checked;
      }
    });
  }
};

const ouvrir = (j) => {
  $('detail-titre').textContent = `${j.libelle} — ${j.titre}`;
  const corps = $('detail-corps');
  if (!j.etapes?.length) {
    corps.textContent = j.type === 'repos' ? 'Journée de repos.' : 'Journée de trajet.';
  } else {
    const ol = document.createElement('ol');
    for (const e of j.etapes) {
      const li = document.createElement('li');
      li.textContent = `${e.nom} · ${e.tier}${e.km ? ` · ${e.km} km` : ''}`;
      if (e.pourquoi) {
        const p = document.createElement('div');
        p.className = 'pourquoi';
        p.textContent = e.pourquoi;
        li.append(p);
      }
      ol.append(li);
    }
    corps.replaceChildren(ol);
  }
  detail.showModal();
};

try {
  const [plan, cert] = await Promise.all([lire('plan.json'), lire('certificat.json')]);
  rendre(plan, cert);
  window.__voyage = { slug, plan, cert };
  try { await dessinerCarte(plan); } catch (e) { $('legende').textContent = `carte indisponible : ${e.message}`; }
} catch (e) {
  $('sous-titre').textContent = `Aucun voyage « ${slug} » : ${e.message}`;
}


// ---- carte -----------------------------------------------------------------
async function dessinerCarte(plan) {
  const mapLibre = await import('../vendor/maplibre/maplibre-gl.mjs');
  const { Map: CarteMap, Marker, LngLatBounds } = mapLibre;
  const jeton = (nom) => getComputedStyle(document.documentElement).getPropertyValue(nom).trim();

  const monde = await fetch(new URL('basemap/monde.geojson', location.href)).then((r) => r.json());
  const pays = plan.pays.map((p) => ISO[p]).filter(Boolean);
  const poly = { type: 'FeatureCollection', features: monde.features.filter((f) => pays.includes(f.properties.nom)) };
  const itin = await fetch(`${DOSSIER}/trace.geojson`, { cache: 'no-cache' }).then((r) => r.json()).catch(() => ({ features: [] }));
  const lieux = await fetch(`${DOSSIER}/points.geojson`, { cache: 'no-cache' }).then((r) => r.json()).catch(() => ({ features: [] }));

  const carte = new CarteMap({
    container: CARTE,
    style: {
      version: 8,
      sources: { pays: { type: 'geojson', data: poly } },
      layers: [
        { id: 'fond', type: 'background', paint: { 'background-color': jeton('--carte-eau') } },
        { id: 'pays-fond', type: 'fill', source: 'pays', paint: { 'fill-color': jeton('--carte-terre') } },
        { id: 'pays-trait', type: 'line', source: 'pays', paint: { 'line-color': jeton('--bord'), 'line-width': 1 } },
      ],
    },
    center: plan.waypoints[0].coord,
    zoom: 4,
    attributionControl: false,
  });

  carte.on('load', () => {
    carte.addSource('trace', { type: 'geojson', data: itin });
    carte.addLayer({
      id: 'trace-ligne', type: 'line', source: 'trace',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': jeton('--accent'), 'line-width': 3, 'line-opacity': 0.92 },
    });
    const vols = {
      type: 'FeatureCollection',
      features: plan.waypoints.slice(1).map((w, i) => ({
        type: 'Feature',
        properties: { mode: w.mode },
        geometry: { type: 'LineString', coordinates: [plan.waypoints[i].coord, w.coord] },
      })).filter((f) => f.properties.mode === 'avion'),
    };
    carte.addSource('vols', { type: 'geojson', data: vols });
    carte.addLayer({
      id: 'vols-ligne', type: 'line', source: 'vols',
      paint: { 'line-color': jeton('--encre-doux'), 'line-width': 2, 'line-dasharray': [2, 2] },
    });

    carte.addSource('lieux', { type: 'geojson', data: lieux });
    carte.addLayer({
      id: 'lieux-points', type: 'circle', source: 'lieux',
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 4, 2.5, 10, 5.5],
        'circle-color': ['match', ['get', 'tier'], 'A', jeton('--tier-a'), 'B', jeton('--tier-b'), jeton('--tier-c')],
        'circle-stroke-color': jeton('--surface'), 'circle-stroke-width': 1,
      },
    });

    const b = new LngLatBounds();
    for (const w of plan.waypoints) {
      const el = document.createElement('div');
      el.className = 'waypoint-pin';
      el.textContent = String(w.rang);
      el.title = w.nom;
      el.setAttribute('aria-label', `Étape ${w.rang} : ${w.nom}`);
      new Marker({ element: el }).setLngLat(w.coord).addTo(carte);
      b.extend(w.coord);
    }
    for (const f of itin.features) for (const c of f.geometry.coordinates) b.extend(c);
    carte.fitBounds(b, { padding: 46, duration: 0 });
  });

  $('legende').innerHTML = '';
  for (const [lib, coul] of [
    ['itinéraire', 'var(--accent)'],
    ['étape imposée', 'var(--accent)'],
    ['immanquable (A)', 'var(--tier-a)'],
    ['à voir (B)', 'var(--tier-b)'],
  ]) {
    const s = document.createElement('span');
    s.className = 'pastille';
    const r = document.createElement('span');
    r.className = 'rond';
    r.style.background = coul;
    s.append(r, document.createTextNode(` ${lib}`));
    $('legende').append(s);
  }
  window.__voyageCarte = carte;
}
