/**
 * build/kmz-itineraire.mjs — un KML par jour, pour Organic Maps. Pur, sans E/S.
 *
 * Une liste par jour porte le nom du jour et de sa destination : « J3 · Siem Reap ».
 * Le tracé est une `LineString` dans le même KML, donc la journée se lit d'un coup
 * d'œil dans l'application, sans dépendre d'une couche séparée.
 */

const echapper = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** Couleur AABBGGRR par tier, alignée sur les styles Organic Maps. */
const COULEURS = { A: 'FF231BE5', B: 'FF0096FF', C: 'FF807359' };

const styleTier = (tier) =>
  [
    `    <Style id="pm-${tier}">`,
    '      <IconStyle>',
    `        <color>${COULEURS[tier]}</color>`,
    '        <scale>1</scale>',
    '        <Icon><href>https://omaps.app/placemarks/placemark-' +
      (tier === 'A' ? 'red' : tier === 'B' ? 'orange' : 'bluegray') +
      '.png</href></Icon>',
    '      </IconStyle>',
    '    </Style>',
  ].join('\n');

const placemark = (e, rang) =>
  [
    '    <Placemark>',
    `      <name>${echapper(`${rang}. ${e.nom}`)}</name>`,
    `      <styleUrl>#pm-${e.tier ?? 'C'}</styleUrl>`,
    '      <description><![CDATA[',
    `${echapper(e.cat ?? '')} · ${(e.trajet_km ?? 0) < 1 ? `${Math.round((e.trajet_km ?? 0) * 1000)} m` : `${Math.round(e.trajet_km ?? 0)} km`} · ${(e.trajet_h ?? 0) < 1 ? `${Math.max(1, Math.round((e.trajet_h ?? 0) * 60))} min` : `${(e.trajet_h ?? 0).toFixed(1)} h`} · ${Math.round(e.usd ?? 0)} $`,
    e.mode ? `<br>Mode : ${echapper(e.mode)}` : '',
    e.visite_min ? `<br>Visite prévue : ${Math.round(e.visite_min)} min` : '',
    ']]></description>',
    `      <Point><coordinates>${e.coord[0]},${e.coord[1]},0</coordinates></Point>`,
    '    </Placemark>',
  ]
    .filter(Boolean)
    .join('\n');

/**
 * @param {object} itineraire  { etapes (avec jour), jours }
 * @param {Array} trace        géométrie par segment (GeoJSON Feature[]), optionnelle
 * @returns {{nom: string, data: Uint8Array}[]}
 */
export function entreesKmzItineraire(itineraire, trace = []) {
  const parJour = new Map();
  for (const e of itineraire.etapes) {
    const j = e.jour ?? 1;
    if (!parJour.has(j)) parJour.set(j, []);
    parJour.get(j).push(e);
  }

  const entree = [];
  for (const [jour, etapes] of [...parJour.entries()].sort((a, b) => a[0] - b[0])) {
    const resume = itineraire.jours?.find((x) => x.jour === jour);
    const nom = `J${jour}${resume?.nuit ? ` · ${resume.nuit}` : ''}`;

    const tiers = [...new Set(etapes.map((e) => e.tier ?? 'C'))];
    const joursTrace = trace.filter((f) => f.properties?.jour === jour);

    const doc = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<kml xmlns="http://www.opengis.net/kml/2.2" xmlns:gx="http://www.google.com/kml/ext/2.2">',
      '  <Document>',
      `    <name>${echapper(nom)}</name>`,
      '    <ExtendedData>',
      `      <mwm:name><mwm:lang code="default">${echapper(nom)}</mwm:lang></mwm:name>`,
      '    </ExtendedData>',
      ...tiers.map(styleTier),
      ...etapes.map((e, i) => placemark(e, i + 1)),
      ...joursTrace.map((f) =>
        [
          '    <Placemark>',
          `      <name>${echapper(`Tracé J${jour}`)}</name>`,
          '      <Style><LineStyle><color>66FFFFFF</color><width>3</width></LineStyle></Style>',
          '      <LineString><tessellate>1</tessellate><coordinates>',
          f.geometry.coordinates.map(([lon, lat]) => `${lon},${lat},0`).join(' '),
          '      </coordinates></LineString>',
          '    </Placemark>',
        ].join('\n'),
      ),
      '  </Document>',
      '</kml>',
      '',
    ].join('\n');

    entree.push({
      nom: `${String(jour).padStart(2, '0')}-jour-${jour}.kml`,
      data: new TextEncoder().encode(doc),
    });
  }
  return entree;
}
