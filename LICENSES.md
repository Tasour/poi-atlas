# Licences et attributions

Le dépôt est public : tout ce qui est publié doit pouvoir l'être. Ce fichier recense les
sources, leur licence, et comment l'attribution est rendue visible.

## Données

| Source | Usage | Licence | Attribution dans le produit |
|---|---|---|---|
| **Wikidata** | identifiants, coordonnées, libellés, alias, sitelinks | CC0 1.0 (domaine public) | aucune obligation ; le QID est affiché dans les détails techniques |
| **OpenStreetMap** (via Overpass) | attractions, sites historiques, cascades, musées | **ODbL 1.0** | « © OpenStreetMap contributors » dans le pied de carte et `LICENSES.md` |
| **Wikipédia** (fr) | résumés d'article (extrait d'introduction) | **CC BY-SA 4.0** | sous chaque résumé : lien vers l'article + licence |
| **Wikivoyage** (fr, en) | pages servant de corpus de collecte | **CC BY-SA 4.0** | cité dans `docs/PIPELINE.md` et le rapport de campagne |
| **UNESCO** | trois sites inscrits, année d'inscription | usage informatif | lien `whc.unesco.org` dans la fiche |

## Images

Les photos viennent de **Wikimedia Commons**, via `Special:FilePath`. Chaque image publiée
porte, dans la donnée et dans la fiche :

- le nom du fichier Commons (`commons_fichier`) ;
- l'**auteur** (`auteur`) ;
- la **licence** (`licence`, ex. CC BY-SA 4.0) ;
- l'**URL de la page source** (`source`).

Une image sans licence ou sans page source est **écartée** : le build ne la publie pas, et le
contrôle de schéma refuse un `media_src` incomplet. Aucune image n'est publiée sans attribution.

## Fonds de carte

| Élément | Source | Licence |
|---|---|---|
| fond schématique embarqué (`app/basemap/cambodge-natural-earth.geojson`) | Natural Earth 1:50m | **domaine public** |
| fond détaillé en ligne | OpenFreeMap (styles liberty et dérivés) | données © OpenStreetMap (ODbL) ; styles sous licence du projet |

Le fond schématique est la seule dépendance graphique embarquée : il permet à la carte de
fonctionner sans réseau, sans redistribuer de tuiles.

## Bibliothèques

| Bibliothèque | Version | Licence | Où |
|---|---|---|---|
| MapLibre GL JS | 6.x | BSD-3-Clause | `app/vendor/maplibre/` |
| D3 | 7.x | ISC | `app/vendor/d3/` (console locale uniquement) |
| qrcode (module) | voir `app/vendor/qr/` | MIT | `app/vendor/qr/` |

Chaque dossier vendorisé contient son fichier `LICENSE`.

## Ce que le dépôt ne contient pas

- Aucune tuile de carte : ni raster, ni vectorielle. Elles sont téléchargées à la demande, ou
  par l'utilisateur pour son usage hors ligne.
- Aucun texte d'article Wikipédia au-delà de l'extrait d'introduction, et toujours attribué.
- Aucune image dont la licence n'a pas été lue.

## Signaler un problème

Une attribution manquante ou erronée est un défaut bloquant. Ouvrir une issue sur
`github.com/Tasour/poi-atlas` : elle sera traitée comme un bug, pas comme une remarque.
