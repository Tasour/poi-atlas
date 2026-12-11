# P32 — plusieurs projets dans un catalogue

## Le défaut

`tools/build.mjs` écrivait `data/destinations.json` avec **une seule** destination, celle qu'il
venait de construire. Construire la Thaïlande aurait donc fait disparaître le Cambodge de la
mosaïque — un projet n'aurait pas coexisté avec l'autre.

## La règle

`fusionnerCatalogue(existant, entree)` : on remplace **l'entrée du même slug**, on garde les
autres, et on trie par slug. Le tri n'est pas cosmétique : sans ordre stable, deux builds du
même contenu produiraient des octets différents et le test « deux builds identiques » tomberait.

Un catalogue illisible (JSON cassé, `destinations` qui n'est pas une liste) ne fait pas échouer
le build : il repart d'un catalogue neuf plutôt que de bloquer une publication.

## Preuves

```
tests/unit/catalogue.test.mjs   5 tests : création, ajout, mise à jour sans doublon,
                                ordre stable, tolérance au catalogue illisible
```
