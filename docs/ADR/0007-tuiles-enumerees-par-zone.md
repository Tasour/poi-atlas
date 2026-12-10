# ADR-0007 — Tuiles hors ligne énumérées par zone

- **Statut** : accepté
- **Date** : 2026-12-10

## Contexte

« 100 % hors ligne » ne peut pas signifier « tout le pays en tuiles » : OpenFreeMap plafonne à
3 000 tuiles et 50 Mo par téléchargement. Un pays entier à z14 dépasse 12 000 tuiles.

## Décision

Le pack est une **liste d'identifiants énumérée à la compilation**, pas un téléchargement de région :

```
pack = tuiles(bbox, z6…z11) ∪ tuiles(buffer_2km(poi), z12…zMax(tier))
```

`zMax` dépend du tier : 14 pour un A, 13 sinon. Découpé automatiquement en paquets de 1 600 tuiles
maximum, chacun sous les deux plafonds du fournisseur.

## Raisons

- On ne télécharge que ce qui **sert** : approcher un POI, le situer, se repérer autour.
- Le compte est **exact avant tout téléchargement**, parce qu'on énumère au lieu d'estimer.
- Le plafond contraignant n'est pas 3 000 tuiles mais **50 Mo** : à 30 Ko la tuile, cela fait
  ~1 600 tuiles. C'est cette limite, et non l'autre, qui fixe la taille des paquets.
- Différencier le zoom par tier divise le volume par deux : sans cela, 300 POI à z14 dépassent
  5 000 tuiles ; avec, ~3 100 et trois paquets.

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
