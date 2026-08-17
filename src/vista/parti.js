// parti.js — la libreria delle 256 forme, una per ogni configurazione degli
// otto angoli di una cella. È il pezzo che decide come sarà fatto il mondo.
//
// COME FUNZIONA IL MESHER (lo stesso schema di PlanetBuilder2022). Ogni cella
// della griglia duale ha otto angoli, ciascuno pieno o vuoto: otto bit, 256
// casi. Il mesher non calcola niente — cerca la forma corrispondente qui
// dentro e la deforma dentro gli otto vertici veri della cella sulla sfera.
//
// CI SONO DUE STILI, e la differenza fra i due è la differenza fra un terreno
// su cui si costruisce e uno su cui si scivola:
//
//   «a strati» (predefinito) — ogni angolo pieno porta il suo OTTANTE di
//     materia, e si disegnano solo le facce che confinano col vuoto. Le
//     superfici orizzontali restano orizzontali, quelle verticali verticali,
//     e un blocco isolato è un cubo. Il mondo torna prevedibile: si sa dove
//     si mette un blocco e cosa si ottiene. È quello che rende leggibile la
//     demo di Sven Frankson, dove ogni voxel «ha una superficie piatta dal
//     punto di vista di chi sta sul pianeta».
//
//   «smussate» — marching cubes classico, vertice a metà dello spigolo.
//     Morbido e organico, ma taglia OGNI dislivello a 45°: spariscono i piani
//     su cui appoggiare qualcosa e il terreno diventa una collina continua.
//     Resta come confronto, perché il paragone si fa guardando, non a parole.
//
// Le due proprietà che valgono per entrambi, e che i test verificano:
//   • ogni forma volta le spalle alla materia;
//   • il taglio su una faccia della cella dipende SOLO dai quattro angoli
//     appoggiati su quella faccia — che è ciò che impedisce alle celle vicine
//     di lasciare fessure fra loro.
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
 * I dodici spigoli, come coppie di angoli. Serve solo allo stile smussato.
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

/** Per ogni angolo, l'angolo vicino lungo ciascun asse (x, y, z). */
const VICINO = ANGOLI.map((A) => [0, 1, 2].map((a) => {
  const B = [...A];
  B[a] = 1 - B[a];
  return ANGOLI.findIndex((X) => X[0] === B[0] && X[1] === B[1] && X[2] === B[2]);
}));

export const STILI = {
  metaball: 'Metaball — sfere che si fondono',
  strati: 'A strati — superfici piatte, spigoli vivi',
  smussate: 'Smussate — marching cubes, senza piani',
};

// Le metaball non usano questa libreria: il loro campo dipende da un intorno
// più largo degli otto angoli di una cella, quindi non è precalcolabile e vive
// in metaball.js. Lo stile sta qui lo stesso perché è qui che si sceglie di
// cosa è fatto il mondo.
let stile = 'metaball';
let cache = null;

export function impostaStile(nome) {
  if (!STILI[nome] || nome === stile) return;
  stile = nome;
  cache = null;
}
export function stileAttivo() { return stile; }

// ------------------------------------------------------------- a strati
//
// Ogni angolo pieno occupa l'ottante di cella che gli sta attorno: un cubetto
// di mezza cella di lato. Della sua superficie si disegna solo quello che
// confina col vuoto, e questo è tutto l'algoritmo.
//
// Le facce che stanno sul BORDO della cella non si disegnano MAI, e non è una
// dimenticanza: quel confine non è vuoto, è la continuazione dello stesso
// blocco dentro la cella accanto. Un blocco intero è fatto di otto ottanti
// che vivono in otto celle diverse, e disegnare quei confini vorrebbe dire
// riempire il mondo di pareti interne invisibili.
//
// Perché ne esce un terreno «a strati»: se sotto è pieno e sopra è vuoto, i
// quattro ottanti bassi confinano col vuoto solo verso l'alto e disegnano un
// piano orizzontale a mezza altezza. Nient'altro. Il piano resta un piano.

