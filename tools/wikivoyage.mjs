/**
 * tools/wikivoyage.mjs — listes de référence « Voir » et « Faire ».
 *
 * Sert de **référence de rappel** : un listing jamais vu dans le corpus est un trou du
 * corpus, pas du monde. Sans cette liste, on ne peut pas dire ce qu'on a raté.
 *
 * Particularité du wiki francophone : les modèles s'appellent `{{voir}}` et `{{faire}}`,
 * pas `{{see}}`/`{{do}}`. Mesuré sur Siem_Reap, Angkor, Phnom_Penh.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

export const PAGES = {
  cambodge: {
    fr: ['Cambodge', 'Siem_Reap', 'Angkor', 'Phnom_Penh', 'Battambang', 'Kampot_(ville)', 'Kratie', 'Koh_Kong'],
    en: ['Cambodia', 'Siem_Reap', 'Angkor_Archaeological_Park', 'Phnom_Penh', 'Battambang'],
  },
};

const MODELES = /^[*#:]?\s*\{\{\s*(voir|faire|see|do|listing)\s*(\||$)/i;

const sha = (s) => createHash('sha1').update(s).digest('hex').slice(0, 16);

/**
 * Découpe un modèle en paramètres nommés.
 * On sépare sur `|` **hors** des liens `[[...]]` et des modèles imbriqués `{{...}}` :
 * `nom=[[Angkor]] | alt= | url=` ne doit produire qu'un seul paramètre `nom`.
 */
export function parametres(bloc) {
  const corps = String(bloc)
    .replace(/^[*#:]?\s*\{\{\s*[a-z]+\s*/i, '')
    .replace(/\}\}\s*$/, '');

  const morceaux = [];
  let courant = '';
  let lien = 0;
  let modele = 0;
  for (let i = 0; i < corps.length; i++) {
    const deux = corps.slice(i, i + 2);
    if (deux === '[[') lien++;
    else if (deux === ']]') lien = Math.max(0, lien - 1);
    else if (deux === '{{') modele++;
    else if (deux === '}}') modele = Math.max(0, modele - 1);

    if (corps[i] === '|' && lien === 0 && modele === 0) {
      morceaux.push(courant);
      courant = '';
      continue;
    }
    courant += corps[i];
  }
  morceaux.push(courant);

  const sortie = {};
  for (const m of morceaux) {
    const egal = m.indexOf('=');
    if (egal === -1) continue;
    const cle = m.slice(0, egal).trim().toLowerCase();
    let valeur = m.slice(egal + 1).trim();
    if (!cle || !valeur) continue;
    valeur = valeur
      .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
      .replace(/\[\[([^\]]+)\]\]/g, '$1')
      .replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '')
      .replace(/'''?/g, '')
      .trim();
    if (valeur) sortie[cle] = valeur;
  }
  return sortie;
}

/** Extrait les listings d'un wikitexte. */
export function extraireListings(wikitexte, page = null, langue = 'fr') {
  const lignes = String(wikitexte).split('\n');
  const listings = [];
  for (let i = 0; i < lignes.length; i++) {
    if (!MODELES.test(lignes[i].trim())) continue;
    const bloc = [];
    let j = i + 1;
    for (; j < lignes.length; j++) {
      bloc.push(lignes[j]);
      if (/\}\}\s*$/.test(lignes[j])) break;
    }
    const p = parametres(lignes[i].trim() + '\n' + bloc.join('\n'));
    const nom = (p.nom ?? p.name ?? '').trim();
    if (nom.length >= 2) {
      const lat = p.latitude ? Number(p.latitude) : null;
      const lon = p.longitude ? Number(p.longitude) : null;
      listings.push({
        nom,
        page,
        langue,
        lat: Number.isFinite(lat) ? lat : null,
        lon: Number.isFinite(lon) ? lon : null,
        description: p.description ? p.description.slice(0, 200) : null,
        type: /^\{\{\s*(faire|do)/i.test(lignes[i].trim().replace(/^[*#:]\s*/, '')) ? 'faire' : 'voir',
      });
    }
    i = j;
  }
  return listings;
}

/** Télécharge puis extrait, avec cache disque. */
export async function listingsLieu({ slug = 'cambodge', cache, journal = null } = {}) {
  const pages = PAGES[slug];
  if (!pages) return { listings: [], pages: 0, bruts: 0 };

  const tous = [];
  let lues = 0;

  for (const [langue, titres] of Object.entries(pages)) {
    for (const titre of titres) {
      const fichier = cache ? join(cache, `wv-${langue}-${sha(titre)}.txt`) : null;
      let texte = null;
      if (fichier && existsSync(fichier)) {
        texte = readFileSync(fichier, 'utf8');
      } else {
        try {
          const r = await fetch(
            `https://${langue}.wikivoyage.org/wiki/${encodeURIComponent(titre)}?action=raw`,
            {
              headers: { 'user-agent': 'poi-atlas/0.1 (+https://github.com/Tasour/poi-atlas)' },
              signal: AbortSignal.timeout(20000),
            },
          );
          if (r.ok) {
            texte = await r.text();
            if (fichier) {
              mkdirSync(cache, { recursive: true });
              writeFileSync(fichier, texte);
            }
          }
        } catch (e) {
          journal?.log('warn', `wikivoyage ${langue}/${titre} : ${e.message}`);
        }
      }
      if (!texte) continue;
      lues++;
      const trouves = extraireListings(texte, titre, langue);
      tous.push(...trouves);
      journal?.log('info', `wikivoyage ${langue}/${titre} : ${trouves.length} listings`);
    }
  }

  const cle = (nom) =>
    nom.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

  const vus = new Set();
  const uniques = [];
  for (const l of tous) {
    const k = cle(l.nom);
    if (vus.has(k)) continue;
    vus.add(k);
    uniques.push(l);
  }

  return { listings: uniques, pages: lues, bruts: tous.length };
}
