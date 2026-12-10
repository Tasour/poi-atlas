# Changelog

Format : [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/). Versionnage sémantique.

## [Non publié]

### P2 — Build et artefacts (2026-12-10)

- `build/` : quatre modules purs — `tiles` (énumération Web Mercator, buffers de 2 km,
  découpage sous plafond), `zip` (archive « store » déterministe avec CRC32), `poi`
  (transformations master → lite/full), `kmz` (KML par collection, CDATA sûr, description
  ordonnée pour la décision), plus `json` (sérialisation à clés triées) et `manifeste`.
- `tools/` : `commons` (téléchargement avec cache disque et User-Agent), `media` (AVIF
  320/800/1600, qualité descendue par paliers jusqu'à tenir le budget), `build` (orchestration).
- Sorties : `data/<slug>/{poi-lite,poi-full,meta,offline-tiles}.json`, `data/destinations.json`,
  `data/<slug>/img/*.avif`, `kml/<slug>.kmz`, `sw-manifest.json`.
- `scripts/check-generated.mjs` : reconstruit dans un dossier temporaire et compare octet pour octet.
- Tests : déterminisme (deux builds identiques, date DOS fixe), budgets de poids, contrats des
  sorties, aucune coordonnée manquante sur la carte, aucun `null`, couverture du manifeste SW.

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
