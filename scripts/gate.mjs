#!/usr/bin/env node
/**
 * gate.mjs — la porte. Rien ne se ferme sans elle.
 *
 *   --lane=fast   docs + registre + contrats + tests unitaires        (< 90 s)
 *   --lane=full   la même chose, plus tard : e2e, visuel, budgets     (< 6 min)
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { checkDocs } from './check-docs.mjs';
import { checkRegistry } from './check-registry.mjs';
import { validateMaster } from './validate.mjs';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..');
const lane = (process.argv.find((a) => a.startsWith('--lane=')) ?? '--lane=fast').split('=')[1];

const resultats = [];
const noter = (nom, ok, detail = '') => {
  resultats.push({ nom, ok, detail });
  console.log(`${ok ? '✓' : '✗'} ${nom}${detail ? ' — ' + detail : ''}`);
};

// 1. documentation
{
  const { ok, errors } = checkDocs(RACINE);
  noter('docs', ok, ok ? '' : `${errors.length} problème(s)`);
  for (const e of errors) console.error(`   ${e.fichier} — ${e.message}`);
}

// 2. registre de features
{
  const { ok, errors, registre } = checkRegistry(RACINE);
  const n = registre?.features?.length ?? 0;
  const done = registre?.features?.filter((f) => f.statut === 'done').length ?? 0;
  noter('registre', ok, ok ? `${done}/${n} testées` : `${errors.length} problème(s)`);
  if (!ok) for (const e of errors) console.error(`   ${e.id} — ${e.message}`);
}

// 3. contrats sur les fixtures
{
  const fixtures = ['fixtures/master-15.json'].filter((f) => existsSync(join(RACINE, f)));
  let ok = fixtures.length > 0;
  const details = [];
  for (const f of fixtures) {
    const doc = JSON.parse(readFileSync(join(RACINE, f), 'utf8'));
    const r = validateMaster(doc);
    if (!r.ok) {
      ok = false;
      details.push(`${f}: ${r.errors.length} erreur(s)`);
      for (const e of r.errors) console.error(`   [${e.rule}] ${e.path} — ${e.message}`);
    } else {
      details.push(`${f}: ${doc.pois.length} POI`);
    }
  }
  noter('contrats', ok, details.join(' · '));
}

/** Lance une suite de tests et rapporte le compte. */
function lancer(nom, chemins, options = []) {
  const r = spawnSync(process.execPath, ['--test', ...options, ...chemins], {
    cwd: RACINE,
    encoding: 'utf8',
    stdio: 'pipe',
  });
  const sortie = (r.stdout ?? '') + (r.stderr ?? '');
  const nb = (motif) => new RegExp(`^(?:# |ℹ )${motif} (\\d+)$`, 'm').exec(sortie)?.[1] ?? '?';
  const ok = r.status === 0;
  noter(nom, ok, `${nb('pass')} réussis, ${nb('fail')} échoués`);
  if (!ok) console.error(sortie.split('\n').slice(-40).join('\n'));
}

// 4. tests purs, en parallèle
lancer('tests', ['tests/unit', 'tests/contract', 'tests/golden', 'tests/budgets']);

// 5. tests navigateur, sérialisés : deux Chromium en parallèle rendent le gate instable,
//    et un gate instable finit par être ignoré.
if (lane === 'full' || lane === 'fast') {
  // --test-force-exit : un serveur de test fermé peut laisser une socket keep-alive
  // d'undici ouverte, et le processus ne rend jamais la main (mesuré sur le test mosaïque).
  // Le drapeau ne saute aucune assertion : il force la sortie une fois le rapport écrit.
  // POI_ATLAS_POOL_HORS_LIGNE : les campagnes lancées par les tests ne doivent pas passer
  // des minutes à interroger Wikidata — le test vérifie le flux, pas la couverture réseau.
  process.env.POI_ATLAS_POOL_HORS_LIGNE = process.env.POI_ATLAS_POOL_HORS_LIGNE ?? '1';
  // l'itinéraire appelle Valhalla : un test qui lance une campagne n'a pas à attendre un
  // routeur, ni à le voir absent selon que le conteneur tourne ou non
  process.env.POI_ATLAS_SANS_ITINERAIRE = process.env.POI_ATLAS_SANS_ITINERAIRE ?? '1';
  process.env.POI_ATLAS_IGNORER_REGISTRE = process.env.POI_ATLAS_IGNORER_REGISTRE ?? '1';
  lancer('navigateur', ['tests/e2e', 'tests/visual'], ['--test-concurrency=1', '--test-force-exit']);
}

const echecs = resultats.filter((r) => !r.ok);
console.log('');
if (echecs.length === 0) {
  console.log(`gate(${lane}) — vert`);
  process.exit(0);
} else {
  console.log(`gate(${lane}) — ${echecs.length} étape(s) en échec : ${echecs.map((e) => e.nom).join(', ')}`);
  process.exit(1);
}
