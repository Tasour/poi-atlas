/**
 * app/js/pareto.mjs — la frontière de Pareto, dessinée une seule fois pour deux écrans.
 *
 * La page Itinéraire et le panneau de la Carte appellent ce renderer. Deux copies
 * dériveraient à la première retouche — c'est exactement ce qui s'est passé avec la
 * navigation, où la console avait perdu sa CSS.
 *
 * Le graphe ne fabrique rien : il affiche les plans reçus, avec leurs comptes.
 */

const NOMS = {
  economique: 'Économique',
  rapide: 'Rapide',
  confort: 'Confort',
  aventure: 'Aventure',
};

export const nomProfil = (p) => NOMS[p] ?? p;

/**
 * Dessine la frontière dans un <svg> existant.
 * @param {object} options
 * @param {SVGElement} options.cible
 * @param {Array} options.candidats
 * @param {(candidat: object) => void} [options.onChoix]  appelé au clic ou à Entrée
 * @param {(candidat: object) => string} [options.decrire] ce qu'on annonce après un choix
 * @param {number} [options.largeur]
 * @param {number} [options.hauteur]
 */
export function rendrePareto({ cible, candidats, onChoix, decrire, largeur = 360, hauteur = 200 }) {
  if (!cible || !candidats?.length || typeof globalThis.d3 === 'undefined') return null;
  const d3 = globalThis.d3;

  const marge = { haut: 12, droite: 12, bas: 28, gauche: 42 };
  const x = d3
    .scaleLinear()
    .domain(d3.extent(candidats, (c) => c.jours))
    .range([marge.gauche, largeur - marge.droite]);
  const y = d3
    .scaleLinear()
    .domain([0, d3.max(candidats, (c) => c.usd) * 1.1])
    .range([hauteur - marge.bas, marge.haut]);
  const r = d3
    .scaleSqrt()
    .domain(d3.extent(candidats, (c) => c.couverture))
    .range([4, 9]);

  const svg = d3.select(cible).attr('viewBox', `0 0 ${largeur} ${hauteur}`).attr('width', '100%');
  svg.selectAll('*').remove();

  svg
    .append('g')
    .attr('transform', `translate(0,${hauteur - marge.bas})`)
    .call(d3.axisBottom(x).ticks(5).tickFormat((d) => `${d} j`))
    .call((g) => g.selectAll('text').attr('font-size', 10));
  svg
    .append('g')
    .attr('transform', `translate(${marge.gauche},0)`)
    .call(d3.axisLeft(y).ticks(4).tickFormat((d) => `${d} $`))
    .call((g) => g.selectAll('text').attr('font-size', 10));

  // un lecteur d'écran lira « dollars », pas « $ » : le nom accessible est explicite
  const annonce = (c) =>
    `${nomProfil(c.profil)}, ${c.jours} jours, ${c.usd} dollars, ${c.couverture} % couverts, ` +
    `${c.km} km` +
    (c.complet ? ', complet' : `, ${c.manquants} lieux manquants`);

  const choisir = (c) => {
    if (decrire) decrire(c);
    if (onChoix) onChoix(c);
  };

  const points = svg
    .append('g')
    .selectAll('circle')
    .data(candidats)
    .join('circle')
    .attr('cx', (c) => x(c.jours))
    .attr('cy', (c) => y(c.usd))
    .attr('r', (c) => r(c.couverture))
    .attr('fill', (c) => (c.complet ? 'var(--succes)' : 'var(--tier-b)'))
    .attr('class', 'point-pareto')
    .attr('tabindex', 0)
    .attr('role', 'button')
    .attr('aria-label', annonce)
    .style('cursor', 'pointer');

  points.on('click', (evenement, c) => choisir(c)).on('keydown', (evenement, c) => {
    if (evenement.key === 'Enter' || evenement.key === ' ') {
      evenement.preventDefault();
      choisir(c);
    }
  });

  return { points, annonce };
}

/** Le texte d'état d'un plan, réutilisé par les deux écrans. */
export function textePlan(c) {
  const manque = c.complet ? 'complet' : `${c.manquants} manquant(s)`;
  return `${nomProfil(c.profil)} · ${c.jours} j · ${c.usd} $ · ${c.couverture} % · ${manque}`;
}
