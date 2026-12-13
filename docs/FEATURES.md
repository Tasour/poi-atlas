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

## P2 — 9/9 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ✓ | **FEAT-030** Deux builds consecutifs produisent des octets identiques | Sans determinisme, aucune comparaison de diff ne veut dire quelque chose | `deux builds consecutifs donnent des octets identiques`<br>`le build ne depend pas de l heure du jour` | — |
| ✓ | **FEAT-031** Les budgets de poids du lite, du full et des images sont respectes | Un fichier qui grossit lentement finit par bloquer le premier affichage | `poi-lite tient dans son budget`<br>`poi-full tient dans son budget`<br>`chaque image respecte le budget de sa taille`<br>`le dossier image reste sous 20 Mo`<br>`le KMZ reste dans son budget, par POI` | — |
| ✓ | **FEAT-032** data committe correspond exactement a un build frais | Sans ce gate, editer le genere a la main passe inapercu | `data/ committe correspond au build` | — |
| ✓ | **FEAT-033** L enumeration des tuiles tient le budget du fournisseur | Depasser 3000 tuiles par telechargement sort des regles OpenFreeMap | `une destination de 300 POI tient en quelques paquets`<br>`le zoom 14 sur 300 POI depasserait le plafond`<br>`aucune tuile n est presente dans deux paquets`<br>`l enumeration est deterministe`<br>`chaque pack de tuiles reste sous le plafond du fournisseur` | — |
| ✓ | **FEAT-034** Le ZIP interne du KMZ est lisible et deterministe | Un KMZ corrompu ne s ouvre pas dans Organic Maps, sans message clair | `une archive a un seul fichier se relit`<br>`l archive est deterministe a epoch fixe`<br>`crc32 est stable et connu` | — |
| ✓ | **FEAT-035** L encodage AVIF tient les budgets et reste deterministe | Une image agrandie est floue et lourde a la fois | `l encodage tient les budgets`<br>`l encodage est deterministe`<br>`une image plus petite que la cible n est pas agrandie` | — |
| ✓ | **FEAT-036** Les sorties generees respectent leurs contrats et ne contiennent aucun null | Une fiche avec un trou est pire qu une fiche absente | `poi-lite respecte son contrat`<br>`poi-full respecte son contrat`<br>`aucun null ni undefined dans les sorties`<br>`aucun poi de la carte n est sans coordonnee` | — |
| ✓ | **FEAT-037** Le KMZ porte une liste par tier avec une description de decision | Un exporter qui casse sur une apostrophe est un export inutilisable | `le kmz produit une liste par tier non vide`<br>`la description porte les elements de decision`<br>`le xml echappe les caracteres dangereux`<br>`le cdata ne peut pas etre ferme par le contenu` | — |
| ✓ | **FEAT-038** Toute image publiee porte son attribution et figure au manifeste | Une image sans licence est une image interdite de publication | `toute image publiee porte son attribution`<br>`le manifeste du service worker couvre toutes les donnees` | — |

## P3 — 8/8 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ✓ | **FEAT-040** Le catalogue implemente les cinq etats de chargement | Un ecran vide sans message est un bug qu on prend pour une lenteur | `le catalogue affiche la destination en etat pret`<br>`l etat de chargement montre des squelettes, pas un spinner`<br>`l etat d erreur propose une reprise`<br>`l etat vide est explicite`<br>`hors ligne sans cache, le message le dit` | ✓ |
| ✓ | **FEAT-041** Les squelettes ont le format final et disparaissent au rendu | Un squelette qui reste est un faux chargement qui ne finit jamais | `les squelettes disparaissent apres le rendu` | — |
| ✓ | **FEAT-042** Le badge hors ligne suit l etat reel du reseau | Le hors ligne est un mode, pas une erreur : il doit se voir | `le badge hors ligne apparait et disparait selon le reseau` | — |
| ✓ | **FEAT-043** Les tiers sont lisibles en chiffres et en texte, jamais par la couleur seule | Une info portee par la couleur disparait pour un daltonien | `la tuile porte les trois tiers en chiffres, pas seulement en couleur` | — |
| ✓ | **FEAT-045** Le catalogue ne fait aucune requete hors du serveur local | Un CDN qui s invite est une dependance qu on n a pas choisie | `aucune requete hors du serveur local`<br>`aucune erreur console` | — |
| ✓ | **FEAT-046** Zero violation d accessibilite serieuse et cibles tactiles de 44 px | Le contraste et le nom accessible se degradent a chaque retouche visuelle | `aucune violation d accessibilite serieuse`<br>`les cibles tactiles font au moins 44 px` | — |
| ✓ | **FEAT-047** Le catalogue tient ses budgets sur profil mobile bride | Sans mesure, un budget n est qu une intention | `la fiche respecte les budgets de chargement sur profil bride` | — |
| ✓ | **FEAT-048** Deux references visuelles verrouillent le catalogue | Une regression visuelle silencieuse ne se voit qu en production | `la vue catalogue-390x844 correspond a sa reference`<br>`la vue catalogue-1366x768 correspond a sa reference` | ✓ |

## P4 — 8/8 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ✓ | **FEAT-050** Les filtres sont persistes dans le hash d URL et restaures au rechargement | Un lien partage qui perd ses filtres est un lien casse | `le filtre de tier reduit la source et met a jour le hash`<br>`le hash est restaure au rechargement`<br>`le hash fait un aller-retour sans perte`<br>`le hash ecrit ne garde que ce qui s ecarte du defaut` | ✓ |
| ✓ | **FEAT-051** Les marqueurs sont rendus sans dependre des tuiles | Une carte qui attend ses tuiles pour montrer ses lieux est une carte vide | `les marqueurs sont rendus sans aucune tuile`<br>`la carte affiche tous les lieux par defaut : A, B et C` | — |
| ✓ | **FEAT-052** Le style distant injoignable bascule sur le fond schematique embarque | Un fournisseur qui tombe ne doit pas emporter la carte avec lui | `le style distant injoignable bascule sur le fond schematique` | — |
| ✓ | **FEAT-053** La carte reste bornee a la destination | Sans bornes, un glissement malheureux montre l ocean et on ne retrouve plus rien | `la carte ne peut pas se perdre hors de la destination` | — |
| ✓ | **FEAT-054** Les filtres se combinent et la recherche ignore les accents | Personne ne tape les accents dans un champ de recherche | `filtrer applique les trois criteres ensemble`<br>`normaliser ignore accents casse et espaces`<br>`la recherche ignore les accents`<br>`le filtre de categorie se combine au tier` | — |
| ✓ | **FEAT-055** Cliquer une ligne recentre la carte et ouvre la fiche du lieu | Une liste qui ne montre pas ou se trouve le lieu ne sert a rien | `cliquer une ligne ouvre la fiche et recentre la carte` | — |
| ✓ | **FEAT-056** La carte ne produit aucune violation d accessibilite serieuse | Les controles MapLibre font 29 px par defaut : sous la cible tactile | `aucune violation d accessibilite serieuse sur la carte`<br>`les commandes de la carte font au moins 44 px`<br>`aucune erreur console sur la carte` | — |
| ✓ | **FEAT-057** Deux references visuelles verrouillent la carte en fond schematique | Une carte qui se degrade ne se voit qu a l usage | `la carte mobile correspond a sa reference`<br>`la carte desktop correspond a sa reference` | ✓ |

## P5 — 9/9 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ✓ | **FEAT-090** La fiche ordonne ses blocs selon la decision, pas selon la donnee | Une fiche ordonnee par la disponibilite des donnees ne sert a rien | `une fiche complete ordonne les blocs pour la decision`<br>`le pratique ne garde que les champs renseignes, dans l ordre declare`<br>`le contexte porte la province, la ville proche, la foule et l unesco` | ✓ |
| ✓ | **FEAT-091** Un champ absent est omis, jamais affiche comme un trou | Un tiret a la place d'une duree inconnue est un mensonge poli | `aucun bloc ne contient de valeur vide`<br>`un champ pratique vide ou blanc ne produit rien`<br>`aucun champ absent n est rendu comme un trou` | — |
| ✓ | **FEAT-092** Toute image porte son auteur, sa licence et le lien vers sa source | Une photo sans attribution n'a pas le droit d'etre publiee | `la fiche montre photo, credit, titre, tier et resume source`<br>`le srcset suit les tailles disponibles` | — |
| ✓ | **FEAT-093** Une fiche sans image montre un aplat typographique, pas une image cassee | Une icone d'image cassee dit au lecteur que le site est casse | `une fiche sans image montre un aplat typographique`<br>`une fiche sans image n a pas de bloc media, mais garde son nom` | — |
| ✓ | **FEAT-094** La fiche s'ouvre en apercu puis se complete quand les donnees arrivent | Une fiche qui attend toutes ses donnees avant de s'afficher parait en panne | `une fiche sans resume est en apercu et le dit`<br>`une fiche sans resume est en mode apercu, sans bloc resume` | — |
| ✓ | **FEAT-095** Le resume vient de Wikipedia, en verbatim, avec sa licence | Un resume reformule n'est plus attribuable, donc plus publiable | `un verbatim sans source est ecarte`<br>`trois verbatims au maximum` | — |
| ✓ | **FEAT-096** Les details techniques sont replies et le focus va au titre | Une ouverture de panneau qui laisse le focus derriere est injoignable au clavier | `les details techniques restent replies`<br>`le focus passe sur le titre a l ouverture`<br>`le bouton Liste ramene a la liste` | — |
| ✓ | **FEAT-097** La fiche ne produit aucune violation d accessibilite serieuse | Le contraste et les noms accessibles se degradent a chaque retouche | `aucune violation d accessibilite serieuse sur la fiche` | — |
| ✓ | **FEAT-098** Deux references visuelles verrouillent la fiche | Une fiche qui se degrade ne se voit qu'a l'usage | `la fiche mobile correspond a sa reference`<br>`la fiche desktop correspond a sa reference` | ✓ |

