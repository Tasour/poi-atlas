import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validerExtraction, MODELE } from '../../tools/ia.mjs';

const TEXTE =
  "Après Angkor, nous avons poussé jusqu'à Prasat Bakan, un temple isolé au nord du Tonlé Sap, puis à Koh Ker.";

test('un lieu avec un extrait exact est retenu', () => {
  const gardes = validerExtraction(
    { lieux: [{ nom: 'Prasat Bakan', extrait: 'Prasat Bakan, un temple isolé au nord du Tonlé Sap' }] },
    TEXTE,
    [],
  );
  assert.equal(gardes.length, 1);
  assert.equal(gardes[0].nom, 'Prasat Bakan');
});

test('un lieu invente est rejete : l extrait ne figure pas dans le texte', () => {
  const gardes = validerExtraction(
    { lieux: [{ nom: 'Prasat Angkor Borei', extrait: 'un temple du VIIe siècle près de Takeo' }] },
    TEXTE,
    [],
  );
  assert.deepEqual(gardes, [], 'sans extrait retrouvable, c’est une invention');
});

test('un extrait trop court ne prouve rien', () => {
  const gardes = validerExtraction({ lieux: [{ nom: 'Koh Ker', extrait: 'Koh Ker' }] }, TEXTE, []);
  assert.deepEqual(gardes, []);
});

test('un lieu deja connu du vivier est ignore', () => {
  const gardes = validerExtraction(
    { lieux: [{ nom: 'Angkor', extrait: "Après Angkor, nous avons poussé jusqu'à" }] },
    TEXTE,
    ['Angkor'],
  );
  assert.deepEqual(gardes, []);
});

test('une reponse mal formee ne produit rien plutot qu une erreur', () => {
  assert.deepEqual(validerExtraction(null, TEXTE, []), []);
  assert.deepEqual(validerExtraction({ lieux: 'aucun' }, TEXTE, []), []);
  assert.deepEqual(validerExtraction({ lieux: [null, {}, { nom: 'X' }] }, TEXTE, []), []);
});

test('un nom trop court ou trop long est ecarte', () => {
  assert.deepEqual(
    validerExtraction(
      {
        lieux: [
          { nom: 'ab', extrait: 'un temple isolé au nord' },
          { nom: 'x'.repeat(120), extrait: 'un temple isolé au nord' },
        ],
      },
      TEXTE,
      [],
    ),
    [],
  );
});

test('le modele par defaut est local et surchargeable par environnement', () => {
  assert.match(MODELE, /^[a-z0-9.:-]+$/i);
  assert.ok(MODELE.includes('qwen') || process.env.POI_ATLAS_MODELE, MODELE);
});
