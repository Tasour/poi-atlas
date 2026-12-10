# Architecture

## Vue d'ensemble

```
                 ┌──────────────┐
   src/master.json│   BUILD      │ data/ + kml/          (généré, jamais édité)
   ──────────────▶│  fonctions   │──────────────▶
                 │    pures     │
                 └──────────────┘
                        ▲
                        │ master.json
                 ┌──────────────┐
                 │   PIPELINE   │  pool → prior → corpus → texte → mentions
                 │   (tools/)   │  → score → fusion → enrich → artifacts → proof
                 └──────────────┘
                        │ événements (SSE + events.jsonl)
                        ▼
                 ┌──────────────┐
                 │   CONSOLE    │  suivi, inspection, arbitrage
                 └──────────────┘

   data/ ──────────────▶ app/ (PWA statique, ES modules natifs, hors ligne)
```

## Frontières non négociables

### `build/` — fonctions pures

- Aucun `fetch`, aucune lecture disque, aucun `process.env` au moment de l'import.
- Entrée : un objet. Sortie : une chaîne ou un objet. Déterministe.
- Testable sans réseau ni disque, donc testable vite.
- Horodatage : `SOURCE_DATE_EPOCH`. Deux builds consécutifs doivent produire des octets identiques.

### `tools/` — la seule couche qui parle au monde

- Réseau **exclusivement** via `tools/lib/http.mjs` : User-Agent unique, retries, backoff,
  cache disque, journalisation.
- Pipeline par étages, chacun émettant des événements sur un journal append-only.
- Reprise : un étage repart du premier item non terminé, jamais de zéro.
- Aucun accès direct au réseau depuis un autre module (vérifié par le gate réseau en P15).

### `app/` — le client

- Zéro build, zéro framework, ES modules natifs. Ce qui est commité est ce qui est servi.
- Dépendances **vendorisées** : jamais de CDN, jamais de `<script src="http…">` (gate).
- Les données sont statiques : toute la logique est côté client, aucun serveur.

### `data/` — généré

- Jamais édité à la main. `check-generated` reconstruit et compare : toute divergence est une erreur.
- Trois fichiers par destination : `poi-lite.json` (carte), `poi-full.json` (fiches), `meta.json`.
- `destinations.json` est le manifeste : c'est le point d'extension du catalogue.

## Flux de données

1. **Collecte** (hors ligne, plusieurs heures) → `src/master.json`.
2. **Build** (secondes) → `data/`, `kml/`, `sw-manifest.json`.
3. **Publication** → GitHub Pages, contenu statique.
4. **Consommation** → PWA, cache, Organic Maps.

Aucune étape de build n'a besoin du réseau. Aucune étape de consommation n'a besoin du serveur.

## Format de la source

`src/master.json` est la seule vérité. Le schéma est dans `schemas/master.schema.json`,
sa documentation dans [`docs/DATA-SCHEMA.md`](docs/DATA-SCHEMA.md).
Règle structurante : **le maître décrit la source** (nom du fichier Commons, auteur, licence),
**le build décrit le résultat** (chemin AVIF, tailles). Confondre les deux rend les médias
impossibles à régénérer.

## Dépendances autorisées

| Usage | Choix | Justification |
|---|---|---|
| Schémas | `ajv` | standard, strict, erreurs exploitables |
| Registre | `js-yaml` | le registre doit rester lisible en diff |
| Tests | `node --test` | intégré, zéro dépendance |
| Images | `sharp` (P2) | AVIF + redimensionnement, unique |
| E2E | `playwright` (P3) | états, offline, budgets mesurés |
| Carte | `maplibre-gl` vendorisé | vectoriel, clustering natif, filtres instantanés |

Toute nouvelle dépendance exige un ADR.
