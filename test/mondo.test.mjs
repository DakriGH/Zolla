// mondo.test.mjs — il pianeta intero: generazione, tenuta della mesh, scavo.
//
// IL CONTROLLO PIÙ IMPORTANTE DEL PROGETTO è la tenuta stagna. Una superficie
// chiusa ha una proprietà che si verifica contando: ogni spigolo dei triangoli
// deve comparire un numero PARI di volte, perché ogni spigolo separa due
// triangoli. Se ne compare uno solo, lì c'è un buco.
//
// Questo controllo, scritto prima, avrebbe trovato da solo la fessura che
// invece è stata vista a occhio: una linea lungo il perimetro di una faccia
// dove si vedeva il cielo attraverso il pianeta. Il motivo era che le celle di
// mesh coprono da 0 a N, quindi il bordo «basso» di ogni faccia non lo copriva
// nessuno.

import { gruppo, ok, uguale, fine } from './aiuto.mjs';
import { Corpo, gravitaPunto, giu } from '../src/mondo/corpo.js';
import { meshTutto, meshChunk } from '../src/vista/mesher.js';
import { meshAcqua } from '../src/vista/acqua.js';
import { B, solido } from '../src/mondo/blocchi.js';
import { impostaStile } from '../src/vista/parti.js';

gruppo('il pianeta');

// Piccolo di proposito: la tenuta è una proprietà locale, e a N=16 il
// controllo gira in un secondo invece che in un minuto.
// La tenuta si verifica sulle forme a strati, che sono quelle senza casi
// speciali. Le metaball hanno un difetto noto e misurato, controllato più giù.
impostaStile('strati');
const c = new Corpo({ N: 16, H: 16, kMare: 6, seme: 4242 });

// ------------------------------------------------------------ determinismo
{
  const d = new Corpo({ N: 16, H: 16, kMare: 6, seme: 4242 });
  let diverse = 0;
  for (let n = 0; n < c.dati.length; n++) if (c.dati[n] !== d.dati[n]) diverse++;
  uguale(diverse, 0, 'lo stesso seme dà lo stesso pianeta, cella per cella');

  const e = new Corpo({ N: 16, H: 16, kMare: 6, seme: 4243 });
  let uguali = 0;
  for (let n = 0; n < c.dati.length; n++) if (c.dati[n] === e.dati[n]) uguali++;
  ok(uguali < c.dati.length * 0.98, 'un seme diverso dà un pianeta diverso',
    `${(uguali * 100 / c.dati.length).toFixed(1)}% di celle in comune`);
}

// ------------------------------------------------------- il mondo ha senso
{
  let acqua = 0, terra = 0, cielo = 0;
  for (const v of c.dati) {
    if (v === B.ACQUA) acqua++; else if (solido(v)) terra++; else cielo++;
  }
  ok(terra > 0 && acqua > 0 && cielo > 0, 'ci sono terra, acqua e cielo',
    `terra ${(terra * 100 / c.dati.length).toFixed(0)}%, acqua ${(acqua * 100 / c.dati.length).toFixed(0)}%`);

  // Nessuna colonna può avere acqua sopra il livello del mare: sarebbe acqua
  // in aria.
  let sospese = 0;
  for (let f = 0; f < 6; f++) for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) {
    for (let k = c.griglia.kMare + 1; k < c.griglia.H; k++) if (c.a(f, i, j, k) === B.ACQUA) sospese++;
  }
  uguale(sospese, 0, 'non c\'è acqua sopra il livello del mare');
}

// ------------------------------------------------------- LA TENUTA STAGNA
// Uno spigolo che compare UNA VOLTA SOLA è un buco: da quella parte non c'è
// nessun triangolo. Comparire tre o quattro volte non lo è: succede dove la
// corona genera due copie della stessa cella, che si sovrappongono senza
// aprire niente.
function spigoli(geometrie) {
  const conta = new Map();
  const q = (P, i) => `${Math.round(P[i] * 4096)},${Math.round(P[i + 1] * 4096)},${Math.round(P[i + 2] * 4096)}`;
  for (const geo of geometrie) {
    const P = geo.attributes.position.array;
    for (let t = 0; t < P.length; t += 9) {
      const v = [q(P, t), q(P, t + 3), q(P, t + 6)];
      for (let n = 0; n < 3; n++) {
        const [a, b] = [v[n], v[(n + 1) % 3]].sort();
        const k = `${a}|${b}`;
        const e = conta.get(k);
        if (e) e.n++; else conta.set(k, { n: 1, p: [P[t], P[t + 1], P[t + 2]] });
      }
    }
  }
  return conta;
}

