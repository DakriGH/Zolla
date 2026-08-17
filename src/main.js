// main.js — la scena, la camera, il mouse. Tutto quello che è «guardare e
// toccare il pianeta», e niente di quello che è «cos'è il pianeta».
//
// L'ORDINE DELLE PASSATE, che è la parte non ovvia:
//   1. prepass — il solo terreno, con MeshNormalMaterial, in un bersaglio che
//      porta anche la profondità. Ne escono le normali (per il contorno) e la
//      profondità del fondale (per la schiuma sulla riva).
//   2. scena — cielo, terreno e acqua nel bersaglio del colore. L'acqua legge
//      la profondità del passo 1, e così la riva combacia da sé con qualunque
//      costa, anche dopo uno scavo.
//   3. contorno — un quadrato a schermo intero che confronta i pixel vicini e
//      annerisce dove saltano.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Corpo } from './mondo/corpo.js';
import { B, NOMI, COLORI } from './mondo/blocchi.js';
import { meshChunk, meshTutto } from './vista/mesher.js';
import { impostaStile, stileAttivo, STILI } from './vista/parti.js';
import { meshAcqua } from './vista/acqua.js';
import { materialeTerreno, materialeAcqua, passataContorno, cielo, SOLE } from './vista/materiali.js';

const tela = document.querySelector('#tela');
const renderer = new THREE.WebGLRenderer({ canvas: tela, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));

const scena = new THREE.Scene();
const scenaContorno = new THREE.Scene();
const camOrto = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const camera = new THREE.PerspectiveCamera(52, 1, 0.1, 4000);

const controlli = new OrbitControls(camera, tela);
controlli.enableDamping = true;
controlli.dampingFactor = 0.08;
controlli.rotateSpeed = 0.55;

// ------------------------------------------------------------------ bersagli

const dim = new THREE.Vector2(1, 1);
let rtNormali, rtColore;

function creaBersagli(l, a) {
  rtNormali?.dispose();
  rtColore?.dispose();
  const prof = new THREE.DepthTexture(l, a);
  prof.type = THREE.UnsignedIntType;
  rtNormali = new THREE.WebGLRenderTarget(l, a, { depthTexture: prof, depthBuffer: true });
  rtColore = new THREE.WebGLRenderTarget(l, a, { depthBuffer: true });
  dim.set(l, a);
  if (matContorno) {
    matContorno.uniforms.uProf.value = prof;
    matContorno.uniforms.uNor.value = rtNormali.texture;
    matContorno.uniforms.uColore.value = rtColore.texture;
    matContorno.uniforms.uSchermo.value = dim;
  }
}

const matNormali = new THREE.MeshNormalMaterial();
let matContorno = passataContorno(null, null, dim);
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), matContorno);
quad.frustumCulled = false;
scenaContorno.add(quad);

// -------------------------------------------------------------------- mondo

const TAGLIE = {
  luna:    { N: 48, H: 28, kMare: 10, nota: 'una luna: ci si gira attorno in poco' },
  pianeta: { N: 64, H: 32, kMare: 12, nota: 'il pianeta di prova' },
  grande:  { N: 96, H: 36, kMare: 14, nota: 'grande: le montagne diventano lontane' },
};

let corpo = null;
let gruppo = new THREE.Group();
let acqua = null, matAcqua = null, sfondo = null;
const matTerreno = materialeTerreno();
const mesh = new Map();
let ultimoTempoMesh = 0;

scena.add(gruppo);

function costruisciMondo(taglia, seme) {
  const t = TAGLIE[taglia];
  const t0 = performance.now();
  corpo = new Corpo({ ...t, seme, nome: taglia });
  const t1 = performance.now();

  for (const g of mesh.values()) g.dispose();
  mesh.clear();
  gruppo.clear();

  const geos = meshTutto(corpo);
  for (const [id, geo] of geos) {
    mesh.set(id, geo);
    const m = new THREE.Mesh(geo, matTerreno);
    m.userData.id = id;
    gruppo.add(m);
  }
  ultimoTempoMesh = performance.now() - t1;

  if (acqua) { acqua.geometry.dispose(); scena.remove(acqua); acqua = null; }
  const g = corpo.griglia;
  if (!matAcqua) matAcqua = materialeAcqua();
  const geoAcqua = meshAcqua(corpo);
  if (geoAcqua) {
    acqua = new THREE.Mesh(geoAcqua, matAcqua);
    acqua.renderOrder = 2;
    scena.add(acqua);
  }

  if (sfondo) scena.remove(sfondo);
  sfondo = cielo(g.Rmare * 26);
  scena.add(sfondo);

  const d = g.Rmare * 2.6;
  camera.position.set(d * 0.62, d * 0.55, d * 0.62);
  // Il piano vicino conta più di quanto sembri. A 0.1 su un pianeta di raggio
  // 40 il buffer di profondità perde quasi tutta la precisione utile, e le due
  // cose che leggono la profondità — la schiuma sulla riva e il contorno —
  // diventano rumore. Si tiene il rapporto lontano/vicino sotto il migliaio.
  camera.near = g.Rmare * 0.05;
  camera.far = g.Rmare * 30;
  camera.updateProjectionMatrix();
  controlli.target.set(0, 0, 0);
  controlli.minDistance = g.Rmare * 1.06;
  controlli.maxDistance = g.Rmare * 9;

  aggiornaStat(Math.round(t1 - t0), geos.triangoli);
}

