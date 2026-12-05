// Client-side views of networked things: other players, mobs, bosses, the
// demon and NPCs. They interpolate toward the latest snapshot.
import { updateWeaponFlames } from './flameweapon.js';
import { PERF } from './perf.js';
import { makeRiderBoard, RiderAnim, unpackBoard } from './skate.js';
import { animateWeapon, makeWeapon } from './weapons.js';
import * as THREE from 'three';
import { MOBS, MOB_TYPES, MOB_ARM_IDS, armedBase, BOSSES, NPCS, NPC_TYPES, CLASS_BY_ID, WEAPON_BY_ID, MINI, ELITE } from './data.js';
import { makeHumanoid, makeMob, makeBoss, makeDemon, makeNameplate } from './models.js';
import { makeCharacterModel, flushSwipes, setCharacterScale, STEP_KIND, stepAccum } from './characters.js';
import { makeMobRig, MOB_LOOKS, makeVikingAxe, MOB_WIND, MOB_WIND_BIG } from './mobrig.js';
import { muOn, LOWGRAV, BIG_HEAD, HEAD_SCALE } from './mutators.js';
import { makeOrbitBlades, makeFireRing, auraRadius } from './duelfx.js';
import { makeJetpack, jetFx } from './jetpack.js';
import { makeWings, setWings } from './wings.js';
import { Drone, Turret } from './drone.js';
import * as thermes from './thermes.js';
import { CHAR_BY_ID } from './characters.js';

const lerpA = (a, b, t) => { const d = Math.atan2(Math.sin(b - a), Math.cos(b - a)); return a + d * t; };

const barGeo = new THREE.PlaneGeometry(1, 0.1);
const barBg = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.6, depthTest: false });
const barFg = new THREE.MeshBasicMaterial({ color: 0xff3a3a, depthTest: false });
const barFgMini = new THREE.MeshBasicMaterial({ color: 0xffc233, depthTest: false });
const barFgEcho = new THREE.MeshBasicMaterial({ color: 0xc070ff, depthTest: false });
const barFgNpc = new THREE.MeshBasicMaterial({ color: 0x5aff7a, depthTest: false });

function hpBar(width, fgMat = barFg) {
  const g = new THREE.Group();
  const bg = new THREE.Mesh(barGeo, barBg);
  bg.scale.set(width + 0.06, 1.6, 1);
  const fg = new THREE.Mesh(barGeo, fgMat);
  fg.scale.x = width;
  fg.position.z = 0.001;
  bg.renderOrder = fg.renderOrder = 9;
  g.add(bg, fg);
  g.userData = { fg, width };
  g.visible = false;
  return g;
}
function setBar(bar, frac, camera, always) {
  frac = Math.max(0, Math.min(1, frac || 0)); /* (a body over its listed health, a test dummy or a buffed boss, drew its bar hundreds of metres long: the "red laser lines" of critic round 3) */
  bar.visible = frac > 0.001 && (always || frac < 0.999); /* (critic review 12: a body with nothing left, waiting for its death to come back from the sim, showed an empty grey box) */
  if (!bar.visible) return;
  const w = bar.userData.width;
  bar.userData.fg.scale.x = Math.max(0.001, w * frac);
  bar.userData.fg.position.x = -(w - w * frac) / 2;
  /* faces the eye whichever way the body is turned (it copied the camera's turn straight into the body's own frame, so the bar was seen square-on only by a body facing north or south and went edge-on, down to a pixel wide, for one facing east or west: kit round 7) */
  if (bar.parent) { bar.parent.getWorldQuaternion(_barQ).invert(); bar.quaternion.copy(_barQ).multiply(camera.quaternion); } else bar.quaternion.copy(camera.quaternion);
}
const _barQ = new THREE.Quaternion();

export class RemotePlayerView {
  constructor(scene, id, p) {
    this.scene = scene;
    this.id = id;
    this.cls = CLASS_BY_ID[p.c] || CLASS_BY_ID.pyre;
    this.model = makeCharacterModel(p.ch || 'veteran', () => makeHumanoid({ color: this.cls.color, accent: this.cls.accent, hood: p.c === 'pyre' || p.c === 'gale' }), p.sk);
    this.plate = makeNameplate(String(p.n || 'Player').slice(0, 16), this.cls.css);
    this.plate.position.y = 2.35;
    this.plate.visible = false; // the DOM ally tag (src/allytags.js) replaces it
    this.model.add(this.plate);
    this.boardObj = makeRiderBoard();
    this.model.add(this.boardObj);
    this.rider = new RiderAnim();
    this.rb = { h: 0, s: 0, lean: 0, pushT: -1, brake: false, air: false, ollieN: 0, kick: 0, aimT: 0, ci: 0 };
    // The jetpack (Perfect Shop) shows on a teammate's back while they have it equipped (presence jp), jets lit when flying.
    const def = CHAR_BY_ID[p.ch] || {};
    this.pack = makeJetpack();
    this.pack.position.set(0, (def.height || 1.8) * 0.7, -(def.packZ ?? 0.2));
    this.pack.visible = false;
    this.model.add(this.pack);
    this.wings = makeWings(); // Wings (gear) show on the back too: presence jp 3 idle, 4 soaring, 5 flapping
    this.wings.position.set(0, (def.height || 1.8) * 0.74, -(def.packZ ?? 0.2) + 0.02);
    this.wings.visible = false; this.wingSpread = 0;
    this.model.add(this.wings);
    this.jetLevel = 0;
    scene.add(this.model);
    this.pos = new THREE.Vector3();
    this.target = new THREE.Vector3();
    this.yaw = 0;
    this.init = false;
    this.t = Math.random() * 10;
    this.shieldWas = 0;
  }
  update(p, dt, camera, fx) {
    this.t += dt;
    if (Array.isArray(p.p)) this.target.set(p.p[0] / 10, p.p[1] / 10, p.p[2] / 10);
    if (!this.init) { this.pos.copy(this.target); this.init = true; }
    if (this.pos.distanceTo(this.target) > 12) this.pos.copy(this.target);
    else this.pos.lerp(this.target, Math.min(1, dt * 14));
    this.yaw = lerpA(this.yaw, (p.ry || 0) / 100, Math.min(1, dt * 14));
    this.pitch = (p.pt || 0) / 100;
    this.model.position.copy(this.pos);
    this.model.rotation.y = this.yaw;
    /* Flinch: every hit this player takes (presence 'hu' counts them) rocks the body back for a moment, so you can see your blow land. */
    if (p.hu !== this._hu) { if (this._hu !== undefined && p.al) this.flT = 0.3; this._hu = p.hu; }
    if (this.flT > 0) { this.flT -= dt; this.model.rotation.order = 'YXZ'; this.model.rotation.x = -0.22 * Math.sin(Math.PI * Math.max(0, this.flT) / 0.3); } else if (this.model.rotation.x) this.model.rotation.x = 0;
    setCharacterScale(this.model, this.size || 1); // duel fighters are drawn larger (game sets size)
    const riding = p.sb > 0 && p.al;
    this.boardObj.visible = !!riding;
    if (riding) {
      // Sideways skater stance, same pose code as the local player; teammates send heading, lean and a packed state.
      const rb = unpackBoard(this.rb, p), fire = p.ml || p.ct;
      if (this.boardObj.userData.ci !== rb.ci) this.boardObj.userData.setColor(rb.ci);
      if (fire) rb.aimT = 1;
      const dy = this.prevY === undefined ? 0 : (this.pos.y - this.prevY) / Math.max(dt, 1e-3);
      this.vyEst = (this.vyEst || 0) + (dy - (this.vyEst || 0)) * Math.min(1, dt * 10);
      const pitch = rb.air ? 0 : -Math.atan(THREE.MathUtils.clamp(this.vyEst / Math.max(rb.s, 2), -0.6, 0.6));
      this.slopeP = (this.slopeP || 0) + (pitch - (this.slopeP || 0)) * Math.min(1, dt * 6);
      this.rider.pre(this.model, this.boardObj, rb, dt, { pos: this.pos, yaw: this.yaw, fp: false, tilt: { pitch: this.slopeP, roll: 0 }, vy: this.vyEst });
    } else {
      this.model.rotation.set(0, this.yaw, 0);
      this.rider.reset();
    }
    this.prevY = this.pos.y;
    if (p.ml && !this.mlT) { this.mlT = 0.001; this.mlMv = p.mv | 0; }
    if (this.mlT) { this.mlT += dt * 1.8; if (this.mlT >= 1) { this.mlT = p.ml ? 0.001 : 0; this.mlMv = p.mv | 0; } }
    const w = Array.isArray(p.wp) ? p.wp[p.wi || 0] : null;
    if (p.wi === 9) this.model.userData.setWeapon('bare'); /* fists out */
    if (w && WEAPON_BY_ID[w]) this.model.userData.setWeapon(WEAPON_BY_ID[w].kind === 'gear' ? 'bare' : w); // an all-gear loadout fights bare-handed
    // Web Swing: the anchor of the line they hang from (presence sw, tenths of a metre); the left arm reaches for it.
    const sw = Array.isArray(p.sw) && p.sw.length === 3 ? [p.sw[0] / 10, p.sw[1] / 10, p.sw[2] / 10] : null;
    this.model.userData.anim({ speed: riding ? 0 : (p.sp || 0) / 10, pitch: (p.pt || 0) / 100, gun: true, reload: !p.gn && WEAPON_BY_ID[w] && WEAPON_BY_ID[w].kind === 'gun', weapon: true, melee: this.mlT || 0, move: this.mlMv | 0, arc: WEAPON_BY_ID[w] && WEAPON_BY_ID[w].arc, cast: p.ct ? 1 : 0, block: !!p.bk, parry: (this._py = p.bk === 2 ? (this._py < 0 || this._py == null ? 0 : this._py + dt) : -1), dead: !p.al, swing: sw, eyes: p.ey > 0, eyeGlow: p.ey === 2 ? 1 : 0.45 }, dt, this.t);
    { // Flaming Weapons on this fighter ('fw' event sets flameUntil)
      const hot = !!(p.al && this.flameUntil && this.game && this.game.now < this.flameUntil), kk = this.size || 1;
      this.model.userData.flaming = hot; this.model.userData.fwK = kk;
      if (fx) updateWeaponFlames(this.model, fx, hot, this.t || 0, dt, { k: kk, head: [this.pos.x, this.pos.y + 1.62 * kk, this.pos.z] });
    }
    if (fx) flushSwipes(this.model, fx);
    const rig = this.model.userData.rig;
    if (sw && fx && p.al) fx.webLine('r' + this.id, rig ? rig.handWorld('Left') : [this.pos.x, this.pos.y + 1.6, this.pos.z], sw);
    // Jetpack on the back: shown while equipped, flames while they fly (jp 2).
    const jp = p.jp | 0;
    this.pack.visible = jp > 0 && jp < 3 && !!p.al;
    this.wings.visible = jp >= 3 && !!p.al;
    if (this.wings.visible) {
      this.wingSpread += ((jp === 4 ? 1 : jp === 5 ? 0.8 : 0) - this.wingSpread) * Math.min(1, dt * 9);
      setWings(this.wings, this.wingSpread, jp === 5 ? Math.sin(this.t * 22) : 0);
    }
    this.jetLevel += ((jp === 2 ? 1 : 0) - this.jetLevel) * Math.min(1, dt * 8);
    if (fx) jetFx(this.pack, this.pack.visible ? this.jetLevel : 0, fx, dt, this.t);
    // Guardian Drone at a teammate's shoulder (presence dr): this copy aims and flashes but deals no damage.
    if ((p.dr | 0) > 0 && !this.drone) this.drone = new Drone(false, this.game);
    if (this.drone) this.drone.update(dt, { x: this.pos.x, y: this.pos.y, z: this.pos.z, yaw: this.yaw }, (p.dr | 0) > 0 && !!p.al);
    // A teammate's planted turret (presence tr: position and facing): shown while they report it, aiming and flashing, no damage.
    const tr = Array.isArray(p.tr) && p.tr.length === 4 ? p.tr : null;
    if (tr && (!this.turret || Math.hypot(this.turret.obj.position.x - tr[0] / 10, this.turret.obj.position.z - tr[2] / 10) > 0.5)) {
      if (this.turret) this.turret.dispose();
      this.turret = new Turret(false, tr[0] / 10, tr[1] / 10, tr[2] / 10, tr[3] / 100, this.game);
    }
    if (!tr && this.turret) { this.turret.dispose(); this.turret = null; }
    if (this.turret) { this.turret.life = 99; this.turret.update(dt); }
    if (riding) this.rider.post(this.model);
    animateWeapon(this.model.userData.weapon, (p.sn || 0) / 100, dt, !!p.gn); // teammate's minigun rotor, rocket / bolt shown while loaded
    // Quiet footsteps for teammates, softer with distance.
    if (this.audio && p.al && !riding) {
      const cd = Math.hypot(camera.position.x - this.pos.x, camera.position.z - this.pos.z);
      this.stepAcc = stepAccum(this.stepAcc || 0, dt, (p.sp || 0) / 10, true, (vv) => this.audio.footstep(STEP_KIND[p.ch] || 'boot', vv * 0.8 * Math.max(0, 1 - cd / 28)));
    }
    this.dead = !p.al;
    this.specials(p, dt);
    this.alive = !!p.al && !p.out;
    this.hp = p.hp || 0; this.mh = p.mh || 1; this.name = String(p.n || 'Player');
    this.downT = p.al ? 0 : (this.downT || 0) + dt; /* (a teammate who is out for good still falls and lies there two seconds before the body goes) */
    this.model.visible = (!p.out || !!p.al || this.downT < 2.75) && !this.mist && !this.ball && !this.spirit; // Cloud Form: only the mist shows. Snowball: the runner is inside it
  }
  // Orbiting blades and the fire ring of a power-up the other fighter holds.
  specials(p, dt) {
    const ob = p.ob | 0, au = p.au | 0;
    if (ob > 0) {
      if (!this.orbit || this.orbit.userData.n !== ob) { if (this.orbit) this.scene.remove(this.orbit); this.orbit = makeOrbitBlades(ob, this.cls.color); this.scene.add(this.orbit); }
      this.orbit.position.set(this.pos.x, this.pos.y + 1.0, this.pos.z);
      this.orbit.rotation.y += dt * 3.4;
    } else if (this.orbit) { this.scene.remove(this.orbit); this.orbit = null; }
    if (au > 0) {
      if (!this.ring) { this.ring = makeFireRing(); this.scene.add(this.ring); }
      this.ring.position.set(this.pos.x, this.pos.y + 0.02, this.pos.z);
      this.ring.userData.set(auraRadius(au), au, this.t);
    } else if (this.ring) { this.scene.remove(this.ring); this.ring = null; }
  }
  dispose() {
    this.scene.remove(this.model);
    if (this.orbit) this.scene.remove(this.orbit);
    if (this.ring) this.scene.remove(this.ring);
    if (this.drone) { this.drone.dispose(); this.drone = null; } // a teammate's / the opponent's sentries leave with them (rematch, round load)
    if (this.turret) { this.turret.dispose(); this.turret = null; }
  }
}