## P6 — 9/9 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ✓ | **FEAT-060** En mode avion, le catalogue et la carte fonctionnent depuis le cache | Le hors ligne est la raison d etre de la PWA | `en mode avion, le catalogue se recharge depuis le cache`<br>`en mode avion, la carte s ouvre avec le fond schematique et ses lieux` | ✓ |
| ✓ | **FEAT-061** Le service worker precache tout le contenu, cache nomme par empreinte | Un cache non versionne sert du contenu perime apres un deploiement | `le service worker s installe et precache tout le contenu`<br>`le manifeste du service worker couvre toutes les donnees` | — |
| ✓ | **FEAT-062** Un pack de tuiles se telecharge a 4 requetes paralleles au plus | Depasser 4 requetes sort des regles du fournisseur gratuit | `un pack se telecharge a 4 requetes paralleles et remplit le cache` | — |
| ✓ | **FEAT-063** Purger supprime reellement le cache du pack | Un cache qui se recree vide a chaque affichage ne se purge jamais | `purger vide le cache du pack` | — |
| ✓ | **FEAT-064** Les plafonds du fournisseur sont verifies avant de proposer un pack | Un paquet hors plafond sera refuse par le fournisseur, apres 30 Mo deja telecharges | `les plafonds du fournisseur sont verifies`<br>`un paquet mal forme est refuse` | — |
| ✓ | **FEAT-065** Le temps restant est annonce seulement quand le debit est connu | Un ETA invente est pire que pas d ETA | `le reste est calcule et reste honnete quand le debit est inconnu`<br>`les tailles sont formatees en francais`<br>`les durees sont lisibles` | — |
| ✓ | **FEAT-066** La page hors ligne ne presente aucune violation serieuse | Les pages de reglage sont souvent oubliees par les audits d accessibilite | `la page hors ligne ne presente aucune violation serieuse` | — |
| ✓ | **FEAT-067** Le site assemble contient tous les fichiers critiques | Un fichier oublie dans l assemblage est un 404 en production, invisible en local | `le site assemble contient tous les fichiers critiques`<br>`le service worker est declare une seule fois, a la racine` | — |
| ✓ | **FEAT-068** Toute ressource referencee par une page existe dans le site publie | Les chemins relatifs se cassent au premier demenagement de fichier | `toute ressource referencee par une page existe dans le site`<br>`le manifeste du service worker ne cite que des fichiers presents` | — |

## P7 — 5/5 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ✓ | **FEAT-070** Le KMZ livre contient une liste par tier, nommee et bien formee | Un export qui sort tout en rouge n a pas ete livre | `le kmz livre contient une liste par tier`<br>`chaque liste porte son nom au format lu par organic maps` | ✓ |
| ✓ | **FEAT-071** Les couleurs Organic Maps sont declarees et referencees, une par tier | Aucun marqueur ne doit rester sans style : sinon retour au rouge par defaut | `les couleurs sont declarees et referencees, une par tier`<br>`un style declare la couleur, l icone officielle et le bon ordre de canaux`<br>`chaque marqueur reference le style de son tier` | — |
| ✓ | **FEAT-072** La table des couleurs est epinglee aux valeurs du code source d OM | Une couleur inventee ne sera pas relue au meme endroit qu une couleur officielle | `les couleurs viennent de la table d Organic Maps` | — |
| ✓ | **FEAT-073** Chaque marqueur exporte porte une description exploitable hors ligne | Un pin sans description oblige a revenir en ligne pour decider | `chaque marqueur a une description exploitable`<br>`la description porte les elements de decision` | — |
| ✓ | **FEAT-074** Le KMZ reste leger et son XML est sur contre les contenus hostiles | Une apostrophe ou un ]]> dans un resume casse le fichier entier | `le kmz reste leger, proportionnellement au nombre de lieux`<br>`le xml echappe les caracteres dangereux`<br>`le cdata ne peut pas etre ferme par le contenu` | — |

## P8 — 11/11 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ✓ | **FEAT-100** Le journal est append-only et refuse tout evenement invalide | Un journal permissif produit un tableau de bord sur lequel on ne peut pas compter | `le journal accepte un evenement conforme et l ecrit`<br>`un evenement invalide est refuse et n est pas ecrit`<br>`relire reprend apres une sequence donnee` | ✓ |
| ✓ | **FEAT-101** La projection du journal est pure, deterministe et sans effet de bord | Une projection impure rend le rejeu et le direct divergents | `la projection est deterministe : deux passes donnent le meme objet`<br>`appliquer est sans effet de bord sur l evenement`<br>`un evenement inconnu ne casse pas la projection` | — |
| ✓ | **FEAT-102** Un run rejoue a la meme graine redonne les memes evenements | Sans determinisme, aucun test de la console ne peut etre fiable | `un run rejoue a la meme graine redonne les memes evenements`<br>`le generateur pseudo-aleatoire est reproductible` | — |
| ✓ | **FEAT-103** Les compteurs, la sante et le flux sont exacts | Un compteur faux discrédite tout l affichage | `les compteurs globaux sont exacts`<br>`la sante separe les familles de codes et compte les reprises`<br>`le flux garde les douze derniers elements`<br>`les tiers sont lus depuis les metriques` | — |
| ✓ | **FEAT-104** Le debit et le reste sont calcules, jamais inventes | Un ETA invente est pire que pas d ETA | `le debit et le reste sont calcules, jamais inventes`<br>`reste vaut null sans debit connu et zero quand il ne reste rien`<br>`ewma lisse et mediane resiste aux extremes` | — |
| ✓ | **FEAT-105** La console affiche les dix etapes et suit la progression en direct | Sans suivi en direct, on relance a l aveugle pendant trois heures | `la console affiche les dix etapes et leurs compteurs`<br>`le suivi en direct fait avancer la progression` | ✓ |
| ✓ | **FEAT-106** Figer suspend le rendu sans couper la collecte | Une console qui bouge pendant la lecture est illisible | `figer suspend le rendu sans couper la collecte` | — |
| ✓ | **FEAT-107** Le journal de la console est horodate et filtrable par niveau | Un journal non filtrable noie l erreur qu on cherche | `le journal affiche des lignes horodatées filtrées par niveau`<br>`le journal est ordonne du plus recent au plus ancien et borne` | — |
| ✓ | **FEAT-108** Les graphes de debit, saturation et tiers sont dessines en D3 | Une courbe de saturation plate est la seule preuve qu on ne rate rien | `les graphes sont dessines` | — |
| ✓ | **FEAT-109** La ligne de statut est annoncee sans inonder un lecteur d ecran | Dix annonces par seconde rendent la page inutilisable au lecteur d ecran | `la ligne de statut aria-live est throttlee a une seconde`<br>`la console ne presente aucune violation d accessibilite serieuse` | — |
| ✓ | **FEAT-110** Un run termine se rejoue a vitesse choisie sans perdre son etat final | Sans rejeu, on ne peut pas mettre au point la console sans relancer une collecte | `un run termine se rejoue sans perdre l etat final` | — |

