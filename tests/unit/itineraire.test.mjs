import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PROFILS,
  VALEUR,
  frontierePareto,
  borneSuperieure,
  construireItineraire,
  trajet,
  valeurTotale,
} from '../../tools/itineraire.mjs';
import { CORRIDORS, HUBS, corridor, hubLePlusProche } from '../../tools/transport.mjs';

const P = (id, tier, cat, coord, i) => ({ id, nom: id, tier, cat, coord, i });
// POI groupés autour de l'aéroport : un itinéraire de 5 h ne peut pas couvrir un pays.
const POIS = [
  P('a1', 'A', 'temple', [104.90, 11.55], 0),
  P('a2', 'A', 'temple', [104.93, 11.57], 1),
  P('b1', 'B', 'musee', [104.95, 11.6], 2),
];
const matrices = {
  auto: [
    [null, { km: 5, s: 900 }, { km: 7, s: 1200 }],
    [{ km: 5, s: 900 }, null, { km: 6, s: 1000 }],
    [{ km: 7, s: 1200 }, { km: 6, s: 1000 }, null],
  ],
};
const entrees = [{ id: 'PNH', nom: 'Phnom Penh', coord: [104.84, 11.54], i: 0 }];

test('le profil economique preferera le bus au taxi sur un long trajet', () => {
  const hubs = Object.assign((c) => hubLePlusProche(c), { corridor });
  const a = { coord: [103.8667, 13.3622] }; // Siem Reap
  const b = { coord: [104.9282, 11.5564] }; // Phnom Penh
  const eco = trajet(a, b, { profil: 'economique', matrices: {}, hubs });
  assert.match(eco.mode, /bus/, eco.mode);
  assert.ok(eco.usd < 40, `${eco.usd} $`);
});

test('le profil rapide prend l avion quand la liaison existe', () => {
  const hubs = Object.assign((c) => hubLePlusProche(c), { corridor });
  const a = { coord: [103.8667, 13.3622] };
  const b = { coord: [104.9282, 11.5564] };
  const rapide = trajet(a, b, { profil: 'rapide', matrices: {}, hubs });
  assert.match(rapide.mode, /avion/, rapide.mode);
});

test('un trajet court utilise la matrice mesurée, pas une estimation', () => {
  const t = trajet(POIS[0], POIS[1], { profil: 'rapide', matrices });
  assert.equal(t.mode, 'auto');
  assert.equal(t.km, 5);
  assert.equal(t.source, 'Valhalla (mesuré)');
});

test('la borne superieure est optimiste par construction', () => {
  const borne = borneSuperieure({ pois: POIS, jours: 1, heuresJour: 9 });
  const total = valeurTotale(POIS);
  assert.ok(borne <= total, `${borne} > ${total}`);
  assert.ok(borne > 0);
});

test('l itineraire respecte le budget de jours', () => {
  const it = construireItineraire({
    pois: POIS,
    entrees,
    sorties: entrees,
    jours: 1,
    heuresJour: 4,
    profil: 'rapide',
    matrices,
  });
  assert.ok(it.total.temps_h <= 4 + 0.01, `${it.total.temps_h} h pour 4 h de budget`);
  assert.ok(it.total.etapes <= POIS.length);
});

test('les A passent avant les B quand le budget est serre', () => {
  const it = construireItineraire({
    pois: POIS,
    entrees,
    sorties: entrees,
    jours: 1,
    heuresJour: 7,
    profil: 'rapide',
    matrices,
  });
  const tiers = it.etapes.map((e) => e.tier);
  assert.ok(tiers.length > 0, 'aucune étape : budget mal calibré');
  // les A sont une contrainte : on ne peut pas avoir un A abandonné ET un B visité.
  // L'ordre interne importe peu — un B inséré entre deux A ne vole la place de personne.
  const aManquants = it.non_visites.filter((p) => p.tier === 'A').length;
  const bVisites = tiers.filter((t) => t === 'B').length;
  assert.ok(aManquants === 0 || bVisites === 0, `${aManquants} A abandonnés mais ${bVisites} B visités`);
});

test('un itineraire infaisable ne depasse pas son budget', () => {
  // 1 h de budget, tout à 300 km : la seule réponse honnête est « rien »
  const loin = [
    P('x', 'A', 'temple', [103.86, 13.41], 0),
  ];
  const m = { auto: [[{ km: 320, s: 13200 }]] };
  const it = construireItineraire({
    pois: loin,
    entrees,
    sorties: entrees,
    jours: 1,
    heuresJour: 1,
    profil: 'rapide',
    matrices: m,
  });
  assert.equal(it.total.etapes, 0);
  assert.equal(it.non_visites.length, 1);
});

test('plus de jours ne peut pas couvrir moins', () => {
  const court = construireItineraire({ pois: POIS, entrees, sorties: entrees, jours: 1, heuresJour: 9, profil: 'rapide', matrices });
  const long = construireItineraire({ pois: POIS, entrees, sorties: entrees, jours: 4, heuresJour: 9, profil: 'rapide', matrices });
  assert.ok(long.total.A + long.total.B >= court.total.A + court.total.B);
});

test('les corridors sont declares avec leur source et leur confiance', () => {
  assert.ok(CORRIDORS.length >= 10);
  for (const c of CORRIDORS) {
    assert.ok(c.source && c.source.length > 10, `${c.de}>${c.vers} sans source`);
    assert.ok(['moyenne', 'faible'].includes(c.confiance));
    assert.ok(c.h[0] <= c.h[1] && c.usd[0] <= c.usd[1]);
  }
});

