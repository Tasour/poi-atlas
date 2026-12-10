# P20 — le corpus khmer, dernier angle mort

## Ce qui existait, ce qui existe

`km.wikivoyage.org` renvoie **404** : il n'y a pas de guide Wikivoyage en khmer. Mais
`km.wikipedia.org` possède les articles des temples — « ប្រាសាទ អង្គរវត្ត » pour Angkor Vat.

La campagne résout donc les **sitelinks khmers** des 200 entités les plus notables du vivier
et ajoute ces articles comme graines. **89 articles** ont été ajoutés au corpus.

## Ce que le khmer a réellement apporté

| Mesure | Valeur |
|---|---|
| pages khmères collectées | 40 |
| entités citées sur ces pages (par identifiant) | 50 |
| **entités que le corpus fr/en n'avait pas** | **13** |

Parmi elles : **Spean Thma** (pont khmer ancien), **Prasat Prei Monti**, **Ta Prohm Kel**,
**Prasat Lolei**, **Phnom Bakheng** en graphie khmère, et une entité administrative
(Apsara National Authority) qui n'a pas sa place sur une carte.

C'est peu en proportion — 13 sur 1 321 — mais c'est exactement ce que l'angle mort laissait
craindre : des temples connus localement, absents de la prose francophone et anglophone.

## Le piège des alias

Premier calcul : « 35 nouvelles entités ». Faux. La comparaison portait sur les **noms
affichés**, et « អង្គរវត្ត » est l'alias khmer d'Angkor Vat déjà présent. En comparant les
**identifiants** — la seule identité qui compte — le chiffre tombe à 13.

C'est la même erreur que le certificat circulaire de P19 : un dénominateur qui n'est pas une
identité rend tout chiffre complaisant.

## État du certificat après la phase

```
✓ UNESCO 3/3
✓ notables du vivier 83/83
✓ saturation +0,0 % sur 500 pages
✓ fiches A+B géolocalisées 103/103
✗ images A+B 66/103 (64 %)   ← limite de Commons, pas du pipeline
✓ listings Wikivoyage 24/24
·· corpus : français, anglais et khmer (89 articles)
·· 9 entités admises non publiées
```

Le corpus n'est plus un angle mort muet : la ligne dit désormais **quelle** langue est
couverte et combien d'articles.
