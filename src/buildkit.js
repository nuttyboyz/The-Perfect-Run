// Walk-in buildings. Standing rule (Nutty 2026-11-12): every building and structure on a map can be walked inside, with no
// entrance blockers. A building here is a hollow shell: real walls with open doorways, a lintel over each doorway you walk under,
// a floor and a roof you can also stand on. Looks are boxes with scanned stone photos, merged into one mesh per material.
// Physics are World.platforms boxes (movement, shots, standing); `bld` marks the pieces the third-person camera must stay out of.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { boxUV } from './stages.js';

// Stone that has stood outside: a damp, dirty foot on every block, a darker line under every cap, and uneven tone across a
// wall. Without it each wall is one flat photo from grass to roof and the building looks set down on the map, not built on it.
const groundedCache = new Map();
function grounded(mat) {
  if (!mat || !mat.isMeshStandardMaterial) return mat;
  if (groundedCache.has(mat)) return groundedCache.get(mat);
  const m = mat.clone();
  const prev = mat.onBeforeCompile, hasPrev = prev && prev.toString().includes('sh.');
  m.onBeforeCompile = (sh, r) => {
    if (hasPrev) prev.call(m, sh, r);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aHt; varying vec2 vHt; varying vec3 vGp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vHt = aHt; vGp = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vHt; varying vec3 vGp;')
      .replace('#include <map_fragment>', `#include <map_fragment>
      { float gn = sin(vGp.x * 1.7 + vGp.z * 2.3) * sin(vGp.x * 0.61 - vGp.z * 0.83 + vGp.y * 0.4) * 0.5 + 0.5;
        float foot = smoothstep(0.0, 1.0, vHt.x + (gn - 0.5) * 0.7);
        diffuseColor.rgb *= mix(vec3(0.5, 0.48, 0.44), vec3(1.0), foot);
        diffuseColor.rgb *= mix(0.78, 1.0, smoothstep(0.0, 0.34, vHt.y));
        diffuseColor.rgb *= 0.86 + 0.26 * gn; }`);
  };
  m.customProgramCacheKey = () => 'grounded|' + (hasPrev ? prev.toString() : '');
  groundedCache.set(mat, m);
  return m;
}

export class Shell {
  constructor(world) { this.w = world; this.groups = new Map(); }
  // A box of material `mat`, W x H x D, centred at (x, z) with its underside at y, turned by yaw.
  box(mat, W, H, D, x, y, z, yaw = 0, uvk = 0.26, foot = true, cap = true) {
    const g = boxUV(new THREE.BoxGeometry(W, H, D), uvk).rotateY(yaw).translate(x, y + H / 2, z);
    this.geo(mat, g, foot, cap);
    return this;
  }
  // foot: the piece stands on the ground (a damp, dirty foot). cap: it is big enough to carry a shade line under its top.
  geo(mat, g, foot = true, cap = true) {
    if (g.index) g = g.toNonIndexed();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    { // each piece knows how far every point is above its own foot and below its own top (see grounded())
      g.computeBoundingBox();
      const p = g.attributes.position, lo = g.boundingBox.min.y, hi = g.boundingBox.max.y, band = Math.min(1.2, Math.max(0.12, (hi - lo) * 0.3));
      const a = new Float32Array(p.count * 2);
      const nn = g.attributes.normal;
      for (let i = 0; i < p.count; i++) { a[i * 2] = foot ? (p.getY(i) - lo) / band : 9; a[i * 2 + 1] = !cap || (nn && nn.getY(i) > 0.5) ? 9 : hi - p.getY(i); } // (a top face is open to the sky: no shade line)
      g.setAttribute('aHt', new THREE.BufferAttribute(a, 2));
    }
    if (!this.groups.has(mat)) this.groups.set(mat, []);
    this.groups.get(mat).push(g);
  }
  // The physics of a box: blocks movement and shots between base and top, and its top can be stood on.
  solid(W, H, D, x, y, z, yaw = 0, { under = false, bld = true, shot = true } = {}) {
    const w = this.w;
    w.platforms.push({ box: true, x, z, hw: W / 2, hd: D / 2, yaw: -yaw, top: y + H, base: under ? y : undefined, bld });
    if (shot && !under && w.duel) w.solids.push({ t: 'b', x, z, hx: W / 2, hz: D / 2, c: Math.cos(yaw), s: -Math.sin(yaw), top: y + H });
    return this;
  }
  // Look and physics together.
  block(mat, W, H, D, x, y, z, yaw = 0, opts = {}) { return this.box(mat, W, H, D, x, y, z, yaw, opts.uvk).solid(W, H, D, x, y, z, yaw, opts); }
  finish() {
    for (const [mat, list] of this.groups) {
      const m = new THREE.Mesh(mergeGeometries(list), grounded(mat));
      m.castShadow = m.receiveShadow = true;
      this.w.group.add(m);
    }
    this.groups.clear();
  }
}

