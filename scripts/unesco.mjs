/**
 * scripts/unesco.mjs — la liste UNESCO d'un pays, résolue depuis Wikidata.
 *
 * Pourquoi pas une table en dur : la fiche thaïlandaise portait des identifiants faux
 * (Q194949 « Ayutthaya » est en réalité une paroisse portugaise), donc les six sites étaient
 * géolocalisés au Portugal et exclus par le filtre frontières — « 0/6 » au certificat alors
 * que le pays en compte douze.
 *
 * Critère : entité avec P1435 = Q9259 (site du patrimoine mondial) **et** P17 = pays.
 *
 *   node scripts/unesco.mjs --slug thailande
 *   node scripts/unesco.mjs --tous
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = join(RACINE, '.cache', 'unesco');

const arg = (nom, defaut) => {
  const i = process.argv.indexOf(`--${nom}`);
  return i === -1 ? defaut : process.argv[i + 1];
};

/** Sites du patrimoine mondial d'un pays, avec leur coordonnée. */
export async function sitesUnesco(paysQid, { cache = CACHE } = {}) {
  const fichier = join(cache, `${paysQid}.json`);
  if (existsSync(fichier)) return JSON.parse(readFileSync(fichier, 'utf8'));

  const requete = `SELECT ?item ?itemLabel ?coord WHERE {
  ?item wdt:P1435 wd:Q9259 .
  ?item wdt:P17 wd:${paysQid} .
  ?item wdt:P625 ?coord .
  SERVICE wikibase:label { bd:serviceParam wikibase:language "fr,en". }
}`;
  const url = `https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(requete)}`;
  const r = await fetch(url, {
    headers: { 'user-agent': 'poi-atlas/0.1 (+https://github.com/Tasour/poi-atlas)', accept: 'application/sparql-results+json' },
    signal: AbortSignal.timeout(60000),
  });
  if (!r.ok) throw new Error(`Wikidata HTTP ${r.status}`);
  const d = await r.json();

  const sites = (d.results?.bindings ?? [])
    .map((b) => {
      const [lon, lat] = String(b.coord.value)
        .replace(/^Point\(/, '')
        .replace(/\)$/, '')
        .split(' ')
        .map(Number);
      return {
        id: b.item.value.split('/').pop(),
        qid: b.item.value.split('/').pop(),
        nom: b.itemLabel.value,
        coord: [lon, lat],
      };
    })
    // un même site peut sortir deux fois (plusieurs inscriptions) : on dédoublonne par QID
    .filter((s, i, t) => t.findIndex((x) => x.id === s.id) === i)
    .sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));

  mkdirSync(cache, { recursive: true });
  writeFileSync(fichier, JSON.stringify(sites, null, 1));
  return sites;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const tous = process.argv.includes('--tous');
  const slug = arg('slug', null);
  const dossiers = tous
    ? (await import('node:fs')).readdirSync(join(RACINE, 'projets'), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)
    : [slug];
  for (const s of dossiers.filter(Boolean)) {
    const f = join(RACINE, 'projets', s, 'projet.json');
    if (!existsSync(f)) continue;
    const fiche = JSON.parse(readFileSync(f, 'utf8'));
    const sites = await sitesUnesco(fiche.pays_qid);
    fiche.unesco = sites.map((x) => ({ nom: x.nom, qid: x.qid, coord: x.coord }));
    writeFileSync(f, JSON.stringify(fiche, null, 1));
    console.log(`→ ${s} : ${sites.length} site(s) UNESCO`);
  }
}
