// parti.js — la libreria delle 256 forme, una per ogni configurazione degli
// otto angoli di una cella. È il pezzo che decide come sarà fatto il mondo.
//
// COME FUNZIONA IL MESHER (lo stesso schema di PlanetBuilder2022). Ogni cella
// della griglia duale ha otto angoli, ciascuno pieno o vuoto: otto bit, 256
// casi. Il mesher non calcola niente — cerca la forma corrispondente qui
// dentro e la deforma dentro gli otto vertici veri della cella sulla sfera.
//
// LA LIBRERIA È IL PUNTO DI VARIAZIONE, ed è per questo che è un file suo.
// Sven Frankson le sue forme le ha MODELLATE in Blender, poche a mano e le
// 256 riempite per rotazione e specchio: è il motivo per cui il suo terreno è
// morbido e insieme leggibile, perché quelle superfici sono disegnate da una
// persona. Noi asset non ne abbiamo, quindi le generiamo.
//
// La versione di oggi le genera col marching cubes classico: vertice a metà
// dello spigolo fra un angolo pieno e uno vuoto. Non è una scorciatoia
// qualsiasi, è la scelta con il miglior rapporto fra risultato e rischio:
//   • le superfici piane restano piane e costano DUE triangoli, non trenta —
//     un campo di densità campionato finemente le avrebbe frammentate;
//   • le pareti verticali restano verticali;
//   • i gradini vengono smussati a 45°, che è già l'aspetto giusto;
//   • la tenuta è garantita per costruzione: i vertici stanno sugli spigoli
//     CONDIVISI fra celle vicine, quindi due celle adiacenti li mettono
//     esattamente negli stessi punti e fra le due mesh non può aprirsi una
//     fessura. È la proprietà che il test verifica.
//
// Quello che questa versione NON dà è il blocco isolato a forma di cubo
// smussato: col marching cubes viene un ottaedro appuntito. In un terreno
// vero i blocchi isolati sono rari, quindi si comincia da qui e si guarda.
// Se servirà meglio, si cambia SOLO questo file: il mesher chiede `parte(ref)`
// e non sa né vuole sapere da dove esca.
//
// CONVENZIONE DEI BIT, la stessa di PlanetBuilder2022 — cambiarla senza
// cambiare la tabella dei triangoli produce un mondo rovesciato:
//   y è la verticale (lo strato k), x e z sono i due assi della faccia.
//   bit 0..3 = strato basso, in giro: (0,0,0) (1,0,0) (1,0,1) (0,0,1)
//   bit 4..7 = strato alto,  in giro: (0,1,0) (1,1,0) (1,1,1) (0,1,1)

import { TRI } from './mc-tri.js';

/** Posizione locale degli otto angoli, in [0,1]³. */
export const ANGOLI = [
  [0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1],
  [0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1],
];

/**
 * I dodici spigoli, come coppie di angoli.
 *
 * L'ordine è quello che la tabella dei triangoli si aspetta (Bourke): i primi
 * quattro girano sullo strato basso, i secondi quattro sullo strato alto, gli
 * ultimi quattro sono i montanti verticali. Non è riordinabile a piacere.
 */
export const SPIGOLI = [
  [0, 1], [1, 2], [2, 3], [3, 0],
  [4, 5], [5, 6], [6, 7], [7, 4],
  [0, 4], [1, 5], [2, 6], [3, 7],
];

/**
 * Dove cade il vertice sullo spigolo, misurato dall'angolo PIENO.
 *
 * 0.5 è il marching cubes canonico. Alzarlo gonfia il solido verso il vuoto e
 * rende il mondo più cubico, abbassarlo lo assottiglia. Resta un parametro
 * unico e globale perché è questo che tiene la tenuta: due celle vicine devono
 * mettere il vertice nello stesso punto dello spigolo condiviso, e l'unico
 * modo sicuro è che non dipenda dalla cella.
 */
export let PIENEZZA = 0.5;

let cache = null;

export function impostaPienezza(v) {
  const n = Math.max(0.2, Math.min(0.8, v));
  if (n === PIENEZZA) return;
  PIENEZZA = n;
  cache = null;
}

/** Posizione del vertice sullo spigolo `e`, dati gli angoli pieni. */
function puntoSpigolo(e, ref) {
  const [a, b] = SPIGOLI[e];
  const aPieno = (ref >> a) & 1;
  // t si misura sempre dall'angolo pieno verso il vuoto: così la forma non
  // dipende da quale dei due capi è pieno, e resta simmetrica.
  const t = PIENEZZA;
  const A = ANGOLI[aPieno ? a : b], Bp = ANGOLI[aPieno ? b : a];
  return [A[0] + (Bp[0] - A[0]) * t, A[1] + (Bp[1] - A[1]) * t, A[2] + (Bp[2] - A[2]) * t];
}

/**
 * Costruisce tutte e 256 le parti.
 *
 * Ogni parte porta con sé, per ogni vertice, l'angolo PIENO da cui viene: è
 * quello che dà il colore. Prendere il materiale dall'angolo pieno e non da
 * una media dei due è ciò che fa apparire le zolle come strati distinti che
 * sfumano ai bordi, invece che come una poltiglia di colori medi.
 */
function costruisci() {
  const parti = new Array(256);
  for (let ref = 0; ref < 256; ref++) {
    const tri = TRI[ref];
    if (!tri || tri.length === 0) { parti[ref] = null; continue; }

    // Un vertice per spigolo attraversato, condiviso fra i triangoli della
    // parte: meno vertici da deformare nel ciclo caldo del mesher.
    const usato = new Map();
    const pos = [];
    const angolo = [];
    const indici = [];

    for (const e of tri) {
      let idx = usato.get(e);
      if (idx === undefined) {
        idx = pos.length / 3;
        const p = puntoSpigolo(e, ref);
        pos.push(p[0], p[1], p[2]);
        const [a, b] = SPIGOLI[e];
        angolo.push(((ref >> a) & 1) ? a : b);
        usato.set(e, idx);
      }
      indici.push(idx);
    }

    // Nessuno scambio di indici, e non è una dimenticanza: le inversioni sono
    // DUE e si annullano. La tabella di Bourke gira i triangoli assumendo
    // «dentro = sotto la soglia», mentre qui dentro è il pieno (una); e la
    // numerazione degli angoli usata qui scambia y con z rispetto alla sua,
    // che è una riflessione (due). Verificato caso per caso in parti.test.mjs
    // confrontando ogni normale con la direzione della materia: se un giorno
    // il pianeta si vedrà solo da dentro, è di qui che si comincia.

    parti[ref] = {
      ref,
      pos: Float32Array.from(pos),
      angolo: Uint8Array.from(angolo),
      indici: Uint16Array.from(indici),
      nVertici: pos.length / 3,
    };
  }
  return parti;
}

/** La parte per una configurazione di angoli, o null se la cella è tutta piena o tutta vuota. */
export function parte(ref) {
  if (!cache) cache = costruisci();
  return cache[ref];
}

export function tutte() {
  if (!cache) cache = costruisci();
  return cache;
}

/** Statistiche della libreria: quante forme, quanti triangoli in tutto. */
export function statistiche() {
  const p = tutte();
  let vuote = 0, tri = 0, vert = 0;
  for (const x of p) {
    if (!x) { vuote++; continue; }
    tri += x.indici.length / 3;
    vert += x.nVertici;
  }
  return { forme: 256 - vuote, vuote, triangoli: tri, vertici: vert, pienezza: PIENEZZA };
}
