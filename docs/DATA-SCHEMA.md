# Contrat de données

Source normative : `schemas/*.schema.json`. Ce document explique **pourquoi** ces règles existent.
En cas de divergence, le schéma gagne.

## 1. Deux représentations, deux rôles

| Fichier | Rôle | Édité |
|---|---|---|
| `src/master.json` | source : ce qu'on sait, avec provenance | à la main / par le pipeline |
| `data/<slug>/poi-full.json` | résultat : ce que l'app affiche | généré |
| `data/<slug>/poi-lite.json` | sous-ensemble pour peindre la carte | généré |
| `data/destinations.json` | manifeste du catalogue | généré |

Le maître porte les **sources** (`media_src.commons_fichier`, `resume_src.url`), le résultat porte
les **artefacts** (`media.thumb = img/Q43473-320.avif`). Cette séparation permet de régénérer
les médias sans perdre l'attribution.

## 2. Un POI, dans l'ordre de la décision

La fiche est ordonnée par valeur de décision, pas par disponibilité de la donnée.

| Bloc | Champs | Origine |
|---|---|---|
| Accroche | `media`, `tier`, `unesco` | Commons, calculé |
| Résumé | `resume`, `resume_src` | Wikipédia, **verbatim** |
| Décision | `pourquoi`, `verbatims[]`, `foule` | corpus crawlé, calculé |
| Pratique | `pratique{duree,tarif,horaires,acces,effort,saison}` | OSM, Wikidata, extraits sourcés |
| Contexte | `province`, `proche_de` | calculé |
| Liens | `liens{wikipedia,commons,site,osm}` | Wikidata, OSM |
| Détails repliés | `trace`, `verifie`, `score` | pipeline |

Aucun identifiant technique (`id`, `score`, `trace`) n'apparaît dans les quatre premiers blocs.

## 3. Règles anti-invention

1. **`resume` est verbatim.** Extrait de l'introduction Wikipédia (API `extracts&exintro`),
   jamais reformulé, jamais généré. `resume_src` est obligatoire dès que `resume` existe.
2. **`verbatims` sont réels.** Chaque entrée porte `txt`, `src` (domaine), `date` (AAAA-MM), `lang`.
   Une citation sans source est une invention : elle est rejetée par le validateur.
3. **`pourquoi` est extractif.** Recomposé à partir du verbatim le mieux noté et des faits
   `pratique`. Si aucune source ne soutient la phrase, le champ est **absent**.
4. **`foule` est calculé**, jamais saisi : dérivé du percentile de score.
5. **Champ inconnu = champ absent.** Jamais `null`, jamais `"inconnu"`, jamais `"—"`.
   L'interface n'affiche pas de trou, et n'invente pas de contenu.

## 4. Coordonnées

- `[longitude, latitude]`, ordre GeoJSON.
- Maximum **4 décimales** (≈ 11 m) : au-delà, la précision est illusoire et le bruit coûteux.
- **Dans le bbox de la destination** : une coordonnée hors zone est une erreur de géocodage,
  pas une donnée exotique. C'est vérifié par le validateur, pas par le schéma (impossible à exprimer).

## 5. Médias

- `media_src` exige `commons_fichier`, `auteur`, `licence`, `source`. Sans les quatre, pas de média.
- Le build refuse de produire une image dont l'attribution est incomplète.
- Formats générés : AVIF uniquement, 320 / 800 / 1600 px selon le tier.
- `alt` : description neutre et honnête (`Photographie de Angkor Vat`), jamais une description
  inventée de l'image.

## 6. Identifiants

```
^(Q[1-9][0-9]*|osm:(node|way|relation)/[0-9]+)$
```

Wikidata d'abord (dédoublonnage, coordonnées, images), OSM en repli (POI absents du graphe).
Un identifiant est **unique** dans tout le maître : c'est le validateur qui l'impose.

## 7. Enums

| Champ | Valeurs |
|---|---|
| `cat` | `temple`, `site_archeo`, `nature`, `musee`, `point_de_vue`, `ville`, `marche`, `plage`, `memoire`, `patrimoine`, `eau` |
| `tier` | `A`, `B`, `C` |
| `foule` | `très fréquenté`, `fréquenté`, `modéré`, `confidentiel` |
| `effort` | `facile`, `moyen`, `difficile` |

Toute valeur hors enum est rejetée. Ajouter une valeur = modifier le schéma + le registre de
features + le test correspondant, en une seule opération.

## 8. Le validateur fait plus que le schéma

`scripts/validate.mjs` combine :

- Ajv sur les schémas ;
- des règles sémantiques que JSON Schema ne peut pas exprimer : bbox, précision des coordonnées,
  unicité des identifiants, `resume` → `resume_src`, cohérence `verbatims`, licence média complète.

Chaque erreur porte un `rule` stable (`coord/bbox`, `id/unique`, `media/licence`…) : les tests
de mutation ciblent ces règles une par une. Un validateur qui n'échoue jamais n'est pas un validateur.
