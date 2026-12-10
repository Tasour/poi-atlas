/**
 * tools/media.mjs — encodage AVIF. I/O (sharp).
 *
 * Budget par taille : si l'encodage dépasse la cible, on redescend la qualité
 * par paliers plutôt que de livrer un fichier trop lourd. La cible est celle
 * du plan (DESIGN.md) ; un dépassement résiduel est signalé, pas masqué.
 */
import sharp from 'sharp';
import { LARGEURS } from '../build/poi.mjs';

export const BUDGETS = { thumb: 12 * 1024, card: 55 * 1024, hero: 180 * 1024 };

const QUALITES = [50, 44, 38, 32];

// effort 4 : deux fois plus rapide qu'effort 6 pour ~10 % d'octets en plus,
// ce qui tient largement dans les budgets. Mesuré sur 1600 px : ~4 s/image.
const EFFORT = 4;

/**
 * Encode une source en AVIF pour les tailles demandées.
 * @returns {Promise<Record<string, {data: Buffer, octets: number, depassement: boolean}>>}
 */
export async function encoder(source, tailles) {
  const sortie = {};
  for (const taille of tailles) {
    const largeur = LARGEURS[taille];
    const budget = BUDGETS[taille];
    let meilleur = null;

    for (const qualite of QUALITES) {
      const data = await sharp(source)
        .rotate()
        .resize({ width: largeur, withoutEnlargement: true, fit: 'inside' })
        .avif({ quality: qualite, effort: EFFORT, chromaSubsampling: '4:2:0' })
        .toBuffer();
      meilleur = { data, octets: data.length, qualite, largeur_effective: largeur };
      if (data.length <= budget) break;
    }

    // La qualité seule ne suffit pas pour les photos très détaillées : si le budget est
    // encore dépassé, on réduit la largeur par paliers de 15 %. Une image un peu plus
    // petite vaut mieux qu'une image hors budget (mesuré : 84 Ko pour 55 Ko visés).
    let largeurEff = largeur;
    while (meilleur.octets > budget && largeurEff > 160) {
      largeurEff = Math.round(largeurEff * 0.85);
      const data = await sharp(source)
        .rotate()
        .resize({ width: largeurEff, withoutEnlargement: true, fit: 'inside' })
        .avif({ quality: QUALITES.at(-1), effort: EFFORT, chromaSubsampling: '4:2:0' })
        .toBuffer();
      if (data.length < meilleur.octets) {
        meilleur = { data, octets: data.length, qualite: QUALITES.at(-1), largeur_effective: largeurEff };
      } else break;
    }

    sortie[taille] = {
      ...meilleur,
      depassement: meilleur.octets > budget,
      budget,
    };
  }
  return sortie;
}

/** Largeur réelle d'une image encodée (pour les tests et le rapport). */
export async function dimensions(buf) {
  const m = await sharp(buf).metadata();
  return { largeur: m.width, hauteur: m.height };
}
