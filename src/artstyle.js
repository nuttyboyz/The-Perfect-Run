// Art-direction prototypes (option sheet, Nutty 2026-12-02: "more adult cartoony ... a complete art style").
// Off unless the page is opened with ?art=a|b|c; without it nothing here runs and the game looks exactly as before.
//
//   a  "Inkline":  cel shading, three hard light bands, cool violet shade, bold dark inverted-hull outlines on
//                  characters, enemies, weapons and props, saturated clean palette, flat banded sky.
//   b  "Gouache":  soft painted look, textures smeared to colour blobs, warm light and cool shade, a sun rim
//                  light on every silhouette, thick coloured aerial perspective, big soft clouds, no outlines.
//   c  "Nocturne": moody two-tone shape light, hard coloured shadows (deep teal / plum), a hard rim, a limited
//                  palette (albedo snapped to four values, a three-colour gradient map in the grade), banded fog,
//                  dark sky with a large sun disc.
//
// How it works without touching every material: the lit shader programs (Standard / Physical / Lambert / Phong) are
// patched once, before anything compiles, so the final colour is rebuilt from the light the stock code worked out
// (direct sun term vs sky fill) through a toon ramp. Textures are read a few mip levels down (bias), which turns
// scanned photo detail into flat colour patches. Sky, fog, lights and the grade are restyled per stage by artFrame().
import * as THREE from 'three';
import { SUN_DIR } from './terrain.js';
import * as TX from './textures.js';

export const ART = (() => { try { const a = new URLSearchParams(location.search).get('art'); return a === 'a' || a === 'b' || a === 'c' ? a : null; } catch { return null; } })();

const STY = {
  a: { n: 1, bias: 3.0, sat: 1.3, metal: 0.35, amb: 0.8, sun: 1.0, fogK: 0.5, fogHi: 0.3, fogMax: 0.85, fogSun: 0.2, hull: true, hullProps: true, hullW: 0.0042, hullCol: 0x16121c, flat: 0.85,
    tone: 'neutral', exp: 1.0, gsat: 1.12, vig: 0.22, bloom: 0.22 },
  b: { n: 2, bias: 4.2, sat: 1.22, metal: 0.3, amb: 1.0, sun: 0.95, fogK: 1.25, fogHi: 0.45, fogMax: 0.97, fogSun: 1.1, hull: false, flat: 0.7,
    tone: 'neutral', exp: 1.05, gsat: 1.04, vig: 0.3, bloom: 0.5 },
  c: { n: 3, bias: 3.6, sat: 1.2, metal: 0.4, amb: 0.75, sun: 1.25, fogK: 1.1, fogHi: 0.5, fogMax: 0.96, fogSun: 1.6, hull: true, hullProps: false, hullW: 0.0032, hullCol: 0x05040a, flat: 0.9,
    tone: 'aces', exp: 0.95, gsat: 1.0, vig: 0.6, bloom: 0.75, gmap: 0.6 },
};
const S = ART ? STY[ART] : null;

