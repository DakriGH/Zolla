// mesher.js — da chunk di blocchi a triangoli.
//
// Per ogni cella della griglia duale: si leggono gli otto angoli, si compone
// la bitmask, si prende la forma dalla libreria e la si DEFORMA dentro gli
// otto vertici veri della cella sulla sfera. È lo schema di PlanetBuilder2022,
// e il punto è che la forma non sa niente della sfera: vive in un cubo
// unitario, e la curvatura del pianeta gliela mette addosso l'interpolazione
// trilineare. Un pezzo solo da scrivere bene, e vale per ogni pianeta.
//
// Non importa il mondo: importa la griglia e i dati. Il mesher è vista, non
// stato, e questa separazione è quella che permetterà di rifare le mesh su un
// thread o su un client mentre lo stato vive altrove.

import * as THREE from 'three';
import { parte, stileAttivo } from './parti.js';
import { meshChunkMetaball } from './metaball.js';
import { RGB } from '../mondo/blocchi.js';
import { LATO_CHUNK } from '../mondo/griglia.js';

// Gli otto angoli della cella duale, come scostamenti (di, dj, dk).
// L'ordine DEVE essere quello di ANGOLI in parti.js: y è k, x è i, z è j.
const SCOSTA = [
  [0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0],
  [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1],
];

// Soglia di raccordo delle normali. Sotto, due facce vicine si fondono e la
// superficie appare liscia; sopra, restano due facce e lo spigolo si vede.
//
// Non è una preferenza estetica ma una necessità: senza raccordo, ogni cella
// del pianeta avrebbe una normale leggermente diversa dalla vicina (la sfera
// è curva) e col cel shading, che quantizza la luce in tre fasce, i confini
// fra le fasce si allineerebbero alla griglia. La griglia tornerebbe visibile
// dalla porta di servizio, dopo tutta la fatica fatta per nasconderla.
const COS_RACCORDO = Math.cos(42 * Math.PI / 180);

/**
 * Costruisce la geometria di un chunk.
 *
 * `ci, cj, ck` sono gli indici di chunk. Ritorna null se il chunk non produce
 * niente — cioè per tutto il sottosuolo e tutto il cielo, che è la gran parte
 * del pianeta e per cui non vale la pena allocare una mesh vuota.
 */