function costruisciStrati(ref) {
  const pos = [], angolo = [], indici = [];
  const chiavi = new Map();

  const aggiungi = (p, c) => {
    const k = `${p[0]},${p[1]},${p[2]},${c}`;
    let i = chiavi.get(k);
    if (i === undefined) {
      i = pos.length / 3;
      pos.push(p[0], p[1], p[2]);
      angolo.push(c);
      chiavi.set(k, i);
    }
    return i;
  };

  // NIENTE UNIONE DEI QUADRETTI COMPLANARI, ed è una rinuncia consapevole.
  // Quando i quattro quadretti di un piano guardano tutti il vuoto — una
  // superficie piatta, cioè il caso più frequente — verrebbe voglia di
  // disegnarne uno solo: provato, e si passa da 427 mila triangoli a 385 mila.
  // Ma unendo spariscono i vertici a metà del bordo della cella, e la loro
  // presenza finisce per dipendere da angoli che stanno sulla faccia OPPOSTA:
  // la regola del combaciare salta in 24 casi su 1440, e il test lo prende.
  // Non si aprono buchi, ma restano giunzioni a T — crepe da un pixel e
  // normali che non si raccordano. Il dieci per cento di triangoli non vale un
  // invariante: quando servirà, l'unione va fatta nel mesher, fra celle, con un
  // greedy meshing che le giunzioni a T le sa gestire.
  for (let c = 0; c < 8; c++) {
    if (!((ref >> c) & 1)) continue;
    const A = ANGOLI[c];

    for (let a = 0; a < 3; a++) {
      if ((ref >> VICINO[c][a]) & 1) continue;   // di là c'è materia: niente faccia

      const b1 = (a + 1) % 3, b2 = (a + 2) % 3;
      // Il quad sta sul piano di mezzo dell'asse `a` e copre l'ottante negli
      // altri due: dal bordo della cella fino al centro.
      const q = [[A[b1], A[b2]], [0.5, A[b2]], [0.5, 0.5], [A[b1], 0.5]].map(([u, v]) => {
        const p = [0, 0, 0];
        p[a] = 0.5; p[b1] = u; p[b2] = v;
        return p;
      });

      // Il verso: la normale deve andare da qui verso il vuoto, cioè
      // dall'angolo verso il centro lungo l'asse `a`.
      const n = [0, 0, 0];
      n[a] = A[a] === 0 ? 1 : -1;
      const u1 = [0, 1, 2].map((t) => q[1][t] - q[0][t]);
      const u2 = [0, 1, 2].map((t) => q[2][t] - q[0][t]);
      const cr = [
        u1[1] * u2[2] - u1[2] * u2[1],
        u1[2] * u2[0] - u1[0] * u2[2],
        u1[0] * u2[1] - u1[1] * u2[0],
      ];
      if (cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] < 0) q.reverse();

      const v = q.map((p) => aggiungi(p, c));
      indici.push(v[0], v[1], v[2], v[0], v[2], v[3]);
    }
  }

  if (!indici.length) return null;
  return {
    ref,
    pos: Float32Array.from(pos),
    angolo: Uint8Array.from(angolo),
    indici: Uint16Array.from(indici),
    nVertici: pos.length / 3,
  };
}

// ------------------------------------------------------------- smussate

/** Posizione del vertice sullo spigolo `e`, misurata dall'angolo pieno. */
function puntoSpigolo(e, ref) {
  const [a, b] = SPIGOLI[e];
  const aPieno = (ref >> a) & 1;
  const t = 0.5;
  const A = ANGOLI[aPieno ? a : b], B = ANGOLI[aPieno ? b : a];
  return [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t];
}

function costruisciSmussata(ref) {
  const tri = TRI[ref];
  if (!tri || tri.length === 0) return null;

  const usato = new Map();
  const pos = [], angolo = [], indici = [];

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
  // numerazione degli angoli usata qui scambia y con z rispetto alla sua, che
  // è una riflessione (due). La terza inversione — quella della terna della
  // faccia — la fa il mesher, dove avviene il cambio di spazio.
  return {
    ref,
    pos: Float32Array.from(pos),
    angolo: Uint8Array.from(angolo),
    indici: Uint16Array.from(indici),
    nVertici: pos.length / 3,
  };
}

// ---------------------------------------------------------------- libreria

function costruisci() {
  const f = stile === 'strati' ? costruisciStrati : costruisciSmussata;
  const parti = new Array(256);
  for (let ref = 0; ref < 256; ref++) parti[ref] = f(ref);
  return parti;
}

/** La forma per una configurazione di angoli, o null se la cella non produce niente. */
export function parte(ref) {
  if (!cache) cache = costruisci();
  return cache[ref];
}

export function tutte() {
  if (!cache) cache = costruisci();
  return cache;
}

export function statistiche() {
  const p = tutte();
  let vuote = 0, tri = 0, vert = 0;
  for (const x of p) {
    if (!x) { vuote++; continue; }
    tri += x.indici.length / 3;
    vert += x.nVertici;
  }
  return { stile, forme: 256 - vuote, vuote, triangoli: tri, vertici: vert };
}
