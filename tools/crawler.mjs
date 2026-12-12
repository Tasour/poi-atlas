/**
 * tools/crawler.mjs — collecte bornée.
 *
 * Principes non négociables :
 *   - une URL canonique une seule fois (fragment, utm, barre finale, casse de l'hôte) ;
 *   - un contenu identique n'est compté qu'une fois (empreinte du texte extrait) ;
 *   - un plafond par domaine, et un journal de ce qui a été écarté **et pourquoi** ;
 *   - une profondeur maximale ;
 *   - un état persisté, pour reprendre après une coupure sans retélécharger.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname } from 'node:path';
import { racineDe } from './sources.mjs';

export const BORNES = {
  pages: 3000,
  parDomaine: 40,
  profondeur: 3,
  concurrence: 8,
  delaiParHote: 500,
};

/**
 * Éditeur d'une URL : c'est lui qui compte pour la popularité, pas l'hôte.
 * Les 24 éditions linguistiques de Wikivoyage sont UN site, pas 24 sources : les compter
 * séparément gonflait le score d'un facteur 4 (mesuré sur la campagne de 40 pages).
 */
export function editeurDe(url) {
  let hote;
  try {
    hote = new URL(url).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return null;
  }
  if (hote.endsWith('wikivoyage.org')) return 'wikivoyage.org';
  if (hote.endsWith('wikipedia.org')) return 'wikipedia.org';
  if (hote.endsWith('wikimedia.org')) return 'wikimedia.org';
  if (hote.endsWith('wikidata.org')) return 'wikidata.org';
  return hote;
}

/** Domaine enregistrable, sans `www.` — c'est lui qui porte le plafond. */
export function domaineDe(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return null;
  }
}

const PARAMETRES_TRACE = /^(utm_|fbclid|gclid|ref|source|mc_|_hs)/i;

/**
 * URL canonique : pas de fragment, paramètres de trace retirés, barre finale unique,
 * hôte en minuscules, tri des paramètres restants.
 */
export function canonicaliser(url, base = null) {
  let u;
  try {
    u = base ? new URL(url, base) : new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;

  u.hash = '';
  u.hostname = u.hostname.toLowerCase().replace(/^www\./, '');

  const gardes = new URLSearchParams();
  for (const [k, v] of [...u.searchParams.entries()].sort()) {
    if (!PARAMETRES_TRACE.test(k)) gardes.append(k, v);
  }
  u.search = gardes.toString();

  let chemin = u.pathname.replace(/\/{2,}/g, '/');
  if (chemin.length > 1) chemin = chemin.replace(/\/$/, '');
  u.pathname = chemin || '/';

  return u.toString();
}

/** Liens sortants d'un document HTML, canonisés et dédupliqués. */
export function liensDeHtml(html, base) {
  const vus = new Set();
  const liens = [];
  for (const m of String(html).matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"']+)["']/gi)) {
    const brut = m[1].trim();
    if (!brut || brut.startsWith('#') || /^(mailto|tel|javascript):/i.test(brut)) continue;
    const canon = canonicaliser(brut, base);
    if (!canon || vus.has(canon)) continue;
    vus.add(canon);
    liens.push(canon);
  }
  return liens;
}

const ENTITES = {
  '&nbsp;': ' ',
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&apos;': "'",
  '&eacute;': 'é',
  '&egrave;': 'è',
  '&agrave;': 'à',
  '&ccedil;': 'ç',
  '&ocirc;': 'ô',
};

/**
 * Texte principal d'un document HTML.
 *
 * Ce n'est pas trafilatura : on retire les blocs de navigation et de script, on garde
 * le corps, et on normalise les blancs. Suffisant pour une détection de mentions,
 * insuffisant pour du markdown propre — c'est écrit dans les limites.
 */
export function texteDeHtml(html) {
  let t = String(html);
  t = t.replace(/<!--[\s\S]*?-->/g, ' ');
  t = t.replace(/<(script|style|noscript|svg|iframe)\b[\s\S]*?<\/\1>/gi, ' ');
  t = t.replace(/<(nav|header|footer|aside|form)\b[\s\S]*?<\/\1>/gi, ' ');
  const principal = t.match(/<(main|article)\b[^>]*>([\s\S]*?)<\/\1>/i);
  if (principal) t = principal[2];
  t = t.replace(/<br\s*\/?>/gi, '\n');
  t = t.replace(/<\/(p|li|h[1-6]|div|tr)>/gi, '\n');
  t = t.replace(/<[^>]+>/g, ' ');
  for (const [entite, remplacement] of Object.entries(ENTITES)) {
    t = t.split(entite).join(remplacement);
  }
  t = t.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));
  return t
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim();
}

/** Empreinte du contenu : deux pages identiques ne comptent qu'une fois. */
export function empreinte(texte) {
  const normalise = String(texte)
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
  if (normalise.length < 200) return null; // trop court : pas de dédoublonnage fiable
  return createHash('sha256').update(normalise).digest('hex').slice(0, 16);
}

