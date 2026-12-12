/**
 * tools/campagne.mjs — la campagne complète, appelable depuis l'application.
 *
 * Étages : vivier → recherche web → collecte → filtre local → mentions → score.
 * Chaque étage émet ses événements, l'état de collecte est persisté : une campagne
 * interrompue reprend sans refaire.
 */
import { join } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { construirePool, ecrirePool, titresLocaux, BBOX_CAMBOGE } from './pool.mjs';
import { creerClient } from './http.mjs';
import { explorer, editeurDe } from './crawler.mjs';
import { construireIndex, trouverMentions, contexte } from './gazetteer.mjs';
import { Journal, idDeRun } from './events.mjs';
import { lireProjet } from './projets.mjs';
import { scorePopularite } from './pageviews.mjs';
import { grainesDepuisSerp, requetesPour, disponible as serpDisponible, SEARXNG_URL } from './serp.mjs';
import { chargerRegistre, racinesVues, enregistrerExploration, enregistrerRequetes, sauverRegistre } from './sources.mjs';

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

/**
 * Gain de candidats notables sur la fenêtre glissante. Fonction pure, testable.
 * @returns {number|null} pourcentage de croissance, ou null si la fenêtre est incomplète
 */
export function gainSaturation(jalons, pagesFaites, fenetre) {
  if (pagesFaites < fenetre) return null;
  const debut = jalons.filter((j) => j.pages <= pagesFaites - fenetre).at(-1);
  const fin = jalons.at(-1);
  if (!debut || !fin || !debut.notables) return null;
  return ((fin.notables - debut.notables) / debut.notables) * 100;
}

/** Candidats « notables » : ceux dont l'absence se regretterait. */
function admisNotables(entites) {
  return entites.filter((e) => e.statut === 'admis' && (e.sitelinks ?? 0) >= 5).map((e) => e.id);
}

/**
 * Lance une campagne. Ne lève pas en cas d'échec d'un étage optionnel ;
 * lève sur un échec fatal après avoir journalisé.
 */
