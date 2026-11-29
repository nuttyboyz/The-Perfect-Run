// The far skyline: three mountain ranges, one behind the other, standing well outside the map.
//
// The map used to end in one enormous wall of ground that the haze painted a single flat colour, so every stage had
// the same paper cut-out filling half the sky. The wall is now a low rise (world.js rawHeight) and the skyline is
// built here instead: real shaded slopes with a sun side and a shade side, rock, scrub or snow that can be read on
// the nearest range, each range further back paler and bluer than the one in front, and haze that lies thickest at
// the foot and thins toward the peaks. Every stage has its own shape (mesas, jagged snow peaks, low wooded hills).
// Nothing here can be reached, so it is never solid and never casts or takes a shadow.
import * as THREE from 'three';
import { SUN_DIR } from './terrain.js';
import * as TX from './textures.js';
import { makeNoise } from './rng.js';

// kind: the shape. h: peak heights of the three ranges (m). low/high: colour at the foot and toward the top.
// snow: height (as a share of the range's own peak height) above which snow lies, 9 = none. strata: banded rock.
const LOOKS = {
  desert: { kind: 'mesa', h: [60, 120, 210], low: [0.56, 0.36, 0.22], high: [0.74, 0.5, 0.31], snow: 9, strata: 1 },
  frozen: { kind: 'jag', h: [85, 170, 300], low: [0.3, 0.34, 0.4], high: [0.44, 0.47, 0.52], snow: 0.18, strata: 0 },
  frost: { kind: 'jag', h: [85, 170, 300], low: [0.3, 0.34, 0.4], high: [0.44, 0.47, 0.52], snow: 0.18, strata: 0 },
  graveyard: { kind: 'hill', h: [50, 100, 170], low: [0.1, 0.12, 0.1], high: [0.2, 0.2, 0.2], snow: 9, strata: 0 },
  forest: { kind: 'hill', h: [55, 110, 180], low: [0.05, 0.1, 0.06], high: [0.12, 0.17, 0.12], snow: 9, strata: 0 },
  volcanic: { kind: 'jag', h: [80, 150, 260], low: [0.1, 0.07, 0.07], high: [0.2, 0.14, 0.12], snow: 9, strata: 0.4 },
  volcano: { kind: 'jag', h: [80, 150, 260], low: [0.1, 0.07, 0.07], high: [0.2, 0.14, 0.12], snow: 9, strata: 0.4 },
  abyss: { kind: 'jag', h: [80, 150, 260], low: [0.08, 0.05, 0.12], high: [0.17, 0.12, 0.24], snow: 9, strata: 0.3 },
  springs: { kind: 'hill', h: [60, 125, 230], low: [0.13, 0.22, 0.09], high: [0.3, 0.3, 0.22], snow: 0.82, strata: 0 },
  waterfall: { kind: 'hill', h: [62, 130, 240], low: [0.12, 0.22, 0.09], high: [0.32, 0.31, 0.25], snow: 0.8, strata: 0 },
  clearing: { kind: 'hill', h: [55, 115, 200], low: [0.09, 0.16, 0.07], high: [0.27, 0.25, 0.18], snow: 9, strata: 0 },
  ruins: { kind: 'hill', h: [55, 115, 215], low: [0.15, 0.22, 0.11], high: [0.33, 0.32, 0.27], snow: 0.86, strata: 0 },
  meadow: { kind: 'hill', h: [55, 115, 215], low: [0.15, 0.24, 0.1], high: [0.33, 0.32, 0.27], snow: 0.86, strata: 0 },
  dunes: { kind: 'mesa', h: [55, 110, 190], low: [0.6, 0.42, 0.26], high: [0.78, 0.56, 0.36], snow: 9, strata: 1 },
  crypt: { kind: 'hill', h: [50, 100, 170], low: [0.16, 0.15, 0.13], high: [0.3, 0.27, 0.24], snow: 9, strata: 0 },
  space: { kind: 'crater', h: [30, 55, 90], low: [0.3, 0.3, 0.32], high: [0.5, 0.5, 0.52], snow: 9, strata: 0 },
};