// The head of an arched opening, in its own frame (x along the wall, y up from the ground, z through the wall): the wall above
// the curve, from the spring line up to `top`, and a ring of wedge stones standing proud of both faces with a keystone.
// crown: the height of the top of the opening. sag: how far the curve drops from the crown to the spring line (w / 2 = a half circle).
export function archHead(w, th, crown, top, { sag = w / 2, tk = 1, ring = true } = {}) {
  const a = w / 2; sag = Math.max(0.15, Math.min(sag, a));
  const Rc = (a * a + sag * sag) / (2 * sag), cy = crown - Rc, spring = crown - sag;
  const t0 = Math.atan2(spring - cy, -a), t1 = Math.atan2(spring - cy, a);
  const out = { wall: null, stones: [], spring };
  if (top - crown > 0.02) {
    const sh = new THREE.Shape(); sh.moveTo(-a, top); sh.lineTo(-a, spring); sh.absarc(0, cy, Rc, t0, t1, true); sh.lineTo(a, top); sh.closePath();
    out.wall = boxUV(new THREE.ExtrudeGeometry(sh, { depth: th, bevelEnabled: false, curveSegments: 14 }).translate(0, 0, -th / 2), 0.26);
  }
  if (ring) {
    const n = Math.max(5, Math.round((t0 - t1) * Rc / (0.5 * tk))) | 1, ri = Rc - 0.03;
    for (let i = 0; i < n; i++) {
      const b0 = t0 + (t1 - t0) * i / n, b1 = t0 + (t1 - t0) * (i + 1) / n, key = i === (n - 1) / 2;
      const ro = Rc + (key ? 0.56 : 0.42) * tk, dp = th + (key ? 0.36 : i % 2 ? 0.14 : 0.24) * tk;
      const sh = new THREE.Shape(); sh.moveTo(Math.cos(b0) * ri, cy + Math.sin(b0) * ri); sh.absarc(0, cy, ri, b0, b1, true);
      sh.lineTo(Math.cos(b1) * ro, cy + Math.sin(b1) * ro); sh.absarc(0, cy, ro, b1, b0, false); sh.closePath();
      out.stones.push(boxUV(new THREE.ExtrudeGeometry(sh, { depth: dp, bevelEnabled: false, curveSegments: 3 }).translate(0, 0, -dp / 2), 0.4));
    }
  }
  return out;
}

