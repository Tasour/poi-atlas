# Contribuer

Projet personnel, mais les règles valent pour tout contributeur — humain ou agent.

## Avant d'écrire du code

1. Lire [`ARCHITECTURE.md`](ARCHITECTURE.md) : les frontières `build/` / `tools/` / `app/` ne se négocient pas.
2. Lire [`docs/TESTING.md`](docs/TESTING.md) : une feature sans entrée de registre n'existe pas.
3. Créer l'entrée `FEAT-###` dans `tests/registry.yaml` avec `statut: wip`.

## Commits

```
<type>(<portée>): <impératif, 60 caractères max>

<corps : le pourquoi, pas le comment>

retrait vérifié: <fichier::test>
```

Types : `feat`, `fix`, `test`, `docs`, `build`, `refactor`, `perf`, `chore`.
Portées : `schemas`, `build`, `carte`, `fiche`, `pwa`, `kmz`, `console`, `pipeline`, `llm`, `score`, `docs`.

Un commit = un sujet. Un commit qui touche `data/` généré **et** du code est refusé en revue.

## Branches

- `main` : toujours vert. `gate` passe sur chaque commit.
- `p<NN>-<sujet>` : une branche par phase. Fusion en fin de phase, quand la vague est verte.

## Checklist de PR

- [ ] `npm run gate` vert
- [ ] registre à jour (`npm run gen:features`)
- [ ] test de retrait effectué et noté
- [ ] capture dans `docs/evidence/` si la feature est visuelle
- [ ] `CHANGELOG.md` mis à jour
- [ ] aucune requête réseau nouvelle hors liste blanche
- [ ] aucun fichier de `data/` modifié à la main
- [ ] si une baseline visuelle change : justification explicite dans le message

## Interdits

- Éditer `data/`, `kml/*.kmz` ou `sw-manifest.json` à la main.
- Committer un `test.skip`.
- Ajouter une dépendance sans ADR.
- Charger une ressource depuis un CDN.
- Écrire un fait sans source dans `src/master.json`.
- Inventer une coordonnée, une licence ou une citation.

## Vocabulaire

On dit **lieu** ou **POI**, jamais « spot ». On dit **fiche**, pas « popup ».
Les noms d'interface sont en français ; les identifiants de code en anglais.
