// griglia.test.mjs — la forma del mondo.
//
// Il posto dove queste cose si rompono è sempre lo stesso: i bordi fra le sei
// facce del cubo, e i quattro punti dove tre facce si incontrano.

import { gruppo, ok, uguale, vicino, fine } from './aiuto.mjs';
import {
  Griglia, FACCE, direzione, dirCella, vicina, cellaDaMondo,
  proietta, antiproietta, raggioPerN, FATTORE_R, ternaCella,
} from '../src/mondo/griglia.js';

gruppo('la griglia del pianeta');

// ------------------------------------------------------------ le sei facce
let sinistrorse = 0;
for (const f of FACCE) {
  const c = [
    f.r[1] * f.u[2] - f.r[2] * f.u[1],
    f.r[2] * f.u[0] - f.r[0] * f.u[2],
    f.r[0] * f.u[1] - f.r[1] * f.u[0],
  ];
  if (Math.abs(c[0] - f.n[0]) + Math.abs(c[1] - f.n[1]) + Math.abs(c[2] - f.n[2]) > 1e-12) sinistrorse++;
}
uguale(sinistrorse, 0, 'tutte e sei le facce sono destrorse (r × u = n)');

// -------------------------------------------------------------- la mappatura
{
  let peggio = 0;
  for (let a = -10; a <= 10; a++) for (let b = -10; b <= 10; b++) {
    const u = a / 10, v = b / 10;
    const P = proietta(u, v, [0, 0]);
    const Q = antiproietta(P[0], P[1], [0, 0]);
    peggio = Math.max(peggio, Math.abs(Q[0] - u), Math.abs(Q[1] - v));
  }
  ok(peggio < 1e-9, 'la mappatura si inverte esattamente', `errore massimo ${peggio.toExponential(1)}`);
}
{
  // Il bordo della faccia deve restare sul bordo del cubo, o le facce non
  // combaciano più cella per cella.
  let peggio = 0;
  for (let b = -10; b <= 10; b++) {
    const P = proietta(1, b / 10, [0, 0]);
    peggio = Math.max(peggio, Math.abs(P[0] - 1));
  }
  ok(peggio < 1e-12, 'il bordo della faccia resta sul bordo del cubo', `Δ ${peggio.toExponential(1)}`);
}
vicino(raggioPerN(64) / 64, FATTORE_R, 1e-12, 'il raggio scala con N');

// ------------------------------------------------ i bordi fra faccia e faccia
const N = 32;
const g = new Griglia({ N, H: 16, kMare: 6 });

{
  // Attraversando un bordo, il centro della cella vicina dev'essere a circa un
  // passo di distanza. Se la corrispondenza fra le due facce fosse sbagliata,
  // il salto sarebbe di mezza faccia e si vedrebbe subito.
  const passo = 2 / N;
  let peggio = 0, casi = 0;
  const v = { faccia: 0, i: 0, j: 0 };
  const a = [0, 0, 0], b = [0, 0, 0];
  for (let f = 0; f < 6; f++) for (let t = 0; t < N; t++) {
    for (const [i, j, di, dj] of [[N - 1, t, 1, 0], [0, t, -1, 0], [t, N - 1, 0, 1], [t, 0, 0, -1]]) {
      vicina(f, i, j, di, dj, N, v);
      dirCella(f, i, j, N, a);
      dirCella(v.faccia, v.i, v.j, N, b);
      peggio = Math.max(peggio, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]));
      casi++;
    }
  }
  ok(peggio < passo * 1.05, `attraversare un bordo costa un passo, non un salto (${casi} bordi)`,
    `massimo ${peggio.toFixed(4)}, passo ${passo.toFixed(4)}`);
}

{
  // La cella vicina dev'essere sempre diversa da quella di partenza: se
  // `vicina` clampasse invece di cambiare faccia, tornerebbe se stessa.
  let ferme = 0;
  const v = { faccia: 0, i: 0, j: 0 };
  for (let f = 0; f < 6; f++) for (let t = 0; t < N; t++) {
    vicina(f, N - 1, t, 1, 0, N, v);
    if (v.faccia === f && v.i === N - 1 && v.j === t) ferme++;
    vicina(f, 0, t, -1, 0, N, v);
    if (v.faccia === f && v.i === 0 && v.j === t) ferme++;
  }
  uguale(ferme, 0, 'oltre il bordo si cambia faccia davvero');
}

// ------------------------------------------------------- dal mondo alla cella
{
  let sbagliate = 0, provate = 0;
  const p = [0, 0, 0];
  for (let f = 0; f < 6; f++) {
    for (let i = 0; i < N; i += 3) for (let j = 0; j < N; j += 3) for (let k = 0; k < 12; k += 5) {
      g.centro(f, i, j, k, p);
      const c = g.cellaDaMondo(p[0], p[1], p[2], {});
      provate++;
      if (c.faccia !== f || c.i !== i || c.j !== j || c.k !== k) sbagliate++;
    }
  }
  uguale(sbagliate, 0, `dal centro di una cella si torna alla stessa cella (${provate} prove)`);
}

// --------------------------------------------------------- la terna locale
{
  let storte = 0;
  for (let f = 0; f < 6; f++) for (const [i, j] of [[0, 0], [N - 1, N - 1], [N / 2, N / 2], [0, N - 1]]) {
    const t = ternaCella(f, i, j, N);
    const l = Math.hypot(...t.su);
    const ort = Math.abs(t.su[0] * t.tangente[0] + t.su[1] * t.tangente[1] + t.su[2] * t.tangente[2]);
    if (Math.abs(l - 1) > 1e-9 || ort > 0.02) storte++;
  }
  uguale(storte, 0, 'la terna locale è unitaria e la tangente è perpendicolare al «su»');
}

// -------------------------------------------------------- gli otto spigoli
{
  // Il vincolo che non si può aggirare: su una sfera coperta di quadrilateri
  // esistono per forza otto punti dove si incontrano tre celle invece di
  // quattro. Non è un difetto da correggere, è topologia — qui si verifica
  // solo che siano OTTO, cioè il minimo, e non di più.
  const conta = new Map();
  const v = { faccia: 0, i: 0, j: 0 };
  const p = [0, 0, 0];
  for (let f = 0; f < 6; f++) for (const [i, j] of [[0, 0], [N - 1, 0], [0, N - 1], [N - 1, N - 1]]) {
    for (const [di, dj] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      vicina(f, i, j, di, dj, N, v);
      dirCella(v.faccia, v.i, v.j, N, p);
    }
    // il vertice dell'angolo della faccia, in coordinate del cubo
    direzione(f, i === 0 ? -1 : 1, j === 0 ? -1 : 1, p);
    const k = p.map((x) => Math.round(x * 1e6)).join(',');
    conta.set(k, (conta.get(k) || 0) + 1);
  }
  uguale(conta.size, 8, 'gli angoli delle sei facce cadono in otto punti soli (gli spigoli del cubo)');
  ok([...conta.values()].every((n) => n === 3), 'in ognuno si incontrano esattamente tre facce');
}

fine();
