import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculerCertificat } from '../../scripts/certificat.mjs';

const POI = (nom, extra = {}) => ({ id: 'Q1', nom, tier: 'A', coord: [104, 12], media_src: { auteur: 'x', licence: 'CC0', source: 'https://a', commons_fichier: 'f.jpg' }, ...extra });
const master = (pois) => ({ destination: { slug: 'cambodge' }, pois });

test('le certificat nomme la langue du corpus', () => {
  const sans = calculerCertificat({ master: master([]), pool: { entites: [] } });
  const ligneSans = sans.angles_morts.find((a) => a.id === 'langues');
  assert.match(ligneSans.libelle, /français et anglais seulement/);

  const avec = calculerCertificat({ master: master([]), pool: { entites: [] }, khmer: { articles: 89 } });
  const ligneAvec = avec.angles_morts.find((a) => a.id === 'langues');
  assert.match(ligneAvec.libelle, /khmer/);
  assert.equal(ligneAvec.valeur, 89);
});

test('deux graphies du meme lieu ne comptent pas double', () => {
  // អង្គរវត្ត et Angkor Vat sont le même identifiant : un seul lieu
  const cert = calculerCertificat({
    master: master([POI('Angkor Vat'), POI('Angkor Vat', { id: 'Q1' })]),
    pool: {
      entites: [
        { id: 'Q1', nom: 'Angkor Vat', alias: ['អង្គរវត្ត'], statut: 'admis', coord: [104, 12], sources: ['wikidata'], sitelinks: 140 },
      ],
    },
    saturation: { gain: 0.1, fenetre: 500 },
  });
  const notables = cert.lignes.find((x) => x.id === 'notoriete');
  assert.equal(notables.valeur, '1/1', 'une entité, pas deux');
});
