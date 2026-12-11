# ADR-0008 — Une coordonnée est une donnée de source, jamais une valeur dérivée

- **Date** : 2026-12-11
- **Statut** : adopté
- **Contexte** : ajout des lieux hors vivier (P19), du calendrier (P25) et du contrôle des
  coordonnées.

## Le problème

Pour publier 1 321 lieux, trois origines de coordonnées coexistent :

1. **Wikidata** (`P625`) — précision variable, parfois au centre de la commune ;
2. **OpenStreetMap** (nœud ou relation) — précision de relevé ;
3. **Nominatim** — un géocodage à partir d'un nom, donc une **déduction**.

La troisième est utile (les galeries et ateliers de Wikivoyage n'ont pas de coordonnées) et
dangereuse : « Bayon » peut désigner un village ou un temple, et deux lieux homonymes existent
à 300 km. Un point faux ne se voit pas sur une carte à l'échelle du pays — il se voit sur place.

## La décision

**Une coordonnée publiée doit être celle d'une source identifiée, et l'origine suit la donnée
jusqu'à la fiche.** Concrètement :

- le champ `trace.geocodage` marque un point déduit, et il n'est jamais silencieux ;
- `scripts/verifier-coordonnees.mjs` vérifie que chaque POI publié **existe dans le vivier de
  son run** et porte **sa** coordonnée à 100 m près (1 321/1 321 confirmés) ;
- la fusion absorbe les points déduits quand une entité de base existe : une coordonnée relevée
  l'emporte toujours sur une coordonnée devinée.

## Ce qui a été écarté, et pourquoi

- **Nominatim inverse comme contrôle** : sur Angkor, il répond `highway/pedestrian` — le chemin
  piéton le plus proche — même quand le point est juste. Il mesure la densité de cartographie,
  pas la justesse.
- **Overpass public comme contrôle** : `502 at capacity` de façon intermittente. Un contrôle qui
  dépend d'un service saturé ne peut pas être un portail.
- **Tolérance de 200 m entre objets voisins** : 981 faux positifs sur 1 321, parce que deux
  objets distincts sont rarement à 200 m l'un de l'autre. Confondre « pas de voisin » et
  « pas de source » produit une alerte qui ne veut rien dire.

## Conséquences

- Le contrôle est **local, déterministe, hors ligne** : il tourne dans la porte rapide.
- Un point sans source fait échouer le contrôle, même s'il tombe juste : c'est la seule règle
  qui empêche la dérive silencieuse.
- Le master retient son `source_run`, sans quoi le contrôle compare au mauvais vivier —
  mesuré : 305 faux orphelins quand ce champ manquait.
