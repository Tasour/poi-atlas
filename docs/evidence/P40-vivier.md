# P40 — le vivier ne doit pas mentir

## Le défaut de fond : le pays était codé en dur

```sparql
?item wdt:P17 wd:Q424 ; wdt:P625 ?coord .   ← Q424 = Cambodge, pour tous les pays
```

Toutes les campagnes interrogeaient le Cambodge. Le cache partagé (`wikidata.json`, sans le
pays) aggravait : le premier pays remplissait, les suivants héritaient.

Mesures :

| campagne | vivier | admis | conséquence |
|---|---|---|---|
| Thaïlande (03:25) | 1 003 entités cambodgiennes | 692 | lieux cambodgiens en Thaïlande |
| Malaisie (08:47) | 1 003 entités cambodgiennes | **0** | 2 233 pages crawlées pour rien |
| Malaisie (après) | 724 entités malaisiennes | **720** | Batu Caves, Taman Negara Bako… |

## Les quatre garde-fous

1. **Cache avec manifeste** — `{version, empreinte, bbox, pays_qid, construit}` ; un cache dont
   le périmètre ne correspond pas est **ignoré et reconstruit**, jamais fusionné.
2. **Invariants du vivier** — `vivier_vide` et `vivier_incoherent` arrêtent la campagne **avant**
   la première requête.
3. **Audit géométrique** — le polygone remplace la bbox comme juge ; `audit.json` par pays, badge
   sur la tuile si le verdict est `invalide`.
4. **Noms descriptifs** — `Waterfall`, `Cave`, `View`, `Bouddha couché` ne sont plus des
   destinations. Précautions : la liste est latine (un nom khmer n'est pas tokenisé à vide) et
   les mots ambigus (`Pub Street`, `Fish`) en sont exclus.

## Ce que l'audit a trouvé dans le vivier thaïlandais

```
457 / 1 351 entités hors du polygone thaïlandais
Plain of Jars (98 km) · Pulau Langkawi (21 km) · Prasat Linga (66 km)
```

`P17 = Thaïlande` ne garantit pas que les coordonnées soient en Thaïlande : la bbox ne le voyait
pas, le polygone le voit.
