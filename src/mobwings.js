// Wings for the flying enemies (Nutty 2026-11-29: "all their wings look the same, they fly straight and stiff"). Four kinds, each its
// own shape, colouring and wing beat:
//   bat     a leather membrane stretched over long finger bones, scalloped between the finger tips (Gloomwing)
//   feather a bird's wing: arm bones under rows of separate feathers, long primaries fanned at the tip (Skyhunter)
//   insect  two pairs of narrow glassy wings laced with dark veins, beating in a blur (Hive Wasp)
//   moth    broad dusty fore and hind wings with bands and an eye spot, a slow deep flutter (The Surgeon)
// Every part is built for the RIGHT side, root at the origin, reaching out along +x and trailing back along -z, about 3.5 long;
// the left side is the same mesh mirrored. A part bends up and down along its length in the vertex shader (see mobrig.js addWings).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

// A surface from a grid of points: f(u, v) -> [Vector3, Color]. Not indexed, both faces drawn by the material.
function sheet(nu, nv, f) {
  const P = [], C = [];
  const g = []; for (let i = 0; i <= nu; i++) { g.push([]); for (let j = 0; j <= nv; j++) g[i].push(f(i / nu, j / nv)); }
  const put = (a) => { P.push(a[0].x, a[0].y, a[0].z); C.push(a[1].r, a[1].g, a[1].b); };
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = g[i][j], b = g[i + 1][j], c = g[i + 1][j + 1], d = g[i][j + 1]; put(a); put(b); put(c); put(a); put(c); put(d); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  geo.computeVertexNormals();
  return geo;
}
function rod(a, b, r0, r1, col) {
  const len = a.distanceTo(b), g = new THREE.CylinderGeometry(r1, r0, len, 6, 1, false).toNonIndexed();
  g.deleteAttribute('uv'); g.translate(0, len / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize())).translate(a.x, a.y, a.z);
  const k = new THREE.Color(col), n = g.attributes.position.count, arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = k.r; arr[i * 3 + 1] = k.g; arr[i * 3 + 2] = k.b; }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}
const shade = (c, k) => new THREE.Color(c).multiplyScalar(k);
const mix = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), Math.max(0, Math.min(1, t)));

// --- bat ---
function bat(boneCol, memCol) {
  const S = V(0, 0, 0), E = V(1.0, 0.32, 0.22), W = V(2.0, 0.46, 0.05);
  const tips = [V(3.5, 0.12, -0.5), V(3.25, -0.05, -1.35), V(2.6, -0.16, -2.05), V(1.7, -0.2, -2.3)], T = V(0.3, -0.12, -1.55);
  const parts = [rod(S, E, 0.075, 0.058, boneCol), rod(E, W, 0.058, 0.046, boneCol), rod(W, V(2.12, 0.62, 0.3), 0.03, 0.006, boneCol) /* the thumb claw */];
  for (const t of tips) parts.push(rod(W, t, 0.04, 0.01, boneCol));
  // membrane panels: wrist -> finger -> finger, the trailing edge sagging inward between the tips, darker along the bones and lighter and thinner in the middle
  const panel = (a0, a1, b0, b1, sag, seed) => parts.push(sheet(8, 6, (u, v) => {
    const pa = a0.clone().lerp(a1, u), pb = b0.clone().lerp(b1, u), p = pa.lerp(pb, v);
    const s = Math.sin(Math.PI * v) * u * u * sag; p.addScaledVector(a0.clone().lerp(b0, 0.5).sub(a1.clone().lerp(b1, 0.5)).normalize(), s);
    p.y -= Math.sin(Math.PI * v) * 0.07 * u; /* (the skin bellies a little between the fingers) */
    const rib = Math.min(v, 1 - v) * 2, n = hash(Math.round(u * 8) + seed * 13, Math.round(v * 6));
    return [p, shade(memCol, 0.42 + 0.5 * rib + 0.16 * u + (n - 0.5) * 0.12)];
  }));
  for (let i = 0; i < tips.length - 1; i++) panel(W, tips[i], W, tips[i + 1], 0.42, i);
  panel(W, tips[tips.length - 1], E, T, 0.5, 5);
  panel(E, T, S, V(0.05, -0.1, -0.9), 0.2, 7);
  return [{ geo: mergeGeometries(parts), lag: 0 }];
}

