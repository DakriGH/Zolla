// metaball.js — il terreno come campo di sfere che si fondono.
//
// PERCHÉ QUESTO CAMBIA TUTTO. Le altre due librerie di forme partono dagli
// otto angoli di una cella e pescano una mesh da una tabella: la forma nasce
// allineata alla griglia, quindi la griglia se la porta dietro. Qui il mattone
// è una SFERA, e una sfera non ha orientamento. Attorno a ogni blocco pieno
// c'è un blob, i blob vicini si fondono, e la superficie è dove il campo taglia
// una soglia.
//
// La conseguenza che conta per il futuro di questo progetto: siccome il blob
// non sa in che direzione è girata la cella che lo contiene, **funziona uguale
// su qualunque forma di mondo**. Su una sfera con la gravità verso il centro
// come su un toro, un manubrio, o una delle forme storte alla Mario Galaxy: la
// griglia può deformarsi quanto vuole, i blob si fondono lo stesso. Con i cubi
// no — un cubo su una griglia storta viene storto.
//
// IL PREZZO, detto subito: la libreria delle 256 forme non serve più e non si
// può più usare. Il campo in un punto dipende dai blocchi in un intorno più
// largo degli otto angoli della sua cella, quindi non è precalcolabile: va
// campionato sul pianeta, cella per cella, e questo costa. In cambio non
// esistono più casi speciali — niente prisma degenere agli spigoli del cubo,
// niente regola del combaciare da rispettare: il campo è una funzione continua
// e la superficie è continua per definizione.

import * as THREE from 'three';
import { RGB } from '../mondo/blocchi.js';
import { LATO_CHUNK } from '../mondo/griglia.js';
import { ANGOLI, SPIGOLI } from './parti.js';
import { TRI } from './mc-tri.js';

/**
 * Raggio del blob, in celle, e finezza del campionamento.
 *
 * Il raggio decide tutto l'aspetto. Sotto 0.9 le sfere si toccano appena e il
 * terreno diventa una manciata di bolle; sopra 1.3 si fondono così tanto che i
 * pianori tornano piatti e i dislivelli si riempiono. Il valore predefinito sta
 * dove stanno le forme di Sven Frankson: raccordi larghi ma superfici ancora
 * riconoscibili.
 */
export const CONF = { raggio: 1.15, finezza: 2, soglia: 0 };

/** Kernel a supporto compatto (Wyvill): vale 1 al centro e 0 oltre il raggio,
 *  con derivata nulla ai due estremi — è quello che fa fondere i blob senza
 *  spigoli invece di sovrapporli e basta. */
function peso(d2, r2) {
  if (d2 >= r2) return 0;
  const t = 1 - d2 / r2;
  return t * t * t;
}

/**
 * La soglia che rende piatta una distesa piena.
 *
 * Non è un numero scelto a occhio: si calcola. Su un terreno pieno fino allo
 * strato 0 e vuoto sopra, la superficie deve cadere a mezza cella sopra i
 * centri, cioè dove sta la faccia superiore di un blocco. Si valuta lì il campo
 * di un reticolo infinito di blocchi e si prende quel valore. Con una soglia
 * sbagliata il terreno si gonfia o si sgonfia di mezzo blocco, e costruire
 * diventa indovinare.
 */
function sogliaPiana(r) {
  const r2 = r * r;
  let s = 0;
  const n = Math.ceil(r) + 1;
  for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) for (let c = -n; c <= 0; c++) {
    // punto di prova: (0, 0.5, 0) sopra il centro del blocco (0,0,0)
    s += peso(a * a + (0.5 - c) * (0.5 - c) + b * b, r2);
  }
  return s;
}

let sogliaCache = { r: -1, v: 0 };
export function soglia() {
  if (sogliaCache.r !== CONF.raggio) {
    sogliaCache = { r: CONF.raggio, v: sogliaPiana(CONF.raggio) };
  }
  return sogliaCache.v;
}

/**
 * Mesh di un chunk col campo di blob.
 *
 * Il campo si campiona UNA VOLTA per chunk su una griglia fine, non una volta
 * per cella: le celle vicine si dividono i punti di confine, e rifare i conti
 * per ognuna costerebbe quasi tre volte tanto.
 */
