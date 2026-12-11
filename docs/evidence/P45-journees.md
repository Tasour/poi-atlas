# P45 — journées détaillées

## Le défaut

`jours_detail` ne portait qu'un **compte** d'étapes : « J3 · 5 étapes · 15 km · 7 h 41 ».
Impossible de suivre ce plan sur le terrain, et impossible de vérifier qu'il est faisable.

## Le modèle v2

```json
{ "jour": 3, "nuit": "Siem Reap",
  "budget_min": { "visite": 300, "trajet": 210, "total": 510, "max": 540,
                  "fin": "17:30", "realisable": true },
  "etapes": [ { "rang": 1, "nom": "Angkor Vat", "tier": "A", "mode": "taxi",
                "km": 6.4, "min": 16, "usd": 9, "visite_min": 120,
                "arrivee": "06:46", "depart": "08:46" } ],
  "totaux": { "km": 41, "usd": 34, "etapes": 4 } }
```

Trois choses deviennent possibles : l'heure d'arrivée (donc la **faisabilité**), le mode par
segment (donc l'export par mode), le coût par jour (donc un budget de voyage).

## Ce qui est vérifié

```
une étape a un mode, une distance, une durée, une heure d'arrivée et de départ
la somme des visites égale le budget « visite » de la journée
le coût du jour égale la somme des coûts d'étape
la journée dit si elle se termine avant 19 h
jours_resume reste lisible pour les anciens lecteurs (compte + minutes)
```

9 tests unitaires sur les journées, dont 3 nouveaux pour le modèle v2.

## Limite assumée

Les horaires d'ouverture ne sont pas encore intégrés : un temple fermé à 17 h peut être
placé à 17 h 30. La donnée `opening_hours` existe dans OSM, son branchement est prévu.
Le drapeau `realisable` porte sur la durée, pas sur les horaires.
