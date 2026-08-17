// aiuto.mjs — il minimo per scrivere test leggibili senza portarsi dietro un
// framework. Si esegue con `node test/nome.test.mjs`, che stampa una riga per
// controllo ed esce con codice 1 se qualcosa non torna.

let falliti = 0;
let titolo = '';

export function gruppo(nome) {
  titolo = nome;
  console.log(`\n\x1b[1m${nome}\x1b[0m`);
}

export function ok(condizione, descrizione, dettaglio = '') {
  if (condizione) {
    console.log(`  \x1b[32m✓\x1b[0m ${descrizione}${dettaglio ? `  \x1b[90m${dettaglio}\x1b[0m` : ''}`);
  } else {
    falliti++;
    console.log(`  \x1b[31m✗ ${descrizione}\x1b[0m  ${dettaglio}`);
  }
}

export function uguale(a, b, descrizione) {
  ok(a === b, descrizione, a === b ? String(a) : `atteso ${b}, trovato ${a}`);
}

export function vicino(a, b, tolleranza, descrizione) {
  const d = Math.abs(a - b);
  ok(d <= tolleranza, descrizione, `${a.toFixed(6)} vs ${b.toFixed(6)} (Δ ${d.toExponential(1)})`);
}

export function fine() {
  if (falliti) {
    console.log(`\n\x1b[31m${falliti} controlli falliti\x1b[0m (${titolo})\n`);
    process.exit(1);
  }
  console.log('\n\x1b[32mtutto a posto\x1b[0m\n');
}
