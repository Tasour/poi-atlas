# P19 — les lieux que les bases ignorent

## Le problème mesuré

Le certificat nommait 96 listings Wikivoyage sans entrée dans le vivier : galeries, ateliers,
marchés locaux, terrasses. Ce sont précisément les lieux qu'un voyageur regrette de ne pas
avoir vus — et aucune base de données ne les connaît.

## Ce qui a été fait

`depuisWikivoyageLieux()` lit les listings `{{voir}}` et `{{faire}}`, écarte ce qui n'est pas
un lieu (restaurants, hôtels, boutiques, agences) et produit des candidats :

| Origine de la coordonnée | Nombre |
|---|---|
| donnée par le wiki (`latitude`/`longitude`) | 30 |
| géocodée par Nominatim (1 req/s, cache) | 48 |
| **total admis** | **78** |

Le géocodage est **tracé** (`geocodage: "nominatim"`) : un point deviné n'est pas un relevé.

## Ce que ça change sur la carte

| | avant | après |
|---|---|---|
| POI publiés | 780 | **1 321** |
| tier A / B / C | 19/55/706 | 22/77/1 222 |
| listings Wikivoyage couverts | 44/45 (98 %) | **24/24 (100 %)** |
| tuiles hors ligne | 2 908 | 3 546 |

## Ce que le certificat a corrigé dans sa propre mesure

Premier calcul après ajout : « listings couverts 72/87 (83 %) ». C'était **circulaire** — les
entités Wikivoyage venaient d'entrer dans le vivier, donc le dénominateur grossissait avec nos
propres entrées. La référence est désormais limitée aux entités **des bases** (Wikidata, OSM,
UNESCO). Un certificat qui se note sur sa propre entrée ne vaut rien.

## Limites, nommées

- **117 listings restent hors des bases** : restaurants, galeries, boutiques. Ils n'ont pas leur
  place dans un atlas de lieux, et le certificat les compte au lieu de les cacher.
- **48 points géocodés** reposent sur Nominatim : un nom ambigu peut pointer à 2 km. Le champ
  `geocodage` le dit, la fiche ne prétend pas à une précision de relevé.
- **Images** : 64/99 des fiches A+B en ont une (65 %). Les lieux de Wikivoyage n'ont pas de photo
  sur Commons — c'est une limite des sources, pas un oubli du pipeline.
