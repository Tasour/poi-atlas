# Tests

## Trois voies

| Voie | Commande | Contenu | Durée cible |
|---|---|---|---|
| rapide | `npm run check` | docs, registre, contrats, unitaires, golden | < 90 s |
| complète | `npm run check:full` | + e2e, visuel, a11y, budgets mesurés, hors ligne | < 6 min |
| lente | `npm run check:slow` | pipeline sur fixture, banc LLM, déterminisme complet | < 45 min |

`npm run gate` = rapide + complète. C'est ce qui doit être vert pour fermer une phase et merger.

## Le registre de features

`tests/registry.yaml` est **la mémoire du projet** : il associe chaque feature à ses tests.

```yaml
features:
  - id: FEAT-001
    phase: P1
    titre: "Le validateur rejette une coordonnée hors bbox"
    statut: done
    tests:
      - tests/contract/master.test.mjs::coord hors bbox rejetée
    preuve: null
    garde: "Hors bbox = erreur de géocodage, pas donnée exotique"
```

`npm run check:registry` échoue si :

- une feature `done` n'a aucun test ;
- une feature `done` d'interface n'a aucune preuve visuelle ;
- un test référencé n'existe pas, ou est `skip`/`todo` ;
- un fichier de test référence un `FEAT-###` absent du registre ;
- une feature d'une phase fermée est encore `planned` ;
- `docs/FEATURES.md` n'est pas à jour (il est généré depuis le registre).

## Le test de retrait — obligatoire

La seule preuve qu'un test garde quelque chose : **le voir rougir**.

Avant de passer une feature à `done` :

1. désactiver le comportement (une ligne, un `return`);
2. lancer le test désigné ;
3. vérifier qu'il échoue **pour la bonne raison** ;
4. réactiver.

Noter le test de retrait dans le message de commit : `retrait vérifié: <test>`.

Un test qu'on n'a jamais vu échouer n'est pas un test, c'est une décoration.

## Couches

| Couche | Ce qu'elle protège | Outil |
|---|---|---|
| contrats | forme des données, règles anti-invention | ajv + règles sémantiques |
| unitaires | calculs purs : score, hash, tuiles, offsets | `node --test` |
| golden | reproductibilité octet pour octet | build ×2 + sha256 |
| e2e | parcours et états | playwright |
| visuel | apparence, régressions silencieuses | captures + diff 0,1 % |
| budgets | performance | mesures CDP |
| hors ligne | le mode avion | playwright `setOffline` |
| réseau | aucune requête non déclarée | assertion sur les requêtes |

## Ajouter une feature

1. Créer l'entrée dans `tests/registry.yaml` (`statut: wip`), avec `phase`, `titre`, `garde`.
2. Écrire le test **avant** ou en même temps que le code, avec l'id dans un commentaire.
3. Vérifier qu'il échoue sans le code.
4. Implémenter.
5. Faire le test de retrait.
6. Passer `statut: done`, ajouter la preuve si interface.
7. `npm run gen:features` puis `npm run gate`.

## Ce qui ne se fait jamais

- Un `test.skip` committé : le registre le refuse.
- Une baseline visuelle modifiée sans note au `CHANGELOG.md`.
- Un test qui dépend du réseau : les fixtures et les mocks existent pour ça.
- Un test qui dépend de l'horloge ou du hasard (`SOURCE_DATE_EPOCH` et graines fixes).
- Un test qui « passe » en avalant une erreur : un `try/catch` silencieux est un mensonge.
