// Rideable skateboards: the board model, the boards scattered over each map, the riding physics and the
// rider's sideways skater pose (feet across the deck, kick-push, foot-drag brake, ollie / kickflip).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from './rng.js';
import { stoneMat } from './stages.js';

export const DECKS = [0xe4572e, 0x29a8c4, 0xf2c14e, 0x7bc950, 0xb868e0, 0xf2f2f2, 0xff7aa8, 0x2b2d42];
export const BOARD_SCALE = 1.25; // board units -> metres

// ---------------------------------------------------------------- board model
// Built in board units (deck 0.82 long on z, 0.2 wide on x, wheels on y = 0). Three vertex-coloured parts
// (wood and grip, metal trucks, urethane wheels) so each can have its own material.
const L2 = 0.41, W2 = 0.1, DECK_Y = 0.098, THICK = 0.011, CONCAVE = 0.012;
const KICK_AT = 0.235, KICK_LEN = L2 - KICK_AT, KICK_RISE = 0.056;
const WHEEL_R = 0.03, WHEEL_W = 0.032, TRUCK_Z = 0.2;
const MAPLE = 0xd9b27c, PLY = 0x8c6a42;

const smoothstep = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
const rise = (z) => KICK_RISE * Math.pow(Math.min(1, Math.max(0, (Math.abs(z) - KICK_AT) / KICK_LEN)), 1.8);
// Half width of the outline at z: straight sides, then a squarish rounded nose and tail.
const halfW = (z) => { const t = Math.min(1, Math.max(0, (Math.abs(z) - 0.3) / (L2 - 0.3))); return W2 * Math.pow(Math.max(0, 1 - Math.pow(t, 2.6)), 1 / 2.6); };
// Height of the grip surface at board z (centre line), in board units.
export const deckTop = (z) => DECK_Y + rise(z) + 0.0013;

const hash = (i, j) => { const x = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return x - Math.floor(x); };

function paint(geo, color) {
  const c = new THREE.Color(color), n = geo.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
}
// A primitive part: non-indexed, colour attribute, normals kept as built (smooth for round things).
function part(geo, color) {
  geo = geo.index ? geo.toNonIndexed() : geo;
  if (!geo.attributes.normal) geo.computeVertexNormals();
  geo.deleteAttribute('uv');
  paint(geo, color);
  return geo;
}
function cyl(r, len, axis, x, y, z, color, segs = 8) {
  const g = new THREE.CylinderGeometry(r, r, len, segs);
  if (axis === 'x') g.rotateZ(Math.PI / 2); else if (axis === 'z') g.rotateX(Math.PI / 2);
  return part(g.translate(x, y, z), color);
}
function box(w, h, d, x, y, z, color) { return part(new THREE.BoxGeometry(w, h, d).translate(x, y, z), color); }

