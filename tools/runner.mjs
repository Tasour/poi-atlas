/**
 * tools/runner.mjs — orchestrateur de run.
 *
 * En P8, les étages sont simulés de façon **déterministe** (graine fixe) : c'est ce qui
 * permet d'écrire et de tester la console sans attendre trois heures, et de rejouer un
 * run à l'identique. Les vrais étages se branchent en P11 sur la même interface.
 */
import { mulberry32 } from '../app/js/projection.mjs';
import { Journal, idDeRun } from './events.mjs';
import { join } from 'node:path';
import { creerClient } from './http.mjs';
import { explorer } from './crawler.mjs';

/** Étages simulés : volume, latence, taux d'erreur et apport de POI par page. */
export const ETAGES_SIMULES = [
  { id: 'pool', total: 40, latence: [40, 120], erreurs: 0.0, poi: 0.6 },
  { id: 'prior', total: 40, latence: [10, 30], erreurs: 0.0, poi: 0 },
  { id: 'corpus', total: 300, latence: [180, 600], erreurs: 0.06, poi: 0 },
  { id: 'texte', total: 300, latence: [30, 90], erreurs: 0.02, poi: 0 },
  { id: 'mentions', total: 300, latence: [20, 60], erreurs: 0.01, poi: 0.5 },
  { id: 'score', total: 40, latence: [5, 15], erreurs: 0, poi: 0 },
  { id: 'fusion', total: 40, latence: [10, 40], erreurs: 0, poi: 0 },
  { id: 'enrich', total: 120, latence: [80, 240], erreurs: 0.08, poi: 0 },
  { id: 'artifacts', total: 8, latence: [100, 300], erreurs: 0, poi: 0 },
  { id: 'proof', total: 6, latence: [60, 160], erreurs: 0, poi: 0 },
];

const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

/** Sources plausibles : les identifiants du flux doivent ressembler à du vrai travail. */
const SOURCES = [
  'routard.com/angkor',
  'reddit.com/r/cambodia',
  'wikivoyage.org/cambodge',
  'lonelyplanet.com/kh',
  'tripadvisor.fr/siem-reap',
  'petitfute.com/kh',
  'cambodia-travel.com',
  'unesco.org/angkor',
];

const source = (n) => `${SOURCES[n % SOURCES.length]}#${n}`;

/** Candidats du vivier : noms réels du Cambodge, sources et exclusions plausibles. */
const CANDIDATS = [
  ['Q43473', 'Angkor Vat', 'wikidata', 103.8667, 13.4125],
  ['Q1803382', 'Ta Prohm', 'wikidata', 103.8899, 13.4348],
  ['Q1059258', 'Bayon', 'wikidata', 103.8585, 13.4414],
  ['Q1089024', 'Banteay Srei', 'wikidata', 103.9631, 13.5986],
  ['Q7286917', 'Sambor Prei Kuk', 'unesco', 105.0426, 12.8654],
  ['Q752291', 'Preah Vihear', 'unesco', 104.6803, 14.3906],
  ['Q1066049', 'Tonlé Sap', 'wikidata', 104.0, 12.9],
  ['Q2289226', 'Koh Ker', 'osm', 104.5397, 13.7833],
  ['Q1519569', 'Neak Pean', 'wikidata', 103.8717, 13.4594],
  ['Q660936', 'Sihanoukville', 'wikivoyage', 103.5, 10.6333],
  ['Q1328646', 'Kampot', 'wikivoyage', 104.1833, 10.6],
  ['Q3663419', 'Choeung Ek', 'osm', 104.9017, 11.4844],
  ['Q1004343', 'Tuol Sleng', 'wikidata', 104.9178, 11.5497],
  ['Q3113369', 'Kratie', 'crawl', 106.0167, 12.4833],
  ['Q1466499', 'Banlung', 'crawl', 106.9833, 13.7333],
];

const EXCLUSIONS = [
  'sans coordonnée vérifiable',
  'moins de 2 domaines indépendants',
  'hors du périmètre du voyage',
  'doublon probable (similarité 0,91)',
  'type exclu : hôtel ou restaurant',
];

