// Ground cover: a dense field of thin, shin-high grass that is always around the player.
//
// The map's grass used to be a few thousand big clumps of broad lime blades scattered over 86,000 m² of ground: about
// one clump every 16 m², each blade as wide as a forearm. Real grass is the opposite: thin blades, short, and far
// too many to scatter over a whole map. So this field is one 56 m square of about fifteen thousand small tufts that
// wraps around the camera as it moves (a tuft that falls off one edge comes back in on the other), which puts five
// tufts on every square metre you can actually see up close. Each tuft reads the map itself to know how high the
// ground is under it and whether grass grows there at all (not on paths, in the arena, in water, in buildings or
// on steep ground), so the field never has to be rebuilt. It fades out by shrinking into the ground over its last
// metres, and it takes the sun's shadows and the baked shade like the ground it stands on.
import * as THREE from 'three';
import * as TX from './textures.js';
import { WIND } from './props.js';

// kind: which blades (texgen.js sprayMaps). den: tufts per m². h: blade height range (m). patch: 0 = wherever it may
// grow, toward 1 = only in scattered patches. tint: multiplies the blade colour.
const FIELD = {
  springs: { kind: 'finegrass', den: 6.2, h: [0.24, 0.44], patch: 0.12, tint: [1, 1, 1] },
  waterfall: { kind: 'finegrass', den: 6.2, h: [0.24, 0.44], patch: 0.12, tint: [1, 1, 1] },
  meadow: { kind: 'finegrass', den: 6.2, h: [0.22, 0.4], patch: 0.1, tint: [1, 1, 1] },
  ruins: { kind: 'finegrass', den: 6, h: [0.22, 0.42], patch: 0.18, tint: [1.02, 1, 0.94] },
  clearing: { kind: 'finegrass', den: 5, h: [0.2, 0.4], patch: 0.3, tint: [0.92, 0.96, 0.9] },
  forest: { kind: 'finegrass', den: 3.6, h: [0.2, 0.42], patch: 0.45, tint: [0.62, 0.78, 0.66] },
  graveyard: { kind: 'finedead', den: 3.8, h: [0.2, 0.4], patch: 0.3, tint: [0.8, 0.82, 0.8] },
  crypt: { kind: 'finedead', den: 3.6, h: [0.2, 0.38], patch: 0.3, tint: [1, 1, 1] },
  desert: { kind: 'finedry', den: 0.9, h: [0.22, 0.42], patch: 0.72, tint: [1, 1, 1] },
  dunes: { kind: 'finedry', den: 0.8, h: [0.22, 0.42], patch: 0.72, tint: [1, 1, 1] },
  frozen: { kind: 'finefrost', den: 0.8, h: [0.16, 0.32], patch: 0.72, tint: [1, 1, 1] },
  frost: { kind: 'finefrost', den: 0.7, h: [0.16, 0.32], patch: 0.72, tint: [1, 1, 1] },
};
export const fieldKind = (biome) => (FIELD[biome.id] || FIELD[biome.tex] || {}).kind || null;

