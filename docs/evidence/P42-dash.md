# P42 — tableau de bord de campagne

## Le défaut visé

La console avait onze onglets et vingt-deux cartes : pendant une collecte de quarante minutes,
on ne savait ni où en était le traitement, ni si le résultat valait la peine d'attendre. Les
graphes étaient des résumés textuels.

## Ce qui est mesuré

Sur un journal réel de **2 389 événements** (Cambodge, 250 tentatives) :

```
agrégation      6 ms        → séries de 2,5 Ko
invariants      σ1…σ7        respectés
diagnostic      « 86 % des pages tentées sont perdues »
page            7 cartes, 0 erreur JS, 0 ascenseur global en 1440×950
```

## Les cinq corrections de conception

1. **Utiles ≠ mentions.** Les mentions arrivent après le corpus : une série fondée dessus serait
   morte pendant 90 % du run. Une **sonde lexicale** compte les citations au fil du crawl
   (`crawl.item.indices`), et la série est déclarée `indices_src: sonde-lexicale`.
2. **Saturation par fenêtre glissante** de 500 pages, avec `R²` : sans lui, une pente qui
   ralentit se lit comme une convergence.
3. **Les taux se rapportent aux tentatives.** Rapporter les pertes aux pages réussies affichait
   **635 %** ; la mesure a été corrigée à la source, pas en bornant l'affichage.
4. **Un seul rendu, groupé.** Le client lit `/api/series` (agrégé, invariant-vérifié) et ne
   parcourt jamais le journal.
5. **Chaque diagnostic porte un chiffre et une action** : « 86 % des pages tentées sont
   perdues → changer de graines ».

## Ce que le tableau de bord affiche

| Vignette | Source | Ce qu'elle décide |
|---|---|---|
| Saturation + pente + R² | `mentions.item` | arrêter ou continuer |
| Entonnoir (tentées → collectées → citées → POI) | `statuts` | où l'on perd |
| Budget de collecte (subi vs choisi) | `statuts` | quoi corriger au prochain run |
| Domaines (plafonds en ambre) | `crawl.item.domaine` | relever un plafond |
| Latences (essaim déterministe, p95) | `item.done.ms` | où c'est lent |
| Étages + compteurs | `stage.*`, `item.done` | où ça en est |
| Diagnostics | dérivés | quoi faire |

## Limites écrites

- La sonde lexicale n'équivaut pas à l'étage mentions : elle compte des **citations**, pas des
  entités dédupliquées. La série s'appelle `indices`, pas `poi`.
- Les séries sont agrégées à la minute : un run de 90 secondes ne donne que deux points.
- G3 (Sankey), G6 (heatmap), G7 (parallèles), G8 (bulles), G9 (ridgeline), G12 (bump) sont
  spécifiés et non livrés : ils demandent l'historique multi-runs, qui arrive avec la base
  commune.
