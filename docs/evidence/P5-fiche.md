# P5 — la fiche

Captures de la fiche « Angkor Vat », ouvertes depuis la liste et cadrées par `easeTo` sur le lieu.
Fond schématique comme pour P4 : c'est le seul rendu reproductible.

Ce que montre la capture :
- photo AVIF servie en `srcset` (320/800/1600), crédit cliquable vers Commons avec licence ;
- titre, nom local, badge de tier coloré et libellé ;
- résumé Wikipédia **verbatim**, avec le lien et la licence CC BY-SA 4.0 ;
- le bloc technique est replié : il ne pollue pas la décision.

Preuves associées : 13 tests unitaires sur le modèle (ordre des blocs, champs absents omis,
verbatim sans source écarté, srcset), 8 e2e sur le rendu (photo, crédit, aplat typographique
quand l'image manque, aperçu quand la fiche complète n'arrive pas, focus, détails repliés),
et zéro violation axe sérieuse.