const _dir = new THREE.Vector3();
const _tb = new THREE.Vector3(), _tt = new THREE.Vector3(), MOB_TRAIL = [0.95, 0.9, 0.8];
/* Thrown open by a perfect parry (Game.parryOpen sets openNew/openDur on the view): st.open is 1 while open, easing out over the last 0.25 s,
   and st.openStart is true on the frame it begins (the rig drops any swing in progress, as a stagger does). Counted on the view's own clock. */
function openState(v, st, dt) {
  if (v.openNew) { v.openNew = false; v.openL = v.openDur || 0; st.openStart = true; }
  if (v.openL > 0) { v.openL -= dt; const k = Math.min(1, Math.max(0, v.openL / 0.25)); st.open = k * k * (3 - 2 * k); } else st.open = 0;
}
export class MobView {
  constructor(scene, row, tint) {
    this.scene = scene;
    this.id = row[0];
    this.type = MOB_TYPES[row[1]];
    this.wi = row[11] | 0; // the weapon it carries (MOB_ARM_IDS index + 1)
    this.base = armedBase(this.type, this.wi);
    this.rig = makeMobRig(this.wi ? this.type + '@' + MOB_ARM_IDS[this.wi - 1] : this.type);
    if (this.rig) {
      this.model = this.rig.root;
      this.vh = MOB_LOOKS[this.type].h + (MOB_LOOKS[this.type].float || 0);
    } else {
      this.model = makeMob(this.type, tint);
      this.model.scale.setScalar(this.base.scale);
      this.vh = this.base.height * this.base.scale;
    }
    this.mini = !!row[9];
    if (this.mini) { this.model.scale.multiplyScalar(MINI.size); this.vh *= MINI.size; }
    this.elite = ELITE.kinds[row[10] | 0] || null; // elite modifier: a coloured aura, a little bigger
    if (this.elite && !this.mini) { this.model.scale.multiplyScalar(1.18); this.vh *= 1.18; }
    const s = this.model.scale.x;
    // Heavy-set (Nutty 2026-11-12): half the enemies are built thick, half regular (Nutty 2026-11-12 13:19), a wider and deeper body on the same frame.
    const girth = !this.base.fly && !this.type.startsWith('echo') && (row[0] * 2654435761 >>> 0) % 100 < 50 ? 1.2 + ((row[0] * 40503 >>> 0) % 13) / 100 : 1;
    this.girth = girth;
    if (girth > 1) { this.model.scale.x *= girth; this.model.scale.z *= girth; }
    this.echo = this.type.startsWith('echo'); // a boss team mate: its health bar always shows
    this.bar = hpBar(this.base.radius * 1.8 * (this.mini ? MINI.size : this.echo ? 1.7 : 1), this.mini ? barFgMini : this.echo ? barFgEcho : barFg);
    if (this.echo) this.bar.scale.y = 1.8;
    this.bar.position.y = (this.vh + 0.35) / s;
    this.model.add(this.bar);
    this.bar.scale.setScalar(1 / s); this.bar.scale.x /= girth;
    scene.add(this.model);
    this.x = row[2] / 10; this.z = row[3] / 10; this.y = 0;
    this.fly = !!this.base.fly;
    this.air = this.fly || !!this.base.leap; // follows the height the host sends (flyers, and pouncers mid-leap)
    this.look = MOB_LOOKS[this.type] || {};
    this.fy = this.tfy = (row[8] || 0) / 10;
    this.fvy = 0;
    this.tx = this.x; this.tz = this.z;
    this.yaw = row[6] / 10;
    this.t = Math.random() * 10;
    this.phase = Math.random() * 6;
    this.hp = row[4] / 100;
    this.lastHp = this.hp;
    this.flags = 0;
    this.anim = 0;
    this.spawnT = 0;
  }
  apply(row) {
    this.tx = row[2] / 10; this.tz = row[3] / 10;
    this.hp = row[4] / 100;
    this.flags = row[5];
    this.tyaw = row[6] / 10;
    this.simPos(row[0]);
    this.anim = Math.max(this.anim, row[7] / 9);
    this.tfy = (row[8] || 0) / 10;
  }
  /* (round 56: where the sim runs on this machine (playing alone, or hosting), the body is placed and turned from the sim itself, every frame. The snapshot rounds position to 0.1 m and the way it faces to 0.1 rad (5.7 degrees), and comes about 20 times a second, so a body stood up to 5 cm out and 2.9 degrees off by where on the map it stood, and a body knocked back moved in steps whose timing against the blow changed from run to run: the lean from being driven back changed with it, and an overhead's fold on a heavy body peaked up to 2.4 degrees lower) */
  simPos(id) { const S = this.game && this.game.sim, sm = S && S.mobs && !globalThis.__q10 ? S.mobs.get(id ?? this.id) : null; if (sm && sm.id === (id ?? this.id)) { this.tx = sm.x; this.tz = sm.z; this.tyaw = sm.yaw; } }
  update(dt, world, camera, fx) {
    this.simPos();
    if (this._holdF > 0) { if (--this._holdF === 0 && this._react) { const r = this._react; this._react = null; r(); } return; } /* (critic review 14: struck, the body is held exactly as it was, pose and place, for the blow's frame and the next; then it reacts) */
    /* A blow that should have killed it (game.js damage sets preDie): the fall starts at once, here, and carries on from the dying list
       when the death comes back from the sim a few frames later. If no death comes within 0.45 s it was not a kill: back on its feet. */
    if (this.preDie != null && this.rig) { if (this.preDieN > 0 && !this._gore) this.preDieN--; /* (round 50: not once it has been cut: a body with its head off stood up to 12 frames waiting its turn) */ /* (a later body of the same swing: it stands, rocked by the blow, until its turn to go) */ else { this.preDieT = (this.preDieT || 0) + dt; if (this.preDieT < 0.45 || this._gore) { this.dying(dt); return; } /* (round 52: game time, not the wall clock; and a body that has been cut never gets back up: the critic saw decapitated bodies stand up headless 0.4 s after the cut, with a grey bar, when the hit's local health guess said dead and the sim did not) */ this.preDie = null; this.preDieT = 0; if (this.rig.undie) this.rig.undie(); this.bar.visible = true; } }
    /* Hit stop: the instant a blow lands, the struck body stops dead for a heartbeat (the same beat the player's own
       swing hangs for, player.js hitStop), so blade and body read as one collision instead of passing through
       each other. Everything freezes together: stride, swing, the capture, the drift toward the host's position. */
    if (this.hsT > 0) { this.hsT -= dt; dt = 1e-4; }
    this.t += dt;
    this.spawnT += dt;
    const ox = this.x, oz = this.z, oy = this.y;
    const k = Math.min(1, dt * 10);
    this.x += (this.tx - this.x) * k;
    this.z += (this.tz - this.z) * k;
    const speed = Math.hypot(this.x - ox, this.z - oz) / Math.max(dt, 1e-3);
    this.ground = world.heightAt(this.x, this.z);
    const air = this.air || this.tfy > 0 || this.fy > 0.01; // hurled ground mobs ride the host's height too
    if (air) this.fy += (this.tfy - this.fy) * Math.min(1, dt * (this.fly ? 8 : 16));
    this.y = this.ground + (air ? this.fy : 0);
    this.yaw = lerpA(this.yaw, this.tyaw ?? this.yaw, Math.min(1, dt * 10));
    const rise = this.fly ? 1 : Math.min(1, this.spawnT / 0.6);
    const fl = this.rig ? (MOB_LOOKS[this.type].float || 0) : 0;
    const bob = fl ? Math.sin(this.t * 2 + this.phase) * 0.12 : 0;
    this.model.position.set(this.x, this.y + fl + bob - (1 - rise) * 1.8, this.z);
    this.model.rotation.y = this.yaw;
    this.anim = Math.max(0, this.anim - dt * 3);
    // Held still by ice.
    const frozen = this.flags & 1 ? 1 : 0;
    const hpDrop = this.lastHp - this.hp, hit = hpDrop > 1e-4; this.lastHp = this.hp;
    /* only a real bite stops a body: sustained gunfire would otherwise hold a crowd paralysed, so small, fast
       hits pass straight through and no one body can be stopped more than about five times a second */
    if (hit && hpDrop > 0.035 && this.t - (this.hsAt ?? -9) > 0.18 && !(this.rig && this.rig.strikeN > 0)) /* (not a body a melee blow has just rocked, critic review 7: the stop froze it mid-flinch a few frames after the blade landed) */ { this.hsAt = this.t; this.hsT = Math.min(0.085, 0.025 + hpDrop * 0.5); }
    // Staggered (flag 32): the body stops dead and jolts; the rig gets a heavier flinch the moment it starts.
    const stag = (this.flags & 32) !== 0, stagStart = stag && !this.stagWas; this.stagWas = stag;
    if (this.rig) {
      const dx = this.x - camera.position.x, dz = this.z - camera.position.z, d = Math.hypot(dx, dz);
      camera.getWorldDirection(_dir);
      const behind = d > 4 && (dx * _dir.x + dz * _dir.z) / d < -0.2;
      const far = behind ? 0.2 : d < 16 ? 0 : d < 36 ? 0.05 : d < 80 ? 0.12 : 0.3;
      // With three times the crowd on a bigger map, anything a long way off is not drawn at all (nearer on the lower graphics tiers).
      const seen = d < 70 + 35 * Math.min(1, PERF.lod); /* (locked-fps pass 2026-11-30: was 75 + 55; far bodies cost draw calls for a few pixels) */
      if (seen !== this.seen) { this.seen = seen; this.model.visible = seen; }
      if (this.rig.setLod) this.rig.setLod(d);
      const st = { shv: frozen ? 0 : Math.max(0, -((this.x - ox) * Math.sin(this.yaw || 0) + (this.z - oz) * Math.cos(this.yaw || 0)) / Math.max(dt, 1e-3)), /* (driven backward: the rig leans and steps with it) */ /* (shoved while staggered: the rig leans and steps with it, critic review 23) */ speed: frozen || stag || (this.game && this.openUntil > this.game.now) ? 0 : speed, /* (thrown open by a parry: it reels, it does not walk off while sliding back; critic round 3) */ attack: this.anim, frozen, hit, stagger: stagStart, block: (this.flags & 128) !== 0, hpow: hit ? Math.min(2.2, 0.8 + hpDrop * 4) : 1, wind: this.base.slam ? MOB_WIND_BIG : MOB_WIND };
      /* the blow's direction (Game.damage leaves it on this view: world x, y, z and when), turned into this body's own frame */
      openState(this, st, dt);
      if ((hit || stagStart) && this.hd && performance.now() - this.hdT < 700) { const sn = Math.sin(this.yaw), cs = Math.cos(this.yaw), h = this.hd; st.hx = h[0] * cs - h[2] * sn; st.hy = h[1]; st.hz = h[0] * sn + h[2] * cs; st.hzone = this.hdZ; }
      if (this.fly) {
        // Wing beat and body pitch follow the climb or dive.
        const vy = (this.y - oy) / Math.max(dt, 1e-3);
        st.vy = vy; st.frozen = frozen;
        st.pitch = THREE.MathUtils.clamp(Math.atan2(-vy, Math.max(speed, 1.5)) * 0.8 + 0.12, -0.7, 1.0);
      }
      { const G = this.game, P = G && G.player; this.rig.guardRay = G && G.fpNow && P && P.blocking && d < 4 && !(P.weapon && P.weapon.shield) && G.guardRayNow ? G.guardRayNow() : null; } /* (a player guarding in first person: mobrig.js steers the last frames of a swing toward the guard) */
      if (st.openStart && camera) this.rig._opCam = camera; /* (round 51: the rig works out which way across the view its parry reel goes) */
      if (seen) this.rig.update(st, dt, far);
      /* off the lens (critic review 11): through your eyes no enemy's head comes within 0.95 m of the camera (one had filled 68-100% of the view
         across, his head over your bat). The body is set back along the ground, in the picture only, by however much its head is too near */
      if (seen && d < 2.2 && this.game && this.game.fpNow) { const hb = this.rig.b && this.rig.b.get('Head'); if (hb) { hb.updateWorldMatrix(true, false); const e = hb.matrixWorld.elements, hx = e[12] - camera.position.x, hy = e[13] - camera.position.y, hz = e[14] - camera.position.z, hd = Math.hypot(hx, hy, hz);
        if (hd < 0.95) { const hh = Math.hypot(hx, hz) || 1e-3, need = Math.sqrt(Math.max(0, 0.95 * 0.95 - hy * hy)) - hh; if (need > 0) { this.model.position.x += hx / hh * need; this.model.position.z += hz / hh * need; this.model.updateMatrixWorld(true); } } } }
      if (st.openStart && fx && fx.swipes) { const sw = fx.swipes.get(this); if (sw) sw.pts.length = 0; } /* (parried: its swing trail goes at once, critic review 10) */
      /* Every swing announces itself. The weapon cuts the air as it starts, a heavy body growls as it loads a slam,
         and the slam marks the ground it will come down in for the whole wind-up, so a blow can be read and stepped
         out of instead of simply landing. */
      if (this.rig.atkN !== this._swN) {
        const again = this._swN !== undefined; this._swN = this.rig.atkN;
        const G = this.game;
        const slam = !!this.base.slam, reach = slam ? 34 : 24;
        if (again && G && G.audio && d < reach && !frozen) {
          const k = Math.max(0, 1 - d / reach);
          G.audio.play(slam ? 'windup' : 'swing_mob', k * (slam ? 0.95 : 0.6));
          if (slam && G.el) {
            const r = Math.max(2.4, (this.base.range || 2.6) * 0.85);
            G.el.telegraph([this.x + Math.sin(this.yaw) * r * 0.55, 0, this.z + Math.cos(this.yaw) * r * 0.55], r, MOB_WIND_BIG * 0.9, 0xff7a2a);
          }
        }
      }
      this.onScreen = seen && !behind; // sparks, auras and halos are only worth making for a body that is actually drawn
      /* an armed enemy's weapon leaves a faint streak through the cut, so a swing can be read and dodged (Nutty 2026-11-25) */
      if (seen && fx && d < 34 && this.rig.trailU > 0 && this.rig.bladeSpan(_tb, _tt)) fx.swipe(this, _tb, _tt, this.model.position, this.rig.trailU, 0.42, MOB_TRAIL);
    } else this.model.userData.anim({ speed: frozen || stag ? 0 : speed, attack: this.anim, phase: this.phase, frozen }, frozen ? 0 : dt, this.t);
    // Every enemy shows its health once you are close enough; hurt ones stay visible from further away, champions always.
    const bd = Math.hypot(this.x - camera.position.x, this.z - camera.position.z);
    // Only enemies near the camera cast shadows (the frame-rate governor sets how near).
    this.bd = bd; const shad = bd < PERF.mobShadow && !!this.shadPick; /* (and only the nearest few: Game.pickShadows, locked-fps pass 2026-11-30) */
    if (shad !== this.shad) {
      if (!this.shMeshes) { this.shMeshes = []; this.model.traverse((o) => { if (o.isMesh && o.castShadow) this.shMeshes.push(o); }); }
      this.shad = shad;
      for (const o of this.shMeshes) o.castShadow = shad;
    }
    this.bar.position.y = (this.vh * (muOn(BIG_HEAD) && this.rig ? 1.22 : 1) + 0.35) / this.model.scale.x; // clear of a Big Head
    { /* within 4 m the bar rides above the head itself (critic review 8: at 1.5 m a body leaning in to strike had its bar across its chest, the bar standing over its feet); fully so at 2.5 m and nearer */
      const hb = this.rig && this.bar.visible && bd < 4 && this.rig.b && this.rig.b.get('Head'), B = this.bar;
      this._barD = bd;
      if (hb) { const k = THREE.MathUtils.smoothstep(4 - bd, 0, 1.5), e = hb.matrixWorld.elements, lp = _dgP[0].set(e[12], e[13] + 0.55, e[14]); /* (critic review 13: the bar's bottom edge 0.15 m or more above the top of a cap; 0.4 m over the head bone touched it, critic review 12 had found 0.62 m a head too high) */
        { let q = _dgP[1].copy(lp).project(camera); if (q.z < 1 && q.y > 0.86) { /* (the head is up against the top of the view: the bar is brought a little toward the eye, clear of the head, and down inside the view) */
            const dc = lp.distanceTo(camera.position) || 1, pull = Math.min(0.3, dc * 0.4) / dc; lp.x += (camera.position.x - lp.x) * pull; lp.z += (camera.position.z - lp.z) * pull;
            q = _dgP[1].copy(lp).project(camera); const dep = -_dgP[2].copy(lp).applyMatrix4(camera.matrixWorldInverse).z; if (q.y > 0.86 && dep > 0.05) lp.y -= (q.y - 0.86) * dep * Math.tan((camera.fov || 70) * Math.PI / 360); }
          this._barD = bd + (Math.hypot(lp.x - camera.position.x, lp.z - camera.position.z) - bd) * k; }
        this.model.worldToLocal(lp); B.position.x = lp.x * k; B.position.z = lp.z * k; B.position.y += (lp.y - B.position.y) * k; }
      else if (B.position.x || B.position.z) { B.position.x = 0; B.position.z = 0; } }
    setBar(this.bar, this.hp, camera, this.mini || this.echo || bd < 30 || (this.hp < 0.999 && bd < 55));
    { const B = this.bar; if (this._barSX === undefined) { this._barSX = B.scale.x; this._barSY = B.scale.y; } const W = B.userData.width || 1, f = Math.min(1, Math.max(this._barD < bd ? 0.02 : 0.25, 0.1 * (this._barD ?? bd ?? 0) / W)); /* (_barD: the bar's own distance when it rides a head that leans in closer than the feet) */ B.scale.x = this._barSX * f; B.scale.y = this._barSY * Math.max(0.6, f); } /* (never wider than about 80 px on a 1600 px screen: close up in first person the bar covered faces, outside critic 2026-11-30) */
    if (this.mini) {
      if (Math.random() < 0.18) fx.glow.emit({ p: [this.x + (Math.random() - 0.5) * 2, this.y + 0.1, this.z + (Math.random() - 0.5) * 2], v: [0, 1.4, 0], life: 0.8, s0: 0.9, s1: 0.2, c0: [1, 0.8, 0.3, 0.5], c1: [1, 0.55, 0.1, 0] });
    }
    const H = this.vh;
    if (this.elite && bd < 70 && this.onScreen !== false) {
      const c = this.elite.color, sh = this.flags & 64;
      if (Math.random() < 0.55) fx.glow.emit({ p: [this.x + (Math.random() - 0.5) * 1.0, this.y + Math.random() * H, this.z + (Math.random() - 0.5) * 1.0], v: [0, 1.0, 0], life: 0.55, s0: 0.7, s1: 0.15, c0: [c[0], c[1], c[2], 0.85], c1: [c[0], c[1], c[2], 0] });
      fx.glow.emit({ p: [this.x, this.y + H * 0.55, this.z], life: 0.06, s0: H * (sh ? 2.1 : 1.5), s1: H * (sh ? 2.1 : 1.5), c0: [c[0], c[1], c[2], sh ? 0.3 : 0.16], c1: [c[0], c[1], c[2], sh ? 0.25 : 0.1] }); // a halo you can spot from far away
    }
    // Ability wind-up (bit 8: bomber fuse, pouncer crouch, necromancer cast, archer aim, ogre smash) and per-type ambience.
    const L = this.look;
    if (bd < 55 && this.onScreen !== false) {
      if (this.flags & 8 && L.tele) {
        const c = L.tele;
        for (let i = 0; i < 2; i++) fx.glow.emit({ p: [this.x + (Math.random() - 0.5) * 0.9, this.y + Math.random() * H, this.z + (Math.random() - 0.5) * 0.9], v: [0, 1.5, 0], life: 0.35, s0: 0.7, s1: 0.1, c0: [c[0], c[1], c[2], 0.9], c1: [c[0], c[1], c[2], 0] });
        if (Math.random() < 0.12) fx.glow.emit({ p: [this.x, this.y + H * 0.6, this.z], life: 0.12, s0: H * 1.6, s1: H * 1.2, c0: [c[0], c[1], c[2], 0.35], c1: [c[0], c[1], c[2], 0] });
      }
      if (L.aura && Math.random() < 0.3) {
        const px = this.x + (Math.random() - 0.5) * 0.8, pz = this.z + (Math.random() - 0.5) * 0.8;
        if (L.aura === 'fire') fx.fire.emit({ p: [px, this.y + Math.random() * H, pz], v: [0, 1.8, 0], life: 0.5, s0: 0.55, s1: 0.1, c0: [1, 0.6, 0.15, 0.9], c1: [0.8, 0.1, 0, 0], turb: 3 });
        else if (L.aura === 'poison') fx.glow.emit({ p: [px, this.y + H * (0.2 + Math.random() * 0.5), pz], v: [0, -0.5, 0], life: 0.7, s0: 0.3, s1: 0.1, c0: [0.5, 1, 0.15, 0.8], c1: [0.4, 0.8, 0.1, 0] });
        else if (L.aura === 'wisp') fx.glow.emit({ p: [px, this.y + Math.random() * H, pz], v: [0, 0.9, 0], life: 1.0, s0: 0.4, s1: 0.1, c0: [0.3, 1, 0.6, 0.6], c1: [0.2, 0.9, 0.5, 0] });
        else if (L.aura === 'spark') fx.glow.emit({ p: [this.x, this.y + H * 0.95, this.z], v: [(Math.random() - 0.5) * 2, 2.5, (Math.random() - 0.5) * 2], life: 0.3, s0: 0.25, s1: 0.05, c0: [1, 0.8, 0.3, 1], c1: [1, 0.3, 0, 0] });
      }
    }
    const amb = bd < 60 && this.onScreen !== false; // burning, frozen and shocked bodies off screen cost nothing
    if (amb && this.flags & 2) { /* on fire (Nutty 2026-11-28: it must show): flames up the whole body, embers flying off it, dark smoke off the head */
      const R = (this.base.radius || 0.5) * 0.9, n = bd < 25 ? 2 : 1;
      for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, yy = Math.random(); fx.fire.emit({ p: [this.x + Math.sin(a) * R * (1 - yy * 0.4), this.y + yy * H, this.z + Math.cos(a) * R * (1 - yy * 0.4)], v: [(Math.random() - 0.5) * 0.6, 2.2 + Math.random() * 1.6, (Math.random() - 0.5) * 0.6], life: 0.38 + Math.random() * 0.2, s0: 0.3 + Math.random() * 0.22, s1: 0.08, c0: [0.95, 0.5, 0.12, 0.7], c1: [0.7, 0.1, 0, 0], turb: 4 }); }
      if (Math.random() < 0.25) fx.spark.emit({ p: [this.x + (Math.random() - 0.5) * R, this.y + H * (0.4 + Math.random() * 0.6), this.z + (Math.random() - 0.5) * R], v: [(Math.random() - 0.5) * 2.5, 2.5 + Math.random() * 2.5, (Math.random() - 0.5) * 2.5], life: 0.8, s0: 0.09, s1: 0.02, c0: [1, 0.7, 0.25, 1], c1: [1, 0.25, 0, 0], g: 2, turb: 2 });
      if (fx.smoke && Math.random() < 0.3) fx.smoke.emit({ p: [this.x, this.y + H * 1.02, this.z], v: [(Math.random() - 0.5) * 0.4, 1.4, (Math.random() - 0.5) * 0.4], life: 1.1, s0: 0.5, s1: 1.5, c0: [0.08, 0.07, 0.07, 0.5], c1: [0.1, 0.1, 0.1, 0], turb: 1.5 });
    }
    if (amb && this.flags & 1 && Math.random() < 0.4) fx.shard.emit({ p: [this.x + (Math.random() - 0.5) * 0.8, this.y + Math.random() * H, this.z + (Math.random() - 0.5) * 0.8], v: [0, 0.3, 0], life: 0.6, s0: 0.35, s1: 0.1, c0: [0.8, 0.95, 1, 1], c1: [0.6, 0.85, 1, 0] });
    else if (amb && this.flags & 4 && !(this.game && this.openUntil > this.game.now) /* (not on a body thrown open by a parry: its hold reads as 'slowed', and the blue puffs at its feet had nothing to do with a parry; critic review 8) */ && Math.random() < 0.2) fx.glow.emit({ p: [this.x, this.y + 0.3, this.z], v: [0, 0.4, 0], life: 0.6, s0: 1.2, s1: 1.6, c0: [0.6, 0.85, 1, 0.3], c1: [0.6, 0.85, 1, 0] });
  }
  target() {
    if (muOn(BIG_HEAD)) return { id: this.id, kind: 'mob', x: this.x, y: this.y, z: this.z, r: this.base.radius, h: this.vh * 1.17, big: 1, view: this }; // the swollen head sticks up above the body
    return { id: this.id, kind: 'mob', x: this.x, y: this.y, z: this.z, r: this.base.radius, h: this.vh, view: this };
  }
  // Killed: play the fall, then remove. Returns false when finished.
  dying(dt) {
    if (!this.rig) return false;
    if (this._holdF > 0) { if (--this._holdF === 0 && this._react) { const r = this._react; this._react = null; r(); } return true; } /* (held, as in update) */
    this.bar.visible = false;
    if (this.rig.dieT < 0) { /* the blow that killed it, in the body's own frame: the fall follows it */
      this.rig.kill = this.hdK || null;
      if (this.hd && performance.now() - this.hdT < 1500) { const sn = Math.sin(this.yaw), cs = Math.cos(this.yaw), h = this.hd; this.rig.flX = h[0] * cs - h[2] * sn; this.rig.flY = h[1]; this.rig.flZ = h[0] * sn + h[2] * cs;
        const K = this.hdK; if (K && K.awx !== undefined) { this.rig.awX = K.awx * cs - K.awz * sn; this.rig.awZ = K.awx * sn + K.awz * cs; this.rig.kd = K.dist || 0; } } /* (away from the killer and how far, in the same frame: the body is never sent back onto them) */
    }
    // Necromancer: the body only drops; the risen thrall takes its place once it is down.
    if (this.risen && this.rig.dieT > 0.5) return false;
    // Low Gravity: once it has toppled, the body drifts up off the ground, turning slowly, and dwindles away.
    if (muOn(LOWGRAV) && this.rig.dieT > 0.35) {
      const t = this.rig.dieT - 0.35;
      this.model.position.y += dt * (0.5 + t * 0.35);
      this.model.rotation.y += dt * 0.5;
      if (t > 2.4) { const k = Math.max(0.001, 1 - (t - 2.4) / 0.8); this.model.scale.set(this.s0 * k, this.s0 * k / (this.girth || 1), this.s0 * k); if (k <= 0.001) return false; }
      else this.s0 = this.model.scale.x;
      this.rig.die(dt);
      return true;
    }
    if (this.air && this.fy > 0) {
      // A shot flyer drops out of the sky before it settles.
      this.fvy += 22 * dt;
      this.fy = Math.max(0, this.fy - this.fvy * dt);
      this.model.position.y = this.ground + this.fy;
    }
    if (this.rig.dieT < 0) { const hb = this.rig.b && this.rig.b.get('Hips'); this.rig._hy0 = null; if (hb) { hb.updateWorldMatrix(true, false); const e = hb.matrixWorld.elements, W = this.game && this.game.world; this.rig._hy0 = e[13] - (W ? W.heightAt(e[12], e[14]) : 0); } } /* (the hips where the living body had them, before the death's first pose) */
    const more = this.rig.die(dt); this.riseCap(); this.deadGuard(dt); this.headlessFloor(); return more; /* (round 55: the floor and ceiling last, after the slide away from the camera: on a slope the slide moved the ground under the hips) */
  }
  /* (round 52: a body killed low, crouched or caught in a lunge, came up as the death took it: its hips rose 0.06-0.54 m in a frame. For the first second of the fall they rise at most 2 cm over the lowest they have been since the blow (at 0.3 s a kneeling body came back up 0.2 m once it was let go). Read off the bones as die() left them, so it holds on the frame itself) */
  riseCap() {
    const r = this.rig, hb = r && r.b && r.b.get('Hips'); if (!hb || !this.model || !(r.dieT >= 0) || globalThis.__noRise) return; if (r.dieT >= (globalThis.__riseT ?? 1.0)) return;
    hb.updateWorldMatrix(true, false); const e = hb.matrixWorld.elements, W = this.game && this.game.world, y = e[13] - (W ? this.groundUnder(W, e[12], e[14]) : 0); /* (height over the ground under the hips: a body falling down a slope must not end up higher over it) */ if (r._hy0 == null || y < r._hy0) { r._hy0 = y; return; } /* (from the lowest the hips have been so far in the fall) */ if (y > r._hy0 + 0.02) { const d = y - r._hy0 - 0.02; this.model.position.y -= d; this.model.updateMatrixWorld(true); }
  }
  /* (round 54: a body with its head off is down below 0.8 m within 20 frames: one plain slump in 380 kept its hips at 0.92 m over the ground under them for 64 frames.) (round 55: on a steep slope, where the ground under the hips lies up to 0.66 m below the ground under the feet, a slump that has come down as usual still has its hips 1.3-1.4 m over it, and the old guard, from 0.25 s at 7 cm a frame, took 22-45 frames. Now a ceiling on the hips over the ground under them falls from 1.45 m at 0.2 s to 0.72 m at 0.31 s and holds there; an ordinary slump is under it all the way down and is not touched. Given back, 4 cm a frame, only once the hips are 0.17 m under the line, so the two never take turns near it. Run again from game.js after the slides) */
  /* (fps, round 57: the ground under a falling body's hips was looked up three times a frame, by riseCap, headlessFloor and headlessFloor again
     last in the frame. While the hips have not moved along the ground the last height is used: same point, same answer) */
  groundUnder(W, x, z) { if (x === this._guX && z === this._guZ && W === this._guW) return this._guG; const h = W.heightAt(x, z); this._guX = x; this._guZ = z; this._guW = W; this._guG = h; return h; }
  headlessFloor() {
    const r = this.rig, hb = r && r.b && r.b.get('Hips'); if (!hb || !this.model || !(this._gore === 1 || this._gore === 6) || globalThis.__noHf) return;
    const t = r.dieT ?? -1, T1 = globalThis.__hfT ?? 0.2, T2 = globalThis.__hfT2 ?? 0.31, top = globalThis.__hfY ?? 0.72, c0 = globalThis.__hfC0 ?? 1.45;
    hb.updateWorldMatrix(true, false); const e = hb.matrixWorld.elements, W = this.game && this.game.world, y = e[13] - (W ? this.groundUnder(W, e[12], e[14]) : 0);
    if (y < -0.02 && t < 1.0 && r._sinkT == null && !globalThis.__noFloor) { this.model.position.y += -0.02 - y; this.model.updateMatrixWorld(true); return; } /* (round 55: the hips never more than 2 cm into the ground under them while it falls; also for a body still falling from the live list) */ if (!(t >= T1)) return;
    const cap = Math.max(top, c0 - (c0 - top) * Math.min(1, (t - T1) / (T2 - T1)));
    if (y > cap) { const d = Math.min(y - cap, 0.14); this.model.position.y -= d; r._hfo = (r._hfo || 0) + d; this.model.updateMatrixWorld(true); }
    else if (r._hfo > 0 && y < top - 0.17 && r._hfN !== (this.game && this.game.now)) { r._hfN = this.game && this.game.now; const u = Math.min(r._hfo, 0.04, top - 0.17 - y); this.model.position.y += u; r._hfo -= u; this.model.updateMatrixWorld(true); }
  }
  /* A falling body and the eye (critic review 8: a corpse stretched and came at the camera). While it falls, no part of it comes within 1.5 m of
     the camera: the whole body is slid away along the ground, at 5 m/s at most. Once it lies, a body with any part within 1.2 m of the player goes
     into the ground at once instead of lying its two seconds. And a guard: a body whose head, hips and feet are ever more than 1.5 times as far
     apart as when it died is not drawn. Reads the bones' world matrices as die() left them: nothing is recomputed here. */
  deadGuard(dt) {
    const r = this.rig, g = this.game, b = r && r.b; if (!b || !g || !g.camera || r.dieT < 0) return;
    const P = _dgP; let n = 0; for (const nm of DG_BONES) { const bn = b.get(nm); if (bn) P[n++].setFromMatrixPosition(bn.matrixWorld); } if (n < 2) return;
    let L = 0; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const d = P[i].distanceToSquared(P[j]); if (d > L) L = d; } L = Math.sqrt(L);
    if (this._dgL == null || this._dgR !== r) { this._dgL = Math.max(L, (this.vh || 1) * 0.6); this._dgR = r; } else if (L > this._dgL * 1.5) { this.model.visible = false; this._dgHid = 1; }
    if (!this._dark && r.dieT > 0.8) { this._dark = 1; /* (critic reviews 9 and 10: once it has landed a body is dark and dull, so the pile at your feet does not compete with what is still standing. Its colour is 0.3 of what it was in linear light, about half as bright to the eye (0.7 was applied but could not be seen), and it no longer shines: rough, no metal, no reflection. One dark twin per shared material, made once and kept on it, with the same shader hooks: no body gets a material of its own and no new program is built) */
      const dk = (m) => { if (!m || !m.color || m.userData._isDk) return m; let d = m.userData._dk; if (!d) { d = m.clone(); d.onBeforeCompile = m.onBeforeCompile; d.customProgramCacheKey = m.customProgramCacheKey; d.color.multiplyScalar(0.3); if (d.roughness !== undefined) d.roughness = 1; if (d.metalness !== undefined && d.metalness > 0) d.metalness = 0.001; if (d.envMapIntensity !== undefined) d.envMapIntensity = 0; if (d.specularIntensity !== undefined) d.specularIntensity = 0; if (d.emissive && d.emissiveIntensity !== undefined) d.emissiveIntensity *= 0.3; d.userData = { _isDk: 1 }; m.userData._dk = d; } return d; };
      this.model.traverse((o) => { if (o.isMesh && o.material) o.material = Array.isArray(o.material) ? o.material.map(dk) : dk(o.material); }); }
    /* the pile is kept low (critic reviews 10 and 11): a body lying within 7 m of the player (its middle; 3 m was asked, but bodies flung 5-6 m away stood above the 75%-down line through the eyes) whose head, chest, knees or hands stand more than 0.2 m off the ground is pressed flatter, over about 10 frames (no lower than 0.25 of its height) */
    if (PRESS_FLAT && r.dieT > 0.5) { const pq = g.player && g.player.pos; if (pq && Math.hypot(this.x - pq.x, this.z - pq.z) < 7) { let top = 0; const AB = this._dgAll || (this._dgAll = [...new Set(b.values())].filter((bn) => bn && bn.isBone)); for (const bn of AB) top = Math.max(top, bn.matrixWorld.elements[13] - this.model.position.y); /* (every bone: feet, toes and the gear ropes stood highest in a curled heap, critic review 11) */
      const sy0 = this._sy0 || (this._sy0 = this.model.scale.y), cur = this.model.scale.y / sy0, want = top > 0.2 * cur ? Math.max(0.25, 0.2 * cur / top) : cur; /* (critic review 11: no part of a body at rest more than 0.25 m off the ground within 3 m of the player; was 0.35 m and 0.45 of its height at least) */ if (want < cur - 0.01) this.model.scale.y = sy0 * (cur + (want - cur) * Math.min(1, dt * 8)); } }
    const cp = g.camera.position, pp = g.player && g.player.pos;
    if (r.dieT < 1.0) { let md = 1e9, mx = 0, mz = 0; for (let i = 0; i < n; i++) { const dx = P[i].x - cp.x, dz = P[i].z - cp.z, d = Math.hypot(dx, dz); if (d < md) { md = d; mx = dx; mz = dz; } }
      if (md < 1.5) { if (md < 1e-3) { mx = this.x - cp.x; mz = this.z - cp.z; md = Math.hypot(mx, mz) || 1; mx /= md; mz /= md; md = 0; } else { mx /= md; mz /= md; } const s = Math.min(1.5 - md, 5 * dt); this.x += mx * s; this.z += mz * s; this.tx = this.x; this.tz = this.z; this.model.position.x += mx * s; this.model.position.z += mz * s; } }
    else if (pp && r._sinkT == null) { for (let i = 0; i < n; i++) if (Math.hypot(P[i].x - pp.x, P[i].z - pp.z) < 1.2) { r._sinkT = Math.max(r.dieT, 1.1); break; } }
  }
  dispose() { this.scene.remove(this.model); if (this.drone) this.drone.dispose(); if (this.turret) this.turret.dispose(); }
}

