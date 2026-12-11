# P27 — le modèle « projet », et P28 la Thaïlande

## Le défaut de départ

Un seul pays était câblé en dur : `PAYS.cambodge` dans `campagne.mjs`, un `BBOX_CAMBOGE` dans
`pool.mjs`, des corridors cambodgiens, une liste UNESCO cambodgienne. Ajouter un pays demandait
de modifier du code, pas de créer une donnée.

## Le modèle

```
projets/<slug>/
  projet.json      fiche stable : slug, nom, pays_qid, bbox, langues, devise,
                   unesco[], transport{aeroports, hubs, couverture}, presets{}
  campagnes/<id>/  journal, vivier, benchmark
data/<slug>/       généré, jamais édité
```

`campagne.mjs` lit la fiche ; la constante `PAYS` ne sert plus que de secours pour les runs
historiques. La langue locale du corpus n'est plus « km » en dur : le projet déclare `th`, `lo`,
`km`, et les sitelinks correspondants deviennent des graines.

## Les états, et pourquoi trois

`etatTuile()` dérive l'état de la dernière campagne et du certificat :

| État | Règle |
|---|---|
| `jamais` | aucune campagne |
| `en cours` | une campagne tourne (prime sur tout) |
| `complet` | certificat présent, toutes les lignes vertes |
| `partiel` | certificat absent **ou** au moins une ligne rouge |

Un certificat absent n'est pas un certificat vert — c'est le cas qui aurait produit un
« Terminé » mensonger.

## Deux bugs corrigés en chemin

**Une campagne tuée restait « en cours » pour toujours.** Crash ou redémarrage laissait
`run.done` absent, donc l'état figé à « en cours », et `peutLancer` refusait toute relance du
projet. Une campagne silencieuse depuis plus de **15 minutes** est désormais déclarée
`interrompu` — mesuré sur `20261210T161729-cambodge`, zombie depuis la veille.

**La tuile sans photo faisait 432 px de vide.** L'`aspect-ratio: 4/3` du modèle imagé
s'appliquait aussi sans image. Neutralisé, avec un repli textuel.

## La preuve sur un second pays

```
projets/thailande/projet.json   bbox 97.3–105.7 E / 5.6–20.5 N · Q869 · fr/en/th
campagne réelle                 30 pages · vivier 1003 entités · mentions 30/30 · score
```

La Thaïlande fonctionne **en données**, et en **mode dégradé** assumé pour le transport :
aucun corridor bus ou vol n'est curé, donc l'itinéraire sera « route seule ». C'est écrit dans
la fiche (`transport.couverture: "partielle"`), pas découvert à l'usage.

## Ce que la mosaïque montre

```
Cambodge    1 321 lieux · 24 / 79 / 1218          (complet, pas de badge)
Thaïlande   aucune donnée publiée — lance une collecte   (badge « partiel »)
[ + Nouveau projet ]
```

Le `+` ouvre un formulaire qui valide côté client (slug, bbox, QID, langues) **puis** crée la
fiche et **puis** lance la collecte — deux appels distincts, deux erreurs distinctes : un 409 sur
le slug n'efface pas la saisie.
