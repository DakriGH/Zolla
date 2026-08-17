// griglia.js — la forma del mondo, e l'unica fonte di verità su dove sta ogni cosa.
//
// Gira in Node come nel browser: qui non entra three.js. È il file che un
// giorno gira sul server.
//
// COORDINATE. Una cella di dato è (faccia, i, j, k):
//   faccia 0..5     una delle sei facce del cubo proiettato sulla sfera
//   i, j   0..N-1   colonna sulla griglia della faccia
//   k      0..H-1   strato radiale; il centro dello strato k sta a R0+k+0.5
//
// LA GRIGLIA È DUALE, e questa è la scelta che decide tutto il resto. Il
// mesher non lavora sulle celle: lavora sui cubi i cui otto angoli sono i
// CENTRI di otto celle adiacenti. Così la superficie passa *fra* i blocchi
// invece che sui loro bordi, e un blocco isolato diventa una pallina smussata
// centrata su di lui, non un cubo spostato di mezza cella. È lo stesso schema
// di PlanetBuilder2022 (che campiona a `2*size` con indici `2i+1`, che è il
// modo compatto di dire la stessa cosa).
//
// PERCHÉ N È FISSO, per ora. PlanetBuilder e il vecchio GalaxyVoxel raddoppiano
// la griglia ogni volta che il raggio raddoppia, perché coprono dal nucleo
// all'orbita. Qui la crosta è sottile (una trentina di strati attorno al
// livello del mare), quindi la cella cresce al massimo del 40% dal mare alla
// cima delle montagne: non si vede, e in cambio si evitano le giunzioni a T
// fra gusci, che nel mesher a otto angoli sono il caso più cattivo. Quando
// serviranno i pianeti scavabili fino al centro, l'unico punto da toccare è
// `Griglia.enneA(k)`.

const PI_4 = Math.PI / 4;

// ------------------------------------------------------------- la mappatura
//
// IL VINCOLO, che vale anche qui e conviene sapere prima di stupirsi: su una
// sfera, per una griglia di soli quadrilateri, Σ(4 − grado) = 8. Da qualche
// parte tre celle DEVONO dividersi 360°, e col cubo quei punti sono otto, agli
// spigoli. Non è un difetto della proiezione: è topologia.
//
// La differenza rispetto a GalaxyVoxel è che qui non importa quasi più, perché
// la griglia non si vede: la mesh è smussata e i colori sfumano. Si usa
// comunque la mappatura CONFORME (misurata in GalaxyVoxel: superficie non
// quadra dal 69% al 10% rispetto alla tangente) perché costa esattamente
// niente — sono dieci coefficienti — e perché tiene le celle di dimensione più
// uniforme, che è quello che si vede davvero nella dimensione delle zolle.
const Q = [-0.210526278, 0.223898313, -0.088982529, 0.141761829, -0.042825141,
  -0.026119276, 0.230294821, 0.076632951, -0.291278183, -0.076076056];

const K_CONF = Math.asinh(1);

const Qv = (s, t) => Q[0] + t * (Q[1] + t * (Q[2] + t * Q[3]))
  + s * (Q[4] + Q[5] * t + Q[6] * t * t) + s * s * (Q[7] + Q[8] * t) + s * s * s * Q[9];
const Qs = (s, t) => Q[4] + Q[5] * t + Q[6] * t * t + 2 * s * (Q[7] + Q[8] * t) + 3 * s * s * Q[9];
const Qt = (s, t) => Q[1] + t * (2 * Q[2] + 3 * t * Q[3]) + s * (Q[5] + 2 * Q[6] * t) + s * s * Q[8];

/** Un asse della mappatura. Il fattore (1−s) tiene il bordo della faccia sul
 *  bordo del cubo: senza, le facce non combacerebbero più cella per cella. */
function asse(u, v) {
  const s = u * u, t = v * v;
  const q = Qv(s, t);
  const P = 1 + (1 - s) * q;
  return {
    X: u * P,
    Xu: P + 2 * s * (-q + (1 - s) * Qs(s, t)),
    Xv: 2 * u * v * (1 - s) * Qt(s, t),
  };
}

export function proietta(u, v, out = [0, 0]) {
  out[0] = asse(u, v).X;
  out[1] = asse(v, u).X;
  return out;
}

/** Newton 2×2 innescato dalla sinh: converge in tre passi. */
export function antiproietta(X, Y, out = [0, 0]) {
  let u = Math.max(-1, Math.min(1, Math.asinh(X) / K_CONF));
  let v = Math.max(-1, Math.min(1, Math.asinh(Y) / K_CONF));
  for (let n = 0; n < 5; n++) {
    const a = asse(u, v), b = asse(v, u);
    const rx = a.X - X, ry = b.X - Y;
    if (rx * rx + ry * ry < 1e-24) break;
    const det = a.Xu * b.Xu - a.Xv * b.Xv;
    if (Math.abs(det) < 1e-12) break;
    u -= (b.Xu * rx - a.Xv * ry) / det;
    v -= (a.Xu * ry - b.Xv * rx) / det;
    u = Math.max(-1.2, Math.min(1.2, u));
    v = Math.max(-1.2, Math.min(1.2, v));
  }
  out[0] = u; out[1] = v;
  return out;
}

