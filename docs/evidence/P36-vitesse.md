# P36 — sources, publication, tuiles, calibrage

## Le défaut constaté

Trois campagnes thaïlandaises terminées, **aucune tuile** : `data/` ne contenait que le
Cambodge. La campagne s'arrêtait au score ; `produire` et `build` sont des étapes séparées.

Et la 2ᵉ campagne a coûté **26 minutes** pour :

```
campagne 1  119 domaines visités
campagne 2  101 domaines visités · 101 déjà vus · 0 nouveau
```

## Le registre des sources

`projets/<slug>/sources.json` retient les **racines** explorées : domaine + premier dossier
(`tourdumondiste.com/thailande`). Une page à la racine (`/angkor-wat`) a pour racine le domaine
seul, sinon chaque article d'un blog serait une racine neuve.

La campagne suivante **s'arrête à ces racines** sans creuser, et le compte dans
`ecartees.deja_explore` — ce n'est pas un échec, c'est du travail déjà fait.

Gain attendu : la 2ᵉ campagne thaïlandaise serait passée de 26 min à quelques secondes, puisque
101 domaines sur 101 étaient déjà connus.

## Le calibrage du modèle

Le modèle pèse **95 %** du temps d'une campagne (1 500 s sur 1 581 s). Le parallélisme est donc
mesuré au démarrage, pas supposé :

```
debits mesurés : 1 → 0,24 req/s · 2 → 2,27 · 4 → 3,53 · 6 → arrêt (débit en baisse)
parallélisme retenu : 4
```

Le résultat est mis en cache une heure (`.cache/ia-calibrage.json`) ; `POI_ATLAS_IA_PARALLELE`
reste une prise de contrôle manuelle. L'étage journalise le parallélisme retenu et le détail
des débits, pour qu'on sache pourquoi.

## La publication et les tuiles

- **Bandeau « Publier »** dans la vue d'ensemble quand la campagne est terminée (mode local),
  en plus du bouton de l'onglet Build : `produire --all` → `build` → `certificat`.
- **Mosaïque** : chaque tuile porte ★ (favori) et ⤫ (masquer). Les favoris remontent en tête,
  les tuiles masquées disparaissent mais restent restaurables via « N tuile(s) masquée(s) —
  afficher ». Ces préférences vivent dans `localStorage` : c'est un point de vue de lecture,
  pas une donnée du projet.

## Le survol d'un tronçon

Les trajets étaient dessinés sans rien dire : une ligne rouge ou pointillée, et aucune indication
de ce qu'elle relief. Le survol donne maintenant **le mode, la distance, la destination, la durée
et le coût** — « taxi · 334 km / vers parc national de Preah Monivong · 6 h 43 · 187 $ ».

Deux détails qui comptent :

- **un vol n'est pas un trajet routier** : la mention « vol : ligne droite, pas un itinéraire
  routier » évite de faire croire à un tracé réel ;
- **les formats courts sont justes** : `300 m` et non `0 km`, `25 min` et non `0 h`.

Le survol est testé sur un pixel où **seul** le tracé répond — sinon une grappe le recouvre et
l'infobulle afficherait le contenu de la grappe, pas celui du tronçon.

## Le plan dans l'URL, les frontières, le certificat par projet

- **`#plan=aventure-27`** : choisir un plan l'écrit, recharger le restaure. Vérifié par un test
  qui clique, relit le hash, recharge et compare la sélection.
- **79 points « limite »** (à moins de 2 km d'une frontière) portaient la donnée sans la montrer.
  Anneau d'alerte plus épais + infobulle « à X km d'une frontière — à vérifier ». La propriété
  voyage désormais dans `poi-lite` (champ `limite`, ajouté au schéma).
- **`data/<slug>/certificat.json`** : la Thaïlande n'avait aucun état de complétude. L'ancien
  `data/certificat.json` reste écrit pour ne rien casser.

## Le test de visibilité, corrigé trois fois

`setLayoutProperty('iti-trace','visibility','none')` change la propriété **avant** que le rendu
ne l'applique : mesurer juste après renvoyait 53 segments encore dessinés. Le test attend
maintenant l'**effet** (`queryRenderedFeatures` vide), pas la propriété — et il est passé de
« rouge en lot, vert isolé » à vert dans les deux cas.

C'est la bonne façon de tester une carte : elle est asynchrone par nature, donc on attend un
résultat observable, jamais une intention.

## Un KMZ par plan, et une échelle

- **`kml/itineraire-<slug>-<plan>.kmz`** : 8 fichiers, un par plan non dominé. Choisir
  « aventure · 32 j » dans le panneau pointe vers **son** tracé, pas vers celui du plan retenu.
- **`ScaleControl`** : sans échelle, les 79 points « limite » (exprimés en kilomètres) obligeaient
  à deviner.

### Le bug que ça a révélé

Mon remplacement de texte a touché la **première** occurrence de `$('#iti-kmz')` — celle de
`poserItineraire`, où la variable `plan` n'existe pas. Résultat : `ReferenceError` levée dans
`chargerItineraire`, donc **toute la suite de l'initialisation était abandonnée** : les plans ne
s'affichaient plus (0 ligne), sans aucune erreur visible à l'écran.

C'est le troisième bug de cette famille (couper au premier motif textuel dans un fichier de
1 400 lignes). La leçon est déjà écrite dans `AGENTS.md` ; elle s'applique aussi à mes scripts.

## La rotation des requêtes

Mesure : la 2ᵉ campagne thaïlandaise a posé **8 requêtes** et ramené **101 domaines déjà vus, 0
nouveau**. Avec le registre des sources, ces domaines auraient été écartés — et la campagne
n'aurait alors **rien trouvé du tout**. Éviter le travail déjà fait ne suffit pas : il faut
chercher ailleurs.

Trois leviers, mesurés sur `requetesPour` :

```
campagne 1 : 10 requêtes
campagne 2 : 10 requêtes, 0 en commun avec la 1
campagne 3 : 10 requêtes, 1 en commun avec la 2
```

- **modèles variés** : durée (« en 10 jours »), saison, « hors des sentiers battus », retour
  d'expérience, parcs et cascades ;
- **langues locales d'abord** : le thaï, le khmer, le malais — ce sont eux qui apportent des
  lieux absents du corpus francophone ;
- **les requêtes posées sont notées** dans `sources.json` (`requetes[]`) et exclues ensuite.
