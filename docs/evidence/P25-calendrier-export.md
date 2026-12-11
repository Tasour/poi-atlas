# P25 — le plan devient exécutable

## 1. Des jours et des nuits, pas seulement des heures

Le solveur raisonnait en budget d'heures. Un voyageur raisonne en journées et en nuits.
`build/jours.mjs` répartit les étapes : on ajoute tant que `trajet + visite` tient dans la
journée, sinon on clôt la journée **et on dort au hub le plus proche** — le trajet vers ce hub
compte dans la journée qui s'achève, la suivante part de là.

| | avant | après |
|---|---|---|
| unité | heures cumulées, jour recalculé par l'UI | **jour porté par chaque étape** |
| nuit | absente | **hub nommé**, ou rien si trop loin (au-delà de 40 km) |
| plan | une suite d'heures | **18 journées, 15 nuits en ville** |

Les totaux par jour (minutes, km, dollars) sont vérifiés égaux aux étapes qui les composent —
un calendrier dont les totaux ne se recoupent pas est un calendrier faux.

## 2. Export KMZ : une liste par jour

`kml/itineraire-cambodge.kmz` — 18 KML internes, donc **18 listes dans Organic Maps**, nommées
`J1 · Phnom Penh`, `J2 · Siem Reap`… Chaque étape porte son rang, son mode, sa distance, son
coût et sa durée de visite ; le tracé du jour est une `LineString` dans le même fichier.

Les noms sont échappés : un POI nommé `<script>` reste du texte, jamais une balise.

## 3. Contrôle des coordonnées : la source, pas la vraisemblance

Deux contrôles externes ont été essayés, puis écartés — et c'est écrit :

- **Nominatim inverse** répond `highway/pedestrian` sur Angkor (le chemin piéton le plus
  proche), même quand le point est juste ;
- **Overpass public** répond `502 at capacity` de façon intermittente.

Le contrôle retenu est **local et déterministe** : chaque POI publié doit exister dans le
vivier de son run (`source_run`) et porter **sa** coordonnée, à 100 m près.

```
Points publiés            1 321
portent la coordonnée
de leur source            1 321  (100 %)
sans source                   0
```

Deux bugs corrigés pour y arriver : le master ne retenait pas son run d'origine — le contrôle
comparait donc à un autre vivier et signalait 305 « points sans source » qui l'étaient ; et
`source_run` violait le schéma (`additionalProperties: false`).
