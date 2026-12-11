/**
 * app/parametres.js — les réglages stables de l'application.
 *
 * Rien n'est inventé : ce qui n'est pas connu est affiché « inconnu », et ce qui n'existe
 * qu'en local est marqué comme tel. Un écran de réglages qui affiche des valeurs par défaut
 * fictives est pire qu'un écran vide.
 */
import { monterNav } from './js/nav.mjs';
import { monterSelecteur } from './js/theme.mjs';

monterNav();
monterSelecteur(document.querySelector('#theme-monte'));

const modeLocal = Boolean(window.__POI_ATLAS_LOCAL__);

const ligne = (cle, valeur, aide = null) => {
  const dt = document.createElement('dt');
  dt.textContent = cle;
  const dd = document.createElement('dd');
  dd.textContent = valeur;
  if (aide) dd.title = aide;
  return [dt, dd];
};

/** Remplit un <dl> à partir d'une liste de paires. */
const remplir = (cible, paires) => {
  const el = document.querySelector(cible);
  if (!el) return;
  el.replaceChildren(...paires.flatMap(([c, v]) => ligne(c, v)));
};

async function sonder(url) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(4000) });
    return r.ok;
  } catch {
    return false;
  }
}

async function principal() {
  // --- services : on sonde, on n'affirme pas
  const [valhalla, ollama, searxng] = await Promise.all([
    sonder('/api/health'),
    sonder('http://127.0.0.1:11434/api/tags'),
    sonder('http://127.0.0.1:8888/healthz'),
  ]);

  const liste = document.querySelector('#services');
  const services = [
    ['Poste de pilotage', modeLocal, modeLocal ? 'local, actif' : 'site publié — lecture seule'],
    ['Routage Valhalla', valhalla && modeLocal, valhalla ? 'injoignable sur 8002' : 'non sondé hors ligne'],
    ['Modèle local (Ollama)', ollama, ollama ? 'actif sur 11434' : 'arrêté ou absent'],
    ['Recherche web (SearXNG)', searxng, searxng ? 'actif sur 8888' : 'arrêté ou absent'],
  ];
  for (const [nom, ok, detail] of services) {
    const li = document.createElement('li');
    const pastille = document.createElement('span');
    pastille.className = ok ? 'pastille pastille-ok' : 'pastille pastille-off';
    pastille.setAttribute('aria-hidden', 'true');
    const texte = document.createElement('span');
    texte.textContent = nom;
    const etat = document.createElement('span');
    etat.className = 'etat-service';
    etat.textContent = detail;
    li.append(pastille, texte, etat);
    liste.append(li);
  }
  document.querySelector('#note-services').textContent = modeLocal
    ? 'Sondes exécutées à l’instant.'
    : 'Mode publié : les services locaux ne sont pas joignables depuis cette page.';

  // --- collecte : les presets du dernier projet, pas des valeurs inventées
  let projet = null;
  if (modeLocal) {
    try {
      const r = await fetch('/api/projets', { cache: 'no-store' });
      const d = await r.json();
      projet = (d.projets ?? [])[0] ?? null;
      const nb = d.projets?.length ?? 0;
      remplir('#donnees', [
        ['Projets', String(nb)],
        ['Lieux publiés (premier projet)', String(projet?.nbPoi ?? 0)],
        ['Dernière mise à jour', projet?.maj ?? 'inconnue'],
        ['État du premier projet', projet?.etat ?? 'inconnu'],
      ]);
    } catch {
      remplir('#donnees', [['Projets', 'indisponible']]);
    }
  } else {
    remplir('#donnees', [['Projets', 'lecture seule sur le site publié']]);
  }

  const presets = projet?.presets ?? {};
  remplir('#collecte', [
    ['Pages par campagne', String(presets.pages ?? 'inconnu')],
    ['Profondeur', String(presets.profondeur ?? 'inconnu')],
    ['Pages par domaine', String(presets.parDomaine ?? 'inconnu')],
    ['Délai par hôte', presets.delaiParHote ? `${presets.delaiParHote} ms` : 'inconnu'],
    ['Sources', (presets.sources ?? []).join(', ') || 'inconnu'],
    ['Modèle local', presets.ia ? 'activé' : 'désactivé'],
  ]);

  // --- avancé : version de cache et stockage réel
  let cache = 'inconnu';
  try {
    const r = await fetch('/sw-manifest.json', { cache: 'no-store' });
    if (r.ok) cache = (await r.json()).empreinte ?? 'inconnu';
  } catch {
    /* hors ligne : on laisse « inconnu », plutôt qu'inventer */
  }

  let stockage = 'inconnu';
  if (navigator.storage?.estimate) {
    const { usage = 0 } = await navigator.storage.estimate();
    stockage = `${(usage / 1024 / 1024).toFixed(1)} Mo utilisés`;
  }

  remplir('#avance', [
    ['Version du cache', cache],
    ['Stockage du navigateur', stockage],
    ['Mode', modeLocal ? 'pilotage local' : 'site publié (lecture seule)'],
    ['Port du poste de pilotage', modeLocal ? location.port || '80' : '—'],
  ]);
}

principal();
