# P17 — moteur de recherche et modèle local

## Le moteur : SearXNG en local

Les API « sans clé » sont mortes ou hostiles — vérifié : Marginalia ne répond pas (000),
Mojeek renvoie 403 sans clé, `searx.be` renvoie du 200 avec un corps non-JSON. Une instance
**locale** est donc la seule option tenable : aucune clé, plusieurs moteurs en contrepoint, et
c'est nous qui fixons le débit.

```
docker run -d --name poi-atlas-searxng -p 8888:8080 \
  -v $PWD/deploy/searxng:/etc/searxng:ro searxng/searxng
```

Configuration : `deploy/searxng/settings.yml` — `search.formats: [html, json]`, pas de limiteur.

Mesure réelle sur 4 requêtes FR/EN :

```
requêtes 4 · résultats 110 · retenus 73
moteurs : google cse 51 · duckduckgo 22
premiers retenus : tourdumondiste.com, noscoeursvoyageurs.fr, routard.com, prochain-arret.com…
```

`Google` direct est suspendu sur cette instance ; `google cse`, `bing` et `duckduckgo` répondent.
Les résultats sont exactement la cible : des guides et des blogs, pas des fiches d'hôtel.

Garde-fous du client (`tools/serp.mjs`) : budget de requêtes, 1 s entre deux, cache disque,
dédoublonnage par URL canonique, et une liste de domaines de réservation qui ne contiennent
jamais de lieux (`booking`, `agoda`, `airbnb`, `viator`…).

## Le modèle : Qwen3-4B, borné

`ollama pull qwen3:4b` (2,5 Go). Trois tâches, jamais le volume :

| Tâche | Mesure réelle |
|---|---|
| pertinence d'une page (guide vs fiche d'hôtel) | guide → `true` en 3,0 s · hôtel → `false` en 4,3 s |
| lieu hors-vivier avec extrait verbatim | `Prasat Bakan` retrouvé en 2,1 s |
| catégorie d'un objet Overpass | `temple` en 2,1 s |

**Le piège qui a coûté 25 secondes par appel** : Qwen3 « réfléchit » avant de répondre, et avec
`format: json` la réponse partait dans `thinking` tandis que `response` revenait **vide**. Toutes
les tâches renvoyaient `null` en ~25 s. Corrigé par `think: false` : 2 à 4 s, réponse correcte.

**Le contrôle qui compte n'est pas fait par le modèle.** `validerExtraction()` rejette tout lieu
dont l'extrait n'est pas retrouvable mot pour mot dans le texte (6 tests unitaires). Un modèle qui
invente un temple plausible est pire qu'un modèle absent.

## Le correctif « éditeurs ≠ domaines »

La campagne de 40 pages avait visité **25 domaines, dont 24 éditions linguistiques de
Wikivoyage** : le score comptait 24 sources là où il n'y en avait qu'une, gonflant la popularité
d'un facteur 4. `editeurDe()` ramène `fr.wikivoyage.org`, `de.wikivoyage.org`, `ja.wikivoyage.org`
à `wikivoyage.org`, et distingue `wikipedia.org`, `wikimedia.org`, `wikidata.org`.

La campagne vérifie l'effet : 63 pages, **26 éditeurs réels** (routard.com, tourdumondiste.com,
visiter-cambodge.fr, noscoeursvoyageurs.fr…), au lieu de 26 « domaines » dont 24 identiques.

## Deux exactitudes corrigées

1. **`pages` doublait** : l'étage `mentions` repasse sur le même corpus, et chaque page comptait
   deux fois (63 au lieu de 30). Seul l'étage `corpus` incrémente désormais.
2. **La jauge affichait 157 %** : `fait / attendu` peut dépasser 1 quand un étage émet plus
   d'items que son total déclaré. Bornée à 100 %.

## Ce qui n'est pas encore branché

- Le filtre IA n'est **pas** appliqué dans la campagne : la case existe, l'API est prête, mais
  l'étage n'est pas encore inséré entre la collecte et les mentions. C'est P18.
- La recherche tourne sur 4 requêtes par langue ; le budget complet (60) n'a pas été exercé.
- Aucune donnée n'est extraite par le modèle dans la production actuelle : l'étage est optionnel
  et désactivé par défaut.
