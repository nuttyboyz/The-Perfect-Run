// Gore (Nutty 2026-11-30: "Chivalry 2 level": heads and limbs come off, no organs; then "mimic Left 4 Dead 2", blended with what was there,
// since most mobs are not zombies). The cut follows the blow: a blade takes the limb or head it struck, on the side it came in from; a strong
// headshot or a blunt blow to the head bursts the head (chunks and blood, a neck stump) instead of a clean cut; a shotgun up close or a heavy
// rifle blows off the limb it hit; light weapons (knife, pistol, SMG) just kill. The limb is cut out of the skinned body into a plain mesh
// that is thrown, tumbles and lands; the body keeps a stump (raw flesh, the bone end) that falls with it; blood spurts from the stump in
// pulses, lands as splats, and pools under the body. Everything goes when the body goes. Settings > Gore turns it off.
// Shared skeleton: works on any humanoid on the Mixamo bone names, so every mob, and any body built on that rig, cuts the same way.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const HEAD_SIDE = globalThis.__headSide ?? -5.5; /* (critic review 38: the head parts over 2-3 frames at 5.5 m/s sideways, not by a 0.36 m jump on the frame it is cut) */ /* (critic review 36: -1.1 left the head on the neck to the eye until hit+3; it must be plainly off by hit+2) */ const V = () => new THREE.Vector3();
const _fsM = new THREE.Matrix4(), _bd = new Float64Array(16), _po = new Float64Array(16); const _v = V(), _w = V(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = V(), _up = new THREE.Vector3(0, 1, 0), _t1 = V(), _t2 = V(), _c = new THREE.Color();
/* cut codes: 1 head off, 2/3 right/left arm, 4/5 right/left leg, 6 head burst (gib: the head is gone in chunks, a neck stump; older clients ignore 6) */
/* (round 54: a cut-off piece is a plain mesh; sharing the living body's skinned material made three switch that material's program between skinned and plain on every draw, and look it up again each time: twice a frame for every body cut, about 9 MB of garbage in a 5 s fight. Each body material gets one plain copy, made once, with the same shader changes) */
const _unsk = new WeakMap();
function unskinned(m) { if (!m) return m; let c = _unsk.get(m); if (!c) { const ud = m.userData; m.userData = {}; try { c = m.clone(); } finally { m.userData = ud; } c.userData = Object.assign({}, ud); delete c.userData._dk; c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = m.customProgramCacheKey; _unsk.set(m, c); } return c; }

export const GORE_BONES = [null, 'Neck', 'RightArm', 'LeftArm', 'RightUpLeg', 'LeftUpLeg', 'Head'];
/* Everything cut loose falls at 18 m/s2 (critic review 8: heads and limbs hung at the top of their arcs and drifted down). These bodies stand 2.8 m tall,
   about one and a half times life size, and at 9.8 a head took 52 frames to reach the ground from its shoulders; at 18, leaving a little downward, it lands inside 30. */
const GORE_G = 18;
const MAX_DROPS = 700, MAX_SPLATS = 260, MAX_POOLS = 24, MAX_PIECES = 10, MAX_CHUNKS = 64;
const hash = (s) => { let h = 2166136261; s = String(s); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return ((h >>> 0) % 10000) / 10000; };

/* Which cut a killing blow makes, from the kill alone (pure: no scene, so it can be checked in node). K = the kill info game.js builds:
   melee, thrust, gun, w (weight), zone, hv (heavy melee), bl (blunt), lt (light), saw (chainsaw), pel (pellets), dist (m), proj.
   lat = which way a blade travelled across the body (its own x: + toward its left side), ax = where a shot landed across it (+ its left),
   r and rs = the kill's dice (0..1, from its id). Returns [code, blast] (blast: blown off by a gun, not cut). */
export function pickCut(K, lat, ax, r, rs) {
  if (!K) return [0, 0];
  const w = K.w || 1, z = K.zone, hs = rs < 0.5;
  /* a blade enters on the side it came from: travelling toward the body's left (+x) it came in on its right, and takes the right limb */
  const bs = lat > 0.25 ? true : lat < -0.25 ? false : hs, gs = ax < -0.04 ? true : ax > 0.04 ? false : hs; /* (true = right side) */
  const arm = (s) => (s ? 2 : 3), leg = (s) => (s ? 4 : 5);
  if (K.melee) {
    if (K.bl) return [z === 'head' && (w >= 1 || K.hv) ? 6 : 0, 0]; /* blunt: never a clean cut; a bat, sledge or warhammer to the head crushes it */
    if (K.thrust || K.lt || w <= 0.75) return [0, 0]; /* stabs, knives, claws and fists just kill */
    if (K.saw) { /* the chainsaw tears through whatever it is in */
      if (z === 'head') return [1, 0]; if (z === 'arm') return [arm(bs), 0]; if (z === 'leg') return [leg(bs), 0];
      return [r < 0.35 ? 1 : r < 0.8 ? arm(bs) : leg(bs), 0];
    }
    const heavy = w >= 1.5 || !!K.hv; /* (a heavy blade: two-handed, or a one-handed axe that hits as hard) */
    if (z === 'head' && K.axe && K.oh) return [6, 0]; /* (an axe brought down on the head splits it, critic review 12) */
    if (z === 'head') return [1, 0];
    if (z === 'arm') return [arm(bs), 0];
    if (z === 'leg') return [heavy || r < 0.5 ? leg(bs) : 0, 0];
    if (r < (heavy ? 0.3 : 0.25)) return [1, 0]; /* (about one blade kill in four takes the head, critic review 6) */
    if (r < (heavy ? 0.6 : 0.4)) return [arm(bs), 0];
    if (heavy && r < 0.72) return [leg(bs), 0];
    return [0, 0];
  }
  if (K.gun) {
    const d = K.dist == null ? 99 : K.dist, sg = !!K.pel && !K.proj, near = sg ? d <= 6 : w >= 1.6 && d <= 15; /* (a shotgun up close, a heavy rifle within fifteen metres) */
    if (z === 'head') return [(sg && d <= 9) || w >= 1.6 ? 6 : 0, 0]; /* a strong round pops the head; a pistol or SMG just drops it */
    if (!near) return [0, 0];
    if (z === 'arm') return [arm(gs), 1];
    if (z === 'leg') return [leg(gs), 1];
    if (sg && d <= 3.5 && r < 0.35) return [arm(gs), 1]; /* point-blank buckshot in the chest can take the arm on that side */
    return [0, 0];
  }
  return [0, 0];
}

/* How the body goes down (pure, for mobrig.js die()): K = the kill, X/Y/Z = the blow's way in the body's own frame (x its side, y up, z < 0 from the front),
   cut = the gore code it took (0 none), big = a giant that is not thrown about. Returns the death kind mobrig.js plays:
   'drop' (a leg gone: down at once over the stump), 'slump' (head gone: collapses straight down), 'launch', 'knock' (a heavy melee blow from
   the side: knocked sideways off its feet), 'crush', 'head', 'leg', 'spin', 'fold', or '' (the ordinary directional recorded fall). */
export function deathKind(K, X, Y, Z, cut, big) {
  K = K || {}; const w = K.w || 1, ax = Math.abs(X || 0);
  if (cut === 4 || cut === 5) return 'drop';
  if (cut === 1 || cut === 6) return 'slump';
  const sg = K.gun && K.pel && !K.proj, far = sg && (K.dist == null ? 0 : K.dist) > 6; /* (buckshot at range does not throw a body) */
  if (!big && ((w >= 1.9 && !far) || (!K.gun && w >= 1.5 && (Y || 0) > -0.5) || (K.melee && K.bl && K.hv && (Y || 0) > -0.5 && ax <= 0.55))) return 'launch';
  if ((Y || 0) < -0.5 && ax < Math.abs(Y)) return 'crush'; /* (driven down only by a blow that is more down than across: a diagonal cut spins it instead) */
  if (K.zone === 'head' && K.gun) return 'head';
  if (K.zone === 'leg') return 'leg';
  if (!big && K.melee && !K.lt && ax > 0.55 && (K.bl || K.hv)) return 'knock';
  if (ax > 0.55 || K.zone === 'arm') return 'spin';
  if (K.melee && (Z ?? -1) < -0.8 && ax < 0.3 && K.thrust) return 'fold';
  return '';
}

// Which cut a killing blow makes (0 = none) and whether a gun blew it off. Same answer on every machine for the same kill: the dice come from the mob's id.
export function goreCode(K, view, id) { return goreCut(K, view, id)[0]; }
export function goreCut(K, view, id) {
  if (!K || !view || !view.rig || !view.rig.b) return [0, 0];
  const b = view.base || {}, L = view.rig.look || {};
  if (b.boss || b.bomb || L.fly || L.float || L.slam || view.rig.wings || (view.vh || 2) >= 3.4) return [0, 0]; /* (no flyers, giants or bosses) */
  if (!view.rig.b.get('Neck') || !view.rig.b.get('RightArm')) return [0, 0];
  const h = view.hd, yw = view.yaw || 0, lat = K.melee && h ? h[0] * Math.cos(yw) - h[2] * Math.sin(yw) : 0;
  const R = pickCut(K, lat, K.ax || 0, hash(id), hash(id + 's'));
  if (R[0] === 6 && !view.rig.b.get('Head')) R[0] = 1;
  if (K.melee && h && h[1] < -0.75 && R[0] >= 2 && R[0] <= 5) R[0] = 0; /* (critic review 10: a blow brought straight down takes no arm or leg off; only the head, where it is aimed at the head) */
  return R;
}

function ragged(n, jag, seed) { /* a disc with a torn edge, lying flat (y up) */
  const g = new THREE.CircleGeometry(1, n), p = g.attributes.position;
  for (let i = 1; i < p.count; i++) { const a = Math.atan2(p.getY(i), p.getX(i)), k = 1 - jag * (0.5 + 0.5 * Math.sin(a * 3 + seed)) * (0.4 + 0.6 * Math.abs(Math.sin(a * 7.3 + seed * 2))); p.setXY(i, p.getX(i) * k, p.getY(i) * k); }
  return g.rotateX(-Math.PI / 2);
}
function tornCap(n, jag, seed) { /* a ragged disc that bulges out at the middle and droops at its torn rim: raw meat, not a flat red plate */
  const g = ragged(n, jag, seed), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z); p.setY(i, 0.22 * (1 - r * r) - 0.08 * Math.abs(Math.sin(Math.atan2(z, x) * 5 + seed))); }
  g.computeVertexNormals(); return g;
}
function lump() { /* a torn gobbet: a squashed, dented icosahedron (one shape for every chunk; each is turned and stretched differently) */
  const g = mergeVertices(new THREE.IcosahedronGeometry(1, 1)), p = g.attributes.position; /* (detail 1, shared vertices: rounded and smooth shaded; detail 0 read as red cubes on the laptop film) */
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.6 + 0.35 * Math.abs(Math.sin(x * 5.1 + y * 3.7 + z * 2.3)) + 0.25 * Math.abs(Math.sin(x * 11.3 - z * 7.9 + y * 4.1)); p.setXYZ(i, x * k * (1.25 + 0.3 * Math.sin(y * 4.3 + z * 2.1)), y * k * 0.8, z * k * 0.85); /* (two scales of dents: torn, not beaded) */ /* (critic review 8: a ragged strip thicker than it is flat; squashed to 0.62 of its height it lay on the ground as a dark oval) */ }
  /* meat, not one flat colour: each vertex is lean, darker in the dents, or a streak of fat (the instance colour multiplies this) */
  const col = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), fat = Math.sin(x * 9.1 + y * 6.3 - z * 4.7) > 0.72, dk = 0.62 + 0.38 * Math.abs(Math.sin(x * 5.1 + y * 3.7 + z * 2.3)); col[i * 3] = fat ? 1.45 : dk; col[i * 3 + 1] = fat ? 1.3 : dk * 0.85; col[i * 3 + 2] = fat ? 1.1 : dk * 0.85; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals(); return g;
}


