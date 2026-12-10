# ADR-0007 — Tuiles hors ligne énumérées par zone

- **Statut** : accepté
- **Date** : 2026-12-10

## Contexte

« 100 % hors ligne » ne peut pas signifier « tout le pays en tuiles » : OpenFreeMap plafonne à
3 000 tuiles et 50 Mo par téléchargement. Un pays entier à z14 dépasse 12 000 tuiles.

## Décision

Le pack est une **liste d'identifiants énumérée à la compilation**, pas un téléchargement de région :

```
pack = tuiles(bbox, z6…z11) ∪ tuiles(buffer_2km(poi), z12…z14)
```

Découpé en trois sous-packs, chacun sous les plafonds.

## Raisons

- On ne télécharge que ce qui **sert** : approcher un POI, le situer, se repérer autour.
- Le compte est **exact avant tout téléchargement**, parce qu'on énumère au lieu d'estimer.
- Le découpage respecte les règles du fournisseur (3 000 tuiles / 50 Mo / 4 parallèles / UA unique).
- Les glyphes et sprites sont cachés avec les tuiles : sans eux, la carte hors ligne perd ses libellés.

## Conséquences

- Un utilisateur qui s'éloigne de 2 km d'un POI n'a plus de fond détaillé : le fond schématique
  prend le relais, et c'est visible dans l'interface.
- Le cache est nommé `tiles:<slug>:<style>:v<N>` et purgé par version, jamais à l'aveugle.
- Aucun cache opportuniste : le service worker n'écrit que les tuiles du pack demandé.

## Écarté

Téléchargement de région (MapLibre `OfflineManager`) : impossible en WebGL côté navigateur public,
et le plafond du fournisseur n'est pas exprimable en région.
PMTiles auto-hébergé : élégant, mais dépend du support des requêtes `Range` par GitHub Pages —
à tester un jour, pas en v1.
