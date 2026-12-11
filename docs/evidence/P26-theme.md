# P26 — thème clair, sombre, automatique

## Le défaut de départ, mesuré

`app.css` avait un bloc `@media (prefers-color-scheme: dark)`. Les trois autres feuilles
n'en avaient pas :

| Fichier | Couleurs en dur | Variante sombre |
|---|---|---|
| `app/css/app.css` | 32 | oui (partielle) |
| `app/css/console.css` | 25 | non |
| `app/css/carte.css` | 7 | non |
| `app/itineraire.css` | 6 | non |
| `carte.js` · `itineraire.js` · `fond.mjs` · `enregistrement.mjs` | 40 | non |

Résultat : un panneau sombre avec des cartes blanches, une console claire sur page sombre,
et des traits de carte calculés pour un fond clair.

Deux bugs latents trouvés en chemin, dans `console.css` :
`--surface: var(--surface)` et `--tier-a: var(--erreur)` — **des variables circulaires**, donc
invalides. Le CSS les ignorait silencieusement.

## La structure

Un seul fichier de valeurs : `app/css/theme.css`. Deux blocs (`:root`, `[data-theme='dark']`),
**les mêmes noms**. Le JavaScript ne connaît que `data-theme="light|dark"` ; la notion d'auto
n'existe que dans `theme.mjs`.

| Pièce | Rôle |
|---|---|
| `theme.css` | toutes les couleurs, MapLibre inclus |
| `theme.mjs` | trois états (auto/clair/sombre), persistance, écoute `matchMedia` |
| script inline par page | applique `data-theme` **avant le premier rendu** |
| `tokens.mjs` | lecture des tokens en JS, avec secours centralisés |
| `nav.mjs` | sélecteur `radiogroup` à trois options, sur les cinq pages |

## La carte en full dark

Le style distant bascule (`liberty` ↔ `dark`) et le fond schématique lit `--carte-*`.

Le piège traité : `styleSchema()` est devenu asynchrone en lisant les tokens. Passer la
**promesse** à MapLibre donne `missing required property "version"` et une carte vide —
mesuré, puis corrigé par `await`.

Second piège : une faute de frappe dans la table des modes (`COULEURS().train` alors que la clé
était `'train+accès'`) faisait échouer `line-color: match` avec
`layers.trace.paint.line-color[10]: 'undefined' value invalid`. La couche disparaissait sans
erreur visible, seulement un message dans la console.

## La preuve, et ce qui empêche la récidive

`tests/unit/tokens.test.mjs` — le test qui compte :

1. **aucune couleur littérale hors de `theme.css` et `tokens.mjs`** ;
2. les deux blocs portent les mêmes noms (hors échelles) ;
3. aucune variable utilisée n'est indéfinie ;
4. chaque token lu en JS a un secours déclaré.

Sans lui, la dérive reprend au premier correctif pressé : c'est exactement ce qui s'était
passé entre `app.css` et les trois autres feuilles.

`tests/e2e/theme.test.mjs` — neuf tests : suivi du système, persistance, priorité du choix
manuel, retour à l'auto, trois états accessibles, `theme-color`, script anti-flash avant la
feuille de style, carte qui garde ses couches, **axe vert dans les deux thèmes**.

## Un contraste corrigé au passage

`--succes: #1f8a70` sur blanc = **4,09:1**, sous le seuil AA. La pastille « terminé » de la
console était donc en échec, et personne ne l'avait vu. Passé à `#16705a` (5,5:1).
