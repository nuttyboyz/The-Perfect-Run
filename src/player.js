// The local player: movement, weapons, abilities, damage, revives and death.
import * as THREE from 'three';
import { muOn, BOTTOMLESS, LOWGRAV, GRAV_K, LOWGRAV_WALK, BULLET_TIME, ROULETTE, ROULETTE_EVERY, DRUNK } from './mutators.js';
import * as Vault from './vault.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { updateWeaponFlames } from './flameweapon.js';
import { spawnDragon } from './dragon.js';
import { spawnGolem, GOLEM } from './golem.js';
import { spawnPolaris, POLARIS } from './polaris.js';
import { CONFIG, DUEL, GRAV, HEAL, FLAME, CLASSES, CLASS_BY_ID, WEAPONS, WEAPON_BY_ID, DASH, freshStats, XP, puInfo, ZONE_K, zoneOf, mixClass, HORDE, WEAPON_RARITY, evoOf, canForge } from './data.js';
import { makeHumanoid } from './models.js';
import { animateWeapon, boltProto } from './weapons.js';
import { launchArrow } from './longbow.js';
import { applyMeta, metaPerks } from './meta.js';
import { CHAR_BY_ID, CHARACTERS, makeCharacterModel, flushSwipes, setCharacterScale, STEP_KIND, stepAccum } from './characters.js';
import { makeRiderBoard, rideStep, SKATE, newBoard, ollieBoard, groundTilt, RiderAnim, packBoard } from './skate.js';
import { makeJetpack, jetFx, JET } from './jetpack.js';
import { makeWings, setWings, WING } from './wings.js';
import { Drone, Turret, TURRET } from './drone.js';
const DIVE_KEYS = ['ShiftLeft', 'ShiftRight', 'ControlLeft', 'KeyZ', 'PadDown'];
import { makeOrbitBlades, makeFireRing, auraRadius } from './duelfx.js';
import { Dailies } from './dailies.js';
import { moveOf, movesFor, hitShape, MELEE_V2 } from './meleemoves.js';

const TAP_MIN = 0.06; // fastest a handgun can be fired by tapping the trigger
const BT_AIR = 0.2; // Bullet Time: how fast your own jump plays while you hold aim in the air
const PISTOL_AIM = { pistol: 1, revolver: 1, hpistol: 1, magnum: 1, alienblaster: 1 };
const PARRY = { window: 0.22, mul: 1, stun: 0.62, stunBig: 0.45, vuln: 1.5, chain: 0.6 }; /* (Nutty 2026-11-30: every melee weapon guards; a parry throws the attacker open, stunned and taking vuln x damage, and you may strike at once) */ // seconds after raising the shield that a hit is parried; the attacker takes the hit's damage times mul
const q10 = (v) => Math.round(v * 10);
const rnd = (a, b) => a + Math.random() * (b - a);
const v3 = () => new THREE.Vector3();
const tmp = v3(), tmp2 = v3();
// Muzzle flash size (metres across) by gun: handguns small, shotguns and belt-fed big.
// How much of a bullet's damage is left at this distance (data.js `fall`).
export const rangeK = (wp, d) => { const f = wp.fall; return !f || d <= f[0] ? 1 : d >= f[1] ? f[2] : 1 - (1 - f[2]) * (d - f[0]) / (f[1] - f[0]); };
export const flashSize = (id) => ({ ak: 0.38, pistol: 0.22, revolver: 0.26, hpistol: 0.26, magnum: 0.3, shotgun: 0.42, coach: 0.45, sawedoff: 0.45, lmg: 0.4, minigun: 0.36, sniper: 0.4, lever: 0.36 }[id] || 0.32);

const FOD_R = 10; /* Finger of Death: the portal's radius (m) */
const BLINK = { range: 150, back: 8 }; // how far the circle reaches (m): as far as the crosshair itself can (Nutty 2026-11-13); and how long the way back stays open (s)
const ORBIT_BLOCKS = 3; // blows one Boulder Orbit rock can take before it crumbles

export class LocalPlayer {
  constructor(game, { ch, sk, cls, weapons, name, clsObj }) {
    this.game = game;
    this.ch = CHAR_BY_ID[ch] || CHAR_BY_ID.veteran;
    this.cls = clsObj || CLASS_BY_ID[cls]; // clsObj: the element with this player's own three cooldowns (Customize)
    this.name = name;
    this.weapons = weapons; // any three items: weapons first, then up to two pieces of gear (never selected as the held weapon)
    this.gears = new Set(weapons.map((w) => WEAPON_BY_ID[w]).filter((w) => w && w.gear).map((w) => w.gear));
    this.swing = null; this.swingCd = 0; this.jumpT = -9; this.flyT = 0;
    this.cur = Math.max(0, weapons.findIndex((w) => WEAPON_BY_ID[w] && WEAPON_BY_ID[w].kind !== 'gear'));
    this.ammo = weapons.map((w) => WEAPON_BY_ID[w].mag || 0);
    this.reloadT = 0;
    this.fireCd = 0;
    this.spinT = 0; // rotary gun spin-up (seconds of wind-up reached)
    this.bowDraw = 0; this.bowNock = 0; this.bowHold = 0; this.bowWob = [0, 0]; // longbow: draw 0..1, time until the next arrow is nocked, how long it has been held, the aim wobble applied
    this.heat = 0; // sustained fire widens the spread
    this.stats = this.baseStats();
    this.hp = this.stats.maxHp;
    this.pos = v3();
    this.vel = v3();
    this.yaw = 0;
    this.pitch = 0;
    this.onGround = true;
    this.cds = { q: 0, r: 0, e: 0, d: 0 }; this.wardUntil = 0;
    this.hasteUntil = 0;
    this.shield = { until: 0, hp: 0 };
    this.eye = { until: 0, dur: 5 }; // Eye of the Storm: while it lasts nothing can hurt you
    const perks = (this.perks = metaPerks());
    this.beds = 1 + perks.beds; // revives (Nutty 2026-11-13: beds are gone; everyone starts with one revive, Another Chance adds more). The name stays for saves and the network.
    this.revives = perks.revives;
    this.bedPos = null;
    this.pc = perks.pc;
    this.kills = 0;
    this.totalKills = 0;
    this.damageDealt = 0;
    this.alive = true;
    this.out = false;
    this.deadT = 0;
    this.meleeT = 0;
    this.meleePending = 0;
    this.castT = 0;
    this.dash = null;
    this.blessings = [];
    this.powerups = []; this.wrx = {}; this.forgeDmg = 0;
    this.elemPending = 0; // elemental picks waiting for the player
    this.xp = 0; this.level = 0; this.xpNeed = XP.need(0); this.lastPick = null;
    this.orbitT = 0; this.auraT = 0; this.orbitHit = new Map(); this.orbitGroup = null; this.phoenixUsed = 0;
    this.time = 0;
    this.model = makeCharacterModel(this.ch.id, () => makeHumanoid({ color: this.cls.color, accent: this.cls.accent, hood: cls === 'pyre' || cls === 'gale' }), sk);
    this.recoilT = 0;
    this.model.userData.setWeapon(this.heldId());
    this.climb = null; this.climbV = 0;
    this.ads = 0; this.aimIn = 0;
    this.jet = { on: false, fuel: JET.fuel, tapT: -9, diveT: -9, idle: 0, level: 0 };
    this.pack = makeJetpack();
    this.pack.position.set(0, (this.ch.height || 1.8) * 0.7, -(this.ch.packZ ?? 0.2));
    this.pack.visible = false;
    this.model.add(this.pack);
    this.wing = { stam: WING.stam, soar: false, cd: 0, beat: 0, spread: 0, flapT: -9 };
    this.wings = makeWings();
    this.wings.position.set(0, (this.ch.height || 1.8) * 0.74, -(this.ch.packZ ?? 0.2) + 0.02);
    this.wings.visible = false;
    this.model.add(this.wings);
    this.drone = this.hasGear('drone') ? new Drone(true, game) : null; // Guardian Drone gear: hovers beside you and shoots for you
    this.turret = null; this.gravPull = null; this.staffCd = 0; // Turret Pack drops a huge sentry when you shoot; the Zombie Staff slams to summon
    this.board = null; // skate.js newBoard(): { h: heading, s: speed, lean, pushT, ... } while riding a skateboard
    this.boardObj = makeRiderBoard();
    this.rider = new RiderAnim();
    this.model.add(this.boardObj);
    game.scene.add(this.model);
    this.speedNow = 0;
  }

  // Horde Mode stalls: a new set of carried items mid-run. Ammo stays with the guns you keep; `hold` is drawn at once if it can be held.
  setWeapons(ids, hold) {
    const old = this.weapons, oldAmmo = this.ammo, held = this.weapons[this.cur], oldDur = this.dur;
    this.weapons = [...ids];
    if (oldDur) this.dur = ids.map((w) => { const i = old.indexOf(w); return i >= 0 ? oldDur[i] : 1; });
    this.ammo = ids.map((w) => { const i = old.indexOf(w); return i >= 0 ? oldAmmo[i] : WEAPON_BY_ID[w].mag || 0; });
    this.gears = new Set(ids.map((w) => WEAPON_BY_ID[w]).filter((w) => w && w.gear).map((w) => w.gear));
    const want = hold && WEAPON_BY_ID[hold] && WEAPON_BY_ID[hold].kind !== 'gear' ? hold : held;
    let i = ids.indexOf(want);
    if (i < 0 || WEAPON_BY_ID[ids[i]].kind === 'gear') i = Math.max(0, ids.findIndex((w) => WEAPON_BY_ID[w] && WEAPON_BY_ID[w].kind !== 'gear'));
    this.cur = i; this.reloadT = 0; this.fireCd = Math.max(this.fireCd, 0.25); this.swing = this.swing && this.hasGear('swing') ? this.swing : null;
    if (this.hasGear('drone') && !this.drone) this.drone = new Drone(true, this.game);
    if (!this.hasGear('drone') && this.drone) { try { this.drone.dispose && this.drone.dispose(); } catch {} this.drone = null; }
    if (!this.hasGear('jet')) this.jet.on = false;
    if (!this.hasGear('wings')) this.wing.soar = false;
    this.model.userData.setWeapon(this.heldId());
  }
  // Horde Mode stalls: the three cooldowns carried ([q, r, e] ids, null = empty). A slot that changed starts ready.
  setAbils(ids) {
    const was = ['q', 'r', 'e'].map((k) => (this.cls[k] ? this.cls[k].id : null));
    this.cls = mixClass(ids);
    ['q', 'r', 'e'].forEach((k, i) => { if (was[i] !== (ids[i] || null)) this.cds[k] = 0; });
  }

  // An all-gear loadout has nothing to hold: the slot stays on a gear item and the hands are bare.
  heldId() { const w = WEAPON_BY_ID[this.weapons[this.cur]]; return this.fists || !w || w.kind === 'gear' || this.broken(this.cur) ? 'bare' : this.weapons[this.cur]; } /* fists: the permanent first slot (Nutty 2026-11-18), never worn out, in every mode */
  // Horde Mode durability (this.dur: one 0..1 value per carried item; absent in every other mode). A broken weapon cannot be held: fists until a stall fixes it.
  broken(i) { return !!this.dur && this.dur[i] != null && this.dur[i] <= 0; }
  wear(wp) {
    if (!this.dur || !wp || wp.id === 'bare' || wp.tier === 3 || this.broken(this.cur)) return;
    const i = this.cur;
    this.dur[i] -= wp.bow || wp.bolt ? 1 / HORDE.bowShots : wp.kind === 'gun' ? 1 / Math.max(HORDE.gunMinShots, (wp.mag || 1) * HORDE.gunMags) : 1 / HORDE.meleeSwings;
    if (this.dur[i] > 0) return;
    this.dur[i] = 0;
    const g = this.game, n = this.nextSlot(1);
    if (g.player === this) { g.ui.toast(wp.name + ' is broken. Repair or replace it at a stall', 'bad'); g.audio.play('deny'); }
    if (n !== i && !this.broken(n)) this.swap(n);
    else { this.reloadT = 0; this.model.userData.setWeapon(this.heldId()); }
  }
  get weapon() { return WEAPON_BY_ID[this.heldId()]; }

  // Each character has its own build: the tank is tougher, the skeleton quicker.
  baseStats() {
    const s = freshStats();
    s.maxHp = Math.round(s.maxHp * this.ch.stats.hp);
    s.speed *= this.ch.stats.speed;
    if (this.game.duel) { s.maxHp = DUEL.hp; s.phoenix = 0; return s; } // a duel is fair: no shop perks, everyone has 1000 health
    return applyMeta(s); // permanent Perfect Shop upgrades
  }

  recomputeStats() {
    const s = this.baseStats();
    for (const b of this.blessings) b.apply(s, this);
    if (this.forgeDmg) s.dmg *= 1 + 0.05 * this.forgeDmg;
    for (const p of this.powerups) if (p.id !== 'heal') p.apply(s, this);
    /* weapon rarity (forged up from chests) and the perk of an evolved weapon while it is the one in your hands */
    s.wr = this.wrx || (this.wrx = {});
    let hw = null; try { hw = this.weapon; } catch (e) {}
    if (hw && (s.wr[hw.id] | 0) >= 5) evoOf(hw)[2](s);
    this._heldK = hw ? hw.id : '';
    s.orbit = Math.min(6, s.orbit); s.aura = Math.min(6, s.aura); // blades and fire ring stop stacking at six
    const ratio = this.hp / this.stats.maxHp;
    this.stats = s;
    this.hp = Math.min(s.maxHp, Math.max(1, ratio * s.maxHp));
  }

  // Damage multiplier for a hit from weapon wp: your stats, its rarity, and Extra Buckshot's bonus on single-bullet guns.
  wr(id) { return Math.min(5, (this.wrx && this.wrx[id]) | 0); }
  wd(wp) { return this.stats.dmg * WEAPON_RARITY[this.wr(wp.id)].mul * (wp.kind === 'gun' && !(wp.pellets > 1) ? this.stats.g.solo : 1); }
  wname(wp) { return this.wr(wp.id) >= 5 ? evoOf(wp)[0] : wp.name; }
  hasGun() { return this.weapons.some((id) => { const w = WEAPON_BY_ID[id]; return w && w.kind === 'gun'; }); }
  // A Weapon Forge lifts the weapon in your hands (or, if that one cannot go higher, the next one you carry).
  forge(steps) {
    const ok = (w) => canForge(w) && this.wr(w.id) < 5;
    let w = this.weapon; if (!ok(w)) w = this.weapons.map((id) => WEAPON_BY_ID[id]).find(ok);
    const ui = this.game.ui;
    if (!w) { this.forgeDmg = (this.forgeDmg || 0) + steps; if (ui) ui.toast('⚒ Every weapon is evolved: +' + 5 * steps + '% damage', 'good'); return; }
    const t = Math.min(5, this.wr(w.id) + steps); (this.wrx || (this.wrx = {}))[w.id] = t;
    const R = WEAPON_RARITY[t], e = evoOf(w);
    if (ui) ui.toast(t >= 5 ? '⚒ ' + w.name + ' EVOLVED into ' + e[0] + ': ' + e[1] : '⚒ ' + w.name + ' is now ' + R.name + ' (+' + Math.round((R.mul - 1) * 100) + '% damage)', 'good');
    if (t >= 5 && this.game.fx) { this.game.fx.shockwave([this.pos.x, this.pos.y + 0.1, this.pos.z], 9, 0xff5a4a, 0.8); this.game.audio.play('crate', 0.9); }
  }

  placeAt(x, z) {
    const w = this.game.world;
    this.pos.set(x, w.heightAt(x, z) + 0.1, z);
    this.vel.set(0, 0, 0);
  }

  // ---------- per frame ----------
  update(dt, input) {
    this.time += dt;
    if (this._heldK !== this.weapon.id) this.recomputeStats(); // gun-only power-ups and an evolved weapon's perk follow the weapon in your hands
    const g = this.game;
    if (this._dmQ && this._dmQ.length) { const [t, d, o] = this._dmQ.shift(); if (t.kind !== 'mob' || !t.view || g.views.mobs.get(t.id) === t.view) g.damage(t, d, o); } /* (round 58: a blow held over from a slice that caught more than one body, see dmHit) */
    const w = g.world;
    for (const k of ['q', 'r', 'e', 'd']) this.cds[k] = Math.max(0, this.cds[k] - dt);
    // Rotary guns carry the leftover of a frame into the next shot, so 28 rounds a second hold at 30 or 60 fps.
    this.fireCd = Math.max(this.weapon.spin ? -0.04 : 0, this.fireCd - dt);
    if (this.hitStop > 0) { this.hitStop -= dt; if (this.hitSlow) this.meleeT = Math.max(0, this.meleeT - dt * 0.5); } /* hit stop: the blade bites and the swing hangs there for a heartbeat (Nutty 2026-11-24); in first person it only drags at half speed for 3 frames (outside critic 2026-11-30) */
    else this.meleeT = Math.max(0, this.meleeT - dt);
    this.castT = Math.max(0, this.castT - dt);

    if (!this.alive) {
      this.deadT -= dt;
      if (!this.out && this.deadT <= 0) this.respawn();
      this.animate(dt);
      return;
    }
    if (this.frozenUntil > g.now) { input = g.frozenInput(); this.meleePending = 0; } // sealed in ice: no moving, looking, shooting or casting until it thaws
    else if (this.frozenUntil) { this.frozenUntil = 0; g.ui.frost(0); }
    if (this.stats.regen && this.hp < this.stats.maxHp) this.hp = Math.min(this.stats.maxHp, this.hp + this.stats.regen * dt);
    // Catch your breath: 4 seconds without taking a hit and health slowly comes back (4% a second), so a rough fight isn't a death sentence.
    else if (!g.duel && this.hp < this.stats.maxHp && g.now - (this.hurtAt || 0) > 4) this.hp = Math.min(this.stats.maxHp, this.hp + this.stats.maxHp * 0.04 * dt);

    // Aim down sights (right mouse / C / left trigger): slower, steadier, zoomed, and the view goes through the
    // gun's iron sights or scope (see Game.updateCamera). Other weapons just pull the camera in close.
    const adsBtn = input.aimHeld || input.keys.has('KeyC') || input.keys.has('PadClose');
    const aimBtn = adsBtn || input.keys.has('PadClose');
    // Bullet Time mutator: holding aim slows the world (the host reads this flag), and in the air it holds you there.
    this.btHold = muOn(BULLET_TIME) && adsBtn && this.alive && !this.out;
    this.blockStep(dt, adsBtn && this.weapon.kind === 'melee' && !this.weapon.summon && !this.weapon.heal); /* every melee weapon guards on the aim button (Nutty 2026-11-30); the staffs keep their own use */
    const wantAds = adsBtn && this.weapon.kind === 'gun' && !this.weapon.eyes && !this.board && !this.climb && !this.sprinting && !this.dash;
    this.ads += ((wantAds ? 1 : 0) - this.ads) * Math.min(1, dt * (wantAds ? (PISTOL_AIM[this.weapon.id] ? 9.5 : this.weapon.hand || 11) : 12)); /* (Nutty 2026-12-01: the pistols come up to the eye at the rifles' speed, the AK's 9.5: 18 frames to 95%; their own handling made it 12-15) */ // heavier guns come up to the eye slower
    this.aimIn += ((aimBtn ? 1 : 0) - this.aimIn) * Math.min(1, dt * 11);
    // Look.
    const lookK = g.settings.sens * 0.0022 * (1 - 0.45 * this.ads) * (1 + ((g.settings.sensAds ?? 1) - 1) * this.ads) * (g.scope && g.scope.zoomed ? Math.min(1, g.camera.fov / 36) : 1); // behind a scope the view turns slower, in step with the zoom
    this.yaw -= input.dx * lookK;
    /* Drunk Aim mutator (Nutty 2026-11-19): the aim itself sways, so the view and the crosshair move together and every shot still goes
       exactly where the crosshair is. Two slow waves on each axis keep the drift from feeling regular. */
    if (muOn(DRUNK) && this.alive && !this.isBot) {
      const T = (this.drT = (this.drT || 0) + dt), k = 1 - 0.4 * this.ads;
      const sy = (Math.sin(T * 0.9) * 0.05 + Math.sin(T * 2.3 + 1.7) * 0.018) * k, sp = (Math.sin(T * 1.3 + 0.6) * 0.032 + Math.sin(T * 3.1) * 0.01) * k;
      this.yaw += sy - (this.drY || 0); this.pitch = Math.max(-1.1, Math.min(1.25, this.pitch + sp - (this.drP || 0))); this.drY = sy; this.drP = sp;
    } else this.drY = this.drP = 0;
    { const dp = input.dy * lookK * (g.settings.invertY ? -1 : 1);
      this.pitch = Math.max(-1.1, Math.min(1.25, this.pitch + dp));
      if (g.rcl && dp > 0 && g.rcl.p > 0) g.rcl.p = Math.max(0, g.rcl.p - dp); } // pulling down against the kick is your own correction: it is not undone

    // Move.
    const k = input.keys;
    let f = (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0);
    let s = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0);
    // A controller stick gives analog movement (slow walk at a light push).
    const analog = Math.hypot(input.ax || 0, input.ay || 0) > 0.05 && !f && !s;
    if (analog) { f = input.ay; s = input.ax; }
    const sprint = k.has('ShiftLeft') || k.has('ShiftRight') || !!input.padSprint;
    this.sprinting = sprint && f > 0.3;
    if (this.stagT > 0) this.stagT -= dt;
    const speed = (sprint && f > 0.3 ? CONFIG.sprint : CONFIG.walk) * this.stats.speed * (this.hasteUntil > g.now ? 1.45 : 1) * (1 - 0.35 * this.ads) * (this.spinMove || 1) * (this.stagT > 0 ? 0.35 : 1) * (this.blocking && !this.weapon.shield ? 0.6 : 1) * (this.slowUntil > g.now ? 0.55 : 1) * (muOn(LOWGRAV) ? LOWGRAV_WALK : 1); // Low Gravity: a slightly slower, floatier stride
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    let mx = fx * f - fz * s, mz = fz * f + fx * s;
    const ml = Math.hypot(mx, mz);
    if (ml > 0) { const n = analog ? Math.max(ml, 1) : ml; mx /= n; mz /= n; }
    this.moveDir = ml > 0 ? [mx, mz] : null;
    if (this.dash) {
      this.dash.t -= dt;
      this.vel.x = this.dash.vx; this.vel.z = this.dash.vz;
      if (this.dashDmg) this.dashStrike();
      if (this.dash.t <= 0) { this.dash = null; this.dashDmg = 0; }
    } else if (this.climb) {
      this.climbStep(dt, f, s, input);
    } else if (this.board) {
      this.rideBoard(dt, mx, mz, ml, sprint);
    } else if (this.swing) {
      this.swingSteer(dt, mx, mz, ml); // on the web line: the swing itself carries you
    } else if (this.flyT > 0 && !this.onGround) {
      // Just let go of a web line: the momentum carries (gentle steering, only a little drag) until you land.
      this.flyT -= dt;
      this.vel.x += mx * 6 * dt; this.vel.z += mz * 6 * dt;
      const k = Math.max(0, 1 - 0.25 * dt); this.vel.x *= k; this.vel.z *= k;
    } else {
      const flying = this.jet.on;
      const accel = this.onGround ? 14 : flying ? 8 : 4;
      const sp = flying ? Math.max(speed, CONFIG.walk * this.stats.speed * (this.slowUntil > g.now ? 0.55 : 1)) * JET.airSpeed : speed;
      this.vel.x += (mx * sp - this.vel.x) * Math.min(1, accel * dt);
      this.vel.z += (mz * sp - this.vel.z) * Math.min(1, accel * dt);
    }
    if (k.has('Space') && this.onGround && !this.climb && !this.swing) { // (a web line that touches down ends first, not with a bounce)
      this.vel.y = CONFIG.jump * (this.board ? SKATE.ollie : 1) * this.stats.jump; this.onGround = false; this.jumpT = this.time; g.audio.play('jump');
      if (this.board) ollieBoard(this.board, mx, mz, ml); // ollie: the board pops under you (sideways input = kickflip)
    }
    this.jetStep(dt, input);
    this.wingStep(dt, input, sprint);
    this.swingStep(dt, input, f);
    if (this.drone) this.drone.update(dt, { x: this.pos.x, y: this.pos.y, z: this.pos.z, yaw: this.yaw }, this.alive);
    this.turretStep(dt, input);
    if (this.gravPull) this.gravStep(dt);
    // Bullet Time (Nutty 2026-11-13): no more standing or walking in the air. While you hold aim off the ground you rise and fall like any jump, only in slow motion.
    this.btHang = false;
    const btAir = !!this.btHold && !this.onGround && !this.climb && !this.swing && !this.jet.on && !this.wing.soar && !this.dash, btK = btAir ? BT_AIR : 1;
    const sx0 = this.pos.x, sz0 = this.pos.z;
    if (!this.climb) { if (!this.jet.on && !this.wing.soar) this.vel.y -= CONFIG.gravity * (muOn(LOWGRAV) ? GRAV_K : 1) * dt * btK; /* Low Gravity mutator: moon jumps */ this.pos.addScaledVector(this.vel, dt * btK); }
    if (this.knock) { // a shove from the other duelist's hit: slides you back, fading over about 0.4 s
      this.pos.x += this.knock.x * dt; this.pos.z += this.knock.z * dt;
      const kd = Math.exp(-(this.onGround ? 5 : 0.3) * dt); this.knock.x *= kd; this.knock.z *= kd; // blown off your feet you keep flying until you land
      if (Math.hypot(this.knock.x, this.knock.z) < 0.3) this.knock = null;
    }
    const bx = this.pos.x, bz = this.pos.z;
    if (!this.climb) [this.pos.x, this.pos.z] = w.sweep(sx0, sz0, this.pos.x, this.pos.z, 0.45, this.pos.y);
    if (this.board && this.board.s > 3 && Math.hypot(this.pos.x - bx, this.pos.z - bz) > 0.02) this.board.s *= Math.max(0, 1 - 5 * dt); // scraping a wall
    const gy = w.standY(this.pos.x, this.pos.z, this.pos.y);
    // Riding: stay glued to the ground over crests and bumps (only a real drop or an ollie leaves it), so the board glides instead of hopping.
    const glued = this.board && this.onGround && this.time - (this.jumpT || -9) > 0.35 && this.pos.y - gy < 3; // any hill: only an ollie or a real cliff leaves the ground
    if (this.climb) { this.onGround = false; } else if (glued || this.pos.y <= gy) {
      if (!this.onGround && this.vel.y < -12) g.audio.play('land');
      if (!this.onGround && this.vel.y < -3) { this.landT = this.time; this.landK = Math.max(0.35, Math.min(1, -this.vel.y / 13)); } // the legs take the landing (characters.js)
      this.pos.y = gy; this.vel.y = 0; this.onGround = true; this.flyT = 0;
    } else if (this.onGround && this.vel.y <= 0 && this.pos.y - gy < 0.45 && !this.jet.on && !this.wing.soar) { this.pos.y = gy; this.vel.y = 0; // walking down a stair or off a low step: feet stay on it
    } else if (this.pos.y > gy + 0.3) this.onGround = false;
    if (this.swing) this.swingConstrain(dt);
    this.speedNow = Math.hypot(this.vel.x, this.vel.z);
    // Footsteps: quiet, paced by distance covered, not while riding a board or dashing.
    this.stepAcc = stepAccum(this.stepAcc || 0, dt, this.board || this.dash ? 0 : this.speedNow, this.onGround, (v) => g.audio.footstep(STEP_KIND[this.ch.id] || 'boot', v * (this.sprinting ? 1 : 0.8)));