/** Rifà solo i chunk che sono cambiati. */
function rifai(ids) {
  for (const id of ids) {
    const [f, ci, cj, ck] = id.split('.').map(Number);
    const vecchia = mesh.get(id);
    const geo = meshChunk(corpo, f, ci, cj, ck);
    const m = gruppo.children.find((x) => x.userData.id === id);

    if (!geo) {
      if (m) gruppo.remove(m);
      if (vecchia) { vecchia.dispose(); mesh.delete(id); }
      continue;
    }
    if (m) { m.geometry = geo; } else {
      const nuovo = new THREE.Mesh(geo, matTerreno);
      nuovo.userData.id = id;
      gruppo.add(nuovo);
    }
    if (vecchia) vecchia.dispose();
    mesh.set(id, geo);
  }
}

function rifaiAcqua() {
  const nuova = meshAcqua(corpo);
  if (acqua) { acqua.geometry.dispose(); scena.remove(acqua); acqua = null; }
  if (!nuova) return;
  acqua = new THREE.Mesh(nuova, matAcqua);
  acqua.renderOrder = 2;
  scena.add(acqua);
}

// ------------------------------------------------------------------ puntare

const raggio = new THREE.Raycaster();
const puntatore = new THREE.Vector2();
const cursore = new THREE.Mesh(
  new THREE.SphereGeometry(0.42, 12, 10),
  new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 }),
);
cursore.visible = false;
scena.add(cursore);

let inMano = B.ERBA;
let cellaMirata = null;

function mira(ev) {
  const r = tela.getBoundingClientRect();
  puntatore.x = ((ev.clientX - r.left) / r.width) * 2 - 1;
  puntatore.y = -((ev.clientY - r.top) / r.height) * 2 + 1;
  raggio.setFromCamera(puntatore, camera);
  const colpi = raggio.intersectObjects(gruppo.children, false);
  if (!colpi.length) { cursore.visible = false; cellaMirata = null; return; }

  const c = colpi[0];
  cursore.position.copy(c.point);
  cursore.visible = true;

  // Mezzo passo dentro la superficie per la cella da togliere, mezzo fuori per
  // quella da riempire. La normale del triangolo è la sola cosa che dice da
  // che parte si sta guardando, e su un pianeta «fuori» non è mai una
  // direzione fissa.
  const n = c.face.normal.clone().transformDirection(c.object.matrixWorld);
  const dentro = c.point.clone().addScaledVector(n, -0.45);
  const fuori = c.point.clone().addScaledVector(n, 0.45);
  cellaMirata = {
    togli: corpo.griglia.cellaDaMondo(dentro.x, dentro.y, dentro.z, {}),
    metti: corpo.griglia.cellaDaMondo(fuori.x, fuori.y, fuori.z, {}),
  };
}

function agisci(scava) {
  if (!cellaMirata) return;
  const c = scava ? cellaMirata.togli : cellaMirata.metti;
  if (!c || !corpo.griglia.dentro(c.k)) return;
  const t0 = performance.now();
  const tocchi = corpo.imposta(c.faccia, c.i, c.j, c.k, scava ? B.VUOTO : inMano);
  if (!tocchi.length) return;
  rifai(tocchi);

  // Se si è scavato o costruito vicino alla battigia, la riva cambia forma e
  // il mare va rifatto. Solo lì: rigenerarlo a ogni colpo costerebbe dieci
  // millisecondi per niente, visto che a mezza montagna il mare non si accorge.
  if (Math.abs(c.k - corpo.griglia.kMare) <= 2) rifaiAcqua();
  ultimoTempoMesh = performance.now() - t0;
  aggiornaStat();
}

tela.addEventListener('pointermove', mira);
tela.addEventListener('pointerdown', (ev) => {
  if (ev.button === 0 && ev.shiftKey) { mira(ev); agisci(true); }
  else if (ev.button === 2) { mira(ev); agisci(false); }
});
tela.addEventListener('contextmenu', (ev) => ev.preventDefault());

// -------------------------------------------------------------------- UI

const el = (id) => document.querySelector('#' + id);

function riempiMateriali() {
  const sel = el('materiale');
  for (const t of [B.ERBA, B.TERRA, B.SABBIA, B.ROCCIA, B.NEVE, B.BASALTO, B.ARGILLA, B.LEGNO, B.FOGLIA, B.ORO]) {
    const o = document.createElement('option');
    o.value = t;
    o.textContent = NOMI[t];
    sel.appendChild(o);
  }
  sel.value = inMano;
  sel.addEventListener('change', () => {
    inMano = Number(sel.value);
    el('pastiglia').style.background = COLORI[inMano];
  });
  el('pastiglia').style.background = COLORI[inMano];
}

