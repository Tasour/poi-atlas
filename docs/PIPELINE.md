# Pipeline de collecte

Dix étages, exécutés par `tools/runner.mjs`. Chaque étage émet des événements et peut reprendre.

| # | Étage | Entrée | Sortie |
|---|---|---|---|
| 1 | `pool` | bbox + classes Wikidata, Overpass, Wikivoyage, UNESCO | candidats (~500) |
| 2 | `prior` | pageviews Wikimedia, sitelinks | candidats ordonnés |
| 3 | `corpus` | requêtes, SERP, liens | pages téléchargées |
| 4 | `texte` | HTML | markdown propre + provenance |
| 5 | `mentions` | markdown + gazetteer | entités détectées, candidats hors-pool |
| 6 | `score` | mentions + signaux | score par entité |
| 7 | `fusion` | scores + pool | POI uniques, file de revue |
| 8 | `enrich` | POI | coord, image, résumé, pratique |
| 9 | `artifacts` | POI | `src/master.json`, `data/`, `kml/` |
| 10 | `proof` | tout | `rapport.md`, métriques |

## Événements

Journal append-only `runs/<slug>/events.jsonl`, un objet JSON par ligne.
Diffusé en SSE sur `GET /events?run=<id>`. Reprise par `Last-Event-ID`.

```jsonc
{"t":"run.start","le":"…","slug":"cambodge","etages":["pool","prior",…]}
{"t":"stage.start","le":"…","etage":"corpus","total":3000}
{"t":"item.done","le":"…","etage":"corpus","id":"https://…","ms":842,"statut":"ok","nouveaux_poi":2}
{"t":"item.error","le":"…","etage":"corpus","id":"https://…","statut":429,"message":"backoff 2s"}
{"t":"metric","le":"…","etage":"score","cle":"poi_uniques","valeur":187}
{"t":"stage.done","le":"…","etage":"corpus","resume":{"pages":3000,"erreurs":37}}
{"t":"run.done","le":"…","resume":{"poi":187,"duree_s":11240}}
{"t":"log","le":"…","niveau":"info","etage":"corpus","msg":"…"}
```

Le schéma fait foi : `schemas/events.schema.json`. Une ligne invalide arrête le run — un journal
douteux ne doit pas produire un état douteux.

## Reprise

- État reconstruit par rejeu du journal, jamais par une base.
- `--replay events.jsonl --speed 60` rejoue un run réel en trois minutes : développement et
  vérification de l'interface sans attendre trois heures.
- Une coupure réseau, un crash, un redémarrage : on repart du premier `id` non `done`.

## Bornes

| Paramètre | Valeur par défaut | Raison |
|---|---|---|
| pages totales | 3 000 | demande explicite |
| pages par domaine | 40 | éviter qu'un blog mange le budget |
| sauts | 3 | profondeur utile ; au-delà, bruit |
| concurrence | 8 | politesse |
| délai minimum par domaine | 500 ms | politesse |
| arrêt par saturation | +2 % sur 500 pages | « ne rien manquer » mesuré |

## Saturation

Toutes les 100 pages, on calcule `nouveaux_poi / pages_parcourues` sur la fenêtre glissante de 500.
Sous 2 %, le run s'arrête et le rapporte. L'exhaustivité n'est pas prouvable : la saturation, oui.

## Couche réseau

`tools/http.mjs` est le **seul** endroit qui appelle `fetch`. Il porte :

| Règle | Mise en œuvre |
|---|---|
| User-Agent identifiable | `poi-atlas/0.1 (+https://github.com/Tasour/poi-atlas; collecte de POI)` |
| cache disque | `.cache/http/<sha256(url)>.json` — une URL n'est jamais retéléchargée |
| reprises | 3 tentatives, `Retry-After` respecté, sinon 250 ms × 2ⁿ |
| politesse | délai minimum par hôte (500 ms par défaut) |
| robots.txt | `Disallow`/`Allow` du groupe nous, sinon `*` ; la règle la plus longue gagne |
| borne de taille | 4 Mo par document |

`tools/crawler.mjs` porte les bornes : une URL canonique une seule fois (fragment, `utm_*`,
barre finale, casse de l'hôte), un contenu identique compté une fois (empreinte du texte),
un plafond par domaine, une profondeur maximale, et une **frontière persistée** —
sans elle, une reprise repartirait de zéro.

L'identité d'une page est son **URL finale** : une redirection 301 ne crée pas deux pages.

## Ce que le pipeline ne fait jamais

- Inventer un lieu non présent dans le texte (contrôle d'evidence obligatoire).
- Écrire un fait sans source dans `master.json`.
- Dépasser le bbox de la destination.
- Écraser un travail déjà fait : tout est cache disque et journal.
