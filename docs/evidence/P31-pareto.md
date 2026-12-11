# P31 — la frontière de Pareto, et la relance depuis la carte

## Un benchmark n'est pas une liste

Demander « une liste ordonnée par le benchmark » ne veut pas dire grand-chose : le benchmark est
une **courbe** (jours → couverture → coût). Ce qui rend deux plans comparables, c'est la
frontière : les plans qu'aucun autre ne domine sur les trois axes à la fois.

Un plan est dominé si un autre couvre **au moins autant**, coûte **au plus** et dure **au plus**.

```
profil      jours  couverture  coût    km      manque
aventure      32      100 %     413 $   5551    —
economique    21      100 %     633 $   3653    —
aventure      29      99,3 %    396 $   5211    1
aventure      26      98,5 %    382 $   4939    2
economique    20      98,5 %    610 $   3203    2
aventure      24      97,8 %    374 $   4765    3
```

Les deux plans à 100 % restent tous les deux : 32 jours à 413 $ et 21 jours à 633 $ ne se
dominent pas — c'est plus de jours contre moins d'argent. C'est exactement ce que la frontière
sert à montrer.

## Ce que je refuse d'inventer

Les courbes ne portent que des **comptes agrégés** (A, B). Nommer les lieux sacrifiés depuis ces
comptes serait une invention — ma première version le faisait, en prenant « les N premiers A ».
Corrigé : le plan annonce **un nombre** de lieux manquants, et le tracé du plan retenu, lui,
porte sa vraie liste `non_visites`.

## Le graphe

D3, 8 points, axes jours × coût, rayon selon la couverture, vert si complet. Chaque point est un
`role="button"` focusable, avec un `aria-label` complet (« Aventure, 32 jours, 413 dollars,
100 % couverts, complet »). Le meilleur plan est décrit d'emblée : un écran muet oblige à cliquer
pour comprendre.

**Piège axe attrapé** : le `<svg>` portait `role="img"` et contenait des boutons focusables →
`nested-interactive`, violation sérieuse. Passé en `role="group"`.

## L'itinéraire se calcule tout seul

`campagne-cli.mjs` enchaîne sur `scripts/itineraire.mjs` après la collecte, **si Valhalla
répond**. S'il est éteint, la campagne reste terminée et le dit : on ne perd pas deux heures de
collecte pour un routeur absent.

## La relance depuis la carte

Un bouton dans le panneau (mode local seulement) ouvre un dialogue modal : pages, profondeur,
modèle. La fiche projet ne change pas — seuls les réglages de collecte sont repris. `Échap`
ferme, comme un vrai `<dialog>`.

## Preuves

```
tests/unit/itineraire.test.mjs   14 tests dont 2 sur la dominance
tests/e2e/itineraire.test.mjs    12 tests dont 2 sur le graphe cliquable
tests/e2e/relance.test.mjs        3 tests : bouton local, contrat API, dialogue modal
```