// A hollow hall: W along its local x, D along its local z, walls H tall and th thick, standing on yb.
// doors: [{ side: 'x+' | 'x-' | 'z+' | 'z-', w, h, off }] are open doorways (off = offset along the wall from its middle).
//   sill > 0 makes the opening a window: the wall carries on below it, with a sill, a frame, glazing bars and shutters.
//   arch: true gives the opening an arched head of wedge stones (h is then the height of the crown).
// roof: 'flat' (a slab with a cornice) or 'gable' (ridge along local z, `rise` high, `over` m of overhang past each gable end).
// kind (or mats.kind): how it is built. 'stone' = dressed blocks with corner stones and a bracketed cornice; 'timber' = plaster
//   panels in a timber frame; 'wood' = plank walls between corner posts; 'adobe' = soft mud walls with log roof beams; 'metal'.
// crenel: battlements round a flat roof. chimney: +1 / -1 = a stone chimney stack through the ridge, toward that end.
// Returns at(lx, lz): local to world.
// tk scales the trim (plinth, cornice, door frames) for small buildings; sink carries the walls below yb on sloping ground.
export function hall(S, { x, z, yaw = 0, W, D, H, th = 1, yb, doors = [], mats, roof = 'flat', rise = 3, over = 0, floor = true, tk = 1, sink = 0, crenel = false, chimney = 0, kind }) {
  kind = kind || mats.kind || 'stone';
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const at = (lx, lz) => [x + c * lx + s * lz, z - s * lx + c * lz];
  const wall = mats.wall, trim = mats.trim || wall, wood = mats.wood || trim, stone = mats.stone || trim;
  const framed = kind === 'timber' || kind === 'wood', fm = framed || kind === 'adobe' ? wood : trim;
  // A box, or any shape, in the hall's own frame.
  const put = (mat, w, h, d, lx, y, lz, ry = 0, uvk) => { const [px, pz] = at(lx, lz); S.box(mat, w, h, d, px, y, pz, yaw + ry, uvk, y < yb + 0.3, h >= 1.0); };
  const place = (mat, g, lx, y, lz, ry = 0) => { const [px, pz] = at(lx, lz); S.geo(mat, g.rotateY(yaw + ry).translate(px, y, pz), false, false); };
  // Each wall has its own frame: a shape's +z points out of the building, its x runs along the wall (dir = which way).
  const sides = [
    { id: 'z+', len: W, pos: (o, out = 0) => [o, D / 2 - th / 2 + out], ry: 0, dir: 1 },
    { id: 'z-', len: W, pos: (o, out = 0) => [o, -D / 2 + th / 2 - out], ry: Math.PI, dir: -1 },
    { id: 'x+', len: D - 2 * th, pos: (o, out = 0) => [W / 2 - th / 2 + out, o], ry: Math.PI / 2, dir: -1 },
    { id: 'x-', len: D - 2 * th, pos: (o, out = 0) => [-W / 2 + th / 2 - out, o], ry: -Math.PI / 2, dir: 1 },
  ];
  const footH = framed ? 0.4 * tk + 0.2 : 0.9 * tk, headH = framed ? 0.24 : 0.55 * tk;
  for (const sd of sides) {
    const on = (mat, w, h, d, o, y, out = 0, uvk) => { const [lx, lz] = sd.pos(o, out); put(mat, w, h, d, lx, y, lz, sd.ry, uvk); };
    const onG = (mat, g, o, y) => { const [lx, lz] = sd.pos(o, 0); place(mat, g, lx, y, lz, sd.ry); };
    // The dressing along the foot and along the top of a run of wall, from a to b along it.
    const foot = (a, b) => { const len = b - a, o = (a + b) / 2;
      if (framed) { on(stone, len, 0.4 * tk + sink, th + 0.22 * tk, o, yb - sink); on(wood, len, 0.2, th + 0.14, o, yb + 0.4 * tk, 0, 0.5); } // a stone footing under a timber sill
      else on(trim, len, 0.9 * tk + sink, th + 0.3 * tk, o, yb - sink); }; // a plinth course, standing a little proud of the wall
    const head = (a, b) => { const len = b - a, o = (a + b) / 2;
      if (framed) on(wood, len, 0.24, th + 0.14, o, yb + H - 0.24, 0, 0.5); // the wall plate
      else on(trim, len, 0.55 * tk, th + 0.36 * tk, o, yb + H - 0.55 * tk); }; // a cornice band
    const seg = (a, b) => {
      if (b - a < 0.05) return;
      const len = b - a, o = (a + b) / 2, [px, pz] = at(...sd.pos(o));
      S.block(wall, len, H + sink, th, px, yb - sink, pz, yaw + sd.ry);
      foot(a, b); head(a, b);
      if (kind === 'timber' && len > 0.3) { // posts, a mid rail and corner braces, standing proud of the plaster
        const pw = 0.2, dp = th + 0.12, n = Math.max(1, Math.round(len / 2.1)), y0 = yb + footH, hh = H - headH - footH, bw = (len - pw) / n;
        for (let i = 0; i <= n; i++) on(wood, pw, hh, dp, a + pw / 2 + bw * i, y0, 0, 0.5);
        if (len > 0.9) on(wood, len, 0.16, dp, o, y0 + hh * 0.5, 0, 0.5);
        const dx = bw - pw, dy = hh * 0.5 - 0.02;
        if (dx > 0.55) for (const [e, sg] of n === 1 ? [[0, 1]] : [[0, 1], [n - 1, -1]]) {
          const g = boxUV(new THREE.BoxGeometry(Math.hypot(dx, dy), 0.14, dp - 0.04), 0.5).rotateZ(sd.dir * sg * Math.atan2(dy, dx));
          onG(wood, g, a + pw / 2 + bw * (e + 0.5), y0 + dy / 2 + 0.01);
        }
      }
    };
    const ds = doors.filter((d) => d.side === sd.id).sort((p, q) => (p.off || 0) - (q.off || 0));
    let from = -sd.len / 2;
    for (const d of ds) {
      const o = d.off || 0, sill = d.sill || 0, top = sill + d.h, a = d.w / 2, [px, pz] = at(...sd.pos(o));
      seg(from, o - a);
      if (sill) { // a window: the wall carries on below it, under a sill that stands proud
        S.block(wall, d.w, sill + sink, th, px, yb - sink, pz, yaw + sd.ry); foot(o - a, o + a);
        on(fm, d.w + 0.3, 0.1, th + 0.26, o, yb + sill - 0.1, 0, 0.5);
      }
      const arch = !!d.arch && !framed && kind !== 'metal';
      let spring = top;
      if (arch) {
        const A = archHead(d.w, th, top, H, { sag: Math.min(a, sill ? d.h * 0.45 : Math.max(0.4, d.h - 2.0)), tk: sill ? tk * 0.6 : tk });
        spring = A.spring;
        if (A.wall) onG(wall, A.wall, o, yb);
        for (const g of A.stones) onG(trim, g, o, yb);
        if (H - top > 0.05) S.solid(d.w, H - top, th, px, yb + top, pz, yaw + sd.ry, { under: true });
      } else if (H - top > 0.05) {
        S.block(wall, d.w, H - top, th, px, yb + top, pz, yaw + sd.ry, { under: true }); // the wall over the opening: walk under it
        on(fm, d.w + (sill ? 0.3 : 0.9 * tk), sill ? 0.16 : 0.34 * tk, th + (framed || sill ? 0.16 : 0.34 * tk), o, yb + top, 0, 0.5); // the lintel
      }
      if (H - top > headH + 0.05) head(o - a, o + a);
      // The frame either side, standing proud, so the opening reads as a doorway or a window.
      const jw = sill ? 0.16 : framed ? 0.2 : 0.5 * tk, jd = th + (framed || sill ? 0.14 : 0.3 * tk);
      for (const k of [-1, 1]) {
        const jo = o + k * (a + jw / 2);
        if (sill) on(fm, jw, spring - sill, jd, jo, yb + sill, 0, 0.5);
        else {
          on(fm, jw, spring + (arch || framed ? 0 : 0.3 * tk) + sink, jd, jo, yb - sink);
          if (arch) on(trim, jw + 0.14 * tk, 0.2 * tk, jd + 0.14 * tk, jo, yb + spring - 0.2 * tk); // the impost the arch springs from
        }
      }
      if (sill) {
        if (d.bars ?? d.w >= 0.6) { // glazing bars
          for (const bx of d.w > 1.3 ? [-d.w / 6, d.w / 6] : [0]) on(fm, 0.06, spring - sill, 0.06, o + bx, yb + sill, 0, 0.5);
          on(fm, d.w, 0.06, 0.06, o, yb + sill + (spring - sill) * 0.55, 0, 0.5);
        }
        if (!arch && (d.shut ?? ((framed || kind === 'adobe') && d.w >= 0.6))) for (const k of [-1, 1]) { // shutters, thrown open against the wall
          const sw = a - 0.02, g = boxUV(new THREE.BoxGeometry(sw, d.h - 0.06, 0.05), 0.6).translate(k * sw / 2, 0, 0).rotateY(-k * 0.3).translate(k * (a + 0.03), 0, th / 2 + 0.05);
          onG(wood, g, o, yb + sill + d.h / 2);
        }
      } else on(stone, d.w + 0.4 * tk, 0.5, th + 0.7 * tk, o, yb - 0.32); // a worn threshold stone
      from = o + a;
    }
    seg(from, sd.len / 2);
    if (roof === 'flat') {
      if (kind === 'stone') { // brackets under the cornice
        const n = Math.max(2, Math.floor(sd.len / 1.05));
        for (let i = 0; i < n; i++) on(trim, 0.26, 0.34, 0.4, -sd.len / 2 + sd.len * (i + 0.5) / n, yb + H - 0.34, th / 2 + 0.2, 0.5);
      } else if (kind === 'adobe' && sd.id[0] === 'z') { // the ends of the log roof beams, through the wall
        const n = Math.max(2, Math.floor(sd.len / 1.0));
        for (let i = 0; i < n; i++) onG(wood, new THREE.CylinderGeometry(0.1, 0.11, 0.95, 8).rotateX(Math.PI / 2).translate(0, 0, th / 2 + 0.22), -sd.len / 2 + sd.len * (i + 0.5) / n, yb + H - 0.42);
      }
    }
  }
  // The corners.
  for (const [kx, kz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const cx = kx * (W / 2 - th / 2), cz = kz * (D / 2 - th / 2);
    if (kind === 'stone') { // dressed corner stones, long and short by turns
      const e = 0.2 * tk, lng = 0.55 * tk, n = Math.max(1, Math.round(H / Math.max(0.42, 0.6 * tk))), hh = H / n;
      if (sink) put(trim, th + 2 * e + lng, sink, th + 2 * e + lng, cx - kx * lng / 2, yb - sink, cz - kz * lng / 2);
      for (let i = 0; i < n; i++) { const lx = i % 2 === 0;
        put(trim, th + 2 * e + (lx ? lng : 0), hh - 0.035, th + 2 * e + (lx ? 0 : lng), cx - (lx ? kx * lng / 2 : 0), yb + i * hh, cz - (lx ? 0 : kz * lng / 2), 0, 0.4); }
    } else if (framed) put(wood, th + 0.16, H + sink, th + 0.16, cx, yb - sink, cz, 0, 0.5);
    else put(kind === 'adobe' ? wall : trim, th + 0.4 * tk, H + sink, th + 0.4 * tk, cx, yb - sink, cz);
  }
  if (floor) { S.box(mats.floor || trim, W + 0.6, 0.3, D + 0.6, x, yb - 0.15, z, yaw, 0.3); S.solid(W + 0.6, 0.3, D + 0.6, x, yb - 0.15, z, yaw, { bld: false, shot: false }); }
  if (roof === 'flat') {
    S.block(mats.roof || trim, W + 1.0, 0.6, D + 1.0, x, yb + H, z, yaw, { under: true });
    // The lip of the cornice, and a low parapet round the roof.
    if (kind === 'stone') for (const [lx, lz, pw, pd] of [[0, D / 2 + 0.62, W + 1.48, 0.24], [0, -D / 2 - 0.62, W + 1.48, 0.24], [W / 2 + 0.62, 0, 0.24, D + 1.0], [-W / 2 - 0.62, 0, 0.24, D + 1.0]]) put(trim, pw, 0.26, pd, lx, yb + H + 0.34, lz);
    for (const [lx, lz, pw, pd] of [[0, D / 2 + 0.3, W + 1.0, 0.4], [0, -D / 2 - 0.3, W + 1.0, 0.4], [W / 2 + 0.3, 0, 0.4, D + 0.2], [-W / 2 - 0.3, 0, 0.4, D + 0.2]]) put(kind === 'adobe' ? wall : trim, pw, 0.5, pd, lx, yb + H + 0.6, lz);
    if (kind === 'adobe') for (const [kx, kz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) put(wall, 0.9, 0.42, 0.9, kx * (W / 2 + 0.05), yb + H + 1.1, kz * (D / 2 + 0.05)); // stepped corners
    if (crenel) for (const [len, f] of [[W + 1.0, (o) => [o, D / 2 + 0.3, 0]], [W + 1.0, (o) => [o, -D / 2 - 0.3, 0]], [D + 1.0, (o) => [W / 2 + 0.3, o, Math.PI / 2]], [D + 1.0, (o) => [-W / 2 - 0.3, o, Math.PI / 2]]]) {
      const n = Math.max(2, Math.round(len / 1.9));
      for (let i = 0; i <= n; i++) { const [lx, lz, ry] = f(-len / 2 + 0.45 + (len - 0.9) * i / n), [mx, mz] = at(lx, lz); S.block(trim, 0.9, 0.8, 0.5, mx, yb + H + 1.1, mz, yaw + ry, { bld: false }); }
    }
  } else if (roof === 'gable') {
    const half = W / 2 + 0.7, slope = Math.hypot(half, rise), ang = Math.atan2(rise, half), len = D + 2 * over + 0.8, base = yb + H + 0.5;
    const ca = half / slope, sa = rise / slope, slopeV = slope * (half + 0.42) / half; // the drawn roof runs on past the wall into an eave
    const roofM = mats.roof || trim, barge = framed ? wood : trim;
    S.box(trim, W + 0.8, 0.5, D + 2 * over + 0.4, x, yb + H, z, yaw); // entablature under the roof
    S.solid(W + 0.8, 0.5, D + 2 * over + 0.4, x, yb + H, z, yaw, { under: true });
    // A piece of the roof in the slope's own frame. k: which slope. u0..u1: metres down from the ridge. v: how far its
    // underside sits above the roof plane. z0..z1: along the ridge. tilt lays it flatter, so its lower edge lifts.
    const sb = (mat, k, u0, u1, v, t, z0, z1, tilt = 0, uvk = 0.4) => {
      const L = u1 - u0, uc = (u0 + u1) / 2, lift = v + t / 2 + (L / 2) * Math.sin(tilt);
      const g = boxUV(new THREE.BoxGeometry(L, t, z1 - z0), uvk).rotateZ(-k * (ang - tilt)).translate(k * (uc * ca + lift * sa), rise - uc * sa + lift * ca, (z0 + z1) / 2);
      S.geo(mat, g.rotateY(yaw).translate(x, base, z), false, false);
    };
    const nc = Math.max(3, Math.round(slopeV / 0.75)), cl = slopeV / nc, uA = (W / 2 + 0.4) / ca;
    for (const k of [-1, 1]) {
      sb(wood, k, 0, slopeV, 0, 0.12, -len / 2, len / 2); // the boards the roof is laid on
      for (let i = 0; i < nc; i++) sb(roofM, k, i * cl - (i ? 0.1 : 0), (i + 1) * cl + 0.04, 0.12, 0.08, -len / 2 - 0.03, len / 2 + 0.03, 0.05); // courses, each lapping the one below
      for (const ze of [-1, 1]) sb(barge, k, -0.02, slopeV + 0.04, -0.22, 0.34, ze * (len / 2 + 0.03) - 0.05, ze * (len / 2 + 0.03) + 0.05); // boards up the gable edge
      const nr = Math.max(2, Math.round((len - 0.6) / 0.9));
      for (let i = 0; i <= nr; i++) { const zi = -len / 2 + 0.3 + (len - 0.6) * i / nr; sb(wood, k, uA - 0.15, slopeV - 0.03, -0.15, 0.15, zi - 0.055, zi + 0.055, 0, 0.5); } // rafter ends under the eave
    }
    put(roofM, 0.5, 0.2, len + 0.1, 0, base + rise + 0.1, 0, 0, 0.4); // the ridge
    put(wood, 0.18, 0.24, len + 0.3, 0, base + rise - 0.42, 0, 0, 0.5); // the end of the ridge beam
    // The triangles that close the gable ends.
    const pd = framed ? 0.3 : 0.5, tri = new THREE.Shape(); tri.moveTo(-half + 0.3, 0); tri.lineTo(half - 0.3, 0); tri.lineTo(0, rise - 0.15); tri.closePath();
    for (const k of [-1, 1]) {
      const g = new THREE.ExtrudeGeometry(tri, { depth: pd, bevelEnabled: false }).translate(0, 0, -pd / 2);
      const p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) * 0.26, p.getY(i) * 0.26);
      const zc = k * (D / 2 + over - 0.1);
      S.geo(kind === 'metal' ? trim : mats.gable || wall, g.translate(0, 0, zc).rotateY(yaw).translate(x, base, z), false, false);
      if (kind === 'timber') { // a collar, a king post and two queen posts on the plaster
        const zf = zc + k * (pd / 2 + 0.03), hc = rise * 0.42, hw = (half - 0.3) * (1 - hc / (rise - 0.15));
        put(wood, 2 * hw, 0.16, 0.08, 0, base + hc, zf, 0, 0.5);
        put(wood, 0.16, rise - 0.15 - hc - 0.25, 0.08, 0, base + hc + 0.16, zf, 0, 0.5);
        for (const q of [-1, 1]) put(wood, 0.14, hc, 0.08, q * hw * 0.62, base, zf, 0, 0.5);
      }
    }
    S.w.platforms.push({ box: true, x, z, hw: half, hd: len / 2, yaw: -yaw, top: yb + H + 0.5 + rise + 0.2, pitch: rise / half, base: yb + H + 0.5, bld: true });
    if (chimney) { // a stone chimney stack through the ridge, toward one end
      const cw = 0.95, cd = 0.75, [px, pz] = at(0, chimney * D * 0.22), y0 = base + rise - 0.5, topY = base + rise + 1.0;
      S.box(stone, cw, topY - y0, cd, px, y0, pz, yaw, 0.26, false, false).box(stone, cw + 0.24, 0.14, cd + 0.24, px, topY, pz, yaw, 0.4, false, false);
      for (const q of [-1, 1]) { const [qx, qz] = at(q * 0.22, chimney * D * 0.22); S.box(stone, 0.3, 0.28, 0.3, qx, topY + 0.14, qz, yaw, 0.4, false, false); }
      S.solid(cw, topY + 0.14 - y0, cd, px, y0, pz, yaw, { bld: false, under: true });
    }
  }
  S.w.blobs.push({ x, z, y: yb + 0.2, r: Math.max(W, D) * 0.75 });
  return at;
}

