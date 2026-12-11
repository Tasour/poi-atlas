/**
 * app/nouveau.js — un seul champ, le reste déduit.
 *
 * « Malaisie » → Q833, bbox réelle (Nominatim), langues (Wikidata), slug. Le formulaire
 * complet reste accessible derrière « Modifier », parce qu'une déduction ratée ne doit
 * jamais bloquer la création d'un projet.
 */
import { monterNav } from './js/nav.mjs';

monterNav();

const $ = (s) => document.querySelector(s);
const form = $('#form');
const nom = $('#nom');
const resume = $('#resume');
const erreurEl = $('#erreur');
const bouton = $('#valider');
const avance = $('#avance');

let deduit = null;
let minuteur = null;

const erreur = (texte) => {
  erreurEl.hidden = !texte;
  erreurEl.textContent = texte ?? '';
};

const remplirAvance = (d) => {
  $('#slug').value = d.slug ?? '';
  $('#qid').value = d.pays_qid ?? '';
  $('#langues').value = (d.langues ?? []).join(', ');
  const [ouest, sud, est, nord] = d.bbox ?? [];
  $('#ouest').value = ouest ?? '';
  $('#sud').value = sud ?? '';
  $('#est').value = est ?? '';
  $('#nord').value = nord ?? '';
};

async function resoudre(texte) {
  const r = await fetch('/api/resoudre', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ nom: texte }),
  });
  const d = await r.json();
  if (!r.ok || !d.ok) {
    bouton.disabled = true;
    avance.hidden = true;
    resume.textContent = '';
    erreur(
      d.raison
        ? `Impossible de déduire : ${d.raison}. Utilise un autre nom, ou vérifie le pilotage local.`
        : 'Résolution indisponible : le pilotage local doit être actif pour interroger Wikidata.',
    );
    return;
  }

  erreur(null);
  deduit = d;
  remplirAvance(d);
  avance.hidden = false;
  bouton.disabled = false;

  const [ouest, sud, est, nord] = d.bbox;
  resume.textContent =
    `✓ ${d.nom} · ${d.pays_qid} · ` +
    `${ouest.toFixed(1)}–${est.toFixed(1)} E / ${sud.toFixed(1)}–${nord.toFixed(1)} N · ` +
    `${d.langues.join(', ')}`;
}

nom.addEventListener('input', () => {
  clearTimeout(minuteur);
  bouton.disabled = true;
  erreur(null);
  const texte = nom.value.trim();
  if (texte.length < 2) {
    resume.textContent = '';
    avance.hidden = true;
    return;
  }
  resume.textContent = 'Recherche…';
  // une résolution par pause de saisie : deux sources interrogées, on ne les martèle pas
  minuteur = setTimeout(() => resoudre(texte).catch((e) => erreur(`Réseau : ${e.message}`)), 500);
});

form.addEventListener('submit', async (evenement) => {
  evenement.preventDefault();
  if (!deduit) return;
  bouton.disabled = true;
  bouton.textContent = 'Création…';

  const projet = {
    nom: deduit.nom,
    slug: $('#slug').value || deduit.slug,
    pays_qid: $('#qid').value || deduit.pays_qid,
    nom_en: deduit.nom_en,
    langues: $('#langues').value
      .split(',')
      .map((l) => l.trim())
      .filter(Boolean),
    bbox: [
      Number($('#ouest').value),
      Number($('#sud').value),
      Number($('#est').value),
      Number($('#nord').value),
    ],
  };

  try {
    const creation = await fetch('/api/projets', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(projet),
    });
    const d = await creation.json();
    if (!creation.ok) {
      erreur(`Création refusée : ${d.erreurs?.join(' · ') ?? d.erreur ?? creation.status}`);
      return;
    }

    const campagne = await fetch('/campagne', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ slug: projet.slug, pages: 6000, profondeur: 2 }),
    });
    const c = await campagne.json();
    if (!campagne.ok) {
      erreur(`Projet créé, mais collecte refusée : ${c.erreur ?? campagne.status}`);
      return;
    }
    location.href = `console/index.html?vue=apercu&run=${encodeURIComponent(c.id)}`;
  } catch (e) {
    erreur(`Réseau : ${e.message}`);
  } finally {
    bouton.disabled = false;
    bouton.textContent = 'Valider et lancer la collecte';
  }
});