// ---------------------------------------------------------------- shader patches (once, before any compile)
const RAMP = `
#if defined( ART_LIT ) && NUM_DIR_LIGHTS > 0
{
  const vec3 AW = vec3( 0.2126, 0.7152, 0.0722 );
  vec3 aBase = max( diffuseColor.rgb, vec3( 0.0 ) );
  #if defined( ART_FLATTEN ) && defined( USE_MAP )
  aBase = mix( aBase, textureLod( map, vMapUv, 12.0 ).rgb * diffuse, ART_FLATTEN ); // foliage: one flat colour per plant
  #endif
  float aL0 = dot( aBase, AW );
  aBase = max( mix( vec3( aL0 ), aBase, ART_SAT ), vec3( 0.0 ) );
  #if ART_STYLE == 3 && ! defined( ART_TERRAIN ) && ! defined( ART_FLATTEN )
  { // limited palette: value snapped to four steps (in a perceptual space), hue kept
    float aL = max( dot( aBase, AW ), 1e-5 ), aS = sqrt( aL ), aQ = max( floor( aS * 4.0 + 0.5 ) / 4.0, 0.14 );
    aBase *= ( aQ * aQ ) / aL;
  }
  #endif
  float aAL = max( dot( max( material.diffuseColor, vec3( 0.0 ) ), AW ), 0.004 );
  vec3 aSun = vec3( 0.0 ); float aSunL = 0.0;
  for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) { vec3 c = directionalLights[ i ].color; float l = dot( c, AW ); if ( l > aSunL ) { aSunL = l; aSun = c; } }
  aSun *= RECIPROCAL_PI; aSunL *= RECIPROCAL_PI;
  float aD = dot( reflectedLight.directDiffuse, AW ) / ( aAL * max( aSunL, 1e-4 ) ); // ~ N.L x shadow, 0..1 (local lamps push it above 1)
  float aI = dot( reflectedLight.indirectDiffuse, AW ) / aAL;                          // sky fill reaching this point (bake shade included)
  vec3 aAmb = vec3( 1.0 );
  #if NUM_HEMI_LIGHTS > 0
  aAmb = hemisphereLights[ 0 ].skyColor / max( dot( hemisphereLights[ 0 ].skyColor, AW ), 1e-4 );
  #endif
  float aNV = clamp( dot( geometryNormal, geometryViewDir ), 0.0, 1.0 );
  float aSp = dot( reflectedLight.directSpecular, AW ) / max( aSunL, 1e-4 );
  vec3 aCol;
  #if ART_STYLE == 1
  {
    float fw = fwidth( aD ) + 0.015;
    float aR = 0.55 * smoothstep( 0.1 - fw, 0.1 + fw, aD ) + 0.45 * smoothstep( 0.5 - fw, 0.5 + fw, aD );
    vec3 aShade = mix( vec3( 1.0 ), aAmb, 0.45 ) * vec3( 0.78, 0.8, 1.0 );
    aCol = aBase * ( aShade * aI * ART_AMB + aSun * ( 0.22 + 0.78 * aR ) * ART_SUN );
    aCol += aSun * smoothstep( 0.42, 0.48, aSp ) * 0.45 * aR;          // one hard highlight
    aCol += reflectedLight.indirectSpecular * 0.25;
  }
  #elif ART_STYLE == 2
  {
    float aR = smoothstep( -0.02, 0.65, aD );
    vec3 aShade = mix( vec3( 1.0 ), aAmb, 0.8 ) * vec3( 0.8, 0.9, 1.2 );        // cool shade
    vec3 aWarm = aSun * vec3( 1.1, 1.0, 0.84 );                                // warm light
    aCol = aBase * ( aShade * aI * ART_AMB * 1.1 + aWarm * aR * ART_SUN );
    float aRim = pow( 1.0 - aNV, 3.0 );
    aCol += aBase * aSun * aRim * 0.9 + aSun * aRim * 0.12;                     // painted rim off the sun
    aCol += aSun * smoothstep( 0.2, 0.7, aSp ) * 0.18;
    aCol += reflectedLight.indirectSpecular * 0.2;
  }
  #else
  {
    float fw = fwidth( aD ) + 0.01;
    float aR = smoothstep( 0.28 - fw, 0.28 + fw, aD );
    vec3 aTint = normalize( aAmb + 1e-3 ) * 1.73;
    vec3 aShade = mix( vec3( 1.0 ), aTint * aTint, 0.8 ) * vec3( 0.75, 0.8, 1.05 );   // deep coloured shade
    aCol = aBase * ( aShade * aI * ART_AMB + aSun * aR * ART_SUN * 1.1 );
    float aRim = smoothstep( 0.66, 0.7, 1.0 - aNV );
    aCol += aBase * mix( aTint * aI * 1.4, aSun * 1.4, aR ) * aRim;                   // hard shape-light rim
    aCol += aSun * smoothstep( 0.5, 0.54, aSp ) * 0.6 * aR;
    aCol += reflectedLight.indirectSpecular * 0.15;
  }
  #endif
  aCol += aBase * max( aD - 1.05, 0.0 ) * aSun * 0.7; // local lamps (braziers, muzzle flashes) still light things up
  outgoingLight = aCol + totalEmissiveRadiance;
}
#endif
`;

