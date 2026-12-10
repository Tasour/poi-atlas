# ADR-0002 — OpenFreeMap comme fournisseur de fond de carte

- **Statut** : accepté
- **Date** : 2026-12-10

## Contexte

Le site est statique, public, sans budget. Il faut un fond vectoriel sans clé d'API et sans quota
qui casse dès qu'on partage le lien.

## Décision

**OpenFreeMap**, style `liberty` (`https://tiles.openfreemap.org/styles/liberty`).

## Raisons

- Gratuit, **sans clé, sans inscription, sans quota de vues annoncé**.
- Styles prêts : `liberty`, `bright`, `positron`, `dark`, `fiord`, `3d`.
- Attribution automatique par MapLibre (OSM + OpenMapTiles).
- Règles de téléchargement hors ligne explicites : 3 000 tuiles / 50 Mo par téléchargement,
  4 requêtes parallèles, User-Agent unique. C'est un cadre, pas un flou.

## Conséquences

- `style` est une **valeur de configuration runtime**, jamais une constante en dur : le jour où
  le service s'arrête, on change une ligne.
- Le fond schématique local (Natural Earth) est la garantie de continuité : le site reste utilisable
  même si OpenFreeMap disparaît.
- L'attribution reste visible ; elle ne peut pas être masquée par un panneau.

## Écarté

- OSM raster : politique d'usage défavorable à un site public, rendu flou en HiDPI.
- MapTiler / Stadia : clé obligatoire, quota à surveiller, dépendance à un compte.
- Auto-hébergement complet : hors budget pour un projet personnel.