## P9 — 9/9 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ✓ | **FEAT-120** La console a quatre vues en onglets accessibles au clavier | Un onglet sans navigation clavier n existe pas vraiment | `les onglets existent, dans l ordre attendu, et un seul panneau est visible`<br>`le clavier navigue entre les onglets`<br>`la vue choisie est conservee dans l URL` | ✓ |
| ✓ | **FEAT-121** Le vivier liste les candidats avec source, statut et raison d exclusion | Un candidat exclu sans raison visible est un candidat perdu en silence | `le vivier liste les candidats avec source, statut et raison`<br>`les candidats admis et exclus sont comptes separement`<br>`un candidat exclu sans raison ne casse rien` | — |
| ✓ | **FEAT-122** Le filtre du vivier reduit la liste et affiche ce qu il fait | Un filtre muet laisse croire que la collecte n a rien trouve | `le filtre du vivier reduit la liste et le dit` | — |
| ✓ | **FEAT-123** Le vivier est borne sans fausser les compteurs | Borner l affichage sans borner le compteur inverse les deux nombres | `le vivier est borne a 2000 candidats`<br>`un etat vide expose des collections utilisables par l interface` | — |
| ✓ | **FEAT-124** La collecte agrege par domaine et distingue succes, erreur et plafond | Confondre un plafond volontaire avec une erreur fait chercher un bug inexistant | `la collecte agrege par domaine et distingue cap et erreur`<br>`les domaines sont tries par volume decroissant`<br>`la collecte montre les domaines, les plafonds et la file` | ✓ |
| ✓ | **FEAT-125** La file d attente est deduite de l etage de collecte | Une file affichee a zero alors qu il reste du travail endort la surveillance | `la file d attente vient de l etage corpus` | — |
| ✓ | **FEAT-126** Les mentions surlignent les entites sans innerHTML | Du texte venu d une page tierce ne doit jamais etre injecte en HTML | `les mentions surlignent les entites et signalent les ambiguites`<br>`les mentions gardent le texte necessaire au surlignage`<br>`les mentions comptent pages, spans et ambiguites` | ✓ |
| ✓ | **FEAT-127** Le filtre des mentions isole les ambiguites et les pages sans entite | Sans filtre, la sur-detection du gazetteer passe inapercue | `le filtre des mentions se limite aux pages sans entite`<br>`les mentions sont bornees a 500 pages` | — |
| ✓ | **FEAT-128** Les trois vues avancees passent l audit d accessibilite | Les tableaux et les zones defilantes sont les premiers oublies | `les trois vues ne presentent aucune violation d accessibilite serieuse` | — |

## P10 — 10/10 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ✓ | **FEAT-080** Les decisions de la revue sont idempotentes au rejeu | Une decision non idempotente corrompt tout le build suivant | `rejouer le meme journal donne le meme resultat`<br>`le rejeu des decisions est idempotent, meme fichier lu deux fois`<br>`la meme decision deux fois n ecrit rien la seconde fois` | ✓ |
| ✓ | **FEAT-130** La revue compare deux candidats avec similarite, seuil et ecart | Arbitrer sans voir la mesure revient a tirer a pile ou face | `la revue montre un cas a comparer, avec ses mesures`<br>`les trois files sont proposees avec leur compte` | — |
| ✓ | **FEAT-131** La file se vide par le cas le plus ancien | Une file qui change d ordre fait arbitrer deux fois le meme cas | `la file est FIFO : le cas le plus ancien passe en premier` | — |
| ✓ | **FEAT-132** Le clavier arbitre (F, K, S, R, U) et rien d autre | Un raccourci global qui ecrit dans un champ de saisie est un piege | `la touche F enregistre une fusion et avance la file`<br>`U annule la derniere decision et remet le cas dans la file`<br>`les raccourcis sont inactifs hors de la vue revue` | — |
| ✓ | **FEAT-133** Une decision survit au rechargement et un annuler remet le cas dans la file | Se tromper doit etre rattrapable : sinon personne n ose arbitrer | `la decision survit a un rechargement de la page`<br>`annuler retire le cas sans effacer les autres`<br>`annuler apres coup remet le cas dans la file` | — |
| ✓ | **FEAT-134** Une action inconnue ou une ligne mal formee est ignoree, jamais devinee | Deviner une action transforme une erreur de saisie en decision | `une action inconnue est ignoree, jamais devinee`<br>`une ligne mal formee ne casse pas le rejeu`<br>`une action inconnue ou un cas vide est refuse` | — |
| ✓ | **FEAT-135** Les seuils du score recalculent la repartition sans perdre un point | Une repartition qui perd des points cache des lieux hors carte | `les seuils du score recalculent la repartition en direct`<br>`la repartition suit les seuils, A au-dessus de B`<br>`les seuils egaux ne perdent aucun point`<br>`l histogramme couvre toutes les valeurs et se termine sur la plus haute` | ✓ |
| ✓ | **FEAT-136** L enrichissement montre la completude champ par champ | Un taux global cache quel champ manque | `l enrichissement affiche une pastille par champ et les pourcentages` | ✓ |
| ✓ | **FEAT-137** Le pre-vol du build distingue bloquant et avertissement | Un avertissement presente comme bloquant fait corriger ce qui n empeche rien | `le pre-vol du build distingue bloquant et avertissement` | ✓ |
| ✓ | **FEAT-138** Les quatre vues de la revue passent l audit d accessibilite | Les curseurs et les listes de controles sont rarement audites | `les quatre nouvelles vues passent l audit d accessibilite` | — |

## P11 — 11/11 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ✓ | **FEAT-140** Une seule couche reseau, avec User-Agent, cache disque et reprises | Un fetch ailleurs dans le code contourne toutes les regles de politesse | `le crawl respecte robots, dedoublonne et gere les pieges`<br>`une seconde passe ne retelecharge rien : le cache fait foi` | ✓ |
| ✓ | **FEAT-141** robots.txt est respecte, la regle la plus longue gagnant | Ignorer robots.txt fait bannir le projet, et c est merite | `robots.txt interdit un prefixe et autorise une exception plus longue` | — |
| ✓ | **FEAT-142** Une URL canonique n est collectee qu une fois | Le meme contenu sous deux URLs double le budget sans rien apporter | `une url canonique perd fragment, traces et barre finale`<br>`les parametres sont tries, pour que deux liens equivalents se rejoignent`<br>`une url relative est resolue contre sa base`<br>`une url non http est refusee` | — |
| ✓ | **FEAT-143** Un contenu identique n est compte qu une fois | Deux pages miroir comptees deux fois faussent le score de popularite | `une empreinte identifie le meme contenu, pas deux contenus differents`<br>`un texte trop court n a pas d empreinte` | — |
| ✓ | **FEAT-144** Le plafond par domaine arrete la collecte et le journalise | Sans plafond, un seul blog mange les 3000 pages | `le plafond par domaine arrete la collecte et le dit` | — |
| ✓ | **FEAT-145** La profondeur maximale est respectee | Au-dela de trois sauts, le corpus devient du bruit | `la profondeur maximale est respectee` | — |
| ✓ | **FEAT-146** La frontiere est persistee : la reprise ne refait pas le travail | Sauver ce qui est fait sans sauver ce qui reste oblige a tout refaire | `la reprise repart de l etat sauvegarde sans refaire le travail` | — |
| ✓ | **FEAT-147** Une redirection ne cree pas deux pages | Compter l URL demandee au lieu de l URL finale double les redirections | `le crawl respecte robots, dedoublonne et gere les pieges` | — |
| ✓ | **FEAT-148** Le texte principal ignore navigation, scripts et pied de page | Un menu compte comme du contenu et fait exploser les faux positifs | `le texte principal ignore navigation, scripts et pied de page`<br>`le texte normalise les blancs et les entites`<br>`les liens sont extraits, canonises et dedupliques`<br>`le domaine enregistrable ignore www et la casse` | — |
| ✓ | **FEAT-149** Une erreur reseau est journalisee sans arreter le crawl | Un timeout sur une page ne doit pas emporter les 2999 autres | `un echec reseau est journalise sans casser le crawl` | — |
| ✓ | **FEAT-150** Le runner bascule sur la vraie collecte quand on lui donne des graines | Deux chemins separes (simule et reel) divergent a la premiere correction | `le runner bascule sur la vraie collecte quand on lui donne des graines` | — |

## P12 — 7/7 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ✓ | **FEAT-160** Le vivier fusionne par QID puis par nom et proximite | Fusionner deux temples voisins detruit un lieu, et ca ne se voit pas | `deux candidats de meme QID fusionnent et gardent leurs sources`<br>`meme nom et moins de 500 m : une seule entite`<br>`meme nom mais loin : deux entites distinctes`<br>`deux noms differents au meme endroit restent distincts` | ✓ |
| ✓ | **FEAT-161** Un candidat sans coordonnee ne fusionne pas par proximite | Rattacher au hasard est pire que laisser separe | `un candidat sans coordonnee ne fusionne pas par proximite` | — |
| ✓ | **FEAT-162** L admission refuse sans coordonnee, hors bbox ou nom inexploitable | Un POI hors bbox est un bug de requete, pas une decouverte | `l admission refuse sans coordonnee, hors bbox ou nom vide`<br>`le nom comparable ignore article, accents et ponctuation`<br>`les trois sites UNESCO sont declares avec leurs coordonnees` | — |
| ✓ | **FEAT-163** Le gazetteer trouve les alias, la casse, les accents et le khmer | Angkor Wat et Angkor Vat sont le meme lieu, une seule graphie ne suffit pas | `un alias alternatif est trouve comme le nom principal`<br>`la casse et les accents ne font pas rater une mention`<br>`le nom khmer est reconnu`<br>`la normalisation ignore accents, casse et ponctuation` | — |
| ✓ | **FEAT-164** Le nom le plus long gagne et chaque entite est comptee une fois par page | Compter « Angkor » dans « Angkor Vat » gonfle l entite la plus vague | `un alias long gagne sur un nom court contenu dedans`<br>`chaque entite n est comptee qu une fois par page`<br>`un alias d un seul mot trop court est ignore` | — |
| ✓ | **FEAT-165** Une ambiguite de nom est signalee, jamais tranchee seule | Choisir silencieusement entre deux homonymes fabrique une fausse certitude | `un alias ambigu est signale`<br>`la position de la mention permet de retrouver le nom dans le texte`<br>`le contexte donne une fenetre lisible autour de la mention` | — |
| ✓ | **FEAT-166** La campagne produit un rapport chiffre, avec ses faux negatifs | Un classement sans taux de couverture se croit complet | `le rapport de campagne porte les volumes et les tiers`<br>`les entites jamais citees sont listees, pas cachees` | ✓ |

