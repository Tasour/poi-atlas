import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extraireListings, parametres } from '../../tools/wikivoyage.mjs';

const BLOC = `== Voir ==
* {{voir
| nom=[[Angkor]] | alt= | url= | email=
| latitude=13.4125 | longitude=103.8667
| description=C'est le site archéologique.
}}
* {{voir
| nom=Les artisans d'Angkor
| description=Atelier de sculpture.
}}
* {{faire
| nom=Balade à vélo
}}`;

test('un modele voir est decoupe en parametres nommes', () => {
  const p = parametres(`* {{voir
| nom=[[Angkor]] | alt= | url= | email=
| latitude=13.4125 | longitude=103.8667
| description=Texte.}}`);
  assert.equal(p.nom, 'Angkor');
  assert.equal(p.latitude, '13.4125');
  assert.equal(p.description, 'Texte.');
  assert.equal(p.alt, undefined, 'un paramètre vide ne doit pas exister');
});

test('un lien wiki devient du texte lisible', () => {
  const p = parametres('{{voir\n| nom=[[Temple de Preah Vihear|Preah Vihear]]\n}}');
  assert.equal(p.nom, 'Preah Vihear');
});

test('les listings sans nom sont ignores', () => {
  const l = extraireListings('{{voir\n| description=sans nom\n}}');
  assert.deepEqual(l, []);
});

test('voir et faire sont distingues, avec coordonnees quand elles existent', () => {
  const l = extraireListings(BLOC, 'Siem_Reap', 'fr');
  assert.equal(l.length, 3);
  assert.equal(l[0].nom, 'Angkor');
  assert.equal(l[0].type, 'voir');
  assert.equal(l[0].lat, 13.4125);
  assert.equal(l[0].lon, 103.8667);
  assert.equal(l[2].type, 'faire');
  assert.equal(l[1].lat, null, 'sans coordonnée, on ne devine pas');
});

test('une coordonnee absente ou vide ne devient pas zero', () => {
  const l = extraireListings('{{voir\n| nom=Test\n| latitude=\n| longitude=\n}}');
  assert.equal(l[0].lat, null);
  assert.equal(l[0].lon, null);
});
