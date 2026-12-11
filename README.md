# poi-atlas

**Un catalogue de lieux, pas une liste de liens.**

Chaque recherche — un pays, une région — devient une tuile. On l'ouvre, on obtient une carte
plein écran de points d'intérêt touristiques, chacun avec une fiche faite pour décider
*j'y vais ou pas* : le premier paragraphe de Wikipédia, ce qu'en disent les voyageurs, et le
pratique (durée, tarif, horaires, accès).

> **En ligne : <https://tasour.github.io/poi-atlas/>**
>
> **Cambodge, 1 020 lieux** — 23 immanquables · 71 à voir · 926 si sur place ·
> 100 % géolocalisés · certificat de complétude 4/4 conditions bloquantes vertes

- **Hors ligne total** : PWA installable, contenu précaché, fond de carte schématique embarqué
  (33 Ko), tuiles détaillées téléchargeables par zone.
- **Exportable** : un `.kmz` multi-listes — une liste et une couleur par tier — à importer dans
  Organic Maps avant de partir.
- **Traçable** : chaque fait porte sa source, chaque image son auteur et sa licence, chaque score
  ses composantes.

## Comment ça marche

La découverte est **entité d'abord**, pas texte d'abord — c'est le choix qui change tout.

```
[1] vivier      Wikidata (types + bbox) + Overpass + UNESCO        → 1 301 candidats
[2] collecte    crawl borné, robots.txt respecté, cache disque     → 40 pages
[3] mentions    gazetteer d'alias (n-grammes, khmer compris)       → 73 entités citées
[4] score       mentions + domaines + sitelinks + vues Wikimedia   → seuils calibrés
[5] fiche       résumé Wikipédia, photo Commons, pratique          → 36 fiches
[6] artefacts   site PWA + KMZ Organic Maps                        → publiés
```

Pourquoi cet ordre : le texte d'un blog est bruité et citationnel, les bases structurées sont
propres. On **normalise d'abord**, puis la collecte textuelle sert à mesurer la popularité — pas
à inventer des lieux. La preuve chiffrée est dans [`docs/evidence/P14-rapport.md`](docs/evidence/P14-rapport.md).

## L'application

```bash
npm run app        # ouvre le poste de pilotage sur 127.0.0.1:4173
./deploy/installer.sh   # service systemd + raccourci, une fois
```

L'application locale est le **poste de pilotage** : formulaire de campagne, suivi en direct,
revue, enrichissement, score, pré-vol du build. Le site publié sert la même interface en
**lecture seule** — c'est la vitrine, pas l'outil.

## Services locaux (optionnels)

```bash
docker run -d --name poi-atlas-searxng -p 8888:8080 \
  -v $PWD/deploy/searxng:/etc/searxng:ro searxng/searxng   # découverte d'URLs
ollama pull qwen3:4b                                       # filtre et extraction, optionnel
```

L'application détecte ces deux services et n'active les cases correspondantes que s'ils
répondent. Sans eux, la campagne se rabat sur les pages Wikivoyage et le pipeline tourne
normalement : **l'IA n'est jamais un prérequis**.

## Itinéraire

`node scripts/itineraire.mjs --max 45` produit un benchmark de durée : combien de jours pour
les immanquables, combien pour tout, par profil (économique, rapide, confort, aventure) et par
moyen (route, vélo, marche, bus, train, avion, bateau). Le routage est mesuré par **Valhalla**
hébergé localement ; les corridors bus et train sont des tables datées, faute de GTFS ouvert.

Le plan porte des **jours et des nuits** : `kml/itineraire-cambodge.kmz` contient un KML par
jour, donc une liste par jour dans Organic Maps (`J1 · Phnom Penh`, `J2 · Siem Reap`…), avec le
tracé de la journée. Et `node scripts/verifier-coordonnees.mjs` vérifie que chaque coordonnée
publiée est bien celle de sa source.

## Démarrage

