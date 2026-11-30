// Baked lighting: the map's own sun shadows and its soft shade under roofs and tree crowns are worked out ONCE, when
// a stage is built, instead of being redrawn every frame.
//
// Before this the sun's shadow picture only reached 45 m from the player (it follows you around), so anything
// further off stood on the ground with no shadow at all, and every tree, rock and wall inside that box was drawn a
// second time, every frame, just to make the picture. Now:
//
//   1. One big shadow picture of the WHOLE map is taken from the sun when the stage loads, and kept. Every tree,
//      building and rock casts its shadow at any distance, and it costs one extra look-up per pixel instead of a
//      redraw of the map.
//   2. A second picture is taken from straight above. It answers "is there a roof or a crown over this spot?",
//      and that dims the sky's fill light there: it is darker inside buildings, under canopies and at the foot
//      of walls, which is what makes things sit in the world instead of looking pasted on.
//   3. The live shadow picture that follows the player is kept for what actually moves (heroes, enemies, chests,
//      anything a cooldown raises). On the top quality tiers it still holds the map's props too, so shadows close
//      to you are exactly as sharp as they were; on the lower tiers the props leave it, which is where the frame
//      time comes back.
//
// How it reaches every material without touching them: both pictures belong to two extra sun lamps that give no
// light at all (black, strength 0). Three.js already hands every lit material the shadow picture of every lamp, so
// no material needs new inputs; the shared lighting code (patched once, below) folds lamp 2's shadow into the real
// sun and lamp 3's into the sky light. Each lamp's `shadow.radius` is unused by the soft-shadow filter, so it is
// the switch: 0 = off, see setRadii().
import * as THREE from 'three';
import { SUN_DIR } from './terrain.js';

let patched = false;
export function installBake() {
  if (patched) return;
  patched = true;
  const C = THREE.ShaderChunk;
  const stock = 'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;';
  const direct = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
  let s = C.lights_fragment_begin;
  const a = s.indexOf(stock), b = a < 0 ? -1 : s.indexOf(direct, a);
  if (a < 0 || b < 0 || !C.shadowmap_pars_fragment || !C.aomap_fragment) { patched = 'failed'; console.warn('bake: lighting code not as expected, baked shadows are off'); return; }
  // The real sun (lamp 0) takes its own live shadow and, wherever the live picture does not already hold the map,
  // the baked one. Lamps 1 and 2 give no light, so their lighting sums are skipped altogether.
  s = s.slice(0, b) + `#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS == 3 && UNROLLED_LOOP_INDEX > 0 && UNROLLED_LOOP_INDEX < 3
		#else
		${direct}
		#endif` + s.slice(b + direct.length);
  s = s.slice(0, a) + `#if NUM_DIR_LIGHT_SHADOWS == 3
			#if UNROLLED_LOOP_INDEX == 0
			if ( directLight.visible && receiveShadow ) {
				directLight.color *= getShadow( directionalShadowMap[ 0 ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ 0 ] );
				float prBk = directionalLightShadows[ 1 ].shadowRadius;
				if ( prBk > 0.5 ) {
					float prW = 1.0;
					if ( prBk < 1.5 ) {
						vec3 prC = vDirectionalShadowCoord[ 0 ].xyz / vDirectionalShadowCoord[ 0 ].w;
						vec2 prE = abs( prC.xy - 0.5 );
						prW = prC.z > 1.0 ? 1.0 : smoothstep( 0.36, 0.48, max( prE.x, prE.y ) );
					}
					if ( prW > 0.002 ) directLight.color *= mix( 1.0, getShadow( directionalShadowMap[ 1 ], directionalLightShadows[ 1 ].shadowMapSize, directionalLightShadows[ 1 ].shadowBias, 1.0, vDirectionalShadowCoord[ 1 ] ), prW );
				}
			}
			#endif
		#else
		${stock}
		#endif` + s.slice(a + stock.length);
  C.lights_fragment_begin = s;
  C.shadowmap_pars_fragment += '\n#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS == 3\n#define PR_BAKE\n#endif\n';
  // Sky fill (hemisphere, ambient, image-based light and its reflections) is dimmed where something stands overhead.
  C.aomap_fragment = `#ifdef PR_BAKE
	{
		float prSk = directionalLightShadows[ 2 ].shadowRadius;
		if ( prSk > 1.0 && receiveShadow ) {
			float prV = getShadow( directionalShadowMap[ 2 ], directionalLightShadows[ 2 ].shadowMapSize, directionalLightShadows[ 2 ].shadowBias, 1.0, vDirectionalShadowCoord[ 2 ] );
			float prA = mix( 2.0 - prSk, 1.0, prV );
			reflectedLight.indirectDiffuse *= prA;
			#if defined( USE_ENVMAP ) && defined( STANDARD )
			reflectedLight.indirectSpecular *= prA;
			#endif
		}
	}
#endif
` + C.aomap_fragment;
}

