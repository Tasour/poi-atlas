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
pack = tuiles(bbox, z6…z11) ∪ tuiles(buffer_2km(poi), z12…z14)
```

| Zoom | Cambodge (bbox) | Cumul |
|---|---|---|
| 6–8 | ~30 | 30 |
| 9 | ~47 | 77 |
| 10 | ~195 | 272 |
| 11 | ~750 | ~1 020 |
| 12–14 (buffers) | ~1 800 | ~2 820 |

Trois sous-packs : `base` (z6–11), `zones-1`, `zones-2`. Chacun affiche sa **taille mesurée**
avant téléchargement.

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
