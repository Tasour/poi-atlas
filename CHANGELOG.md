# Changelog

Format : [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/). Versionnage sémantique.

## [Non publié]

### P56 — Export Organic Maps : l'atlas complet (2026-12-13)

- **Un seul KMZ, tout l'atlas** : `kml/atlas-complet.kmz` contient **235 collections KML**,
  **4 865 points** et **4 220 tracés** (8,2 Mo). Les 5 cartes pays (4 318 POI), le voyage
  (116 POI), les 312 étapes d'itinéraire, les étapes datées du planning et les 44 plans
  d'itinéraire y sont tous. Aucune déduplication : chaque source garde son nom de collection.
- **Bouton du catalogue** : « Export Organic Maps — atlas complet (.kmz) » remplace le lien
  codé en dur vers `cambodge.kmz`. Les exports par destination restent sur la carte.
- **Contractuellement 100 %** : le test de contrat recalcule le nombre de points depuis les
  sources et l'égale au nombre de `<Point>` de l'archive ; un second test reconstruit l'archive
  octet pour octet. Preuve chiffrée dans `docs/evidence/export-global.md`.
- **Baselines visuelles régénérées** après relecture des six captures : catalogue mobile
  3 013 → 3 254 px de haut (tuile voyage ajoutée), catalogue desktop 3,66 % de pixels
  différents, carte 0,20/0,25 %, fiche 0,32/0,64 %. Écarts dus à la tuile voyage, au texte
  du pied de page et au rayon des points ; aucune capture cassée.
- **Aller-retour Organic Maps non mesuré** (application absente de la machine) : le contrat
  d'import est documenté, pas prouvé dans l'application.

### P55 — Voyage : fin de la session interrompue (2026-12-13)

- **Gate rouge réparé** : 21 couleurs littérales hors de `theme.css` (tuile voyage, carte du
  voyage) remplacées par des tokens avec variante sombre. `app/js/voyage-carte.mjs` supprimé :
  module jamais importé, importait un `fondPour` inexistant et portait 14 couleurs en dur.
- **Onglet Planning** : il n'existe plus sur une carte de pays (le gate comptait 3 onglets au
  lieu de 2) ; il est créé pour `?v=<slug>` avant le montage des onglets. Le sous-titre porte
  la vraie fenêtre de dates du voyage.
- **Tests navigateur réalignés** : les sélecteurs `#liste .ligne`, `#focus-pays` et
  `ctx.audit()` visaient des éléments qui n'existent pas — ils passaient sans rien tester.
  Le clic sur une journée cadre maintenant sur `#planning-liste .ligne-jour` et le focus sur
  `#btn-focus-pays`. Le test de rayon attend le rendu MapLibre (600 ms mesurés) au lieu de
  lire le cadre précédent.
- **LCP catalogue** : les voyages sont chargés en parallèle, sans retarder le premier rendu
  des destinations (budget 2 500 ms respecté).

Tests : 428 unitaires/contracts/goldens/budgets, 183 navigateur, registre 245 fonctionnalités.

### P49-P50 — Expansion, vitesse, base commune (2026-12-12)

- **Rotation des requêtes** : le pool de modèles était fini, donc la 3ᵉ campagne reposait les
  mêmes requêtes et le registre écartait tous les domaines. Chaque modèle reçoit maintenant un
  qualificatif qui tourne (année, budget, famille, hors saison, nature).
- **Un domaine connu ne bloque plus tout le site** : 157 racines de domaine au Laos empêchaient
  toute nouvelle page. Trois pages par domaine connu sont autorisées ; un dossier connu reste
  fermé. **Laos : 51 → 247 POI** (7 A, 19 B).
- **Graines en langue locale** : `km.wikipedia.org` recevait des titres **lao** → 404 en série ;
  le domaine suit désormais la langue demandée.
- **Collecte parallèle** : 8 pages lues en avance (2 par hôte). Mesuré : 22,7 → **41,5 pages/s**
  sur un site à 40 ms de latence, l'écart grandissant avec la latence réelle.
- **Revalidation conditionnelle** : `If-None-Match` / `If-Modified-Since`, corps réutilisé sur
  304 — une expansion ne retélécharge plus des milliers de pages inchangées.
- **Base commune** `atlas/atlas.db` (non publiée) : 4 294 entités, 24 partagées entre pays ;
  `--importer`, `--stats`, `--mode <slug>` (création/expansion déduite), `--a-enrichir`.
- **Tableau de bord** : trois panneaux — Lancer, Publier, Journal — en `<dialog>` natif.

### P48 — Fond mondial, contrôles de carte, photos géolocalisées (2026-12-12)

- **Fond mondial** (`app/basemap/monde.geojson`, 177 pays, 171 Ko) : le fond local ne contenait
  que quatre pays, donc la Malaisie n'avait **ni masque ni filtre frontières** — ses points
  indonésiens étaient publiés. 446 points écartés après correction.
- **Garde-fou** : polygone du pays introuvable ⇒ publication **refusée** (avant : un simple
  avertissement). Coordonnées `[lat, lon]` réparées par la bbox puis le polygone (3 au
  Cambodge, 4 au Laos) ; audit élargi à 40 km pour les archipels (1:110m).
- **Contrôles de carte** : focus pays on/off, regroupement on/off (la source est recréée et
  les couches remontées — sinon la carte se vidait), clic hors fenêtre qui ferme, minimap
  140×100, dézoom qui montre le pays entier (`maxBounds` retiré : il relevait le `minZoom`).
- **Recherche** : dans le panneau, sur le nom **le résumé et les alias** (`poi-full` chargé au
  premier besoin), liste plafonnée à 60 lignes avec le reste annoncé.
- **Photos** : Commons `geosearch` à 500 m avec vérification de licence et une requête /
  400 ms (Commons répond « cirrussearch-too-busy »). Thaïlande 427 résumés (112 avant),
  Malaisie 746 images (240 avant), Vietnam 317 (108), Cambodge 354 (114).
- **Itinéraires** : recalculés en fin de campagne, et produits pour les **cinq pays** (8 plans
  chacun, 4 au Laos) avec un KMZ par plan.
- **Laos** : campagne d'expansion 1 500 pages → 102 entités A+B (10 avant).

Tests : 401 unitaires et contrats, 178 navigateur, registre 224 fonctionnalités.

### P36b — Carte : plan partageable, frontières visibles, certificat par projet (2026-12-11)

- **`#plan=aventure-27`** : le plan affiché entre dans l'URL et se restaure au rechargement.
  Vérifié par un test qui clique, relit le hash, recharge et compare.