## P13 — 4/4 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ✓ | **FEAT-170** Le score est monotone, borne et insensible aux valeurs absentes | Un NaN dans un seul champ rend tout le classement inutilisable | `le score est monotone : plus de signaux, jamais moins de score`<br>`le score reste borne et arrondi`<br>`les valeurs negatives ou absentes ne cassent pas le score`<br>`la frequentation suit le score et les mentions` | ✓ |
| ✓ | **FEAT-171** Les vues Wikimedia sont un signal de notoriete, pas un doublon du SEO | Sans signal independant, le classement ne mesure que le referencement | `le score est monotone : plus de signaux, jamais moins de score` | ✓ |
| ✓ | **FEAT-172** Le master produit ne contient que des donnees sourcees | Une image sans licence publiee est un manquement, pas un detail | `le meta compte les trous reels, sans les inventer`<br>`score hors bornes rejete` | ✓ |
| ✓ | **FEAT-173** Les attendus des tests viennent des donnees publiees, pas d une fixture | Un test qui fige 15 POI casse a la premiere campagne reelle | `la tuile porte les trois tiers en chiffres, pas seulement en couleur`<br>`la carte affiche tous les lieux par defaut : A, B et C`<br>`le filtre de tier reduit la source et met a jour le hash`<br>`une fiche sans image montre un aplat typographique` | — |

## P14 — 3/3 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ✓ | **FEAT-180** Un nom generique ou un doublon exact n est jamais publie | Publier « Buddha » comme destination, c est publier une etiquette | `un nom generique est ecarte, un nom precis est garde`<br>`la categorie s ancre sur des mots entiers`<br>`les reservoirs et etendues d eau sont classees en eau` | ✓ |
| ✓ | **FEAT-181** La preuve est recalculee depuis les donnees, jamais recopiee | Une preuve recopiee a la main ne survit pas a la campagne suivante | `le rapport de preuve porte ses mesures et ses limites`<br>`le rappel UNESCO est calcule, pas affirme` | ✓ |
| ✓ | **FEAT-182** Chaque image publiee porte auteur, licence et source | Une image sans licence dans un depot public est un manquement | `le meta compte les trous reels, sans les inventer`<br>`media sans licence rejete` | ✓ |

## P16 — 6/6 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ✓ | **FEAT-190** L application est le poste de pilotage : on lance une campagne depuis l app | Un outil qui exige un terminal n est pas une application | `l app detecte le mode pilotage et propose de lancer une campagne`<br>`une campagne se lance depuis l app et produit un journal valide` | ✓ |
| ✓ | **FEAT-191** La console publiee reste en lecture seule hors du poste de pilotage | Un bouton qui echoue silencieusement sur le site publie est pire qu un bouton absent | `l app detecte le mode pilotage et propose de lancer une campagne` | — |
| ✓ | **FEAT-192** Le service worker est desactive en mode pilotage | Un SW actif sert du HTML perime et avale les POST de campagne | `le service worker est desactive en mode pilotage`<br>`le service worker s installe et precache tout le contenu` | — |
| ✓ | **FEAT-193** La campagne tourne cote serveur : fermer l onglet ne l arrete pas | Une campagne liee a un onglet meurt au premier rafraichissement | `une campagne se lance depuis l app et produit un journal valide`<br>`la reprise repart de l etat sauvegarde sans refaire le travail` | — |
| ✓ | **FEAT-194** La progression d un run termine est complete, jamais bloquee a 1 % | Une barre a 1 % sur un run fini fait croire a un echec | `la projection est deterministe : deux passes donnent le meme objet`<br>`une campagne se lance depuis l app et produit un journal valide` | — |
| ✓ | **FEAT-195** L estimation de duree annonce un ordre de grandeur, pas une promesse | Un temps annonce faux fait perdre confiance dans tout le reste | `l estimation de duree suit les champs, sans promettre de precision`<br>`le reste est calcule et reste honnete quand le debit est inconnu` | — |

## P17 — 5/5 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ✓ | **FEAT-200** Les graines viennent d un moteur de recherche local, filtre et budgete | Sans filtre, le budget de collecte part chez Booking | `les requetes couvrent les deux langues et le vocabulaire du voyage`<br>`un domaine de reservation est ecarte sans appel au modele`<br>`une page hors sujet est ecartee, un guide est retenu` | ✓ |
| ✓ | **FEAT-201** Les editions linguistiques d un meme site comptent pour un seul editeur | 24 editions de Wikivoyage ne sont pas 24 sources : le score etait gonfle d un facteur 4 | `les editions linguistiques de wikivoyage comptent pour un seul editeur` | — |
| ✓ | **FEAT-202** Une extraction du modele sans extrait retrouvable est rejetee | Un modele qui invente un temple plausible est pire qu un modele absent | `un lieu avec un extrait exact est retenu`<br>`un lieu invente est rejete : l extrait ne figure pas dans le texte`<br>`un extrait trop court ne prouve rien`<br>`une reponse mal formee ne produit rien plutot qu une erreur` | — |
| ✓ | **FEAT-203** Un lieu deja connu du vivier n est jamais re-propose par le modele | Re-proposer ce qu on sait deja fait perdre le temps de la revue | `un lieu deja connu du vivier est ignore`<br>`un nom trop court ou trop long est ecarte` | — |
| ✓ | **FEAT-204** Le nombre de pages ne double pas quand les mentions repassent sur le corpus | Un compteur qui double fait croire a une collecte deux fois plus large | `les compteurs globaux sont exacts` | — |

## P18 — 5/5 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ✓ | **FEAT-210** Le crawl s arrete sur une saturation mesuree, pas sur un nombre rond | Un plafond arbitraire ne dit pas si on a tout vu | `le gain se calcule sur la fenetre, pas sur le total`<br>`une fenetre incomplete ne conclut pas`<br>`un plateau donne zero`<br>`une base vide ne divise pas par zero` | ✓ |
| ✓ | **FEAT-211** Une campagne survit au redemarrage du poste de pilotage | Une collecte tuee par un restart fait perdre des heures | `une campagne tourne dans son propre processus et survit a un redemarrage du serveur` | — |
| ✓ | **FEAT-212** Le certificat distingue ce qui depend de nous de ce qui depend des sources | Un certificat tout-vert ne sert a rien ; un certificat tout-rouge non plus | `une condition qui depend des sources n empeche pas le certificat d etre complet`<br>`une fiche A+B sans coordonnee bloque le certificat`<br>`sans mesure de saturation, la ligne est rouge et le dit`<br>`les angles morts sont comptes, jamais tus` | ✓ |
| ✓ | **FEAT-213** Les listings Wikivoyage servent de reference de rappel, pas de liste a recopier | Recopier des restaurants dans un atlas de lieux, c est perdre le lecteur | `les listings Wikivoyage non couverts sont listes`<br>`un modele voir est decoupe en parametres nommes`<br>`un lien wiki devient du texte lisible`<br>`les listings sans nom sont ignores` | — |
| ✓ | **FEAT-214** Une publication complete produit tout le vivier admis, avec des fiches honnetes | Une fiche sans photo n est pas une fiche cassee : c est une fiche honnete | `le meta compte les trous reels, sans les inventer`<br>`un nom generique est ecarte, un nom precis est garde` | ✓ |

## P19 — 3/3 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ✓ | **FEAT-220** Les listings Wikivoyage deviennent des candidats, sans les commerces | Un atlas de lieux qui recopie des restaurants perd son lecteur | `un restaurant ou une boutique n est pas un lieu`<br>`un lieu avec coordonnees wiki est admis tel quel`<br>`un lieu sans coordonnee est geocode, et sa trace le dit` | ✓ |
| ✓ | **FEAT-221** Le geocodage respecte une requete par seconde et laisse une trace | Nominatim est benevole : le marteler fait bannir le projet | `deux appels ne partent pas dans la meme seconde`<br>`une reponse vide est mise en cache pour ne pas re-demander` | — |
| ✓ | **FEAT-222** Le certificat ne se note pas sur ses propres entrees | Un denominateur qui grossit avec nos propres ajouts rend le certificat complaisant | `les listings Wikivoyage non couverts sont listes`<br>`une entite wikivoyage n entre pas dans la reference` | ✓ |

