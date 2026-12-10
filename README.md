# poi-atlas

**Un catalogue de lieux, pas une liste de liens.**

Chaque recherche (un pays, une région) devient une tuile. On l'ouvre, on obtient une carte
plein écran de POI touristiques — fuites, temples, points de vue — chacun avec une fiche faite
pour décider *j'y vais ou pas* : le premier paragraphe de Wikipédia, ce qu'en disent les
voyageurs, et le pratique (durée, tarif, horaires, accès).

- **Hors ligne total** : PWA installable, contenu précaché, fond de carte schématique embarqué.
- **Exportable** : un `.kmz` multi-listes à importer dans Organic Maps avant de partir.
- **Traçable** : chaque fait porte sa source, chaque image sa licence, chaque score ses composantes.

**En ligne : <https://tasour.github.io/poi-atlas/>**

Banc de test : le Cambodge (15 POI de référence dans `fixtures/`).

## Mise en ligne

Chaque `git push` sur `master` déclenche `.github/workflows/pages.yml` : le site est assemblé
dans `_site/` (index, `app/`, `data/`, `kml/`, manifeste du service worker, `.nojekyll`) puis
déployé par artifact. Les données ne sont pas dupliquées dans git : l'arborescence publiée est
exactement celle testée en local, donc les chemins relatifs restent valides.

*Piège connu* : relancer un run déjà terminé ré-uploade un second artefact `github-pages` et le
déploiement refuse (« Multiple artifacts »). Purger les artefacts du run avant de le relancer :

```bash
for id in $(gh api repos/Tasour/poi-atlas/actions/runs/<id>/artifacts -q '.artifacts[].id'); do
  gh api -X DELETE repos/Tasour/poi-atlas/actions/artifacts/$id
done
gh run rerun <id> --failed
```

## Campagne de collecte

```bash
node scripts/collecte.mjs --pages 40 --profondeur 1
```

Vivier structuré (Wikidata + Overpass + UNESCO), collecte bornée, mentions par gazetteer,
score, puis `runs/<id>/rapport.md` avec les volumes, les tiers et **les entités jamais citées**.
Tout est mis en cache : relancer ne retélécharge rien.

## Preuve

```bash
node scripts/preuve.mjs --run <id>
```

Rappel contre l'UNESCO et contre les entités les plus notables, courbe de saturation, complétude
des fiches. Le rapport archivé est `docs/evidence/P14-rapport.md`, avec sa relecture de précision
et ses limites.

## Production

```bash
node scripts/produire.mjs --run <id> --top 40
```

Journal → vues Wikimedia → score calibré → `src/master.json` (résumé Wikipédia, image avec
auteur et licence) → build. Les seuils proposés sont écrits dans `calibration.md`.
Le site en ligne sert ce que ce pipeline produit.

## Console d'acquisition

```bash
npm run console        # http://127.0.0.1:4173/console/
```

Outil **local**, non publié. Suivi en direct (SSE) ou rejeu à vitesse choisie, gel de l'affichage,
journal filtrable. Le journal est la vérité : `runs/<id>/events.jsonl`, append-only et validé.

## Démarrage

```bash
npm install
npm run gate          # docs + registre + contrats + tests unitaires
npm run check:contract # valide fixtures/master-15.json contre les schémas
```

Rien à compiler : l'application est en modules ES natifs. Les dépendances sont vendorisées.

## Statut des phases

| Phase | Objet | État |
|---|---|---|
| P0 | Documents et structure | ✓ fermée |
| P1 | Contrats et fixtures | ✓ fermée |
| P2 | Build et artefacts | ✓ fermée |
| P3 | Catalogue | ✓ fermée |
| P4 | Carte plein écran | ✓ fermée |
| P5 | Fiche | ✓ fermée |
| P6 | PWA et hors ligne | ✓ fermée |
| P7 | Export KMZ | ✓ fermée |
| P8 | Console d'acquisition | ✓ fermée |
| P9 | Vues avancées | ✓ fermée |
| P10 | Revue et pré-vol | ✓ fermée |
| P11 | Collecte réelle | ✓ fermée |
| P12 | Vivier et gazetteer | ✓ fermée |
| P13 | Score calibré et production | ✓ fermée |
| P14 | Preuve et licences | ✓ fermée |
| P15 | Version publiée | à faire |
| P8–P10 | Console d'acquisition | à venir |
| P11–P13 | Pipeline de collecte | à venir |
| P14–P15 | Run Cambodge et durcissement | à venir |

Le plan complet vit hors du dépôt : `plan-poi-atlas.md` (conception) et
`plan-poi-atlas-implementation.md` (phases et vagues de tests).

## Structure

```
schemas/      JSON Schema — source des validateurs
src/          master.json, seule source éditée à la main
fixtures/     jeux de test figés et reproductibles
build/        fonctions pures (aucune E/S à l'import)
tools/        pipeline, seule couche réseau
app/          client sans build (ES modules natifs)
data/         GÉNÉRÉ — jamais édité (gate de fraîcheur)
tests/        unitaires, contrats, golden, e2e, visuel
scripts/      gates
docs/         schéma de données, design, pipeline, tests, ADR
```

Les frontières sont décrites dans [`ARCHITECTURE.md`](ARCHITECTURE.md) et ne sont pas négociables :
`build/` est pur, `tools/` seul parle au réseau, `data/` est généré.

## Documentation

| Fichier | Contenu |
|---|---|
| [`ARCHITECTURE.md`](ARCHITECTURE.md) | modules, frontières, flux |
| [`docs/DATA-SCHEMA.md`](docs/DATA-SCHEMA.md) | contrat de données, règles anti-invention |
| [`docs/DESIGN.md`](docs/DESIGN.md) | tokens, layouts, les 5 états, accessibilité |
| [`docs/PIPELINE.md`](docs/PIPELINE.md) | les 10 étages, événements, reprise |
| [`docs/OFFLINE.md`](docs/OFFLINE.md) | les 3 niveaux hors ligne, budget de tuiles |
| [`docs/TESTING.md`](docs/TESTING.md) | trois voies, gates, test de retrait |
| [`docs/FEATURES.md`](docs/FEATURES.md) | registre des features |
| [`docs/ADR/`](docs/ADR/) | décisions d'architecture datées |
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | commits, branches, checklist |
| [`AGENTS.md`](AGENTS.md) | règles pour les agents |

## Licences

Code MIT. Textes Wikipédia sous CC BY-SA 4.0, photographies sous leur licence propre
(auteur et licence affichés dans chaque fiche), données OpenStreetMap sous ODbL,
tuiles OpenFreeMap avec attribution OSM + OpenMapTiles. Détail dans [`LICENSES.md`](LICENSES.md).

Chaque image du dépôt est référencée avec son auteur, sa licence et son URL source :
c'est vérifié par le gate `licences`.
