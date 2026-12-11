/**
 * app/js/filtres.mjs — état des filtres : lecture, écriture du hash, filtrage.
 *
 * Pur et sans DOM : testable directement sous Node. Le hash est lisible à la main
 * (`#t=ab&c=temple&q=angkor`) parce qu'un lien partagé doit rester compréhensible
 * et modifiable sans outil.
 */

export const TIERS = ['A', 'B', 'C'];

/**
 * Le défaut affiche A et B. Le tier C (732 lieux sur 830) noie la carte : il reste publié,
 * mais il faut l'allumer. C'est un choix produit, pas un filtre technique.
 */
// Les trois tiers sont affichés par défaut : masquer les C cachait 80 % de la donnée
// à l'ouverture, et un lieu écarté par défaut est un lieu qu'on ne découvre jamais.
export const TIERS_PAR_DEFAUT = ['A', 'B', 'C'];

export const CATEGORIES = [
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

const LIBELLES = {
  temple: 'Temple',
  site_archeo: 'Site archéologique',
  nature: 'Nature',
  musee: 'Musée',
  point_de_vue: 'Point de vue',
  ville: 'Ville',
  marche: 'Marché',
  plage: 'Plage',
  memoire: 'Lieu de mémoire',
  patrimoine: 'Patrimoine',
  eau: 'Eau',
  temple_: 'Temple',
};

export const libelle = (cat) => LIBELLES[cat] ?? cat;

/** Sans accents, sans casse, sans espaces superflus : une seule forme de comparaison. */
export function normaliser(texte) {
  return String(texte ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function etatParDefaut() {
  return { tiers: new Set(TIERS_PAR_DEFAUT), cat: '', q: '', plan: '' };
}

/** `#t=ab&c=temple&q=angkor` → état. Accepte aussi `#` vide. */
export function lireHash(hash) {
  const brut = String(hash ?? '').replace(/^#/, '');
  const params = new URLSearchParams(brut);
  const t = params.get('t');
  const tiers = new Set(
    (t ?? TIERS_PAR_DEFAUT.join('').toLowerCase())
      .toUpperCase()
      .split('')
      .filter((c) => TIERS.includes(c)),
  );
  const cat = params.get('c') ?? '';
  return {
    tiers: tiers.size ? tiers : new Set(TIERS),
    cat: CATEGORIES.includes(cat) ? cat : '',
    q: (params.get('q') ?? '').trim(),
    // le plan d'itinéraire affiché fait partie de l'état : un lien doit pouvoir le rouvrir
    plan: (params.get('plan') ?? '').trim(),
  };
}

/** État → hash. On n'écrit que ce qui s'écarte du défaut, pour garder l'URL courte. */
export function ecrireHash(etat) {
  const params = new URLSearchParams();
  const tiers = TIERS.filter((t) => etat.tiers.has(t));
  // on n'écrit le hash que si l'état s'écarte du défaut : sinon un lien partagé figerait
  // « ab » et ignorerait tout futur changement de défaut
  const defaut = TIERS.filter((t) => TIERS_PAR_DEFAUT.includes(t));
  if (tiers.join('') !== defaut.join('')) params.set('t', tiers.join('').toLowerCase());
  if (etat.cat) params.set('c', etat.cat);
  if (etat.q) params.set('q', etat.q);
  if (etat.plan) params.set('plan', etat.plan);
  const s = params.toString();
  return s ? `#${s}` : '';
}

/** Applique les filtres à une liste de POI (forme lite : id, nom, coord, tier, cat). */
export function filtrer(pois, etat) {
  const q = normaliser(etat.q);
  return pois.filter((p) => {
    if (!etat.tiers.has(p.tier)) return false;
    if (etat.cat && p.cat !== etat.cat) return false;
    if (q) {
      // le nom ne suffit pas : « royaume khmer » ne désigne aucun lieu par son nom mais
      // plusieurs par leur description. On cherche dans le nom, le résumé et les alias.
      const dansNom = normaliser(p.nom).includes(q);
      const dansResume = p.resume ? normaliser(p.resume).includes(q) : false;
      const dansAlias = Array.isArray(p.alias) ? p.alias.some((a) => normaliser(a).includes(q)) : false;
      if (!dansNom && !dansResume && !dansAlias) return false;
    }
    return true;
  });
}

/** Nombre de POI par tier — sert à griser un filtre qui ne donnerait rien. */
export function compterParTier(pois) {
  const n = { A: 0, B: 0, C: 0 };
  for (const p of pois) n[p.tier] = (n[p.tier] ?? 0) + 1;
  return n;
}

/** Catégories réellement présentes, dans l'ordre de déclaration. */
export function categoriesPresentes(pois) {
  const vues = new Set(pois.map((p) => p.cat));
  return CATEGORIES.filter((c) => vues.has(c));
}
