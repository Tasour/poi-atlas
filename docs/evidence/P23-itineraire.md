# P23 — l'itinéraire

## Le problème posé

Tous les A et tous les B, une fois chacun, entrée et sortie par un aéroport, en choisissant
le mode selon le coût, la distance, le temps et la facilité. Ce n'est pas un TSP : 94 points,
c'est un mois de voyage. C'est un **orienteering problem** — maximiser la valeur collectée
sous un budget de jours.

## Le routage

Valhalla 3.3.0 en Docker, extrait Cambodge (41,5 Mo), tuiles construites en **1 min 39 s**.

| Profil | Mesure réelle | Rayon utile |
|---|---|---|
| auto / taxi | 321 km · 3,7 h (PP → Angkor) | 400 km |
| bicycle | 372 km · 22 h | 40 km |
| pedestrian | — | 6 km |

Les rayons ne sont pas seulement une garde de performance : demander une matrice piétonne sur
320 km bloque le service, parce que **personne ne marche 320 km pour voir un temple**.

## Les modes que le routeur ne donne pas

Aucun GTFS ouvert n'existe pour le Cambodge (0 flux sur Transitland, API MobilityDatabase
fermée sans jeton). Les corridors bus, train, avion et bateau sont donc **curés, datés et
sourcés**, avec une confiance déclarée — 18 corridors, du bus PP–Siem Reap au bateau Tonlé Sap
saisonnier.

## Le benchmark

| Profil | A complets | 100 % (A+B) | Plateau |
|---|---|---|---|
| Économique | 6 j | 22 j | 25 j |
| Rapide | 7 j | 23 j | 26 j |
| Confort | 7 j | 23 j | 26 j |
| Aventure | 10 j | 34 j | 37 j |

Le balayage s'arrête quand trois jours consécutifs n'apportent plus un demi-point : au-delà, la
courbe est plate et le rapport le dit.

## Trois bugs mesurés en chemin

1. **Les matrices n'étaient pas utilisées** : 70 trajets sur 72 sortaient en « estimation »,
   faute d'indice dans le tableau de points. Un chiffre faux qui ressemble à un chiffre.
2. **Le profil « rapide » prenait le bus** : dollars et heures étaient additionnés. Un taux
   de conversion est nécessaire (40 $/h pour rapide, 4 $/h pour économique).
3. **Un itinéraire dépassait son budget** parce que le retour à l'aéroport était ajouté après
   coup. Il retire désormais des étapes jusqu'à ce que le plan soit exécutable.

## La preuve affichée

Valeur collectée contre **borne supérieure** (relaxation : valeur par minute de visite seule).
Écart affiché, jamais masqué : « 246 sur une borne de 310 ».
