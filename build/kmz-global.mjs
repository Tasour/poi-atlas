/**
 * build/kmz-global.mjs — l'export Organic Maps de tout l'atlas, pur et sans E/S.
 *
 * Un seul KMZ contient une collection par carte, par itinéraire et par voyage :
 * Organic Maps crée une liste par KML interne (ADR-0004). Rien n'est filtré ni dédupliqué :
 * « 100 % des points » signifie que chaque point publié dans une source est exporté, avec
 * son origine dans le nom de la collection.
 *
 * Les tracés sont des `LineString` : ce ne sont pas des points comptés, mais ils rendent
 * chaque itinéraire lisible dans Organic Maps, pas seulement ses étapes.
 */
import { echapper, kml, placemark } from './kmz.mjs';
import { entreesKmzItineraire } from './kmz-itineraire.mjs';

const COULEURS_TRAJET = {
  route: '66004bd1',
  auto: '66004bd1',
  voiture: '66004bd1',
  taxi: '66004bd1',
  bus: '662f8bd1',
  train: '6654a3d1',
  avion: '66d1a300',
  bateau: '66d19c4a',
  velo: '66a34bd1',
  marc: '664ba3d1',
  marche: '664ba3d1',
  estimation: '668a8a8a',
  non_routable: '668a8a8a',
};

const prefixer = (entrees, prefixe) =>
  entrees.map((e) => ({ ...e, nom: `${prefixe}${e.nom}` }));

const COLLECTIONS = { A: 'Immanquables', B: 'A voir', C: 'Si sur place' };
const RANGS = { A: '01', B: '02', C: '03' };

/** Une collection par tier, avec le nom de la carte dans le titre de la liste OM. */
function entreesCartes(pois, prefixe, titre) {
  const parTier = { A: [], B: [], C: [] };
  for (const p of pois ?? []) (parTier[p.tier] ?? parTier.C).push(p);
  return Object.entries(parTier)
    .filter(([, liste]) => liste.length > 0)
    .map(([tier, liste]) => {
      const nom = `${titre} · ${COLLECTIONS[tier]}`;
      return {
        nom: `${prefixe}carte-${RANGS[tier]}-${COLLECTIONS[tier].replace(/ /g, '-')}.kml`,
        data: new TextEncoder().encode(kml({ nom, pois: liste })),
      };
    });
}

/** Le nom du jour porte la carte : dans OM, les listes de deux pays se ressemblent sinon. */
const joursNommes = (jours, titre) =>
  (jours ?? []).map((j) => ({ ...j, nuit: j.nuit ? `${titre} · ${j.nuit}` : titre }));

/** Un KML de lignes : un tracé par feature GeoJSON, avec son mode quand il est connu. */
export function kmlLignes({ nom, features = [] }) {
  const lignes = features
    .filter((f) => f?.geometry?.type === 'LineString' && Array.isArray(f.geometry.coordinates))
    .map((f) => {
      const mode = f.properties?.mode ?? 'route';
      const couleur = COULEURS_TRAJET[mode] ?? COULEURS_TRAJET.route;
      const coords = f.geometry.coordinates
        .filter((c) => Array.isArray(c) && Number.isFinite(c[0]) && Number.isFinite(c[1]))
        .map(([lon, lat]) => `${lon},${lat},0`)
        .join(' ');
      if (!coords) return null;
      const titre = [f.properties?.de, f.properties?.vers].filter(Boolean).join(' → ') || `Tracé · ${mode}`;
      return [
        '    <Placemark>',
        `      <name>${echapper(titre)}</name>`,
        `      <Style><LineStyle><color>${couleur}</color><width>3</width></LineStyle></Style>`,
        '      <LineString><tessellate>1</tessellate><coordinates>',
        `        ${coords}`,
        '      </coordinates></LineString>',
        '    </Placemark>',
      ].join('\n');
    })
    .filter(Boolean);

  return new TextEncoder().encode(
    [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<kml xmlns="http://www.opengis.net/kml/2.2" xmlns:gx="http://www.google.com/kml/ext/2.2">',
      '  <Document>',
      `    <name>${echapper(nom)}</name>`,
      '    <ExtendedData>',
      `      <mwm:name><mwm:lang code="default">${echapper(nom)}</mwm:lang></mwm:name>`,
      '    </ExtendedData>',
      ...lignes,
      '  </Document>',
      '</kml>',
      '',
    ].join('\n'),
  );
}

