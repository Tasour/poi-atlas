# P41 — la notoriété manquait, pas les seuils

## Le diagnostic

La Thaïlande publiée : **834 POI, 2 A / 4 B / 828 C**. Ce n'était pas un problème de seuils.

```
vivier TH (avant) : 1 351 entités
  osm       1 279   ← objets OSM sans identité encyclopédique
  wikidata      0   ← HTTP 500 pendant la construction
avec QID            111 / 1 351
avec sitelinks        0
```

Le journal de campagne l'écrivait : `pool → {"erreurs":[{"source":"wikidata","message":"HTTP 500"}]}`,
et la campagne **continuait**. Sans sitelinks, sans images, sans résumés, 92 % du vivier ne
pouvait structurellement être que C.

## Les corrections

1. **Wikidata interrogée par classe** (11 requêtes légères, cache séparé) au lieu d'une requête
   groupée. Mesuré : la groupée renvoie HTTP 500 ou pend ; par classe, 1 588 entités en 187 s.
2. **Dédoublonnage par identifiant** : `P279*` fait se recouvrir les classes, « palais royal »
   sortait quatre fois.
3. **`enrichirIdentites`** complète chaque entité identifiée par `wbgetentities` (API d'action,
   50 ids par appel) : sitelinks, image, libellé — sans SPARQL.
4. **Vues Wikimedia pour toute entité identifiée**, pas seulement les citées par le corpus.
5. **Source critique en échec = arrêt** (`source_incomplete`), au lieu d'un vivier anonyme.

## Le vivier après

```
entités            2 467  (contre 1 351)
avec QID           1 226
avec sitelinks     1 224  (contre 0)
erreurs                0
plus notables      Preah Vihear (53) · Golden Triangle (52) · palais royal (48) ·
                   parc national de Khao Yai (44) · Ban Chiang (43)
```

Un cas à surveiller : « Angkor » apparaît avec `P17 = Thaïlande` dans Wikidata. Le filtre par
polygone l'écarte — c'est exactement ce que l'audit géométrique sert à attraper.