## P20 — 2/2 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ✓ | **FEAT-230** Un corpus khmer est collecte a partir des sitelinks | Un corpus monolingue laisse des lieux entiers invisibles | `les titres en langue locale sont resolus par lots et mis en cache`<br>`le certificat nomme la langue du corpus` | ✓ |
| ✓ | **FEAT-231** Une entite est identifiee par son identifiant, jamais par son nom affiche | Comparer des noms affiches donne 35 nouveautes la ou il y en a 13 | `deux graphies du meme lieu ne comptent pas double` | ✓ |

## P21 — 4/4 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ✓ | **FEAT-240** Deux graphies du meme lieu fusionnent, deux lieux voisins non | Publier deux fois Angkor Vat sur une carte de voyage est une faute visible | `Angkor Wat et Angkor Vat se rejoignent`<br>`deux lieux voisins aux noms differents restent distincts`<br>`une graphie wikivoyage proche fusionne dans l entite des bases` | ✓ |
| ✓ | **FEAT-241** Un nom descriptif proche du meme lieu fusionne, meme sans mot commun | killing fields et Choeung Ek a 44 m sont le meme endroit | `un nom descriptif proche du meme lieu fusionne, meme sans mot commun`<br>`un nom descriptif lointain ne fusionne pas` | — |
| ✓ | **FEAT-242** Une etiquette OSM faible ne fait pas un lieu de voyage | Des garages et des boutiques tagues attraction polluaient 300 points | `une etiquette OSM faible ne fait pas un lieu de voyage` | ✓ |
| ✓ | **FEAT-243** Une fiche sans photo Wikidata peut prendre l image de son article Wikipedia | Se priver d une image licenciee par ignorance de la source est un manque | `le meta compte les trous reels, sans les inventer`<br>`media sans licence rejete` | — |

## P22 — 2/2 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ✓ | **FEAT-250** Chaque deploiement produit un sw.js different | Un sw.js fige sert la donnee du premier jour indefiniment | `sw.js porte la version du manifeste : un deploiement produit un fichier different`<br>`un deploiement remplace le cache installe et purge l ancien` | ✓ |
| ✓ | **FEAT-251** Les donnees de carte se rafraichissent, le statique reste en cache | Cache-first sur une donnee quotidienne = carte figee | `une donnee modifiee apres coup est servie a la visite suivante`<br>`le cache n est pas fige : la donnee restauree revient`<br>`en mode avion, la carte s ouvre avec le fond schematique et ses lieux` | ✓ |

## P23 — 5/5 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ✓ | **FEAT-260** Le chemin est construit sous contrainte : les A d abord, les B par detour | Un itineraire qui depasse son budget n est pas un plan, c est un souhait | `les A passent avant les B quand le budget est serre`<br>`l itineraire respecte le budget de jours`<br>`plus de jours ne peut pas couvrir moins`<br>`un itineraire infaisable ne depasse pas son budget` | ✓ |
| ✓ | **FEAT-261** Le mode est choisi par un taux de conversion temps-argent, pas au hasard | Additionner des dollars et des heures donne un profil rapide qui prend le bus | `le profil economique preferera le bus au taxi sur un long trajet`<br>`le profil rapide prend l avion quand la liaison existe`<br>`un trajet court utilise la matrice mesurée, pas une estimation`<br>`les quatre profils sont declares avec une valeur du temps` | ✓ |
| ✓ | **FEAT-262** Les corridors bus, train, avion et bateau portent leur source et leur confiance | Un prix sans source est une invention ; un GTFS cambodgien n existe pas | `les corridors sont declares avec leur source et leur confiance`<br>`les hubs et aeroports sont dans le pays` | — |
| ✓ | **FEAT-263** Le benchmark balaie 1 a X jours et s arrete au plateau | Un nombre de jours choisi a la main ne dit pas ce qu on gagne en ajoutant des jours | `la borne superieure est optimiste par construction`<br>`le tableau distingue le jour ou les A sont complets et le jour 100 %`<br>`changer de profil change le benchmark` | ✓ |
| ✓ | **FEAT-264** L itineraire se lit sur la carte, colore par mode, avec sa preuve | Un itineraire sans borne affichee est une affirmation | `la page affiche le nombre d etapes et le jour de calcul`<br>`chaque etape porte son mode, sa distance et son cout`<br>`le tracé est dessiné et coloré par mode`<br>`la preuve affiche la valeur collectee et la borne`<br>`la page ne presente aucune violation serieuse`<br>`les journees sont groupees et nomment la nuit`<br>`le kmz de l itineraire est telechargeable depuis la page` | ✓ |

## P24 — 3/3 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ✓ | **FEAT-270** Chaque page de l application porte la navigation, y compris la console | Une console sans sortie est un cul-de-sac | `la mosaique porte la navigation et marque Cartes`<br>`la campagne porte la navigation et marque Campagnes`<br>`la carte porte la navigation et marque Cartes`<br>`on peut sortir de la console` | ✓ |
| ✓ | **FEAT-271** La destination choisie suit d une page a l autre | Perdre la destination oblige a la re-choisir a chaque ecran | `la destination choisie survit au changement d ecran` | — |
| ✓ | **FEAT-272** Sur une carte plein ecran, la navigation est flottante et accessible au clavier | Un bandeau en haut d une carte 100dvh vole la carte | `le panneau flottant se ferme avec Echap et rend le focus`<br>`aucune violation d accessibilite sur la carte avec sa navigation`<br>`tous les liens de la navigation repondent 200` | ✓ |

## P25 — 3/3 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ✓ | **FEAT-280** Le plan porte des jours et des nuits, pas seulement des heures | Un itineraire en heures n est pas un voyage : on dort quelque part | `une journee se remplit jusqu au budget, pas au dela`<br>`chaque journee porte un numero croissant et chaque etape son jour`<br>`on dort dans le hub le plus proche, pas dans un temple`<br>`un hub lointain ne sert pas de nuit`<br>`aucune etape perdue ni dupliquee`<br>`les totaux par jour sont coherents avec les etapes`<br>`une distance courte s ecrit en metres`<br>`une duree courte s ecrit en minutes, jamais 0 h` | ✓ |
| ✓ | **FEAT-281** L itineraire s exporte en KMZ, une liste par jour | Un itineraire qui ne s exporte pas ne se suit pas sur le terrain | `le kmz contient un kml par jour, et chaque jour a son nom`<br>`chaque etape apparait une fois et une seule, avec son rang`<br>`le trace d un jour est inclus quand il existe` | ✓ |
| ✓ | **FEAT-282** Chaque coordonnee publiee porte celle de sa source, verifiable | Un point sans source est un point invente, meme s il tombe juste | `un point qui porte la coordonnee de sa source est confirme`<br>`une coordonnee differente de la source est signalee, avec son ecart`<br>`un point absent du vivier est signale : c est un point sans source`<br>`un point hors du pays est rejete avant tout`<br>`une source sans coordonnee est signalee`<br>`la tolerance est parametrable` | ✓ |

## P26 — 5/5 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ✓ | **FEAT-290** Aucune couleur litterale hors de theme.css et tokens.mjs | Une couleur ecrite dans un coin est une couleur sans variante sombre | `aucune couleur litterale hors de theme.css et tokens.mjs`<br>`aucune variable utilisee n est indefinie`<br>`les jetons lus en JS ont un secours declare` | ✓ |
| ✓ | **FEAT-291** Les deux themes portent les memes noms de tokens | Un token ajoute sans variante sombre produit un trou visuel | `theme.css definit les deux themes avec les memes noms` | ✓ |
| ✓ | **FEAT-292** Le theme suit le systeme par defaut, et un choix manuel l emporte | Un bouton a deux etats rend impossible le retour a l automatique | `par defaut, le theme suit le systeme`<br>`un choix manuel est persistant et l emporte sur le systeme`<br>`le fond du document change reellement entre les deux themes`<br>`le selecteur expose trois etats accessibles`<br>`la couleur de barre du navigateur suit le theme` | ✓ |
| ✓ | **FEAT-293** Le theme est pose avant le premier rendu, sans flash | Un ecran clair qui devient sombre au chargement se voit a chaque visite | `le script anti-flash passe avant la feuille de style` | — |
| ✓ | **FEAT-294** La carte bascule en full dark sans perdre ses couches | setStyle efface les couches : une carte vide au premier basculement | `la carte change de style avec le theme, sans perdre ses couches`<br>`aucune violation d accessibilite en theme clair`<br>`aucune violation d accessibilite en theme sombre` | ✓ |

