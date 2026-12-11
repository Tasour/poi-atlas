/**
 * tools/build.mjs — orchestration du build. La seule couche qui écrit sur le disque.
 *
 * master.json → data/ (lite, full, meta, tuiles, images) + kml/ + sw-manifest.json
 * Aucune date du jour : tout vient de `master.genere_le`. Deux builds = mêmes octets.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { LARGEURS, nomFichier, statistiques, taillesPourTier, versFull, versLite } from '../build/poi.mjs';
import { entreeDestination, manifesteServiceWorker, metaDestination } from '../build/manifeste.mjs';
import { auditerPays } from './audit-pays.mjs';

/** Fusionne une destination dans un catalogue existant, par slug, trié par slug.
 *  Construire la Thaïlande ne doit pas effacer le Cambodge. */
export function fusionnerCatalogue(existant, entree) {
  const liste = Array.isArray(existant?.destinations) ? existant.destinations : [];
  const autres = liste.filter((d) => d.slug !== entree.slug);
  return [...autres, entree].sort((a, b) => a.slug.localeCompare(b.slug));
}
import { estimerOctets, enumererPacks } from '../build/tiles.mjs';
import { entreesKmz } from '../build/kmz.mjs';
import { json } from '../build/json.mjs';
import { zip } from '../build/zip.mjs';
import { telecharger } from './commons.mjs';
import { encoder } from './media.mjs';

/**
 * @param {object} options
 * @param {object} options.master              contenu de master.json
 * @param {string} options.racine              racine du dépôt
 * @param {string} [options.sortie]            dossier des données, relatif à racine ('data')
 * @param {boolean} [options.media]            encoder les images (réseau)
 * @param {boolean} [options.reutiliserMedia]  ne pas réencoder un AVIF déjà présent
 * @param {number} [options.jobs]              encodages simultanés (4)
 * @param {string|null} [options.manifesteSw]  chemin du manifeste SW, ou null pour ne pas l'écrire
 * @param {string} [options.kmlDir]            dossier du KMZ ('kml')
 * @param {(msg: string) => void} [options.log]
 */
