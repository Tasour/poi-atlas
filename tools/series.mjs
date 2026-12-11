/**
 * tools/series.mjs — agrégation pure : journal d'événements → séries temporelles.
 *
 * Un dashboard qui redessine à partir de 5 000 événements est faux deux fois : faux par
 * lenteur, et faux par agrégation improvisée dans le client. Ici, tout est calculé une fois,
 * côté serveur, avec des invariants vérifiés — et le client ne fait que dessiner.
 *
 * Module **pur** : aucune I/O, aucun DOM. Il se teste donc sur un journal archivé.
 */

export const SERIE_VERSION = 2;
export const PAS_DEFAUT = 60;
export const FENETRE_SATURATION = 500;
export const SEUIL_CONVERGENCE = 0.02;
export const R2_MIN = 0.6;

/** Hash FNV-1a 32 bits : décalage stable pour les essaims, jamais Math.random. */
export function hash32(texte) {
  let h = 0x811c9dc5;
  const s = String(texte ?? '');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

const minute = (iso) => Math.floor(new Date(iso).getTime() / 60000);

/** Moindres carrés : pente, ordonnée, R². `null` si la variance en x est nulle. */
export function regression(xs, ys) {
  const n = Math.min(xs.length, ys.length);
  if (n < 3) return { pente: null, r2: null, n };
  const mx = xs.slice(0, n).reduce((a, b) => a + b, 0) / n;
  const my = ys.slice(0, n).reduce((a, b) => a + b, 0) / n;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx;
    const dy = ys[i] - my;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
  }
  if (sxx === 0) return { pente: null, r2: null, n };
  const pente = sxy / sxx;
  const r2 = syy === 0 ? 1 : (sxy * sxy) / (sxx * syy);
  return { pente, r2, n };
}

/** Quantile « nearest-rank » : pas d'interpolation qui inventerait une valeur. */
export function quantile(valeurs, p) {
  const v = [...valeurs].filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const i = Math.min(v.length - 1, Math.max(0, Math.ceil(p * v.length) - 1));
  return v[i];
}

/** Débit en pages/s, moyenne pondérée par le temps (demi-vie de 120 s). */
export function debitEwma(horodatages) {
  if (horodatages.length < 2) return null;
  const demiVie = 120;
  const lambda = Math.LN2 / demiVie;
  let debit = null;
  for (let i = 1; i < horodatages.length; i++) {
    const dt = Math.max(0.001, horodatages[i] - horodatages[i - 1]);
    const w = Math.exp(-lambda * dt);
    const instantane = 1 / dt;
    debit = debit === null ? instantane : debit * (1 - w) + instantane * w;
  }
  return debit;
}

/**
 * Construit les séries d'un run.
 *
 * @param {Array<object>} evenements  journal complet (avec `le` ISO)
 * @param {{pas?: number, budget?: number, plafondDomaine?: number}} [options]
 */
