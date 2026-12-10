# P3 — catalogue

Captures prises par `tests/visual/catalogue.test.mjs`, aux deux viewports de référence
(390×844 et 1366×768). Ce sont les mêmes fichiers que les baselines de régression visuelle.

Une seule destination dans le jeu de test (Cambodge, 15 lieux), donc la grille est en
une colonne : c'est le comportement attendu quand `data-nb="1"`.

Preuves associées :
- 5 états câblés et testés : chargement (squelettes), prêt, vide, erreur avec reprise, hors ligne ;
- axe : zéro violation sérieuse (le contraste de l'accent et le nom accessible des tuiles
  ont été corrigés après le premier audit) ;
- aucune requête hors du serveur local.