const TILE = 56;
const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function buildGrassField(world, quality) {
  const b = world.biome, F = FIELD[b.id] || FIELD[b.tex];
  const terr = world.terrain;
  if (!F || !terr || quality < 1) return null;
  // --- what the tufts read: the ground's height and how much grass may stand there, one sample per terrain vertex
  const g = terr.geometry, P = g.attributes.position, Nr = g.attributes.normal, Sp = g.attributes.aSplat;
  const SIZE = g.parameters.width, segs = g.parameters.widthSegments, N = segs + 1;
  const data = new Uint16Array(N * N * 4), half = THREE.DataUtils.toHalfFloat;
  const lo = 0.3 + F.patch * 0.3, n2 = world.noise2, ar = world.arena;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), z = P.getZ(i), ix = Math.round(((x + SIZE / 2) / SIZE) * segs), iz = Math.round(((z + SIZE / 2) / SIZE) * segs);
    let m = (1 - ss(0.12, 0.5, Sp.getX(i))) * ss(0.86, 0.95, Nr.getY(i));
    if (m > 0) {
      const d = Math.hypot(x, z);
      if (d > 171) m = 0; else m *= ss(lo, lo + 0.14, n2.fbm(x * 0.04 + 9.1, z * 0.04 + 3.3, 3)) * (1 - ss(165, 171, d));
      if (m > 0 && Math.hypot(x - ar.x, z - ar.z) < ar.r + 1) m = 0;
      if (m > 0 && world.noPlace(x, z, 0.6)) m = 0;
    }
    const o = (iz * N + ix) * 4;
    data[o] = half(P.getY(i)); data[o + 1] = half(m); data[o + 2] = 0; data[o + 3] = half(1);
  }
  const tGround = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.HalfFloatType);
  tGround.magFilter = tGround.minFilter = THREE.LinearFilter; tGround.wrapS = tGround.wrapT = THREE.ClampToEdgeWrapping; tGround.generateMipmaps = false; tGround.needsUpdate = true;
  // --- one tuft: two crossed cards, one unit wide and one unit tall, standing on y = 0
  const q = (rot) => { const p = new THREE.PlaneGeometry(1, 1, 1, 1); p.translate(0, 0.5, 0); p.rotateY(rot); return p; };
  const a = q(0), c = q(Math.PI / 2);
  const geo = new THREE.InstancedBufferGeometry();
  const pos = new Float32Array(24), uv = new Float32Array(16), idx = [];
  [a, c].forEach((p, k) => { pos.set(p.attributes.position.array, k * 12); uv.set(p.attributes.uv.array, k * 8); for (const v of p.index.array) idx.push(v + k * 4); p.dispose(); });
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(24).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  geo.setIndex(idx);
  const n = Math.round(F.den * TILE * TILE * (quality >= 2 ? 1 : 0.6));
  const base = new Float32Array(n * 2), rnd = new Float32Array(n * 4);
  let s = (world.seed | 0) * 7 + 99; const r = () => ((s = (s * 1664525 + 1013904223) | 0) >>> 0) / 4294967296;
  for (let i = 0; i < n; i++) { base[i * 2] = r() * TILE; base[i * 2 + 1] = r() * TILE; rnd[i * 4] = 0.02 + r() * 0.96; rnd[i * 4 + 1] = r(); rnd[i * 4 + 2] = r(); rnd[i * 4 + 3] = r(); }
  geo.setAttribute('aBase', new THREE.InstancedBufferAttribute(base, 2));
  geo.setAttribute('aRnd', new THREE.InstancedBufferAttribute(rnd, 4));
  geo.instanceCount = n;
  geo.addEventListener('dispose', () => tGround.dispose());
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
  // --- material: the ordinary lit material, so shadows, baked shade and haze all apply; only where a vertex goes is new
  const tex = TX.sprayMaps(F.kind);
  const mat = new THREE.MeshStandardMaterial({ map: tex.map, alphaMap: tex.alphaMap, alphaTest: 0.3, side: THREE.DoubleSide, roughness: 0.82, metalness: 0, alphaToCoverage: true });
  mat.color.setRGB(F.tint[0], F.tint[1], F.tint[2]);
  const U = { uCam: { value: new THREE.Vector3() }, uEye: { value: new THREE.Vector2() }, uTile: { value: TILE }, uWT: WIND.uT, tGround: { value: tGround }, tShade: { value: world.groundShade ? world.groundShade.tex : null }, uShade: { value: world.groundShade ? 1 / world.groundShade.span : 0 }, uMapXf: { value: new THREE.Vector2(segs / (SIZE * N), (0.5 * segs + 0.5) / N) }, uH: { value: new THREE.Vector2(F.h[0], F.h[1]) } };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aBase; attribute vec4 aRnd;\nuniform vec3 uCam; uniform vec2 uEye; uniform float uTile, uWT; uniform sampler2D tGround; uniform vec2 uMapXf, uH;\nuniform sampler2D tShade; uniform float uShade;\nvarying float vGT; varying float vGY; varying float vGS;')
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
      .replace('#include <begin_vertex>', `
  vec2 gw = mod(aBase - uCam.xz, uTile) - 0.5 * uTile + uCam.xz;
  vec4 gm = texture2D(tGround, gw * uMapXf.x + uMapXf.y);
  float gk = smoothstep(uTile * 0.5, uTile * 0.5 - 11.0, length(gw - uCam.xz)) * step(aRnd.x, gm.g) * smoothstep(0.45, 1.5, length(gw - uEye)); // (none against the lens: a blade there filled a corner of the screen)
  float gca = cos(aRnd.y * 6.2832), gsa = sin(aRnd.y * 6.2832);
  float gwid = mix(0.62, 0.98, aRnd.w);
  vec3 glp = vec3(position.x * gwid, position.y * mix(uH.x, uH.y, aRnd.z) * gk, position.z * gwid);
  glp.xz = vec2(glp.x * gca - glp.z * gsa, glp.x * gsa + glp.z * gca);
  float gph = uWT * 1.8 + gw.x * 0.23 + gw.y * 0.19;
  float gbend = position.y * position.y * 0.07 * gk;
  glp.x += (sin(gph) + 0.4 * sin(gph * 2.7 + gw.y)) * gbend; glp.z += cos(gph * 0.9 + gw.x) * gbend * 0.6;
  vec3 transformed = vec3(gw.x, gm.r - 0.015, gw.y) + glp;
  vGT = aRnd.w; vGY = position.y; vGS = uShade > 0.0 ? texture2D(tShade, gw * uShade + 0.5).r : 0.0;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGT; varying float vGY; varying float vGS;')
      .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''))
      .replace('#include <alphatest_fragment>', `
  diffuseColor.rgb *= (1.0 - 0.8 * vGS) * mix(0.76, 1.0, smoothstep(0.0, 0.6, vGY)) * mix(vec3(1.0), vec3(1.2, 1.06, 0.7), vGT * vGT * 0.55);
  diffuseColor.a *= (1.0 + smoothstep(5.0, 22.0, length(vViewPosition)) * 1.4) * smoothstep(0.45, 1.3, length(vViewPosition));
#include <alphatest_fragment>`);
  };
  mat.customProgramCacheKey = () => 'grassfield';
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = true; mesh.noSolid = true; mesh.noStand = true; mesh.noBake = true; mesh.matrixAutoUpdate = false;
  // centred a little ahead of the camera, so most of the field is where you are looking
  const fwd = new THREE.Vector3();
  mesh.onBeforeRender = (renderer, scene, camera) => { camera.getWorldDirection(fwd); const l = Math.hypot(fwd.x, fwd.z) || 1; U.uCam.value.set(camera.position.x + (fwd.x / l) * 13, 0, camera.position.z + (fwd.z / l) * 13); U.uEye.value.set(camera.position.x, camera.position.z); };
  // the frame-rate governor thins grass by setting `count` (perf.js applyGrass): here that is how many tufts are drawn
  Object.defineProperty(mesh, 'count', { get: () => geo.instanceCount, set: (v) => { geo.instanceCount = v; } });
  mesh.userData.full = n;
  (world.grassMeshes ||= []).push(mesh);
  world.group.add(mesh);
  world.grassField = mesh;
  return mesh;
}
