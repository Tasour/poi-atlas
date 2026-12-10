# P18 — certificat de complétude

## Le principe

« 100 % du voyage » ne se prouve pas. Ce qui se prouve, c'est la complétude contre des
références nommées, et la distinction entre **ce qui dépend de notre travail** et **ce qui
dépend des sources**.

| Ligne | Type | Seuil |
|---|---|---|
| Sites UNESCO sur la carte | **bloquant** | 3/3 |
| Entités notables du vivier publiées | **bloquant** | 100 % |
| Saturation du corpus | **bloquant** | < 2 % sur 500 pages |
| Fiches A+B géolocalisées | **bloquant** | 100 % |
| Fiches A+B avec image | source | ≥ 70 % |
| Listings Wikivoyage présents dans le vivier | source | ≥ 95 % |

Une image manquante n'est pas un échec du projet : c'est une photo qui n'existe pas sur
Commons. Une coordonnée manquante, si. Confondre les deux ferait corriger la mauvaise chose.

## Les angles morts, nommés

```
· Listings Wikivoyage sans entrée dans le vivier (restaurants, galeries) : 96
· Entités du vivier sans coordonnée : 0
· Entités reconnues par une seule source : 1239
· Entités admises mais non publiées : 973
· Corpus : français et anglais seulement, aucun corpus khmer
```

Le dernier point est le plus important : le corpus ne contient **aucune page khmère**. Le nom
khmer est reconnu par le gazetteer, mais rien n'a été collecté dans cette langue.

## Pourquoi 973 entités admises ne sont pas publiées

Le vivier compte 1 300 admis, la carte 290. L'écart n'est pas un oubli : la production retient
les entités **scorées** (mentionnées, ou remarquables par leurs éditions Wikipédia) et écarte
les noms génériques, les identifiants malformés et les doublons exacts. Le reste — des
`Prasat` sans nom d'usage, des objets Overpass mal typés — n'a pas sa place sur une carte de
voyage. C'est un choix assumé, et il est compté.
