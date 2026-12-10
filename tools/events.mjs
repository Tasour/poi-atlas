/**
 * tools/events.mjs — journal append-only et diffusion.
 *
 * Un événement invalide arrête le run : un journal douteux produirait un état douteux,
 * et un tableau de bord sur lequel on ne peut pas compter ne sert à rien.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { validateWith } from '../scripts/validate.mjs';

export function cheminRun(racine, id) {
  return join(racine, 'runs', id);
}

export class Journal {
  /**
   * @param {{fichier: string, valider?: boolean}} options
   */
  constructor({ fichier, valider = true }) {
    this.fichier = fichier;
    this.valider = valider;
    this.abonnes = new Set();
    this.index = 0;
    mkdirSync(dirname(fichier), { recursive: true });
    if (existsSync(fichier)) {
      this.index = readFileSync(fichier, 'utf8').split('\n').filter(Boolean).length;
    }
  }

  /** Écrit un événement, puis le diffuse. Renvoie l'événement, avec son `id` de séquence. */
  ecrire(evenement) {
    const complet = { ...evenement, run: evenement.run ?? this.run };
    if (this.valider) {
      const { ok, errors } = validateWith('events.schema.json', complet);
      if (!ok) {
        const detail = errors.slice(0, 3).map((e) => `${e.path} ${e.message}`).join(' ; ');
        throw new Error(`événement invalide (${evenement.t}) : ${detail}`);
      }
    }
    this.index++;
    appendFileSync(this.fichier, JSON.stringify(complet) + '\n');
    for (const cb of this.abonnes) cb(complet, this.index);
    return complet;
  }

  /** Rejoue le journal depuis `depuis` (index de séquence, 1-based). */
  relire(depuis = 0) {
    if (!existsSync(this.fichier)) return [];
    return readFileSync(this.fichier, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((ligne, i) => ({ ...JSON.parse(ligne), _seq: i + 1 }))
      .filter((e) => e._seq > depuis);
  }

  abonner(cb) {
    this.abonnes.add(cb);
    return () => this.abonnes.delete(cb);
  }

  /** Raccourcis : garder les appelants lisibles. */
  log(niveau, msg, extra = {}) {
    return this.ecrire({ t: 'log', le: new Date().toISOString(), niveau, msg, ...extra });
  }
  item(etage, id, ms, extra = {}) {
    return this.ecrire({
      t: 'item.done',
      le: new Date().toISOString(),
      etage,
      id,
      ms: Math.round(ms),
      statut: 'ok',
      ...extra,
    });
  }
  erreur(etage, id, statut, message) {
    return this.ecrire({
      t: 'item.error',
      le: new Date().toISOString(),
      etage,
      id,
      statut,
      message,
    });
  }
}

/** Identifiant de run trié et lisible : 20261210T114530-cambodge. */
export function idDeRun(slug, date = new Date()) {
  const iso = date.toISOString().replace(/[-:]/g, '').replace(/\..+$/, '').replace('T', 'T');
  return `${iso}-${slug}`;
}