// Turn a bone so the line from it to its child points along a world direction (used to aim the Visitor's gun arm).
const PRESS_FLAT = false; /* (critic review 12: a body pressed flatter in view read as squashed; the pile is kept low by fewer bodies lying at once and dropping where they stand) */
const DG_BONES = ['Head', 'Hips', 'LeftFoot', 'RightFoot'], _dgP = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
const AIM_V = new THREE.Vector3(), AIM_A = new THREE.Vector3(), AIM_C = new THREE.Vector3(), AIM_Q = new THREE.Quaternion(), AIM_W = new THREE.Quaternion(), AIM_P = new THREE.Quaternion();
const AXE_CURL = [0.7, 2.0, 3.2], AXE_THUMB = [[0.3, 0.9, 0.3], [0, 0.8, -0.6], [-0.5, 0.3, -0.8]], AXE_A = new THREE.Vector3(), AXE_B = new THREE.Vector3(), AXE_C = new THREE.Vector3();
const GUN_S = 7, GRIP_FINGERS = ['Index', 'Middle', 'Ring', 'Pinky'], GRIP_CURL = [0.9, 1.5, 1.2];
const GRIP_U = new THREE.Vector3(), GRIP_L = new THREE.Vector3(), GRIP_W = new THREE.Vector3(), GRIP_1 = new THREE.Vector3(), GRIP_2 = new THREE.Vector3(), GRIP_3 = new THREE.Vector3(), GRIP_D = new THREE.Vector3(), GRIP_MA = new THREE.Matrix4(), GRIP_MB = new THREE.Matrix4();
function aimBone(bone, child, dir) {
  if (!bone) return;
  bone.updateWorldMatrix(true, true);
  if (child) { bone.getWorldPosition(AIM_A); child.getWorldPosition(AIM_C).sub(AIM_A).normalize(); }
  else AIM_C.set(0, 1, 0).transformDirection(bone.matrixWorld); // a body with no fingertip bones: a Mixamo bone runs along its own Y
  AIM_Q.setFromUnitVectors(AIM_C, dir);
  bone.getWorldQuaternion(AIM_W).premultiply(AIM_Q);
  bone.parent.getWorldQuaternion(AIM_P).invert();
  bone.quaternion.copy(AIM_P.multiply(AIM_W));
  bone.updateWorldMatrix(false, true);
}