// Which triangles of a body mesh belong to a limb: worked out once per body type and bone, then reused (the cut itself only poses those vertices).
const CUTS = new WeakMap();

const RAW = new WeakMap();
function raw(A) { /* (round 51: an attribute's own numbers, stride = its item size; an interleaved or normalised one is copied out once) */
  if (!A) return null; if (!A.isInterleavedBufferAttribute && !A.normalized) return A.array; let r = RAW.get(A); if (r) return r;
  r = new Float32Array(A.count * A.itemSize); for (let i = 0; i < A.count; i++) for (let k = 0; k < A.itemSize; k++) r[i * A.itemSize + k] = A.getComponent(i, k); RAW.set(A, r); return r;
}
function bakePart(G, sm, pt, at) { /* (round 48: one piece of a cut limb, skinned where it is now; a function of its own so the prewarm can run it once on each body and the first cut of a fight runs warmed code) */
  /* (round 51: the loop reads the attributes' own typed arrays and plain numbers only, no method calls and no objects. Through getX and getComponent, and with the cut point as a vector, the bake optimised on the load-time bodies was thrown out on the first cut of a fight and ran unoptimised: 5.2 MB of boxed numbers and 4 ms on the kill frame, against 0.11 MB and 0.5 ms warm) */
  /* (round 51: the normals are skinned with the same sums as the positions, not rebuilt from the triangles afterwards: computeVertexNormals cost 1-3 ms and 0.55 MB on every cut) */
  const pa = raw(G.attributes.position), ua = raw(G.attributes.uv), na = raw(G.attributes.normal), sia = raw(G.attributes.skinIndex), swa = raw(G.attributes.skinWeight);
  const vs = pt.verts, n = vs.length, pos = new Float32Array(n * 3), uv = ua ? new Float32Array(n * 2) : null, nor = na ? new Float32Array(n * 3) : null;
  const BM = sm.skeleton.boneMatrices, Bd = _bd, Po = _po; _bd.set(sm.bindMatrix.elements); _po.set(_fsM.multiplyMatrices(sm.matrixWorld, sm.bindMatrixInverse).elements);
  const ax = at.x, ay = at.y, az = at.z;
  for (let j = 0; j < n; j++) {
    const i = vs[j], i3 = i * 3, i4 = i * 4, j3 = j * 3;
    const x0 = pa[i3], y0 = pa[i3 + 1], z0 = pa[i3 + 2];
    const bx = Bd[0] * x0 + Bd[4] * y0 + Bd[8] * z0 + Bd[12], by = Bd[1] * x0 + Bd[5] * y0 + Bd[9] * z0 + Bd[13], bz = Bd[2] * x0 + Bd[6] * y0 + Bd[10] * z0 + Bd[14];
    let u0 = 0, v0 = 0, w0 = 0; if (nor) { const a = na[i3], b = na[i3 + 1], c = na[i3 + 2]; u0 = Bd[0] * a + Bd[4] * b + Bd[8] * c; v0 = Bd[1] * a + Bd[5] * b + Bd[9] * c; w0 = Bd[2] * a + Bd[6] * b + Bd[10] * c; }
    let sx = 0, sy = 0, sz = 0, qx = 0, qy = 0, qz = 0;
    for (let k = 0; k < 4; k++) { const w = swa[i4 + k]; if (w === 0) continue; const o = sia[i4 + k] * 16;
      sx += w * (BM[o] * bx + BM[o + 4] * by + BM[o + 8] * bz + BM[o + 12]); sy += w * (BM[o + 1] * bx + BM[o + 5] * by + BM[o + 9] * bz + BM[o + 13]); sz += w * (BM[o + 2] * bx + BM[o + 6] * by + BM[o + 10] * bz + BM[o + 14]);
      qx += w * (BM[o] * u0 + BM[o + 4] * v0 + BM[o + 8] * w0); qy += w * (BM[o + 1] * u0 + BM[o + 5] * v0 + BM[o + 9] * w0); qz += w * (BM[o + 2] * u0 + BM[o + 6] * v0 + BM[o + 10] * w0); }
    pos[j3] = Po[0] * sx + Po[4] * sy + Po[8] * sz + Po[12] - ax; pos[j3 + 1] = Po[1] * sx + Po[5] * sy + Po[9] * sz + Po[13] - ay; pos[j3 + 2] = Po[2] * sx + Po[6] * sy + Po[10] * sz + Po[14] - az;
    if (uv) { uv[j * 2] = ua[i * 2]; uv[j * 2 + 1] = ua[i * 2 + 1]; }
    if (nor) { const ox = Po[0] * qx + Po[4] * qy + Po[8] * qz, oy = Po[1] * qx + Po[5] * qy + Po[9] * qz, oz = Po[2] * qx + Po[6] * qy + Po[10] * qz, ol = Math.sqrt(ox * ox + oy * oy + oz * oz) || 1; nor[j3] = ox / ol; nor[j3 + 1] = oy / ol; nor[j3 + 2] = oz / ol; }
  }
  const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); if (uv) bg.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); bg.setIndex(new THREE.BufferAttribute(pt.tris, 1)); if (nor) bg.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); else bg.computeVertexNormals();
  return bg;
}

