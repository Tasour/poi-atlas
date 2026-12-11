# P39 — la console ne gèle plus

## Les chiffres

```
run malaisie      : 1 673 pages · 13 188 événements · journal de 3 Mo
ouverture avant   : 24 400 ms
ouverture après   : 1 800 – 2 400 ms (cache chaud)
tâches longues    : 0 (> 200 ms)
```

## Les quatre causes

1. **`/api/runs` projetait tous les journaux à chaque appel**, dont un de 3 Mo — et la console
   l'appelle à l'ouverture. Cache de projection par (`taille`, `mtime`) partagé avec `/api/state`.
2. **`/api/events` renvoyait les 13 188 événements**, que le client rejouait avec un rendu tous
   les 12 messages et une attente jusqu'à 200 ms par événement. Le rejeu est borné à 1 500
   événements, le rendu groupé à 40.
3. **Le SSE rejouait tout le journal** à la connexion. Il démarre désormais à la fin
   (`?depuis=fin`, 200 derniers), l'historique venant d'un seul appel borné.
4. **Un run vivant était rejoué** au lieu d'être suivi. Un run `en cours` passe en direct.

## La règle qui en sort

Une campagne de 3 000 pages produit des dizaines de milliers d'événements : **aucun écran ne doit
dépendre du rejeu complet**. On affiche un point de reprise (les 200 derniers), un historique borné
(1 500) et le direct — jamais l'archive entière.

## La tuile en cours

Une tuile dont le projet a un run `en cours` porte :

```
campagne en cours · 640 pages · corpus · il y a 3 s
→ /app/console/index.html?run=<id>
```

Deux corrections en chemin : le chemin du lien était `/app/js/console/…` (URL relative calculée
depuis `menu.js`), et le chargement des runs devait précéder **tous** les rendus, y compris celui
servi par le cache hors ligne — sinon la tuile pointait vers la carte.
