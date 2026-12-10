# P16 — le poste de pilotage

## Ce qui change

La console n'est plus un outil séparé : elle est **dans l'application**, publiée avec elle, et
elle détecte son mode.

```
npm run app            →  http://127.0.0.1:4173/app/console/
poi-atlas.service      →  service utilisateur systemd, démarre à la connexion
raccourci Omarchy      →  pointe sur l'application locale, plus sur le site publié
```

| Contexte | Ce que la console fait |
|---|---|
| **local** (`127.0.0.1`) | onglet **Campagne** actif : formulaire, lancement, suivi, arbitrage |
| **publié** (`github.io`) | lecture seule, bandeau explicite, boutons désactivés |

La distinction ne vient pas d'une sonde réseau qui laisserait un 404 dans la console : le serveur
local **injecte un drapeau** dans la page (`window.__POI_ATLAS_LOCAL__`). Aucune requête, aucune
erreur, et le site publié reste propre.

## Le formulaire

Destination, pages (5–6000), profondeur (1–3), pages par domaine, délai par hôte, sources du
vivier. L'estimation de durée est annoncée comme un **ordre de grandeur**, pas une promesse :
« ≈ 300 pages · profondeur 2 · 250 ms par hôte · ordre de grandeur : 6 min de collecte, hors
vivier ».

## Ce que la campagne produit

Quatre étages (`pool`, `corpus`, `mentions`, `score`) qui écrivent le même journal que la
démonstration : la console, les vues et le rejeu fonctionnent sans modification.

La campagne tourne **côté serveur** : fermer l'onglet ne l'arrête pas, et l'état de collecte
(`crawl-state.json`) permet de reprendre sans retélécharger.

## Deux corrections mesurées

1. **La barre de progression restait à 1 %** sur un run terminé : les étages de masse (score sur
   1 300 entités) écrasaient le dénominateur. Un run `terminé` est désormais à 100 % par
   définition.
2. **Le service worker avalait les POST** en mode local. Désactivé par le drapeau injecté, et
   les tests hors ligne continuent de vérifier qu'il fonctionne **sur le site publié**.

## Preuves

```
tests/e2e/app-campagne.test.mjs   5 tests  mode, estimation, campagne réelle, SW, a11y
tests/e2e/console*.test.mjs      28 tests  la console déplacée n'a rien perdu
gate(fast) — vert
```
