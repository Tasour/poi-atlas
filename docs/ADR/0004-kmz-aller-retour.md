# ADR-0004 — Export Organic Maps : KMZ multi-listes, balises `mwm:`

- **Statut** : provisoire — à confirmer par aller-retour réel
- **Date** : 2026-12-10

## Contexte

L'export doit produire des **collections** dans Organic Maps, avec des **couleurs par tier**.
La documentation publique d'OM ne spécifie pas les balises qu'elle lit à l'import.

## Décision

Produire un **KMZ** (zip) contenant **un KML par collection** :

```
cambodge.kmz
├── 01-Immanquables.kml
├── 02-Temples-khmers.kml
└── …
```

Couleurs via `ExtendedData` préfixé `mwm:` et `IconStyle/href` vers
`https://omaps.app/placemarks/placemark-<couleur>.png` — mécanisme documenté par le mainteneur
(16 couleurs officielles, valeurs KML `AABBGGRR`).

## Pourquoi un KMZ plutôt que des KML séparés

Organic Maps crée **une liste par KML interne** d'une archive : un seul fichier, un seul import,
plusieurs collections. Sans cela, il faudrait importer les fichiers un par un.

## Protocole de confirmation (obligatoire avant de figer)

1. Exporter une liste depuis Organic Maps en KMZ.
2. Dézipper, lire les clés `mwm:` réelles et le format de couleur exact.
3. Reproduire ces clés dans le générateur.
4. Réimporter dans OM, **capturer** : 5 listes, 3 couleurs distinctes.
5. Archiver la capture dans `docs/evidence/` avec sa date.

## Conséquences

- Si les balises changent, les listes restent correctes et seules les couleurs sont perdues :
  la dégradation est douce, le tier reste dans le nom (`A · Angkor Vat`).
- La preuve d'aller-retour est datée ; un test vérifie qu'elle a moins de 180 jours.

## Écarté

GPX : perd les listes et l'organisation. KMB : format binaire interne, non documenté. GeoJSON :
importé comme une seule liste.
