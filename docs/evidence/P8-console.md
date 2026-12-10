# P8 — console d'acquisition

Capture d'un run en cours, dans la console : `npm run console` → `http://127.0.0.1:4173/console/`.

## Ce que la capture montre

- la barre : identifiant du run, état, progression `183 / 238 · 77 %`, bascule **figer**,
  sélecteur de vitesse (direct, ×60, ×240, ×1000), sélecteur de run, « Nouveau run » ;
- les **dix étapes** avec leur statut, leur barre, leur compte et leurs erreurs ;
- les compteurs (pages, POI uniques, mentions, entrées et sorties LLM, erreurs) ;
- le débit en D3, et le reste estimé seulement quand il est calculable ;
- la **courbe de saturation** : POI uniques cumulés, avec le pourcentage gagné sur les
  vingt dernières mesures — c'est la preuve visuelle qu'on converge ;
- la santé (2xx/4xx/5xx, reprises, latence médiane) ;
- le flux des derniers éléments et le journal horodaté, filtrable par niveau.

## Architecture

Le journal est la vérité : `runs/<id>/events.jsonl`, append-only, une ligne par événement validée
contre `schemas/events.schema.json`. La console n'est qu'une **projection** (`build/console.mjs`,
pure, sans E/S) : le direct (SSE) et le rejeu donnent donc exactement le même affichage.

## Ce qui est simulé, et pourquoi c'est dit

En P8, les étages sont **simulés** de façon déterministe (graine fixe, générateur `mulberry32`).
C'est ce qui permet d'écrire et de tester la console sans attendre trois heures de collecte, et de
rejouer un run à l'identique. Les vrais étages se branchent en P11 sur la même interface
d'événements : rien de la console ne changera.

Durée de référence : un run complet de démonstration à `latenceFixe: 18` affiche
~3 100 pages/min, ce qui n'a rien à voir avec un vrai débit réseau — c'est un mode de test.

## Preuves

```
tests/unit/console.test.mjs      15 tests   projection, EWMA, médiane, déterminisme
tests/contract/events.test.mjs    7 tests   journal append-only, refus des invalides, rejeu
tests/e2e/console.test.mjs        8 tests   direct, gel, journal, graphes, a11y, rejeu
```
