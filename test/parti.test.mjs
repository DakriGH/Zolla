// parti.test.mjs — la libreria delle forme.
//
// Due proprietà, e sono quelle che tengono in piedi tutto il resto:
//   1. ogni forma guarda dalla parte giusta;
//   2. due forme vicine combaciano sulla faccia che si dividono.
// Se salta la seconda, il pianeta ha delle fessure. Se salta la prima, il
// pianeta si vede da dentro — e questo è successo davvero, la prima volta.

import { gruppo, ok, uguale, fine } from './aiuto.mjs';
import { parte, tutte, statistiche, impostaStile, STILI, ANGOLI, SPIGOLI } from '../src/vista/parti.js';

// Tutti i controlli girano su ENTRAMBI gli stili: la libreria è il punto in cui
// il progetto cambierà ancora, e un controllo che vale solo per la forma di
// oggi non serve a niente domani.
// Le metaball restano fuori: non usano questa libreria, il loro campo si
// campiona sul pianeta e i suoi controlli stanno in mondo.test.mjs.
for (const nome of ['strati', 'smussate']) {
  impostaStile(nome);
  gruppo(`forme «${nome}»`);

  const s = statistiche();
  uguale(s.forme + s.vuote, 256, 'tutte le 256 configurazioni hanno una voce');
  uguale(s.vuote, 2, 'le sole configurazioni senza triangoli sono «tutto pieno» e «tutto vuoto»');
  ok(!parte(0) && !parte(255), 'la cella tutta vuota e quella tutta piena non producono niente');

  // ---------------------------------------------------------- l'orientamento
  //
  // Il riferimento dev'essere LOCALE AL TRIANGOLO: ogni vertice sa da quale
  // angolo pieno viene il suo colore, e la normale deve puntare lontano dal
  // baricentro di quegli angoli.
  //
  // Il riferimento locale è tutto il punto. La prima versione di questo
  // controllo usava il centro di massa di TUTTI gli angoli pieni della cella, e
  // su configurazioni come due angoli in diagonale dava un verdetto senza
  // senso, perché quel centro cadeva nel vuoto fra i due. La seconda usava il
  // gradiente del campo trilineare: giusto per le forme smussate, che stanno
  // sugli spigoli, ma non per gli ottanti, le cui facce stanno sui piani di
  // mezzo dove quel gradiente non dice più da che parte è la materia.
  let storte = 0, triangoli = 0;
  for (let ref = 1; ref < 255; ref++) {
    const p = parte(ref);
    if (!p) continue;
    for (let t = 0; t < p.indici.length; t += 3) {
      triangoli++;
      const idx = [p.indici[t], p.indici[t + 1], p.indici[t + 2]];
      const g = idx.map((i) => [p.pos[i * 3], p.pos[i * 3 + 1], p.pos[i * 3 + 2]]);
      const u = [0, 1, 2].map((a) => g[1][a] - g[0][a]);
      const v = [0, 1, 2].map((a) => g[2][a] - g[0][a]);
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const centro = [0, 1, 2].map((a) => (g[0][a] + g[1][a] + g[2][a]) / 3);
      const materia = [0, 1, 2].map((a) => idx.reduce((s2, i) => s2 + ANGOLI[p.angolo[i]][a], 0) / 3);
      const d = [0, 1, 2].reduce((s2, a) => s2 + n[a] * (centro[a] - materia[a]), 0);
      if (d <= 1e-9) storte++;
    }
  }
  uguale(storte, 0, `ogni triangolo volta le spalle alla materia (${triangoli} triangoli)`);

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
  const punti = new Set();
  for (let n = 0; n < p.nVertici; n++) {
    const v = [p.pos[n * 3], p.pos[n * 3 + 1], p.pos[n * 3 + 2]];
    if (Math.abs(v[f.asse] - f.val) > 1e-9) continue;
    punti.add(v.map((x) => x.toFixed(4)).join(','));
  }
  return [...punti].sort().join(' | ');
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
}

impostaStile('strati');
fine();