// A column: a fluted shaft that swells a little toward the middle, on a moulded base, under a spreading capital. Solid.
export function column(S, mat, x, z, r, h, yb) {
  const sh = h - 0.95, g = new THREE.CylinderGeometry(r * 0.84, r, sh, 40, 8), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const px = p.getX(i), pz = p.getZ(i), rad = Math.hypot(px, pz); if (rad < 1e-4) continue;
    const t = p.getY(i) / sh + 0.5, k = (1 + 0.035 * Math.sin(Math.PI * Math.min(1, t * 1.15))) * (1 - 0.05 * (0.5 + 0.5 * Math.cos(Math.atan2(pz, px) * 20)));
    p.setX(i, px * k); p.setZ(i, pz * k);
  }
  g.computeVertexNormals();
  S.geo(mat, g.translate(x, yb + 0.5 + sh / 2, z));
  S.box(mat, r * 2.7, 0.22, r * 2.7, x, yb, z, 0, 0.5);
  S.geo(mat, new THREE.CylinderGeometry(r * 1.2, r * 1.3, 0.16, 24).translate(x, yb + 0.3, z), false, false);
  S.geo(mat, new THREE.CylinderGeometry(r * 1.06, r * 1.2, 0.12, 24).translate(x, yb + 0.44, z), false, false);
  S.geo(mat, new THREE.CylinderGeometry(r * 1.26, r * 0.86, 0.22, 24).translate(x, yb + h - 0.56, z), false, false);
  S.box(mat, r * 2.7, 0.23, r * 2.7, x, yb + h - 0.45, z, 0, 0.5, false, false);
  S.w.addCollider(x, z, r, yb + h);
  if (S.w.duel) S.w.solids.push({ t: 'c', x, z, r, top: yb + h });
}