/** État de crawl persisté, relu au démarrage suivant. */
export function chargerEtat(fichier) {
  const vide = { vus: {}, faits: [], profondeur: {}, file: [] };
  if (!existsSync(fichier)) return vide;
  try {
    const doc = JSON.parse(readFileSync(fichier, 'utf8'));
    return {
      vus: doc.vus ?? {},
      faits: doc.faits ?? [],
      profondeur: doc.profondeur ?? {},
      // la frontière fait partie de l'état : sans elle, une reprise repart de zéro
      file: Array.isArray(doc.file) ? doc.file : [],
    };
  } catch {
    return vide;
  }
}

export function sauverEtat(fichier, etat, file = null) {
  mkdirSync(dirname(fichier), { recursive: true });
  writeFileSync(
    fichier,
    JSON.stringify({
      vus: etat.vus,
      faits: etat.faits,
      profondeur: etat.profondeur,
      file: file ?? etat.file ?? [],
    }),
  );
}

/**
 * Explore un corpus à partir de graines.
 *
 * @param {object} options
 * @param {string[]} options.graines
 * @param {object} options.client                 client de tools/http.mjs
 * @param {object} options.journal                journal d'événements
 * @param {object} [options.bornes]
 * @param {object} [options.etat]                 état persisté (reprise)
 * @param {string} [options.fichierEtat]
 * @param {(url: string, texte: string) => void} [options.surPage]
 * @returns {Promise<{pages: number, ecartees: object, profondeur: number, arret: string}>}
 */
