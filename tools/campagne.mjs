/**
 * tools/campagne.mjs — la campagne complète, appelable depuis l'application.
 *
 * Étages : vivier → collecte → mentions → score. Chaque étage émet ses événements,
 * et l'état de collecte est persisté : une campagne interrompue reprend sans refaire.
 */
import { join } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { construirePool, ecrirePool, BBOX_CAMBOGE } from './pool.mjs';
import { creerClient } from './http.mjs';
import { explorer, editeurDe, BORNES } from './crawler.mjs';
import { grainesDepuisSerp, requetesPour, disponible as serpDisponible, SEARXNG_URL } from './serp.mjs';
import { construireIndex, trouverMentions, contexte } from './gazetteer.mjs';
import { Journal, idDeRun } from './events.mjs';
import { scorePopularite, foule } from './pageviews.mjs';

export const PAYS = {
  cambodge: {
    nom: 'Cambodge',
    bbox: BBOX_CAMBOGE,
    pays_qid: 'Q424',
    langues: ['fr', 'en', 'km'],
    graines: [
      'https://fr.wikivoyage.org/wiki/Cambodge',
      'https://fr.wikivoyage.org/wiki/Siem_Reap',
      'https://fr.wikivoyage.org/wiki/Angkor',
      'https://fr.wikivoyage.org/wiki/Phnom_Penh',
      'https://fr.wikivoyage.org/wiki/Battambang',
      'https://en.wikivoyage.org/wiki/Cambodia',
      'https://en.wikivoyage.org/wiki/Siem_Reap',
      'https://en.wikivoyage.org/wiki/Angkor_Archaeological_Park',
    ],
  },
};

const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Lance une campagne. Ne lève pas : en cas d'échec, journalise et rend la main.
 * @returns {Promise<{id: string, dossier: string, resume: object}>}
 */
