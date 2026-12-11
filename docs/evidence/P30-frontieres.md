# P30 — le filtre frontières

## Le défaut, mesuré

Le filtre était un **rectangle** : 102,3–107,6 E / 10,4–14,7 N. Ce cadre contient des morceaux
de Thaïlande, du Vietnam et du Laos. Résultat sur une campagne réelle : **508 points publiés
hors du Cambodge**, soit 38 % des lieux de la carte.

## Le filtre

Point-dans-polygone sur les frontières réelles, déjà présentes dans le fond embarqué
(Natural Earth 1:50m, quatre pays). Trois statuts :

| Statut | Règle | Effet |
|---|---|---|
| `interieur` | ≥ 2 km à l'intérieur | publié |
| `limite` | dedans à moins de 2 km, **ou** dehors à moins de 3 km | publié **et signalé** (`geo`) |
| `hors` | au-delà | exclu, listé avec sa distance |

La seconde tolérance n'est pas un confort : **47 des 82 points « hors de tout pays » étaient à
moins de 5 km de la côte cambodgienne** — Ochheuteal Beach, Mangrove Forest, le rond-point de
Preah Sihanouk. Natural Earth généralise le trait de côte ; un couperet net aurait supprimé de
vraies plages.

## Le résultat sur la campagne réelle

```
avant   1 321 POI publiés, dont 508 hors frontières
après     830 POI · 24 A · 74 B · 732 C
           79 marqués « limite » avec leur distance (0,1 à 3 km)
          508 exclus, listés dans data/cambodge-exclusions.json
```

Répartition des exclus, vérifiée contre les quatre polygones :

```
Vietnam 365 · Thaïlande 92 · Laos 17 · Thaïlande+Laos 2 · hors de tout pays 32
```

Les 32 « hors de tout pays » restants sont à plus de 3 km : côtes vietnamiennes
(Vũng Tàu, Long Sơn) et points marins. Ils sont exclus, et **leur liste est un fichier**, pas
une décision cachée.

## Ce que le point proche de la frontière devient

`Prasat Preah Vihear` est à **1,7 km** de la frontière — c'est un site UNESCO perché sur
l'escarpement qui fait la frontière. Il est publié, marqué, et la distance est dans la donnée.
Le supprimer aurait été le pire résultat possible : un site majeur perdu pour une imprécision
de polygone.
