// Low-level effect primitives: GPU point particles, pooled flash lights,
// ground decals, lightning ribbons, shockwaves and timed mesh effects.
import { PERF } from './perf.js';
import { muOn, LOWGRAV } from './mutators.js';
import * as THREE from 'three';
import { Ballistics } from './ballistics.js';
import { PlasmaShots } from './plasmashot.js';
import * as TX from './textures.js';
const DECAL_CAP = 90; // ground marks alive at once on the top tier (fewer on lower tiers): see decal()

const VERT = /* glsl */ `
attribute vec4 aColor;
attribute float aSize;
attribute float aRot;
varying vec4 vColor;
varying float vRot;
varying float vFog;
uniform float uScale;
uniform vec2 uNear;
uniform float uFogDensity;
void main() {
  vColor = aColor;
  vRot = aRot;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float d = -mv.z;
  float ps = aSize * uScale / max(d, 0.1);
  gl_PointSize = min(ps, 420.0);
  float f = uFogDensity * d;
  vFog = 1.0 - exp(-f * f);
  // Fade particles that are about to hit the camera so they never fill the screen.
  // (2026-11-12: a cloud or blast right on the camera washed the whole screen white-green. A puff now fades out from 4 m in, and any
  // puff that would cover a big part of the screen is thinned in step with its size.)
  vFog = 1.0 - (1.0 - vFog) * smoothstep(uNear.x, uNear.y, d) * (1.0 - 0.85 * smoothstep(160.0, 420.0, ps));
  gl_Position = projectionMatrix * mv;
}`;

