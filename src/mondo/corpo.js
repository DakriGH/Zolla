// corpo.js — un corpo celeste: i suoi dati, le sue modifiche, la sua gravità.
//
// Un mondo non è «il pianeta»: è una scena di corpi. Anche adesso che ce n'è
// uno solo e sferico, l'astrazione sta in piedi da subito, perché la gravità
// alla Mario Galaxy — pianeti a ciambella, a manubrio, cilindri — non è una
// funzionalità che si aggiunge dopo a un motore scritto attorno a «giù è verso
// l'origine»: o c'è dal principio o si riscrive tutto.
//
// LA GRAVITÀ NON SI RICAVA MAI DALLA MESH. Super Mario Galaxy (lo si vede nel
// decompilato Petari) la costruisce con una quindicina di volumi analitici —
// punto, segmento, disco, cono, toro — ognuno con una priorità: si prende
// quella dei volumi a priorità più alta che contengono il giocatore, e si
// sommano fra loro. È una struttura che si progetta come si vuole giocare,
// non un sottoprodotto della geometria. Qui la forma è già quella, con un solo
// tipo di volume implementato.
//
// PER LA RETE. I dati generati dal seme non sono stato: si rifanno identici da
// entrambe le parti. Lo stato vero è `delta`, cioè solo quello che i giocatori
// hanno cambiato, indicizzato per chunk e serializzabile. È il motivo per cui
// niente qui dentro importa three.js.

import { Griglia, LATO_CHUNK } from './griglia.js';
import { campo, bioma, zollaA } from './genera.js';
import { B, solido } from './blocchi.js';

// ------------------------------------------------------------ volumi di gravità

/** Gravità verso un punto. Il caso del pianeta sferico. */
export function gravitaPunto(centro = [0, 0, 0], priorita = 0, raggio = Infinity) {
  return {
    tipo: 'punto', centro, priorita, raggio,
    contiene(px, py, pz) {
      return Math.hypot(px - centro[0], py - centro[1], pz - centro[2]) <= raggio;
    },
    verso(px, py, pz, out = [0, 0, 0]) {
      const x = centro[0] - px, y = centro[1] - py, z = centro[2] - pz;
      const l = Math.hypot(x, y, z) || 1;
      out[0] = x / l; out[1] = y / l; out[2] = z / l;
      return out;
    },
  };
}

/**
 * «Giù» in un punto: priorità più alta fra i volumi che lo contengono, e somma
 * fra quelli a pari priorità. Se non lo contiene nessuno, resta l'ultimo
 * «giù» conosciuto — che è quello che impedisce al giocatore di capovolgersi
 * di colpo saltando fuori dal campo.
 */
export function giu(volumi, px, py, pz, ripiego = [0, -1, 0], out = [0, 0, 0]) {
  let miglior = -Infinity;
  for (const v of volumi) if (v.contiene(px, py, pz) && v.priorita > miglior) miglior = v.priorita;
  if (miglior === -Infinity) {
    out[0] = ripiego[0]; out[1] = ripiego[1]; out[2] = ripiego[2];
    return out;
  }
  let x = 0, y = 0, z = 0;
  const t = [0, 0, 0];
  for (const v of volumi) {
    if (v.priorita !== miglior || !v.contiene(px, py, pz)) continue;
    v.verso(px, py, pz, t);
    x += t[0]; y += t[1]; z += t[2];
  }
  const l = Math.hypot(x, y, z) || 1;
  out[0] = x / l; out[1] = y / l; out[2] = z / l;
  return out;
}

// -------------------------------------------------------------------- corpo

export class Corpo {
  constructor({ N = 64, H = 32, kMare = 12, seme = 1337, nome = 'pianeta' } = {}) {
    this.nome = nome;
    this.seme = seme;
    this.griglia = new Griglia({ N, H, kMare });
    this.volumi = [gravitaPunto([0, 0, 0], 0)];

    const g = this.griglia;
    this.dati = new Uint8Array(g.numeroCelle());
    // Le modifiche dei giocatori, separate dal terreno generato: chunk → (indice locale → tipo).
    this.delta = new Map();
    this.genera();
  }

  /** Ampiezza del rilievo: quanti strati fra il fondale medio e le vette. */
  get ampiezza() { return Math.max(4, Math.round(this.griglia.H * 0.42)); }

  indice(faccia, i, j, k) {
    const { N, H } = this.griglia;
    return ((faccia * N + i) * N + j) * H + k;
  }

  a(faccia, i, j, k) {
    if (k < 0) return B.ROCCIA;                       // sotto la crosta è pieno
    if (k >= this.griglia.H) return B.VUOTO;          // sopra è cielo
    return this.dati[this.indice(faccia, i, j, k)];
  }

