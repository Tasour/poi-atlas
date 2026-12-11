# P29 — quatre écrans, une navigation

## Le défaut

Deux formes de navigation coexistaient : barre classique sur trois pages, menu flottant sur
deux. Sur PC, changer d'écran demandait donc deux gestes depuis la carte et un seul ailleurs.

## La décision

Quatre destinations, **une seule barre** :

```
POI-ATLAS        Projets · Carte · Campagne · Paramètres        [Auto|Clair|Sombre]
```

Sur une page plein écran, la barre est en **surimpression** : même position, même ordre, même
hauteur, mais translucide pour laisser voir la carte. Le menu flottant n'est conservé que sous
1024 px, où une barre plein écran volerait 56 px de carte utile.

| Écran | Rôle | Absorbe |
|---|---|---|
| **Projets** | mosaïque d'états + `+` | l'ancien catalogue |
| **Carte** | POI, tracés, itinéraires | carte + itinéraire + hors ligne |
| **Campagne** | suivi, décisions, publication | la console |
| **Paramètres** | apparence, services, collecte, données, avancé | — |

L'itinéraire et le hors ligne quittent la barre : ils restent des pages, atteignables depuis la
carte. Quatre entrées sont un chiffre qu'on retient ; cinq obligent à relire.

## Les paramètres n'inventent rien

Quatre sondes réelles, exécutées au chargement :

```
Poste de pilotage        lecture seule (site publié) / local, actif
Routage Valhalla         actif sur 8002 / arrêté
Modèle local (Ollama)    actif sur 11434 / arrêté
Recherche (SearXNG)      actif sur 8888 / arrêté
```

Ce qui n'est pas connu s'affiche « inconnu » : version de cache illisible, stockage non mesuré.
Un écran de réglages qui affiche des valeurs par défaut fictives est pire qu'un écran vide.

## Deux défauts de mise en page mesurés

**Le panneau recouvrait le champ de recherche** : filtres de 132 à 226 px, panneau à 196 px.
Décalé à 236 px, mesuré après correction (`chevauchement: False`).

**Deux libellés mentaient** : « Catalogue » restait affiché sur la carte et l'itinéraire, alors
que le parcours parle de projets.

## Preuves

```
tests/e2e/navigation.test.mjs   9 tests · 4 écrans, liens 200, clavier, axe
tests/e2e/parametres.test.mjs   5 tests · sections, thème, sondes, aucune valeur inventée, axe ×2
desktop 1280 px : barre 1, flottante 0
mobile   390 px : barre 0, flottante 1
```
