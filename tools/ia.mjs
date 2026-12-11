/**
 * tools/ia.mjs — le modèle local, borné à ce qu'il fait bien.
 *
 * Trois tâches, jamais le volume :
 *   1. **pertinence** d'une page (guide de voyage ou fiche d'hôtel ?) ;
 *   2. **extraction hors-vivier** d'un lieu cité, avec `evidence` verbatim ;
 *   3. **type** d'un objet Overpass sans étiquette.
 *
 * Règle non négociable : un lieu extrait sans extrait retrouvé dans le texte est **rejeté**.
 * Un modèle qui invente un temple plausible est pire qu'un modèle absent.
 *
 * Le pipeline tourne sans ce module : l'IA est un étage optionnel.
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export const MODELE = process.env.POI_ATLAS_MODELE ?? 'qwen3:4b';
export const OLLAMA = process.env.OLLAMA_URL ?? 'http://127.0.0.1:11434';

const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

/** Le modèle répond-il ? (sonde courte, sans coût d'inférence) */
export async function disponible(url = OLLAMA, modele = MODELE) {
  try {
    const r = await fetch(`${url}/api/tags`, { signal: AbortSignal.timeout(1500) });
    if (!r.ok) return false;
    const doc = await r.json();
    // Ollama nomme les modèles « qwen3:4b » ; la comparaison tolère l'absence de tag
    return (doc.models ?? []).some(
      (m) => m.name === modele || m.model === modele || m.name?.startsWith(`${modele.split(':')[0]}:`),
    );
  } catch {
    return false;
  }
}

/**
 * Appel borné : température 0, format JSON, délai dur.
 * @returns {Promise<object|null>}
 */
