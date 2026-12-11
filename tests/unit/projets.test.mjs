import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  ETATS,
  ecrireProjet,
  etatTuile,
  listerSlugs,
  lireProjet,
  peutLancer,
  resumeTuile,
  validerProjet,
} from '../../tools/projets.mjs';

const PROJET = {
  slug: 'cambodge',
  nom: 'Cambodge',
  pays_qid: 'Q424',
  bbox: [102.3, 10.4, 107.6, 14.7],
  langues: ['fr', 'en'],
};

const CERT = (lignes) => ({ complet: lignes.every((l) => l.ok), lignes });

test('une fiche complete est valide', () => {
  assert.equal(validerProjet(PROJET).ok, true);
});

test('une fiche sans bbox est refusee : le vivier serait mondial', () => {
  const v = validerProjet({ ...PROJET, bbox: undefined });
  assert.equal(v.ok, false);
  assert.match(v.erreurs.join(' '), /bbox/);
});

test('une bbox incoherente est refusee', () => {
  assert.equal(validerProjet({ ...PROJET, bbox: [107, 10, 102, 14] }).ok, false);
  assert.equal(validerProjet({ ...PROJET, bbox: [102, 10, 107, 95] }).ok, false);
});

test('un slug invalide est refuse', () => {
  assert.equal(validerProjet({ ...PROJET, slug: 'Cambodge!' }).ok, false);
  assert.equal(validerProjet({ ...PROJET, slug: 'a' }).ok, false);
});

test('un pays_qid invalide est refuse', () => {
  assert.equal(validerProjet({ ...PROJET, pays_qid: 'Cambodge' }).ok, false);
});

test('un projet sans langue est refuse', () => {
  assert.equal(validerProjet({ ...PROJET, langues: [] }).ok, false);
});

test('jamais lance : aucun etat, pas de manque', () => {
  const e = etatTuile({});
  assert.equal(e.etat, ETATS.JAMAIS);
  assert.deepEqual(e.manques, []);
});

test('en cours prime sur tout le reste', () => {
  assert.equal(etatTuile({ enCours: true, derniere: 'r1' }).etat, ETATS.EN_COURS);
});

test('un certificat absent n est pas un certificat vert', () => {
  assert.equal(etatTuile({ derniere: 'r1', certificat: null }).etat, ETATS.PARTIEL);
});

test('un certificat avec une ligne rouge bloquante est partiel, pas complet', () => {
  const cert = CERT([
    { libelle: 'UNESCO', ok: true, bloquant: true },
    { libelle: 'saturation', ok: false, bloquant: true },
  ]);
  const e = etatTuile({ derniere: 'r1', certificat: cert });
  assert.equal(e.etat, ETATS.PARTIEL);
  assert.deepEqual(e.manques, ['saturation']);
});

test('un certificat tout vert est complet', () => {
  const cert = CERT([
    { libelle: 'UNESCO', ok: true, bloquant: true },
    { libelle: 'images', ok: true, bloquant: false },
  ]);
  assert.equal(etatTuile({ derniere: 'r1', certificat: cert }).etat, ETATS.COMPLET);
});

test('une seule campagne active par projet', () => {
  assert.equal(peutLancer({ enCours: false }).ok, true);
  const refus = peutLancer({ enCours: true, pagesEnCours: 640 });
  assert.equal(refus.ok, false);
  assert.match(refus.raison, /640 pages/);
});

test('le resume d une tuile agrege etat, lieux et campagne', () => {
  const r = resumeTuile(PROJET, {
    campagnes: [{ id: 'r1', etat: 'termine', pages: 600 }],
    certificat: CERT([{ libelle: 'UNESCO', ok: true, bloquant: true }]),
    meta: { stats: { total: 1321, tiers: { A: 24, B: 79, C: 1218 } }, genere_le: '2026-12-11' },
  });
  assert.equal(r.etat, ETATS.COMPLET);
  assert.equal(r.nbPoi, 1321);
  assert.equal(r.campagne, 'r1');
  assert.equal(r.maj, '2026-12-11');
});

test('lister et relire un projet depuis le disque', () => {
  const racine = mkdtempSync(join(tmpdir(), 'projets-'));
  try {
    assert.deepEqual(listerSlugs(racine), []);
    ecrireProjet(racine, PROJET);
    assert.deepEqual(listerSlugs(racine), ['cambodge']);
    assert.equal(lireProjet(racine, 'cambodge').nom, 'Cambodge');
    assert.equal(lireProjet(racine, 'inconnu'), null);
  } finally {
    rmSync(racine, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------- états à trois niveaux

test('un manque non bloquant donne « complet · à enrichir », pas « partiel »', () => {
  const cert = {
    lignes: [
      { id: 'unesco', bloquant: true, ok: true },
      { id: 'images', bloquant: false, ok: false, libelle: 'Fiches A+B avec image attribuée' },
    ],
  };
  const e = etatTuile({ certificat: cert, derniere: 'run-1', nbPoi: 10 });
  assert.equal(e.etat, ETATS.A_ENRICHIR);
  assert.equal(e.manques.length, 1);
});

test('un bloquant rouge rend la tuile partielle meme si le reste est vert', () => {
  const cert = {
    lignes: [
      { id: 'notoriete', bloquant: true, ok: false, libelle: 'Entités notables du vivier publiées' },
      { id: 'images', bloquant: false, ok: true },
    ],
  };
  const e = etatTuile({ certificat: cert, derniere: 'run-1', nbPoi: 10 });
  assert.equal(e.etat, ETATS.PARTIEL);
});

test('la saturation n est plus bloquante : un corpus non converge ne degrade pas le label', () => {
  const cert = {
    lignes: [
      { id: 'unesco', bloquant: true, ok: true },
      { id: 'coordonnees', bloquant: true, ok: true },
      { id: 'saturation', bloquant: false, ok: false, libelle: 'Saturation du corpus' },
    ],
  };
  const e = etatTuile({ certificat: cert, derniere: 'run-1', nbPoi: 10 });
  assert.equal(e.etat, ETATS.A_ENRICHIR);
});
