/**
 * app/js/hors-ligne-page.mjs — gestionnaire de packs hors ligne.
 *
 * Ce que la page fait, et rien de plus :
 *   - vérifier qu'un pack tient dans les plafonds du fournisseur avant de le proposer ;
 *   - télécharger les tuiles à 4 requêtes parallèles, avec progression et arrêt possible ;
 *   - cacher aussi le style, les glyphes et les sprites, sans quoi la carte hors ligne
 *     s'afficherait sans un seul libellé ;
 *   - permettre de purger ce qui a été téléchargé.
 */
import {
  LOTS_PARALLELES,
  depassement,
  formaterDuree,
  formaterOctets,
  gabaritDepuis,
  glyphesDepuis,
  nomCacheTuiles,
  packValide,
  reste,
  urlTuile,
} from './hors-ligne.mjs';
import { empreinteCourante, enregistrer } from './enregistrement.mjs';

const STYLE = 'https://tiles.openfreemap.org/styles/liberty';

const $ = (sel, racine = document) => racine.querySelector(sel);
const el = (balise, classe, texte) => {
  const n = document.createElement(balise);
  if (classe) n.className = classe;
  if (texte !== undefined) n.textContent = texte;
  return n;
};

let slug = 'cambodge';
let empreinte = null;
let manifeste = null;
let paquets = [];
let telechargements = new Map(); // id → {fait, total, octets, debut, arret}

// ---------------------------------------------------------------- gabarits

async function ressourcesDuStyle() {
  const r = await fetch(STYLE, { cache: 'no-store' });
  if (!r.ok) throw new Error(`style ${r.status}`);
  const style = await r.json();

  const urls = new Set();

  // gabarit des tuiles : le style pointe souvent vers un TileJSON
  let gabarit = gabaritDepuis(style);
  if (gabarit && gabarit.tilejson) {
    const tj = await (await fetch(gabarit.tilejson)).json();
    urls.add(gabarit.tilejson);
    gabarit = tj.tiles?.[0] ?? null;
  }

  if (style.sprite) {
    for (const suffixe of ['.json', '.png', '@2x.json', '@2x.png']) urls.add(style.sprite + suffixe);
  }
  for (const u of glyphesDepuis(style)) urls.add(u);
  if (style.glyphs) urls.add(style.glyphs);

  return { gabarit, urls: [...urls] };
}

// ---------------------------------------------------------------- état

async function compterDansCache(nom, tuiles) {
  if (!('caches' in self)) return 0;
  // caches.open() crée le cache s'il n'existe pas : sans ce test, purger puis
  // rafraîchir ressusciterait un cache vide à chaque affichage
  if (!(await caches.has(nom))) return 0;
  const cache = await caches.open(nom);
  const cles = new Set((await cache.keys()).map((r) => new URL(r.url).pathname));
  return tuiles.filter((t) => [...cles].some((p) => p.includes(t))).length;
}

async function rafraichirEtat() {
  const zone = $('#packs');
  zone.replaceChildren();
  const nom = nomCacheTuiles(slug, empreinte);

  for (const pack of paquets) {
    const raisons = depassement(pack);
    const present = await compterDansCache(nom, pack.tuiles);
    const ligne = el('li', 'pack');
    ligne.dataset.pack = pack.id;

    const entete = el('div', 'pack-entete');
    entete.append(el('strong', null, pack.id));
    entete.append(el('span', 'pack-meta', `${pack.tuiles.length} tuiles · z${pack.z_min}–${pack.z_max} · ~${formaterOctets(pack.octets_estimes ?? pack.tuiles.length * 30000)}`));
    ligne.append(entete);

    const barre = el('div', 'barre');
    const jauge = el('div', 'barre-remplie');
    jauge.style.width = `${Math.round((present / pack.tuiles.length) * 100)}%`;
    barre.append(jauge);
    ligne.append(barre);

    const etat = el('p', 'pack-etat');
    etat.dataset.etat = present === pack.tuiles.length ? 'complet' : present ? 'partiel' : 'absent';
    etat.textContent =
      present === pack.tuiles.length
        ? 'Complet'
        : present > 0
          ? `${present} / ${pack.tuiles.length} tuiles déjà en cache`
          : raisons.length
            ? `Non proposé : ${raisons.join(', ')}`
            : 'À télécharger';
    ligne.append(etat);

    const actions = el('div', 'pack-actions');
    const bouton = el(
      'button',
      'bouton',
      present === pack.tuiles.length ? 'Retélécharger' : 'Télécharger',
    );
    bouton.type = 'button';
    bouton.disabled = raisons.length > 0;
    bouton.addEventListener('click', () => lancer(pack, bouton, ligne, barre, etat));

    const purger = el('button', 'bouton bouton-discret', 'Purger');
    purger.type = 'button';
    purger.disabled = present === 0;
    purger.addEventListener('click', async () => {
      await caches.delete(nom);
      await rafraichirEtat();
    });

    actions.append(bouton, purger);
    ligne.append(actions);
    zone.append(ligne);
  }
}

