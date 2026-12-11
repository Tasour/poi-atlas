/**
 * app/nouveau.js — créer un projet, puis lancer sa première collecte.
 *
 * Deux appels, deux échecs possibles et distincts : la fiche (409 si le slug existe) et la
 * campagne (409 si une collecte tourne déjà). On ne redirige que si les deux ont réussi —
 * sinon on perdrait le formulaire saisi pour un message d'erreur.
 */
import { monterNav } from './js/nav.mjs';

monterNav();

const $ = (s) => document.querySelector(s);
const erreur = (texte) => {
  const p = $('#erreur');
  p.hidden = !texte;
  p.textContent = texte ?? '';
};

// le slug se déduit du nom, sans accents ni espaces
const slugifier = (texte) =>
  texte
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);

let slugTouche = false;
$('#slug').addEventListener('input', () => {
  slugTouche = true;
});
$('#nom').addEventListener('input', (e) => {
  if (!slugTouche) $('#slug').value = slugifier(e.target.value);
});

$('#formulaire').addEventListener('submit', async (e) => {
  e.preventDefault();
  erreur(null);
  const bouton = $('#valider');
  bouton.disabled = true;
  bouton.textContent = 'Création…';

  const projet = {
    nom: $('#nom').value.trim(),
    slug: $('#slug').value.trim(),
    pays_qid: $('#pays_qid').value.trim().toUpperCase(),
    bbox: [
      Number($('#ouest').value),
      Number($('#sud').value),
      Number($('#est').value),
      Number($('#nord').value),
    ],
    langues: $('#langues')
      .value.split(',')
      .map((l) => l.trim().toLowerCase())
      .filter(Boolean),
    presets: {
      pages: Number($('#pages').value),
      profondeur: Number($('#profondeur').value),
      parDomaine: Number($('#parDomaine').value),
      delaiParHote: Number($('#delaiParHote').value),
      sources: [
        'wikidata',
        'overpass',
        'wikivoyage',
        ...($('#serp').checked ? ['serp'] : []),
      ],
      ia: $('#ia').checked,
    },
  };

  // le serveur nettoie le slug, mais le corriger en silence est surprenant : on refuse
  // et on dit pourquoi, avant tout appel réseau
  if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(projet.slug)) {
    erreur(
      'Identifiant invalide : minuscules, chiffres et tirets uniquement (2 à 41 caractères).',
    );
    bouton.disabled = false;
    bouton.textContent = 'Valider et lancer la collecte';
    return;
  }

  try {
    const creation = await fetch('/api/projets', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(projet),
    });
    const docCreation = await creation.json();
    if (!creation.ok) {
      erreur((docCreation.erreurs ?? [docCreation.erreur ?? `HTTP ${creation.status}`]).join(' · '));
      return;
    }

    bouton.textContent = 'Lancement de la collecte…';
    const lancement = await fetch('/campagne', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ slug: projet.slug, ...projet.presets }),
    });
    const docLancement = await lancement.json();
    if (!lancement.ok) {
      erreur(
        `Le projet est créé, mais la collecte n'a pas démarré : ${docLancement.erreur ?? lancement.status}`,
      );
      return;
    }

    location.href = `console/index.html?vue=apercu&run=${encodeURIComponent(docLancement.id)}`;
  } catch (e) {
    erreur(`Réseau : ${e.message}`);
  } finally {
    bouton.disabled = false;
    bouton.textContent = 'Valider et lancer la collecte';
  }
});
