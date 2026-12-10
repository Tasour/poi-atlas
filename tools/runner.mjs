/**
 * tools/runner.mjs — orchestrateur de run.
 *
 * En P8, les étages sont simulés de façon **déterministe** (graine fixe) : c'est ce qui
 * permet d'écrire et de tester la console sans attendre trois heures, et de rejouer un
 * run à l'identique. Les vrais étages se branchent en P11 sur la même interface.
 */
import { mulberry32 } from '../build/console.mjs';
import { Journal, idDeRun } from './events.mjs';
import { join } from 'node:path';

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
  for (const etage of ETAGES_SIMULES) {
    const total = Math.max(1, Math.round(etage.total * volume));
    journal.ecrire({ t: 'stage.start', le: new Date().toISOString(), etage: etage.id, total });

    for (let i = 1; i <= total; i++) {
      // durée prévisible pour les tests, aléatoire pour la démonstration
      const attente = latenceFixe ?? entre(etage.latence) / acceleration;
      await attendre(attente);
      const echec = alea() < etage.erreurs;
      if (echec) {
        const statut = alea() < 0.5 ? 429 : 503;
        journal.erreur(etage.id, source(i), statut, statut === 429 ? 'débit limité' : 'service indisponible');
      } else {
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
  }

  // répartition des tiers, telle que le score la produirait
  journal.ecrire({ t: 'metric', le: new Date().toISOString(), etage: 'score', cle: 'tier', valeur: 'A:9' });
  journal.ecrire({ t: 'metric', le: new Date().toISOString(), etage: 'score', cle: 'tier', valeur: 'B:4' });
  journal.ecrire({ t: 'metric', le: new Date().toISOString(), etage: 'score', cle: 'tier', valeur: 'C:2' });
  journal.ecrire({ t: 'metric', le: new Date().toISOString(), etage: 'mentions', cle: 'mentions', valeur: '2341' });

  journal.ecrire({ t: 'run.done', le: new Date().toISOString(), resume: { poi, etages: ETAGES_SIMULES.length } });
  return { id, fichier, journal };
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
