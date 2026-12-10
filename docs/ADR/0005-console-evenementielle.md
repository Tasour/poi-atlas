# ADR-0005 — Console d'acquisition pilotée par événements

- **Statut** : accepté
- **Date** : 2026-12-10

## Contexte

Une collecte dure plusieurs heures. Il faut suivre la progression, comprendre un échec,
et **inspecter** ce qui est récupéré, sans attendre la fin ni perdre l'état au premier rechargement.

## Décision

Le pipeline écrit un journal **append-only** `runs/<slug>/events.jsonl`, le diffuse en SSE,
et le dashboard n'est qu'une **projection** de ce journal.

## Raisons

- **F5 et crash sans perte** : l'état est reconstruit par rejeu, pas gardé en mémoire.
- **Reprise réelle** : le runner repart du premier item non `done`.
- **Testabilité** : `--replay events.jsonl --speed 60` rejoue un run en trois minutes ; on développe
  et on vérifie l'interface sans crawl.
- **Déterminisme vérifiable** : même journal → même projection, comparable octet pour octet.

## Conséquences

- Le schéma des événements devient un contrat (`schemas/events.schema.json`) : une ligne invalide
  arrête le run.
- Chaque vue doit gérer la reconnexion (`Last-Event-ID`) et un mode `figer` : une console qui
  bouge pendant qu'on la lit est inutilisable.
- Ce n'est pas une base de données : pas de requêtes, pas de migration. Juste un journal et une
  projection — ce qui suffit pour un outil local.

## Écarté

Base SQLite : surdimensionnée, et un journal texte se diff, se grep et se rejoue.
Polling HTTP simple : ne dit pas *quand* quelque chose s'est passé, rate des événements.
