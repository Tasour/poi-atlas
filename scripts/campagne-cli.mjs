#!/usr/bin/env node
/**
 * scripts/campagne-cli.mjs — lance une campagne dans son **propre processus**.
 *
 * Pourquoi détaché : une campagne dure des heures, et le poste de pilotage peut être
 * redémarré (mise à jour, `systemctl restart`). Tant qu'elle vivait dans le processus du
 * serveur, un redémarrage la tuait — vérifié à la dure.
 *
 *   node scripts/campagne-cli.mjs '{"slug":"cambodge","pages":6000}'
 */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lancerCampagne } from '../tools/campagne.mjs';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..');

const options = JSON.parse(process.argv[2] ?? '{}');
const { racine = RACINE, ...reste } = options;

try {
  const r = await lancerCampagne({ racine, ...reste });

  // L'itinéraire se calcule dans la foulée : c'est une conséquence de la collecte, pas une
  // action séparée. S'il échoue (Valhalla éteint), la campagne reste terminée — on ne perd
  // pas deux heures de collecte pour un routeur absent.
  try {
    const { disponible } = await import('../tools/routage.mjs');
    if (process.env.POI_ATLAS_SANS_ITINERAIRE === '1') {
      console.log('itinéraire non calculé : désactivé (POI_ATLAS_SANS_ITINERAIRE)');
      throw { sauterItineraire: true };
    }
    const etat = await disponible();
    if (etat) {
      const { execFileSync } = await import('node:child_process');
      execFileSync(process.execPath, ['scripts/itineraire.mjs', '--max', '45'], {
        cwd: racine,
        stdio: 'inherit',
        timeout: 20 * 60 * 1000,
      });
      console.log('itinéraire calculé');
    } else {
      console.log('itinéraire non calculé : Valhalla injoignable');
    }
  } catch (e) {
    if (e?.sauterItineraire) {
      // rien à faire : le calcul d'itinéraire est désactivé pour ce run
    } else
    console.error(`itinéraire non calculé : ${e.message}`);
  }

  console.log(`campagne ${r.id} terminée : ${r.resume.pages} pages, ${r.resume.entites} entités`);
  process.exit(0);
} catch (e) {
  console.error(`campagne interrompue : ${e.message}`);
  process.exit(1);
}