- **Les 79 points « limite »** (moins de 2 km d'une frontière) portent un anneau d'alerte et
  l'infobulle dit « à X km d'une frontière — à vérifier ». Le champ `limite` voyage dans
  `poi-lite` et a été ajouté au schéma.
- **`data/<slug>/certificat.json`** : chaque destination a son état de complétude. La Thaïlande
  n'en avait aucun.
- **Survol d'un tronçon de trajet** : mode, distance, destination, durée, coût — et la mention
  « vol : ligne droite » quand ce n'est pas un trajet routier.
- **Formats courts corrigés** : `300 m` au lieu de `0 km`, `25 min` au lieu de `0 h`.
- **Test de visibilité de couche** : il attend désormais l'**effet** (`queryRenderedFeatures`
  vide) et non la propriété — MapLibre applique la visibilité de façon asynchrone, ce qui
  donnait « rouge en lot, vert isolé ».

### P36 — Registre des sources, publication, tuiles, calibrage (2026-12-11)

- **Le vrai coût mesuré** : la 2ᵉ campagne thaïlandaise a visité **101 domaines, tous déjà
  vus**, et n'a trouvé **aucun** nouveau lieu — 26 minutes pour rien.
- **`projets/<slug>/sources.json`** : registre des racines explorées (domaine + premier
  dossier). La campagne suivante s'arrête à ces racines sans creuser, et le compte dans
  `ecartees.deja_explore` — du travail déjà fait, pas un échec.
- **Calibrage du modèle mesuré** : `1 → 0,24 req/s · 2 → 2,27 · 4 → 3,53 · 6 → arrêt`, cache 1 h.
  Le modèle pèse 95 % du temps d'une campagne ; le parallélisme ne peut pas être une constante.
- **Bandeau « Publier »** à la fin d'une campagne (vue d'ensemble), en plus du bouton de l'onglet
  Build : `produire --all` → `build` → `certificat`.
- **Gestion des tuiles** : ★ favori (remonte en tête) et ⤫ masquer, avec restauration
  « N tuile(s) masquée(s) — afficher ». Préférences en `localStorage` : un point de vue de
  lecture, pas une donnée du projet.

### P35 — Carte lisible, mosaïque, console et destination en un champ (2026-12-11)

- **Infobulle au survol** : nom, catégorie, tier, et le jour/mode si le lieu est dans le plan
  affiché. Un seul élément réutilisé, alimenté au plus toutes les 60 ms ; sur une grappe, elle
  annonce « N lieux dans cette zone ».
- **Noms des lieux** : couche `points-noms`, zoom ≥ 9, **A et B seulement**, halo de 2 px et
  `text-allow-overlap: false` (MapLibre masque les noms qui se heurtent).
- **Clic sur une grappe → mosaïque** : `getClusterLeaves`, tri A → B → C puis score, vignettes
  320 px, dialogue natif (`Échap` ferme), bouton « Agrandir la zone » qui conserve l'ancien
  comportement. Un lieu sans photo affiche « sans photo » au lieu d'un cadre vide.
- **Console** : flux et journal sur **la même ligne** (mesuré : `x=16 w=698` / `x=726 w=698` à
  1440 px), empilés sous 1100 px. Une **ligne d'état vivante** répond à « où ça en est » :
  étage actif, avancement, pages, POI, et depuis combien de secondes le dernier événement.
- **Destination en un champ** : « Malaisie » → `Q833`, bbox Nominatim réordonnée
  `[98.7, 0.9, 119.5, 8.4]`, langues `fr, en, ms…`, slug `malaisie`. Formulaire complet
  conservé derrière « Modifier ».
- **Thème dans la barre à toutes les largeurs** (icônes compactes sur mobile).
- **Catégories reclassées par qwen3:4b** : 822 POI, 427 changés, 53 min. `patrimoine` passe de
  **608 à 215**, `temple` de 119 à 309, `nature` de 30 à 160, et `point_de_vue` — présent dans
  le schéma mais jamais produit — apparaît **30 fois**. Échantillon de 20 relu : 17 justes,
  3 objets qui ne sont pas des lieux (à filtrer, pas à reclasser).

### P34 — Barre, cadrage, panneau et étude des itinéraires (2026-12-11)

- **Barre** : logo seul (nom accessible « Accueil — Cartes »), **Cartes · Campagnes**, engrenage
  à droite. « Carte » quitte la barre : sans destination choisie, elle ne menait nulle part.
  Le sélecteur de thème reste sur grand écran, descend dans Paramètres sur mobile.
- **Bouton QR supprimé** (module, dialogue, 4 tests) : un QR sur un écran qui affiche déjà l'URL
  n'apporte rien.
- **Cadrage** : `setPadding` déplace le centre optique de MapLibre quand le panneau est ouvert →
  le zoom et `fitBounds` raisonnent sur la zone visible, plus sur la fenêtre.
- **Tier C masqué par défaut** (98 affichés sur 830). Le hash ne s'écrit que si l'état s'écarte
  du défaut, sinon un lien partagé figerait l'ancien défaut.
- **Panneau fermé au chargement**, ouvert par la recherche, refermé quand on vide : trois états,
  pas un booléen.
- **Étude des itinéraires** : `plans.json` + 8 `plans/<id>.geojson` pré-calculés (572 Ko après
  simplification Douglas-Peucker, contre 7,2 Mo bruts). Le tableau du panneau liste les 8 plans
  (jours, couverture, manquants, coût, km, modes) ; **cliquer une ligne change le tracé, les
  journées et le KMZ**. Pré-calculé, donc fonctionne aussi sur le site publié, sans serveur.
- **Couleurs de mode** complétées (vélo, marche, bus+accès, avion+accès) : les tracés n'étaient
  plus tous « estimation ».
- `scripts/categoriser.mjs` : reclassement Qwen3 local, sortie contrainte, cache par identifiant,
  seuil de confiance 0,6 (sous le seuil → « patrimoine » et mention au rapport).

### P32 — Plusieurs projets dans un catalogue (2026-12-11)

- `data/destinations.json` était **écrasé** à chaque build : construire la Thaïlande aurait fait
  disparaître le Cambodge de la mosaïque. `fusionnerCatalogue()` remplace l'entrée du même slug,
  garde les autres et trie par slug (sans ordre stable, « deux builds identiques » tomberait).
- Un catalogue illisible ne fait pas échouer le build : il repart d'un catalogue neuf.

### P31 — Frontière de Pareto, itinéraire automatique, relance depuis la carte (2026-12-11)

- **La frontière de Pareto** (`frontierePareto`) : un plan est dominé si un autre couvre au
  moins autant, coûte au plus et dure au plus. 8 plans non dominés sur le Cambodge, dont
  **deux à 100 %** (32 j / 413 $ et 21 j / 633 $) qui ne se dominent pas — plus de jours contre
  moins d'argent.
- **Graphe D3 cliquable** : jours × coût, rayon = couverture, vert si complet, `aria-label`
  complet et focusable. Le meilleur plan est décrit d'emblée.
