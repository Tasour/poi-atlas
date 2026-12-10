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
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { Journal, idDeRun } from './events.mjs';
import { ajouterDecision, etatArbitrage, lireDecisions } from './decisions.mjs';
import { lancerRun } from './runner.mjs';
import { projeter } from '../build/console.mjs';
import { MIME, resoudre } from '../scripts/serve.mjs';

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

function listerRuns(dossierRuns) {
  const dir = dossierRuns;
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((n) => existsSync(join(dir, n, 'events.jsonl')))
    .sort()
    .reverse()
    .map((id) => {
      const evenements = lireJournal(dossierRuns, id);
      const etat = projeter(evenements ?? []);
      return {
        id,
        slug: etat.run.slug,
        etat: etat.run.etat,
        debut: etat.run.debut,
        fin: etat.run.fin,
        pages: etat.compteurs.pages,
        poi: etat.compteurs.poi,
        erreurs: etat.compteurs.erreurs,
      };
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
      const evenements = lireJournal(RACINE_RUNS, id);
      if (!evenements) return json(res, 404, { erreur: `run inconnu : ${id}` });
      return json(res, 200, projeter(evenements));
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

      const depuis = Number(req.headers['last-event-id'] ?? 0) || 0;
      const envoi = (e, seq) => {
        res.write(`id: ${seq}\ndata: ${JSON.stringify(e)}\n\n`);
      };

      // rattrapage : tout ce qui a été écrit avant la connexion
      const existants = lireJournal(RACINE_RUNS, id) ?? [];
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
    const corps = readFileSync(trouve.chemin);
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
