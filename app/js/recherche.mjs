/**
 * app/js/recherche.mjs — recherche globale (⌘K / Ctrl+K).
 *
 * Deux niveaux dans un seul champ : les destinations du catalogue, puis les lieux de la
 * destination affichée. Sans cela, trouver « Tonlé Sap » parmi 813 lieux se fait à la main
 * dans une liste.
 *
 * Le dialogue est natif (`showModal`), donc `Échap` ferme et le focus est piégé sans code.
 */

const $ = (s) => document.querySelector(s);

async function chargerDestinations() {
  try {
    const r = await fetch('../data/destinations.json', { cache: 'no-cache' });
    if (!r.ok) return [];
    return (await r.json()).destinations ?? [];
  } catch {
    return [];
  }
}

async function chargerLieux(slug) {
  if (!slug) return [];
  try {
    const r = await fetch(`../data/${slug}/poi-lite.json`, { cache: 'no-cache' });
    if (!r.ok) return [];
    return (await r.json()).pois ?? [];
  } catch {
    return [];
  }
}

const sansAccent = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

export function monterRechercheGlobale({ slug = null, surLieu = null } = {}) {
  const dialogue = document.createElement('dialog');
  dialogue.className = 'dialogue-recherche';
  dialogue.setAttribute('aria-label', 'Recherche globale');
  dialogue.innerHTML = `
    <label class="sr" for="recherche-globale">Rechercher une destination ou un lieu</label>
    <input id="recherche-globale" type="search" placeholder="Rechercher un lieu, une destination…"
           autocomplete="off" />
    <ul id="resultats-recherche" class="resultats-recherche" role="listbox"
        aria-label="Résultats"></ul>
    <p class="note" id="recherche-note">⌘K pour ouvrir · Échap pour fermer</p>`;
  document.body.append(dialogue);

  const champ = $('#recherche-globale');
  const liste = $('#resultats-recherche');
  const note = $('#recherche-note');
  let destinations = [];
  let lieux = [];
  let selection = -1;

  const ouvrir = async () => {
    if (!destinations.length) destinations = await chargerDestinations();
    if (!lieux.length && slug) lieux = await chargerLieux(slug);
    dialogue.showModal();
    champ.value = '';
    afficher('');
    champ.focus();
  };

  const afficher = (texte) => {
    const q = sansAccent(texte).trim();
    liste.replaceChildren();
    selection = -1;

    const dest = destinations
      .filter((d) => !q || sansAccent(d.nom).includes(q))
      .slice(0, 5)
      .map((d) => ({
        genre: 'destination',
        titre: d.nom,
        sous: `${d.count} lieux`,
        href: `../app/carte.html?d=${encodeURIComponent(d.slug)}`,
      }));

    const pois = q
      ? lieux
          .filter((p) => sansAccent(p.nom).includes(q))
          .slice(0, 40)
          .map((p) => ({
            genre: 'lieu',
            titre: p.nom,
            sous: `${p.tier} · ${p.cat}`,
            poi: p,
          }))
      : [];

    const entrees = [...dest, ...pois];
    note.textContent = q
      ? `${entrees.length} résultat(s)`
      : 'Tape pour filtrer · Échap pour fermer';

    for (const e of entrees) {
      const li = document.createElement('li');
      li.setAttribute('role', 'option');
      li.className = 'resultat';
      const titre = document.createElement('span');
      titre.className = 'resultat-titre';
      titre.textContent = e.titre;
      const sous = document.createElement('span');
      sous.className = 'resultat-sous';
      sous.textContent = `${e.genre === 'destination' ? 'destination' : 'lieu'} · ${e.sous}`;
      li.append(titre, sous);
      li.addEventListener('click', () => choisir(e));
      liste.append(li);
    }
  };

  const choisir = (e) => {
    dialogue.close();
    if (e.href) {
      location.href = e.href;
      return;
    }
    surLieu?.(e.poi);
  };

  champ.addEventListener('input', () => afficher(champ.value));
  champ.addEventListener('keydown', (e) => {
    // un <input type="search"> consomme le premier Échap pour vider le champ : ici, Échap
    // doit fermer (mesuré : il fallait appuyer deux fois)
    if (e.key === 'Escape') {
      e.preventDefault();
      dialogue.close();
      return;
    }
    const items = [...liste.querySelectorAll('.resultat')];
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!items.length) return;
      selection = (selection + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      items.forEach((el, i) => el.setAttribute('aria-selected', String(i === selection)));
      items[selection].scrollIntoView({ block: 'nearest' });
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      const cible = items[selection] ?? items[0];
      cible?.click();
    }
  });

  const surRaccourci = (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      ouvrir();
    }
  };
  document.addEventListener('keydown', surRaccourci);

  return { ouvrir };
}
