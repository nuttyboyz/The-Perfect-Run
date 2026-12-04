// Distance versions of the skinned enemy bodies. Each collapsed mob body is 50-60k triangles, and a crowded round
// draws 30+ of them twice (colour + shadow), which is what held the frame rate in the 20s-40s. Far away nobody can
// see that detail, so a vertex-clustering pass (cells a fixed fraction of the body's height) builds lighter copies
// that keep the skin indices/weights, so they animate exactly like the full mesh.
import { PERF } from './perf.js';
import * as THREE from 'three';

const cache = new WeakMap(); // full geometry -> [full, mid, far]
const STEP = 4096; // items between yields: lodWarm() spreads a build over frames, a few ms at a time (fps-wip 2026-11-30: one build was a 20-70 ms frame)

function* clusterGen(g, cells) {
  const P = g.attributes.position, N = g.attributes.normal, n = P.count, pa = P.array, ps = P.itemSize, na = N ? N.array : null, ns = N ? N.itemSize : 0;
  if (!g.boundingBox) g.computeBoundingBox();
  const b = g.boundingBox, size = Math.max(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z), c = size / cells;
  const map = new Map(), rep = new Int32Array(n), first = [], sum = [];
  for (let i = 0; i < n; i++) {
    if (i % STEP === STEP - 1) yield;
    const x = pa[i * ps], y = pa[i * ps + 1], z = pa[i * ps + 2];
    const k = Math.floor((x - b.min.x) / c) + Math.floor((y - b.min.y) / c) * 4096 + Math.floor((z - b.min.z) / c) * 16777216;
    let r = map.get(k);
    if (r === undefined) { r = first.length; map.set(k, r); first.push(i); sum.push(0, 0, 0, 0, 0, 0, 0); }
    const o = r * 7; sum[o] += x; sum[o + 1] += y; sum[o + 2] += z; sum[o + 3]++;
    if (na) { sum[o + 4] += na[i * ns]; sum[o + 5] += na[i * ns + 1]; sum[o + 6] += na[i * ns + 2]; }
    rep[i] = r;
  }
  const m = first.length, out = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(g.attributes)) {
    const arr = new a.array.constructor(m * a.itemSize), sz = a.itemSize, src = a.array;
    for (let r = 0; r < m; r++) { const s = first[r] * sz; for (let j = 0; j < sz; j++) arr[r * sz + j] = src[s + j]; }
    out.setAttribute(name, new THREE.BufferAttribute(arr, sz, a.normalized));
    yield;
  }
  const op = out.attributes.position, on = out.attributes.normal;
  for (let r = 0; r < m; r++) {
    const o = r * 7;
    op.setXYZ(r, sum[o] / sum[o + 3], sum[o + 1] / sum[o + 3], sum[o + 2] / sum[o + 3]);
    if (on) { const l = Math.hypot(sum[o + 4], sum[o + 5], sum[o + 6]); if (l > 0.05) on.setXYZ(r, sum[o + 4] / l, sum[o + 5] / l, sum[o + 6] / l); /* else keep the first vertex's own normal: opposing normals cancel to zero, and a zero normal shades as NaN */ }
  }
  yield;
  const idx = g.index ? g.index.array : null, tri = idx ? idx.length : n, keep = [], seen = new Set(), M = 2 ** 17, num = m < M; /* (a number key, not a string, while the cells fit in 17 bits each) */
  for (let t = 0; t < tri; t += 3) {
    if (t % (STEP * 3) === 0 && t) yield;
    const a = rep[idx ? idx[t] : t], b2 = rep[idx ? idx[t + 1] : t + 1], c2 = rep[idx ? idx[t + 2] : t + 2];
    if (a === b2 || b2 === c2 || a === c2) continue;
    // drop exact duplicates (same three cells, same winding)
    const lo = Math.min(a, b2, c2), p0 = a === lo ? a : b2 === lo ? b2 : c2, p1 = a === lo ? b2 : b2 === lo ? c2 : a, p2 = a === lo ? c2 : b2 === lo ? a : b2;
    const key = num ? (p0 * M + p1) * M + p2 : `${p0},${p1},${p2}`;
    if (seen.has(key)) continue;
    seen.add(key); keep.push(a, b2, c2);
  }
  out.setIndex(m > 65535 ? new THREE.Uint32BufferAttribute(keep, 1) : new THREE.Uint16BufferAttribute(keep, 1));
  out.boundingSphere = g.boundingSphere ? g.boundingSphere.clone() : null;
  out.boundingBox = g.boundingBox.clone();
  out.groups = [];
  return out;
}

function cluster(g, cells) { const it = clusterGen(g, cells); for (;;) { const r = it.next(); if (r.done) return r.value; } }

export function lodSet(g) {
  let s = cache.get(g);
  if (s) return s;
  const tris = g.index ? g.index.count / 3 : g.attributes.position.count / 3;
  s = tris < 6000 ? [g, g, g] : [g, cluster(g, 110), cluster(g, 55)];
  cache.set(g, s);
  return s;
}

// The same build, a slice at a time: game.warmTick() runs it for a few ms a frame in quiet moments.
export function* lodWarm(g) {
  if (cache.has(g)) return;
  const tris = g.index ? g.index.count / 3 : g.attributes.position.count / 3;
  if (tris < 6000) { cache.set(g, [g, g, g]); return; }
  const mid = yield* clusterGen(g, 110), far = yield* clusterGen(g, 55);
  if (!cache.has(g)) cache.set(g, [g, mid, far]);
}

// (round 50) Ready or not: a body asks each frame; a set not built yet is queued and built by lodStep a slice at a time, and the body stays on its full mesh meanwhile.
const pend = new Map();
export function lodReady(g) { const s = cache.get(g); if (s) return s; const tris = g.index ? g.index.count / 3 : g.attributes.position.count / 3; if (tris < 6000) { const t = [g, g, g]; cache.set(g, t); return t; } if (!pend.has(g)) pend.set(g, lodWarm(g)); return null; }
export function lodStep(ms) { if (!pend.size) return; const t0 = performance.now(); for (const [g, it] of pend) { for (;;) { if (it.next().done) { pend.delete(g); break; } if (performance.now() - t0 >= ms) return; } } }

// LOD level for a distance in metres (0 full, 1 mid, 2 far).
export const lodLevel = (d) => { const k = PERF.lod || 1; return d < 8 * k ? 0 : d < 24 * k ? 1 : 2; }; // the frame governor shrinks these on slow machines