export function meshChunkMetaball(corpo, faccia, ci, cj, ck) {
  const g = corpo.griglia;
  const L = LATO_CHUNK;
  const M = Math.max(1, Math.round(CONF.finezza));
  const r = CONF.raggio;
  const r2 = r * r;
  const iso = soglia();

  const i0 = ci * L, j0 = cj * L, k0 = ck * L;

  // Margine di blocchi da guardare attorno al chunk: quelli entro un raggio
  // dal punto più esterno campionato.
  const MAR = Math.ceil(r) + 1;
  const S = L + 1 + 2 * MAR;

  const tipi = new Uint8Array(S * S * S);
  const px = new Float64Array(S * S * S);
  const py = new Float64Array(S * S * S);
  const pz = new Float64Array(S * S * S);
  const v = { faccia: 0, i: 0, j: 0 };
  const p = [0, 0, 0];

  let pieni = 0, vuoti = 0;
  for (let a = 0; a < S; a++) {
    for (let b = 0; b < S; b++) {
      g.vicina(faccia, i0, j0, a - MAR, b - MAR, v);
      for (let c = 0; c < S; c++) {
        const k = k0 + c - MAR;
        const n = (a * S + b) * S + c;
        const t = corpo.a(v.faccia, v.i, v.j, k);
        tipi[n] = t;
        if (t > 1) pieni++; else vuoti++;
        const kk = Math.max(0, Math.min(g.H - 1, k));
        g.centro(v.faccia, v.i, v.j, kk, p);
        if (k !== kk) {
          const s = (g.R0 + k + 0.5) / g.raggio(kk);
          p[0] *= s; p[1] *= s; p[2] *= s;
        }
        px[n] = p[0]; py[n] = p[1]; pz[n] = p[2];
      }
    }
  }
  if (!pieni || !vuoti) return null;

  // ------------------------------------------------- il campo, su griglia fine
  //
  // Coordinate del campo: (x, y, z) in unità di CELLA, con l'origine sul centro
  // del blocco d'angolo del chunk. Un punto della griglia fine sta a passo 1/M.
  const F = L * M + 1;
  const campo = new Float32Array(F * F * F);
  const vicinoA = new Int32Array(F * F * F);      // il blocco che pesa di più: dà il colore

  for (let a = 0; a < F; a++) {
    const x = a / M;
    const bi = Math.floor(x);
    for (let b = 0; b < F; b++) {
      const y = b / M;
      const bj = Math.floor(y);
      for (let c = 0; c < F; c++) {
        const z = c / M;
        const bk = Math.floor(z);
        let s = 0, best = 0, bestN = -1;

        for (let da = -MAR; da <= MAR; da++) {
          const ia = bi + da;
          if (ia < -MAR || ia >= S - MAR) continue;
          const dx = ia - x, dx2 = dx * dx;
          if (dx2 >= r2) continue;
          for (let db = -MAR; db <= MAR; db++) {
            const jb = bj + db;
            if (jb < -MAR || jb >= S - MAR) continue;
            const dy = jb - y, dxy = dx2 + dy * dy;
            if (dxy >= r2) continue;
            for (let dc = -MAR; dc <= MAR; dc++) {
              const kc = bk + dc;
              if (kc < -MAR || kc >= S - MAR) continue;
              const n = ((ia + MAR) * S + (jb + MAR)) * S + (kc + MAR);
              if (tipi[n] <= 1) continue;
              const dz = kc - z;
              const w = peso(dxy + dz * dz, r2);
              if (w <= 0) continue;
              s += w;
              if (w > best) { best = w; bestN = n; }
            }
          }
        }
        const q = (a * F + b) * F + c;
        campo[q] = s - iso;
        vicinoA[q] = bestN;
      }
    }
  }

  // ------------------------------------------------------- marching cubes
  const pos = [], col = [], idx = [];
  const punti = new Array(12);
  const val = new Float64Array(8);
  const P = [0, 0, 0];

  // Posizione nel mondo di un punto in coordinate di cella continue, per
  // interpolazione fra i centri dei blocchi: gli stessi punti da cui il campo
  // è stato costruito, quindi campo e geometria non possono scollarsi.
  const posiziona = (x, y, z, out) => {
    const ia = Math.floor(x), jb = Math.floor(y), kc = Math.floor(z);
    const fx = x - ia, fy = y - jb, fz = z - kc;
    let ox = 0, oy = 0, oz = 0;
    for (let u = 0; u < 2; u++) {
      const wu = u ? fx : 1 - fx;
      for (let w2 = 0; w2 < 2; w2++) {
        const wv = w2 ? fy : 1 - fy;
        for (let t = 0; t < 2; t++) {
          const ww = wu * wv * (t ? fz : 1 - fz);
          if (ww === 0) continue;
          const n = ((ia + u + MAR) * S + (jb + w2 + MAR)) * S + (kc + t + MAR);
          ox += ww * px[n]; oy += ww * py[n]; oz += ww * pz[n];
        }
      }
    }
    out[0] = ox; out[1] = oy; out[2] = oz;
    return out;
  };

  for (let a = 0; a < F - 1; a++) {
    for (let b = 0; b < F - 1; b++) {
      for (let c = 0; c < F - 1; c++) {
        let ref = 0;
        for (let q = 0; q < 8; q++) {
          const A = ANGOLI[q];
          // ANGOLI usa (x, y, z) con y verticale: qui gli assi della griglia
          // fine sono (i, j, k), e la verticale è k. Si rimappa qui, una volta.
          const n = ((a + A[0]) * F + (b + A[2])) * F + (c + A[1]);
          val[q] = campo[n];
          if (val[q] > 0) ref |= 1 << q;
        }
        const tri = TRI[ref];
        if (!tri || !tri.length) continue;

        for (const e of tri) {
          const [q1, q2] = SPIGOLI[e];
          if (punti[e] === undefined || punti[e] === null) punti[e] = [0, 0, 0, 0];
        }

        const base = pos.length / 3;
        const locali = new Map();
        for (const e of tri) {
          if (locali.has(e)) continue;
          const [q1, q2] = SPIGOLI[e];
          const A1 = ANGOLI[q1], A2 = ANGOLI[q2];
          const d = val[q1] - val[q2];
          const t = Math.abs(d) < 1e-12 ? 0.5 : val[q1] / d;

          const gx = (a + A1[0] + (A2[0] - A1[0]) * t) / M;
          const gy = (b + A1[2] + (A2[2] - A1[2]) * t) / M;
          const gz = (c + A1[1] + (A2[1] - A1[1]) * t) / M;
          posiziona(gx, gy, gz, P);

          locali.set(e, pos.length / 3);
          pos.push(P[0], P[1], P[2]);

          // Colore dal blocco che pesa di più al capo pieno dello spigolo.
          const pieno = val[q1] > 0 ? q1 : q2;
          const Ap = ANGOLI[pieno];
          const n = ((a + Ap[0]) * F + (b + Ap[2])) * F + (c + Ap[1]);
          const tipo = vicinoA[n] >= 0 ? tipi[vicinoA[n]] : 5;
          col.push(RGB[tipo * 3], RGB[tipo * 3 + 1], RGB[tipo * 3 + 2]);
        }
        for (let n = 0; n < tri.length; n += 3) {
          // Verso invertito come nella libreria: la terna (i, k, j) è sinistrorsa.
          idx.push(locali.get(tri[n]), locali.get(tri[n + 2]), locali.get(tri[n + 1]));
        }
      }
    }
  }

  if (!idx.length) return null;
  return assembla(pos, col, idx);
}