export function meshChunk(corpo, faccia, ci, cj, ck) {
  // Le metaball non passano dalla libreria delle forme: il loro campo dipende
  // da un intorno più largo degli otto angoli, quindi non è precalcolabile e
  // va campionato qui sul pianeta.
  if (stileAttivo() === 'metaball') return meshChunkMetaball(corpo, faccia, ci, cj, ck);

  const g = corpo.griglia;
  const L = LATO_CHUNK;
  const i0 = ci * L, j0 = cj * L, k0 = ck * L;

  // LA CORONA, e perché c'è. Una cella di mesh sta FRA i centri delle celle
  // (i, i+1), quindi la faccia copre da 0 a N: il suo bordo «alto» sconfina
  // nella faccia vicina, che è giusto, ma il bordo «basso» non lo copre
  // nessuno. Su un cubo alcuni bordi combaciano fine-con-inizio e si
  // chiudono da soli, altri inizio-con-inizio e lì si apre una FESSURA: si
  // vedeva il cielo attraverso il pianeta, lungo una linea che seguiva il
  // perimetro di una faccia.
  //
  // Rimedio: ogni faccia genera anche la fila i = −1 e j = −1. Alcune celle
  // di bordo finiscono così generate due volte, e va bene: i loro otto angoli
  // sono gli stessi punti, quindi le due copie hanno lo stesso contorno e non
  // possono aprire niente. Costa il tre per cento di triangoli, e chiude il
  // pianeta. L'alternativa — decidere a chi tocca ogni cella di bordo — non è
  // scrivibile come regola locale, perché le facce vicine sono ruotate fra
  // loro in modi diversi.
  const oi = ci === 0 ? -1 : 0;
  const oj = cj === 0 ? -1 : 0;

  // L'ANELLO, e perché serve. Le normali si raccordano mediando i triangoli
  // che toccano ogni vertice: se si guarda solo dentro il chunk, i vertici sul
  // suo bordo vedono metà dei triangoli che li toccano davvero, e la normale
  // che ne esce è diversa da quella calcolata dal chunk accanto. Con la luce a
  // fasce basta pochissimo perché quel salto faccia scattare una fascia
  // intera: sul pianeta comparivano righe chiare lungo tutti i bordi dei
  // chunk, che sembravano graffi e invece erano cuciture di luce.
  //
  // Rimedio: si costruisce anche un anello di celle attorno al chunk, lo si
  // usa SOLO per accumulare le normali, e poi lo si butta. Costa il doppio dei
  // triangoli calcolati, nessuno disegnato in più.
  const ANELLO = 1;

  // Blocchetto di appoggio: tipo e posizione di ogni angolo, presi una volta
  // sola. Senza, ogni angolo verrebbe ricalcolato otto volte, e il passaggio
  // da una faccia all'altra del cubo — che costa una proiezione — finirebbe
  // nel ciclo più interno.
  // Estremi delle celle di mesh, anello compreso, e blocchetto di appoggio
  // che le contiene tutte con i loro angoli.
  const aMin = oi - ANELLO, aMax = L - 1 + ANELLO;
  const bMin = oj - ANELLO, bMax = L - 1 + ANELLO;
  const cMin = -ANELLO, cMax = L - 1 + ANELLO;
  const S = L + 2 + 2 * ANELLO;

  const tipi = new Uint8Array(S * S * S);
  const px = new Float64Array(S * S * S);
  const py = new Float64Array(S * S * S);
  const pz = new Float64Array(S * S * S);
  const v = { faccia: 0, i: 0, j: 0 };
  const p = [0, 0, 0];

  let pieni = 0;
  for (let a = 0; a < S; a++) {
    for (let b = 0; b < S; b++) {
      g.vicina(faccia, i0, j0, a + aMin, b + bMin, v);
      for (let c = 0; c < S; c++) {
        const k = k0 + c + cMin;
        const n = (a * S + b) * S + c;
        const t = corpo.a(v.faccia, v.i, v.j, k);
        tipi[n] = t;
        if (t > 1) pieni++;
        g.centro(v.faccia, v.i, v.j, Math.max(0, Math.min(g.H - 1, k)), p);
        // Sotto la crosta e sopra il cielo la cella non esiste: si estrapola
        // il raggio, così le celle di bordo hanno comunque un angolo dove stare.
        if (k < 0 || k >= g.H) {
          const r = (g.R0 + k + 0.5) / g.raggio(Math.max(0, Math.min(g.H - 1, k)));
          p[0] *= r; p[1] *= r; p[2] *= r;
        }
        px[n] = p[0]; py[n] = p[1]; pz[n] = p[2];
      }
    }
  }
  if (pieni === 0 || pieni === S * S * S) return null;   // tutto cielo o tutta roccia

  const pos = [], col = [], nor = [], dentro = [];
  const vx = new Float64Array(8), vy = new Float64Array(8), vz = new Float64Array(8);

  for (let a = aMin; a <= aMax; a++) {
    for (let b = bMin; b <= bMax; b++) {
      for (let c = cMin; c <= cMax; c++) {
        if (k0 + c >= g.H || k0 + c < 0) continue;
        // Chi appartiene davvero al chunk, e chi è anello da buttare dopo.
        const suo = a >= oi && a < L && b >= oj && b < L && c >= 0 && c < L;

        // Nel blocchetto la cella globale i0+a sta all'indice a−aMin.
        const ba = a - aMin, bb = b - bMin, bc = c - cMin;
        let ref = 0;
        for (let q = 0; q < 8; q++) {
          const s = SCOSTA[q];
          const n = ((ba + s[0]) * S + (bb + s[1])) * S + (bc + s[2]);
          if (tipi[n] > 1) ref |= 1 << q;
          vx[q] = px[n]; vy[q] = py[n]; vz[q] = pz[n];
        }
        const forma = parte(ref);
        if (!forma) continue;

        // Deformazione trilineare della forma dentro gli otto vertici veri.
        // Gli indici seguono la numerazione degli angoli: x fra 0→1, z fra
        // 0→3, y fra 0→4.
        const base = pos.length / 3;
        for (let n = 0; n < forma.nVertici; n++) {
          const x = forma.pos[n * 3], y = forma.pos[n * 3 + 1], z = forma.pos[n * 3 + 2];
          const q = trilineare(vx, vy, vz, x, y, z);
          pos.push(q[0], q[1], q[2]);

          // Il colore viene dall'angolo PIENO dello spigolo, mai da una media
          // col vuoto: è così che le zolle restano strati riconoscibili e si
          // sfumano solo dove si toccano davvero.
          const s = SCOSTA[forma.angolo[n]];
          const t = tipi[((ba + s[0]) * S + (bb + s[1])) * S + (bc + s[2])];
          col.push(RGB[t * 3], RGB[t * 3 + 1], RGB[t * 3 + 2]);
        }
        // IL VERSO SI INVERTE QUI, e va fatto proprio qui. Le forme vivono in
        // una terna locale (x,y,z) = (i, k, j): x lungo la griglia, y in alto
        // perché è così che sono disegnate le forme, z lungo l'altra. Ma nel
        // mondo la terna della faccia è (i, j, k) = (destra, su, fuori) ed è
        // destrorsa: scambiare gli ultimi due assi la rende SINISTRORSA, e una
        // trasformazione che rovescia l'orientamento rovescia anche il verso
        // dei triangoli. Senza questo scambio il pianeta viene costruito al
        // rovescio — non invisibile, che sarebbe evidente, ma visto da dentro:
        // sembra un pianeta, illuminato in modo quasi credibile, e ci si
        // accorge dell'errore solo quando scavando si toglie il vuoto.
        const I = forma.indici;
        for (let n = 0; n < I.length; n += 3) {
          nor.push(base + I[n], base + I[n + 2], base + I[n + 1]);
          dentro.push(suo);
        }
      }
    }
  }

  if (!dentro.some(Boolean)) return null;
  return costruisci(pos, col, nor, dentro);
}