export async function explorer({
  graines,
  client,
  journal,
  bornes = {},
  etat = null,
  fichierEtat = null,
  surPage = null,
  indicesPage = null,
  sauverToutes = 50,
  doitArreter = null,
  // racines déjà explorées lors de campagnes précédentes : on s'y arrête sans creuser
  racinesVues = null,
}) {
  const b = { ...BORNES, ...bornes };
  const courant = etat ?? { vus: {}, faits: [], profondeur: {}, file: [] };
  const dejaConnu = new Map();
  const ecartees = {
    domaine: 0,
    profondeur: 0,
    doublon_contenu: 0,
    robots: 0,
    echec: 0,
    deja_explore: 0,
  };
  const vues = racinesVues ?? new Set();
  const empreintes = new Set();
  const parDomaine = {};
  let pages = 0;
  let arret = 'termine';
  let derniereSauvegarde = 0;

  // reprise : on reprend la frontière sauvegardée, sinon on repart des graines
  const file = Array.isArray(courant.file) && courant.file.length ? [...courant.file] : [];
  if (!file.length) {
    for (const g of graines) {
      const c = canonicaliser(g);
      if (!c || courant.vus[c]) continue;
      // une graine dont la racine est déjà explorée n'apporte rien : on la compte, on passe
      if (vues.has(racineDe(c))) {
        ecartees.deja_explore++;
        continue;
      }
      file.push({ url: c, profondeur: 0 });
    }
  }

  journal.ecrire({
    t: 'stage.start',
    le: new Date().toISOString(),
    etage: 'corpus',
    total: Math.min(b.pages, Math.max(file.length, 1)),
  });

  // ---- préchargement : 8 requêtes en vol, 2 par hôte
  const prefetches = new Map();
  const enVolParHote = new Map();
  const CONCURRENCE = Number(process.env.POI_ATLAS_CONCURRENCE ?? 8);
  const PAR_HOTE = 2;

  function preparerPrefetch() {
    const vusDansCeTour = new Set();
    for (const item of file) {
      if (prefetches.size >= CONCURRENCE) break;
      if (vusDansCeTour.has(item.url) || prefetches.has(item.url)) continue;
      let hote;
      try {
        hote = new URL(item.url).hostname;
      } catch {
        continue;
      }
      if ((enVolParHote.get(hote) ?? 0) >= PAR_HOTE) continue;
      vusDansCeTour.add(item.url);
      enVolParHote.set(hote, (enVolParHote.get(hote) ?? 0) + 1);
      prefetches.set(
        item.url,
        client
          .obtenir(item.url)
          .catch((e) => ({ ok: false, statut: 0, corps: '', erreur: e.message }))
          .finally(() => {
            enVolParHote.set(hote, Math.max(0, (enVolParHote.get(hote) ?? 1) - 1));
          }),
      );
    }
  }

  preparerPrefetch();

  while (file.length && pages < b.pages) {
    if (prefetches.size < CONCURRENCE / 2) preparerPrefetch();
    // arrêt piloté par l'appelant (saturation mesurée sur les candidats, pas sur les mentions)
    if (doitArreter && doitArreter({ pages, file: file.length })) {
      arret = 'saturation';
      break;
    }
    const { url, profondeur } = file.shift();
    if (courant.vus[url]) continue;

    const domaine = domaineDe(url);
    dejaConnu ??= new Map();
    parDomaine[domaine] ??= 0;
    if (parDomaine[domaine] >= b.parDomaine) {
      courant.vus[url] = 'cap';
      ecartees.domaine++;
      journal.ecrire({
        t: 'crawl.item',
        le: new Date().toISOString(),
        id: url,
        domaine,
        statut: 'cap',
        profondeur,
      });
      continue;
    }

    // « arrête-toi à la racine déjà explorée » : on ne descend pas plus loin dans ce
    // dossier du site, et on ne le compte pas comme un échec.
    //
    // Exception mesurée : une racine **de domaine** (`exemple.com`, cas d'un article à un
    // seul segment) bloquait tout le site pour toujours. Avec 157 domaines connus au Laos,
    // plus aucune page n'était visitée et l'expansion trouvait 0 lieu. On autorise donc
    // quelques pages par domaine déjà connu, sans redescendre dans un dossier déjà lu.
    const racine = racineDe(url);
    const racineDomaineSeul = racine && !racine.includes('/');
    if (vues.has(racine)) {
      if (!racineDomaineSeul) {
        courant.vus[url] = 'deja_explore';
        ecartees.deja_explore++;
        journal.ecrire({
          t: 'crawl.item',
          le: new Date().toISOString(),
          id: url,
          domaine,
          statut: 'deja_explore',
          profondeur,
        });
        continue;
      }
      // domaine connu : quelques pages de plus, plafonnées pour ne pas refaire le site
      const dejaPris = (dejaConnu.get(domaine) ?? 0) + 1;
      if (dejaPris > 3) {
        courant.vus[url] = 'deja_explore';
        ecartees.deja_explore++;
        continue;
      }
      dejaConnu.set(domaine, dejaPris);
    }

    if (profondeur > b.profondeur) {
      courant.vus[url] = 'profondeur';
      ecartees.profondeur++;
      continue;
    }

    const debut = Date.now();
    // lecture en avance : les N prochaines URL éligibles sont téléchargées en parallèle
    // (2 par hôte au plus), puis consommées dans l'ordre de la file. Sans cela, une
    // expansion de 3 000 pages tient le réseau en attente 96 % du temps (mesuré : 17 pages/min).
    const reponse = prefetches.has(url) ? await prefetches.get(url) : await client.obtenir(url);
    prefetches.delete(url);

    if (reponse.robots === false) {
      courant.vus[url] = 'robots';
      ecartees.robots++;
      journal.erreur('corpus', url, 403, reponse.erreur ?? 'robots.txt');
      continue;
    }

    if (!reponse.ok) {
      courant.vus[url] = 'echec';
      ecartees.echec++;
      journal.erreur('corpus', url, reponse.statut || 0, reponse.erreur ?? 'échec');
      continue;
    }

    // l'identité d'une page est son URL finale : une redirection ne crée pas deux pages
    const finale = reponse.urlFinale ?? url;
    if (finale !== url && !courant.vus[finale]) courant.vus[finale] = 'ok';

    const texte = texteDeHtml(reponse.corps);
    const emp = empreinte(texte);

    if (emp && empreintes.has(emp)) {
      // contenu déjà vu sous une autre URL : on ne le compte pas deux fois
      courant.vus[url] = 'doublon_contenu';
      ecartees.doublon_contenu++;
      journal.ecrire({
        t: 'crawl.item',
        le: new Date().toISOString(),
        id: url,
        domaine,
        statut: 'cap',
        profondeur,
        ms: reponse.ms,
      });
      continue;
    }
    if (emp) empreintes.add(emp);

    courant.vus[url] = 'ok';
    courant.faits.push(finale);
    courant.profondeur[finale] = profondeur;
    parDomaine[domaine]++;
    pages++;

    if (surPage) surPage(finale, texte);
    if (prefetches.size < CONCURRENCE / 2) preparerPrefetch();
    await Promise.resolve();

    journal.ecrire({
      t: 'crawl.item',
      le: new Date().toISOString(),
      id: finale,
      domaine: domaineDe(finale) ?? domaine,
      statut: 'ok',
      profondeur,
      liens: liensDeHtml(reponse.corps, finale).length,
      ms: Date.now() - debut,
      // sonde lexicale : combien d'entités du vivier sont citées sur cette page, tout de
      // suite. Sans elle, la courbe « pages utiles » ne pourrait être tracée qu'après
      // l'étage mentions, donc jamais pendant la collecte.
      indices: Number(indicesPage?.(finale, texte)) || 0,
    });
    journal.item('corpus', finale, Date.now() - debut, { nouveaux_poi: 0 });

    if (profondeur < b.profondeur) {
      for (const lien of liensDeHtml(reponse.corps, finale)) {
        if (courant.vus[lien]) continue;
        if (vues.has(racineDe(lien))) {
          ecartees.deja_explore++;
          continue;
        }
        if (file.some((x) => x.url === lien)) continue;
        file.push({ url: lien, profondeur: profondeur + 1 });
      }
    }

    if (fichierEtat && pages - derniereSauvegarde >= sauverToutes) {
      sauverEtat(fichierEtat, courant, file);
      derniereSauvegarde = pages;
    }
  }

  courant.file = file;
  if (fichierEtat) sauverEtat(fichierEtat, courant, file);
  if (file.length && pages >= b.pages) arret = 'budget';

  journal.ecrire({
    t: 'stage.done',
    le: new Date().toISOString(),
    etage: 'corpus',
    resume: { pages, ecartees, arret },
  });

  return { pages, ecartees, arret, etat: courant, lues: courant.faits };
}