/** Geometria non indicizzata con normali lisce: qui la superficie è un campo,
 *  quindi si raccorda tutto — non ci sono spigoli veri da preservare. */
function assembla(pos, col, idx) {
  const nTri = idx.length / 3;
  const somma = new Map();
  const chiave = (i) => `${Math.round(pos[i * 3] * 256)},${Math.round(pos[i * 3 + 1] * 256)},${Math.round(pos[i * 3 + 2] * 256)}`;
  const chiavi = new Array(idx.length);

  for (let t = 0; t < nTri; t++) {
    const a = idx[t * 3], b = idx[t * 3 + 1], c = idx[t * 3 + 2];
    const ux = pos[b * 3] - pos[a * 3], uy = pos[b * 3 + 1] - pos[a * 3 + 1], uz = pos[b * 3 + 2] - pos[a * 3 + 2];
    const wx = pos[c * 3] - pos[a * 3], wy = pos[c * 3 + 1] - pos[a * 3 + 1], wz = pos[c * 3 + 2] - pos[a * 3 + 2];
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    for (let q = 0; q < 3; q++) {
      const k = chiave(idx[t * 3 + q]);
      chiavi[t * 3 + q] = k;
      let s = somma.get(k);
      if (!s) { s = [0, 0, 0]; somma.set(k, s); }
      s[0] += nx; s[1] += ny; s[2] += nz;
    }
  }

  const P = new Float32Array(nTri * 9);
  const N = new Float32Array(nTri * 9);
  const C = new Float32Array(nTri * 9);
  for (let t = 0; t < nTri; t++) {
    for (let q = 0; q < 3; q++) {
      const i = idx[t * 3 + q], o = (t * 3 + q) * 3;
      P[o] = pos[i * 3]; P[o + 1] = pos[i * 3 + 1]; P[o + 2] = pos[i * 3 + 2];
      C[o] = col[i * 3]; C[o + 1] = col[i * 3 + 1]; C[o + 2] = col[i * 3 + 2];
      const s = somma.get(chiavi[t * 3 + q]);
      const l = Math.hypot(s[0], s[1], s[2]) || 1;
      N[o] = s[0] / l; N[o + 1] = s[1] / l; N[o + 2] = s[2] / l;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(C, 3));
  geo.userData.triangoli = nTri;
  return geo;
}
