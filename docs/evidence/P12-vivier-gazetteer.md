# P12 — vivier réel, gazetteer, campagne

## Ce qui a tourné pour de vrai

```
$ node scripts/collecte.mjs --pages 40 --profondeur 1
vivier : 1301 candidats, 1300 admis
collecte : 40 pages, écartées {"domaine":0,"profondeur":0,"doublon_contenu":0,"robots":5,"echec":1}
gazetteer : 1400 alias pour 1300 entités
mentions : 73 entités citées sur 40 pages
tiers : A 5 · B 34 · C 1261
```

Le rapport complet est dans `P12-campagne-rapport.md`.

## Le vivier, source par source

| Source | Bruts | Ce qu'elle apporte |
|---|---|---|
| Wikidata (P31 + sous-classes, pays Cambodge, bbox) | 148 | identité, coordonnées, image, sitelinks, **alias** |
| Overpass (historic, waterfall, tourism) | 1153 | ce que les contributeurs cartographient sur le terrain |
| UNESCO | 3 | les trois sites inscrits, avec leur année |
| **après fusion** | **1301** | 61 entités reconnues par deux sources |

La fusion est prudente : même QID d'abord, puis même nom **et** moins de 500 m. Un candidat
sans coordonnée ne fusionne pas par proximité — deux temples voisins (Banteay Kdei / Ta Prohm)
ne sont pas un doublon, et un homonyme à 300 km non plus.

## La calibration, mesurée

Première campagne, `Angkor Vat` sortait **6ᵉ** (score 5,63 · 3 mentions · 3 domaines) alors que
c'est le lieu le plus notable du pays (140 sitelinks). Cause : les pages écrivent « Angkor **Wat** »,
le libellé Wikidata français dit « Angkor **Vat** » — et le gazetteer ne connaissait qu'une forme.

Correctif : la requête Wikidata ramène désormais `skos:altLabel` (fr + en) comme alias.

| | rang | score | mentions | domaines |
|---|---|---|---|---|
| avant | 6ᵉ | 5,63 | 3 | 3 |
| **après** | **1ᵉʳ** | **7,98** | **16** | **13** |

`Angkor Vat` porte maintenant 10 alias, dont « Angkor Wat » et អង្គរវត្ត.

C'est la boucle que la méthode promettait : un changement de source, un effet mesuré sur le
classement. Sans le rapport chiffré, on aurait conclu « le score est bizarre » sans savoir quoi
corriger.

## Ce que cette campagne ne prouve pas

- **40 pages, pas 3 000.** Le budget complet demande plusieurs heures et n'a pas été lancé ici ;
  la commande existe (`--pages 3000`) et le cache fait que la relance ne retélécharge rien.
- **Deux domaines seulement** dans les graines (fr et en Wikivoyage), d'où des scores plafonnés :
  le signal « plusieurs domaines indépendants » ne peut pas s'exprimer. C'est le prochain levier,
  pas un défaut du calcul.
- **Les listings Wikivoyage ne sont pas parsés** : ils vivent dans les pages de villes, pas dans
  la page pays, et le rendu HTML ne les expose pas comme prévu. La fonction existe
  (`depuisWikivoyage`) mais n'entre pas dans le vivier par défaut. C'est écrit, pas contourné.
- **Le khmer n'est pas couvert** par le corpus : les pages visitées sont fr/en. Le nom khmer est
  reconnu quand il apparaît (testé), mais aucun corpus khmer n'a été collecté.