const FRAG = /* glsl */ `
uniform sampler2D map;
varying vec4 vColor;
varying float vRot;
varying float vFog;
void main() {
  vec2 uv = gl_PointCoord - 0.5;
  float c = cos(vRot), s = sin(vRot);
  uv = mat2(c, -s, s, c) * uv + 0.5;
  vec4 t = texture2D(map, uv);
  float a = vColor.a * t.a * (1.0 - vFog);
  if (a < 0.003) discard;
  gl_FragColor = vec4(vColor.rgb * t.rgb, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export const STREAK_LIFE = 10 / 60 + 1e-4; /* (the hit streak's drops: 10 frames; the odd fraction lets a test find them) */
export class ParticleSystem {
  constructor(scene, { texture, max = 2000, additive = true, name = '', near = [0.6, 4.0] }) { /* (near: a particle fades out between these two distances from the eye, so a cloud never fills the screen) */
    this.max = max;
    this.count = 0;
    this.name = name;
    const f = (n) => new Float32Array(max * n);
    this.pos = f(3); this.vel = f(3); this.c0 = f(4); this.c1 = f(4);
    this.age = f(1); this.life = f(1); this.s0 = f(1); this.s1 = f(1);
    this.rot = f(1); this.rotV = f(1); this.grav = f(1); this.drag = f(1); this.turb = f(1);
    this.geo = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(f(3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.BufferAttribute(f(4), 4).setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.BufferAttribute(f(1), 1).setUsage(THREE.DynamicDrawUsage);
    this.aRot = new THREE.BufferAttribute(f(1), 1).setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('position', this.aPos);
    this.geo.setAttribute('aColor', this.aCol);
    this.geo.setAttribute('aSize', this.aSize);
    this.geo.setAttribute('aRot', this.aRot);
    this.geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: texture }, uScale: { value: 600 }, uFogDensity: { value: 0.01 }, uNear: { value: new THREE.Vector2(near[0], near[1]) } },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 3 : 2;
    scene.add(this.points);
    this.budget = 1;
  }

  // o: {p:[x,y,z], v:[x,y,z], life, s0, s1, c0:[r,g,b,a], c1, g, drag, rot, rotV, turb}
  emit(o) {
    if (this.count >= this.max) return;
    if (PERF.fx < 1 && Math.random() > PERF.fx) return; // the frame governor thins particles on slow machines
    const i = this.count++;
    const i3 = i * 3, i4 = i * 4;
    this.pos[i3] = o.p[0]; this.pos[i3 + 1] = o.p[1]; this.pos[i3 + 2] = o.p[2];
    const v = o.v || [0, 0, 0];
    this.vel[i3] = v[0]; this.vel[i3 + 1] = this.maxUp != null ? Math.min(v[1], this.maxUp, Math.hypot(v[0], v[2]) * 0.58) : v[1]; /* (and never more than 30 degrees above level) */ this.vel[i3 + 2] = v[2];
    const c0 = o.c0 || [1, 1, 1, 1], c1 = o.c1 || [c0[0], c0[1], c0[2], 0];
    for (let k = 0; k < 4; k++) { this.c0[i4 + k] = c0[k]; this.c1[i4 + k] = c1[k]; }
    this.life[i] = o.life || 1; this.age[i] = (o.t0 || 0) * this.life[i]; /* (t0: born part-way through its life, so it is at full strength on its first frame instead of fading in) */
    this.s0[i] = o.s0 ?? 1; this.s1[i] = o.s1 ?? this.s0[i];
    this.rot[i] = o.rot ?? Math.random() * 6.28; this.rotV[i] = o.rotV ?? 0;
    this.grav[i] = this.minG != null ? Math.max(this.minG, o.g ?? 0) : o.g ?? 0; this.drag[i] = this.maxDrag != null ? Math.min(this.maxDrag, o.drag ?? 0) : o.drag ?? 0; if (this.varyS) { const k = 0.45 + Math.random() * Math.random() * 1.15; this.s0[i] = (o.s0 ?? 1) * k; this.s1[i] = (o.s1 ?? (o.s0 ?? 1)) * k; } this.turb[i] = o.turb ?? 0;
  }

  kill(i) {
    const last = --this.count;
    if (i === last) return;
    const cp = (arr, n) => { for (let k = 0; k < n; k++) arr[i * n + k] = arr[last * n + k]; };
    cp(this.pos, 3); cp(this.vel, 3); cp(this.c0, 4); cp(this.c1, 4);
    cp(this.age, 1); cp(this.life, 1); cp(this.s0, 1); cp(this.s1, 1);
    cp(this.rot, 1); cp(this.rotV, 1); cp(this.grav, 1); cp(this.drag, 1); cp(this.turb, 1);
  }

  update(dt, time) {
    const P = this.aPos.array, C = this.aCol.array, S = this.aSize.array, R = this.aRot.array, AC = this.alignCam; let rx = 0, ry = 0, rz = 0, ux = 0, uy = 0, uz = 0; if (AC) { const e = AC.matrixWorld.elements; rx = e[0]; ry = e[1]; rz = e[2]; ux = e[4]; uy = e[5]; uz = e[6]; }
    for (let i = 0; i < this.count; i++) {
      this.age[i] += dt;
      if (this.age[i] >= this.life[i]) { this.kill(i); i--; continue; }
      const i3 = i * 3, i4 = i * 4;
      const t = this.age[i] / this.life[i];
      const dr = Math.max(0, 1 - this.drag[i] * dt);
      this.vel[i3 + 1] -= this.grav[i] * dt;
      const tb = this.turb[i];
      if (tb) {
        this.vel[i3] += Math.sin(time * 7 + i * 1.7) * tb * dt;
        this.vel[i3 + 2] += Math.cos(time * 6 + i * 2.3) * tb * dt;
      }
      this.vel[i3] *= dr; this.vel[i3 + 1] *= dr; this.vel[i3 + 2] *= dr;
      this.pos[i3] += this.vel[i3] * dt; this.pos[i3 + 1] += this.vel[i3 + 1] * dt; this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      this.rot[i] += this.rotV[i] * dt;
      P[i3] = this.pos[i3]; P[i3 + 1] = this.pos[i3 + 1]; P[i3 + 2] = this.pos[i3 + 2];
      const fadeIn = Math.min(1, t * 10);
      for (let k = 0; k < 4; k++) C[i4 + k] = this.c0[i4 + k] + (this.c1[i4 + k] - this.c0[i4 + k]) * t;
      C[i4 + 3] *= fadeIn;
      S[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * t;
      R[i] = AC ? Math.atan2(-(this.vel[i3] * rx + this.vel[i3 + 1] * ry + this.vel[i3 + 2] * rz), -(this.vel[i3] * ux + this.vel[i3 + 1] * uy + this.vel[i3 + 2] * uz)) : this.rot[i];
    }
    this.geo.setDrawRange(0, this.count);
    this.aPos.needsUpdate = this.aCol.needsUpdate = this.aSize.needsUpdate = this.aRot.needsUpdate = true;
    this.aPos.updateRanges && (this.aPos.clearUpdateRanges(), this.aPos.addUpdateRange(0, this.count * 3));
    this.aCol.updateRanges && (this.aCol.clearUpdateRanges(), this.aCol.addUpdateRange(0, this.count * 4));
    this.aSize.updateRanges && (this.aSize.clearUpdateRanges(), this.aSize.addUpdateRange(0, this.count));
    this.aRot.updateRanges && (this.aRot.clearUpdateRanges(), this.aRot.addUpdateRange(0, this.count));
  }

  clear() { this.count = 0; }
}

const rnd = (a, b) => a + Math.random() * (b - a);
const rv = (s) => [rnd(-s, s), rnd(-s, s), rnd(-s, s)];

const SWIPE_LIFE = 0.24, SWIPE_MAX = 40, BEAM_N = 12;
const _WHITE = [1, 1, 1];
const _sw1 = new THREE.Vector3(), _sw2 = new THREE.Vector3(), _sw3 = new THREE.Vector3(), _sw4 = new THREE.Vector3(), _sw5 = new THREE.Vector3(); /* swipe trail scratch vectors */

const PARRY_FLASH = globalThis.__parryFlash ?? 0.45;
export class FX {
  constructor(scene, camera, quality) {
    this.scene = scene;
    this.camera = camera;
    this.time = 0;
    this.q = quality; // 0 low, 1 medium, 2 high
    const mul = [0.4, 0.7, 1][quality];
    this.mul = mul;
    this.fire = new ParticleSystem(scene, { texture: TX.flameSprite(), max: Math.floor(5000 * mul), additive: true, name: 'fire' });
    this.smoke = new ParticleSystem(scene, { texture: TX.smokeSprite(), max: Math.floor(2500 * mul), additive: false, name: 'smoke' });
    this.glow = new ParticleSystem(scene, { texture: TX.glowSprite(), max: Math.floor(3000 * mul), additive: true, name: 'glow' });
    this.spark = new ParticleSystem(scene, { texture: TX.sparkSprite(), max: Math.floor(4000 * mul), additive: true, name: 'spark' });
    this.shard = new ParticleSystem(scene, { texture: TX.shardSprite(), max: Math.floor(2000 * mul), additive: true, name: 'shard' });
    this.debris = new ParticleSystem(scene, { texture: TX.debrisSprite(), max: Math.floor(1500 * mul), additive: false, name: 'debris' });
    this.streak = new ParticleSystem(scene, { texture: TX.streakSprite(), max: Math.floor(1500 * mul), additive: true, name: 'streak' });
    this.plus = new ParticleSystem(scene, { texture: TX.plusSprite(), max: Math.floor(600 * mul) + 100, additive: true, name: 'plus' });
    /* blood at arm's length (critic round 5: no blood showed on the contact frame, because every particle fades out inside 4 m of the eye):
       two small pools of their own for the burst where a blade lands, drawn right up to 0.9 m from the eye */
    this.gout = new ParticleSystem(scene, { texture: TX.smokeSprite(), max: 160, additive: false, name: 'gout', near: [0.3, 0.9] });
    this.gdrop = new ParticleSystem(scene, { texture: TX.dropSprite(), max: 400, additive: false, name: 'gdrop', near: [0.3, 0.9] }); this.gdrop.alignCam = camera; this.gdrop.maxUp = -4.5; /* (critic review 44: every drop leaves downward faster than a struck body falls, so none is left above its shoulder) */ this.gdrop.varyShape = true; this.gout.maxUp = -3; /* (critic review 28: every drop leaves the wound falling; a wound at head height, above your eye, put level drops above the heads behind it) */ this.gdrop.minG = 18; this.gdrop.maxDrag = 0.25; this.gdrop.varyS = true; this.gout.minG = 18; this.gout.maxDrag = 0.25; /* (critic review 26: blood falls at full gravity once it leaves the wound, and drops vary in size; drag had held clusters hanging at head height) */ /* (critic review 24: blood no longer rises into the sky; at most about 2-4 cm up before it falls) */ /* (stretched drops, turned along their flight on screen: critic review 19) */
    this.gspark = new ParticleSystem(scene, { texture: TX.sparkSprite(), max: 240, additive: true, name: 'gspark', near: [0.12, 0.3] }); /* (critic review 12: a parry's crossing point is 0.7-1 m from the eye, where the old fade had already dimmed its flash) */
    this.systems = [this.smoke, this.debris, this.fire, this.glow, this.spark, this.shard, this.streak, this.plus, this.gout, this.gdrop, this.gspark];

    // Fixed light pool: a constant light count avoids shader recompiles.
    this.lights = [];
    for (let i = 0; i < 8; i++) {
      const l = new THREE.PointLight(0xffffff, 0, 10, 2);
      l.userData = { life: 0, max: 1, peak: 0, owner: null };
      scene.add(l);
      this.lights.push(l);
    }
    this.effects = [];
    this.swipes = new Map(); this.swipeFree = []; // blade swipe trails (see swipe())
    this.beams = new Map(); this.beamFree = [[], []]; // beam ribbons (see beam()): normal-blend and additive pools
    this.decalGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.boltTex = TX.boltTexture();
    this.heightAt = () => 0;
    this.ball = new Ballistics(scene, camera); // tracer rounds and muzzle flashes (ballistics.js)
    this.plasma = new PlasmaShots(scene); // the Alien Blaster's flying purple blasts (plasmashot.js)
    this.plasma.onLand = (p) => this.plasmaBurst([p.x, p.y, p.z]);
  }

  setScale(px) { for (const s of this.systems) s.mat.uniforms.uScale.value = px; }
  setFog(d) { for (const s of this.systems) s.mat.uniforms.uFogDensity.value = d; }
  n(count) { return Math.max(1, Math.round(count * this.mul)); }

  update(dt) {
    this.time += dt;
    for (const s of this.systems) s.update(dt, this.time);
    this.ball.update(dt);
    this.plasma.update(dt);
    for (const l of this.lights) {
      const u = l.userData;
      if (u.owner) continue;
      if (u.life > 0) {
        u.life -= dt;
        const t = Math.max(0, u.life / u.max);
        l.intensity = u.peak * t * t;
      } else l.intensity = 0;
    }
    this.updateSwipes();
    this.updateBeams();
    for (let i = 0; i < this.effects.length; i++) {
      const e = this.effects[i];
      e.t += dt;
      const alive = e.update(dt, e.t) !== false && e.t < (e.dur ?? 1e9);
      if (!alive) {
        e.dispose && e.dispose();
        this.effects.splice(i, 1);
        i--;
      }
    }
  }

  clearAll() {
    for (const s of this.systems) s.clear();
    for (const [k, sw] of this.swipes) { sw.pts.length = 0; sw.mesh.visible = false; this.swipeFree.push(sw); }
    this.swipes.clear();
    for (const [, b] of this.beams) { b.mesh.visible = false; this.beamFree[b.add ? 1 : 0].push(b); }
    this.beams.clear();
    for (const e of this.effects) e.dispose && e.dispose();
    this.effects = [];
    for (const l of this.lights) { l.userData.owner = null; l.userData.life = 0; l.intensity = 0; }
  }

  add(effect) { effect.t = 0; this.effects.push(effect); return effect; }

  flash(p, color, intensity = 30, dur = 0.25, dist = 14) {
    let best = null;
    for (const l of this.lights) {
      if (l.userData.owner) continue;
      if (!best || l.userData.life < best.userData.life) best = l;
    }
    if (!best) return;
    best.position.set(p[0], p[1], p[2]);
    best.color.set(color);
    best.distance = dist;
    best.userData.life = best.userData.max = dur;
    best.userData.peak = intensity;
    best.intensity = intensity;
  }

  // A light that follows something until released.
  holdLight(owner, color, intensity, dist) {
    const l = this.lights.find((x) => !x.userData.owner && x.userData.life <= 0) || this.lights.find((x) => !x.userData.owner);
    if (!l) return null;
    l.userData.owner = owner;
    l.color.set(color);
    l.intensity = intensity;
    l.distance = dist;
    return l;
  }
  releaseLight(l) { if (l) { l.userData.owner = null; l.userData.life = 0; l.intensity = 0; } }

  decal(p, tex, size, dur, { color = 0xffffff, additive = false, opacity = 1, rot = Math.random() * 6.28, grow = 0, lit = false } = {}) {
    const m = new (lit ? THREE.MeshLambertMaterial : THREE.MeshBasicMaterial)({ /* (lit: takes the sun and the shade like the ground under it, so blood does not glow like paint) */
      map: tex, color, transparent: true, depthWrite: false, opacity,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    });
    const mesh = new THREE.Mesh(this.decalGeo, m);
    mesh.position.set(p[0], this.heightAt(p[0], p[2]) + 0.12, p[2]);
    mesh.rotation.y = rot;
    mesh.scale.set(size, 1, size);
    mesh.renderOrder = 1;
    this.scene.add(mesh);
    const e = this.add({
      dur, mesh,
      update: (dt, t) => {
        if (e.out != null) { e.out -= dt; m.opacity = e.o0 * Math.max(0, e.out / 0.6); return e.out > 0; } /* (retired early: fades out over 0.6 s) */
        const k = t / dur;
        m.opacity = opacity * (k > 0.7 ? (1 - k) / 0.3 : 1);
        if (grow) { const s = size * (1 + grow * Math.min(1, t * 4)); mesh.scale.set(s, 1, s); }
      },
      dispose: () => { this.scene.remove(mesh); m.dispose(); e.dead = true; },
    });
    /* At most DECAL_CAP marks on the ground at once (fps-wip 2026-11-30): every one is its own draw call, and a crowd beating on you left
       1,800 of them alive, doubling the frame's draw calls. Past the cap the oldest fades out early. */
    const q = this._dq || (this._dq = []); q.push(e);
    let i = 0; while (i < q.length && q[i].dead) i++; if (i) q.splice(0, i);
    let live = 0; for (const x of q) if (!x.dead && x.out == null) live++;
    const cap = Math.round(DECAL_CAP * Math.max(0.4, PERF.fx || 1));
    for (let j = 0; live > cap && j < q.length; j++) { const x = q[j]; if (!x.dead && x.out == null) { x.o0 = x.mesh.material.opacity; x.out = 0.6; live--; } }
    if (q.length > cap * 3) this._dq = q.filter((x) => !x.dead);
    return e;
  }

  shockwave(p, radius, color, dur = 0.5, y = 0.3) {
    const geo = new THREE.RingGeometry(0.7, 1, 48).rotateX(-Math.PI / 2);
    const m = new THREE.MeshBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(p[0], (p[1] ?? this.heightAt(p[0], p[2])) + y, p[2]);
    this.scene.add(mesh);
    this.add({
      dur,
      update: (dt, t) => {
        const k = t / dur;
        const s = 0.5 + radius * (1 - Math.pow(1 - k, 3));
        mesh.scale.set(s, 1, s);
        m.opacity = (1 - k) * 0.9;
      },
      dispose: () => { this.scene.remove(mesh); geo.dispose(); m.dispose(); },
    });
  }

  // Jagged lightning between two points, re-forked every few frames.
  bolt(a, b, { width = 0.5, dur = 0.25, color = 0xaaccff, jag = 0.18, branches = 2 } = {}) {
    const segs = 18;
    const maxPts = (segs + 1) * (1 + branches);
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(maxPts * 2 * 3);
    const uv = new Float32Array(maxPts * 2 * 2);
    const idx = [];
    for (let s = 0; s < 1 + branches; s++) {
      for (let i = 0; i < segs; i++) {
        const base = (s * (segs + 1) + i) * 2;
        idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
      }
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    const m = new THREE.MeshBasicMaterial({ map: this.boltTex, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, m);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
    const len = A.distanceTo(B);
    const tmp = new THREE.Vector3(), dir = new THREE.Vector3(), side = new THREE.Vector3(), cam = new THREE.Vector3();
    let paths = [];
    const fork = () => {
      paths = [];
      const main = [];
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const off = Math.sin(t * Math.PI) * len * jag;
        main.push(new THREE.Vector3().lerpVectors(A, B, t).add(new THREE.Vector3(rnd(-off, off), rnd(-off, off), rnd(-off, off))));
      }
      main[0].copy(A); main[segs].copy(B);
      paths.push({ pts: main, w: width });
      for (let k = 0; k < branches; k++) {
        const st = main[Math.floor(rnd(3, segs - 4))];
        const end = st.clone().add(new THREE.Vector3(rnd(-1, 1), rnd(-1, 0.3), rnd(-1, 1)).multiplyScalar(len * 0.35));
        const br = [];
        for (let i = 0; i <= segs; i++) {
          const t = i / segs;
          const off = Math.sin(t * Math.PI) * len * jag * 0.4;
          br.push(new THREE.Vector3().lerpVectors(st, end, t).add(new THREE.Vector3(rnd(-off, off), rnd(-off, off), rnd(-off, off))));
        }
        paths.push({ pts: br, w: width * 0.45 });
      }
    };
    const build = () => {
      this.camera.getWorldPosition(cam);
      let o = 0;
      for (let s = 0; s < 1 + branches; s++) {
        const path = paths[s];
        for (let i = 0; i <= segs; i++) {
          const p = path ? path.pts[i] : A;
          const w = path ? path.w * (s ? 1 - i / segs : 1) : 0;
          const q = path ? path.pts[Math.min(segs, i + 1)] : B;
          const r = path ? path.pts[Math.max(0, i - 1)] : A;
          dir.subVectors(q, r).normalize();
          tmp.subVectors(cam, p).normalize();
          side.crossVectors(dir, tmp).normalize().multiplyScalar(w);
          pos[o * 3] = p.x + side.x; pos[o * 3 + 1] = p.y + side.y; pos[o * 3 + 2] = p.z + side.z;
          uv[o * 2] = i / segs; uv[o * 2 + 1] = 0; o++;
          pos[o * 3] = p.x - side.x; pos[o * 3 + 1] = p.y - side.y; pos[o * 3 + 2] = p.z - side.z;
          uv[o * 2] = i / segs; uv[o * 2 + 1] = 1; o++;
        }
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.uv.needsUpdate = true;
    };
    fork();
    build();
    let since = 0;
    this.add({
      dur,
      update: (dt, t) => {
        since += dt;
        if (since > 0.05) { since = 0; fork(); }
        build();
        m.opacity = Math.random() > 0.15 ? 1 - t / dur * 0.6 : 0.2;
      },
      dispose: () => { this.scene.remove(mesh); geo.dispose(); m.dispose(); },
    });
  }

  // ---------- Swipe trails ----------
  // A blade traces a glowing ribbon between its base point `b` and tip `t` (world space) as it cuts. Call every frame
  // the blade is moving, with a stable `key` per blade, the swing's progress `ph` and an opacity scale `k`; `c` is the wearer's position, used to keep fast swings round
  // between frames. A new swing (a gap of more than 0.12 s) starts a fresh ribbon; it fades over SWIPE_LIFE.
  swipe(key, b, t, c, ph = 0, k = 1, color = [0.62, 0.84, 1], life = SWIPE_LIFE) {
    let s = this.swipes.get(key);
    if (!s) { s = this.swipeFree.pop() || this.makeSwipe(); s.pts.length = 0; this.swipes.set(key, s); }
    if (k < 0.9 && k > 0.6) { s.pts.length = 0; return; } /* (first person, k 0.75-0.8: no ribbon off the blade any more; game.js draws the tip trail instead, see tipTrail) */
    s.tip = false; s.color = color; s.k = k; s.life = life; /* (first person passes a shorter life: the ribbon is gone with the blade, not left across the view) */
    const last = s.pts[s.pts.length - 1], back = ph < (s.ph || 0); // the swing's progress ph (0..1) running backwards means a new swing
    s.ph = ph;
    if (!last || back || this.time - last.at > 0.12) { s.pts.length = 0; s.pts.push({ b: b.clone(), t: t.clone(), at: this.time, w: 0 }); return; }
    /* How much of this step really sweeps a surface (critic rule 9): the tip's travel across the blade, not along it. A blade sliding
       along its own length (an overhead or chop seen end-on) sweeps nothing, so that stretch of ribbon fades instead of collapsing to a streak. */
    const ax = _sw1.subVectors(t, b), aL = ax.length(), mv = _sw2.subVectors(t, last.t), mL = mv.length();
    const across = aL > 1e-5 && mL > 1e-5 ? Math.sqrt(Math.max(0, 1 - Math.pow(ax.dot(mv) / (aL * mL), 2))) : 0, w = THREE.MathUtils.smoothstep(across, 0.2, 0.5);
    const polar = (p) => ({ r: Math.hypot(p.x - c.x, p.z - c.z), a: Math.atan2(p.x - c.x, p.z - c.z), y: p.y });
    const lb = polar(last.b), lt = polar(last.t), nb = polar(b), nt = polar(t);
    const turn = (p0, p1) => { const d = p1.a - p0.a; return Math.atan2(Math.sin(d), Math.cos(d)); };
    const n = Math.min(10, Math.max(1, Math.ceil(Math.abs(turn(lt, nt)) / 0.1)));
    const mk = (p0, p1, k) => { const a = p0.a + turn(p0, p1) * k, r = p0.r + (p1.r - p0.r) * k; return new THREE.Vector3(c.x + Math.sin(a) * r, p0.y + (p1.y - p0.y) * k, c.z + Math.cos(a) * r); };
    /* in first person (k < 0.9) the blade turns about the shoulder, not the body's centre: the in-betweens go straight from sample to sample, so the
       ribbon's leading edge stays locked on the tip and never bows off it */
    const fpv = k < 0.9;
    for (let i = 1; i <= n; i++) { const u = i / n; s.pts.push({ b: fpv ? last.b.clone().lerp(b, u) : mk(lb, nb, u), t: fpv ? last.t.clone().lerp(t, u) : mk(lt, nt, u), at: last.at + (this.time - last.at) * u, w: (last.w ?? w) + (w - (last.w ?? w)) * u }); }
    s.pts[s.pts.length - 1].b.copy(b); s.pts[s.pts.length - 1].t.copy(t);
    if (s.pts.length > SWIPE_MAX) s.pts.splice(0, s.pts.length - SWIPE_MAX);
  }

  /* The first-person tip trail (critic round 5): a thin line along the path the blade's TIP has taken over the last 4 frames, turned to face
     the eye, so a blade that is edge-on and a few pixels wide still reads as it cuts. p = the tip in the world, once a frame while the cut is
     under way, taken after the camera is placed. Additive, at most 30% white at its head and nothing at its tail: never a band. */
  tipTrail(p, gone) {
    let s = this.swipes.get('__tip');
    if (gone) { if (s) s.pts.length = 0; return; } /* (the tip has left the view: what is left of its line goes with it; lingering for 6 frames with no weapon in sight, it read as the weapon itself gone thin and pale: critic review 8, Lucille overhead f26-30) */
    if (!s) { s = this.swipeFree.pop() || this.makeSwipe(); s.pts.length = 0; this.swipes.set('__tip', s); }
    s.tip = true; s.k = 1; s.life = 6 / 60; s.color = _WHITE;
    const n = s.pts.length, last = s.pts[n - 1]; if (last && this.time - last.at > 0.05) s.pts.length = 0;
    /* (critic review 6: the line was 1 pixel wide and kinked at every frame. Three in-between points are laid on a curve through the last three tips, so the ribbon bends smoothly) */
    if (last && s.pts.length) { const prev = [...s.pts].reverse().find((q) => q.key && q !== last) || last, a = prev.t, b = last.t;
      for (let k = 1; k <= 3; k++) { const u = k / 4, m = b.clone().lerp(p, u); if (prev !== last) m.addScaledVector(b.clone().multiplyScalar(2).sub(a).sub(p), -0.5 * u * (1 - u)); s.pts.push({ b: m, t: m, at: last.at + (this.time - last.at) * u, w: 1 }); } }
    s.pts.push({ b: p.clone(), t: p.clone(), at: this.time, w: 1, key: 1 }); if (s.pts.length > SWIPE_MAX) s.pts.splice(0, s.pts.length - SWIPE_MAX);
  }

  makeSwipe() {
    const geo = new THREE.BufferGeometry(), V = SWIPE_MAX * 3, ix = new Uint16Array((SWIPE_MAX - 1) * 12);
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(V * 3), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(V * 4), 4));
    // Rows of three vertices per sample (base, near-tip, tip): two quads between neighbouring samples.
    for (let i = 0; i < SWIPE_MAX - 1; i++) for (let r = 0; r < 2; r++) {
      const a = i * 3 + r, b = a + 3, o = (i * 2 + r) * 6;
      ix.set([a, a + 1, b, a + 1, b + 1, b], o);
    }
    geo.setIndex(new THREE.BufferAttribute(ix, 1));
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false; mesh.renderOrder = 6; mesh.visible = false;
    this.scene.add(mesh);
    return { mesh, geo, pts: [], color: [1, 1, 1] };
  }

  /* how squarely the ribbon faces the eye at sample i: seen edge-on a ribbon draws as a thin streak, so it fades out there (critic rule 9) */
  swipeFacing(pts, i) {
    const q = pts[i]; let o = null; for (let j = i - 1; j >= 0 && !o; j--) if (pts[j].t.distanceToSquared(q.t) > 1e-6) o = pts[j]; for (let j = i + 1; j < pts.length && !o; j++) if (pts[j].t.distanceToSquared(q.t) > 1e-6) o = pts[j]; if (!o) return 1; /* (the nearest sample that has really moved: the leading edge is judged too, never dropped) */
    const ax = _sw1.subVectors(q.t, q.b), mv = _sw2.subVectors(q.t, o.t).add(_sw3.subVectors(q.b, o.b)).multiplyScalar(0.5), n = _sw3.crossVectors(ax, mv), nL = n.length(); if (nL < 1e-9) return 1;
    const v = _sw4.copy(q.t).lerp(q.b, 0.5).sub(this.camera.getWorldPosition(_sw5)).normalize(); /* (seen from the eye at the middle of the blade, where the ribbon is drawn largest) */
    return THREE.MathUtils.smoothstep(Math.abs(n.dot(v)) / nL, 0.06, 0.22);
  }

  updateSwipes() {
    if (this.noSwipe) { for (const s of this.swipes.values()) { s.pts.length = 0; s.mesh.visible = false; } return; } /* (critic review 11: through the eyes no trail is drawn from the frame of a perfect parry to 4 frames after it; a grey wedge of the attacker's swing still lay over the parry frame) */
    for (const [key, s] of this.swipes) {
      const pts = s.pts;
      const fp = !!s.tip, fv = !!this.fpView, life = fp ? 3 / 60 : fv ? Math.min(3 / 60 + 1e-3, s.life || SWIPE_LIFE) : (s.life || SWIPE_LIFE); /* (critic review 11, through the player's eyes: every trail lasts 3 frames, is at most a quarter opaque and 8% of the view wide, and none is drawn within 1.5 m of the camera. Enemies' ribbons hung as flat see-through triangles over half the view) */ /* (first person: gone within 4 frames; the player passes k 0.75-0.8 through the eyes, 1-1.25 from outside, enemies 0.42) */
      while (pts.length && this.time - pts[0].at > life) pts.shift();
      if (pts.length && this.time - pts[pts.length - 1].at > 0.09) pts.length = 0; /* (the blade stopped cutting: its trail goes with it, never left hanging in the air as a streak; critic rule 9) */
      if (pts.length < 2) {
        s.mesh.visible = false;
        if (!pts.length) { this.swipes.delete(key); this.swipeFree.push(s); }
        continue;
      }
      const P = s.geo.attributes.position, C = s.geo.attributes.color, col = fp ? _WHITE : s.color; /* (first person: a thin additive white streak, critic round 4; it read as a grey glass wedge) */
      { const want = fp ? THREE.AdditiveBlending : THREE.NormalBlending; if (s.mesh.material.blending !== want) { s.mesh.material.blending = want; s.mesh.material.needsUpdate = true; } }
      for (let i = 0; i < pts.length; i++) {
        const q = pts[i]; let f = Math.pow(Math.max(0, 1 - (this.time - q.at) / life), 1.6) * (q.w ?? 1) * this.swipeFacing(pts, i);
        /* first person: only the last fifth of the blade leaves a streak, at most 15% opaque, tapering in from its old end, and none in the
           bottom fifth of the screen (where it lay across the view as a cream band, critic round 3) */
        let rows;
        if (fp) { /* First person (critic round 5): a thin line along the path the TIP has just taken, 4 frames long, turned to face the eye so it shows
             even when the blade itself is edge-on and a few pixels wide. Additive, at most 30% white at its head, fading to nothing at its tail:
             never a band. (It was a strip of the blade's own surface, which vanished exactly when the blade was edge-on.) */
          f = Math.pow(Math.max(0, 1 - (this.time - q.at) / life), 1.2) * Math.min(1, (i / Math.max(1, pts.length - 1)) * 1.5);
          const cp = this.camera.getWorldPosition(_sw5), tan = _sw1.subVectors(pts[Math.min(pts.length - 1, i + 1)].t, pts[Math.max(0, i - 1)].t), view = _sw2.subVectors(q.t, cp), n = _sw3.crossVectors(tan, view), nL = n.length();
          if (nL < 1e-9) f = 0; else n.multiplyScalar(0.012 * view.length() / nL); /* (a soft ribbon about 2% of the view's height across, brightest along its middle and clear at both edges) */
          rows = [[q.t.clone().sub(n), 0], [q.t, 0.22], [q.t.clone().add(n), 0]];
        } else if (fv) { const cd = q.t.distanceTo(this.camera.getWorldPosition(_sw5)), len = q.t.distanceTo(q.b), mx = 0.2 * cd, bb = len > mx ? q.t.clone().lerp(q.b, mx / len) : q.b; if (cd < 1.5 || q.b.distanceTo(_sw5) < 1.5) f = 0; rows = [[bb, 0.05], [q.t.clone().lerp(bb, 0.12), 0.35], [q.t, 0.9]]; }
        else rows = [[q.b, 0.05], [q.t.clone().lerp(q.b, 0.12), 0.35], [q.t, 0.9]];
        for (let r = 0; r < 3; r++) {
          const v = i * 3 + r;
          P.setXYZ(v, rows[r][0].x, rows[r][0].y, rows[r][0].z);
          C.setXYZW(v, col[0], col[1], col[2], fv ? Math.min(0.25, rows[r][1] * f * (fp ? 1 : (s.k ?? 1))) : rows[r][1] * f * (fp ? 1 : (s.k ?? 1)));
        }
      }
      P.needsUpdate = C.needsUpdate = true;
      s.geo.setDrawRange(0, (pts.length - 1) * 12);
      s.mesh.visible = true;
    }
  }

  // Flaming Weapons: a burning round. Fire licks along the first stretch of its path and bursts where it lands.
  fireShot(a, b, light = false) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dx, dy, dz) || 1, n = this.n(light ? 4 : 8), R = (p, q) => p + Math.random() * (q - p);
    for (let i = 0; i < n; i++) { const d = Math.min(L, 1.2 + (i / n) * Math.min(L, 26) + R(0, 1.5)), k = d / L;
      this.fire.emit({ p: [a[0] + dx * k + R(-0.05, 0.05), a[1] + dy * k + R(-0.05, 0.05), a[2] + dz * k + R(-0.05, 0.05)], v: [dx / L * 5 + R(-0.4, 0.4), R(0.4, 1.4), dz / L * 5 + R(-0.4, 0.4)], life: R(0.22, 0.45), s0: R(0.16, 0.3), s1: 0.04, c0: [1, 0.55, 0.14, 0.85], c1: [0.9, 0.16, 0.02, 0] }); }
    for (let i = 0; i < this.n(light ? 3 : 6); i++) this.fire.emit({ p: [b[0] + R(-0.12, 0.12), b[1] + R(-0.05, 0.15), b[2] + R(-0.12, 0.12)], v: [R(-1, 1), R(1, 2.6), R(-1, 1)], life: R(0.3, 0.6), s0: R(0.3, 0.5), s1: 0.06, c0: [1, 0.6, 0.16, 0.9], c1: [0.9, 0.16, 0.02, 0] });
    for (let i = 0; i < this.n(3); i++) this.spark.emit({ p: [b[0], b[1], b[2]], v: [R(-3, 3), R(1.5, 4.5), R(-3, 3)], life: R(0.35, 0.8), s0: 0.07, s1: 0.01, c0: [1, 0.6, 0.15, 1], c1: [0.9, 0.15, 0, 0], g: 6 });
  }
  // The Alien Blaster: a medium dark purple blast that flies to the hit, a lighter purple trail behind it.
  blast(a, b, size = 1.35) {
    this.plasma.shot(a, b, size);
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dx, dy, dz) || 1;
    this.glow.emit({ p: [a[0] + dx / L * 0.3, a[1] + dy / L * 0.3, a[2] + dz / L * 0.3], life: 0.09, s0: 0.55, s1: 0.15, c0: [0.62, 0.42, 1, 0.85], c1: [0.3, 0.1, 0.7, 0] }); /* a quick violet bloom at the muzzle */
  }
  plasmaBurst(p, k = 1) {
    this.glow.emit({ p, life: 0.16, s0: 0.5 * k, s1: 1.3 * k, c0: [0.5, 0.3, 0.95, 0.8], c1: [0.2, 0.05, 0.5, 0] });
    for (let i = 0; i < this.n(7); i++) this.spark.emit({ p, v: [(Math.random() - 0.5) * 7 * k, Math.random() * 4 * k, (Math.random() - 0.5) * 7 * k], life: 0.25 + Math.random() * 0.3, s0: 0.09, s1: 0.01, c0: [0.75, 0.55, 1, 1], c1: [0.3, 0.1, 0.7, 0], g: 7 });
  }
  tracer(a, b, color = [1, 0.85, 0.5], beamLen = 0) {
    if (beamLen > 0) { // a short beam: only the stretch just ahead of the muzzle is drawn
      const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1, k = Math.min(1, beamLen / L);
      b = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
      return this.oldTracer(a, b, color);
    }
    // A real round: a thin hot streak that travels from the muzzle to the hit (ballistics.js).
    this.ball.bullet(a, b, color || [1, 0.78, 0.42]);
  }

  // The old glowing-puff tracer, kept for short energy beams (Alien Blaster).
  oldTracer(a, b, color) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const len = Math.hypot(dx, dy, dz) || 1;
    const n = Math.min(16, Math.max(4, Math.floor(len / 3)));
    const rot = Math.atan2(dy, Math.hypot(dx, dz));
    // Bright, fat tracer: a saturated halo with a white-hot core so shots read clearly in any light.
    const hot = color.map((c) => Math.min(1, c * 1.25 + 0.15));
    for (let i = 0; i < n; i++) {
      const t = i / n, p = [a[0] + dx * t, a[1] + dy * t, a[2] + dz * t], v = [dx / len * 30, dy / len * 30, dz / len * 30];
      this.streak.emit({ p, v, life: 0.16, s0: 1.1, s1: 0.4, c0: [...hot, 1], c1: [...color, 0], rot });
      this.streak.emit({ p, v, life: 0.1, s0: 0.5, s1: 0.2, c0: [1, 1, 1, 1], c1: [1, 1, 1, 0], rot });
    }
    // A glowing slug at the muzzle end of the line.
    this.glow.emit({ p: [a[0] + dx / len * 1.2, a[1] + dy / len * 1.2, a[2] + dz / len * 1.2], life: 0.1, s0: 0.7, s1: 0.2, c0: [...hot, 0.9], c1: [...color, 0] });
  }

  // ---------- Beams ----------
  // A camera-facing ribbon from a to b that lives `life` seconds after its last refresh. The Pulse Cannon keeps one
  // key and refreshes it on every pulse (a glowing stream with a rippling core); Laser Vision keeps one per eye; the
  // Web Swing line is a pale normal-blended thread refreshed every frame (`grow` shoots it out, `sag` droops it).
  beam(key, a, b, { color = [0.4, 0.85, 1], core = [1, 1, 1], width = 0.2, life = 0.09, grow = 0, sag = 0, add = true, alpha = 1, ripple = add } = {}) {
    if (a.isVector3) a = [a.x, a.y, a.z];
    if (b.isVector3) b = [b.x, b.y, b.z];
    let s = this.beams.get(key);
    if (!s) { s = this.beamFree[add ? 1 : 0].pop() || this.makeBeam(add); this.beams.set(key, s); s.born = this.time; }
    s.a.set(a[0], a[1], a[2]); s.b.set(b[0], b[1], b[2]);
    s.color = color; s.core = core; s.width = width; s.life = life; s.until = this.time + life; s.grow = grow; s.sag = sag; s.alpha = alpha; s.ripple = ripple; s.add = add;
  }

  makeBeam(add) {
    const geo = new THREE.BufferGeometry(), V = (BEAM_N + 1) * 5, ix = new Uint16Array(BEAM_N * 4 * 6);
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(V * 3), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(V * 4), 4));
    // Five vertices across the ribbon per sample (clear edge, soft shoulder, bright core, shoulder, edge): four quads between neighbours.
    for (let i = 0; i < BEAM_N; i++) for (let r = 0; r < 4; r++) { const p = i * 5 + r, q = p + 5; ix.set([p, p + 1, q, p + 1, q + 1, q], (i * 4 + r) * 6); }
    geo.setIndex(new THREE.BufferAttribute(ix, 1));
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false; mesh.renderOrder = 6; mesh.visible = false;
    this.scene.add(mesh);
    return { mesh, geo, a: new THREE.Vector3(), b: new THREE.Vector3(), born: 0 };
  }

  updateBeams() {
    const cam = this.camera.position, d = (this._bd = this._bd || new THREE.Vector3()), side = (this._bs = this._bs || new THREE.Vector3()), mid = (this._bm = this._bm || new THREE.Vector3());
    const X = [-1, -0.42, 0, 0.42, 1];
    for (const [key, s] of this.beams) {
      const left = s.until - this.time;
      if (left <= 0) { s.mesh.visible = false; this.beams.delete(key); this.beamFree[s.add ? 1 : 0].push(s); continue; }
      const f = s.grow ? Math.min(1, (this.time - s.born) / s.grow) : 1, fade = Math.min(1, left / (s.life * 0.55)) * s.alpha;
      d.subVectors(s.b, s.a);
      const len = d.length() * f;
      if (len < 0.01) { s.mesh.visible = false; continue; }
      d.normalize();
      mid.copy(s.a).addScaledVector(d, len * 0.5).sub(cam);
      side.crossVectors(d, mid).normalize();
      if (side.lengthSq() < 0.5) side.set(0, 1, 0);
      const P = s.geo.attributes.position, C = s.geo.attributes.color, col = s.color, cr = s.core;
      const A = s.add ? [0, 0.5, 1, 0.5, 0] : [0, 0.85, 1, 0.85, 0];
      for (let i = 0; i <= BEAM_N; i++) {
        const t = i / BEAM_N, px = s.a.x + d.x * len * t, py = s.a.y + d.y * len * t - s.sag * len * Math.sin(Math.PI * t), pz = s.a.z + d.z * len * t;
        const w = s.width * (s.add ? 0.5 + 0.5 * t : 1), rip = s.ripple ? 0.78 + 0.22 * Math.sin(this.time * 80 - i * 1.9) : 1;
        for (let r = 0; r < 5; r++) {
          const v = i * 5 + r, c = r === 2 ? cr : col;
          P.setXYZ(v, px + side.x * X[r] * w, py + side.y * X[r] * w, pz + side.z * X[r] * w);
          C.setXYZW(v, c[0], c[1], c[2], A[r] * fade * rip);
        }
      }
      P.needsUpdate = C.needsUpdate = true;
      s.mesh.visible = true;
    }
  }

  // A puff of silk and loose threads: a web line biting into the sky, or snapping free.
  silkPuff(p, k = 1) {
    for (let i = 0; i < this.n(7 * k); i++) {
      const v = rv(5); v[1] = rnd(0.5, 3.5);
      this.streak.emit({ p: [...p], v, life: rnd(0.2, 0.4), s0: 0.55, s1: 0.2, c0: [0.92, 0.95, 1, 0.85], c1: [0.92, 0.95, 1, 0], rot: rnd(0, 6.28), drag: 3 });
    }
    this.smoke.emit({ p: [...p], v: [0, 0.4, 0], life: 0.45, s0: 0.4 * k, s1: 1.3 * k, c0: [0.93, 0.95, 0.98, 0.55], c1: [0.93, 0.95, 0.98, 0] });
  }

  // The Web Swing line: a taut pale thread from the hand to its anchor in the sky, refreshed every frame while the
  // player hangs from it, with a faint knot of silk at the anchor.
  webLine(key, hand, anchor, fp = false) {
    this.beam(key + 'sw', hand, anchor, { color: [0.86, 0.9, 0.96], core: [1, 1, 1], width: fp ? 0.016 : 0.03, life: 0.12, add: false, alpha: 0.9, ripple: false });
    if (Math.random() < 0.5) this.glow.emit({ p: [...anchor], life: 0.12, s0: 0.9, s1: 0.7, c0: [0.92, 0.95, 1, 0.35], c1: [0.92, 0.95, 1, 0] });
  }

  // Laser Vision: a thick red beam from each eye to the same point, white-hot down the middle, with a soft haze
  // around the pair so it reads as one heavy cutting beam rather than two threads.
  laserBeams(eyes, end, key, fp = false, life = 0) {
    for (let i = 0; i < 2; i++) {
      const e = eyes[i] || eyes[0], a = Array.isArray(e) ? e : [e.x, e.y, e.z];
      this.beam(key + (i ? 'lr' : 'll'), a, end, { color: [1, 0.12, 0.08], core: [1, 0.8, 0.72], width: fp ? 0.055 : 0.13, life: life || 0.1, ripple: false });
      this.beam(key + (i ? 'hr' : 'hl'), a, end, { color: [1, 0.15, 0.08], core: [1, 0.3, 0.15], width: fp ? 0.14 : 0.3, life: life || 0.1, ripple: false, alpha: 0.28 });
    }
  }

  // Laser impact: a hot red flash, sparks and a wisp of smoke where the beams burn.
  laserHit(p) {
    this.glow.emit({ p: [...p], life: 0.1, s0: 0.9, s1: 1.6, c0: [1, 0.45, 0.3, 0.9], c1: [1, 0.15, 0.05, 0] });
    for (let i = 0; i < this.n(3); i++) {
      const v = rv(6); v[1] = rnd(1, 4);
      this.spark.emit({ p: [...p], v, life: rnd(0.15, 0.35), s0: 0.2, s1: 0.04, c0: [1, 0.7, 0.4, 1], c1: [1, 0.2, 0.05, 0], g: 10 });
    }
    if (Math.random() < 0.3) this.smoke.emit({ p: [...p], v: [0, 1.2, 0], life: 0.7, s0: 0.3, s1: 0.9, c0: [0.25, 0.22, 0.2, 0.45], c1: [0.2, 0.2, 0.2, 0] });
    this.flash(p, 0xff4a2a, 10, 0.06, 6);
  }

  // Pulse Cannon impact: a hot blue-white flash and sparks.
  pulseHit(p) {
    this.glow.emit({ p: [...p], life: 0.1, s0: 1.3, s1: 2.3, c0: [0.65, 0.95, 1, 0.9], c1: [0.3, 0.8, 1, 0] });
    for (let i = 0; i < this.n(4); i++) {
      const v = rv(7); v[1] = rnd(1, 5);
      this.spark.emit({ p: [...p], v, life: rnd(0.15, 0.35), s0: 0.22, s1: 0.04, c0: [0.65, 0.95, 1, 1], c1: [0.2, 0.6, 1, 0], g: 10 });
    }
  }

  // One pulse of the Pulse Cannon: its own glowing beam instead of a tracer. `key` names the shooter; `life` (seconds)
  // is for effects that arrive less often than the gun fires (teammates).
  shotFx(wp, a, b, key, fp = false, life = 0) {
    this.beam(key + 'p', a, b, { color: [0.3, 0.8, 1], core: [0.9, 1, 1], width: fp ? 0.05 : 0.1, life: life || 0.1 });
  }

  // Pulse Cannon muzzle: a bright blue-white flare and a quick light on the gun.
  pulseMuzzle(p, size = 1) {
    this.glow.emit({ p: [...p], life: 0.07, s0: 1.4 * size, s1: 2.1 * size, c0: [0.7, 0.96, 1, 0.9], c1: [0.3, 0.8, 1, 0] });
    this.flash(p, 0x6fdcff, 16, 0.08, 9);
  }

  // ---------- Composite helpers ----------
  explosion(p, scale = 1, { color = [1, 0.55, 0.15], smoke = true } = {}) {
    const n = this.n(26 * scale);
    for (let i = 0; i < n; i++) {
      const v = rv(6 * scale);
      v[1] = Math.abs(v[1]) * 0.8 + 2;
      const hot = i < n * 0.25;
      this.fire.emit({ p: [p[0] + rnd(-0.5, 0.5) * scale, p[1] + rnd(0, 0.6), p[2] + rnd(-0.5, 0.5) * scale], v, life: rnd(0.35, 0.8), s0: rnd(1.2, 2) * scale, s1: rnd(2.2, 3.4) * scale, c0: hot ? [1, 0.75, 0.4, 0.8] : [1, 0.45, 0.12, 0.6], c1: [color[0] * 0.6, color[1] * 0.12, 0.01, 0], drag: 3, g: -2, rotV: rnd(-2, 2) });
    }
    if (smoke) for (let i = 0; i < this.n(18 * scale); i++) {
      const v = rv(2.5 * scale); v[1] = rnd(1.5, 4);
      this.smoke.emit({ p: [p[0] + rnd(-1, 1) * scale, p[1] + rnd(0, 1), p[2] + rnd(-1, 1) * scale], v, life: rnd(1.4, 2.6), s0: 2 * scale, s1: 6 * scale, c0: [0.09, 0.08, 0.075, 0.85], c1: [0.2, 0.19, 0.18, 0], drag: 1.2, g: -0.6, rotV: rnd(-0.6, 0.6) });
    }
    for (let i = 0; i < this.n(30 * scale); i++) {
      const v = rv(14 * scale); v[1] = Math.abs(v[1]) + 4;
      this.spark.emit({ p: [...p], v, life: rnd(0.4, 1.1), s0: 0.25, s1: 0.05, c0: [1, 0.8, 0.4, 1], c1: [1, 0.3, 0.05, 0], g: 18, drag: 0.6 });
    }
    this.glow.emit({ p: [p[0], p[1] + 0.5, p[2]], life: 0.15, s0: 4 * scale, s1: 7 * scale, c0: [1, 0.6, 0.25, 0.7], c1: [1, 0.3, 0.05, 0] });
    this.flash([p[0], p[1] + 1.5, p[2]], 0xff7a2a, 45 * scale, 0.4, 16 * scale);
  }

  // A visible rocket or grenade. Flies from o along d (rockets speed up from a slow launch, grenades arc under
  // gravity), trails smoke, and when hitTest(pos) says it touched something, or it hits the ground, it blows
  // up with an explosion and calls onExplode(pos) once. Damage and sound belong to the caller.
  projectile(kind, o, d, { speed = 60, hitTest, onExplode, range = 150, size = 2 } = {}) {
    const rocket = kind === 'rocket';
    if (!this._projMesh) {
      const olive = new THREE.MeshStandardMaterial({ color: 0x5a6438, metalness: 0.3, roughness: 0.5 });
      const dark = new THREE.MeshStandardMaterial({ color: 0x23252a, metalness: 0.8, roughness: 0.4 });
      const brass = new THREE.MeshStandardMaterial({ color: 0xc8a050, metalness: 1, roughness: 0.3 });
      const mk = (parts) => { const gr = new THREE.Group(); for (const [geo, mat] of parts) gr.add(new THREE.Mesh(geo, mat)); return gr; };
      const Z = (g) => g.rotateX(Math.PI / 2);
      this._projMesh = {
        rocket: () => mk([
          [Z(new THREE.CylinderGeometry(0.05, 0.05, 0.55, 12)).translate(0, 0, -0.1), olive],
          [Z(new THREE.ConeGeometry(0.05, 0.22, 12)).translate(0, 0, 0.285), dark],
          [Z(new THREE.CylinderGeometry(0.02, 0.02, 0.2, 8)).translate(0, 0, -0.45), dark],
          ...[0, 1, 2, 3].map((i) => [new THREE.BoxGeometry(0.01, 0.1, 0.1).translate(0, 0.06, -0.38).rotateZ(i * Math.PI / 2), dark]),
        ]),
        grenade: () => mk([
          [Z(new THREE.CylinderGeometry(0.045, 0.045, 0.12, 10)).translate(0, 0, 0), olive],
          [Z(new THREE.SphereGeometry(0.045, 10, 6)).translate(0, 0, 0.06), olive],
          [Z(new THREE.CylinderGeometry(0.047, 0.047, 0.04, 10)).translate(0, 0, -0.07), brass],
        ]),
      };
    }
    const mesh = this._projMesh[rocket ? 'rocket' : 'grenade']();
    const pos = new THREE.Vector3(...o), vel = new THREE.Vector3(...d).normalize();
    const Zax = new THREE.Vector3(0, 0, 1), back = new THREE.Vector3(), last = pos.clone();
    let v = rocket ? speed * 0.35 : speed, traveled = 0;
    vel.multiplyScalar(v);
    this.scene.add(mesh);
    const light = this.holdLight({}, rocket ? 0xff8a3a : 0xffb060, rocket ? 26 : 6, rocket ? 14 : 6);
    const sm = [0.62, 0.6, 0.58];
    const finish = () => {
      const gy = this.heightAt(pos.x, pos.z);
      if (pos.y < gy + 0.2) pos.y = gy + 0.2;
      const P = [pos.x, pos.y, pos.z];
      this.explosion(P, size);
      this.shockwave([pos.x, gy, pos.z], 5 * size, 0xff7733, 0.5);
      this.decal([pos.x, 0, pos.z], TX.scorchDecal(), 3.5 * size, 12);
      for (let i = 0; i < this.n(10 * size); i++) { const a = Math.random() * 6.28, sp = rnd(6, 14); this.debris.emit({ p: [pos.x, pos.y + 0.3, pos.z], v: [Math.cos(a) * sp, rnd(5, 12), Math.sin(a) * sp], life: rnd(0.7, 1.4), s0: rnd(0.25, 0.5), s1: 0.15, c0: [1, 1, 1, 1], c1: [1, 1, 1, 1], g: 22, rotV: rnd(-8, 8) }); }
      onExplode && onExplode(P);
    };
    let age = 0;
    this.add({
      dur: 20,
      update: (dt) => {
        age += dt;
        if (rocket) { v = Math.min(speed, v + (speed - speed * 0.35) * dt * 4); vel.setLength(v); } else vel.y -= 17 * (muOn(LOWGRAV) ? 0.4 : 1) * dt;
        const step = vel.length() * dt, n = Math.max(1, Math.ceil(step / 0.55));
        last.copy(pos);
        for (let i = 0; i < n; i++) {
          pos.addScaledVector(vel, dt / n);
          if (pos.y <= this.heightAt(pos.x, pos.z) + 0.05 || (hitTest && hitTest(pos))) { traveled = Infinity; break; }
        }
        traveled += step;
        mesh.position.copy(pos);
        back.copy(vel).normalize();
        mesh.quaternion.setFromUnitVectors(Zax, back);
        if (!rocket) mesh.rotateZ(this.time * 14); // grenades tumble
        if (light) light.position.copy(pos);
        // Trail: smoke along everything flown this frame, and a hot flame at the tail of a rocket.
        const segs = Math.max(1, Math.ceil(step / 0.35));
        for (let i = 0; i < segs; i++) {
          const t = (i + 0.5) / segs, x = last.x + (pos.x - last.x) * t, y = last.y + (pos.y - last.y) * t, z = last.z + (pos.z - last.z) * t;
          if (rocket) {
            if (this.q > 0 || i % 2 === 0) this.smoke.emit({ p: [x - back.x * 0.5, y - back.y * 0.5, z - back.z * 0.5], v: [rnd(-0.4, 0.4), rnd(0.2, 0.8), rnd(-0.4, 0.4)], life: rnd(1.5, 2.3), s0: 0.45, s1: rnd(2.2, 3.2), c0: [sm[0], sm[1], sm[2], 0.55], c1: [0.5, 0.5, 0.5, 0], drag: 0.8, rotV: rnd(-0.5, 0.5) });
            this.fire.emit({ p: [x - back.x * 0.55, y - back.y * 0.55, z - back.z * 0.55], v: [-back.x * 8 + rnd(-1, 1), -back.y * 8 + rnd(-1, 1), -back.z * 8 + rnd(-1, 1)], life: rnd(0.12, 0.25), s0: rnd(0.5, 0.8), s1: 0.12, c0: [1, 0.75, 0.35, 0.9], c1: [1, 0.3, 0.05, 0], drag: 2 });
          } else if (i % 2 === 0) this.smoke.emit({ p: [x, y, z], v: [0, 0.2, 0], life: 0.7, s0: 0.2, s1: 0.9, c0: [0.7, 0.7, 0.7, 0.3], c1: [0.6, 0.6, 0.6, 0] });
        }
        if (rocket) this.glow.emit({ p: [pos.x - back.x * 0.6, pos.y - back.y * 0.6, pos.z - back.z * 0.6], life: 0.05, s0: 1.4, s1: 1.4, c0: [1, 0.8, 0.45, 0.9], c1: [1, 0.55, 0.2, 0.5] });
        if (traveled > range || age > 6 || mesh.position.y < -50) { finish(); return false; }
        return true;
      },
      dispose: () => { this.scene.remove(mesh); mesh.traverse((c) => c.geometry && c.geometry.dispose()); this.releaseLight(light); },
    });
  }

  dustBurst(p, scale = 1, col = [0.55, 0.48, 0.38]) {
    for (let i = 0; i < this.n(16 * scale); i++) {
      const a = Math.random() * 6.28, sp = rnd(2, 6) * scale;
      this.smoke.emit({ p: [p[0], p[1] + 0.3, p[2]], v: [Math.cos(a) * sp, rnd(0.5, 2), Math.sin(a) * sp], life: rnd(0.8, 1.6), s0: 1.2 * scale, s1: 4 * scale, c0: [...col, 0.7], c1: [col[0] * 1.1, col[1] * 1.1, col[2] * 1.1, 0], drag: 2.5, rotV: rnd(-1, 1) });
    }
    for (let i = 0; i < this.n(14 * scale); i++) {
      const v = rv(5 * scale); v[1] = rnd(4, 9) * scale;
      this.debris.emit({ p: [p[0], p[1] + 0.2, p[2]], v, life: rnd(0.6, 1.2), s0: rnd(0.2, 0.45) * scale, s1: 0.15, c0: [1, 1, 1, 1], c1: [1, 1, 1, 1], g: 22, rotV: rnd(-8, 8) });
    }
  }

  // A player taking a hit: a gout of blood out of the wound, a mist, and a splat on the ground. k scales with the
  // damage (1 = a solid hit), dir is the way the blood flies (away from the attacker).
  playerBlood(p, dir, k = 1) {
    const col = [0.5, 0.03, 0.05];
    const n = this.n(Math.round(22 + 26 * k));
    for (let i = 0; i < n; i++) {
      const v = rv(3.5 + 2.5 * k);
      v[0] += dir[0] * (2 + 2 * k); v[1] = rnd(-2, 0.2); v[2] += dir[2] * (2 + 2 * k); /* (critic review 29: your own blood, when a zombie hits you, was thrown 1.5-5.5 m/s up and made the fans over the heads in the fights) */
      this.debris.emit({ p: [p[0] + rnd(-0.15, 0.15), p[1] + rnd(-0.3, 0.25), p[2] + rnd(-0.15, 0.15)], v, life: rnd(0.35, 0.85), s0: rnd(0.05, 0.15) * (0.8 + 0.4 * k), s1: 0.03, c0: [col[0] * 1.7, col[1] * 2, col[2] * 2, 1], c1: [col[0] * 0.6, col[1], col[2], 0.9], g: 20, drag: 1.2, rotV: rnd(-7, 7) });
    }
    for (let i = 0; i < this.n(3); i++) {
      this.smoke.emit({ p: [p[0], p[1] + rnd(-0.2, 0.2), p[2]], v: [dir[0] * 1.2 + rnd(-0.4, 0.4), -0.3, dir[2] * 1.2 + rnd(-0.4, 0.4)], life: rnd(0.3, 0.5), s0: 0.3, s1: 0.8 + k * 0.4, c0: [col[0] * 0.8, col[1], col[2], 0.55], c1: [col[0] * 0.4, col[1], col[2], 0] });
    }
    // The splat lands a step away in the spray direction; a glancing hit does not always leave one.
    if (k > 0.35 || Math.random() < 0.5) {
      const d = rnd(0.3, 1.3) + k * 0.6;
      this.decal([p[0] + dir[0] * d + rnd(-0.3, 0.3), 0, p[2] + dir[2] * d + rnd(-0.3, 0.3)], TX.bloodDecal(), rnd(1.0, 1.6) + k * 0.8, 20, { opacity: 0.85, color: 0x9a8a8a, lit: true });
    }
  }

  /* A blade landing on a body (Nutty 2026-11-25). dir = the way the blade is travelling in the world, k = how heavy the blow is (about 0.4 light to 1.6 crushing),
     mat = what it hit (mobrig hitMat). Flesh throws its blood ALONG the cut and leaves a splat past the body; plate throws sparks back off the edge;
     bone chips and dusts; a ghost only tears. */
  /* The ground marks' textures are painted on first use (a 256 px noise picture: ~40 ms) and then sent to the GPU on the first frame that draws
     one: both landed on the first blade hit of a session (headshot check 2026-11-30). Done up front instead, from game.js with the first enemy. */
  warmTextures(R) {
    for (const t of [TX.bloodDecal(), TX.bloodFanDecal(), TX.scorchDecal()]) { try { if (R && R.initTexture) R.initTexture(t); } catch (e) { /* drawn cold */ } }
  }

  /* Steel on steel at a perfect parry (critic review 9): white-yellow streaks thrown both ways along the edges and a few straight up, from the point
     where the weapons cross, and a small short light. The plain metal hit's light, half a metre from the eye, lit the hilt until it bloomed. */
  parrySpark(p, dir) {
    const dx = dir[0], dy = dir[1], dz = dir[2];
    /* (gspark: the plain spark system fades out within 4 m of the eye, so half a metre off it drew nothing. Each spark is 6 points laid back along its own flight: a streak) */
    for (let i = 0; i < this.n(16); i++) { const sgn = i % 3 === 0 ? -1 : 1, sp = rnd(4, 10), v = rv(1.6); v[0] += dx * sp * sgn; v[1] += dy * sp * 0.5 + rnd(0.3, 3.5); v[2] += dz * sp * sgn; const life = rnd(0.12, 0.26), s0 = rnd(0.035, 0.06);
      for (let j = 0; j < 6; j++) { const u = j * 0.003; this.gspark.emit({ p: [p[0] - v[0] * u, p[1] - v[1] * u, p[2] - v[2] * u], v, life: life * (1 - j * 0.08), s0: s0 * (1 - j * 0.13), s1: 0.008, c0: [1, 0.98, 0.82, 1 - j * 0.14], c1: [1, 0.82, 0.25, 0], g: 12, drag: 1.2 }); } }
    this.gspark.emit({ p: [...p], v: [0, 0, 0], life: 0.085, s0: PARRY_FLASH, s1: PARRY_FLASH * 0.4, c0: [1, 0.97, 0.85, 1], c1: [1, 0.9, 0.5, 0] }); /* (the flash itself, where the weapons cross: 5 frames) */
    this.flash(p, 0xfff2c8, 1.6, 0.06, 1.5);
  }
  meleeHit(p, dir, k = 1, mat = 'flesh', col = null, blunt = false) {
    let dx = dir[0], dy = Math.min(dir[1], -0.15), dz = dir[2]; { const L = Math.hypot(dx, dy, dz) || 1; dx /= L; dy /= L; dz /= L; } /* (critic review 25: blood is never thrown upward, whatever way the blade was moving: a rising cut had sent a fan of it into the sky) */
    if (dy < -0.6 && this.camera && mat === 'flesh') { /* (critic review 12: a blow brought straight down strung its blood down the body from neck to belt. It spurts out of the wound instead, an arc to one side and up) */
      const cf = this.camera.getWorldDirection(_sw5), rx = -cf.z, rz = cf.x, rl = Math.hypot(rx, rz) || 1, sg = Math.random() < 0.5 ? -1 : 1; dx = sg * 0.78 * rx / rl - cf.x * 0.25; dy = -0.35; dz = sg * 0.78 * rz / rl - cf.z * 0.25; } /* (critic review 21: to the side and down, never up past the head) */
    if (mat === 'ghost') {
      const c = col || [0.6, 0.85, 1];
      for (let i = 0; i < this.n(5); i++) this.smoke.emit({ p: [p[0] + rnd(-0.2, 0.2), p[1] + rnd(-0.3, 0.3), p[2] + rnd(-0.2, 0.2)], v: [dx * rnd(1.5, 4) + rnd(-0.6, 0.6), rnd(0.2, 1.2), dz * rnd(1.5, 4) + rnd(-0.6, 0.6)], life: rnd(0.35, 0.7), s0: 0.35, s1: 1.5, c0: [c[0], c[1], c[2], 0.4], c1: [c[0], c[1], c[2], 0] });
      return;
    }
    if (mat === 'metal') {
      /* sparks skip off the plate: most fly on along the edge's path, some kick back toward the attacker */
      for (let i = 0; i < this.n(16 + 10 * k); i++) {
        const back = Math.random() < 0.35 ? -0.7 : 1, sp = rnd(5, 13) * (0.7 + 0.3 * k), v = rv(3.5);
        v[0] += dx * sp * back; v[1] += dy * sp * 0.6 + rnd(0.5, 4.5); v[2] += dz * sp * back;
        this.spark.emit({ p: [...p], v, life: rnd(0.1, 0.22), s0: rnd(0.04, 0.09), s1: 0.015, c0: [1, 0.8, 0.5, 1], c1: [1, 0.4, 0.08, 0], g: 16, drag: 1.4 });
      }
      this.smoke.emit({ p: [...p], v: [dx * 0.8, 0.5, dz * 0.8], life: 0.4, s0: 0.25, s1: 0.9, c0: [0.6, 0.58, 0.55, 0.22], c1: [0.6, 0.58, 0.55, 0] });
      this.flash(p, 0xffc070, 5 + 3 * k, 0.07, 5);
      /* (critic review 11: on armour, through the eyes, a clear orange burst and no blood. The plain sparks fade out within 4 m of the eye, so at arm's length
         they drew nothing and the fan of blood below was all there was. A 6-frame burst about 8% of the view wide at 1.7 m, and 10 short orange streaks) */
      if (this.fpView) { for (let i = 0; i < this.n(10); i++) { const sp = rnd(3, 8), v = rv(2); v[0] += dx * sp; v[1] += dy * sp * 0.5 + rnd(0.5, 3); v[2] += dz * sp; const life = rnd(0.08, 0.1);
          for (let j = 0; j < 4; j++) { const u = j * 0.004; this.gspark.emit({ p: [p[0] - v[0] * u, p[1] - v[1] * u, p[2] - v[2] * u], v, life: life * (1 - j * 0.1), s0: 0.045 * (1 - j * 0.15), s1: 0.01, c0: [1, 0.72, 0.3, 1 - j * 0.18], c1: [1, 0.45, 0.08, 0], g: 12, drag: 1.2 }); } }
        const cw = this.camera.getWorldPosition(_sw5), tx = cw.x - p[0], ty = cw.y - p[1], tz = cw.z - p[2], tl = Math.hypot(tx, ty, tz) || 1, q = [p[0] + tx / tl * 0.25, p[1] + ty / tl * 0.25, p[2] + tz / tl * 0.25]; /* (a quarter metre toward the eye, out of the plate it would sink into) */
        this.gspark.emit({ p: q, v: [0, 0, 0], life: 0.1, s0: 1.3, s1: 0.4, c0: [1, 0.66, 0.22, 1], c1: [1, 0.42, 0.08, 0] }); }
      return;
    }
    if (mat === 'bone') {
      for (let i = 0; i < this.n(8 + 6 * k); i++) {
        const sp = rnd(2.5, 7), v = rv(2.2);
        v[0] += dx * sp; v[1] += dy * sp * 0.6 + rnd(-0.5, 0.8); v[2] += dz * sp;
        this.debris.emit({ p: [p[0] + rnd(-0.12, 0.12), p[1] + rnd(-0.2, 0.2), p[2] + rnd(-0.12, 0.12)], v, life: rnd(0.4, 0.9), s0: rnd(0.05, 0.13), s1: 0.04, c0: [0.92, 0.88, 0.76, 1], c1: [0.7, 0.66, 0.55, 0.9], g: 20, drag: 0.8, rotV: rnd(-10, 10) });
      }
      for (let i = 0; i < this.n(2); i++) this.smoke.emit({ p: [...p], v: [dx * rnd(0.8, 2), 0.5, dz * rnd(0.8, 2)], life: rnd(0.4, 0.7), s0: 0.35, s1: 1.3, c0: [0.82, 0.78, 0.68, 0.3], c1: [0.82, 0.78, 0.68, 0] });
      return;
    }
    /* blood: a fan of drops flung the way the edge is moving (fast and tight at its heart, slower at its fringe), a few that only fall, and a fine mist */
    const c = col || (mat === 'alien' ? [0.2, 0.5, 0.1] : [0.5, 0.03, 0.05]), q = mat === 'metal' ? 0.35 : 1;
    /* The contact burst (critic round 5): on the frame the blade lands, a gout about a quarter of a metre across (6-8% of the view at sword's
       length) at the wound, thrown along the cut and gone in 5 frames; the fan of drops below follows it. */
    if (mat !== 'metal') {
      const bl = 0.085, w = 0.8 + 0.2 * Math.min(1.6, k);
      p = this.toEye(p, 0.5); /* (the point of the hit is inside the body: the burst starts a hand's width nearer the eye, on its skin, or it is drawn behind the body it comes from) */
      const gk = blunt ? 1.5 : 0.6; /* (critic review 6: the big soft gout read as the whole body tinted red. A blade now throws a small one and a line of bright drops along the cut; a blunt weapon keeps a burst about a tenth of the view wide) */
      this.gout.emit({ p: [p[0], p[1], p[2]], v: [dx * 1.6, Math.min(0, dy * 1.2) - 0.4, dz * 1.6], life: bl * 0.5, /* (critic review 42: shorter still) */ /* (critic review 38: never rising, and shorter: a 5-frame puff hung at head height) */ t0: 0.12, s0: 0.22 * w * gk, s1: 0.34 * w * gk, c0: [c[0] * 1.4, c[1], c[2], blunt ? 0.85 : 0.6], c1: [c[0] * 0.8, c[1], c[2], 0], rotV: rnd(-3, 3) });
      this.gout.emit({ p: [p[0] + dx * 0.05, p[1] + dy * 0.05, p[2] + dz * 0.05], v: [dx * 3.2, Math.min(0, dy * 2.4) - 0.5, dz * 3.2], life: bl * 0.55, t0: 0.12, s0: 0.12 * w * gk, s1: 0.26 * w * gk, c0: [c[0] * 1.1, c[1], c[2], 0.7], c1: [c[0] * 0.6, c[1], c[2], 0], rotV: rnd(-3, 3) });
      /* the spray (critic review 9): a line of blood thrown along the blade's way, half a metre long as it leaves the wound and a little longer as it goes (12-15% of the view's width at sword's length), there for 8 frames */
      for (let i = 0; i < 5; i++) { const u = 0.03 + 0.07 * i, sv = 1.2 + 0.3 * i, sz = (0.09 - 0.008 * i) * w; /* (critic review 26: fewer and smaller, so they do not join into a flat band) */ this.gout.emit({ p: [p[0] + dx * u + rnd(-0.015, 0.015), p[1] + dy * u - 0.015, p[2] + dz * u + rnd(-0.015, 0.015)], v: [dx * sv, dy * sv - 0.3, dz * sv], life: 0.14, t0: 0.08, s0: sz, s1: sz * 1.5, c0: [c[0] * 1.25, c[1], c[2], 0.95], c1: [c[0] * 0.7, c[1], c[2], 0], rotV: rnd(-4, 4) }); }
      /* the streak (critic review 10: the spray above read as a clump 5% of the view wide): 12 drops along the blade's way at 4-6 m/s, there for 10 frames; strung over 0.3 m as they leave, they span 0.6 m, 14% of the view at sword's length, three frames after the blow */
      for (let i = 0; i < 14; i++) { const u = rnd(0, 0.32), sp = i < 2 ? 6 * i : rnd(0.5, 6); /* (from still to 6 m/s, so they string out: the first two mark the ends) */ this.gdrop.emit({ p: [p[0] + dx * u + rnd(-0.02, 0.02), p[1] + dy * u + rnd(-0.02, 0.02), p[2] + dz * u + rnd(-0.02, 0.02)], v: [dx * sp + rnd(-0.3, 0.3), dy * sp + rnd(-0.2, 0.4), dz * sp + rnd(-0.3, 0.3)], life: STREAK_LIFE, t0: 0.1, s0: rnd(0.05, 0.085) * w, s1: 0.03, c0: [Math.min(1, c[0] * 1.5), c[1] * 1.2, c[2] * 1.2, 1], c1: [c[0], c[1], c[2], 0.6], g: 4, drag: 0.4, rotV: rnd(-6, 6) }); }
      if (false) for (let i = 0; i < 12; i++) { const u = -0.15 + 0.0273 * i, sz = (0.04 - 0.0015 * Math.abs(i - 5.5)) * w; /* (critic review 18: a smear laid along the blade's own path through the wound, 0.3 m long, about 11% of the view at 1.7 m, there for 12 frames) */        this.gout.emit({ p: [p[0] + dx * u + rnd(-0.01, 0.01), p[1] + dy * u + rnd(-0.01, 0.01), p[2] + dz * u + rnd(-0.01, 0.01)], v: [dx * 0.5, dy * 0.5 - 0.15, dz * 0.5], life: 0.2, t0: 0.04, s0: sz, s1: sz * 1.25, c0: [c[0] * 1.15, c[1], c[2], 0.92], c1: [c[0] * 0.6, c[1], c[2], 0], rotV: rnd(-2, 2) }); }
      for (let i = 0; i < 16; i++) { const sp = rnd(1.5, 7.5), v = rv(0.6); v[0] += dx * sp; v[1] += dy * sp * 0.9 + rnd(0, 0.8); v[2] += dz * sp; /* (16 bright drops strung out along the cut) */
        this.gdrop.emit({ p: [p[0] + rnd(-0.04, 0.04), p[1] + rnd(-0.08, 0), p[2] + rnd(-0.04, 0.04)], v, life: rnd(0.1, 0.2), t0: 0.12, s0: rnd(0.025, 0.05) * w, s1: 0.02, c0: [Math.min(1, c[0] * 1.8), c[1] * 1.6, c[2] * 1.4, 1], c1: [c[0] * 1.1, c[1], c[2], 0.85], g: 12, drag: 1.5, rotV: rnd(-9, 9) }); }
    }
    const n = this.n(Math.round((12 + 14 * k) * q));
    for (let i = 0; i < n; i++) {
      const tight = Math.random(), sp = (1.5 + 3.5 * tight) * (0.75 + 0.35 * k), v = rv(0.4 + 1.2 * (1 - tight)); /* (critic review 27: slower and tighter, so the fan stays round the wound instead of spreading over every head) */
      v[0] += dx * sp; v[1] += dy * sp * 0.7 + rnd(0.3, 2.6); v[2] += dz * sp;
      this.gdrop.emit({ p: [p[0] + rnd(-0.12, 0.12), p[1] + rnd(-0.3, 0), p[2] + rnd(-0.12, 0.12)], v, life: rnd(0.25, 0.6), s0: rnd(0.02, 0.06) * (0.8 + 0.35 * k), s1: 0.015, c0: [c[0] * 1.3, c[1] * 1.5, c[2] * 1.5, 1], c1: [c[0] * 0.6, c[1], c[2], 0.9], g: 20, drag: 1.1, rotV: rnd(-7, 7) }); /* (smaller and darker than they were: at full strength the old size read as red beads) */ /* (the close-range pool: these were three-quarters faded at sword's length) */
    }
    for (let i = 0; i < this.n(2 * q); i++) this.smoke.emit({ p: [p[0], p[1] + rnd(-0.35, -0.2), p[2]], v: [dx * rnd(1.2, 2.6) + rnd(-0.4, 0.4), -0.9 + Math.min(0, dy) * 0.5, dz * rnd(1.2, 2.6) + rnd(-0.4, 0.4)], life: rnd(0.03, 0.05), s0: 0.2, s1: 0.4 + 0.2 * k, /* (critic review 42: gone by hit+3) */ /* (critic review 37: the mist starts at the chest and is gone in about 10 frames; at the neck and lasting up to 30 it hung at head height) */ c0: [c[0] * 0.8, c[1], c[2], 0.3], c1: [c[0] * 0.4, c[1], c[2], 0] });
    /* the splat lands past the body, in line with the cut; a light blow does not always leave one, and aliens leave none of ours */
    if (mat === 'flesh' && !col && Math.random() < 0.3 + 0.3 * k) {
      const d = rnd(0.9, 2.2) + 0.5 * k;
      this.decal([p[0] + dx * d + rnd(-0.25, 0.25), 0, p[2] + dz * d + rnd(-0.25, 0.25)], TX.bloodDecal(), rnd(0.8, 1.3) + k * 0.5, 16, { opacity: 0.8, color: 0x9a8a8a, lit: true }); /* (lit and a shade darker: in full sun the unlit splat read as bright red paint) */
    }
  }

  /* A killing blow throws a fan of blood along the ground past the body (critic review 7), the way the blow went: about 0.6 m long and
     0.3-0.4 m across at its far end, starting at the body's feet. */
  bloodFan(p, dir, k = 1) {
    const dl = Math.hypot(dir[0], dir[2]); if (dl < 0.2) return; const dx = dir[0] / dl, dz = dir[2] / dl, L = 0.55 + 0.12 * Math.min(1.6, k), o = 0.12;
    /* (pooled, round 8 fps: a decal of its own per kill made a new lit material and one more transparent draw call for 18 s, about 2.6 fps in a
       Lucille fight. FAN_N meshes and materials are made once and reused oldest first, so a kill allocates nothing and at most FAN_N are drawn) */
    const P = this._fan || (this._fan = { i: 0, s: [] }), FAN_N = 6, DUR = 14; let S = P.s[P.i];
    if (!S) { const m = new THREE.MeshLambertMaterial({ map: TX.bloodFanDecal(), color: 0xa89898, transparent: true, depthWrite: false, opacity: 0.95, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
      const mesh = new THREE.Mesh(this.decalGeo, m); mesh.renderOrder = 1; mesh.visible = false; this.scene.add(mesh);
      S = P.s[P.i] = { mesh, m, gen: 0, e: { dur: DUR, t: 0, update: (dt, t) => S.gen === S.e.gen && (S.m.opacity = 0.95 * (t / DUR > 0.7 ? (1 - t / DUR) / 0.3 : 1), true), dispose: () => { if (S.gen === S.e.gen) S.mesh.visible = false; } } }; }
    P.i = (P.i + 1) % FAN_N; const cx = p[0] + dx * (o + L * 0.5), cz = p[2] + dz * (o + L * 0.5);
    S.mesh.position.set(cx, this.heightAt(cx, cz) + 0.12, cz); S.mesh.rotation.y = Math.atan2(-dz, dx); S.mesh.scale.set(L, 1, L); S.m.opacity = 0.95; S.mesh.visible = true;
    S.e.gen = ++S.gen; if (!this.effects.includes(S.e)) this.add(S.e); else S.e.t = 0; /* (one effect object per pool slot, restarted) */
  }
  /* A chainsaw in a body (critic round 5: it bit with nothing to show for it). Called on every tick the chain is cutting: flesh throws a rooster
     tail of blood up and back off the top of the bar; plate and bone throw a shower of sparks. dir = the way the bar is travelling. */
  toEye(p, d) { const c = this.camera.getWorldPosition(_sw5), x = c.x - p[0], y = c.y - p[1], z = c.z - p[2], l = Math.hypot(x, y, z) || 1, k = Math.min(d, l * 0.45) / l; return [p[0] + x * k, p[1] + y * k, p[2] + z * k]; }
  sawBite(p, dir, mat = 'flesh') {
    const dx = dir[0], dz = dir[2]; p = this.toEye(p, 0.5);
    if (mat === 'metal' || mat === 'bone') {
      for (let i = 0; i < 14; i++) { const v = rv(2.5); v[0] -= dx * rnd(2, 7); v[1] += rnd(2, 7); v[2] -= dz * rnd(2, 7);
        this.gspark.emit({ p: [p[0], p[1], p[2]], v, life: rnd(0.12, 0.26), t0: 0.12, s0: rnd(0.04, 0.08), s1: 0.012, c0: [1, 0.85, 0.55, 1], c1: [1, 0.45, 0.1, 0], g: 14, drag: 1.2 }); }
      this.flash(p, 0xffc070, 4, 0.06, 4);
      return;
    }
    if (mat === 'ghost') return;
    const c = mat === 'alien' ? [0.2, 0.5, 0.1] : [0.5, 0.03, 0.05];
    for (let i = 0; i < 12; i++) { const v = rv(1.4); v[0] -= dx * rnd(0.5, 3); v[1] += rnd(2.5, 6.5); v[2] -= dz * rnd(0.5, 3);
      this.gdrop.emit({ p: [p[0] + rnd(-0.05, 0.05), p[1] + rnd(-0.05, 0.08), p[2] + rnd(-0.05, 0.05)], v, life: rnd(0.2, 0.45), t0: 0.12, s0: rnd(0.035, 0.08), s1: 0.02, c0: [c[0] * 1.6, c[1] * 1.8, c[2] * 1.8, 1], c1: [c[0] * 0.6, c[1], c[2], 0.9], g: 18, drag: 1, rotV: rnd(-9, 9) }); }
    this.gout.emit({ p: [p[0], p[1] + 0.05, p[2]], v: [-dx * 0.8, 1.6, -dz * 0.8], life: 0.16, t0: 0.12, s0: 0.14, s1: 0.36, c0: [c[0] * 0.9, c[1], c[2], 0.6], c1: [c[0] * 0.5, c[1], c[2], 0] });
  }

  blood(p, col = [0.35, 0.05, 0.08]) {
    for (let i = 0; i < this.n(8); i++) {
      const v = rv(2.2); v[1] = rnd(-1.5, 0.3); /* (critic review 28: these flew 1-4 m/s up from every hit and made the fans over the heads in the fights) */
      this.debris.emit({ p: [...p], v, life: rnd(0.3, 0.6), s0: rnd(0.07, 0.2), s1: 0.05, c0: [col[0] * 2, col[1] * 2, col[2] * 2, 1], c1: [col[0], col[1], col[2], 0.8], g: 18 });
    }
    this.smoke.emit({ p: [...p], v: [0, -0.3, 0], life: 0.4, s0: 0.4, s1: 0.8, c0: [col[0], col[1], col[2], 0.4], c1: [col[0], col[1], col[2], 0] });
  }

  impact(p, col = [1, 0.8, 0.5]) {
    for (let i = 0; i < this.n(6); i++) {
      const v = rv(6); v[1] = rnd(1, 5);
      this.spark.emit({ p: [...p], v, life: rnd(0.15, 0.35), s0: 0.08, s1: 0.02, c0: [...col, 1], c1: [col[0], col[1] * 0.5, 0.1, 0], g: 12 });
    }
    this.smoke.emit({ p: [...p], v: [0, 0.6, 0], life: 0.6, s0: 0.4, s1: 1.4, c0: [0.5, 0.47, 0.42, 0.4], c1: [0.5, 0.47, 0.42, 0] });
  }

  // A real muzzle flash (ballistics.js): a quick star burst and flame tongues, a short warm light and a thin wisp.
  muzzle(p, dir, col = [1, 0.75, 0.4], size = 0.3) {
    this.ball.flash(p, dir, size);
    this.smoke.emit({ p: [...p], v: [dir[0] * 1.5, 0.5, dir[2] * 1.5], life: 0.45, s0: 0.12, s1: 0.5, c0: [0.62, 0.6, 0.58, 0.12], c1: [0.62, 0.6, 0.58, 0] });
    this.flash(p, 0xffa850, 7, 0.05, 6);
  }

}