/** Semiasse maggiore massimo della cella: serve a garantire che nessuna cella
 *  superi l'unità di mondo, che è l'invariante su cui si appoggiano gli asset. */
function scalaMassima() {
  let max = 0;
  for (let a = 0; a <= 48; a++) for (let b = 0; b <= a; b++) {
    const u = a / 48, v = b / 48;
    const p = asse(u, v), q2 = asse(v, u);
    const X = p.X, Y = q2.X;
    const P2 = X * X + Y * Y + 1;
    const Ax = p.Xu, Ay = q2.Xv, Bx = p.Xv, By = q2.Xu;
    const Ap = (Ax * X + Ay * Y) / P2, Bp = (Bx * X + By * Y) / P2;
    const G11 = (Ax * Ax + Ay * Ay - Ap * (Ax * X + Ay * Y)) / P2;
    const G22 = (Bx * Bx + By * By - Bp * (Bx * X + By * Y)) / P2;
    const G12 = (Ax * Bx + Ay * By - Ap * (Bx * X + By * Y)) / P2;
    const disc = Math.sqrt(Math.max(0, (G11 - G22) ** 2 + 4 * G12 * G12));
    max = Math.max(max, Math.sqrt((G11 + G22 + disc) / 2));
  }
  return max;
}

/** Quante unità di mondo vale un raggio, per N celle di lato faccia. */
export const FATTORE_R = 1 / (2 * scalaMassima());

/** Raggio a cui la cella misura esattamente 1 unità di mondo. */
export function raggioPerN(N) { return N * FATTORE_R; }
export function ennePerRaggio(R) { return Math.round(R / FATTORE_R); }

// ------------------------------------------------------------------- facce
//
// Basi ortonormali, tutte destrorse (r × u === n): così il winding dei
// triangoli resta coerente su tutte e sei le facce, che è la differenza fra
// un pianeta e un pianeta con sei buchi neri quadrati.
export const FACCE = [
  { r: [0, 0, -1], u: [0, 1, 0], n: [1, 0, 0] },   // 0  +X
  { r: [0, 0, 1], u: [0, 1, 0], n: [-1, 0, 0] },   // 1  −X
  { r: [1, 0, 0], u: [0, 0, -1], n: [0, 1, 0] },   // 2  +Y
  { r: [1, 0, 0], u: [0, 0, 1], n: [0, -1, 0] },   // 3  −Y
  { r: [1, 0, 0], u: [0, 1, 0], n: [0, 0, 1] },    // 4  +Z
  { r: [-1, 0, 0], u: [0, 1, 0], n: [0, 0, -1] },  // 5  −Z
];

const ASSE_FACCIA = [[0, 1], [2, 3], [4, 5]];

const _w = [0, 0];

/** Direzione unitaria dal centro, da coordinate di faccia u,v ∈ [−1,1]. */
export function direzione(faccia, u, v, out = [0, 0, 0]) {
  const f = FACCE[faccia];
  proietta(u, v, _w);
  const a = _w[0], b = _w[1];
  const x = f.n[0] + a * f.r[0] + b * f.u[0];
  const y = f.n[1] + a * f.r[1] + b * f.u[1];
  const z = f.n[2] + a * f.r[2] + b * f.u[2];
  const inv = 1 / Math.hypot(x, y, z);
  out[0] = x * inv; out[1] = y * inv; out[2] = z * inv;
  return out;
}

/** Direzione del CENTRO della cella (faccia,i,j). È l'angolo della cella duale. */
export function dirCella(faccia, i, j, N, out = [0, 0, 0]) {
  return direzione(faccia, (2 * (i + 0.5)) / N - 1, (2 * (j + 0.5)) / N - 1, out);
}

/**
 * La cella vicina, attraversando i bordi di faccia.
 *
 * Non c'è una tabella di adiacenza scritta a mano — che è il posto dove questi
 * motori sbagliano sempre un segno su ventiquattro: si proietta il punto oltre
 * il bordo e si guarda quale asse è diventato dominante. Funziona per ogni
 * mappatura, e i quattro spigoli in diagonale vengono da soli.
 */
export function vicina(faccia, i, j, di, dj, N, out = { faccia: 0, i: 0, j: 0 }) {
  const ni = i + di, nj = j + dj;
  if (ni >= 0 && ni < N && nj >= 0 && nj < N) {
    out.faccia = faccia; out.i = ni; out.j = nj;
    return out;
  }
  const f = FACCE[faccia];
  const u = (2 * (ni + 0.5)) / N - 1;
  const v = (2 * (nj + 0.5)) / N - 1;
  const px = f.n[0] + u * f.r[0] + v * f.u[0];
  const py = f.n[1] + u * f.r[1] + v * f.u[1];
  const pz = f.n[2] + u * f.r[2] + v * f.u[2];

  const ax = Math.abs(px), ay = Math.abs(py), az = Math.abs(pz);
  let asseD, comp;
  if (ax >= ay && ax >= az) { asseD = 0; comp = px; }
  else if (ay >= az) { asseD = 1; comp = py; }
  else { asseD = 2; comp = pz; }

  const nf = ASSE_FACCIA[asseD][comp < 0 ? 1 : 0];
  const g = FACCE[nf];
  const s = 1 / Math.abs(comp);
  const qx = px * s, qy = py * s, qz = pz * s;
  const nu = qx * g.r[0] + qy * g.r[1] + qz * g.r[2];
  const nv = qx * g.u[0] + qy * g.u[1] + qz * g.u[2];

  out.faccia = nf;
  out.i = Math.min(N - 1, Math.max(0, Math.floor(((nu + 1) * N) / 2)));
  out.j = Math.min(N - 1, Math.max(0, Math.floor(((nv + 1) * N) / 2)));
  return out;
}