export function construireSeries(evenements, { pas = PAS_DEFAUT, budget = null, plafondDomaine = null } = {}) {
  const ev = (evenements ?? []).filter((e) => e && typeof e.le === 'string');
  if (!ev.length) return { serie_version: SERIE_VERSION, vide: true, series: null };

  const t0 = minute(ev[0].le);
  const t1 = minute(ev[ev.length - 1].le);
  const nb = Math.max(1, Math.floor((t1 - t0) / (pas / 60)) + 1);

  const series = {
    pas,
    t: Array.from({ length: nb }, (_, i) => {
      const d = new Date((t0 + (i * pas) / 60) * 60000);
      return d.toISOString().slice(11, 16);
    }),
    corpus: { pages: new Array(nb).fill(0), indices: new Array(nb).fill(0), indices_src: 'sonde-lexicale' },
    mentions: { entites: new Array(nb).fill(0), poi_uniques: new Array(nb).fill(0) },
    statuts: { ok: new Array(nb).fill(0), robots: new Array(nb).fill(0), 404: new Array(nb).fill(0), 429: new Array(nb).fill(0), plafond: new Array(nb).fill(0), doublon: new Array(nb).fill(0) },
    latence: { corpus: [], mentions: [], ia: [] },
  };

  const idx = (iso) => Math.min(nb - 1, Math.max(0, Math.floor((minute(iso) - t0) / (pas / 60))));
  const cumul = (arr) => {
    let s = 0;
    return arr.map((v) => (s += v));
  };

  const parMinute = {
    pages: new Array(nb).fill(0),
    indices: new Array(nb).fill(0),
    entites: new Array(nb).fill(0),
    statuts: Object.fromEntries(Object.keys(series.statuts).map((k) => [k, new Array(nb).fill(0)])),
  };
  const domaines = new Map();
  const poiVus = new Set();
  const poiParMinute = new Array(nb).fill(0);
  let tentatives = 0;   // toutes les pages demandées, quel que soit le statut
  let total = 0;        // pages réellement collectées (statut ok)

  for (const e of ev) {
    const i = idx(e.le);

    if (e.t === 'crawl.item' || (e.t === 'item.done' && e.etage === 'corpus' && e.id?.startsWith('http'))) {
      tentatives += 1;
      const statut = String(e.statut ?? 'ok');
      if (statut === 'ok') total += 1;
      const cle = /^(ok|robots|404|429|plafond|doublon)$/.test(statut) ? statut : '404';
      parMinute.statuts[cle][i] += 1;
      if (statut === 'ok') {
        parMinute.pages[i] += 1;
        // sonde lexicale : le crawl peut dire combien d'indices il a reconnus sur la page
        if (Number(e.indices) > 0) parMinute.indices[i] += 1;
      }
      const d = e.domaine ?? (e.id?.startsWith('http') ? new URL(e.id).hostname : null);
      if (d) {
        const entree = domaines.get(d) ?? { nom: d, pages: 0, indices: 0, plafond: false, statuts: {} };
        entree.pages += 1;
        if (Number(e.indices) > 0) entree.indices += 1;
        if (statut !== 'ok') entree.statuts[statut] = (entree.statuts[statut] ?? 0) + 1;
        if (plafondDomaine && entree.pages >= plafondDomaine) entree.plafond = true;
        domaines.set(d, entree);
      }
    }

    if (e.t === 'mentions.item') {
      const liste = Array.isArray(e.entites) ? e.entites : [];
      parMinute.entites[i] += liste.length;
      let nouveaux = 0;
      for (const ent of liste) {
        const id = ent?.id ?? ent?.nom ?? JSON.stringify(ent);
        if (!poiVus.has(id)) {
          poiVus.add(id);
          nouveaux += 1;
        }
      }
      poiParMinute[i] += nouveaux;
    }

    // une page collectée porte son temps de réponse sur `crawl.item` ; les autres étages
    // le portent sur `item.done`. Sans cela, la carte « latences » reste vide sur un run réel.
    if (e.t === 'crawl.item' && Number.isFinite(Number(e.ms)) && Number(e.ms) >= 0) {
      series.latence.corpus.push(Number(e.ms));
    }
    if (e.t === 'item.done' && Number.isFinite(Number(e.ms)) && Number(e.ms) > 0) {
      const etage = e.etage === 'corpus' || e.etage === 'mentions' || e.etage === 'ia' ? e.etage : null;
      if (etage) series.latence[etage].push(Number(e.ms));
    }
  }

  series.corpus.pages = cumul(parMinute.pages);
  series.corpus.indices = cumul(parMinute.indices);
  series.mentions.entites = cumul(parMinute.entites);
  series.mentions.poi_uniques = cumul(poiParMinute);
  for (const k of Object.keys(series.statuts)) series.statuts[k] = cumul(parMinute.statuts[k]);
  if (budget) series.corpus.budget = budget;

  // ---------- saturation : fenêtre glissante de 500 pages, pas un fit global
  const xAll = series.corpus.pages;
  const yAll = series.mentions.poi_uniques;
  const debut = Math.max(0, xAll.length - FENETRE_SATURATION);
  const w = regression(xAll.slice(debut), yAll.slice(debut));
  const pointsFenetre = xAll[xAll.length - 1] - xAll[debut];
  const poiFenetre = yAll[yAll.length - 1] - yAll[debut];
  const saturation = {
    fenetre: FENETRE_SATURATION,
    points_fenetre: pointsFenetre,
    poi_fenetre: poiFenetre,
    pente: w.pente,
    r2: w.r2,
    seuil: SEUIL_CONVERGENCE,
    converge:
      w.pente !== null && w.pente < SEUIL_CONVERGENCE && (w.r2 ?? 0) >= R2_MIN && pointsFenetre >= FENETRE_SATURATION,
  };

  // ---------- étages et ETA par étage
  const etages = new Map();
  for (const e of ev) {
    if (e.t === 'stage.start') {
      const s = etages.get(e.etage) ?? { id: e.etage, fait: 0, total: e.total ?? 0, debut: e.le, fin: null };
      s.total = Math.max(s.total, Number(e.total) || 0);
      s.debut = s.debut ?? e.le;
      etages.set(e.etage, s);
    }
    if (e.t === 'item.done' && etages.has(e.etage)) {
      etages.get(e.etage).fait += 1;
    }
    if (e.t === 'stage.done') {
      const s = etages.get(e.etage) ?? { id: e.etage, fait: 0, total: 0, debut: null, fin: null };
      s.fin = e.le;
      etages.set(e.etage, s);
    }
  }
  const horodatages = (etage) => ev.filter((e) => e.etage === etage && e.t === 'item.done').map((e) => new Date(e.le).getTime() / 1000);
  const listeEtages = [...etages.values()].map((s) => {
    const dts = horodatages(s.id);
    const debit = debitEwma(dts);
    const latences = series.latence[s.id] ?? [];
    const reste = Math.max(0, (s.total || 0) - (s.fait || 0));
    const p10 = quantile(latences, 0.1);
    const p90 = quantile(latences, 0.9);
    return {
      ...s,
      debit,
      reste,
      eta_min: debit ? reste / debit / 60 : null,
      eta_p10: p10 !== null ? (reste * p10) / 60000 : null,
      eta_p90: p90 !== null ? (reste * p90) / 60000 : null,
      ms_median: quantile(latences, 0.5),
    };
  });

  const listeDomaines = [...domaines.values()]
    .sort((a, b) => b.pages - a.pages || a.nom.localeCompare(b.nom))
    .map((d) => ({ ...d, rendement: d.pages ? Number((d.indices / d.pages).toFixed(3)) : 0 }));

  return {
    serie_version: SERIE_VERSION,
    debut: ev[0].le,
    fin: ev[ev.length - 1].le,
    budget: budget ?? null,
    series,
    saturation,
    etages: listeEtages,
    domaines: listeDomaines,
    total_pages: total,
    tentatives,
  };
}