- **Aucun nom inventé** : les courbes ne portent que des comptes agrégés, donc un plan annonce
  un **nombre** de lieux manquants, jamais une liste fabriquée. Le tracé retenu, lui, porte sa
  vraie liste `non_visites`.
- **Itinéraire calculé dans la foulée** de la collecte (`campagne-cli.mjs`), si Valhalla répond.
  Sinon la campagne reste terminée et le dit.
- **Relance depuis la carte** : dialogue modal (pages, profondeur, modèle), mode local seulement.
- Piège axe attrapé : `<svg role="img">` contenant des boutons focusables →
  `nested-interactive`, passé en `role="group"`.

### P30 — Filtre frontières (2026-12-11)

- **508 points étaient publiés hors du Cambodge** (38 % de la carte) : le filtre était un
  rectangle, et ce cadre contient des morceaux de Thaïlande, du Vietnam et du Laos.
- Désormais **point-dans-polygone** sur les frontières réelles, avec **trois statuts** :
  `interieur` (≥ 2 km), `limite` (proche, publié **et signalé** avec sa distance), `hors`
  (exclu, listé dans `data/<slug>-exclusions.json`).
- La tolérance extérieure de 3 km n'est pas un confort : **47 des 82 points « hors de tout
  pays » étaient à moins de 5 km de la côte** — Ochheuteal Beach, Mangrove Forest. Natural
  Earth généralise le trait de côte ; un couperet net aurait supprimé de vraies plages.
- Résultat sur la campagne réelle : **1 321 → 830 POI**, dont **79 « limite »** (Prasat Preah
  Vihear est à 1,7 km). Exclusions vérifiées contre les quatre polygones : Vietnam 365,
  Thaïlande 92, Laos 17, hors de tout pays 32.

### P29 — Quatre écrans, une navigation (2026-12-11)

- **Quatre destinations, une barre** : `Projets · Carte · Campagne · Paramètres`. Sur une page
  plein écran elle est en surimpression (translucide), pas en bandeau qui pousse la carte.
  Le menu flottant est **réservé au mobile** (< 1024 px), où une barre volerait 56 px de carte.
- **Écran Paramètres** : apparence, services (4 sondes réelles), collecte (presets du projet),
  données, avancé (version de cache, stockage). Ce qui n'est pas connu affiche « inconnu ».
- Itinéraire et hors ligne quittent la barre : ce sont des pages atteintes depuis la carte.
  Quatre entrées se retiennent ; cinq obligent à relire.
- Deux défauts de mise en page mesurés et corrigés : le panneau de la carte recouvrait le champ
  de recherche (196 px → 236 px, filtres finissant à 226), et deux libellés disaient encore
  « Catalogue » alors que le parcours parle de projets.

### P27/P28 — Modèle « projet », mosaïque d'états, second pays (2026-12-11)

- **Un projet est une donnée, plus du code** : `projets/<slug>/projet.json` (pays, bbox,
  langues, UNESCO, transport, presets). `campagne.mjs` ne connaît plus aucun pays en dur ;
  la langue locale du corpus n'est plus `km` mais celle que la fiche déclare.
- **Trois états terminaux** : `complet` (certificat vert), `partiel` (ligne rouge **ou**
  certificat absent), `interrompu`, `jamais`. Un certificat absent n'est pas un certificat vert.
- **Mosaïque** : tuile par projet avec badge d'état, compteurs de tiers, et tuile `+` qui
  ouvre un formulaire (validation client, puis création, puis lancement de la collecte).
- **`GET/POST /api/projets`** : 201, 409 si le slug existe, 400 avec la liste des erreurs.
- **Une seule campagne active par projet** : la relance concurrente est refusée avec la raison.
- **Campagne tuée = interrompue** : plus de 15 min sans événement, au lieu de rester
  « en cours » à jamais et de bloquer toute relance (zombie mesuré : 24 h).
- **Thaïlande** : fiche complète (Q869, 6 UNESCO, 6 aéroports, 13 hubs), campagne réelle de
  30 pages → **1 003 entités** dans le vivier. Transport en **mode dégradé assumé** (aucun
  corridor curé), écrit dans la fiche et non découvert à l'usage.
- Trois bugs de harnais corrigés, tous invisibles sans exécution : `lireCorps` inexistante
  (requête pendante 200 s), URL lue avant que `listen` rende la main, et slug invalide nettoyé
  en silence au lieu d'être refusé.

### P26 — Thème clair, sombre, automatique (2026-12-11)

- **Un seul fichier de couleurs** : `app/css/theme.css`, deux blocs, les mêmes noms.
  `app.css` perd ses tokens, `console.css` les siens (dont deux **variables circulaires**
  `--surface: var(--surface)` et `--tier-a: var(--erreur)`, silencieusement invalides).
- `app/js/theme.mjs` : trois états (auto/clair/sombre), persistance `localStorage`, écoute de
  `matchMedia` **uniquement en mode auto**, sélecteur `radiogroup` dans la navigation commune.
- **Script anti-flash** dans le `<head>` des cinq pages : `data-theme` est posé avant le
  premier rendu, sinon on voit un écran clair puis sombre à chaque chargement.
- **Carte full dark** : style distant `liberty` ↔ `dark`, fond schématique tokenisé, CSS de
  MapLibre surchargé (contrôles, popup, attribution, échelle).
- `app/js/tokens.mjs` : lecture des tokens en JS, secours centralisés — les valeurs ne sont
  plus dispersées dans quatre fichiers.
- **Le test qui empêche la récidive** (`tests/unit/tokens.test.mjs`) : aucune couleur littérale
  hors `theme.css` et `tokens.mjs`, mêmes noms dans les deux thèmes, aucune variable indéfinie,
  chaque token lu en JS a un secours.
- Neuf tests e2e : suivi du système, persistance, priorité du choix manuel, retour à l'auto,
  trois états accessibles, `theme-color`, anti-flash, carte qui garde ses couches, axe vert
  **dans les deux thèmes**.
- Trois bugs corrigés : `styleSchema()` asynchrone passée en promesse à MapLibre (carte vide,
  `missing required property "version"`) ; clé `train` absente de la table des modes
  (`line-color[10]: 'undefined'`), qui faisait disparaître la couche de tracé ; `--succes`
  à 4,09:1 sur blanc (sous AA) passé à 5,5:1.

### P25 — Le plan devient exécutable (2026-12-11)

- **Jours et nuits** (`build/jours.mjs`) : chaque étape porte son jour, chaque journée finit par
  une nuit dans un hub — ou rien si le hub est à plus de 40 km, plutôt que de prétendre dormir
  dans une rizière. Résultat : **18 journées, 15 nuits en ville**, totaux par jour vérifiés
  égaux à la somme des étapes.
