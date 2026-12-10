# P4 — carte plein écran

Captures aux deux viewports de référence, **en fond schématique** (`?fond=schema`) :
c'est le seul mode reproductible, puisque les tuiles distantes changent dans le temps.

Ce que montrent les captures :
- la silhouette du Cambodge se distingue de ses voisins (Thai­lande, Laos, Vietnam plus sombres) ;
- le Tonlé Sap et le Mékong viennent de Natural Earth 1:50m (33 Ko, domaine public, précaché) ;
- 14 lieux sur la carte, dont Bayon absent (sans coordonnée) ;
- grappes à 8 et 2, points colorés par tier.

Preuves associées : 12 tests e2e, dont la bascule automatique quand le style distant échoue,
le rétablissement des filtres depuis le hash, et l'absence de violation axe sérieuse.