const _q = [0, 0, 0];

/** Interpolazione trilineare fra gli otto vertici della cella. */
function trilineare(vx, vy, vz, x, y, z) {
  // lungo x: 0→1 e 3→2 in basso, 4→5 e 7→6 in alto
  const w = [
    (1 - x) * (1 - z) * (1 - y), x * (1 - z) * (1 - y), x * z * (1 - y), (1 - x) * z * (1 - y),
    (1 - x) * (1 - z) * y, x * (1 - z) * y, x * z * y, (1 - x) * z * y,
  ];
  let ax = 0, ay = 0, az = 0;
  for (let n = 0; n < 8; n++) { ax += w[n] * vx[n]; ay += w[n] * vy[n]; az += w[n] * vz[n]; }
  _q[0] = ax; _q[1] = ay; _q[2] = az;
  return _q;
}

/**
 * Da liste di vertici e indici a geometria, con le normali raccordate.
 *
 * Due passate: la prima accumula per ogni posizione la somma delle normali dei
 * triangoli che la toccano (pesate per area, che è il peso giusto: un
 * triangolo grande deve contare più di una scaglia); la seconda decide, per
 * ogni angolo di ogni triangolo, se usare la media — superficie liscia — o la
 * normale della faccia — spigolo vivo.
 */