```bash
npm install
npm run build          # données + tuiles + KMZ depuis src/master.json
npm run serve          # http://127.0.0.1:4173/app/
npm run console        # console d'acquisition (outil local, non publié)
npm run gate           # le portail : docs, registre, contrats, tests, navigateur
```

Banc de test : le Cambodge. `fixtures/master-15.json` reste la fixture minimale des tests de
contrat ; `src/master.json` est la production.

## Ce qui est vérifié, et comment

| Portail | Ce qu'il refuse |
|---|---|
| `docs` | un document cité qui n'existe plus |
| `registre` | une fonctionnalité « faite » sans test, ou un test sans fonctionnalité |
| `contrats` | une donnée qui ne respecte pas son schéma, une image sans licence |
| `tests` | 220 tests unitaires et de contrat |
| `navigateur` | 74 tests Playwright : carte, fiche, hors ligne, console, accessibilité |

Chaque fonctionnalité du registre a passé un **test de retrait** : on désactive le comportement,
on vérifie qu'un test rougit, on restaure. La preuve est dans le message de commit correspondant.

## Limites connues

Écrites ici parce qu'un projet qui ne les nomme pas les oublie :

- **40 pages collectées, pas 3 000.** La campagne complète est une commande
  (`node scripts/collecte.mjs --pages 3000`) ; elle n'a pas été lancée.
- **Deux domaines de graines** (Wikivoyage fr et en) : le signal « plusieurs domaines
  indépendants » est bridé, donc les scores sont plafonnés par construction.
- **Listings Wikivoyage non parsés** : ils vivent dans les pages de villes, pas dans la page pays.
- **Aucun corpus khmer.** Le nom khmer est reconnu à l'écriture, mais rien n'a été collecté en khmer.
- **L'exhaustivité n'est pas prouvable.** On mesure une saturation : 55 entités uniques sur
  40 pages, +7,8 % sur le dernier tiers — la courbe ne s'aplatit pas encore.
- **L'import Organic Maps n'a pas été vu.** La structure du KMZ vient du code source d'OM
  (`libs/kml/serdes.cpp`), pas d'une capture sur appareil.

## Structure

```
app/          la PWA publiée (carte, fiche, hors ligne, catalogue)
build/        fonctions pures : projection, KML, manifeste du service worker
tools/        la couche réseau et le pipeline (http, crawler, pool, gazetteer…)
console/      la console d'acquisition (locale, jamais publiée)
data/ kml/    artefacts générés — jamais édités à la main
src/          master.json, la source unique de vérité en production
docs/         ADR, schémas, stratégie de test, preuves archivées
```

Règles non négociables : `build/` est pur et sans I/O ; `tools/http.mjs` est le **seul** endroit
qui appelle `fetch` ; `data/` et `kml/` sont générés et comparés à un build frais par le portail.

## Mise en ligne

Chaque `git push` sur `master` déclenche `.github/workflows/pages.yml` : `scripts/assemble.mjs`
construit `_site/`, puis le déploiement publie l'artefact. Aucune donnée n'est dupliquée : le site
publié est exactement l'arborescence testée.

*Piège connu* : relancer un run terminé ré-uploade un artefact `github-pages` et le déploiement
refuse (« Multiple artifacts »). Purger les artefacts du run avant :

```bash
for id in $(gh api repos/Tasour/poi-atlas/actions/runs/<id>/artifacts -q '.artifacts[].id'); do
  gh api -X DELETE repos/Tasour/poi-atlas/actions/artifacts/$id
done
gh run rerun <id> --failed
```

## Licences

Voir [`LICENSES.md`](LICENSES.md) : Wikidata (CC0), OpenStreetMap (ODbL), Wikipédia et Wikivoyage
(CC BY-SA 4.0), Natural Earth (domaine public), MapLibre (BSD-3), D3 (ISC). Une image sans
licence ou sans page source n'est pas publiée.
