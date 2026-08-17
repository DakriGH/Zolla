// materiali.js — il cel shading, l'acqua, il cielo e il contorno nero.
//
// L'aspetto toon non è un filtro messo sopra: è una scelta su cosa fa la luce.
// Qui la luce fa TRE cose, e nient'altro:
//   1. quantizza — il diffuso cade in poche fasce nette invece di sfumare;
//   2. non annerisce mai — l'ombra prende il colore del cielo, non il nero,
//      che è la differenza fra Animal Crossing e una scena non illuminata;
//   3. stacca la silhouette — un velo di luce sul bordo (rim) separa il
//      pianeta dallo spazio senza bisogno di contorni finti.
//
// Il colore arriva per vertice dal mesher, quindi qui non ci sono texture né
// mappe: il materiale è lo stesso per tutto il pianeta e i chunk possono
// condividerlo.

import * as THREE from 'three';

export const SOLE = new THREE.Vector3(0.55, 0.72, 0.42).normalize();

const LUCE_COMUNE = /* glsl */`
  uniform vec3 uSole;
  uniform vec3 uLuceSole;
  uniform vec3 uCielo;
  uniform vec3 uTerra;
  uniform float uFasce;
  uniform float uRim;

  // Diffuso a gradini. Il mezzo gradino (+0.5) centra le fasce invece di
  // schiacciarle tutte verso il buio: senza, con tre fasce il pianeta ha una
  // faccia illuminata e due scure.
  float aFasce(float d) {
    return floor(clamp(d, 0.0, 1.0) * uFasce + 0.5) / uFasce;
  }

  vec3 illumina(vec3 albedo, vec3 nor, vec3 versoCamera) {
    float d = aFasce(dot(nor, uSole) * 0.5 + 0.5);

    // Ambiente emisferico: dall'alto il colore del cielo, dal basso quello
    // rimbalzato dal terreno. È quello che tiene vive le zone in ombra.
    float su = nor.y * 0.5 + 0.5;
    vec3 amb = mix(uTerra, uCielo, su);

    vec3 col = albedo * (amb * 0.42 + uLuceSole * d * 0.78);

    // Rim: si accende dove la superficie scappa via dalla vista, e solo dal
    // lato del sole, altrimenti il pianeta sembra fosforescente.
    float rim = pow(1.0 - max(dot(nor, versoCamera), 0.0), 3.0);
    col += uLuceSole * rim * uRim * max(dot(nor, uSole) * 0.5 + 0.5, 0.0);
    return col;
  }
`;

function uniformiLuce() {
  return {
    uSole: { value: SOLE.clone() },
    uLuceSole: { value: new THREE.Color(0xfff3d6) },
    uCielo: { value: new THREE.Color(0x9fc7e8) },
    uTerra: { value: new THREE.Color(0x6b5a44) },
    uFasce: { value: 3.0 },
    uRim: { value: 0.35 },
  };
}