// The walking surface of a stair: one slope from lo to hi, climbing along +local z of `yaw` from its foot at (x, z). You walk
// straight up and down it with no jumping (World.collide / standY read `ramp`). Shots ignore it: they stop on the treads.
export function ramp(w, x, z, yaw, width, run, lo, hi, { under = false, lift = 0.16 } = {}) {
  w.platforms.push({ box: true, x: x + Math.sin(yaw) * run / 2, z: z + Math.cos(yaw) * run / 2, hw: width / 2, hd: run / 2, yaw: -yaw, top: hi, lo, lift, ramp: true, base: under ? lo : undefined, noShot: true, bld: false });
}

// A stair up to a height, climbing along +local z of `yaw` from (x, z): real treads (a third of a metre each) over a walking
// slope, so it is walked, never jumped (Nutty 2026-11-14). rise and depth only set how long the whole stair runs.
// under: the stair stands on an upper floor (you can walk beneath that floor). sink: carry the treads below yb on sloping ground.
export function steps(S, mat, x, z, yaw, toH, yb, { rise = 1.0, depth = 1.5, width = 2.6, under = false, sink = 0 } = {}) {
  const run = Math.max(1, Math.ceil((toH - yb) / rise - 1e-6)) * depth, n = Math.max(1, Math.ceil((toH - yb) / 0.33 - 1e-6)), d = run / n, r = (toH - yb) / n;
  const c = Math.cos(yaw), s = Math.sin(yaw), y0 = yb - sink, P = S.w.platforms;
  for (let i = 0; i < n; i++) {
    const o = (i + 0.5) * d;
    S.block(mat, width, yb + r * (i + 1) - y0, d, x + s * o, y0, z + c * o, yaw, { bld: false, under, uvk: 0.35 });
    P[P.length - 1].shotOnly = true;
  }
  ramp(S.w, x, z, yaw, width, run, yb, toH, { under, lift: r / 2 });
}