    // Weapons.
    if (input.pressed.has('Digit1')) this.swap(-1);
    if (input.pressed.has('Digit2')) this.swap(0);
    if (input.pressed.has('Digit3')) this.swap(1);
    if (input.pressed.has('Digit4')) this.swap(2);
    if (input.wheel) this.swap(this.nextSlot(input.wheel < 0 ? -1 : 1));
    if (input.pressed.has('KeyR')) this.reload();
    if (muOn(ROULETTE) && this.alive) { /* Weapon Roulette mutator (Nutty 2026-11-19): every minute the held weapon becomes a random one off the wall, full and good as new */
      this.rouT = (this.rouT || 0) + dt;
      if (this.rouT >= ROULETTE_EVERY) {
        this.rouT = 0;
        let i = this.cur; if (!WEAPON_BY_ID[this.weapons[i]] || WEAPON_BY_ID[this.weapons[i]].kind === 'gear') i = this.weapons.findIndex((w) => WEAPON_BY_ID[w] && WEAPON_BY_ID[w].kind !== 'gear');
        const pool = WEAPONS.filter((w) => (w.kind === 'gun' || w.kind === 'melee') && w.id !== 'bare' && !this.weapons.includes(w.id));
        if (i >= 0 && pool.length) {
          const nw = pool[Math.floor(Math.random() * pool.length)], ids = [...this.weapons]; ids[i] = nw.id;
          this.fists = false; this.setWeapons(ids, nw.id);
          const j = this.weapons.indexOf(nw.id); if (this.dur) this.dur[j] = 1; this.ammo[j] = nw.kind === 'gun' ? this.magOf(nw) : nw.mag || 0;
          this.model.userData.setWeapon(this.heldId());
          const g = this.game; if (g.ui && !this.isBot) { g.ui.toast('Weapon Roulette: ' + nw.name, 'good'); g.audio.play('buy', 0.7); }
        }
      }
    } else this.rouT = 0;
    if (muOn(BOTTOMLESS)) { // Bottomless Clip mutator: every gun stays topped up, so there is never a reload
      for (let i = 0; i < this.weapons.length; i++) { const w = WEAPON_BY_ID[this.weapons[i]]; if (w && w.kind === 'gun') this.ammo[i] = this.magOf(w); }
      if (this.reloadT > 0 && this.weapon.kind === 'gun') this.reloadT = 0;
    }
    if (this.reloadT > 0) {
      this.reloadT -= dt;
      if (this.reloadT <= 0) { this.firstShot = true; this.ammo[this.cur] = this.magOf(this.weapon); g.audio.play(this.weapon.energy ? 'charged' : 'reloaded'); }
    }
    const wp = this.weapon;
    this.gunSpin(dt, wp, (input.mouseDown || input.padFire) && !this.dash && this.reloadT <= 0);
    if (wp.bow) this.bowStep(dt, input);
    else if ((input.mouseDown || input.padFire) && this.fireCd <= 0 && !this.dash && (!this.blocking || wp.shield || this.game.now - (this.parryT ?? -9) < PARRY.chain)) { /* (straight after a parry the counter-attack comes out even with the guard still held) */ /* a sword-and-shield can thrust from behind the raised shield */
      if (wp.kind === 'melee') this.melee();
      else this.shoot(); // every weapon keeps attacking while the trigger is held
    } else if (wp.tap && input.mouseClicked && this.fireCd > 0 && this.game.now - (this.tapT || -9) >= (wp.tapMin || TAP_MIN) && !this.dash && !this.blocking && this.reloadT <= 0) {
      this.fireCd = 0; this.shoot(); // handguns: a fresh pull of the trigger fires right away, as fast as you can pull it
    }
    if (this.meleePending > 0) {
      this.meleePending -= dt;
      if (this.meleePending <= 0) { if (this.weapon.summon) this.staffSlam(); else if (this.weapon.heal) this.staffHeal(); else { this.meleeHit(); const S = this.meleeSl; if (S && ++S.i < 3) this.meleePending = S.d; else this.meleeSl = null; } }
    }
    this.tickSpecials(dt);
    // Abilities.
    if (input.pressed.has('KeyX') && !this.hasGear('wings')) this.doDash(); // with wings, X flaps instead
    if (input.pressed.has('KeyQ')) this.cast('q');
    if (input.pressed.has('KeyG')) this.cast('e');
    if (input.pressed.has('KeyF')) this.cast('r');
    if (this.blinkAim || this.blinkBack) this.blinkTick(input, dt);
    if (this.fodAim) this.fodTick(input, dt);
    if (input.pressed.has('KeyV')) this.game.ui.setView(this.game.settings.view === 'first' ? 'third' : 'first');

