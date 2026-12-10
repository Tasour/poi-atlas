# ADR-0004 — Export Organic Maps : KMZ multi-listes, couleurs par tier

- **Statut** : accepté — **confirmé par le code source d'Organic Maps**
- **Date** : 2026-12-10 (vérification de la spécification)

## Contexte

L'export doit produire des **collections** dans Organic Maps, avec des **couleurs par tier**.
La documentation publique d'OM ne spécifie pas les balises qu'elle lit à l'import : il fallait
soit deviner, soit lire le code.

## Décision

Produire un **KMZ** (zip) contenant **un KML par collection** :

```
cambodge.kmz
├── 01-Immanquables.kml
├── 02-A-voir.kml
└── 03-Si-sur-place.kml
```

## Ce qui a été vérifié, et où

Spécification lue dans `organicmaps/organicmaps`, `libs/kml/serdes.cpp` (fonctions `SaveStyle`,
`GetStyleForPredefinedColor`, `ExtractPlacemarkPredefinedColor`, et la lecture de
`Document > ExtendedData > mwm:name`) :

| Élément | Forme exacte |
|---|---|
| Nom de la liste | `<Document><ExtendedData><mwm:name><mwm:lang code="default">…</mwm:lang></mwm:name></ExtendedData>` |
| Couleur | `<Style id="placemark-<couleur>"><IconStyle><color>AABBGGRR</color><Icon>…` |
| Icône | `<href>https://omaps.app/placemarks/placemark-<couleur>.png</href>` |
| Référence | `<Placemark><styleUrl>#placemark-<couleur></styleUrl>` |
| Canaux | `<color>` est en **AABBGGRR** (`SaveColorToABGR`) |

Couleurs retenues, valeurs lues dans la table du mainteneur et cohérentes avec le code :

| Tier | Style | `<color>` |
|---|---|---|
| A · Immanquables | `placemark-red` | `FF231BE5` |
| B · À voir | `placemark-orange` | `FF0096FF` |
| C · Si sur place | `placemark-bluegray` | `FF807359` |

Un seul `<Style>` par couleur utilisée, pas un par marqueur.

## Ce qui n'a pas été vérifié

**Aucun import réel n'a été effectué sur un appareil.** La spécification vient du code source,
pas d'une capture d'écran d'Organic Maps sur téléphone. Conséquence assumée :

- la structure est celle que le lecteur d'OM applique, donc un import devrait rendre
  trois listes et trois couleurs ;
- mais la preuve visuelle manque, et le plan l'exigeait (capture datée, < 180 jours).

À faire dès qu'un appareil est disponible : importer `cambodge.kmz`, capturer la liste des
collections et la carte, archiver dans `docs/evidence/`.

## Dégradation si OM change

Les noms de listes et les marqueurs restent corrects si les balises `mwm:` changeaient ; seules
les couleurs seraient perdues. Le tier est aussi porté par le nom du marqueur (`A · Angkor Vat`),
donc l'information reste lisible.

## Écarté

GPX : perd les listes et l'organisation. KMB : format binaire interne, non documenté.
GeoJSON : importé comme une seule liste.
