# P24 — la navigation de l'application

## L'état d'avant, vérifié page par page

| Page | Liens |
|---|---|
| `index.html` | un seul : hors-ligne |
| `carte.html` | retour catalogue |
| `hors-ligne.html` | retour catalogue |
| `itineraire.html` | **aucun** |
| `console/index.html` | **aucun** |

Depuis la console, impossible d'aller ailleurs. L'itinéraire était inatteignable sans taper
l'URL.

## La forme retenue

`app/js/nav.mjs`, monté sur les cinq pages, deux formes :

- **barre classique** (catalogue, hors ligne, console) : marque + cinq destinations ;
- **contrôle flottant** (carte, itinéraire) : un bouton « ☰ Menu » qui ouvre un panneau,
  parce qu'une barre en haut d'une carte `100dvh` vole 60 px de carte utile.

Cinq destinations : Cartes · Carte · Itinéraire · Hors ligne · Console. `aria-current="page"`
sur la page courante, la destination (`?d=`) propagée de la carte vers l'itinéraire.

## Clavier

Le panneau s'ouvre au clic, **Échap le ferme, le focus revient au bouton**, et la tabulation
est piégée tant qu'il est ouvert. Un clic extérieur ferme sans voler le focus.

## Ce que les tests ont attrapé

- `waitForSelector('nav a')` ne rendait jamais sur les pages flottantes : les liens sont dans
  un panneau **fermé**, donc invisibles. Le test attend le contrôle, puis ouvre.
- La console publiée levait « Unexpected non-whitespace character after JSON » : `/api/runs`
  n'existe pas sur un serveur statique, et `r.json()` consommait du HTML. Les appels API
  vérifient désormais le type de contenu — la console publiée se dégrade proprement.

## Preuves

```
tests/e2e/navigation.test.mjs   10 tests · 5 pages, liens 200, sortie de console,
                                destination propagée, Échap + focus, axe
```