  solidoA(faccia, i, j, k) { return solido(this.a(faccia, i, j, k)); }

  /**
   * Genera tutto il corpo. Si lavora per COLONNA, non per cella: il rumore si
   * valuta una volta ogni (faccia,i,j) invece che una volta per cella. A N=64
   * sono 24 mila valutazioni invece di 786 mila, ed è la differenza fra un
   * pianeta che appare e uno che si fa aspettare.
   */
  genera() {
    const g = this.griglia;
    const { N, H, kMare } = g;
    const amp = this.ampiezza;
    const d = [0, 0, 0];

    for (let f = 0; f < 6; f++) {
      for (let i = 0; i < N; i++) {
        for (let j = 0; j < N; j++) {
          g.centro(f, i, j, 0, d);
          const l = Math.hypot(d[0], d[1], d[2]) || 1;
          const c = campo(d[0] / l, d[1] / l, d[2] / l, this.seme, amp);
          const bio = bioma(c.h, c.temp, c.umid, amp);

          // Lo strato più alto occupato dal terreno.
          const cima = Math.max(0, Math.min(H - 1, Math.round(kMare + c.h)));
          const base = this.indice(f, i, j, 0);

          for (let k = 0; k <= cima; k++) this.dati[base + k] = zollaA(bio, cima - k);
          for (let k = cima + 1; k <= kMare && k < H; k++) this.dati[base + k] = B.ACQUA;
          for (let k = Math.max(cima + 1, kMare + 1); k < H; k++) this.dati[base + k] = B.VUOTO;
        }
      }
    }
  }

  // ------------------------------------------------------------- modifiche

  /**
   * Cambia una cella e registra il delta. Ritorna l'elenco dei chunk da
   * rifare: quello della cella più i confinanti, perché la mesh di un chunk
   * dipende anche dal primo anello di celle dei vicini.
   */
  imposta(faccia, i, j, k, tipo) {
    const g = this.griglia;
    if (!g.dentro(k)) return [];
    const idx = this.indice(faccia, i, j, k);
    if (this.dati[idx] === tipo) return [];
    this.dati[idx] = tipo;

    const id = g.idChunk(faccia, i, j, k);
    let m = this.delta.get(id);
    if (!m) { m = new Map(); this.delta.set(id, m); }
    m.set(idx, tipo);

    return this.chunkToccati(faccia, i, j, k);
  }

  /** I chunk la cui mesh cambia se cambia questa cella. */
  chunkToccati(faccia, i, j, k) {
    const g = this.griglia;
    const set = new Set();
    const v = { faccia: 0, i: 0, j: 0 };
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      g.vicina(faccia, i, j, di, dj, v);
      for (let dk = -1; dk <= 1; dk++) {
        const nk = k + dk;
        if (g.dentro(nk)) set.add(g.idChunk(v.faccia, v.i, v.j, nk));
      }
    }
    return [...set];
  }

  /** Le modifiche in forma spedibile. È il pacchetto che un server manderebbe. */
  esportaDelta() {
    const out = {};
    for (const [id, m] of this.delta) out[id] = [...m].flat();
    return { seme: this.seme, N: this.griglia.N, H: this.griglia.H, delta: out };
  }

  importaDelta(pacchetto) {
    for (const [id, piatto] of Object.entries(pacchetto.delta || {})) {
      let m = this.delta.get(id);
      if (!m) { m = new Map(); this.delta.set(id, m); }
      for (let n = 0; n < piatto.length; n += 2) {
        m.set(piatto[n], piatto[n + 1]);
        this.dati[piatto[n]] = piatto[n + 1];
      }
    }
  }

  // ---------------------------------------------------------------- utilità

  giu(px, py, pz, out) { return giu(this.volumi, px, py, pz, [0, -1, 0], out); }

  /** Lo strato più alto solido in una colonna, o −1. Serve a posare le cose. */
  cimaDi(faccia, i, j) {
    for (let k = this.griglia.H - 1; k >= 0; k--) if (this.solidoA(faccia, i, j, k)) return k;
    return -1;
  }

  statistiche() {
    const g = this.griglia;
    return {
      nome: this.nome, seme: this.seme, N: g.N, H: g.H,
      raggioMare: g.Rmare, celle: g.numeroCelle(),
      chunk: 6 * g.chunkI * g.chunkI * g.chunkK,
      modificate: [...this.delta.values()].reduce((s, m) => s + m.size, 0),
    };
  }
}

export { LATO_CHUNK };
