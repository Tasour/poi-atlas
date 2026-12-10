# Hors ligne

Trois niveaux. Le niveau 1 suffit à lire et décider ; le niveau 3 est un confort.

| Niveau | Contenu | Poids | Déclenchement |
|---|---|---|---|
| 1 · Contenu | HTML, JS, CSS, `poi-lite`, `poi-full`, vignettes AVIF, manifeste | ~18 Mo | service worker, première visite |
| 2 · Fond schématique | GeoJSON Natural Earth : côtes, frontières, fleuves, lacs, axes | ~400 Ko | précaché avec le niveau 1 |
| 3 · Fond haute fidélité | tuiles OpenFreeMap de la zone, découpées en sous-packs | ≤ 50 Mo/sous-pack | bouton explicite |

## Niveau 2 — pourquoi un fond schématique

Sans réseau et sans pack de tuiles, une carte vide rend les marqueurs illisibles. Le fond
schématique garantit qu'on peut toujours situer un POI, comprendre une distance, choisir une étape.
Il est local, minuscule, et il ne dépend de personne.

Rendu comme une source GeoJSON locale dans MapLibre, activé automatiquement :
- si le style distant échoue à charger ;
- si `navigator.onLine === false` et qu'aucun pack n'est en cache.

## Niveau 3 — les tuiles, par zone

Le pack n'est pas « le pays » : c'est une **liste d'identifiants énumérée à la compilation**.

```
pack = tuiles(bbox, z6…z11) ∪ tuiles(buffer_2km(poi), z12…zMax(poi))
```

Le zoom maximal dépend du tier : un **A** mérite z14 (on y va, on s'y gare), un **B/C** se contente
de z13. Sans cette différenciation, 300 POI à z14 dépassent 4 000 tuiles (mesuré : 3 073 avec,
~5 000 sans).

| Zoom | Cambodge (bbox) | Cumul |
|---|---|---|
| 6 | 4 | 4 |
| 7 | 9 | 13 |
| 8 | 20 | 33 |
| 9 | 72 | 105 |
| 10 | 238 | 343 |
| 11 | 864 | **1 207** |

Avec 300 POI répartis dans le pays : **~3 100 tuiles, 3 paquets** (1 contexte + 2 zones).

## Deux plafonds, pas un

| Plafond | Valeur | Ce que ça impose |
|---|---|---|
| tuiles par téléchargement | 3 000 | rarement atteint |
| octets par téléchargement | 50 Mo | **c'est lui qui mord** : ~1 600 tuiles de 30 Ko |

D'où `MAX_PAR_PACK = 1600`. Le découpage est automatique : un paquet ne peut pas dépasser
1 600 tuiles, donc la destination se répartit en autant de paquets que nécessaire, chacun
déclenché par l'utilisateur.

## Règles du fournisseur (OpenFreeMap)

- maximum **3 000 tuiles et 50 Mo par téléchargement** ;
- **4 requêtes parallèles** au plus ;
- **User-Agent unique** identifiant l'application ;
- au-delà : plusieurs téléchargements, chacun déclenché par l'utilisateur.

Le service worker n'écrit **que** les tuiles du pack demandé : pas de cache opportuniste hors zone,
pas de grossissement silencieux de l'empreinte.

## Glyphes et sprites

Les tuiles seules ne suffisent pas : les **polices** (`glyphs`) et les **sprites** doivent être
cachés avec elles, sinon la carte hors ligne perd tous ses libellés. C'est le piège classique,
et il est testé en mode avion.

## Versionnage

Cache nommé `tiles:<slug>:<style>:v<N>`. Un changement de style ou de version invalide
proprement : l'ancien cache est supprimé après activation du nouveau, jamais avant.

## iOS

Safari évince le cache d'un site **non installé** après environ sept jours sans usage.
D'où le bandeau d'installation discret, et la vérification `navigator.standalone`.
Ce n'est pas un défaut à corriger : c'est une contrainte à dire à l'utilisateur.
