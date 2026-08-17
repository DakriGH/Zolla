# Zolla

Sandbox su pianeti, in cel shading. Terreno fatto di **zolle** — sabbia, erba, roccia, neve —
che si vedono a strati sulle scarpate, acqua con la riva, e si scava e si costruisce.

Prima tappa di un progetto più grande: Animal Crossing incontra Minecraft nello spazio, con
pianeti di forme bizzarre, gravità alla Super Mario Galaxy e, alla fine, un MMO.

**Demo:** <https://dakrigh.github.io/Zolla/>

Niente build: HTML e moduli ES, three.js r170 da CDN. Si apre `index.html` da un server locale
e basta.

```bash
node test/parti.test.mjs && node test/griglia.test.mjs && node test/mondo.test.mjs
```

---

## 1. Da dove viene, e perché non è GalaxyVoxel

[GalaxyVoxel](https://dakrigh.github.io/GalaxyVoxel/) ha passato sedici versioni a cercare la
griglia perfetta su una sfera, e ha trovato una risposta definitiva: **non esiste**. Per Eulero,
su una sfera coperta di quadrilateri vale sempre `Σ(4 − grado) = 8`, quindi da qualche parte tre
celle devono per forza dividersi 360°. Il cubo minimizza il danno con otto punti soli, e nessuna
mappatura potrà mai scendere sotto una dilatazione di 1.732 lì sopra.

Quel progetto ha risposto alla domanda che gli era stata posta. Questo parte dal sospetto che la
domanda fosse sbagliata.

**PlanetBuilder2022 di Sven Frankson** ([demo](https://svenfrankson.github.io/PlanetBuilder2022/demo.html),
[codice](https://github.com/SvenFrankson/planet-builder-web)) è bellissimo e usa esattamente la
stessa griglia difettosa. Leggendo il suo codice:

- `PlanetTools.EvaluateVertexToRef` calcola `(tan(xRad), 1, tan(zRad)).normalize()`: è un cubed
  sphere quadrato con warp **tangente** — non esagoni, e per giunta la mappatura peggiore fra
  quelle misurate in GalaxyVoxel;
- `DegreeToSize(degree) = 2^degree`: la griglia raddoppia a ogni guscio, cioè la stessa struttura
  del «mondo a gusci» di GalaxyVoxel;
- quindi ha **gli stessi otto punti singolari**, nello stesso posto.

Non si vedono per un motivo solo: **la mesh non mostra mai la griglia**. Il segreto non è la
griglia, è il mesher. E allora la griglia può essere un supporto invisibile, e tutto il prezzo
pagato per la sua perfezione smette di contare.

## 2. Come funziona il terreno

Il pianeta è un cubo proiettato su una sfera: sei facce, `N×N` colonne ciascuna, `H` strati in
altezza. Un blocco è un byte. La mappatura è quella **conforme** trovata in GalaxyVoxel — costa
dieci coefficienti e tiene le celle più uniformi della tangente.

**La griglia della mesh è duale.** Il mesher non lavora sulle celle: lavora sui cubi i cui otto
angoli sono i **centri** di otto celle vicine. Così la superficie passa *fra* i blocchi, e un
blocco isolato diventa una pallina smussata centrata su di lui invece che un cubo spostato di
mezza cella. (Sven fa la stessa cosa campionando a `2*size` con indici `2i+1`, che è il modo
compatto di dirlo.)

Per ogni cella: otto angoli pieni o vuoti → **otto bit** → una forma presa dalla libreria delle
256, **deformata trilinearmente** dentro gli otto vertici veri della cella sulla sfera. La forma
non sa niente della sfera: vive in un cubo unitario, e la curvatura gliela mette addosso
l'interpolazione.

**Le zolle** vengono dal fatto che il colore è per VERTICE, preso dall'angolo pieno più vicino,
mai da una media col vuoto. Un bioma non è un colore: è una *sequenza verticale di materiali*
(in riva: sabbia per quattro strati, poi argilla, poi roccia). Da lì le fasce che si vedono sulle
scarpate.

### Il terreno è un campo di sfere che si fondono

**«Metaball» è lo stile predefinito.** Attorno a ogni blocco pieno c'è un blob di raggio poco più
di una cella; i blob vicini si sommano e la superficie è dove il campo taglia una soglia. La
soglia non è scelta a occhio: si **calcola** perché una distesa piena venga piatta esattamente a
mezza cella sopra i centri, cioè dove sta la faccia superiore di un blocco. Con una soglia
sbagliata il terreno si gonfia di mezzo blocco e costruire diventa indovinare.

Il motivo per cui questa è la strada giusta non è l'aspetto, è che **una sfera non ha
orientamento**. Le forme da libreria nascono allineate alla griglia, quindi la griglia se la
portano dietro; un blob no. Vuol dire che lo stesso terreno funziona su una sfera con la gravità
verso il centro come su un toro, un manubrio o una delle forme storte alla Mario Galaxy: la
griglia può deformarsi quanto vuole, i blob si fondono lo stesso. È la scelta che tiene aperta la
strada dei pianeti esotici.

Il prezzo: il campo in un punto dipende dai blocchi in un intorno più largo degli otto angoli
della sua cella, quindi **non è precalcolabile** — niente libreria di 256 forme, si campiona sul
pianeta. Costa 460 mila triangoli e 2,4 secondi contro i 427 mila e 1,2 secondi delle forme a
strati. In cambio spariscono tutti i casi speciali: niente prisma degenere agli spigoli del cubo,
nessuna regola del combaciare da rispettare.

### Le altre due librerie di forme

Sven le sue 256 forme le ha **modellate in Blender** (poche a mano, le altre generate per
rotazione e specchio). Qui gli asset non ci sono, quindi `src/vista/parti.js` le genera — e ne
offre **due stili**, che si cambiano dal pannello senza rigenerare il mondo:

**«A strati».** Ogni angolo pieno porta il suo **ottante** di materia, un cubetto di
mezza cella, e si disegnano solo le facce che confinano col vuoto. Le facce sul bordo della cella
non si disegnano mai: quel confine non è vuoto, è la continuazione dello stesso blocco nella cella
accanto — un blocco intero è fatto di otto ottanti che vivono in otto celle diverse.

Ne esce esattamente il terreno di Sven: se sotto è pieno e sopra è vuoto, i quattro ottanti bassi
confinano col vuoto solo verso l'alto e disegnano **un piano orizzontale**. Il piano resta un
piano, le pareti restano verticali, un blocco isolato è un cubo. Si sa dove si mette un blocco e
cosa si ottiene — che è la cosa che rende un terreno *costruibile*. Lo diceva Sven stesso: ogni
voxel ha una superficie piatta dal punto di vista di chi sta sul pianeta.

**«Smussate».** Marching cubes classico, vertice a metà dello spigolo. Morbido e organico, ma
taglia **ogni** dislivello a 45°: spariscono i piani su cui appoggiare qualcosa e il pianeta
diventa una collina continua su cui si scivola. Costa un quarto dei triangoli (107 mila contro
427 mila) e resta come confronto, perché il paragone si fa guardando.

Era la prima versione, ed era la scelta sbagliata: la morbidezza sembrava il punto, e invece il
punto era la **prevedibilità**.

## 3. Com'è fatto dentro

```
src/mondo/    stato puro, zero three.js: gira in Node, ed è quello che un giorno gira sul server
src/vista/    rendering: libreria delle forme, mesher, materiali, acqua
src/main.js   scena, camera, mouse
test/         i controlli, da eseguire con node
```

**La regola dura:** `src/mondo/` non importa mai three. Le modifiche dei giocatori vivono come
**delta per chunk** serializzabili (`chunkId → indice → tipo`), mai come stato nascosto dentro una
mesh — che è l'errore che rende impossibile mettere in rete un prototipo dopo. Il test lo verifica:
un secondo giocatore che riceve solo il seme e i delta ricostruisce lo stesso mondo, e per due
celle modificate il pacchetto pesa 57 byte.

**L'astrazione `Corpo` c'è già**, con `forma` e volumi di gravità a priorità, anche se oggi la
forma implementata è solo la sfera. La gravità alla Mario Galaxy — pianeti a ciambella, a manubrio
— non è una funzionalità che si aggiunge a un motore scritto attorno a «giù è verso l'origine».
Nel decompilato di Galaxy (Petari) la gravità è una quindicina di **volumi analitici** con
priorità, che si sommano fra pari: mai derivata dalla mesh. Qui la struttura è già quella.

## 4. Le tre passate del disegno

1. **prepass** — terreno *e* acqua con `MeshNormalMaterial`, in un bersaglio che porta anche la
   profondità;
2. **scena** — cielo, terreno e acqua nel bersaglio del colore;
3. **contorno** — un quadrato a schermo intero che confronta profondità e normali dei pixel vicini
   e annerisce dove saltano.

L'acqua non è una sfera: è costruita **sulla stessa griglia del pianeta**, e ogni suo vertice
porta come attributo la profondità del terreno sotto di sé. Così la riva è esatta per costruzione
invece che misurata dal buffer di profondità, e l'acqua può entrare nella prepass — che è ciò che
toglie i «graffi» del fondale che affioravano attraverso il mare.

## 5. Quello che è andato storto, per non rifarlo

Tutto misurato, non stimato. È la lezione più cara di GalaxyVoxel: **non dire mai che un difetto
«non si vede» — misuralo dove guarda chi gioca.**

| Sintomo a schermo | Causa vera |
|---|---|
| Pianeta cupo, quasi nero | `ShaderMaterial` non applica la conversione di spazio colore: mostravo valori lineari come sRGB. Serve `<colorspace_fragment>`, e va **solo nell'ultima passata**, perché i bersagli intermedi sono lineari. |
| **Il pianeta era al rovescio** — visto da dentro, e sembrava quasi credibile | La terna locale delle forme è `(i, k, j)`: scambiare due assi la rende sinistrorsa, e una trasformazione che rovescia l'orientamento rovescia il verso dei triangoli. Ci si accorge dell'errore solo scavando: si toglieva il vuoto invece della roccia. |
| Una linea lungo il perimetro di una faccia, dove si vedeva il cielo attraverso il pianeta | Le celle di mesh coprono da 0 a N: il bordo «alto» sconfina nella faccia vicina, il bordo «basso» non lo copre nessuno. Rimedio: ogni faccia genera anche la fila `i = −1` e `j = −1`. |
| Righe chiare lungo tutti i bordi dei chunk | Le normali si raccordano mediando i triangoli attorno a ogni vertice: guardando solo dentro il chunk, quelli di bordo ne vedevano metà. Con la luce a fasce basta pochissimo perché scatti una fascia intera. Rimedio: un anello di celle in più, usato solo per le normali e poi buttato. |
| Graffi bianchi diagonali sul pianeta | Il rumore a creste **al quadrato**: una funzione già a cuspide diventa un rasoio, e usciva­no dorsali spesse una cella e alte dodici strati. |
| Il pianeta era una palla di neve (45%) | La temperatura calava **linearmente** con la latitudine, quindi la media finiva sotto le soglie fredde. Al quadrato — che è anche come funziona l'insolazione vera — la fascia temperata torna larga. |
| Savana e prateria identiche | Condividevano lo stesso verde. Un bioma che non si vede è un'informazione che esiste solo nel codice: ora i verdi sono tre. |
| Terreno spugnoso, pieno di spuntoni | Troppe ottave: l'ultima aveva un periodo di tre celle, quindi ogni colonna finiva a una quota diversa dalla vicina. Misurato: il 15% delle colonne vicine aveva due o più strati di dislivello, ora il 6%. |

**Un controllo scritto male è peggio di nessun controllo.** La prima verifica dell'orientamento
delle forme confrontava la normale col centro di massa degli angoli pieni, e su configurazioni
come due angoli in diagonale dava un verdetto senza senso — il centro di massa cadeva nel vuoto
fra i due. Il riferimento giusto è il gradiente del campo trilineare, che è locale.

## 6. Gli otto buchi, e come sono spariti

Agli spigoli del cubo si incontrano **tre** facce invece di quattro: lì la cella di mesh non è un
cubo ma un prisma a base triangolare. Con le forme **smussate** la libreria — che parla solo di
otto angoli — non ha niente da metterci, e restano otto buchi grandi come una cella, uno per
spigolo.

Con le forme **a strati non ci sono più**, e non per un rattoppo: gli ottanti disegnano le facce
di ogni angolo pieno una per una, quindi il caso degenere non ha niente di speciale da gestire.
Misurato da `test/mondo.test.mjs`, che conta gli spigoli appartenenti a un solo triangolo: zero.

Il controllo resta lì com'è, con la soglia a otto, perché serve ad accorgersi subito se un domani
ne ricompare uno.

**Una cosa che ho provato e tolto:** unire i quattro quadretti complanari di un piano in uno solo.
Fa risparmiare il 10% dei triangoli (427 mila → 385 mila) e **rompe la regola del combaciare in 24
casi su 1440**, perché unendo spariscono i vertici a metà bordo e la loro presenza finisce per
dipendere da angoli sulla faccia opposta. Non apre buchi, ma lascia giunzioni a T: crepe da un
pixel e normali che non si raccordano. Un decimo dei triangoli non vale un invariante — quando
servirà, l'unione va fatta nel mesher fra celle, con un greedy meshing che le sa gestire.

## 7. Prossime tappe

1. **Personaggio e camera** a terra, alla Animal Crossing, con la possibilità di staccarsi in vista
   orbitale.
2. **Gravità multi-corpo**: pianeti a ciambella, cilindri, manubri, con i volumi analitici a
   priorità che la struttura già prevede.
3. **Costruzione modulare.** Dalla ricerca sui sistemi moderni: Tiny Glade è senza griglia, muri
   come spline con auto-connect; Subnautica 2 ha buttato i moduli rigidi del primo per primitive
   scalate proceduralmente. La direzione è **parametrico, non asset rigidi** — e sul pianeta curvo
   la regola è misurabile: la freccia dell'arco su una corda `L` a raggio `R` vale `L²/(8R)`, quindi
   sopra circa un quarto di unità il pezzo si suddivide e si piega, sotto resta rigido.
4. **Rete.** La struttura è già quella giusta: manca il server.

## 8. Fonti

- Sven Frankson, PlanetBuilder2022 — [demo](https://svenfrankson.github.io/PlanetBuilder2022/demo.html),
  [`planet-builder-web`](https://github.com/SvenFrankson/planet-builder-web). Palette dei materiali
  e schema del mesher a libreria di forme.
- GalaxyVoxel, la ricerca sulla geometria che sta a monte di questo progetto.
- Paul Bourke, tabelle di marching cubes (via three.js r170).
- Petari, decompilazione di Super Mario Galaxy: la gravità come volumi analitici con priorità.
- [Tiny Glade](https://store.steampowered.com/app/2198150/Tiny_Glade/) e
  [Subnautica 2](https://www.dlcompare.com/gaming-news/subnautica-2-features-a-new-base-building-system)
  per i sistemi di costruzione.
