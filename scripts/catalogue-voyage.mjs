#!/usr/bin/env node
// Ajoute (ou met à jour) la tuile d'un voyage dans data/destinations.json.
// Un voyage n'est pas une destination : il a une page propre et compte des jours, pas des lieux.
import path from 'node:path';
import { lireJson, ecrireJson } from '../tools/io.mjs';

const arg = (n, d = null) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const RACINE = path.resolve(import.meta.dirname, '..');
const slug = arg('slug');
if (!slug) { console.error('✗ --slug requis'); process.exit(1); }

const plan = lireJson(path.join(RACINE, 'data', 'voyages', slug, 'plan.json'), null);
if (!plan) { console.error(`✗ data/voyages/${slug}/plan.json introuvable`); process.exit(1); }

const vivier = path.join(RACINE, 'data', 'destinations.json');
const cat = lireJson(vivier, { version: '1.0', destinations: [] });
const liste = cat.destinations;

// couverture : la première photo d'un A couvert, sinon rien
const premierA = plan.jours.flatMap((j) => j.etapes ?? []).find((e) => e.tier === 'A');
let cover = null;
for (const pays of plan.pays ?? []) {
  const full = lireJson(path.join(RACINE, 'data', pays, 'poi-full.json'), null);
  if (!full) continue;
  const p = (full.poi ?? full).find((x) => premierA && x.id === premierA.id);
  if (p?.media?.thumb) { cover = `${pays}/${p.media.thumb}`; break; }
}

const entree = {
  slug,
  nom: `${plan.depart.nom} → ${plan.troncons.at(-1)?.vers ?? plan.arrivee.nom}`,
  sous_titre: `${plan.joursTotal} jours · ${plan.couverture.a_couverts}/${plan.couverture.a_total} immanquables`,
  type: 'voyage',
  page: `voyage.html?d=${encodeURIComponent(slug)}`,
  count: plan.jours.filter((j) => j.type === 'visites').length,
  unite: 'jours de visite',
  tiers: { A: plan.couverture.a_total, B: plan.selection.b, C: 0 },
  pays: plan.pays,
  maj: new Date().toISOString().slice(0, 10),
  ...(cover ? { cover } : {}),
};

const i = liste.findIndex((d) => d.slug === slug);
if (i >= 0) liste[i] = entree; else liste.push(entree);
ecrireJson(vivier, { ...cat, destinations: liste });
console.log(`✓ tuile voyage « ${entree.nom} » — ${entree.count} jours, A ${entree.tiers.A}`);
