/**
 * build/kmz.mjs — KML lisible par un humain et par Organic Maps. Pur, sans E/S.
 *
 * Un KMZ contient un KML par collection : Organic Maps crée une liste par KML
 * interne (ADR-0004). Les couleurs `mwm:` arrivent en P7, après l'aller-retour
 * de vérification — pas avant, pas sur une supposition.
 */

const COLLECTIONS = {
  A: 'Immanquables',
  B: 'A voir',
  C: 'Si sur place',
};

/**
 * Couleurs de marqueur d'Organic Maps.
 *
 * Spécification lue dans le code source d'OM (libs/kml/serdes.cpp, `SaveStyle` et
 * `GetStyleForPredefinedColor`) : la couleur est portée par un `<Style id="placemark-…">`
 * référencé par `<styleUrl>`, avec le `<color>` en AABBGGRR et l'icône
 * `https://omaps.app/placemarks/placemark-…png`. Ce n'est pas une supposition : c'est
 * la mécanique que le lecteur d'OM applique à l'import.
 */
export const COULEURS_OM = {
  A: { id: 'placemark-red', abgr: 'FF231BE5' },
  B: { id: 'placemark-orange', abgr: 'FF0096FF' },
  C: { id: 'placemark-bluegray', abgr: 'FF807359' },
};

const PREFIXES = { A: '01', B: '02', C: '03' };

export const echapper = (txt) =>
  String(txt)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** CDATA sûr : on coupe toute occurrence de `]]>` dans le contenu. */
const cdata = (txt) => '<![CDATA[' + String(txt).replace(/\]\]>/g, ']] >') + ']]>';

/** Première phrase d'un texte, sans couper au milieu d'un mot. */
export function premierePhrase(txt, max = 180) {
  if (!txt) return '';
  const texte = String(txt).trim();
  if (texte.length <= max) return texte;

  const coupe = texte.slice(0, max);
  const fin = coupe.indexOf('. ');
  // une phrase assez longue pour porter du sens : on s'arrête là
  if (fin >= 60) return coupe.slice(0, fin + 1);
  // sinon on coupe proprement sur un mot
  const espace = coupe.lastIndexOf(' ');
  return (espace > 0 ? coupe.slice(0, espace) : coupe).trimEnd() + '…';
}

/**
 * Description d'un marqueur : de quoi décider, dans Organic Maps, sans réseau.
 * Texte brut, ~6 lignes, ordonné par valeur de décision.
 */
export function description(poi) {
  const lignes = [];

  if (poi.resume) lignes.push(premierePhrase(poi.resume));
  if (poi.pourquoi) lignes.push(poi.pourquoi);

  const fait = [`Tier ${poi.tier}`];
  const pr = poi.pratique ?? {};
  if (pr.duree) fait.push(pr.duree);
  if (pr.tarif) fait.push(pr.tarif);
  if (pr.horaires) fait.push(pr.horaires);
  lignes.push(fait.join(' · '));

  const contexte = [];
  if (poi.province) contexte.push(poi.province);
  if (poi.foule) contexte.push(poi.foule);
  if (poi.unesco) contexte.push('UNESCO');
  if (contexte.length) lignes.push(contexte.join(' · '));

  if (poi.verbatims?.length) {
    const v = poi.verbatims[0];
    lignes.push(`« ${v.txt} » — ${v.src}`);
  }

  if (poi.media_src) {
    lignes.push(`Photo : ${poi.media_src.source} (${poi.media_src.licence}, ${poi.media_src.auteur})`);
  }
  if (poi.liens?.wikipedia) lignes.push(`Wikipedia : ${poi.liens.wikipedia}`);

  return lignes.join('\n');
}

export function placemark(poi) {
  const coord = poi.coord;
  const couleur = COULEURS_OM[poi.tier];
  const morceaux = [
    '    <Placemark>',
    `      <name>${echapper(poi.tier + ' · ' + poi.nom)}</name>`,
    ...(couleur ? [`      <styleUrl>#${couleur.id}</styleUrl>`] : []),
    `      <description>${cdata(description(poi))}</description>`,
    '      <ExtendedData>',
    `        <Data name="id"><value>${echapper(poi.id)}</value></Data>`,
    `        <Data name="tier"><value>${echapper(poi.tier)}</value></Data>`,
    `        <Data name="categorie"><value>${echapper(poi.cat)}</value></Data>`,
    `        <Data name="score"><value>${poi.score}</value></Data>`,
  ];
  if (poi.unesco) morceaux.push('        <Data name="unesco"><value>oui</value></Data>');
  if (poi.liens?.wikipedia) {
    morceaux.push(`        <Data name="wikipedia"><value>${echapper(poi.liens.wikipedia)}</value></Data>`);
  }
  morceaux.push('      </ExtendedData>');
  if (Array.isArray(coord)) {
    morceaux.push(`      <Point><coordinates>${coord[0]},${coord[1]},0</coordinates></Point>`);
  }
  morceaux.push('    </Placemark>');
  return morceaux.join('\n');
}

/** Déclaration d'une couleur, au format exact qu'Organic Maps écrit et relit. */
export function styleOm(tier) {
  const c = COULEURS_OM[tier];
  if (!c) return '';
  return [
    `    <Style id="${c.id}">`,
    '      <IconStyle>',
    `        <color>${c.abgr}</color>`,
    '        <Icon>',
    `          <href>https://omaps.app/placemarks/${c.id}.png</href>`,
    '        </Icon>',
    '      </IconStyle>',
    '    </Style>',
  ].join('\n');
}

/** KML d'une collection (un tier). */
export function kml({ nom, pois }) {
  const avecCoord = pois.filter((p) => Array.isArray(p.coord));
  const tiers = [...new Set(avecCoord.map((p) => p.tier))].filter((t) => COULEURS_OM[t]);
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<kml xmlns="http://www.opengis.net/kml/2.2" xmlns:gx="http://www.google.com/kml/ext/2.2">',
    '  <Document>',
    `    <name>${echapper(nom)}</name>`,
    '    <ExtendedData>',
    `      <mwm:name><mwm:lang code="default">${echapper(nom)}</mwm:lang></mwm:name>`,
    '    </ExtendedData>',
    ...tiers.map(styleOm),
    ...avecCoord.map(placemark),
    '  </Document>',
    '</kml>',
    '',
  ].join('\n');
}

/**
 * Construit les entrées du KMZ : une par tier non vide.
 * @returns {{nom: string, data: Uint8Array}[]}
 */
export function entreesKmz(pois) {
  const parTier = { A: [], B: [], C: [] };
  for (const p of pois) (parTier[p.tier] ?? parTier.C).push(p);

  return Object.entries(parTier)
    .filter(([, liste]) => liste.length > 0)
    .map(([tier, liste]) => ({
      nom: `${PREFIXES[tier]}-${COLLECTIONS[tier].replace(/ /g, '-')}.kml`,
      data: new TextEncoder().encode(kml({ nom: COLLECTIONS[tier], pois: liste })),
    }));
}
