import test from 'node:test';
import assert from 'node:assert/strict';
import {
  haversine, distanceSegment, auCouloir, selectionner, decouperJours,
  allouer, dateFr, ajouterJours,
} from '../../tools/voyage.mjs';

const KL = [101.6869, 3.139];
const BKK = [100.5018, 13.7563];

test('la distance au couloir est nulle sur la ligne et croit avec l ecart', () => {
  const ligne = [KL, BKK];
  const milieu = [(KL[0] + BKK[0]) / 2, (KL[1] + BKK[1]) / 2];
  assert.ok(auCouloir(milieu, ligne).distance_km < 1);
  const ecarte = [milieu[0] + 1, milieu[1]];
  const d = auCouloir(ecarte, ligne).distance_km;
  assert.ok(d > 80 && d < 130, `attendu ~111 km, obtenu ${d.toFixed(1)}`);
});

test('la distance point-segment ne depend pas du sens du segment', () => {
  const p = [101.0, 5.0];
  const a = distanceSegment(p, KL, BKK);
  const b = distanceSegment(p, BKK, KL);
  assert.ok(Math.abs(a - b) < 0.001);
});

test('les A sont toujours retenus, les B seulement dans le rayon d un A', () => {
  const ligne = [KL, BKK];
  const A = { id: 'a1', nom: 'Temple A', tier: 'A', coord: [100.5, 13.75] };
  const Bproche = { id: 'b1', nom: 'B proche', tier: 'B', coord: [100.55, 13.80] };
  const Bloin = { id: 'b2', nom: 'B lointain', tier: 'B', coord: [100.9, 15.5] };
  const C = { id: 'c1', nom: 'C', tier: 'C', coord: [100.5, 13.75] };
  const { retenus } = selectionner([A, Bproche, Bloin, C], ligne, { couloirKm: 100, rayonA: 50, detourA: 5 });
  const ids = retenus.map((p) => p.id);
  assert.ok(ids.includes('a1'), 'un A du couloir est toujours retenu');
  assert.ok(ids.includes('b1'), 'un B à 7 km d\'un A est retenu');
  assert.ok(!ids.includes('b2'), 'un B à 200 km n\'est pas retenu');
  assert.ok(!ids.includes('c1'), 'un C n\'est jamais retenu par défaut');
});

test('un B hors du rayon et hors du chemin n est pas retenu', () => {
  const ligne = [KL, BKK];
  const A1 = { id: 'a1', nom: 'A1', tier: 'A', coord: [100.5, 6.0] };
  const A2 = { id: 'a2', nom: 'A2', tier: 'A', coord: [100.5, 12.0] };
  const Bloin = { id: 'b1', nom: 'B loin', tier: 'B', coord: [101.6, 9.0] };
  const { retenus } = selectionner([A1, A2, Bloin], ligne, { couloirKm: 200, rayonA: 50, detourA: 5 });
  assert.equal(retenus.filter((p) => p.id === 'b1').length, 0);
});

test('le planning ne depasse pas le nombre de jours disponibles', () => {
  const pois = Array.from({ length: 12 }, (_, i) => ({
    id: `p${i}`, nom: `Lieu ${i}`, tier: 'A', coord: [100.5 + i * 0.05, 13.7],
  }));
  const jours = decouperJours(pois, { depart: [100.4, 13.7] });
  assert.ok(jours.length > 0);
  for (const j of jours) assert.ok(j.h <= 9.0001, `journée de ${j.h.toFixed(1)} h`);
});

test('chaque journee porte sa date reelle', () => {
  assert.equal(dateFr('2027-01-03'), 'dim. 3 janv.');
  assert.equal(dateFr('2027-02-04'), 'jeu. 4 févr.');
  assert.equal(ajouterJours('2027-01-31', 1), '2027-02-01');
  assert.equal(ajouterJours('2027-12-31', 1), '2028-01-01');
});

test('l allocation separe transit, vol, repos et visites', () => {
  const a = allouer({ joursTotal: 33, transitJours: 2, volJours: 1, reposTousLes: 7 });
  assert.equal(a.repos, 4);
  assert.equal(a.visites, 26);
  assert.equal(a.visites + a.repos + a.transitJours + a.volJours, 33);
});

test('le catalogue de voyages porte les champs de la tuile', async () => {
  const fs = await import('node:fs');
  const cat = JSON.parse(fs.readFileSync(new URL('../../data/voyages.json', import.meta.url), 'utf8'));
  assert.ok(Array.isArray(cat.voyages));
  for (const v of cat.voyages) {
    for (const champ of ['slug', 'titre', 'date_debut', 'date_fin', 'jours', 'pays', 'a_couverts', 'a_total']) {
      assert.ok(v[champ] !== undefined, `${v.slug} : champ ${champ} manquant`);
    }
    assert.ok(v.jours > 0);
    assert.ok(v.a_couverts <= v.a_total);
    assert.ok(!Number.isNaN(Date.parse(v.date_debut)));
  }
});

test('la distance haversine de reference est juste', () => {
  const d = haversine(KL, BKK);
  assert.ok(d > 1180 && d < 1250, `KL→Bangkok attendu ~1215 km, obtenu ${d.toFixed(0)}`);
});
