import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COULEURS_OM, description, entreesKmz, kml, placemark, premierePhrase, styleOm } from '../../build/kmz.mjs';

const poi = {
  id: 'Q43473',
  nom: 'Angkor Vat',
  cat: 'temple',
  tier: 'A',
  score: 7.4,
  foule: 'très fréquenté',
  coord: [103.8667, 13.4125],
  unesco: true,
  resume:
    "Angkor Vat est le plus grand temple du complexe monumental d'Angkor, au Cambodge. " +
    "Il fut construit par le roi khmer Suryavarman II au début du XIIe siècle.",
  pourquoi: 'Le plus grand complexe religieux du monde.',
  pratique: { duree: '3h–demi-journée', tarif: '37 USD', horaires: '05:00–18:00' },
  province: 'Siem Reap',
  verbatims: [{ txt: 'Le lever de soleil vaut le réveil à 4h.', src: 'reddit.com/r/cambodia', date: '2025-11', lang: 'fr' }],
  media_src: { commons_fichier: 'a.jpg', auteur: 'Bjørn', licence: 'CC BY-SA 4.0', source: 'https://commons.wikimedia.org/x' },
  liens: { wikipedia: 'https://fr.wikipedia.org/wiki/Angkor_Vat?x=1&y=2' },
};

test('la premiere phrase respecte la limite et la ponctuation', () => {
  // un texte plus court que la limite est renvoyé tel quel
  assert.equal(premierePhrase('Un. Deux. Trois.', 180), 'Un. Deux. Trois.');
  // une phrase longue : on coupe après le point, pas au milieu
  const deux = premierePhrase(
    "Angkor Vat est le plus grand temple du complexe monumental d'Angkor, au Cambodge, réparti sur un site de 162,6 hectares. Il fut construit par Suryavarman II.",
    180,
  );
  assert.ok(deux.endsWith('.'));
  assert.ok(deux.length <= 180);
  // ni phrase longue ni espace : on tronque avec une ellipse
  const long = premierePhrase('mot '.repeat(100), 60);
  assert.ok(long.length <= 61, String(long.length));
  assert.ok(long.endsWith('…'));
  assert.equal(premierePhrase(null), '');
});

test('la description porte les elements de decision', () => {
  const d = description(poi);
  assert.match(d, /plus grand temple/);
  assert.match(d, /Tier A/);
  assert.match(d, /37 USD/);
  assert.match(d, /Siem Reap/);
  assert.match(d, /UNESCO/);
  assert.match(d, /reddit\.com/);
  assert.match(d, /CC BY-SA 4\.0/);
  // 7 blocs maximum : lisible dans une fiche Organic Maps
  assert.ok(d.split('\n').length <= 7, String(d.split('\n').length));
});

test('le xml echappe les caracteres dangereux', () => {
  const p = placemark({ ...poi, nom: 'Tom & Jerry <script>' });
  assert.match(p, /Tom &amp; Jerry &lt;script&gt;/);
  assert.ok(!p.includes('<script>'));
});

test('le cdata ne peut pas etre ferme par le contenu', () => {
  const p = placemark({ ...poi, resume: 'texte ]]> fermeture prématurée' });
  assert.ok(!p.includes(']]>fermeture'));
  assert.match(p, /\]\] >/);
});

test('un poi sans coordonnee ne produit pas de point', () => {
  const { coord, ...sansCoord } = poi;
  const p = placemark(sansCoord);
  assert.ok(!p.includes('<Point>'));
  assert.match(p, /<Placemark>/);
});

test('le kml est bien forme et porte le nom du document', () => {
  const doc = kml({ nom: 'Immanquables', pois: [poi] });
  assert.match(doc, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
  assert.match(doc, /<kml xmlns="http:\/\/www\.opengis\.net\/kml\/2\.2" xmlns:gx="/);
  assert.match(doc, /<name>Immanquables<\/name>/);
  // le nom de la liste, au format lu par Organic Maps (Document > ExtendedData > mwm:name)
  assert.match(doc, /<mwm:name><mwm:lang code="default">Immanquables<\/mwm:lang><\/mwm:name>/);
  assert.equal((doc.match(/<Placemark>/g) ?? []).length, 1);
  assert.match(doc, /<coordinates>103\.8667,13\.4125,0<\/coordinates>/);
});

test('les couleurs viennent de la table d Organic Maps', () => {
  // valeurs AABBGGRR lues dans libs/kml/serdes.cpp et dans la table du mainteneur
  assert.deepEqual(COULEURS_OM.A, { id: 'placemark-red', abgr: 'FF231BE5' });
  assert.deepEqual(COULEURS_OM.B, { id: 'placemark-orange', abgr: 'FF0096FF' });
  assert.deepEqual(COULEURS_OM.C, { id: 'placemark-bluegray', abgr: 'FF807359' });
});

test('un style declare la couleur, l icone officielle et le bon ordre de canaux', () => {
  const style = styleOm('A');
  assert.match(style, /<Style id="placemark-red">/);
  assert.match(style, /<color>FF231BE5<\/color>/);
  assert.match(style, /<href>https:\/\/omaps\.app\/placemarks\/placemark-red\.png<\/href>/);
  assert.equal(styleOm('inconnu'), '');
});

test('chaque marqueur reference le style de son tier', () => {
  const doc = kml({ nom: 'Immanquables', pois: [poi, { ...poi, id: 'Q2', tier: 'B' }, { ...poi, id: 'Q3', tier: 'C' }] });
  assert.match(doc, /<styleUrl>#placemark-red<\/styleUrl>/);
  assert.match(doc, /<styleUrl>#placemark-orange<\/styleUrl>/);
  assert.match(doc, /<styleUrl>#placemark-bluegray<\/styleUrl>/);
  // un style par couleur utilisée, pas un par marqueur
  assert.equal((doc.match(/<Style id=/g) ?? []).length, 3);
});

test('le kmz produit une liste par tier non vide', () => {
  const a = { ...poi, id: 'A1', tier: 'A' };
  const b = { ...poi, id: 'B1', tier: 'B', coord: [103.9, 13.4] };
  const entrees = entreesKmz([a, b]);
  assert.deepEqual(
    entrees.map((e) => e.nom),
    ['01-Immanquables.kml', '02-A-voir.kml'],
  );
  const texte = new TextDecoder().decode(entrees[1].data);
  assert.match(texte, /<name>A voir<\/name>/);
  assert.equal(entreesKmz([{ ...poi, tier: 'C' }]).length, 1);
});
