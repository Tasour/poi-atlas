# P37 — le modèle, mesuré

## Ce que le modèle coûte

Sur la campagne thaïlandaise de 26 minutes : **1 500 s pour 200 pages**, soit 95 % du temps
total. Le crawl, lui, prend 76 s. Optimiser le crawl aurait donc été une perte de temps.

## Le pré-filtre déterministe

Écarter les pages sans ambiguïté commerciale ne demande pas un modèle : un lexique sur l'URL et
le titre suffit (réservation, agence, hôtel, restaurant, vol, promotion). La page trop courte
(< 400 caractères) est écartée aussi.

Point de conception : le lexique **ne regarde pas le corps du texte**. Un guide de voyage parle
légitimement d'hôtels ; filtrer sur le corps aurait jeté les guides. Un test le vérifie.

## Les lots, mesurés sur la machine

| Taille du lot | Temps | Par page |
|---|---|---|
| 1 page | 4,9 s | 4,9 s |
| 4 pages | 19,4 s | 4,84 s |
| 8 pages | 31,9 s | 4,0 s |
| **16 pages** | **59,6 s** | **3,73 s** |

Le gain par page est réel mais modeste (−24 % entre 1 et 16) : sur un modèle 4B, le prefill
n'est pas le seul coût. Le gain de débit vient surtout du **parallélisme** : 4 lots de 16 en
parallèle traitent 64 pages pendant qu'une page seule en traite une.

C'est pourquoi les deux leviers sont gardés : le lot amortit le préambule, le parallélisme
(calibré, 4 requêtes mesurées) multiplie le débit.

## Ce que le lot impose

Un verdict doit être **indexé** : si le modèle répond `page: 2` pour la troisième page, le
verdict s'applique au mauvais lieu. Le contrat est donc vérifié — réponse décalée → lot rejeté,
repli page par page ; index hors bornes → ignoré sans casser le lot.

Une réponse de lot invalide ne fait jamais perdre le lot : le repli unitaire reprend les pages.