- **Export KMZ de l'itinéraire** : `kml/itineraire-cambodge.kmz`, **un KML par jour** donc une
  liste par jour dans Organic Maps (`J1 · Phnom Penh`…), avec rang, mode, distance, coût et
  tracé du jour. Noms échappés — un POI nommé `<script>` reste du texte.
- **Contrôle des coordonnées** (`scripts/verifier-coordonnees.mjs`) : chaque POI publié doit
  exister dans le vivier de son run et porter **sa** coordonnée à 100 m près.
  **1 321/1 321 confirmés, 0 sans source.**
- Deux contrôles externes écartés et documentés : Nominatim inverse répond
  `highway/pedestrian` sur Angkor (le chemin le plus proche), Overpass public répond 502.
- Deux bugs corrigés : le master ne retenait pas son run d'origine (le contrôle comparait au
  mauvais vivier et signalait 305 faux orphelins) ; `source_run` violait le schéma.
- Tests : 6 sur le calendrier, 6 sur le KMZ d'itinéraire, 6 sur le contrôle des coordonnées.

### P24 — Navigation de l'application (2026-12-11)

- **La console et l'itinéraire étaient des culs-de-sac** : aucune page ne les atteignait, et la
  console n'avait aucun lien sortant.
- `app/js/nav.mjs`, monté sur les **cinq pages** : Cartes · Carte · Itinéraire · Hors ligne ·
  Console, `aria-current="page"`, destination (`?d=`) propagée.
- Deux formes : barre classique (catalogue, hors ligne, console) et **contrôle flottant** sur
  les pages plein écran, pour ne pas voler 60 px de carte.
- Panneau flottant : Échap ferme, focus rendu au bouton, tabulation piégée, clic extérieur ferme.
- Correctif : la console publiée levait « Unexpected non-whitespace character after JSON » —
  `/api/runs` n'existe pas sur un serveur statique. Les appels vérifient le type de contenu.
- 10 tests e2e : 5 pages, liens 200, sortie de console, destination suivie, Échap + focus, axe.
- **Mise en page mesurée, pas supposée** : le bouton flottant masquait le titre de la
  destination, la rangée de filtres recouvrait le sous-titre (`--nav-hauteur` décale les deux),
  et le panneau desktop recouvrait « 27 étapes · … » (marge portée à 300 px). Sur mobile,
  bandeau compacté : **376 px de carte visible** au lieu de 65.
- Le cadrage `fitBounds` tient compte des zones couvertes, avec des marges **plafonnées** :
  sans plafond, le tracé zoomait sur un point.

### P23 — Itinéraire : le chemin et le benchmark (2026-12-11)

- **Valhalla 3.3.0 en Docker**, extrait Cambodge (41,5 Mo), tuiles en 1 min 39 s. Matrices
  mesurées : auto 321 km/3,7 h, vélo 372 km/22 h, piéton limité à 6 km de rayon.
- **Corridors curés** pour ce que le routeur ne sait pas : bus, train, avion, bateau — 18
  liaisons avec source, fourchette et confiance. **Aucun GTFS cambodgien n'existe** (vérifié).
- **Solveur** : les A sont une contrainte (plus proche voisin + 2-opt), les B s'insèrent par
  détour minimal, le tout sous budget de jours, retour à l'aéroport compris.
- **Benchmark 1→45 jours × 4 profils**, arrêt au plateau : A complets en **6–10 jours**,
  100 % en **22–34 jours**, plateau à 25–37.
- **Borne supérieure** affichée avec la valeur collectée : « 246 sur une borne de 310 ».
- Page `app/itineraire.html` : tracé coloré par mode, quatre profils cliquables, timeline.
- Trois bugs mesurés : matrices ignorées (70 trajets « estimation »), dollars et heures
  additionnés (« rapide » prenait le bus), budget dépassé par le retour non compté.

### P22 — La PWA ne se fige plus (2026-12-11)

- **Symptôme** : sur téléphone, le catalogue affichait **15 lieux** (la fixture) alors que le
  site en publiait 1 020.
- **Cause** : `sw.js` servait tout en cache d'abord, et son fichier **n'avait jamais changé**
  depuis sa création — le navigateur n'installait donc aucune mise à jour. Contenu quotidien
  derrière une stratégie immuable, avec une version de worker figée.
- **Correctifs** : `VERSION` injectée dans `sw.js` à chaque build ; données en **réseau
  d'abord** (200 Ko, la justesse vaut 100 ms) ; HTML en réseau d'abord ; statique en cache ;
  reconstruction du cache et purge de l'ancien ; bandeau « Nouvelle version — Recharger ».
- **Quatre tests nouveaux**, contre le serveur statique (le poste de pilotage désactive le
  worker : un test mené là ne prouverait rien) — dont celui qui manquait depuis le début :
  une donnée modifiée est servie à la visite suivante.

### P21 — Qualité de la fusion (2026-12-11)

- **Doublons de graphie** : « Angkor Wat » / « Angkor Vat » se rejoignent par distance
  d'édition (≤ 1 sur un jeton), pas par égalité de chaîne.
- **Fusion par proximité descriptive** : « killing fields » et « Choeung Ek Skull Stupa » ne
  partagent aucun mot mais sont à **44 m** — un nom contenant un descripteur (fields, street,
  museum, bridge…) à moins de 120 m décrit le même lieu.
- **Bruit OSM éliminé** : `tourism=attraction` seul n'est plus une preuve (des garages en
  portent). Retenus : `historic`, `waterfall`, `museum|viewpoint`, `natural`, `leisure`,
  `place_of_worship`, et `attraction` **avec** `wikidata`. **~300 points de bruit en moins.**
- **Image de secours** : l'image de tête de l'article Wikipédia (`pageimages`) quand Wikidata
  n'a pas de `P18`, avec la même exigence de licence.
- Résultat : **1 020 POI** (23 A / 71 B / 926 C), **0 bruit**, images A+B **71 %**, et le
  certificat passe à **6/6 conditions vertes**.
- Tests : 5 nouveaux sur la fusion (variantes, descriptifs, étiquettes OSM).

### P20 — Corpus khmer (2026-12-11)

- **Pas de Wikivoyage khmer** (`km.wikivoyage.org` → 404), mais `km.wikipedia.org` existe :
  les sitelinks khmers des 200 entités les plus notables deviennent des graines.
  **89 articles** ajoutés au corpus, 40 collectés.
- Ce que le khmer apporte, mesuré **par identifiant** : **13 entités** que le corpus fr/en
  n'avait pas — Spean Thma, Prasat Prei Monti, Ta Prohm Kel, Prasat Lolei, Phnom Bakheng.
- **Le piège des alias** : le premier calcul annonçait 35 nouveautés, parce qu'il comparait
  les noms affichés — « អង្គរវត្ត » est l'alias khmer d'Angkor Vat. Par identifiant : 13.
  Même erreur que le certificat circulaire de P19, même correction.
