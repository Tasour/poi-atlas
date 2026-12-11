# P46 — étiquettes de tuile et enrichissement

## Pourquoi les cinq tuiles disaient « partiel »

Deux causes distinctes, aucune due à un manque de données.

### 1. Le certificat était lu au mauvais endroit

`tools/server.mjs` lisait `data/certificat.json` — le fichier du **dernier pays calculé**.
Les quatre autres répondaient « certificat absent » :

```
laos       certificat complet (5/5 UNESCO, 17/17 notables, 10/10 géolocalisés)
           affiché « partiel · certificat absent »
```

Corrigé : `data/<slug>/certificat.json`.

### 2. La saturation bloquait le label alors qu'elle décrit le corpus

```js
ok: gain !== null && gain < 2      // gain = pente × 100
```

`gain` valait « lieux par page × 100 », présenté comme un pourcentage. Et avec 100 à 400
lieux, `R² ≥ 0,6` est presque inatteignable : la ligne serait restée rouge après 3 000 pages.

Décision : la saturation devient **informative** (comme les images et les listings), et
s'affiche dans la bonne unité — `+3,6 lieux / 100 pages`.

### 3. Trois états au lieu de deux

| État | Condition |
|---|---|
| `complet` | bloquants verts, aucune ligne informative rouge |
| `complet · à enrichir` | bloquants verts, images / listings / saturation incomplets |
| `partiel` | au moins un bloquant rouge |

## Quatrième cause : l'enrichissement était francophone uniquement

```
malaisie  1 628 lieux · 9 images ·   0 résumé   →  179 images · 177 résumés
vietnam     406 lieux · 6 images ·   5 résumés  →   76 images (avant repli)
```

`titres.json` ne rafraîchissait jamais les entrées anciennes (créées sans `enwiki`), donc le
repli anglais ne s'appliquait à personne. Corrigé : une entrée sans clé `enwiki` est
reconsidérée, et l'image d'article est cherchée en `fr` puis `en`.

Un extrait de moins de 60 caractères est écarté : le schéma l'interdit, et une ébauche
publiée serait pire qu'une absence.