const VERT = `
varying vec3 vN; varying vec3 vP; varying float vT; varying float vU;
attribute float aT; attribute float aU;
void main() {
  vN = normal; vP = position; vT = aT; vU = aU;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FRAG = `
uniform vec3 uSun, uSunCol, uSkyCol, uGround, uHaze, uLow, uHigh;
uniform float uPeak, uSnow, uStrata, uAir, uLayer, uNight, uRimR, uRimY, uWood;
uniform sampler2D tNoise;
varying vec3 vN; varying vec3 vP; varying float vT; varying float vU;
void main() {
  float ang = vU * 6.2831853;
  float vy = vP.y * 0.012;
  vec4 n1 = texture2D(tNoise, vec2(vU * 5.0, vy * 1.3)), n2 = texture2D(tNoise, vec2(vU * 21.0 + 0.37, vy * 5.1)), n3 = texture2D(tNoise, vec2(vU * 70.0 + 0.11, vy * 17.0));
  float h = clamp(vP.y / uPeak, 0.0, 1.2);
  // small relief the mesh is too coarse to carry: gullies running down the slope
  vec3 n = normalize(vN + vec3(cos(ang), 0.0, sin(ang)) * (n2.g - 0.5) * 0.55 + vec3(-sin(ang), 0.0, cos(ang)) * (n3.r - 0.5) * 0.9);
  float slope = 1.0 - clamp(n.y, 0.0, 1.0);
  vec3 base = mix(uLow, uHigh, smoothstep(0.15, 0.85, h + (n1.r - 0.5) * 0.5));
  base *= 0.78 + 0.44 * n2.b;                                   // patches of scrub, scree and bare ground
  float steep = smoothstep(0.55, 0.9, slope);
  base = mix(base, uHigh * 1.15, steep * 0.6);                                                           // steep faces are bare
  // woods on the lower slopes: dark stands with the grain of single crowns, broken by open ground, thinning out with height
  vec4 n5 = texture2D(tNoise, vec2(vU * 310.0 + 0.23, vy * 11.0 + 0.2));
  float wood = uWood * smoothstep(0.4, 0.58, n1.b + (n2.r - 0.5) * 0.45) * (1.0 - steep) * (1.0 - smoothstep(0.62, 0.92, h));
  base = mix(base, uLow * vec3(0.4, 0.52, 0.38) * (0.55 + 0.95 * n5.r), wood);
  // banded rock: broad warm and pale beds, thin dark ledges between them, and the beds wander a little along the wall
  float bedY = vP.y + (n1.g - 0.5) * 14.0;
  base = mix(base, base * vec3(1.2, 0.9, 0.7), uStrata * (0.5 + 0.5 * sin(bedY * 0.33)));
  base *= 1.0 - uStrata * 0.3 * smoothstep(0.72, 1.0, sin(bedY * 1.15 + 1.7)) - uStrata * 0.16 * smoothstep(0.8, 1.0, sin(bedY * 2.9));
  // water-cut flutes down every steep face, and darker rock in the bottom of each gully
  vec4 n4 = texture2D(tNoise, vec2(vU * 230.0 + 0.61, vy * 0.9));
  base *= mix(1.0, 0.7 + 0.55 * n4.r, steep * 0.8) * (0.8 + 0.4 * smoothstep(0.25, 0.7, n2.g));
  n = normalize(n + vec3(-sin(ang), 0.0, cos(ang)) * (n4.g - 0.5) * 0.8 * steep);
  float snow = smoothstep(uSnow - 0.08, uSnow + 0.1, h + (n2.r - 0.5) * 0.22 - slope * 0.25);
  base = mix(base, vec3(0.9, 0.93, 0.98), snow);
  float diff = max(dot(n, uSun), 0.0);
  float wrap = max(dot(n, uSun) * 0.5 + 0.5, 0.0);
  vec3 lit = base * (uSunCol * (diff * 1.05 + wrap * 0.06) + mix(uGround, uSkyCol, n.y * 0.5 + 0.5) * 0.42);
  // air: thickest at the foot, thinner toward the peaks, and each range back has more of it in the way
  vec3 dir = normalize(vP - cameraPosition);
  float glow = pow(max(dot(dir, uSun), 0.0), 4.0);
  float azs = dot(normalize(dir.xz + vec2(1e-5)), normalize(uSun.xz));
  vec3 hazeCol = uHaze * mix(vec3(0.66, 0.77, 0.95), vec3(1.0), smoothstep(-0.9, 0.55, azs)) * (1.0 + glow * 0.85);                 // the same sun-side brightening the ground fog has, so the two meet in one colour
  float air = uAir * (uLayer + (1.0 - uLayer) * exp(-max(vP.y, 0.0) * (2.6 / uPeak)));
  air = clamp(air + (1.0 - smoothstep(-6.0, 26.0, vP.y)) * 0.35, 0.0, 1.0); // the foot always dissolves, so no range has a hard base line
  // where this sight line clears the map's own rim, the range is as hazed as the rim is, and it thins upward from there:
  // the far ground and the mountains behind it then read as one receding slope, not a slab set on a shelf
  float qa = dot(dir.xz, dir.xz), qb = dot(cameraPosition.xz, dir.xz), qc = dot(cameraPosition.xz, cameraPosition.xz) - uRimR * uRimR;
  float tR = (-qb + sqrt(max(qb * qb - qa * qc, 0.0))) / max(qa, 1e-5);
  float hR = cameraPosition.y + tR * dir.y - uRimY;
  air = max(air, (1.0 - smoothstep(-4.0, 30.0, hR)) * 0.94);
  vec3 c = mix(lit, hazeCol, air);
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function buildBackdrop(world) {
  const b = world.biome, L = LOOKS[b.id] || LOOKS[b.tex] || LOOKS.clearing;
  const grp = new THREE.Group();
  grp.noSolid = true; grp.noBake = true; grp.noStand = true;
  const noise = makeNoise((world.seed | 0) + 4041 + (b.seedTex | 0));
  const night = /graveyard|forest|abyss|space|volcan/.test(b.id) ? 1 : 0;
  const sun = new THREE.Color(b.sun).multiplyScalar(Math.min(1.5, b.sunI * 0.5)), sky = new THREE.Color(b.hemi[0]).multiplyScalar(b.hemiI), gnd = new THREE.Color(b.hemi[1]).multiplyScalar(b.hemiI);
  const haze = new THREE.Color(b.fog);
  let rimY = 0, rimN = 0;
  if (world.rawHeight) for (let i = 0; i < 48; i++) { const a = i / 48 * Math.PI * 2, y = world.rawHeight(Math.cos(a) * 196, Math.sin(a) * 196); if (isFinite(y)) { rimY += y; rimN++; } }
  rimY = rimN ? rimY / rimN : 14;
  const R = [470, 700, 1000], SEG = 420, ROWS = 14; // (the furthest point stays inside the camera's 1500 m reach)
  for (let k = 0; k < 3; k++) {
    const peak = L.h[k], depth = Math.min(300, peak * (L.kind === 'mesa' ? 1.1 : 1.5)), f = [5.5, 4.2, 3.1][k];
    const pos = new Float32Array((SEG + 1) * (ROWS + 1) * 3), tt = new Float32Array((SEG + 1) * (ROWS + 1)), uu = new Float32Array((SEG + 1) * (ROWS + 1));
    const prof = new Float32Array(SEG + 1);
    for (let i = 0; i <= SEG; i++) {
      const a = (i % SEG) / SEG * Math.PI * 2, cx = Math.cos(a), cz = Math.sin(a), o = k * 37.3;
      let p;
      if (L.kind === 'jag') p = 0.3 + 0.7 * Math.pow(noise.ridged(cx * f + o, cz * f + o, 5), 1.6) * (0.55 + 0.9 * noise.fbm(cx * 1.3 + o, cz * 1.3, 2));
      else if (L.kind === 'mesa') { const n = noise.fbm(cx * f * 0.8 + o, cz * f * 0.8 + o, 3); const st = Math.floor(n * 5.5) / 5.5; p = 0.2 + 0.95 * (st + (n - st) * 0.12) + 0.05 * noise.fbm(cx * 30 + o, cz * 30, 2); }
      else if (L.kind === 'crater') p = 0.35 + 0.65 * noise.fbm(cx * f * 1.6 + o, cz * f * 1.6 + o, 4);
      else p = 0.34 + 0.66 * Math.pow(noise.fbm(cx * f * 0.75 + o, cz * f * 0.75 + o, 4), 0.9) * (0.6 + 0.8 * noise.fbm(cx * 1.1, cz * 1.1 + o, 2));
      prof[i] = Math.min(1.15, p) * peak;
    }
    for (let i = 0; i <= SEG; i++) {
      const a = (i % SEG) / SEG * Math.PI * 2, cx = Math.cos(a), cz = Math.sin(a);
      for (let j = 0; j <= ROWS; j++) {
        const t = j / ROWS, o = (i * (ROWS + 1) + j) * 3;
        // the face: steep near the top for peaks, cliff then scree for mesas, an even swell for hills
        let ht = L.kind === 'mesa' ? Math.min(1, t * 1.6) * 0.45 + (t > 0.62 ? Math.min(1, (t - 0.62) / 0.1) * 0.55 : 0) : L.kind === 'jag' ? Math.pow(t, 1.25) : Math.sin(t * Math.PI * 0.5);
        const gully = (noise.ridged(cx * 22 + k * 9 + t * 1.5, cz * 22 + t * 1.5, 3) - 0.45) * depth * 0.16 * Math.sin(Math.min(1, t * 1.1) * Math.PI);
        const r = R[k] + t * depth + gully;
        pos[o] = cx * r; pos[o + 1] = -34 + ht * (prof[i] + 34) + (j === ROWS ? 0 : (noise.fbm(cx * 40 + t * 3, cz * 40 + k, 2) - 0.5) * peak * 0.06 * t); pos[o + 2] = cz * r;
        tt[i * (ROWS + 1) + j] = t; uu[i * (ROWS + 1) + j] = i / SEG;
      }
    }
    const idx = [];
    for (let i = 0; i < SEG; i++) for (let j = 0; j < ROWS; j++) { const a0 = i * (ROWS + 1) + j, b0 = a0 + ROWS + 1; idx.push(a0, a0 + 1, b0, b0, a0 + 1, b0 + 1); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aT', new THREE.BufferAttribute(tt, 1));
    geo.setAttribute('aU', new THREE.BufferAttribute(uu, 1));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    { // the seam: first and last column are the same place, so they must share a normal
      const N = geo.attributes.normal;
      for (let j = 0; j <= ROWS; j++) { const a0 = j, b0 = SEG * (ROWS + 1) + j; const x = N.getX(a0) + N.getX(b0), y = N.getY(a0) + N.getY(b0), z = N.getZ(a0) + N.getZ(b0), l = Math.hypot(x, y, z) || 1; N.setXYZ(a0, x / l, y / l, z / l); N.setXYZ(b0, x / l, y / l, z / l); }
    }
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uSun: { value: SUN_DIR.clone() }, uSunCol: { value: sun }, uSkyCol: { value: sky }, uGround: { value: gnd }, uHaze: { value: haze },
        uLow: { value: new THREE.Color().setRGB(L.low[0], L.low[1], L.low[2]) }, uHigh: { value: new THREE.Color().setRGB(L.high[0], L.high[1], L.high[2]) },
        uPeak: { value: peak }, uSnow: { value: L.snow }, uStrata: { value: L.strata }, uNight: { value: night }, uWood: { value: ({ clearing: 1, forest: 1, springs: 0.85, waterfall: 0.85, ruins: 0.7, meadow: 0.7, graveyard: 0.5, crypt: 0.5 })[b.id] || 0 }, uRimR: { value: 196 }, uRimY: { value: rimY },
        uAir: { value: b.id === 'space' ? 0 : [0.34, 0.56, 0.74][k] }, uLayer: { value: [0.45, 0.6, 0.72][k] }, tNoise: { value: TX.macroNoise() },
      },
      vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, fog: false,
    });
    const m = new THREE.Mesh(geo, mat);
    m.frustumCulled = false; m.renderOrder = -0.5; m.noSolid = true; m.noStand = true; m.matrixAutoUpdate = false;
    grp.add(m);
  }
  world.group.add(grp);
  world.backdrop = grp;
  return grp;
}
