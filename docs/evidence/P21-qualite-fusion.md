# P21 — qualité : doublons, bruit OSM, images

## Trois défauts trouvés en regardant la carte publiée

1. **« Angkor Wat » à côté d'« Angkor Vat »** — même lieu, deux fiches. Les listings
   Wikivoyage arrivent avec des graphies libres, les bases avec des noms officiels.
2. **« killing fields » à 44 m de « Choeung Ek Skull Stupa »** — aucun mot commun, donc la
   fusion par nom ne pouvait pas les rapprocher.
3. **Du bruit OSM publié** : « PPC 60M », « Coffee Berry », « យានដ្ឋាន សេង វិសិត » (un
   garage), « លាភ ហេង លក់គ្រឿងសំណង់ » (un marchand de matériaux) — tous marqués
   `tourism=attraction` sur OpenStreetMap.

## Les correctifs

**Fusion tolérante aux variantes** — les jetons se correspondent à une faute près
(`distanceEdition` ≤ 1) : « Angkor Wat » / « Angkor Vat » se rejoignent, « Ta Prohm » /
« Banteay Kdei » non.

**Fusion par proximité descriptive** — un nom contenant un descripteur (`fields`, `street`,
`museum`, `palace`, `bridge`…) à moins de **120 m** d'une entité de base décrit le même lieu.

**Étiquettes OSM solides** — `tourism=attraction` seul n'est pas une preuve (des garages en
portent). Sont retenus : `historic`, `waterway=waterfall`, `tourism=museum|viewpoint`,
`natural`, `leisure=park|nature_reserve`, `amenity=place_of_worship`, et `attraction` seulement
s'il porte un `wikidata`.

**Image de secours** — quand Wikidata n'a pas de `P18`, on prend l'**image de tête de
l'article Wikipédia** (`pageimages`), avec la même vérification de licence sur Commons.

## Effet mesuré

| | avant | après |
|---|---|---|
| POI publiés | 1 321 | **1 020** |
| bruit (garages, boutiques) | ~300 | **0** |
| doublons de graphie | 2 connus | **0** |
| fiches A+B avec image | 64 % | **71 %** |
| conditions du certificat | 4/6 vertes | **6/6 vertes** |

La carte **perd 300 points** et y gagne : ce sont des garages et des cafés qui n'avaient rien
à faire dans un atlas de voyage. Moins de points, plus de justesse.

## Ce qui reste

- Les images tombent à 71 % : les 27 fiches A+B sans photo n'en ont **ni sur Wikidata, ni dans
  leur article Wikipédia**. Chercher ailleurs (Wikimedia Commons par catégorie) demanderait de
  valider la licence image par image.
- Les 48 points géocodés par Nominatim peuvent être à quelques kilomètres : le champ
  `geocodage` le dit, rien ne le masque.