function costruisci(pos, col, idx, dentro) {
  const nTri = idx.length / 3;
  const somma = new Map();
  const fn = new Float32Array(nTri * 3);
  const chiave = (i) => `${Math.round(pos[i * 3] * 512)},${Math.round(pos[i * 3 + 1] * 512)},${Math.round(pos[i * 3 + 2] * 512)}`;
  const chiavi = new Array(idx.length);

  for (let t = 0; t < nTri; t++) {
    const a = idx[t * 3], b = idx[t * 3 + 1], c = idx[t * 3 + 2];
    const ux = pos[b * 3] - pos[a * 3], uy = pos[b * 3 + 1] - pos[a * 3 + 1], uz = pos[b * 3 + 2] - pos[a * 3 + 2];
    const wx = pos[c * 3] - pos[a * 3], wy = pos[c * 3 + 1] - pos[a * 3 + 1], wz = pos[c * 3 + 2] - pos[a * 3 + 2];
    // Non normalizzata: il suo modulo è il doppio dell'area, cioè il peso.
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    fn[t * 3] = nx; fn[t * 3 + 1] = ny; fn[t * 3 + 2] = nz;

    for (let q = 0; q < 3; q++) {
      const k = chiave(idx[t * 3 + q]);
      chiavi[t * 3 + q] = k;
      let s = somma.get(k);
      if (!s) { s = [0, 0, 0]; somma.set(k, s); }
      s[0] += nx; s[1] += ny; s[2] += nz;
    }
  }

  // Da qui in poi si scrivono solo i triangoli del chunk: quelli dell'anello
  // hanno già fatto il loro lavoro nell'accumulo qui sopra.
  let nUscita = 0;
  for (let t = 0; t < nTri; t++) if (dentro[t]) nUscita++;

  const P = new Float32Array(nUscita * 9);
  const N = new Float32Array(nUscita * 9);
  const C = new Float32Array(nUscita * 9);

  let u = 0;
  for (let t = 0; t < nTri; t++) {
    if (!dentro[t]) continue;
    let nx = fn[t * 3], ny = fn[t * 3 + 1], nz = fn[t * 3 + 2];
    const fl = Math.hypot(nx, ny, nz) || 1;
    nx /= fl; ny /= fl; nz /= fl;

    for (let q = 0; q < 3; q++) {
      const i = idx[t * 3 + q], o = (u * 3 + q) * 3;
      P[o] = pos[i * 3]; P[o + 1] = pos[i * 3 + 1]; P[o + 2] = pos[i * 3 + 2];
      C[o] = col[i * 3]; C[o + 1] = col[i * 3 + 1]; C[o + 2] = col[i * 3 + 2];

      const s = somma.get(chiavi[t * 3 + q]);
      const sl = Math.hypot(s[0], s[1], s[2]) || 1;
      const mx = s[0] / sl, my = s[1] / sl, mz = s[2] / sl;
      if (mx * nx + my * ny + mz * nz >= COS_RACCORDO) {
        N[o] = mx; N[o + 1] = my; N[o + 2] = mz;
      } else {
        N[o] = nx; N[o + 1] = ny; N[o + 2] = nz;
      }
    }
    u++;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(C, 3));
  geo.userData.triangoli = nUscita;
  return geo;
}

/** Tutti i chunk di un corpo, come mappa id → geometria. Solo quelli che producono. */
export function meshTutto(corpo) {
  const g = corpo.griglia;
  const out = new Map();
  let tri = 0;
  for (let f = 0; f < 6; f++) {
    for (let ci = 0; ci < g.chunkI; ci++) {
      for (let cj = 0; cj < g.chunkI; cj++) {
        for (let ck = 0; ck < g.chunkK; ck++) {
          const geo = meshChunk(corpo, f, ci, cj, ck);
          if (!geo) continue;
          out.set(`${f}.${ci}.${cj}.${ck}`, geo);
          tri += geo.userData.triangoli;
        }
      }
    }
  }
  out.triangoli = tri;
  return out;
}
