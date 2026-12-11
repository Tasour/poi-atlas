# P35 — carte lisible, mosaïque, console, destination

## Le survol

Une seule infobulle réutilisée, alimentée au plus toutes les 60 ms : créer un DOM par
mouvement de souris fait ramer la carte. Elle porte le nom, la catégorie, le tier, et — si le
lieu est dans le plan affiché — le jour et le mode de l'étape. C'est ce qui relie la carte à
l'itinéraire.

Sur une grappe, l'infobulle annonce « N lieux dans cette zone » et invite au clic : sans cela,
une grappe est un rond numéroté qui ne dit rien.

`aria-hidden` : le même contenu est dans la liste, atteignable au clavier. Une infobulle qui
n'existe qu'au survol est inutilisable au doigt.

## Les noms

`points-noms`, `minzoom: 9`, filtre `['in', ['get','tier'], ['literal', ['A','B']]]`,
`text-allow-overlap: false` et halo de 2 px. Le tier C reste éteint par défaut : ses
732 libellés transforment la carte en bouillie.

## La mosaïque

Un clic sur une grappe ouvre un `<dialog>` natif (donc `Échap` ferme, focus piégé) :
`getClusterLeaves()` donne les membres, triés A → B → C puis par score. Vignette 320 px,
nom, pastille de tier ; un lieu sans photo affiche « sans photo » plutôt qu'un cadre vide qui
ressemble à un bug. Un bouton « Agrandir la zone » conserve le zoom d'avant.

## La console

```
┌ DERNIERS ÉLÉMENTS ────────────────┬ JOURNAL ──────────────┐
│ ● score 1/1 · 830 POI · il y a 3 s │ 13:52:21 INFO …       │
│ 13:51:44 routard.com/angkor       │ 13:51:01 WARN …       │
└───────────────────────────────────┴───────────────────────┘
```

Mesuré à 1440 px : flux `x=16 w=698`, journal `x=726 w=698` — même ligne, pas de chevauchement.
Sous 1100 px, ils s'empilent.

La ligne d'état répond à « où ça en est » : étage actif et son avancement, pages, POI, et
**depuis combien de secondes** le dernier événement est arrivé. C'est ce qui manquait : un flux
d'URL ne dit pas si le travail avance ou s'il est bloqué.

## La destination en un champ

« Malaisie » → `Q833`, bbox `[98.7, 0.9, 119.5, 8.4]`, langues `fr, en, ms…`, slug `malaisie`.

| Donnée | Source |
|---|---|
| QID | Wikidata `wbsearchentities` filtré sur `P31 = pays souverain` |
| bbox | Nominatim `boundingbox`, **réordonnée** [sud,nord,ouest,est] → [ouest,sud,est,nord] |
| langues | `P37` (langue officielle) + sitelinks |
| slug | label français, pas le code ISO |

Nominatim impose 1 requête/seconde : le client attend 1,1 s entre deux appels et met en cache.
Le formulaire complet reste derrière « Modifier » : une déduction qui échoue ne doit pas
bloquer la création.

## Le reclassement des catégories

822 POI passés au modèle local (`qwen3:4b`), 427 catégories changées, 32 sous le seuil de
confiance (gardés en `patrimoine`). Durée : 53 minutes, cache disque par identifiant.

| catégorie | avant | après |
|---|---|---|
| temple | 119 | **309** |
| patrimoine | 608 | **215** |
| nature | 30 | **160** |
| musée | 26 | 50 |
| ville | 1 | **31** |
| point_de_vue | **0** | **30** |
| mémoire | 8 | 14 |
| site_archéo | 19 | 9 |

`point_de_vue` était **dans le schéma mais jamais produit** : aucune règle ne le reconnaissait.

### L'échantillon relu (20 changements, graine 42)

Justes : *Banteay Srei*, *Neak Pean*, *Preah Pithu*, *Phnom Chisor*, *Preah Kô*,
*Sambor Prei Kuk* → temple / site_archéo ; *Crocodile Farm*, *Chhay Chrei Rapid*, *ទឹកធ្លាក់…*
→ nature ; pagodes et noms khmers → temple ou ville.

**Faux, et ils révèlent un autre défaut** : *Chenda Polyclinic* classé « ville », *Portail*
classé « ville », *Ducks* classé « nature ». Ce ne sont pas des erreurs de catégorisation :
ce sont des **objets qui ne devraient pas être publiés**. Le filtre `nomExploitable` attrape
les noms génériques exacts (« Temple », « Buddha ») mais pas « Portail », « Ducks » ni une
clinique. C'est la prochaine correction utile, et elle ne dépend pas du modèle.

Écart mesuré sur l'échantillon : **17 justes sur 20**, soit 85 % — au seuil, pas au-delà.
Les 3 restants ne sont pas des lieux.
