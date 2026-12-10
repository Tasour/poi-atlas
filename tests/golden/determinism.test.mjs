import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { construire } from '../../tools/build.mjs';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const master = JSON.parse(readFileSync(join(RACINE, 'fixtures/master-15.json'), 'utf8'));

function fichiers(dir) {
  const out = [];
  for (const nom of readdirSync(dir).sort()) {
    const p = join(dir, nom);
    if (statSync(p).isDirectory()) out.push(...fichiers(p).map((f) => join(nom, f)));
    else out.push(nom);
  }
  return out;
}

async function build(dir) {
  await construire({
    master,
    racine: RACINE,
    sortie: join(dir, 'data'),
    media: false,
    manifesteSw: null,
    kmlDir: join(dir, 'kml'),
    log: () => {},
  });
}

test('deux builds consecutifs donnent des octets identiques', async () => {
  const a = mkdtempSync(join(tmpdir(), 'poi-atlas-a-'));
  const b = mkdtempSync(join(tmpdir(), 'poi-atlas-b-'));
  try {
    await build(a);
    await build(b);

    const fa = fichiers(a).filter((f) => !f.includes('manifeste'));
    const fb = fichiers(b).filter((f) => !f.includes('manifeste'));
    assert.deepEqual(fa, fb, 'les deux builds ne produisent pas les mêmes fichiers');

    for (const f of fa) {
      const x = readFileSync(join(a, f));
      const y = readFileSync(join(b, f));
      assert.ok(x.equals(y), `${f} diffère entre deux builds (${x.length} o / ${y.length} o)`);
    }
  } finally {
    rmSync(a, { recursive: true, force: true });
    rmSync(b, { recursive: true, force: true });
  }
});

test('le build ne depend pas de l heure du jour', async () => {
  // le seul horodatage doit venir de master.genere_le
  const dir = mkdtempSync(join(tmpdir(), 'poi-atlas-c-'));
  try {
    await build(dir);
    const kmz = readFileSync(join(dir, 'kml', 'cambodge.kmz'));
    // date DOS du 2026-12-10 : (2026-1980)<<9 | 12<<5 | 10
    const dateAttendue = (46 << 9) | (12 << 5) | 10;
    // offset 12 dans l'en-tête local du premier fichier
    const date = kmz.readUInt16LE(12);
    assert.equal(date, dateAttendue, `date DOS ${date} au lieu de ${dateAttendue}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('data/ committe correspond au build', async () => {
  const { checkGenerated } = await import('../../scripts/check-generated.mjs');
  // on vérifie la fraîcheur de ce qui est publié (src/master.json), pas de la fixture
  const { ok, erreurs } = await checkGenerated(RACINE, 'src/master.json');
  assert.ok(ok, erreurs.map((e) => `${e.fichier} — ${e.message}`).join(' | '));
});