// A grid surface over (z rows, s columns). pos(i, j) -> [x, y, z]; colour(i, j) per quad or a single colour.
function grid(zs, ss, pos, up, colour) {
  const nI = zs.length - 1, nJ = ss.length - 1;
  const P = new Float32Array((nI + 1) * (nJ + 1) * 3);
  for (let i = 0; i <= nI; i++) for (let j = 0; j <= nJ; j++) { const p = pos(i, j); P.set(p, (i * (nJ + 1) + j) * 3); }
  const idx = [];
  for (let i = 0; i < nI; i++) for (let j = 0; j < nJ; j++) {
    const a = i * (nJ + 1) + j, b = a + 1, c = a + nJ + 1, d = c + 1;
    if (up) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
  }
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g = g.toNonIndexed();
  const col = new Float32Array(g.attributes.position.count * 3);
  const cc = new THREE.Color();
  let q = 0;
  for (let i = 0; i < nI; i++) for (let j = 0; j < nJ; j++, q++) {
    cc.set(typeof colour === 'function' ? colour(i, j) : colour);
    for (let v = 0; v < 6; v++) { col[(q * 6 + v) * 3] = cc.r; col[(q * 6 + v) * 3 + 1] = cc.g; col[(q * 6 + v) * 3 + 2] = cc.b; }
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

// Under-deck graphics: a few pixel-art designs picked by the deck colour.
function graphic(kind, base, ink, gold) {
  return (x, z) => {
    const ax = Math.abs(x), az = Math.abs(z);
    if (kind === 0) { // sun: ringed disc, striped nose and tail
      const r = Math.hypot(x, z * 0.8);
      if (r < 0.052) return r < 0.03 ? gold : ink;
      if (r < 0.068) return base;
      if (r < 0.082) return ink;
      if (az > 0.3) return Math.floor((az - 0.3) / 0.025) % 2 ? ink : gold;
      return base;
    }
    if (kind === 1) { // chevrons
      const v = (ax * 3.2 + az) % 0.14;
      if (az < 0.34) return v < 0.05 ? ink : v < 0.075 ? gold : base;
      return base;
    }
    if (kind === 2) { // split diagonal with a bolt
      const side = x * 1.4 + z * 0.55 > 0;
      if (Math.abs(x * 1.4 + z * 0.55) < 0.012) return gold;
      if (ax < 0.018 && az < 0.16 && ((z * 18) | 0) % 2 === 0) return gold;
      return side ? ink : base;
    }
    // checker bands at both ends, plain middle with a stripe
    if (az > 0.26) return (Math.floor(ax / 0.04) + Math.floor((az - 0.26) / 0.04)) % 2 ? ink : base;
    if (ax < 0.014) return gold;
    return base;
  };
}

function wheelParts(R, hw, tire, hub, out, x, z) {
  const prof = [[0.018, -hw], [R - 0.007, -hw], [R - 0.0035, -hw + 0.001], [R - 0.0012, -hw + 0.0035], [R, -hw + 0.007], [R, hw - 0.007],
    [R - 0.0012, hw - 0.0035], [R - 0.0035, hw - 0.001], [R - 0.007, hw], [0.018, hw]].map(([r, y]) => new THREE.Vector2(r, y));
  const segs = out.segs;
  const t = new THREE.LatheGeometry(prof, segs).rotateZ(Math.PI / 2).translate(x, WHEEL_R, z);
  out.wheel.push(part(t, tire));
  const core = new THREE.LatheGeometry([[0.0, -hw + 0.002], [0.018, -hw + 0.002], [0.018, hw - 0.002], [0.0, hw - 0.002]].map(([r, y]) => new THREE.Vector2(r, y)), segs).rotateZ(Math.PI / 2).translate(x, WHEEL_R, z);
  out.wheel.push(part(core, hub));
}

const partCache = new Map();
// The three geometries of one board for a deck colour index.
export function boardParts(ci = 0, detail = 1) {
  const key = ci + ':' + detail;
  if (partCache.has(key)) return partCache.get(key);
  const base = DECKS[ci % DECKS.length];
  const lum = new THREE.Color(base).getHSL({}).l;
  const ink = lum > 0.62 ? 0x20222c : 0xf4f1ea, gold = lum > 0.62 ? 0xe4572e : 0xffd23f;
  const out = { deck: [], metal: [], wheel: [], segs: detail >= 1 ? 22 : 10 };
  const NZ = detail >= 1 ? 44 : 28, NX = detail >= 1 ? 10 : 6, PLIES = detail >= 1 ? 7 : 3;
  const zs = Array.from({ length: NZ + 1 }, (_, i) => L2 * Math.sin((i / NZ * 2 - 1) * Math.PI / 2));
  const ss = Array.from({ length: NX + 1 }, (_, i) => Math.sin((i / NX * 2 - 1) * Math.PI / 2));
  const topY = (s, z) => DECK_Y + rise(z) + CONCAVE * Math.pow(Math.abs(s), 2.3);
  // Top veneer face (coloured rim under the grip) and the grip tape on top of it.
  out.deck.push(grid(zs, ss, (i, j) => [ss[j] * halfW(zs[i]), topY(ss[j], zs[i]), zs[i]], true, base));
  const GZ = 0.965, GI = 0.012;
  out.deck.push(grid(zs, ss, (i, j) => { const z = zs[i] * GZ; return [ss[j] * Math.max(0, halfW(z) - GI), topY(ss[j], z) + 0.0013, z]; }, true,
    (i, j) => { const k = 0.82 + hash(i, j) * 0.3; return new THREE.Color(0x1d1d22).multiplyScalar(k); }));
  // Underside with the graphic.
  const NZb = detail >= 1 ? 52 : 30, NXb = detail >= 1 ? 14 : 8;
  const zb = Array.from({ length: NZb + 1 }, (_, i) => L2 * Math.sin((i / NZb * 2 - 1) * Math.PI / 2));
  const sb = Array.from({ length: NXb + 1 }, (_, i) => Math.sin((i / NXb * 2 - 1) * Math.PI / 2));
  const art = graphic(ci % 4, base, ink, gold);
  out.deck.push(grid(zb, sb, (i, j) => [sb[j] * halfW(zb[i]), topY(sb[j], zb[i]) - THICK, zb[i]], false,
    (i, j) => art((sb[j] + sb[j + 1]) * 0.5 * W2, (zb[i] + zb[i + 1]) * 0.5)));
  // Side wall, one strip per ply: veneer, maple, dark glue line...
  const plyCol = Array.from({ length: PLIES }, (_, k) => (k === 0 || k === PLIES - 1 ? base : k % 2 ? MAPLE : PLY));
  for (const sg of [-1, 1]) {
    out.deck.push(grid(zs, Array.from({ length: PLIES + 1 }, (_, k) => k), (i, k) => {
      const z = zs[i], y = topY(sg, z) - THICK * (k / PLIES);
      return [sg * halfW(z), y, z];
    }, sg > 0, (i, k) => plyCol[k]));
  }
  // Mounting bolts on the grip.
  for (const sz of [-1, 1]) for (const zo of [-0.04, 0.04]) for (const xo of [-0.027, 0.027]) {
    const z = sz * TRUCK_Z + zo;
    out.metal.push(cyl(0.0035, 0.003, 'y', xo, topY(xo / W2, z) + 0.0028, z, 0x3a3d44, 6));
  }
  // Trucks: riser pad, baseplate, hanger, kingpin with bushings, axle and nuts.
  for (const sz of [-1, 1]) {
    const zc = sz * TRUCK_Z, dir = -sz; // kingpin points to the board centre
    out.deck.push(box(0.07, 0.006, 0.108, 0, DECK_Y - THICK - 0.003, zc, 0x23242a));
    out.metal.push(box(0.074, 0.004, 0.104, 0, DECK_Y - THICK - 0.008, zc, 0xb9c0c8));
    out.metal.push(box(0.05, 0.024, 0.034, 0, 0.062, zc + dir * 0.004, 0xa5adb6));
    out.metal.push(box(0.15, 0.016, 0.026, 0, 0.039, zc, 0x9aa2ab));
    const kp = new THREE.CylinderGeometry(0.0055, 0.0055, 0.05, 8).rotateX(dir * 0.7).translate(0, 0.058, zc + dir * 0.012);
    out.metal.push(part(kp, 0x70757d));
    for (const k of [0, 1]) {
      const b = new THREE.CylinderGeometry(0.012, 0.012, 0.013, 10).rotateX(dir * 0.7).translate(0, 0.07 - k * 0.026, zc + dir * (0.006 + k * 0.021));
      out.metal.push(part(b, k ? 0xe4572e : 0xff9a3c));
    }
    out.metal.push(cyl(0.0045, 0.214, 'x', 0, WHEEL_R, zc, 0x80858d, 6));
    for (const sx of [-1, 1]) {
      out.metal.push(cyl(0.0075, 0.007, 'x', sx * 0.102, WHEEL_R, zc, 0x4b4f57, 8));
      wheelParts(WHEEL_R, WHEEL_W / 2, lum > 0.62 ? 0x2d2f36 : 0xf4f1ea, lum > 0.62 ? 0xe4572e : base, out, sx * 0.082, zc);
    }
  }
  const res = {
    deck: mergeGeometries(out.deck.map(prep)), metal: mergeGeometries(out.metal.map(prep)), wheel: mergeGeometries(out.wheel.map(prep)),
  };
  partCache.set(key, res);
  return res;
}
// All parts non-indexed with position, normal, color only, so they merge.
function prep(g) {
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k);
  return g.index ? g.toNonIndexed() : g;
}

export const boardMats = {
  deck: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.02 }),
  metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.7 }),
  wheel: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.0 }),
};
const KINDS = ['deck', 'metal', 'wheel'];

// A board for a rider; origin at the contact patch under the board centre. userData.mesh is the part that
// spins for kickflips (it turns about the deck centre).
export function makeRiderBoard(ci = 0) {
  const g = new THREE.Group();
  g.scale.setScalar(BOARD_SCALE);
  const spin = new THREE.Group();
  spin.position.y = DECK_Y;
  const inner = new THREE.Group();
  inner.position.y = -DECK_Y;
  spin.add(inner);
  g.add(spin);
  const meshes = KINDS.map((k) => { const m = new THREE.Mesh(boardParts(ci).deck, boardMats[k]); m.castShadow = k !== 'wheel'; inner.add(m); return m; });
  g.userData.mesh = spin;
  g.userData.ci = ci;
  { /* the rocket a full grind meter pays out: a steel motor strapped under the tail, lit only while the boost burns */
    const thr = new THREE.Group(), steel = new THREE.MeshStandardMaterial({ color: 0x8c9198, metalness: 0.9, roughness: 0.35 }), dark = new THREE.MeshStandardMaterial({ color: 0x2a2c30, metalness: 0.7, roughness: 0.5 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.2, 14).rotateX(Math.PI / 2), steel);
    const noz = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.04, 0.07, 14, 1, true).rotateX(Math.PI / 2).translate(0, 0, -0.13), dark);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.033, 0.033, 0.02, 14).rotateX(Math.PI / 2).translate(0, 0, 0.05), dark);
    const fmat = new THREE.ShaderMaterial({ uniforms: { uT: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform float uT; varying vec2 vUv; float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); } float nz(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); } void main(){ float y = vUv.y; float n = nz(vec2(vUv.x * 9., y * 5. - uT * 22.)); float a = (1. - y) * (1. - y) * (.55 + .6 * n) * smoothstep(0., .05, y); vec3 c = mix(vec3(1., .35, .05), vec3(.75, .88, 1.), smoothstep(.45, 1., (1. - y) * (.7 + .4 * n))); gl_FragColor = vec4(c * a * 1.6, a); }' });
    const flame = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.036, 0.55, 14, 6, true).rotateX(-Math.PI / 2).translate(0, 0, -0.44), fmat);
    thr.add(body, noz, band, flame); thr.position.set(0, DECK_Y - 0.045, -0.2); thr.visible = false;
    inner.add(thr); g.userData.thruster = thr; g.userData.flame = flame;
  }
  g.userData.setColor = (c) => {
    c = ((c | 0) % DECKS.length + DECKS.length) % DECKS.length;
    if (c === g.userData.ci) return;
    g.userData.ci = c;
    const p = boardParts(c);
    KINDS.forEach((k, i) => { meshes[i].geometry = p[k]; });
  };
  meshes.forEach((m, i) => { m.geometry = boardParts(ci)[KINDS[i]]; });
  g.visible = false;
  // Build the other deck colours a little later so picking up a board never hitches.
  if (!makeRiderBoard.warm) { makeRiderBoard.warm = true; for (let c = 0; c < DECKS.length; c++) setTimeout(() => boardParts(c), 400 + 120 * c); }
  return g;
}