    // Shield pulses (Rock Armor shoves enemies off).
    if (this.shield.until > g.now) {
      this.shieldPulse = (this.shieldPulse || 0) - dt;
      if (this.shieldPulse <= 0) {
        this.shieldPulse = 0.5;
        for (const t of g.targets()) {
          if (t.kind !== 'mob' && t.kind !== 'player') continue; // in a duel the shove catches the other fighter too
          const dx = t.x - this.pos.x, dz = t.z - this.pos.z, d = Math.hypot(dx, dz) || 1;
          if (d < 3.6) g.damage(t, 10 * this.stats.dmg, { kx: dx / d * 16, kz: dz / d * 16, silent: true });
        }
      }
    }
    this.animate(dt);
  }

  animate(dt) {
    { const rg = this.model.userData.rig, W = rg && rg.weapon, tl = W && W.userData._tipL; if (tl && this.game.fpNow) { W.updateWorldMatrix(false, false); const T = this._tipW || (this._tipW = [new THREE.Vector3(), new THREE.Vector3()]); T[1].copy(T[0]); T[0].copy(tl).applyMatrix4(W.matrixWorld); } } /* (the blade's tip as last drawn and the frame before: where and which way it is moving, for the wound, critic review 16) */
    const m = this.model;
    setCharacterScale(m, this.game.duel ? DUEL.size : 1); // duel fighters stand half as big again
    m.position.copy(this.pos);
    m.rotation.y = this.climb ? this.climb.ang + Math.PI : this.yaw;
    const bd = this.board;
    this.boardObj.visible = !!bd;
    if (bd) {
      // Stand sideways on the deck; the chest turns to your aim while you shoot or cast.
      const rig = m.userData.rig;
      bd.aimT = this.recoilT > 0 || this.meleeT > 0 || this.castT > 0 ? 0.55 : Math.max(0, bd.aimT - dt);
      this.rider.pre(m, this.boardObj, bd, dt, { pos: this.pos, yaw: this.yaw, fp: !!(rig && rig.firstPerson), tilt: groundTilt(this.game.world, this.pos.x, this.pos.z, bd.h), vy: this.vel.y });
    }
    const wp = this.weapon;
    // Weapon extras: a spinning rotor, a rocket or bolt that shows only while loaded, and the minigun's sound loop.
    if (!this.alive) this.spinT = 0;
    this.spinK = wp.bow ? this.bowDraw : wp.spin ? Math.min(1, this.spinT / wp.spin) : 0; // for a bow the "spin" is the draw
    let charge;
    if (wp.energy) {
      // Pulse Cannon: the emitters glow hot while it fires and dim while it recharges; the gauge shows the charge
      // left, filling back up through the recharge. Its hum is one long loop (audio.beamLoop).
      const firing = this.alive && this.game.now - (this.lastShot || -9) < 0.12;
      this.glowK = (this.glowK || 0) + ((this.reloadT > 0 ? 0.12 : firing ? 1 : 0.35) - (this.glowK || 0)) * Math.min(1, dt * 12);
      this.spinK = this.glowK;
      charge = this.reloadT > 0 ? 1 - this.reloadT / (this.reloadDur || 1) : this.ammo[this.cur] / this.magOf(wp);
      this.game.audio.beamLoop(firing, charge, !!wp.eyes);
      this.eyeGlow = this.reloadT > 0 ? 0.15 : firing ? 1 : 0.45;
    } else if (this.game.audio.beamL) this.game.audio.beamLoop(false, 0);
    animateWeapon(m.userData.weapon, this.spinK, dt, wp.bow ? this.alive && this.bowNock <= 0 : this.reloadT <= 0 && (wp.kind !== 'gun' || this.ammo[this.cur] > 0), charge);
    if (wp.spin) { this.game.audio.gunLoop(this.spinK, this.game.now - (this.lastShot || -9) < 0.12, 1 / wp.rate * this.stats.rate); this.loopOn = true; }
    else if (this.loopOn) { this.game.audio.gunLoopStop(); this.loopOn = false; }
    this.recoilT = Math.max(0, this.recoilT - dt * 9);
    if (this.bloom) this.bloom = Math.max(0, this.bloom - dt * 0.05); // automatic fire opens the spread; it closes again in a moment
    m.userData.anim({
      speed: this.board ? 0 : this.speedNow, pitch: this.pitch, gun: wp.kind === 'gun', reload: this.reloadT > 0,
      air: !this.onGround && !this.board && !this.climb && !this.swing && !this.jet.on && !this.wing.soar && this.time - (this.landT || -9) > 0.1 && this.pos.y - this.game.world.standY(this.pos.x, this.pos.z, this.pos.y) > 0.35, vy: this.vel.y, land: this.board ? null : this.time - (this.landT ?? -9), landK: this.landK || 0,
      weapon: true, fpBit: this.fpBit || 0, melee: this.meleeT > 0 ? 1 - this.meleeT / Math.max(0.2, this.meleeDur || wp.rate / this.stats.rate) : 0, move: this.meleeMove | 0,
      cast: this.castT, dead: !this.alive, sprint: this.sprinting && this.recoilT === 0 && this.meleeT <= 0, recoil: this.recoilT, arc: wp.kind === 'melee' ? Math.min(360, wp.arc * this.stats.reach) : wp.arc,
      block: !!this.blocking, parry: this.game.now - (this.parryT ?? -9), swing: this.swing ? this.swing.a : null, ads: this.ads || 0, adsUp: wp.adsUp ?? 0.075, adsBack: wp.adsBack ?? 0.78, scope: !!wp.scope, eyes: !!wp.eyes && this.alive, eyeGlow: this.eyeGlow || 0.45,
    }, dt, this.time); this.fpBit = 0;
    { // Flaming Weapons: the held weapon burns (and the swing trails turn to fire, see flushSwipes)
      const hot = this.alive && this.wf > 0, g = this.game, fp = g.settings.view === 'first' || !!g.fpNow;
      if (this.flame && !hot) this.flame = null;
      m.userData.flaming = hot; m.userData.fwK = g.duel ? DUEL.size : 1;
      updateWeaponFlames(m, g.fx, hot, this.time, dt, { fp, ads: this.ads || 0, k: g.duel && !fp ? DUEL.size : 1, head: [this.pos.x, this.pos.y + 1.62 * (g.duel ? DUEL.size : 1), this.pos.z] });
    }
    { /* first person: where the blade's tip is on the weapon itself, kept so game.js can lay the tip trail off the weapon as it is finally drawn (after the camera has been placed), not where it was when the arms were posed */
      const rg = m.userData.rig, g = this.game; if (rg && rg.firstPerson && rg.weapon && rg.swipeOut && rg.swipeOut.length) { const W = rg.weapon, id = this.heldId();
        if (W.userData._tipId !== id) { /* worked out once per weapon: the far end of the weapon's own meshes along the blade (the span handed to the swipe trail runs well past the tip that is drawn) */
          const inv = new THREE.Matrix4().copy(W.matrixWorld).invert(), s0 = rg.swipeOut[0], bl = s0.b.clone().applyMatrix4(inv), dir = s0.t.clone().applyMatrix4(inv).sub(bl).normalize(), bb = new THREE.Box3(), c = new THREE.Vector3(), rel = new THREE.Matrix4(); let far = -1e9;
          W.traverse((o) => { if (!o.isMesh || !o.geometry || !o.visible) return; if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); o.updateWorldMatrix(true, false); rel.multiplyMatrices(inv, o.matrixWorld); bb.copy(o.geometry.boundingBox);
            for (let i = 0; i < 8; i++) { c.set(i & 1 ? bb.max.x : bb.min.x, i & 2 ? bb.max.y : bb.min.y, i & 4 ? bb.max.z : bb.min.z).applyMatrix4(rel); far = Math.max(far, c.dot(dir)); } });
          W.userData._tipId = id; W.userData._tipL = far > -1e8 ? bl.clone().addScaledVector(dir, far - bl.dot(dir)) : s0.t.clone().applyMatrix4(inv); }
        g._tipL = W.userData._tipL; g._tipAt = g.now; g._tipW = W; } }
    flushSwipes(m, this.game.fx);
    // The web line, from the hand the rig just posed up to the anchor.
    if (this.swing && this.alive) { const rig = m.userData.rig, a = this.swing.a; this.game.fx.webLine('me', rig ? rig.handWorld('Left') : this.chest(), [a.x, a.y, a.z], this.game.settings.view === 'first'); }
    if (bd) this.rider.post(m);
  }

  // The next slot the wheel lands on: weapons only, never the passive gear.
  nextSlot(dir = 1) {
    const L = this.weapons.length + 1, at = this.fists ? 0 : this.cur + 1; /* slot 0 of the wheel is the fists */
    for (let k = 1; k <= L; k++) {
      const j = (((at + dir * k) % L) + L) % L; if (j === 0) return -1;
      const i = j - 1, w = WEAPON_BY_ID[this.weapons[i]];
      if (w && w.kind !== 'gear' && !this.broken(i)) return i;
    }
    return this.fists ? -1 : this.cur;
  }

  swap(i) {
    if (i === -1) { if (this.fists) return; this.fists = true; this.reloadT = 0; this.spinT = 0; this.bowDraw = 0; this.bowNock = 0; this.bowHold = 0; this.fireCd = Math.max(this.fireCd, 0.25); this.model.userData.setWeapon('bare'); return; }
    const w = WEAPON_BY_ID[this.weapons[i]];
    if ((i === this.cur && !this.fists) || !w || w.kind === 'gear' || this.broken(i)) return;
    this.cur = i; this.fists = false;
    this.reloadT = 0;
    this.spinT = 0;
    this.bowDraw = 0; this.bowNock = 0; this.bowHold = 0;
    this.fireCd = Math.max(this.fireCd, 0.25);
    this.model.userData.setWeapon(this.heldId());
    this.game.audio.play('swap');
    if (this.game.ui && this.game.ui.padHints) this.game.ui.padHints();
  }

  magOf(wp) { return Math.round((wp.mag || 0) * this.stats.mag); } // Extended Mag grows every magazine

  reload() {
    const wp = this.weapon;
    if (wp.kind !== 'gun' || this.reloadT > 0 || this.ammo[this.cur] >= this.magOf(wp)) return;
    this.reloadT = this.reloadDur = wp.reload / Math.sqrt(this.stats.rate) * this.stats.reload;
    this.game.audio.play(wp.cool ? 'cooling' : wp.energy ? 'recharge' : 'reload');
  }

  muzzleWorld() {
    const wpn = this.model.userData.weapon;
    if (!wpn) return this.pos.clone().add(new THREE.Vector3(0, 1.5, 0));
    this.model.updateMatrixWorld(true);
    return wpn.userData.muzzle.clone().applyMatrix4(wpn.matrixWorld);
  }

  // Where the Laser Vision beams start: the rig's eyes, or in first person a little below and either side of the
  // camera so the beams read as your own.
  eyePoints(fp) {
    const rig = this.model.userData.rig;
    if (rig && rig.ok) { this.model.updateMatrixWorld(true); return rig.eyesWorld(fp ? { x: 0.12, y: -0.1, z: 0.16 } : null); }
    const r = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw)), e = this.pos.clone().add(new THREE.Vector3(0, 1.62, 0));
    return [e.clone().addScaledVector(r, 0.035), e.clone().addScaledVector(r, -0.035)];
  }

  // Laser Vision: a hitscan pulse from between the eyes along the aim, drawn as a beam from each eye. Rapid like the
  // Pulse Cannon (every pulse counts on the host, every third shows a number); the charge is the magazine, cooling the reload.
  shootLaser(wp) {
    const g = this.game;
    this.ammo[this.cur]--;
    this.recoilT = 0.5;
    this.fireCd = wp.rate / this.stats.rate;
    const n = (this.shotN = (this.shotN || 0) + 1), reach = wp.range || 120, fp = (g.settings.view === 'first' || !!g.fpNow);
    this.lastShot = g.now;
    const eyes = this.eyePoints(fp);
    const origin = tmp2.copy(eyes[0]).add(eyes[1]).multiplyScalar(0.5);
    const dir = tmp.copy(g.aim.point).sub(origin).normalize();
    // The beam burns through every enemy standing in its line and only stops at the ground or a wall.
    const hits = g.rayHit(origin, dir, reach, wp.pierce || 1);
    const end = g.groundRay(origin, dir, reach);
    for (const h of hits) {
      const dmg = wp.dmg * this.wd(wp) * (ZONE_K[h.zone] || 1) * (this.stats.gu ? this.stats.gu.laser : 1);
      this.mgAcc = (this.mgAcc || 0) + dmg;
      const show = n % 3 === 0;
      g.damage(h.t, dmg, { at: h.point, zone: h.zone, head: h.head, silent: !show, silentNum: !show, shown: this.mgAcc, wf: this.wf });
      if (show) this.mgAcc = 0;
      if (n % 2 === 0) g.fx.laserHit([h.point.x, h.point.y, h.point.z]);
    }
    if (n % 2 === 0 && end.hit) g.fx.laserHit([end.x, end.y, end.z]);
    g.fx.laserBeams(eyes, [end.x, end.y, end.z], 'me', fp);
    g.recoil(wp.kick ?? 0.03);
    if (n % 2 === 0) g.emitFx(['shot', q10(origin.x), q10(origin.y), q10(origin.z), q10(end.x), q10(end.y), q10(end.z), wp.id]);
    if (this.ammo[this.cur] === 0) this.reload();
  }

  shoot() {
    const g = this.game, wp = this.weapon;
    if (this.reloadT > 0) return;
    if (this.ammo[this.cur] <= 0) { this.reload(); g.audio.play('empty'); this.fireCd = 0.25; return; }
    if (wp.spin && this.spinT < wp.spin) return; // rotary gun still spinning up
    if (wp.eyes) return this.shootLaser(wp);
    if (wp.deploy) return this.deployTurret(wp);
    const G = this.stats.g;
    if (!(G.free && Math.random() < G.free)) this.ammo[this.cur]--;
    const shotK = (G.last && this.ammo[this.cur] === 0 && this.magOf(wp) > 1 ? 1 + 2 * G.last : 1) * (G.first && this.firstShot ? 1 + G.first : 1); this.firstShot = false; // Last Round, Opening Shot
    this.wear(wp);
    this.recoilT = 1;
    this.tapT = g.now;
    this.fireCd = (wp.spin ? Math.min(0, this.fireCd) : 0) + wp.rate / this.stats.rate;
    const origin = this.muzzleWorld();
    if (wp.proj) { this.fireProjectile(wp, origin); if (this.ammo[this.cur] === 0) this.reload(); return; }
    if (wp.bolt) {
      // Crossbow: a real bolt flies (and can end up stuck in whoever it hits), not a hitscan line.
      let dir = tmp.copy(g.aim.point).sub(origin).normalize();
      if (dir.dot(g.aim.dir) < 0.3) dir = g.aim.dir.clone();
      launchArrow(g, [origin.x, origin.y, origin.z], [dir.x, dir.y, dir.z], { speed: wp.boltSpeed || 95, dmg: wp.dmg * this.wd(wp), pierce: wp.pierce || 1, mine: true, range: 160, proto: boltProto(), wf: this.wf });
      g.audio.play('shot_crossbow', 0.9); g.recoilW(wp, wp.kick ?? 0.4); this.lastShot = g.now;
      const end = origin.clone().addScaledVector(dir, 60);
      g.emitFx(['shot', q10(origin.x), q10(origin.y), q10(origin.z), q10(end.x), q10(end.y), q10(end.z), wp.id]);
      if (this.ammo[this.cur] === 0) this.reload();
      return;
    }
    // Rapid-fire (minigun): hits and effects are thinned out so 28 rounds a second stay cheap.
    const rapid = !!(wp.spin || wp.rapid), n = (this.shotN = (this.shotN || 0) + 1), reach = wp.range || 160;
    if (rapid) { this.heat = Math.min(1, this.heat + 0.035); this.lastShot = g.now; }
    const spread = wp.spreadMax ? wp.spread + (wp.spreadMax - wp.spread) * this.heat : wp.spread;
    const pellets = (wp.pellets || 1) + (wp.pellets > 1 ? G.pellets : 0);
    let lastEnd = null, gravAt = null;
    /* third person: every pellet is cast along the camera's own line through the crosshair (from level with the player), so the pattern opens evenly round the
       crosshair at every distance. Cast from the gun at your side, anything nearer than the aim point landed to the left of it (Nutty 2026-11-29: "stacked on the left side") */
    const ro = g.fpNow ? origin : this._ro || (this._ro = origin.clone()); if (!g.fpNow) ro.copy(g.aim.origin).addScaledVector(g.aim.dir, (g.camBack || 3.7) + 0.5);
    for (let i = 0; i < pellets; i++) {
      const dir = g.fpNow ? tmp.copy(g.aim.point).sub(origin).normalize() : tmp.copy(g.aim.dir);
      const sp = G.spread * (spread + (this.bloom || 0)) * (this.speedNow > 7 ? 1.6 : 1) * (this.onGround ? 1 : 2) * (1 - 0.6 * this.ads);
      dir.x += (Math.random() - 0.5) * sp * 2; dir.y += (Math.random() - 0.5) * sp * 2; dir.z += (Math.random() - 0.5) * sp * 2;
      dir.normalize();
      const hits = g.rayHit(ro, dir, reach, (wp.pierce || 1) + G.pierce);
      // The Veteran's rounds mend allies: a teammate in the line of fire is healed, not hurt.
      const mate = this.ch.healShots && (!rapid || n % 3 === 0) ? g.teammateOnRay(ro, dir, hits.length ? hits[0].point.distanceTo(origin) : 160) : null;
      let end;
      if (wp.grav) {
        // Gravity Gun: the well opens on whatever the shot meets first: an enemy, a teammate (a prank), the other duelist or the ground.
        const gm = g.teammateOnRay(ro, dir, hits.length ? hits[0].dist : reach), gh = gm || hits[0];
        if (gh) end = gravAt = gh.point;
        else { end = g.groundRay(ro, dir, reach); if (end.hit) gravAt = end; }
      } else if (mate) {
        const amt = Math.max(4, Math.round(wp.dmg * this.wd(wp) * 0.45)) * (rapid ? 3 : 1);
        g.healTeammate(mate.id, amt);
        end = mate.point;
        g.fx.tracer([origin.x, origin.y, origin.z], [end.x, end.y, end.z], [0.4, 1, 0.5]);
        const mv = g.views.players.get(mate.id);
        if (mv) g.el.healAura([mv.pos.x, mv.pos.y, mv.pos.z]);
        g.el.healAura([this.pos.x, this.pos.y, this.pos.z], 0.4);
      } else if (hits.length) {
        for (const h of hits) {
          const hd = h.dist ?? h.point.distanceTo(origin);
          const dmg = wp.dmg * this.wd(wp) * (ZONE_K[h.zone] || 1) * rangeK(wp, hd) * shotK * (h.head ? G.head : 1) * (hd < 12 ? 1 + G.near : hd > 40 ? 1 + G.far : 1);
          if (wp.ice) { this.iceHit(h.t, dmg, wp.ice, h.point, h.head); continue; }
          if (!rapid) { g.damage(h.t, dmg, { at: h.point, zone: h.zone, head: h.head, wf: this.wf }); continue; }
          // Minigun and Pulse Cannon: every bullet counts on the host, but only every third makes a number, blood and a tick.
          this.mgAcc = (this.mgAcc || 0) + dmg;
          const show = n % 3 === 0;
          g.damage(h.t, dmg, { at: h.point, zone: h.zone, head: h.head, silent: !show, silentNum: !show, shown: this.mgAcc, wf: this.wf });
          if (show) this.mgAcc = 0;
        }
        end = hits[hits.length - 1].point;
      } else {
        end = g.groundRay(ro, dir, reach);
        if (end.hit && wp.energy) { if (n % 2 === 0) g.fx.pulseHit([end.x, end.y, end.z]); }
        else if (end.hit && (!rapid || n % 3 === 0)) g.fx.impact([end.x, end.y, end.z]);
      }
      if (wp.energy && hits.length && n % 2 === 0) g.fx.pulseHit([end.x, end.y, end.z]);
      if (wp.energy) g.fx.shotFx(wp, [origin.x, origin.y, origin.z], [end.x, end.y, end.z], 'me', (g.settings.view === 'first' || !!g.fpNow));
      else if (wp.blast) g.fx.blast([origin.x, origin.y, origin.z], [end.x, end.y, end.z], 1.62); /* 20% bigger (Nutty 2026-11-19) */
      else if (!rapid || n % 2 === 0) { g.fx.tracer([origin.x, origin.y, origin.z], [end.x, end.y, end.z], this.wf ? [1, 0.38, 0.06] : wp.tracer, wp.beamLen);
        if (this.wf) g.fx.fireShot([origin.x, origin.y, origin.z], [end.x, end.y, end.z], rapid || pellets > 1); } // Flaming Weapons: the bullets burn
      lastEnd = end;
    }
    if (gravAt) this.gravShot(gravAt);
    if (wp.energy) { if (n % 2 === 0) g.fx.pulseMuzzle([origin.x, origin.y, origin.z], (g.settings.view === 'first' || !!g.fpNow) ? 0.3 : 1); }
    else if (!wp.quiet && (!rapid || n % 2 === 0)) g.fx.muzzle([origin.x, origin.y, origin.z], [g.aim.dir.x, g.aim.dir.y, g.aim.dir.z], undefined, flashSize(wp.id));
    if (!rapid) g.audio.play('shot_' + wp.id, wp.quiet ? 0.8 : 1); // the minigun and Pulse Cannon sound as one continuous loop (audio.gunLoop / beamLoop)
    g.recoilW(wp, wp.kick ?? (wp.id === 'shotgun' || wp.id === 'coach' || wp.id === 'revolver' || wp.id === 'dmr' || wp.id === 'lever' ? 1 : 0.35));
    if (wp.rec && wp.rec.bloom) this.bloom = Math.min(wp.rec.bloom * 9, (this.bloom || 0) + wp.rec.bloom);
    if (!rapid || n % (wp.energy ? 2 : 3) === 0) g.emitFx(['shot', q10(origin.x), q10(origin.y), q10(origin.z), q10(lastEnd.x), q10(lastEnd.y), q10(lastEnd.z), wp.id]);
    if (this.ammo[this.cur] === 0) this.reload();
  }

  // Gravity Gun: open a well at `at`. The host pulls and blasts the enemies (request 'gv'); everyone sees the vortex ('gv'
  // fx) and everyone but you is dragged in. You are never pulled or hurt.
  gravShot(at) {
    const g = this.game, y = Math.max(at.y, g.world.heightAt(at.x, at.z)), c = [at.x, y, at.z];
    g.gravWell(c, g.party.myId);
    g.request('gv', [...c.map(q10), Math.round(this.stats.dmg * (this.wf ? FLAME.dmg : 1) * (this.stats.gu ? this.stats.gu.grav : 1) * 100)]);
    g.emitFx(['gv', ...c.map(q10)]);
  }

  // Dragged toward a well's centre (a teammate's Gravity Gun, or the other duelist's): a quick hop, then a firm pull
  // that lands you in the clump as it collapses, and a comedic toss outward at the end. No damage here, ever.
  gravStep(dt) {
    const G = this.gravPull;
    if (!G || !this.alive) { this.gravPull = null; return; }
    if (G.t === GRAV.dur && this.onGround) { this.vel.y = 6; this.onGround = false; }
    G.t -= dt;
    const dx = G.x - this.pos.x, dz = G.z - this.pos.z, d = Math.hypot(dx, dz) || 1;
    if (G.t <= 0) {
      this.gravPull = null;
      this.vel.x -= (dx / d) * 5; this.vel.z -= (dz / d) * 5; this.vel.y = Math.max(this.vel.y, 6);
      return;
    }
    const sp = Math.min(13, Math.max(0, d - 1.2) / Math.max(0.2, G.t - 0.1) * 1.3);
    this.pos.x += (dx / d) * sp * dt; this.pos.z += (dz / d) * sp * dt;
  }

  // Ice Gun: a hit target is sealed in an ice block. Bosses only freeze for a shorter spell.
  iceHit(t, dmg, secs, at, head) {
    const g = this.game;
    const boss = t.kind === 'boss';
    const sec = boss ? Math.min(secs, 2) : secs;
    if (t.kind === 'player') { g.damage(t, dmg, { at, head, lock: sec, slow: sec, wf: this.wf }); return; } // the other duelist seals themselves in ice when the hit lands (takeStatus)
    const iced = t.view && t.view.icedUntil > g.now;
    g.damage(t, dmg, iced ? { at, head, wf: this.wf } : { at, head, lock: sec, slow: sec, wf: this.wf });
    if (iced || t.id === 'D' || !t.view) return;
    t.view.icedUntil = g.now + sec;
    g.el.encase(t.view, t.r, t.h, sec);
    g.emitFx(['ic', t.id, q10(t.r), q10(t.h), q10(sec)]);
  }

  // Rocket or grenade launcher: spawns a visible projectile. Its blast damage is reported (like Fireball and
  // Meteor) as hits by game.launchProjectile; teammates see it through the 'rk' effect. You are never hurt by your own blast.
  fireProjectile(wp, origin) {
    const g = this.game;
    const to = tmp.copy(g.aim.point).sub(origin);
    let dir = to.clone().normalize();
    if (dir.dot(g.aim.dir) < 0.3) dir = g.aim.dir.clone(); // target right under the muzzle: just fire along the view
    if (wp.proj === 'grenade') {
      // Lob it so it lands on the crosshair: low-angle ballistic solution for speed v under gravity G.
      const G = 17, v = wp.speed, dx = Math.hypot(to.x, to.z), dy = to.y;
      if (dx > 1.5) {
        const disc = v * v * v * v - G * (G * dx * dx + 2 * dy * v * v);
        const th = disc >= 0 ? Math.atan2(v * v - Math.sqrt(disc), G * dx) : Math.PI / 4;
        dir = new THREE.Vector3(to.x / dx * Math.cos(th), Math.sin(th), to.z / dx * Math.cos(th));
      }
    }
    const oa = [origin.x, origin.y, origin.z], da = [dir.x, dir.y, dir.z];
    g.launchProjectile(wp.proj, oa, da, { mine: true, dmg: wp.dmg * this.wd(wp), radius: wp.radius, falloff: wp.falloff, kb: wp.kb, speed: wp.speed, wf: this.wf });
    g.fx.muzzle(oa, da);
    // Rocket backblast: a puff of smoke and flame out of the rear venturi.
    const wpn = this.model.userData.weapon;
    if (wp.proj === 'rocket' && wpn && wpn.userData.back) {
      const b = wpn.userData.back.clone().applyMatrix4(wpn.matrixWorld), first = (g.settings.view === 'first' || !!g.fpNow);
      for (let i = 0; i < (first ? 4 : 12); i++) g.fx.smoke.emit({ p: [b.x, b.y, b.z], v: [-dir.x * rnd(3, 9) + rnd(-2, 2), rnd(-0.5, 1.5), -dir.z * rnd(3, 9) + rnd(-2, 2)], life: rnd(0.8, 1.6), s0: 0.4, s1: rnd(1.6, 3), c0: [0.7, 0.68, 0.65, 0.5], c1: [0.6, 0.6, 0.6, 0], drag: 2 });
      if (!first) for (let i = 0; i < 6; i++) g.fx.fire.emit({ p: [b.x, b.y, b.z], v: [-dir.x * rnd(8, 18), rnd(-1, 1), -dir.z * rnd(8, 18)], life: rnd(0.1, 0.22), s0: 0.5, s1: 0.1, c0: [1, 0.7, 0.3, 0.8], c1: [1, 0.3, 0.05, 0], drag: 3 });
    }
    g.audio.play('shot_' + wp.id);
    g.recoilW(wp, wp.kick ?? 1);
    g.shake(wp.proj === 'rocket' ? 0.28 : 0.14);
    g.emitFx(['rk', ...oa.map(q10), ...da.map((x) => Math.round(x * 100)), WEAPONS.indexOf(wp)]);
  }

  // Longbow. Holding fire draws the bow (wp.draw seconds to full), letting go looses the arrow: a quick tap is a weak
  // short lob, a full draw a fast flat shot that goes through two enemies. A new arrow is nocked wp.nock seconds after
  // the shot (infinite arrows: no magazine, no reload). Held at full draw the aim wanders a little, much less when
  // aiming down the shaft. A CPU player (game.brain) cannot let go of the button, so it looses at full draw.
  bowStep(dt, input) {
    const g = this.game, wp = this.weapon;
    const held = (input.mouseDown || input.padFire) && !this.dash && !this.blocking && this.alive;
    // undo last frame's wobble so it never accumulates into a drift
    this.yaw -= this.bowWob[0]; this.pitch -= this.bowWob[1]; this.bowWob[0] = this.bowWob[1] = 0;
    if (this.bowNock > 0) { this.bowNock -= dt; if (this.bowNock <= 0 && g.audio.ctx && g.audio.sfxOn) g.audio.noiseHit({ dur: 0.04, freq: 2600, type: 'bandpass', q: 5, gain: 0.12 }); }
    if (this.bowNock > 0) { this.bowDraw = 0; this.bowHold = 0; return; }
    if (held && this.fireCd <= 0) {
      const was = this.bowDraw;
      this.bowDraw = Math.min(1, this.bowDraw + dt / (wp.draw || 0.9));
      this.bowHold += dt;
      // the stave creaks as it comes back
      if (Math.floor(this.bowDraw * 6) !== Math.floor(was * 6) && this.bowDraw < 1 && g.audio.ctx && g.audio.sfxOn) g.audio.noiseHit({ dur: 0.09, freq: 420 + 900 * this.bowDraw, type: 'bandpass', q: 7, gain: 0.05 + 0.04 * this.bowDraw });
      if (was < 1 && this.bowDraw >= 1 && g.audio.ctx && g.audio.sfxOn) g.audio.tone({ freq: 220, to: 180, dur: 0.12, type: 'triangle', gain: 0.03 });
      if (this.bowDraw >= 1 && g.brain) { this.looseArrow(this.bowDraw); return; }
      // Aim wobble: grows the longer a full draw is held, steadied by the sights.
      const k = this.bowDraw * (1 - 0.85 * this.ads) * 0.0038 * Math.max(0, Math.min(1, (this.bowHold - 0.7) / 1.6)), t = this.time;
      this.bowWob[0] = (Math.sin(t * 1.7) + 0.5 * Math.sin(t * 3.3)) * k; this.bowWob[1] = Math.cos(t * 2.3) * k * 0.7;
      this.yaw += this.bowWob[0]; this.pitch += this.bowWob[1];
    } else if (this.bowDraw > 0) this.looseArrow(this.bowDraw);
    else this.bowHold = 0;
  }

  // Let the arrow go at draw `a` (0..1): speed, damage, range and piercing all scale with it.
  looseArrow(a) {
    const g = this.game, wp = this.weapon;
    const speed = (wp.minSpeed || 22) + ((wp.speed || 75) - (wp.minSpeed || 22)) * a;
    const dmg = wp.dmg * this.wd(wp) * (0.25 + 0.75 * a), pierce = a >= 0.97 ? (wp.pierce || 2) : 1;
    const origin = this.muzzleWorld();
    const to = tmp.copy(g.aim.point).sub(origin);
    let dir = to.clone().normalize();
    if (dir.dot(g.aim.dir) < 0.3) dir = g.aim.dir.clone(); // target right under the arrow: just fire along the view
    const wpn = this.model.userData.weapon, style = wpn && wpn.userData.bowStyle;
    this.lastArrow = launchArrow(g, [origin.x, origin.y, origin.z], [dir.x, dir.y, dir.z], { speed, dmg, pierce, style, mine: true, range: wp.range || 120, wf: this.wf });
    this.lastArrow.draw = a;
    this.wear(wp); /* arrows wear the bow out too (Nutty 2026-11-18) */
    this.bowDraw = 0; this.bowHold = 0; this.bowNock = wp.nock || 0.5; this.fireCd = 0.1; this.recoilT = 0.4 + 0.6 * a; this.lastShot = g.now;
    g.audio.play('shot_crossbow', 0.45 + 0.55 * a);
    if (g.audio.ctx && g.audio.sfxOn) g.audio.tone({ freq: 160 + 160 * a, to: 70, dur: 0.14, type: 'triangle', gain: 0.1 * a });
    g.recoil((wp.kick ?? 0.3) * (0.3 + 0.7 * a));
    // Teammates see a tracer along the first stretch of the flight (and hear the string).
    const end = origin.clone().addScaledVector(dir, Math.min(40, (wp.range || 120)));
    g.emitFx(['shot', q10(origin.x), q10(origin.y), q10(origin.z), q10(end.x), q10(end.y), q10(end.z), wp.id]);
  }

  // Rotary gun spin-up/down and the way sustained fire builds spread; also sets the speed penalty while spun up.
  gunSpin(dt, wp, held) {
    if (wp.spin) {
      const can = held && this.ammo[this.cur] > 0;
      this.spinT = can ? Math.min(wp.spin, this.spinT + dt) : Math.max(0, this.spinT - dt * (wp.spin / 0.9));
    } else this.spinT = 0;
    this.spinMove = wp.spin ? 1 - (1 - (wp.moveMul || 1)) * (this.spinT / wp.spin) : 1;
    if (!held) this.heat = Math.max(0, this.heat - dt * 1.5);
  }

  melee() {
    const wp = this.weapon;
    this.wear(wp);
    if (wp.summon || wp.heal) { // Zombie Staff: lift it overhead, slam the butt into the ground, five zombies claw out. Healing Staff: the same lift, then the beams
      if (this.staffCd > 0) { this.fireCd = 0.25; this.game.ui.toast('Staff recharging ' + Math.ceil(this.staffCd) + ' s', 'bad'); return; }
      this.staffCd = wp.cd * this.stats.cdr * (wp.summon && this.stats.gu ? this.stats.gu.zstaff : 1); // (Grave Pact gear upgrades: a shorter wait)
      this.fireCd = wp.rate / this.stats.rate;
      this.meleeT = wp.rate / this.stats.rate; this.meleeDur = 0;
      this.meleePending = this.meleeT * (wp.heal ? 0.4 : 0.52); // the Healing Staff fires at the top of its lift
      this.game.audio.play('swing');
      this.game.emitFx(['melee', q10(this.pos.x), q10(this.pos.z), Math.round(this.yaw * 100), wp.id]);
      return;
    }
    // Each weapon's attacks alternate (meleemoves.js): slash then stab, chop then cut, and so on.
    if (MELEE_V2) {
      // The pair alternates; after a pause the combo starts over from the first attack (fists: the right arm).
      const fresh = this.game.now - (this.meleeAt ?? -99) > wp.rate / this.stats.rate + 0.9;
      this.meleeAt = this.game.now;
      const prevMove = this.meleeMove | 0;
      this.meleeMove = fresh ? 0 : ((this.meleeMove | 0) + 1) % movesFor(wp).length;
      if (wp.shield) this.meleeMove = this.blocking ? 2 : fresh || prevMove !== 0 ? 0 : 1; /* behind the raised shield it is the thrust, and only there */
      this.stab = moveOf(wp, this.meleeMove).type === 'thrust';
    } else {
      if (wp.shield) { this.stab = !this.stab; const wo = this.model.userData.weapon; if (wo) wo.userData.style = this.stab ? 'thrust' : undefined; } // sword and shield: slash, stab, slash, stab
      if (wp.id === 'axe' || wp.id === 'fireaxe') { this.chopAlt = !this.chopAlt; const wo = this.model.userData.weapon; if (wo) wo.userData.style = this.chopAlt ? 'chop' : undefined; } // axes: overhead chop, horizontal cut
    }
    { const dK = MELEE_V2 ? moveOf(wp, this.meleeMove).durK || 1 : 1; /* (a move may be longer than the weapon's own swing: the fists' haymaker, Nutty 2026-12-02) */
      this.fireCd = wp.rate / this.stats.rate * dK;
      this.meleeT = Math.max(0.2, wp.rate / this.stats.rate * dK); this.meleeDur = this.meleeT; } /* (the pose runs over the whole swing, durK included: the haymaker was posing at its wind-up when the blow landed) */
    { const mvH = MELEE_V2 ? moveOf(wp, this.meleeMove) : null; /* the hit lands as the blade comes through the target: each move says when (a V3 swing's wind-up is longer) */
      const fpV = this.game.settings.view === 'first' || !!this.game.fpNow, hitPh = mvH && fpV && mvH.fpHit && mvH.fpHit[wp.id] != null ? mvH.fpHit[wp.id] : mvH ? mvH.hit : 0; /* (first person only, critic review 6: the blow lands on the frame the blade is seen on the body, which for these weapons is later than the third-person phase; meleemoves.js fpHit, measured at 1.7 m) */
      this.meleeHitPh = hitPh; this.meleePending = !mvH ? 0.1 : mvH.v3 ? Math.min(fpV && hitPh !== mvH.hit ? 0.65 : 0.42, Math.max(0.12, this.meleeT * hitPh)) : Math.min(mvH.hitK ? 0.6 : 0.3, Math.max(0.1, this.meleeT * (mvH.hitK || 0.38))); } /* (a first-person phase of its own may land later than the old 0.42 s cap: the slow hammers' overheads) */
    { /* first person only (Nutty 2026-11-30): a sweep is checked in three slices as the blade crosses the screen, from the side it comes from to the side it goes to, so it cleaves through a crowd in order */
      const mvS = MELEE_V2 && wp.kind === 'melee' && !wp.cane && !wp.summon && !wp.heal ? moveOf(wp, this.meleeMove) : null, fpS = this.game.settings.view === 'first' || !!this.game.fpNow;
      this.meleeSl = null; if (fpS && mvS && mvS.fp && mvS.type !== 'thrust' && this.meleePending > 0.06) { const d = Math.min(0.05, this.meleeT * 0.06); this.meleeSl = { i: 0, d, seen: new Set(), any: false, n: 0 }; this.meleePending -= d; } }
    this.game.audio.play('swing');
    this.game.emitFx(['melee', q10(this.pos.x), q10(this.pos.z), Math.round(this.yaw * 100), wp.id]);
  }

  // The staff's butt hits the ground: a shock of dust and bone-white light, then the zombies rise around you.
  staffSlam() {
    const g = this.game, o = [this.pos.x, this.pos.y, this.pos.z];
    g.request('npc', 'zombie');
    g.audio.play('summon');
    g.shake(0.45);
    g.fx.impact(o);
    g.fx.shockwave(o, 5, 0xff5a1a, 0.45);
    g.emitFx(['zs', ...o.map(q10)]);
  }

  // The Healing Staff is raised: every living teammate, wherever they are on the map, is mended and a bending beam of light
  // curls out to each (never to the other duelist). Each ally's own client applies the heal ('hs' fx); you mend HEAL.self.
  staffHeal() {
    const g = this.game, wp = this.weapon;
    const ids = g.duel ? [] : [...g.views.players].filter(([, v]) => v.alive).map(([id]) => id);
    this.heal(this.stats.maxHp * HEAL.self);
    g.el.holyBurst([this.pos.x, this.pos.y, this.pos.z], 0.5); // solo or not, you glow too
    g.healStaffFx(() => this.muzzleWorld().toArray(), ids, Math.round(wp.heal * (this.stats.gu ? this.stats.gu.hstaff : 1) * 100), g.party.myId);
    g.shake(0.12);
    g.emitFx(['hs', Math.round(wp.heal * (this.stats.gu ? this.stats.gu.hstaff : 1) * 100), ...ids]);
  }

  // The height the crosshair points at, at this target's distance, mapped to a hit zone (body when aimed off the target).
  meleeZone(t) {
    const g = this.game, c = g.camera && g.camera.position, a = g.aim && g.aim.point;
    if (!c || !a || t.kind === 'demon') return 'body';
    const dx = a.x - c.x, dz = a.z - c.z, hl = Math.hypot(dx, dz);
    if (hl < 1e-3) return 'body';
    const y = c.y + ((a.y - c.y) / hl) * Math.hypot(t.x - c.x, t.z - c.z);
    if (y < t.y - 0.4 || y > t.y + t.h + 0.4) return 'body';
    return zoneOf({ ...t, y: t.y }, Math.min(t.y + t.h, Math.max(t.y, y)), 0);
  }

  /* First person (critic review 16): where the blade meets the body in the picture. The blade's outer three quarters and the body's middle line (hips to head) are
     projected; at the closest pair the blade's point on screen is carried out to the body's depth and held within its girth. Also the blade's own way on screen, from its
     tip's last two drawn places, for the spray. Null in third person or with no rig. */
  bladeContact(t) {
    const g = this.game, cam = g.camera, rg = this.model.userData.rig, W = rg && rg.weapon, tl = W && W.userData._tipL, v = t && t.view, b = v && v.rig && v.rig.b; const fist = !tl && this.weapon && this.weapon.fist && rg && rg.b; if (!g.fpNow || !(tl || fist) || !b || !cam) return null; /* (a fist: the knuckles are the blade, critic review 19: the blood came out at the belt) */
    const hb = b.get('Head'), hp = b.get('Hips'); if (!hb || !hp) return null; cam.updateMatrixWorld(); if (W) W.updateWorldMatrix(true, false);
    let A, B; if (fist) { const mvF = MELEE_V2 ? moveOf(this.weapon, this.meleeMove) : null, hb = rg.b.get(mvF && mvF.hand === 1 ? 'LeftHand' : 'RightHand'); if (!hb) return null; hb.updateWorldMatrix(true, false); A = hb.getWorldPosition(new THREE.Vector3()); B = A.clone(); } else { A = new THREE.Vector3().setFromMatrixPosition(W.matrixWorld); B = tl.clone().applyMatrix4(W.matrixWorld); } const H = hb.getWorldPosition(new THREE.Vector3()), Q = hp.getWorldPosition(new THREE.Vector3());
    const P = (w) => { const s = w.clone().project(cam); return [s.x, s.y / (cam.aspect || 1.78)]; }; let best = 1e9, bq = null, bw = null;
    const bp = (n) => { const o = b.get(n); return o ? o.getWorldPosition(new THREE.Vector3()) : null; }, S2 = bp('Spine2') || Q.clone().lerp(H, 0.6), NK = bp('Neck') || S2.clone().lerp(H, 0.5), LA = bp('LeftArm'), RA = bp('RightArm'); const SG = [[Q, S2], [S2, NK], [NK, H]]; if (LA) SG.push([NK, LA]); if (RA) SG.push([NK, RA]); /* (critic review 18: the trunk line alone put the blood of a shoulder blow on the head; the shoulders are on the body too) */ for (let k = 0; k <= 6; k++) { const bw0 = A.clone().lerp(B, 0.25 + 0.125 * k), q = P(bw0); for (const [s0, s1] of SG) for (let u = 0; u <= 6; u++) { const w = s0.clone().lerp(s1, u / 6), s = P(w), d = Math.hypot(q[0] - s[0], q[1] - s[1]); if (d < best) { best = d; bq = bw0; bw = w; } } }
    const cp = cam.getWorldPosition(new THREE.Vector3()), dir = bq.clone().sub(cp).normalize(), depth = bw.distanceTo(cp) - 0.15, at = cp.clone().addScaledVector(dir, depth);
    const off = at.clone().sub(bw); off.y = 0; if (off.length() > 0.28) off.setLength(0.28); at.set(bw.x + off.x, Math.max(Q.y - 0.3, Math.min(H.y + 0.15, at.y)), bw.z + off.z);
    let sd = null; const T = this._tipW; if (T) { const m = T[0].clone().sub(T[1]); const L = m.length(); if (L > 1e-3) sd = [m.x / L, m.y / L, m.z / L]; }
    return { at: [at.x, at.y, at.z], sd };
  }

  /* (fps, round 58: a slice of a swing that caught two bodies ran the game's damage call for both on one frame, 3-6 ms each on the first kill of a fight. The second and later bodies of a slice now take the same blow on the following frames, one a frame, with what was worked out when it landed) */
  dmHit(n, t, d, o) { if (n > 0 && !globalThis.__dmNow) (this._dmQ || (this._dmQ = [])).push([t, d, o]); else this.game.damage(t, d, o); }
  meleeHit() {
    const g = this.game, wp = this.weapon;
    const rm = wp.kind === 'melee' ? this.stats.reach : 1; // Reaper's Reach: wider swing and longer reach while a melee weapon is in hand
    // The move shapes the hit: a thrust is narrow, reaches farther and hits harder; a chop is narrower and heavier.
    const hs = MELEE_V2 && wp.kind === 'melee' && !wp.cane ? hitShape(moveOf(wp, this.meleeMove), wp) : wp.shield && this.stab ? { arc: 40, reach: 1.2, dmg: 1.3 } : { arc: wp.arc, reach: 1, dmg: 1 };
    const hot = this.wf; // Flaming Weapons: the fire reaches past the blade
    const arc = (Math.min(360, hs.arc * rm * (hot ? FLAME.arc : 1)) * Math.PI) / 180 / 2, reach = wp.range * rm * hs.reach * (hot ? FLAME.reach : 1), dmgMul = hs.dmg;
    let hitAny = false, n = 0; const OHM = MELEE_V2 && wp.kind === 'melee' && !wp.cane && movesFor(wp)[(this.meleeMove | 0) % movesFor(wp).length] === 'overhead';
    const SL = this.meleeSl;
    /* The way the blade is travelling as it lands, in the world: across (the move's own sweep; + = toward the player's left), down or up, and into the target. A thrust drives straight in. */
    let sd = null; if (MELEE_V2 && wp.kind === 'melee' && !wp.cane) { const mv = moveOf(wp, this.meleeMove), k = mv.k, sk = mv.sk || [1, 2], a = k[sk[0]], b = k[sk[1]], thr = mv.type === 'thrust';
      const ax = thr ? 0 : Math.max(-1, Math.min(1, b[1] - a[1])), ay = thr ? 0 : Math.max(-1, Math.min(1, (b[2] - a[2]) * 0.7)), fw = thr ? 1 : 0.4, sn = Math.sin(this.yaw), cs = Math.cos(this.yaw), L = Math.hypot(ax, ay, fw) || 1;
      sd = [(cs * ax + sn * fw) / L, ay / L, (-sn * ax + cs * fw) / L]; }
    for (const t of g.targets()) {
      const dx = t.x - this.pos.x, dz = t.z - this.pos.z;
      const d = Math.hypot(dx, dz) - t.r;
      if (d > reach) continue;
      if (t.view && t.view.fly && t.view.fy > 2.6) continue; // out of reach overhead
      let da = Math.atan2(dx, dz) - this.yaw;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      if (Math.abs(da) > arc && d > 0.6) continue;
      if (SL) { if (SL.seen.has(t)) continue; if (sd) { const sn0 = Math.sin(this.yaw), cs0 = Math.cos(this.yaw), ax0 = sd[0] * cs0 - sd[2] * sn0, dd0 = Math.hypot(dx, dz) || 1, lat = (dx * cs0 - dz * sn0) / dd0 * Math.sign(ax0 || 1), u = d <= 0.6 ? 0 : Math.asin(Math.max(-1, Math.min(1, lat))) / Math.max(0.2, arc); /* -1 where the blade comes from, +1 where it goes */
          if (SL.i === 0 ? u > -1 / 3 : SL.i === 1 ? (u <= -1 / 3 || u > 1 / 3) : u <= 1 / 3) continue; } else if (SL.i !== 1) continue; SL.seen.add(t); }
      if (OHM) { let hid = false; for (const u of g.targets()) { if (u === t || u.kind === 'boss') continue; const ux = u.x - this.pos.x, uz = u.z - this.pos.z, du = Math.hypot(ux, uz); if (du < 0.3 || du >= Math.hypot(dx, dz) - 0.3) continue; const lat = Math.abs(dx * uz - dz * ux) / du; if (lat < 0.6 && (dx * ux + dz * uz) > 0) { hid = true; break; } } if (hid) continue; } /* (critic review 20: a blow from above stops in the first body; the ones standing behind it are not struck through it, only shoved when it is knocked into them, sim.js) */
      const kb = (wp.kb || (wp.id === 'axe' ? 10 : /fireaxe|sledge|warhammer|lucille/.test(wp.id) && OHM ? 3 : OHM ? 2 : 5)) * (hs.kb || 1); /* (a heavy head knocks harder than a sword, critic review 22) */ /* (hs.kb: a move that knocks harder, the haymaker) */
      const dd = Math.hypot(dx, dz) || 1;
      // A wide swing can hit a whole crowd: only the first few hits get numbers, blood and sound.
      // Where the crosshair is on the body picks the hit zone: head = critical, legs = weakest.
      const zone = this.meleeZone(t), zy = t.y + t.h * (zone === 'head' ? 0.9 : zone === 'leg' ? 0.3 : 0.6);
      let kx = dx / dd * kb, kz = dz / dd * kb; if (SL && sd) { const sn1 = Math.sin(this.yaw), cs1 = Math.cos(this.yaw), ax1 = sd[0] * cs1 - sd[2] * sn1, sx = cs1 * Math.sign(ax1 || 1), sz = -sn1 * Math.sign(ax1 || 1); kx = (dx / dd * 0.7 + sx * 0.7) * kb; kz = (dz / dd * 0.7 + sz * 0.7) * kb; } /* (first person: knocked along the way the blade is going, as well as away) */
      const opK = this.openT && (this.openT.get(t.kind === 'boss' ? 'B' : t.id) || 0) > g.now ? PARRY.vuln : 1; /* thrown open by a parry: the counter lands harder */
      const bc = this.bladeContact(t); this.dmHit(n, t, wp.dmg * dmgMul * opK * this.wd(wp) * (ZONE_K[zone] || 1), { kx, kz, at: bc ? bc.at : [t.x, zy, t.z], sd2: bc && bc.sd, zone, head: zone === 'head', silent: n + (SL ? SL.n : 0) >= 4, wf: hot, sd, ohm: MELEE_V2 && movesFor(wp)[(this.meleeMove | 0) % movesFor(wp).length] === 'overhead' });
      hitAny = true; n++;
    }
    // The swing trail is drawn from the blade itself (CharacterRig -> FX.swipe), not here.
    if (hot && (!SL || SL.i === 1)) { const f = this.forward(), c = [this.pos.x + f[0] * reach * 0.6, this.pos.y + 1.1 * (g.duel ? DUEL.size : 1), this.pos.z + f[2] * reach * 0.6]; for (let i = 0; i < g.fx.n(12); i++) g.fx.fire.emit({ p: [c[0] + rnd(-reach, reach) * 0.35, c[1] + rnd(-0.4, 0.4), c[2] + rnd(-reach, reach) * 0.35], v: [f[0] * rnd(2, 6), rnd(0.5, 2.5), f[2] * rnd(2, 6)], life: rnd(0.2, 0.42), s0: rnd(0.4, 0.8), s1: 0.1, c0: [1, 0.5, 0.1, 0.8], c1: [0.9, 0.14, 0.02, 0] }); }
    if (SL) { SL.n += n; if (hitAny && SL.any) hitAny = false; else if (hitAny) SL.any = true; } /* (the sound, shake and view punch come once a swing, on first contact) */
    if (hitAny) { g.audio.play('hit_melee'); g.shake(Math.min(0.45, 0.08 + wp.dmg / 450)); this.hitSlow = g.settings.view === 'first' || !!g.fpNow; this.hitStop = this.hitSlow ? 0.05 : Math.min(0.1, 0.045 + wp.rate * 0.035); if (this.hitSlow) this.fpBit = this.meleeHitPh || 0; /* (first person: the view-model shows the pose authored on the body, fpHit, on the frame the blow lands; a sliced sweep can land a few hundredths of the swing earlier than that pose, which left the blade beside the body through the hold) */ /* (first person: just a tick, never a hang: Nutty 2026-11-30) */
      if (sd) { const sn = Math.sin(this.yaw), cs = Math.cos(this.yaw); g.kick(-(sd[0] * cs - sd[2] * sn), sd[1], 0.014 + Math.min(0.022, wp.rate * 0.016)); } } // a heavy weapon landing is felt, and the blade bites
  }

  // Flaming Weapons: the game time the fire lasts until while it is up, else 0. Weapon hits carry it (opts.wf) so Game.damage adds the fire.
  get wf() { return this.flame && this.game.now < this.flame.until ? this.flame.until : 0; }

  // Pyre: Flaming Weapons. Whatever is in your hands burns until the power is ready again (the same rule in a run and in the arena).
  // Every weapon hit lands harder and sets the target alight for as long as the fire lasts; melee also reaches farther.
  ab_flameweap() {
    const g = this.game, k = Object.keys(this.cds).find((q) => this.cls[q] && this.cls[q].id === 'flameweap') || 'e';
    const dur = (g.duel ? DUEL.cd : this.cls[k].cd) * this.stats.cdr * this.stats.mast[k].cd;
    this.flame = { until: g.now + dur };
    const c = this.chest ? this.chest() : [this.pos.x, this.pos.y + 1.2, this.pos.z];
    g.fx.flash(c, 0xff7a20, 26, 0.35, 14);
    for (let i = 0; i < g.fx.n(26); i++) g.fx.fire.emit({ p: [c[0] + rnd(-0.4, 0.4), c[1] + rnd(-0.5, 0.5), c[2] + rnd(-0.4, 0.4)], v: [rnd(-3, 3), rnd(1, 5), rnd(-3, 3)], life: rnd(0.3, 0.6), s0: rnd(0.5, 0.9), s1: 0.1, c0: [1, 0.55, 0.12, 0.9], c1: [0.9, 0.15, 0.02, 0] });
    g.audio.play('inferno', 0.8);
    g.emitFx(['fwp', Math.round(dur * 10)]);
  }

  // Ability mastery: damage multiplier for the move with this id.
  mm(id) {
    const x = this.stats.ab[id], xk = x ? x.dmg : 1; // an elemental chest power-up for this very cooldown
    for (const k of ['q', 'r', 'e']) if (this.cls[k] && this.cls[k].id === id) return this.stats.mast[k].dmg * xk;
    return xk;
  }

  // ---------- XP and level-ups ----------
  addXp(n) {
    if ((!this.alive && this.out) || this.game.duel) return;
    this.xp += n * this.stats.xpGain;
    let guard = 0;
    while (this.xp >= this.xpNeed && guard++ < 6) {
      this.xp -= this.xpNeed;
      this.level++;
      this.xpNeed = XP.need(this.level);
      this.levelUp();
    }
  }

  // Each level opens the ten-card pick (openElem); nothing is granted until the player chooses.
  levelUp() {
    const g = this.game;
    this.elemPending++;
    g.ui.levelUp(this.level);
    if (g.dailyOn && g.dailyOn()) { Dailies.add('levels'); Dailies.best('level', this.level); }
    g.audio.play('crate', 0.6);
    if (!g.fpNow) g.fx.shockwave([this.pos.x, this.pos.y + 0.1, this.pos.z], 6, 0xffe08a, 0.5); /* (through the eyes the ring swept across the bottom of the view as a cream band, critic round 4: the level-up banner and sound carry it there) */
  }

  takePowerup(pu) {
    if (pu.id === 'heal') { this.hp = this.stats.maxHp; return; }
    if (pu.id === 'forge' || pu.id === 'forge2') this.forge(pu.id === 'forge2' ? 2 : 1);
    this.powerups.push(pu);
    this.recomputeStats();
  }

  // Orbiting blades and the burning aura.
  tickSpecials(dt) {
    const g = this.game, s = this.stats;
    if (!this.alive) { this.orbitGroup && (this.orbitGroup.visible = false); return; }
    if (s.orbit > 0) {
      if (!this.orbitGroup || this.orbitGroup.userData.n !== s.orbit) this.buildOrbit(s.orbit);
      const og = this.orbitGroup;
      og.visible = true;
      og.position.set(this.pos.x, this.pos.y + 1.0, this.pos.z);
      og.rotation.y += dt * 3.4;
      for (const h of og.children) if (h.userData.spin) h.userData.spin.rotation.x += dt * 9; // each dagger rolls as it flies
      this.orbitT -= dt;
      if (this.orbitT <= 0) {
        this.orbitT = 0.12;
        // Fixed 2026-11-13 (Nutty: the blades did no damage): the old test compared each enemy's bearing with the ring's ever-growing
        // spin angle and broke a few seconds after the blades appeared. Now anything standing in the ring's path is cut each time a
        // blade comes round: the more blades, the more often.
        const R = 2.6, n = s.orbit, dmg = 16 * s.dmg, every = Math.max(0.2, (Math.PI / n) / 3.4);
        for (const t of g.targets()) {
          if (t.kind === 'demon') continue;
          const dist = Math.hypot(t.x - this.pos.x, t.z - this.pos.z);
          if (dist > R + t.r + 0.9 || dist < R - t.r - 1.4) continue;
          if (Math.abs((t.y + t.h * 0.5) - (this.pos.y + 1.0)) > t.h * 0.5 + 1.2) continue; // well above or below the ring
          const last = this.orbitHit.get(t.id) || 0;
          if (g.now - last < every) continue;
          this.orbitHit.set(t.id, g.now);
          const k = t.mini || t.kind === 'boss' ? 0 : 5 / Math.max(dist, 0.1);
          g.damage(t, dmg, { kx: (t.x - this.pos.x) * k, kz: (t.z - this.pos.z) * k, at: [t.x, t.y + t.h * 0.6, t.z] });
        }
        if (this.orbitHit.size > 80) this.orbitHit.clear();
      }
    } else if (this.orbitGroup) this.orbitGroup.visible = false;
    if (s.aura > 0) {
      // Scorching Aura: a ring of real fire around you. Everything inside it burns; each stack widens the ring,
      // makes the flames taller and hotter, and burns harder.
      const r = auraRadius(s.aura);
      if (!this.fireRing) { this.fireRing = makeFireRing(); g.scene.add(this.fireRing); }
      this.fireRing.visible = this.alive;
      this.fireRing.position.set(this.pos.x, this.pos.y + 0.02, this.pos.z);
      this.fireRing.userData.set(r, s.aura, g.now);
      this.auraT -= dt;
      if (this.auraT <= 0 && this.alive) {
        this.auraT = 0.5;
        g.areaDamage([this.pos.x, this.pos.y + 1, this.pos.z], r + 0.3 + 0.2 * s.aura, (6 + 4 * s.aura) * s.dmg, { silentNum: true, burn: 1 + 0.3 * s.aura });
        const e = g.fx.spark;
        for (let i = 0; i < 3 + s.aura; i++) { const a = Math.random() * 6.283; e.emit({ p: [this.pos.x + Math.sin(a) * r, this.pos.y + 0.5, this.pos.z + Math.cos(a) * r], v: [(Math.random() - 0.5), 2 + Math.random() * 3, (Math.random() - 0.5)], life: 1.1, s0: 0.12, s1: 0.03, c0: [1, 0.65, 0.2, 1], c1: [1, 0.2, 0, 0], turb: 2 }); }
      }
    } else if (this.fireRing) { g.scene.remove(this.fireRing); this.fireRing = null; }
  }

  buildOrbit(n) {
    const g = this.game;
    if (this.orbitGroup) { g.scene.remove(this.orbitGroup); }
    const grp = makeOrbitBlades(n, this.cls.color || 0xaaccff);
    g.scene.add(grp);
    this.orbitGroup = grp;
  }

  // ---------- abilities ----------
  cast(key) {
    const g = this.game;
    // The Golem's button while he is out: switch him between following you and roaming on his own (Nutty 2026-11-13).
    if (this.alive && this.cls[key] && this.cls[key].id === 'golem' && this.golem && this.golem.fx && !this.golem.fx.done && this.golem.until > g.now) {
      const G = this.golem; G.roam = !G.roam; G.setRoam(G.roam);
      g.emitFx(['gm', G.roam ? 1 : 0]); g.audio.play('earth', 0.5);
      if (g.player === this) g.ui.toast(G.roam ? 'Golem: roaming free' : 'Golem: following you', 'good', 'golem');
      return;
    }
    if (this.cds[key] > 0 || !this.alive) return;
    const ab = this.cls[key];
    if (!ab) return; // Horde Mode: an empty slot until a cooldown is bought
    const ok = this['ab_' + ab.id] && this['ab_' + ab.id]();
    if (ok === false) return;
    const x = this.stats.ab[ab.id];
    this.cds[key] = (this.game.duel ? DUEL.cd : ab.cd) * this.stats.cdr * this.stats.mast[key].cd * (x ? x.cd : 1); // every power is 5 s in the arena
    this.castPerks(key, x);
    this.castT = 0.35;
    g.ui.flashAbility(key);
    if (g.dailyOn && g.dailyOn()) Dailies.add('casts');
  }

  // Elemental chest power-ups (data.js AB_PUS) and the wild ones: what a cast sets off besides the cooldown itself.
  castPerks(key, x) {
    const g = this.game, s = this.stats, me = g.player === this;
    const nova = (x ? x.nova : 0) + s.castNova, heal = (x ? x.heal : 0) + s.castHeal, haste = (x ? x.haste : 0) + s.castHaste;
    if (nova) this.abNova(nova);
    if (heal) this.heal(s.maxHp * heal);
    if (haste) this.hasteUntil = Math.max(this.hasteUntil || 0, g.now + haste);
    if (x && x.ward) this.wardUntil = Math.max(this.wardUntil || 0, g.now + x.ward);
    if (x && x.echo && Math.random() < x.echo) { this.cds[key] = Math.min(this.cds[key], 0.5); if (me) { g.ui.toast(this.cls[key].name + ' is ready again', 'good'); g.audio.play('crate', 0.4); } }
    if (s.wild && Math.random() < s.wild) { for (const k of ['q', 'r', 'e']) if (k !== key) this.cds[k] = 0; if (me) { g.ui.toast('Wild Magic: everything is ready', 'good'); g.audio.play('crate', 0.5); } }
  }

  // Your element bursts out around you: fire burns, the ground shock and lightning stun, frost freezes, wind throws back, rot poisons.
  abNova(n) {
    const g = this.game, id = this.cls.id, R = 6.5 + n * 1.5, dmg = 90 * n * this.stats.dmg, col = this.cls.accent || this.cls.color;
    const o = id === 'pyre' ? { burn: 4 } : id === 'rime' ? { freeze: 1.6 } : id === 'gale' ? {} : id === 'necro' ? { burn: 5 } : { freeze: 0.9 };
    const kb = id === 'gale' ? 30 : id === 'bastion' ? 12 : 6;
    for (const t of g.targets()) {
      const dx = t.x - this.pos.x, dz = t.z - this.pos.z, d = Math.hypot(dx, dz) || 1;
      if (t.kind === 'demon' || d > R + t.r || t.y > this.pos.y + 5 || t.y + t.h < this.pos.y - 3) continue;
      g.damage(t, dmg, { ...o, kx: dx / d * kb, kz: dz / d * kb, at: [t.x, t.y + t.h * 0.6, t.z] });
    }
    g.fx.shockwave([this.pos.x, this.pos.y + 0.1, this.pos.z], R, col, 0.45);
    g.audio.play('gust', 0.5);
    g.emitFx(['nv', Math.round(R * 10), col]);
  }

  // The dash hurts whatever it passes through, with the character's element on top.
  dashStrike() {
    const g = this.game, el = this.dash.el;
    const o = { kx: this.dash.vx * 0.5, kz: this.dash.vz * 0.5 };
    if (el === 'Fire') o.burn = 2; else if (el === 'Frost') o.slow = 1.5; else if (el === 'Death') o.slow = 1; else if (el === 'Earth') o.kx *= 0.4, o.kz *= 0.4;
    for (const t of g.targets()) {
      if (t.kind === 'demon' || this.dashHit.has(t.id)) continue;
      if (Math.hypot(t.x - this.pos.x, t.z - this.pos.z) < t.r + 1.3 && Math.abs(t.y - this.pos.y) < t.h + 1.5) {
        this.dashHit.add(t.id);
        g.damage(t, this.dashDmg, { ...o, at: [t.x, t.y + t.h * 0.6, t.z] });
      }
    }
  }

  // Every character's dash: a short invulnerable burst of speed that shows their element.
  doDash() {
    const g = this.game;
    if (this.cds.d > 0 || !this.alive || this.dash) return;
    const dir = this.moveDir || [Math.sin(this.yaw), Math.cos(this.yaw)];
    const { t } = DASH, dist = DASH.dist * this.perks.dashDist;
    const a = [this.pos.x, this.pos.y, this.pos.z];
    const b = [a[0] + dir[0] * dist, a[1], a[2] + dir[1] * dist];
    // Horde (Nutty 2026-11-14): the dash is a plain dodge, no element and no damage, until an element's dash is bought from the Sage.
    // Everywhere else it is the dash of the element you play.
    const el = g.horde ? this.dashEl || null : this.cls.element === 'None' ? null : this.cls.element;
    this.dash = { t, vx: dir[0] * dist / t, vz: dir[1] * dist / t, el };
    this.invulnUntil = Math.max(this.invulnUntil || 0, g.now + t + 0.08);
    this.cds.d = DASH.cd * this.stats.cdr * this.stats.mast.d.cd;
    this.dashHit = new Set();
    g.audio.play('wind', 0.5);
    g.ui.flashAbility('d');
    if (!el) { this.dashDmg = 0; this.dashWind = 0.45; return; } // plain: a breath of wind across the screen says you dodged
    this.dashDmg = DASH.dmg * this.stats.dmg * this.stats.mast.d.dmg;
    // The trail left behind keeps biting for a couple of seconds: fire burns, frost slows, storm shocks, earth crushes, wind cuts, death chokes.
    const tdmg = 7 * this.stats.dmg * this.stats.mast.d.dmg;
    const to = el === 'Fire' ? { burn: 2 } : el === 'Frost' ? { slow: 1.5 } : el === 'Storm' ? { freeze: 0.3 } : el === 'Wind' ? { slow: 0.6 } : el === 'Death' ? { slow: 1 } : {};
    g.el.dash(el, a, b, (p, q, k) => g.lineDamage(p, q, 1.15, tdmg * (el === 'Earth' ? 1.5 : 1) * (0.5 + 0.5 * k), { ...to, silentNum: true }));
    g.emitFx(['dh', CLASSES.findIndex((c) => c.element === el), ...a.map(q10), ...b.map(q10)]);
  }

  // ---------- jetpack ----------
  hasGear(k) { return this.gears.has(k); }
  jetEquipped() { return this.hasGear('jet'); } // like the Web Swing: picking it on the wall is all it takes

  jetStep(dt, input) {
    const g = this.game, J = this.jet, k = input.keys;
    const eq = this.jetEquipped();
    if (!eq || !this.alive || this.board || this.climb) J.on = false;
    input.jetOn = J.on; // lets the controller keep L3 for descending instead of toggling sprint
    // Double-tap Jump: the second tap lights the jets.
    if (eq && this.alive && !this.board && !this.climb && input.pressed.has('Space')) {
      if (!J.on && g.now - J.tapT < JET.tap && J.fuel > 8) {
        J.on = true; J.idle = 0;
        if (this.onGround) { this.pos.y += 0.05; this.onGround = false; }
        g.audio.play('ui', 0.5);
      }
      J.tapT = g.now;
    }
    let level = 0;
    if (J.on) {
      // Descend: Shift on keyboard, L3 on a controller (also Ctrl / Z). Tap it twice to drop straight to the ground.
      const hold = k.has('Space'), dive = DIVE_KEYS.some((c) => k.has(c));
      if (DIVE_KEYS.some((c) => input.pressed.has(c))) {
        if (g.now - J.diveT < JET.tap + 0.1) {
          J.on = false; J.diveT = -9; J.idle = 0;
          this.vel.y = -62; this.vel.x *= 0.4; this.vel.z *= 0.4;
          g.audio.play('ui', 0.5);
        } else J.diveT = g.now;
      }
      if (!J.on) { /* slammed to the ground this frame */ } else if (hold && J.fuel > 0) {
        this.vel.y = Math.min(JET.climb, this.vel.y + JET.thrust * dt);
        J.fuel -= JET.burn * dt; level = 1;
      } else if (dive) {
        this.vel.y += (-10 - this.vel.y) * Math.min(1, 5 * dt);
        J.fuel -= 3 * dt; level = 0.25;
      } else {
        // Hands off: the jets idle and hold a slow, steady sink.
        this.vel.y += (-1.6 - this.vel.y) * Math.min(1, 4 * dt);
        J.fuel -= JET.hoverBurn * dt; level = 0.4;
      }
      const ceil = g.world.heightAt(this.pos.x, this.pos.z) + JET.ceiling;
      if (this.pos.y > ceil) { this.pos.y = ceil; this.vel.y = Math.min(0, this.vel.y); }
      if (J.fuel <= 0) { J.fuel = 0; J.on = false; g.ui.toast('Jetpack out of fuel', 'bad'); }
      else if (this.onGround && this.vel.y <= 0 && !hold) J.on = false;
      J.idle = 0;
    } else {
      J.idle += dt;
      { const U = this.stats.gu ? this.stats.gu.jet : 1, F = JET.fuel * U; /* gear upgrades: a bigger tank that refills faster */ if (J.idle > JET.regenDelay && J.fuel < F) J.fuel = Math.min(F, J.fuel + JET.regen * Math.pow(U, 0.85) * (this.onGround ? 1 : 0.3) * dt); }
    }
    J.level += (level - J.level) * Math.min(1, dt * 10);
    this.pack.visible = eq && this.alive;
    jetFx(this.pack, J.level, g.fx, dt, this.time);
    g.audio.jet(this.pack.visible ? J.level : 0);
  }

  // ---------- wings (tier-3 gear) ----------
  // X flaps: every press lifts you a little (stamina permitting), so you climb bit by bit. In the air, hold Sprint to spread the
  // wings and soar: you glide fast along your view, nose down to dive, nose up to climb, until the stamina runs dry.
  wingStep(dt, input, sprint) {
    const g = this.game, W = this.wing, k = input.keys;
    const eq = this.hasGear('wings');
    if (!eq || !this.alive || this.board || this.climb || this.swing || this.jet.on || this.dash) W.soar = false;
    if (this.onGround) W.soar = false;
    if (W.cd > 0) W.cd -= dt;
    let flapped = false;
    if (eq && this.alive && !this.board && !this.climb && !this.swing && !this.jet.on) {
      if (input.pressed.has('KeyX') && W.cd <= 0 && W.stam >= WING.flapCost) {
        W.cd = WING.flapCd; W.stam -= WING.flapCost; flapped = true; W.flapT = g.now; W.soar = false;
        this.vel.y = Math.min(WING.climbCap, Math.max(this.vel.y, 0) + WING.flapLift);
        if (this.onGround) { this.pos.y += 0.05; this.onGround = false; }
        g.audio.play('jump', 0.6);
        g.fx.glow.emit({ p: [this.pos.x, this.pos.y + 1.2, this.pos.z], life: 0.25, s0: 1.2, s1: 2.2, c0: [1, 1, 1, 0.35], c1: [1, 1, 1, 0] });
      }
      if (!this.onGround && sprint && !flapped && W.stam > WING.soarMin && (W.soar || this.vel.y < 6)) W.soar = true;
      else if (W.soar && (!sprint || W.stam <= 0)) W.soar = false;
    }
    if (W.soar) {
      const dirx = Math.sin(this.yaw), dirz = Math.cos(this.yaw), tgt = WING.soarSpeed * Math.max(0.35, Math.cos(this.pitch));
      const a = Math.min(1, 3 * dt);
      this.vel.x += (dirx * tgt - this.vel.x) * a; this.vel.z += (dirz * tgt - this.vel.z) * a;
      const vy = Math.max(-24, Math.min(7, WING.sink - this.pitch * 20)); // pitch > 0 looks down
      this.vel.y += (vy - this.vel.y) * Math.min(1, 4 * dt);
      W.stam -= WING.soarCost * dt;
      const ceil = g.world.heightAt(this.pos.x, this.pos.z) + WING.ceiling;
      if (this.pos.y > ceil) { this.pos.y = ceil; this.vel.y = Math.min(0, this.vel.y); }
      if (W.stam <= 0) { W.stam = 0; W.soar = false; g.ui.toast('Wings out of stamina', 'bad'); }
    } else {
      { const U = this.stats.gu ? this.stats.gu.wing : 1; W.stam = Math.min(WING.stam * U, W.stam + (this.onGround ? WING.regenGround : WING.regenAir) * Math.pow(U, 0.85) * dt); } /* gear upgrades: more stamina, quicker back */
    }
    // Look: folded on the back, a quick beat after a flap, spread level while soaring.
    const beating = g.now - W.flapT < 0.45;
    W.spread += ((W.soar ? 1 : beating ? 0.8 : 0) - W.spread) * Math.min(1, dt * 9);
    W.beat = beating ? Math.sin((g.now - W.flapT) * 22) : 0;
    this.wings.visible = eq && this.alive;
    setWings(this.wings, W.spread, W.beat);
  }

  // ---------- turret pack (tier-3 gear) ----------
  // Standing still, double-tap Jump: a sentry turret unfolds a step ahead of you and fights for 20 seconds.
  turretStep(dt, input) {
    const g = this.game;
    if (this.staffCd > 0) this.staffCd -= dt;
    if (this.turret && !this.turret.update(dt)) { this.turret.dispose(); this.turret = null; }
  }

  // Turret Pack: shoot to drop one huge sentry where you aim (see shoot / deployTurret).
  deployTurret(wp) {
    const g = this.game, p = g.aim.point;
    const f = [Math.sin(this.yaw), Math.cos(this.yaw)];
    let x = p.x, z = p.z;
    const d = Math.hypot(x - this.pos.x, z - this.pos.z);
    if (d > 14 || d < 2.5) { const k = Math.min(Math.max(d, 4), 14); x = this.pos.x + f[0] * k; z = this.pos.z + f[1] * k; }
    [x, z] = g.world.collide(x, z, 1.2);
    if (this.turret) { this.turret.dispose(); this.turret = null; }
    this.turret = new Turret(true, x, g.world.heightAt(x, z), z, this.yaw, g);
    this.ammo[this.cur] = 0;
    this.fireCd = 0.5;
    this.recoilT = 1;
    g.audio.play('ui', 0.8);
    g.shake(0.3);
    g.ui.toast('Turret deployed', 'good');
    this.reload();
  }

  // ---------- web swing (tier-3 gear) ----------
  // Press Jump again in the air and a web line shoots up to a point in the sky ahead; while you hold it you hang from
  // the line and swing through the bottom of the arc, the line reeling in so the swing carries you up and over the
  // ground. Let go to fly on with everything you built up, then press Jump for the next line. A quick double-tap
  // still lights a jetpack (the jets take the press first).
  swingStep(dt, input, fwdIn) {
    const g = this.game, k = input.keys;
    this.swingCd = Math.max(0, this.swingCd - dt);
    if (this.swing) {
      if (!k.has('Space') || !this.alive || this.onGround || this.climb || this.board || this.dash || this.jet.on) this.endSwing(!this.onGround && this.alive);
      else this.swing.pump = fwdIn > 0.3;
      return;
    }
    if (!this.hasGear('swing') || !this.alive || this.onGround || this.climb || this.board || this.jet.on || this.dash || this.swingCd > 0) return;
    if (!input.pressed.has('Space') || this.time - this.jumpT < 0.1) return; // a new press, not the one that made the jump
    const w = g.world, f = this.forward(), look = g.aim.dir;
    if (this.pos.y < w.heightAt(this.pos.x, this.pos.z) + 0.5) return; // not off the ground yet
    const a = new THREE.Vector3(this.pos.x + f[0] * 11 + look.x * 3, this.pos.y + 19, this.pos.z + f[2] * 11 + look.z * 3);
    a.y = Math.max(a.y, w.heightAt(a.x, a.z) + 14);
    const L = a.distanceTo(this.pos);
    this.swing = { a, L, Lmin: Math.max(6, Math.min(L, a.y - w.heightAt(a.x, a.z) - 2.6)), t: 0, pump: false };
    // A standing start still swings: the line yanks you forward.
    const hs = Math.hypot(this.vel.x, this.vel.z);
    if (hs < 9) { this.vel.x += f[0] * (9 - hs); this.vel.z += f[2] * (9 - hs); }
    g.audio.play('web_shoot');
    g.fx.silkPuff([a.x, a.y, a.z], 0.8);
  }

  endSwing(boost) {
    const S = this.swing;
    if (!S) return;
    this.swing = null; this.swingCd = 0.2;
    if (boost) { this.vel.y += 3; const sp = this.vel.length(); if (sp > 1) this.vel.multiplyScalar(Math.min(1.08, 1 + 2 / sp)); this.flyT = 1.8; }
    this.game.audio.play('web_release');
    this.game.fx.silkPuff([S.a.x, S.a.y, S.a.z], 0.6);
  }

  // Steering on the line (instead of the usual air control): forward input pumps the swing, sideways leans it.
  swingSteer(dt, mx, mz, ml) {
    if (ml > 0) { this.vel.x += mx * 7 * dt; this.vel.z += mz * 7 * dt; }
  }

  // After the frame's movement: keep the body on the line (reeling it in a little each frame) and cap the speed.
  swingConstrain(dt) {
    const S = this.swing;
    S.t += dt;
    const U = this.stats.gu ? this.stats.gu.swing : 1; /* gear upgrades: a quicker swing and a faster reel */
    S.L = Math.max(S.Lmin, S.L - 7 * U * U * dt);
    const d = tmp.copy(this.pos).sub(S.a), dist = d.length();
    if (dist > S.L) {
      d.multiplyScalar(S.L / dist);
      this.pos.copy(S.a).add(d);
      const n = d.normalize(), vr = this.vel.dot(n);
      if (vr > 0) this.vel.addScaledVector(n, -vr); // nothing moves away from the anchor along the line
    }
    const sp = this.vel.length();
    if (sp > 32 * U) this.vel.multiplyScalar(32 * U / sp);
  }

  // ---------- tree climbing ----------
  nearTree() {
    let best = null, bd = 1e9;
    for (const t of this.game.world.trees) {
      const d = Math.hypot(t.x - this.pos.x, t.z - this.pos.z) - t.r;
      if (d < 1.5 && d < bd && this.pos.y > t.gy - 1 && this.pos.y < t.top + 0.8) { bd = d; best = t; }
    }
    return best;
  }

  startClimb(t) {
    if (this.climb || this.board) return;
    const ang = Math.atan2(this.pos.x - t.x, this.pos.z - t.z);
    this.climb = { t, ang, h: Math.max(this.pos.y, t.gy) };
    this.vel.set(0, 0, 0);
    this.dash = null;
    this.game.audio.play('ui');
  }

  endClimb(leap) {
    const c = this.climb;
    if (!c) return;
    this.climb = null;
    if (leap) {
      this.vel.set(Math.sin(c.ang) * 5, CONFIG.jump * 0.9, Math.cos(c.ang) * 5);
      this.onGround = false;
      this.game.audio.play('jump');
    }
  }

  climbStep(dt, f, s, input) {
    const c = this.climb, t = c.t, g = this.game;
    const orbit = t.r + 0.55;
    const up = f * 3.2;
    c.h = Math.max(t.gy, Math.min(t.top + 0.2, c.h + up * dt));
    c.ang += s * 1.9 / orbit * dt;
    this.pos.set(t.x + Math.sin(c.ang) * orbit, c.h, t.z + Math.cos(c.ang) * orbit);
    this.vel.set(0, 0, 0);
    this.climbV = up;
    this.speedNow = Math.abs(up) + Math.abs(s) * 1.9;
    if (input.pressed.has('Space')) return this.endClimb(true);
    if (input.pressed.has('KeyE')) return this.endClimb(false);
    if (c.h <= t.gy + 0.05 && f < 0) return this.endClimb(false);
    if (c.h >= t.top) {
      // Over the top: step out onto the fork.
      this.pos.set(t.x + Math.sin(c.ang) * (t.r + 1.0), t.top, t.z + Math.cos(c.ang) * (t.r + 1.0));
      this.onGround = true;
      this.climb = null;
      g.ui.toast('Up in the tree. Walk off the edge or ' + g.ui.ctl('jump') + ' to jump.', '');
    }
  }

  // ---------- skateboard ----------
  mountBoard() {
    if (this.board || !this.alive) return;
    const sp = Math.hypot(this.vel.x, this.vel.z);
    let ci = 0, best = 1e9;
    for (const sp2 of this.game.world.boards || []) { const d = Math.hypot(sp2.x - this.pos.x, sp2.z - this.pos.z); if (d < best) { best = d; ci = sp2.ci | 0; } }
    this.board = newBoard(this.moveDir ? Math.atan2(this.moveDir[0], this.moveDir[1]) : this.yaw, Math.min(sp, 5), ci);
    this.boardObj.userData.setColor(ci);
    this.rider.reset();
    this.game.audio.play('ui');
    this.game.ui.toast('On the board. Hold forward to kick-push, let go to coast, hold back to drag a foot, ' + this.game.ui.ctl('jump') + ' to ollie (sideways + ' + this.game.ui.ctl('jump') + ' = kickflip).', '');
  }

  dismountBoard() {
    if (!this.board) return;
    // Keep a little momentum when you hop off.
    this.vel.x = Math.sin(this.board.h) * Math.min(this.board.s, 8);
    this.vel.z = Math.cos(this.board.h) * Math.min(this.board.s, 8);
    this.board = null; this.windK = 0;
    this.rider.reset();
    this.model.rotation.set(0, this.yaw, 0);
  }

  rideBoard(dt, mx, mz, ml, boost = false) {
    const b = this.board, w = this.game.world;
    const maxS = CONFIG.sprint * SKATE.maxMul * this.stats.speed * (this.hasteUntil > this.game.now ? 1.3 : 1);
    const dx = Math.sin(b.h), dz = Math.cos(b.h);
    const rise = (w.heightAt(this.pos.x + dx * 0.9, this.pos.z + dz * 0.9) - w.heightAt(this.pos.x - dx * 0.9, this.pos.z - dz * 0.9)) / 1.8;
    const slope = rise > 0 ? rise * 0.25 : rise; // uphill drags less than downhill pulls, so small hills don't stop you
    const ev = rideStep(b, dt, mx, mz, ml, maxS, slope, this.onGround, boost || this.sprinting);
    if (ev & 1) this.game.audio.footstep(STEP_KIND[this.ch.id] || 'boot', 0.5); // the push foot hits the road
    this.vel.x = Math.sin(b.h) * b.s; this.vel.z = Math.cos(b.h) * b.s;
    // Sprinting on the board: wind whips past, streaks trail behind and a speed haze fills the screen edges.
    const fast = (boost || this.sprinting) && b.s > 5 && this.onGround, fx = this.game.fx;
    this.windK = THREE.MathUtils.clamp((this.windK || 0) + (fast ? dt * 3 : -dt * 2.5), 0, 1);
    if (fast && fx && !this.game.headless) {
      const k = Math.min(1, b.s / maxS), n = 1 + (Math.random() < k ? 1 : 0);
      for (let i = 0; i < n; i++) {
        const side = (Math.random() < 0.5 ? -1 : 1) * (0.5 + Math.random() * 0.8), back = -0.3 - Math.random() * 0.9, up = 0.1 + Math.random() * 1.7;
        fx.glow.emit({ p: [this.pos.x + dx * back + dz * side, this.pos.y + up, this.pos.z + dz * back - dx * side], v: [-dx * b.s * 0.85, 0, -dz * b.s * 0.85], life: 0.22 + Math.random() * 0.12, s0: 0.14, s1: 0.04, c0: [0.85, 0.95, 1, 0.55], c1: [0.8, 0.9, 1, 0] });
      }
      if (Math.random() < 0.5) fx.smoke.emit({ p: [this.pos.x - dx * 0.6, this.pos.y + 0.1, this.pos.z - dz * 0.6], v: [-dx * 2 + (Math.random() - 0.5), 0.4, -dz * 2 + (Math.random() - 0.5)], life: 0.5, s0: 0.25, s1: 0.8, c0: [0.8, 0.85, 0.9, 0.18], c1: [0.8, 0.85, 0.9, 0] });
    }
  }

  forward() { return [Math.sin(this.yaw), 0, Math.cos(this.yaw)]; }
  chest() { return [this.pos.x, this.pos.y + 1.4, this.pos.z]; }

  // "One More" (stats.extra): the directions of a cast and its extra copies, spread in a fan 0.16 rad apart.
  fan(d, step = 0.16) {
    const n = 1 + (this.stats.extra || 0), out = [];
    for (let i = 0; i < n; i++) {
      const a = (i - (n - 1) / 2) * step, c = Math.cos(a), sn = Math.sin(a);
      out.push([d[0] * c + d[2] * sn, d[1], -d[0] * sn + d[2] * c]);
    }
    return out;
  }

  ab_fireball() {
    const g = this.game;
    const o = this.muzzleWorld();
    o.y += 0.2;
    const d = tmp.copy(g.aim.point).sub(o).normalize();
    const oa = [o.x, o.y, o.z], da = [d.x, d.y, d.z];
    const dmg = this.stats.dmg * this.mm('fireball');
    for (const dd of this.fan(da)) { // "One More" throws extra fireballs in a fan
      // A blazing orb: it flies through everything (up to 130 m), searing and igniting each enemy it passes once, and bursts where it lands.
      const hit = new Set();
      g.el.fireball(oa, dd, {
        pierce: true, speed: 46, range: 130,
        onPass: (pos) => {
          for (const t of g.targets()) {
            if (t.kind === 'demon' || hit.has(t.id)) continue;
            if (Math.hypot(t.x - pos[0], t.z - pos[2]) > t.r + 1.8 || pos[1] < t.y - 1.2 || pos[1] > t.y + t.h + 1.2) continue;
            hit.add(t.id);
            g.damage(t, 55 * dmg, { at: pos, burn: 5, kx: dd[0] * 3, kz: dd[2] * 3 });
          }
        },
        onExplode: (p) => g.areaDamage(p, 6.5, 50 * dmg, { burn: 4, falloff: 0.5, kb: 8 }),
      });
      g.emitFx(['fq', ...oa.map(q10), ...dd.map((v) => Math.round(v * 100))]);
    }
    g.audio.play('fire_cast');
  }

  ab_inferno() {
    const g = this.game;
    const dmg = this.stats.dmg * this.mm('inferno');
    // 8 m wide (15% more than before), burns 5 s, and blasts keep going off inside the ring.
    g.el.inferno(() => [this.pos.x, this.pos.y, this.pos.z], 5, 8, (p, r) => g.areaDamage(p, r + 0.5, 7 * dmg, { burn: 3.5, silentNum: true }),
      (bp) => g.areaDamage(bp, 3.2, 16 * dmg, { burn: 2, kb: 3, silentNum: true }));
    g.audio.play('inferno');
    g.emitFx(['fr']);
  }

  // Boulder Toss: a rock rips out of the ground and flies at the crosshair in a heavy arc, smashing on whatever it meets.
  ab_boulder() {
    const g = this.game;
    const f = this.forward();
    const o = { x: this.pos.x + f[0] * 0.6, y: this.pos.y + 1.6, z: this.pos.z + f[2] * 0.6 };
    const d = tmp.copy(g.aim.point).sub(o).normalize();
    const oa = [o.x, o.y, o.z], da = [d.x, d.y, d.z];
    for (const dd of this.fan(da)) { // "One More" hurls extra boulders in a fan
      g.el.boulder(oa, dd, {
        hitTest: (pos) => g.targets().some((t) => t.kind !== 'demon' && Math.hypot(t.x - pos.x, t.z - pos.z) < t.r + 0.7 && pos.y > t.y - 0.3 && pos.y < t.y + t.h + 0.4),
        onImpact: (p) => { g.areaDamage(p, 4.5, 85 * this.stats.dmg * this.mm('boulder'), { kb: 11, freeze: 0.9, falloff: 0.35 }); g.shake(0.3); g.audio.play('quake', 0.6); },
      });
      g.emitFx(['eb', ...oa.map(q10), ...dd.map((v) => Math.round(v * 100))]);
    }
    g.audio.play('earth');
  }

  // Rock Armor: stone slabs clamp on and soak 200 damage for 8 s; every hit they take shocks the ground around you.
  ab_rockarmor() {
    const g = this.game;
    const dur = (g.duel ? DUEL.cd : this.cls.r.cd) * this.stats.cdr * this.stats.mast.r.cd; // up until the power is ready again
    this.shield = { until: g.now + dur, hp: 200, rock: true, dur };
    if (this.armorFx) this.armorFx.end();
    this.armorFx = g.el.rockArmor(() => [this.pos.x, this.pos.y, this.pos.z, this.yaw], dur);
    g.audio.play('earth');
    g.emitFx(['eq']);
  }

  // Pillar Burst: stamp, and a column of rock erupts under every enemy within 12 m (or a fan of them ahead if none are near).
  ab_pillars() {
    const g = this.game;
    const c = [this.pos.x, this.pos.y, this.pos.z];
    let near = g.targets().filter((t) => t.kind !== 'demon' && Math.hypot(t.x - c[0], t.z - c[2]) < 14.5 + t.r);
    near.sort((u, v) => Math.hypot(u.x - c[0], u.z - c[2]) - Math.hypot(v.x - c[0], v.z - c[2]));
    near = near.slice(0, 10);
    /* Nutty 2026-11-19: no more wall. The rock breaks out of the ground around you and runs OUTWARD in a line of spikes to every enemy
       nearby, ending under its feet. With nobody near it bursts out all round you like the spokes of a wheel. */
    const pts = [];
    const add = (x, z, y) => { if (pts.length < 60 && !pts.some((o) => Math.hypot(o[0] - x, o[2] - z) < 1.5)) pts.push([x, y ?? c[1], z]); };
    if (near.length) {
      for (const t of near) add(t.x, t.z, t.y); /* the full clusters come up under the enemies themselves */
      for (const t of near) { const dx = t.x - c[0], dz = t.z - c[2], dl = Math.hypot(dx, dz) || 1; for (let d = 2.4; d < dl - 1.4; d += 2.1) add(c[0] + (dx / dl) * d, c[2] + (dz / dl) * d); }
    } else {
      const y0 = this.yaw;
      for (let k = 0; k < 8; k++) { const an = y0 + (k / 8) * Math.PI * 2; for (let d = 2.4; d <= 9; d += 2.2) add(c[0] + Math.sin(an) * d, c[2] + Math.cos(an) * d); }
    }
    g.el.pillars(pts, c);
    const dmg = 154 * this.stats.dmg * this.mm('pillars'), hit = new Set(); // 140 + 10% (Nutty 2026-11-11)
    for (const t of g.targets()) {
      if (t.kind === 'demon' || hit.has(t.id)) continue;
      const pt = pts.find((p) => Math.hypot(t.x - p[0], t.z - p[2]) < t.r + 1.6);
      if (!pt) continue;
      hit.add(t.id);
      const dx = t.x - c[0], dz = t.z - c[2], dd = Math.hypot(dx, dz) || 1;
      g.damage(t, dmg, { freeze: 1.6, kx: dx / dd * 7, kz: dz / dd * 7, at: [t.x, t.y + t.h * 0.6, t.z] });
    }
    g.shake(0.45);
    g.audio.play('quake');
    g.emitFx(['ep', ...pts.flat().map(q10)]);
  }

  // Chain Lightning: one tight bolt along the crosshair, 260 m long, that goes straight through everything on its line
  // (enemies, rocks, trees; nothing stops it) and strikes every enemy it touches, with a short arc between each.
  ab_chain() {
    // Nutty (2026-11-05): the braid stays up for 4 s and everything inside it, along its whole length and width, gets
    // the full bolt when it fires and again every half second while it is still on screen.
    const g = this.game;
    const RANGE = 260, LIFE = 4, EVERY = 0.5;
    const o = this.muzzleWorld(), ao = g.aim.origin, ad = g.aim.dir;
    const O = o.clone(), E = new THREE.Vector3(ao.x + ad.x * RANGE, ao.y + ad.y * RANGE, ao.z + ad.z * RANGE);
    const D = E.clone().sub(O), L = D.length(); D.divideScalar(L);
    const dmg = 75 * this.stats.dmg * this.mm('chain');
    const P = new THREE.Vector3();
    // The braid's strands swing out up to ~4.5 m from its axis in the middle (elements.js chain), so the hit lane follows them.
    const lane = (f) => 1.4 + 4.0 * Math.sin(Math.PI * Math.sqrt(Math.max(0, Math.min(1, f))));
    const inside = () => {
      const out = [];
      for (const t of g.targets()) {
        if (t.kind === 'demon') continue;
        let best = Infinity, fBest = 0;
        for (const k of [0.15, 0.5, 0.85]) { // test the body at three heights
          P.set(t.x, t.y + t.h * k, t.z).sub(O);
          const along = P.dot(D);
          if (along < 0 || along > L) continue;
          const off = P.addScaledVector(D, -along).length();
          if (off < best) { best = off; fBest = along / L; }
        }
        if (best < t.r + lane(fBest)) out.push({ t, along: fBest });
      }
      return out.sort((u, v) => u.along - v.along);
    };
    const hits = inside();
    const pts = [[O.x, O.y, O.z]];
    hits.forEach(({ t }, i) => { if (i < 24) pts.push([t.x, t.y + t.h * 0.6, t.z]); g.damage(t, dmg, { slow: 1 }); });
    pts.push([E.x, E.y, E.z]);
    g.el.chain(pts);
    g.audio.play('zap');
    g.emitFx(['sq', ...pts.flat().map(q10)]);
    // The current reflects off every body it passes through: each struck enemy arcs to up to 2 others within 10 m for half damage.
    const struck = new Set(hits.map((h) => h.t.id)), arced = new Set();
    let arcs = 0;
    for (const { t } of hits.slice(0, 16)) {
      const near = g.targets().filter((u) => u.kind !== 'demon' && !struck.has(u.id) && !arced.has(u.id) && Math.hypot(u.x - t.x, u.z - t.z) < 10)
        .sort((u, v) => Math.hypot(u.x - t.x, u.z - t.z) - Math.hypot(v.x - t.x, v.z - t.z)).slice(0, 2);
      for (const u of near) {
        arced.add(u.id);
        g.damage(u, dmg * 0.5, { slow: 1 });
        const arc = [[t.x, t.y + t.h * 0.6, t.z], [u.x, u.y + u.h * 0.6, u.z]];
        g.el.chain(arc);
        if (arcs++ < 20) g.emitFx(['sq', ...arc.flat().map(q10)]);
      }
    }
    // While it is up: anything inside takes the full bolt again every half second, with a small arc where it touches.
    let next = EVERY;
    g.fx.add({
      dur: LIFE,
      update: (dt, t) => {
        if (t < next || t > LIFE - 0.05) return;
        next += EVERY;
        for (const { t: u } of inside()) {
          g.damage(u, dmg, { slow: 1 });
          const c = [u.x, u.y + u.h * 0.6, u.z];
          g.fx.spark.emit({ p: c, v: [0, 4, 0], life: 0.3, s0: 0.3, s1: 0.05, c0: [0.85, 0.92, 1, 1], c1: [0.4, 0.5, 1, 0], g: 8 });
          g.fx.glow.emit({ p: c, life: 0.25, s0: 2.5, s1: 4, c0: [0.6, 0.75, 1, 0.9], c1: [0.3, 0.4, 1, 0] });
        }
      },
    });
  }

  ab_storm() {
    const g = this.game;
    let c = g.aim.point.clone();
    const d = Math.hypot(c.x - this.pos.x, c.z - this.pos.z);
    if (d > 40) c = this.pos.clone().add(c.sub(this.pos).setY(0).normalize().multiplyScalar(40));
    const ca = [c.x, g.world.heightAt(c.x, c.z), c.z];
    const seed = (Math.random() * 1e9) | 0;
    const k = this.stats.dmg * this.mm('storm');
    // Nutty (2026-11-05): the storm lasts 4 s; every bolt stays up as a column and anything touching one takes the full bolt again every 0.5 s.
    g.el.thunderstorm(ca, seed, 4, 13, (p) => { g.areaDamage(p, 2.8, 42 * k, { slow: 1 }); g.audio.play('thunder', 0.6); }, (p) => g.areaDamage(p, 2.8, 42 * k, { slow: 1 }));
    g.audio.play('thunder');
    g.emitFx(['sr', ...ca.map(q10), seed]);
  }

  // Ice Shards: four large diamond crystals form around you, then dart at the nearest enemies (a ring outward if nobody is near).
  // Each one shatters on its mark: the full hit there, a lighter one on anything right beside it. (Nutty 2026-11-12)
  ab_shards() {
    const g = this.game;
    const o = [this.pos.x, this.pos.y + 1.3, this.pos.z];
    const n = 4 + 2 * (this.stats.extra || 0);
    const ts = g.targets().filter((t) => t.kind !== 'demon' && Math.hypot(t.x - o[0], t.z - o[2]) < 24)
      .sort((u, v) => Math.hypot(u.x - o[0], u.z - o[2]) - Math.hypot(v.x - o[0], v.z - o[2]));
    const pts = [], ids = [];
    for (let i = 0; i < n; i++) {
      const t = ts.length ? ts[i % ts.length] : null;
      if (t) { pts.push([t.x + (Math.random() - 0.5) * 0.4, t.y + t.h * (0.45 + Math.random() * 0.25), t.z + (Math.random() - 0.5) * 0.4]); ids.push(t.id); }
      else { const a = (i / n) * 6.283; pts.push([o[0] + Math.sin(a) * 10, o[1], o[2] + Math.cos(a) * 10]); ids.push(null); }
    }
    const dmg = 44 * this.stats.dmg * this.mm('shards'); // 4 x 44 = 176, a little over the old 10 x 16
    Vault.crystals(g, o, pts, (i, p) => {
      const id = ids[i];
      if (id == null) return;
      for (const t of g.targets()) {
        if (t.kind === 'demon') continue;
        if (t.id === id) g.damage(t, dmg, { slow: 2.5, at: [t.x, t.y + t.h * 0.6, t.z] });
        else if (Math.hypot(t.x - p[0], t.z - p[2]) < 2.6 + t.r) g.damage(t, dmg * 0.4, { slow: 2, at: [t.x, t.y + t.h * 0.6, t.z], silentNum: true });
      }
    });
    g.audio.play('ice');
    g.emitFx(['is', ...o.map(q10), ...pts.flat().map(q10)]);
  }

  // Ice Barrier: a wall of ice 3 m ahead, 12 m wide, for 8 s. Whatever touches it is locked in an ice crystal for 10 s.
  ab_barrier() {
    const g = this.game, f = this.forward();
    const cx = this.pos.x + f[0] * 3.6, cz = this.pos.z + f[2] * 3.6, px = -f[2], pz = f[0], hw = 10; // 20 m wide (Nutty 2026-11-13: taller and wider)
    const y = g.world.heightAt(cx, cz);
    const a = [cx - px * hw, y, cz - pz * hw], b = [cx + px * hw, y, cz + pz * hw];
    const locked = new Set(), dmg = 20 * this.stats.dmg * this.mm('barrier');
    g.el.iceBarrier(a, b, 8, () => {
      const vx = b[0] - a[0], vz = b[2] - a[2], L2 = vx * vx + vz * vz || 1;
      for (const t of g.targets()) {
        if (t.kind === 'demon' || locked.has(t.id)) continue;
        const sgm = Math.max(0, Math.min(1, ((t.x - a[0]) * vx + (t.z - a[2]) * vz) / L2));
        const d = Math.hypot(t.x - (a[0] + vx * sgm), t.z - (a[2] + vz * sgm)) - t.r;
        if (d > 1.7 || Math.abs(t.y - y) > 5) continue;
        locked.add(t.id);
        g.damage(t, dmg, { lock: 10, slow: 10, at: [t.x, t.y + t.h * 0.6, t.z] });
        if (t.kind === 'player') continue; // the other duelist seals themselves in takeStatus (3 s cap, thaw grace, blockers) and announces it with fx 'ic'
        if (t.view) g.el.encase(t.view, t.r, t.h, 10);
        g.emitFx(['ic', t.id, q10(t.r), q10(t.h)]);
      }
    });
    g.audio.play('ice_big');
    g.emitFx(['ib', ...a.map(q10), ...b.map(q10)]);
  }

  // Storm Veil: a thick howling curtain of wind fills a cone ahead (14 m long, 3 m wide at your feet to 10 m at the far end) for 3 s.
  // Ten times a second it shoves everything inside back, slashes it with wind and slows it. Pure wind, no movement.
  ab_veil() {
    const g = this.game;
    const dir = this.forward().filter((_, i) => i !== 1);
    const len = 20, dur = 3, dmg = 4.5 * this.stats.dmg * this.mm('veil'); // 45 per second
    let n = 0;
    g.el.stormVeil(() => [this.pos.x, this.pos.y, this.pos.z], () => { dir[0] = Math.sin(this.yaw); dir[1] = Math.cos(this.yaw); return dir; }, len, dur, () => {
      const shown = ++n % 5 === 0; // only every half second gets a number and a hit sound
      for (const tg of g.targets()) {
        if (tg.kind === 'demon') continue;
        const px = tg.x - this.pos.x, pz = tg.z - this.pos.z;
        const along = px * dir[0] + pz * dir[1];
        if (along < -1 || along > len + tg.r || Math.abs(tg.y - this.pos.y) > 5) continue;
        const across = Math.abs(px * -dir[1] + pz * dir[0]);
        if (across < tg.r + 1.6 + 3.4 * Math.max(0, along) / len) {
          g.damage(tg, dmg, { kx: dir[0] * 2.5, kz: dir[1] * 2.5, slow: 0.5, silent: !shown, shown: dmg * 5, at: [tg.x, tg.y + tg.h * 0.6, tg.z] });
        }
      }
    });
    g.shake(0.25);
    g.audio.play('howl');
    g.emitFx(['wv', ...dir.map((v) => Math.round(v * 100))]);
  }

  // ---------- third powers (G / d-pad up) ----------
  ab_firewall() {
    const g = this.game;
    // The wall stands across your line of sight on the ground where you are aiming (at most 18 m out), 14 m wide.
    const t = g.aim.point;
    let dx = t.x - this.pos.x, dz = t.z - this.pos.z;
    const d = Math.hypot(dx, dz) || 1, r = Math.max(4, Math.min(d, 18));
    dx /= d; dz /= d;
    const cx = this.pos.x + dx * r, cz = this.pos.z + dz * r, y = g.fx.heightAt(cx, cz);
    const px = -dz, pz = dx, hw = 11; // the wall is 22 m long
    const a = [cx - px * hw, y, cz - pz * hw], b = [cx + px * hw, y, cz + pz * hw];
    const dmg = 30 * this.stats.dmg * this.mm('firewall'); // every quarter second to anything in the flames, plus a long burn
    g.el.firewall(a, b, 6, (a, b) => g.lineDamage(a, b, 1.7, dmg, { burn: 4, silentNum: true }));
    g.audio.play('inferno');
    g.emitFx(['fw', ...a.map(q10), ...b.map(q10)]);
  }

  // Thunder Shockwave: a ring of lightning bursts out along the ground to 32 m, shocking everything it crosses.
  // "One More" sends extra rings a beat behind the first.
  ab_shockwave() {
    const g = this.game;
    const rings = 1 + (this.stats.extra || 0);
    for (let i = 0; i < rings; i++) {
      const go = () => {
        const o = [this.pos.x, this.pos.y, this.pos.z], hit = new Set(), dmg = 290 * this.stats.dmg * this.mm('shockwave');
        g.el.shockwave(o, 32, 40, (r, prev) => {
          for (const t of g.targets()) {
            if (t.kind === 'demon' || hit.has(t.id)) continue;
            const d = Math.hypot(t.x - o[0], t.z - o[2]);
            if (d + t.r < prev || d - t.r > r + 1) continue;
            if (t.y - o[1] > 7) continue; // out of the ground's reach, far overhead
            hit.add(t.id);
            const k = 1 - Math.min(1, d / 32) * 0.25; // a little weaker at the far edge
            const dx = (t.x - o[0]) / (d || 1), dz = (t.z - o[2]) / (d || 1);
            g.damage(t, dmg * k, { kx: dx * 8, kz: dz * 8, slow: 2.5, at: [t.x, t.y + t.h * 0.6, t.z] });
          }
        });
        g.emitFx(['sw', ...o.map(q10)]);
        g.shake(0.5);
        g.audio.play('thunder');
      };
      if (i === 0) go(); else setTimeout(go, 520 * i);
    }
  }

  // Tsunami: a towering wave rolls forward from you, 26 m wide, for 45 m, drowning everything it passes.
  ab_tsunami() {
    const g = this.game;
    const o = [this.pos.x, this.pos.y, this.pos.z], d = this.forward();
    const hit = new Set(), dmg = 420 * this.stats.dmg * this.mm('tsunami');
    g.el.tsunami(o, d, 24, 13, (c, hw) => {
      for (const t of g.targets()) {
        if (t.kind === 'demon' || hit.has(t.id)) continue;
        const rx = t.x - c[0], rz = t.z - c[2];
        const along = rx * d[0] + rz * d[2], across = Math.abs(rx * -d[2] + rz * d[0]);
        if (Math.abs(along) < 2.6 + t.r && across < hw + t.r && t.y - c[1] < 6) {
          hit.add(t.id);
          g.damage(t, dmg, { kx: d[0] * 12, kz: d[2] * 12, slow: 3, at: [t.x, t.y + t.h * 0.6, t.z] });
        }
      }
    });
    g.shake(0.4);
    g.audio.play('ice_big');
    g.emitFx(['tw', ...o.map(q10), ...d.map((v) => Math.round(v * 100))]);
  }

  // Eye of the Storm: a huge swirl of wind (6 m across the ground, 5 s) closes round you. Nothing can hurt you inside it
  // (takeDamage), enemy shots that reach it are flung back at their shooters (Game.handleEvent 'p'), and enemies at its wall are thrown out.
  ab_eye() {
    const g = this.game;
    const dur = g.duel ? 2.5 : 5; // in the arena every power is ready again after 5 s: no standing guard for ever
    this.eye = { until: g.now + dur, dur, r: 6 };
    if (this.eyeFx) this.eyeFx.end();
    let n = 0;
    this.eyeFx = g.el.eyeStorm(() => [this.pos.x, this.pos.y, this.pos.z], this.eye.r, dur, () => {
      if (++n % 2) return; // every quarter second
      for (const t of g.targets()) {
        if (t.kind === 'demon') continue;
        const dx = t.x - this.pos.x, dz = t.z - this.pos.z, d = Math.hypot(dx, dz) || 1;
        if (d - t.r > this.eye.r + 0.8 || Math.abs(t.y - this.pos.y) > 9) continue;
        g.damage(t, 9 * this.stats.dmg * this.mm('eye'), { kx: dx / d * 16, kz: dz / d * 16, silent: n % 8 !== 0, shown: 36 * this.stats.dmg * this.mm('eye'), at: [t.x, t.y + t.h * 0.6, t.z] });
      }
    });
    g.shake(0.3);
    g.audio.play('howl');
    g.emitFx(['we', Math.round(dur * 10)]);
  }

  ab_cyclone() {
    const g = this.game;
    const o = [this.pos.x, this.pos.y, this.pos.z];
    for (const d of this.fan(this.forward(), 0.5)) { // "One More" sends extra tornadoes out beside the first
      const off = Math.atan2(d[0], d[2]) - this.yaw; // an "One More" copy keeps its angle beside your facing
      g.el.cyclone(o, () => [Math.sin(this.yaw + off), 0, Math.cos(this.yaw + off)], 5, 6, (c) => {
        for (const t of g.targets()) {
          if (t.kind === 'demon') continue;
          const dx = c[0] - t.x, dz = c[2] - t.z, dd = Math.hypot(dx, dz) || 1;
          if (dd < 6.5 + t.r) g.damage(t, 9 * this.stats.dmg * this.mm('cyclone'), { kx: dx / dd * 9, kz: dz / dd * 9, silentNum: true });
        }
      });
      g.emitFx(['wr', ...o.map(q10), ...d.map((v) => Math.round(v * 100))]);
    }
    g.audio.play('cyclone');
  }

  // ================= The Elemental Vault: cooldowns swapped in on the Element page (Customize) =================
  // Homing Fireballs: 3 flaming skulls that find the nearest enemies by themselves and burst on impact.
  ab_seekers() {
    const g = this.game, m = this.muzzleWorld(), o = [m.x, m.y + 0.3, m.z];
    const n = 3 + (this.stats.extra || 0), dmg = this.stats.dmg * this.mm('seekers'), f = this.forward();
    const ts = g.targets().filter((t) => t.kind !== 'demon' && Math.hypot(t.x - o[0], t.z - o[2]) < 70)
      .sort((u, v) => Math.hypot(u.x - o[0], u.z - o[2]) - Math.hypot(v.x - o[0], v.z - o[2]));
    const ends = [];
    for (let i = 0; i < n; i++) {
      const t = ts.length ? ts[i % ts.length] : null, a = (i - (n - 1) / 2) * 0.55;
      const d = [f[0] * Math.cos(a) + f[2] * Math.sin(a), 0.6, -f[0] * Math.sin(a) + f[2] * Math.cos(a)];
      const fx = o[0] + d[0] * 34, fz = o[2] + d[2] * 34, far = [fx, g.world.heightAt(fx, fz) + 0.6, fz];
      const id = t ? t.id : null, to = t ? [t.x, t.y + t.h * 0.55, t.z] : far;
      Vault.seeker(g, o, d, () => { const q = id != null && g.targets().find((x) => x.id === id); return q ? [q.x, q.y + q.h * 0.55, q.z] : null; }, to,
        (p) => g.areaDamage(p, 4.2, 48 * dmg, { burn: 4, falloff: 0.5, kb: 6 }), i * 0.12); // the green fire clings and burns
      ends.push(...to);
    }
    g.audio.play('fire_cast');
    g.emitFx(['fs', ...o.map(q10), ...ends.map(q10)]);
  }

  // Blink: a short teleport (up to 14 m) toward the crosshair, stopping short of anything solid. The spot you left keeps a ball
  // of live electricity for 1.5 s: it shocks and stuns what stands in it at once, then again twice a second.
  // Blink (Nutty 2026-11-13): a controlled teleport. Hold the button: a blue circle appears on the ground and follows the crosshair.
  // Let go: you are there at once, and the spot you left crackles. Press again within BLINK.back seconds: you snap back to where you
  // started. The cooldown starts when you return, or when the way back closes. A quick tap simply blinks to the crosshair.
  ab_blink() {
    const g = this.game, key = Object.keys(this.cds).find((k) => this.cls[k] && this.cls[k].id === 'blink') || 'q';
    if (this.blinkBack) { // the second press: home again
      const B = this.blinkBack; this.blinkBack = null; if (B.mark) B.mark.end();
      this.blinkGo(B.o, false);
      return; // the cooldown starts now
    }
    if (this.blinkAim) return false;
    this.blinkAim = { key, code: { q: 'KeyQ', e: 'KeyG', r: 'KeyF' }[key] || 'KeyQ', mark: Vault.blinkMark(g, 2.2), at: null, t: 0 };
    this.blinkSpot();
    g.audio.play('zap', 0.35);
    return false; // nothing spent yet
  }
  // Where the circle sits: the crosshair's spot on the ground, no more than BLINK.range from you and never inside a rock or wall.
  blinkSpot() {
    const g = this.game, A = this.blinkAim, a = g.aim.point, o = this.pos;
    let dx = a.x - o.x, dz = a.z - o.z; const dl = Math.hypot(dx, dz);
    if (dl < 0.3) { const f = this.forward(); dx = f[0] * 3; dz = f[2] * 3; }
    else if (dl > BLINK.range) { dx *= BLINK.range / dl; dz *= BLINK.range / dl; }
    let x = o.x + dx, z = o.z + dz;
    for (let k = 0; k < 60 && g.world.solidPoint(x, g.world.heightAt(x, z) + 1.1, z, 0.6); k++) { x -= dx / 60; z -= dz / 60; }
    if (g.duel && g.arena && g.arena.r) { const al = Math.hypot(x - (g.arena.x || 0), z - (g.arena.z || 0)), R = g.arena.r - 1.5; if (al > R) { x = (g.arena.x || 0) + (x - (g.arena.x || 0)) * R / al; z = (g.arena.z || 0) + (z - (g.arena.z || 0)) * R / al; } }
    A.at = [x, g.world.heightAt(x, z), z];
    A.mark.set(A.at);
  }
  // Every frame while Blink is being aimed or its way back is open.
  blinkTick(input, dt) {
    const g = this.game;
    if (this.blinkAim) {
      const A = this.blinkAim; A.t += dt;
      if (!this.alive) { A.mark.end(); this.blinkAim = null; return; }
      this.blinkSpot();
      if (!input.keys.has(A.code)) { // let go: there at once
        const o = [this.pos.x, this.pos.y, this.pos.z];
        A.mark.end(); this.blinkAim = null;
        this.blinkGo(A.at, true);
        this.blinkBack = { o, until: g.now + BLINK.back, dur: BLINK.back, key: A.key, mark: Vault.blinkMark(g, 1.1, true) };
        this.blinkBack.mark.set([o[0], g.world.heightAt(o[0], o[2]), o[2]]);
        if (g.player === this) g.ui.toast('Press ' + g.ui.key({ q: 'Q', e: 'G', r: 'F' }[A.key] || 'Q') + ' again to return', 'good', 'blink');
      }
    } else if (this.blinkBack && (g.now >= this.blinkBack.until || !this.alive)) { // the way back has closed: the cooldown starts
      const B = this.blinkBack; this.blinkBack = null; B.mark.end();
      const k = B.key; if (this.cls[k] && this.cls[k].id === 'blink') { const x = this.stats.ab.blink; this.cds[k] = (g.duel ? DUEL.cd : this.cls[k].cd) * this.stats.cdr * this.stats.mast[k].cd * (x ? x.cd : 1); }
    }
  }
  blinkGo(to, pulse) {
    const g = this.game, o = [this.pos.x, this.pos.y, this.pos.z], y = Math.max(g.world.heightAt(to[0], to[2]), to[1] || -1e9);
    this.pos.set(to[0], y, to[2]); this.vel.x = 0; this.vel.z = 0; if (this.vel.y < 0) this.vel.y = 0;
    const dmg = this.stats.dmg * this.mm('blink');
    Vault.blink(g, o, [to[0], y, to[2]], (k) => g.areaDamage(o, 7, (k ? 28 : 90) * dmg * (pulse ? 1 : 0.6), k ? { slow: 1.5, silentNum: true } : { freeze: 1.2, slow: 2 }));
    g.shake(0.2);
    g.audio.play('zap'); g.audio.play('thunder', 0.5);
    g.emitFx(['tb', ...o.map(q10), q10(to[0]), q10(y), q10(to[2])]);
  }

  // Where an aimed stream starts and points this frame: from the muzzle, along the crosshair.
  // Where a held stream (Dragon Breath, Pressure Jet) goes: out of your chest, exactly along where you are looking, so it can be swept
  // up, down and all the way round. It bends onto the crosshair's target when that is far enough away to aim at.
  streamRay() {
    const g = this.game, k = g.duel ? DUEL.size : 1, cp = Math.cos(this.pitch || 0);
    const v = [Math.sin(this.yaw) * cp, -Math.sin(this.pitch || 0), Math.cos(this.yaw) * cp];
    const o = [this.pos.x + Math.sin(this.yaw) * 0.6 * k, this.pos.y + 1.45 * k, this.pos.z + Math.cos(this.yaw) * 0.6 * k];
    const a = g.aim.point, dx = a.x - o[0], dy = a.y - o[1], dz = a.z - o[2], dl = Math.hypot(dx, dy, dz);
    if (dl > 6 && (dx * v[0] + dy * v[1] + dz * v[2]) / dl > 0.5) return { o, d: [dx / dl, dy / dl, dz / dl] };
    return { o, d: v };
  }
  aimRay() {
    const g = this.game, m = this.muzzleWorld(), d = tmp.copy(g.aim.point).sub(m).normalize();
    return { o: [m.x, m.y + 0.1, m.z], d: [d.x, d.y, d.z] };
  }
  // Every enemy a stream from o along d (length L, half-width w0 growing by wk per metre) is touching right now.
  streamHits(o, d, L, w0, wk = 0) {
    const out = [];
    for (const t of this.game.targets()) {
      if (t.kind === 'demon') continue;
      const rx = t.x - o[0], ry = t.y + t.h * 0.5 - o[1], rz = t.z - o[2], al = rx * d[0] + ry * d[1] + rz * d[2];
      if (al < 0 || al > L + t.r) continue;
      const px = rx - d[0] * al, py = ry - d[1] * al, pz = rz - d[2] * al;
      if (Math.hypot(px, pz) < w0 + wk * al + t.r && Math.abs(py) < w0 + wk * al + t.h * 0.5) out.push(t);
    }
    return out;
  }

  // Dragon Breath: an 18 m stream of fire, full length from the first frame, that follows where you face for 4 s. No holding.
  ab_breath() {
    const g = this.game, dur = 5.5, dmg = 24 * this.stats.dmg * this.mm('breath');
    let n = 0;
    Vault.breath(g, () => (this.alive ? this.streamRay() : null), dur, 18, (o, d) => {
      n++;
      for (const t of this.streamHits(o, d, 18, 1.1, 0.09)) g.damage(t, dmg, { burn: 3, silentNum: n % 2 === 0, at: [t.x, t.y + t.h * 0.6, t.z] });
    });
    g.audio.play('inferno'); g.audio.play('fire_cast');
    g.emitFx(['fd', Math.round(dur * 10)]);
  }

  // Mini Sun: a small sun hangs over the crosshair (within 30 m) for 8 s. Four times a second it scorches and sets alight everything
  // within its reach. Every kill it gets swells it: bigger, wider reach, more damage (up to 12 kills). In a duel there is nobody
  // to kill before the round ends, so it swells with each second it spends burning the other fighter instead.
  ab_minisun() {
    const g = this.game, a = g.aim.point, k = g.duel ? DUEL.size : 1;
    let dx = a.x - this.pos.x, dz = a.z - this.pos.z; const dl = Math.hypot(dx, dz);
    if (dl > 30) { dx *= 30 / dl; dz *= 30 / dl; }
    const x = this.pos.x + dx, z = this.pos.z + dz, gy = g.world.heightAt(x, z), c = [x, gy + 4.6 * k, z];
    const r0 = 1.7 * k, R0 = 8, base = 12 * this.stats.dmg * this.mm('minisun'), seen = new Set();
    let kills = 0, n = 0, pt = 0;
    const sun = Vault.miniSun(g, c, 8, r0, R0, () => {
      n++;
      const ts = g.targets(), live = new Set(ts.map((t) => t.id));
      let grew = 0;
      for (const id of seen) if (!live.has(id)) grew++; // something it was burning a moment ago is gone: its kill
      seen.clear();
      const R = R0 + kills * 0.8;
      for (const t of ts) {
        if (t.kind === 'demon' || Math.hypot(t.x - c[0], t.z - c[2]) > R + t.r) continue;
        g.damage(t, base * (1 + kills * 0.08), { burn: 2, silentNum: n % 2 === 0, at: [t.x, t.y + t.h * 0.6, t.z] });
        seen.add(t.id);
        if (t.kind === 'player' && ++pt % 4 === 0) grew++;
      }
      if (grew && kills < 12) {
        kills = Math.min(12, kills + grew);
        const r2 = r0 * (1 + kills * 0.17), R2 = R0 + kills * 0.8;
        sun.grow(r2, R2); g.audio.play('fire_cast', 0.7);
        g.emitFx(['mg', q10(r2), q10(R2)]);
      }
    }, (BR) => {
      // the big bang when it goes: one heavy blast over a wider reach, stronger for every kill it fed on
      g.areaDamage([c[0], g.world.heightAt(c[0], c[2]) + 1, c[2]], BR, 110 * this.stats.dmg * this.mm('minisun') * (1 + kills * 0.1), { burn: 3, falloff: 0.5, kb: 9 });
      g.audio.play('inferno'); g.audio.play('fire_cast', 0.9);
    });
    g.audio.play('inferno'); g.audio.play('fire_cast');
    g.emitFx(['ms', ...c.map(q10), q10(r0)]);
  }

  // Sunlance: a wide beam of sunlight comes down on the crosshair (within 70 m). After a half-second gathering it burns everything
  // inside its 7 m radius, at any height (flying enemies and bosses in the column too), four times a second for 3 s.
  ab_sunlance() {
    const g = this.game, a = g.aim.point;
    let dx = a.x - this.pos.x, dz = a.z - this.pos.z; const dl = Math.hypot(dx, dz);
    if (dl > 70) { dx *= 70 / dl; dz *= 70 / dl; }
    const x = this.pos.x + dx, z = this.pos.z + dz, c = [x, g.world.heightAt(x, z), z], R = 7;
    const dmg = 60 * this.stats.dmg * this.mm('sunlance');
    let n = 0;
    Vault.sunlance(g, c, 3, R, () => {
      n++;
      for (const t of g.targets()) {
        if (t.kind === 'demon' || Math.hypot(t.x - c[0], t.z - c[2]) > R + t.r) continue;
        g.damage(t, dmg, { burn: 5, silentNum: n % 2 === 0, at: [t.x, t.y + t.h * 0.6, t.z] });
      }
    });
    g.audio.play('fire_cast'); g.audio.play('inferno', 0.8);
    g.emitFx(['sl', ...c.map(q10)]);
  }

  // Polaris: an ice bear bursts out of the ground 5 m ahead and fights for 25 s on his own. Claw 55 a paw (two paws a swipe), bite 90,
  // pounce 130 to everything within 4 m of where he lands. Each hit has a 65% chance to freeze for 2 s. 700 health.
  ab_polaris() {
    const g = this.game;
    if (this.polaris && this.polaris.fx && !this.polaris.fx.done && this.polaris.until > g.now) return false; // one at a time
    const k = this.stats.dmg * this.mm('polaris'), fr = () => (Math.random() < POLARIS.freeze ? POLARIS.freezeFor : 0);
    const d = spawnPolaris(g, {
      dur: POLARIS.dur, yaw: this.yaw, key: g.party.myId + ':p', mine: true,
      owner: () => (this.alive ? this.pos : null),
      targets: () => g.targets(),
      hit: (kind, q, p) => {
        if (kind === 'pounce') { g.areaDamage(p, POLARIS.pounceR, POLARIS.pounce * k, { kb: 9, freeze: fr(), falloff: 0.3 }); return; }
        const t = q && g.targets().find((w) => w.id === q.id); if (t) g.damage(t, (kind === 'bite' ? POLARIS.bite : POLARIS.claw) * k, { freeze: fr(), at: p });
      },
    });
    this.polaris = { fx: d.fx, until: g.now + POLARIS.dur, root: d.root, state: d.state, parts: d.parts };
    g.emitFx(['pb', Math.round(POLARIS.dur * 10), Math.round(this.yaw * 100)]);
  }

  // Golem: a rock golem breaks out of the ground 5 m ahead, rises, then walks with you for 25 s and throws a boulder at the nearest enemy
  // within 40 m every 2.6 s. Each boulder hits everything within 5.5 m of where it lands. He has 800 health; enemies at his feet wear it down.
  ab_golem() {
    const g = this.game;
    if (this.golem && this.golem.fx && !this.golem.fx.done && this.golem.until > g.now) return false; // one at a time
    const dmg = GOLEM.dmg * this.stats.dmg * this.mm('golem');
    const d = spawnGolem(g, {
      dur: GOLEM.dur, yaw: this.yaw, key: g.party.myId + ':g', mine: true,
      owner: () => (this.alive ? this.pos : null),
      targets: () => g.targets(),
      hit: (p) => { g.areaDamage(p, GOLEM.radius, dmg, { kb: 12, freeze: 0.8, falloff: 0.3 }); },
    });
    this.golem = { fx: d.fx, until: g.now + GOLEM.dur, root: d.root, state: d.state, parts: d.parts, setRoam: d.setRoam, roam: false };
    g.emitFx(['gg', Math.round(GOLEM.dur * 10), Math.round(this.yaw * 100)]);
  }

  // Dragon: a giant red dragon rises out of a ring of fire beside you, takes off and flies with you for 18 s. It dives on the nearest
  // enemies (climbing for bosses and flyers) and breathes fire: everything within 5 m of where the stream lands is hit five times a second.
  ab_dragon() {
    const g = this.game;
    if (this.dragon && this.dragon.fx && !this.dragon.fx.done && this.dragon.until > g.now) return false; // one at a time
    const dur = 26, dmg = 70 * this.stats.dmg * this.mm('dragon');
    let n = 0;
    const d = spawnDragon(g, {
      dur, yaw: this.yaw, key: g.party.myId + ':d', mine: true,
      owner: () => (this.alive ? this.pos : null),
      targets: () => g.targets(),
      burn: (c) => {
        n++;
        for (const t of g.targets()) {
          if (t.kind === 'demon' || Math.hypot(t.x - c[0], t.z - c[2]) > 5 + t.r || c[1] > t.y + t.h + 4 || c[1] < t.y - 4) continue;
          g.damage(t, dmg, { burn: 4, silentNum: n % 2 === 0, at: [t.x, t.y + t.h * 0.6, t.z] });
        }
      },
    });
    this.dragon = { fx: d.fx, until: g.now + dur, root: d.root, state: d.state };
    g.emitFx(['dg', Math.round(dur * 10), Math.round(this.yaw * 100)]);
  }

  // Air Splitter (was Airshot, then Air Slice; Nutty 2026-11-19): an upright crescent blade of wind flies 260 m along the crosshair. It goes through every enemy on its way, hits each one once,
  // hard, and throws it a long way back.
  ab_airshot() {
    const g = this.game, ray = this.aimRay(), d = ray.d, o = [ray.o[0] + d[0] * 1.6, ray.o[1] + d[1] * 1.6 - 0.15, ray.o[2] + d[2] * 1.6];
    const dmg = 80 * this.stats.dmg * this.mm('airshot'); // a gust, not a killing blow (Nutty 2026-11-13): it hurts a little and throws them a long way
    const blown = new Set(); // each enemy is thrown once per shot
    Vault.airshot(g, o, d, { targets: () => g.targets(), onHit: (t, dir) => {
      // The impact scatters: whoever it strikes is hurled up and away at a wild angle, and everyone standing round them is blown
      // outward off their feet as well (Nutty 2026-11-13).
      const sd = (Math.random() < 0.5 ? -1 : 1) * rnd(0.35, 1), sx = -dir.z * sd, sz = dir.x * sd;
      if (blown.has(t.id)) g.damage(t, dmg * 0.5, { at: [t.x, t.y + t.h * 0.6, t.z] }); // already in the air from the blast: hurt again, not thrown twice
      else g.damage(t, dmg, { kx: (dir.x + sx * 0.7) * 17, kz: (dir.z + sz * 0.7) * 17, launch: rnd(21, 26), freeze: 0.5, at: [t.x, t.y + t.h * 0.6, t.z] });
      blown.add(t.id);
      g.fx.shockwave([t.x, t.y + 0.3, t.z], 3, 0xdfe4ea, 0.2); g.fx.dustBurst([t.x, t.y, t.z], 1.4);
      g.audio.play('wind', 0.5); g.shake(0.2);
    }, onGust: (t, sd, rx, rz, k) => {
      /* Air Splitter: whoever stands to the left or right of its path is not pulled in. The gust shoves them out to their own side. */
      if (blown.has(t.id)) return; blown.add(t.id);
      const sp = 9 + 11 * Math.max(0, k);
      g.damage(t, dmg * 0.2, { kx: (rx * sd + d[0] * 0.25) * sp, kz: (rz * sd + d[2] * 0.25) * sp, launch: 4 + 4 * Math.max(0, k), freeze: 0.35, at: [t.x, t.y + t.h * 0.6, t.z] });
      g.fx.dustBurst([t.x, t.y, t.z], 1);
    } });
    g.audio.play('wind'); g.audio.play('wind', 0.8);
    g.shake(0.3);
    g.emitFx(['ga', ...o.map(q10), Math.round(d[0] * 100), Math.round(d[1] * 100), Math.round(d[2] * 100)]);
  }

  // Whirlpool: 6 s of spinning water that opens at the crosshair (within 30 m) and then follows it wherever the player aims. It drags in what is near, holds and staggers what is in it,
  // and each enemy takes more the longer it has been inside (up to 4x).
  ab_whirl() {
    const g = this.game, a = g.aim.point;
    let dx = a.x - this.pos.x, dz = a.z - this.pos.z; const dl = Math.hypot(dx, dz);
    if (dl > 30) { dx *= 30 / dl; dz *= 30 / dl; }
    const x = this.pos.x + dx, z = this.pos.z + dz, c = [x, g.world.heightAt(x, z), z], R = 7;
    const dmg = 9 * this.stats.dmg * this.mm('whirl'), inside = new Map();
    let n = 0;
    Vault.whirlpool(g, c, 6, R, () => {
      n++;
      for (const t of g.targets()) {
        if (t.kind === 'demon') continue;
        const ex = c[0] - t.x, ez = c[2] - t.z, dd = Math.hypot(ex, ez) || 1;
        if (dd < R + t.r) {
          const k = (inside.get(t.id) || 0) + 1; inside.set(t.id, k);
          const mul = Math.min(4, 1 + k * 0.15); // 4 ticks a second: full strength after 5 s inside
          g.damage(t, dmg * mul, { freeze: 0.4, slow: 1.5, kx: ex / dd * 6 - ez / dd * 4, kz: ez / dd * 6 + ex / dd * 4, silentNum: n % 2 === 0, at: [t.x, t.y + t.h * 0.6, t.z] });
        } else { inside.delete(t.id); if (dd < R + 6 + t.r) g.damage(t, 1, { kx: ex / dd * 13, kz: ez / dd * 13, silent: true }); }
      }
      if (n % 2 === 0) g.emitFx(['rm', q10(c[0]), q10(c[2])]); // where it has been steered to, for everyone else
    }, () => { // steered: it follows the crosshair for its whole life, never more than 30 m from its caster (Nutty 2026-11-13)
      if (!this.alive) return null;
      const q = g.aim.point; let sx = q.x - this.pos.x, sz = q.z - this.pos.z; const sl = Math.hypot(sx, sz);
      if (sl > 30) { sx *= 30 / sl; sz *= 30 / sl; }
      return [this.pos.x + sx, 0, this.pos.z + sz];
    });
    g.audio.play('ice_big');
    g.emitFx(['rw', ...c.map(q10)]);
  }

  // Pressure Jet: a thin, hard stream of water along the crosshair for 2.5 s. It goes through every enemy in line and staggers them.
  ab_jet() {
    const g = this.game, dur = 3.5, dmg = 22 * this.stats.dmg * this.mm('jet');
    let n = 0;
    Vault.jet(g, () => (this.alive ? this.streamRay() : null), dur, 45, (o, d, L) => {
      n++;
      for (const t of this.streamHits(o, d, L, 0.7)) g.damage(t, dmg, { freeze: 0.35, kx: d[0] * 5, kz: d[2] * 5, silentNum: n % 2 === 0, at: [t.x, t.y + t.h * 0.6, t.z] });
    });
    g.audio.play('ice'); g.audio.play('wind', 0.6);
    g.emitFx(['rj', Math.round(dur * 10)]);
  }

  // Snowball: 10 s inside a rolling ball of snow. It grows with every metre rolled, hits harder the bigger it is, goes straight
  // through enemies and slows each one it touches for 3 s. The cooldown starts when it breaks.
  ab_snowball() {
    const g = this.game;
    if (this.snow) return false;
    const k = Object.keys(this.cds).find((q) => this.cls[q] && this.cls[q].id === 'snowball') || 'q';
    const S = this.snow = { until: g.now + 16, r: 1.1, last: [this.pos.x, this.pos.z], hit: new Map() };
    this.model.visible = false;
    Vault.snowball(g, () => {
      if (!this.alive || g.now >= S.until || this.snow !== S) return null;
      const mx = this.pos.x - S.last[0], mz = this.pos.z - S.last[1], md = Math.hypot(mx, mz);
      if (md < 20) S.r = Math.min(3, S.r + md * 0.034); // +1 m of radius every 30 m rolled; capped so it never hides the view (Nutty 2026-11-13)
      S.last = [this.pos.x, this.pos.z];
      const dmg = 58 * this.stats.dmg * this.mm('snowball') * Math.pow(S.r / 1.1, 2.3); // steeper, so the smaller full-size ball still hits as hard as the old giant one
      for (const t of g.targets()) {
        if (t.kind === 'demon' || Math.hypot(t.x - this.pos.x, t.z - this.pos.z) > S.r + t.r + 0.3 || Math.abs(t.y - this.pos.y) > S.r * 2 + 1) continue;
        if (g.now - (S.hit.get(t.id) || -9) < 0.6) continue;
        S.hit.set(t.id, g.now);
        const ex = t.x - this.pos.x, ez = t.z - this.pos.z, ed = Math.hypot(ex, ez) || 1;
        g.damage(t, dmg, { slow: 3, kx: ex / ed * 7, kz: ez / ed * 7, at: [t.x, t.y + t.h * 0.6, t.z] });
        g.audio.play('ice', 0.5);
      }
      return { p: [this.pos.x, this.pos.y, this.pos.z], r: S.r };
    }, () => {
      this.model.visible = true;
      if (this.snow === S) { this.snow = null; this.cds[k] = (g.duel ? DUEL.cd : this.cls[k] && this.cls[k].id === 'snowball' ? this.cls[k].cd : 10) * this.stats.cdr * this.stats.mast[k].cd; }
      g.audio.play('ice_big', 0.6);
    });
    g.audio.play('ice');
    g.emitFx(['rs', 160]);
    this.castT = 0.35; g.ui.flashAbility(k);
    return false; // the cooldown starts when the snowball breaks
  }

  // Tesla Fence: the first press plants a post at the crosshair, the second plants the other and strings the fence between
  // them, however far apart. Whoever walks into the line takes massive damage and is thrown back; each of those hits wears the
  // fence down (50 hits). It is gone after 15 s regardless, and the cooldown starts then.
  ab_fence() {
    const g = this.game;
    const k = Object.keys(this.cds).find((q) => this.cls[q] && this.cls[q].id === 'fence') || 'q';
    let F = this.fence;
    if (F && !F.h.alive) F = this.fence = null; // the stage changed under it
    if (F && F.h.strung) return false; // it stands until it is destroyed
    const a = g.aim.point, p = [a.x, g.world.heightAt(a.x, a.z), a.z];
    if (!F) {
      F = this.fence = { h: null, hp: 50, max: 50, hit: new Map() };
      F.h = Vault.fence(g, () => {
        if (g.player !== this || this.fence !== F) { F.h.end(false); return; }
        const A = F.h.a, B = F.h.b, ex = B[0] - A[0], ez = B[2] - A[2], L2 = ex * ex + ez * ez || 1, L = Math.sqrt(L2);
        const dmg = 260 * this.stats.dmg * this.mm('fence');
        for (const t of g.targets()) {
          if (t.kind === 'demon') continue;
          const rx = t.x - A[0], rz = t.z - A[2], u = (rx * ex + rz * ez) / L2;
          if (u < 0 || u > 1) continue;
          const side = (rx * ez - rz * ex) / L; // signed distance from the line
          if (Math.abs(side) > t.r + 0.55) continue;
          if (g.now - (F.hit.get(t.id) || -9) < 0.7) continue;
          F.hit.set(t.id, g.now);
          const s = side >= 0 ? 1 : -1;
          g.damage(t, dmg, { freeze: 0.9, kx: ez / L * s * 10, kz: -ex / L * s * 10, at: [t.x, t.y + t.h * 0.6, t.z] });
          F.h.zap(u); g.audio.play('zap', 0.8);
          F.hp -= 1; // it takes 50 hits, whoever walks into it (Nutty 2026-11-13)
          F.h.hp(F.hp / F.max);
          g.emitFx(['tf', 3, Math.round(Math.max(0, F.hp) / F.max * 100), Math.round(u * 100)]);
          if (F.hp <= 0) break;
        }
        if (!F.until) F.until = g.now + 15; // it stands for 15 s at most
        F.h.time(Math.max(0, (F.until - g.now) / 15));
        if (F.hp <= 0 || g.now >= F.until) {
          F.h.end(true); g.audio.play('thunder'); g.shake(0.3);
          g.emitFx(['tf', 0]);
          this.fence = null;
          this.cds[k] = (g.duel ? DUEL.cd : this.cls[k] && this.cls[k].id === 'fence' ? this.cls[k].cd : 12) * this.stats.cdr * this.stats.mast[k].cd;
        }
      });
      F.h.post(p);
      g.emitFx(['tf', 1, ...p.map(q10)]);
    } else {
      if (Math.hypot(p[0] - F.h.a[0], p[2] - F.h.a[2]) < 2) return false; // the posts need a little room between them
      F.h.post(p);
      g.emitFx(['tf', 2, ...F.h.a.map(q10), ...p.map(q10)]);
    }
    g.audio.play('zap'); g.audio.play('earth', 0.5);
    this.castT = 0.35; g.ui.flashAbility(k);
    return false; // the cooldown starts when the fence is destroyed
  }

  // Life Drain: latch onto the enemy at the crosshair (the nearest one if none is under it) and pull its life into yourself for 3 s.
  // It bleeds all the while; the drain kills it if it runs long enough. "Wider Drain" adds one more victim per stack.
  ab_lifedrain() {
    const g = this.game, ray = this.aimRay();
    const near = (t) => Math.hypot(t.x - this.pos.x, t.z - this.pos.z);
    let list = this.streamHits(ray.o, ray.d, 28, 1.8, 0.06).sort((p, q) => near(p) - near(q));
    if (!list.length) list = g.targets().filter((t) => t.kind !== 'demon' && near(t) < 14).sort((p, q) => near(p) - near(q));
    list = list.slice(0, 1 + (this.stats.extra || 0));
    if (!list.length) return false; // nothing to drain: the power is not spent
    const dmg = 26 * this.stats.dmg * this.mm('lifedrain'), dur = 3;
    for (const first of list) {
      const id = first.id; let last = [first.x, first.y + first.h * 0.6, first.z], dead = false, tick = 0, n = 0;
      const find = () => g.targets().find((t) => t.id === id);
      Vault.drain(g, () => (this.alive && !dead ? [this.pos.x, this.pos.y + 1.2, this.pos.z] : null), (dt) => {
        const t = find();
        if (!t || near(t) > 34) { dead = true; return null; }
        last = [t.x, t.y + t.h * 0.6, t.z];
        tick -= dt;
        if (tick <= 0) {
          tick = 0.25; n++;
          g.damage(t, dmg, { silentNum: n % 2 === 0, at: last }); // `at` makes it bleed on every pull
          this.heal(this.stats.maxHp * 0.012);
          g.emitFx(['nl', ...last.map(q10)]);
          if (n % 2) g.audio.play('heal', 0.25);
        }
        return last;
      }, dur);
    }
    g.audio.play('necro_rise', 0.6);
  }

  // Acid Splash: a huge pool of acid at your feet for 8 s. It hurts and slows whatever wades in it; each enemy it touched stays
  // poisoned for 3 s after it last stood in the pool, even once the pool has dried up.
  ab_acid() {
    const g = this.game, c = [this.pos.x, g.world.heightAt(this.pos.x, this.pos.z), this.pos.z], R = 15; // was 9 (Nutty 2026-11-13: more spread and range)
    const dmg = 18 * this.stats.dmg * this.mm('acid'), pdmg = 12 * this.stats.dmg * this.mm('acid'), poison = new Map();
    let n = 0;
    Vault.acid(g, c, 8, R, (wet) => {
      n++;
      for (const t of g.targets()) {
        if (t.kind === 'demon') continue;
        const at = [t.x, t.y + t.h * 0.6, t.z];
        if (wet && Math.hypot(t.x - c[0], t.z - c[2]) < R + t.r && Math.abs(t.y - c[1]) < 4) {
          poison.set(t.id, g.now + 3);
          g.damage(t, dmg, { slow: 1.2, silentNum: n % 2 === 0, shown: dmg });
          Vault.poisonDrip(g, at);
        } else if ((poison.get(t.id) || 0) > g.now) {
          g.damage(t, pdmg, { silentNum: n % 2 === 0 });
          Vault.poisonDrip(g, at);
        }
      }
    });
    g.audio.play('ice_big', 0.7); g.audio.play('necro_fall', 0.7);
    g.emitFx(['na', ...c.map(q10)]);
  }

  // Raise the Dead: for 10 s every enemy you kill gets back up and fights for you (the host decides, like the old mutator).
  // In a duel three of the dead climb out of the ground and hunt the other fighter.
  ab_raise() {
    const g = this.game, until = g.now + 10;
    g.request('raise');
    Vault.raise(g, () => (this.alive && g.now < until ? [this.pos.x, this.pos.y, this.pos.z] : null), 10);
    g.audio.play('necro_rise');
    g.emitFx(['nr']);
  }

  // Black Thorn Vines: vines burst out at the crosshair (within 30 m) and stand for as long as the cooldown runs. Anything inside
  // is caught fast in the thorns (it cannot walk out; bosses and the other duelist are slowed instead) and torn at four times a second. When the cooldown runs out the thorns fly into every enemy within 24 m, and it recharges again.
  ab_vines() {
    const g = this.game, a = g.aim.point;
    const k = Object.keys(this.cds).find((q) => this.cls[q] && this.cls[q].id === 'vines') || 'q';
    let dx = a.x - this.pos.x, dz = a.z - this.pos.z; const dl = Math.hypot(dx, dz);
    if (dl > 30) { dx *= 30 / dl; dz *= 30 / dl; }
    const x = this.pos.x + dx, z = this.pos.z + dz, c = [x, g.world.heightAt(x, z), z], R = 7;
    const cd = (g.duel ? DUEL.cd : this.cls[k] && this.cls[k].id === 'vines' ? this.cls[k].cd : 10) * this.stats.cdr * this.stats.mast[k].cd;
    const dmg = 26 * this.stats.dmg * this.mm('vines'), tdmg = 95 * this.stats.dmg * this.mm('vines');
    let n = 0;
    Vault.vines(g, c, R, cd, () => {
      n++;
      for (const t of g.targets()) if (t.kind !== 'demon' && Math.hypot(t.x - c[0], t.z - c[2]) < R + t.r && Math.abs(t.y - c[1]) < 6) g.damage(t, dmg, { snare: 0.4, silentNum: n % 2 === 0, at: [t.x, t.y + t.h * rnd(0.3, 0.8), t.z] });
    }, (tips) => {
      const list = g.targets().filter((t) => t.kind !== 'demon' && Math.hypot(t.x - c[0], t.z - c[2]) < 24);
      const ends = list.map((t) => { const id = t.id; let last = [t.x, t.y + t.h * 0.6, t.z]; return () => { const q = g.targets().find((w) => w.id === id); if (q) last = [q.x, q.y + q.h * 0.6, q.z]; return last; }; });
      Vault.thorns(g, [c[0], c[1], c[2]], ends, (i) => { const q = g.targets().find((w) => w.id === list[i].id); if (q) g.damage(q, tdmg, { freeze: 0.5, at: [q.x, q.y + q.h * 0.6, q.z] }); }, tips);
      g.emitFx(['nx', ...c.map(q10), ...list.slice(0, 20).flatMap((t) => [q10(t.x), q10(t.y + t.h * 0.6), q10(t.z)])]);
      g.audio.play('swing');
      if (g.player === this && this.alive) this.cds[k] = Math.max(this.cds[k], cd); // then it recharges again
    });
    g.audio.play('earth'); g.shake(0.25);
    g.emitFx(['nt', ...c.map(q10), Math.round(cd * 10)]);
  }

  // Reaper's Scythe: a giant ghostly scythe sweeps one full circle round you. Each enemy is cut as the blade passes it.
  ab_scythe() {
    const g = this.game, R = 8.2, a0 = Math.atan2(Math.cos(this.yaw), Math.sin(this.yaw)) - Math.PI / 2;
    const dmg = 175 * this.stats.dmg * this.mm('scythe'), cut = new Set();
    let prev = a0;
    Vault.scythe(g, () => (this.alive ? [this.pos.x, this.pos.y, this.pos.z] : null), a0, (ang) => {
      for (const t of g.targets()) {
        if (t.kind === 'demon' || cut.has(t.id)) continue;
        const dx = t.x - this.pos.x, dz = t.z - this.pos.z, d = Math.hypot(dx, dz);
        if (d > R + t.r || Math.abs(t.y - this.pos.y) > 4) continue;
        let ta = Math.atan2(dz, dx); while (ta < a0) ta += Math.PI * 2; // where round the circle it stands, from the start of the sweep
        if (ta <= ang + 0.15 || ang >= a0 + Math.PI * 2 - 0.05) { cut.add(t.id); g.damage(t, dmg, { freeze: 0.6, kx: dx / (d || 1) * 9, kz: dz / (d || 1) * 9, at: [t.x, t.y + t.h * 0.55, t.z] }); }
      }
      prev = ang;
    }, R - 0.7);
    g.audio.play('swing'); g.audio.play('wind', 0.6); g.shake(0.2);
    g.emitFx(['ny', Math.round(a0 * 100)]);
  }

  // Ghost Walk: your body stays where it is; your spirit runs on for 6 s, faster and untouchable, free to attack. Then (or when you
  // press it again) you snap back to your body. The cooldown starts when you are back.
  ab_ghostwalk() {
    const g = this.game;
    const k = Object.keys(this.cds).find((q) => this.cls[q] && this.cls[q].id === 'ghostwalk') || 'q';
    if (this.ghost) { this.ghost.until = 0; return false; } // pressed again: go back now
    const G = this.ghost = { until: g.now + 6, at: [this.pos.x, this.pos.y, this.pos.z], yaw: this.yaw };
    let body = null;
    try { body = SkeletonUtils.clone(this.model); body.position.copy(this.model.position); body.quaternion.copy(this.model.quaternion); body.scale.copy(this.model.scale); body.visible = true; body.traverse((m) => { m.visible = true; }); } catch (e) { body = null; }
    this.model.visible = false;
    this.invulnUntil = Math.max(this.invulnUntil || 0, g.now + 6.2);
    this.hasteUntil = Math.max(this.hasteUntil || 0, g.now + 6);
    Vault.spirit(g, () => {
      if (this.ghost !== G || !this.alive || g.now >= G.until || g.player !== this) return null;
      this.model.visible = false;
      return [this.pos.x, this.pos.y, this.pos.z];
    }, body, G.at, () => {
      this.model.visible = true;
      if (this.ghost === G) {
        this.ghost = null;
        if (g.player === this && this.alive) { this.pos.set(G.at[0], G.at[1], G.at[2]); this.vel.set(0, 0, 0); } // snap back to the body
        this.invulnUntil = Math.min(this.invulnUntil || 0, g.now + 0.3); this.hasteUntil = Math.min(this.hasteUntil || 0, g.now);
        this.cds[k] = (g.duel ? DUEL.cd : this.cls[k] && this.cls[k].id === 'ghostwalk' ? this.cls[k].cd : 10) * this.stats.cdr * this.stats.mast[k].cd;
        g.emitFx(['ng', ...G.at.map(q10), 0]);
        g.audio.play('necro_fall', 0.6);
      }
    });
    g.audio.play('necro_rise');
    g.emitFx(['ng', ...G.at.map(q10), 60]);
    this.castT = 0.35; g.ui.flashAbility(k);
    return false; // the cooldown starts when the spirit is back in the body
  }

  // Crow Swarm: red-eyed crows dive onto the crosshair (within 40 m) and tear at everything within 8 m of it for 5 s.
  ab_crows() {
    const g = this.game, a = g.aim.point;
    let dx = a.x - this.pos.x, dz = a.z - this.pos.z; const dl = Math.hypot(dx, dz);
    if (dl > 40) { dx *= 40 / dl; dz *= 40 / dl; }
    const x = this.pos.x + dx, z = this.pos.z + dz, c = [x, g.world.heightAt(x, z), z], R = 8;
    const dmg = 21 * this.stats.dmg * this.mm('crows');
    let n = 0;
    Vault.crows(g, c, R, 5, () => {
      n++;
      for (const t of g.targets()) if (t.kind !== 'demon' && Math.hypot(t.x - c[0], t.z - c[2]) < R + t.r && Math.abs(t.y - c[1]) < 7) g.damage(t, dmg, { silentNum: n % 2 === 0, kx: rnd(-3, 3), kz: rnd(-3, 3), at: [t.x + rnd(-0.3, 0.3), t.y + t.h * rnd(0.5, 0.95), t.z + rnd(-0.3, 0.3)] });
    });
    g.audio.play('wind');
    g.emitFx(['nc', ...c.map(q10)]);
  }

  // Last Supper: for 8 s every enemy that dies heals you (5% of your health each). In a duel each hit you land heals you a little.
  ab_supper() {
    const g = this.game;
    this.supperUntil = g.now + 8;
    const until = this.supperUntil;
    Vault.supper(g, () => (this.alive && g.now < until ? [this.pos.x, this.pos.y, this.pos.z] : null), 8);
    g.audio.play('heal');
    g.emitFx(['ns']);
  }
  supperFeed(from, k = 1) {
    const g = this.game;
    if (!this.alive) return;
    if (k < 1 && g.now - (this.supperHitT || -9) < 0.2) return; // duel hits: at most five sips a second
    this.supperHitT = g.now;
    this.heal(this.stats.maxHp * 0.05 * k);
    Vault.supperWisp(g, Array.isArray(from) ? from : [from.x, from.y, from.z], () => (this.alive ? [this.pos.x, this.pos.y, this.pos.z] : null));
    g.ui.healFlash && g.ui.healFlash();
  }

  // Finger of Death (Nutty 2026-11-16): HOLD the button and a green portal turns on the ground at your crosshair, black aura climbing out of it;
  // LET GO and every enemy standing in the circle dies on the spot, its soul leaving its body. Bosses and champions are spared.
  // In a duel it takes a fifth of the other fighter's health if they are in the circle.
  ab_finger() {
    const g = this.game, key = Object.keys(this.cds).find((k) => this.cls[k] && this.cls[k].id === 'finger') || 'q';
    if (this.fodAim) return false;
    this.fodAim = { key, code: { q: 'KeyQ', e: 'KeyG', r: 'KeyF' }[key] || 'KeyQ', mark: Vault.deathPortal(g, FOD_R), at: null, t: 0 };
    this.fodSpot();
    g.audio.play('necro_rise', 0.5);
    return false; /* nothing spent until it is let go */
  }
  fodSpot() {
    const g = this.game, A = this.fodAim, a = g.aim.point, o = this.pos;
    let dx = a.x - o.x, dz = a.z - o.z; const dl = Math.hypot(dx, dz);
    if (dl > 45) { dx *= 45 / dl; dz *= 45 / dl; }
    const x = o.x + dx, z = o.z + dz;
    A.at = [x, g.world.heightAt(x, z), z]; A.mark.set(A.at);
  }
  fodTick(input, dt) {
    const g = this.game, A = this.fodAim; A.t += dt;
    if (!this.alive) { A.mark.end(); this.fodAim = null; return; }
    this.fodSpot();
    if (input.keys.has(A.code)) return;
    this.fodAim = null; A.mark.burst();
    const c = A.at, R = FOD_R, souls = [];
    for (const t of g.targets()) {
      if (t.kind === 'demon' || t.kind === 'boss' || Math.hypot(t.x - c[0], t.z - c[2]) > R + t.r) continue;
      if (t.kind === 'mob' && t.view && (t.view.mini || t.view.echo)) continue; /* champions and a boss's echoes are spared */
      if (t.kind === 'player') g.damage(t, 0.2 * DUEL.hp / DUEL.pvp, { chain: true, at: [t.x, t.y + t.h * 0.6, t.z] }); /* a fifth of a duelist's health */
      else g.damage(t, 1e7, { chain: true, kill: true, silentNum: true });
      Vault.soul(g, [t.x, t.y, t.z], t.h);
      souls.push(q10(t.x), q10(t.y), q10(t.z), Math.round(t.h * 10));
      if (souls.length >= 96) break;
    }
    g.fx.shockwave(c, R, 0x2bff5a, 0.5);
    g.fx.flash([c[0], c[1] + 1.5, c[2]], 0x58ff7a, 24, 0.4, 20);
    g.audio.play('necro_fall'); g.audio.play('thunder', 0.5); g.shake(0.3);
    g.emitFx(['nk', ...c.map(q10)]);
    if (souls.length) g.emitFx(['nd', ...souls]);
    const k = A.key, ab = this.cls[k];
    if (ab && ab.id === 'finger') { const x = this.stats.ab.finger; this.cds[k] = (g.duel ? DUEL.cd : ab.cd) * this.stats.cdr * this.stats.mast[k].cd * (x ? x.cd : 1); this.castPerks(k, x); this.castT = 0.35; if (g.player === this) g.ui.flashAbility(k); }
  }

  // Boulder Orbit: three rocks rise and circle you. While they circle, each blocks ORBIT_BLOCKS incoming attacks and then crumbles. Each press throws one at the crosshair; the cooldown starts with the last.
  ab_orbit() {
    const g = this.game;
    if (!this.rocks || this.rocks.n <= 0 || !this.rocks.fx.alive) {
      const n = 3 + (this.stats.extra || 0);
      this.rocks = { n, fx: Vault.orbit(g, () => (this.alive ? [this.pos.x, this.pos.y + 1.25, this.pos.z] : null), n) };
      g.audio.play('earth'); g.shake(0.15);
      g.emitFx(['bo', n]);
      this.castT = 0.35; g.ui.flashAbility(Object.keys(this.cds).find((k) => this.cls[k] && this.cls[k].id === 'orbit') || 'q');
      return false; // no cooldown yet
    }
    const R = this.rocks, from = R.fx.take() || [this.pos.x, this.pos.y + 1.6, this.pos.z];
    R.n--;
    const d = tmp.copy(g.aim.point).sub({ x: from[0], y: from[1], z: from[2] }).normalize(), da = [d.x, d.y, d.z];
    g.el.boulder(from, da, {
      speed: 38,
      hitTest: (pos) => g.targets().some((t) => t.kind !== 'demon' && Math.hypot(t.x - pos.x, t.z - pos.z) < t.r + 0.7 && pos.y > t.y - 0.3 && pos.y < t.y + t.h + 0.4),
      onImpact: (p) => { g.areaDamage(p, 4.5, 80 * this.stats.dmg * this.mm('orbit'), { kb: 11, freeze: 0.9, falloff: 0.35 }); g.shake(0.3); g.audio.play('quake', 0.6); },
    });
    g.emitFx(['eb', ...from.map(q10), ...da.map((v) => Math.round(v * 100))]);
    g.emitFx(['bo', R.n]);
    g.audio.play('earth');
    this.castT = 0.35;
    if (R.n > 0) return false; // still rocks to throw
    this.rocks = null;
  }

  // Meteor Call: mark the ground under the crosshair; 2 s later a giant flaming rock lands on it.
  ab_meteor() {
    const g = this.game, a = g.aim.point;
    let dx = a.x - this.pos.x, dz = a.z - this.pos.z; const dl = Math.hypot(dx, dz);
    if (dl > 70) { dx *= 70 / dl; dz *= 70 / dl; }
    const x = this.pos.x + dx, z = this.pos.z + dz, p = [x, g.world.heightAt(x, z), z];
    const dmg = 300 * this.stats.dmg * this.mm('meteor');
    Vault.meteor(g, p, (c) => { g.areaDamage(c, 9.5, dmg, { burn: 5, kb: 14, freeze: 1.2, falloff: 0.4 }); g.shake(0.8); g.audio.play('quake'); g.audio.play('inferno', 0.7); });
    g.audio.play('fire_cast');
    g.emitFx(['bm', ...p.map(q10)]);
  }

  // Seismic Stomp: leap, then come down hard. Everything within 11 m is staggered and badly hurt.
  ab_stomp() {
    const g = this.game;
    if (this.stomping) return false;
    this.stomping = true;
    if (this.onGround) { this.vel.y = 15; this.pos.y += 0.06; this.onGround = false; } else this.vel.y = Math.max(this.vel.y, 7);
    let fell = false;
    g.fx.add({
      dur: 4,
      update: (dt, t) => {
        if (!this.alive) return false;
        if (!fell && (t > 0.42 || (t > 0.1 && this.vel.y < 3))) fell = true;
        if (fell) this.vel.y = Math.min(this.vel.y, -48);
        if (t > 0.1 && (this.onGround || t > 3)) {
          const c = [this.pos.x, this.pos.y, this.pos.z];
          Vault.stomp(g, c);
          g.areaDamage(c, 15, 190 * this.stats.dmg * this.mm('stomp'), { freeze: 2.2, kb: 9, falloff: 0.3 });
          g.shake(0.7); g.audio.play('quake');
          g.emitFx(['bs', ...c.map(q10)]);
          return false;
        }
      },
      dispose: () => { this.stomping = false; },
    });
    g.audio.play('jump');
  }

  // Healing Rain: a small heavy rain storm over where you stand, 7 s. Each runner under it is mended by their own game (fx 'hr'); enemies in it are poisoned.
  ab_rain() {
    const g = this.game, c = [this.pos.x, this.pos.y, this.pos.z];
    const dmg = 8 * this.stats.dmg * this.mm('rain'); let n = 0;
    g.healRain(c, true, () => { // the same drops are poison to enemies: 32 a second while they stand in it
      n++;
      for (const t of g.targets()) {
        if (t.kind === 'demon' || Math.hypot(t.x - c[0], t.z - c[2]) > 12 + t.r) continue;
        g.damage(t, dmg, { slow: 1, silent: n % 4 !== 0, shown: dmg * 4, at: [t.x, t.y + t.h * 0.6, t.z] });
        if (n % 2 === 0) g.fx.smoke.emit({ p: [t.x, t.y + t.h * 0.7, t.z], v: [0, 1, 0], life: 0.7, s0: 0.5, s1: 1.6, c0: [0.45, 0.95, 0.35, 0.5], c1: [0.4, 0.9, 0.3, 0] });
      }
    });
    g.audio.play('ice');
    g.emitFx(['hr', ...c.map(q10)]);
  }

  // Absolute Zero: everything hostile within 24 m stops dead for 5 s, shots in mid-air included (Game.handleEvent 'p').
  ab_zero() {
    const g = this.game, c = [this.pos.x, this.pos.y, this.pos.z], R = 24, dur = 5;
    const dmg = 12 * this.stats.dmg * this.mm('zero');
    for (const t of g.targets()) {
      if (t.kind === 'demon' || Math.hypot(t.x - c[0], t.z - c[2]) > R + t.r) continue;
      g.damage(t, dmg, { lock: dur, at: [t.x, t.y + t.h * 0.6, t.z], silentNum: true });
      if (t.kind === 'player') continue; // the other duelist seals themselves in takeStatus
      if (t.view) g.el.encase(t.view, t.r, t.h, dur);
      g.emitFx(['ic', t.id, q10(t.r), q10(t.h), q10(dur)]);
    }
    g.zeroZone = { x: c[0], z: c[2], r: R, until: g.now + dur };
    Vault.zero(g, c, R, dur);
    g.shake(0.4);
    g.audio.play('ice_big');
    g.emitFx(['az', ...c.map(q10)]);
  }

  // Cloud Form: you are mist until the power is ready again (like Rock Armor). Nothing can hurt you (takeDamage), the host's enemies
  // cannot see you (presence hd, sim targetsFor), and you can attack the whole time. (Nutty 2026-11-12)
  ab_cloud() {
    const g = this.game, k = Object.keys(this.cds).find((q) => this.cls[q] && this.cls[q].id === 'cloud') || 'e';
    const dur = (g.duel ? DUEL.cd : this.cls[k].cd) * this.stats.cdr * this.stats.mast[k].cd; // the same rule in a run and in the arena, where every power is 5 s
    this.cloud = { until: g.now + dur };
    this.invulnUntil = Math.max(this.invulnUntil || 0, g.now + dur);
    this.model.visible = false;
    Vault.mist(g, () => (this.alive && this.cloud && g.now < this.cloud.until ? [this.pos.x, this.pos.y, this.pos.z] : null), () => { this.model.visible = true; this.cloud = null; });
    g.audio.play('howl', 0.6);
    g.emitFx(['wc', Math.round(dur * 10)]);
  }

  // Whirlwind (Nutty 2026-11-13): a wide, dark tornado that stands on your crosshair for 6 s and moves exactly as you aim. It drags in what is near, and whatever falls
  // into it is torn at hard and sent up to the top of the funnel, where it is held, spinning, until the storm lets go. It swallows
  // enemy shots that reach it (Game.handleEvent 'p'), and the long fall hurts again.
  ab_tornado() {
    const g = this.game, dur = 6, dmg = 26 * this.stats.dmg * this.mm('tornado'), f0 = this.forward(), T = Vault.TWISTER;
    const zone = { x: this.pos.x + f0[0] * 3, z: this.pos.z + f0[2] * 3, r: T.r + 1, until: g.now + dur + 0.3 };
    g.windZones = (g.windZones || []).filter((w) => w.until > g.now); g.windZones.push(zone);
    let n = 0;
    const held = new Map(); // id -> the tick it was last carried on
    const drop = (id) => { // let go: it falls from the top, and the landing hurts
      held.delete(id);
      g.fx.add({ dur: 1.6, update: (dt, t) => {
        if (t < 1.1) return;
        const q = g.targets().find((x) => x.id === id);
        if (q) { g.damage(q, 120 * this.stats.dmg * this.mm('tornado'), { freeze: 0.7, at: [q.x, q.y + q.h * 0.5, q.z] }); g.fx.dustBurst([q.x, q.y, q.z], 1.3); }
        return false;
      } });
    };
    g.fx.add({ dur: dur + 0.2, update: (dt, t) => { if (t >= dur + 0.05) { for (const id of [...held.keys()]) drop(id); return false; } } });
    const steer = () => [f0[0], 0, f0[2]];
    // It moves exactly as the stick or mouse does (Nutty 2026-11-13): the funnel stands on the crosshair's spot on the ground, no lag,
    // no top speed. It only stays within 80 m of you.
    steer.at = () => { const a = g.aim.point; let dx = a.x - this.pos.x, dz = a.z - this.pos.z; const dl = Math.hypot(dx, dz); if (dl > 80) { dx *= 80 / dl; dz *= 80 / dl; } return [this.pos.x + dx, this.pos.z + dz]; };
    { const a = steer.at(); zone.x = a[0]; zone.z = a[1]; }
    Vault.darkTornado(g, [this.pos.x, this.pos.y, this.pos.z], steer, dur, 17, (c) => {
      zone.x = c[0]; zone.z = c[2];
      for (const t of g.targets()) {
        if (t.kind === 'demon') continue;
        const dx = c[0] - t.x, dz = c[2] - t.z, dd = Math.hypot(dx, dz) || 1;
        if (dd < T.r + t.r) {
          // inside: up it goes. Thrown hard enough to reach the top, then nudged to stay there while it spins round the funnel.
          const up = Math.max(0, t.y - g.world.heightAt(t.x, t.z)), launch = up < T.top - 1 ? Math.min(30, Math.sqrt(52 * (T.top - up))) : 6.5;
          held.set(t.id, n);
          g.damage(t, dmg, { kx: dx / dd * 7 - dz / dd * 6, kz: dz / dd * 7 + dx / dd * 6, launch, silentNum: n % 4 !== 0, at: [t.x, t.y + t.h * 0.6, t.z] });
        } else if (dd < T.r + 11 + t.r) g.damage(t, 1, { kx: dx / dd * 16, kz: dz / dd * 16, silent: true });
      }
      for (const [id, at] of held) if (at !== n) drop(id); // it slipped out of the funnel
      g.emitFx(['wt', q10(c[0]), q10(c[2]), n === 0 ? 1 : 0]);
      n++;
    });
    g.audio.play('cyclone'); g.audio.play('thunder', 0.5);
  }

  // ---------- taking damage ----------
  eyeOn() { return this.eye.until > this.game.now; }
  endEye() {
    this.eye.until = 0;
    if (this.eyeFx) { this.eyeFx.end(); this.eyeFx = null; }
  }

  // Returns true when the hit got through (nothing turned it aside), so status effects riding on it only apply then.
  // ---------- shield block / parry ----------
  // Holding the aim button with a sword-and-shield raises the shield: physical hits (enemy melee, arrows and shots) are stopped,
  // and one raised in the PARRY window just before a hit lands throws that hit's damage straight back at the attacker.
  blockStep(dt, want) {
    if (this._pShake && this.game.now >= this._pShake) { this._pShake = 0; this.game.shake(0.18); }
    const B = this.block || (this.block = { on: false, t: 0 });
    if (want && !B.on) { B.on = true; B.t = 0; this.game.audio.play('ui', 0.3); }
    if (!want) B.on = false;
    if (B.on) B.t += dt;
    this.blocking = B.on && this.alive && !this.dash && !this.board && !this.climb;
  }
  tryBlock(amount, src, from) {
    if (!this.blocking) return false;
    const physical = typeof src === 'number' || src === 'B' || src === 'proj';
    if (!physical) return false;
    /* A block only covers what you are facing (Nutty 2026-11-19): a blow or a shot from behind still lands. */
    { const gg = this.game, v = typeof src === 'number' ? gg.views.mobs.get(src) : src === 'B' ? gg.views.boss : null, at = from || (v ? [v.x, v.z] : null);
      if (at) { const dx = at[0] - this.pos.x, dz = at[1] - this.pos.z, l = Math.hypot(dx, dz); if (l > 0.05 && (dx * Math.sin(this.yaw) + dz * Math.cos(this.yaw)) / l < -0.17) return false; } }
    const g = this.game, B = this.block, c = [this.pos.x + Math.sin(this.yaw) * 0.6, this.pos.y + 1.2, this.pos.z + Math.cos(this.yaw) * 0.6];
    const wpB = this.weapon, shieldB = !!wpB.shield;
    if (B.t <= PARRY.window && g.now - (this.parryT || -9) > 0.3) {
      /* Perfect parry: the blow is knocked aside the instant it lands, the attacker is thrown open (arms wide, reeling back) and stunned,
         takes extra damage while open, and you can strike straight away (Nutty 2026-11-30). */
      this.parryT = g.now;
      if (g.dailyOn && g.dailyOn()) Dailies.add('parries');
      const t = g.attackerTarget(src);
      if (t) { const big = t.kind === 'boss' || (t.r || 0) >= 1, dur = big ? PARRY.stunBig : PARRY.stun;
        { const pdx = t.x - this.pos.x, pdz = t.z - this.pos.z, pdl = Math.hypot(pdx, pdz) || 1; g.damage(t, amount * PARRY.mul, { at: [t.x, t.y + t.h * 0.6, t.z], kx: pdx / pdl * 0.4, kz: pdz / pdl * 0.4, head: true, snare: dur, noBlood: true }); } /* (noBlood: steel met steel; the dark red flecks off a parry were the plain hit's blood, critic review 9) */ /* (shoved back about 0.4 m, not thrown: critic round 4) */
        if (this.openT && this.openT.size > 48) for (const [k, u] of this.openT) if (u < g.now) this.openT.delete(k);
        (this.openT || (this.openT = new Map())).set(t.kind === 'boss' ? 'B' : t.id, g.now + dur);
        if (g.parryOpen) g.parryOpen(t, dur); { const m = g.sim && g.sim.mobs && g.sim.mobs.get(t.id); if (m) m.atk = Math.max(m.atk || 0, dur + 0.55); } /* (critic review 32: after he recovers he does not swing again at once; his arms had flown up into a new wind-up by P+44) */
        { const dx = t.x - this.pos.x, dz = t.z - this.pos.z, dl = Math.hypot(dx, dz) || 1, k = Math.min(0.85, dl * 0.5); let cp = [this.pos.x + dx / dl * k, this.pos.y + 1.35, this.pos.z + dz / dl * k];
          if (g.fpNow && g.camera) { const cam = g.camera, fw = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion), up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion); const ray = new THREE.Vector3(0.04, 0.2, 0.5).unproject(cam).sub(cam.position).normalize(); let rl = 0.85; const org = cam.position.clone();
            const onBlade = () => { const rg = this.model && this.model.userData.rig, W = rg && rg.weapon, tl = W && W.userData._tipL; if (!W || !tl || wpB.shield) return; W.updateWorldMatrix(true, false); const h = new THREE.Vector3().setFromMatrixPosition(W.matrixWorld), mid = tl.clone().applyMatrix4(W.matrixWorld).sub(h).multiplyScalar(0.45).add(h).sub(cam.position), ml = mid.length(); if (ml > 0.2 && ml < 2 && mid.dot(fw.set(0, 0, -1).applyQuaternion(cam.quaternion)) > 0.1) { ray.copy(mid).divideScalar(ml); rl = ml; org.copy(cam.position); } }; onBlade(); /* (the touch point is on your own blade, a little under half way up it, wherever the guard has got to: about 55% across and 45% down the view once it is up) */
            cp = cam.position.clone().addScaledVector(ray, rl).toArray(); /* (critic review 8: the touch point on your guard; the attacker's blade is held on the same line for two frames, mobrig.js parryLock) */
            const tv = t.view || (t.kind !== 'boss' && g.views.mobs.get(t.id)); if (tv && tv.rig && t.kind !== 'boss') tv.rig.lockRay = { o: org, d: ray, live: onBlade }; } /* (through the eyes: where the blades meet in the picture, just above the middle of the view, critic round 4) */
          g.fx.parrySpark(cp, [-dz / dl, 0.25, dx / dl]); } /* (white-orange sparks where the blades meet, between you and the attacker: critic round 3) */ }
      /* (no ring: it read as an opaque cream band after every parry, critic round 4; the sparks where the blades meet carry it) */
      g.audio.play('clang', 1.2); g.audio.play('deflect', 1); this._pShake = g.now + 0.03; g._parryAt = g.now + 1e-4; /* (the shake and the view kick wait out the two contact frames: either would slide the attacker's blade off your guard in the picture; critic review 8) */
      this.fireCd = 0; this.meleeT = 0; this.hitStop = 0; /* (your weapon is free at once: the counter is yours) */
      if (g.flashScreen) g.flashScreen(0.18);
      g.ui.damageNumber(g.project(c), 'PARRY', 'crit');
    } else {
      /* A plain block: the weapon takes the blow. A shield stops it; a weapon turns most of it aside and you are rocked back a step. */
      g.fx.impact(c, [0.8, 0.85, 1]);
      g.audio.play('deflect', shieldB ? 0.5 : 0.7); if (!shieldB) g.audio.play('clang', 0.45);
      this.blockHit = (this.blockHit || 0) + 1;
      const fx0 = from || g.attackerPos && g.attackerPos(src);
      if (fx0) { const ax = this.pos.x - fx0[0], az = this.pos.z - (fx0.length > 2 ? fx0[2] : fx0[1]), al = Math.hypot(ax, az) || 1, push = shieldB ? 1.2 : 2.2; this.vel.x += ax / al * push; this.vel.z += az / al * push; }
      g.kick(0, -1, shieldB ? 0.01 : 0.018); g.shake(shieldB ? 0.05 : 0.09);
      if (!shieldB) { this.blockChip = amount * 0.2; return 'chip'; }
    }
    return true;
  }

  takeDamage(amount, src, from) {
    const g = this.game;
    if (!this.alive) return false;
    { const bl = this.tryBlock(amount, src, from); if (bl === 'chip') amount = this.blockChip; else if (bl) return false; } /* (a weapon guard lets a fifth of the blow through; a shield or a parry stops it all) */
    if (src === 'gv') { this.invulnUntil = 0; this.shield.until = 0; this.endEye(); } // the Gravity Gun's blast on the other duelist is lethal: nothing stops it
    if (this.invulnUntil && g.now < this.invulnUntil) return false;
    if (src !== 'gv' && this.rocks && this.rocks.n > 0 && this.rocks.fx.alive) {
      // Boulder Orbit: while the rocks circle you they take every incoming attack (Nutty 2026-11-13).
      if (g.now - (this.rockBlockT || 0) > 0.12) {
        this.rockBlockT = g.now;
        // Each rock stands ORBIT_BLOCKS blows, cracking a little more with each, then crumbles (Nutty 2026-11-13).
        const R = this.rocks, hit = R.fx.block(((q) => (q ? [q[0], 0, q[1]] : null))(from || g.attackerPos(src)), ORBIT_BLOCKS), c = (hit && hit.p) || [this.pos.x, this.pos.y + 1.2, this.pos.z];
        g.fx.dustBurst(c, 0.45); g.fx.impact(c, [0.75, 0.62, 0.48]); g.audio.play('deflect', 0.55); g.audio.play('earth', 0.25);
        if (hit && hit.broke) {
          R.n--; g.emitFx(['bo', R.n, ...c.map((q) => Math.round(q * 10))]); g.audio.play('quake', 0.6); g.audio.play('earth', 0.7); g.shake(0.3);
          if (g.player === this) g.ui.toast(R.n > 0 ? 'A rock shattered: ' + R.n + ' left' : 'Your last rock shattered', 'bad', 'orbit');
          if (R.n <= 0) { // the last one is gone: the cooldown starts, as if it had been thrown
            this.rocks = null;
            const key = Object.keys(this.cds).find((k) => this.cls[k] && this.cls[k].id === 'orbit');
            if (key) { const x = this.stats.ab.orbit; this.cds[key] = (g.duel ? DUEL.cd : this.cls[key].cd) * this.stats.cdr * this.stats.mast[key].cd * (x ? x.cd : 1); }
          }
        }
      }
      return false;
    }
    if (this.eyeOn()) {
      // Eye of the Storm: the wind turns the blow aside.
      if (g.now - (this.eyeT || 0) > 0.2) { this.eyeT = g.now; g.fx.impact([this.pos.x, this.pos.y + 1.2, this.pos.z], [0.8, 1, 0.9]); g.audio.play('deflect', 0.6); }
      /* Duel: the other fighter's shot is thrown back at them for half of what it would have done (Nutty 2026-11-19). A blow struck from
         arm's length is not a shot: that one is only turned aside. */
      if (src === 'pvp' && g.duel) {
        const foe = g.targets().find((q) => q.kind === 'player');
        if (foe && Math.hypot(foe.x - this.pos.x, foe.z - this.pos.z) > 4.5) {
          g.damage(foe, amount * 0.5 / DUEL.pvp, { at: [foe.x, foe.y + foe.h * 0.6, foe.z] });
          g.el.windDeflect([this.pos.x, this.pos.y + 1.2, this.pos.z]);
        }
      }
      return;
    }
    if (this === g.player) g._hurtAt = g.now; // achievements: last time a hit got through
    let dmg = amount * (1 - this.stats.armor);
    if (this.wardUntil > g.now) dmg *= 0.5; // an elemental power-up's ward
    if (this.shield.rock && this.shield.until > g.now) {
      // Rock Armor: nothing gets through while it stands, and every hit on it shocks the ground.
      g.fx.dustBurst([this.pos.x, this.pos.y + 1, this.pos.z], 0.3);
      if (g.now - (this.shockT || 0) > 0.45) {
        this.shockT = g.now;
        const c = [this.pos.x, this.pos.y, this.pos.z];
        g.el.armorShock(c);
        g.areaDamage(c, 4.5, 20 * this.stats.dmg, { kb: 14, freeze: 0.8, silentNum: true });
        g.audio.play('earth', 0.5);
        g.emitFx(['es', ...c.map(q10)]);
      }
      return false;
    }
    if (this.shield.until > g.now && this.shield.hp > 0) {
      dmg *= 0.7;
      const ab = Math.min(this.shield.hp, dmg);
      this.shield.hp -= ab;
      dmg -= ab;
      g.fx.dustBurst([this.pos.x, this.pos.y + 1, this.pos.z], 0.3);
      if (dmg <= 0) return false;
    }
    this.hp -= dmg;
    g.rumble(Math.min(1, 0.45 + dmg / 60), 170); /* being hit is felt too */
    this.hurtAt = g.now;
    g.ui.hurt(dmg / this.stats.maxHp, src);
    if (g.player === this && g.ui.hitDir) { const at = from || g.attackerPos(src); if (at && Math.hypot(at[0] - this.pos.x, at[1] - this.pos.z) > 0.3) g.ui.hitDir(at[0], at[1], dmg / this.stats.maxHp); } /* which way it came from */
    const dir = this.bleed(dmg);
    g.audio.play('hurt');
    // Stagger: a short stumble (slow feet, a shove back) and a camera jolt, so you feel the hit land.
    let k = Math.max(0.3, Math.min(1, dmg / 30));
    this.hitN = ((this.hitN | 0) + 1) % 1000; /* travels in presence ('hu'): the other players see you flinch */
    if (g.duel) {
      /* Duel (Nutty 2026-11-18): every hit must be felt, without stun-locking. A real hit checks your feet for about a third of a second, then
         you recover and move again; for 0.8 s after that further hits only nudge you. */
      k = Math.max(0.65, Math.min(1, dmg / (this.stats.maxHp * 0.03)));
      const fresh = g.now - (this.stagAt || -9) > 0.8;
      if (fresh) { this.stagAt = g.now; this.stagT = Math.max(this.stagT || 0, 0.24 + 0.14 * k); } else k *= 0.45;
      g.rumble && g.rumble(0.25 + 0.5 * k, 140);
    } else
    this.stagT = Math.max(this.stagT || 0, 0.14 + 0.12 * k);
    if (!this.swing && !this.board) { this.vel.x += dir[0] * 2.2 * k; this.vel.z += dir[2] * 2.2 * k; }
    this.pitch -= 0.02 * k; this.yaw += (Math.random() - 0.5) * 0.04 * k;
    g.shake(Math.max(0.3 * k, Math.min(0.5, dmg / 40)));
    if (this.hp <= 0) this.die();
    return true;
  }

  clearStatus() { this.frozenUntil = this.slowUntil = this.thawImmune = 0; this.knock = null; this.game.ui.frost(0); }

  // Duel Arena: what the other fighter's hit does besides damage (sim 'a' event, src 'pvp').
  // sl: slow secs, fz: freeze secs, lk: ice block secs, kx/kz: shove (m/s), ln: launch speed. Same effects as on mobs in a run.
  takeStatus({ sl = 0, fz = 0, lk = 0, kx = 0, kz = 0, ln = 0 }) {
    const g = this.game, now = g.now;
    if (!this.alive) return;
    if (sl) this.slowUntil = Math.max(this.slowUntil || 0, now + Math.min(sl, DUEL.slowMax));
    const stun = Math.max(fz, lk);
    if (stun >= 0.25 && now >= (this.thawImmune || 0) && !(this.frozenUntil > now)) {
      const dur = Math.min(stun, DUEL.freezeMax);
      this.frozenUntil = now + dur; this.thawImmune = now + dur + DUEL.thawImmune; // no chain-freezing: a short grace after the thaw
      this.dash = null; this.dashDmg = 0; this.meleePending = 0; this.jet.on = false; if (this.swing) this.endSwing(false);
      if (dur >= 1) { // a real ice block, seen by both fighters; a short freeze is only a stun
        const r = 0.55 * DUEL.size, h = 1.85 * DUEL.size;
        g.el.encase(this, r, h, dur);
        g.emitFx(['ic', 'P:' + g.party.myId, q10(r), q10(h), q10(dur)]);
        g.audio.play('ice_big', 0.7);
      }
      g.ui.frost(dur);
    }
    if (kx || kz) { const m = Math.hypot(kx, kz), k = m > 14 ? 14 / m : 1; this.knock = { x: kx * k, z: kz * k }; }
    if (ln) { this.vel.y = Math.max(this.vel.y, Math.min(ln, 14)); this.onGround = false; }
  }

  // Every hit draws blood: a spray out of the back (away from whatever is in front of you), a splat on the ground,
  // and on your own screen a splatter; everyone else sees the spray on your character.
  bleed(dmg) {
    const g = this.game;
    const k = Math.max(0.3, Math.min(1.6, (dmg / this.stats.maxHp) * 5));
    const dir = [-Math.sin(this.yaw) + (Math.random() - 0.5) * 0.6, 0, -Math.cos(this.yaw) + (Math.random() - 0.5) * 0.6];
    const c = this.chest(), S = g.duel ? DUEL.size : 1;
    const p = [c[0], this.pos.y + (c[1] - this.pos.y - 0.1) * S, c[2]];
    g.fx.playerBlood(p, dir, k);
    if (g.settings.hudBlood === true) g.ui.bloodSplat(k); // screen splatter is opt-in: it gets in the way of aiming
    g.emitFx(['bld', q10(p[0]), q10(p[1]), q10(p[2]), Math.round(dir[0] * 100), 0, Math.round(dir[2] * 100), Math.round(k * 10)]);
    return dir;
  }

  heal(amount) {
    if (!this.alive) return;
    this.hp = Math.min(this.stats.maxHp, this.hp + amount);
  }

  die() {
    if (this.fodAim) { this.fodAim.mark.end(); this.fodAim = null; }
    if (this.blinkAim) { this.blinkAim.mark.end(); this.blinkAim = null; } if (this.blinkBack) { this.blinkBack.mark.end(); this.blinkBack = null; } // Blink's circles go with you
    const g = this.game;
    this.hp = 0;
    this.alive = false;
    this.bowDraw = 0; this.bowHold = 0; // a dropped bow is not held drawn
    this.dismountBoard();
    this.dash = null; this.swing = null;
    this.clearStatus();
    this.endEye();
    this.deaths = (this.deaths || 0) + 1;
    if (this.fireRing) this.fireRing.visible = false;
    g.audio.play('death');
    const canRespawn = this.beds > 0 && g.phase !== 'demon';
    if (this.stats.phoenix > this.phoenixUsed && g.phase !== 'demon') {
      this.phoenixUsed++;
      this.freeRise = true;
      this.deadT = 2;
      g.ui.toast('Phoenix Feather. You rise from the ashes…', 'good');
    } else if (this.revives > 0 && g.phase !== 'demon') {
      // Second Wind (retired perk): get back up once without spending a revive.
      this.revives--;
      this.freeRise = true;
      this.deadT = 2.5;
      g.ui.toast('Second Wind. You rise again…', 'good');
    } else if (canRespawn) {
      this.deadT = 3;
      g.ui.toast('You went down. Getting back up…', 'bad');
    } else {
      this.out = true;
      if (!['over', 'win', 'lobby'].includes(g.phase) && !g.duel) g.ui.toast(g.phase === 'demon' ? 'She found you.' : 'No revives left.', 'bad');
    }
    g.emitFx(['die']);
  }

  // Fresh fighter for a duel (also a rematch): full health, no power-ups, no revives, nothing carried over.
  resetDuel() {
    const g = this.game;
    this.blessings = []; this.powerups = []; this.wrx = {}; this.forgeDmg = 0; this.elemPending = 0; this.cratesOpened = 0;
    this.beds = 0; this.revives = 0; this.phoenixUsed = 0; this.bedPos = null;
    this.alive = true; this.out = false; this.deadT = 0; this.freeRise = false;
    this.stats = this.baseStats();
    this.hp = this.stats.maxHp;
    this.cds = { q: 0, r: 0, e: 0, d: 0 }; this.wardUntil = 0;
    this.shield = { until: 0, hp: 0 };
    if (this.armorFx) { this.armorFx.end(); this.armorFx = null; }
    this.endEye();
    this.clearStatus();
    if (this.turret) { this.turret.dispose(); this.turret = null; }
    this.staffCd = 0; this.gravPull = null; this.swingCd = 0; this.jet.on = false; this.jet.fuel = JET.fuel; this.wing.stam = WING.stam; this.wing.soar = false;
    this.dash = null; this.swing = null; this.fireCd = 0; this.reloadT = 0; this.heat = 0; this.bowDraw = 0; this.bowNock = 0; this.bowHold = 0;
    this.ammo = this.weapons.map((w) => WEAPON_BY_ID[w].mag || 0);
    this.cur = Math.max(0, this.weapons.findIndex((w) => WEAPON_BY_ID[w] && WEAPON_BY_ID[w].kind !== 'gear')); this.model.userData.setWeapon(this.heldId());
    this.xp = 0; this.level = 0; this.xpNeed = XP.need(0); this.kills = 0; this.damageDealt = 0; this.deaths = 0;
    this.orbitT = 0; this.auraT = 0; this.orbitHit.clear();
    if (this.orbitGroup) { g.scene.remove(this.orbitGroup); this.orbitGroup = null; }
    this.invulnUntil = 0;
    this.dismountBoard();
  }

  respawn() {
    const g = this.game;
    if (this.freeRise) this.freeRise = false; else this.beds--;
    // A revive: you get back up where you fell (Nutty 2026-11-13), not back at camp.
    const hp = g.horde && g.hordeRespawn ? g.hordeRespawn(this.pos.x, this.pos.z) : null; /* Horde: at one of the map's spawn points, never the spot you died on (Nutty 2026-11-19) */
    if (hp) this.placeAt(hp[0], hp[1]); else this.placeAt(this.pos.x, this.pos.z);
    this.alive = true;
    this.hp = this.stats.maxHp;
    this.invulnUntil = g.now + 5; // grace so a respawn in the middle of the horde does not end the run at once
    this.rearm();
    g.request('clear', [Math.round(this.pos.x), Math.round(this.pos.z)]);
    g.fx.shockwave([this.pos.x, this.pos.y, this.pos.z], 4, 0xffe0a0, 0.6);
    g.ui.toast(this.beds ? 'Revived. Revives left: ' + this.beds : 'Revived. That was your last one.', this.beds ? 'good' : 'bad');
  }

  revive(frac = 0.6) {
    this.alive = true;
    this.out = false;
    this.hp = Math.max(1, this.stats.maxHp * frac);
    this.rearm();
  }

  /* Back on your feet: nothing left over from the moment you fell may stop the weapons working (Nutty 2026-11-18: after a Horde revive
     the weapons could not be used). Durability and ammo are kept exactly as they were. */
  rearm() {
    this.deadT = 0; this.fireCd = 0; this.reloadT = 0; this.spinT = 0; this.meleeT = 0; this.meleePending = 0; this.castT = 0;
    this.bowDraw = 0; this.bowNock = 0; this.bowHold = 0; this.dash = null; this.swing = null; this.frozenUntil = 0;
    if (this.block) this.block.on = false; this.blocking = false;
    this.clearStatus();
    const w = WEAPON_BY_ID[this.weapons[this.cur]];
    if (!w || w.kind === 'gear' || this.broken(this.cur)) { const n = this.weapons.findIndex((id, i) => WEAPON_BY_ID[id] && WEAPON_BY_ID[id].kind !== 'gear' && !this.broken(i)); if (n >= 0) { this.cur = n; this.fists = false; } }
    for (let i = 0; i < this.weapons.length; i++) { const x = WEAPON_BY_ID[this.weapons[i]]; if (x && x.kind === 'gun' && !(this.ammo[i] > 0)) this.ammo[i] = this.magOf ? this.magOf(x) : x.mag || 0; }
    this.model.userData.setWeapon(this.heldId());
  }

  presence() {
    const wp = this.weapon;
    return {
      p: [q10(this.pos.x), q10(this.pos.y), q10(this.pos.z)], ry: Math.round(this.yaw * 100), pt: Math.round(this.pitch * 100),
      hp: Math.round(this.hp), mh: Math.round(this.stats.maxHp), al: this.alive ? 1 : 0, out: this.out ? 1 : 0, bt: this.btHold ? 1 : 0,
      hu: this.hitN | 0, wi: this.fists ? 9 : this.cur, sp: Math.round(this.speedNow * 10), ml: this.meleeT > 0 ? 1 : 0, mv: this.meleeMove | 0, gn: wp.bow ? (this.bowNock <= 0 ? 1 : 0) : wp.kind === 'gun' && this.reloadT <= 0 ? 1 : 0,
      ct: this.castT > 0 ? 1 : 0, bk: this.blocking ? (this.game.now - (this.parryT ?? -9) < 0.36 ? 2 : 1) : 0, hd: this.cloud && this.cloud.until > this.game.now ? 1 : 0, sn: Math.round((this.spinK || 0) * 100), sb: this.board ? 700 + Math.round(this.board.h * 100) : 0, sl: this.board ? Math.round(this.board.lean * 100) : 0, sx: this.board ? packBoard(this.board) : 0, pc: this.pc, k: this.totalKills, sh: this.shield.until > this.game.now ? 1 : 0,
      jp: this.jetEquipped() ? (this.jet.level > 0.1 ? 2 : 1) : this.hasGear('wings') ? (this.wing.soar ? 4 : this.game.now - this.wing.flapT < 0.45 ? 5 : 3) : 0,
      dr: this.drone && this.alive ? (this.drone.firing ? 2 : 1) : 0,
      tr: this.turret ? [q10(this.turret.obj.position.x), q10(this.turret.obj.position.y), q10(this.turret.obj.position.z), Math.round(this.yaw * 100)] : 0,
      sw: this.swing && this.alive ? [q10(this.swing.a.x), q10(this.swing.a.y), q10(this.swing.a.z)] : 0,
      ey: wp.eyes && this.alive ? (this.game.now - (this.lastShot || -9) < 0.12 ? 2 : 1) : 0,
      ob: this.alive ? this.stats.orbit : 0, au: this.alive ? this.stats.aura : 0,
    };
  }

  dispose() { this.game.scene.remove(this.model); if (this.orbitGroup) this.game.scene.remove(this.orbitGroup); if (this.fireRing) this.game.scene.remove(this.fireRing); if (this.drone) this.drone.dispose(); if (this.turret) this.turret.dispose(); }
}