function fogChunk() {
  const sd = `vec3(${SUN_DIR.x.toFixed(4)}, ${SUN_DIR.y.toFixed(4)}, ${SUN_DIR.z.toFixed(4)})`;
  return `#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogWY = cameraPosition.y + vFogRay.y;
    float fogD = fogDensity * ${S.fogK.toFixed(3)} * mix( 1.0, ${S.fogHi.toFixed(3)}, smoothstep( 0.0, 40.0, fogWY + 2.0 ) );
    float fogFactor = 1.0 - exp( - fogD * fogD * vFogDepth * vFogDepth );
    ${S.n === 3 ? 'fogFactor = mix( fogFactor, ( floor( fogFactor * 5.0 ) + smoothstep( 0.35, 0.65, fract( fogFactor * 5.0 ) ) ) / 5.0, 0.85 );' : ''}
    fogFactor = min( fogFactor, ${S.fogMax.toFixed(3)} );
    float fogSun = pow( max( dot( normalize( vFogRay ), ${sd} ), 0.0 ), 3.0 );
    vec3 fogCol = fogColor * ( 1.0 + fogSun * ${S.fogSun.toFixed(3)} );
    ${S.n === 2 ? 'fogCol = mix( fogCol * vec3( 1.05, 0.98, 0.92 ), fogCol * vec3( 0.86, 0.94, 1.08 ), smoothstep( 0.2, 0.9, fogFactor ) );' : ''}
  #else
    float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
    vec3 fogCol = fogColor;
  #endif
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogCol, fogFactor );
#endif`;
}

let installed = false;
// Called from Game.initRenderer, after look.js and bake.js have patched the shared chunks.
export function installArt() {
  if (!S || installed) return;
  installed = true;
  const C = THREE.ShaderChunk, L = THREE.ShaderLib;
  const pre = `#define ART_LIT\n#define ART_STYLE ${S.n}\n#define ART_SAT ${S.sat.toFixed(3)}\n#define ART_AMB ${S.amb.toFixed(3)}\n#define ART_SUN ${S.sun.toFixed(3)}\n` +
    // every texture read in a lit surface comes from a few mip levels down: photo detail melts into flat colour
    // (the ground reads its splat layers further down still; alpha-cut foliage barely, or thin needles and blades dissolve, and takes its texture's average colour instead)
    `#if defined( ART_TERRAIN )\n#define ART_BIAS ${(S.bias + 2.4).toFixed(2)}\n#elif defined( USE_ALPHATEST ) || defined( USE_ALPHAMAP )\n#define ART_BIAS 0.3\n#define ART_FLATTEN ${S.flat.toFixed(2)}\n#else\n#define ART_BIAS ${S.bias.toFixed(2)}\n#endif\n` +
    `#undef texture2D\n#define texture2D( s, c ) texture( s, c, ART_BIAS )\n`;
  for (const k of ['standard', 'physical', 'lambert', 'phong']) if (L[k] && !L[k].fragmentShader.startsWith('#define ART_LIT')) L[k].fragmentShader = pre + L[k].fragmentShader;
  C.opaque_fragment = RAMP + C.opaque_fragment;
  C.metalnessmap_fragment += `\n#ifdef ART_LIT\nmetalnessFactor = min( metalnessFactor, ${S.metal.toFixed(3)} );\n#endif\n`;
  if (C.fog_fragment.includes('vFogRay')) C.fog_fragment = fogChunk();
}

// ---------------------------------------------------------------- colours per stage
const col = (h) => new THREE.Color(h);
const hsl = (c) => c.getHSL({});
function shift(c, { s = 1, l = 1, sa = 0, la = 0, h = 0 } = {}) { const o = hsl(c), n = new THREE.Color(); n.setHSL((o.h + h + 1) % 1, Math.min(1, o.s * s + sa), Math.min(1, o.l * l + la)); return n; }