const GABARITS = [
  (s) => `Le site de ${s} se visite tôt le matin. Depuis Siem Reap, comptez 40 minutes de route.`,
  (s) => `${s} figure dans presque tous les itinéraires de dix jours. Prévoir une demi-journée.`,
  (s) => `On atteint ${s} en tuk-tuk ; l'entrée est comprise dans le pass de trois jours.`,
  (s) => `Beaucoup de voyageurs regrettent de ne pas avoir passé plus de temps à ${s}.`,
];

/** Extrait de page réaliste pour la vue Mentions. */
function extrait(sujet, n = 0) {
  const texte = GABARITS[n % GABARITS.length](sujet);
  const debut = texte.indexOf(sujet);
  return {
    texte,
    entites: [{ nom: sujet, debut, fin: debut + sujet.length, ambigu: debut < 0 }],
  };
}

/**
 * Lance un run simulé.
 * @param {object} options
 * @param {string} options.racine
 * @param {string} options.slug
 * @param {number} [options.graine]     même graine → même run, au détail près
 * @param {number} [options.volume]     multiplicateur de pages (1 par défaut)
 * @param {number} [options.acceleration]  divise les latences (pour les tests)
 * @param {string} [options.id]
 * @param {(e: object) => void} [options.surEvenement]
 * @returns {Promise<{id: string, fichier: string, etat: object}>}
 */