const entreLignes = (nom, features) => [{ nom: `${nom}.kml`, data: kmlLignes({ nom, features }) }];

/** Les étapes d'un plan de voyage portent un id : on leur rend leur coordonnée publique. */
function etapesDuPlan(plan, parId) {
  const etapes = [];
  plan.jours.forEach((j, index) => {
    for (const e of j.etapes ?? []) {
      const poi = parId.get(e.id);
      if (!poi || !Array.isArray(poi.coord)) continue;
      etapes.push({
        ...poi,
        nom: e.nom ?? poi.nom,
        jour: index + 1,
        trajet_km: e.km ?? 0,
        pourquoi: e.pourquoi,
      });
    }
  });
  return etapes;
}

/** Points imposés du voyage (villes) : ils ne sont pas des POI, mais ce sont des points. */
function kmlWaypoints(nom, waypoints) {
  const doc = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<kml xmlns="http://www.opengis.net/kml/2.2" xmlns:gx="http://www.google.com/kml/ext/2.2">',
    '  <Document>',
    `    <name>${echapper(nom)}</name>`,
    '    <ExtendedData>',
    `      <mwm:name><mwm:lang code="default">${echapper(nom)}</mwm:lang></mwm:name>`,
    '    </ExtendedData>',
    ...(waypoints ?? [])
      .filter((w) => Array.isArray(w.coord))
      .map((w, i) =>
        placemark({
          id: `etape-${i + 1}`,
          nom: `${w.rang ?? i + 1}. ${w.nom}`,
          tier: 'A',
          cat: 'etape',
          coord: w.coord,
          score: 0,
          resume: `Étape imposée · ${w.mode ?? 'route'}`,
        }),
      ),
    '  </Document>',
    '</kml>',
    '',
  ].join('\n');
  return [{ nom: `${nom}.kml`, data: new TextEncoder().encode(doc) }];
}

/**
 * @param {object} arg
 * @param {Array} arg.destinations  [{ slug, nom, pois, itineraire, trace, plans }]
 * @param {Array} arg.voyages       [{ slug, nom, pois, plan, traces }]
 * @returns {{nom: string, data: Uint8Array}[]}
 */
export function entreesKmzGlobal({ destinations = [], voyages = [] }) {
  const entrees = [];

  for (const [i, d] of [...destinations].sort((a, b) => a.slug.localeCompare(b.slug)).entries()) {
    const prefixe = `D${String(i + 1).padStart(2, '0')}-${d.slug}-`;
    entrees.push(...entreesCartes(d.pois, prefixe, d.nom ?? d.slug));

    const iti = d.itineraire?.itineraire ?? d.itineraire;
    if (iti?.etapes?.length) {
      entrees.push(
        ...prefixer(
          entreesKmzItineraire({ ...iti, jours: joursNommes(iti.jours, d.nom ?? d.slug) }, []),
          `${prefixe}itineraire-`,
        ),
      );
    }
    entrees.push(...entreLignes(`${prefixe}itineraire-traces`, d.trace?.features ?? []));
    for (const plan of d.plans ?? []) {
      if (plan.features?.length) {
        entrees.push(...entreLignes(`${prefixe}plan-${plan.id}`, plan.features));
      }
    }
  }

  for (const [i, v] of [...voyages].sort((a, b) => a.slug.localeCompare(b.slug)).entries()) {
    const prefixe = `V${String(i + 1).padStart(2, '0')}-${v.slug}-`;
    entrees.push(...entreesCartes(v.pois, prefixe, v.nom ?? v.slug));

    const parId = new Map((v.pois ?? []).map((p) => [p.id, p]));
    const etapes = etapesDuPlan(v.plan ?? {}, parId);
    if (etapes.length) {
      entrees.push(
        ...prefixer(
          entreesKmzItineraire(
            { etapes, jours: joursNommes(v.plan?.jours, v.nom ?? v.slug) },
            [],
          ),
          `${prefixe}itineraire-`,
        ),
      );
    }
    entrees.push(...kmlWaypoints(`${prefixe}etapes-imposees`, v.plan?.waypoints ?? []));
    for (const [cle, geo] of Object.entries(v.traces ?? {})) {
      if (geo?.features?.length) entrees.push(...entreLignes(`${prefixe}trace-${cle}`, geo.features));
    }
  }

  // les vols sont des droites entre villes : aucun tracé routier n'existe pour eux
  return entrees.sort((a, b) => a.nom.localeCompare(b.nom));
}
