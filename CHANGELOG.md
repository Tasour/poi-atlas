# Changelog

Format : [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/). Versionnage sémantique.

## [Non publié]

### P1 — Contrats et fixtures (2026-12-10)

- Les 7 schémas JSON : `master`, `poi-lite`, `poi-full`, `destinations`, `offline-tiles`,
  `events`, `decisions`, plus le schéma du registre.
- `scripts/validate.mjs` : Ajv + règles sémantiques (bbox, précision des coordonnées, unicité
  des identifiants, `resume` → `resume_src`, attribution média complète).
- `fixtures/master-15.json` : 15 POI du Cambodge, données réelles (Wikidata + Wikipédia + Commons),
  avec 5 trous volontaires et 2 entrées synthétiques (doublon, hors-pool).
- `fixtures/build-fixtures.mjs` : générateur reproductible, exécuté à la main.
- Tests de mutation : 12 mutations doivent être rejetées, chacune par sa règle.

### P0 — Documents et structure (2026-12-10)

- 14 documents fondateurs : architecture, contrat de données, design, pipeline, hors ligne, tests,
  registre de features, 7 ADR, contribution, règles agents.
- Registre `tests/registry.yaml` et son gate `check:registry`.
- Gates `check:docs` (existence, liens, secrets, ADR datés) et `gate` global.
- Structure de dépôt et conventions de nommage.

[v1.0.0]: à venir