## P27 — 4/4 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ✓ | **FEAT-300** Un projet est une fiche validee : slug, bbox, pays, langues | Une bbox fausse produit un vivier mondial, donc un resultat faux | `une fiche complete est valide`<br>`une fiche sans bbox est refusee : le vivier serait mondial`<br>`une bbox incoherente est refusee`<br>`un slug invalide est refuse`<br>`un pays_qid invalide est refuse`<br>`un projet sans langue est refuse` | ✓ |
| ✓ | **FEAT-301** Une tuile porte un etat terminal : complet, partiel, interrompu, jamais lance | Afficher termine sur une campagne degradee est pire que pas d etat | `jamais lance : aucun etat, pas de manque`<br>`en cours prime sur tout le reste`<br>`un certificat absent n est pas un certificat vert`<br>`un certificat avec une ligne rouge bloquante est partiel, pas complet`<br>`un certificat tout vert est complet`<br>`le resume d une tuile agrege etat, lieux et campagne` | ✓ |
| ✓ | **FEAT-302** Une seule campagne active par projet | Deux collectes simultanees se disputent le CPU, Nominatim et le modele | `une seule campagne active par projet` | — |
| ✓ | **FEAT-303** La mosaique montre les etats et permet de creer un projet | Un formulaire qui echoue sans dire pourquoi fait perdre la saisie | `la mosaique montre les projets et une tuile de creation`<br>`le formulaire ne demande qu un nom et deduit le reste`<br>`creer un projet renvoie 201 et ecrit la fiche`<br>`un projet en double est refuse avec 409`<br>`une fiche invalide est refusee avec la liste des erreurs`<br>`la mosaique ne presente aucune violation serieuse` | ✓ |

## P28 — 1/1 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ✓ | **FEAT-304** La campagne est pilotee par la fiche projet, pas par une constante | Un pays code en dur interdit tout second projet | `les titres en langue locale sont resolus par lots et mis en cache` | ✓ |

## P29 — 3/3 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ✓ | **FEAT-310** La navigation porte quatre destinations, identiques sur tous les ecrans | Deux formes de navigation selon la page obligent a reapprendre l app | `la mosaique porte la navigation et marque Cartes`<br>`la carte porte la navigation et marque Cartes`<br>`les parametres portent la navigation et marquent Parametres`<br>`la campagne porte la navigation et marque Campagnes`<br>`tous les liens de la navigation repondent 200`<br>`on peut sortir de la console` | ✓ |
| ✓ | **FEAT-311** Sur PC la barre est identique partout ; le menu flottant est reserve au mobile | Une barre en haut d une carte plein ecran vole 56 px de carte sur mobile | `sur mobile, le panneau flottant se ferme avec Echap et rend le focus`<br>`aucune violation d accessibilite sur la carte avec sa navigation`<br>`la destination choisie survit au changement d ecran` | ✓ |
| ✓ | **FEAT-312** L ecran de parametres sonde les services et n invente aucune valeur | Un ecran de reglages qui affiche des valeurs par defaut fictives est pire que vide | `les cinq sections sont presentes et nommees`<br>`le selecteur de theme est monte et fonctionne`<br>`les services sont sondes, pas affirmes`<br>`aucune valeur inventee : les inconnues sont dites`<br>`l ecran ne presente aucune violation serieuse, en clair comme en sombre` | ✓ |

## P30 — 2/2 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ✓ | **FEAT-320** Un point hors des frontieres reelles du pays n est plus publie | Une bbox rectangulaire laisse passer les voisins | `le polygone du Cambodge existe dans le fond embarque`<br>`Angkor Vat est a l interieur`<br>`Phnom Penh est a l interieur`<br>`Bangkok est hors du Cambodge`<br>`un point de l autre cote de la frontiere est exclu, pas laisse passer`<br>`un point sans polygone est declare hors, pas accepte par defaut` | ✓ |
| ✓ | **FEAT-321** Un point proche de la frontiere est publie mais signale, avec sa distance | Natural Earth generalise la cote : un couperet net exclut de vraies plages | `un point proche de la frontiere est signale limite, pas exclu`<br>`la marge change le verdict d un meme point`<br>`le filtrage separe gardes et exclus, et nomme les exclus` | ✓ |

## P31 — 3/3 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ✓ | **FEAT-330** La frontiere de Pareto ne garde que les plans non domines | Une liste de plans sans dominance mutuelle n est qu une liste de courses | `la frontiere de Pareto ne garde que les plans non domines`<br>`un plan complet est marque complet, un plan partiel annonce ses manquants` | ✓ |
| ✓ | **FEAT-331** Les plans sont cliquables et annoncent ce qu ils ne couvrent pas | Un plan presente comme complet alors qu il manque un lieu est un mensonge | `la frontiere de Pareto est dessinee et cliquable`<br>`chaque plan annonce ce qu il couvre, et jamais un faux complet` | ✓ |
| ✓ | **FEAT-332** Une campagne relancee depuis la carte, avec d autres presets | Relancer depuis la carte evite de repasser par un formulaire complet | `le bouton de relance n apparait qu en mode local`<br>`la relance refuse une seconde campagne en cours`<br>`le dialogue de relance est un vrai dialogue modal accessible` | ✓ |

## P32 — 1/1 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ✓ | **FEAT-340** Construire une destination met a jour son entree sans effacer les autres | Ecraser le catalogue en construisant la Thailande effacerait le Cambodge | `le premier projet cree le catalogue`<br>`un second projet s ajoute sans effacer le premier`<br>`reconstruire un projet met a jour son entree, sans doublon`<br>`le catalogue est trie, donc le build reste deterministe`<br>`un catalogue illisible ne fait pas echouer le build` | ✓ |

## P34 — 1/1 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ✓ | **FEAT-044** Le QR code est retire : l URL est deja visible a l ecran | Un QR sur un ecran de bureau qui affiche deja l URL n apporte rien | `la mosaique porte la navigation et marque Cartes` | — |

## P35 — 6/6 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ✓ | **FEAT-355** Les categories sont reclassees par le modele local, pas par des motifs | 608 lieux en patrimoine ne filtrent rien : la categorie devient inutile | `le hash vide donne le defaut : A, B et C, sans filtre de categorie`<br>`le filtre de categorie se combine au tier` | ✓ |
| ✓ | **FEAT-350** Survoler un point ou une grappe dit ce que c est | Une carte sans infobulle oblige a cliquer pour savoir ce qu on regarde | `survoler un point affiche une infobulle qui dit ce que c est`<br>`survoler une grappe annonce son contenu et invite au clic` | ✓ |
| ✓ | **FEAT-351** Les noms des lieux A et B s affichent a cote des points | 732 libelles de tier C transforment la carte en bouillie | `la couche des noms existe et ne porte que A et B` | ✓ |
| ✓ | **FEAT-352** Cliquer une grappe ouvre la mosaique de ses lieux, tries A puis B | Un clic qui zoome sans rien montrer ne dit pas ce qu il y avait dans la grappe | `cliquer une grappe ouvre la mosaique, triee A puis B`<br>`une vignette sans photo le dit, au lieu d afficher un cadre vide`<br>`la mosaique ne presente aucune violation serieuse` | ✓ |
| ✓ | **FEAT-353** Le flux et le journal partagent une ligne, avec une ligne d etat vivante | Deux tuiles empilees ne se lisent jamais ensemble, donc on ne sait pas ou on en est | `flux et journal sont cote a cote sur grand ecran`<br>`sur mobile, les deux tuiles sont empilees`<br>`le flux porte une ligne d etat qui dit ou on en est` | ✓ |
| ✓ | **FEAT-354** Un seul champ suffit : pays, frontieres et langues sont deduits | Demander une bbox a la main, c est demander au voyageur de faire notre travail | `un nom de pays donne un QID, une bbox dans l ordre ouest-sud-est-nord`<br>`la langue locale deduite est celle du pays, pas une langue par defaut`<br>`le slug est lisible : le nom du pays, pas le code ISO`<br>`un nom trop court ne declenche aucune requete`<br>`une resolution impossible rend une raison, elle ne jette pas` | ✓ |