/** Da un punto del mondo alla cella che lo contiene. Null solo al centro esatto. */
export function cellaDaMondo(px, py, pz, N, R0, out = { faccia: 0, i: 0, j: 0, k: 0 }) {
  const len = Math.hypot(px, py, pz);
  if (len < 1e-9) return null;
  const dx = px / len, dy = py / len, dz = pz / len;
  const ax = Math.abs(dx), ay = Math.abs(dy), az = Math.abs(dz);
  let asseD, comp;
  if (ax >= ay && ax >= az) { asseD = 0; comp = dx; }
  else if (ay >= az) { asseD = 1; comp = dy; }
  else { asseD = 2; comp = dz; }

  const faccia = ASSE_FACCIA[asseD][comp < 0 ? 1 : 0];
  const f = FACCE[faccia];
  const s = 1 / Math.abs(comp);
  const qx = dx * s, qy = dy * s, qz = dz * s;
  const X = qx * f.r[0] + qy * f.r[1] + qz * f.r[2];
  const Y = qx * f.u[0] + qy * f.u[1] + qz * f.u[2];

  antiproietta(X, Y, _w);
  out.faccia = faccia;
  out.i = Math.min(N - 1, Math.max(0, Math.floor(((_w[0] + 1) * N) / 2)));
  out.j = Math.min(N - 1, Math.max(0, Math.floor(((_w[1] + 1) * N) / 2)));
  out.k = Math.floor(len - R0);
  return out;
}

/** Terna locale in una cella: su (radiale), tangente, bitangente.
 *  È quello che orienta qualunque oggetto appoggiato alla superficie. */
export function ternaCella(faccia, i, j, N) {
  const c = dirCella(faccia, i, j, N, [0, 0, 0]);
  const a = direzione(faccia, (2 * (i + 0.52)) / N - 1, (2 * (j + 0.5)) / N - 1, [0, 0, 0]);
  const b = direzione(faccia, (2 * (i + 0.5)) / N - 1, (2 * (j + 0.52)) / N - 1, [0, 0, 0]);
  const meno = (p, q) => {
    const x = p[0] - q[0], y = p[1] - q[1], z = p[2] - q[2];
    const inv = 1 / Math.hypot(x, y, z);
    return [x * inv, y * inv, z * inv];
  };
  return { su: c, tangente: meno(a, c), bitangente: meno(b, c) };
}

// ------------------------------------------------------------------ griglia

export const LATO_CHUNK = 8;

/**
 * La griglia di un corpo sferico: N celle per lato di faccia, H strati.
 *
 * `kMare` è lo strato del livello del mare, e serve da origine per tutto:
 * l'altezza del terreno si misura in strati sopra o sotto di lui.
 */
export class Griglia {
  constructor({ N = 64, H = 32, kMare = 12 } = {}) {
    this.N = N;
    this.H = H;
    this.kMare = kMare;
    this.R0 = raggioPerN(N) - kMare;      // raggio del fondo della crosta
    this.Rmare = this.R0 + kMare;
    this.chunkI = Math.ceil(N / LATO_CHUNK);
    this.chunkK = Math.ceil(H / LATO_CHUNK);
  }

  /** Riservato ai gusci: oggi N non dipende dallo strato. */
  enneA(_k) { return this.N; }

  /** Raggio del centro dello strato k. */
  raggio(k) { return this.R0 + k + 0.5; }

  /** Posizione nel mondo del centro della cella — cioè l'angolo della cella duale. */
  centro(faccia, i, j, k, out = [0, 0, 0]) {
    dirCella(faccia, i, j, this.N, out);
    const r = this.raggio(k);
    out[0] *= r; out[1] *= r; out[2] *= r;
    return out;
  }

  vicina(faccia, i, j, di, dj, out) {
    return vicina(faccia, i, j, di, dj, this.N, out);
  }

  cellaDaMondo(px, py, pz, out) {
    return cellaDaMondo(px, py, pz, this.N, this.R0, out);
  }

  dentro(k) { return k >= 0 && k < this.H; }

  /** Identificativo del chunk che contiene la cella. Chiave dei delta di rete. */
  idChunk(faccia, i, j, k) {
    return `${faccia}.${(i / LATO_CHUNK) | 0}.${(j / LATO_CHUNK) | 0}.${(k / LATO_CHUNK) | 0}`;
  }

  numeroCelle() { return 6 * this.N * this.N * this.H; }
}