function aggiornaStat(msMondo, triangoli) {
  const s = corpo.statistiche();
  if (triangoli !== undefined) el('stat').dataset.tri = triangoli;
  const tri = el('stat').dataset.tri || '?';
  el('stat').innerHTML = `
    <b>${s.N}</b>×${s.N}×6 celle per strato · <b>${s.H}</b> strati<br>
    raggio al mare <b>${s.raggioMare.toFixed(1)}</b> · ${(s.celle / 1000).toFixed(0)}k celle<br>
    <b>${Number(tri).toLocaleString('it')}</b> triangoli · ${mesh.size} pezzi di mesh<br>
    mesh in <b>${ultimoTempoMesh.toFixed(1)} ms</b>${msMondo !== undefined ? ` · mondo in ${msMondo} ms` : ''}<br>
    modificate: <b>${s.modificate}</b> celle`;
}

function rigenera() {
  costruisciMondo(el('taglia').value, Number(el('seme').value) || 1);
  el('nota').textContent = TAGLIE[el('taglia').value].nota;
}

/** Cambiare stile delle forme rifà solo le mesh: il mondo non si tocca. */
function rifaiTutteLeMesh() {
  const t0 = performance.now();
  for (const g of mesh.values()) g.dispose();
  mesh.clear();
  gruppo.clear();
  const geos = meshTutto(corpo);
  for (const [id, geo] of geos) {
    mesh.set(id, geo);
    const m = new THREE.Mesh(geo, matTerreno);
    m.userData.id = id;
    gruppo.add(m);
  }
  ultimoTempoMesh = performance.now() - t0;
  aggiornaStat(undefined, geos.triangoli);
}

function riempiStili() {
  const sel = el('stile');
  for (const [k, etichetta] of Object.entries(STILI)) {
    const o = document.createElement('option');
    o.value = k;
    o.textContent = etichetta;
    sel.appendChild(o);
  }
  sel.value = stileAttivo();
  sel.addEventListener('change', () => {
    impostaStile(sel.value);
    rifaiTutteLeMesh();
  });
}

el('rigenera').addEventListener('click', rigenera);
el('taglia').addEventListener('change', rigenera);
el('dado').addEventListener('click', () => {
  el('seme').value = Math.floor(Math.random() * 99999) + 1;
  rigenera();
});
el('contorno').addEventListener('input', (e) => {
  matContorno.uniforms.uForza.value = Number(e.target.value);
});
el('fasce').addEventListener('input', (e) => {
  const v = Number(e.target.value);
  matTerreno.uniforms.uFasce.value = v;
  if (matAcqua) matAcqua.uniforms.uFasce.value = v;
  el('fasceV').textContent = v;
});
el('piega').addEventListener('click', () => {
  document.querySelector('#pannello').classList.toggle('chiuso');
});

// ------------------------------------------------------------------- ciclo

function ridimensiona() {
  const l = tela.clientWidth, a = tela.clientHeight;
  if (tela.width === l * renderer.getPixelRatio() && tela.height === a * renderer.getPixelRatio()) return;
  renderer.setSize(l, a, false);
  camera.aspect = l / a;
  camera.updateProjectionMatrix();
  const p = renderer.getPixelRatio();
  creaBersagli(Math.floor(l * p), Math.floor(a * p));
}

const orologio = new THREE.Clock();

function disegna() {
  requestAnimationFrame(disegna);
  ridimensiona();
  controlli.update();

  const t = orologio.getElapsedTime();
  if (matAcqua) matAcqua.uniforms.uTempo.value = t;
  matContorno.uniforms.uVicino.value = camera.near;
  matContorno.uniforms.uLontano.value = camera.far;

  // 1. normali e profondità di quello che si vede: terreno E acqua insieme.
  // L'acqua deve esserci, altrimenti il contorno disegna i rilievi del
  // fondale e il mare sembra graffiato. Fuori restano solo il cielo — che non
  // ha spigoli da segnare — e il cursore.
  if (sfondo) sfondo.visible = false;
  cursore.visible = false;
  scena.overrideMaterial = matNormali;
  renderer.setRenderTarget(rtNormali);
  renderer.clear();
  renderer.render(scena, camera);
  scena.overrideMaterial = null;

  // 2. la scena vera
  if (sfondo) sfondo.visible = true;
  cursore.visible = cellaMirata !== null;
  renderer.setRenderTarget(rtColore);
  renderer.clear();
  renderer.render(scena, camera);

  // 3. il contorno, a schermo
  renderer.setRenderTarget(null);
  renderer.render(scenaContorno, camOrto);
}

// --------------------------------------------------------------------- via

riempiMateriali();
riempiStili();
ridimensiona();
rigenera();
disegna();

// Utile da console mentre si prova, e usato dalle verifiche automatiche: il
// puntamento va provato com'è, non riscritto nel test.
Object.assign(window, {
  corpo: () => corpo, THREE, scena, camera, SOLE,
  mirato: () => cellaMirata, mira, agisci, rifaiAcqua,
});
