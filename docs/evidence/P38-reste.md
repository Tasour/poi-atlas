# P38 — ce qu'il restait

## Les non-lieux, retirés de la donnée

« Chenda Polyclinic », « Coffee Berry », « Portail », « Ducks », « Pottery factory »,
« Royal Angkor International Hospital » étaient **publiés comme destinations**. Ce n'étaient pas
des erreurs de catégorie : des objets qui n'auraient jamais dû entrer.

Deux règles, et une précaution :

- `NON_LIEUX` — commerce, clinique, banque, école, entrepôt, agence : jamais une destination,
  quelle que soit sa notoriété ;
- `GENERIQUES` — étiquettes et pluriels (« Statues », « Ducks ») ;
- **les mots ambigus sont exclus du lexique** : « Pub Street » est un lieu célèbre, « Fish » aussi.
  Ma première version les écartait — un test le vérifie maintenant.

Effet mesuré sur le master du Cambodge : **830 → 813 POI**, 31 écartés (contre 14 avant).

## Les lieux hors vivier, proposés mais pas admis

L'extraction par le modèle est branchée : pour les pages que le gazetteer n'a pas expliquées,
le modèle propose des lieux, avec **extrait verbatim vérifié** par `validerExtraction` — pas par
lui. Ils entrent en `statut: a_verifier`, dans la file de revue, jamais en admission directe.

## Une seule campagne lourde

`POST /campagne` renvoie **409** si un run est `en cours`, avec la liste et l'avancement. Deux
campagnes se disputeraient le même GPU, le même Nominatim et le même Ollama.

## La recherche globale

⌘K (Ctrl+K) ouvre un dialogue natif : destinations d'abord, puis les lieux de la destination
affichée. Flèches + Entrée, `Échap` ferme.

Détail qui a demandé deux corrections : un `<input type="search">` **consomme le premier Échap**
pour vider le champ, donc il fallait appuyer deux fois — `Échap` est maintenant intercepté. Et
j'avais enregistré deux fois l'écouteur global : un raccourci ouvrait deux dialogues.

## L'historique des campagnes

Huit runs du projet, avec pages, entités et répartition A/B/C. Comparer deux runs est le seul
moyen de savoir si un réglage a amélioré quelque chose.

## Ce qui reste volontairement non fait

- **`itineraire.html` et `hors-ligne.html` ne sont pas supprimées** : elles portent des tests
  uniques (carte hors ligne en mode avion, gestion des packs) que la carte ne couvre pas encore.
  Les rediriger sans déplacer ces tests aurait supprimé de la couverture en la faisant passer
  pour du ménage.
- **Le pipeline en flux** (collecte ‖ modèle ‖ mentions) n'est pas fait : c'est un remaniement
  de l'orchestrateur, pas un ajout.
- **Les corridors de transport thaïlandais** ne sont pas curés : la Thaïlande reste en route
  seule, écrit dans sa fiche.
- **Les 48 points géocodés par Nominatim** ne sont pas revérifiés : les deux services essayés
  répondent mal (Nominatim inverse classe Angkor en « highway », Overpass public sature).
