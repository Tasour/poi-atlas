# Registre des features

> **Généré** depuis `tests/registry.yaml` par `npm run gen:features`. Ne pas éditer à la main.

Ce registre est la mémoire du projet : une feature `done` sans test fait échouer le gate.

## P0 — 6/6 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ✓ | **FEAT-001** Tous les liens relatifs de la documentation résolvent | Une doc qui pointe un fichier absent est une doc morte | `aucun lien relatif casse` | — |
| ✓ | **FEAT-002** Chaque ADR porte un statut et une date | Une décision sans date ne peut pas etre perimee, donc jamais revue | `chaque adr a un statut et une date` | — |
| ✓ | **FEAT-003** Le registre refuse une feature done sans test | Sans ce gate, supprimer un test devient invisible | `feature done sans test refusee` | — |
| ✓ | **FEAT-004** Le registre refuse un test de skip ou todo | Un skip committe desactive la garde en silence | `test skip refuse` | — |
| ✓ | **FEAT-005** Le registre refuse un test refere qui n existe pas | Un test fantome protege autant qu une serrure dessinee | `test inexistant refuse` | — |
| ✓ | **FEAT-006** Le registre refuse une feature planned dans une phase fermee | Une phase fermee avec du travail en attente est un mensonge de planning | `feature planned en phase fermee refusee` | — |

## P1 — 11/11 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ✓ | **FEAT-010** La fixture master-15 valide contre le schema | Si la fixture ne valide plus, rien d autre ne veut dire grand chose | `fixture valide` | — |
| ✓ | **FEAT-011** Une coordonnee hors bbox est rejetee | Hors bbox = erreur de geocodage, pas une donnee exotique | `coord hors bbox rejetee` | — |
| ✓ | **FEAT-012** Une coordonnee a plus de 4 decimales est rejetee | La fausse precision coute cher et ne sert a rien | `coordonnee a 5 decimales rejetee` | — |
| ✓ | **FEAT-013** Un identifiant duplique est rejete | Deux fois le meme QID = deux fiches pour un lieu | `id duplique rejete` | — |
| ✓ | **FEAT-014** Un resume sans source est rejete | Un resume sans provenance est un resume invente | `resume sans resume_src rejete` | — |
| ✓ | **FEAT-015** Un media sans licence complete est rejete | Sans attribution, l image n a pas le droit d etre la | `media sans licence rejete` | — |
| ✓ | **FEAT-016** Un verbatim sans source est rejete | Une citation sans source est une citation fabriquee | `verbatim sans source rejete` | — |
| ✓ | **FEAT-017** Un null explicite est rejete, le champ doit etre omis | null affiche un trou a l ecran, l omission n affiche rien | `null explicite rejete` | — |
| ✓ | **FEAT-018** Les enums tier et cat sont stricts | Une categorie libre casse les filtres et les icones | `valeur d enum inconnue rejetee` | — |
| ✓ | **FEAT-019** La fixture contient les cas degrades declares | Si un trou disparait, l etat degrade de l interface n est plus teste | `les trous volontaires existent`<br>`les entrees synthetiques sont declarees` | — |
| ✓ | **FEAT-020** docs/FEATURES.md est genere et a jour | Deux registres divergents valent moins qu un seul | `features md a jour` | — |

## P2 — 0/2 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ○ | **FEAT-030** Deux builds consecutifs produisent des octets identiques | Sans determinisme, aucune comparaison de diff ne veut dire quelque chose | — | — |
| ○ | **FEAT-031** Les budgets de poids de poi-lite et poi-full sont respectes | Un fichier qui grossit lentement finit par bloquer le premier affichage | — | — |

## P3 — 0/1 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ○ | **FEAT-040** Le catalogue implemente les cinq etats de chargement | Un ecran vide sans message est un bug qu on prend pour une lenteur | — | — |

## P4 — 0/1 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ○ | **FEAT-050** Les filtres sont persistes dans le hash d URL et restaures au rechargement | Un lien partage qui perd ses filtres est un lien casse | — | — |

## P6 — 0/1 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ○ | **FEAT-060** En mode avion, la carte affiche le fond schematique et toutes les fiches | Le hors ligne est la raison d etre de la PWA | — | — |

## P7 — 0/1 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ○ | **FEAT-070** Le KMZ contient une liste par KML interne et des couleurs par tier | Un export qui sort tout en rouge n a pas ete livre | — | — |

## P10 — 0/1 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ○ | **FEAT-080** Les decisions de la revue sont idempotentes au rejeu | Une decision non idempotente corrompt tout le build suivant | — | — |

