import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  enumererPacks,
  estimerOctets,
  kmEnDegres,
  latVersTuile,
  lonVersTuile,
  MAX_PAR_PACK,
  MAX_TUILES_TELECHARGEMENT,
  tuilesAutour,
  tuilesBbox,
} from '../../build/tiles.mjs';

const CAMBODGE = [102.3, 10.4, 107.7, 14.8];

test('la conversion lon vers tuile est exacte', () => {
  assert.equal(lonVersTuile(-180, 0), 0);
  assert.equal(lonVersTuile(0, 0), 0);
  assert.equal(lonVersTuile(179.9, 0), 0);
  assert.equal(lonVersTuile(0, 1), 1);
  assert.equal(lonVersTuile(-180, 1), 0);
  assert.equal(lonVersTuile(0, 10), 512);
});

test('la conversion lat vers tuile place l equateur au milieu', () => {
  assert.equal(latVersTuile(0, 1), 1);
  assert.equal(latVersTuile(0, 2), 2);
  assert.equal(latVersTuile(85, 2), 0);
  assert.equal(latVersTuile(-85, 2), 3);
});

test('un bbox degenere donne une seule tuile', () => {
  assert.equal(tuilesBbox([0, 0, 0, 0], 5).length, 1);
});

test('le contexte pays reste sous 1400 tuiles', () => {
  let total = 0;
  const parZoom = [];
  for (let z = 6; z <= 11; z++) {
    const n = tuilesBbox(CAMBODGE, z).length;
    parZoom.push(`${z}:${n}`);
    total += n;
  }
  // mesuré : 4/9/20/72/238/864 — le zoom 11 domine
  assert.ok(total > 800 && total < 1400, `contexte mesuré : ${total} (${parZoom.join(' ')})`);
});

test('le buffer de 2 km couvre bien la zone demandee', () => {
  const { dlat, dlon } = kmEnDegres(2, 13.4);
  assert.ok(dlat > 0.017 && dlat < 0.019, String(dlat));
  assert.ok(dlon > 0.018 && dlon < 0.019, String(dlon));
  const tuiles = tuilesAutour([103.8667, 13.4125], 2, 14);
  assert.ok(tuiles.length >= 1 && tuiles.length <= 9, `${tuiles.length} tuiles`);
});

test('une destination de 300 POI tient en quelques paquets', () => {
  // grille régulière sur le Cambodge — cas réaliste d'une destination complète
  const points = [];
  for (let i = 0; i < 20; i++) {
    for (let j = 0; j < 15; j++) {
      points.push([102.5 + (i * 5) / 20, 10.6 + (j * 4) / 15]);
    }
  }
  assert.equal(points.length, 300);

  const { packs, total } = enumererPacks({
    bbox: CAMBODGE,
    groupes: [
      { points: points.slice(0, 40), zMax: 14, rayonKm: 2 },
      { points: points.slice(40), zMax: 13, rayonKm: 2 },
    ],
  });

  assert.ok(packs.length <= 3, `${packs.length} paquets : trop de téléchargements pour l'utilisateur`);
  assert.ok(total <= packs.length * MAX_PAR_PACK, `total ${total} pour ${packs.length} paquets`);
  for (const p of packs) {
    assert.ok(p.count <= MAX_PAR_PACK, `${p.id} : ${p.count} tuiles`);
    assert.ok(p.count <= MAX_TUILES_TELECHARGEMENT, `${p.id} dépasse le plafond du fournisseur`);
  }
});

test('le zoom 14 sur 300 POI depasserait le plafond', () => {
  // ce test documente pourquoi on différencie les tiers : sans cela, on sort des règles
  const points = [];
  for (let i = 0; i < 20; i++) {
    for (let j = 0; j < 15; j++) {
      points.push([102.5 + (i * 5) / 20, 10.6 + (j * 4) / 15]);
    }
  }
  const uniforme = enumererPacks({ bbox: CAMBODGE, points, zMax: 14, rayonKm: 2, maxParPack: 100000 });
  assert.ok(uniforme.total > 3000, `mesuré ${uniforme.total}`);
});

test('aucune tuile n est presente dans deux paquets', () => {
  const points = [];
  for (let i = 0; i < 40; i++) points.push([102.4 + i * 0.13, 10.5 + (i % 7) * 0.5]);
  const { packs } = enumererPacks({ bbox: CAMBODGE, points });
  const vues = new Set();
  for (const p of packs) {
    for (const t of p.tuiles) {
      assert.ok(!vues.has(t), `tuile ${t} en double dans ${p.id}`);
      vues.add(t);
    }
  }
});

test('les identifiants de tuile sont tries et bien formes', () => {
  const { packs } = enumererPacks({ bbox: CAMBODGE, points: [[103.8, 13.4]] });
  for (const p of packs) {
    assert.match(p.tuiles[0], /^[0-9]+\/[0-9]+\/[0-9]+$/);
    const zs = p.tuiles.map((t) => Number(t.split('/')[0]));
    assert.deepEqual(zs, [...zs].sort((a, b) => a - b));
  }
});

test('l enumeration est deterministe', () => {
  const points = [[103.8, 13.4], [104.9, 11.5], [102.9, 10.6]];
  const a = enumererPacks({ bbox: CAMBODGE, points });
  const b = enumererPacks({ bbox: CAMBODGE, points });
  assert.deepEqual(a, b);
});

test('l estimation de poids suit le nombre de tuiles', () => {
  const { packs } = enumererPacks({ bbox: [103, 13, 103.2, 13.2], points: [] });
  const estimes = estimerOctets(packs, 1000);
  for (const p of estimes) assert.equal(p.octets_estimes, p.count * 1000);
});