const _cam = new THREE.OrthographicCamera(), _v = new THREE.Vector3(), _c = new THREE.Vector3(), _m = new THREE.Matrix4(), _s = new THREE.Sphere();
/* Near statics (fps-wip 2026-11-30): on the top tiers the live picture used to redraw every tree and rock inside its 90 m box, every frame.
   Now the baked picture carries the map's shadows everywhere, and the live one adds only the props within NEAR_R of the camera, where the
   extra sharpness shows. A tree or rock kind drawn as one instanced mesh for the whole map gets a copy holding only its nearby instances,
   seen by the sun's shadow camera alone (layer SH_LAYER), so the far ones never reach the shadow pass. Enemies' shadows are untouched. */
const NEAR_R = 22, SH_LAYER = 7;

export class Bake {
  constructor(game) {
    this.g = game;
    const lamp = () => { const l = new THREE.DirectionalLight(0x000000, 0); l.castShadow = true; l.shadow.autoUpdate = false; l.shadow.needsUpdate = false; l.shadow.radius = 0; return l; };
    this.sunB = lamp(); this.sky = lamp();
    this.sunB.shadow.bias = -0.0005; this.sunB.shadow.normalBias = 0.14;
    this.sky.shadow.bias = -0.001; this.sky.shadow.normalBias = 0.3;
    this.sky.shadow.mapSize.set(2048, 2048);
    game.scene.add(this.sunB, this.sunB.target, this.sky, this.sky.target); // straight after the real sun: the order is what makes them lamps 1 and 2
    this.K = 0.46; // how much of the sky's light a roof takes away
    this.statics = []; this.world = null; this.ready = false; this.pending = false; this.mute = false; this._dyn = null; this.sig = ''; this.nextScan = 0; this.scanN = 0;
    this.enable(game.sun.castShadow);
  }

  get ok() { return patched === true; }
  // Top two tiers: the live picture keeps the map's props (sharpest shadows close by). Sky shade is dropped on the lowest tiers.
  get near() { const t = this.g.gov ? this.g.gov.tier : 1; return t <= 1; }
  get skyOn() { const t = this.g.gov ? this.g.gov.tier : 1; return t <= 3; }

  // Follows the real sun: with shadows off altogether (lowest quality setting) the two lamps leave the scene.
  enable(on) {
    on = !!on && this.ok;
    this.sunB.visible = this.sky.visible = on;
    this.sunB.castShadow = this.sky.castShadow = on;
    const sz = this.g.q >= 2 ? 4096 : 2048;
    for (const [l, s] of [[this.sunB, sz], [this.sky, 2048]]) if (l.shadow.mapSize.x !== s || !on) { l.shadow.mapSize.set(s, s); if (l.shadow.map) { l.shadow.map.dispose(); l.shadow.map = null; } }
    if (on && this.world && !(this.sunB.shadow.map && this.ready)) { this.ready = false; this.pending = true; }
    if (!on) { this.release(); this.ready = false; }
    this.setRadii();
  }

  // A new stage: nothing is baked yet, so the live picture carries everything (as it always did) until the first frame.
  build(world) {
    this.release();
    this.world = world; this.statics = []; this.ready = false; this.pending = !!world && this.sunB.visible; this.sig = ''; this.scanN = 0; this.nextScan = 0;
    this.setRadii();
  }