## P36 — 8/8 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ✓ | **FEAT-367** Chaque plan d itineraire porte son propre KMZ et la carte affiche une echelle | Emporter un plan et recevoir le trace d un autre est pire que pas d export | `chaque plan annonce son propre KMZ`<br>`la carte porte une echelle` | ✓ |
| ✓ | **FEAT-364** Le plan d itineraire affiche fait partie de l URL et se restaure | Un itineraire qu on ne peut ni recharger ni partager n existe pas vraiment | `le plan choisi entre dans l URL et se restaure au rechargement` | ✓ |
| ✓ | **FEAT-365** Un lieu proche d une frontiere porte un anneau d alerte et le dit | La carte en savait moins que la donnee : 79 points limites affiches comme les autres | `un lieu proche d une frontiere est signale sur la carte et dans l infobulle` | ✓ |
| ✓ | **FEAT-366** Chaque destination porte son propre certificat de completude | Une tuile sans certificat affiche un nombre de lieux sans dire s il est complet | `chaque destination publiee porte son propre certificat` | ✓ |
| ✓ | **FEAT-363** Survoler un tronçon de trajet donne son mode, sa distance, sa duree et son cout | Un trait sur une carte sans infobulle oblige a deviner ce qu il represente | `survoler un tronçon de trajet donne son detail` | ✓ |
| ✓ | **FEAT-360** Une campagne ne repasse pas par les racines deja explorees | La 2e campagne thailandaise a coute 26 min pour 101 domaines deja vus et 0 nouveau lieu | `la racine est le domaine et son premier dossier`<br>`un article à la racine a pour racine le domaine seul`<br>`un dossier de premier niveau suffit à arrêter la descente`<br>`enregistrer une exploration rend les racines visibles`<br>`le rendement par domaine est calculable et arrondi`<br>`un registre illisible ne bloque pas : on repart d un registre vide`<br>`une racine deja explorée arrête la descente sans compter comme un échec` | ✓ |
| ✓ | **FEAT-361** Le parallelisme du modele est mesure, pas suppose | Une constante de parallelisme est fausse des qu'on change de machine | `le calibrage retient le niveau au meilleur debit`<br>`le calibrage s arrete quand le debit baisse`<br>`sans modele disponible, le calibrage le dit et ne bloque pas` | ✓ |
| ✓ | **FEAT-362** Publier produit la tuile, et les tuiles se gerent (favori, masquee) | Une campagne terminee sans publication ne produit aucune tuile : c'est le defaut constate | `la mosaique montre les projets et une tuile de creation`<br>`le formulaire ne demande qu un nom et deduit le reste` | ✓ |

## P37 — 3/3 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ✓ | **FEAT-369** Le pre-filtre ecarte le commercial sans appeler le modele | Le modele pesait 95 % du temps d une campagne, dont des fiches d hotel | `une fiche d hotel est ecartee sans appeler le modele`<br>`un guide de voyage est garde`<br>`parler d hotel dans un guide ne suffit pas a l ecarter`<br>`une page trop courte est ecartee, ce n est pas une question de modele`<br>`une agence de voyage est ecartee` | ✓ |
| ✓ | **FEAT-370** Le modele juge plusieurs pages par requete, avec verdict indexe | Un verdict attribue a la mauvaise page est pire qu aucune reponse | `un lot rend un verdict par page, indexe par URL`<br>`une reponse decalee est rejetee plutot que devinee`<br>`un index hors bornes est ignore sans casser le lot` | ✓ |
| ✓ | **FEAT-368** Les requetes SERP tournent : la campagne suivante n en repose aucune | Une requete identique ramene les memes domaines : la campagne suivante ne trouverait rien | `les requetes posees ne sont pas reposees par la campagne suivante`<br>`le registre retient les requetes et refuse les doublons` | ✓ |

## P38 — 4/4 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ✓ | **FEAT-371** Le modele propose les lieux hors vivier, en file de revue, jamais en admission | Un lieu invente par le modele est pire qu un lieu manquant | `un lieu invente est rejete : l extrait ne figure pas dans le texte`<br>`un lieu avec un extrait exact est retenu` | ✓ |
| ✓ | **FEAT-372** Un commerce ou une clinique n est jamais publie comme destination | « Chenda Polyclinic » et « Coffee Berry » etaient publies comme destinations | `un commerce ou une clinique n est pas une destination`<br>`un nom generique pluriel ou animalier est ecarte`<br>`un vrai lieu garde son nom meme s il contient un mot courant` | ✓ |
| ✓ | **FEAT-373** Une seule campagne lourde a la fois, tous projets confondus | Deux campagnes se disputent le meme GPU et le meme Nominatim | `une campagne se lance depuis l app et produit un journal valide` | ✓ |
| ✓ | **FEAT-374** La recherche globale ⌘K trouve une destination ou un lieu | Trouver Tonlé Sap parmi 813 lieux a la main n est pas une recherche | `⌘K ouvre la recherche globale et filtre les destinations` | ✓ |

## P39 — 2/2 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ✓ | **FEAT-375** La console ne gèle plus sur un journal de plusieurs milliers d evenements | 13 188 evenements rejoues avec un rendu par message figeaient l onglet 24 s | `le flux porte une ligne d etat qui dit ou on en est`<br>`flux et journal sont cote a cote sur grand ecran` | ✓ |
| ✓ | **FEAT-376** Une tuile dont la campagne tourne mene au dashboard de ce run | Cliquer pour savoir ou en est une campagne est un aller-retour inutile | `une tuile dont le run tourne mene au dashboard de ce run` | ✓ |

## P40 — 3/3 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ✓ | **FEAT-377** Un vivier vide ou incoherent arrete la campagne avant le crawl | La Malaisie a crawle 2 233 pages sur un vivier dont 100 % des entites etaient exclues | `un vivier vide produit des problemes, pas un silence`<br>`un vivier plausible ne produit aucun probleme` | ✓ |
| ✓ | **FEAT-378** L audit geometrique verifie que la donnee publiee est dans son pays | La bbox a admis 692 entites cambodgiennes en Thailande | `l audit geometrique refuse un pays dont les lieux sont ailleurs`<br>`l audit geometrique accepte un pays coherent` | ✓ |
| ✓ | **FEAT-379** Un nom fait uniquement de mots descriptifs n est pas une destination | « Waterfall », « Cave » et « Bouddha couche » etaient publies comme destinations | `un nom generique pluriel ou animalier est ecarte`<br>`un commerce ou une clinique n est pas une destination`<br>`un vrai lieu garde son nom meme s il contient un mot courant` | ✓ |

## P41 — 2/2 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ✓ | **FEAT-380** Une source critique en echec arrete la campagne au lieu de publier un vivier anonyme | La Thailande a ete publiee avec 828 tier C sur 834 apres un HTTP 500 sur Wikidata | `un vivier vide produit des problemes, pas un silence` | ✓ |
| ✓ | **FEAT-381** La notoriete vient de wbgetentities, pas d une requete SPARQL fragile | Sans sitelinks, aucune entite ne peut pretendre a A ou B | `un vivier plausible ne produit aucun probleme` | ✓ |

## P42 — 4/4 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ✓ | **FEAT-420** Les series sont agregees cote serveur, avec sept invariants verifies | Un dashboard qui dessine une serie fausse est pire qu aucun dashboard | `les series sont monotones et se terminent sur le total`<br>`utiles ne depasse jamais pages, et les series ont la meme longueur`<br>`les sept invariants passent sur un journal synthetique`<br>`la somme des statuts et des domaines egale le total`<br>`le journal reel archive reste coherent`<br>`un journal de 5000 evenements tient en moins de 40 ms`<br>`l API des series repond avec les invariants`<br>`un run inconnu renvoie 404, pas une page`<br>`les series sont deterministes : deux appels identiques` | ✓ |
| ✓ | **FEAT-421** La saturation se mesure sur une fenetre glissante, avec R2 | Une regression globale conclut a la convergence alors que la courbe ralentit a peine | `la saturation se mesure sur une fenetre, avec R2`<br>`regression retrouve une pente connue et refuse la variance nulle` | ✓ |
| ✓ | **FEAT-422** Chaque diagnostic porte son chiffre et son action | Un taux rapporte aux pages reussies au lieu des tentatives affiche 635 % | `un run sans entites citees est signale comme non significatif`<br>`les diagnostics portent un chiffre et une action`<br>`le dashboard se charge sans erreur et sans onglet`<br>`les sept cartes sont presentes et titrees`<br>`chaque graphe dessine au moins une marque`<br>`les etages et compteurs affichent des nombres, pas des tirets`<br>`le flux liste des evenements recents`<br>`sans run, le dashboard le dit au lieu de rester muet`<br>`le dashboard est atteignable depuis la navigation`<br>`le selecteur de campagne liste les runs et navigue`<br>`l historique expose pages et tiers par run`<br>`le dashboard porte la meme barre de navigation que le reste de l app`<br>`les destinations de la navigation sont coherentes`<br>`le theme sombre ne casse pas les graphes` | ✓ |
| ✓ | **FEAT-423** La sonde lexicale rend la courbe des pages utiles vivante pendant le crawl | Sans sonde, la courbe des pages utiles ne pourrait etre tracee qu apres l etage mentions | `utiles ne depasse jamais pages, et les series ont la meme longueur`<br>`la page tient dans 100dvh sans ascenseur global`<br>`le tableau miroir est present, masque, et rempli`<br>`le theme sombre ne casse pas les graphes`<br>`aucune couleur litterale dans les styles calcules du dashboard`<br>`le dashboard ne presente aucune violation d accessibilite serieuse`<br>`le bouton figer bascule son etat accessible` | ✓ |

## P45 — 2/2 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ✓ | **FEAT-450** Une journee porte ses etapes : heure, mode, distance, cout | Un compte d etapes ne se suit pas sur le terrain et ne se verifie pas | `v2 : chaque étape porte son mode, sa distance, sa durée et ses heures`<br>`les totaux par jour sont coherents avec les etapes` | ✓ |
| ✓ | **FEAT-451** Une journee dit si elle est realisable avant 19 h | Une journee de 11 h n est pas une journee, c est deux | `v2 : la journée dit si elle est réalisable avant 19 h` | ✓ |

