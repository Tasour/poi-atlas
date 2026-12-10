# AGENTS.md — règles pour les agents

Ce dépôt est développé avec des agents. Ce fichier est contraignant, pas indicatif.

## À faire avant de toucher quoi que ce soit

1. `npm run gate` — noter l'état de départ.
2. Lire `tests/registry.yaml` : c'est là que vit ce qui doit continuer de fonctionner.
3. Vérifier la phase en cours dans `README.md`.

## Règles dures

| Interdit | Alternative |
|---|---|
| Éditer `data/`, `kml/*.kmz`, `sw-manifest.json` | modifier `src/master.json` puis `npm run build` |
| Supprimer un test | supprimer la ligne du registre **dans le même commit**, avec justification |
| `test.skip` | corriger ou retirer la feature du registre |
| Charger un CDN | vendoriser dans `app/vendor/` |
| Ajouter une dépendance | écrire d'abord un ADR |
| Inventer une donnée, une licence, une citation | laisser le champ absent |
| `try/catch` silencieux | laisser remonter, ou journaliser et échouer |
| Écrire dans `build/` une E/S | la déplacer dans `tools/` |

## Ce que « terminé » veut dire

Une feature n'est pas terminée quand elle marche. Elle l'est quand :

- `npm run gate` est vert ;
- le registre porte `statut: done` avec ses tests ;
- le test de retrait a été effectué (désactiver → rouge → réactiver) ;
- une capture existe dans `docs/evidence/` si c'est visuel ;
- `CHANGELOG.md` a son entrée.

## Méthode de travail

- Une phase à la fois. Ne pas commencer P4 avant que P3 soit verte.
- Après chaque modification : `npm run check` (rapide). Avant de conclure : `npm run gate`.
- Preuve plutôt qu'affirmation : une capture, une mesure, un diff. Jamais « ça devrait marcher ».
- Si un test échoue pour une raison inconnue, ne pas le neutraliser : le diagnostic est le travail.

## Pièges du projet, connus

- **`100vh` sur mobile** ment : utiliser `100dvh` avec repli.
- **Glyphes et sprites** non cachés = carte hors ligne sans libellés.
- **Coordonnées à 5 décimales** = bruit, rejeté par le validateur.
- **`null` explicite** = rejeté ; on omet le champ.
- **Organic Maps** ignore les styles sauf `mwm:` : tester l'aller-retour avant de croire.
- **`wbsearchentities`** renvoie des homonymes (Bayon = commune française) : filtrer par bbox.
- **Wiki extraits** : verbatim + attribution CC BY-SA, jamais reformulés.
