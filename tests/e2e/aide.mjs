/**
 * tests/e2e/aide.mjs — outillage commun des tests navigateur.
 *
 * Un serveur statique sur un port aléatoire, un Chromium, une page prête.
 * Aucun test ne touche le réseau extérieur : tout est servi localement.
 */
import { chromium } from 'playwright';
import axeCore from 'axe-core';
import { servir } from '../../scripts/serve.mjs';

/**
 * @param {object} [options]
 * @param {'block'|'allow'} [options.serviceWorkers='block']  Par défaut on bloque le service
 *   worker : dès qu'il est actif, il répond depuis son cache et les routes Playwright ne voient
 *   plus rien — les tests d'états réseau deviendraient faux. Les tests hors ligne l'autorisent.
 */
export async function demarrer({
  viewport = { width: 1280, height: 900 },
  serviceWorkers = 'block',
} = {}) {
  const serveur = await servir({ port: 0 });
  const navigateur = await chromium.launch();
  const contexte = await navigateur.newContext({ viewport, deviceScaleFactor: 1, serviceWorkers });
  const page = await contexte.newPage();

  const erreurs = [];
  page.on('console', (m) => {
    if (m.type() === 'error') erreurs.push(m.text());
  });
  page.on('pageerror', (e) => erreurs.push(`pageerror: ${e.message}`));

  const requetes = [];
  page.on('request', (r) => requetes.push(r.url()));

  return {
    serveur,
    navigateur,
    contexte,
    page,
    erreurs,
    requetes,
    url: serveur.url,
    catalogue: `${serveur.url}/app/index.html`,
    async fermer() {
      await contexte.close();
      await navigateur.close();
      await serveur.fermer();
    },
  };
}

/** Lance axe et renvoie les violations sérieuses et critiques. */
export async function auditA11y(page) {
  await page.addScriptTag({ content: axeCore.source });
  const resultat = await page.evaluate(async () => {
    const r = await window.axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
    });
    return r.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      aide: v.help,
      cibles: v.nodes.map((n) => n.target.join(' ')).slice(0, 3),
    }));
  });
  return resultat.filter((v) => v.impact === 'serious' || v.impact === 'critical');
}

/** Mesure FCP et LCP dans la page, après chargement. */
export async function mesures(page) {
  return page.evaluate(() => {
    const paint = performance.getEntriesByType('paint');
    const fcp = paint.find((p) => p.name === 'first-contentful-paint');
    const lcp = window.__lcp ?? 0;
    return {
      fcp: fcp ? Math.round(fcp.startTime) : null,
      lcp: Math.round(lcp),
      ressources: performance.getEntriesByType('resource').length,
      transfert: performance
        .getEntriesByType('resource')
        .reduce((n, r) => n + (r.transferSize ?? 0), 0),
    };
  });
}

/** Sonde LCP : à injecter avant la navigation. */
export const sondeLcp = () => {
  window.__lcp = 0;
  try {
    new PerformanceObserver((liste) => {
      for (const e of liste.getEntries()) window.__lcp = e.startTime + (e.duration ?? 0);
    }).observe({ type: 'largest-contentful-paint', buffered: true });
  } catch {
    /* navigateur sans LCP : la mesure restera à 0 */
  }
};
