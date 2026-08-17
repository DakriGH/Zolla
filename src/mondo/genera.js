// genera.js — il terreno e i suoi biomi.
//
// L'IDEA CENTRALE, quella che fa il look: un bioma non è un colore, è una
// SEQUENZA VERTICALE DI ZOLLE. In riva al mare, scendendo, si incontra sabbia
// per tre strati e poi roccia; nell'entroterra erba per uno, terra per tre,
// poi roccia. È da lì che nascono le fasce di materiale che si vedono
// affacciandosi su una scarpata — non da un colore spalmato sulla superficie.
//
// Il mesher poi prende il colore per VERTICE dal blocco più vicino, quindi le
// fasce si sfumano l'una nell'altra da sole invece di tagliarsi netto.
//
// Tutto è funzione del seme e della posizione: nessuno stato, nessun
// Math.random, stesso risultato in Node e nel browser.

import { fbm, creste } from './rumore.js';
import { B } from './blocchi.js';

// I biomi. `zolle` si legge dall'alto in basso: [materiale, quanti strati].
// L'ultima voce vale «da qui in giù per sempre».
//
// Nota sui numeri: gli spessori sono piccoli (1–4) perché è la loro somma che
// decide quanto è alta la parete colorata di una scarpata. Con spessori da 10
// il pianeta diventa una torta a strati e sparisce l'impressione di suolo.
export const BIOMI = {
  spiaggia:  { nome: 'spiaggia',  zolle: [[B.SABBIA, 4], [B.ARGILLA, 2], [B.ROCCIA, 0]] },
  prateria:  { nome: 'prateria',  zolle: [[B.ERBA, 1], [B.TERRA, 3], [B.ROCCIA, 0]] },
  bosco:     { nome: 'bosco',     zolle: [[B.ERBA_SCURA, 1], [B.TERRA, 4], [B.ROCCIA, 0]] },
  deserto:   { nome: 'deserto',   zolle: [[B.SABBIA, 5], [B.ARGILLA, 3], [B.ROCCIA, 0]] },
  savana:    { nome: 'savana',    zolle: [[B.ERBA_SECCA, 1], [B.ARGILLA, 3], [B.ROCCIA, 0]] },
  montagna:  { nome: 'montagna',  zolle: [[B.ROCCIA, 0]] },
  vetta:     { nome: 'vetta',     zolle: [[B.NEVE, 3], [B.ROCCIA, 0]] },
  tundra:    { nome: 'tundra',    zolle: [[B.NEVE, 2], [B.TERRA, 2], [B.ROCCIA, 0]] },
  vulcanico: { nome: 'vulcanico', zolle: [[B.BASALTO, 6], [B.ROCCIA, 0]] },
  fondale:   { nome: 'fondale',   zolle: [[B.SABBIA, 3], [B.ROCCIA, 0]] },
};

/**
 * Il campo del pianeta in una direzione: quanto è alto, caldo e umido.
 * L'input è una direzione unitaria, quindi il rumore è 3-D e sulla sfera non
 * esiste nessuna cucitura da nascondere.
 */
export function campo(dx, dy, dz, seme, ampiezza) {
  const s = 1.35;
  const x = dx * s, y = dy * s, z = dz * s;

  // Continenti: la banda larga. Il termine a creste si somma solo sopra il
  // livello del mare, così le montagne sono affilate ma i fondali restano
  // dolci — un fondale a creste è solo rumore che nessuno vedrà mai.
  // Il +0.14 alza il livello delle terre rispetto al mare. Senza, il rumore è
  // centrato sullo zero e viene fuori un pianeta sommerso al 60% con isole
  // basse: giusto per la Terra, sbagliato per un posto in cui si gioca, dove
  // la terra deve essere il soggetto e l'acqua la cornice.
  // Poche ottave, di proposito. Con cinque ottave sul continente e quattro
  // sulle creste il terreno diventa spugnoso: l'ottava più alta ha un periodo
  // di tre o quattro celle, cioè ogni colonna finisce a una quota diversa
  // dalla vicina e la superficie si riempie di spuntoni. Misurato: il 15%
  // delle colonne vicine aveva due o più strati di dislivello. Un mondo in cui
  // si cammina vuole ampie zone piatte e dislivelli netti ma radi.
  const cont = fbm(x, y, z, seme, 4) + 0.14;
  const cr = creste(x * 1.6, y * 1.6, z * 1.6, seme + 101, 3);
  // Le creste al quadrato facevano LAME: dorsali spesse una cella e alte
  // dodici strati sul terreno intorno, che dall'orbita sembravano graffi
  // bianchi sul pianeta. Al quadrato una funzione già a cuspide diventa un
  // rasoio. Lineare, e pesata meno, dà crinali larghi su cui si cammina.
  const h = (cont * 0.72 + Math.max(0, cont) * cr * 0.8) * ampiezza;

  // Temperatura: fredda ai poli, e cala salendo. Il polo è l'asse Y — un asse
  // ce l'ha anche un pianeta bizzarro, e serve a far sì che i biomi formino
  // fasce riconoscibili invece di una macchia di leopardo.
  //
  // Il quadrato della latitudine, non la latitudine: con un calo lineare la
  // temperatura media finiva sotto le soglie fredde e usciva un pianeta di
  // neve al 45%. Al quadrato la fascia temperata è larga e il freddo resta
  // dov'è, cioè in cima e agli estremi — che è anche come funziona davvero,
  // l'insolazione va col coseno.
  const lat = Math.abs(dy);
  const temp = 1 - lat * lat * 1.08 + fbm(x * 1.7, y * 1.7, z * 1.7, seme + 211, 3) * 0.3
    - Math.max(0, h) / ampiezza * 0.45;

  const umid = fbm(x * 2.2, y * 2.2, z * 2.2, seme + 307, 4) * 0.5 + 0.5;

  return { h, temp, umid };
}

/** Quale bioma, dati il campo e la quota rispetto al mare. */
export function bioma(h, temp, umid, ampiezza) {
  if (h < -0.5) return BIOMI.fondale;
  if (h < 0.9) return BIOMI.spiaggia;

  const alto = h / ampiezza;
  if (alto > 0.88) return temp < 0.32 ? BIOMI.vetta : BIOMI.montagna;
  if (alto > 0.68) return BIOMI.montagna;

  if (temp < 0.05) return BIOMI.tundra;
  if (temp > 0.80 && umid < 0.38) return BIOMI.deserto;
  if (temp > 0.80) return BIOMI.savana;
  if (umid > 0.60) return BIOMI.bosco;
  return BIOMI.prateria;
}

/**
 * Il materiale a profondità `giu` (0 = primo strato sotto la superficie).
 * È qui che la sequenza di zolle diventa un blocco.
 */
export function zollaA(bio, giu) {
  let acc = 0;
  for (const [mat, spessore] of bio.zolle) {
    if (spessore === 0) return mat;
    acc += spessore;
    if (giu < acc) return mat;
  }
  return B.ROCCIA;
}
