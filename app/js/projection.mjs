/**
 * app/js/projection.mjs — projection du journal d'événements. Pur, sans E/S.
 *
 * Le journal est la vérité ; cet état n'est qu'une vue. On peut donc rejouer un run
 * (F5, crash, replay ×60) et retrouver exactement le même tableau de bord.
 */

export const ORDRE_ETAGES = [
  'pool',
  'prior',
  'corpus',
  'texte',
  'mentions',
  'score',
  'fusion',
  'enrich',
  'artifacts',
  'proof',
];

export const NOMS = {
  pool: 'Vivier',
  prior: 'Priorisation',
  corpus: 'Collecte',
  texte: 'Extraction texte',
  mentions: 'Mentions',
  score: 'Score',
  fusion: 'Fusion',
  enrich: 'Enrichissement',
  artifacts: 'Artefacts',
  proof: 'Preuve',
};

/** Générateur pseudo-aléatoire déterministe : même graine, même run. */
export function mulberry32(graine) {
  let a = graine >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ms = (iso) => new Date(iso).getTime();

/** Moyenne mobile exponentielle — le débit instantané ment trop. */
export function ewma(valeurs, alpha = 0.2) {
  let m = null;
  for (const v of valeurs) m = m === null ? v : alpha * v + (1 - alpha) * m;
  return m;
}

/** Médiane d'une liste de nombres (sans trier l'entrée). */
export function mediane(valeurs) {
  if (!valeurs.length) return null;
  const t = [...valeurs].sort((a, b) => a - b);
  const m = Math.floor(t.length / 2);
  return t.length % 2 ? t[m] : (t[m - 1] + t[m]) / 2;
}

/** Reste à faire, en secondes. `null` si le débit est inconnu. */
export function reste(restant, parSeconde) {
  if (!Number.isFinite(restant) || restant <= 0) return 0;
  if (!Number.isFinite(parSeconde) || parSeconde <= 0) return null;
  return restant / parSeconde;
}

/** État initial, avant tout événement. */
export function etatVide() {
  return {
    run: { id: null, slug: null, etat: 'inconnu', debut: null, fin: null, total: 0 },
    etages: [],
    compteurs: { items: 0, pages: 0, poi: 0, mentions: 0, tokens_in: 0, tokens_out: 0, erreurs: 0 },
    sante: { codes: {}, retries: 0 },
    tiers: { A: 0, B: 0, C: 0 },
    series: { progres: [], poi: [], saturation: [] },
    debit: { parSeconde: null, pagesParMin: null, latenceP50: null, eta: null },
    log: [],
    derniers: [],
    pool: [],
    poolResume: { admis: 0, exclus: 0, raisons: {} },
    crawl: { pages: 0, domaines: {}, file: 0, capAtteint: 0 },
    mentions: [],
    mentionsResume: { pages: 0, spans: 0, ambigus: 0 },
    revue: { cas: [], parType: { doublon: 0, hors_pool: 0, manquant: 0 } },
    enrich: [],
    enrichResume: { coord: 0, image: 0, resume: 0, horaires: 0, total: 0 },
    scores: [],
    build: { contrôles: [], bloquants: 0, avertissements: 0 },
  };
}

const etageDe = (etat, id) => etat.etages.find((e) => e.id === id);

function ajouterEtage(etat, id, total, le) {
  if (etageDe(etat, id)) return;
  etat.etages.push({
    id,
    nom: NOMS[id] ?? id,
    total,
    faits: 0,
    erreurs: 0,
    debut: le,
    fin: null,
    ms: 0,
    etat: 'en cours',
  });
}

/** Applique un événement à l'état. Exporté pour tester chaque type isolément. */
export function appliquer(etat, e) {
  switch (e.t) {
    case 'run.start':
      etat.run = { id: e.run ?? etat.run.id, slug: e.slug, etat: 'en cours', debut: e.le, fin: null, total: 0 };
      for (const id of e.etages ?? []) {
        etat.etages.push({
          id,
          nom: NOMS[id] ?? id,
          total: 0,
          faits: 0,
          erreurs: 0,
          debut: null,
          fin: null,
          ms: 0,
          etat: 'attente',
        });
      }
      break;

    case 'stage.start': {
      ajouterEtage(etat, e.etage, e.total, e.le);
      const etage = etageDe(etat, e.etage);
      if (etage) {
        etage.total = e.total;
        etage.debut ??= e.le;
        etage.etat = 'en cours';
      }
      break;
    }

    case 'item.done': {
      const etage = etageDe(etat, e.etage);
      if (etage) {
        etage.faits++;
        etage.ms += e.ms ?? 0;
      }
      etat.compteurs.items++;
      // « pages » compte les pages collectées, pas les pages analysées : sinon le chiffre
      // double dès que l'étage mentions repasse sur le même corpus (63 au lieu de 30, mesuré)
      if (e.etage === 'corpus') etat.compteurs.pages++;
      if (e.nouveaux_poi) etat.compteurs.poi += e.nouveaux_poi;
      if (e.tokens_in) etat.compteurs.tokens_in += e.tokens_in;
      if (e.tokens_out) etat.compteurs.tokens_out += e.tokens_out;
      etat.sante.codes['2xx'] = (etat.sante.codes['2xx'] ?? 0) + 1;
      etat.series.progres.push({ le: e.le, n: etat.compteurs.pages });
      etat.series.poi.push({ le: e.le, n: etat.compteurs.poi });
      if (e.id) {
        etat.derniers.unshift({ id: e.id, le: e.le, poi: e.nouveaux_poi ?? 0 });
        etat.derniers.length = Math.min(etat.derniers.length, 12);
      }
      break;
    }

    case 'item.error': {
      const etage = etageDe(etat, e.etage);
      if (etage) etage.erreurs++;
      etat.compteurs.erreurs++;
      if (e.statut === 429) etat.sante.retries++;
      const famille = `${String(e.statut)[0]}xx`;
      etat.sante.codes[famille] = (etat.sante.codes[famille] ?? 0) + 1;
      break;
    }

    case 'metric': {
      if (e.cle === 'tier') {
        const [tier, n] = String(e.valeur).split(':');
        if (tier in etat.tiers) etat.tiers[tier] = Number(n) || 0;
      }
      if (e.cle === 'mentions') etat.compteurs.mentions = Number(e.valeur) || 0;
      if (e.cle === 'saturation') {
        etat.series.saturation.push({ le: e.le, n: etat.compteurs.poi, pages: etat.compteurs.pages });
      }
      break;
    }

    case 'stage.done': {
      const etage = etageDe(etat, e.etage);
      if (etage) {
        etage.fin = e.le;
        etage.etat = 'terminé';
        if (etage.debut) etage.ms = ms(e.le) - ms(etage.debut);
      }
      break;
    }

    case 'run.done':
      etat.run.fin = e.le;
      etat.run.etat = 'terminé';
      break;

    case 'pool.item': {
      etat.pool.unshift({
        id: e.id,
        nom: e.nom,
        source: e.source,
        statut: e.statut,
        raison: e.raison ?? null,
        coord: e.coord ?? null,
        le: e.le,
      });
      etat.pool.length = Math.min(etat.pool.length, 2000);
      if (e.statut === 'admis') etat.poolResume.admis++;
      else {
        etat.poolResume.exclus++;
        const r = e.raison ?? 'sans raison';
        etat.poolResume.raisons[r] = (etat.poolResume.raisons[r] ?? 0) + 1;
      }
      break;
    }

    case 'crawl.item': {
      etat.crawl.pages++;
      const d = (etat.crawl.domaines[e.domaine] ??= { ok: 0, erreur: 0, cap: 0, ms: 0 });
      if (e.statut === 'ok') d.ok++;
      else if (e.statut === 'erreur') d.erreur++;
      else if (e.statut === 'cap') {
        d.cap++;
        etat.crawl.capAtteint++;
      }
      d.ms += e.ms ?? 0;
      break;
    }

    case 'mentions.item': {
      etat.mentions.unshift({ url: e.url, entites: e.entites, texte: e.texte ?? '', longueur: e.longueur ?? 0, le: e.le });
      etat.mentions.length = Math.min(etat.mentions.length, 500);
      etat.mentionsResume.pages++;
      etat.mentionsResume.spans += e.entites.length;
      etat.mentionsResume.ambigus += e.entites.filter((x) => x.ambigu).length;
      break;
    }

    case 'review.case': {
      // on empile dans l'ordre d'émission : la file se vide par le plus ancien
      etat.revue.cas.push({
        id: e.id,
        type: e.type,
        a: e.a,
        b: e.b ?? null,
        similarite: e.similarite ?? null,
        distance_m: e.distance_m ?? null,
        seuil: e.seuil ?? 0.85,
        le: e.le,
      });
      if (etat.revue.cas.length > 500) etat.revue.cas.shift();
      etat.revue.parType[e.type] = (etat.revue.parType[e.type] ?? 0) + 1;
      break;
    }

    case 'enrich.item': {
      etat.enrich.unshift({ id: e.id, coord: e.coord, image: e.image, resume: e.resume, horaires: e.horaires ?? false });
      etat.enrich.length = Math.min(etat.enrich.length, 2000);
      etat.enrichResume.total++;
      if (e.coord) etat.enrichResume.coord++;
      if (e.image) etat.enrichResume.image++;
      if (e.resume) etat.enrichResume.resume++;
      if (e.horaires) etat.enrichResume.horaires++;
      break;
    }

    case 'score.item': {
      etat.scores.push({ id: e.id, nom: e.nom, score: e.score, tier: e.tier });
      etat.scores.length = Math.min(etat.scores.length, 2000);
      break;
    }

    case 'build.check': {
      etat.build.contrôles.push({
        id: e.id,
        ok: e.ok,
        bloquant: Boolean(e.bloquant),
        message: e.message,
      });
      if (!e.ok && e.bloquant) etat.build.bloquants++;
      if (!e.ok && !e.bloquant) etat.build.avertissements++;
      break;
    }

    case 'log':
      etat.log.unshift({ le: e.le, niveau: e.niveau, etage: e.etage ?? null, msg: e.msg });
      etat.log.length = Math.min(etat.log.length, 5000);
      break;

    default:
      break;
  }
}

/** Calcule les valeurs dérivées (débit, ETA, progression) une fois le journal appliqué. */
export function finaliser(etat) {
  const series = etat.series.progres;
  if (series.length >= 2) {
    const premier = series[0];
    const dernier = series[series.length - 1];
    const secondes = (ms(dernier.le) - ms(premier.le)) / 1000;
    const faites = dernier.n - premier.n;
    const parSeconde = secondes > 0 ? faites / secondes : null;
    etat.debit.parSeconde = parSeconde;
    etat.debit.pagesParMin = parSeconde === null ? null : parSeconde * 60;

    const debitRecent = [];
    for (let i = 1; i < series.length; i++) {
      const dt = (ms(series[i].le) - ms(series[i - 1].le)) / 1000;
      if (dt > 0) debitRecent.push(1 / dt);
    }
    const lisse = ewma(debitRecent.slice(-50));
    const enCours = etat.etages.find((e) => e.etat === 'en cours' && e.total);
    etat.debit.eta = enCours ? reste(enCours.total - enCours.faits, lisse) : null;
  }

  const latences = etat.etages.map((e) => (e.faits ? e.ms / e.faits : null)).filter((v) => v !== null);
  etat.debit.latenceP50 = mediane(latences);

  const corpus = etat.etages.find((e) => e.id === 'corpus');
  etat.crawl.file = corpus && corpus.total ? Math.max(0, corpus.total - corpus.faits) : 0;
  etat.crawl.domaines = Object.fromEntries(
    Object.entries(etat.crawl.domaines).sort((a, b) => b[1].ok + b[1].erreur - (a[1].ok + a[1].erreur)),
  );

  etat.run.total = etat.compteurs.pages;
  const attendu = etat.etages.reduce((n, e) => n + (e.total || 0), 0);
  const fait = etat.etages.reduce((n, e) => n + e.faits, 0);
  // un run terminé est complet par définition : sinon la barre reste bloquée à 1 %
  // parce que les étages de masse (score sur 1 300 entités) écrasent le dénominateur
  etat.run.progression = etat.run.etat === 'terminé' ? 1 : attendu ? Math.min(1, fait / attendu) : 0;
  return etat;
}

/** Actions d'arbitrage acceptées. Toute autre valeur est ignorée, jamais devinée. */
export const ACTIONS_REVUE = ['fusionner', 'garder', 'partiel', 'rejeter', 'annuler'];

/**
 * Rejoue les décisions d'arbitrage. Fonction pure et **idempotente** : la dernière
 * décision d'un cas gagne, quel que soit le nombre de fois où le fichier est relu.
 * Une décision `annuler` retire le cas de la liste des arbitrés.
 */
export function rejouerDecisions(lignes) {
  const parCas = new Map();
  for (const l of lignes) {
    if (!l || typeof l.cas !== 'string') continue;
    if (!ACTIONS_REVUE.includes(l.action)) continue;
    if (l.action === 'annuler') parCas.delete(l.cas);
    else parCas.set(l.cas, { action: l.action, le: l.le ?? null, motif: l.motif ?? null });
  }
  return parCas;
}

/** Reste-t-il des cas à arbitrer ? */
export function casRestants(cas, decisions) {
  const pris = rejouerDecisions(decisions);
  return cas.filter((c) => !pris.has(c.id));
}

/**
 * Répartition des tiers pour des seuils donnés, du plus haut au plus bas.
 * Le score est croissant : A si ≥ seuilA, B si ≥ seuilB, C sinon.
 */
export function repartitionTiers(scores, seuils) {
  const compte = { A: 0, B: 0, C: 0 };
  for (const s of scores) {
    const v = typeof s === 'number' ? s : s.score;
    if (v >= seuils.A) compte.A++;
    else if (v >= seuils.B) compte.B++;
    else compte.C++;
  }
  return compte;
}

/** Histogramme du score, en tranches de `pas`. */
export function histogramme(scores, pas = 0.5) {
  const valeurs = scores.map((s) => (typeof s === 'number' ? s : s.score));
  if (!valeurs.length) return [];
  const max = Math.max(...valeurs);
  const n = Math.ceil(max / pas) || 1;
  const tranches = Array.from({ length: n }, (_, i) => ({ de: i * pas, a: (i + 1) * pas, n: 0 }));
  for (const v of valeurs) {
    const i = Math.min(n - 1, Math.floor(v / pas));
    tranches[i].n++;
  }
  return tranches;
}

/** Journal complet → état projeté. */
export function projeter(evenements) {
  const etat = etatVide();
  for (const e of evenements) appliquer(etat, e);
  return finaliser(etat);
}
