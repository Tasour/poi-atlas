# Design

## Principes

1. **La carte est le document.** Elle occupe l'écran, pas un cadre dans une page.
2. **Pas de spinner plein écran.** Un squelette au format du contenu final. Aucun saut de layout.
3. **Une information = une source visible.** Toute donnée attribuable affiche son attribution.
4. **Le hors ligne est un mode, pas une erreur.** Badge, pas message d'échec.
5. **Rien par la couleur seule.** Les tiers ont une couleur *et* une lettre.

## Tokens

```css
:root {
  /* couleur */
  --fond:        #fbfaf8;
  --surface:     #ffffff;
  --encre:       #17171a;
  --encre-doux:  #5b5b66;
  --bord:        #e3e1dc;
  --tier-a:      #c0392b;
  --tier-b:      #b7791f;
  --tier-c:      #5b6b7c;
  --accent:      #1f6feb;

  /* espace — échelle 4 */
  --e1: 4px;  --e2: 8px;  --e3: 12px; --e4: 16px;
  --e5: 24px; --e6: 32px; --e7: 48px; --e8: 64px;

  /* typographie */
  --f-titre:  "Iowan Old Style", "Palatino Linotype", Georgia, serif;
  --f-texte:  system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  --f-mono:   ui-monospace, "SF Mono", Menlo, monospace;

  /* rayons et ombres */
  --r1: 6px; --r2: 12px; --r3: 20px;
  --ombre: 0 1px 2px rgba(0,0,0,.06), 0 8px 24px rgba(0,0,0,.08);
}
@media (prefers-color-scheme: dark) {
  :root {
    --fond: #121213; --surface: #1b1b1d; --encre: #f2f1ee;
    --encre-doux: #a3a3ad; --bord: #2e2e33;
    --tier-a: #ff6b5a; --tier-b: #e0a33a; --tier-c: #8fa3b8;
  }
}
```

Aucune couleur en dur ailleurs que dans ce bloc. Le thème sombre suit le système.

## Layout

| Vueport | Catalogue | Carte | Fiche |
|---|---|---|---|
| < 720 px | 1 colonne, image 4:3 | carte `100dvh`, panneau bas 30/70 % | feuille plein écran |
| 720–1024 px | 2 colonnes | panneau bas 45 % | panneau latéral 420 px |
| > 1024 px | 3–4 colonnes | panneau latéral 320 px | panneau latéral 420 px |

Hauteur mobile : `height: 100dvh` avec `height: 100vh` en repli. Jamais `100vh` seul.
Sécurité iOS : `padding-bottom: env(safe-area-inset-bottom)` sur tout élément collé au bas.

## Les cinq états

Chaque vue qui charge quelque chose implémente ces cinq états, sans exception :

| État | Rendu |
|---|---|
| `vide` | message court + action possible |
| `chargement` | squelette au format final, animation lente (1,6 s), désactivée sous `prefers-reduced-motion` |
| `prêt` | contenu |
| `erreur` | cause lisible + bouton de reprise (jamais un code HTTP brut) |
| `hors ligne` | contenu depuis le cache + badge avec la date de version |

## Accessibilité

- Cibles tactiles ≥ 44 × 44 px, écart ≥ 8 px.
- Focus visible : `outline: 2px solid var(--accent); outline-offset: 2px`.
- Contraste ≥ 4,5:1 pour le texte, ≥ 3:1 pour les éléments d'interface.
- Aucun `user-scalable=no` : le zoom utilisateur reste possible.
- `aria-live="polite"` **throttlé à 1 s** sur les compteurs qui bougent (dashboard), sinon
  un lecteur d'écran lit 10 fois par seconde.
- Toute image a un `alt` ; les images purement décoratives ont `alt=""`.
- Le parcours complet doit être faisable au clavier, y compris l'arbitrage de la revue.

## Micro-typographie

- Ne pas couper un nombre de son unité (`37 USD` insécable).
- Espace fine insécable avant `:` `;` `!` `?` — usage français.
- Les coordonnées et les identifiants sont en `--f-mono`.
- Troncature des verbatims à 200 caractères, avec `…` réel, jamais une coupe au milieu d'un mot.

## Budgets

| Métrique | Cible |
|---|---|
| LCP catalogue (4G, mobile milieu de gamme) | < 2,5 s |
| Premier pixel carte | < 1,5 s |
| Fiche après `poi-full` chargé | < 300 ms |
| Poids première visite (hors tuiles) | < 400 Ko |
| Rendu | 60 fps au pan |