test('les quatre profils sont declares avec une valeur du temps', () => {
  assert.deepEqual(Object.keys(PROFILS).sort(), ['aventure', 'confort', 'economique', 'rapide']);
  for (const p of Object.values(PROFILS)) assert.ok(p.usdParHeure > 0);
  assert.ok(PROFILS.rapide.usdParHeure > PROFILS.economique.usdParHeure);
});

test('la valeur d un A vaut plus que celle d un B', () => {
  assert.ok(VALEUR.A > VALEUR.B);
});

test('les hubs et aeroports sont dans le pays', () => {
  for (const h of HUBS) {
    const [lon, lat] = h.coord;
    assert.ok(lon > 102 && lon < 108 && lat > 10 && lat < 15, `${h.nom} hors Cambodge`);
  }
});

test('la frontiere de Pareto ne garde que les plans non domines', () => {
  const resultats = {
    rapide: {
      courbe: [
        { jours: 5, couverture: 40, usd: 300, A: 5, B: 5, km: 100, temps_h: 40 },
        { jours: 10, couverture: 80, usd: 700, A: 20, B: 20, km: 300, temps_h: 80 },
        { jours: 20, couverture: 100, usd: 1400, A: 23, B: 71, km: 600, temps_h: 160 },
      ],
    },
    economique: {
      courbe: [
        { jours: 10, couverture: 70, usd: 400, A: 18, B: 18, km: 350, temps_h: 90 },
        { jours: 25, couverture: 100, usd: 900, A: 23, B: 71, km: 700, temps_h: 200 },
      ],
    },
  };
  const f = frontierePareto(resultats, POIS);
  const cles = f.map((p) => `${p.couverture}/${p.jours}/${p.usd}`);
  // 100 % en 20 j à 1 400 $ et 100 % en 25 j à 900 $ ne se dominent pas : plus de jours
  // contre moins d'argent. Les deux restent, et c'est le sens de la frontière.
  assert.ok(cles.includes('100/20/1400'), cles.join(' | '));
  assert.ok(cles.includes('100/25/900'), cles.join(' | '));
  // en revanche un plan strictement moins couvrant et plus cher disparaît
  const domines = [
    { profil: 'x', jours: 10, couverture: 70, usd: 900, A: 5, B: 5, km: 1, temps_h: 1 },
  ];
  const g = frontierePareto({ x: { courbe: domines } }, POIS);
  assert.equal(g.length, 1);
});

test('un plan complet est marque complet, un plan partiel annonce ses manquants', () => {
  const resultats = {
    rapide: {
      courbe: [
        { jours: 20, couverture: 100, usd: 900, A: 3, B: 0, km: 500, temps_h: 150 },
        { jours: 2, couverture: 30, usd: 100, A: 1, B: 0, km: 80, temps_h: 18 },
      ],
    },
  };
  const f = frontierePareto(resultats, POIS);
  const complet = f.find((p) => p.complet);
  const partiel = f.find((p) => !p.complet);
  assert.ok(complet, 'aucun plan complet');
  assert.equal(complet.manquants, 0);
  assert.ok(partiel.manquants > 0);
});

test('un mode hors bornes n est jamais propose', () => {
  // mesuré en production : « taxi · 300 km » et « à pied · 100 km » dans les plans publiés
  const a = { coord: [104.9, 11.5], i: -1 };
  const b = { coord: [104.9, 12.6], i: -1 }; // ~122 km
  const t = trajet(a, b, { profil: 'aventure' }); // aventure : vélo, marche, bus, bateau
  assert.notEqual(t.mode, 'pedestrian', '122 km à pied ne doit pas être proposé');
  assert.notEqual(t.mode, 'bicycle', '122 km à vélo ne doit pas être proposé');
  // faute de mode viable, le segment est déclaré non routable plutôt qu'estimé en taxi
  assert.equal(t.mode, 'non_routable');
  assert.equal(t.nonRoutable, true);
});

test('un trajet court reste faisable a pied, un trajet long en avion', () => {
  const court = trajet({ coord: [104.9, 11.5] }, { coord: [104.92, 11.51] }, { profil: 'aventure' });
  assert.equal(court.nonRoutable, undefined, 'un trajet de 2 km doit rester possible');
  const long = trajet({ coord: [104.9, 11.5] }, { coord: [100.5, 13.7] }, { profil: 'rapide' });
  assert.equal(long.mode, 'non_routable', 'sans matrice ni corridor, aucun mode ne s’invente');
});

test('deux zones non reliees par la route proposent un vol, pas une droite en voiture', () => {
  // Bornéo et la péninsule malaise : aucune route entre elles. Sans composantes, le solveur
  // produisait un segment non routable ; avec, il propose le vol qui existe réellement.
  const borneo = { coord: [116.0735, 5.9804], comp: 7 };
  const peninsule = { coord: [101.6869, 3.139], comp: 3 };
  const t = trajet(borneo, peninsule, { profil: 'rapide' });
  assert.equal(t.mode, 'avion');
  assert.match(t.source, /non reliées par la route/);
  assert.ok(t.h > 2 && t.h < 12, `durée de vol plausible : ${t.h}`);
});