- Les `skos:altLabel` khmers entrent dans le gazetteer (39 entités du vivier en portent un).
- Le certificat nomme désormais la langue du corpus au lieu d'un « aucun corpus khmer » figé.

### P19 — Les lieux que les bases ignorent (2026-12-11)

- `depuisWikivoyageLieux()` : les listings `{{voir}}`/`{{faire}}` deviennent des candidats.
  Filtrage des commerces (restaurant, hôtel, boutique, agence), nettoyage des titres de section
  (« Le Bayon : »), coordonnées du wiki conservées, sinon **géocodage Nominatim tracé**.
  Résultat : **78 candidats**, 30 avec coordonnées du wiki, 48 géocodés.
- `tools/geocoder.mjs` : une requête par seconde, cache y compris pour les réponses vides,
  User-Agent identifiable. Testé contre un faux Nominatim local.
- **Publication portée à 1 321 POI** (22 A / 77 B / 1 222 C), 1 321 sur la carte, 3 546 tuiles,
  KMZ 720 Ko. `--all` publie désormais tout le vivier admis.
- **Le certificat ne se note plus sur ses propres entrées** : la référence est limitée aux
  entités des bases (Wikidata, OSM, UNESCO). Avant correctif : « 72/87 (83 %) » — circulaire.
  Après : « 24/24 (100 %) ».
- Correctif : un nom Wikidata de plus de 80 caractères faisait échouer le schéma ; il est
  tronqué, pas rejeté — perdre un lieu pour un titre trop long serait absurde.
- Tests : 9 nouveaux (filtrage des commerces, coordonnées wiki vs géocodage, politesse du
  géocodeur, cache des réponses vides, référence non circulaire).

### P18 — Saturation, publication intégrale, certificat (2026-12-11)

- **Saturation mesurée** : le crawl s'arrête quand les nouveaux candidats *notables* (≥ 5
  éditions Wikipédia) progressent de moins de 2 % sur 500 pages. La campagne s'est arrêtée
  d'elle-même à **600 pages** avec **0,0 %** de gain — le plafond de 6 000 n'a jamais été
  atteint. 809 URLs écartées par le plafond de domaine, 104 éditeurs distincts.
- **Campagne détachée** : `scripts/campagne-cli.mjs` + `spawn({detached:true})`. Un
  `systemctl restart` du poste de pilotage **ne tue plus** une collecte de deux heures
  (vérifié : le processus survit, le SSE reprend par lecture du fichier).
- **Filtre du modèle borné et parallèle** : 200 pages max, lots de 4. Mesuré : 8 requêtes en
  23 s au lieu de 8 × 3 s en série. Les rejets sont motivés et lisibles dans le journal.
- **Certificat de complétude** (`data/certificat.json`) : 4 conditions bloquantes (UNESCO,
  notables du vivier, saturation, fiches A+B géolocalisées) et 2 conditions de source
  (images ≥ 70 %, listings Wikivoyage ≥ 95 %). Une image manquante n'est pas un échec du
  projet, une coordonnée manquante si — le certificat les distingue.
- **Écran Complétude** dans l'app : lignes vertes/rouges, verdict, **angles morts nommés**
  (listings hors vivier, source unique, corpus sans khmer).
- **Publication intégrale** : `--all` publie tout le vivier admis → **780 POI** (19 A / 55 B /
  706 C), 780 sur la carte, 2 908 tuiles, KMZ 3 listes. Fiches minimales honnêtes pour le
  tier C : pas de photo inventée, pas de résumé inventé.
- **Budgets par POI** au lieu d'absolus : un plafond fixe ne survit pas au changement de
  volume (16 Ko pour 300 POI devenait faux à 780). L'encodeur AVIF réduit désormais la
  largeur quand la qualité ne suffit pas (mesuré : 84 Ko pour 55 Ko visés → 0 hors budget).
- Correctifs : identifiant UNESCO `1224` publié comme QID (schéma cassé) ; `titresWiki`
  plafonné à 50 identifiants (31 résumés pour 290 POI) ; calibrage toujours refait sur les
  scores définitifs (35 tier A au lieu de 19) ; `nomExploitable` refuse « Baray » alors que
  c'est le nom d'usage d'un réservoir à 19 éditions.
- Tests : 252 unitaires et contrat, 80 navigateur, 137 fonctionnalités au registre.

### P17 — Moteur de recherche et modèle local (2026-12-10)

- `deploy/searxng/settings.yml` + instance Docker : **SearXNG local** avec sortie JSON. Vérifié
  que les alternatives sans clé sont mortes (Marginalia 000, Mojeek 403, `searx.be` corps non-JSON).
- `tools/serp.mjs` : requêtes FR/EN, 1 s d'écart, cache disque, dédoublonnage canonique, budget,
  et **filtre** — les domaines de réservation ne contiennent jamais de listes de lieux.
  Mesure : 4 requêtes → 110 résultats → **73 URLs retenues**, dont routard, tourdumondiste,
  prochain-arret.
- `tools/ia.mjs` : Qwen3-4B local borné à trois tâches (pertinence, extraction hors-vivier,
  catégorie). **`validerExtraction()` rejette tout lieu dont l'extrait n'est pas retrouvable mot
  pour mot** — le modèle ne décide pas de ce qui entre dans la donnée.
- Piège coûteux trouvé : Qwen3 « réfléchit » avant de répondre ; avec `format: json`, la réponse
  partait dans `thinking` et `response` revenait vide — **25 s pour un `null`**. `think: false`
  ramène à 2–4 s.
- **Correctif « éditeurs ≠ domaines »** : `editeurDe()` ramène les éditions linguistiques de
  Wikivoyage à un seul éditeur. La campagne de 40 pages comptait 24 « sources » qui n'en étaient
  qu'une, gonflant le score d'un facteur 4.
- Deux exactitudes : `pages` ne double plus quand l'étage mentions repasse sur le corpus (63 → 30),
  et la jauge ne peut plus afficher 157 %.
- L'app expose l'état réel du moteur et du modèle dans `/api/health` ; les cases ne s'activent que
  si le service répond.
- Campagne réelle lancée depuis l'app avec recherche web : 63 pages, **26 éditeurs**, 262 entités.

### P16 — Poste de pilotage (2026-12-10)

- La console quitte `console/` pour **`app/console/`** : elle est publiée avec l'application, et
  la projection (`build/console.mjs` → **`app/js/projection.mjs`**) devient partageable.
- `tools/campagne.mjs` : la campagne devient un **job serveur** (vivier → collecte → mentions →
  score) qui écrit le même journal que la démonstration, donc les vues existantes fonctionnent
  sans modification.
- `scripts/app.mjs` + `deploy/poi-atlas.service` + `deploy/installer.sh` : service utilisateur
  systemd et raccourci Omarchy qui ouvre **l'application locale**, plus le site publié.
