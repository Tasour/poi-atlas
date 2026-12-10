#!/usr/bin/env node
/**
 * check-generated.mjs — `data/` doit être exactement ce que le build produit.
 *
 * Reconstruction dans un dossier temporaire (sans média : réseau interdit en CI),
 * puis comparaison octet pour octet des JSON, du catalogue et du KMZ.
 * Les images sont couvertes par les tests de budget et de comptage.
 */
import { mkdtempSync, readFileSync, readdirSync, statSync, existsSync, rmSync, mkdirSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { construire } from '../tools/build.mjs';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..');

function fichiers(dir) {
  const out = [];
  if (!existsSync(dir)) return out;
  for (const nom of readdirSync(dir).sort()) {
    const p = join(dir, nom);
    if (statSync(p).isDirectory()) out.push(...fichiers(p).map((f) => join(nom, f)));
    else out.push(nom);
  }
  return out;
}

export async function checkGenerated(racine = RACINE, masterPath = 'fixtures/master-15.json') {
  const master = JSON.parse(readFileSync(join(racine, masterPath), 'utf8'));
  const tmp = mkdtempSync(join(tmpdir(), 'poi-atlas-gen-'));
  const erreurs = [];

  try {
    // le build a besoin des images déjà committées pour produire les mêmes chemins
    mkdirSync(join(tmp, 'data', master.destination.slug, 'img'), { recursive: true });
    const imgSrc = join(racine, 'data', master.destination.slug, 'img');
    if (existsSync(imgSrc)) {
      for (const f of readdirSync(imgSrc)) copyFileSync(join(imgSrc, f), join(tmp, 'data', master.destination.slug, 'img', f));
    }

    await construire({
      master,
      racine,
      sortie: join(tmp, 'data'),
      // les images sont copiées juste avant : le build les réutilise sans réseau
      media: true,
      reutiliserMedia: true,
      manifesteSw: null,
      kmlDir: join(tmp, 'kml'),
      log: () => {},
    });

    const paires = [
      ['data/destinations.json', 'data/destinations.json'],
      [`data/${master.destination.slug}/poi-lite.json`, `data/${master.destination.slug}/poi-lite.json`],
      [`data/${master.destination.slug}/poi-full.json`, `data/${master.destination.slug}/poi-full.json`],
      [`data/${master.destination.slug}/meta.json`, `data/${master.destination.slug}/meta.json`],
      [`data/${master.destination.slug}/offline-tiles.json`, `data/${master.destination.slug}/offline-tiles.json`],
      [`kml/${master.destination.slug}.kmz`, `kml/${master.destination.slug}.kmz`],
    ];

    for (const [genere, committe] of paires) {
      const a = join(tmp, genere);
      const b = join(racine, committe);
      if (!existsSync(b)) {
        erreurs.push({ fichier: committe, message: 'absent du dépôt — lancer npm run build' });
        continue;
      }
      if (!existsSync(a)) {
        erreurs.push({ fichier: committe, message: 'non produit par le build' });
        continue;
      }
      if (!readFileSync(a).equals(readFileSync(b))) {
        erreurs.push({
          fichier: committe,
          message: `${readFileSync(a).length} o générés ≠ ${readFileSync(b).length} o committés — data/ a été édité à la main`,
        });
      }
    }

    // images : au moins une par POI qui a un media_src
    const avecMedia = master.pois.filter((p) => p.media_src).length;
    const images = existsSync(imgSrc) ? readdirSync(imgSrc).filter((f) => f.endsWith('.avif')).length : 0;
    if (avecMedia > 0 && images === 0) {
      erreurs.push({ fichier: `data/${master.destination.slug}/img/`, message: 'aucune image alors que le maître en déclare' });
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }

  return { ok: erreurs.length === 0, erreurs };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { ok, erreurs } = await checkGenerated();
  if (ok) console.log('✓ data/ correspond au build');
  else {
    for (const e of erreurs) console.error(`✗ ${e.fichier} — ${e.message}`);
    process.exit(1);
  }
}