export async function lancerRun({
  racine,
  slug = 'cambodge',
  graine = 42,
  volume = 1,
  acceleration = 1,
  latenceFixe = null,
  id = idDeRun(slug),
  surEvenement = null,
  journal: journalExistant = null,
  dossierRuns = null,
  graines = null,
  cacheHttp = null,
  bornes = {},
}) {
  const base = dossierRuns ?? join(racine, 'runs');
  const fichier = journalExistant?.fichier ?? join(base, id, 'events.jsonl');
  const journal = journalExistant ?? new Journal({ fichier });
  journal.run = id;
  if (surEvenement) journal.abonner(surEvenement);

  const alea = mulberry32(graine);
  const entre = ([min, max]) => min + alea() * (max - min);

  journal.ecrire({
    t: 'run.start',
    le: new Date().toISOString(),
    slug,
    etages: ETAGES_SIMULES.map((e) => e.id),
  });
  journal.log('info', `run ${id} démarré (graine ${graine}, volume ${volume})`);

  let poi = 0;
  let pagesReelles = null;

  for (const etage of ETAGES_SIMULES) {
    // collecte réelle : le crawler borné remplace la simulation de l'étage corpus
    if (etage.id === 'corpus' && Array.isArray(graines) && graines.length) {
      const client = creerClient({
        cacheDir: cacheHttp ?? join(base, 'http'),
        delaiParHote: bornes.delaiParHote ?? 500,
        surEvenement: (e) => journal.log('warn', `reprise ${e.statut} sur ${e.url} (${e.attente} ms)`),
      });
      const resultat = await explorer({
        graines,
        client,
        journal,
        bornes,
        fichierEtat: join(base, id, 'crawl-state.json'),
      });
      pagesReelles = resultat;
      journal.log(
        'info',
        `collecte réelle : ${resultat.pages} pages, écartées ${JSON.stringify(resultat.ecartees)}, arrêt ${resultat.arret}`,
      );
      continue;
    }

    const total = Math.max(1, Math.round(etage.total * volume));
    journal.ecrire({ t: 'stage.start', le: new Date().toISOString(), etage: etage.id, total });

    if (etage.id === 'pool') {
      CANDIDATS.slice(0, total).forEach(([id, nom, src, lon, lat], i) => {
        const exclu = i % 7 === 6;
        journal.ecrire({
          t: 'pool.item',
          le: new Date().toISOString(),
          id,
          nom,
          source: src,
          statut: exclu ? 'exclu' : 'admis',
          coord: [lon, lat],
          ...(exclu ? { raison: EXCLUSIONS[i % EXCLUSIONS.length] } : {}),
        });
      });
    }

    for (let i = 1; i <= total; i++) {
      // durée prévisible pour les tests, aléatoire pour la démonstration
      const attente = latenceFixe ?? entre(etage.latence) / acceleration;
      await attendre(attente);
      const echec = alea() < etage.erreurs;
      if (echec) {
        const statut = alea() < 0.5 ? 429 : 503;
        journal.erreur(etage.id, source(i), statut, statut === 429 ? 'débit limité' : 'service indisponible');
      } else {
        if (etage.id === 'corpus') {
          const domaine = SOURCES[i % SOURCES.length].split('/')[0];
          journal.ecrire({
            t: 'crawl.item',
            le: new Date().toISOString(),
            id: source(i),
            domaine,
            statut: alea() < 0.04 ? 'cap' : 'ok',
            profondeur: 1 + (i % 3),
            liens: Math.round(alea() * 24),
            ms: Math.round(entre(etage.latence)),
          });
        }
        if (etage.id === 'mentions' && alea() < 0.6) {
          const sujet = CANDIDATS[i % CANDIDATS.length][1];
          const ex = extrait(sujet, i);
          journal.ecrire({
            t: 'mentions.item',
            le: new Date().toISOString(),
            url: source(i),
            texte: ex.texte,
            longueur: ex.texte.length,
            entites: ex.entites,
          });
        }
        const nouveaux = etage.poi > 0 && alea() < 0.5 ? Math.round(alea() * 2) : 0;
        poi += nouveaux;
        journal.item(etage.id, source(i), entre(etage.latence), {
          nouveaux_poi: nouveaux,
          ...(etage.id === 'mentions' ? { tokens_in: 1800, tokens_out: 220 } : {}),
        });
      }
      if (i % 10 === 0) {
        journal.ecrire({
          t: 'metric',
          le: new Date().toISOString(),
          etage: etage.id,
          cle: 'saturation',
          valeur: `${etage.id}/${i}`,
        });
      }
    }

    journal.ecrire({ t: 'stage.done', le: new Date().toISOString(), etage: etage.id, resume: { total } });
    journal.ecrire({
      t: 'metric',
      le: new Date().toISOString(),
      etage: etage.id,
      cle: 'saturation',
      valeur: `${etage.id}:${poi}`,
    });

    // après le vivier : les cas d'arbitrage que la revue humaine devra trancher
    if (etage.id === 'pool') {
      const cas = [
        {
          id: 'cas-ta-prohm',
          type: 'doublon',
          a: { id: 'Q1803382', nom: 'Ta Prohm', source: 'wikidata', mentions: 14, domaines: 9, image: true, resume: true },
          b: { id: 'osm:node/4421', nom: 'Prasat Ta Prohm', source: 'osm', mentions: 2, domaines: 1, image: false, resume: false },
          similarite: 0.91,
          distance_m: 45,
          seuil: 0.85,
        },
        {
          id: 'cas-angkor-granularite',
          type: 'doublon',
          a: { id: 'Q43473', nom: 'Angkor Vat', source: 'wikidata', mentions: 41, domaines: 18, image: true, resume: true },
          b: { id: 'Q163607', nom: 'Parc archéologique d’Angkor', source: 'wikidata', mentions: 33, domaines: 15, image: false, resume: true },
          similarite: 0.72,
          distance_m: 900,
          seuil: 0.85,
        },
        {
          id: 'cas-prasat-kravan',
          type: 'hors_pool',
          a: { id: 'Q1004343', nom: 'Prasat Kravan', source: 'crawl', mentions: 3, domaines: 2, image: false, resume: false },
          similarite: 0,
          seuil: 0.85,
        },
        {
          id: 'cas-koh-ker',
          type: 'hors_pool',
          a: { id: 'Q2289226', nom: 'Koh Ker', source: 'crawl', mentions: 5, domaines: 3, image: true, resume: true },
          similarite: 0,
          seuil: 0.85,
        },
        {
          id: 'cas-manquant-banteay-chmar',
          type: 'manquant',
          a: { id: 'Q806166', nom: 'Banteay Chhmar', source: 'wikivoyage', mentions: 4, domaines: 3, image: true, resume: true },
          similarite: 0,
          seuil: 0.85,
        },
      ];
      for (const c of cas) {
        journal.ecrire({ t: 'review.case', le: new Date().toISOString(), ...c });
      }
    }

    // enrichissement : une pastille par POI
    if (etage.id === 'enrich') {
      CANDIDATS.slice(0, total).forEach(([id], i) => {
        journal.ecrire({
          t: 'enrich.item',
          le: new Date().toISOString(),
          id,
          coord: i % 11 !== 10,
          image: i % 4 !== 3,
          resume: i % 3 !== 2,
          horaires: i % 5 < 2,
        });
      });
    }

    // score : une ligne par POI, répartie pour que les seuils 6 / 4 donnent 9 / 4 / 2
    if (etage.id === 'score') {
      const notes = [8.9, 8.4, 8.1, 7.6, 7.2, 6.9, 6.4, 6.2, 6.1, 5.8, 5.4, 4.6, 4.1, 3.2, 2.4];
      CANDIDATS.forEach(([id, nom], i) => {
        const score = notes[i % notes.length];
        journal.ecrire({
          t: 'score.item',
          le: new Date().toISOString(),
          id,
          nom,
          score,
          tier: score >= 6 ? 'A' : score >= 4 ? 'B' : 'C',
        });
      });
    }

    // pré-vol du build : les contrôles bloquants et les avertissements
    if (etage.id === 'artifacts') {
      const controles = [
        { id: 'coordonnees', ok: true, bloquant: true, message: '14 lieux sur 15 ont des coordonnées dans la bbox' },
        { id: 'images', ok: false, bloquant: false, message: '3 lieux sans image : fiches dégradées mais publiables' },
        { id: 'attribution', ok: true, bloquant: true, message: 'toutes les images portent auteur et licence' },
        { id: 'budget', ok: true, bloquant: true, message: '3,5 Mo pour un plafond de 8 Mo' },
        { id: 'resumes', ok: false, bloquant: false, message: '2 lieux sans résumé Wikipédia' },
      ];
      for (const c of controles) journal.ecrire({ t: 'build.check', le: new Date().toISOString(), ...c });
    }
  }

  // répartition des tiers, telle que le score la produirait
  journal.ecrire({ t: 'metric', le: new Date().toISOString(), etage: 'score', cle: 'tier', valeur: 'A:9' });
  journal.ecrire({ t: 'metric', le: new Date().toISOString(), etage: 'score', cle: 'tier', valeur: 'B:4' });
  journal.ecrire({ t: 'metric', le: new Date().toISOString(), etage: 'score', cle: 'tier', valeur: 'C:2' });
  journal.ecrire({ t: 'metric', le: new Date().toISOString(), etage: 'mentions', cle: 'mentions', valeur: '2341' });

  journal.ecrire({
    t: 'run.done',
    le: new Date().toISOString(),
    resume: { poi, etages: ETAGES_SIMULES.length, ...(pagesReelles ? { pages_reelles: pagesReelles.pages } : {}) },
  });
  return { id, fichier, journal, collecte: pagesReelles };
}

/** Rejoue un journal à vitesse accélérée, pour les tests et la mise au point. */
export async function rejouer({ racine, id, facteur = 60, surEvenement, journal: j }) {
  const journal = j ?? new Journal({ fichier: join(racine, 'runs', id, 'events.jsonl'), valider: false });
  const evenements = journal.relire(0);
  let precedent = null;
  for (const e of evenements) {
    if (precedent) {
      const delta = Math.max(0, (new Date(e.le) - new Date(precedent)) / facteur);
      if (delta > 0) await attendre(Math.min(delta, 120));
    }
    precedent = e.le;
    surEvenement?.(e, e._seq);
  }
  return evenements;
}