function cutList(G, skel, set, key) {
  let M = CUTS.get(G); if (!M) CUTS.set(G, (M = new Map())); let L = M.get(key); if (L) return L;
  const idx = new Set(); skel.bones.forEach((b, i) => { if (set.has(b)) idx.add(i); }); L = [];
  if (idx.size) { const P = G.attributes.position, SI = G.attributes.skinIndex, SW = G.attributes.skinWeight, ix = G.index, N = ix ? ix.count : P.count;
    const inW = new Float32Array(P.count); for (let i = 0; i < P.count; i++) { let w = 0; for (let k = 0; k < 4; k++) if (idx.has(SI.getComponent(i, k))) w += SW.getComponent(i, k); inW[i] = w; }
    for (const gr of (G.groups.length ? G.groups : [{ start: 0, count: N, materialIndex: 0 }])) { const map = new Map(), verts = [], tris = [];
      for (let t = gr.start; t < Math.min(N, gr.start + gr.count); t += 3) { const a = ix ? ix.getX(t) : t, b = ix ? ix.getX(t + 1) : t + 1, c = ix ? ix.getX(t + 2) : t + 2; if (inW[a] + inW[b] + inW[c] < 1.5) continue;
        for (const i of [a, b, c]) { let j = map.get(i); if (j === undefined) { j = verts.length; map.set(i, j); verts.push(i); } tris.push(j); } }
      if (tris.length) L.push({ mi: gr.materialIndex || 0, verts: Int32Array.from(verts), tris: (verts.length > 65535 ? Uint32Array : Uint16Array).from(tris) }); } }
  M.set(key, L); return L;
}

