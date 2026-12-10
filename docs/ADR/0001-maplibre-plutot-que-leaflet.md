# ADR-0001 — MapLibre GL JS plutôt que Leaflet

- **Statut** : accepté
- **Date** : 2026-12-10

## Contexte

La carte doit afficher ~300 POI, se filtrer instantanément par tier et catégorie, et rester fluide
sur téléphone. Le fond retenu est servi en **tuiles vectorielles** (OpenFreeMap).

## Décision

Utiliser **MapLibre GL JS**, pas Leaflet.

## Raisons

- Leaflet ne lit pas le vectoriel sans greffon (`mapbox-gl-leaflet`), avec deux moteurs de rendu
  et deux jeux de bugs.
- Le **clustering est natif** dans une source GeoJSON (`cluster: true`) : un marqueur par cluster,
  pas 300 objets DOM.
- `setFilter()` filtre **sans recréer** les marqueurs : une frame, pas un re-rendu.
- Rendu WebGL, donc DPR-natif : libellés nets, 60 fps au pan.

## Conséquences

- Poids : ~220 Ko gzip, vendorisé dans `app/vendor/`.
- Le fallback schématique (Natural Earth) est une source GeoJSON locale : même moteur, aucun code
  de carte en double.
- L'équipe (moi) doit connaître MapLibre ; c'est le seul coût réel.

## Écarté

Leaflet + plugin vectoriel : complexité de deux moteurs pour un gain nul.
Leaflet + raster OSM : rendu flou en HiDPI, filtrage à recréer à la main, et politique d'usage
moins favorable que OpenFreeMap.
