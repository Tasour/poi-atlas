/**
 * build/zip.mjs — écriture ZIP minimale et déterministe. Pur, sans E/S.
 *
 * Méthode « store » (aucune compression) : suffit pour un KMZ de quelques
 * centaines de kilooctets, et rend l'archive reproductible octet pour octet.
 * Horodatage fixe (SOURCE_DATE_EPOCH) : deux builds produisent le même fichier.
 */

const TABLE_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = TABLE_CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Date → champs DOS (heure, date), epoch UTC fixe. */
function dos(epochSecondes) {
  const d = new Date(epochSecondes * 1000);
  const heure = (d.getUTCHours() << 11) | (d.getUTCMinutes() << 5) | Math.floor(d.getUTCSeconds() / 2);
  const annee = Math.max(1980, d.getUTCFullYear());
  const date = ((annee - 1980) << 9) | ((d.getUTCMonth() + 1) << 5) | d.getUTCDate();
  return { heure, date };
}

/**
 * @param {{nom: string, data: Uint8Array}[]} entrees
 * @param {{epoch?: number}} [options]
 * @returns {Uint8Array}
 */
export function zip(entrees, { epoch = 0 } = {}) {
  const { heure, date } = dos(epoch);
  const triees = [...entrees].sort((a, b) => a.nom.localeCompare(b.nom));

  const locaux = [];
  let offset = 0;
  for (const e of triees) {
    const nom = new TextEncoder().encode(e.nom);
    const crc = crc32(e.data);
    const entete = new Uint8Array(30 + nom.length);
    const v = new DataView(entete.buffer);
    v.setUint32(0, 0x04034b50, true); // signature locale
    v.setUint16(4, 20, true); // version nécessaire
    v.setUint16(6, 0x0800, true); // UTF-8
    v.setUint16(8, 0, true); // store
    v.setUint16(10, heure, true);
    v.setUint16(12, date, true);
    v.setUint32(14, crc, true);
    v.setUint32(18, e.data.length, true);
    v.setUint32(22, e.data.length, true);
    v.setUint16(26, nom.length, true);
    v.setUint16(28, 0, true);
    entete.set(nom, 30);
    locaux.push({ entete, data: e.data, nom, crc, offset });
    offset += entete.length + e.data.length;
  }

  const centrales = [];
  let tailleCentrale = 0;
  for (const l of locaux) {
    const c = new Uint8Array(46 + l.nom.length);
    const v = new DataView(c.buffer);
    v.setUint32(0, 0x02014b50, true);
    v.setUint16(4, 20, true);
    v.setUint16(6, 20, true);
    v.setUint16(8, 0x0800, true);
    v.setUint16(10, 0, true);
    v.setUint16(12, heure, true);
    v.setUint16(14, date, true);
    v.setUint32(16, l.crc, true);
    v.setUint32(20, l.data.length, true);
    v.setUint32(24, l.data.length, true);
    v.setUint16(28, l.nom.length, true);
    v.setUint16(30, 0, true);
    v.setUint16(32, 0, true);
    v.setUint16(34, 0, true);
    v.setUint16(36, 0, true);
    v.setUint32(38, 0, true);
    v.setUint32(42, l.offset, true);
    c.set(l.nom, 46);
    centrales.push(c);
    tailleCentrale += c.length;
  }

  const fin = new Uint8Array(22);
  const vf = new DataView(fin.buffer);
  vf.setUint32(0, 0x06054b50, true);
  vf.setUint16(4, 0, true);
  vf.setUint16(6, 0, true);
  vf.setUint16(8, locaux.length, true);
  vf.setUint16(10, locaux.length, true);
  vf.setUint32(12, tailleCentrale, true);
  vf.setUint32(16, offset, true);
  vf.setUint16(20, 0, true);

  const total = offset + tailleCentrale + fin.length;
  const out = new Uint8Array(total);
  let p = 0;
  for (const l of locaux) {
    out.set(l.entete, p);
    p += l.entete.length;
    out.set(l.data, p);
    p += l.data.length;
  }
  for (const c of centrales) {
    out.set(c, p);
    p += c.length;
  }
  out.set(fin, p);
  return out;
}