- Onglet **Campagne** en tête : formulaire (destination, pages, profondeur, pages/domaine, délai,
  sources) et estimation annoncée comme **ordre de grandeur**.
- Deux modes : local (pilotage) et publié (lecture seule, bandeau explicite). Le drapeau est
  **injecté par le serveur** dans la page — pas de sonde réseau, donc aucun 404 dans la console.
- Service worker **désactivé en pilotage** (il servait du HTML périmé et avalait les POST), et
  toujours testé sur le site publié.
- **Progression** : un run terminé est à 100 %, plus bloqué à 1 % par les étages de masse.
- Tests : 5 e2e sur le lancement depuis l'app (journal produit, SW, a11y), 6 fonctionnalités au
  registre.

### P14 — Preuve et licences (2026-12-10)

- `scripts/preuve.mjs` : recalcule depuis le journal et le pool — volumes, **rappel UNESCO**
  (2/3 en A, 3/3 en A+B), **couverture des 20 entités les plus notables** (20/20 présentes,
  15/20 en A+B), **courbe de saturation** (55 entités uniques sur 40 pages, +7,8 % sur le
  dernier tiers : la courbe ne s'aplatit pas, et le rapport le dit), complétude des fiches.
- `docs/evidence/P14-rapport.md` : le rapport archivé, avec sa **relecture de précision** —
  32/36 strict, 4 « limite » (barays, Roluos), 0 faux.
- `LICENSES.md` : Wikidata CC0, OSM ODbL, Wikipédia et Wikivoyage CC BY-SA 4.0, Natural Earth
  domaine public, MapLibre BSD-3, D3 ISC. Une image sans licence ou sans source est écartée.
- **La relecture a corrigé quatre défauts avant publication** : `Temple`, `Buddha` ×2 et `Baray`
  publiés comme destinations (filtre de noms génériques), `Baksei Chamkrong` classé « ville »
  à cause de `krong` dans « Chamkrong », les accents cassant les bornes de mot (`Tonlé Sap`
  restait « patrimoine »), et la règle « ville » morte qui ne reconnaissait pas « Sihanoukville ».
- `tools/categories.mjs` extrait du script pour être testable ; 4 tests unitaires.
- Master ramené de 40 à 36 POI après filtrage, données et baselines régénérées.

### P13 — Score calibré et production (2026-12-10)

- `tools/pageviews.mjs` : vues Wikimedia mensuelles par article (fr + en), mises en cache, et
  score composite auditable — mentions, domaines, forums, langues, sitelinks, **vues**.
- `scripts/produire.mjs` : journal → vues → score → **calibration** → `src/master.json` avec
  résumé Wikipédia (880 c. max, coupé sur une phrase) et image avec auteur, licence et page source.
- Campagne produite : **40 POI (7 A / 17 B / 16 C), 34 images, 32 résumés**, 40 lieux sur la
  carte, KMZ 3 listes.
- **Ce que les vues changent** : Tuol Sleng (6 mentions, 53 373 vues) passe devant Ta Prohm
  (6 mentions, 7 249 vues). Sans ce signal, le classement ne mesurerait que le référencement.
- Échelle du score ouverte jusqu'à 20 (c'était 10) : les seuils la rendent lisible, pas une
  normalisation arbitraire. Console ajustée.
- **Défaut trouvé par un test** : `scorePopularite` renvoyait `NaN` dès qu'un champ valait `NaN`.
  Les entrées non finies valent maintenant zéro.
- Les attendus des tests e2e se lisent désormais **dans les données publiées** : figer « 14 lieux »
  cassait à la première campagne réelle. Baselines visuelles régénérées après vérification.

### P12 — Vivier réel et gazetteer (2026-12-10)

- `tools/pool.mjs` : vivier construit sur des sources structurées — Wikidata (P31 + sous-classes,
  pays Cambodge, bbox), Overpass (ce que les contributeurs cartographient), UNESCO. Fusion
  prudente : même QID, puis même nom **et** moins de 500 m ; un candidat sans coordonnée ne
  fusionne pas. **1301 candidats, dont 61 reconnus par deux sources.**
- `tools/gazetteer.mjs` : index de n-grammes au lieu de 2 000 expressions régulières. Norme
  accents/casse, alias, khmer, nom le plus long gagnant, ambiguïtés signalées et non tranchées.
- `scripts/collecte.mjs` : campagne réelle bornée — vivier → collecte → mentions → score →
  `rapport.md` avec les faux négatifs.
- **Calibration mesurée** : `Angkor Vat` sortait 6ᵉ (3 mentions) parce que les pages écrivent
  « Angkor Wat ». Ajout des `skos:altLabel` Wikidata → **1ᵉʳ, 16 mentions, 13 domaines**.
  Le rapport porte l'avant/après.
- Campagne exécutée : 40 pages, 5 refus robots (liens `/w/index.php` que Wikimedia interdit —
  comportement correct), 73 entités citées, tiers A 5 / B 34 / C 1261.
- Tests : 19 unitaires (fusion, admission, gazetteer) et 2 de contrat sur le rapport archivé.
- Limites écrites, pas contournées : 40 pages et non 3 000 ; deux domaines de graines seulement ;
  listings Wikivoyage non parsés (ils vivent dans les pages de villes) ; corpus fr/en, pas khmer.

### P11 — Collecte réelle (2026-12-10)

- `tools/http.mjs` : seule couche réseau. User-Agent identifiable, **cache disque** par URL,
  3 tentatives avec `Retry-After`, délai minimum par hôte, **respect de robots.txt** (la règle
  la plus longue gagne), borne de 4 Mo, `statut: 0` pour une absence de réponse réseau.
- `tools/crawler.mjs` : URL canonique (fragment, `utm_*`, barre finale, casse), **empreinte de
  contenu** pour ne pas compter deux fois la même page, plafond par domaine, profondeur bornée,
  **frontière persistée** et reprise sans retéléchargement. L'identité d'une page est son URL
  finale : une redirection ne crée pas deux pages.
- Câblage : `lancerRun({ graines })` remplace l'étage `corpus` simulé par la collecte réelle.
- Tests : 10 unitaires (canonicalisation, extraction de liens, texte, empreinte) et **8
  d'intégration sur un site local piégé** — `robots.txt` avec exception `Allow`, 429 puis 200,
  redirection 301, `content-encoding: gzip`, `?utm_source` et barre finale, plafond de domaine,
  profondeur, port mort, reprise après budget épuisé, seconde passe à zéro requête réseau.
- Le site de test n'est jamais joint par le réseau externe : tout passe par un serveur local.

### P10 — Revue et pré-vol (2026-12-10)

- **Revue** : trois files (doublons, hors-pool, manquants), comparaison côte à côte avec
  similarité, seuil et écart en mètres, arbitrage au clavier `F` / `K` / `S` / `R` / `U`.
  File **FIFO** : le cas le plus ancien passe en premier, sinon on arbitre deux fois le même.
