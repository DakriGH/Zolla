// parti.test.mjs — la libreria delle forme.
//
// Due proprietà, e sono quelle che tengono in piedi tutto il resto:
//   1. ogni forma guarda dalla parte giusta;
//   2. due forme vicine combaciano sulla faccia che si dividono.
// Se salta la seconda, il pianeta ha delle fessure. Se salta la prima, il
// pianeta si vede da dentro — e questo è successo davvero, la prima volta.

import { gruppo, ok, uguale, fine } from './aiuto.mjs';
import { parte, tutte, statistiche, ANGOLI, SPIGOLI } from '../src/vista/parti.js';

gruppo('la libreria delle 256 forme');

const s = statistiche();
uguale(s.forme + s.vuote, 256, 'tutte le 256 configurazioni hanno una voce');
uguale(s.vuote, 2, 'le sole configurazioni senza triangoli sono «tutto pieno» e «tutto vuoto»');
ok(!parte(0) && !parte(255), 'la cella tutta vuota e quella tutta piena non producono niente');

// ---------------------------------------------------------- l'orientamento
//
// Il riferimento è il campo trilineare che vale 1 negli angoli pieni e 0 in
// quelli vuoti: il suo gradiente punta verso la materia, quindi la normale di
// ogni triangolo — che guarda il vuoto — deve opporglisi.
//
// Serve un riferimento indipendente e locale come questo. La prima versione di
// questo controllo confrontava la normale con il centro di massa degli angoli
// pieni, e su configurazioni come due angoli in diagonale dava un verdetto
// senza senso: il centro di massa cadeva nel vuoto fra i due.
function campo(ref, x, y, z) {
  let v = 0;
  for (let c = 0; c < 8; c++) {
    if (!((ref >> c) & 1)) continue;
    const A = ANGOLI[c];
    v += (A[0] ? x : 1 - x) * (A[1] ? y : 1 - y) * (A[2] ? z : 1 - z);
  }
  return v;
}

let storte = 0;
for (let ref = 1; ref < 255; ref++) {
  const p = parte(ref);
  for (let t = 0; t < p.indici.length; t += 3) {
    const g = [0, 1, 2].map((q) => {
      const i = p.indici[t + q] * 3;
      return [p.pos[i], p.pos[i + 1], p.pos[i + 2]];
    });
    const u = [g[1][0] - g[0][0], g[1][1] - g[0][1], g[1][2] - g[0][2]];
    const v = [g[2][0] - g[0][0], g[2][1] - g[0][1], g[2][2] - g[0][2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const m = [0, 1, 2].map((a) => (g[0][a] + g[1][a] + g[2][a]) / 3);
    const h = 1e-4;
    const gr = [0, 1, 2].map((a) => {
      const p1 = [...m], p2 = [...m];
      p1[a] += h; p2[a] -= h;
      return (campo(ref, ...p1) - campo(ref, ...p2)) / (2 * h);
    });
    if (n[0] * gr[0] + n[1] * gr[1] + n[2] * gr[2] > -1e-9) storte++;
  }
}
uguale(storte, 0, 'ogni triangolo di ogni forma volta le spalle alla materia');

// -------------------------------------------------- il combaciare sui bordi
//
// Due celle vicine si dividono una faccia. Su quella faccia gli angoli sono
// gli stessi quattro per entrambe, quindi il taglio della forma DEVE dipendere
// solo da quei quattro: se dipendesse dagli altri, le due mesh non si
// toccherebbero e fra loro resterebbe una fessura.
//
// Si verifica raccogliendo i segmenti che ogni forma appoggia su una faccia
// del cubo unitario e controllando che due configurazioni con gli stessi
// quattro angoli su quella faccia li mettano negli stessi punti.
const FACCE_CUBO = [
  { asse: 0, val: 0 }, { asse: 0, val: 1 },
  { asse: 1, val: 0 }, { asse: 1, val: 1 },
  { asse: 2, val: 0 }, { asse: 2, val: 1 },
];

function impronta(ref, f) {
  const p = parte(ref);
  if (!p) return '';
  const punti = [];
  for (let n = 0; n < p.nVertici; n++) {
    const v = [p.pos[n * 3], p.pos[n * 3 + 1], p.pos[n * 3 + 2]];
    if (Math.abs(v[f.asse] - f.val) > 1e-9) continue;
    punti.push(v.map((x) => x.toFixed(4)).join(','));
  }
  return punti.sort().join(' | ');
}

/** Gli angoli che stanno sulla faccia `f`, come maschera. */
function angoliSullaFaccia(f) {
  return ANGOLI.map((A, c) => (A[f.asse] === f.val ? c : -1)).filter((c) => c >= 0);
}

let discordi = 0, confronti = 0;
for (const f of FACCE_CUBO) {
  const su = angoliSullaFaccia(f);
  const gruppi = new Map();
  for (let ref = 0; ref < 256; ref++) {
    // chiave = stato dei soli angoli appoggiati su questa faccia
    let chiave = 0;
    su.forEach((c, n) => { if ((ref >> c) & 1) chiave |= 1 << n; });
    const imp = impronta(ref, f);
    if (!gruppi.has(chiave)) { gruppi.set(chiave, imp); continue; }
    confronti++;
    if (gruppi.get(chiave) !== imp) discordi++;
  }
}
uguale(discordi, 0, `il taglio su una faccia dipende solo dai suoi quattro angoli (${confronti} confronti)`);

// ------------------------------------------------------------ i vertici stanno dove devono
let fuoriPosto = 0;
for (const p of tutte()) {
  if (!p) continue;
  for (let n = 0; n < p.nVertici; n++) {
    const v = [p.pos[n * 3], p.pos[n * 3 + 1], p.pos[n * 3 + 2]];
    if (v.some((x) => x < -1e-9 || x > 1 + 1e-9)) fuoriPosto++;
    // e l'angolo da cui prende il colore dev'essere davvero pieno
    if (!((p.ref >> p.angolo[n]) & 1)) fuoriPosto++;
  }
}
uguale(fuoriPosto, 0, 'i vertici stanno dentro il cubo unitario e prendono il colore da un angolo pieno');
uguale(SPIGOLI.length, 12, 'gli spigoli sono dodici');

fine();
