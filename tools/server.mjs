/**
 * tools/server.mjs — console d'acquisition : serveur local.
 *
 * Sert le dépôt (donc /app/, /data/, /console/) et expose :
 *   GET  /api/runs              liste des runs, avec un résumé
 *   GET  /api/events?run=…      journal complet (le client le rejoue à sa vitesse)
 *   GET  /api/state?run=…       projection à l'instant présent
 *   GET  /events?run=…          SSE live, reprise par Last-Event-ID
 *   POST /run                   démarre un run simulé
 *
 * Outil local : rien de tout cela n'est publié.
 */
import { createServer } from 'node:http';
import { mkdirSync, writeFileSync } from 'node:fs';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { Journal, idDeRun } from './events.mjs';
import { ajouterDecision, etatArbitrage, lireDecisions } from './decisions.mjs';
import { lancerCampagne, PAYS } from './campagne.mjs';
import { spawn } from 'node:child_process';
import { lancerRun } from './runner.mjs';
import { projeter } from '../app/js/projection.mjs';
import { MIME, resoudre } from '../scripts/serve.mjs';
import { listerSlugs, lireProjet, resumeTuile, validerProjet, ecrireProjet } from './projets.mjs';

/** Projections réutilisées tant que le journal n'a pas bougé. */
const cacheProjections = new Map();

/** Journaux vivants, par identifiant de run. */
const journaux = new Map();

function lireJournal(dossierRuns, id) {
  const fichier = join(dossierRuns, id, 'events.jsonl');
  if (!existsSync(fichier)) return null;
  return readFileSync(fichier, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l, i) => ({ ...JSON.parse(l), _seq: i + 1 }));
}

/**
 * Projection d'un run, réutilisée tant que le journal n'a pas bougé.
 *
 * Mesure : `/api/runs` projetait **tous** les journaux à chaque appel — dont un de 3 Mo —
 * et l'ouverture de la console prenait 24 secondes. Le cache est la correction, pas un
 * allègement de l'affichage.
 */
function projectionDe(dossierRuns, id) {
  const fichier = join(dossierRuns, id, 'events.jsonl');
  if (!existsSync(fichier)) return null;
  const st = statSync(fichier);
  const cle = `${id}:${st.size}:${st.mtimeMs}`;
  const cache = cacheProjections.get(cle);
  if (cache) return { evenements: cache.evenements, projection: cache.projection };

  const evenements = lireJournal(dossierRuns, id);
  if (!evenements) return null;
  const projection = projeter(evenements);
  cacheProjections.set(cle, { evenements, projection });
  if (cacheProjections.size > 32) cacheProjections.delete(cacheProjections.keys().next().value);
  return { evenements, projection };
}

function listerRuns(dossierRuns) {
  const dir = dossierRuns;
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((n) => existsSync(join(dir, n, 'events.jsonl')))
    .sort()
    .reverse()
    .map((id) => {
      const lu = projectionDe(dossierRuns, id);
      const evenements = lu?.evenements ?? [];
      const etat = lu?.projection ?? projeter([]);
      // Une campagne tuée (crash, redémarrage, SIGKILL) reste « en cours » pour toujours,
      // et bloque la relance du projet. On la déclare interrompue après 15 min de silence.
      let etatRun = etat.run.etat;
      if (etatRun === 'en cours') {
        const f = join(dir, id, 'events.jsonl');
        const age = (Date.now() - statSync(f).mtimeMs) / 60000;
        const termine = (evenements ?? []).some((e) => e.t === 'run.done');
        if (!termine && age > 15) etatRun = 'interrompu';
      }
      return {
        id,
        slug: etat.run.slug,
        etat: etatRun,
        debut: etat.run.debut,
        fin: etat.run.fin,
        pages: etat.compteurs.pages,
        poi: etat.compteurs.poi,
        erreurs: etat.compteurs.erreurs,
        // l'étage en cours et l'âge du dernier événement : de quoi savoir si ça avance
        // sans ouvrir le dashboard
        etage: (etat.etages ?? []).find((e) => e.etat === 'en cours')?.id ?? null,
        dernier: (evenements ?? []).at(-1)?.le ?? null,
      };
    });
}