export class Gore {
  constructor(game) {
    this.g = game; this.scene = game.scene; this.pieces = []; this.pools = []; this.spurts = []; this.pend = new Map(); this.done = new Set(); this.cuts = [];
    this.blood = new THREE.MeshStandardMaterial({ color: 0x7a0a0a, emissive: 0x3a0303, roughness: 0.35, metalness: 0 }) /* (critic review 25: against the sky the shaded drops read as black specks; a little glow of their own keeps them red) */;
    this.wet = new THREE.MeshStandardMaterial({ color: 0x2c0305, roughness: 0.42, envMapIntensity: 0.35, /* (darker and less glossy: in full sun it read as bright red paint) */ metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, transparent: true, depthWrite: false });
    this.flesh = new THREE.MeshStandardMaterial({ color: 0x5a1210, roughness: 0.82, side: THREE.DoubleSide }); /* (matte and darker: wet-glossy red read as plastic, critic round 3) */
    this.core = new THREE.MeshStandardMaterial({ color: 0x2a0204, roughness: 0.6, side: THREE.DoubleSide });
    this.stumpM = new THREE.MeshStandardMaterial({ color: 0x220405, roughness: 0.78, side: THREE.DoubleSide }); /* (critic review 39: the stump left on the body is a dark, low cap; the bright torn flesh stood above the neck as a flat red tuft) */
    this.bone = new THREE.MeshStandardMaterial({ color: 0x6b3a2c, roughness: 0.85 }); /* (blood-stained bone: the ivory ring read as a pale lump in the pile, critic review 12) */
    this.capG = tornCap(22, 0.45, 1.3).rotateX(Math.PI / 2); this.coreG = ragged(14, 0.4, 4.1).rotateX(Math.PI / 2); this.boneG = new THREE.TorusGeometry(0.15, 0.045, 6, 16); /* (critic round 4: a pale ring of bone in the red cap, not a stub; it lies in the cap's plane) */ /* (a torn, bulging cap round a short stub of bone: the flat disc on a long white bone read as a candle in a hat, critic round 3) */ /* (caps face +z) */
    // droplets in flight (stretched along their speed) and the splats they leave: one draw call each
    this.drops = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), this.blood, MAX_DROPS); this.drops.count = 0; this.drops.visible = false; this.drops.frustumCulled = false; this.scene.add(this.drops);
    this.D = []; for (let i = 0; i < MAX_DROPS; i++) this.D.push({ on: false, p: V(), v: V(), r: 0 });
    this.splats = new THREE.InstancedMesh(ragged(12, 0.45, 2.2), this.wet, MAX_SPLATS); this.splats.count = 0; this.splats.visible = false; this.splats.frustumCulled = false; this.splats.renderOrder = 1; this.scene.add(this.splats);
    this.S = []; this.sN = 0;
    this.poolG = ragged(40, 0.32, 0.7);
    // chunks: a burst head or a limb blown off by a gun throws gobbets of flesh and bone; one draw call, fixed pool, coloured per slot up front
    this.chunkM = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.8, metalness: 0, envMapIntensity: 0.12 }); /* (critic review 10: glossy beans at 0.38 and 0.5) */ /* (critic round 4: dark meat with a wet highlight) */ this.chunks = new THREE.InstancedMesh(lump(), this.chunkM, MAX_CHUNKS); /* (matte: the shared flesh material made them glossy jelly beans) */ this.chunks.count = 0; this.chunks.visible = false; this.chunks.frustumCulled = false; this.scene.add(this.chunks);
    this.C = []; for (let i = 0; i < MAX_CHUNKS; i++) { this.C.push({ on: false, p: V(), v: V(), ax: V(1, 0, 0), q: new THREE.Quaternion(), sc: V(), r: 0, t: 0, rest: false }); this.chunks.setColorAt(i, _c.setHex(i % 5 === 0 ? 0x4e0f0c : i % 3 === 0 ? 0x3a0806 : 0x6e2219)); }
    this.chunks.instanceColor.needsUpdate = true; this.cN = 0;
  }
  on() { return this.g.settings.gore !== false; }
  /* Done ahead, in idle time, the first time each kind of body appears: its limb triangle lists, and the shaders the first cut will need,
     so the first cut in a fight costs no more than any other (locked-fps pass 2026-11-30).
     Post-kill hitch fix (2026-11-30): the shaders used to be compiled in an empty scene with no lights, fog or environment, so the programs built
     were not the ones the game draws with and the real compile still came on the first gore frame. And a thrown limb wears the body's own
     material on a plain (unskinned) mesh, a shader variant nothing had built. Both are now compiled against the real scene. */
  prewarm(rig) {
    /* (keyed by the body's own meshes, not its kind: one kind has many looks (a grunt is a dozen different people), each with its own materials
       and geometry, and only the first look of each kind used to be warmed: the first head cut of any other look compiled 1-5 programs, 300 ms
       the first time, headshot check 2026-11-30) */
    const key = rig.kind && rig.kind + ':' + (rig.full || rig.bodies || []).map((gq) => gq.uuid || (gq.geometry && gq.geometry.uuid)).join(','); if (!key || (this.warm || (this.warm = new Set())).has(key)) return; this.warm.add(key);
    const idle = window.requestIdleCallback ? (f) => window.requestIdleCallback(f, { timeout: 250 }) : (f) => setTimeout(f, 200); /* (round 47: with a deadline: in a busy fight the page is never idle, and the first cut of a fresh body did this work itself, 12 ms of cutting plus 13 ms of upload) */
    let done = 0; const run = () => { if (done) return; done = 1; try {
      const R = this.g.renderer, sc = new THREE.Scene(), gg = this.capG;
      if (!this.shadersWarm) { this.shadersWarm = true; for (const m of [this.blood, this.wet, this.flesh, this.core, this.bone, this.stumpM]) sc.add(new THREE.Mesh(gg, m)); const pm = new THREE.Mesh(gg, this.wet.clone()); pm.receiveShadow = true; sc.add(pm); sc.add(this.drops.clone()); sc.add(this.splats.clone()); sc.add(this.chunks.clone()); }
      const seen = new Set(); rig.root.traverse((sm) => { if (!sm.isSkinnedMesh) return; for (const m of (Array.isArray(sm.material) ? sm.material : [sm.material])) if (m && !seen.has(m)) { seen.add(m); sc.add(new THREE.Mesh(gg, unskinned(m))); } }); /* (the body's materials on an unskinned mesh: what a thrown limb is drawn with) */
      for (const o of sc.children) o.visible = true;
      if (sc.children.length && R && R.compile) { /* into the same target the real frame draws into (the composer's buffer), or the programs differ in their colour output and are built again on the first cut */
        const prev = R.getRenderTarget(), C = this.g.composer; R.setRenderTarget(C ? C.readBuffer : null);
        try { R.compile(sc, this.g.camera, this.scene); } finally { R.setRenderTarget(prev); } }
      for (let c = 1; c < GORE_BONES.length; c++) { if (c === 6) continue; const bone = rig.b && rig.b.get(GORE_BONES[c]); if (!bone) continue; const set = new Set(); bone.traverse((b) => { if (b.isBone) set.add(b); });
        rig.root.traverse((sm) => { if (!sm.isSkinnedMesh) return; const bi = rig.bodies ? rig.bodies.indexOf(sm) : -1, G = bi >= 0 && rig.full && rig.full[bi] ? rig.full[bi] : sm.geometry; const parts = cutList(G, sm.skeleton, set, GORE_BONES[c]); if (parts.length && !this.bakeWarm) { this.bakeWarm = 1; sm.updateMatrixWorld(true); sm.skeleton.update(); bakePart(G, sm, parts[0], _t1.set(0, 0, 0)).dispose(); } if (parts.length && c === 1 && !this.warmRef) this.warmRef = { G, sm, pt: parts[0] }; }); } /* (round 51: and one head piece kept for keepWarm() below) */ /* (round 48: one dry bake, so the first cut of a fight does not run the skinning loop and the normals cold: 5-7 ms against 2-3 ms) */
    } catch (e) { /* (a body that cannot be warmed is simply cut cold) */ } };
    idle(run); (this.pwQ || (this.pwQ = [])).push(run); /* (round 52: and from the frame loop, on the next frame with no cut, whichever comes first: an idle callback may wait in a busy or background page, and the first cut of a new look then worked out its limbs cold on the kill frame, 2.8 MB and 4 ms) */
  }

  // A kill this machine dealt: decide the cut, show it, tell the others.
  killed(v, id) {
    if (!this.on() || !v || !v.rig || v._gk) return; v._gk = 1; /* (once per body: it is called when the blow lands on a kill, and again when the death comes back from the sim) */
    const [c, f] = goreCut(v.hdK, v, id);
    { const K = v.hdK || {}, b = v.rig.b, bn = b && (K.zone === 'head' ? b.get('Neck') || b.get('Head') : b.get('Spine2') || b.get('Spine1')); if (K.melee && bn) { const hh = v.hd || [0, 0, 1], H = v.vh || 1.8; bn.getWorldPosition(_t1); this.gib(_t1, hh[0], hh[2], 4 + ((Math.random() * 3) | 0), H * 1.25, 1.2, true); } } /* (critic review 17: every melee kill throws 4-6 torn gobbets from the wound, the way the blow went; they land by the body and go with it) */
    if (!c) return;
    const h = v.hd || [0, 0, 1]; this.apply(v, c, h, f);
    this.g.emitFx(['gr', id, c, Math.round(h[0] * 100), Math.round(h[1] * 100), Math.round(h[2] * 100), f ? 1 : 0]); /* (the last field is new: older clients ignore it) */
  }
  // Another player's kill: the body may not be falling here yet; it is cut as soon as it is.
  remote(id, c, h, f) {
    if (!this.on()) return;
    id = String(id); const v = this.g.views.dying.find((x) => String(x.id) === id);
    if (v) this.apply(v, c, h, f); else { this.pend.set(id, { c, h, f, t: this.g.now }); if (this.pend.size > 40) this.pend.delete(this.pend.keys().next().value); }
  }
  started(v, id) { id = String(id); const P = this.pend.get(id); if (P) { this.pend.delete(id); if (this.g.now - P.t < 3) this.apply(v, P.c, P.h, P.f); } }

  /* (round 49: one cut a frame. A sweep that kills three at once cut all three in its own frame, 7 ms each the first time plus the upload of every piece:
     the first kill of a fresh page ran 35-46 ms. The others wait their turn, a frame each, in the pose they fell in) */
  apply(v, code, h, f) { if (this._cutF === (this._fr | 0)) { (this.later || (this.later = [])).push([v, code, h, f]); return; } this._cutF = this._fr | 0; this.apply0(v, code, h, f); }
  apply0(v, code, h, f) { try { if (code === 6) this.burst(v, h); else this.cutBody(v, code, h, f); } catch (e) { console.warn('gore', e); } } /* (gore can never take the game down) */
  cutBody(v, code, h, blast) { /* (round 54: a cut piece wears its own unskinned copy of the body's material) */
    if (v._gore || this.pieces.length >= MAX_PIECES || !GORE_BONES[code]) return;
    const rig = v.rig, bone = rig.b.get(GORE_BONES[code]); if (!bone || !bone.parent) return; v._gore = code; rig.gore = code; this.killCut(v); /* (rig.gore: mobrig.js die() drops a body with a leg gone, and slumps one with no head) */
    rig.root.updateMatrixWorld(true); this._kwT = performance.now();
    const at = bone.getWorldPosition(V()), kid = bone.children.find((c) => c.isBone), out = kid ? kid.getWorldPosition(V()).sub(at).normalize() : V().set(0, 1, 0);
    const H = v.vh || 2;
    // 1) the limb: every triangle mostly skinned to this bone or below it, baked where it is now into a plain mesh
    const set = new Set(); bone.traverse((b) => { if (b.isBone) set.add(b); });
    const piece = new THREE.Group(); piece.position.copy(at);
    rig.root.traverse((sm) => {
      if (!sm.isSkinnedMesh || !sm.visible) return;
      const bi = rig.bodies ? rig.bodies.indexOf(sm) : -1, G = bi >= 0 && rig.full && rig.full[bi] ? rig.full[bi] : sm.geometry; /* (the full-detail mesh, whatever the distance) */
      const parts = cutList(G, sm.skeleton, set, GORE_BONES[code]); if (!parts.length) return;
      const P = G.attributes.position, UV = G.attributes.uv, mats = Array.isArray(sm.material) ? sm.material : [sm.material];
      sm.updateMatrixWorld(true); sm.skeleton.update(); const g0 = sm.geometry; sm.geometry = G; /* (applyBoneTransform reads the skin weights of sm.geometry: a body far away wears a lighter LOD mesh, whose vertices do not match the full mesh cut here) */
      try { for (const pt of parts) { const bg = bakePart(G, sm, pt, at);
        const m = new THREE.Mesh(bg, unskinned(mats[pt.mi || 0])); m.castShadow = false; /* (no shadow: a shadow pass would need yet another unskinned depth shader built mid-fight) */ piece.add(m); } } finally { sm.geometry = g0; }
    });
    bone.scale.setScalar(0.001); rig.root.updateMatrixWorld(true); /* (gone from the body; its children go with it) */
    const R = H * (code === 1 ? 0.034 : code >= 4 ? 0.04 : 0.027);
    // 2) the stump on the body, riding the parent bone so it falls with it; and a cap on the cut end of the piece
    const stump = this.stumpOn(bone, out, R, v); this.pullIn(bone, rig);
    const pc = this.cap(R); pc.quaternion.setFromUnitVectors(_t1.set(0, 0, 1), _t2.copy(out).negate()); piece.add(pc);
    // 3) the flight: thrown the way the blow went, up and spinning; a gun blast throws it harder and flatter
    let hx = h[0] || 0, hz = h[2] || 0; { const K = v.hdK; if (K && K.awx !== undefined) { const hl0 = Math.hypot(hx, hz); if (code === 1 || hl0 < 0.3 || (hx * K.awx + hz * K.awz) / (hl0 || 1) < 0.3) { hx = K.awx; hz = K.awz; } } } /* (critic review 20: a head taken by a blow from above flew back at neck height toward whoever struck it; it now always goes away from them) */ const hl = Math.hypot(hx, hz) || 1, sp = (code === 1 ? 4.0 : 0.7) * (blast ? 3.5 : 1); /* (critic review 23: faster than the body is carried, so it stays past the neck) */ /* (critic review 19: a head or limb landed 2-3 m behind the body, on the horizon; it now lands within about a metre of it) */ /* (a head goes off along the blow, critic round 5) */ /* (tested 2026-11-30: a head lands 1.5-2.5 m away, an arm or leg a body length; harder throws sent them out of the fight) */
    const lx = code === 1 ? -hz / hl * HEAD_SIDE : 0, lz = code === 1 ? hx / hl * HEAD_SIDE : 0; /* (critic review 21: the head leaves the blade at once, off to one side as well as away) */ const vel = V().set(hx / hl * sp + lx + out.x * (code === 1 ? 0.2 : 0.8), (code === 1 ? (globalThis.__headVy ?? -3.5) : code >= 4 ? -1 : -2) /* (critic review 37: -3.5, from -9: at -9 it fell with the body and never showed apart from it by hit+2) */ /* (critic review 18: a head leaving at 0.5 m/s down hung in the air about 8 frames while the body dropped away under it; it now leaves downward with the body) */ /* (limbs leave downward: thrown up, an arm took a dozen frames to look as if it were falling) */ * (blast && code !== 1 ? 0.8 : 1), hz / hl * sp + lz + out.z * (code === 1 ? 0.2 : 0.8)); /* (a head: 1.5 m/s up, so about 0.12 m of lift) */ /* (a head rises no more than about 0.2 m now, critic round 4) */
    { const cp = this.g.camera.position, cx = cp.x - at.x, cz = cp.z - at.z, cl = Math.hypot(cx, cz) || 1, tw = (vel.x * cx + vel.z * cz) / cl; if (tw > 0) { vel.x -= tw * cx / cl; vel.z -= tw * cz / cl; } } /* (nothing is thrown toward the eye) */
    const spin = V().set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar((code === 1 ? 9 : 7) * (blast ? 1.5 : 1));
    if (code === 1) { const L = Math.hypot(lx, lz) || 1; piece.position.x += lx / L * (globalThis.__headKick ?? 0.06); piece.position.z += lz / L * (globalThis.__headKick ?? 0.06); } /* (critic review 22: the head is knocked clear of the blade on the frame it is cut) */
    this.scene.add(piece);
    this.pieces.push({ m: piece, vel, spin, t: 0, rest: false, R, view: v, H, at0: at.clone(), code });
    // 4) blood: a fountain from the stump in pulses, a spray off the piece, and a pool under the body; a blast also throws gobbets
    this.spurts.push({ view: v, node: stump, out: code === 1 ? _up.clone() : out.clone(), t: 0, dur: code === 1 ? 0.25 : 0.5, R, acc: 0 }); /* (a half-second spurt; a short falling gush from a neck, critic review 39) */
    for (let i = 0; i < (blast ? 28 : 14); i++) this.drop(at, _t1.copy(out).multiplyScalar(2 + Math.random() * 2).add(_t2.set((Math.random() - 0.5) * 2, Math.random() * 1.8, (Math.random() - 0.5) * 2)), H, i < 7 ? 1 : 0);
    if (code !== 1) this.mist(at, hx / hl, hz / hl, H); /* (critic review 32: no puff of mist at the neck of a cut-off head; it hung above the cap) */ { const gx = at.x + hx / hl * H * 0.3, gz = at.z + hz / hl * H * 0.3; for (let i = 0; i < 4; i++) { const u = 0.3 + i * 0.5, sx = gx + hx / hl * u * 0.4 + (Math.random() - 0.5) * 0.3, sz = gz + hz / hl * u * 0.4 + (Math.random() - 0.5) * 0.3; this.splat(sx, this.ground(sx, sz), sz, H * (0.03 + 0.03 * Math.random())); } } /* (mist and splats on the ground at once, critic round 5) */
    if (blast) this.gib(at, hx / hl, hz / hl, 6, H, 3);
    this.pool(v, at, H * (code >= 4 ? 0.2 : 0.15), stump);
    if (code === 1) this.g.audio && this.g.audio.play && this.g.audio.play('hit_melee', 0.6 * this.g.distVol(at.x, at.z));
  }
  /* The head bursts (a strong round, buckshot, or a bat, sledge or warhammer to the head): no head is thrown, it goes in a spray of gobbets and
     blood the way the blow went, and the neck is left as a stump that pumps as the body slumps. */
  burst(v, h) {
    if (v._gore) return;
    const rig = v.rig, bone = rig.b.get('Head'); if (!bone || !bone.parent) return; v._gore = 6; rig.gore = 6; this.killCut(v);
    rig.root.updateMatrixWorld(true);
    const H = v.vh || 2, at = bone.getWorldPosition(V()), kid = bone.children.find((c) => c.isBone), mid = at.clone().addScaledVector(_up, -H * 0.03); /* (critic review 32: the burst comes from the neck, below the cap, not from the middle of the head) */
    const out = bone.parent.getWorldPosition(_t2); out.subVectors(at, out).normalize(); const o = out.clone();
    bone.scale.setScalar(0.001); rig.root.updateMatrixWorld(true);
    const R = H * 0.03, stump = this.stumpOn(bone, o, R, v); this.pullIn(bone, rig);
    const hx = h[0] || 0, hz = h[2] || 0, hl = Math.hypot(hx, hz) || 1, dx = hx / hl, dz = hz / hl;
    /* The burst (critic round 5: about 25 flat dark ovals hung in the air): a puff of red mist, 8 long thin streaks thrown the way the blow went,
       4 solid chunks, a fine spray, and a splat on the ground past the body at once. */
    this.gib(mid.clone().addScaledVector(_up, -H * 0.06), dx, dz, 4, H, 3.0);
    for (let i = 0; i < 8; i++) this.drop(mid, _t1.set(dx * (3.5 + Math.random() * 3) + (Math.random() - 0.5) * 1.6, 0.4 + Math.random() * 1.8, dz * (3.5 + Math.random() * 3) + (Math.random() - 0.5) * 1.6), H, 1);
    for (let i = 0; i < 16; i++) this.drop(mid, _t1.set(dx * (1 + Math.random() * 2.5) + (Math.random() - 0.5) * 2.4, 0.3 + Math.random() * 2, dz * (1 + Math.random() * 2.5) + (Math.random() - 0.5) * 2.4), H * 0.6);
    this.mist(mid.clone().addScaledVector(_up, -H * 0.12), dx, dz, H); /* (a burst head: its mist starts at the chest, below the cap) */
    for (let i = 0; i < 6; i++) { const u = 0.25 + i * 0.16 + Math.random() * 0.1, gx = at.x + dx * H * u + (Math.random() - 0.5) * 0.35, gz = at.z + dz * H * u + (Math.random() - 0.5) * 0.35; this.splat(gx, this.ground(gx, gz), gz, H * (0.03 + 0.035 * Math.random())); } /* (a trail of small splats past the body, down at once) */
    this.spurts.push({ view: v, node: stump, out: _up.clone(), t: 0, dur: 0.05, R, acc: 0 }); /* (a short falling gush; critic review 42: done by hit+3, nothing left at the old head height) */
    this.pool(v, at, H * 0.17, stump);
    this.g.audio && this.g.audio.play && this.g.audio.play('hit_melee', 0.7 * this.g.distVol(at.x, at.z));
  }
  /* the skin that hung on the cut bone collapses to a point: drawn in near the joint, under the cap, rather than out where the bone ended, where it
     stood up as a pale cone (the "candle" of critic round 3). Put back when gore is switched off. */
  pullIn(bone, rig) { bone.userData.gp0 = bone.position.clone(); bone.position.multiplyScalar(0.2); rig.root.updateMatrixWorld(true); }
  stumpOn(bone, out, R, view) { /* a raw cap on the parent bone where the cut bone was, facing out along it; rides the body down */
    const par = bone.parent, ps = par.getWorldScale(_t2).x || 1, stump = this.cap(R / ps, true);
    this.cuts.push({ bone, stump, view }); this.drops.visible = this.splats.visible = true;
    par.add(stump); stump.position.copy(bone.position); par.getWorldQuaternion(_q).invert(); stump.quaternion.setFromUnitVectors(_w.set(0, 0, 1), _s.copy(out).applyQuaternion(_q).normalize());
    return stump;
  }
  gib(p, dx, dz, n, H, sp, down = true) { /* (every gobbet now leaves downward, critic review 19: a burst head threw them into the sky for half a second) */ /* n gobbets from p, thrown mostly the way the blow went */
    this.chunks.visible = true;
    for (let k = 0; k < n; k++) { const C = this.C[this.cN++ % MAX_CHUNKS]; C.on = true; C.gc = 0; C.rest = false; C.t = 0; C.p.copy(p); C.n = this.cN - 1;
      const hs = down ? Math.min(sp, 1.3) : sp; /* (and lands within about a metre of the body) */ C.v.set(dx * hs * (0.4 + Math.random()) + (Math.random() - 0.5) * hs * 0.9, down ? -7.5 - Math.random() * 2 /* (critic review 41: nothing hangs at the old head height past hit+3: a gobbet leaves at 7.5-9.5 m/s down, gone below the neck in two frames) */ : 1 + Math.random() * sp * 0.8 /* (a melee kill's gobbets drop with the body, critic review 19: they hung in the air at eye height) */, dz * hs * (0.4 + Math.random()) + (Math.random() - 0.5) * hs * 0.9);
      C.ax.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(); C.q.setFromAxisAngle(C.ax, Math.random() * 6.28);
      C.r = H * (0.013 + 0.012 * Math.random()); { const sh = k % 10; if (sh < 3) C.sc.set(C.r * (0.9 + Math.random() * 0.5), C.r * (0.7 + Math.random() * 0.35), C.r * (0.8 + Math.random() * 0.5)); else if (sh < 7) { C.sc.set(C.r * (1.5 + Math.random() * 0.6), C.r * (0.22 + Math.random() * 0.1), C.r * (1.2 + Math.random() * 0.5)); C.p.x += dx * 0.4 + (Math.random() - 0.5) * 0.6; C.p.z += dz * 0.4 + (Math.random() - 0.5) * 0.6; C.p.y = this.ground(C.p.x, C.p.z) + 0.01; C.v.set(0, 0, 0); C.q.identity(); C.w = 0; C.rest = true; } /* (critic review 22: a flat smear lies on the ground; in the air it read as a floating red card) */ else C.sc.set(C.r * (0.28 + Math.random() * 0.1), C.r * (0.28 + Math.random() * 0.1), C.r * (2.0 + Math.random() * 0.8)); } /* (critic review 21: three in ten are lumps, four flat smears, three strings and splinters; all were the same seed shape) */ /* (solid lumps, critic round 5: flattened ones read as flat dark ovals in the air) */ /* (flattened and uneven: torn meat, not round beads) */ C.w = 8 + Math.random() * 10; }
  }
  cap(r, dark) {
    const g = new THREE.Group(); g.scale.setScalar(r);
    const a = new THREE.Mesh(this.capG, dark ? this.stumpM : this.flesh); a.scale.setScalar(1.15); if (dark) a.scale.z = 0.45; g.add(a);
    const b = new THREE.Mesh(this.coreG, this.core); b.scale.setScalar(0.7); b.position.z = 0.02; g.add(b);
    if (!dark) { const c = new THREE.Mesh(this.boneG, this.bone); c.position.z = 0.06; g.add(c); } else { b.scale.setScalar(0.5); a.position.z = -0.25; b.position.z = -0.2; } /* (critic review 40: no white ring and nothing standing proud on the body's stump; it sits down inside the neck) */
    return g;
  }
  /* a puff of red mist where a head burst or a limb came off: soft, gone in a third of a second, drifting the way the blow went */
  mist(p, dx, dz, H) { const fx = this.g.fx; if (!fx || !fx.gout) return; const s = (H || 2) * 0.5;
    for (let i = 0; i < 3; i++) { const near = this.g.camera.position.distanceTo(p) < 4, sys = near ? fx.gout : fx.smoke; /* (the ordinary smoke pool fades out inside 4 m of the eye) */
      sys.emit({ p: [p.x + (Math.random() - 0.5) * 0.15 * s, p.y + (Math.random() - 0.5) * 0.15 * s, p.z + (Math.random() - 0.5) * 0.15 * s], v: [dx * (0.6 + Math.random() * 1.6) + (Math.random() - 0.5) * 0.8, -0.4 - Math.random() * 0.4, dz * (0.6 + Math.random() * 1.6) + (Math.random() - 0.5) * 0.8], life: 0.035 + Math.random() * 0.015, t0: 0.02, /* (critic review 42: the gore mist is gone by hit+3) */ s0: 0.1 * s, s1: 0.3 * s, c0: [0.3, 0.012, 0.02, 0.85], c1: [0.2, 0.01, 0.015, 0], rotV: (Math.random() - 0.5) * 2 }); } } /* (critic review 9: a short dark spurt. Six puffs growing to a metre across and bright red for half a second stood over the stump as a glowing red disc) */
  drop(p, v, H, long) { if (v.y > -6) v.y = -6 - Math.random() * 2; /* (critic review 43: -6 m/s at least, so no speck hangs at the old head height past hit+2) */ /* (critic review 27: drops from a head or neck wound are thrown down, so none hangs above eye level past hit+6) */ /* (critic review 24: nothing climbs above the head) */ const D = this.D; let d = null; for (let i = 0; i < MAX_DROPS; i++) if (!D[i].on) { d = D[i]; break; } if (!d) return; d.on = true; d.gc = 0; d.p.copy(p); d.v.copy(v); d.r = (H || 2) * (0.0012 + 0.0024 * Math.random() * Math.random()) + 0.0025; d.k = long ? 1.8 : 1; if (long) d.r *= 0.8; } /* (long: a streak, three times as stretched along its flight) */ /* (finer: big ones read as red lentils, critic round 4) */
  splat(x, y, z, r) { const i = this.sN++ % MAX_SPLATS, S = this.S[i] || (this.S[i] = {}); S.x = x; S.y = y; S.z = z; S.r = r; S.a = Math.random() * 6.28; S.t = this.g.now; this.splats.count = Math.min(MAX_SPLATS, this.sN); }
  pool(v, at, R, node) {
    if (this.pools.length >= MAX_POOLS) { const o = this.pools.shift(); this.scene.remove(o.m); o.m.material.dispose(); }
    const m = new THREE.Mesh(this.poolG, this.wet.clone()); m.renderOrder = 1; m.receiveShadow = true; m.rotation.y = Math.random() * 6.28; m.scale.setScalar(0.001); this.scene.add(m);
    this.pools.push({ m, view: v, R, t: 0, x: at.x, z: at.z, node, gx: NaN, gz: NaN, gy: 0 });
  }
  ground(x, z) { const w = this.g.world; return w && w.heightAt ? w.heightAt(x, z) : 0; }
  // Ground under something in flight, looked up again only once it has moved 0.3 m sideways or come within 0.6 m of the last height. (fps, round 48: a fresh lookup per drop per frame was the largest source of garbage in a fight.) Landing is always tested against an exact height.
  groundNear(o, x, z, y) { if (globalThis.__gnOld) { if (o.gc && Math.abs(x - o.gx) + Math.abs(z - o.gz) < 0.3 && y > o.gy + 0.6) return o.gy; o.gc = 1; o.gx = x; o.gz = z; return (o.gy = this.ground(x, z)); }
    if (o.gc === 2 && Math.abs(x - o.gx) + Math.abs(z - o.gz) < 0.3) { const g = o.gy + o.gsx * (x - o.gx) + o.gsz * (z - o.gz); if (y > g + 0.15) return g; }
    const h = this.ground(x, z); if (o.gc !== 2 || Math.abs(x - o.gx) + Math.abs(z - o.gz) >= 0.3) { o.gsx = (this.ground(x + 0.1, z) - h) * 10; o.gsz = (this.ground(x, z + 0.1) - h) * 10; o.gc = 2; } o.gx = x; o.gz = z; return (o.gy = h); } /* (fps, round 56: in flight, the ground's height and slope where it was last looked up stand in for it within 0.3 m (under a millimetre off); within 0.15 m of the ground it is looked up exactly every frame. Before, the last 0.6 m of every drop's fall was an exact lookup per frame: 5.8 MB of garbage in 5 s of fight) */

  killCut(v) { const S = this.g.sim, m = S && S.mobs && S.mobs.get(v.id); if (m && m.hp > 0 && S.killMob) { m.hp = 0; S.killMob(m, m.lastHit || ''); } } /* (round 52: a body is only cut on a blow the hit judged lethal; when the sim still had it alive, it stood back up headless. Cut means dead, in the sim too) */
  keepWarm() { /* (round 51: the engine throws away the optimised bake once it has gone unused for a while: the load-time dry bake was gone by the first kill of a fight, which then ran the bake unoptimised, boxing every number: 3.7-5.2 MB and 4-7 ms on the kill frame against 0.12 MB and 0.7 ms warm. So a frame with no cut runs one dry bake of a head piece when 2 s of clock time have passed since the last bake, real or dry. By the clock, not game time: a page left waiting runs few frames but the engine still ages the code) */
    const W = this.warmRef; if (!W || this._cutF === (this._fr | 0)) return; const t = performance.now(); const cold = !globalThis.__kwOld && (this._kwT == null || t - this._kwT > 2500); if (!(this._kwB > 0) && this._kwT != null && t - this._kwT < 2000) return; if (cold) { this._kwB = 20; this._kwOk = 0; } this._kwT = t;
    try { bakePart(W.G, W.sm, W.pt, _t1.set(0, 0, 0)).dispose(); } catch (e) { this.warmRef = null; }
    if (this._kwB > 0) { this._kwOk = performance.now() - t < 0.5 ? (this._kwOk | 0) + 1 : 0; this._kwB = this._kwOk >= 3 ? 0 : this._kwB - 1; } /* (round 57: after a gap of more than 2.5 s with no bake (the page paused, or no frames ran) one dry bake was not enough: it ran slow, unoptimised, and the first kill 1.5 s later still baked cold, 3.5 MB and 3.6 ms in the cut alone, a 22-32 ms frame. Now the dry bake runs again on each following frame with no cut, up to 20 frames, until three in a row take under 0.5 ms) */
  }

  update(dt) {
    if (this.later && this.later.length && this._cutF !== (this._fr | 0)) { const L = this.later.shift(); if (L[0] && L[0].rig && !L[0]._gore && (this.g.views.dying.includes(L[0]) || L[0].preDie != null)) { this._cutF = this._fr | 0; this.apply0(...L); } }
    if (this.pwQ && this.pwQ.length && this._cutF !== (this._fr | 0)) this.pwQ.shift()();
    if (this.on()) this.keepWarm();
    this._fr = (this._fr | 0) + 1; /* (a frame's kills come in the player's step, before this one) */
    if (!this.on()) { if (this.cuts.length || this.pieces.length || this.pools.length || this.drops.visible || this.chunks.visible) this.off(); return; } /* (switched off: nothing left on screen and nothing run) */
    const dlist = this.g.views.dying, dying = { includes: (v) => dlist.includes(v) || !!(v && v.preDie != null && (v.preDieT || 0) < 0.45) }; /* (a body falling on a blow that should kill it counts, a few frames before its death comes back) */
    for (let i = this.cuts.length - 1; i >= 0; i--) if (!dying.includes(this.cuts[i].view)) this.cuts.splice(i, 1);
    const now = this.g.now;
    // pieces: ballistic, tumbling, bouncing once or twice, then lying still; gone when their body is gone
    for (let i = this.pieces.length - 1; i >= 0; i--) { const P = this.pieces[i], m = P.m; P.t += dt;
      const alive = dying.includes(P.view);
      if ((!alive && P.t > 0.5) || P.t > 1.2) { P.sink = (P.sink || 0) + dt; /* (critic review 28: a cut-off part is gone within 2 s even if its body lies on) */ m.position.y -= dt * 0.28; if (P.sink > 1.3) { this.scene.remove(m); m.traverse((o) => { if (o.geometry && o.geometry !== this.capG && o.geometry !== this.coreG && o.geometry !== this.boneG) o.geometry.dispose(); }); this.pieces.splice(i, 1); } continue; }
      if (P.rest) continue;
      { const cp = this.g.camera.position, d = m.position.distanceTo(cp); if (d < 1.1) { _t1.subVectors(m.position, cp); if (_t1.lengthSq() < 1e-6) _t1.set(0, 0, 1); _t1.normalize(); m.position.copy(cp).addScaledVector(_t1, 1.1); const vn = P.vel.dot(_t1); if (vn < 0) P.vel.addScaledVector(_t1, -1.6 * vn); } } /* (nothing thrown comes within a metre of the eye: a severed head's cap filled a tenth of the view, critic round 3) */
      P.vel.y -= GORE_G * dt; m.position.addScaledVector(P.vel, dt);
      _q.setFromAxisAngle(_w.copy(P.spin).normalize(), P.spin.length() * dt); m.quaternion.premultiply(_q);
      if (P.t < 0.05 && (P.code !== 1 || (P.trail = (P.trail || 0) + 1) <= 3) && Math.random() < 0.6) this.drop(m.position, _t1.copy(P.vel).multiplyScalar(0.3).add(_t2.set((Math.random() - 0.5), Math.random() * 0.6, (Math.random() - 0.5))), P.H);
      const gy = this.groundNear(P, m.position.x, m.position.z, m.position.y - P.R * 0.9) + P.R * 0.9; /* (round 51: the same cached lookup the drops use; exact again near the ground) */
      if (m.position.y < gy) { m.position.y = gy;
        if (P.vel.y < -1.5) { P.vel.y *= -0.25; P.vel.x *= 0.5; P.vel.z *= 0.5; P.spin.multiplyScalar(0.4); this.splat(m.position.x, gy - P.R * 0.9, m.position.z, P.H * 0.05); }
        else { P.rest = true; /* lies flat-ish where it stopped */ this.splat(m.position.x, gy - P.R * 0.9, m.position.z, P.H * 0.07); } } }
    // spurts: pulses from the stump, wherever the falling body has taken it
    for (let i = this.spurts.length - 1; i >= 0; i--) { const S = this.spurts[i]; S.t += dt; if (S.t > S.dur || !dying.includes(S.view)) { this.spurts.splice(i, 1); continue; }
      const pulse = 0.5 + 0.5 * Math.cos(S.t * 14), k = (1 - S.t / S.dur) * pulse; S.acc += dt * 25 * k; /* (critic review 26: fewer drops from the stump, so they do not join into a red slab) */
      if (S.acc >= 1) { S.node.updateMatrixWorld(true); const p = S.node.getWorldPosition(_s), d = _w.set(0, 0, 1).applyQuaternion(S.node.getWorldQuaternion(_q)).normalize();
        while (S.acc >= 1) { S.acc -= 1; this.drop(p, _t1.copy(d).multiplyScalar(1.5 + 2.2 * k + Math.random()).add(_t2.set((Math.random() - 0.5) * 0.8, Math.random() * 0.5, (Math.random() - 0.5) * 0.8)), S.view.vh || 2); } } }
    // chunks: thrown, tumbling, one bounce, then lying where they stopped for a few seconds before they shrink away
    if (this.chunks.visible) { let n = 0;
      for (let i = 0; i < MAX_CHUNKS; i++) { const C = this.C[i]; if (!C.on) continue; C.t += dt;
        if (C.t > 3) { C.on = false; continue; } /* (critic review 17: gone with the body, about 2.5 s after they land) */
        if (!C.rest) { C.v.y -= GORE_G * dt; C.p.addScaledVector(C.v, dt); { const cp = this.g.camera.position, d = C.p.distanceTo(cp); if (d < 1.0) { _t1.subVectors(C.p, cp).normalize(); C.p.copy(cp).addScaledVector(_t1, 1.0); const vn = C.v.dot(_t1); if (vn < 0) C.v.addScaledVector(_t1, -1.6 * vn); } } _q.setFromAxisAngle(C.ax, C.w * dt); C.q.premultiply(_q);
          if (C.t < 0.5 && Math.random() < 0.25) this.drop(C.p, _t1.copy(C.v).multiplyScalar(0.2), 1.2);
          const gy = this.groundNear(C, C.p.x, C.p.z, C.p.y - C.r * 0.5) + C.r * 0.5;
          if (C.p.y < gy) { C.p.y = gy; if (C.v.y < -2) { C.v.y *= -0.2; C.v.x *= 0.4; C.v.z *= 0.4; C.w *= 0.4; } else { C.rest = true; if (Math.random() < 0.5) this.splat(C.p.x, gy - C.r * 0.5, C.p.z, C.r * 2.5); } } }
        const f = C.t > 2.4 ? Math.max(0.001, (3 - C.t) / 0.6) : 1; _s.copy(C.sc).multiplyScalar(f); _m.compose(C.p, C.q, _s); this.chunks.setMatrixAt(n, _m); this.chunks.setColorAt(n, _c.setHex([0x9c9282, 0x8a1012, 0xa81a16, 0x8c6f5a, 0x6e0c0e, 0x4e0f0c][C.n % 6])); /* (critic review 19: two in every six are bone and fat, the rest torn red meat) */ n++; } /* (bright red meat and a piece of bone in four, critic review 6: they read as dark stones) */ /* (critic review 11: the bone-coloured one read as a plain white box; it is dark red now) */
      this.chunks.count = n; this.chunks.instanceMatrix.needsUpdate = true; this.chunks.instanceColor.needsUpdate = true; if (!n) this.chunks.visible = false; }
    // droplets
    let n = 0;
    for (let i = 0; i < MAX_DROPS; i++) { const d = this.D[i]; if (!d.on) continue;
      d.v.y -= GORE_G * dt; d.p.addScaledVector(d.v, dt);
      const gy = this.groundNear(d, d.p.x, d.p.z, d.p.y);
      if (d.p.y <= gy + 0.01) { d.on = false; if (Math.random() < 0.35) this.splat(d.p.x, gy, d.p.z, d.r * (3 + Math.random() * 4)); continue; }
      const sp = d.v.length(); _q.setFromUnitVectors(_up, _w.copy(d.v).divideScalar(sp || 1)); _s.set(d.r * 0.8, d.r * (1 + Math.min(0.9, sp * 0.2)) * (d.k || 1), d.r * 0.8); { const cd = d.p.distanceToSquared(this.g.camera.position); if (cd < 2.25) _s.multiplyScalar(Math.max(0, (Math.sqrt(cd) - 0.7) / 0.8)); } /* (a streak passing within 1.5 m of the eye thins out and is gone at 0.7 m: one crossed the view as a red blade a third of its height, critic review 8) */ /* (thin and long along the flight: a streak of blood, not a bead) */ _m.compose(d.p, _q, _s); this.drops.setMatrixAt(n++, _m); }
    this.drops.count = n; this.drops.instanceMatrix.needsUpdate = true;
    // splats: fade out after 6 s
    let wet = false;
    for (let i = 0; i < this.splats.count; i++) { const S = this.S[i]; if (!S) continue; const age = now - S.t, f = age > 8 ? 0 : age > 6 ? 1 - (age - 6) / 2 : Math.min(1, 0.4 + age * 3); if (age <= 8) wet = true;
      _s.set(S.r * f, 1, S.r * f * 0.8); _q.setFromAxisAngle(_up, S.a); _w.set(S.x, S.y + 0.012 + (i % 7) * 0.0006, S.z); _m.compose(_w, _q, _s); this.splats.setMatrixAt(i, _m); }
    this.splats.instanceMatrix.needsUpdate = true;
    if (this.sN && !wet) { this.sN = 0; this.splats.count = 0; } /* (all dried away: nothing left drawn) */
    // pools: spread over a second and a half under the body, then dry away with it
    for (let i = this.pools.length - 1; i >= 0; i--) { const P = this.pools[i], m = P.m; P.t += dt;
      if (P.t < 1.6 && P.node && P.node.parent) { P.node.getWorldPosition(_v); P.x = _v.x; P.z = _v.z; } /* (the pool gathers under the stump as the body falls, not where it stood) */
      const alive = dying.includes(P.view), grow = 1 - Math.pow(1 - Math.min(1, P.t / 1.6), 2);
      if (!alive) P.fade = (P.fade || 0) + dt; const f = P.fade ? Math.max(0, 1 - P.fade / 2.5) : 1;
      m.scale.set(P.R * grow, 1, P.R * grow * 0.85); if (P.gx !== P.x || P.gz !== P.z) { P.gx = P.x; P.gz = P.z; P.gy = this.ground(P.x, P.z); } m.position.set(P.x, P.gy + 0.01, P.z); /* (round 51: the ground under a pool looked up again only when the pool moves; it stops moving at 1.6 s) */ m.material.opacity = 0.95 * f;
      if (f <= 0) { this.scene.remove(m); m.material.dispose(); this.pools.splice(i, 1); } }
  }
  off() { /* Gore switched off mid-run: every cut body is whole again and all the blood is gone, at once */
    for (const c of this.cuts) { c.bone.scale.setScalar(1); if (c.bone.userData.gp0) { c.bone.position.copy(c.bone.userData.gp0); c.bone.userData.gp0 = null; } if (c.stump.parent) c.stump.parent.remove(c.stump); if (c.view) { c.view._gore = 0; if (c.view.rig) c.view.rig.gore = 0; } }
    this.cuts = []; this.clear(); this.drops.visible = this.splats.visible = this.chunks.visible = false;
  }
  clear() { this.cuts = []; for (const P of this.pieces) { this.scene.remove(P.m); P.m.traverse((o) => { if (o.geometry && o.geometry !== this.capG && o.geometry !== this.coreG && o.geometry !== this.boneG) o.geometry.dispose(); }); } for (const P of this.pools) { this.scene.remove(P.m); P.m.material.dispose(); } this.pieces = []; this.pools = []; this.spurts = []; for (const d of this.D) d.on = false; for (const C of this.C) C.on = false; this.sN = 0; this.splats.count = 0; this.drops.count = 0; this.chunks.count = 0; this.pend.clear(); }
}