export class BossView {
  constructor(scene, row) {
    this.scene = scene;
    this.idx = row[0];
    this.def = BOSSES[this.idx];
    this.rig = makeMobRig('boss' + this.idx);
    this.model = this.rig ? this.rig.root : makeBoss(this.idx, this.def);
    scene.add(this.model);
    if (this.idx === 6) { this.axe = makeVikingAxe(); this.axeW = -0.7; scene.add(this.axe); } // Thermes' axe, held in his right fist
    if (this.def.visitor) { this.gun = makeWeapon('alienblaster'); this.gun.scale.setScalar(GUN_S); this.gun.traverse((o) => { if (o.isMesh) o.castShadow = true; }); scene.add(this.gun); } // the very same Alien Blaster as on the weapon wall, boss sized
    this.x = row[1] / 10; this.z = row[2] / 10; this.y = 0;
    this.tx = this.x; this.tz = this.z;
    this.yaw = 0; this.t = 0; this.hp = 1; this.anim = 0; this.spawnT = 0;
  }
  apply(row) {
    this.tx = row[1] / 10; this.tz = row[2] / 10;
    this.hp = row[3] / 1000;
    this.anim = Math.max(this.anim, row[4] / 9);
    this.tyaw = row[5] / 10;
    this.charging = row[6];
    // Thermes: row[7] is the current eye-laser yaw (x100), 9999 while he charges them, null otherwise.
    this.laser = row[7] == null || row[7] === 9999 ? null : row[7] / 100;
    this.lasering = row[7] != null;
    this.beamD = row[9] | 0; // The Visitor: how far out its beam lands
    this.flag = row[8] | 0; // Thermes: 1 cleave, 2 sweep, 3 whirlwind. The Visitor: 1 = blaster overheated
  }
  update(dt, world, camera, fx) {
    this.t += dt;
    this.spawnT += dt;
    if (this.snap || Math.hypot(this.tx - this.x, this.tz - this.z) > 20) { this.x = this.tx; this.z = this.tz; this.snap = false; } // a blink: no slide
    const ox = this.x, oz = this.z;
    const k = Math.min(1, dt * (this.charging ? 18 : 8));
    this.x += (this.tx - this.x) * k;
    this.z += (this.tz - this.z) * k;
    const speed = Math.hypot(this.x - ox, this.z - oz) / Math.max(dt, 1e-3);
    this.y = world.heightAt(this.x, this.z);
    this.yaw = lerpA(this.yaw, this.tyaw ?? 0, Math.min(1, dt * 6));
    const rise = Math.min(1, this.spawnT / 2.5);
    const fl = this.rig ? (MOB_LOOKS['boss' + this.idx].float || 0) : 0;
    // A leaping boss (charging === 2) arcs through the air on its way to the landing spot.
    if (this.charging === 2) this.leapT = (this.leapT || 0) + dt; else this.leapT = 0;
    const hop = this.leapT ? Math.sin(Math.min(1, this.leapT / 1.15) * Math.PI) * 11 : 0;
    this.model.position.set(this.x, this.y + hop + fl + (fl ? Math.sin(this.t * 1.3) * 0.3 : 0) - (1 - rise) * 8, this.z);
    this.spin = this.idx === 6 && this.flag === 3 ? (this.spin || 0) + dt * 7.5 : 0; // Thermes' whirlwind
    this.model.rotation.y = this.yaw + this.spin;
    this.anim = Math.max(0, this.anim - dt * 1.5);
    const hit = this.hp < (this.lastHp ?? this.hp) - 0.02; this.lastHp = this.hp;
    if (this.rig) { const st = { speed: this.def.visitor ? 0 : speed, attack: this.spin ? 1 : this.anim, hit, kind: this.idx === 6 ? this.flag : 0 }; openState(this, st, dt); this.rig.update(st, dt, false); } /* The Visitor glides: no walk cycle */
    else this.model.userData.anim({ speed, attack: this.anim }, dt, this.t);
    if (this.def.visitor && this.rig && this.rig.b) {
      // The Visitor holds its blaster out like any gunman: upper arm forward and down, forearm straight at its target, recoil on each shot.
      const B = this.rig.b, ua = B.get('RightArm'), fa = B.get('RightForeArm'), hd = B.get('RightHand');
      if (ua && fa && hd) {
        const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw), kick = this.anim * 0.18;
        aimBone(ua, fa, AIM_V.set(sy * 0.75 - cy * 0.22, -0.62, cy * 0.75 + sy * 0.22).normalize());
        aimBone(fa, hd, (this.aimDir || (this.aimDir = new THREE.Vector3())).set(sy, -0.2 + kick, cy).normalize());
        // The blaster is held like a real pistol: the hand turns so the knuckle row stands upright with the palm inward, the fingers
        // close round the grip and the thumb lies along the far side. Hand, fingers and gun all hang off the aimed forearm, so the
        // whole grip rides the recoil together. (Fitted against close-up renders, 2026-11-11.)
        const F = this.aimDir, U = GRIP_U.set(0, 1, 0).addScaledVector(F, -F.y).normalize(), L = GRIP_L.crossVectors(U, F).normalize();
        hd.updateWorldMatrix(true, true);
        const wr = hd.getWorldPosition(GRIP_W), a1 = B.get('RightHandMiddle1').getWorldPosition(GRIP_1).sub(wr).normalize();
        const a2 = B.get('RightHandPinky1').getWorldPosition(GRIP_2).sub(B.get('RightHandIndex1').getWorldPosition(GRIP_3)); a2.addScaledVector(a1, -a2.dot(a1)).normalize();
        GRIP_MA.makeBasis(a1, a2, GRIP_3.crossVectors(a1, a2)).transpose();
        GRIP_2.copy(U).negate(); GRIP_MB.makeBasis(F, GRIP_2, GRIP_3.crossVectors(F, GRIP_2)).multiply(GRIP_MA);
        AIM_Q.setFromRotationMatrix(GRIP_MB);
        hd.getWorldQuaternion(AIM_W).premultiply(AIM_Q); hd.parent.getWorldQuaternion(AIM_P).invert(); hd.quaternion.copy(AIM_P.multiply(AIM_W)); hd.updateWorldMatrix(false, true);
        for (const f of GRIP_FINGERS) { let t = 0; for (let k = 1; k <= 3; k++) { t += GRIP_CURL[k - 1]; aimBone(B.get('RightHand' + f + k), B.get('RightHand' + f + (k + 1)), GRIP_D.copy(F).multiplyScalar(Math.cos(t)).addScaledVector(L, Math.sin(t))); } }
        aimBone(B.get('RightHandThumb1'), B.get('RightHandThumb2'), GRIP_D.copy(F).multiplyScalar(0.55).addScaledVector(L, 0.75).addScaledVector(U, 0.25).normalize());
        aimBone(B.get('RightHandThumb2'), B.get('RightHandThumb3'), GRIP_D.copy(F).addScaledVector(L, 0.25).normalize());
        aimBone(B.get('RightHandThumb3'), B.get('RightHandThumb4'), GRIP_D.copy(F).addScaledVector(L, -0.1).normalize());
        const gp = this.gun.position;
        hd.getWorldPosition(gp).lerp(B.get('RightHandMiddle1').getWorldPosition(GRIP_1), 0.5).addScaledVector(L, 0.2);
        gp.addScaledVector(U, B.get('RightHandIndex1').getWorldPosition(GRIP_1).sub(gp).dot(U) + 0.2).addScaledVector(F, 0.058 * GUN_S); /* the Halo's grip hangs lower and further back than the old blaster's */
        this.gun.quaternion.setFromRotationMatrix(GRIP_MB.makeBasis(GRIP_1.crossVectors(U, F), U, F));
      }
    }
    if (this.axe && this.rig && this.rig.b) {
      // Thermes holds his axe in a hammer grip: the haft lies across his palm along the knuckle row, the fingers close round it and the
      // thumb locks over them, the blade edge leads where his knuckles point. His wrist cocks the head up while he carries it and snaps
      // it down on a cleave. In the whirlwind his elbow bends so the haft sticks straight out and the edge leads the spin.
      // (Fitted against close-up renders, 2026-11-12.)
      const B = this.rig.b, R = this.rig, hd = B.get('RightHand'), m1 = B.get('RightHandMiddle1'), i1 = B.get('RightHandIndex1'), p1 = B.get('RightHandPinky1');
      if (hd && m1 && i1 && p1) {
        const D = GRIP_D, U = GRIP_U, N = GRIP_L;
        const frame = () => { hd.updateWorldMatrix(true, true); hd.getWorldPosition(GRIP_W); m1.getWorldPosition(GRIP_1); D.copy(GRIP_1).sub(GRIP_W).normalize(); U.copy(i1.getWorldPosition(GRIP_2)).sub(p1.getWorldPosition(GRIP_3)); U.addScaledVector(D, -U.dot(D)).normalize(); N.crossVectors(U, D); };
        const turnHand = (q) => { hd.getWorldQuaternion(AIM_W).premultiply(q); hd.parent.getWorldQuaternion(AIM_P).invert(); hd.quaternion.copy(AIM_P.multiply(AIM_W)); };
        const u = R.atkT >= 0 ? R.atkT / R.atkDur : -1, k = R.atkKind | 0;
        let w = -0.7;
        if (this.spin) {
          const ry = this.model.rotation.y, fx = Math.sin(ry), fz = Math.cos(ry), rx = -fz, rz = fx; // his forward and his right
          const ua = B.get('RightArm'), fa = B.get('RightForeArm');
          aimBone(ua, fa, AIM_V.set(rx * 0.9 + fx * 0.1, -0.45, rz * 0.9 + fz * 0.1).normalize());
          aimBone(fa, hd, AIM_V.set(fx * 0.9 + rx * 0.35, 0.05, fz * 0.9 + rz * 0.35).normalize());
          frame();
          const td = AXE_A.copy(AIM_V), tu = AXE_B.set(rx, 0.12, rz); tu.addScaledVector(td, -tu.dot(td)).normalize();
          GRIP_MA.makeBasis(D, U, AXE_C.crossVectors(D, U)).transpose();
          GRIP_MB.makeBasis(td, tu, AXE_C.crossVectors(td, tu)).multiply(GRIP_MA);
          turnHand(AIM_Q.setFromRotationMatrix(GRIP_MB));
          w = 0;
        } else if (u >= 0 && k === 1) { const t = Math.max(0, Math.min(1, (u - 0.55) / 0.17)); w = -0.5 + 1.2 * t * t * (3 - 2 * t); }
        else if (u >= 0 && k === 2) w = 0.1;
        this.axeW += (w - this.axeW) * Math.min(1, dt * (this.spin ? 30 : 10));
        frame();
        if (this.axeW) { turnHand(AIM_Q.setFromAxisAngle(N, this.axeW)); frame(); }
        const d0 = AXE_A.copy(D), n0 = AXE_B.copy(N), u0 = AXE_C.copy(U);
        for (const f of GRIP_FINGERS) for (let j = 1; j <= 3; j++) { const t = AXE_CURL[j - 1]; aimBone(B.get('RightHand' + f + j), B.get('RightHand' + f + (j + 1)), AIM_V.copy(d0).multiplyScalar(Math.cos(t)).addScaledVector(n0, Math.sin(t))); }
        for (let j = 1; j <= 3; j++) { const t = AXE_THUMB[j - 1]; aimBone(B.get('RightHandThumb' + j), B.get('RightHandThumb' + (j + 1)), AIM_V.copy(d0).multiplyScalar(t[0]).addScaledVector(n0, t[1]).addScaledVector(u0, t[2]).normalize()); }
        const S = hd.getWorldPosition(GRIP_W).distanceTo(m1.getWorldPosition(GRIP_1)) * 8; // sized to his hand
        this.axe.scale.setScalar(S);
        this.axe.position.copy(GRIP_1).addScaledVector(n0, S * 0.042);
        this.axe.quaternion.setFromRotationMatrix(GRIP_MB.makeBasis(n0, u0, d0));
      }
    }
    if (this.idx === 6) {
      // Thermes: pulsing skin and breathing aura, eyes tracked for the laser beams (brighter while they charge).
      thermes.tickThermes(this.model, dt, this.t);
      if (this.laser != null) { this.eyes = this.eyes || [new THREE.Vector3(), new THREE.Vector3()]; thermes.thermesEyes(this.model, this.eyes); }
    }
    if (rise < 1 && Math.random() < 0.8) fx.dustBurst([this.x + (Math.random() - 0.5) * 6, this.y, this.z + (Math.random() - 0.5) * 6], 0.6);
    if (Math.random() < 0.3) {
      const c = new THREE.Color(this.def.glow);
      fx.glow.emit({ p: [this.x + (Math.random() - 0.5) * 3, this.y + Math.random() * this.def.scale * 2.5, this.z + (Math.random() - 0.5) * 3], v: [0, 1, 0], life: 1, s0: 0.6, s1: 0.1, c0: [c.r, c.g, c.b, 0.8], c1: [c.r, c.g, c.b, 0] });
    }
  }
  // Where the Visitor's blaster points from: just ahead of its gun hand.
  muzzle(out) {
    const h = this.rig && this.rig.b && this.rig.b.get('RightHand');
    if (h && this.aimDir && this.gun) { out.copy(this.gun.position).addScaledVector(this.aimDir, 0.33 * GUN_S); out.y += 0.04 * GUN_S; return out; }
    return out.set(this.x + Math.sin(this.yaw) * 3, this.y + 7, this.z + Math.cos(this.yaw) * 3);
  }
  target() { const s = this.def.scale; return { id: 'B', kind: 'boss', x: this.x, y: this.y, z: this.z, r: 0.9 * s, h: 2.9 * s, view: this }; }
  dispose() { this.scene.remove(this.model); if (this.gun) this.scene.remove(this.gun); if (this.axe) this.scene.remove(this.axe); }
}

