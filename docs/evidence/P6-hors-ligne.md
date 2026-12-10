# P6 — hors ligne

Capture de `app/hors-ligne.html` : état du précache, poids du contenu, et la liste des paquets
de tuiles avec leur nombre de tuiles, leur plage de zoom et leur poids estimé.

Le service worker vit à la **racine** du site (et non dans `app/`) : sa portée couvre `/app/`
et `/data/`, ce qui est indispensable pour servir les fiches hors ligne.

Preuves associées :
- précache vérifié en comptant les entrées du cache contre le manifeste (61 fichiers, 3,5 Mo) ;
- mode avion réel (`context.setOffline`) : catalogue rechargé depuis le cache, carte ouverte en
  fond schématique avec ses marqueurs, image AVIF servie depuis le cache ;
- téléchargement d'un pack : 24 tuiles, concurrence mesurée ≤ 4, cache rempli, purge vérifiée.

Limite connue : le `User-Agent` d'une requête `fetch` ne peut pas être choisi depuis une page.
On respecte donc les plafonds de volume et de parallélisme d'OpenFreeMap, pas la personnalisation
d'agent — ce que seul un client natif peut faire.
