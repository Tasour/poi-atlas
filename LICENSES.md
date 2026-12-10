# Licences

## Code

MIT — voir [`LICENSE`](LICENSE).

## Données

| Source | Licence | Obligation |
|---|---|---|
| Wikidata | CC0 | aucune attribution obligatoire (on l'affiche quand même) |
| Wikipédia (extraits) | CC BY-SA 4.0 | attribution + lien vers l'article + mention de la licence |
| OpenStreetMap | ODbL 1.0 | « © OpenStreetMap contributors » + lien |
| UNESCU / listes publiques | données factuelles | aucune |

Les extraits Wikipédia sont **verbatim** : ils sont donc soumis à CC BY-SA 4.0. La fiche affiche
`sources : Wikipédia (CC BY-SA 4.0)` avec un lien vers l'article d'origine. Pas de reformulation,
donc pas de « partage à l'identique » ambigu à gérer.

## Médias

Chaque photographie porte sa propre licence (souvent CC BY-SA 4.0 ou CC0 sur Commons).
L'attribution est **stockée dans la donnée**, pas seulement sur la page :

```jsonc
"media_src": {
  "commons_fichier": "Angkor Wat in 2019.jpg",
  "auteur": "…",
  "licence": "CC BY-SA 4.0",
  "source": "https://commons.wikimedia.org/wiki/File:…"
}
```

Le build refuse de produire une image dont l'un des quatre champs manque. Un gate
(`licences`) vérifie qu'aucun fichier de `data/*/img/` n'est orphelin d'attribution.

L'interface affiche l'auteur et la licence sous chaque image, avec le lien vers la page Commons.
Ce n'est pas de la politesse : c'est la condition d'usage.

## Fond de carte

- Tuiles et styles : [OpenFreeMap](https://openfreemap.org/) (MIT pour le logiciel).
- Données : © OpenStreetMap contributors, ODbL.
- Schéma de tuiles : © [OpenMapTiles](https://openmaptiles.org/).
- L'attribution est affichée en permanence sur la carte et **ne peut pas être masquée**.

## Fond schématique local

`app/basemap/*.geojson` est dérivé de [Natural Earth](https://www.naturalearthdata.com/) (domaine public).

## Outils

`maplibre-gl` (BSD-3-Clause), `d3` (ISC), `ajv` (MIT), `js-yaml` (MIT), `sharp` (Apache-2.0),
`playwright` (Apache-2.0). Tous vendorisés ou en dépendance de développement, jamais chargés
depuis un CDN.