const DEATH_SCALE = 1.7;
export class DemonView {
  constructor(scene, row) {
    this.scene = scene;
    this.model = makeCharacterModel('death', makeDemon);
    if (this.model.userData.rig) this.model.userData.setWeapon('reaperScythe');
    this.model.scale.setScalar(DEATH_SCALE); // twice the player's height
    scene.add(this.model);
    this.x = row[0] / 10; this.z = row[1] / 10; this.y = 0; this.yaw = 0; this.t = 0; this.anim = 0;
    this.tx = this.x; this.tz = this.z; this.tyaw = 0; this.swing = 0; this.hp = 1;
  }
  apply(row) { this.hp = (row[4] || 1000) / 1000; this.tx = row[0] / 10; this.tz = row[1] / 10; this.tyaw = row[2] / 10; this.anim = Math.max(this.anim, row[3] / 9); }
  mist(fx, x, y, z, n, spread, up) {
    for (let i = 0; i < n; i++) {
      fx.smoke.emit({ p: [x + (Math.random() - 0.5) * spread, y + Math.random() * up, z + (Math.random() - 0.5) * spread], v: [(Math.random() - 0.5) * 2, Math.random() * 1.5, (Math.random() - 0.5) * 2], life: 1.3, s0: 0.9, s1: 2.6, c0: [0.03, 0.05, 0.14, 0.7], c1: [0.04, 0.06, 0.16, 0] });
      if (i % 3 === 0) fx.glow.emit({ p: [x + (Math.random() - 0.5) * spread, y + Math.random() * up, z + (Math.random() - 0.5) * spread], v: [0, 0.8, 0], life: 0.9, s0: 0.5, s1: 0.1, c0: [0.35, 0.5, 1, 0.55], c1: [0.2, 0.2, 0.8, 0] });
    }
  }
  update(dt, world, camera, fx) {
    this.t += dt;
    const ox = this.x, oz = this.z;
    if (Math.hypot(this.tx - this.x, this.tz - this.z) > 10) {
      // Blinked: a burst of cold mist where she left and where she lands.
      this.mist(fx, this.x, world.heightAt(this.x, this.z), this.z, 14, 1.4, 2);
      this.x = this.tx; this.z = this.tz;
      this.mist(fx, this.x, world.heightAt(this.x, this.z), this.z, 14, 1.4, 2);
    }
    const k = Math.min(1, dt * 10);
    this.x += (this.tx - this.x) * k; this.z += (this.tz - this.z) * k;
    const speed = Math.hypot(this.x - ox, this.z - oz) / Math.max(dt, 1e-3);
    this.y = world.heightAt(this.x, this.z);
    // Quick turn onto the target so the swing always faces it.
    this.yaw = lerpA(this.yaw, this.tyaw ?? 0, Math.min(1, dt * (this.anim > 0 ? 22 : 12)));
    this.model.position.set(this.x, this.y, this.z);
    this.model.rotation.y = this.yaw;
    this.anim = Math.max(0, this.anim - dt * 1.5);
    const m = this.anim > 0 ? 1 - this.anim : 0;
    const lean = 0.28 * Math.sin(Math.min(1, m) * Math.PI) + Math.min(0.18, speed / 50);
    this.model.userData.anim({ speed, attack: this.anim, melee: m, pitch: lean, sprint: speed > 5, auraI: 1 + this.anim }, dt, this.t);
    if (Math.random() < 0.6) fx.smoke.emit({ p: [this.x + (Math.random() - 0.5) * 0.8, this.y + 0.1 + Math.random() * 0.5, this.z + (Math.random() - 0.5) * 0.8], v: [0, 0.5, 0], life: 1.6, s0: 0.8, s1: 2.4, c0: [0.03, 0.05, 0.13, 0.55], c1: [0.04, 0.06, 0.16, 0] });
    if (Math.random() < 0.25) fx.glow.emit({ p: [this.x + (Math.random() - 0.5) * 0.7, this.y + 0.2 + Math.random() * 1.6, this.z + (Math.random() - 0.5) * 0.7], v: [0, 1, 0], life: 0.9, s0: 0.35, s1: 0.05, c0: [0.35, 0.5, 1, 0.6], c1: [0.2, 0.2, 0.8, 0] });
    // Cold glow in the hood.
    fx.glow.emit({ p: [this.x, this.y + 1.62 * DEATH_SCALE, this.z], life: 0.05, s0: 2.4 * DEATH_SCALE, s1: 2.4 * DEATH_SCALE, c0: [0.3, 0.45, 1, 0.22], c1: [0.3, 0.45, 1, 0.2] });
    // A pale arc follows the blade through the cut.
    if (m > 0.3 && m < 0.7 && this.model.userData.weapon) {
      const w = this.model.userData.weapon, tip = w.localToWorld(new THREE.Vector3(0.95, 0, 0.82));
      fx.glow.emit({ p: [tip.x, tip.y, tip.z], life: 0.22, s0: 0.5, s1: 0.15, c0: [0.6, 0.75, 1, 0.7], c1: [0.3, 0.4, 1, 0] });
    }
  }
  target() { return { id: 'D', kind: 'boss', x: this.x, y: this.y, z: this.z, r: 0.7 * DEATH_SCALE, h: 2.2 * DEATH_SCALE, view: this }; }
  dispose() { this.scene.remove(this.model); }
}

