// blocchi.js — i materiali del mondo e i loro colori.
//
// Un blocco è un byte. Zero è il vuoto, uno è l'acqua, da due in su è solido:
// il confronto `tipo > ACQUA` decide se una cella conta come materia per il
// mesher, ed è l'unico test che serve. Tenere l'acqua a 1 (e non a 200) è
// quello che permette di scriverlo come una disuguaglianza invece che come un
// elenco di casi.
//
// Nessun import: questo file gira identico in Node, nel browser e un giorno
// sul server.

export const B = {
  VUOTO: 0,
  ACQUA: 1,
  ERBA: 2,
  TERRA: 3,
  SABBIA: 4,
  ROCCIA: 5,
  NEVE: 6,
  GHIACCIO: 7,
  BASALTO: 8,
  ARGILLA: 9,
  LEGNO: 10,
  FOGLIA: 11,
  ORO: 12,
  // Tre verdi e non uno: senza, savana e prateria danno esattamente lo stesso
  // pianeta a chi guarda, e i biomi diventano un'informazione che esiste solo
  // nel codice. La differenza fra biomi si deve VEDERE, o non c'è.
  ERBA_SECCA: 13,
  ERBA_SCURA: 14,
};

export const NOMI = {
  [B.VUOTO]: 'vuoto', [B.ACQUA]: 'acqua', [B.ERBA]: 'erba', [B.TERRA]: 'terra',
  [B.SABBIA]: 'sabbia', [B.ROCCIA]: 'roccia', [B.NEVE]: 'neve', [B.GHIACCIO]: 'ghiaccio',
  [B.BASALTO]: 'basalto', [B.ARGILLA]: 'argilla', [B.LEGNO]: 'legno', [B.FOGLIA]: 'foglia',
  [B.ORO]: 'oro', [B.ERBA_SECCA]: 'erba secca', [B.ERBA_SCURA]: 'erba scura',
};

/** Vero se la cella è materia per il mesher (l'acqua non lo è: ha mesh sua). */
export function solido(t) { return t > B.ACQUA; }

// La palette. I primi quattro valori vengono dalla demo di Sven Frankson, che
// li ha tarati bene: sono caldi e desaturati quanto basta perché il cel shading
// non li spenga. Gli altri sono costruiti nella stessa famiglia.
//
// Attenzione se si cambiano: in un toon a fasce il colore è quasi tutto quello
// che si vede, perché la luce contribuisce con tre soli livelli. Due materiali
// che differiscono solo per luminosità diventano lo stesso materiale.
export const COLORI = {
  [B.ACQUA]:    '#2d7ac4',
  [B.ERBA]:     '#50723C',
  [B.TERRA]:    '#462521',
  // Sven usa un oro pieno (#F5B700) e gli sta bene perché le sue spiagge sono
  // strisce sottili. Qui la sabbia è anche tutto il fondale, cioè quasi metà
  // del pianeta: con l'oro veniva fuori una biglia gialla. Sabbia chiara.
  [B.SABBIA]:   '#e3cd97',
  [B.ROCCIA]:   '#9DB5B2',
  [B.NEVE]:     '#eef2f5',
  [B.GHIACCIO]: '#8fc7d8',
  [B.BASALTO]:  '#3c3a42',
  [B.ARGILLA]:  '#b06a4a',
  [B.LEGNO]:    '#965106',
  [B.FOGLIA]:   '#27a800',
  [B.ORO]:      '#ffc93a',
  [B.ERBA_SECCA]: '#93974a',
  [B.ERBA_SCURA]: '#3b5b2c',
};

/**
 * '#rrggbb' → [r, g, b] in spazio LINEARE, 0..1.
 *
 * La conversione non è un dettaglio: i conti della luce vanno fatti in
 * lineare, e lo schermo vuole sRGB. Saltarla fa un mondo cupo — moltiplicare
 * per la luce un colore già compresso in gamma dà sempre meno di quanto
 * l'occhio si aspetta. È esattamente com'è andata la prima volta qui:
 * pianeta nero e mezz'ora a cercare il colpevole nello shader sbagliato.
 * Il ritorno a sRGB lo fa il fragment shader, con <colorspace_fragment>.
 */
export function rgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return [lin(((n >> 16) & 255) / 255), lin(((n >> 8) & 255) / 255), lin((n & 255) / 255)];
}

/** Tabella indicizzata per tipo, pronta da leggere nel ciclo caldo del mesher. */
export const RGB = (() => {
  const max = Math.max(...Object.values(B));
  const t = new Float32Array((max + 1) * 3);
  for (const [tipo, hex] of Object.entries(COLORI)) {
    const c = rgb(hex);
    t[tipo * 3] = c[0]; t[tipo * 3 + 1] = c[1]; t[tipo * 3 + 2] = c[2];
  }
  return t;
})();
