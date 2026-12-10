# P22 — la PWA ne se fige plus

## Le symptôme, sur téléphone

Capture du 11 décembre : le catalogue affichait **15 lieux**, tiers 9/4/2 — la fixture de
développement. Le site publiait **1 020 lieux**, tiers 23/71/926.

## La cause, exacte

`sw.js` servait tout en cache d'abord, et son contenu **n'avait jamais changé** depuis sa
création. Le navigateur compare le fichier du service worker pour décider d'installer une
mise à jour ; identique, il n'installait rien, et le cache de la première visite restait servi
indéfiniment. Le manifeste publié changeait (`bce434c8dc33`), mais le service worker installé ne
le relisait jamais.

Un défaut de conception : **contenu quotidien derrière une stratégie immuable, avec une version
de worker figée.**

## Les correctifs

| Correctif | Effet |
|---|---|
| `VERSION` injectée dans `sw.js` à chaque build | deux déploiements = deux fichiers différents, donc une installation |
| données en **réseau d'abord** (200 Ko, la justesse vaut 100 ms) | la carte affiche la donnée du jour, et le cache ne sert qu'hors ligne |
| HTML en réseau d'abord, cache en secours | une page figée est pire qu'une page lente |
| statique (CSS, JS, images) en cache d'abord | inchangé, c'est correct |
| vérification d'empreinte et reconstruction du cache | l'ancien cache est purgé, les pages ouvertes sont prévenues |
| bandeau « Nouvelle version — Recharger » | quand une page reste ouverte pendant un déploiement |

## Les tests qui manquaient

Quatre tests, contre le serveur **statique** (le poste de pilotage désactive le service worker,
un test mené là ne prouverait rien) :

1. `sw.js` porte bien l'empreinte du manifeste ;
2. une donnée modifiée est servie à la visite suivante ;
3. le cache n'est pas figé : la donnée restaurée revient ;
4. un déploiement remplace le cache installé **et purge l'ancien**.

## Ce que tu dois faire, une fois

Ta première visite après ce déploiement installera le nouveau service worker. Si le navigateur
garde encore l'ancien cache, un passage par *Paramètres du site → Effacer les données* suffit —
mais ce ne sera plus jamais nécessaire ensuite.