export async function lancerCampagne({
  racine,
  slug = 'cambodge',
  pages = 60,
  profondeur = 2,
  parDomaine = 40,
  delaiParHote = 250,
  sources = ['wikidata', 'overpass'],
  ia = false,
  saturation = { fenetre: 500, seuil: 0.02 },
  plafond = 6000,
  id = null,
  runsDir = null,
  journal: journalExistant = null,
  cachePool = null,
}) {
  // Un projet vit dans projets/<slug>/projet.json ; la constante PAYS ne sert plus que
  // de secours pour les runs historiques.
  const projet = lireProjet(racine, slug);
  const pays = projet
    ? {
        nom: projet.nom,
        bbox: projet.bbox,
        pays_qid: projet.pays_qid,
        langues: projet.langues,
        devise: projet.devise ?? null,
        // graines : la page pays de Wikivoyage, plus celles que la fiche déclare
        graines:
          projet.graines ??
          [
            `https://fr.wikivoyage.org/wiki/${encodeURIComponent(projet.nom.replace(/ /g, '_'))}`,
            `https://en.wikivoyage.org/wiki/${encodeURIComponent(projet.nom_en ?? projet.nom.replace(/ /g, '_'))}`,
          ],
      }
    : PAYS[slug];
  if (!pays) throw new Error(`projet inconnu : ${slug} — crée projets/${slug}/projet.json`);

  const identifiant = id ?? idDeRun(slug);
  const dossier = join(runsDir ?? join(racine, 'runs'), identifiant);
  mkdirSync(dossier, { recursive: true });

  const journal = journalExistant ?? new Journal({ fichier: join(dossier, 'events.jsonl') });
  journal.run = identifiant;

  const resume = { pool: 0, admis: 0, pages: 0, ecartees: {}, entites: 0, tiers: { A: 0, B: 0, C: 0 } };
  const budget = Math.min(plafond, pages);

  // Création ou expansion : la distinction ne se choisit pas, elle se déduit de ce que la
  // destination connaît déjà. Un pays jamais traité est une création ; un pays déjà publié
  // est une expansion — la base commune et le registre des sources évitent de refaire.
  let connues = 0;
  try {
    const fichierMaster = join(racine, 'projets', slug, 'master.json');
    if (existsSync(fichierMaster)) {
      const m = JSON.parse(readFileSync(fichierMaster, 'utf8'));
      connues = (m.pois ?? []).length;
    }
  } catch {
    connues = 0;
  }
  const mode = connues > 0 ? 'expansion' : 'creation';

  try {
    journal.ecrire({
      t: 'run.start',
      le: new Date().toISOString(),
      slug,
      mode,
      connues,
      etages: ['pool', 'serp', 'corpus', 'ia', 'mentions', 'score'],
    });
    journal.log('info', `campagne de ${mode} : ${connues} entité(s) déjà connue(s) pour ${slug}`);

    // ---- 1. vivier
    journal.ecrire({ t: 'stage.start', le: new Date().toISOString(), etage: 'pool', total: 1 });
    const pool = await construirePool({
      cache: cachePool ?? join(racine, '.cache', 'pool'),
      bbox: pays.bbox,
      pays_qid: pays.pays_qid,
      langues: (pays.langues ?? ['fr', 'en']).join(','),
      sources: sources.filter((s) => s !== 'serp'),
      // la fiche porte la liste UNESCO du pays : elle est injectée d'autorité dans le vivier
      fiche: pays,
    });
    ecrirePool(dossier, pool);

    // Une source qui échoue ne doit pas passer inaperçue : la Thaïlande a été construite sur
    // un vivier à 1 279 entités OSM et 0 Wikidata (HTTP 500), donc sans sitelinks, images ni
    // notoriété — et publiée avec 828 tier C sur 834.
    const critiques = (pool.erreurs ?? []).filter((e) => e.source === 'wikidata');
    if (critiques.length && sources.includes('wikidata')) {
      journal.log(
        'error',
        `source critique en échec : wikidata — ${critiques.map((e) => e.message).join(' ; ')}`,
      );
      journal.ecrire({
        t: 'run.done',
        le: new Date().toISOString(),
        resume: { ...resume, arret: 'source_incomplete', erreurs: pool.erreurs },
      });
      return { id: identifiant, dossier, resume: { ...resume, arret: 'source_incomplete' } };
    }

    // Un vivier incohérent doit arrêter la campagne AVANT le crawl : crawler 2 000 pages
    // pour un vivier dont 100 % des entités sont exclues ne peut rien produire.
    if (pool.problemes?.length) {
      for (const p of pool.problemes) {
        journal.log('error', `vivier : ${p.code} — ${p.message}`);
      }
      journal.ecrire({
        t: 'stage.done',
        le: new Date().toISOString(),
        etage: 'pool',
        resume: { total: pool.total, admis: pool.admis, problemes: pool.problemes },
      });
      journal.ecrire({
        t: 'run.done',
        le: new Date().toISOString(),
        resume: { ...resume, arret: 'vivier_invalide', problemes: pool.problemes },
      });
      return { id: identifiant, dossier, resume: { ...resume, arret: 'vivier_invalide' } };
    }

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

    // ce qui a déjà été exploré : la campagne s'arrête à ces racines au lieu de refaire
    const registre = chargerRegistre(join(racine, 'projets', slug));
    // En test, le registre du dépôt ferait démarrer la campagne sans aucune graine
    // (« tout est déjà exploré »), donc sans aucun événement à observer.
    const racinesDejaVues =
      process.env.POI_ATLAS_IGNORER_REGISTRE === '1' ? new Set() : racinesVues(registre);
    journal.ecrire({
      t: 'log',
      le: new Date().toISOString(),
      niveau: 'info',
      msg: `sources : ${racinesDejaVues.size} racine(s) déjà explorée(s) — elles seront évitées`,
      run: identifiant,
    });

    // ---- 2. découverte par recherche web
    let graines = pays.graines;
    if (sources.includes('serp')) {
      journal.ecrire({ t: 'stage.start', le: new Date().toISOString(), etage: 'serp', total: 1 });
      const dispo = await serpDisponible(SEARXNG_URL);
      if (!dispo) {
        journal.log('warn', 'moteur de recherche indisponible : graines Wikivoyage seules');
        journal.item('serp', 'moteur indisponible', 0, {});
      } else {
        const { urls, stats } = await grainesDepuisSerp({
          requetes: requetesPour(pays.nom, {
            langues: pays.langues,
            // le numéro de campagne décale les modèles : deux campagnes ne posent pas les
            // mêmes requêtes, sinon elles ramènent les mêmes domaines
            graine: registre.requetes.length,
            dejaPosees: registre.requetes.map((r) => r.requete),
          }),
          cache: join(racine, '.cache', 'serp'),
          delaiMs: 1000,
          parRequete: 20,
          journal,
        });
        resume.serp = stats;
        graines = [...urls.slice(0, 400), ...pays.graines];
        journal.log('info', `recherche : ${stats.retenus} URLs retenues sur ${stats.resultats} résultats`);
        journal.item('serp', `${stats.retenus} graines`, 0, {});
      }
      // on note les requêtes réellement posées : la suivante en cherchera d'autres
      if (Array.isArray(resume.serp?.posees) && resume.serp.posees.length) {
        enregistrerRequetes(registre, resume.serp.posees, { run: identifiant });
        sauverRegistre(registre);
        journal.log('info', `sources : ${resume.serp.posees.length} requête(s) notée(s) comme posées`);
      }
      journal.ecrire({ t: 'stage.done', le: new Date().toISOString(), etage: 'serp', resume: resume.serp ?? {} });
    }

    // ---- 2ter. corpus khmer : Wikipédia en khmer, à partir des sitelinks
    if (pays.langues.some((l) => !['fr', 'en'].includes(l))) {
      const notables = pool.entites
        .filter((e) => e.statut === 'admis')
        .sort((a, b) => (b.sitelinks ?? 0) - (a.sitelinks ?? 0))
        .slice(0, 200)
        .map((e) => e.id)
        .filter((id) => id.startsWith('Q'));

      // la langue locale du projet (km, th…) : les sitelinks correspondants deviennent des
      // graines, faute de Wikivoyage dans cette langue
      const locale = pays.langues.find((l) => !['fr', 'en'].includes(l));
      const kms = await titresLocaux({ ids: notables, langue: locale, cache: join(racine, '.cache', 'pool') });
      if (kms.length) {
        // le domaine suit la **langue demandée** : `km.wikipedia` avec un titre lao renvoyait
        // 404 sur 404 (mesuré : 19 échecs, 0 page collectée au Laos)
        const urls = kms.map((k) => `https://${locale}.wikipedia.org/wiki/${encodeURIComponent(k.titre.replace(/ /g, '_'))}`);
        graines = [...graines, ...urls];
        resume.langue_locale = { langue: locale, articles: urls.length };
        journal.log('info', `corpus ${locale} : ${urls.length} articles Wikipédia ajoutés`);
      } else {
        journal.log('warn', `aucun article en « ${locale} » trouvé pour les entités notables`);
      }
    }

    // ---- 3. collecte, avec arrêt sur saturation mesurée
    const client = creerClient({
      cacheDir: join(racine, '.cache', 'http'),
      delaiParHote,
      surEvenement: (e) => journal.log('warn', `reprise ${e.statut} sur ${e.url}`),
    });
    const corpus = new Map();

    // On suit les entités *notables* (>= 5 éditions Wikipédia), pas les mentions : le long
    // tail des mentions croît indéfiniment, l'ensemble qui décide d'un retour se stabilise.
    const notables = new Set(admisNotables(pool.entites));
    const jalons = [];
    let vues = 0;
    // L'index du vivier est construit ici, avant la collecte, pour compter les citations
    // page par page. Il servait déjà plus tard pour les mentions ; on ne le paie qu'une fois.
    const { construireIndex, trouverMentions } = await import('./gazetteer.mjs');
    const indexVivier = construireIndex(pool.entites.filter((e) => e.statut === 'admis'));
    const indicesPage = (url, texte) => {
      try {
        return trouverMentions(texte, indexVivier).length;
      } catch {
        return 0;
      }
    };

    const suitSaturation = (url, texte) => {
      vues++;
      corpus.set(url, texte);
      if (vues % 100 === 0 && jalons.length < 400) jalons.push({ pages: vues, notables: notables.size });
    };

    const doitArreter = ({ pages: faites }) => {
      const gain = gainSaturation(jalons, faites, saturation.fenetre);
      if (gain === null) return false;
      resume.saturation = { ...(resume.saturation ?? {}), dernier_gain: Number(gain.toFixed(2)), fenetre: saturation.fenetre };
      journal.ecrire({
        t: 'metric',
        le: new Date().toISOString(),
        etage: 'corpus',
        cle: 'saturation',
        valeur: Number(gain.toFixed(2)),
      });
      if (gain < saturation.seuil * 100) {
        journal.log('info', `saturation : +${gain.toFixed(1)} % sur ${saturation.fenetre} pages → arrêt`);
        return true;
      }
      return false;
    };

    const collecte = await explorer({
      graines,
      client,
      journal,
      bornes: { pages: budget, profondeur, parDomaine, delaiParHote },
      fichierEtat: join(dossier, 'crawl-state.json'),
      racinesVues: racinesDejaVues,
      surPage: suitSaturation,
      indicesPage,
      sauverToutes: 10,
      doitArreter,
    });
    // mémoire des sources : la prochaine campagne ne repassera pas par ces racines
    enregistrerExploration(
      registre,
      (collecte.lues ?? []).map((url) => ({ url })),
      { run: identifiant },
    );
    sauverRegistre(registre);

    resume.pages = collecte.pages;
    resume.ecartees = collecte.ecartees;
    resume.arret = collecte.arret;
    resume.saturation = { ...(resume.saturation ?? {}), notables: notables.size, seuil: saturation.seuil * 100 };

    // ---- 4. filtre par le modèle local (optionnel, borné)
    if (ia) {
      journal.ecrire({ t: 'stage.start', le: new Date().toISOString(), etage: 'ia', total: 1 });
      const ta = await import('./ia.mjs');
      if (!(await ta.disponible())) {
        journal.log('warn', 'modèle local indisponible : filtre ignoré');
        journal.item('ia', 'modèle indisponible', 0, {});
      } else {
        // on ne filtre que les pages externes : Wikivoyage et Wikipédia sont nos références
        const aFiltrer = [...corpus.entries()].filter(
          ([url]) => !/wikivoyage\.org|wikipedia\.org|wikimedia\.org/.test(url),
        );
        // Borne explicite : 400 pages en série prennent des heures (mesuré : 60 pages en
        // 40 min). En lots de 4 sur un modèle 4B, 8 requêtes tiennent en 23 s.
        const limite = Math.min(aFiltrer.length, Number(process.env.POI_ATLAS_IA_LIMITE ?? 200));
        // Le parallélisme est mesuré, pas supposé : le bon réglage dépend de la machine.
        // `POI_ATLAS_IA_PARALLELE` reste une prise de contrôle manuelle.
        let parallele = Number(process.env.POI_ATLAS_IA_PARALLELE ?? 0);
        if (!parallele) {
          const calibrage = await ta.calibrer({
            cache: join(racine, '.cache', 'ia-calibrage.json'),
          });
          parallele = calibrage.parallele;
          journal.log(
            'info',
            `modèle : parallélisme ${parallele} (${calibrage.mesure ? 'mesuré' : 'en cache'})` +
              (calibrage.debits ? ` · ${JSON.stringify(calibrage.debits)}` : ''),
          );
        }
        // 1. pré-filtre déterministe : ce qui est sans ambiguïté commercial n'a pas besoin
        //    du modèle. Mesure attendue : −30 à −50 % de pages envoyées.
        let evitees = 0;
        const candidates = [];
        for (const [url, texte] of aFiltrer.slice(0, limite)) {
          const verdict = ta.preFiltre({ url, titre: url, texte });
          if (verdict.garde) {
            candidates.push([url, texte]);
          } else {
            evitees++;
            rejetees++;
            corpus.delete(url);
            journal.log('debug', `écartée sans modèle (${verdict.raison}) : ${url}`);
          }
        }
        journal.log(
          'info',
          `pré-filtre : ${evitees} page(s) écartée(s) sans modèle, ${candidates.length} à examiner`,
        );

        // 2. le modèle, par lots : un prompt par page paie le préambule à chaque fois
        const tailleLot = Number(process.env.POI_ATLAS_IA_LOT ?? 8);
        let vues = 0;
        const lots = [];
        for (let i = 0; i < candidates.length; i += tailleLot) lots.push(candidates.slice(i, i + tailleLot));

        for (let i = 0; i < lots.length; i += parallele) {
          const tranche = lots.slice(i, i + parallele);
          const resultats = await Promise.all(
            tranche.map(async (lotPages) => {
              const pages = lotPages.map(([url, texte]) => ({ url, titre: url, texte }));
              const parUrl = await ta.pertinenceLot(pages);
              if (parUrl) return { pages, parUrl };
              // repli page par page : une réponse de lot invalide ne doit pas perdre le lot
              const un = new Map();
              for (const p of pages) {
                const v = await ta.pertinence(p.titre, p.texte);
                if (v) un.set(p.url, v);
              }
              return { pages, parUrl: un };
            }),
          );
          for (const { pages, parUrl } of resultats) {
            for (const p of pages) {
              const verdict = parUrl.get(p.url);
              if (!verdict) continue; // panne ponctuelle : on ne jette pas la page
              if (verdict.pertinent) gardees++;
              else {
                rejetees++;
                corpus.delete(p.url);
                journal.log('debug', `écartée par le modèle : ${p.url} — ${verdict.raison}`);
              }
            }
            vues += pages.length;
          }
          journal.log('info', `modèle : ${vues}/${candidates.length} pages examinées`);
        }
        resume.ia = { examinees: candidates.length, evitees, gardees, rejetees };
        journal.item('ia', `${gardees} gardées, ${rejetees} écartées`, 0, {});
        journal.log('info', `modèle : ${gardees} pages gardées, ${rejetees} écartées sur ${limite}`);
      }
      journal.ecrire({ t: 'stage.done', le: new Date().toISOString(), etage: 'ia', resume: resume.ia ?? {} });
    }

    // ---- 5. mentions
    journal.ecrire({ t: 'stage.start', le: new Date().toISOString(), etage: 'mentions', total: corpus.size });
    const admis = pool.entites.filter((e) => e.statut === 'admis');
    const { index, taille } = construireIndex(admis);

    const parEntite = new Map();
    for (const [url, texte] of corpus) {
      const mentions = trouverMentions(texte, { index });
      for (const m of mentions) {
        const agg = parEntite.get(m.id) ?? { mentions: 0, domaines: new Set() };
        agg.mentions++;
        // on compte l'éditeur, pas l'hôte : 24 éditions de Wikivoyage = une source
        agg.domaines.add(editeurDe(url) ?? 'local');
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

    // ---- 5bis. lieux cités que le vivier ne connaît pas.
    // On ne demande au modèle que pour les pages que le gazetteer n'a pas expliquées :
    // c'est exactement là qu'il est utile, et cela borne le coût.
    if (ia && corpus.size) {
      const ta = await import('./ia.mjs');
      if (await ta.disponible()) {
        const connus = new Set(admis.map((e) => e.nom));
        const muettes = [...corpus.entries()].filter(([url]) => !parEntite.has(url)).slice(0, 40);
        let trouves = 0;
        for (const [url, texte] of muettes) {
          const lieux = await ta.lieuxHorsVivier(texte.slice(0, 3000), [...connus]);
          if (!lieux?.length) continue;
          for (const l of lieux.slice(0, 5)) {
            // `lieuxHorsVivier` a déjà vérifié l'extrait verbatim ; on ajoute en file de revue,
            // jamais en admission directe
            pool.entites.push({
              id: `modele-${l.nom.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}`,
              nom: l.nom,
              statut: 'a_verifier',
              source: 'modele',
              evidence: { extrait: l.extrait, source_url: url },
            });
            connus.add(l.nom);
            trouves++;
          }
        }
        resume.modele_hors_vivier = trouves;
        journal.log('info', `${trouves} lieu(x) hors vivier proposé(s) par le modèle, en file de revue`);
        journal.item('mentions', `${trouves} hors vivier`, 0, {});
      }
    }

    resume.entites = parEntite.size;
    journal.ecrire({
      t: 'stage.done',
      le: new Date().toISOString(),
      etage: 'mentions',
      resume: { pages: corpus.size, entites: parEntite.size, alias: taille },
    });

    // ---- 6. score, seuils calibrés sur la distribution réelle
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

    // A = premier 15 % des entités citées, B = jusqu'à 60 %. Un seuil absolu ne veut rien
    // dire d'un pays à l'autre ; c'est la distribution qui décide.
    const cites = scores.filter((s) => s.mentions > 0).map((s) => s.score);
    const quantile = (p) => (cites.length ? cites[Math.min(cites.length - 1, Math.floor(cites.length * p))] : 0);

    // Moins de 3 entités citées : la distribution ne dit rien. Sans ce garde-fou, les seuils
    // tombent à 0 et **tout** le vivier passe en tier A — mesuré sur une campagne à 0 mention
    // (1044 entités « A »). On le dit au lieu de publier un classement vide de sens.
    if (cites.length < 3) {
      journal.log(
        'warn',
        `score non significatif : ${cites.length} entité(s) citée(s) — aucun tier n'est attribué`,
      );
      for (const s of scores) {
        journal.ecrire({ t: 'score.item', le: new Date().toISOString(), id: s.id, nom: s.nom, score: s.score, tier: 'C' });
        resume.tiers.C++;
      }
      journal.ecrire({
        t: 'stage.done',
        le: new Date().toISOString(),
        etage: 'score',
        resume: { ...resume.tiers, seuils: null, significatif: false },
      });
      return { id: identifiant, dossier, resume: { ...resume, significatif: false } };
    }

    const seuils = { A: Number(quantile(0.15).toFixed(1)), B: Number(quantile(0.6).toFixed(1)) };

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

    writeFileSync(
      join(dossier, 'campagne.json'),
      JSON.stringify({ ...resume, seuils, pages: budget, profondeur, sources, ia }, null, 1),
    );

    journal.ecrire({ t: 'run.done', le: new Date().toISOString(), resume });
    journal.log('info', `campagne terminée : ${resume.pages} pages, ${resume.entites} entités citées`);
    return { id: identifiant, dossier, resume };
  } catch (e) {
    journal.log('error', `campagne interrompue : ${e.message}`);
    journal.ecrire({ t: 'run.done', le: new Date().toISOString(), resume: { ...resume, erreur: e.message } });
    throw e;
  }
}