// Boards lying around the map: identical on every client because they come from the world seed.
export function placeBoards(world) {
  const r = mulberry32((world.seed ^ 0x5b0a4d) >>> 0);
  const spots = [];
  const ok = (x, z) => {
    if (Math.hypot(x, z) > 118 || world.blocked(x, z, 1.6) || (world.noPlace && world.noPlace(x, z, 2))) return false;
    if (Math.hypot(x - world.arena.x, z - world.arena.z) < world.arena.r + 4) return false;
    const h = world.heightAt(x, z);
    if (Math.abs(world.heightAt(x + 1.4, z) - h) > 0.6 || Math.abs(world.heightAt(x, z + 1.4) - h) > 0.6) return false;
    return spots.every((s) => Math.hypot(s.x - x, s.z - z) > 24);
  };
  const add = (x, z) => spots.push({ x, z, y: world.heightAt(x, z), yaw: r() * Math.PI * 2, ci: spots.length % DECKS.length, color: DECKS[spots.length % DECKS.length] });
  // Two close to where you arrive, the rest spread over the whole map.
  for (let tries = 0, got = 0; got < 2 && tries < 60; tries++) {
    const a = r() * Math.PI * 2, d = 6 + r() * 7;
    const x = world.spawn.x + Math.cos(a) * d, z = world.spawn.z + Math.sin(a) * d;
    if (ok(x, z)) { add(x, z); got++; }
  }
  for (let tries = 0, got = 0; got < 7 && tries < 400; tries++) {
    const a = r() * Math.PI * 2, d = 20 + r() * 98;
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (ok(x, z)) { add(x, z); got++; }
  }
  if (!spots.length) return spots;
  const detail = 0.5; // boards on the ground are seen small; the rider's board (detail 1) is the close-up one
  const acc = { deck: [], metal: [], wheel: [] }, rings = [], beams = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  for (const s of spots) {
    // Lie flat on the slope, a hair above the ground.
    const hx = world.heightAt(s.x + 0.5, s.z) - world.heightAt(s.x - 0.5, s.z), hz = world.heightAt(s.x, s.z + 0.5) - world.heightAt(s.x, s.z - 0.5);
    q.setFromUnitVectors(up, new THREE.Vector3(-hx, 1, -hz).normalize());
    q.multiply(new THREE.Quaternion().setFromAxisAngle(up, s.yaw));
    m.compose(new THREE.Vector3(s.x, s.y + 0.02, s.z), q, new THREE.Vector3(BOARD_SCALE, BOARD_SCALE, BOARD_SCALE));
    const p = boardParts(s.ci, detail);
    for (const k of KINDS) acc[k].push(p[k].clone().applyMatrix4(m));
    rings.push(new THREE.RingGeometry(0.8, 0.9, 36).rotateX(-Math.PI / 2).translate(s.x, s.y + 0.06, s.z));
    beams.push(new THREE.CylinderGeometry(0.1, 0.4, 6, 20, 1, true).translate(s.x, s.y + 3, s.z));
  }
  const group = new THREE.Group();
  for (const k of KINDS) {
    const mesh = new THREE.Mesh(mergeGeometries(acc[k]), boardMats[k]);
    mesh.castShadow = k !== 'wheel';
    group.add(mesh);
  }
  const glow = (c, o) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const ringMat = glow(0x5fe0ff, 0.7);
  // the marker light: brightest at the board and gone by the top, soft at its sides (it was a flat-sided blue cone)
  const beamMat = new THREE.ShaderMaterial({
    vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ float f = abs(dot(normalize(vN), normalize(vV))); float a = pow(1.0 - vUv.y, 2.2) * 0.2 * smoothstep(0.0, 0.7, f); gl_FragColor = vec4(vec3(0.37, 0.88, 1.0) * a, a); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  group.add(new THREE.Mesh(mergeGeometries(rings.map((g) => (g.index ? g.toNonIndexed() : g))), ringMat));
  group.add(new THREE.Mesh(mergeGeometries(beams.map((g) => (g.index ? g.toNonIndexed() : g))), beamMat));
  group.noSolid = true; world.group.add(group);
  world.animated.push((t) => { ringMat.opacity = 0.5 + 0.25 * Math.sin(t * 3); });
  return spots;
}

// ---------------------------------------------------------------- riding physics
const wrap = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

export const SKATE = {
  maxMul: 1.75,    // top speed vs sprint (reached downhill or while holding sprint to pump)
  pushCap: 0.7,    // pushing alone tops out at this share of the top speed; sprint lifts the cap
  pushDv: 3.3,     // m/s gained by one kick-push from standstill (tapers toward the cap)
  roll: 0.42, drag: 0.0035, // rolling resistance m/s^2 and air drag per v^2: coasting bleeds speed slowly
  brake: 7.5, brakeV: 0.32, // foot drag deceleration: base + per m/s
  gSlope: 8.5,     // downhill pull per unit slope
  ollie: 0.82,     // jump height factor
};
const PUSH_HIT = 0.27, PUSH_END = 0.62;

export function newBoard(h, s, ci = 0) {
  return { h, s, lean: 0, pushT: -1, pushCd: 0, brake: false, air: false, ollieN: 0, kick: 0, aimT: 0, ci, meter: 0, rocket: 0, grind: null, grindCd: 0, trick: null, tk: null, call: '', callT: 0 };
}

// Advance a board's heading and speed. (mx, mz) is the wanted direction, ml its strength (0 = no input).
// You steer like you walk: the board carves toward where you push (lean sets how hard, grip limits it with
// speed), a forward push kicks off with the back foot, letting go coasts, pushing back drags a foot.
// Returns a bit mask of events: 1 = the push foot hit the ground.
export function rideStep(b, dt, mx, mz, ml, maxS, slope, grounded, boost = false) {
  let ev = 0;
  const cap = boost ? maxS : maxS * SKATE.pushCap;
  const want = ml > 0.05;
  const d = want ? wrap(Math.atan2(mx, mz) - b.h) : 0, ad = Math.abs(d);
  b.air = !grounded; b.boost = !!boost;
  b.brake = grounded && want && ad > 2.2 && b.s > 0.8;
  const v = b.s;
  if (grounded) {
    // Carving: lean follows the wanted turn, the turn rate follows lean, speed and grip.
    const tgt = want && !b.brake ? clamp(d * 1.6, -1, 1) * clamp(ml, 0.4, 1) : 0;
    b.lean += (tgt - b.lean) * Math.min(1, dt * 9);
    const kick = 6.2 * (1 - smoothstep(1.2, 4.2, v)); // pivoting on the back wheels when slow
    const carve = Math.min(0.34 * v, 16 / Math.max(v, 3));
    const rate = Math.abs(b.lean) * Math.max(kick, carve);
    const step = Math.min(rate * dt, want ? ad : 9);
    b.h = wrap(b.h + Math.sign(b.lean) * step);
  } else {
    b.lean *= Math.max(0, 1 - 5 * dt);
    if (want) b.h = wrap(b.h + clamp(d, -1.5 * dt, 1.5 * dt));
  }
  // Pushing.
  const canPush = grounded && want && ad < 1.0 && !b.brake && (boost || b.s < cap * 0.985); // sprinting: keep kicking even at top speed
  if (b.pushT < 0) b.pushCd = Math.max(0, b.pushCd - dt);
  if (b.pushT < 0 && canPush && b.pushCd <= 0) b.pushT = 0;
  if (b.pushT >= 0) {
    if (b.brake || !grounded) b.pushT = -1;
    else {
      const T = lerp(0.5, 0.85, clamp(b.s / cap, 0, 1)) / (boost ? 1.15 : 1);
      const was = b.pushT;
      b.pushT += dt / T;
      if (was < PUSH_HIT && b.pushT >= PUSH_HIT) ev |= 1;
      if (b.pushT > PUSH_HIT && was < PUSH_END) {
        const u = clamp((b.pushT - PUSH_HIT) / (PUSH_END - PUSH_HIT), 0, 1);
        const dv = SKATE.pushDv * Math.pow(Math.max(0, 1 - b.s / cap), 0.7);
        b.s += (dv / ((PUSH_END - PUSH_HIT) * T)) * (Math.PI / 2) * Math.sin(Math.PI * u) * dt;
      }
      if (b.pushT >= 1) { b.pushT = -1; b.pushCd = boost ? 0.05 : lerp(0, 0.55, clamp(b.s / cap, 0, 1)); } // glide a while at speed (not when sprinting)
    }
  }
  // Coasting, carving scrub, foot drag and the hill.
  if (grounded) {
    b.s -= (SKATE.roll + SKATE.drag * b.s * b.s) * dt;
    b.s -= Math.abs(b.lean) * 0.1 * b.s * dt;
    if (b.brake) b.s -= (SKATE.brake + SKATE.brakeV * b.s) * dt;
    b.s -= slope * SKATE.gSlope * dt;
    if (want && !b.brake && slope > 0) b.s = Math.max(b.s, Math.min(cap, 3.2)); // pushing up any hill always keeps you rolling
  } else b.s -= SKATE.drag * b.s * b.s * dt;
  b.s = clamp(b.s, 0, maxS * 1.3);
  return ev;
}

// Jump off the board. A sideways push while you pop it throws a kickflip.
export function ollieBoard(b, mx, mz, ml) {
  b.ollieN++;
  b.kick = 0;
  if (ml > 0.5) {
    const d = wrap(Math.atan2(mx, mz) - b.h);
    if (Math.abs(d) > 0.9 && Math.abs(d) < 2.2) b.kick = d > 0 ? 1 : -1;
  }
}

// Board tilt that follows the ground under it: pitch (nose up is negative about x) and roll about the long axis.
export function groundTilt(world, x, z, h) {
  const fx = Math.sin(h), fz = Math.cos(h), lx = Math.cos(h), lz = -Math.sin(h), e = 0.45;
  const along = (world.heightAt(x + fx * e, z + fz * e) - world.heightAt(x - fx * e, z - fz * e)) / (2 * e);
  const left = (world.heightAt(x + lx * e, z + lz * e) - world.heightAt(x - lx * e, z - lz * e)) / (2 * e);
  return { pitch: -Math.atan(along), roll: Math.atan(left) };
}

// ---------------------------------------------------------------- presence packing (teammates see the same pose)
export function packBoard(b) {
  const push = b.pushT >= 0 ? 1 + Math.min(14, Math.floor(b.pushT * 14.99)) : 0;
  return 1 << 13 | push | (b.brake ? 16 : 0) | (b.air ? 32 : 0) | ((b.kick > 0 ? 1 : b.kick < 0 ? 2 : 0) << 6) | (b.aimT > 0 ? 256 : 0) | ((b.ci & 7) << 9) | ((b.ollieN & 1) << 12);
}
export function unpackBoard(rb, p) {
  const sx = p.sx | 0;
  rb.h = (p.sb - 700) / 100; rb.s = (p.sp || 0) / 10; rb.lean = (p.sl || 0) / 100;
  const code = sx & 15;
  rb.pushT = code ? (code - 0.5) / 15 : -1;
  rb.brake = !!(sx & 16); rb.air = !!(sx & 32);
  rb.kick = [0, 1, -1, 0][(sx >> 6) & 3];
  rb.aimT = sx & 256 ? 1 : 0;
  rb.ci = (sx >> 9) & 7;
  const par = (sx >> 12) & 1;
  if (rb.par === undefined) rb.par = par;
  if (par !== rb.par) { rb.par = par; rb.ollieN = (rb.ollieN | 0) + 1; }
  return rb;
}

// ---------------------------------------------------------------- the rider
const UP = new THREE.Vector3(0, 1, 0);
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion();
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3();
function setWorldQuat(bone, qw) {
  bone.parent.getWorldQuaternion(_q2);
  bone.quaternion.copy(_q2.invert().multiply(qw));
  bone.updateMatrixWorld(true);
}
function rotateWorld(bone, axis, angle) {
  if (!bone || Math.abs(angle) < 1e-5) return;
  bone.getWorldQuaternion(_q);
  const r = _q3.setFromAxisAngle(axis, angle);
  setWorldQuat(bone, r.multiply(_q));
}
function twoBoneIK(upper, lower, end, target, pole) {
  const a = upper.getWorldPosition(new THREE.Vector3()), b = lower.getWorldPosition(new THREE.Vector3()), c = end.getWorldPosition(new THREE.Vector3());
  const lab = a.distanceTo(b), lbc = b.distanceTo(c);
  const t = target.clone();
  let dist = a.distanceTo(t);
  const maxR = (lab + lbc) * 0.999;
  if (dist > maxR) { t.sub(a).setLength(maxR).add(a); dist = maxR; }
  dist = Math.max(dist, Math.abs(lab - lbc) + 1e-3);
  const d = t.clone().sub(a).normalize();
  const pv = pole.clone().sub(a); pv.sub(d.clone().multiplyScalar(pv.dot(d))).normalize();
  const cosA = clamp((lab * lab + dist * dist - lbc * lbc) / (2 * lab * dist), -1, 1);
  const sinA = Math.sqrt(1 - cosA * cosA);
  const e = a.clone().addScaledVector(d, cosA * lab).addScaledVector(pv, sinA * lab);
  const q1 = new THREE.Quaternion().setFromUnitVectors(b.clone().sub(a).normalize(), e.clone().sub(a).normalize());
  setWorldQuat(upper, q1.multiply(upper.getWorldQuaternion(new THREE.Quaternion())));
  const b2 = lower.getWorldPosition(new THREE.Vector3()), c2 = end.getWorldPosition(new THREE.Vector3());
  const q2 = new THREE.Quaternion().setFromUnitVectors(c2.sub(b2).normalize(), t.clone().sub(b2).normalize());
  setWorldQuat(lower, q2.multiply(lower.getWorldQuaternion(new THREE.Quaternion())));
}

// Back-foot push path in board units: x across (negative = the side the rider faces), z along, up above the
// plane, g = how much it is on the road rather than the deck, yaw = foot direction relative to the heading.
const PUSH_KEYS = [
  [0.00, 0.00, -0.19, 0.000, 0, -1.45],
  [0.10, -0.07, -0.07, 0.100, 0, -1.10],
  [0.20, -0.19, 0.10, 0.030, 0.7, -0.45],
  [0.27, -0.20, 0.13, 0.000, 1, -0.25],
  [0.62, -0.18, -0.30, 0.000, 1, -0.25],
  [0.75, -0.12, -0.30, 0.100, 0, -0.70],
  [0.88, -0.02, -0.21, 0.030, 0, -1.42],
  [1.00, 0.00, -0.19, 0.000, 0, -1.45],
];
const _key = [0, 0, 0, 0, 0];
function pushPath(phi) {
  let i = 0;
  while (i < PUSH_KEYS.length - 2 && phi > PUSH_KEYS[i + 1][0]) i++;
  const a = PUSH_KEYS[i], b = PUSH_KEYS[i + 1];
  const t = smoothstep(0, 1, (phi - a[0]) / (b[0] - a[0]));
  for (let k = 0; k < 5; k++) _key[k] = lerp(a[k + 1], b[k + 1], t);
  return _key;
}
const REST_BACK = [0, -0.19, 0, 0, -Math.PI / 2 + 0.12], DRAG = [-0.2, -0.27, 0, 1, -0.2];

const STANCE = { front: 0.19, frontYaw: -Math.PI / 2 + 0.38, backYaw: -Math.PI / 2 + 0.12 };

// Poses a character on a board: pre() before the character's own animation update (body facing, height, lean
// and the board itself), post() after it (hips, head and legs onto the deck, push foot on the road).
export class RiderAnim {
  constructor() {
    this.w = 0; this.U = null; this.PH = 0; this.crouch = 0.1;
    this.pushFace = 0; this.brakeA = 0; this.lean = 0;
    this.popT = -1; this.flipT = -1; this.flipDir = 1; this.ollieN = null;
    this.airT = 0; this.air = false; this.landT = -1; this.ankleH = null;
    this.Qb = new THREE.Quaternion(); this.Qg = new THREE.Quaternion(); this.Pb = new THREE.Vector3(); this.Pg = new THREE.Vector3();
    this.phi = -1; this.h = 0;
  }
  reset() { this.w = 0; this.U = null; this.ollieN = null; this.popT = this.flipT = this.landT = -1; this.air = false; this.airT = 0; this.pushFace = this.brakeA = 0; }

  // b: board state (h, s, lean, pushT, brake, air, ollieN, kick, aimT, ci). o: { pos, yaw (aim), fp, tilt: {pitch, roll}, vy }
  pre(model, boardObj, b, dt, o) {
    const rs = this;
    rs.b = b; rs.h = b.h;
    if (rs.ollieN === null) rs.ollieN = b.ollieN;
    if (b.ollieN !== rs.ollieN) { rs.ollieN = b.ollieN; rs.popT = 0; rs.flipT = b.kick ? 0 : -1; rs.flipDir = b.kick || 1; }
    if (b.air && !rs.air) { rs.airT = 0; if (rs.popT < 0) rs.popT = 0.14; }
    if (!b.air && rs.air) rs.landT = 0;
    rs.air = !!b.air;
    if (rs.air) rs.airT += dt;
    if (rs.popT >= 0) { rs.popT += dt; if (rs.popT > 0.6) rs.popT = -1; }
    if (rs.flipT >= 0) { rs.flipT += dt; if (rs.flipT > 0.7) rs.flipT = -1; }
    if (rs.landT >= 0) { rs.landT += dt; if (rs.landT > 0.3) rs.landT = -1; }
    const ease = (k) => Math.min(1, dt * k);
    rs.w = Math.min(1, rs.w + dt / 0.22);
    const pushing = b.pushT >= 0;
    rs.phi = b.pushT;
    rs.pushFace += ((pushing ? 1 : 0) - rs.pushFace) * ease(9);
    rs.brakeA += ((b.brake ? 1 : 0) - rs.brakeA) * ease(12);
    rs.lean += (b.lean - rs.lean) * ease(10);
    const spd = b.s;

    // Crouch (hips down): low and springy, deeper in carves and at speed, a dip on each push, loaded for the pop.
    let c = 0.09 + 0.05 * Math.abs(rs.lean) * clamp(spd / 6, 0, 1) + 0.05 * clamp(spd / 14, 0, 1) + 0.045 * rs.brakeA;
    if (pushing) c += 0.05 * Math.sin(Math.PI * clamp(b.pushT, 0, 1));
    if (rs.popT >= 0 && rs.popT < 0.14) c += 0.11 * (1 - smoothstep(0, 0.14, rs.popT)) - 0.05 * smoothstep(0, 0.1, rs.popT);
    if (rs.air && !b.grind) c += 0.1 * smoothstep(0.1, 0.3, rs.airT);
    if (b.grind) c += 0.08 + 0.05 * Math.abs(b.grind.bal);
    if (b.tk && b.tk.ph === 1) c += 0.09; // the stick is pulled back: knees load for the pop
    if (rs.landT >= 0) c += 0.17 * Math.sin(Math.PI * clamp(rs.landT / 0.3, 0, 1));
    rs.crouch += (c - rs.crouch) * ease(20);

    // Facing: feet and hips across the deck, shoulders turned a little toward travel; to the aim when shooting.
    const h = b.h;
    rs.PH = h + lerp(-Math.PI / 2 + 0.2, -0.5, rs.pushFace);
    let Ut;
    if (o.fp) Ut = o.yaw;
    else if (b.aimT > 0) Ut = rs.PH + clamp(wrap(o.yaw - rs.PH), -1.9, 1.9);
    else Ut = h + lerp(-Math.PI / 2 + 0.6, -0.35, rs.pushFace);
    if (rs.U === null) rs.U = Ut;
    rs.U = wrap(rs.U + wrap(Ut - rs.U) * ease(o.fp ? 40 : 14));

    // Body: lowered onto the deck, banked into the turn.
    const w = rs.w;
    const lag = rs.popT >= 0 && rs.popT < 0.4 ? 0.2 * Math.sin(Math.PI * clamp(rs.popT / 0.4, 0, 1)) : 0; // the board trails the feet at the pop
    const sole = DECK_Y * BOARD_SCALE + 0.0013 * BOARD_SCALE;
    model.position.set(o.pos.x, o.pos.y + (sole - rs.crouch) * w, o.pos.z);
    _q.setFromAxisAngle(UP, rs.U);
    _v.set(Math.sin(h), 0, Math.cos(h));
    _q2.setFromAxisAngle(_v, -rs.lean * 0.13 * w * clamp(spd / 5, 0.3, 1) + (b.grind ? b.grind.bal * 0.3 : 0)); // on a rail the whole body tips with your balance
    model.quaternion.copy(_q2.multiply(_q));

    // Board: follows the ground, rolls onto its edge in carves, pops nose-up on the ollie.
    const gr = b.grind;
    rs.grP = (rs.grP || 0) + ((gr ? gr.pitch || 0 : 0) - (rs.grP || 0)) * ease(10); rs.grB = (rs.grB || 0) + ((gr ? gr.bal : 0) - (rs.grB || 0)) * ease(16);
    const t = gr ? { pitch: -rs.grP * 0.3, roll: rs.grB * 0.3 } : o.tilt || { pitch: 0, roll: 0 };
    let pop = 0;
    if (rs.popT >= 0) pop = rs.popT < 0.07 ? 0.62 * Math.sin(Math.PI / 2 * rs.popT / 0.07) : 0.62 * (1 - smoothstep(0.1, 0.34, rs.popT));
    const airPitch = rs.air ? -clamp((o.vy || 0) * 0.025, -0.22, 0.22) : 0;
    const rollScale = clamp(spd / 4, 0.3, 1);
    rs.Qg.setFromEuler(_e.set(t.pitch, h, t.roll, 'YXZ'));
    rs.Qb.setFromEuler(_e.set(t.pitch - pop + airPitch, h, t.roll - rs.lean * 0.3 * rollScale, 'YXZ'));
    rs.Pg.set(o.pos.x, o.pos.y, o.pos.z);
    rs.Pb.set(o.pos.x, o.pos.y - lag, o.pos.z);
    if (pop > 0 && rs.popT < 0.14) { // the tail stays on the road while the nose comes up
      _v.set(0, 0, -0.4 * BOARD_SCALE);
      _v2.copy(_v).applyQuaternion(rs.Qg).sub(_v.applyQuaternion(rs.Qb)).multiplyScalar(1 - smoothstep(0.08, 0.14, rs.popT));
      rs.Pb.add(_v2);
    }
    model.updateMatrixWorld(true);
    _q.copy(model.quaternion).invert();
    boardObj.position.copy(rs.Pb).sub(model.position).applyQuaternion(_q);
    boardObj.quaternion.copy(_q.multiply(rs.Qb));
    { const tr = b.trick, gr = b.grind, M = boardObj.userData.mesh; let fz = 0, fy = 0;
      if (tr) { const e = smoothstep(0.05, 0.95, tr.t / tr.dur); fz = tr.flip * Math.PI * 2 * e; fy = tr.shove * Math.PI * e; }
      else if (rs.flipT >= 0) fz = rs.flipDir * Math.PI * 2 * smoothstep(0.08, 0.62, rs.flipT);
      rs.slideA = (rs.slideA || 0) + ((gr && gr.slide ? gr.slide : 0) - (rs.slideA || 0)) * ease(14);
      M.rotation.set(0, fy + rs.slideA * Math.PI / 2, fz);
      const thr = boardObj.userData.thruster; if (thr) { thr.visible = b.rocket > 0; if (thr.visible) { const f = boardObj.userData.flame; f.material.uniforms.uT.value += dt; f.scale.set(1, 1, 0.85 + 0.3 * Math.random()); } } }
    model.updateMatrixWorld(true);
  }

  // Foot target for one side: ankle position and the world frame the flat foot rotates into.
  foot(side, rig, out) {
    const rs = this, S = BOARD_SCALE, front = side === 'Left';
    let x, z, up, g, yaw;
    if (front) { x = 0; z = STANCE.front; up = 0; g = 0; yaw = STANCE.frontYaw; }
    else {
      const k = rs.phi >= 0 && rs.brakeA < 0.99 ? pushPath(clamp(rs.phi, 0, 1)) : REST_BACK;
      [x, z, up, g, yaw] = k;
      if (rs.b.boost && rs.phi >= 0) { z = z < 0 ? z * 1.35 : z * 1.15; up *= 1.2; } // sprint: a longer, harder kick along the road
      if (rs.brakeA > 0.01) { const a = rs.brakeA; x = lerp(x, DRAG[0], a); z = lerp(z, DRAG[1], a); up = lerp(up, DRAG[2], a); g = lerp(g, DRAG[3], a); yaw = lerp(yaw, DRAG[4], a); }
    }
    if (rs.b.trick && (rs.b.trick.flip || rs.b.trick.shove)) up += 0.2 * Math.sin(Math.PI * clamp(rs.b.trick.t / rs.b.trick.dur, 0, 1)); // feet clear the deck while it spins under them
    // Deck point and road point, blended by g.
    const pd = _v.set(x, deckTop(z), z).multiplyScalar(S).applyQuaternion(rs.Qb).add(rs.Pb);
    const nb = _n1.set(0, 1, 0).applyQuaternion(rs.Qb);
    pd.addScaledVector(nb, up);
    const pg = _p2.set(x, 0, z).multiplyScalar(S).applyQuaternion(rs.Qg).add(rs.Pg);
    const ng = _n2.set(0, 1, 0).applyQuaternion(rs.Qg);
    pg.addScaledVector(ng, up);
    out.pos.copy(pd).lerp(pg, g);
    out.n.copy(nb).lerp(ng, g).normalize();
    out.pos.addScaledVector(out.n, rs.ankleH ?? 0.08);
    // Frame: board (or road) orientation, then the foot's own yaw about the deck normal.
    _q.copy(rs.Qb).slerp(rs.Qg, g);
    out.yaw = yaw;
    out.q.copy(_q).multiply(_q3.setFromAxisAngle(UP, yaw));
    // Ankle sits behind the middle of the foot.
    _v2.set(Math.sin(rs.h + yaw), 0, Math.cos(rs.h + yaw));
    out.pos.addScaledVector(_v2, -0.045 * rig.h);
    out.toe.copy(_v2);
    return out;
  }

  post(model) {
    const rs = this, rig = model.userData.rig;
    if (!rig || !rig.ok || rs.w < 0.02 || !rs.b) return;
    const B = rig.b, hips = B.get('Hips'), sp0 = B.get('Spine'), UL = B.get('LeftUpLeg'), UR = B.get('RightUpLeg');
    if (!hips || !sp0 || !UL || !UR || !B.get('LeftFoot') || !B.get('RightFoot')) return;
    model.updateMatrixWorld(true);
    const w = rs.w;
    if (rs.ankleH === null) {
      const ry = model.getWorldPosition(_v).y;
      const a = Math.min(B.get('LeftFoot').getWorldPosition(_v2).y, B.get('RightFoot').getWorldPosition(_v2).y) - ry;
      rs.ankleH = clamp(a, 0.05, 0.14);
    }
    // Legs and hips turn across the deck while the chest keeps the facing set in pre().
    const cur = wrap(rs.U + rig.legYaw), delta = wrap(rs.PH - cur) * w;
    const act = cur + delta;
    if (Math.abs(delta) > 1e-4) {
      const p0 = sp0.getWorldPosition(new THREE.Vector3());
      rotateWorld(hips, UP, delta);
      rotateWorld(sp0, UP, -delta);
      const p1 = sp0.getWorldPosition(new THREE.Vector3());
      const hw = hips.getWorldPosition(new THREE.Vector3()).add(p0).sub(p1);
      hips.parent.worldToLocal(hw);
      hips.position.copy(hw);
      hips.updateMatrixWorld(true);
    }
    // Look where you are going.
    if (!rig.firstPerson) {
      const look = clamp(wrap(rs.h - rs.U), -1.3, 1.3) * w;
      rotateWorld(B.get('Neck'), UP, look * 0.4);
      rotateWorld(B.get('Head'), UP, look * 0.4);
    }
    model.updateMatrixWorld(true);
    // Feet onto the deck (the back foot onto the road while pushing or dragging).
    const tg = _tg;
    for (const side of ['Left', 'Right']) {
      const ft = B.get(side + 'Foot'), up = B.get(side + 'UpLeg'), lo = B.get(side + 'Leg');
      this.foot(side, rig, tg);
      const qNow = ft.getWorldQuaternion(new THREE.Quaternion());
      const qrel = new THREE.Quaternion().setFromAxisAngle(UP, -act).multiply(qNow); // the planted idle foot, yaw removed
      const target = tg.pos.clone();
      const pNow = ft.getWorldPosition(new THREE.Vector3());
      if (w < 1) target.lerpVectors(pNow, target, w);
      const hipP = up.getWorldPosition(new THREE.Vector3());
      const pole = hipP.clone().add(target).multiplyScalar(0.5).addScaledVector(tg.toe, 0.6);
      twoBoneIK(up, lo, ft, target, pole);
      const qWant = tg.q.clone().multiply(qrel);
      if (w < 1) qWant.copy(qNow.clone().slerp(qWant, w));
      setWorldQuat(ft, qWant);
    }
    model.updateMatrixWorld(true);
  }
}
const _e = new THREE.Euler(), _n1 = new THREE.Vector3(), _n2 = new THREE.Vector3(), _p2 = new THREE.Vector3();
const _tg = { pos: new THREE.Vector3(), n: new THREE.Vector3(), q: new THREE.Quaternion(), toe: new THREE.Vector3(), yaw: 0 };


// ---------------------------------------------------------------- tricks: the trick stick (Nutty 2026-11-28, "like EA Skate")
// The right stick on a controller, the arrow keys on a keyboard. Pull it back, then flick it up: an ollie. Flick up and to a side: a
// kickflip or heelflip. Roll it round the edge from the back to the front (a scoop): shove-its; stop the roll early for a 360 flip
// or laser flip, carry it past the top for a 360 shove-it. Push forward then flick back: nollies.
export const TRICKS = {
  ollie: ['Ollie', 0, 0, 5], nollie: ['Nollie', 0, 0, 6],
  kickflip: ['Kickflip', 1, 0, 9], heelflip: ['Heelflip', -1, 0, 9],
  shove: ['Pop Shove-it', 0, 1, 9], fsshove: ['Frontside Shove-it', 0, -1, 9],
  treflip: ['360 Flip', 1, 2, 16], laser: ['Laser Flip', -1, -2, 16],
  bigshove: ['360 Shove-it', 0, 2, 12], fsbigshove: ['Frontside 360 Shove-it', 0, -2, 12],
  nkick: ['Nollie Kickflip', 1, 0, 11], nheel: ['Nollie Heelflip', -1, 0, 11],
};
export function trickStick(b, sx, sy, dt) {
  const T = b.tk || (b.tk = { ph: 0, t: 0, sw: 0, la: 0, lm: 0, nol: false, idle: 0, still: 0, reach: false, side: 0 });
  const m = Math.hypot(sx, sy);
  if (T.ph === 2) { if (m < 0.3) T.ph = 0; return null; }
  if (T.ph === 0) {
    if (m > 0.6 && Math.abs(sy) > 0.5 && Math.abs(sx) < 0.62) { T.ph = 1; T.t = 0; T.sw = 0; T.la = Math.atan2(sx, sy); T.lm = m; T.nol = sy > 0; T.idle = 0; T.still = 0; T.reach = false; T.side = 0; }
    return null;
  }
  T.t += dt;
  if (T.t > 1.4) { T.ph = 2; return null; }
  const a = Math.atan2(sx, sy);
  if (m < 0.25) { T.idle += dt; T.lm = m; if (!T.reach) { if (T.idle > 0.3) T.ph = 0; return null; } }
  else {
    T.idle = 0;
    const da = wrap(a - T.la);
    if (m > 0.4 && T.lm > 0.4) T.sw += da;
    T.still = Math.abs(da) < 0.03 ? T.still + dt : 0;
    T.la = a; T.lm = m;
    if (m > 0.6) { T.side = sx < -0.4 ? -1 : sx > 0.4 ? 1 : 0; if (T.nol ? sy < -0.45 : sy > 0.45) T.reach = true; }
  }
  if (!T.reach || !(T.still > 0.07 || m < 0.5)) return null;
  T.ph = 2;
  const A = Math.abs(T.sw), L = T.sw > 0, side = T.side;
  if (T.nol) return side < 0 ? 'nkick' : side > 0 ? 'nheel' : 'nollie';
  if (A < 1.6) return side < 0 ? 'kickflip' : side > 0 ? 'heelflip' : 'ollie';
  if (A < 2.6 && side) return L ? 'treflip' : 'laser';
  if (A > 3.7) return L ? 'bigshove' : 'fsbigshove';
  return L ? 'shove' : 'fsshove';
}
export function startTrick(b, id) {
  const t = TRICKS[id] || TRICKS.ollie;
  b.trick = { id, name: t[0], flip: t[1], shove: t[2], pts: t[3], t: 0, dur: t[1] || t[2] ? 0.44 + 0.04 * Math.abs(t[2]) : 0.28 };
  b.ollieN++; b.kick = t[1];
}

// ---------------------------------------------------------------- grinding
// Anything with an edge or a top can be ground: the rails, ledges and benches set out for it (world.rails), the top edges of every
// box you can stand on (walls, steps, crates, tombs, roofs), and straight across the top of anything round (rocks, stumps, barrels, chests).
export const GRIND = { reach: 1.15, up: 0.5, down: 1.3, fill: 1 / 36, boostT: 3.5, boostMul: 1.45, cd: 0.35 };
const segDist = (x, z, ax, az, bx, bz) => { const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1; const u = clamp(((x - ax) * dx + (z - az) * dz) / L2, 0, 1); return [Math.hypot(x - ax - dx * u, z - az - dz * u), u]; };
export function findGrind(world, x, y, z, h) {
  const hx = Math.sin(h), hz = Math.cos(h);
  let best = null, bd = GRIND.reach;
  const tryS = (ax, az, bx, bz, top, kind) => {
    if (top > y + GRIND.up || top < y - GRIND.down) return;
    const L = Math.hypot(bx - ax, bz - az); if (L < 1.1) return;
    const [d, u] = segDist(x, z, ax, az, bx, bz); if (d >= bd) return;
    const al = ((bx - ax) * hx + (bz - az) * hz) / L;
    if (Math.abs(al) < 0.2 || (al > 0 ? u > 0.97 : u < 0.03)) return; // square on to it, or already at its far end
    bd = d; best = { ax, az, bx, bz, y: top, len: L, u, dir: al > 0 ? 1 : -1, slide: Math.abs(al) < 0.72 ? (al * (hx * (bz - az) - hz * (bx - ax)) > 0 ? 1 : -1) : 0, kind };
  };
  for (const r of world.rails || []) tryS(r.ax, r.az, r.bx, r.bz, r.y, 'rail');
  if (world.platforms) for (const pf of world.platsAt(x, z)) {
    if (pf.shotOnly || pf.ramp || pf.pitch || pf.air) continue;
    if (pf.box) {
      const c = Math.cos(pf.yaw || 0), s = Math.sin(pf.yaw || 0), W = pf.hw - 0.06, D = pf.hd - 0.06;
      if (W <= 0 || D <= 0) continue;
      const P = (lx, lz) => [pf.x + lx * c - lz * s, pf.z + lx * s + lz * c];
      const q = [P(-W, -D), P(W, -D), P(W, D), P(-W, D)];
      for (let i = 0; i < 4; i++) { const a = q[i], bb = q[(i + 1) % 4]; tryS(a[0], a[1], bb[0], bb[1], pf.top, 'edge'); }
    } else if (pf.r && pf.r <= 5) tryS(pf.x - hx * (pf.r - 0.1), pf.z - hz * (pf.r - 0.1), pf.x + hx * (pf.r - 0.1), pf.z + hz * (pf.r - 0.1), pf.top, 'top');
  }
  const list = world.grid && world.grid.get(Math.floor(x / 8) * 1000 + Math.floor(z / 8));
  if (list) for (const c of list) {
    if (c.top === Infinity || c.top < -1e8 || c.r < 0.55) continue;
    const d = Math.hypot(x - c.x, z - c.z); if (d > c.r + GRIND.reach) continue;
    let top = c.top; try { const t = world.propTop(c, Math.min(d, c.r * 0.5), c.x, c.z); if (t > -Infinity && t < top) top = t; } catch (e) {}
    // straight across it, along the way you are travelling, through the point of it nearest your line
    const k = (c.x - x) * hx + (c.z - z) * hz, px = x + hx * k, pz = z + hz * k, off = Math.hypot(px - c.x, pz - c.z); if (off > c.r * 0.8) continue;
    const half = Math.sqrt(Math.max(0, c.r * c.r - off * off));
    tryS(px - hx * half, pz - hz * half, px + hx * half, pz + hz * half, top, 'top');
  }
  return best;
}

// Rails, ledges and benches set out over the map for skating (the same on every screen: they come from the world seed).
export function placeSkateItems(world) {
  const r = mulberry32((world.seed ^ 0x51a7e5) >>> 0), items = [];
  world.rails = world.rails || [];
  const flat = (x, z, yaw, L) => {
    const c = Math.sin(yaw), s = Math.cos(yaw), h0 = world.heightAt(x, z);
    for (const k of [-0.5, -0.25, 0.25, 0.5]) if (Math.abs(world.heightAt(x + c * L * k, z + s * L * k) - h0) > 0.22) return false;
    for (const k of [-0.5, 0, 0.5]) { const px = x + c * L * k, pz = z + s * L * k; if (world.blocked(px, pz, 1.3) || (world.noPlace && world.noPlace(px, pz, 1.6))) return false; }
    return Math.hypot(x, z) < 116 && Math.hypot(x - world.arena.x, z - world.arena.z) > world.arena.r + 5 && items.every((q) => Math.hypot(q.x - x, q.z - z) > 15) && (world.boards || []).every((q) => Math.hypot(q.x - x, q.z - z) > 3);
  };
  const add = (x, z) => { const yaw = r() * Math.PI, kind = ['rail', 'ledge', 'bench', 'rail', 'ledge'][items.length % 5], L = kind === 'rail' ? 6 + r() * 3 : kind === 'ledge' ? 4.5 + r() * 2.5 : 2.4; if (!flat(x, z, yaw, L)) return false; items.push({ x, z, yaw, kind, L, y: world.heightAt(x, z) }); return true; };
  for (let tries = 0, got = 0; got < 3 && tries < 90; tries++) { const a = r() * Math.PI * 2, d = 9 + r() * 12; if (add(world.spawn.x + Math.cos(a) * d, world.spawn.z + Math.sin(a) * d)) got++; }
  for (let tries = 0, got = 0; got < 11 && tries < 500; tries++) { const a = r() * Math.PI * 2, d = 18 + r() * 96; if (add(Math.cos(a) * d, Math.sin(a) * d)) got++; }
  if (!items.length) return items;
  const acc = { steel: [], stone: [], wood: [] }, m = new THREE.Matrix4(), q = new THREE.Quaternion(), UPV = new THREE.Vector3(0, 1, 0);
  const put = (geo, k, it, lx, ly, lz) => { q.setFromAxisAngle(UPV, it.yaw); const p = new THREE.Vector3(lx, ly, lz).applyQuaternion(q); m.compose(new THREE.Vector3(it.x + p.x, it.y + p.y, it.z + p.z), q, new THREE.Vector3(1, 1, 1)); let g = geo.applyMatrix4(m); g = g.index ? g.toNonIndexed() : g; acc[k].push(g); };
  const uvBox = (W, H, D, k = 0.6) => { const g = new THREE.BoxGeometry(W, H, D), uv = g.attributes.uv, dims = [[D, H], [D, H], [W, D], [W, D], [W, H], [W, H]]; for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) { const j = f * 4 + i; uv.setXY(j, uv.getX(j) * dims[f][0] * k, uv.getY(j) * dims[f][1] * k); } return g; };
  for (const it of items) {
    const c = Math.sin(it.yaw), s = Math.cos(it.yaw), L = it.L;
    if (it.kind === 'rail') {
      const H = 0.5;
      put(new THREE.CylinderGeometry(0.045, 0.045, L, 12).rotateX(Math.PI / 2), 'steel', it, 0, H, 0);
      for (const k of [-0.45, 0, 0.45]) { put(new THREE.CylinderGeometry(0.035, 0.035, H, 10), 'steel', it, 0, H / 2, L * k); put(new THREE.CylinderGeometry(0.11, 0.11, 0.02, 12), 'steel', it, 0, 0.01, L * k); }
      world.rails.push({ ax: it.x - c * L / 2, az: it.z - s * L / 2, bx: it.x + c * L / 2, bz: it.z + s * L / 2, y: it.y + H + 0.045 });
    } else if (it.kind === 'ledge') {
      const H = 0.46, W = 0.7;
      put(uvBox(W, H + 0.3, L), 'stone', it, 0, H / 2 - 0.15, 0);
      put(new THREE.BoxGeometry(0.03, 0.03, L), 'steel', it, W / 2 - 0.012, H - 0.012, 0); put(new THREE.BoxGeometry(0.03, 0.03, L), 'steel', it, -W / 2 + 0.012, H - 0.012, 0); // steel coping on both edges
      world.platforms.push({ box: true, x: it.x, z: it.z, hw: W / 2, hd: L / 2, yaw: -it.yaw, top: it.y + H });
      for (let d = -L / 2 + 0.4; d <= L / 2 - 0.4 + 1e-6; d += 0.8) world.addCollider(it.x + c * d, it.z + s * d, W / 2 + 0.05, it.y + H);
    } else {
      const H = 0.47, W = 0.5;
      for (const k of [-0.17, 0, 0.17]) put(uvBox(0.14, 0.05, L, 1.4), 'wood', it, k, H - 0.025, 0);
      for (const k of [-0.4, 0.4]) { put(new THREE.BoxGeometry(W, 0.04, 0.05), 'steel', it, 0, H - 0.07, L * k); put(new THREE.BoxGeometry(0.05, H - 0.07, 0.05), 'steel', it, W / 2 - 0.05, (H - 0.07) / 2, L * k); put(new THREE.BoxGeometry(0.05, H - 0.07, 0.05), 'steel', it, -W / 2 + 0.05, (H - 0.07) / 2, L * k); }
      world.platforms.push({ box: true, x: it.x, z: it.z, hw: W / 2, hd: L / 2, yaw: -it.yaw, top: it.y + H });
      world.addCollider(it.x, it.z, W / 2 + 0.1, it.y + H); world.addCollider(it.x + c * 0.8, it.z + s * 0.8, W / 2 + 0.1, it.y + H); world.addCollider(it.x - c * 0.8, it.z - s * 0.8, W / 2 + 0.1, it.y + H);
    }
  }
  const mats = { steel: new THREE.MeshStandardMaterial({ color: 0xa3a9b0, metalness: 0.65, roughness: 0.38 }), stone: stoneMat('castle_wall_slates', [1.05, 1.02, 0.98], 1), wood: stoneMat('old_planks_02', [0.78, 0.62, 0.48], 1) };
  const group = new THREE.Group();
  for (const k of ['steel', 'stone', 'wood']) { if (!acc[k].length) continue; const mesh = new THREE.Mesh(mergeGeometries(acc[k]), mats[k]); mesh.castShadow = true; mesh.receiveShadow = true; group.add(mesh); }
  world.group.add(group);
  world.skateItems = items;
  return items;
}