export async function lancerCampagne({
  racine,
  slug = 'cambodge',
  pages = 60,
  profondeur = 2,
  parDomaine = 40,
  delaiParHote = 250,
  sources = ['wikidata', 'overpass'],
  id = null,
  journal: journalExistant = null,
  cachePool = null,
}) {
  const pays = PAYS[slug];
  if (!pays) throw new Error(`destination inconnue : ${slug}`);

  const identifiant = id ?? idDeRun(slug);
  const dossier = join(racine, 'runs', identifiant);
  mkdirSync(dossier, { recursive: true });

  const journal = journalExistant ?? new Journal({ fichier: join(dossier, 'events.jsonl') });
  journal.run = identifiant;

  const resume = { pool: 0, admis: 0, pages: 0, ecartees: {}, entites: 0, tiers: { A: 0, B: 0, C: 0 } };

  try {
    journal.ecrire({
      t: 'run.start',
      le: new Date().toISOString(),
      slug,
      etages: ['pool', 'corpus', 'mentions', 'score'],
    });

    // ---- 1. vivier
    journal.ecrire({ t: 'stage.start', le: new Date().toISOString(), etage: 'pool', total: 1 });
    const pool = await construirePool({
      cache: cachePool ?? join(racine, '.cache', 'pool'),
      bbox: pays.bbox,
      sources,
    });
    ecrirePool(dossier, pool);

    for (const e of pool.entites) {
      journal.ecrire({
        t: 'pool.item',
        le: new Date().toISOString(),
        id: e.id,
        nom: e.nom,
        source: e.sources[0],
        statut: e.statut,
        ...(e.raison ? { raison: e.raison } : {}),
        ...(e.coord ? { coord: e.coord } : {}),
      });
    }
    resume.pool = pool.total;
    resume.admis = pool.admis;
    journal.item('pool', `${pool.total} candidats`, 0, { nouveaux_poi: pool.admis });
    journal.ecrire({
      t: 'stage.done',
      le: new Date().toISOString(),
      etage: 'pool',
      resume: { total: pool.total, admis: pool.admis, erreurs: pool.erreurs },
    });

    // ---- 1bis. découverte par recherche web (optionnelle)
    let graines = pays.graines;
    if (sources.includes('serp')) {
      journal.ecrire({ t: 'stage.start', le: new Date().toISOString(), etage: 'serp', total: 1 });
      const dispo = await serpDisponible(SEARXNG_URL);
      if (!dispo) {
        journal.log('warn', 'moteur de recherche indisponible : graines Wikivoyage seules');
        journal.item('serp', 'moteur indisponible', 0, {});
      } else {
        const { urls, stats } = await grainesDepuisSerp({
          requetes: requetesPour(pays.nom, { langues: pays.langues }),
          cache: join(racine, '.cache', 'serp'),
          delaiMs: 1000,
          parRequete: 20,
          journal,
        });
        resume.serp = stats;
        graines = [...urls.slice(0, 200), ...pays.graines];
        journal.log('info', `recherche : ${stats.retenus} URLs retenues sur ${stats.resultats} résultats`);
        journal.item('serp', `${stats.retenus} graines`, 0, {});
      }
      journal.ecrire({ t: 'stage.done', le: new Date().toISOString(), etage: 'serp', resume: resume.serp ?? {} });
    }

    // ---- 2. collecte
    const client = creerClient({
      cacheDir: join(racine, '.cache', 'http'),
      delaiParHote,
      surEvenement: (e) => journal.log('warn', `reprise ${e.statut} sur ${e.url}`),
    });
    const corpus = new Map();
    const collecte = await explorer({
      graines,
      client,
      journal,
      bornes: { pages, profondeur, parDomaine, delaiParHote },
      fichierEtat: join(dossier, 'crawl-state.json'),
      surPage: (url, texte) => corpus.set(url, texte),
      sauverToutes: 10,
    });
    resume.pages = collecte.pages;
    resume.ecartees = collecte.ecartees;

    // ---- 3. mentions
    journal.ecrire({ t: 'stage.start', le: new Date().toISOString(), etage: 'mentions', total: corpus.size });
    const admis = pool.entites.filter((e) => e.statut === 'admis');
    const { index, taille } = construireIndex(admis);

    const parEntite = new Map();
    for (const [url, texte] of corpus) {
      const mentions = trouverMentions(texte, { index });
      for (const m of mentions) {
        const agg = parEntite.get(m.id) ?? { mentions: 0, domaines: new Set(), exemples: [] };
        agg.mentions++;
        // on compte l'éditeur, pas l'hôte : 24 éditions de Wikivoyage = une source
        agg.domaines.add(editeurDe(url) ?? 'local');
        if (agg.exemples.length < 3) agg.exemples.push({ url, extrait: contexte(texte, m, 6) });
        parEntite.set(m.id, agg);
      }
      journal.ecrire({
        t: 'mentions.item',
        le: new Date().toISOString(),
        url,
        texte: texte.slice(0, 380),
        longueur: texte.length,
        entites: mentions.slice(0, 20).map((m) => ({ id: m.id, nom: m.nom, debut: m.debut, fin: m.fin, ambigu: m.ambigu })),
      });
      journal.item('mentions', url, 0, { nouveaux_poi: 0 });
    }
    resume.entites = parEntite.size;
    journal.ecrire({
      t: 'stage.done',
      le: new Date().toISOString(),
      etage: 'mentions',
      resume: { pages: corpus.size, entites: parEntite.size, alias: taille },
    });

    // ---- 4. score
    journal.ecrire({ t: 'stage.start', le: new Date().toISOString(), etage: 'score', total: 1 });
    const scores = admis
      .map((e) => {
        const a = parEntite.get(e.id);
        const s = scorePopularite({
          mentions: a?.mentions ?? 0,
          domaines: a?.domaines.size ?? 0,
          sitelinks: e.sitelinks ?? 0,
        });
        return { id: e.id, nom: e.nom, score: s, mentions: a?.mentions ?? 0, domaines: a?.domaines.size ?? 0 };
      })
      .sort((a, b) => b.score - a.score);

    const seuils = { A: 6, B: 3 };
    for (const s of scores) {
      const tier = s.score >= seuils.A ? 'A' : s.score >= seuils.B ? 'B' : 'C';
      resume.tiers[tier]++;
      journal.ecrire({ t: 'score.item', le: new Date().toISOString(), id: s.id, nom: s.nom, score: s.score, tier });
    }
    for (const [tier, n] of Object.entries(resume.tiers)) {
      journal.ecrire({ t: 'metric', le: new Date().toISOString(), etage: 'score', cle: 'tier', valeur: `${tier}:${n}` });
    }
    journal.item('score', `${scores.length} entités notées`, 0, {});
    journal.ecrire({ t: 'stage.done', le: new Date().toISOString(), etage: 'score', resume: { ...resume.tiers, seuils } });

    writeFileSync(join(dossier, 'campagne.json'), JSON.stringify({ ...resume, seuils, pages, profondeur, sources }, null, 1));

    journal.ecrire({ t: 'run.done', le: new Date().toISOString(), resume });
    journal.log('info', `campagne terminée : ${resume.pages} pages, ${resume.entites} entités citées`);
    return { id: identifiant, dossier, resume };
  } catch (e) {
    // une campagne qui échoue laisse un journal exploitable et un état reprenable
    journal.log('error', `campagne interrompue : ${e.message}`);
    journal.ecrire({ t: 'run.done', le: new Date().toISOString(), resume: { ...resume, erreur: e.message } });
    throw e;
  }
}

/** Reprend une campagne interrompue : relit l'état de collecte et continue. */
export async function reprendreCampagne(options) {
  await attendre(0);
  return lancerCampagne(options);
}
