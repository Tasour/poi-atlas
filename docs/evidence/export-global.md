# Preuve — export Organic Maps « atlas complet »

Date : 2026-12-13. Commande : `npm run export:global`.

## Mesures

| Grandeur | Mesure |
|---|---|
| Collections KML dans le KMZ | 235 |
| Points (`<Point>`) | 4 865 |
| Tracés (`<LineString>`) | 4 220 |
| Taille de `kml/atlas-complet.kmz` | 8 222 515 octets (8,2 Mo) |
| Cartes pays couvertes | 5 (Cambodge, Laos, Malaisie, Thaïlande, Vietnam) |
| Voyages couverts | 1 (`kl-bkk-kh`) |
| Plans d'itinéraire couverts | 44 |

Le KMZ est une archive « store » déterministe : horodatage DOS fixe, entrées triées par nom.
Deux constructions successives donnent les mêmes octets (test de contrat).

## Ce qui garantit le 100 %

Le test `tests/contract/kmz-global.test.mjs` compte les `<Point>` de l'archive livrée et les
compare à la somme calculée **depuis les sources**, jamais depuis l'archive :

- `data/<pays>/poi-lite.json` : tous les POI géolocalisés de chaque carte ;
- `data/<pays>/itineraire.json` : toutes les étapes d'itinéraire géolocalisées ;
- `data/voyages/<slug>/poi-lite.json` : tous les POI du voyage ;
- `data/voyages/<slug>/plan.json` : étapes de chaque journée (coordonnée retrouvée dans le
  POI public par son id) et villes imposées ;
- les tracés `itineraire.geojson`, `plans/<id>.geojson`, `plan.geojson`, `trace.geojson` et
  `route.geojson` sont exportés comme `LineString`, en plus des points.

Aucune déduplication n'est faite : un lieu présent dans une carte et dans un itinéraire
apparaît dans les deux collections, avec le nom de son origine. C'est le prix du « 100 % ».

## Aller-retour Organic Maps

Non mesuré : Organic Maps n'est pas installé sur cette machine. Le contrat d'import a été
vérifié sur la mécanique documentée dans `docs/ADR/0004-kmz-aller-retour.md` :
une liste par KML interne, `mwm:name` pour le nom lisible, styles `mwm:` pour les couleurs.
L'aller-retour dans l'application reste à faire avant de considérer l'import prouvé.