let _thrallRingMat = null, _thrallRingGeo = null;
export class NpcView {
  constructor(scene, row, ownerName) {
    this.scene = scene;
    this.id = row[0];
    this.type = NPC_TYPES[row[1]];
    this.def = NPCS[this.type];
    const look = { sellsword: 'veteran', hunter: 'kratia', warden: 'scalefang', medic: 'veteran', cleric: 'bonelord' }[this.type] || 'veteran';
    // Zombies (Zombie Staff) are the rotting mob-rig body, not a character avatar.
    // Necromancer thralls are the very enemy that just died, back on its feet with a green ghost-light.
    this.mt = (row[9] | 0) - 1;
    this.thrall = this.type === 'thrall';
    if (this.thrall && this.mt >= 0) { const mtp = MOB_TYPES[this.mt], wi = row[10] | 0; this.mtype = mtp; this.rig = makeMobRig(wi ? mtp + '@' + MOB_ARM_IDS[wi - 1] : mtp); }
    if (!this.rig) this.rig = this.type === 'zombie' || this.thrall ? makeMobRig('zombie' + (this.id % 6)) : null;
    if (this.thrall && this.rig) { // a soft green ring of grave-light under its feet marks a risen ally (its own textures stay as they are)
      _thrallRingMat = _thrallRingMat || new THREE.MeshBasicMaterial({ color: 0x4dff88, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      _thrallRingGeo = _thrallRingGeo || new THREE.RingGeometry(0.55, 0.85, 40).rotateX(-Math.PI / 2);
      this.ring = new THREE.Mesh(_thrallRingGeo, _thrallRingMat); this.ring.position.y = 0.06; this.ring.renderOrder = 3;
      this.rig.root.add(this.ring);
    }
    this.model = this.rig ? this.rig.root : makeCharacterModel(look, () => makeHumanoid({ color: this.def.color, accent: this.def.role === 'Support' ? 0x7dff8a : 0xff6a4a, cape: this.def.role === 'Support', hood: this.type === 'cleric' || this.type === 'medic', skin: 0xb08a6a }));
    const w = { sellsword: 'sword', zombie: null, hunter: 'dmr', warden: 'axe', medic: 'pistol', cleric: null }[this.type];
    if (!this.rig) this.model.userData.setWeapon(w);
    this.gun = this.type === 'hunter' || this.type === 'medic';
    this.plate = makeNameplate((ownerName ? ownerName + "'s " : '') + this.def.name, this.def.role === 'Support' ? '#7dff8a' : '#ffb08a');
    this.plate.position.y = 2.3;
    this.plate.scale.set(2.4, 0.6, 1);
    if (this.def.summoned) this.plate.visible = false; // five zombies would bury the screen in nameplates
    this.model.add(this.plate);
    this.bar = hpBar(1.0, barFgNpc);
    this.bar.position.y = 2.05;
    this.model.add(this.bar);
    scene.add(this.model);
    this.x = row[3] / 10; this.z = row[4] / 10; this.y = 0;
    this.tx = this.x; this.tz = this.z; this.yaw = 0; this.t = 0; this.anim = 0; this.spawnT = 0;
    this.vh = this.rig ? (this.mtype && MOB_LOOKS[this.mtype] ? MOB_LOOKS[this.mtype].h : MOB_LOOKS.zombie0.h) : 1.9;
    if (this.rig) this.bar.position.y = this.vh + 0.3;
  }
  apply(row) { this.tx = row[3] / 10; this.tz = row[4] / 10; this.hp = row[5] / 100; this.tyaw = row[6] / 10; this.anim = Math.max(this.anim, row[7] / 9); }
  update(dt, world, camera, fx) {
    this.t += dt;
    this.spawnT += dt;
    this.fxRef = fx;
    const ox = this.x, oz = this.z;
    if (Math.hypot(this.tx - this.x, this.tz - this.z) > 20) { this.x = this.tx; this.z = this.tz; }
    const k = Math.min(1, dt * 10);
    this.x += (this.tx - this.x) * k; this.z += (this.tz - this.z) * k;
    const speed = Math.hypot(this.x - ox, this.z - oz) / Math.max(dt, 1e-3);
    this.y = world.heightAt(this.x, this.z);
    this.yaw = lerpA(this.yaw, this.tyaw ?? 0, Math.min(1, dt * 8));
    // A summoned zombie claws up out of the ground over ~0.7 s once the pit has opened, still and groaning as it rises.
    const rise = this.thrall ? Math.min(1, Math.max(0, (this.spawnT - 0.5) / 0.6)) : this.rig ? Math.min(1, Math.max(0, (this.spawnT - 0.15) / 0.7)) : 1, er = 1 - (1 - rise) ** 3;
    if (this.thrall) this.model.visible = this.spawnT > 0.5; // the body drops first, then this one climbs out where it lay
    this.model.position.set(this.x, this.y - (1 - er) * this.vh * 1.05 * (this.size || 1), this.z);
    this.model.rotation.y = this.yaw;
    if (this.rig && this.size) this.model.scale.setScalar(this.size); // duel: summoned zombies are twice as big
    this.anim = Math.max(0, this.anim - dt * 3);
    if (this.rig) {
      this.rig.update({ speed: rise < 1 ? 0 : speed, attack: rise < 1 ? 0 : this.anim, frozen: 0 }, dt, 0);
      if (fx) { if (this.thrall) this.necroFx(dt, fx, rise); else this.hellFx(dt, fx, rise); }
    } else this.model.userData.anim({ speed, gun: this.gun, weapon: true, melee: !this.gun && this.anim > 0 ? 1 - this.anim : 0, cast: this.type === 'cleric' && this.anim > 0 ? 1 : 0 }, dt, this.t);
    setBar(this.bar, this.hp ?? 1, camera);
  }
  // Hell-fire clinging to a zombie: small flames and embers streaming off the shoulders and back, a smoulder of smoke and a
  // red-orange glow behind the burning eyes.
  hellFx(dt, fx, rise) {
    const H = this.vh, R = () => Math.random() - 0.5, y = this.model.position.y;
    const k = rise < 0.5 ? 0.3 : 1;
    if (Math.random() < 0.3 * k) fx.fire.emit({ p: [this.x + R() * 0.6, y + H * (0.55 + Math.random() * 0.4), this.z + R() * 0.6], v: [R() * 0.8, 1.2 + Math.random() * 1.2, R() * 0.8], life: 0.45, s0: 0.38, s1: 0.06, c0: [1, 0.5, 0.1, 0.9], c1: [0.8, 0.1, 0.02, 0], turb: 2.5 });
    if (Math.random() < 0.3 * k) fx.spark.emit({ p: [this.x + R() * 0.5, y + H * (0.4 + Math.random() * 0.5), this.z + R() * 0.5], v: [R() * 1.5, 1 + Math.random() * 2, R() * 1.5], life: 0.9, s0: 0.07, s1: 0.02, c0: [1, 0.55, 0.15, 1], c1: [1, 0.2, 0, 0], turb: 2 });
    if (Math.random() < 0.07 * k) fx.smoke.emit({ p: [this.x + R() * 0.4, y + H * 0.8, this.z + R() * 0.4], v: [0, 0.9, 0], life: 1.3, s0: 0.35, s1: 1.1, c0: [0.1, 0.07, 0.06, 0.4], c1: [0.1, 0.1, 0.1, 0] });
    // eye glow, from the head bone
    const hd = this.rig.bn.head;
    if (hd) {
      const e = this._eye || (this._eye = { p: new THREE.Vector3(), q: new THREE.Quaternion(), v: new THREE.Vector3() }), s = H / 1.8;
      hd.getWorldPosition(e.p); hd.getWorldQuaternion(e.q);
      for (const sx of [-1, 1]) { e.v.set(sx * 0.035 * s, 0.07 * s, 0.085 * s).applyQuaternion(e.q).add(e.p); fx.glow.emit({ p: [e.v.x, e.v.y, e.v.z], life: 0.06, s0: 0.14, s1: 0.14, c0: [0.9, 0.85, 0.5, 0.22], c1: [0.9, 0.85, 0.5, 0.15] }); }
    }
  }
  // Necromancer thrall: a green ghost-light clinging to it, wisps rising off it and burning green eyes.
  necroFx(dt, fx, rise) {
    if (rise <= 0) return;
    if (this.ring) this.ring.scale.setScalar(1 + 0.1 * Math.sin(this.t * 4));
    const H = this.vh, R = () => Math.random() - 0.5, y = this.model.position.y;
    if (Math.random() < 0.45) fx.glow.emit({ p: [this.x + R() * 0.7, y + H * (0.15 + Math.random() * 0.8), this.z + R() * 0.7], v: [R() * 0.4, 1.1 + Math.random(), R() * 0.4], life: 0.8, s0: 0.45, s1: 0.08, c0: [0.35, 1, 0.55, 0.75], c1: [0.1, 0.8, 0.4, 0] });
    if (Math.random() < 0.25) fx.fire.emit({ p: [this.x + R() * 0.5, y + H * (0.5 + Math.random() * 0.45), this.z + R() * 0.5], v: [0, 1.4, 0], life: 0.5, s0: 0.32, s1: 0.05, c0: [0.4, 1, 0.5, 0.8], c1: [0.05, 0.6, 0.25, 0], turb: 2 });
    fx.glow.emit({ p: [this.x, y + H * 0.55, this.z], life: 0.05, s0: H * 1.25, s1: H * 1.25, c0: [0.3, 1, 0.5, 0.12], c1: [0.3, 1, 0.5, 0.08] });
    const hd = this.rig.bn.head;
    if (hd) {
      const e = this._eye || (this._eye = { p: new THREE.Vector3(), q: new THREE.Quaternion(), v: new THREE.Vector3() }), s = H / 1.8;
      hd.getWorldPosition(e.p); hd.getWorldQuaternion(e.q);
      for (const sx of [-1, 1]) { e.v.set(sx * 0.035 * s, 0.07 * s, 0.085 * s).applyQuaternion(e.q).add(e.p); fx.glow.emit({ p: [e.v.x, e.v.y, e.v.z], life: 0.06, s0: 0.16, s1: 0.16, c0: [0.4, 1, 0.5, 0.5], c1: [0.4, 1, 0.5, 0.3] }); }
    }
  }
  // A thrall's ten seconds are up: it falls for good, the green light bleeding out of it.
  dying(dt) {
    if (!this.rig) return false;
    this.bar.visible = false;
    this.deadT = (this.deadT || 0) + dt;
    if (this.ring) this.ring.visible = false;
    if (this.fxRef && this.deadT < 1) for (let i = 0; i < 2; i++) this.fxRef.smoke.emit({ p: [this.x + (Math.random() - 0.5) * 0.6, this.y + Math.random() * this.vh * 0.6, this.z + (Math.random() - 0.5) * 0.6], v: [0, 0.8, 0], life: 1.1, s0: 0.3, s1: 1, c0: [0.15, 0.4, 0.2, 0.35], c1: [0.1, 0.2, 0.1, 0] });
    return this.rig.die(dt);
  }
  chest() { return [this.x, this.y + 1.4, this.z]; }
  dispose() {
    this.scene.remove(this.model);
  }
}