export async function construire({
  master,
  racine,
  sortie = 'data',
  media = true,
  reutiliserMedia = true,
  jobs = 4,
  manifesteSw = 'sw-manifest.json',
  kmlDir = 'kml',
  log = () => {},
}) {
  let dest = master.destination;
  const racineData = isAbsolute(sortie) ? sortie : join(racine, sortie);
  const dirData = join(racineData, dest.slug);
  const dirImg = join(dirData, 'img');
  mkdirSync(dirImg, { recursive: true });

  const bilan = {
    slug: dest.slug,
    images: 0,
    images_erreur: [],
    depassements: [],
    sans_coord: [],
  };

  // ---------- 1. médias
  const medias = new Map();
  if (media) {
    // Les images du tier C ne servent presque jamais (elles n'apparaissent qu'en zoom
    // maximum sur la carte). Mesuré : 508 images AVIF prenaient plus de 40 minutes.
    // On illustre tout A+B, et un échantillon de C — le reste garde son marqueur.
    const PLAFOND_C = Number(process.env.POI_ATLAS_IMAGES_C ?? 150);
    let cRestants = PLAFOND_C;
    const aTraiter = master.pois.filter((poi) => {
      if (!poi.media_src) return false;
      const tailles = taillesPourTier(poi.tier);
      const base = join(dirImg, nomFichier(poi.id));
      const tousPresents = tailles.every((t) => existsSync(`${base}-${LARGEURS[t]}.avif`));
      if (poi.tier === 'C') {
        if (tousPresents) {
          medias.set(poi.id, { tailles });
          return false;
        }
        if (cRestants <= 0) return false;
        cRestants--;
      }
      if (reutiliserMedia && tousPresents) {
        medias.set(poi.id, { tailles });
        return false;
      }
      return true;
    });

    // 4 encodages en parallèle : sharp utilise le pool libuv, et les médias
    // sont indépendants — l'ordre d'écriture n'influence aucun octet produit.
    await executerParPaquets(aTraiter, jobs, async (poi) => {
      const tailles = taillesPourTier(poi.tier);
      const base = join(dirImg, nomFichier(poi.id));
      try {
        const source = await telecharger(poi.media_src.commons_fichier, {
          largeur: tailles.includes('hero') ? LARGEURS.hero : LARGEURS.card,
          cache: join(racine, '.cache', 'commons'),
        });
        const encode = await encoder(source, tailles);
        for (const t of tailles) {
          writeFileSync(`${base}-${LARGEURS[t]}.avif`, encode[t].data);
          if (encode[t].depassement) {
            bilan.depassements.push({ id: poi.id, taille: t, octets: encode[t].octets, budget: encode[t].budget });
          }
        }
        medias.set(poi.id, { tailles });
        bilan.images++;
      } catch (e) {
        bilan.images_erreur.push({ id: poi.id, message: String(e.message ?? e) });
      }
    });
  }

  // ---------- 2. lite / full
  const lite = [];
  const full = [];
  for (const poi of master.pois) {
    const l = versLite(poi);
    if (l) lite.push(l);
    else bilan.sans_coord.push(poi.id);
    full.push(versFull(poi, medias.get(poi.id) ?? null));
  }

  writeFileSync(join(dirData, 'poi-lite.json'), json({ version: '1.0', slug: dest.slug, pois: lite }));
  writeFileSync(join(dirData, 'poi-full.json'), json({ version: '1.0', slug: dest.slug, pois: full }));

  // ---------- 3. tuiles hors ligne
  // Un tier A mérite z14 (on y va, on s'y gare), un tier B/C se contente de z13 :
  // c'est ce qui fait tenir une destination entière en quelques téléchargements.
  const avecCoord = master.pois.filter((p) => Array.isArray(p.coord));
  const pointsA = avecCoord.filter((p) => p.tier === 'A').map((p) => p.coord);
  const pointsAutres = avecCoord.filter((p) => p.tier !== 'A').map((p) => p.coord);
  const { packs } = enumererPacks({
    bbox: dest.bbox,
    groupes: [
      { points: pointsA, zMax: 14, rayonKm: 2 },
      { points: pointsAutres, zMax: 13, rayonKm: 2 },
    ],
  });
  const packsEstimes = estimerOctets(packs);
  writeFileSync(
    join(dirData, 'offline-tiles.json'),
    json({
      version: '1.0',
      slug: dest.slug,
      style: 'https://tiles.openfreemap.org/styles/liberty',
      packs: packsEstimes,
    }),
  );

  // ---------- 4. meta et catalogue
  // `nom_en` : la fiche projet le porte ; un master produit avant cette information n'en a
  // pas, et le masque hors-pays en a besoin (les polygones Natural Earth sont en anglais)
  if (!dest.nom_en) {
    try {
      const f = join(racine, 'projets', dest.slug, 'projet.json');
      if (existsSync(f)) dest.nom_en = JSON.parse(readFileSync(f, 'utf8')).nom_en ?? null;
    } catch {
      /* pas de fiche : le masque restera inactif, ce qui est visible */
    }
  }
  const maj = master.genere_le;
  writeFileSync(
    join(dirData, 'meta.json'),
    json(metaDestination({ destination: dest, pois: master.pois, maj, packs: packsEstimes })),
  );

  const vedette = master.pois.filter((p) => p.media_src).sort((a, b) => b.score - a.score)[0];
  // Plusieurs projets cohabitent : on met à jour **l'entrée de ce slug**, on ne remplace pas
  // le catalogue. Écraser aurait fait disparaître le Cambodge en construisant la Thaïlande.
  const cheminCatalogue = join(racineData, 'destinations.json');
  let existant = null;
  if (existsSync(cheminCatalogue)) {
    try {
      existant = JSON.parse(readFileSync(cheminCatalogue, 'utf8'));
    } catch {
      existant = null;
    }
  }

  // audit géométrique : la bbox a déjà laissé passer 692 entités cambodgiennes en Thaïlande
  const audit = auditerPays(master, racine);
  writeFileSync(
    join(racineData, master.destination.slug, 'audit.json'),
    JSON.stringify({ ...audit, genere_le: new Date().toISOString().slice(0, 10) }, null, 1),
  );
  if (audit.verdict === 'invalide') {
    log(`  ⚠ audit : ${audit.hors}/${audit.entites} entité(s) hors du pays — tuile marquée`);
  }
  dest = { ...dest, audit };

  const entree = entreeDestination({
    destination: dest,
    pois: master.pois,
    maj,
    cover: vedette ? `img/${nomFichier(vedette.id)}-800.avif` : undefined,
  });
  writeFileSync(
    cheminCatalogue,
    json({ version: '1.0', destinations: fusionnerCatalogue(existant, entree) }),
  );

  // ---------- 5. KMZ
  const entrees = entreesKmz(master.pois);
  const epoch = Math.floor(new Date(`${maj}T00:00:00Z`).getTime() / 1000);
  const dirKml = isAbsolute(kmlDir) ? kmlDir : join(racine, kmlDir);
  mkdirSync(dirKml, { recursive: true });
  writeFileSync(join(dirKml, `${dest.slug}.kmz`), zip(entrees, { epoch }));

  // ---------- 6. manifeste du service worker
  const fichiers = [];
  const ajouter = (relatif) => {
    const abs = join(racine, relatif);
    if (!existsSync(abs)) return;
    for (const nom of readdirSync(abs).sort()) {
      const p = join(abs, nom);
      if (statSync(p).isDirectory()) ajouter(join(relatif, nom));
      else fichiers.push({ chemin: relatif + '/' + nom, contenu: readFileSync(p) });
    }
  };
  if (isAbsolute(sortie)) {
    for (const nom of readdirSync(racineData).sort()) {
      ajouterDossierAbsolu(join(racineData, nom), `${dest.slug}/${nom}`, fichiers);
    }
  } else {
    ajouter(sortie);
  }
  ajouter('app');

  let manifeste = null;
  if (manifesteSw) {
    manifeste = manifesteServiceWorker({ version: maj, fichiers });
    writeFileSync(join(racine, manifesteSw), json(manifeste));

    // Chaque déploiement doit produire un `sw.js` différent : sans cela le navigateur
    // garde l'ancien service worker et sert la donnée du premier jour indéfiniment
    // (mesuré : 15 lieux affichés sur téléphone pour 1 020 publiés).
    const fichierSw = join(racine, 'sw.js');
    if (existsSync(fichierSw)) {
      const source = readFileSync(fichierSw, 'utf8');
      const marque = /const VERSION = '[^']*';/;
      if (marque.test(source)) {
        writeFileSync(fichierSw, source.replace(marque, `const VERSION = '${manifeste.empreinte}';`));
      }
    }
  }

  const st = statistiques(master.pois);
  log(
    `build ${dest.slug} — ${st.total} POI (${st.tiers.A}/${st.tiers.B}/${st.tiers.C}) · ` +
      `${lite.length} sur la carte · ${bilan.images} image(s) encodée(s) · ` +
      `${packsEstimes.reduce((n, p) => n + p.count, 0)} tuiles · KMZ ${entrees.length} liste(s)`,
  );
  if (bilan.sans_coord.length) log(`  sans coordonnée (hors carte) : ${bilan.sans_coord.join(', ')}`);
  for (const e of bilan.images_erreur) log(`  image impossible : ${e.id} — ${e.message}`);
  for (const d of bilan.depassements) log(`  budget dépassé : ${d.id} ${d.taille} ${d.octets}/${d.budget} o`);

  return { ...bilan, lite: lite.length, packs: packsEstimes, manifeste, cheminKmz: join(dirKml, `${dest.slug}.kmz`) };
}

/**
 * Exécute `tache` sur `items` avec au plus `n` opérations simultanées.
 * Les items sont indépendants : l'ordre n'influence aucun fichier produit.
 */
async function executerParPaquets(items, n, tache) {
  const file = [...items];
  const ouvriers = Array.from({ length: Math.max(1, Math.min(n, file.length)) }, async () => {
    while (file.length) await tache(file.shift());
  });
  await Promise.all(ouvriers);
}

function ajouterDossierAbsolu(abs, prefixe, fichiers) {  if (statSync(abs).isDirectory()) {
    for (const nom of readdirSync(abs).sort()) {
      ajouterDossierAbsolu(join(abs, nom), `${prefixe}/${nom}`, fichiers);
    }
  } else {
    fichiers.push({ chemin: prefixe, contenu: readFileSync(abs) });
  }
}
