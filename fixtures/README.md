# Fixtures

Jeux de test **figés et reproductibles**. Committés : les tests ne touchent jamais le réseau.

## `master-15.json`

15 POI du Cambodge, **données réelles** récupérées le 2026-12-10 depuis :

- Wikidata (`wbgetentities`) : identifiant, coordonnées (P625), image (P18), site (P856), UNESCO (P1435) ;
- Wikipédia FR (`/api/rest_v1/page/summary`) : le résumé, verbatim ;
- Wikimedia Commons (`imageinfo` + `extmetadata`) : auteur et licence de chaque photographie.

Régénération (réseau requis, à la main, jamais en CI) :

```bash
node fixtures/build-fixtures.mjs
```

### Trous volontaires

Ils existent pour que les états dégradés de l'interface soient testés sur des cas réels.

| Cas | Entrée | Ce qui est retiré |
|---|---|---|
| coordonnée manquante | Bayon (Q654024) | `coord` |
| image absente | Ta Prohm (Q592846) | `media_src` |
| résumé absent | Banteay Srei (Q790099) | `resume`, `resume_src` |
| alias | Neak Pean (Q1066013) | ajout de `Neak Poan`, `Neak Pean Temple` |
| verbatim sourcé | Preah Vihear (Q45949) | un verbatim avec source et date |

### Entrées synthétiques

Deux entrées ne viennent pas des sources : elles simulent des cas de fusion.
Elles sont identifiables par leur identifiant `osm:node/999…`.

| Cas | Identifiant | Rôle |
|---|---|---|
| doublon | `osm:node/999001` — « Prasat Ta Prohm » | même lieu que Ta Prohm à ~45 m, 1 domaine, tier C |
| hors-pool | `osm:node/999002` — « Prasat Kravan » | cité par 1 seul domaine, sans image ni résumé |

Ce sont les deux cas que la file de revue doit traiter : fusionner l'un, admettre ou rejeter l'autre.

### Nature des données

Elles sont **réelles mais incomplètes** : ni `pourquoi`, ni `pratique` détaillée, ni `trace`
renseignée (le pipeline les produira). C'est voulu : la fixture teste la structure et les états
dégradés, pas la qualité éditoriale finale.

## Règle

Une fixture ne contient **jamais** de donnée inventée non déclarée. Si un cas de test nécessite
une entrée fictive, elle porte un identifiant `999…` et figure dans le tableau ci-dessus.
