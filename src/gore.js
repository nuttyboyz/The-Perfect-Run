// Gore (Nutty 2026-11-30: "Chivalry 2 level": heads and limbs come off, no organs). A killing blow from a blade can take off the head,
// an arm or a leg, decided by where it landed and how heavy the weapon is. The limb is cut out of the skinned body into a plain mesh
// that is thrown, tumbles and lands; the body keeps a stump (raw flesh, the bone end) that falls with it; blood spurts from the stump in
// pulses, lands as splats, and pools under the body. Everything goes when the body goes. Settings > Gore turns it off.
// Shared skeleton: works on any humanoid on the Mixamo bone names, so every mob, and any body built on that rig, cuts the same way.
import * as THREE from 'three';

const V = () => new THREE.Vector3();
const _v = V(), _w = V(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = V(), _up = new THREE.Vector3(0, 1, 0);
export const GORE_BONES = [null, 'Neck', 'RightArm', 'LeftArm', 'RightUpLeg', 'LeftUpLeg'];
const MAX_DROPS = 700, MAX_SPLATS = 260, MAX_POOLS = 24, MAX_PIECES = 10;
const hash = (s) => { let h = 2166136261; s = String(s); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return ((h >>> 0) % 10000) / 10000; };

// Which cut a killing blow makes (0 = none). Same answer on every machine for the same kill: the dice come from the mob's id.
export function goreCode(K, view, id) {
  if (!K || !view || !view.rig || !view.rig.b) return 0;
  const b = view.base || {}, L = view.rig.look || {};
  if (b.boss || b.bomb || L.fly || L.float || L.slam || view.rig.wings || (view.vh || 2) >= 3.4) return 0; /* (no flyers, giants or bosses) */
  if (!view.rig.b.get('Neck') || !view.rig.b.get('RightArm')) return 0;
  const r = hash(id), side = hash(id + 's') < 0.5, w = K.w || 1;
  if (K.melee && !K.thrust && w > 0.75) { /* a cut or a chop (fists and stabs take nothing off) */
    if (K.zone === 'head') return 1;
    if (K.zone === 'arm') return side ? 2 : 3;
    if (K.zone === 'leg') return w >= 1.5 || K.hv || r < 0.5 ? (side ? 4 : 5) : 0;
    const heavy = w >= 1.5 || !!K.hv; /* (a heavy blade: two-handed, or a one-handed axe that hits as hard) */
    if (r < (heavy ? 0.3 : 0.14)) return 1;
    if (r < (heavy ? 0.6 : 0.3)) return side ? 2 : 3;
    if (heavy && r < 0.72) return side ? 4 : 5;
    return 0;
  }
  if (K.gun && K.zone === 'head' && w >= 1.6) return 1; /* a heavy round to the head */
  return 0;
}

function ragged(n, jag, seed) { /* a disc with a torn edge, lying flat (y up) */
  const g = new THREE.CircleGeometry(1, n), p = g.attributes.position;
  for (let i = 1; i < p.count; i++) { const a = Math.atan2(p.getY(i), p.getX(i)), k = 1 - jag * (0.5 + 0.5 * Math.sin(a * 3 + seed)) * (0.4 + 0.6 * Math.abs(Math.sin(a * 7.3 + seed * 2))); p.setXY(i, p.getX(i) * k, p.getY(i) * k); }
  return g.rotateX(-Math.PI / 2);
}


// Which triangles of a body mesh belong to a limb: worked out once per body type and bone, then reused (the cut itself only poses those vertices).
const CUTS = new WeakMap();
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
    this.blood = new THREE.MeshStandardMaterial({ color: 0x5a0606, roughness: 0.35, metalness: 0 });
    this.wet = new THREE.MeshStandardMaterial({ color: 0x2c0305, roughness: 0.42, envMapIntensity: 0.35, /* (darker and less glossy: in full sun it read as bright red paint) */ metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, transparent: true, depthWrite: false });
    this.flesh = new THREE.MeshStandardMaterial({ color: 0x7a1c18, roughness: 0.55, side: THREE.DoubleSide });
    this.core = new THREE.MeshStandardMaterial({ color: 0x3a0305, roughness: 0.3, side: THREE.DoubleSide });
    this.bone = new THREE.MeshStandardMaterial({ color: 0xe6dccb, roughness: 0.5 });
    this.capG = ragged(20, 0.28, 1.3).rotateX(Math.PI / 2); this.coreG = ragged(14, 0.25, 4.1).rotateX(Math.PI / 2); this.boneG = new THREE.CylinderGeometry(0.22, 0.26, 0.5, 10).rotateX(Math.PI / 2); /* (caps face +z) */
    // droplets in flight (stretched along their speed) and the splats they leave: one draw call each
    this.drops = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 6, 4), this.blood, MAX_DROPS); this.drops.count = 0; this.drops.visible = false; this.drops.frustumCulled = false; this.scene.add(this.drops);
    this.D = []; for (let i = 0; i < MAX_DROPS; i++) this.D.push({ on: false, p: V(), v: V(), r: 0 });
    this.splats = new THREE.InstancedMesh(ragged(12, 0.45, 2.2), this.wet, MAX_SPLATS); this.splats.count = 0; this.splats.visible = false; this.splats.frustumCulled = false; this.splats.renderOrder = 1; this.scene.add(this.splats);
    this.S = []; this.sN = 0;
    this.poolG = ragged(40, 0.32, 0.7);
  }
  on() { return this.g.settings.gore !== false; }
  /* Done ahead, in idle time, the first time each kind of body appears: its limb triangle lists, and the gore materials' shaders,
     so the first cut in a fight costs no more than any other (locked-fps pass 2026-11-30). */
  prewarm(rig) {
    const key = rig.kind; if (!key || (this.warm || (this.warm = new Set())).has(key)) return; this.warm.add(key);
    const idle = window.requestIdleCallback || ((f) => setTimeout(f, 200));
    idle(() => { try {
      if (!this.shadersWarm) { this.shadersWarm = true; const sc = new THREE.Scene(), gg = new THREE.PlaneGeometry(0.01, 0.01); for (const m of [this.blood, this.wet, this.flesh, this.core, this.bone]) sc.add(new THREE.Mesh(gg, m)); sc.add(this.drops.clone()); sc.add(this.splats.clone()); if (this.g.renderer.compile) this.g.renderer.compile(sc, this.g.camera); }
      for (let c = 1; c < GORE_BONES.length; c++) { const bone = rig.b && rig.b.get(GORE_BONES[c]); if (!bone) continue; const set = new Set(); bone.traverse((b) => { if (b.isBone) set.add(b); });
        rig.root.traverse((sm) => { if (!sm.isSkinnedMesh) return; const bi = rig.bodies ? rig.bodies.indexOf(sm) : -1, G = bi >= 0 && rig.full && rig.full[bi] ? rig.full[bi] : sm.geometry; cutList(G, sm.skeleton, set, GORE_BONES[c]); }); }
    } catch (e) { /* (a body that cannot be warmed is simply cut cold) */ } });
  }

  // A kill this machine dealt: decide the cut, show it, tell the others.
  killed(v, id) {
    if (!this.on() || !v || !v.rig) return;
    const c = goreCode(v.hdK, v, id); if (!c) return;
    const h = v.hd || [0, 0, 1]; this.apply(v, c, h);
    this.g.emitFx(['gr', id, c, Math.round(h[0] * 100), Math.round(h[1] * 100), Math.round(h[2] * 100)]);
  }
  // Another player's kill: the body may not be falling here yet; it is cut as soon as it is.
  remote(id, c, h) {
    if (!this.on()) return;
    id = String(id); const v = this.g.views.dying.find((x) => String(x.id) === id);
    if (v) this.apply(v, c, h); else { this.pend.set(id, { c, h, t: this.g.now }); if (this.pend.size > 40) this.pend.delete(this.pend.keys().next().value); }
  }
  started(v, id) { id = String(id); const P = this.pend.get(id); if (P) { this.pend.delete(id); if (this.g.now - P.t < 3) this.apply(v, P.c, P.h); } }

  apply(v, code, h) { try { this.cutBody(v, code, h); } catch (e) { console.warn('gore', e); } } /* (gore can never take the game down) */
  cutBody(v, code, h) {
    if (v._gore || this.pieces.length >= MAX_PIECES) return; v._gore = code;
    const rig = v.rig, bone = rig.b.get(GORE_BONES[code]); if (!bone || !bone.parent) return;
    rig.root.updateMatrixWorld(true);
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
      try { for (const pt of parts) { const n = pt.verts.length, pos = new Float32Array(n * 3), uv = UV ? new Float32Array(n * 2) : null;
        for (let j = 0; j < n; j++) { const i = pt.verts[j]; _v.fromBufferAttribute(P, i); sm.applyBoneTransform(i, _v); _v.applyMatrix4(sm.matrixWorld).sub(at); pos[j * 3] = _v.x; pos[j * 3 + 1] = _v.y; pos[j * 3 + 2] = _v.z; if (uv) { uv[j * 2] = UV.getX(i); uv[j * 2 + 1] = UV.getY(i); } }
        const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); if (uv) bg.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); bg.setIndex(new THREE.BufferAttribute(pt.tris, 1)); bg.computeVertexNormals();
        const m = new THREE.Mesh(bg, mats[pt.mi || 0]); m.castShadow = true; piece.add(m); } } finally { sm.geometry = g0; }
    });
    bone.scale.setScalar(0.001); rig.root.updateMatrixWorld(true); /* (gone from the body; its children go with it) */
    const R = H * (code === 1 ? 0.034 : code >= 4 ? 0.04 : 0.027);
    // 2) the stump on the body, riding the parent bone so it falls with it; and a cap on the cut end of the piece
    const par = bone.parent, ps = par.getWorldScale(V()).x || 1, stump = this.cap(R / ps);
    this.cuts.push({ bone, stump, view: v }); this.drops.visible = this.splats.visible = true;
    par.add(stump); stump.position.copy(bone.position); const lo = out.clone().applyQuaternion(par.getWorldQuaternion(new THREE.Quaternion()).invert()).normalize(); stump.quaternion.setFromUnitVectors(V().set(0, 0, 1), code === 1 ? lo : lo);
    const pc = this.cap(R); pc.quaternion.setFromUnitVectors(V().set(0, 0, 1), out.clone().negate()); piece.add(pc);
    // 3) the flight: thrown the way the blow went, up and spinning
    const hx = h[0] || 0, hz = h[2] || 0, hl = Math.hypot(hx, hz) || 1, sp = code === 1 ? 2.1 : 1.7; /* (tested 2026-11-30: a head lands 1.5-2.5 m away, an arm or leg a body length; harder throws sent them out of the fight) */
    const vel = V().set(hx / hl * sp + out.x * 0.8, (code === 1 ? 2.9 : code >= 4 ? 1.2 : 2.2), hz / hl * sp + out.z * 0.8);
    const spin = V().set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(code === 1 ? 9 : 7);
    this.scene.add(piece);
    this.pieces.push({ m: piece, vel, spin, t: 0, rest: false, R, view: v, H, at0: at.clone() });
    // 4) blood: a fountain from the stump in pulses, a spray off the piece, and a pool under the body
    this.spurts.push({ view: v, node: stump, out: code === 1 ? _up.clone() : out.clone(), t: 0, dur: code === 1 ? 1.1 : 0.8, R, acc: 0 });
    for (let i = 0; i < 26; i++) this.drop(at, V().copy(out).multiplyScalar(2 + Math.random() * 2).add(V().set((Math.random() - 0.5) * 2, Math.random() * 1.8, (Math.random() - 0.5) * 2)), H);
    this.pool(v, at, H * (code >= 4 ? 0.2 : 0.15), stump);
    if (code === 1) this.g.audio && this.g.audio.play && this.g.audio.play('hit_melee', 0.6 * this.g.distVol(at.x, at.z));
  }
  cap(r) {
    const g = new THREE.Group(); g.scale.setScalar(r);
    const a = new THREE.Mesh(this.capG, this.flesh); a.scale.setScalar(1.15); g.add(a);
    const b = new THREE.Mesh(this.coreG, this.core); b.scale.setScalar(0.7); b.position.z = 0.02; g.add(b);
    const c = new THREE.Mesh(this.boneG, this.bone); c.position.z = 0.18; g.add(c);
    return g;
  }
  drop(p, v, H) { const d = this.D.find((x) => !x.on); if (!d) return; d.on = true; d.p.copy(p); d.v.copy(v); d.r = (H || 2) * (0.0018 + 0.0035 * Math.random() * Math.random()) + 0.004; }
  splat(x, y, z, r) { const i = this.sN++ % MAX_SPLATS, S = this.S[i] || (this.S[i] = {}); S.x = x; S.y = y; S.z = z; S.r = r; S.a = Math.random() * 6.28; S.t = this.g.now; this.splats.count = Math.min(MAX_SPLATS, this.sN); }
  pool(v, at, R, node) {
    if (this.pools.length >= MAX_POOLS) { const o = this.pools.shift(); this.scene.remove(o.m); }
    const m = new THREE.Mesh(this.poolG, this.wet.clone()); m.renderOrder = 1; m.receiveShadow = true; m.rotation.y = Math.random() * 6.28; m.scale.setScalar(0.001); this.scene.add(m);
    this.pools.push({ m, view: v, R, t: 0, x: at.x, z: at.z, node });
  }
  ground(x, z) { const w = this.g.world; return w && w.heightAt ? w.heightAt(x, z) : 0; }

  update(dt) {
    if (!this.on()) { if (this.cuts.length || this.pieces.length || this.pools.length || this.drops.visible) this.off(); return; } /* (switched off: nothing left on screen and nothing run) */
    if (this.cuts.length) this.cuts = this.cuts.filter((c) => this.g.views.dying.includes(c.view));
    const now = this.g.now;
    // pieces: ballistic, tumbling, bouncing once or twice, then lying still; gone when their body is gone
    for (let i = this.pieces.length - 1; i >= 0; i--) { const P = this.pieces[i], m = P.m; P.t += dt;
      const alive = this.g.views.dying.includes(P.view);
      if (!alive && P.t > 0.5) { P.sink = (P.sink || 0) + dt; m.position.y -= dt * 0.6; if (P.sink > 1.1) { this.scene.remove(m); m.traverse((o) => { if (o.geometry && o.geometry !== this.capG && o.geometry !== this.coreG && o.geometry !== this.boneG) o.geometry.dispose(); }); this.pieces.splice(i, 1); } continue; }
      if (P.rest) continue;
      P.vel.y -= 9.8 * dt; m.position.addScaledVector(P.vel, dt);
      _q.setFromAxisAngle(_w.copy(P.spin).normalize(), P.spin.length() * dt); m.quaternion.premultiply(_q);
      if (P.t < 0.6 && Math.random() < 0.6) this.drop(m.position, V().copy(P.vel).multiplyScalar(0.3).add(V().set((Math.random() - 0.5), Math.random() * 0.6, (Math.random() - 0.5))), P.H);
      const gy = this.ground(m.position.x, m.position.z) + P.R * 0.9;
      if (m.position.y < gy) { m.position.y = gy;
        if (P.vel.y < -1.5) { P.vel.y *= -0.25; P.vel.x *= 0.5; P.vel.z *= 0.5; P.spin.multiplyScalar(0.4); this.splat(m.position.x, gy - P.R * 0.9, m.position.z, P.H * 0.05); }
        else { P.rest = true; /* lies flat-ish where it stopped */ this.splat(m.position.x, gy - P.R * 0.9, m.position.z, P.H * 0.07); } } }
    // spurts: pulses from the stump, wherever the falling body has taken it
    for (let i = this.spurts.length - 1; i >= 0; i--) { const S = this.spurts[i]; S.t += dt; if (S.t > S.dur || !this.g.views.dying.includes(S.view)) { this.spurts.splice(i, 1); continue; }
      const pulse = 0.5 + 0.5 * Math.cos(S.t * 14), k = (1 - S.t / S.dur) * pulse; S.acc += dt * 90 * k;
      if (S.acc >= 1) { S.node.updateMatrixWorld(true); const p = S.node.getWorldPosition(_s), d = _w.set(0, 0, 1).applyQuaternion(S.node.getWorldQuaternion(_q)).normalize();
        while (S.acc >= 1) { S.acc -= 1; this.drop(p, V().copy(d).multiplyScalar(1.5 + 2.2 * k + Math.random()).add(V().set((Math.random() - 0.5) * 0.8, Math.random() * 0.5, (Math.random() - 0.5) * 0.8)), S.view.vh || 2); } } }
    // droplets
    let n = 0;
    for (const d of this.D) { if (!d.on) continue;
      d.v.y -= 9.8 * dt; d.p.addScaledVector(d.v, dt);
      const gy = this.ground(d.p.x, d.p.z);
      if (d.p.y <= gy + 0.01) { d.on = false; if (Math.random() < 0.35) this.splat(d.p.x, gy, d.p.z, d.r * (3 + Math.random() * 4)); continue; }
      const sp = d.v.length(); _q.setFromUnitVectors(_up, _w.copy(d.v).divideScalar(sp || 1)); _s.set(d.r, d.r * (1 + Math.min(4, sp * 0.6)), d.r); _m.compose(d.p, _q, _s); this.drops.setMatrixAt(n++, _m); }
    this.drops.count = n; this.drops.instanceMatrix.needsUpdate = true;
    // splats: fade out after 6 s
    let k = 0;
    for (let i = 0; i < this.splats.count; i++) { const S = this.S[i]; if (!S) continue; const age = now - S.t, f = age > 8 ? 0 : age > 6 ? 1 - (age - 6) / 2 : Math.min(1, 0.4 + age * 3);
      _s.set(S.r * f, 1, S.r * f * 0.8); _q.setFromAxisAngle(_up, S.a); _w.set(S.x, S.y + 0.012 + (i % 7) * 0.0006, S.z); _m.compose(_w, _q, _s); this.splats.setMatrixAt(i, _m); k++; }
    this.splats.instanceMatrix.needsUpdate = true;
    if (this.sN && this.S.every((S) => !S || now - S.t > 8)) { this.sN = 0; this.splats.count = 0; } /* (all dried away: nothing left drawn) */
    // pools: spread over a second and a half under the body, then dry away with it
    for (let i = this.pools.length - 1; i >= 0; i--) { const P = this.pools[i], m = P.m; P.t += dt;
      if (P.t < 1.6 && P.node && P.node.parent) { P.node.getWorldPosition(_v); P.x = _v.x; P.z = _v.z; } /* (the pool gathers under the stump as the body falls, not where it stood) */
      const alive = this.g.views.dying.includes(P.view), grow = 1 - Math.pow(1 - Math.min(1, P.t / 1.6), 2);
      if (!alive) P.fade = (P.fade || 0) + dt; const f = P.fade ? Math.max(0, 1 - P.fade / 2.5) : 1;
      m.scale.set(P.R * grow, 1, P.R * grow * 0.85); m.position.set(P.x, this.ground(P.x, P.z) + 0.01, P.z); m.material.opacity = 0.95 * f;
      if (f <= 0) { this.scene.remove(m); m.material.dispose(); this.pools.splice(i, 1); } }
  }
  off() { /* Gore switched off mid-run: every cut body is whole again and all the blood is gone, at once */
    for (const c of this.cuts) { c.bone.scale.setScalar(1); if (c.stump.parent) c.stump.parent.remove(c.stump); if (c.view) c.view._gore = 0; }
    this.cuts = []; this.clear(); this.drops.visible = this.splats.visible = false;
  }
  clear() { this.cuts = []; for (const P of this.pieces) this.scene.remove(P.m); for (const P of this.pools) this.scene.remove(P.m); this.pieces = []; this.pools = []; this.spurts = []; for (const d of this.D) d.on = false; this.sN = 0; this.splats.count = 0; this.drops.count = 0; this.pend.clear(); }
}
