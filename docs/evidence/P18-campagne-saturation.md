# P18 — campagne, saturation, publication

## Ce qui a été lancé

Une campagne réelle depuis l'application : `pages 6000` (plafond), profondeur 2, SearXNG,
Qwen3-4B, 200 ms entre deux requêtes sur un même hôte.

**Elle s'est arrêtée d'elle-même à 600 pages** : `arret: saturation`, gain de **0,0 %** de
candidats notables sur les 500 dernières pages. Le plafond de 6 000 n'a jamais été atteint —
c'est le résultat attendu, et c'est mieux qu'un nombre rond : le crawl s'arrête quand il
n'apprend plus rien.

## Ce que la saturation a réellement mesuré

| Mesure | Valeur |
|---|---|
| pages collectées | 600 |
| URLs écartées par le plafond de domaine | **809** |
| refus robots | 61 |
| doublons de contenu | 5 |
| échecs réseau | 23 |
| éditeurs distincts | 104 |
| entités citées | 135 |
| candidats notables (≥ 5 éditions Wikipédia) | 83 |

Les **809 écartées par le plafond** disent la vérité de ce corpus : la saturation est atteinte
*sous contrainte de 40 pages par domaine*. Ce n'est pas « le Cambodge est épuisé », c'est
« ces 104 éditeurs n'ont plus rien à nous apprendre ». La distinction est écrite ici et dans
le certificat.

## Le filtre du modèle

200 pages examinées par Qwen3-4B en 4 lots parallèles (~20 min). Les rejets sont motivés, et
lisibles :

```
écartée : voyageursdumonde.fr/…/a-savoir-avant-de-partir
  « informations pratiques (formalités, santé, conseils), sans décrire de lieux à visiter »
écartée : filovent.com
  « agence spécialisée en croisières, pas des lieux à visiter »
```

## Ce que la campagne a coûté, et à quelle vitesse

| Étape | Durée observée |
|---|---|
| vivier (Wikidata + Overpass, cache froid) | 2 min |
| recherche web (4 requêtes FR/EN) | ~10 s |
| collecte 600 pages | ~9 min |
| filtre du modèle (200 pages, 4 en parallèle) | ~20 min |
| mentions + score | ~30 s |

Sans le cache, la collecte de 600 pages prend 9 min ; avec le cache chaud, 2 min. C'est
pourquoi une campagne interrompue se relance sans coût réel.
