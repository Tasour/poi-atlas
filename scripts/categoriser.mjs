/**
 * scripts/categoriser.mjs — reclasse les POI dans les catégories existantes.
 *
 * Le problème mesuré : 608 POI sur 830 tombent en « patrimoine », parce que la règle
 * actuelle ne reconnaît qu'une poignée de mots dans le nom. Un temple khmer sans le mot
 * « wat » n'est pas un temple pour une expression régulière.
 *
 * Le modèle local (qwen3:4b) lit le nom **et** le début du résumé Wikipédia, et rend une
 * catégorie parmi celles que le schéma autorise déjà. Aucune migration : la liste est
 * celle du schéma (`temple`, `site_archeo`, `nature`, `musee`, `point_de_vue`, `ville`,
 * `marche`, `plage`, `memoire`, `patrimoine`, `eau`).
 *
 * Trois garde-fous :
 *  - sortie contrainte (JSON) et température 0 ;
 *  - confiance < 0,6 → on garde « patrimoine » et on l'écrit dans le rapport ;
 *  - cache disque `data/<slug>/categories.json`, reprise par identifiant.
 *
 * Usage :
 *   node scripts/categoriser.mjs --master src/master.json [--limite 50] [--appliquer]
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (nom, defaut) => {
  const i = process.argv.indexOf(`--${nom}`);
  return i === -1 ? defaut : process.argv[i + 1] ?? defaut;
};
const drapeau = (nom) => process.argv.includes(`--${nom}`);

const MASTER = join(RACINE, arg('master', 'src/master.json'));
const MODELE = arg('modele', 'qwen3:4b');
const LIMITE = Number(arg('limite', '0'));
const APPLIQUER = drapeau('appliquer');
const OLLAMA = process.env.OLLAMA_URL ?? 'http://127.0.0.1:11434';
const SEUIL = Number(arg('seuil', '0.6'));
const PAR = Number(arg('par', '3'));

const CATS = [
  'temple',
  'site_archeo',
  'nature',
  'musee',
  'point_de_vue',
  'ville',
  'marche',
  'plage',
  'memoire',
  'patrimoine',
  'eau',
];

const master = JSON.parse(readFileSync(MASTER, 'utf8'));
const slug = master.destination.slug;
const fichierCache = join(RACINE, 'data', slug, 'categories.json');
mkdirSync(dirname(fichierCache), { recursive: true });

const cache = existsSync(fichierCache)
  ? JSON.parse(readFileSync(fichierCache, 'utf8'))
  : { version: '1.0', modele: MODELE, entrees: {} };

/** Une seule requête au modèle, avec sortie contrainte par schéma. */
async function classer(poi) {
  const extrait = (poi.resume ?? '').slice(0, 400);
  const demande = [
    'Classe ce lieu touristique dans UNE catégorie.',
    `Nom : ${poi.nom}`,
    poi.unesco ? 'Statut : patrimoine mondial UNESCO' : '',
    extrait ? `Description : ${extrait}` : 'Description : (aucune)',
    '',
    `Catégories autorisées, exactement : ${CATS.join(', ')}.`,
    'Règles : temple = lieu de culte ou sanctuaire ; site_archeo = ruines ou complexe archéologique ;',
    'nature = parc, réserve, forêt, cascade ; eau = lac, fleuve, réservoir, barrage ;',
    'point_de_vue = belvédère, colline panoramique ; memoire = mémorial, lieu de mémoire ;',
    'musee = musée ; ville = ville ou village habité ; marche = marché ; plage = plage ;',
    'patrimoine = bâti remarquable sans autre qualificatif, pont ancien, statue.',
    'Réponds en JSON : {"cat": "...", "confiance": 0.0-1.0}.',
  ]
    .filter(Boolean)
    .join('\n');

  const r = await fetch(`${OLLAMA}/api/generate`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      model: MODELE,
      prompt: demande,
      stream: false,
      think: false,
      format: 'json',
      options: { temperature: 0, num_predict: 60 },
    }),
    signal: AbortSignal.timeout(60000),
  });
  if (!r.ok) throw new Error(`ollama ${r.status}`);
  const d = await r.json();
  const brut = JSON.parse(d.response ?? '{}');
  const cat = CATS.includes(brut.cat) ? brut.cat : null;
  const confiance = Number(brut.confiance);
  return { cat, confiance: Number.isFinite(confiance) ? Math.min(1, Math.max(0, confiance)) : 0 };
}

const aClasser = master.pois.filter((p) => !cache.entrees[p.id]);
const cible = LIMITE > 0 ? aClasser.slice(0, LIMITE) : aClasser;
console.log(
  `${master.pois.length} POI · ${aClasser.length} sans catégorie en cache · ${cible.length} à traiter`,
);

let faits = 0;
let changees = 0;
let douteuses = 0;
const t0 = Date.now();

// quelques requêtes en parallèle : le modèle est le goulot, pas le réseau. Au-delà de 3,
// l'iGPU sature et le temps par POI remonte (mesuré sur la première passe).
let curseur = 0;
async function ouvrier() {
  while (curseur < cible.length) {
    const poi = cible[curseur++];
    try {
      const { cat, confiance } = await classer(poi);
      const retenue = cat && confiance >= SEUIL ? cat : 'patrimoine';
      if (retenue !== 'patrimoine' && retenue !== poi.cat) changees++;
      if (!cat || confiance < SEUIL) douteuses++;
      cache.entrees[poi.id] = { cat: retenue, confiance, nom: poi.nom };
      faits++;
      if (faits % 20 === 0) {
        const s = Math.round((Date.now() - t0) / 1000);
        console.log(`  ${faits}/${cible.length} · ${s} s · ${changees} changées · ${douteuses} douteuses`);
        writeFileSync(fichierCache, JSON.stringify(cache, null, 1));
      }
    } catch (e) {
      console.warn(`  échec ${poi.id} : ${e.message}`);
    }
  }
}
await Promise.all(Array.from({ length: Math.min(PAR, cible.length || 1) }, ouvrier));

writeFileSync(fichierCache, JSON.stringify(cache, null, 1));
console.log(
  `${faits} traités · ${changees} catégories changées · ${douteuses} sous le seuil ${SEUIL} · ` +
    `${Math.round((Date.now() - t0) / 1000)} s`,
);

if (APPLIQUER) {
  let modifies = 0;
  for (const poi of master.pois) {
    const e = cache.entrees[poi.id];
    if (e && e.cat && e.cat !== poi.cat) {
      poi.cat = e.cat;
      modifies++;
    }
  }
  writeFileSync(MASTER, JSON.stringify(master, null, 1));
  console.log(`${modifies} POI mis à jour dans ${MASTER}`);
}