  release() { for (const o of this.statics) o.castShadow = true; this.dropProxies(); }

  get nearR() { const r = globalThis.__nearR; return r === undefined ? NEAR_R : r; }

  dropProxies() { if (this._px) { for (const q of this._px.values()) { if (q.parent) q.parent.remove(q); q.dispose(); } this._px = null; } this._pc = null; }

  // Which map props the live picture holds: those within nearR of the camera, picked again after every 3 m you move.
  nearPick(force) {
    const c = this.g.camera.position, R = this.nearR, pc = this._pc;
    if (!force && pc && (c.x - pc.x) ** 2 + (c.z - pc.z) ** 2 < 9) return;
    this._pc = c.clone();
    const px = this._px || (this._px = new Map()); this.g.sun.shadow.camera.layers.enable(SH_LAYER);
    for (const o of this.statics) {
      const g0 = o.geometry; if (!g0.boundingSphere) g0.computeBoundingSphere();
      if (!o.isInstancedMesh) { _s.copy(g0.boundingSphere).applyMatrix4(o.matrixWorld); o.castShadow = Math.hypot(_s.center.x - c.x, _s.center.z - c.z) - _s.radius < R; continue; }
      o.castShadow = false;
      let q = px.get(o);
      if (q && q.instanceMatrix.count < o.count) { if (q.parent) q.parent.remove(q); q.dispose(); q = null; } /* (it grew since: a bigger copy) */
      if (!q) { q = new THREE.InstancedMesh(g0, o.material, o.count); q.layers.set(SH_LAYER); q.castShadow = true; q.receiveShadow = false; q.frustumCulled = false; q.noBake = true; q.matrixAutoUpdate = false; q.customDepthMaterial = o.customDepthMaterial; px.set(o, q); }
      if (o.parent && q.parent !== o.parent) o.parent.add(q);
      q.matrix.copy(o.matrix); q.matrixWorld.copy(o.matrixWorld);
      let vis = true; for (let a = o; a; a = a.parent) if (!a.visible) { vis = false; break; }
      let n = 0;
      if (vis) { const r0 = g0.boundingSphere.radius * o.matrixWorld.getMaxScaleOnAxis();
        for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, _m); _v.setFromMatrixPosition(_m).applyMatrix4(o.matrixWorld); const r = r0 * Math.cbrt(Math.abs(_m.determinant())) + R; if ((_v.x - c.x) ** 2 + (_v.z - c.z) ** 2 < r * r) q.setMatrixAt(n++, _m); } }
      q.count = n; q.visible = n > 0; q.instanceMatrix.needsUpdate = true;
    }
  }

  // Everything that belongs to the map and casts a shadow, except what is flagged as changing (chests, dice).
  collect() {
    const out = []; let n = 0;
    const walk = (o, no, vis) => {
      if (o.noBake) no = true;
      vis = vis && o.visible;
      if (o.isMesh && !no && !o.isSkinnedMesh && (o.castShadow || o._bk)) { o._bk = true; out.push(o); if (vis) n += 1 + (o.isInstancedMesh ? o.count : 0); }
      for (const c of o.children) walk(c, no, vis);
    };
    if (this.world) walk(this.world.group, false, true);
    this.statics = out;
    return out.length + ':' + n;
  }

  // Aim both pictures at the whole play area, as tightly as it allows (a tighter fit is a sharper shadow).
  fit() {
    const w = this.world, R = w.duel ? w.arena.r + 48 : 186;
    let lo = 1e9, hi = -1e9;
    for (let i = 0; i < 24; i++) for (let k = 0; k <= 6; k++) { const a = (i / 24) * Math.PI * 2, r = (R * k) / 6, h = w.heightAt(Math.cos(a) * r, Math.sin(a) * r); if (h < lo) lo = h; if (h > hi) hi = h; }
    lo -= 3; hi += 46; // room for the tallest tower and tree
    _c.set(0, (lo + hi) / 2, 0);
    const aim = (light, dir) => {
      light.position.copy(_c).addScaledVector(dir, R + 120); light.target.position.copy(_c);
      light.updateMatrixWorld(true); light.target.updateMatrixWorld(true);
      _cam.position.copy(light.position); _cam.up.set(0, 1, 0); _cam.lookAt(_c); _cam.updateMatrixWorld(true);
      const inv = _cam.matrixWorldInverse.copy(_cam.matrixWorld).invert();
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
      for (let i = 0; i < 48; i++) for (const y of [lo, hi]) {
        const a = (i / 48) * Math.PI * 2; _v.set(Math.cos(a) * R, y, Math.sin(a) * R).applyMatrix4(inv);
        if (_v.x < x0) x0 = _v.x; if (_v.x > x1) x1 = _v.x; if (_v.y < y0) y0 = _v.y; if (_v.y > y1) y1 = _v.y; if (_v.z < z0) z0 = _v.z; if (_v.z > z1) z1 = _v.z;
      }
      const c = light.shadow.camera;
      c.left = x0; c.right = x1; c.bottom = y0; c.top = y1; c.near = Math.max(1, -z1 - 4); c.far = -z0 + 4; c.updateProjectionMatrix();
      return [(x1 - x0) / light.shadow.mapSize.x, (y1 - y0) / light.shadow.mapSize.y];
    };
    this.texel = aim(this.sunB, SUN_DIR);
    this.skyTexel = aim(this.sky, _v.set(0.004, 1, 0.002).normalize().clone());
  }

  // Called by Game.render around the frame that draws the game scene. The bake rides on that frame's own shadow
  // pass: for that one frame only the map casts, so nothing that moves is ever frozen into the picture.
  pre(scene) {
    if (!this.pending || !this.world || scene !== this.g.scene || !this.sunB.visible) return;
    this.pending = false; this.bakes = (this.bakes || 0) + 1;
    this.sig = this.collect();
    this.fit();
    const dyn = [];
    scene.traverse((o) => { if (o.isMesh && o.castShadow && !o._bk) { o.castShadow = false; dyn.push(o); } });
    for (const o of this.statics) o.castShadow = true;
    this._dyn = dyn;
    this.sunB.shadow.needsUpdate = this.sky.shadow.needsUpdate = true;
    this.g.renderer.shadowMap.needsUpdate = true;
  }

  post() {
    if (!this._dyn) return;
    for (const o of this._dyn) o.castShadow = true;
    this._dyn = null;
    this.ready = !!(this.sunB.shadow.map && this.sky.shadow.map);
    this.applyNear();
    this.setRadii();
  }

  // Scenery that finishes building a moment after the stage appears (and anything that shows or hides later) is
  // picked up by baking again. Checked often at first, then every few seconds.
  tick(now) {
    if (this.ready && this.near && this.nearR > 0 && this.sunB.visible) this.nearPick(false);
    if (!this.world || !this.sunB.visible || this.pending || now < this.nextScan) return;
    this.nextScan = now + (this.scanN++ < 6 ? 1.5 : 5);
    if (this.collect() !== this.sig) this.pending = true;
  }

  applyNear(redraw = true) {
    if (this.ready && this.near && this.nearR > 0) this.nearPick(true);
    else { const on = !this.ready || this.near; for (const o of this.statics) o.castShadow = on; this.dropProxies(); }
    if (redraw) this.g.renderer.shadowMap.needsUpdate = true;
  }

  // The switches the lighting code reads: lamp 1's radius 1 = baked shadow only beyond the live picture, 2 = everywhere,
  // 0 = off. Lamp 2's radius 1 + K = sky shade of strength K, 0 = off.
  setRadii() {
    const on = this.ready && !this.mute && this.sunB.visible;
    this.sunB.shadow.radius = on ? (this.near && !(this.nearR > 0) ? 1 : 2) : 0; /* (with near statics the baked picture carries the map everywhere; the live one only sharpens it close by) */
    this.sky.shadow.radius = on && this.skyOn ? 1 + this.K : 0;
  }

  // The governor moved a tier (perf.js).
  tier() { if (this.ready) this.applyNear(); this.setRadii(); }
}
