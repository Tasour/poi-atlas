/**
 * tools/decisions.mjs — journal des arbitrages humains.
 *
 * Append-only, une ligne par décision, et **idempotent** : réémettre la même décision
 * pour le même cas n'écrit rien. Un double clic ne doit pas polluer la trace.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { validateWith } from '../scripts/validate.mjs';
import { ACTIONS_REVUE, rejouerDecisions } from '../app/js/projection.mjs';

export const cheminDecisions = (dossierRun) => join(dossierRun, 'decisions.jsonl');

export function lireDecisions(dossierRun) {
  const fichier = cheminDecisions(dossierRun);
  if (!existsSync(fichier)) return [];
  return readFileSync(fichier, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l));
}

/**
 * Ajoute une décision si elle apporte quelque chose.
 * @returns {{ecrit: boolean, raison?: string, decision?: object}}
 */
export function ajouterDecision(dossierRun, { cas, action, motif = null }) {
  if (typeof cas !== 'string' || !cas) return { ecrit: false, raison: 'cas manquant' };
  if (!ACTIONS_REVUE.includes(action)) return { ecrit: false, raison: `action inconnue : ${action}` };

  const decision = { cas, action, le: new Date().toISOString() };
  if (motif) decision.motif = motif;

  const { ok, errors } = validateWith('decisions.schema.json', decision);
  if (!ok) return { ecrit: false, raison: errors[0]?.message ?? 'décision invalide' };

  const existantes = lireDecisions(dossierRun);
  const actuelle = rejouerDecisions(existantes).get(cas);
  if (actuelle && actuelle.action === action) {
    // même arbitrage déjà enregistré : on n'ajoute rien
    return { ecrit: false, raison: 'déjà décidé', decision };
  }

  mkdirSync(dirname(cheminDecisions(dossierRun)), { recursive: true });
  appendFileSync(cheminDecisions(dossierRun), JSON.stringify(decision) + '\n');
  return { ecrit: true, decision };
}

/** État d'arbitrage d'un run : décisions par cas et cas restants. */
export function etatArbitrage(dossierRun, cas) {
  const lignes = lireDecisions(dossierRun);
  const parCas = rejouerDecisions(lignes);
  return {
    decisions: Object.fromEntries(parCas),
    arbitres: parCas.size,
    restants: cas.filter((c) => !parCas.has(c.id)).map((c) => c.id),
    total: cas.length,
  };
}