- **`decisions.jsonl`** append-only par run, validé, **idempotent** : réémettre la même décision
  n'écrit rien, et `annuler` remet le cas dans la file sans effacer l'historique.
- **Enrichissement** : une pastille par champ (coordonnées, image, résumé, horaires) et les
  pourcentages — un taux global cache quel champ manque.
- **Score** : histogramme en D3 coloré par tier, curseurs de seuil A/B qui recalculent la
  répartition en direct, sans perdre un point (A ne peut pas passer sous B).
- **Build** : pré-vol avec `✓` / `⚠` / `✗`, verdict explicite « build impossible » seulement
  s'il reste un bloquant.
- Tests : 10 unitaires sur l'arbitrage et la répartition, 7 de contrat sur `decisions.jsonl`,
  11 e2e (clavier, persistance, rechargement, seuils, a11y des quatre vues).
- Correctifs : la file n'était pas FIFO (horodatages identiques, tri instable) — la projection
  empile maintenant dans l'ordre d'émission ; et `ouvrir()` écrasait `vue` dans l'URL, donc un
  rechargement ramenait toujours sur la vue d'ensemble.

### P9 — Vues avancées de la console (2026-12-10)

- Console en **quatre onglets** : Vue d'ensemble, Vivier, Collecte, Mentions. `tablist` complet
  (flèches, Home/End, boucle, un seul onglet dans l'ordre de tabulation), vue conservée dans l'URL.
- **Vivier** : table des candidats (nom, source, statut, raison d'exclusion, coordonnées), filtres
  par statut et par source, histogramme des raisons d'exclusion. Borné à 2 000 lignes affichées
  sans fausser les compteurs.
- **Collecte** : barres par domaine distinguant succès, erreurs et **plafonds** — un plafond
  volontaire n'est pas un bug —, file d'attente déduite de l'étage, résumé.
- **Mentions** : extraits surlignés construits par découpage de texte, **jamais** par `innerHTML`,
  avec ambiguïtés visibles et filtre « pages sans entité ».
- Schéma d'événements étendu : `pool.item`, `crawl.item`, `mentions.item` (validés comme les autres).
- Tests : 11 unitaires sur la projection des nouvelles vues, 9 e2e (onglets clavier, filtres,
  surlignage, a11y des trois vues).
- Deux corrections : `--alerte` (#b7791f) ne passait pas le contraste sur blanc (3,6:1) — ajout
  d'une variable `--alerte-texte` à 5,9:1 ; la zone des mentions était défilante sans être
  atteignable au clavier.

### P8 — Console d'acquisition (2026-12-10)

- `tools/events.mjs` : journal **append-only** (`runs/<id>/events.jsonl`), chaque événement validé
  contre `schemas/events.schema.json` avant écriture. Un événement invalide **arrête** le run.
- `build/console.mjs` : projection **pure** du journal — état, séries, EWMA, médiane, reste estimé,
  générateur déterministe. Le direct et le rejeu donnent donc exactement le même affichage.
- `tools/runner.mjs` : orchestrateur à dix étages, **simulé de façon déterministe** en P8 (graine
  fixe, latence fixe possible) pour mettre au point la console sans attendre trois heures.
- `tools/server.mjs` : `/api/runs`, `/api/events`, `/api/state`, `/events` (SSE avec reprise par
  `Last-Event-ID`), `POST /run`. Le run ne bloque pas la réponse : l'identifiant revient tout de
  suite, sinon la console ne peut pas s'y abonner.
- `console/` : barre (état, progression, **figer**, vitesse), dix étapes, compteurs, débit,
  **courbe de saturation**, santé, flux, journal filtrable. D3 vendorisé (274 Ko, licence jointe).
- Tests : 15 unitaires (projection, EWMA, déterminisme), 7 de contrat (journal, refus, rejeu),
  8 e2e (direct, gel, journal, graphes, a11y, rejeu).
- Trois bugs corrigés : `dossierRuns` ignoré par `POST /run` (les runs partaient ailleurs),
  `lireJournal` référençait une variable hors de sa portée, et le `role="log"` sur un `<ol>`
  cassait la liste pour axe (`listitem` sérieux).

### P7 — Export Organic Maps (2026-12-10)

- `build/kmz.mjs` : un `<Style>` par couleur de tier, référencé par `<styleUrl>` sur chaque
  marqueur, et `<mwm:name><mwm:lang code="default">` pour que la liste porte son nom à l'import.
- Spécification **lue dans le code source d'Organic Maps** (`libs/kml/serdes.cpp`), pas devinée :
  `<color>` en AABBGGRR, icône `https://omaps.app/placemarks/placemark-<couleur>.png`. Table
  épinglée par un test.
- Couleurs : A `placemark-red` `FF231BE5`, B `placemark-orange` `FF0096FF`,
  C `placemark-bluegray` `FF807359`.
- Tests : 5 de contrat sur **l'artefact livré** (dézippé, pas la fonction), 10 unitaires sur le
  générateur (échappement XML, CDATA incassable, description).
- ADR-0004 passe de « provisoire » à « confirmé par le code source », avec la section explicite
  « ce qui n'a pas été vérifié » : l'import réel sur appareil reste à faire, et la capture qui
  l'attestera aussi.

### P6 — PWA et hors ligne (2026-12-10)

- `sw.js` à la **racine** du site (portée `/`), précache de tout le contenu depuis
  `sw-manifest.json`, cache nommé par l'empreinte du manifeste — un déploiement invalide le cache
  même si la date ne bouge pas.
- `app/hors-ligne.html` + `hors-ligne-page.mjs` : état du précache, poids, stockage, et les paquets
  de tuiles avec compte, plage de zoom, poids estimé, progression, arrêt possible, purge.
- Téléchargement à 4 requêtes parallèles, style + sprites + glyphes cachés avec les tuiles : sans
  eux la carte hors ligne s'afficherait sans un seul libellé.
- `manifest.webmanifest` et icônes déjà en place depuis la mise en ligne ; le service worker les
  rend installables.
- Tests : 6 e2e (précache, mode avion sur catalogue et carte, téléchargement mesuré à ≤ 4 requêtes
  simultanées, purge), 9 unitaires sur les helpers (gabarits, plafonds, formatage, ETA honnête).
- Deux bugs corrigés : `caches.open()` recréait un cache vide après purge, et deux routes
  Playwright empilées donnaient la priorité à la mauvaise.
- **Bug de déploiement trouvé en production** : le workflow copiait `app/`, `data/`, `kml/`,
  `index.html` et le manifeste, mais pas `sw.js` — le service worker était en 404 sur le site
  publié alors que tous les tests locaux passaient (le serveur de test sert la racine du dépôt).
  L'assemblage vit maintenant dans `scripts/assemble.mjs`, appelé par le workflow **et** par un
  test de contrat qui vérifie la présence des fichiers critiques, la résolution de toutes les
  ressources référencées par les pages, et que le manifeste ne cite que des fichiers existants.
- **Baselines catalogue régénérées** : le pied de page gagne le lien « Gérer le hors ligne ».
  Le service worker est désormais bloqué par défaut dans les tests e2e — sinon il répond depuis
  son cache et les routes Playwright ne voient plus rien, ce qui rendait les tests d'états faux.

### P5 — Fiche (2026-12-10)

- `app/js/fiche.mjs` : modèle pur, testable sans DOM. Les blocs suivent l'ordre de la décision
  (accroche, résumé, pourquoi, pratique, verbatims, contexte, liens, détails repliés).
- Rendu dans le panneau : photo AVIF en `srcset` 320/800/1600, crédit cliquable vers Commons,
  badge de tier, résumé Wikipédia **verbatim** avec sa licence, verbatims sourcés.
- Un champ absent est **omis** : ni `null`, ni « — », ni bloc vide. Une image manquante devient
  un aplat typographique, jamais une image cassée.
- Aperçu immédiat depuis les données de carte, complété dès l'arrivée du `poi-full`.
- Accessibilité : le focus passe sur le titre à l'ouverture, retour « Liste » explicite,
  détails techniques repliés, zéro violation axe sérieuse.
- 13 tests unitaires, 8 e2e, 2 baselines visuelles.
- **Baselines P4 régénérées** : le message de repli est raccourci à « Fond schématique »
  (la raison technique passe en `title`), et sur mobile il descend sous les filtres au lieu de
  chevaucher le champ de recherche. Écart mesuré : 0,61 % desktop, 6,36 % mobile — dû
  exclusivement à ce déplacement, vérifié sur la capture avant validation.

### P4 — Carte plein écran (2026-12-10)

- `app/carte.html`, `app/css/carte.css`, `app/js/carte.js`, `app/js/filtres.mjs` : MapLibre GL JS
  vendorisé, clustering natif, points colorés par tier, panneau latéral au-dessus de 1024 px et
  *bottom sheet* en dessous.
- Filtres par tier, catégorie et recherche texte, **persistés dans le hash** (`#t=ab&c=eau&q=angkor`),
  lisibles et modifiables à la main ; la recherche ignore les accents.
- `tools/basemap.mjs` : fond schématique Natural Earth 1:50m (domaine public), réduit au pourtour
  du Cambodge, arrondi à 3 décimales → **33 Ko**, précaché avec l'application.
- Bascule déterministe : le style distant est vérifié avant d'être utilisé ; injoignable, la carte
  passe au fond schématique et le dit.
- `maxBounds` élargi à 1° pour pouvoir reculer et lire la silhouette du pays.
- Tests : 12 e2e, 12 unitaires sur les filtres, 2 baselines visuelles en fond schématique.
- Corrections venues de l'audit : contraste des puces non cochées (opacité 0,45 → couleur lisible),
  et nom accessible des lignes de liste (le tier était masqué, il est maintenant lu « tier C »).

### P3 — Catalogue (2026-12-10)

- `app/index.html`, `app/css/app.css`, `app/js/menu.js` : catalogue de tuiles, grille 1/2/3
  colonnes (et une seule colonne quand il n'y a qu'une destination), tokens du design system,
  thème sombre automatique.
- Les cinq états câblés : chargement (squelettes au format final), prêt, vide, erreur avec
  bouton de reprise, hors ligne (badge daté). Aucun spinner plein écran.
- QR code vendorisé (`qrcode-generator`, MIT) dans une `<dialog>` native, avec l'URL en clair.
- Bandeau d'installation via `beforeinstallprompt`, masqué si l'app est déjà installée.
- `scripts/serve.mjs` : serveur statique de développement et de test (MIME AVIF, pas de cache).
- Tests : 14 e2e (états, QR, réseau, clavier, cibles 44 px), axe sans violation sérieuse,
  budgets LCP/transfert sur profil bridé, 2 baselines visuelles.
- Corrections imposées par l'audit : contraste de l'accent (#1f6feb → #1a5fcc), et nom accessible
  des tuiles (les tiers sont désormais lus « 9 immanquables » au lieu d'être masqués).
- Le gate sérialise les tests navigateur : deux Chromium en parallèle le rendaient instable.

### P2 — Build et artefacts (2026-12-10)

- `build/` : quatre modules purs — `tiles` (énumération Web Mercator, buffers de 2 km,
  découpage sous plafond), `zip` (archive « store » déterministe avec CRC32), `poi`
  (transformations master → lite/full), `kmz` (KML par collection, CDATA sûr, description
  ordonnée pour la décision), plus `json` (sérialisation à clés triées) et `manifeste`.
- `tools/` : `commons` (téléchargement avec cache disque et User-Agent), `media` (AVIF
  320/800/1600, qualité descendue par paliers jusqu'à tenir le budget), `build` (orchestration).
- Sorties : `data/<slug>/{poi-lite,poi-full,meta,offline-tiles}.json`, `data/destinations.json`,
  `data/<slug>/img/*.avif`, `kml/<slug>.kmz`, `sw-manifest.json`.
- `scripts/check-generated.mjs` : reconstruit dans un dossier temporaire et compare octet pour octet.
- Tests : déterminisme (deux builds identiques, date DOS fixe), budgets de poids, contrats des
  sorties, aucune coordonnée manquante sur la carte, aucun `null`, couverture du manifeste SW.

### P1 — Contrats et fixtures (2026-12-10)

- Les 7 schémas JSON : `master`, `poi-lite`, `poi-full`, `destinations`, `offline-tiles`,
  `events`, `decisions`, plus le schéma du registre.
- `scripts/validate.mjs` : Ajv + règles sémantiques (bbox, précision des coordonnées, unicité
  des identifiants, `resume` → `resume_src`, attribution média complète).
- `fixtures/master-15.json` : 15 POI du Cambodge, données réelles (Wikidata + Wikipédia + Commons),
  avec 5 trous volontaires et 2 entrées synthétiques (doublon, hors-pool).
- `fixtures/build-fixtures.mjs` : générateur reproductible, exécuté à la main.
- Tests de mutation : 12 mutations doivent être rejetées, chacune par sa règle.

### P0 — Documents et structure (2026-12-10)

- 14 documents fondateurs : architecture, contrat de données, design, pipeline, hors ligne, tests,
  registre de features, 7 ADR, contribution, règles agents.
- Registre `tests/registry.yaml` et son gate `check:registry`.
- Gates `check:docs` (existence, liens, secrets, ADR datés) et `gate` global.
- Structure de dépôt et conventions de nommage.

[v1.0.0]: à venir