/** Les sept invariants. Un dashboard qui dessine une série fausse est pire qu'aucun. */
export function verifierSeries(doc) {
  const erreurs = [];
  if (!doc?.series) return ['σ0'];

  const s = doc.series;
  const n = s.t.length;
  const pages = s.corpus.pages;
  const indices = s.corpus.indices;
  const poi = s.mentions.poi_uniques;

  for (const [nom, serie] of Object.entries({
    pages,
    indices,
    poi,
    entites: s.mentions.entites,
    ok: s.statuts.ok,
  })) {
    if (serie.length !== n) erreurs.push(`σ4:${nom}`);
  }
  for (let i = 1; i < pages.length; i++) if (pages[i] < pages[i - 1]) erreurs.push('σ1');
  for (let i = 0; i < n; i++) if (indices[i] > pages[i]) erreurs.push('σ2');
  // σ3 : les POI uniques ne peuvent pas dépasser le nombre de mentions cumulées
  for (let i = 0; i < n; i++) if (poi[i] > s.mentions.entites[i]) erreurs.push('σ3');
  if (indices.length && pages.length && indices[0] > pages[0]) erreurs.push('σ2');

  const sommeStatuts = ['ok', 'robots', '404', '429', 'plafond', 'doublon']
    .map((k) => s.statuts[k].at(-1) ?? 0)
    .reduce((a, b) => a + b, 0);
  // σ5 : la somme des statuts couvre toutes les tentatives, dont les pages réussies
  if (doc.tentatives && sommeStatuts !== doc.tentatives) erreurs.push('σ5');

  const sommeDomaines = (doc.domaines ?? []).reduce((a, d) => a + d.pages, 0);
  if (doc.domaines?.length && sommeDomaines !== doc.tentatives) erreurs.push('σ6');

  if (doc.saturation?.converge) {
    if (!(doc.saturation.pente < doc.saturation.seuil)) erreurs.push('σ7');
    if ((doc.saturation.r2 ?? 0) < R2_MIN) erreurs.push('σ7');
  }
  return [...new Set(erreurs)];
}