// Floors for a building with more than one storey (Nutty 2026-11-14: every storey has a floor). levels: the height of each
// floor from the ground up. Each storey gets a stair along a side wall (they alternate sides) and the floor above is whole
// except for the stairwell the stair comes up through. Ix, Iz: half the inside of the building; at: its local-to-world.
export function storeys(S, at, yaw, Ix, Iz, levels, mats, { sw = 1.7 } = {}) {
  const sx = Ix - sw / 2 - 0.05;
  for (let f = 0; f + 1 < levels.length; f++) {
    const side = f % 2 === 0 ? -1 : 1, y0 = levels[f], y1 = levels[f + 1], n = Math.ceil((y1 - y0) / 0.33 - 1e-6), run = n * 0.55, h = run / 2;
    const [fx, fz] = at(side * sx, side * h);
    steps(S, mats.stone || mats.trim || mats.wall, fx, fz, yaw + (side < 0 ? 0 : Math.PI), y1, y0, { rise: 0.33, depth: 0.55, width: sw, under: f > 0, sink: f ? 0 : 1.8 });
    const fm = (f + 2 === levels.length && mats.roof) || mats.floor || mats.trim || mats.wall;
    const slab = (lx, lz, W, D) => { if (D < 0.2) return; const [x, z] = at(lx, lz); S.block(fm, W, 0.4, D, x, y1 - 0.4, z, yaw, { under: true, uvk: 0.3 }); };
    const fw = 2 * Ix - sw + 0.2;
    slab(-side * (Ix - fw / 2), 0, fw, 2 * Iz); // the floor
    slab(side * (sx - 0.3), -side * (h + Iz) / 2, sw + 0.6, Iz - h); // the landing at the head of the stair
    const p = Math.max(0, ((y1 - 0.4 - y0) - 2.4) / (y1 - y0) * run); // the floor carries on over the foot of the stair, as far as there is headroom
    slab(side * (sx - 0.3), side * (Iz + h - p) / 2, sw + 0.6, Iz - h + p);
  }
}