function palette(b) {
  const top = col(b.sky[0]), hor = col(b.sky[1]), fog = col(b.fog), sun = col(b.sun), hs = col(b.hemi[0]), hg = col(b.hemi[1]);
  const night = hsl(top).l < 0.12;
  if (S.n === 1) return { // clean, saturated, readable even at night
    top: shift(top, { s: 1.3, l: 1.15, la: night ? 0.06 : 0 }), hor: shift(hor, { s: 1.35, l: 1.05, la: night ? 0.08 : 0 }), fog: shift(fog, { s: 1.3, l: 1.1, la: night ? 0.08 : 0 }),
    sun: shift(sun, { s: 0.8 }).lerp(col(0xfff6e8), 0.35), sunI: Math.max(1.6, b.sunI * 1.05), hs: shift(hs, { s: 1.2 }), hg: shift(hg, { s: 1.2 }), hemiI: Math.max(0.9, b.hemiI) * 1.15, fogDen: b.fogDensity, night,
  };
  if (S.n === 2) return { // soft, airy, warm light / cool air
    top: shift(top, { s: 0.9, l: 1.2, la: night ? 0.08 : 0.03 }), hor: shift(hor, { s: 1.05, l: 1.08, la: night ? 0.1 : 0.02 }), fog: shift(fog.clone().lerp(hor, 0.5), { s: 1.15, l: 1.05, la: night ? 0.1 : 0 }),
    sun: shift(sun, { s: 1.1 }).lerp(col(0xffe2b8), 0.3), sunI: Math.max(1.5, b.sunI * 0.95), hs: shift(hs, { s: 1.1 }).lerp(col(0x9fb8ff), 0.25), hg, hemiI: Math.max(0.95, b.hemiI) * 1.25, fogDen: Math.max(b.fogDensity, 0.0075), night,
  };
  // c: two-colour drama. Key = the stage's sun pushed hot; shade = a deep complementary colour.
  const key = shift(sun, { s: 1.6, sa: 0.25, l: 0.95 }), kh = hsl(key).h;
  const shade = new THREE.Color().setHSL((kh + 0.52) % 1, 0.65, night ? 0.4 : 0.5);
  return {
    top: new THREE.Color().setHSL((kh + 0.55) % 1, 0.55, night ? 0.05 : 0.12), hor: new THREE.Color().setHSL((kh + 0.02) % 1, 0.85, night ? 0.32 : 0.5),
    fog: new THREE.Color().setHSL((kh + 0.6) % 1, 0.45, night ? 0.16 : 0.24), sun: key, sunI: Math.max(2.4, b.sunI * 1.2), hs: shade, hg: new THREE.Color().setHSL((kh + 0.5) % 1, 0.5, 0.12),
    hemiI: Math.max(0.8, b.hemiI) * 1.0, fogDen: Math.max(b.fogDensity, 0.009), night,
    gm: [new THREE.Color().setHSL((kh + 0.62) % 1, 0.7, 0.03), new THREE.Color().setHSL((kh + 0.5) % 1, 0.45, 0.2), new THREE.Color().setHSL(kh, 0.85, 0.62)],
  };
}