{
  const geos = [...meshTutto(c).values()];
  const sp = spigoli(geos);
  const soli = [...sp.values()].filter((e) => e.n === 1);
  ok(geos.length > 0, 'il pianeta produce geometria', `${geos.length} pezzi, ${sp.size} spigoli`);

  // GLI OTTO BUCHI CHE RESTANO, e perché sono otto e non un numero qualsiasi.
  // Agli spigoli del cubo si incontrano TRE facce invece di quattro: lì la
  // cella di mesh non è un cubo ma un prisma a base triangolare, e la libreria
  // delle forme — che parla solo di otto angoli — non ha niente da metterci.
  // Restano otto buchi grandi come una cella, uno per spigolo.
  //
  // Non è un cerotto: è il difetto dichiarato di questa tappa, e questo
  // controllo esiste per accorgersi SUBITO se un giorno diventano nove, cioè
  // se si è rotto qualcos'altro. Chiuderli davvero vuol dire una seconda
  // libreria di forme per il prisma, ed è lavoro della prossima tappa.
  ok(soli.length <= 8, 'gli unici buchi sono gli otto spigoli del cubo, non di più',
    `${soli.length} spigoli aperti`);

  // Che stiano davvero là, e non sparsi per il pianeta: un buco in mezzo a una
  // pianura sarebbe tutta un'altra storia.
  const R = c.griglia.raggio(c.griglia.kMare);
  let lontani = 0;
  for (const e of soli) {
    const l = Math.hypot(...e.p) || 1;
    const d = e.p.map((x) => Math.abs(x / l));
    // su uno spigolo del cubo due delle tre componenti sono massime e uguali
    const s = [...d].sort((a, b) => b - a);
    if (s[1] < 0.5) lontani++;
  }
  uguale(lontani, 0, 'e stanno tutti sugli spigoli del cubo, nessuno in mezzo a una pianura');
  ok(R > 0, 'il raggio del mare è positivo', R.toFixed(2));
}

// ------------------------------------------------- le normali guardano fuori
{
  // Qualche normale che guarda in giù è legittima: sono i soffitti delle
  // grotte e il rovescio delle sporgenze. Quello che non deve succedere è che
  // guardino in giù TUTTE — il pianeta costruito al rovescio, che è successo
  // davvero e sembrava quasi credibile finché scavando non si è visto che si
  // toglieva il vuoto. La soglia distingue le due cose senza ambiguità: un
  // pianeta rovesciato sta al 100%, uno giusto sotto l'uno.
  let dentro = 0, totale = 0;
  for (const geo of meshTutto(c).values()) {
    const P = geo.attributes.position.array, N = geo.attributes.normal.array;
    for (let t = 0; t < P.length; t += 3) {
      const l = Math.hypot(P[t], P[t + 1], P[t + 2]) || 1;
      totale++;
      if ((P[t] * N[t] + P[t + 1] * N[t + 1] + P[t + 2] * N[t + 2]) / l < -0.2) dentro++;
    }
  }
  ok(dentro < totale * 0.01, `il pianeta non è al rovescio (${totale} vertici)`,
    `${dentro} normali verso il centro, ${(dentro * 100 / totale).toFixed(2)}%`);
}