// --- feather ---
function feather(root, dir, len, wid, colA, colB, seed) {
  const d = dir.clone().normalize(), side = new THREE.Vector3().crossVectors(V(0, 1, 0), d).normalize();
  return sheet(6, 4, (u, v) => { /* (a vaned feather with a raised shaft, so seen edge-on the wing reads as a solid wedge and not a fan of streaks) */
    const w = wid * Math.pow(Math.sin(Math.PI * Math.min(1, 0.12 + u * 0.88)), 0.6) * (u > 0.85 ? (1 - u) / 0.15 * 0.8 + 0.2 : 1);
    const p = root.clone().addScaledVector(d, len * u).addScaledVector(side, (v - 0.5) * w);
    p.y += -0.03 * u * u * len - Math.abs(v - 0.5) * 0.16 * wid; /* a shallow keel down the shaft, the tip drooping */
    const shaft = 1 - Math.abs(v - 0.5) * 2, n = hash(seed, Math.round(u * 5) + v * 3);
    return [p, mix(colA, colB, u * u * 1.15 - 0.1).multiplyScalar(0.8 + 0.1 * shaft + (n - 0.5) * 0.08)]; /* (no bright line down every shaft: edge-on those read as a fan of white streaks, critic rule 20) */
  });
}
function bird(boneCol, memCol) {
  const S = V(0, 0, 0), E = V(0.95, 0.3, 0.12), W = V(1.95, 0.4, -0.05), H = V(2.45, 0.34, -0.2);
  const parts = [rod(S, E, 0.08, 0.06, boneCol), rod(E, W, 0.06, 0.045, boneCol), rod(W, H, 0.045, 0.02, boneCol)];
  const tipC = shade(memCol, 0.28).getHex(), midC = shade(memCol, 0.7).getHex();
  // primaries: ten long feathers fanned from the hand, the outermost reaching straight out
  for (let i = 0; i < 10; i++) { const k = i / 9, a = -0.12 - k * 1.25, r = W.clone().lerp(H, 1 - k * 0.9);
    parts.push(feather(r.clone().add(V(0, -0.02 - 0.012 * i, 0)), V(Math.cos(a), -0.04, Math.sin(a)), 1.55 - k * 0.35, 0.3, memCol, tipC, i)); }
  // secondaries: along the forearm, pointing back
  for (let i = 0; i < 9; i++) { const k = i / 8, r = E.clone().lerp(W, 1 - k);
    parts.push(feather(r.clone().add(V(0, -0.03 - 0.01 * i, 0)), V(0.22 - k * 0.3, -0.05, -1), 1.3 - k * 0.15, 0.3, memCol, tipC, 20 + i)); }
  // tertials: along the upper arm, shorter toward the body
  for (let i = 0; i < 5; i++) { const k = i / 4, r = S.clone().lerp(E, 1 - k * 0.85);
    parts.push(feather(r.clone().add(V(0, -0.04, 0)), V(-0.1, -0.06, -1), 1.05 - k * 0.3, 0.3, memCol, tipC, 40 + i)); }
  // coverts: two short overlapping rows over the bones, hiding where the long feathers start
  for (let row = 0; row < 2; row++) for (let i = 0; i < 12; i++) { const k = i / 11, r = (k < 0.45 ? S.clone().lerp(E, k / 0.45) : k < 0.85 ? E.clone().lerp(W, (k - 0.45) / 0.4) : W.clone().lerp(H, (k - 0.85) / 0.15));
    parts.push(feather(r.clone().add(V(0, 0.045 - row * 0.03, 0.1 - row * 0.02)), V(0.12, -0.03, -1), 0.42 + row * 0.26, 0.26, midC, memCol, 60 + row * 20 + i)); }
  return [{ geo: mergeGeometries(parts), lag: 0 }];
}

// --- insect ---
function glassWing(len, wid, sweep, veinCol, memCol, seed) {
  const cs = Math.cos(sweep), sn = Math.sin(sweep);
  return sheet(12, 6, (u, v) => {
    const w = wid * Math.pow(Math.sin(Math.PI * Math.min(1, 0.06 + u * 0.94)), 0.55) * (0.55 + 0.45 * u);
    const x = len * u, z = -(v - 0.18) * w + 0.05 * Math.sin(u * 3);
    const p = V(x * cs - z * sn, 0.02 * Math.sin(u * 9 + v * 4), x * sn + z * cs);
    // veins: the stiff leading edge, long veins fanning from the root, cross veins between them, a dark cell near the tip
    const jv = Math.round(v * 6), iu = Math.round(u * 12);
    const long = jv === 0 || jv === 2 || jv === 4, cross = iu % 3 === 0 && u > 0.15, stigma = u > 0.78 && u < 0.9 && v < 0.2;
    const k = stigma ? 0 : long ? 0.12 : cross ? 0.4 : 1;
    return [p, mix(veinCol, memCol, k).multiplyScalar(0.85 + 0.2 * hash(seed + iu, jv))];
  });
}
function insect(boneCol, memCol) {
  const rootF = rod(V(0, 0, 0), V(0.25, 0, 0), 0.06, 0.03, boneCol), rootH = rod(V(0, 0, 0), V(0.2, 0, -0.08), 0.05, 0.025, boneCol);
  return [
    { geo: mergeGeometries([rootF, glassWing(3.5, 1.0, 0.1, boneCol, memCol, 1)]), lag: 0 },
    { geo: mergeGeometries([rootH, glassWing(2.5, 0.95, -0.55, boneCol, memCol, 9)]), lag: 0.9, y: -0.06, z: -0.12 },
  ];
}