// ---------------------------------------------------------------- téléchargement

async function lancer(pack, bouton, ligne, barre, etat) {
  const nom = nomCacheTuiles(slug, empreinte);
  const cache = await caches.open(nom);
  const etatDL = { fait: 0, total: pack.tuiles.length, octets: 0, debut: Date.now(), arret: false };
  telechargements.set(pack.id, etatDL);

  bouton.disabled = true;
  bouton.textContent = 'Arrêter';
  bouton.onclick = () => {
    etatDL.arret = true;
  };

  const jauge = barre.querySelector('.barre-remplie');
  const maj = () => {
    const pct = Math.round((etatDL.fait / etatDL.total) * 100);
    jauge.style.width = `${pct}%`;
    const ecoule = (Date.now() - etatDL.debut) / 1000;
    const debit = ecoule > 0 ? etatDL.fait / ecoule : 0;
    const r = reste(etatDL.total - etatDL.fait, debit);
    etat.textContent =
      `${etatDL.fait} / ${etatDL.total} tuiles · ${formaterOctets(etatDL.octets)}` +
      (r === null ? '' : ` · reste ${formaterDuree(r)}`);
  };

  try {
    const { gabarit, urls } = await ressourcesDuStyle();
    if (!gabarit) throw new Error('gabarit de tuiles introuvable dans le style');

    // le style, les sprites et les glyphes : sans eux, la carte hors ligne est muette
    for (const u of urls) {
      try {
        const reponse = await fetch(u);
        if (reponse.ok) await cache.put(u, reponse);
      } catch {
        /* une police manquante ne doit pas annuler le pack */
      }
    }

    const file = [...pack.tuiles];
    await Promise.all(
      Array.from({ length: LOTS_PARALLELES }, async () => {
        while (file.length && !etatDL.arret) {
          const cle = file.shift();
          const url = urlTuile(gabarit, cle);
          try {
            const reponse = await fetch(url, { cache: 'no-cache' });
            if (reponse.ok) {
              const taille = Number(reponse.headers.get('content-length')) || 0;
              await cache.put(url, reponse);
              etatDL.octets += taille;
            }
          } catch {
            /* une tuile manquante laisse un trou minuscule, pas une erreur bloquante */
          }
          etatDL.fait++;
          maj();
        }
      }),
    );
  } catch (e) {
    etat.textContent = `Échec : ${e.message}`;
    etat.dataset.etat = 'erreur';
    bouton.disabled = false;
    bouton.textContent = 'Réessayer';
    bouton.onclick = () => lancer(pack, bouton, ligne, barre, etat);
    return;
  }

  telechargements.delete(pack.id);
  await rafraichirEtat();
}

// ---------------------------------------------------------------- démarrage

async function demarrer() {
  const params = new URLSearchParams(location.search);
  if (params.get('d')) slug = params.get('d');

  const resultat = await enregistrer();
  $('#sw-etat').textContent = resultat.ok
    ? 'Service worker actif : le contenu est disponible hors ligne.'
    : `Service worker indisponible : ${resultat.raison}`;

  empreinte = (await empreinteCourante()) ?? 'dev';

  try {
    manifeste = await (await fetch('../sw-manifest.json', { cache: 'no-store' })).json();
    $('#taille-app').textContent = `${formaterOctets(manifeste.total_octets)} · ${manifeste.fichiers.length} fichiers`;
  } catch {
    $('#taille-app').textContent = 'inconnue';
  }

  try {
    const r = await fetch(`../data/${slug}/offline-tiles.json`);
    if (!r.ok) throw new Error(`manifeste de tuiles ${r.status}`);
    const doc = await r.json();
    paquets = (doc.packs ?? []).filter(packValide);
    if (paquets.length !== (doc.packs ?? []).length) {
      $('#titres').append(el('p', 'message', 'Certains paquets déclarés sont invalides et ont été ignorés.'));
    }
  } catch (e) {
    $('#packs').append(el('li', 'message', `Aucun pack de tuiles disponible pour cette destination (${e.message}).`));
    return;
  }

  await rafraichirEtat();

  if (navigator.storage?.estimate) {
    const { usage = 0, quota = 0 } = await navigator.storage.estimate();
    $('#stockage').textContent = `${formaterOctets(usage)} utilisés sur ${formaterOctets(quota)} autorisés`;
  }
}

demarrer();