/** Corps JSON d'une requête, borné : une requête locale ne doit pas pouvoir tout avaler. */
function lireCorps(req, limite = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let taille = 0;
    const morceaux = [];
    req.on('data', (m) => {
      taille += m.length;
      if (taille > limite) {
        reject(new Error('corps trop volumineux'));
        req.destroy();
        return;
      }
      morceaux.push(m);
    });
    req.on('end', () => {
      const texte = Buffer.concat(morceaux).toString('utf8');
      if (!texte.trim()) return resolve({});
      try {
        resolve(JSON.parse(texte));
      } catch {
        reject(new Error('corps JSON invalide'));
      }
    });
    req.on('error', reject);
  });
}

const json = (res, code, corps) => {
  const texte = JSON.stringify(corps);
  res.writeHead(code, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(texte),
  });
  res.end(texte);
};

export function lancerServeur({ racine, port = 4173, host = '127.0.0.1', dossierRuns = null } = {}) {
  const RACINE_RUNS = dossierRuns ?? join(racine, 'runs');
  const serveur = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', `http://${host}`);

    if (url.pathname === '/api/projets' && req.method === 'GET') {
      const projets = listerSlugs(racine).map((slug) => {
        const projet = lireProjet(racine, slug);
        const dossierMeta = join(racine, 'data', slug, 'meta.json');
        const meta = existsSync(dossierMeta) ? JSON.parse(readFileSync(dossierMeta, 'utf8')) : null;
        // le certificat du **pays de la tuile**, pas `data/certificat.json` (celui du dernier
        // calculé) : le Laos, vert sur ses quatre conditions bloquantes, s'affichait « partiel »
        // avec la mention « certificat absent ».
        const certFichier = join(racine, 'data', slug, 'certificat.json');
        const cert = existsSync(certFichier) ? JSON.parse(readFileSync(certFichier, 'utf8')) : null;
        const runs = listerRuns(RACINE_RUNS).filter((r) => r.id.endsWith(`-${slug}`));
        // la photo de couverture vient du manifeste de la destination, pas de la fiche
        const manifeste = join(racine, 'data', 'destinations.json');
        const cover = existsSync(manifeste)
          ? (JSON.parse(readFileSync(manifeste, 'utf8')).destinations ?? []).find((d) => d.slug === slug)?.cover ?? null
          : null;
        return {
          ...resumeTuile(projet, { campagnes: runs, certificat: cert, meta }),
          cover,
          presets: projet.presets,
        };
      });
      return json(res, 200, { projets, mode: 'local' });
    }

    // « Malaisie » → fiche complète : le formulaire ne demande plus qu'un nom
    if (url.pathname === '/api/resoudre' && req.method === 'POST') {
      const corps = await lireCorps(req);
      const { resoudreDestination } = await import('./destination.mjs');
      const r = await resoudreDestination(corps.nom, {
        cache: join(racine, '.cache', 'nominatim'),
      });
      // l'API expose la bbox comme un tableau : le client ne doit pas connaître la forme
      // interne de la résolution (mesuré : « object is not iterable » côté formulaire)
      if (!r.ok) return json(res, 422, r);
      return json(res, 200, {
        ok: true,
        slug: r.slug,
        nom: r.nom,
        nom_en: r.nom_en,
        pays_qid: r.pays_qid,
        langues: r.langues,
        bbox: r.bbox.bbox,
        bbox_source: r.bbox.source,
        source: r.source,
      });
    }

    if (url.pathname === '/api/projets' && req.method === 'POST') {
      const corps = await lireCorps(req);
      const projet = {
        slug: String(corps.slug ?? '').toLowerCase().replace(/[^a-z0-9-]/g, '-').slice(0, 40),
        nom: corps.nom,
        pays_qid: corps.pays_qid,
        bbox: corps.bbox,
        langues: corps.langues,
        devise: corps.devise ?? null,
        genere_le: new Date().toISOString().slice(0, 10),
        unesco: [],
        transport: { aeroports: [], hubs: [], couverture: 'absente' },
        presets: corps.presets ?? {},
      };
      const v = validerProjet(projet);
      if (!v.ok) return json(res, 400, { erreurs: v.erreurs });
      if (lireProjet(racine, projet.slug)) return json(res, 409, { erreur: 'ce projet existe déjà' });
      ecrireProjet(racine, projet);
      return json(res, 201, { projet });
    }

    if (url.pathname === '/api/health') {
      return json(res, 200, {
        ok: true,
        mode: 'local',
        version: process.env.npm_package_version ?? '0',
        destinations: listerSlugs(racine).map((slug) => {
          const p = lireProjet(racine, slug);
          return { slug, nom: p?.nom ?? slug, bbox: p?.bbox ?? null };
        }),
        modele: await (async () => {
          try {
            const { disponible, MODELE } = await import('./ia.mjs');
            return { nom: MODELE, disponible: await disponible() };
          } catch {
            return { nom: null, disponible: false };
          }
        })(),
        moteur: process.env.SEARXNG_URL ?? null,
        recherche: await (async () => {
          try {
            const { disponible, SEARXNG_URL: U } = await import('./serp.mjs');
            return { url: U, disponible: await disponible(U) };
          } catch {
            return { url: null, disponible: false };
          }
        })(),
      });
    }

    if (url.pathname === '/api/runs') {
      return json(res, 200, { runs: listerRuns(RACINE_RUNS) });
    }

    if (url.pathname === '/api/events') {
      const id = url.searchParams.get('run');
      const evenements = lireJournal(RACINE_RUNS, id);
      if (!evenements) return json(res, 404, { erreur: `run inconnu : ${id}` });
      return json(res, 200, { run: id, evenements });
    }

    if (url.pathname === '/api/decisions') {
      const id = url.searchParams.get('run');
      const dossierRun = join(RACINE_RUNS, id);
      if (!existsSync(dossierRun)) return json(res, 404, { erreur: `run inconnu : ${id}` });
      const evenements = lireJournal(RACINE_RUNS, id) ?? [];
      const cas = projeter(evenements).revue.cas;
      return json(res, 200, { run: id, ...etatArbitrage(dossierRun, cas), lignes: lireDecisions(dossierRun) });
    }

    if (url.pathname === '/api/state') {
      const id = url.searchParams.get('run');
      const fichier = join(RACINE_RUNS, id, 'events.jsonl');
      if (!existsSync(fichier)) return json(res, 404, { erreur: `run inconnu : ${id}` });

      // Un journal de 3 Mo reparsé à chaque requête coûte cher pour rien : la projection est
      // réutilisée tant que le fichier n'a pas bougé (taille + mtime).
      const lu = projectionDe(RACINE_RUNS, id);
      if (!lu) return json(res, 404, { erreur: `run inconnu : ${id}` });
      return json(res, 200, lu.projection);
    }

    // Historique : une ligne par run, pour choisir un run dans le dashboard et comparer
    // deux campagnes. Lu à la volée, sans base : chaque run porte déjà son résumé final.
    if (url.pathname === '/api/historique') {
      try {
        const dossiers = readdirSync(RACINE_RUNS, { withFileTypes: true })
          .filter((d) => d.isDirectory())
          .map((d) => d.name)
          .sort()
          .reverse();
        const lignes = [];
        for (const id of dossiers.slice(0, 40)) {
          const fichier = join(RACINE_RUNS, id, 'events.jsonl');
          if (!existsSync(fichier)) continue;
          let pages = 0;
          let tiers = null;
          let fin = null;
          let arret = null;
          const lu = readFileSync(fichier, 'utf8');
          for (const ligne of lu.split('\n')) {
            if (!ligne) continue;
            let e;
            try {
              e = JSON.parse(ligne);
            } catch {
              continue;
            }
            // une page collectée est un `crawl.item` réussi, ou un `item.done` de corpus
            if (e.t === 'crawl.item' && e.statut === 'ok') pages += 1;
            if (e.t === 'item.done' && e.etage === 'corpus' && e.statut === 'ok' && !String(e.id ?? '').startsWith('http')) pages += 1;
            if (e.t === 'stage.done' && e.etage === 'score') {
              tiers = { A: e.resume?.A ?? 0, B: e.resume?.B ?? 0, C: e.resume?.C ?? 0 };
              if (e.resume?.significatif === false) arret = 'score non significatif';
            }
            if (e.t === 'run.done') {
              fin = e.le;
              arret = e.resume?.arret ?? arret;
            }
          }
          lignes.push({
            id,
            slug: id.replace(/^[0-9]{8}T[0-9]{6}-/, ''),
            pages,
            tiers,
            fin,
            arret,
          });
        }
        return json(res, 200, { runs: lignes });
      } catch (e) {
        return json(res, 500, { erreur: String(e.message ?? e) });
      }
    }

    // Séries temporelles : calculées ici, une fois, avec leurs invariants. Le client ne
    // parcourt jamais 5 000 événements pour dessiner quatre courbes.
    if (url.pathname === '/api/series') {
      const id = url.searchParams.get('run');
      const fichier = join(RACINE_RUNS, id, 'events.jsonl');
      if (!existsSync(fichier)) return json(res, 404, { erreur: `run inconnu : ${id}` });
      try {
        const { construireSeries, verifierSeries, diagnostiquer } = await import('./series.mjs');
        const evenements = readFileSync(fichier, 'utf8')
          .split('\n')
          .filter(Boolean)
          .map((l) => JSON.parse(l));
        const budget = Number(url.searchParams.get('budget')) || null;
        const plafond = Number(url.searchParams.get('plafond')) || null;
        const doc = construireSeries(evenements, { budget, plafondDomaine: plafond });
        const invalides = verifierSeries(doc);
        const projection = projectionDe(RACINE_RUNS, id)?.projection ?? {};
        return json(res, 200, {
          ...doc,
          serie_invalide: invalides,
          diagnostics: diagnostiquer(doc, { tiers: projection.compteurs?.tiers ?? null }),
        });
      } catch (e) {
        return json(res, 500, { erreur: String(e.message ?? e) });
      }
    }

    if (url.pathname === '/events') {
      const id = url.searchParams.get('run');
      const fichier = join(RACINE_RUNS, id, 'events.jsonl');
      if (!existsSync(fichier)) return json(res, 404, { erreur: `run inconnu : ${id}` });

      res.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-store',
        connection: 'keep-alive',
        'x-accel-buffering': 'no',
      });
      res.write(': connecté\n\n');

      const veutTout = url.searchParams.get('depuis') === 'debut';
      const depuisEntete = Number(req.headers['last-event-id'] ?? 0) || 0;
      const envoi = (e, seq) => {
        res.write(`id: ${seq}\ndata: ${JSON.stringify(e)}\n\n`);
      };

      // Mesure : le journal d'un run de 1 673 pages fait 13 188 événements. Les rejouer
      // tous à l'ouverture faisait geler la console (un rendu par message). Par défaut on
      // démarre donc à la fin ; `?depuis=debut` reste disponible pour le mode rejeu.
      const existants = lireJournal(RACINE_RUNS, id) ?? [];
      const depuis = Math.max(
        depuisEntete,
        veutTout ? 0 : Math.max(0, existants.length - 200),
      );
      for (const e of existants) if (e._seq > depuis) envoi(e, e._seq);

      // puis deux sources possibles : le journal vivant, ou la fin de fichier
      const vivant = journaux.get(id);
      let desabonner = () => {};
      let minuteur = null;

      if (vivant) {
        let dernier = existants.length;
        desabonner = vivant.abonner((e) => envoi(e, ++dernier));
      } else if (projeter(existants).run.etat === 'en cours') {
        let dernier = existants.length;
        minuteur = setInterval(() => {
          const tous = lireJournal(RACINE_RUNS, id) ?? [];
          for (const e of tous) if (e._seq > dernier) envoi(e, (dernier = e._seq));
        }, 500);
      }

      const battement = setInterval(() => res.write(': battement\n\n'), 15000);
      req.on('close', () => {
        clearInterval(battement);
        if (minuteur) clearInterval(minuteur);
        desabonner();
      });
      return;
    }

    if (url.pathname === '/decision' && req.method === 'POST') {
      let corps = '';
      for await (const morceau of req) corps += morceau;
      let d = {};
      try {
        d = JSON.parse(corps || '{}');
      } catch {
        return json(res, 400, { erreur: 'corps JSON invalide' });
      }
      if (!d.run) return json(res, 400, { erreur: 'run manquant' });
      const dossierRun = join(RACINE_RUNS, d.run);
      if (!existsSync(join(dossierRun, 'events.jsonl'))) {
        return json(res, 404, { erreur: `run inconnu : ${d.run}` });
      }
      const r = ajouterDecision(dossierRun, { cas: d.cas, action: d.action, motif: d.motif });
      return json(res, r.ecrit ? 201 : 200, r);
    }

    // lancement d'une vraie campagne : dans un processus DÉTACHÉ, pour qu'un redémarrage
    // du poste de pilotage ne tue pas une collecte de deux heures
    if (url.pathname === '/campagne' && req.method === 'POST') {
      let corps = '';
      for await (const morceau of req) corps += morceau;
      let o = {};
      try {
        o = JSON.parse(corps || '{}');
      } catch {
        return json(res, 400, { erreur: 'corps JSON invalide' });
      }
      const slug = o.slug ?? 'cambodge';
      // la source de vérité est la fiche projet, plus la constante PAYS
      if (!lireProjet(racine, slug)) {
        return json(res, 400, { erreur: `projet inconnu : ${slug} — crée projets/${slug}/projet.json` });
      }

      // une seule campagne active par projet : deux collectes simultanées se disputent le
      // même CPU, le même Nominatim et le même Ollama
      const dejaEnCours = listerRuns(RACINE_RUNS).find(
        (r) => r.etat === 'en cours' && r.id.endsWith(`-${slug}`),
      );
      if (dejaEnCours) {
        return json(res, 409, {
          erreur: `campagne en cours pour ${slug} (${dejaEnCours.pages} pages) — attends la fin ou arrête-la`,
          run: dejaEnCours.id,
        });
      }

      const id = idDeRun(slug);
      const dossier = join(RACINE_RUNS, id);
      mkdirSync(dossier, { recursive: true });

      const options = {
        racine,
        runsDir: RACINE_RUNS,
        slug,
        pages: Math.min(6000, Number(o.pages) || 60),
        profondeur: Math.min(3, Number(o.profondeur) || 2),
        parDomaine: Math.min(200, Number(o.parDomaine) || 40),
        delaiParHote: Number(o.delaiParHote ?? 250),
        sources: Array.isArray(o.sources) && o.sources.length ? o.sources : ['wikidata', 'overpass'],
        ia: Boolean(o.ia),
        plafond: Math.min(6000, Number(o.plafond) || 6000),
        id,
      };

      // Une seule campagne lourde à la fois : le modèle local, Valhalla et le réseau sont
      // partagés. Deux campagnes en parallèle se disputent le même GPU et le même Nominatim.
      const enCours = listerRuns(RACINE_RUNS).filter((r) => r.etat === 'en cours');
      if (enCours.length) {
        return json(res, 409, {
          erreur: 'une campagne est déjà en cours',
          details: enCours.map((r) => ({ id: r.id, pages: r.pages, depuis: r.debut })),
        });
      }

      const enfant = spawn(process.execPath, ['scripts/campagne-cli.mjs', JSON.stringify(options)], {
        cwd: racine,
        detached: true,
        stdio: 'ignore',
      });
      enfant.unref();

      // une ligne d'attente tout de suite, pour que la console ait un journal à suivre
      setTimeout(() => {
        if (!existsSync(join(dossier, 'events.jsonl'))) {
          mkdirSync(dossier, { recursive: true });
          writeFileSync(join(dossier, 'events.jsonl'), '');
        }
      }, 100);

      return json(res, 201, { id, pages: options.pages, slug, detache: true, pid: enfant.pid });
    }

    if (url.pathname === '/publier' && req.method === 'POST') {
      let corps = '';
      for await (const morceau of req) corps += morceau;
      let o = {};
      try {
        o = JSON.parse(corps || '{}');
      } catch {
        return json(res, 400, { erreur: 'corps JSON invalide' });
      }
      const run = o.run;
      const journal = run ? journaux.get(run) : null;
      if (!run || !journal) return json(res, 400, { erreur: 'run inconnu' });

      // Le slug vient de l'identifiant du run : publier la Thaïlande doit construire
      // `projets/thailande/master.json`, pas `src/master.json` (Cambodge) — sinon la tuile
      // thaïlandaise ne change jamais.
      const slugPublie = run.replace(/^[0-9]{8}T[0-9]{6}-/, '');
      const masterProjet = join(racine, 'projets', slugPublie, 'master.json');
      const masterSource = existsSync(masterProjet)
        ? join('projets', slugPublie, 'master.json')
        : 'src/master.json';

      journal.log('info', `publication : ${slugPublie} — production du master (toutes les entités admises)`);
      const etapes = [
        ['produire', ['scripts/produire.mjs', '--run', run, '--all']],
        ['build', ['scripts/build.mjs', '--master', masterSource]],
        ['certificat', ['scripts/certificat.mjs', '--run', run]],
      ];
      journal.ecrire({ t: 'publication.start', le: new Date().toISOString(), run, etapes: etapes.map(([n]) => n) });

      (async () => {
        for (const [nom, args] of etapes) {
          journal.log('info', `${nom} — démarrage`);
          const code = await new Promise((resolve) => {
            const p = spawn(process.execPath, args, { cwd: racine });
            const lire = (flux) => (bloc) => {
              for (const ligne of String(bloc).split('\n')) {
                if (ligne.trim()) journal.log(ligne.startsWith('✗') ? 'error' : 'info', `[${nom}] ${ligne.trim()}`);
              }
            };
            p.stdout.on('data', lire());
            p.stderr.on('data', lire());
            p.on('close', resolve);
          });
          journal.log(code === 0 ? 'info' : 'error', `${nom} — terminé (code ${code})`);
          if (code !== 0) break;
        }
        journal.ecrire({ t: 'publication.done', le: new Date().toISOString(), run, ok: true });
        journal.log('info', 'publication terminée');
      })();

      return json(res, 202, { ok: true, run });
    }

    if (url.pathname === '/run' && req.method === 'POST') {
      let corps = '';
      for await (const morceau of req) corps += morceau;
      let options = {};
      try {
        options = corps ? JSON.parse(corps) : {};
      } catch {
        return json(res, 400, { erreur: 'corps JSON invalide' });
      }
      // Le run ne doit PAS bloquer la réponse : la console veut l'identifiant tout de
      // suite pour s'abonner au flux. On crée le journal avant, puis on rend la main.
      const id = idDeRun(options.slug ?? 'cambodge');
      const fichier = join(RACINE_RUNS, id, 'events.jsonl');
      let journal;
      try {
        journal = new Journal({ fichier });
      } catch (e) {
        return json(res, 500, { erreur: e.message });
      }
      journaux.set(id, journal);
      lancerRun({
        racine,
        dossierRuns: RACINE_RUNS,
        id,
        journal,
        slug: options.slug ?? 'cambodge',
        graine: options.graine ?? 42,
        volume: options.volume ?? 1,
        acceleration: options.acceleration ?? 1,
        latenceFixe: options.latenceFixe ?? null,
      })
        .then(() => journal.ecrire({ t: 'log', le: new Date().toISOString(), niveau: 'info', msg: 'run terminé' }))
        .catch((e) => {
          journaux.delete(id);
          console.error(`run ${id} interrompu :`, e.message);
        });
      return json(res, 201, { id });
    }

    // statique
    const trouve = await resoudre(url.pathname);
    if (!trouve) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      return res.end('404 — ' + url.pathname);
    }
    let corps = readFileSync(trouve.chemin);
    // en mode pilotage, la page doit savoir qu'elle peut appeler l'API : le drapeau est
    // injecté ici, pas deviné par une sonde qui laisserait un 404 dans la console
    if (trouve.chemin.endsWith('.html')) {
      const texte = corps.toString('utf8').replace('<head>', '<head>\n    <script>window.__POI_ATLAS_LOCAL__=true;</script>');
      corps = Buffer.from(texte, 'utf8');
    }
    res.writeHead(200, {
      'content-type': MIME[trouve.chemin.slice(trouve.chemin.lastIndexOf('.'))] ?? 'application/octet-stream',
      'content-length': corps.length,
      'cache-control': 'no-store',
    });
    res.end(corps);
  });

  return new Promise((resolve) => {
    serveur.listen(port, host, () => {
      const { port: p } = serveur.address();
      resolve({
        url: `http://${host}:${p}`,
        port: p,
        journaux,
        fermer: () =>
          new Promise((r) => {
            serveur.closeAllConnections?.();
            serveur.close(r);
          }),
      });
    });
  });
}