/** Il materiale del terreno: colore per vertice, luce a fasce. */
export function materialeTerreno() {
  return new THREE.ShaderMaterial({
    uniforms: uniformiLuce(),
    vertexColors: true,
    vertexShader: /* glsl */`
      varying vec3 vNor;
      varying vec3 vCol;
      varying vec3 vVista;
      void main() {
        vNor = normalize(mat3(modelMatrix) * normal);
        vCol = color;
        vec4 mondo = modelMatrix * vec4(position, 1.0);
        vVista = normalize(cameraPosition - mondo.xyz);
        gl_Position = projectionMatrix * viewMatrix * mondo;
      }
    `,
    fragmentShader: LUCE_COMUNE + /* glsl */`
      varying vec3 vNor;
      varying vec3 vCol;
      varying vec3 vVista;
      void main() {
        gl_FragColor = vec4(illumina(vCol, normalize(vNor), normalize(vVista)), 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * L'acqua: una sfera al livello del mare.
 *
 * Non è una mesh per cella come il terreno, e non è una semplificazione da
 * correggere: l'acqua di un pianeta È una sfera, e le uniche cose che deve
 * mostrare sono le onde e la riva. La riva si ricava dalla profondità della
 * scena già disegnata — dove il terreno è appena sotto la superficie compare
 * la schiuma — e questo la fa combaciare da sola con qualunque costa, anche
 * dopo uno scavo, senza che nessuno debba rigenerare niente.
 */
export function materialeAcqua() {
  return new THREE.ShaderMaterial({
    transparent: true,
    uniforms: {
      ...uniformiLuce(),
      uTempo: { value: 0 },
      // Turchese chiaro, non blu marino: su un pianeta coperto d'acqua per
      // metà, il colore del mare È il colore del pianeta. Con un blu profondo
      // realistico viene fuori una biglia nera, che sarà anche giusta ma non
      // è questo il posto.
      uColore: { value: new THREE.Color(0x49b6d8) },
      uProfondo: { value: new THREE.Color(0x1d6ba8) },
      uSchiuma: { value: new THREE.Color(0xf2fbff) },
    },
    vertexShader: /* glsl */`
      uniform float uTempo;
      attribute float aProf;
      varying vec3 vNor;
      varying vec3 vVista;
      varying vec3 vMondo;
      varying float vProf;
      void main() {
        vec3 p = position;
        vec3 su = normalize(position);
        // Onde piccole: due seni incrociati sulla posizione 3-D, che su una
        // sfera non hanno cuciture perché non passano da nessuna coordinata
        // di superficie. Si spengono verso riva, dove l'acqua è bassa.
        float onda = sin(p.x * 0.62 + uTempo * 1.1) * cos(p.z * 0.55 - uTempo * 0.9)
                   + sin(p.y * 0.48 + uTempo * 0.7) * 0.6;
        p += su * onda * 0.075 * clamp(aProf * 0.6, 0.0, 1.0);

        vec4 mondo = modelMatrix * vec4(p, 1.0);
        vMondo = mondo.xyz;
        vNor = normalize(mat3(modelMatrix) * su);
        vVista = normalize(cameraPosition - mondo.xyz);
        vProf = aProf;
        gl_Position = projectionMatrix * viewMatrix * mondo;
      }
    `,
    fragmentShader: LUCE_COMUNE + /* glsl */`
      uniform float uTempo;
      uniform vec3 uColore, uProfondo, uSchiuma;
      varying vec3 vNor;
      varying vec3 vVista;
      varying vec3 vMondo;
      varying float vProf;

      void main() {
        // La profondità arriva dalla geometria, non dal buffer di profondità:
        // è il numero di strati di terreno mancanti sotto questo punto.
        float spessore = max(vProf, 0.0);

        // Tre fasce, le stesse tre della luce: bassofondo, medio, fondo. Le
        // fasce sono ciò che fa appartenere l'acqua allo stesso disegno del
        // terreno, invece di sembrare un vetro appoggiato sopra.
        float fascia = floor(clamp(spessore / 7.0, 0.0, 1.0) * 3.0 + 0.5) / 3.0;
        vec3 tinta = mix(uColore, uProfondo, fascia);

        vec3 col = illumina(tinta, normalize(vNor), normalize(vVista));

        // Schiuma sulla riva, con il bordo che respira nel tempo per non
        // sembrare tracciato col righello.
        float largo = 1.1 + sin(uTempo * 1.5 + vMondo.x * 0.7 + vMondo.z * 0.6) * 0.3;
        float bordo = 1.0 - smoothstep(0.0, largo, spessore);
        col = mix(col, uSchiuma, bordo * 0.9);

        float alfa = mix(0.62, 0.93, clamp(spessore / 4.0, 0.0, 1.0));
        gl_FragColor = vec4(col, max(alfa, bordo));
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * Il contorno nero, come passata sullo schermo.
 *
 * Si guardano profondità e normale dei quattro pixel vicini: dove saltano c'è
 * uno spigolo, e lì si scurisce. Non è l'inverted hull dei modelli in cel
 * shading — quella disegna solo la sagoma esterna, mentre qui serve il segno
 * anche DENTRO il pianeta, sul filo di ogni scarpata e di ogni gradino. È il
 * tratto che tiene insieme il disegno quando i colori sono piatti.
 */
export function passataContorno(profondita, normali, dimensioni) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColore: { value: null },
      uProf: { value: profondita },
      uNor: { value: normali },
      uSchermo: { value: dimensioni },
      uVicino: { value: 0.1 },
      uLontano: { value: 4000 },
      uForza: { value: 1.0 },
      uTinta: { value: new THREE.Color(0x24303a) },
    },
    vertexShader: /* glsl */`
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
    `,
    fragmentShader: /* glsl */`
      uniform sampler2D uColore, uProf, uNor;
      uniform vec2 uSchermo;
      uniform float uVicino, uLontano, uForza;
      uniform vec3 uTinta;
      varying vec2 vUv;

      float lineare(vec2 uv) {
        float z = texture2D(uProf, uv).x * 2.0 - 1.0;
        return (2.0 * uVicino * uLontano) / (uLontano + uVicino - z * (uLontano - uVicino));
      }

      void main() {
        vec4 base = texture2D(uColore, vUv);
        vec2 p = 1.0 / uSchermo;

        float z0 = lineare(vUv);
        float zx = abs(lineare(vUv + vec2(p.x, 0.0)) - z0) + abs(lineare(vUv - vec2(p.x, 0.0)) - z0);
        float zy = abs(lineare(vUv + vec2(0.0, p.y)) - z0) + abs(lineare(vUv - vec2(0.0, p.y)) - z0);

        // La soglia cresce con la distanza: a profondità grande un pixel copre
        // più mondo, e con soglia fissa l'orizzonte si riempirebbe di sporco.
        float soglia = 0.012 * z0 + 0.05;
        float bordoZ = smoothstep(soglia, soglia * 2.6, zx + zy);

        // Le normali arrivano da MeshNormalMaterial, che le impacchetta in
        // 0..1 per stare in una texture. Vanno riaperte a −1..1 PRIMA del
        // prodotto scalare: usarle così come sono dà numeri fuori scala e
        // riempie il pianeta di righe diagonali che sembrano graffi.
        vec3 n0 = normalize(texture2D(uNor, vUv).xyz * 2.0 - 1.0);
        float dn = 0.0;
        dn += 1.0 - dot(n0, normalize(texture2D(uNor, vUv + vec2(p.x, 0.0)).xyz * 2.0 - 1.0));
        dn += 1.0 - dot(n0, normalize(texture2D(uNor, vUv + vec2(0.0, p.y)).xyz * 2.0 - 1.0));
        dn += 1.0 - dot(n0, normalize(texture2D(uNor, vUv - vec2(p.x, 0.0)).xyz * 2.0 - 1.0));
        dn += 1.0 - dot(n0, normalize(texture2D(uNor, vUv - vec2(0.0, p.y)).xyz * 2.0 - 1.0));
        float bordoN = smoothstep(0.18, 0.85, dn);

        float bordo = clamp(max(bordoZ, bordoN) * uForza, 0.0, 1.0);
        // Si scurisce il colore invece di sovrascriverlo con nero pieno: un
        // contorno nero uniforme appiattisce, uno che tiene la tinta sotto
        // sembra inchiostro sull'acquerello.
        gl_FragColor = vec4(mix(base.rgb, base.rgb * 0.25 + uTinta * 0.18, bordo), 1.0);
        // L'unica conversione a sRGB di tutta la catena, e va QUI: i bersagli
        // intermedi sono lineari, quindi <colorspace_fragment> nelle passate
        // precedenti non fa niente. Se sparisce da questa riga, torna il
        // pianeta cupo.
        #include <colorspace_fragment>
      }
    `,
  });
}

/** Il cielo: una sfera grande vista da dentro, con le stelle. */
export function cielo(raggio) {
  const geo = new THREE.SphereGeometry(raggio, 32, 24);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uAlto: { value: new THREE.Color(0x0a1230) },
      uBasso: { value: new THREE.Color(0x2b4c7e) },
      uSole: { value: SOLE.clone() },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: `
      uniform vec3 uAlto, uBasso, uSole;
      varying vec3 vDir;
      // hash per le stelle: niente texture, e restano ferme perché dipendono
      // solo dalla direzione.
      float hash(vec3 p) {
        p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419));
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }
      void main() {
        vec3 col = mix(uBasso, uAlto, clamp(vDir.y * 0.5 + 0.5, 0.0, 1.0));
        vec3 g = floor(vDir * 260.0);
        float s = hash(g);
        if (s > 0.9975) col += vec3(1.0) * (s - 0.9975) * 380.0;
        // un alone attorno al sole
        col += vec3(1.0, 0.93, 0.78) * pow(max(dot(normalize(vDir), normalize(uSole)), 0.0), 64.0) * 0.5;
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  return new THREE.Mesh(geo, mat);
}
