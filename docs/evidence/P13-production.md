# P13 — score calibré et production

## Ce qui tourne

```bash
node scripts/produire.mjs --run <id> --top 40
```

1. relit le journal du run (mentions, pool) ;
2. ajoute les **vues Wikimedia** des entités citées — le seul signal qui ne vient pas du SEO ;
3. calcule le score, propose des seuils, écrit `calibration.md` ;
4. construit `src/master.json` : coordonnées, résumé Wikipédia, image avec auteur et licence ;
5. le build normal produit `data/`, `kml/`, et le site.

## Le score, terme par terme

| Terme | Poids | Exemple mesuré |
|---|---|---|
| mentions dans le corpus | 2 × log₁₀(1+n) | Angkor Vat : 16 mentions |
| domaines indépendants | 2 × log₁₀(1+n) | 13 domaines |
| forums / UGC | +0,5 par domaine | 0 ici (corpus Wikivoyage) |
| langues | +0,3 par langue au-delà de 1 | 1 |
| sitelinks Wikipédia | 1,5 × log₁₀(1+n) | 140 |
| **vues Wikimedia 30 j** | 0,5 × log₁₀(1+n) | **133 713** |

L'échelle est ouverte (0–20 au schéma) : les seuils la rendent lisible, pas une normalisation.
Calibration retenue : **A ≥ 7,3 · B ≥ 4,6**, soit 7 A / 17 B / 16 C sur 40 POI.

## Ce que les vues changent

| Lieu | mentions | vues 30 j | score | conséquence |
|---|---|---|---|---|
| Angkor Vat | 16 | 133 713 | 10,54 | 1ᵉʳ |
| Angkor | 20 | 24 001 | 10,01 | 2ᵉ malgré plus de mentions |
| **Tuol Sleng** | **6** | **53 373** | **8,21** | passe devant Ta Prohm (7,35) |

Tuol Sleng n'est cité que 6 fois mais lu 53 373 fois par mois : sans les vues, il serait
tombé en tier B derrière des temples mieux blogués. C'est exactement l'angle mort du SEO que
la conception voulait corriger.

## Les données produites

```
master : 40 POI (7 A, 17 B, 16 C)
images : 34 avec auteur + licence + page source
résumés: 32 (extrait Wikipédia, 880 caractères max, coupé sur une phrase)
build  : 40 sur la carte, 26 images encodées, 1316 tuiles, KMZ 3 listes
```

## Un défaut trouvé par un test

`scorePopularite` renvoyait `NaN` dès qu'un champ valait `NaN` (vue indisponible, JSON
incomplet) : `Math.max(0, NaN)` vaut `NaN`. Un seul champ manquant aurait donc rendu tout le
classement `NaN`, sérialisé en `null`, et fait échouer le schéma. Les entrées sont désormais
ramenées à zéro quand elles ne sont pas finies.

## Limites

- Seuils calibrés sur **40 POI**, pas 3 000 : ils bougeront à la première campagne complète.
- Les vues sont celles de **fr + en** Wikipédia seulement ; le khmer n'est pas compté.
- `forums` reste à 0 : le corpus est Wikivoyage, pas des forums. Le terme est présent dans la
  formule mais n'est pas nourri — c'est écrit plutôt que simulé.
