# ADR-0003 — AVIF seul, sans repli WebP

- **Statut** : accepté
- **Date** : 2026-12-10

## Contexte

~300 fiches, jusqu'à trois tailles d'image par POI. Le poids total doit rester sous les 20 Mo,
sinon le cache du service worker devient un problème sur mobile et le dépôt gonfle.

## Décision

**AVIF uniquement**, en trois tailles (320 / 800 / 1600 px), sans `<picture>` ni repli WebP.

## Raisons

- AVIF est supporté par Chrome 85+, Firefox 93+, Safari 16.4+ : en 2026, il n'y a plus de trou
  d'usage réel.
- À qualité perçue égale, ~30 à 50 % plus léger que WebP. Doubler les fichiers pour un repli
  doublerait le dépôt, le cache et le temps de build.
- Un seul chemin de code, donc un seul chemin de test.

## Conséquences

- Sur un navigateur antérieur à 2023, aucune image ne s'affiche : la fiche reste lisible (le bloc
  image est remplacé par un aplat typographique). Dégradation acceptable et testée.
- `alt` et attribution restent servis même sans image.

## Écarté

AVIF + WebP : +100 % de poids pour un usage résiduel. JPEG progressif : 2 à 3 × plus lourd.