export async function interroger(
  prompt,
  { url = OLLAMA, modele = MODELE, timeoutMs = 60000, format = 'json', options = {} } = {},
) {
  try {
    const r = await fetch(`${url}/api/generate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify({
        model: modele,
        prompt,
        stream: false,
        format,
        // Qwen3 « réfléchit » avant de répondre : sans ce drapeau, la réponse part dans
        // `thinking` et `response` revient vide. Mesuré : 25 s pour un null.
        think: false,
        options: { temperature: 0, top_p: 0.9, num_predict: 300, num_ctx: 4096, ...options },
      }),
    });
    if (!r.ok) return null;
    const doc = await r.json();
    const texte = (doc.response ?? '').trim();
    try {
      return JSON.parse(texte);
    } catch {
      // un modèle qui répond en prose au lieu de JSON est un échec, pas une donnée
      return null;
    }
  } catch {
    return null;
  }
}

/** 1. Cette page parle-t-elle de voyage, ou est-ce une page commerciale ? */
export async function pertinence(titre, debutTexte, options = {}) {
  const prompt = `Tu tries des pages web pour un guide de voyage.
Réponds UNIQUEMENT par un objet JSON : {"pertinent": true|false, "raison": "..."}.
Une page est pertinente si elle décrit des lieux à visiter (temple, site, cascade, musée, ville).
Elle ne l'est pas si c'est une fiche d'hôtel, une agence, une réservation ou un lien mort.

TITRE : ${titre}
DÉBUT DU TEXTE : ${String(debutTexte).slice(0, 1200)}`;
  const doc = await interroger(prompt, options);
  if (!doc || typeof doc.pertinent !== 'boolean') return null;
  return { pertinent: doc.pertinent, raison: String(doc.raison ?? '').slice(0, 160) };
}

/**
 * 2. Lieux cités qui ne sont pas dans le vivier.
 * Le contrôle d'evidence est fait ici, pas par le modèle : on rejette sans pitié.
 */
export async function lieuxHorsVivier(texte, connus, options = {}) {
  const prompt = `Extrais les lieux touristiques cités dans ce texte qui ne sont pas dans la liste.
Réponds UNIQUEMENT par {"lieux":[{"nom":"...","extrait":"..."}]}.
"extrait" doit être une citation EXACTE du texte, de 10 à 120 caractères.
N'invente aucun lieu : si tu n'es pas sûr, ne le mets pas.

LIEUX DÉJÀ CONNUS : ${connus.slice(0, 60).join(', ')}

TEXTE : ${String(texte).slice(0, 3000)}`;

  const doc = await interroger(prompt, options);
  return validerExtraction(doc, texte, connus);
}

/**
 * Contrôle d'evidence, **pur et testable** : on ne garde que ce qui est retrouvable.
 * C'est cette fonction, pas le modèle, qui décide de ce qui entre dans la donnée.
 */
export function validerExtraction(doc, texte, connus = []) {
  if (!doc || !Array.isArray(doc.lieux)) return [];
  const normalise = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
  const source = normalise(texte);
  const gardes = [];
  for (const l of doc.lieux) {
    const nom = String(l?.nom ?? '').trim();
    const extrait = String(l?.extrait ?? '').trim();
    if (nom.length < 3 || nom.length > 80) continue;
    // l'extrait doit exister mot pour mot dans le texte, sinon c'est une invention
    if (extrait.length < 10 || !source.includes(normalise(extrait))) continue;
    if (connus.some((c) => normalise(c) === normalise(nom))) continue;
    gardes.push({ nom, extrait });
  }
  return gardes;
}

/** 3. Type d'un objet sans étiquette, parmi les catégories du schéma. */
const CATEGORIES = ['temple', 'site_archeo', 'nature', 'musee', 'point_de_vue', 'ville', 'marche', 'plage', 'memoire', 'patrimoine', 'eau'];

export async function categoriser(nom, options = {}) {
  // le modèle recopiait les instructions quand on lui tendait une liste : on lui donne
  // la réponse attendue en exemple, et on valide strictement le mot obtenu
  const prompt = `Quelle est la catégorie de ce lieu cambodgien ?
Réponds par un objet JSON de la forme {"categorie": "temple"}.
Valeurs autorisées : ${CATEGORIES.join(' | ')}.

Exemple : pour « Angkor Vat », la réponse est {"categorie": "temple"}.
Pour « Tonlé Sap » : {"categorie": "eau"}.

LIEU : ${nom}`;
  const doc = await interroger(prompt, { ...options, timeoutMs: options.timeoutMs ?? 30000 });
  const reponse = typeof doc?.categorie === 'string' ? doc.categorie.trim().toLowerCase() : null;
  // on tolère un pluriel ou un accent, jamais une catégorie inventée
  if (!reponse) return null;
  if (CATEGORIES.includes(reponse)) return reponse;
  const proche = CATEGORIES.find((c) => reponse.startsWith(c) || c.startsWith(reponse));
  return proche ?? null;
}

/**
 * Filtre une liste de pages avec le modèle, en série (l'iGPU n'aime pas la concurrence).
 * @returns {Promise<{gardees: object[], rejetees: object[], indisponible: boolean}>}
 */
export async function filtrerPages(pages, { options = {}, limite = 200, surPage = null } = {}) {
  const gardees = [];
  const rejetees = [];
  let indisponible = false;

  for (const p of pages.slice(0, limite)) {
    const verdict = await pertinence(p.titre ?? '', p.texte ?? '', options);
    if (!verdict) {
      indisponible = true;
      break;
    }
    if (verdict.pertinent) gardees.push({ ...p, ia: verdict });
    else rejetees.push({ ...p, ia: verdict });
    surPage?.(p, verdict);
    await attendre(0);
  }
  return { gardees, rejetees, indisponible };
}

/**
 * Calibrage automatique du parallélisme, mesuré sur le prefill réel.
 *
 * Le modèle local est le goulot d'une campagne : 95 % du temps mesuré sur la campagne
 * thaïlandaise (1 500 s pour 200 pages). Le bon réglage dépend de la machine, pas d'une
 * constante : on mesure donc le débit à 1, 2, 4 et 6 requêtes simultanées, et on garde le
 * meilleur. Le résultat est mis en cache une heure — un calibrage coûte ~10 s.
 *
 * @param {{niveaux?: number[], cache?: string, url?: string, modele?: string}} [options]
 * @returns {Promise<{parallele: number, debits: object, mesure: boolean}>}
 */
export async function calibrer({
  niveaux = [1, 2, 4, 6],
  cache = null,
  url = OLLAMA,
  modele = MODELE,
} = {}) {
  const maintenant = Date.now();
  if (cache) {
    try {
      const d = JSON.parse(readFileSync(cache, 'utf8'));
      if (d.modele === modele && maintenant - d.le < 3600_000) {
        return { parallele: d.parallele, debits: d.debits, mesure: false };
      }
    } catch {
      /* pas de cache lisible : on mesure */
    }
  }

  if (!(await disponible(url, modele))) {
    return { parallele: 1, debits: {}, mesure: false, indisponible: true };
  }

  const prompt = 'Réponds par {"ok":true}.';
  const debits = {};
  for (const n of niveaux) {
    const debut = Date.now();
    await Promise.all(
      Array.from({ length: n }, () =>
        interroger(prompt, { url, modele, timeoutMs: 60000 }).catch(() => null),
      ),
    );
    const secondes = Math.max(0.001, (Date.now() - debut) / 1000);
    debits[n] = Number((n / secondes).toFixed(2));
    if (debits[n] < (debits[n / 2] ?? 0)) break; // le débit baisse : inutile d'aller plus loin
  }

  const parallele = Number(
    Object.entries(debits).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 2,
  );
  const resultat = { parallele, debits, mesure: true, modele, le: maintenant };
  if (cache) {
    try {
      mkdirSync(dirname(cache), { recursive: true });
      writeFileSync(cache, JSON.stringify(resultat, null, 1));
    } catch {
      /* le calibrage reste valable pour cette campagne */
    }
  }
  return resultat;
}

/**
 * Pré-filtre déterministe, avant le modèle.
 *
 * Mesure : 200 pages examinées par le modèle en 1 500 s, dont une bonne part de pages
 * commerciales (fiches d'hôtel, agences, réservations). Ces pages n'ont pas besoin d'un
 * modèle pour être écartées : un lexique suffit, et c'est gratuit.
 *
 * On ne jette que ce qui est **sans ambiguïté** : un guide de voyage peut légitimement parler
 * d'hôtels, donc le lexique porte sur l'URL et le titre, pas sur le corps du texte.
 *
 * @param {{url?: string, titre?: string, texte?: string}} page
 * @returns {{garde: boolean, raison?: string}}
 */
export function preFiltre({ url = '', titre = '', texte = '' } = {}) {
  const cible = `${url} ${titre}`.toLowerCase();
  const motifs = [
    ['reservation', /(booking\.com|agoda|expedia|hotels?\.com|trip\.com|airbnb)/],
    ['agence', /(agence de voyage|travel agency|tour operator|voyagiste)/],
    ['hotel', /(^|[\/\s-])(hotel|resort|hostel|guesthouse|bungalow|spa)([\/\s-]|$)/],
    ['restaurant', /(^|[\/\s-])(restaurant|resto|pizzeria|burger|sushi)([\/\s-]|$)/],
    ['vol', /(billet d.avion|vol pas cher|cheap flights|flight booking)/],
    ['promo', /(promo|discount|deal|réduction|offre sp[ée]ciale)/],
  ];

  for (const [raison, motif] of motifs) {
    if (motif.test(cible)) return { garde: false, raison };
  }

  // une page trop courte n'a rien à analyser : ce n'est pas une question de modèle
  if (String(texte).trim().length < 400) return { garde: false, raison: 'trop court' };

  return { garde: true };
}

/**
 * Pertinence de plusieurs pages en **une seule requête**.
 *
 * Un prompt par page paie le préambule à chaque fois ; par lots de 8, le modèle lit huit
 * pages pour le prix d'environ deux. Le verdict reste indexé : une réponse décalée serait
 * pire qu'une absence de réponse, donc on vérifie l'index avant d'accepter.
 *
 * @param {Array<{url: string, titre?: string, texte?: string}>} pages
 * @returns {Promise<Map<string, {pertinent: boolean, raison: string}>|null>}
 */
export async function pertinenceLot(pages, options = {}) {
  if (!pages.length) return new Map();
  const consignes = pages
    .map(
      (p, i) =>
        `PAGE ${i + 1} — ${p.titre ?? ''}\n${String(p.texte ?? '').slice(0, 500)}`,
    )
    .join('\n\n');

  const prompt = `Tu tries des pages web pour un guide de voyage.
Réponds UNIQUEMENT par un objet JSON : {"verdicts":[{"page":1,"pertinent":true|false,"raison":"..."}]}.
Une page est pertinente si elle décrit des lieux à visiter (temple, site, cascade, musée, ville, randonnée).
Elle ne l'est pas si c'est une fiche d'hôtel, une agence, une réservation ou un lien mort.
Donne un verdict pour CHAQUE page, dans l'ordre, sans en omettre.

${consignes}`;

  const doc = await interroger(prompt, {
    ...options,
    timeoutMs: options.timeoutMs ?? 120000,
    // 8 verdicts ≈ 200 tokens ; le défaut de 300 suffit, mais le contexte doit tenir les
    // 8 pages (8 × 500 caractères ≈ 1 400 tokens) + le préambule
    options: { num_ctx: 8192, num_predict: 600, ...(options.options ?? {}) },
  });
  if (!doc || !Array.isArray(doc.verdicts)) return null;

  const map = new Map();
  for (const v of doc.verdicts) {
    const i = Number(v.page) - 1;
    const page = pages[i];
    if (!page || typeof v.pertinent !== 'boolean') continue;
    map.set(page.url, { pertinent: v.pertinent, raison: String(v.raison ?? '').slice(0, 120) });
  }
  // moins de la moitié des verdicts : la réponse est inutilisable
  if (map.size < Math.ceil(pages.length / 2)) return null;
  return map;
}
