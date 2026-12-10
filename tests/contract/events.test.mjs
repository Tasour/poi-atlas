import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Journal, idDeRun } from '../../tools/events.mjs';
import { lancerRun } from '../../tools/runner.mjs';
import { projeter } from '../../app/js/projection.mjs';

const dossier = () => mkdtempSync(join(tmpdir(), 'poi-atlas-runs-'));

test('le journal accepte un evenement conforme et l ecrit', () => {
  const tmp = dossier();
  try {
    const j = new Journal({ fichier: join(tmp, 'events.jsonl') });
    j.run = 'test-1';
    j.ecrire({ t: 'run.start', le: new Date().toISOString(), slug: 'cambodge', etages: ['pool'] });
    const lignes = readFileSync(join(tmp, 'events.jsonl'), 'utf8').trim().split('\n');
    assert.equal(lignes.length, 1);
    const relu = JSON.parse(lignes[0]);
    assert.equal(relu.t, 'run.start');
    assert.equal(relu.run, 'test-1', 'le run est ajouté automatiquement');
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('un evenement invalide est refuse et n est pas ecrit', () => {
  const tmp = dossier();
  try {
    const j = new Journal({ fichier: join(tmp, 'events.jsonl') });
    const cas = [
      { t: 'run.start', le: new Date().toISOString(), slug: 'Cambodge!', etages: ['pool'] },
      { t: 'stage.start', le: new Date().toISOString(), etage: 'pool' }, // total manquant
      { t: 'item.done', le: new Date().toISOString(), etage: 'pool', id: 'a', ms: -5, statut: 'ok' },
      // 0 est admis (aucune réponse HTTP) mais pas un statut hors bornes
      { t: 'item.error', le: new Date().toISOString(), etage: 'pool', id: 'a', statut: 700, message: 'x' },
      { t: 'item.error', le: new Date().toISOString(), etage: 'pool', id: 'a', statut: -1, message: 'x' },
      { t: 'log', le: 'hier', niveau: 'info', msg: 'x' },
      { t: 'log', le: new Date().toISOString(), niveau: 'catastrophe', msg: 'x' },
    ];
    for (const mauvais of cas) {
      assert.throws(() => j.ecrire(mauvais), /invalide/, JSON.stringify(mauvais));
    }
    assert.equal(existsSync(join(tmp, 'events.jsonl')), false, 'aucune ligne ne doit être écrite');
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('le journal diffuse a ses abonnes et se desabonne proprement', () => {
  const tmp = dossier();
  try {
    const j = new Journal({ fichier: join(tmp, 'events.jsonl'), valider: false });
    j.run = 'test-2';
    const vus = [];
    const off = j.abonner((e, seq) => vus.push([e.t, seq]));
    j.ecrire({ t: 'log', le: new Date().toISOString(), niveau: 'info', msg: 'un' });
    j.ecrire({ t: 'log', le: new Date().toISOString(), niveau: 'info', msg: 'deux' });
    off();
    j.ecrire({ t: 'log', le: new Date().toISOString(), niveau: 'info', msg: 'trois' });
    assert.deepEqual(vus, [
      ['log', 1],
      ['log', 2],
    ]);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('relire reprend apres une sequence donnee', () => {
  const tmp = dossier();
  try {
    const j = new Journal({ fichier: join(tmp, 'events.jsonl'), valider: false });
    j.run = 'test-3';
    for (const n of ['a', 'b', 'c']) {
      j.ecrire({ t: 'log', le: new Date().toISOString(), niveau: 'info', msg: n });
    }
    assert.deepEqual(
      j.relire(2).map((e) => e.msg),
      ['c'],
    );
    assert.equal(j.relire(0).length, 3);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('un run simule produit un journal valide et une projection coherente', async () => {
  const tmp = dossier();
  try {
    const { id, fichier } = await lancerRun({
      racine: tmp,
      slug: 'cambodge',
      graine: 3,
      volume: 0.1,
      acceleration: 5000,
    });
    const lignes = readFileSync(fichier, 'utf8').trim().split('\n');
    assert.ok(lignes.length > 50, `${lignes.length} événements`);

    const evenements = lignes.map((l) => JSON.parse(l));
    const etat = projeter(evenements);
    assert.equal(etat.run.id, id);
    assert.equal(etat.run.etat, 'terminé');
    assert.equal(etat.etages.length, 10);
    assert.ok(etat.compteurs.pages > 0);
    assert.equal(etat.etages.at(-1).etat, 'terminé');
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('un run rejoue a la meme graine redonne les memes evenements', async () => {
  // un dossier par run : le journal est append-only, deux runs sur le même identifiant
  // s'ajouteraient au lieu de se comparer
  const lire = async (graine) => {
    const tmp = dossier();
    try {
      const { fichier } = await lancerRun({
        racine: tmp,
        slug: 'cambodge',
        graine,
        volume: 0.06,
        acceleration: 5000,
      });
      // les horodatages diffèrent : on compare la structure
      return readFileSync(fichier, 'utf8')
        .trim()
        .split('\n')
        .map((l) => {
          const e = JSON.parse(l);
          delete e.le;
          delete e.ms;
          delete e.run;
          delete e.msg; // le message de démarrage contient l'identifiant, qui porte l'heure
          return JSON.stringify(e);
        });
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  };
  const a = await lire(11);
  const b = await lire(11);
  const c = await lire(12);
  assert.deepEqual(a, b, 'même graine, même run');
  assert.notDeepEqual(a, c, 'graine différente, run différent');
});

test('l identifiant de run est trieable et lisible', () => {
  const id = idDeRun('cambodge', new Date(Date.UTC(2026, 11, 10, 11, 45, 30)));
  assert.equal(id, '20261210T114530-cambodge');
  assert.ok(idDeRun('laos', new Date(Date.UTC(2026, 11, 11))) > id);
});