// ---------------------------------------------------------------- sky
function skyMat(P) {
  const sd = SUN_DIR.clone().normalize();
  return new THREE.ShaderMaterial({
    uniforms: { top: { value: P.top.clone() }, hor: { value: P.hor.clone() }, fogc: { value: P.fog.clone() }, sunCol: { value: P.sun.clone() }, sunDir: { value: sd }, uT: { value: 0 }, tNoise: { value: TX.macroNoise() }, uNight: { value: P.night ? 1 : 0 } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position.z = gl_Position.w; }',
    fragmentShader: `
      uniform vec3 top, hor, fogc, sunCol, sunDir; uniform float uT, uNight; uniform sampler2D tNoise; varying vec3 vP;
      void main(){
        vec3 d = normalize(vP); float y = d.y, yy = max(y, 0.0);
        float sd = max(dot(d, normalize(sunDir)), 0.0);
        vec3 c;
        #if ART_STYLE == 1
          // clean saturated gradient, a hard white sun disc, flat two-tone cel clouds
          c = mix(hor, top, smoothstep(0.0, 0.42, yy));
          c = mix(fogc, c, smoothstep(-0.02, 0.05, y));
          c += sunCol * pow(sd, 24.0) * 0.25;
          c = mix(c, vec3(1.0, 0.97, 0.88) * 2.0, smoothstep(0.9982, 0.9986, sd) * (1.0 - uNight * 0.4));
          vec2 cp = d.xz / (y + 0.12) * 0.35 + vec2(uT * 0.004, 0.0);
          float n = texture2D(tNoise, cp * 0.5).r * 0.65 + texture2D(tNoise, cp * 1.3 + 0.3).g * 0.35;
          float cl = smoothstep(0.585, 0.6, n) * smoothstep(0.02, 0.2, y);
          vec2 co = normalize(sunDir.xz) * 0.04;
          float sh = texture2D(tNoise, (cp + co) * 0.5).r * 0.65 + texture2D(tNoise, (cp + co) * 1.3 + 0.3).g * 0.35;
          vec3 cc = mix(mix(top, vec3(1.0), 0.85), mix(top, vec3(1.0), 0.55), smoothstep(0.62, 0.64, sh));
          c = mix(c, cc * (1.0 - uNight * 0.6), cl);
        #elif ART_STYLE == 2
          // soft gradient with a warm glow toward the sun and big soft painted clouds
          c = mix(hor, top, smoothstep(0.0, 0.7, pow(yy, 0.8)));
          float az = max(dot(normalize(vec3(d.x, 0.0, d.z) + 1e-5), normalize(vec3(sunDir.x, 0.0, sunDir.z))), 0.0);
          c += sunCol * pow(az, 4.0) * exp(-yy * 5.0) * 0.35;
          c = mix(fogc, c, smoothstep(-0.05, 0.15, y));
          c += sunCol * (pow(sd, 12.0) * 0.4 + smoothstep(0.9975, 0.999, sd) * 1.6);
          vec2 cp = d.xz / (y + 0.16) * 0.3 + vec2(uT * 0.003, uT * 0.001);
          float n = texture2D(tNoise, cp * 0.35).r * 0.6 + texture2D(tNoise, cp * 0.9 + 0.3).g * 0.4;
          float cl = smoothstep(0.48, 0.68, n) * smoothstep(0.0, 0.25, y);
          float lit = smoothstep(0.45, 0.75, texture2D(tNoise, cp * 0.35 + normalize(sunDir.xz) * 0.03).r * 0.6 + 0.2);
          vec3 cc = mix(mix(top, hor, 0.5) * 0.9, mix(hor, vec3(1.0), 0.55) + sunCol * 0.2, 1.0 - lit * 0.6);
          c = mix(c, cc, cl * 0.85);
        #else
          // dark zenith, a hot horizon band, a huge sun with a ring
          c = mix(hor, top, smoothstep(0.0, 0.35, yy));
          c = mix(c, hor * 1.25, (1.0 - smoothstep(0.0, 0.06, abs(y - 0.03))) * 0.6);
          c = mix(fogc, c, smoothstep(-0.04, 0.03, y));
          c = mix(c, sunCol * 1.8, smoothstep(0.9935, 0.9945, sd));
          c += sunCol * smoothstep(0.978, 0.98, sd) * (1.0 - smoothstep(0.981, 0.983, sd)) * 0.6;
          c += sunCol * pow(sd, 20.0) * 0.4;
          float st = step(0.6, texture2D(tNoise, vec2(atan(d.z, d.x) * 0.6, y * 4.0)).r) * smoothstep(0.02, 0.12, y) * (1.0 - smoothstep(0.12, 0.3, y));
          c = mix(c, top * 0.6, st * 0.7); // long dark cloud streaks across the glow
        #endif
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    defines: { ART_STYLE: S.n }, side: THREE.BackSide, depthWrite: false, fog: false,
  });
}

// ---------------------------------------------------------------- outlines (inverted hull)
let hullMat = null;
function getHullMat() {
  if (hullMat) return hullMat;
  const m = new THREE.MeshBasicMaterial({ color: S.hullCol, side: THREE.BackSide, fog: true });
  const U = { uArtW: { value: S.hullW } };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uArtW = U.uArtW;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uArtW;').replace('#include <project_vertex>', `
      vec4 mvPosition = vec4( transformed, 1.0 );
      #ifdef USE_SKINNING
        vec3 hN = objectNormal;
      #else
        vec3 hN = normal;
      #endif
      #ifdef USE_INSTANCING
        mvPosition = instanceMatrix * mvPosition; hN = mat3( instanceMatrix ) * hN;
      #endif
      mvPosition = modelViewMatrix * mvPosition;
      mvPosition.xyz += normalize( normalMatrix * hN + 1e-6 ) * uArtW * clamp( - mvPosition.z, 0.3, 80.0 );
      gl_Position = projectionMatrix * mvPosition;`);
  };
  m.customProgramCacheKey = () => 'arthull';
  return (hullMat = m);
}
const hulled = new WeakSet(), instHulls = new Set();
const LIT = (m) => m && (m.isMeshStandardMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial || m.isMeshToonMaterial);
function hullOK(o) {
  if (!o.isMesh || o.userData.artHull || hulled.has(o) || !o.geometry || !o.geometry.attributes.normal || o.isPoints || o.isLine || o.isSprite) return false;
  if (!(o.layers.mask & 1)) return false;
  const ms = Array.isArray(o.material) ? o.material : [o.material];
  for (const m of ms) if (!LIT(m) || m.transparent || m.alphaTest > 0 || m.alphaMap || m.side === THREE.DoubleSide || m.colorWrite === false || m.depthTest === false || m.opacity < 1) return false;
  return true;
}
function addHull(o) {
  hulled.add(o);
  const M = getHullMat();
  let h;
  if (o.isSkinnedMesh) { h = new THREE.SkinnedMesh(o.geometry, M); h.bindMode = o.bindMode; h.bind(o.skeleton, o.bindMatrix); }
  else if (o.isInstancedMesh) { h = new THREE.InstancedMesh(o.geometry, M, o.instanceMatrix.count); h.instanceMatrix = o.instanceMatrix; h.count = o.count; h.userData.src = o; instHulls.add(h); }
  else h = new THREE.Mesh(o.geometry, M);
  h.userData.artHull = true; h.castShadow = false; h.receiveShadow = false; h.raycast = () => {};
  h.noSolid = h.noStand = h.noBake = true; h.frustumCulled = o.frustumCulled; h.renderOrder = o.renderOrder;
  if (o.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) { h.onBeforeRender = o.onBeforeRender; h.onAfterRender = o.onAfterRender; } // (first-person depth squeeze)
  o.add(h);
}
function hullTree(root, maxR) {
  if (!root) return;
  root.traverse((o) => {
    if (!hullOK(o)) return;
    if (maxR) { const g = o.geometry; if (!g.boundingSphere) g.computeBoundingSphere(); const s = o.isInstancedMesh ? 1 : o.matrixWorld.getMaxScaleOnAxis(); if (g.boundingSphere.radius * s > maxR) return; }
    addHull(o);
  });
}

// ---------------------------------------------------------------- grade (c: gradient map folded into the existing grade pass)
function patchGrade(g) {
  const p = g.gradePass; if (!p || p._art) return;
  p._art = true;
  if (!S.gmap) return;
  p.uniforms.uG0 = { value: new THREE.Color() }; p.uniforms.uG1 = { value: new THREE.Color() }; p.uniforms.uG2 = { value: new THREE.Color() }; p.uniforms.uGK = { value: S.gmap };
  p.material.fragmentShader = p.material.fragmentShader
    .replace('uniform float uVig, uSat;', 'uniform float uVig, uSat, uGK; uniform vec3 uG0, uG1, uG2;')
    .replace('gl_FragColor.rgb = mix( vec3( gl ), gl_FragColor.rgb, uSat ) * uTint * gv;', `gl_FragColor.rgb = mix( vec3( gl ), gl_FragColor.rgb, uSat ) * uTint * gv;
				{ float gq = clamp( pow( gl * gv, 0.45 ), 0.0, 1.0 ); vec3 gm = gq < 0.5 ? mix( uG0, uG1, gq * 2.0 ) : mix( uG1, uG2, gq * 2.0 - 1.0 );
				  gl_FragColor.rgb = mix( gl_FragColor.rgb, gm * ( 0.6 + 0.4 * gl_FragColor.rgb / max( gl, 1e-4 ) ), uGK ); }`);
  p.material.needsUpdate = true;
}

// ---------------------------------------------------------------- per frame
const st = { world: null, n: 0, P: null, sky: null };
// Called from Game.render before each frame of the game scene.
export function artFrame(g, scene) {
  if (!S || scene !== g.scene) return;
  const w = g.world; if (!w || !w.biome) return;
  if (st.world !== w) {
    st.world = w; st.n = 0; st.P = palette(w.biome);
    if (w.sky) { st.sky = skyMat(st.P); w.sky.material = st.sky; }
    if (w.terrainMat && w.terrainMat.defines.ART_TERRAIN === undefined) { w.terrainMat.defines.ART_TERRAIN = ''; w.terrainMat.needsUpdate = true; }
    // health bars: flat cartoon colours with a dark backing
    for (const k of ['mobs', 'npcs']) for (const v of g.views[k].values()) if (v.bar && v.bar.children[0]) { v.bar.children[0].material.color.set(0x140f18); }
  }
  const P = st.P, r = g.renderer;
  st.n++;
  // lights, fog and grade are set every frame: loadRound / setQuality / the governor all reset some of them
  g.scene.fog.color.copy(P.fog); g.scene.fog.density = P.fogDen;
  g.sun.color.copy(P.sun); g.sun.intensity = P.sunI;
  g.hemi.color.copy(P.hs); g.hemi.groundColor.copy(P.hg); g.hemi.intensity = P.hemiI;
  g.scene.environmentIntensity = S.n === 2 ? 0.55 : 0.4;
  r.toneMapping = S.tone === 'aces' ? THREE.ACESFilmicToneMapping : THREE.NeutralToneMapping;
  r.toneMappingExposure = S.exp;
  if (g.gradePass) {
    patchGrade(g);
    const u = g.gradePass.uniforms; u.uVig.value = S.vig; u.uSat.value = S.gsat; u.uTint.value.set(1, 1, 1);
    if (P.gm && u.uG0) { u.uG0.value.copy(P.gm[0]); u.uG1.value.copy(P.gm[1]); u.uG2.value.copy(P.gm[2]); }
  }
  if (g.bloom) g.bloom.strength = S.bloom;
  if (st.sky) st.sky.uniforms.uT.value = g.now || 0;
  if (S.hull) {
    if (st.n % 10 === 1) {
      if (g.player) hullTree(g.player.model);
      for (const k of ['players', 'mobs', 'npcs']) for (const v of g.views[k].values()) hullTree(v.model || v.group);
      for (const v of g.views.dying) hullTree(v.model || v.group);
      if (g.views.boss) hullTree(g.views.boss.model || g.views.boss.group);
    }
    if (S.hullProps && (st.n === 3 || st.n % 120 === 0)) for (const o of w.group.children) if (o !== w.terrain && o !== w.sky && o !== w.grassField && o !== w.backdrop) hullTree(o, 14);
    for (const h of instHulls) { const s = h.userData.src; if (!s.parent) { instHulls.delete(h); continue; } h.count = s.count; h.visible = s.visible; }
  }
}
