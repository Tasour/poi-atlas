# P11 — collecte réelle

## Ce qui est vérifié, et contre quoi

Un **site local piégé** (`tests/integration/crawl.test.mjs`) reproduit exactement les embûches
d'une vraie collecte. Aucun réseau externe n'est sollicité.

| Piège du site | Comportement attendu | Vérifié |
|---|---|---|
| `robots.txt` : `Disallow: /prive`, `Allow: /prive/public` | rien sous `/prive` n'est collecté, l'exception l'emporte ailleurs | ✓ |
| `429` puis `200` sur `/a` | le client réessaie et obtient la page | ✓ |
| `301` de `/redirection` vers `/cible` | suivie, et l'identité de la page est l'URL finale | ✓ |
| `content-encoding: gzip` | décompressé | ✓ |
| `/b` et `/b/?utm_source=newsletter` | **une seule** page comptée | ✓ |
| plafond de 2 pages par domaine | arrêt au plafond, journalisé en `statut: cap` | ✓ |
| profondeur 1 | `/a/suite` n'est pas collectée | ✓ |
| port mort | `item.error` avec `statut: 0`, le crawl continue | ✓ |
| budget épuisé puis reprise | la frontière est persistée, la suite reprend sans refaire | ✓ |
| seconde passe | **zéro requête réseau**, tout vient du cache | ✓ |

## Les deux corrections que ces tests ont imposées

1. **`statut: 999` puis `statut: 0`.** Un refus robots n'est pas un statut HTTP : il devient
   `403`. Et une absence de réponse (DNS, timeout, connexion refusée) n'a pas de statut :
   le schéma admet désormais `0`, documenté comme « aucune réponse HTTP ».
2. **La frontière manquait à l'état persisté.** `vus` disait ce qui était fait, pas ce qui
   restait : une reprise repartait des graines, toutes déjà vues, et s'arrêtait à zéro page.
   `file` fait maintenant partie de l'état sauvegardé.

## Ce que la collecte réelle ne fait pas encore

- Les **graines** viennent d'un paramètre, pas encore d'un SERP ni du pool Wikidata (P12).
- L'extraction de texte est un nettoyage HTML en JavaScript, pas trafilatura : suffisant pour
  détecter des mentions, insuffisant pour du markdown propre. C'est écrit dans `docs/PIPELINE.md`.
- Aucun crawl du vrai Web n'a été lancé : les 3 000 pages du Cambodge sont l'objet de P12.
