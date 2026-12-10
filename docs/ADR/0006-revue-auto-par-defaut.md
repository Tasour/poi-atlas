# ADR-0006 — File de revue automatique par défaut

- **Statut** : accepté
- **Date** : 2026-12-10

## Contexte

Le dédoublonnage et l'admission d'entités hors-pool produisent des cas douteux. Les traiter tous
à la main coûte plusieurs centaines d'arbitrages ; ne rien arbitrer produit des doublons silencieux.

## Décision

**Automatique par défaut.** Seuls les cas au-dessus du seuil de doute entrent dans la file :
similarité de nom › 0,85 **et** distance ‹ 150 m, ou entité hors-pool citée par moins de deux
domaines. Le mode strict (tout passe devant l'humain) reste disponible en bascule.

## Raisons

- Le cas moyen est évident : un humain qui tranche 300 évidences est un humain qui tranche mal.
- Les seuils sont explicites et affichés dans la file : on sait *pourquoi* un cas est là.
- Toute décision va dans `decisions.jsonl`, rejouée de façon idempotente : se tromper ne casse rien.

## Conséquences

- Une erreur sous le seuil ne sera pas vue. C'est assumé et mesuré : la précision est contrôlée
  sur 30 POI tirés au hasard, pas sur l'intuition.
- La file affiche un compteur : si elle dépasse 80 cas, les seuils sont à revoir, pas la patience.

## Écarté

Tout manuel : 300 arbitrages, non reproductible. Tout automatique : aucune trace du jugement.
