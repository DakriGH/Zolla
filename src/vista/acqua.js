// acqua.js — il mare, costruito sulla stessa griglia del pianeta.
//
// PERCHÉ NON UNA SFERA. La prima versione era una sfera al livello del mare
// che ricavava la profondità dal buffer di profondità della scena. Funzionava,
// e sbagliava due cose insieme:
//   • il contorno nero, che si calcola dalla profondità del terreno, faceva
//     affiorare attraverso l'acqua tutti i rilievi del FONDALE — il mare
//     sembrava graffiato;
//   • la riva dipendeva dalla precisione del buffer di profondità, cioè da
//     dove stava la camera.
//
// Qui la profondità è un dato, non una misura: ogni vertice del mare nasce
// sopra una colonna di terreno di cui si conosce la cima, e se la porta dietro
// come attributo. La riva diventa esatta per costruzione e indipendente dalla
// vista, e l'acqua può entrare nella passata delle normali insieme al terreno,
// che è ciò che toglie le graffiature.
//
// In più il mare esiste SOLO dove c'è del mare: le colonne emerse non
// producono triangoli.

import * as THREE from 'three';
import { direzione } from '../mondo/griglia.js';

/** Costruisce la mesh del mare di un corpo. Null se il pianeta è tutto asciutto. */
export function meshAcqua(corpo) {
  const g = corpo.griglia;
  const N = g.N;
  const R = g.raggio(g.kMare) + 0.35;

  const pos = [];
  const prof = [];
  const d = [0, 0, 0];

  // Profondità di una colonna, in strati sotto il livello del mare.
  const profonditaDi = (f, i, j) => g.kMare - corpo.cimaDi(f, Math.min(N - 1, i), Math.min(N - 1, j));

  for (let f = 0; f < 6; f++) {
    // Vertici della faccia: (N+1)² punti sui BORDI delle celle, non sui centri.
    // Sui bordi di faccia i punti delle due facce coincidono esattamente —
    // è la proprietà della mappatura, che tiene il bordo della faccia sul
    // bordo del cubo — quindi fra una faccia e l'altra non si apre nessuna
    // cucitura senza che nessuno debba saldare niente.
    const vx = new Float64Array((N + 1) * (N + 1));
    const vy = new Float64Array((N + 1) * (N + 1));
    const vz = new Float64Array((N + 1) * (N + 1));
    const vp = new Float64Array((N + 1) * (N + 1));

    for (let i = 0; i <= N; i++) {
      for (let j = 0; j <= N; j++) {
        direzione(f, (2 * i) / N - 1, (2 * j) / N - 1, d);
        const n = i * (N + 1) + j;
        vx[n] = d[0] * R; vy[n] = d[1] * R; vz[n] = d[2] * R;
        // La profondità al vertice è la media delle quattro colonne che lo
        // toccano: così la riva sfuma invece di seguire il quadretto.
        let s = 0, q = 0;
        for (let a = -1; a <= 0; a++) for (let b = -1; b <= 0; b++) {
          const ii = i + a, jj = j + b;
          if (ii < 0 || jj < 0 || ii >= N || jj >= N) continue;
          s += profonditaDi(f, ii, jj); q++;
        }
        vp[n] = q ? s / q : 0;
      }
    }

    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N; j++) {
        // Si disegna solo se almeno una colonna del quadretto è sommersa.
        if (profonditaDi(f, i, j) <= 0
          && profonditaDi(f, Math.min(N - 1, i + 1), j) <= 0
          && profonditaDi(f, i, Math.min(N - 1, j + 1)) <= 0
          && profonditaDi(f, Math.min(N - 1, i + 1), Math.min(N - 1, j + 1)) <= 0) continue;

        const a = i * (N + 1) + j, b = (i + 1) * (N + 1) + j;
        const c = (i + 1) * (N + 1) + j + 1, e = i * (N + 1) + j + 1;
        for (const [p, q, r] of [[a, b, c], [a, c, e]]) {
          for (const n of [p, q, r]) {
            pos.push(vx[n], vy[n], vz[n]);
            prof.push(vp[n]);
          }
        }
      }
    }
  }

  if (!pos.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aProf', new THREE.Float32BufferAttribute(prof, 1));
  geo.computeVertexNormals();
  geo.userData.triangoli = pos.length / 9;
  return geo;
}
