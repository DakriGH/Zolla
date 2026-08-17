// rumore.js — value noise 3-D e fbm, deterministici e senza stato.
//
// Deterministici sul serio: stesso seme, stesso mondo, in Node come nel
// browser. Non è pignoleria — è il requisito che rende possibile un MMO senza
// spedire il terreno: il server e il client generano lo stesso pianeta dal
// seme, e per rete passano solo le modifiche dei giocatori.
//
// Perciò qui dentro non si usa mai Math.random, e i conti stanno su interi a
// 32 bit via Math.imul, che è definito bit per bit dallo standard.

function hash3(i, j, k, seed) {
  let n = Math.imul(i, 374761393) + Math.imul(j, 668265263)
    + Math.imul(k, 1442695041) + Math.imul(seed, 1013904223);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177) | 0;
  n = (n ^ (n >>> 16)) | 0;
  return (n >>> 0) / 4294967295;
}

const liscia = (t) => t * t * (3 - 2 * t);

export function valore(x, y, z, seed) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = liscia(x - xi), yf = liscia(y - yi), zf = liscia(z - zi);
  let acc = 0;
  for (let dz = 0; dz < 2; dz++) {
    const wz = dz ? zf : 1 - zf;
    for (let dy = 0; dy < 2; dy++) {
      const wy = dy ? yf : 1 - yf;
      for (let dx = 0; dx < 2; dx++) {
        acc += (dx ? xf : 1 - xf) * wy * wz * hash3(xi + dx, yi + dy, zi + dz, seed);
      }
    }
  }
  return acc * 2 - 1;
}

/**
 * Il guadagno 3.1 non è arbitrario: il value noise interpolato ha uno scarto
 * molto minore del suo intervallo teorico [−1,1], e senza riscalarlo il
 * pianeta viene piatto. Saturato con una tangente iperbolica invece che
 * tagliato, così le cime non diventano altipiani.
 */
export function fbm(x, y, z, seed, ott = 4, guadagno = 3.1) {
  let somma = 0, amp = 1, freq = 1, norma = 0;
  for (let o = 0; o < ott; o++) {
    somma += amp * valore(x * freq, y * freq, z * freq, seed + o * 7919);
    norma += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return Math.tanh((somma / norma) * guadagno);
}

/** Rumore a creste: |fbm| rovesciato. Fa dorsali affilate invece di gobbe. */
export function creste(x, y, z, seed, ott = 4) {
  const v = fbm(x, y, z, seed, ott);
  return 1 - Math.abs(v);
}
