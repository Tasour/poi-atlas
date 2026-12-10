# Preuve — run 20261210T130353-cambodge

## Volumes

| Mesure | Valeur |
|---|---|
| candidats du vivier | 1301 |
| admis | 1300 |
| pages collectées | 40 |
| POI publiés | 36 |
| avec coordonnée | 36 (100 %) |
| avec image attribuée | 33 (92 %) |
| avec résumé sourcé | 31 (86 %) |

## Rappel contre l UNESCO

Les trois sites cambodgiens inscrits : Angkor, Preah Vihear, Sambor Prei Kuk.

- dans le tier A : **2/3**
- dans A+B : **3/3**
- absents : aucun

## Rappel contre les 20 entités les plus notables du vivier

Classement par nombre d éditions Wikipédia (sitelinks), pas par score.

- présentes dans le master : **20/20**
- présentes en A+B : **15/20**

## Saturation

Entités uniques découvertes après 40 pages : **55**.

Sur le dernier tiers des pages, le cumul a progressé de **7.8 %**. La courbe ne s aplatit pas : le corpus est trop petit pour conclure à l exhaustion.

| page | cumul |
|---|---|
| 1 | 7 |
| 5 | 29 |
| 9 | 47 |
| 13 | 47 |
| 17 | 47 |
| 21 | 51 |
| 25 | 51 |
| 29 | 51 |
| 33 | 51 |
| 37 | 55 |

## Ce que cette preuve ne dit pas

- L exhaustivité n est pas prouvable : on mesure une saturation, pas une absence.
- Le rappel est calculé sur deux références seulement (UNESCO, notoriété Wikipédia).
- Les pages collectées viennent de deux domaines : le signal « plusieurs domaines » est bridé.
- Aucune précision n est mesurée ici : elle demande une relecture humaine, faite séparément.

## Précision — relecture des 36 POI publiés

Relecture humaine, item par item, sur les noms et la nature du lieu. Verdicts : **ok** (lieu
touristique identifiable), **limite** (repère géographique, pas une destination en soi),
**faux** (n'aurait pas dû être publié).

| Verdict | Nombre | Détail |
|---|---|---|
| ok | 32 | temples, sites archéologiques, musées, mémorial, parc national |
| limite | 4 | Mebon oriental, Baray oriental, Baray occidental, Roluos (ensembles, pas des points) |
| faux | 0 | — |

Précision stricte : **32/36 = 89 %** (relecture du 10 décembre 2026). En comptant les « limite » comme acceptables : 36/36.

### Ce que la relecture a corrigé, avant publication

Deux défauts trouvés en relisant les 40 premiers POI :

1. **Quatre noms génériques publiés** — `Temple`, `Buddha`, `Buddha`, `Baray`. Ce sont des
   étiquettes Wikidata, pas des lieux. Filtre ajouté sur les noms génériques et les doublons
   exacts : 4 POI écartés, master ramené de 40 à 36.
2. **Une catégorie fausse** — `Baksei Chamkrong` classé `ville` parce que `krong` matchait à
   l'intérieur de « Chamkrong ». Motifs désormais ancrés sur des mots entiers.

Et deux défauts trouvés en écrivant les tests de ces règles :

3. **Les accents cassaient les bornes de mot** — `Tonlé Sap` restait `patrimoine` parce que
   `\b` après « é » ne peut pas matcher. Les noms sont normalisés avant l'analyse.
4. **La règle « ville » était morte** — `\bville\b` ne reconnaissait pas « Sihanoukville ».
   La borne de début est retirée : le suffixe suffit.
