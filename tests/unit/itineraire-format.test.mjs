import { test } from 'node:test';
import assert from 'node:assert/strict';

/** La mise en forme d'une étape : une distance courte ne s'écrit pas « 0 km ». */
export function resumeEtape(e) {
  const km = e.trajet_km ?? 0;
  if (km < 0.05) return `${e.mode} · sur place`;
  const h = e.trajet_h ?? 0;
  const distance = km < 1 ? `${Math.round(km * 1000)} m` : `${Math.round(km)} km`;
  const duree = h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : `${h.toFixed(1)} h`;
  const cout = Math.round(e.usd ?? 0);
  return [e.mode, distance, duree, cout > 0 ? `${cout} $` : null].filter(Boolean).join(' · ');
}

test('une distance courte s ecrit en metres', () => {
  assert.equal(resumeEtape({ mode: 'pedestrian', trajet_km: 0.3, trajet_h: 0.06, usd: 0 }), 'pedestrian · 300 m · 4 min');
});

test('une duree courte s ecrit en minutes, jamais 0 h', () => {
  const t = resumeEtape({ mode: 'taxi', trajet_km: 12, trajet_h: 0.15, usd: 6 });
  assert.match(t, /12 km/);
  assert.match(t, /9 min/);
  assert.ok(!t.includes(' 0 h'), t);
});

test('un cout nul ne s affiche pas', () => {
  assert.ok(!resumeEtape({ mode: 'pedestrian', trajet_km: 2, trajet_h: 0.5, usd: 0 }).includes('$'));
});

test('deux lieux au meme endroit sont dits « sur place », pas « 0 m »', () => {
  assert.equal(resumeEtape({ mode: 'estimation', trajet_km: 0, trajet_h: 0.01, usd: 0 }), 'estimation · sur place');
});

test('une distance de 300 m reste en metres', () => {
  assert.match(resumeEtape({ mode: 'pedestrian', trajet_km: 0.3, trajet_h: 0.06, usd: 0 }), /300 m/);
});