## P46 — 3/3 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ✓ | **FEAT-460** Une tuile lit le certificat de son pays, pas celui du dernier calcule | Quatre pays affichaient « partiel » avec la mention « certificat absent » alors que leurs certificats existaient | `un certificat absent n est pas un certificat vert`<br>`un certificat tout vert est complet` | ✓ |
| ✓ | **FEAT-461** Un bloquant rouge rend partiel, une ligne informative rend « a enrichir » | Le Cambodge etait « partiel » pour des images a 73 % alors que ses quatre bloquants etaient verts | `un bloquant rouge rend la tuile partielle meme si le reste est vert`<br>`un manque non bloquant donne « complet · à enrichir », pas « partiel »` | ✓ |
| ✓ | **FEAT-462** L enrichissement se replie sur l anglais quand le francais manque | La Malaisie n avait que 9 images et 0 resume sur 1 628 lieux, sans que rien ne le signale | `la saturation n est plus bloquante : un corpus non converge ne degrade pas le label` | ✓ |

## P47 — 9/9 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ✓ | **FEAT-470** Le focus pays se coupe et se remet sans recharger la carte | Un voile qu on ne peut pas desactiver empeche de regarder le pays voisin | `le focus pays masque puis révèle les voisins` | ✓ |
| ✓ | **FEAT-471** Le regroupement se coupe sans perdre les points ni les couches | Recreer une source efface ses couches : le premier clic vidait la carte | `le regroupement se coupe sans perdre les points ni les couches` | — |
| ✓ | **FEAT-472** La minimap situe la vue dans le pays et suit le zoom | Une minimap figee ne sert a rien | `la minimap dessine le pays et suit la vue` | ✓ |
| ✓ | **FEAT-473** Un clic hors d une fenetre la ferme | Un dialogue qu on ne peut fermer qu au clavier est un piege | `un clic hors de la fenêtre la ferme` | — |
| ✓ | **FEAT-474** Le dezoom minimal laisse voir tout le pays | maxBounds releve le zoom minimal : garder les deux bridait le recul | `le dézoom minimal laisse voir tout le pays` | ✓ |
| ✓ | **FEAT-475** La recherche regarde le resume et les alias, pas seulement le nom | Chercher un theme ne doit pas demander de connaitre le nom exact | `la recherche regarde aussi le résumé et les alias` | — |
| ✓ | **FEAT-476** La liste est plafonnee et annonce le reste | 1 664 lignes re-peintes a chaque frappe bloquent la saisie | `le filtre de tier reduit la source et met a jour le hash` | — |
| ✓ | **FEAT-477** Une photo Commons geolocalisee comble les fiches sans image | Une photo sans licence exploitable ne vaut pas mieux que pas de photo | `le meta compte les trous reels, sans les inventer` | — |
| ✓ | **FEAT-478** L itineraire est recalcule apres une campagne qui apporte du neuf | Publier une carte dont l onglet Itineraire dit « pas calcule » est un demi-livrable | `v2 : chaque étape porte son mode, sa distance, sa durée et ses heures` | — |

## P49 — 5/5 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ✓ | **FEAT-480** Deux campagnes successives ne posent pas les memes requetes | Un pool de requetes fini ramene les memes domaines, et le registre les ecarte tous | `deux campagnes successives ne posent pas les mêmes requêtes, même après épuisement du pool` | — |
| ✓ | **FEAT-481** Un domaine deja connu laisse passer quelques pages, pas tout le site | 157 racines connues au Laos bloquaient toute nouvelle page | `un domaine deja vu ne bloque pas ses autres dossiers` | — |
| ✓ | **FEAT-482** Le tableau de bord porte les panneaux Lancer, Publier et Journal | Un poste de pilotage sans bouton de lancement n est qu un observateur | `le tableau de bord porte les trois panneaux, et le journal s ouvre` | ✓ |
| ✓ | **FEAT-483** Le crawler lit plusieurs pages en parallele | Un crawl sequentiel laisse le reseau en attente 95 % du temps | `le crawler lit plusieurs pages en parallele` | — |
| ✓ | **FEAT-484** Une page deja vue est revalidee, pas retelechargee | Une expansion qui retelecharge tout coute le prix d une campagne complete | `une reponse 304 reutilise le corps en cache sans le retelecharger` | — |

## P50 — 2/2 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ✓ | **FEAT-485** Une entite vue par deux pays reste une seule ligne de la base commune | Sans base commune, un meme temple est compte deux fois et rien ne dit qu il est connu | `une entité vue par deux pays reste une seule ligne` | — |
| ✓ | **FEAT-486** Le mode de campagne se deduit de ce que la destination connait deja | Choisir creation/expansion a la main revient a redecouvrir ce qui existe | `une entité vue par deux pays reste une seule ligne` | — |

## P51 — 2/2 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ✓ | **FEAT-487** Le tableau de bord annonce les itineraires du pays de la campagne | Un itineraire calcule mais invisible depuis le pilotage ne sert a personne | `la carte Itineraires annonce les plans du pays de la campagne` | ✓ |
| ✓ | **FEAT-488** Un diagnostic ouvre ce qu il faut corriger | Un diagnostic qui ne se clique pas est une phrase, pas une action | `un diagnostic ouvre ce qu il faut corriger` | ✓ |

## P52 — 2/2 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ✓ | **FEAT-489** Aucun mode de transport hors bornes n est propose | Un taxi sur 300 km et une marche de 100 km sont la meme erreur : un mode non viable | `un mode hors bornes n est jamais propose`<br>`un trajet court reste faisable a pied, un trajet long en avion` | — |
| ✓ | **FEAT-490** Chaque journee d itineraire porte sa date reelle | Un plan qui dit 21 jours sans dates ne permet pas de reserver | `chaque journee porte sa date reelle et sa saison` | — |

## P53 — 2/2 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ✓ | **FEAT-491** Un plan non executable est signale, pas presente comme un itineraire | Afficher 300 km en taxi et 100 km a pied comme un plan, c est mentir sur le trajet | `un mode hors bornes n est jamais propose` | — |
| ✓ | **FEAT-492** Aucun plan vide n est publie | Un plan a 0 etape avec 0 % de couverture n est pas un plan | `un trajet court reste faisable a pied, un trajet long en avion` | — |

## P54 — 2/2 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ✓ | **FEAT-493** Deux zones non reliees par la route proposent un vol, jamais une droite en voiture | Borneo et la peninsule malaise ne sont pas reliees : le trajet passe par un vol ou un bateau | `deux zones non reliees par la route proposent un vol, pas une droite en voiture` | — |
| ✓ | **FEAT-494** Chaque pays a ses propres aeroports et hubs | Une campagne thailandaise partait de l aeroport de Phnom Penh | `les corridors sont declares avec leur source et leur confiance` | — |

## P55 — 5/5 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ✓ | **FEAT-495** Le regroupement des points se desactive a chaud, sans perdre un lieu | Recréer la source efface les couches : sans reapplication, la carte devient vide | `le regroupement se desactive et les points restent affiches` | — |
| ✓ | **FEAT-496** Le rayon des points suit le zoom, pour rester lisible sans regroupement | Mille points de 8 px au zoom pays ne se lisent pas : c est une bouillie | `le rayon des points croit avec le zoom` | — |
| ✓ | **FEAT-520** Un voyage est une suite de troncons dates le long d'un couloir | Un voyage qui oublie un A n est pas un voyage, c'est une visite | `la distance au couloir est nulle sur la ligne et croit avec l ecart`<br>`les A sont toujours retenus, les B seulement dans le rayon d un A`<br>`un B hors du rayon et hors du chemin n est pas retenu` | ✓ |
| ✓ | **FEAT-521** Le planning tient dans la fenetre de dates demandee | Un planning de 52 jours pour une fenetre de 33 n est pas un plan, c est un souhait | `le planning ne depasse pas le nombre de jours disponibles`<br>`chaque journee porte sa date reelle` | — |
| ✓ | **FEAT-522** La tuile de voyage montre duree, pays et couverture des A | Une tuile sans dates oblige a ouvrir le voyage pour savoir quand il a lieu | `le catalogue de voyages porte les champs de la tuile` | ✓ |

## P56 — 1/1 terminées

| | Feature | Garde | Tests | Preuve |
|---|---|---|---|---|
| ✓ | **FEAT-523** L export Organic Maps contient 100 % des points de toutes les cartes et de tous les itineraires | Un export qui oublie un pays ou un plan n est pas un atlas complet | `l export contient 100 % des points de toutes les cartes et de tous les itineraires`<br>`l archive livrée est exactement celle que le build reproduit`<br>`deux constructions donnent la même archive octet pour octet` | ✓ |