// --- moth ---
function mothWing(len, wid, sweep, round, bodyCol, memCol, seed, eye) {
  const cs = Math.cos(sweep), sn = Math.sin(sweep);
  return sheet(16, 18, (u, v) => { /* (fine enough that the scalloped edge is a curve, not a saw: critic rule 20) */
    // a broad rounded triangle: narrow at the root, widest two thirds out, the outer edge scalloped
    const w = wid * (0.18 + 0.82 * Math.pow(Math.sin(Math.PI * 0.5 * Math.min(1, u / 0.7)), 1.2)) * (u > 0.7 ? Math.pow(Math.max(0, Math.cos((u - 0.7) / 0.3 * Math.PI * 0.5)), round) * 0.75 + 0.25 : 1);
    const sc = u > 0.85 ? 0.05 * Math.abs(Math.sin(v * Math.PI * 4)) * len : 0;
    const x = len * u - sc, z = -(v - 0.1) * w;
    const p = V(x * cs - z * sn, -0.05 * u * u + 0.03 * Math.sin(v * 3.1), x * sn + z * cs);
    const r = Math.hypot(u, (v - 0.1) * wid / len * 1.4), band = 0.5 + 0.5 * Math.sin(r * 15 + 1), n = hash(seed + Math.round(u * 10), Math.round(v * 8));
    let c = mix(shade(memCol, 0.45), memCol, band).multiplyScalar(0.8 + n * 0.25);
    if (u > 0.9) c = shade(bodyCol, 1.2); /* a dark rim */
    if (eye) { const de = Math.hypot((u - eye[0]) * len, (v - eye[1]) * w); if (de < 0.36) c = de < 0.13 ? new THREE.Color(0x0c0c10) : de < 0.25 ? new THREE.Color(eye[2]) : shade(bodyCol, 0.9); }
    return [p, c];
  });
}
function moth(boneCol, memCol) {
  const stem = rod(V(0, 0, 0), V(0.5, 0.02, 0), 0.07, 0.03, boneCol);
  return [
    { geo: mergeGeometries([stem, mothWing(3.5, 2.5, 0.28, 1.0, boneCol, memCol, 3, [0.62, 0.42, 0xe8a030])]), lag: 0 },
    { geo: mothWing(2.4, 2.3, -0.75, 0.7, boneCol, memCol, 11, [0.58, 0.5, 0x6ad0e0]), lag: 0.5, y: -0.05, z: -0.1 },
  ];
}

// How each kind flies. rate: wing beats (radians a second); amp: how far the wing swings; bend: how much it flexes along its length;
// bob: how far the body rises and falls with each beat (body heights); glide: how much it may hold the wings out and coast;
// size: wing length in body heights; mid: the angle the beat is centred on (raised a little); sweep: how far a dive folds them back.
// pk: how far the body pitches nose-down with speed (1 = the full lean). nod: how much the body pitches with each beat; lean: the kind's own carriage (a wasp hangs nose-down, a bird a little nose-up on a glide); flut: an erratic wobble (a moth's flight). No two kinds share one pitch curve (critic rule 22).
export const WING_KINDS = {
  bat: { build: bat, rate: 8.5, amp: 0.66, bend: 1, bob: 0.028, glide: 0.35, size: 1.05, mid: 0.16, sweep: 0.7, nod: 0.13, lean: 0, flut: 0, pk: 1 },
  feather: { build: bird, rate: 5.6, amp: 0.8, bend: 0.75, bob: 0.03, glide: 1, size: 1.2, mid: 0.1, sweep: 0.85, nod: 0.04, lean: -0.08, flut: 0, pk: 0.5 },
  insect: { build: insect, rate: 46, amp: 0.5, bend: 0.25, bob: 0.032, glide: 0, size: 0.8, mid: 0.3, sweep: 0.2, buzz: true, nod: 0, lean: 0.06, flut: 0.03, pk: 0.2 },
  moth: { build: moth, rate: 11.5, amp: 0.95, bend: 0.45, bob: 0.025, glide: 0.15, size: 0.82, mid: 0.2, sweep: 0.35, flutter: true, nod: 0.08, lean: -0.15, flut: 0.07, pk: 0.35 },
};
const cache = {};
export function wingParts(kind, boneCol, memCol) {
  const K = WING_KINDS[kind] || WING_KINDS.bat, key = kind + '/' + boneCol + '/' + memCol;
  return cache[key] || (cache[key] = K.build(boneCol, memCol));
}