/** Diagnostics dérivés : chaque message porte son chiffre et son action. */
export function diagnostiquer(doc, { tiers = null, anonymes = null } = {}) {
  const out = [];
  const d = doc?.domaines ?? [];
  const plafonds = d.filter((x) => x.plafond);
  if (plafonds.length >= 3) {
    out.push({
      code: 'plafonds_satures',
      gravite: 'avertir',
      message: `${plafonds.length} domaines au plafond`,
      action: 'relever le plafond par domaine, ou lancer une expansion',
    });
  }
  // Les taux se rapportent aux **tentatives** : rapporter les pertes aux pages réussies
  // donne des pourcentages absurdes (635 % mesuré sur 250 tentatives et 34 réussites).
  const tentatives = doc?.tentatives ?? doc?.total_pages ?? 0;
  const nb = (k) => doc?.series?.statuts?.[k]?.at(-1) ?? 0;
  if (tentatives > 20 && nb('429') / tentatives > 0.05) {
    out.push({ code: 'taux_429', gravite: 'avertir', message: `${nb('429')} réponses 429 sur ${tentatives} tentatives`, action: 'augmenter le délai par hôte' });
  }
  const perdues = nb('robots') + nb('404') + nb('429');
  if (tentatives > 20 && perdues / tentatives > 0.4) {
    out.push({ code: 'pertes_subies', gravite: 'alerter', message: `${Math.round((perdues / tentatives) * 100)} % des pages tentées sont perdues`, action: 'changer de graines : les domaines choisis ne répondent pas' });
  }
  if (doc?.saturation?.converge) {
    out.push({ code: 'convergence', gravite: 'info', message: `pente ${doc.saturation.pente?.toFixed(3)} avec R² ${doc.saturation.r2?.toFixed(2)}`, action: 'on peut arrêter la collecte' });
  }
  if (tentatives >= 800 && doc?.saturation && !doc.saturation.converge) {
    out.push({ code: 'non_convergence', gravite: 'alerter', message: `${tentatives} pages tentées sans convergence`, action: 'le budget ne suffit pas : le dire, ne pas promettre l’exhaustivité' });
  }
  if (tiers && (tiers.A ?? 0) + (tiers.B ?? 0) === 0 && tentatives > 0) {
    out.push({ code: 'score_non_significatif', gravite: 'bloquant', message: 'aucun tier A ni B', action: 'trop peu d’entités citées : ne pas publier de classement' });
  }
  if (anonymes !== null && anonymes > 0.7) {
    out.push({ code: 'anonymes', gravite: 'avertir', message: `${Math.round(anonymes * 100)} % du vivier sans identifiant`, action: 'notoriété absente : A/B impossibles, vérifier la source Wikidata' });
  }
  return out;
}