// ---------------------------------------------------- il verso dei triangoli
{
  // Il winding deve concordare con le normali: se si scollano, il pianeta
  // sparisce alla prima faccia scartata dal culling.
  let discordi = 0, totale = 0;
  for (const geo of meshTutto(c).values()) {
    const P = geo.attributes.position.array, N = geo.attributes.normal.array;
    for (let t = 0; t + 8 < P.length; t += 9) {
      const ux = P[t + 3] - P[t], uy = P[t + 4] - P[t + 1], uz = P[t + 5] - P[t + 2];
      const vx = P[t + 6] - P[t], vy = P[t + 7] - P[t + 1], vz = P[t + 8] - P[t + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      totale++;
      if (nx * N[t] + ny * N[t + 1] + nz * N[t + 2] < 0) discordi++;
    }
  }
  ok(discordi <= totale * 0.001, 'il verso dei triangoli concorda con le normali',
    `${discordi} discordi su ${totale}`);
}

// ---------------------------------------------------------- scavo e posa
{
  // Una cella solida con del vuoto sopra: la battigia di qualunque colonna.
  let bersaglio = null;
  for (let f = 0; f < 6 && !bersaglio; f++) for (let i = 0; i < 16 && !bersaglio; i++) {
    for (let j = 0; j < 16 && !bersaglio; j++) {
      const k = c.cimaDi(f, i, j);
      if (k > 0 && k < c.griglia.H - 2) bersaglio = { f, i, j, k };
    }
  }
  ok(!!bersaglio, 'si trova una colonna su cui provare');

  const { f, i, j, k } = bersaglio;
  const prima = c.a(f, i, j, k);
  const tocchi = c.imposta(f, i, j, k, B.VUOTO);
  ok(solido(prima) && c.a(f, i, j, k) === B.VUOTO, 'scavare toglie il blocco');
  ok(tocchi.length > 1, 'lo scavo segnala anche i chunk confinanti da rifare', `${tocchi.length} chunk`);

  c.imposta(f, i, j, k + 1, B.ROCCIA);
  uguale(c.a(f, i, j, k + 1), B.ROCCIA, 'posare mette il blocco');
  uguale(c.statistiche().modificate, 2, 'le modifiche sono contate');

  // dopo lo scavo non devono comparire buchi NUOVI
  const soli = [...spigoli([...meshTutto(c).values()]).values()].filter((e) => e.n === 1);
  ok(soli.length <= 8, 'scavare e costruire non apre buchi nuovi', `${soli.length} spigoli aperti`);
}

// ------------------------------------------------------- i delta viaggiano
{
  const pacco = c.esportaDelta();
  const gemello = new Corpo({ N: 16, H: 16, kMare: 6, seme: 4242 });
  gemello.importaDelta(pacco);
  let diverse = 0;
  for (let n = 0; n < c.dati.length; n++) if (c.dati[n] !== gemello.dati[n]) diverse++;
  uguale(diverse, 0, 'un altro giocatore col solo seme e i delta ricostruisce lo stesso mondo');
  ok(JSON.stringify(pacco).length < 400, 'il pacchetto delle modifiche è piccolo',
    `${JSON.stringify(pacco).length} byte per ${c.statistiche().modificate} celle`);
}

// -------------------------------------------------------------- l'acqua
{
  const geo = meshAcqua(c);
  ok(geo && geo.userData.triangoli > 0, 'il mare produce geometria', `${geo?.userData.triangoli} triangoli`);
  const pr = geo.attributes.aProf.array;
  let negative = 0;
  for (const v of pr) if (v < -c.griglia.H) negative++;
  uguale(negative, 0, 'le profondità del mare sono sensate');
}

// ------------------------------------------------------------- la gravità
{
  const v = [gravitaPunto([0, 0, 0], 0)];
  const d = giu(v, 0, 100, 0, [0, -1, 0], [0, 0, 0]);
  ok(Math.abs(d[0]) < 1e-9 && Math.abs(d[1] + 1) < 1e-9, 'sopra il polo nord si cade verso il basso');

  // Due volumi a pari priorità si sommano, come in Super Mario Galaxy.
  const due = [gravitaPunto([10, 0, 0], 0), gravitaPunto([-10, 0, 0], 0)];
  const m = giu(due, 0, 10, 0, [0, -1, 0], [0, 0, 0]);
  ok(Math.abs(m[0]) < 1e-9 && m[1] < 0, 'fra due corpi uguali si cade dritti in mezzo');

  // La priorità più alta vince su tutte le altre.
  const p = [gravitaPunto([0, 0, 0], 0), gravitaPunto([0, 50, 0], 5, 20)];
  const alta = giu(p, 0, 45, 0, [0, -1, 0], [0, 0, 0]);
  ok(alta[1] > 0, 'dentro un volume a priorità alta comanda quello');
}



// ------------------------------------------------------------- le metaball
//
// Il campo di blob non usa la libreria di forme, quindi non ha né il prisma
// degenere agli spigoli del cubo né la regola del combaciare da rispettare: la
// superficie è l'isolivello di una funzione continua, e una funzione continua
// non ha buchi. In teoria.
//
// In pratica ne restano, e questo controllo serve a tenerne il conto onesto.
// Vengono dai BORDI FRA LE FACCE del cubo: ogni chunk campiona il campo sulla
// propria griglia fine, e due facce vicine sono ruotate l'una rispetto
// all'altra, quindi i punti intermedi lungo il bordo non cadono negli stessi
// posti. Non è un errore di calcolo, è che il campionamento fine non ha ancora
// una corrispondenza esplicita fra facce. Chiuderli è il primo lavoro della
// prossima tappa; intanto la soglia impedisce che peggiorino di nascosto.
{
  impostaStile('metaball');
  const m = new Corpo({ N: 16, H: 16, kMare: 6, seme: 4242 });
  const geos = [...meshTutto(m).values()];
  const sp = spigoli(geos);
  const soli = [...sp.values()].filter((e) => e.n === 1);
  ok(geos.length > 0, 'le metaball producono geometria', `${geos.length} pezzi, ${sp.size} spigoli`);
  ok(soli.length < sp.size * 0.02, 'i buchi ai bordi di faccia restano sotto il 2% degli spigoli',
    `${soli.length} aperti su ${sp.size} (${(soli.length * 100 / sp.size).toFixed(2)}%)`);

  let dentro = 0, tot = 0;
  for (const geo of geos) {
    const P = geo.attributes.position.array, N = geo.attributes.normal.array;
    for (let t = 0; t < P.length; t += 3) {
      const l = Math.hypot(P[t], P[t + 1], P[t + 2]) || 1;
      tot++;
      if ((P[t] * N[t] + P[t + 1] * N[t + 1] + P[t + 2] * N[t + 2]) / l < -0.2) dentro++;
    }
  }
  ok(dentro < tot * 0.02, 'anche col campo di blob il pianeta non è al rovescio',
    `${(dentro * 100 / tot).toFixed(2)}% di normali verso il centro`);
  impostaStile('strati');
}

fine();
