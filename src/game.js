// Game orchestrator: renderer, parties/lobby, the per-frame loop, networking
// sync, combat helpers, events, HUD feeding and round flow.
import { plasmaBody } from './plasmashot.js';
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { FX } from './fx.js';
import { Gore } from './gore.js';
import { Elements } from './elements.js';
import { World } from './world.js';
import { LocalPlayer, flashSize } from './player.js';
import { HostSim, THERMES } from './sim.js';
import { RemotePlayerView, MobView, BossView, DemonView, NpcView } from './views.js';
import * as Vault from './vault.js';
import { assetsReady, whenAssets } from './assets.js';
import { spawnDragon } from './dragon.js';
import { spawnGolem } from './golem.js';
import { spawnPolaris } from './polaris.js';
import { classWith, FLAME, MOB_ARM_IDS, POWERUP_BY_ID } from './data.js';
import { stoneMat } from './props.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { igniteFx } from './flameweapon.js';
import { canForge, CHEST_RARITY, chestTier, CONFIG, CLASSES, CLASS_BY_ID, WEAPONS, WEAPON_BY_ID, BIOMES, BOSSES, NPCS, BLESSINGS, POWERUPS, ELEMENTS, CRATE_POOL, AB_PU_BY_AB, DUEL, DUEL_BIOMES, GRAV, HEAL, DUEL_PICKS, puInfo, levelOffer, rerollOffer, XP, MOB_TYPES, MOBS, stageIdx, STAGE_POOL, bossIdx, seedFlags, MINI, ELITE, TIER, loadoutFull, zoneOf , HORDE, NO_CLASS, AB_CLASS, AB_BY_ID, mixClass, elemsOf, puOk, loadoutFull as loadoutFull3 } from './data.js';
import { SoloParty, RoomParty, RoomLobby, BCParty, BCLobby, PeerParty, getRoom, makeCode, PeerSlotLobby } from './net.js';
import { Audio } from './audio.js';
import { MenuScene } from './menu.js';
import { Intro, PressStart } from './intro.js';
import { kbLogical } from './controls.js';
import { setWeaponEnv, boltProto } from './weapons.js';
import { ScopeView, CAM_LEAD, scopeZoomFov, RETICLES } from './scope.js';
import { moveOf, samplePose, sampleCam } from './meleemoves.js';
import { launchArrow, longbowPick } from './longbow.js';
import { Governor, PERF } from './perf.js';
import { CHAR_BY_ID, CHARACTERS } from './characters.js';
import { validSkin, DEFAULT_SKIN, skinUnlocked, skinOf } from './skins.js';
import { mulberry32 } from './rng.js';
import { warmMobs, makeMobRig, hitMat, MOB_LOOKS } from './mobrig.js';
import { lodWarm, lodStep } from './lod.js';
import { setAniso } from './aniso.js';
import { ContactShadows } from './contact.js';
import { PadInput, KeyPad, connectedPads } from './pad.js';
import { LocalParty, makeLocalHub } from './net.js';
import { Profile } from './profile.js';
import { AllyTags } from './allytags.js';
import { HealthPickups } from './pickups.js';
import { Unlocks, charUnlocked, gearUnlocked, speedUnlocked } from './unlocks.js';
import { buildStalls, updateStalls } from './hordeshops.js';
import { puIconURL } from './puicons.js';
import { installFog, SUN_OFFSET, SUN_GAIN, buildComposer, applyBiomeLook, healNormals } from './look.js';
import { ART, installArt, artFrame } from './artstyle.js'; // ?art=a|b|c art-direction prototypes (off by default)
import { installBake, Bake } from './bake.js';
import { addPP, runReward } from './meta.js';
import { Bot } from './bot.js';
import { Dailies } from './dailies.js';
import { Ach } from './achievements.js';
import { ChestFx } from './chest.js';
import { MutatorFx } from './mufx.js';
import { MU, MU_MASK, muList, muOn, JACKPOT, PINATA, NECRO, LOWGRAV, BIG_HEAD, JACKPOT_EVERY, BULLET_TIME, DRUNK, DRUNK_DMG } from './mutators.js';
/* fps, critic review 47 (round 48): three.js Skeleton.update multiplies each bone into a shared Matrix4 and copies it out; in this Chrome that wrote a fresh
   heap number for every element, about 10 MB of garbage a second in a fight (two passes a frame: the view and the shadows). The same product, written straight
   into the bone array from plain locals, makes none; the numbers are identical. */
{ const P = THREE.Skeleton.prototype; P.update = function () { const B = this.bones, I = this.boneInverses, M = this.boneMatrices; for (let i = 0, n = B.length; i < n; i++) { const b = I[i].elements, o = i * 16; if (!B[i]) { for (let k = 0; k < 16; k++) M[o + k] = b[k]; continue; } const a = B[i].matrixWorld.elements;
  const a11 = a[0], a12 = a[4], a13 = a[8], a14 = a[12], a21 = a[1], a22 = a[5], a23 = a[9], a24 = a[13], a31 = a[2], a32 = a[6], a33 = a[10], a34 = a[14], a41 = a[3], a42 = a[7], a43 = a[11], a44 = a[15];
  for (let c = 0; c < 16; c += 4) { const b1 = b[c], b2 = b[c + 1], b3 = b[c + 2], b4 = b[c + 3]; M[o + c] = a11 * b1 + a12 * b2 + a13 * b3 + a14 * b4; M[o + c + 1] = a21 * b1 + a22 * b2 + a23 * b3 + a24 * b4; M[o + c + 2] = a31 * b1 + a32 * b2 + a33 * b3 + a34 * b4; M[o + c + 3] = a41 * b1 + a42 * b2 + a43 * b3 + a44 * b4; } }
  if (this.boneTexture !== null) this.boneTexture.needsUpdate = true; }; }
/* (and a see-through, two-sided flat sheet (health bars, ground decals, blood planes) was drawn back face then front face, its material flagged for a new shader
   each time: twice a frame per sheet, a fresh program key string each. A flat sheet cannot cover itself, so one pass draws it the same.) */
const FLAT = { PlaneGeometry: 1, CircleGeometry: 1, RingGeometry: 1 }, onePass = (o) => { const m = o.material, geo = o.geometry; if (o.isMesh && m && !Array.isArray(m) && m.transparent && m.side === THREE.DoubleSide && !m.forceSinglePass && geo && FLAT[geo.type]) m.forceSinglePass = true; };
THREE.Mesh.prototype.onBeforeRender = function () { onePass(this); };
const onePassAll = (sc) => { if (sc && sc.traverse) sc.traverse(onePass); }; /* (and before any shader warm-up, so the one-pass shaders are the ones built ahead: built first at a sheet's first draw it cost 200 ms) */

const QUALITY = { low: 0, medium: 1, high: 2 };
// Shared by both couch seats so they always run at the same speed.
const SPEED = { n: 1 };
const SPLIT_SCALE = 0.8; // starting resolution scale for each couch seat
const TARGET_HOLD = 0; /* (critic review 20: no frame where a struck body stands still; it reacts on the frame of contact. Was 2) */ // first person: frames a struck body is held still (the blow's frame and the next, when it shows) before it reacts (critic review 14)
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(); const BODY_SEEN = 5; const BODY_MAX = 2; /* (bodies down and not yet sinking within 4.5 m; past that the oldest that has landed goes straight into the ground. A sinking one takes 0.9 s, so about 5 are seen at most) */
const LIE_MAX = 2; // bodies lying still near the player at once (critic review 11), the longest-lying sinks first
const q10 = (v) => Math.round(v * 10);
// Settings are shared by the device; everything else (records, skins, last loadout) belongs to the signed-in profile.
const devKey = (k) => /settings$/.test(k);
const LS = {
  get(k, d) { try { const v = devKey(k) ? localStorage.getItem('perfectrun.' + k) : Profile.get('perfectrun.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { if (devKey(k)) localStorage.setItem('perfectrun.' + k, JSON.stringify(v)); else Profile.set('perfectrun.' + k, JSON.stringify(v)); } catch {} },
};

// A kill pays whole coins. With 1 PC a kill, +30% PC must still count: 1.3 pays 1, and a second coin 3 times in 10.
const pcRoll = (v) => Math.floor(v) + (Math.random() < v - Math.floor(v) ? 1 : 0);

const _grA = new THREE.Vector3(), _grB = new THREE.Vector3();
export class Game {
  // opts: { root (this seat's DOM), seat (1 | 2), pad (gamepad index | 'any' | null), spawnSeat (couch co-op) }
  constructor(canvas, UIClass, opts = {}) {
    this.canvas = canvas;
    this.opts = opts;
    this.UIClass = UIClass;
    this.seat = opts.seat || 1;
    this.root = opts.root || canvas.parentElement;
    this.keyboard = this.seat === 1;
    this.isBot = !!opts.bot; // the CPU opponent: a hidden second game that plays by itself
    this.headless = this.isBot;
    this.bot = null; this.brain = null; this.duelMode = false; this.autoplay = false;
    this.pad = opts.pad === 'kb' ? new KeyPad() : new PadInput(opts.pad === undefined ? 'any' : opts.pad);
    this.hitSrc = new Map();
    this.hitInfo = new Map(); // mob id -> { head, wk } of the player's last hit on it, for the Daily Challenges
    this.settings = Object.assign({ quality: 'high', sens: 1, vol: 0.6, name: this.seat === 2 ? 'Player 2' : 'Runner' + Math.floor(Math.random() * 900 + 100), fps: false, roundLen: 10, hard: false, speed: 1, view: 'third', layout: 'ds', sensAds: 1, invertY: false, music: true, musicVol: 1, sfx: true, fov: 70, shake: true, gore: true, fpsCap: 0, dmgNums: true, mu: 0 }, LS.get(this.lsKey('settings'), {}));
    if (this.seat === 1 && !this.isBot && Profile.playName()) this.settings.name = Profile.playName(); // signed-in players play under their profile name
    this.settings.roundLen = this.settings.roundLen === 0 ? 0 : 10; // 10-minute rounds, or 0 = Endless (Nutty 2026-11-05)
    if (this.isBot) Object.assign(this.settings, { name: 'CPU', vol: 0, view: 'first' });
    // Couch co-op runs two full renderers on one screen: each seat is capped at medium quality and
    // starts at a lower resolution scale that the adaptive logic in trackPerf raises when there is headroom.
    this.split = document.body.classList.contains('split');
    this.q = Math.min(QUALITY[this.settings.quality] ?? 2, this.split ? 1 : 2);
    this.pixelScale = this.split ? SPLIT_SCALE : 1;
    if (this.isBot) this.q = 0; // never drawn, so no effects budget
    this.menuFlip = this.seat === 2; // the two seats draw their menu backdrops on alternate frames
    this.now = 0;
    this.mode = 'menu';
    this.audio = new Audio();
    this.applySettings();
    this.initRenderer();
    this.initScene();
    this.input = { keys: new Set(), pressed: new Set(), dx: 0, dy: 0, mouseDown: false, mouseClicked: false, rightClicked: false, aimHeld: false, wheel: 0 };
    this.initInput();
    this.menu = new MenuScene(this);
    for (const ms of [1500, 5000, 12000]) setTimeout(() => { try { if (this.menu && this.menu.scene) healNormals(this.menu.scene); } catch {} }, ms);
    this.records = LS.get('records', { runs: 0, wins: 0, bestRound: 0, bestKills: 0, totalKills: 0 }); // before the UI: its title screen shows them
    this.ui = new UIClass(this);
    this.allyTags = new AllyTags(this);
    this.pickups = new HealthPickups(this);
    this.chests = new ChestFx(this);
    if (!this.isBot) this.gov = new Governor(this); // holds 60+ fps by stepping quality tiers (perf.js)
    this.onResize();
    this.views = { players: new Map(), mobs: new Map(), npcs: new Map(), boss: null, demon: null, dying: [] };
    this.mobHi = 0; this.mobHiOk = false;
    this.hits = []; this.hitSeq = 0;
    this.reqs = []; this.reqSeq = 0;
    this.fxOut = []; this.fxSeq = 0;
    this.lastEv = 0; this.epoch = null;
    this.remoteFxSeen = new Map();
    this.timers = [];
    this.shakeAmt = 0;
    this.frameTimes = [];
    this.aim = { origin: new THREE.Vector3(), dir: new THREE.Vector3(0, 0, 1), point: new THREE.Vector3() };
    this.transport = null;
    this.detectTransport();
    this.clock = new THREE.Clock();
    this.renderer.setAnimationLoop(() => this.frame());
    /* A tab that is hidden gets no animation frames, so a host who looked away (a fallen player spectating, for one) froze the game for
       everybody (Nutty 2026-11-18). While hidden in an online game the simulation is driven by a worker's clock instead, without drawing. */
    if (this.seat !== 2) {
      const bg = () => {
        if (!document.hidden || this.mode !== 'game' || !this.party || this.party.kind === 'solo' || this.party.kind === 'local' || this.bot) return;
        try {
          const el = Math.min(1.5, this.clock.getDelta()), k = Math.max(1, Math.ceil(el / 0.05)), dt = el / k;
          for (let i = 0; i < k; i++) { this.now += dt; this.input.pressed.clear(); this.input.dx = this.input.dy = 0; this.input.mouseClicked = false; this.input.rightClicked = false; this.input.wheel = 0; this.gameFrame(dt, true); }
        } catch (e) { console.warn('background tick', e); }
      };
      let viaWorker = false;
      try {
        const w = new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 33);'], { type: 'text/javascript' })));
        w.onmessage = bg; w.onerror = () => { if (!this._bgI) this._bgI = setInterval(bg, 250); }; viaWorker = true;
      } catch { /* no workers here: fall back to a timer (the browser slows it to about once a second, the loop above catches up) */ }
      if (!viaWorker) this._bgI = setInterval(bg, 250);
    }
  }

  // ---------------- setup ----------------
  initRenderer() {
    installFog();
    installBake(); // the map's own shadows are worked out once per stage (bake.js)
    if (ART) installArt();
    const r = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: this.q >= 1, powerPreference: 'high-performance' });
    { const c0 = r.compile.bind(r); r.compile = (sc, ...a) => { onePassAll(sc); return c0(sc, ...a); }; if (r.compileAsync) { const c1 = r.compileAsync.bind(r); r.compileAsync = (sc, ...a) => { onePassAll(sc); return c1(sc, ...a); }; } }
    r.setPixelRatio(Math.min(window.devicePixelRatio, this.q === 2 ? 1.75 : this.q === 1 ? 1.25 : 0.85));
    r.setSize(this.vw(), this.vh(), false); // false: CSS keeps the canvas at 100%, so it fills any later window size
    r.outputColorSpace = THREE.SRGBColorSpace;
    try { setAniso(Math.max(8, Math.min(16, r.capabilities.getMaxAnisotropy() || 8))); } catch (e) { /* keep the old filtering */ }
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.1;
    r.shadowMap.enabled = this.q >= 1;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer = r;
    this.basePixelRatio = r.getPixelRatio();
    if (this.pixelScale !== 1) r.setPixelRatio(this.basePixelRatio * this.pixelScale);
    const pm = new THREE.PMREMGenerator(r);
    this.envTex = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.resizeHandler = () => this.onResize();
    setWeaponEnv(this.envTex);
    window.addEventListener('resize', this.resizeHandler);
  }

  initScene() {
    this.scene = new THREE.Scene();
    this.scene.environment = this.envTex;
    this.scene.environmentIntensity = 0.35;
    this.camera = new THREE.PerspectiveCamera(70, this.vw() / this.vh(), 0.1, 1500);
    this.sun = new THREE.DirectionalLight(0xffffff, 2);
    this.sun.castShadow = this.q >= 1;
    const sz = this.q === 2 ? 2048 : 1024; // (the governor raises it to 4096 on the top tier, perf.js)
    this.sun.shadow.mapSize.set(sz, sz);
    const sc = this.sun.shadow.camera;
    sc.left = -45; sc.right = 45; sc.top = 45; sc.bottom = -45; sc.near = 1; sc.far = 200;
    this.sun.shadow.bias = -0.0003;
    this.sun.shadow.normalBias = 0.05;
    this.scene.add(this.sun, this.sun.target);
    this.bake = new Bake(this); // whole-map sun shadows and sky shade, made once when a stage is built
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 0.8);
    this.scene.add(this.hemi);
    this.scene.fog = new THREE.FogExp2(0x333344, 0.012);
    this.fx = new FX(this.scene, this.camera, this.q);
    this.gore = new Gore(this); /* heads and limbs come off (gore.js; Settings > Gore) */
    this.contact = new ContactShadows(this.scene); // the soft patch under every body the sun's shadow map cannot reach
    this.muFx = new MutatorFx(this);
    this.el = new Elements(this.fx, this.scene);
    this.el.block = (x, z, r, top, sec, soft) => { if (this.world) this.world.addTemp(x, z, r, top, sec, soft); };
    this.el.wall = (x, y, z) => !!this.world && this.world.wallAt(x, y, z); // enemy shots stop dead at a wall a player raised
    this.el.solid = (x, y, z) => !!this.world && this.world.solidPoint(x, y, z);
    this.el.solidv = (p) => !!this.world && this.world.solidMove(p); // swept from where the projectile last was // enemy shots and element projectiles stop at props
    this.setupComposer();
    this.onResize();
  }

  setupComposer() {
    if (this.q === 0) { this.composer = null; return; }
    // Scene target is multisampled and a grade pass (vignette, saturation) runs before tone mapping: see look.js.
    this.composer = buildComposer(this, { EffectComposer, RenderPass, UnrealBloomPass });
  }

  showPressStart() { if (this.ps || this.seat === 2 || this.headless) return; try { this.ps = new PressStart(this); } catch (e) { console.warn('press start', e); this.ps = null; } }
  startIntro() { if (this.intro || this.seat === 2 || this.headless) return; if (this.ps) this.ps.remove(); try { this.intro = new Intro(this); this.introAuto = true; } catch (e) { console.warn('intro', e); this.intro = null; } }
  onResize() {
    this._pvs = null;
    const w = this.vw(), h = this.vh();
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.composer) {
      this.composer.setSize(w, h);
      const pr = this.renderer.getPixelRatio(), dv = (this.gov && this.gov.bloomDiv) || 2;
      if (this.bloom) this.bloom.setSize((w * pr * 2) / dv, (h * pr * 2) / dv); // bloom's first mip works at 1/dv of the screen
    }
    if (this.menu) this.menu.onResize(w, h);
    if (this.intro) this.intro.onResize(w, h);
    const px = (h * this.renderer.getPixelRatio()) / (2 * Math.tan((this.camera.fov * Math.PI) / 360));
    this.fx.setScale(px);
    if (this.menu) this.menu.fx.setScale(px);
    if (this.ui && this.ui.fitScreen) requestAnimationFrame(() => this.ui.fitScreen());
  }

  lsKey(k) { return this.isBot ? 'bot.' + k : this.seat === 2 ? 'p2.' + k : k; }
  /* (round 47: the size comes from a ResizeObserver, not from clientWidth: read straight after the HUD had changed, clientWidth laid the whole page out again while the frame waited, 17 ms) */
  _vwObs() { if (this._roS !== undefined) return; this._roS = null; if (!window.ResizeObserver || !this.root) return; try { this._ro = new ResizeObserver((es) => { const r = es[es.length - 1].contentRect; this._roS = [r.width, r.height]; }); this._ro.observe(this.root); } catch (e) {} }
  vw() { this._vwObs(); return (this._roS && this._roS[0]) || this.root.clientWidth || window.innerWidth; }
  vh() { this._vwObs(); return (this._roS && this._roS[1]) || this.root.clientHeight || window.innerHeight; }
  /* the view size for per-frame work, read at most once a second (and again after a resize): clientWidth right after the HUD changed forces a page layout, 0.37 ms a frame in a fight (critic review 11) */
  viewWH() { const t = performance.now(); if (!this._pvs || t - this._pvs[2] > 1000) this._pvs = [this.vw(), this.vh(), t]; return this._pvs; }
  // Gameplay input counts as live with the mouse locked, or a controller in use.
  // The couch's second seat has no pointer to lock: it stays live until its own menu button is pressed,
  // instead of popping a menu over half the screen whenever the controller sits idle for a few seconds.
  inputLive() { return !!this.brain || document.pointerLockElement === this.canvas || (this.seat === 2 ? !this.padPaused : this.pad.active && !this.padPaused); }

  // While the Settings screen is open (draft), changes are tried out live but only stored by its Save button.
  saveSettings(force) {
    if (this.draft && !force) this.draftDirty = true;
    else { LS.set(this.lsKey('settings'), this.settings); if (this.ui && !this.draft) this.ui.setSaved = null; }
    this.applySettings();
  }
  storeSettings(obj) { LS.set(this.lsKey('settings'), obj || this.settings); }
  // Switch graphics quality on the spot: shadows, bloom and anti-aliasing, effects budget, resolution and the
  // frame-rate governor's ceiling all change without a reload. A stage already built keeps its terrain and prop
  // detail until the next round is built.
  setQuality(name) {
    if (name) this.settings.quality = name;
    const q = this.isBot ? 0 : Math.min(QUALITY[this.settings.quality] ?? 2, this.split ? 1 : 2);
    if (q === this.q) return false;
    this.q = q;
    const r = this.renderer, sh = q >= 1;
    r.shadowMap.enabled = sh;
    this.sun.castShadow = sh;
    if (this.bake) this.bake.enable(sh);
    const sz = q === 2 ? 2048 : 1024;
    this.sun.shadow.mapSize.set(sz, sz);
    if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; }
    r.shadowMap.needsUpdate = true;
    try { if (this.composer) this.composer.dispose(); } catch {}
    this.composer = null; this.bloom = null;
    this.setupComposer();
    this.fx.q = q;
    if (this.world) this.world.quality = q;
    const scenes = [this.scene];
    if (this.menu) {
      this.menu.fx.q = q;
      if (this.menu.scene) scenes.push(this.menu.scene);
      for (const sc of scenes) sc.traverse((o) => { if (o.isDirectionalLight && o !== this.sun && o.shadow && o.userData.wasCaster === undefined) o.userData.wasCaster = true; });
      if (this.menu.scene) this.menu.scene.traverse((o) => { if (o.isDirectionalLight && o.userData.wasCaster) o.castShadow = sh; });
    }
    for (const sc of scenes) sc.traverse((o) => { const m = o.material; if (!m) return; if (Array.isArray(m)) m.forEach((x) => (x.needsUpdate = true)); else m.needsUpdate = true; });
    if (this.gov) { this.gov.bloomDiv = undefined; this.gov.samples = []; this.gov.winT = 0; this.gov.apply(this.gov.startTier()); }
    else { this.basePixelRatio = Math.min(window.devicePixelRatio, q === 2 ? 1.75 : q === 1 ? 1.25 : 0.85); r.setPixelRatio(this.basePixelRatio * this.pixelScale); }
    try { if (this.world && this.world.biome) applyBiomeLook(this, this.world.biome); } catch {}
    this.onResize();
    return true;
  }
  // Everything in Settings that takes effect at once (graphics quality goes through setQuality).
  applySettings() {
    const S = this.settings;
    this.audio.setVolume(this.seat === 2 ? 0 : S.vol);
    this.audio.setMusicVolume(S.music === false ? 0 : S.musicVol ?? 1);
    this.audio.sfxOn = S.sfx !== false;
    if (this.ui && this.ui.refreshHints) this.ui.refreshHints(); // button labels everywhere follow the layout
  }

  // A controller that plugs in names its layout for the prompts, until the player picks one in Settings.
  detectLayout(pad) {
    const S = this.settings;
    if (S.layoutChosen || !pad) return;
    const id = String(pad.id || '').toLowerCase();
    const L = /045e|xbox|xinput|microsoft/.test(id) ? 'xbox' : /054c|sony|dualshock|dualsense|playstation|wireless controller/.test(id) ? 'ds' : null;
    if (L && L !== S.layout) { S.layout = L; this.saveSettings(); this.applySettings(); if (this.ui) this.ui.toast((L === 'ds' ? 'PlayStation' : 'Xbox') + ' controller detected: prompts now show its buttons', ''); }
  }

  initInput() {
    const I = this.input;
    window.addEventListener('gamepadconnected', (e) => this.detectLayout(e.gamepad));
    window.addEventListener('pagehide', () => this.stashRejoin()); /* closing the tab mid-match: you can come back to it */
    for (const pd of connectedPads()) this.detectLayout(pd);
    if (!this.keyboard) return; // the second couch seat plays on a controller only
    window.addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
      if (this.couch && this.couch.pad.reserved && this.couch.pad.reserved.has(e.code)) return; // player 2's keyboard keys
      if (e.code === 'F11' || (e.code === 'Enter' && e.altKey)) { e.preventDefault(); this.ui.toggleFullscreen(); return; }
      const code = this.mode === 'game' ? kbLogical(e.code) : e.code; // the player's remapped keys (Controls screen)
      if (code === 'Tab') { e.preventDefault(); if (this.mode === 'game') this.ui.board(true); return; } /* hold Tab: the scoreboard */
      if (code === 'KeyM' && this.mode === 'game') { this.toggleShop(); return; }
      if (!I.keys.has(code)) I.pressed.add(code);
      I.keys.add(code);
      if (this.mode === 'game' && ['Space', 'KeyQ', 'KeyF'].includes(code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => { I.keys.delete(e.code); I.keys.delete(kbLogical(e.code)); if (kbLogical(e.code) === 'Tab' && this.ui) this.ui.board(false); });
    window.addEventListener('blur', () => { I.keys.clear(); I.mouseDown = false; if (this.ui) this.ui.board(false); });
    document.addEventListener('mousemove', (e) => {
      // Chrome sometimes reports a huge jump on the first event after locking; drop it.
      if (document.pointerLockElement === this.canvas && Math.abs(e.movementX) < 250 && Math.abs(e.movementY) < 250) { I.dx += e.movementX; I.dy += e.movementY; }
      this.menuMouse = [e.clientX / window.innerWidth, e.clientY / window.innerHeight];
      syncButtons(e);
    });
    // Some mice and drivers never send a separate "button down" for the left button while the right one is already held (aiming).
    // Every mouse event also carries the full set of held buttons, so the two are kept in step from that as well.
    const syncButtons = (e) => {
      if (this.mode !== 'game' || document.pointerLockElement !== this.canvas || typeof e.buttons !== 'number') return;
      const l = !!(e.buttons & 1), r = !!(e.buttons & 2);
      if (l && !I.mouseDown) I.mouseClicked = true;
      if (r && !I.aimHeld) I.rightClicked = true;
      I.mouseDown = l; I.aimHeld = r;
    };
    for (const ev of ['pointerdown', 'pointerup', 'pointermove', 'mouseup']) window.addEventListener(ev, syncButtons);
    this.canvas.addEventListener('mousedown', (e) => {
      this.audio.unlock();
      if (this.mode !== 'game') return;
      if (document.pointerLockElement !== this.canvas) { this.lockPointer(); return; }
      if (e.button === 0) { I.mouseDown = true; I.mouseClicked = true; }
      if (e.button === 2) { I.rightClicked = true; I.aimHeld = true; }
    });
    window.addEventListener('mouseup', (e) => { if (e.button === 0) I.mouseDown = false; if (e.button === 2) I.aimHeld = false; });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('wheel', (e) => { if (this.mode === 'game' && document.pointerLockElement === this.canvas) I.wheel = Math.sign(e.deltaY); }, { passive: true });
    document.addEventListener('pointerlockchange', () => {
      const locked = document.pointerLockElement === this.canvas;
      if (this.mode === 'game') this.ui.setLocked(locked, this.shopOpen || this.blessOpen || this.elemOpen || this.ui.boardOn); /* the scoreboard frees the mouse without pausing */
      if (!locked) { I.mouseDown = false; I.aimHeld = false; }
    });
    window.addEventListener('pointerdown', () => this.audio.unlock(), { once: false });
    { const seen = () => { this.lastInput = performance.now(); }; for (const ev of ['pointerdown', 'pointermove', 'keydown', 'wheel']) window.addEventListener(ev, seen, { passive: true }); }
  }

  unlockPointer() { if (document.pointerLockElement === this.canvas) document.exitPointerLock(); }

  lockPointer() {
    this.padPaused = false;
    if (this.brain) { if (this.mode === 'game') this.ui.setLocked(true, false); return; } // the CPU plays: the mouse stays free
    if (!this.keyboard || this.pad.active) { if (this.mode === 'game') this.ui.setLocked(true, this.shopOpen || this.blessOpen || this.elemOpen); return; }
    try {
      const p = this.canvas.requestPointerLock({ unadjustedMovement: true });
      if (p && p.catch) p.catch(() => { try { this.canvas.requestPointerLock(); } catch {} });
    } catch { try { this.canvas.requestPointerLock(); } catch {} }
  }

  // ---------------- transports and parties ----------------
  async detectTransport() {
    const params = new URLSearchParams(location.search);
    if (params.get('net') === 'bc') { this.transport = 'bc'; this.lobby = new BCLobby(); }
    else {
      const room = await getRoom();
      if (room) { this.transport = 'room'; this.room = room; this.lobby = new RoomLobby(room); }
      else { this.transport = 'peer'; this.lobby = new PeerSlotLobby(); }
    }
    if (this.lobby) this.lobby.onChange(() => this.ui.refreshPartyList());
    this.ui.refreshPartyList();
    const code = params.get('party');
    if (code && this.mode === 'menu') this.ui.autoJoin(code.toUpperCase());
  }

  get myName() { return String(this.settings.name || 'Runner').slice(0, 16); }

  async playSolo() {
    this.party = new SoloParty();
    this.isHost = true;
    this.partyCode = null;
    this.enterLobby();
  }

  // Duel Arena against the CPU: a hidden second game joins the party, picks its own fighter and plays by itself.
  playDuelBot() {
    if (!this.opts.spawnSeat || this.bot) return;
    const hub = makeLocalHub();
    this.party = new LocalParty(hub, 'p1');
    this.isHost = true;
    this.partyCode = null;
    this.duelMode = true;
    this.bot = this.opts.spawnSeat(hub, null, () => {}, { bot: true, host: this });
    this.enterLobby();
  }

  // Duel versus the CPU: after picking their own fighter the player picks the CPU's. While that is going on, the
  // lobby edits a stand-in loadout (the CPU's), and the player's own picks wait here.
  cpuPickBegin() {
    const b = this.bot;
    if (!b || this._cpuPick) return;
    this._cpuPick = { lo: { ...this.loadout, w: [...this.loadout.w] }, skins: LS.get(this.lsKey('skins'), {}) };
    const bl = b.loadout;
    this.loadout = { ch: bl.ch, sk: bl.sk, c: bl.c, w: [...bl.w] };
    this.party.set({ ch: this.loadout.ch, sk: this.loadout.sk, c: this.loadout.c, wp: this.loadout.w });
    this.menu.show(this.loadout);
  }
  cpuPickEnd(apply) {
    const st = this._cpuPick;
    if (!st) return;
    this._cpuPick = null;
    const b = this.bot, cl = this.loadout;
    if (apply && b) {
      b.loadout = { ch: cl.ch, sk: cl.sk, c: cl.c, w: [...cl.w] };
      b.party.set({ ch: cl.ch, sk: cl.sk, c: cl.c, wp: b.loadout.w });
    }
    LS.set(this.lsKey('skins'), st.skins);
    this.loadout = st.lo;
    LS.set(this.lsKey('loadout'), { ch: this.loadout.ch, c: this.loadout.c, w: this.hordeMode ? [] : this.loadout.w });
    if (this.party) this.party.set({ ch: this.loadout.ch, sk: this.loadout.sk, c: this.loadout.c, wp: this.loadout.w });
    this.menu.show(this.loadout);
  }

  endBot() {
    if (!this.bot) return;
    const b = this.bot; this.bot = null;
    b.destroy();
  }

  // Customize (Element page): the element this player has picked, with their own three cooldowns in its slots. Remembered per element.
  myClass() {
    if (this.hordeMode && !this.isBot) return this.player && this.mode === 'game' ? this.player.cls : NO_CLASS; // Horde Mode: no element until one is bought
    if (this.isBot) return CLASS_BY_ID[this.loadout.c];
    if (!this.abPicks) this.abPicks = LS.get(this.lsKey('abils'), {}) || {};
    return classWith(this.loadout.c, this.abPicks[this.loadout.c]);
  }
  // Put cooldown `id` in slot k ('q' | 'r' | 'e'). Refused when it is already in one of the three: no doubles.
  setAbility(k, id) {
    const c = this.myClass(), cur = { q: c.q.id, r: c.r.id, e: c.e.id };
    if (!(k in cur) || !c.pool.some((a) => a.id === id) || Object.values(cur).includes(id)) return false;
    cur[k] = id;
    this.abPicks[c.id] = [cur.q, cur.r, cur.e];
    LS.set(this.lsKey('abils'), this.abPicks);
    return true;
  }
  // Is this loadout ready to play? A run or duel needs three items off the wall; Horde Mode starts with exactly one weapon.
  loadOk(ids) {
    if (!this.hordeMode) return loadoutFull3(ids);
    return Array.isArray(ids) && ids.length === 1 && !!WEAPON_BY_ID[ids[0]] && TIER(WEAPON_BY_ID[ids[0]]) !== 3;
  }
  pcKill() { return this.horde ? HORDE.pcKill * (this.phase === 'boss' ? HORDE.bossWaveK : 1) : CONFIG.pcPerKill; } // Horde: the extra enemies of a boss wave pay half (Nutty 2026-11-14)
  // Horde Mode: the elements carried by the whole party (class ids), for the chest and level-up rule. null in every other mode.
  hordeOwn() {
    if (!this.horde) return null;
    const own = elemsOf(this.player && this.player.cls);
    if (this.party) for (const q of this.party.peers()) if (!q.me && q.p && Array.isArray(q.p.ha)) for (const id of q.p.ha) if (AB_CLASS[id]) own.add(AB_CLASS[id]);
    return own;
  }
  // What a chest holds, rolled the moment it is opened (r: seeded 0..1).
  /* What a chest of rarity `rar` holds (Nutty 2026-11-28): things of its own kind four times in five, otherwise something from a
     lower kind; a Legendary chest never holds anything below Epic. The power-ups for the cooldowns you carry count as Rare. */
  rollCrate(r, rar = 1) {
    const p = this.player, own = this.hordeOwn();
    const mine = ['q', 'r', 'e'].map((k) => p.cls[k] && AB_PU_BY_AB[p.cls[k].id]).filter(Boolean);
    const guns = p.hasGun(), forgeable = p.weapons.some((id) => canForge(WEAPON_BY_ID[id]));
    const all = [...CRATE_POOL.filter((q) => puOk(q, p.cls, own) && (!q.gun || guns) && (!q.id.startsWith('forge') || forgeable)).map((q) => [q, chestTier(q), q.crate || 1]), ...mine.map((q) => [q, 1, 4])];
    let lo = rar >= 3 ? 2 : 0, sp = all.filter((q) => q[1] <= rar && (q[1] >= lo || (q[1] < 0 && rar < 3)));
    if (!sp.length) sp = all.filter((q) => q[1] <= rar); if (!sp.length) sp = all;
    let tot = 0; for (const q of sp) { q[3] = q[2] * (q[1] === rar ? 4 : q[1] < 0 ? 2 : 1); tot += q[3]; }
    let x = r() * tot, pu = sp[sp.length - 1][0];
    for (const q of sp) { x -= q[3]; if (x <= 0) { pu = q[0]; break; } }
    return pu;
  }
  // The stall the player is standing at, if any.
  stallNear(p) {
    let best = null, bd = 5.2;
    for (const st of this.stalls || []) { const d = Math.hypot(st.x - p.pos.x, st.z - p.pos.z); if (d < bd && Math.abs(st.y - p.pos.y) < 4) { bd = d; best = st; } }
    return best;
  }
  // Everything a stall sells: { id, name, desc, cost, own, locked }.
  stallItems(kind) {
    const p = this.player, cost = HORDE.price[kind];
    if (kind === 'elem') {
      const have = new Set(['q', 'r', 'e'].map((k) => p.cls[k] && p.cls[k].id).filter(Boolean));
      // Every element's dash is sold here too (Nutty 2026-11-14): one at a time, the new one replaces the old.
      const DD = { Fire: 'A streak of flame that burns what you pass and leaves a burning trail.', Earth: 'A rock slide that crushes what you pass and leaves jagged stone.', Storm: 'A lightning blink that shocks what you pass and leaves crackling arcs.',
        Frost: 'A sheet of ice that slows what you pass and leaves a freezing trail.', Wind: 'A slipstream that cuts what you pass and leaves slicing wind.', Death: 'A burst of poison gas that chokes what you pass and leaves a toxic cloud.' };
      return [...CLASSES.map((c) => ({ id: 'dash:' + c.element, name: c.name + ' Dash', desc: DD[c.element] || '', group: 'Dashes', css: '#e8ecf2', cost: HORDE.price.dash, own: p.dashEl === c.element })),
        ...CLASSES.flatMap((c) => c.pool.map((ab) => ({ id: ab.id, name: ab.name, desc: ab.desc, group: c.name, css: c.css, cost, own: have.has(ab.id) })))];
    }
    const t = kind === 'melee' ? 1 : kind === 'gun' ? 2 : 3;
    return WEAPONS.filter((w) => TIER(w) === t).map((w) => {
      const i = p.weapons.indexOf(w.id), worn = i >= 0 && p.dur && t !== 3 && p.dur[i] < 0.995;
      return { id: w.id, name: w.name, desc: w.desc || w.how || '', cost: worn ? Math.round(cost * HORDE.repair) : cost, own: i >= 0 && !worn, repair: worn, dur: i >= 0 && p.dur ? p.dur[i] : 1, locked: !gearUnlocked(w.id) };
    });
  }
  // Buy `id` at the stall that is open. slot: which carried item it replaces when every slot is full (0-2); returns 'slot' when one is needed.
  hordeBuy(id, slot = -1) {
    const p = this.player, kind = this.hshop;
    if (!this.horde || !kind || !p || !p.alive) return false;
    const it = this.stallItems(kind).find((x) => x.id === id);
    if (!it || it.own || it.locked) { this.audio.play('deny'); return false; }
    if (p.pc < it.cost) { this.audio.play('deny'); this.ui.toast('Not enough PC', 'bad'); return false; }
    let gone = null;
    if (it.repair) { // a worn or broken weapon you carry: good as new, with a full magazine
      const i = p.weapons.indexOf(id);
      p.dur[i] = 1; p.ammo[i] = p.magOf ? p.magOf(WEAPON_BY_ID[id]) : WEAPON_BY_ID[id].mag || 0;
      if (p.heldId() === 'bare') p.swap(i);
      p.model.userData.setWeapon(p.heldId());
      p.pc -= it.cost; this.audio.play('buy'); this.ui.toast(it.name + ' repaired', 'good'); this.ui.shop(true);
      return true;
    }
    if (id.startsWith('dash:')) { gone = p.dashEl ? (CLASSES.find((c) => c.element === p.dashEl) || {}).name + ' Dash' : null; p.dashEl = id.slice(5); }
    else if (kind === 'elem') {
      const ids = ['q', 'r', 'e'].map((k) => (p.cls[k] ? p.cls[k].id : null));
      let i = ids.indexOf(null);
      if (i < 0) { if (slot < 0 || slot > 2) return 'slot'; i = slot; gone = AB_BY_ID[ids[i]].name; }
      ids[i] = id;
      p.setAbils(ids);
      this.party.set({ ha: ids.filter(Boolean), c: p.cls.id });
      this.ui.hudAbilities();
      this.rerollChests();
    } else {
      let ids = [...p.weapons];
      if (ids.length < 3) ids.push(id);
      else { if (slot < 0 || slot > 2) return 'slot'; gone = WEAPON_BY_ID[ids[slot]].name; ids[slot] = id; }
      const ws = ids.filter((w) => TIER(WEAPON_BY_ID[w]) !== 3), gs = ids.filter((w) => TIER(WEAPON_BY_ID[w]) === 3);
      ids = [...ws, ...gs]; // weapons first, gear after
      p.setWeapons(ids, id);
      this.loadout.w = ids;
      this.party.set({ wp: ids });
    }
    p.pc -= it.cost;
    this.audio.play('buy');
    this.ui.toast(it.name + ' bought' + (gone ? ' · replaces ' + gone : ''), 'good');
    this.ui.shop(true);
    return true;
  }
  // After a trip to the Elements stall, a power-up still waiting over an opened chest is rolled again so it fits what you carry now.
  rerollChests() {
    const p = this.player, own = this.hordeOwn();
    for (const e of this.chests.list || []) {
      if (e.taken || !e.pu || !e.icon) continue;
      if (puOk(e.pu, p.cls, own) && e.pu.kind !== 'abpu') continue;
      if (e.pu.kind === 'abpu' && ['q', 'r', 'e'].some((k) => p.cls[k] && p.cls[k].id === e.pu.ab)) continue;
      e.pu = this.rollCrate(Math.random, e.c ? e.c.rar | 0 : 1);
      const tex = new THREE.TextureLoader().load(puIconURL(e.pu)); tex.colorSpace = THREE.SRGBColorSpace;
      e.icon.material.map = tex; e.icon.material.needsUpdate = true;
    }
  }

  // Healing Rain over `c`: everyone sees the storm; each runner standing under it mends themselves (6% of full health a second). toxic(): the caster's rain hurts enemies.
  healRain(c, heals, toxic) {
    Vault.rain(this, c, 7, 12, () => {
      const p = this.player;
      if (toxic) toxic();
      if (!heals || !p || !p.alive || Math.hypot(p.pos.x - c[0], p.pos.z - c[2]) > 12.5) return;
      p.heal(p.stats.maxHp * 0.015);
      Vault.healSpark(this, [p.pos.x, p.pos.y, p.pos.z]);
    });
  }

  // Local Co-op has no setup screen: it goes straight to the select. Player 2's half opens by itself the moment a controller is free for them:
  // a second controller, or the only controller while player 1 is on keyboard and mouse. Until then player 1 picks alone.
  autoCouchDev() {
    const pads = connectedPads();
    if (pads.length >= 2) { const mine = this.pad.active && typeof this.pad.lastIdx === 'number' ? pads.find((p) => p.index === this.pad.lastIdx) : null, p1 = mine || pads[0]; return { p1: p1.index, p2: pads.find((p) => p !== p1).index }; }
    if (pads.length === 1 && !this.pad.active) return { p1: null, p2: pads[0].index };
    return null;
  }
  startLocal() {
    const dev = this.autoCouchDev();
    if (dev) { this.startCouch(dev); return; }
    this.playSolo(); this.couchWait = true;
    this.ui.renderLobby();
    this.ui.toast('Player 2: press any button on a second controller to join', '');
  }
  couchWaitTick() {
    if (!this.couchWait || this.mode !== 'lobby' || this.couch) return;
    const dev = this.autoCouchDev();
    if (!dev) return;
    const lo = { ...this.loadout, w: [...this.loadout.w] }, duel = this.duelMode, step = this.ui.flipStep;
    this.leaveParty();
    this.duelMode = duel;
    this.startCouch(dev);
    this.setLoadout(lo); this.ui.flipStep = step; this.ui.renderLobby();
    this.ui.toast('Player 2 joined', 'good');
  }

  // Couch co-op: this seat hosts, a second seat opens on the right half of the screen.
  // dev = { p1: pad index or null (player 1 also plays on that controller), p2: pad index or 'kb' }.
  startCouch(dev) {
    if (!this.opts.spawnSeat || this.couch) return;
    if (!dev) {
      const pads = connectedPads();
      dev = pads.length >= 2 ? { p1: pads[0].index, p2: pads[1].index } : pads.length ? { p1: null, p2: pads[0].index } : { p1: null, p2: 'kb' };
    }
    this.pad.which = dev.p1 == null ? null : dev.p1;
    const hub = makeLocalHub();
    this.party = new LocalParty(hub, 'p1');
    this.isHost = true;
    this.partyCode = null;
    this.devLabel = dev.p1 == null ? 'Keyboard + Mouse' : 'Controller 1 or Keyboard + Mouse';
    this.setSeatTag();
    document.body.classList.add('split');
    this.setSplit(true);
    // If player 2 leaves, couch co-op ends for both seats.
    const label = dev.p2 === 'kb' ? 'Keyboard (arrows)' : 'Controller';
    this.couch = this.opts.spawnSeat(hub, dev.p2, () => this.couchSeatLeft(), { host: this, label });
    this.enterLobby();
  }

  // Player 2 chose to leave. In a run, player 1 simply carries on full screen and solo. In the lobby the pair is
  // split up, so we go back to the title.
  couchSeatLeft() {
    if (!this.couch) return;
    if (this.mode === 'game') {
      setTimeout(() => {
        if (!this.couch) return;
        this.endCouch();
        if (this.party) this.party.kind = 'solo';
        this.setSeatTag();
        this.ui.toast('Player 2 left. Carrying on solo.', '');
      }, 0);
    } else setTimeout(() => { this.leaveParty(); this.ui.toast('Couch co-op ended', ''); }, 0);
  }

  // Which controls list matches this seat's device: 'p1' keyboard + mouse, 'pad' controller, 'kb' keyboard half.
  padKind() { return this.pad instanceof KeyPad ? 'kb' : this.seat === 2 ? 'pad' : 'p1'; }

  // True when player 2's controller has been unplugged (seen from either seat).
  padLost() {
    const g2 = this.seat === 2 ? this : this.couch;
    const w = g2 && g2.pad.which;
    return typeof w === 'number' && !connectedPads().some((p) => p.index === w);
  }

  // The coloured tab at the top of each half: seat, name and input device.
  setSeatTag() {
    const el = this.root.querySelector('.seat-tag');
    if (!el) return;
    el.innerHTML = '<b>PLAYER ' + this.seat + '</b><span></span>';
    el.lastChild.textContent = ' · ' + this.myName + (this.devLabel ? ' · ' + this.devLabel : '');
  }

  endCouch() {
    if (!this.couch) return;
    const c = this.couch; this.couch = null;
    c.destroy();
    document.body.classList.remove('split');
    this.pad.which = 'any';
    this.devLabel = '';
    this.setSplit(false);
  }

  // Switch this seat between full-screen and split-screen cost: medium quality cap, lower starting resolution.
  setSplit(on) {
    this.split = on;
    const q = Math.min(QUALITY[this.settings.quality] ?? 2, on ? 1 : 2);
    if (q !== this.q) {
      this.q = q;
      const sz = q === 2 ? 2048 : 1024;
      this.sun.shadow.mapSize.set(sz, sz);
      if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; }
      if (this.bake) this.bake.enable(this.sun.castShadow);
    }
    this.basePixelRatio = Math.min(window.devicePixelRatio, q === 2 ? 1.75 : q === 1 ? 1.25 : 0.85);
    this.pixelScale = on ? SPLIT_SCALE : 1;
    this.frameTimes = [];
    this.renderer.setPixelRatio(this.basePixelRatio * this.pixelScale);
    this.onResize();
    if (this.gov) this.gov.apply(this.gov.startTier());
  }

  // Tear down a seat completely (used for the second couch seat).
  destroy() {
    this.brain = null;
    this.renderer.setAnimationLoop(null);
    clearInterval(this.lobbyTimer);
    window.removeEventListener('resize', this.resizeHandler);
    try { if (this.party) this.party.leave(); } catch {}
    try { this.ui.dispose(); } catch {}
    try { if (this.pad.dispose) this.pad.dispose(); } catch {}
    try { if (this.composer) this.composer.dispose(); } catch {}
    try { if (this.skyEnv) this.skyEnv.dispose(); } catch {}
    this.renderer.dispose();
    try { this.renderer.forceContextLoss(); } catch {}
    this.root.remove();
  }

  joinLocal(hub) {
    this.party = new LocalParty(hub, 'p2');
    this.isHost = false;
    this.partyCode = null;
    this.enterLobby();
  }

  // Playing by yourself in your own online game (nobody has joined): it behaves like a solo run, so Pause really pauses and CPU Run works.
  get alone() {
    const k = this.party && this.party.kind;
    if (k === 'solo') return true;
    return !!this.party && k !== 'local' && this.isHost && !this.duel && !this.duelMode && this.party.peers().length <= 1;
  }

  async createParty(pub = true) {
    this.partyPublic = pub !== false;
    const code = makeCode();
    this.partyCode = code;
    this.isHost = true;
    if (this.transport === 'room') this.party = await RoomParty.create(this.room, code);
    else if (this.transport === 'bc') this.party = new BCParty(code);
    else this.party = await PeerParty.create(code, true);
    this.enterLobby();
  }

  async joinParty(code) {
    code = code.trim().toUpperCase();
    this.partyCode = code;
    this.isHost = false;
    if (this.transport === 'room') this.party = await RoomParty.create(this.room, code);
    else if (this.transport === 'bc') this.party = new BCParty(code);
    else this.party = await PeerParty.create(code, false);
    this.enterLobby();
  }

  enterLobby() {
    this.mode = 'lobby';
    if (this.seat !== 2) this.audio.startLobbyMusic();
    const prev = LS.get(this.lsKey('loadout'), {});
    // Character and element carry over; the weapon wall always starts empty.
    // The second couch seat starts on a different character and element so the two players look different on screen.
    const dflt = this.seat === 2 ? { ch: 'kiri', c: 'tempest' } : { ch: 'veteran', c: 'pyre' };
    this.loadout = { ch: CHAR_BY_ID[prev.ch] && charUnlocked(prev.ch) ? prev.ch : dflt.ch, c: CLASS_BY_ID[prev.c] ? prev.c : dflt.c, w: [] };
    this.loadout.sk = this.skinFor(this.loadout.ch);
    this.lobbyStep = 1;
    this.ready = false;
    this.cdAt = null;
    this.horde = false; this.hw = null; this.hshop = null;
    if (this.hordeMode) this.hSaved = this.loadout.c; // the element for ordinary runs is kept; Horde Mode carries none
    if (this.isBot) this.botLoadout();
    this.party.set({ jt: this.party.mine.jt || Date.now(), n: this.myName, ch: this.loadout.ch, sk: this.loadout.sk, c: this.loadout.c, wp: this.loadout.w, rdy: this.isBot ? 1 : 0, cd: 0, host: this.isHost ? 1 : 0, ig: 0 });
    if (this.isHost) this.party.set({ lb: this.lbInfo() });
    if (this.isHost && !this.sim) this.sim = new HostSim(this);
    if (this.isHost) this.sim.phase = 'lobby';
    this.ui.showLobby();
    this.menu.show(this.loadout);
    if (!this.lobbyHooked) { this.lobbyHooked = true; this.party.onChange(() => { if (this.mode === 'lobby') this.ui.renderLobby(); }); }
    this.lobbyTimer = setInterval(() => {
      if (this.mode === 'lobby') { this.couchWaitTick(); this.duelVoteTick(); if (this.mode === 'lobby') this.ui.renderLobby(); }
      this.advertiseTick();
    }, 500);
    clearInterval(this.advTimer); this.advTimer = setInterval(() => { if (this.mode === 'game') this.advertiseTick(); }, 2000);
  }

  // The CPU opponent picks a random character, element, a gun, a blade and a piece of tier-3 gear.
  botLoadout() {
    const pick = (a) => a[Math.floor(Math.random() * a.length)];
    const lo = this.loadout;
    lo.ch = pick(CHARACTERS).id;
    lo.sk = this.skinFor(lo.ch);
    lo.c = pick(CLASSES).id;
    lo.w = [pick(WEAPONS.filter((w) => TIER(w) === 2)).id, pick(WEAPONS.filter((w) => TIER(w) === 1)).id, pick(WEAPONS.filter((w) => TIER(w) === 3)).id];
    this.ready = true;
  }

  // Skins are remembered per character (localStorage 'skins': { characterId: skinId }).
  skinFor(ch) {
    return DEFAULT_SKIN(ch); /* every lobby starts on the default skin, never the last one used (Nutty 2026-11-18) */
  }

  setLoadout(patch) {
    patch = { ...patch };
    if (patch.ch && !charUnlocked(patch.ch)) delete patch.ch; // a locked character can never be picked
    if (patch.w) patch.w = patch.w.filter((id) => gearUnlocked(id)); // nor locked gear
    if (patch.sk != null) {
      const ch = patch.ch || this.loadout.ch;
      if (!validSkin(ch, patch.sk)) delete patch.sk;
      else { const m = LS.get(this.lsKey('skins'), {}); m[ch] = patch.sk; LS.set(this.lsKey('skins'), m); }
    }
    if (patch.ch && patch.sk == null) patch.sk = this.skinFor(patch.ch); // switching character: use that character's remembered skin
    Object.assign(this.loadout, patch);
    LS.set(this.lsKey('loadout'), { ch: this.loadout.ch, c: this.loadout.c, w: this.hordeMode ? [] : this.loadout.w });
    this.party.set({ ch: this.loadout.ch, sk: this.loadout.sk, c: this.loadout.c, wp: this.loadout.w });
    if (this.ready && (patch.w || (this.party.kind === 'local' && (patch.ch || patch.c || patch.sk)))) this.setReady(false);
    this.menu.show(this.loadout);
  }

  /* The host keeps a public game on the server list, in the lobby AND while it is being played (Nutty 2026-11-18: a running game showed as
     "no open games"), so it can be joined at any time. Private parties are never listed; a duel is listed only while it waits for a fighter. */
  advertiseTick() {
    if (!this.isHost || !this.lobby || !this.partyCode || !this.party) return;
    const n = this.party.peers().length, open = (this.mode === 'lobby' && this.partyPublic !== false) || (this.mode === 'game' && !this.duel && !this.duelMode); /* a match being played can always be found by Quickplay, private or not (Nutty 2026-11-18) */
    this.lobby.advertise(open ? { code: this.partyCode, host: this.myName, n, dm: this.duelMode ? 1 : 0, hm: this.hordeMode ? 1 : 0, ig: this.mode === 'game' ? 1 : 0, pub: 1 } : null);
  }

  setReady(r) { this.ready = r; this.party.set({ rdy: r ? 1 : 0 }); }

  lbInfo() { return { code: this.partyCode, rl: this.settings.roundLen, hm: this.hordeMode ? 1 : 0, dm: this.duelMode ? 1 : 0, hd: this.settings.hard ? 1 : 0, pub: this.partyPublic === false ? 0 : 1, mu: this.settings.mu & MU_MASK }; }
  setPublic(on) { this.partyPublic = !!on; if (this.isHost && this.party) this.party.set({ lb: this.lbInfo() }); }

  // Quickplay: join a random open public party (co-op first, not full); if none is open, host a public one for others to find.
  // duel = true is the Duel Arena's Quick Play: only open duels with one fighter waiting; if none, host an open duel.
  async quickplay(duel = false) {
    const horde = !duel && !!this.hordeMode;
    if (this.lobby && this.lobby.scan) await this.lobby.scan();
    const open = (this.lobby ? this.lobby.parties() : []).filter((p) => !p.me && p.code && p.pub !== 0 && (p.n || 1) < (duel ? 2 : 5));
    const pool = open.filter((p) => !!p.dm === duel && (duel || !!p.hm === horde)); /* Quickplay from the Horde menu finds Horde games, from the run menu runs */
    pool.sort((a, b) => (b.ig || 0) - (a.ig || 0)); /* games already being played first */
    if (pool.length) { const live = pool.filter((p) => p.ig), from = live.length ? live : pool, p = from[Math.floor(Math.random() * from.length)]; await this.joinParty(p.code); return 'joined'; }
    this.duelMode = duel; this.hordeMode = horde;
    await this.createParty(true);
    return 'created';
  }
  setMu(mask) { this.settings.mu = mask & MU_MASK; this.saveSettings(); if (this.isHost && this.party) this.party.set({ lb: this.lbInfo() }); }
  setHard(on) { this.settings.hard = !!on; this.saveSettings(); if (this.isHost && this.party) this.party.set({ lb: this.lbInfo() }); }
  setDuelMode(on) {
    this.duelMode = !!on;
    if (this.isHost && this.party) this.party.set({ lb: this.lbInfo() });
  }

  setRoundLen(min) {
    this.settings.roundLen = +min === 0 ? 0 : 10; // 10 minutes, or 0 = Endless: the round ends when the altar is used
    this.saveSettings();
    this.party.set({ lb: this.lbInfo() });
  }

  /* Coming back to a match you left (Nutty 2026-11-18): whoever leaves a match that is still being played, host or not, has their exact
     state kept on this device (character and loadout, health, weapons with ammo and wear, power-ups, cooldowns, PC, level). When they join
     that same match again they skip the select screen and drop straight back in with all of it. A finished match forgets it. */
  stashRejoin() {
    try {
      const p = this.player, pk = this.party && this.party.kind;
      if (!p || this.mode !== 'game' || !this.party || pk === 'solo' || pk === 'local' || this.bot || this.duel || this.duelMode || this.ranOver) return;
      const rs = this.isHost && this.sim ? this.sim.runSeed : this.lastW ? this.lastW.rs : null;
      if (rs == null || ['over', 'win'].includes(this.phase)) return;
      const lo = this.loadout;
      const st = {
        hp: p.hp, pc: p.pc, xp: p.xp, level: p.level, kills: p.kills, totalKills: p.totalKills, damageDealt: p.damageDealt, deaths: p.deaths | 0, beds: p.beds, revives: p.revives,
        weapons: [...p.weapons], ammo: [...p.ammo], dur: p.dur ? [...p.dur] : null, cur: p.cur, fists: !!p.fists,
        pu: p.powerups.map((q) => q.id), wr: p.wrx || {}, fd: p.forgeDmg || 0, bl: p.blessings.map((b) => b.id), ab: ['q', 'r', 'e'].map((k) => (p.cls[k] ? p.cls[k].id : null)), dashEl: p.dashEl || null,
        pos: [p.pos.x, p.pos.z], sd: this.world ? this.world.seed : null, down: !p.alive || p.out, rerolls: p.rerolls | 0, crates: p.cratesOpened | 0, rsStats: { pcEarned: this.runStats.pcEarned, roundsCleared: this.runStats.roundsCleared, bosses: this.runStats.bosses, pp: this.runStats.pp | 0 },
      };
      const stash = { code: this.partyCode, rs, t: Date.now(), horde: !!this.hordeMode, lo: { ch: lo.ch, sk: lo.sk, c: lo.c, w: [...(lo.w || [])] }, st };
      this.rejoinStash = stash;
      try { localStorage.setItem('perfectrun.rejoin', JSON.stringify(stash)); } catch {}
    } catch (e) { console.warn('rejoin stash', e); }
  }
  rejoinFor(hostW) {
    let s = this.rejoinStash;
    if (!s) { try { s = JSON.parse(localStorage.getItem('perfectrun.rejoin') || 'null'); } catch { s = null; } }
    if (!s || !hostW || s.code !== this.partyCode || s.rs !== hostW.rs || Date.now() - s.t > 3 * 3600 * 1000 || !s.st || !s.lo) return null;
    return s;
  }
  forgetRejoin() { this.rejoinStash = null; try { localStorage.removeItem('perfectrun.rejoin'); } catch {} }
  applyRejoin(s) {
    const p = this.player, st = s.st;
    try {
      if (this.hordeMode) { p.setAbils(st.ab); p.dashEl = st.dashEl; this.party.set({ ha: st.ab.filter(Boolean), c: p.cls.id }); }
      const ids = st.weapons.filter((id) => WEAPON_BY_ID[id]);
      if (ids.length) {
        p.setWeapons(ids);
        p.ammo = ids.map((id, i) => { const j = st.weapons.indexOf(id); return st.ammo[j] ?? p.ammo[i]; });
        if (st.dur) p.dur = ids.map((id) => { const j = st.weapons.indexOf(id); return st.dur[j] ?? 1; });
        p.cur = Math.max(0, Math.min(ids.length - 1, st.cur | 0)); p.fists = !!st.fists;
      }
      p.powerups = st.pu.map((id) => POWERUP_BY_ID[id]).filter(Boolean); p.wrx = { ...(st.wr || {}) }; p.forgeDmg = st.fd || 0;
      p.blessings = st.bl.map((id) => BLESSINGS.find((b) => b.id === id)).filter(Boolean);
      p.level = st.level | 0; p.xp = st.xp || 0; p.xpNeed = XP.need(p.level);
      p.pc = st.pc | 0; p.kills = st.kills | 0; p.totalKills = st.totalKills | 0; p.damageDealt = st.damageDealt || 0; p.deaths = st.deaths | 0;
      p.beds = st.beds | 0; p.revives = st.revives | 0; p.rerolls = st.rerolls | 0; p.cratesOpened = st.crates | 0;
      p.recomputeStats();
      p.hp = Math.max(1, Math.min(p.stats.maxHp, st.down ? p.stats.maxHp * 0.25 : st.hp));
      this._rj = { pos: st.pos, sd: st.sd, hp: p.hp }; /* placed once the map is up (syncWorld) */
      Object.assign(this.runStats, st.rsStats || {});
      if (this.hordeMode) this.waveBase = { k: p.totalKills, pc: this.runStats.pcEarned };
      p.reloadT = 0; p.model.userData.setWeapon(p.heldId());
      p.invulnUntil = this.now + 4;
      this.ui.hudAbilities();
      this.ui.toast('Welcome back. Everything you had is with you.', 'good');
    } catch (e) { console.warn('rejoin apply', e); }
  }

  leaveParty() {
    this.stashRejoin();
    this.timers = []; if (this.blessOpen) { this.blessOpen = false; try { this.ui.bless(null); } catch {} }
    if (this.seat === 2 && this.opts.onLeave) { this.opts.onLeave(); return; }
    this.couchWait = false;
    if (this._cpuPick) this.cpuPickEnd(false);
    this._dv = null;
    if (this.couch) this.endCouch();
    if (this.bot) this.endBot();
    clearInterval(this.lobbyTimer); clearInterval(this.advTimer);
    if (this.lobby && this.isHost) this.lobby.advertise(null);
    if (this.party) this.party.leave();
    this.party = null;
    this.sim = null;
    this.isHost = false;
    this.hordeMode = false; this.horde = false; this.hw = null; this.hshop = null; this.stalls = null;
    this.lobbyHooked = false;
    this.myW = this.lastW = this.syncedW = null; this.snapT = 0;
    this.brain = null;
    this.teardownGame();
    this.mode = 'menu';
    this.menu.show(null);
    this.ui.showTitle();
  }

  lobbyMembers() {
    if (!this.party) return [];
    return this.party.peers().filter((p) => p.p && p.p.n).slice(0, CONFIG.maxPlayers);
  }

  hostPeer(peers) {
    const hs = peers.filter((p) => p.p && p.p.host);
    if (!hs.length) return null;
    hs.sort((a, b) => (a.id < b.id ? -1 : 1));
    return hs[0];
  }

  startRun() {
    if (!this.isHost) return;
    if (!this.waitAssets(() => this.startRun())) return;
    if (this.duelMode) {
      const n = this.lobbyMembers().length;
      if (n !== 2) { this.ui.toast(n < 2 ? 'A duel needs a second fighter' : 'A duel is for exactly two players', 'bad'); return; }
      if (this._dv) return; // the stage vote is already open
      if (!this.bot) { this.duelVoteOpen(); return; } // two players: both pick a stage first
      this.sim.startDuel(this.duelStage ?? -1); // versus the CPU: the stage was picked before the fighters
    } else this.sim.startRun(this.settings.roundLen === 0 ? 0 : 10 * 60, { space: Unlocks.has('space'), hard: !!this.settings.hard, mu: this.settings.mu & MU_MASK, horde: !!this.hordeMode, stage: this.hordeMode ? this.hordeStage() : -1 });
    this.sim.lastPlayers = this.lobbyMembers().map((p) => ({ id: p.id }));
    const k = this.party && this.party.kind;
    SPEED.n = 1; // every run starts at normal speed; T or D-pad down cycles it once Game speed is unlocked
    this.party.set({ w: this.sim.snapshot() });
  }

  // ---------------- Horde stage vote ----------------
  // Everyone taps a map on the last select page ('hv' in their presence: a BIOMES index, -1 = Random). When the host
  // starts, the map with the most votes wins; a tie is drawn between the tied maps; nobody voting means a random map.
  // An enemy's shot is the real thing its weapon fires (Nutty 2026-11-14): a brass bullet with a hot tracer, an arrow or a crossbow
  // bolt, ten times life size so it is easy to see coming. It leaves from the weapon's own muzzle, with a flash and a report for guns.
  mobShot(style, x, y, z, vx, vy, vz) {
    const P = this.shotPool || (this.shotPool = { made: {}, free: { b: [], a: [], c: [] } });
    const sp = Math.hypot(vx, vy, vz), kind = style === 3 ? 'b' : sp > 38 ? 'c' : 'a';
    if (!P.made[kind]) {
      const std = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.45, metalness: 0.6, ...o });
      const part = (g, m) => new THREE.Mesh(g, m);
      const cy = (r0, r1, l, z0) => new THREE.CylinderGeometry(r1, r0, l, 10).rotateX(Math.PI / 2).translate(0, 0, z0 + l / 2);
      if (kind === 'b') P.made.b = [[cy(0.055, 0.055, 0.2, -0.1), std(0xc9983a, { emissive: 0x7a4a10, emissiveIntensity: 0.45, metalness: 0.9, roughness: 0.3 })], [cy(0.055, 0.008, 0.16, 0.1), std(0xb8683a, { emissive: 0x7a3a10, emissiveIntensity: 0.45, metalness: 0.9, roughness: 0.3 })],
        [cy(0.003, 0.028, 2.2, -2.3), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.3, 0.95, 0.5), transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })]];
      else { const L = kind === 'a' ? 1.7 : 1.1, R = kind === 'a' ? 0.03 : 0.04, fl = new THREE.BoxGeometry(0.012, 0.2, 0.36).translate(0, 0.1, -L / 2 + 0.24);
        P.made[kind] = [[cy(R, R, L, -L / 2), std(kind === 'a' ? 0x8a6238 : 0x4a3a2c, { metalness: 0, roughness: 0.8, emissive: 0x2a1a08, emissiveIntensity: 1 })], [cy(R * 2.6, 0.006, 0.3, L / 2), std(0x9aa0aa, { emissive: 0x16181c, emissiveIntensity: 1 })],
          [mergeGeometries([fl.clone(), fl.clone().rotateZ(2.094), fl.clone().rotateZ(4.189)]), std(kind === 'a' ? 0xd8d2c0 : 0x9a2a22, { metalness: 0, roughness: 0.9, side: THREE.DoubleSide, emissive: kind === 'a' ? 0x3a3830 : 0x3a0c08, emissiveIntensity: 1 })]]; }
      P.build = (k) => { const g = new THREE.Group(); for (const [geo, m] of P.made[k]) { const q = part(geo, m); q.frustumCulled = false; g.add(q); } return g; };
    }
    const mesh = P.free[kind].pop() || P.build(kind); mesh.visible = true; this.scene.add(mesh);
    // the nearest enemy that carries a shooter's weapon is the one who fired: start at its muzzle
    let best = null, bd = 9; for (const v of this.views.mobs.values()) { if (!v.rig || !v.rig.muz) continue; const d = (v.x - x) ** 2 + (v.z - z) ** 2; if (d < bd) { bd = d; best = v; } }
    const off = new THREE.Vector3(), m = this._ms || (this._ms = new THREE.Vector3());
    if (best && best.rig.muzzleWorld(m)) { off.set(m.x - x, m.y - y, m.z - z); if (off.lengthSq() > 9) off.set(0, 0, 0); }
    const o = [x + off.x, y + off.y, z + off.z], vol = this.distVol(x, z);
    if (style === 3) { this.fx.muzzle(o, [vx / sp, vy / sp, vz / sp], undefined, 0.5);
      const arm = best && best.wi ? MOB_ARM_IDS[best.wi - 1] : 'rifle'; this.audio.play({ rifle: 'shot_ar', smg: 'shot_smg', pistol: 'shot_pistol', shotgun: 'shot_shotgun' }[arm] || 'shot_ar', vol * 0.55);
    } else this.audio.play('shot_crossbow', vol * (kind === 'c' ? 0.7 : 0.5));
    return { mesh, off, done: () => { mesh.visible = false; this.scene.remove(mesh); P.free[kind].push(mesh); } };
  }
  hordeVote(i) { if (this.party) this.party.set({ hv: i | 0 }); }
  hordeStage() {
    const n = {}, pool = STAGE_POOL;
    for (const m of this.lobbyMembers()) { const v = m.p.hv; if (v != null && v >= 0 && pool.includes(v)) n[v] = (n[v] || 0) + 1; }
    const ks = Object.keys(n).map(Number);
    if (!ks.length) return pool[Math.floor(Math.random() * pool.length)];
    const top = Math.max(...ks.map((k) => n[k])), best = ks.filter((k) => n[k] === top);
    return best[Math.floor(Math.random() * best.length)];
  }

  // ---------------- Duel stage vote (two players, couch or online) ----------------
  // The host opens the vote in its presence ('dv'); each player answers with 'ds' (arena index) tagged with the
  // vote's id ('dsi'). Same pick: straight in. Different picks: the host draws one of the two and every screen
  // plays the spinner before the match starts.
  duelVoteOpen() {
    this._dv = { id: Date.now() };
    this.party.set({ dv: { id: this._dv.id }, ds: -1, dsi: this._dv.id });
    this.ui.renderLobby();
  }
  duelVoteCancel() {
    if (!this._dv) return;
    this._dv = null;
    if (this.party) this.party.set({ dv: 0 });
  }
  duelPick(i) {
    if (!this.party) return;
    const host = this.hostPeer(this.party.peers()), dv = host && host.p.dv;
    if (!dv || dv.r) return;
    this.party.set({ ds: i | 0, dsi: dv.id });
  }
  duelVoteTick() {
    const v = this._dv;
    if (!v || !this.isHost) return;
    if (this.mode !== 'lobby') { this._dv = null; return; }
    const ms = this.lobbyMembers();
    if (ms.length !== 2) { this.duelVoteCancel(); return; }
    if (!v.r) {
      const pk = ms.map((m) => (m.p.dsi === v.id && m.p.ds >= 0 ? m.p.ds | 0 : -1));
      if (pk[0] < 0 || pk[1] < 0) return;
      const same = pk[0] === pk[1], w = same ? 0 : Math.random() < 0.5 ? 0 : 1;
      v.r = { i: pk[w], w: ms[w].id, same: same ? 1 : 0 };
      v.goAt = Date.now() + (same ? 1600 : 5600);
      this.party.set({ dv: { id: v.id, r: v.r } });
    } else if (Date.now() >= v.goAt) {
      this._dv = null;
      this.party.set({ dv: 0 });
      this.sim.startDuel(v.r.i);
      this.sim.lastPlayers = ms.map((q) => ({ id: q.id }));
      SPEED.n = 1;
      this.party.set({ w: this.sim.snapshot() });
    }
  }

  // The enemies and bosses load behind the menus. If a run is asked for before they are all in, say so and carry on the moment they are.
  waitAssets(then) {
    if (assetsReady()) return true;
    if (!this._waitA) {
      this._waitA = true;
      this.ui.busy('Loading enemies…');
      whenAssets().then(() => { this._waitA = false; this.ui.busy(null); then && then(); });
    }
    return false;
  }

  // ---------------- entering / leaving the game ----------------
  enterGame() {
    this.ranOver = false;
    warmMobs();
    this.mode = 'game';
    clearInterval(this.lobbyTimer);
    this.advertiseTick(); /* still on the server list while the game is played */
    this.ui.showGame();
    { const hw = this.hostPeer(this.party.peers()); if (!this.isHost && hw && hw.p.w && hw.p.w.hw) this.hordeMode = true; }
    this.player = null;
    this.player = new LocalPlayer(this, { ch: this.loadout.ch, sk: this.loadout.sk, cls: this.hordeMode ? 'none' : this.loadout.c, clsObj: this.hordeMode ? mixClass([null, null, null]) : this.myClass(), weapons: this.loadout.w, name: this.myName });
    if (this.hordeMode) { this.party.set({ ha: [], c: 'none', hs: 0 }); this.player.dur = this.player.weapons.map(() => 1); this.player.dashEl = null; this.waveBase = { k: 0, pc: 0 }; this._hsWave = 0; }
    this.hits = []; this.reqs = []; this.fxOut = [];
    this.lastEv = 0; this.epoch = null;
    this.myW = this.lastW = this.syncedW = null; this.snapT = 0;
    this.myVote = null;
    this.myReady = 0;
    this.phase = null;
    this.runStats = { pcEarned: 0, roundsCleared: 0, bosses: 0, start: performance.now() };
    if (this.seat === 1 && !this.isBot) Ach.newRun();
    this.muFx.reset(); this._muRound = -1;
    this.player.invulnUntil = this.now + 6; // a few seconds to get your bearings before the first mobs arrive
    this.brain = this.isBot ? new Bot(this, 'duel') : this.autoplay && this.alone && !this.duelMode ? new Bot(this, 'run') : null;
    if (this.brain && this.brain.mode === 'run') this.runStats.cpuUsed = true;
    this.ui.cpuFlag(this.brain && this.brain.mode === 'run');
    this.duelEndOpen = false; this.ui.duelEnd(null);
    this.party.set({ ig: 1, out: 0, al: 1 });
    if (this.isHost) this.party.set({ w: this.sim.snapshot() });
    this.lockPointer();
  }

  teardownGame() {
    this.syncedW = null;
    if (this.allyTags) this.allyTags.clear();
    if (this.world) { this.world.dispose(); this.world = null; }
    this.clearViews();
    this.fx.clearAll();
    this.timers = [];
    if (this.tombs) { for (const m of this.tombs.values()) this.scene.remove(m); this.tombs.clear(); }
    if (this.player) { this.player.dispose(); this.player = null; }
    this.removeBedMesh();
    this.shopOpen = false;
    this.blessOpen = false;
    this.elemOpen = false;
    this.duelEndOpen = false; this.ui.duelEnd(null); this.ui.cpuFlag(false);
    this.brain = null;
    SPEED.n = 1;
    this.ui.elem(null); this.ui.frost(0);
    this.unlockPointer();
  }

  backToLobby() {
    MU.on = 0; MU.bt = 1;
    if (this.isHost) { const last = this.sim ? this.sim.arena : -1; this.sim = new HostSim(this); this.sim.phase = 'lobby'; this.sim.arena = last; this.party.set({ w: this.sim.snapshot() }); } // arena: so the next duel moves on from this one
    const kept = this.loadout && !this.hordeMode && !this.duelMode && !this.bot ? [...this.loadout.w] : null;
    this.teardownGame();
    this.party.set({ ig: 0, rdy: 0, out: 0, al: 1 }); // a stale 'out' from the failed run would end the next run the moment it starts
    this.enterLobby();
    // Run it back (v146): the weapons from the run just played are still picked, and the lobby opens on its last page, one press from starting.
    if (kept && this.loadOk(kept)) { this.loadout.w = kept; this.lobbyStep = 4; this.party.set({ wp: kept }); this.ui.setFlip(4, true); this.ui.renderLobby(); }
  }

  clearViews() {
    for (const v of this.views.players.values()) v.dispose();
    for (const v of this.views.mobs.values()) v.dispose();
    for (const v of this.views.dying) v.dispose();
    if (this.gore) this.gore.clear();
    for (const v of this.views.npcs.values()) v.dispose();
    if (this.views.boss) this.views.boss.dispose();
    if (this.views.demon) this.views.demon.dispose();
    this.views = { players: new Map(), mobs: new Map(), npcs: new Map(), boss: null, demon: null, dying: [] };
    this.mobHi = 0; this.mobHiOk = false;
  }

  // ---------------- main loop ----------------
  /* Only the nearest few enemies cast a real shadow (PERF.shadowK by tier); the rest get the soft contact disc. 617 casters cost 22 ms a frame in the worst fight. */
  pickShadows() {
    const K = PERF.shadowK ?? 8, c = this.camera.position, L = this._shL || (this._shL = []); L.length = 0;
    for (const v of this.views.mobs.values()) { v.shadPick = false; if (v.seen !== false) { v._sd = (v.x - c.x) ** 2 + (v.z - c.z) ** 2; L.push(v); } }
    if (K > 0) { L.sort((a, b) => a._sd - b._sd); for (let i = 0; i < Math.min(K, L.length); i++) L[i].shadPick = true; }
  }

  frame() {
    /* frame cap (Settings > Frame cap): a steady 60 or 120 instead of a rate that swings with the fight */
    const cap = +this.settings.fpsCap || 0; if (cap) { const t = performance.now(), I = 1000 / cap; if (this._capN && t < this._capN - 1) return; this._capN = this._capN ? Math.max(this._capN + I, t - I) : t + I; } else this._capN = 0; /* (paced against a running target, not the last frame: on a 144 Hz screen a cap of 60 used to give 48 fps and 120 gave about 108; now they average 60 and 120) */
    let dt = Math.min(0.05, this.clock.getDelta());
    /* a big kill: a third of a second with the world at 30% speed (Nutty 2026-11-29, the Dying Light notes). Only where you play alone: an online game keeps one clock for everyone */
    this.now += dt;
    this.trackPerf(dt);
    this.pollPad(dt);
    if (this.mode === 'game') {
      // Game speed: run the whole simulation several steps per drawn frame, so it all (sim, timers, cooldowns) speeds up together.
      const n = this.paused || this.elemOpen ? 1 : SPEED.n;
      this.steps = n;
      for (let i = 0; i < n; i++) {
        if (i > 0) { this.now += dt; this.input.pressed.clear(); this.input.dx = this.input.dy = 0; this.input.mouseClicked = false; this.input.rightClicked = false; this.input.wheel = 0; }
        this.gameFrame(dt, i < n - 1);
      }
    } else if (this.headless) {
      if (this.mode === 'lobby' && this.party) this.lobbyTick();
    } else {
      if (this.mode === 'lobby' && this.party) this.lobbyTick();
      /* The opening movie (intro.js): plays over the title before anyone touches anything, and again after three idle minutes there. */
      if (this.intro) { this.intro.update(dt); if (this.intro) { this.render(this.intro.drawScene, this.intro.camera); this.input.pressed.clear(); this.input.dx = this.input.dy = 0; this.input.mouseClicked = false; this.input.rightClicked = false; this.input.wheel = 0; return; } }
      if (this.ps) this.ps.update(dt);
      if (this.intro) {}
      else if (this.introAuto && this.mode === 'menu' && this.root.dataset.screen === 's-title' && !this.split && performance.now() - Math.max(this.lastInput || 0, (this.pad && this.pad.lastUse) || 0, this.introSeen || 0) > 180000) this.startIntro();
      // The menu backdrop only needs about 30 fps; in split-screen draw it every other frame.
      this.menuAcc = (this.menuAcc || 0) + dt;
      if (!this.split || (this.menuFlip = !this.menuFlip)) {
        this.menu.update(this.menuAcc, this.menuMouse);
        this.menuAcc = 0;
        if (this.menu.paintOn && !this.headless) { if (this.gov) this.gov.beforeRender(); this.menu.drawPaint(this.renderer); }
        else this.render(this.menu.scene, this.menu.camera);
      }
    }
    this.input.pressed.clear();
    this.input.dx = this.input.dy = 0;
    this.input.mouseClicked = false;
    this.input.rightClicked = false;
    this.input.wheel = 0;
  }

  // The minimap picture (Nutty 2026-11-13: "a very detailed 2d version of the map itself"): the real scene drawn straight down from
  // above, once, into a small picture. Enemies, players and effects are left out; fog is switched off for the shot.
  snapMinimap() {
    const w = this.world, R = this.renderer; if (!w || !w.mapSpan) return;
    const N = 512, H = w.mapSpan / 2;
    const rt = (this._mapRT = this._mapRT || new THREE.WebGLRenderTarget(N, N, { depthBuffer: true }));
    const cam = (this._mapCam = this._mapCam || new THREE.OrthographicCamera(-H, H, H, -H, 1, 1600));
    cam.left = -H; cam.right = H; cam.top = H; cam.bottom = -H; cam.position.set(0, 700, 0); cam.up.set(0, 0, -1); cam.lookAt(0, 0, 0); cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
    const hide = [];
    const off = (o) => { if (o && o.visible) { o.visible = false; hide.push(o); } };
    if (this.player) off(this.player.model);
    for (const k of ['mobs', 'npcs', 'players']) if (this.views[k]) for (const v of this.views[k].values()) off(v.model || v.group || (v.rig && v.rig.root));
    if (this.views.boss) off(this.views.boss.model || this.views.boss.group);
    if (w.sky) off(w.sky); if (w.clouds) off(w.clouds); if (w.grassField) off(w.grassField); if (w.backdrop) off(w.backdrop);
    this.scene.traverse((o) => { if (o.isPoints || o.isSprite) off(o); }); // no smoke, fire or sparks in the picture
    const fog = this.scene.fog, bg = this.scene.background, prev = R.getRenderTarget(), sh = R.shadowMap.autoUpdate;
    /* fog thinned to nothing, not removed: without it every map material needs a second shader program, and compiling those made the two minimap shots at the start of a round 100-440 ms frames (fps-wip 2026-11-30) */
    const fd = fog && fog.density, fn = fog && fog.near, ff = fog && fog.far; if (fog) { if (fd !== undefined) fog.density = 0; else { fog.near = 1e6; fog.far = 2e6; } } R.shadowMap.autoUpdate = false;
    if (this.bake) { this.bake.mute = true; this.bake.setRadii(); }
    try {
      R.setRenderTarget(rt); R.clear(); R.render(this.scene, cam);
      /* The picture is read back without waiting for it (fps-wip 2026-11-30: the plain read stalled the frame 95-100 ms until the GPU had drawn
         the whole map): a pixel-pack buffer and a fence, picked up by mapPoll() on a later frame. WebGL 1 keeps the old wait. */
      const gl = R.getContext();
      if (gl.fenceSync && gl.PIXEL_PACK_BUFFER) {
        if (this._mapRead) { gl.deleteSync(this._mapRead.sync); gl.deleteBuffer(this._mapRead.buf); }
        const buf = gl.createBuffer(); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buf); gl.bufferData(gl.PIXEL_PACK_BUFFER, N * N * 4, gl.STREAM_READ);
        gl.readPixels(0, 0, N, N, gl.RGBA, gl.UNSIGNED_BYTE, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
        this._mapRead = { buf, sync: gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), N }; gl.flush();
      } else { const px = new Uint8Array(N * N * 4); R.readRenderTargetPixels(rt, 0, 0, N, N, px); this.mapPixels(px, N); }
    } catch (e) { /* keep the drawn map */ }
    R.setRenderTarget(prev); if (fog) { if (fd !== undefined) fog.density = fd; else { fog.near = fn; fog.far = ff; } } this.scene.background = bg; R.shadowMap.autoUpdate = sh;
    if (this.bake) { this.bake.mute = false; this.bake.setRadii(); }
    for (const o of hide) o.visible = true;
  }

  // The minimap picture, once the GPU has it ready (see snapMinimap).
  mapPoll() {
    const r = this._mapRead; if (!r) return;
    const gl = this.renderer.getContext(), st = gl.clientWaitSync(r.sync, 0, 0);
    if (st !== gl.ALREADY_SIGNALED && st !== gl.CONDITION_SATISFIED) { if (st === gl.WAIT_FAILED) { gl.deleteSync(r.sync); gl.deleteBuffer(r.buf); this._mapRead = null; } return; }
    this._mapRead = null;
    const px = new Uint8Array(r.N * r.N * 4);
    try { gl.bindBuffer(gl.PIXEL_PACK_BUFFER, r.buf); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, px); } finally { gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); gl.deleteSync(r.sync); gl.deleteBuffer(r.buf); }
    try { this.mapPixels(px, r.N); } catch (e) { /* keep the drawn map */ }
  }

  mapPixels(px, N) {
    {
      const c = this._mapCv || (this._mapCv = document.createElement('canvas')); c.width = c.height = N;
      const ctx = c.getContext('2d'), img = ctx.createImageData(N, N), d = img.data;
      // linear light to screen colours (the target is not tone-mapped), lifted a little so the map reads at a glance
      // a dark map (the forest, the graveyard) is lifted until it reads as clearly as a bright one
      let sum = 0, cnt = 0; for (let i = 0; i < px.length; i += 64) { sum += px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11; cnt++; }
      const gain = Math.max(1, Math.min(4, 62 / Math.max(4, sum / cnt)));
      const lut = Uint8ClampedArray.from({ length: 256 }, (_, i) => Math.pow(Math.min(1, (i / 255) * gain), 1 / 2.2) * 255);
      for (let y = 0; y < N; y++) { const src = (N - 1 - y) * N * 4, dst = y * N * 4; for (let x = 0; x < N * 4; x += 4) { d[dst + x] = lut[px[src + x]]; d[dst + x + 1] = lut[px[src + x + 1]]; d[dst + x + 2] = lut[px[src + x + 2]]; d[dst + x + 3] = 255; } }
      ctx.putImageData(img, 0, 0);
      this.ui.minimapBase(c);
    }
  }

  render(scene, camera) {
    if (this.headless) return;
    if (this._mapRead) this.mapPoll();
    if (this.mapShots && scene === this.scene && this.mode === 'game' && performance.now() > this.mapShots[0]) { this.mapShots.shift(); if (!this.mapShots.length) this.mapShots = null; this.snapMinimap(); }
    if (scene === this.scene) this.firstUseStep();
    if (this.gov) this.gov.beforeRender();
    // Behind a scope your own body and gun are left out of the picture (scope.js), so nothing can block the glass.
    const me = this.scope && this.scope.zoomed && scene === this.scene && this.player ? this.player.model : null, was = me && me.visible;
    if (me) me.visible = false;
    if (ART) artFrame(this, scene);
    if (this.bake) this.bake.pre(scene);
    if (this.composer) {
      this.renderPass.scene = scene;
      this.renderPass.camera = camera;
      this.composer.render();
    } else this.renderer.render(scene, camera);
    if (this.bake) this.bake.post();
    if (me) me.visible = was;
  }

  trackPerf(dt) {
    if (this.bake) this.bake.tick(this.now); // late scenery is baked in as it appears
    if (this.gov) { this.gov.tick(dt); return; } // the governor keeps fps and quality
    this.frameTimes.push(dt);
    if (this.frameTimes.length < (this.split ? 60 : 120)) return;
    const avg = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length;
    this.frameTimes = [];
    this.fps = Math.round(1 / avg);
  }

  // The host left: this player runs the party from now on (same code, same lobby).
  becomeHost(why) {
    const lb = this.lastHostLb || {};
    this.isHost = true;
    this.duelMode = !!lb.dm; this.partyPublic = lb.pub !== 0;
    if (lb.rl != null) this.settings.roundLen = lb.rl === 0 ? 0 : 10;
    this.settings.mu = (lb.mu | 0) & MU_MASK;
    this.sim = new HostSim(this); this.sim.phase = 'lobby';
    this.party.promoted = false;
    this.party.set({ host: 1, rdy: 0, lb: this.lbInfo(), w: this.sim.snapshot() });
    this.ui.toast(why || 'The host left. You are the host now, so the lobby stays open.', 'good');
    if (this.mode === 'game') this.backToLobby();
    else this.ui.renderLobby();
  }

  // Online lobby: when the host is gone for a few seconds, the player who joined earliest takes over.
  checkHostGone(host, peers) {
    if (this.isHost || this.party.kind === 'solo' || this.party.kind === 'local') { this.hostGoneAt = null; return; }
    if (host && host.p.lb) this.lastHostLb = host.p.lb;
    if (this.party.kind === 'peer') { if (this.party.promoted) this.becomeHost(); return; } // the relay handoff is done in net.js
    if (host) { this.hostGoneAt = null; return; }
    if (this.hostGoneAt == null) this.hostGoneAt = performance.now();
    if (performance.now() - this.hostGoneAt < 3000) return;
    const order = peers.filter((p) => p.p && p.p.n).sort((a, b) => ((a.p.jt || 9e15) - (b.p.jt || 9e15)) || (a.id < b.id ? -1 : 1));
    if (order[0] && order[0].me) this.becomeHost();
  }

  lobbyTick() {
    const peers = this.party.peers();
    const host = this.hostPeer(peers);
    this.checkHostGone(host, peers);
    if (this.isHost && this.sim && this.sim.phase === 'lobby' && this.mode !== 'lobby') return;
    if (this.isHost) {
      this.party.set({ w: this.sim.snapshot() });
      if (this.sim.phase !== 'lobby' && this.waitAssets()) this.enterGame();
      else if (this.party.kind === 'local') this.couchCountdown();
    } else if (host && host.p.w && host.p.w.ph && host.p.w.ph !== 'lobby' && !['over', 'win', 'dend'].includes(host.p.w.ph) && this.rejoinFor(host.p.w)) {
      /* back in a match you left: no select screen, straight in with what you had */
      const rj = this.rejoinFor(host.p.w);
      if (!this._rjSet) { this._rjSet = true; this.hordeMode = !!rj.horde; Object.assign(this.loadout, rj.lo); this.party.set({ ch: rj.lo.ch, sk: rj.lo.sk, c: rj.lo.c, wp: rj.lo.w }); this.ui.busy('Rejoining your match…'); }
      if (this.waitAssets()) { this._rjSet = false; this.ui.busy(null); this.enterGame(); this.applyRejoin(rj); }
    } else if (host && host.p.w && host.p.w.ph && host.p.w.ph !== 'lobby' && !['over', 'win', 'dend'].includes(host.p.w.ph) && this.loadOk(this.loadout.w) && (this.ready || !this.ui.flipOn())) {
      if (this.waitAssets()) this.enterGame(); // a late joiner goes in when they press Ready Up on the Element page
    }
  }

  // Couch lobby: once every seat is armed and ready the run starts after a short, cancellable countdown.
  couchCountdown() {
    const ms = this.lobbyMembers();
    const ok = ms.length >= (this.couch ? 2 : 1) && ms.every((m) => m.p.rdy && this.loadOk(m.p.wp));
    let left = 0;
    if (this._dv) { if (!ok) this.duelVoteCancel(); this.cdAt = null; if (this.party.mine.cd) this.party.set({ cd: 0 }); return; } // stage vote in progress
    if (ok) {
      if (this.cdAt == null) this.cdAt = this.now + 3;
      left = Math.max(1, Math.ceil(this.cdAt - this.now));
      if (this.now >= this.cdAt) { this.cdAt = null; this.party.set({ cd: 0 }); this.startRun(); return; }
    } else this.cdAt = null;
    if ((this.party.mine.cd || 0) !== left) this.party.set({ cd: left });
  }

  gameFrame(dt, quiet = false) {
    let vdt = dt * (this.steps || 1); // visuals advance once per drawn frame by the whole stretch
    const peers = this.party.peers();
    this.myId = this.party.myId;
    // Solo and couch co-op stop the whole game while someone chooses an element; online play carries on.
    const kind = this.party.kind;
    const choosing = (kind === 'solo' || kind === 'local' || this.alone) && (this.elemOpen || (kind === 'local' && peers.some((q) => !q.me && q.p && q.p.lc)));
    const duelHold = this.duel && (['dcount', 'dpick'].includes(this.phase) || (this.phase === 'dend' && this.now - (this.dendAt || 0) > 2.2));
    const frozen = (this.paused && (kind === 'solo' || this.alone || (kind === 'local' && !!this.bot))) || choosing;
    const paused = frozen || duelHold; // the duel's countdown and power-up rounds stop the fight, but the host's clock for them keeps running
    // Going into a pause thaws everyone: the clock that melts the ice would stop with the rest of the fight.
    if (duelHold && !this._duelHeld && this.player) { this.el.thawAll(); this.player.clearStatus(); }
    this._duelHeld = duelHold;
    // Host migration (room / tab transports only).
    let host = this.hostPeer(peers);
    if (!this.isHost && !host && this.lastW && this.party.kind !== 'peer') {
      this.hostLostT = (this.hostLostT || 0) + dt;
      const ingame = peers.filter((p) => p.p && p.p.ig).sort((a, b) => (a.id < b.id ? -1 : 1));
      if (this.hostLostT > 3 && ingame[0] && ingame[0].me) {
        this.isHost = true;
        this.sim = HostSim.fromSnapshot(this, this.lastW);
        this.party.set({ host: 1 });
        this.ui.toast('The host left. You are now hosting.', '');
      }
    } else this.hostLostT = 0;
    if (!this.isHost && this.party.kind === 'peer') {
      if (host && host.p.lb) this.lastHostLb = host.p.lb;
      if (this.party.promoted) {
        /* The host left in the middle of a match: the next player who joined carries the same match on from where it was (Nutty 2026-11-18),
           and the game stays on the Quickplay list. Only when that is impossible does everyone go back to the lobby. */
        let carried = false;
        try {
          if (this.lastW && !this.duel) {
            const lb = this.lastHostLb || {};
            this.sim = HostSim.fromSnapshot(this, this.lastW);
            this.isHost = true; this.partyPublic = lb.pub !== 0; this.party.promoted = false;
            this.party.set({ host: 1, lb: this.lbInfo(), w: this.sim.snapshot() });
            this.advertiseTick();
            this.ui.toast('The host left. You are the host now and the match goes on.', 'good');
            carried = true;
          }
        } catch (e) { console.warn('host handover', e); }
        if (!carried) { this.becomeHost('The host left. You are the host now: everyone is back in the lobby.'); return; }
      }
      if (!host && this.party.status !== 'ok' && !this.hostGoneShown) { this.hostGoneShown = true; this.ui.toast(this.party.status === 'migrating' ? 'The host left. Moving the party to a new host…' : 'Lost connection to the host.', 'bad'); }
      if (host) this.hostGoneShown = false;
    }

    if (this.isHost && !frozen) {
      this.sim.update(dt, peers);
      this.snapT = (this.snapT || 0) - dt;
      if (this.snapT <= 0) { this.snapT = 0.05; this.myW = this.sim.snapshot(); this.party.set({ w: this.myW }); }
    }
    host = this.isHost ? { p: { w: this.myW || this.sim.snapshot() } } : host;
    const w = host && host.p.w;
    if (w) { this.lastW = w; this.syncWorld(w, dt); }
    if (this.mode !== 'game') return; // the host went back to the lobby (Run it back): this seat just left the game
    if (this.isHost && this.sim && this.world && this.sim.phase !== 'lobby' && this.sim.seed && this.world.seed !== this.sim.seed) { if (this.sim.duel) this.duelArena = this.sim.arena | 0; this.loadRound(this.sim.seed, this.sim.round); } // never let the world fall behind the sim
    if (!this.world) { this.ui.waiting(true); if (!quiet) this.render(this.scene, this.camera); return; }
    this.ui.waiting(false);

    const p = this.player;
    if (p.elemPending > 0 && !this.elemOpen && !this.shopOpen && !this.blessOpen && p.alive && !p.out) this.openElem();
    if (this.duel && this.phase === 'dpick' && this.dp > (this.dpDone || 0) && !this.elemOpen && !this.duelEndOpen) this.openElem('duel');
    if (this.elemOpen) this.elemKeys();
    if (this.duel && this.phase === 'dend' && !this.duelEndOpen && this.now - (this.dendAt || 0) > 1.6) this.showDuelEnd();
    if (this.brain) {
      this.brain.ui(dt);
      if (this.brain.mode === 'run') {
        if (this.input.pressed.has('KeyP')) this.takeOver();
        if (this.input.pressed.has('KeyT')) this.cycleSpeed();
      }
    }
    if (!this.brain && this.input.pressed.has('KeyP')) this.giveToCpu();
    for (let i = this.timers.length - 1; i >= 0; i--) {
      const t = this.timers[i];
      if (paused) continue;
      t.t -= dt;
      if (t.t <= 0) { this.timers.splice(i, 1); t.fn(); }
    }
    if (!paused) {
      const uiBlocking = this.shopOpen || this.blessOpen || this.phase === 'spaceq' || (this.elemOpen && this.elemStops());
      const inp = this.brain && !uiBlocking && (!this.duel || this.phase === 'duel') ? this.brain.step(dt) : uiBlocking || (this.duel && this.phase !== 'duel') ? this.frozenInput() : this.ui.boardOn && !this.brain ? this.boardInput() : !this.inputLive() ? this.frozenInput() : this.input;
      if (this.phase === 'vote' && !p.out) this.voteKeys();
      if ((this.phase === 'bless' || this.horde) && this.blessOpen) this.blessKeys();
      if (this.phase === 'spaceq' && this.isHost) { if (this.input.pressed.has('Digit1')) this.answerSpace(true); else if (this.input.pressed.has('Digit2')) this.answerSpace(false); }
      if (this.horde && this.hw) this.hordeReadyKey();
      p.update(dt, inp);
      this.interactions();
    }
    this.syncTombs();
    this.summonSweep();
    this.ui.hitDirTick(dt);
    if (quiet) { this.publish(); return; }
    this.tameHeld();
    if (this._healT > 0 && (this._healT -= dt) <= 0) { healNormals(this.scene); this._healT = 5; } // new enemy bodies arrive all round; already-checked geometry is skipped
    this.warmTick(dt); if (!(this.gore && this.gore._cutF === (this.gore._fr | 0))) lodStep(dt > 1 / 45 ? 0.3 : 1); /* (round 50: distance copies a body asked for, a slice a frame) */ /* (round 51: not on a frame that cut a body: the first kill of a fight paid for a slice of it as well) */
    this.bulletTimeFx(dt);
    const rdt = vdt; vdt *= MU.bt; // Bullet Time: the world's visuals (enemies, effects, grass) follow the slowed clock; players do not
    this.updateRemotePlayers(peers, rdt);
    this.recoilStep(dt);
    this.updateCamera(dt);
    this.updateAim();
    this.fx.fpView = !!this.fpNow; this.fx.noSwipe = !!(this.fpNow && this._parryAt != null && this.now - this._parryAt > -0.02 && this.now - this._parryAt < 4.5 / 60);
    if (this._smear) { const k = 1 - (this.now - this._smearAt) / 8; if (k <= 0) { this._smear.g.visible = false; this._smear = null; } else this._smear.m.opacity = 0.9 * Math.min(1, k * 1.6); }
    if (!paused && this.fpNow && this._tipAt === this.now && this._tipW) { this._tipW.updateWorldMatrix(true, false); const tw = this._tipL.clone().applyMatrix4(this._tipW.matrixWorld), tn = tw.clone().project(this.camera); this.fx.tipTrail(tw, Math.abs(tn.x) > 1.02 || Math.abs(tn.y) > 1.02 || tn.z > 1); } /* (the first-person tip trail, critic round 5: see fx.js tipTrail) */
    if (!paused) {
      this.fx.update(vdt);
      this.world.update(vdt, this.now, this.warmBudget(dt));
      this.ambient(dt);
    }
    this.pickShadows();
    for (const v of this.views.mobs.values()) v.update(vdt, this.world, this.camera, this.fx);
    this.views.dying = this.views.dying.filter((v) => { if (v.dying(vdt)) return true; v.dispose(); return false; });
    { const D = this.views.dying; for (const v of D) { const r = v.rig; if (!r || !(r.dieT >= 0 || v.preDie != null) || r.dieT > 0.35 || v._clrd) continue; v._clrd = 1; for (const o of D) { const q = o.rig; if (o === v || !q || !(q.dieT > 0.3) || Math.hypot(o.x - v.x, o.z - v.z) > 2.9) continue; /* (round 50: 2.9 m: at 2.4 an arm still landed 0.83 m from the body before) */ /* (critic review 42: 2.2 m: a falling body lands up to about 2 m from where it stood) */ /* (critic review 43: the older body keeps its own timer, the owner's rule: only the newcomer moves) */ const dx = v.x - o.x, dz = v.z - o.z, dl = Math.hypot(dx, dz) || 1, need = 2.9 - Math.hypot(dx, dz); if (need > 0 && !(v._slide && v._slide.rem > 0)) v._slide = { ux: dx / dl, uz: dz / dl, rem: need }; } } { const H = this._dsH || (this._dsH = new THREE.Vector3()), H2 = this._dsH2 || (this._dsH2 = new THREE.Vector3()); for (const v of D) { const r = v.rig, hb = r && r.b && r.b.get('Hips'); if (hb && v.model && r.dieT > (r.fallT || 0.6) + 0.25 && r._sinkT == null) { hb.getWorldPosition(H); const up = H.y - this.world.heightAt(H.x, H.z) - 0.13; if (up > 0.005) v.model.position.y -= Math.min(up, 1.2 * vdt); } /* (critic review 45: a body that comes to rest kneeling or propped on its hands settles flat: its hips are let down to 0.13 m over the next frames) */ if (hb && v.model && r.dieT >= 0 && r.dieT < 1.0 && r._sinkT == null && !globalThis.__noFloor) { hb.getWorldPosition(H); const lo = H.y - this.world.heightAt(H.x, H.z); if (lo < 0.02) v.model.position.y += 0.02 - lo; } /* (round 51: a body cut while low, crouched or lunging, went on down with the fall and its hips passed 0.4 m under its own ground; while it falls its hips are kept at its ground) */ if (!hb || !v.model || !(r.dieT >= (globalThis.__gpT0 ?? 0.1)) || r.dieT > 1.2) continue; /* (round 51: from 0.1 s into the fall, as the clearing slide: from the blow itself the struck body was pushed off under the blade) */ hb.getWorldPosition(H); for (const o of D) { if (o === v) continue; const q = o.rig, ob = q && q.b && q.b.get('Hips'); if (!ob || !(q.dieT > r.dieT)) continue; ob.getWorldPosition(H2); const dx = H.x - H2.x, dz = H.z - H2.z, d = Math.hypot(dx, dz); const DS = globalThis.__dsGap ?? 2.1; if (d > DS || d < 1e-3) continue; const st = Math.min(DS - d, 2.6 * vdt); /* (round 47: 2.1 m, was 1.7: a hand or foot still came within 0.45 m of the next body in 9 of 156 samples) */ v.model.position.x += dx / d * st; v.model.position.z += dz / d * st; v.x += dx / d * st; v.z += dz / d * st; } } } /* (critic review 44: while a body falls, its own hips are kept 1.7 m from the hips of every body that went down before it, lying or still falling) */ for (const v of D) { const S = v._slide; if (!S || !(S.rem > 0) || !v.model || !(v.rig && v.rig.dieT >= 0.1)) continue; /* (round 51: not before 0.1 s into the fall: from the blow itself, the struck body slid away under the blade, and the sword overhead met it 2.5-2.9% of the view off the body at the hit, from 1.3%) */ const st = Math.min(S.rem, 2.4 * vdt); v.model.position.x += S.ux * st; v.model.position.z += S.uz * st; v.x += S.ux * st; v.z += S.uz * st; S.rem -= st; } } /* (critic review 42: and the new body is carried aside as it falls, up to 2.2 m clear of the old one, so it never comes down across it) */ /* (critic review 40: a body coming down where an older one lies: the older one goes into the ground at once, four times as fast, so the new one never lands on or through it) */
    { const pp = this.player && this.player.pos, D = this.views.dying; if (pp && D.length > LIE_MAX) { let L = null; for (const v of D) { const r = v.rig; if (r && r.dieT > 0.9 && r._sinkT == null && Math.hypot(v.x - pp.x, v.z - pp.z) < 5) (L || (L = [])).push(v); }
      if (L && L.length > LIE_MAX) { L.sort((a, b) => b.rig.dieT - a.rig.dieT); for (let i = 0; i < Math.min(1, L.length - LIE_MAX); i++) L[i].rig._sinkT = L[i].rig.dieT; } /* (round 53: one a frame, so bodies over the limit go one after another, not three at once) */ } } /* (critic review 18: up to 8-9 bodies within 4 m at the floor's peaks. Past BODY_MAX bodies down within 4 m, the oldest that have landed start into the ground at once, not after lying) */ { const pp = this.player && this.player.pos, D = this.views.dying; if (pp && D.length > BODY_MAX) { const N = D.filter((v) => v.rig && v.rig.dieT >= 0 && v.rig._sinkT == null && Math.hypot(v.x - pp.x, v.z - pp.z) < 4.5); if (N.length > BODY_MAX) { N.sort((a, b) => b.rig.dieT - a.rig.dieT); let x = Math.min(1, N.length - BODY_MAX); for (const v of N) { if (x <= 0) break; if (v.rig.dieT > 0.5) { v.rig._sinkT = v.rig.dieT; x--; } } } } /* (critic review 19: never more than 5 down within 4 m, and no body landing on another. Past BODY_SEEN within 4.5 m, the one furthest into the ground is let go now; a body that starts to fall within 0.9 m of one lying still sends that one into the ground) */ { const pp = this.player && this.player.pos, D = this.views.dying; if (pp && D.length > 1) { const A = D.filter((v) => v.rig && v.rig.dieT >= 0 && !(v.rig._sinkT < v.rig.dieT - 5) && Math.hypot(v.x - pp.x, v.z - pp.z) < 4.5); if (A.length > BODY_SEEN) { const S = A.filter((v) => v.rig._sinkT != null).sort((a, b) => (a.rig._sinkT - a.rig.dieT) - (b.rig._sinkT - b.rig.dieT)); S.push(...A.filter((v) => v.rig._sinkT == null && v.rig.dieT > 0.8).sort((a, b) => b.rig.dieT - a.rig.dieT)); for (let i = 0; i < Math.min(S.length, A.length - BODY_SEEN, 1); i++) S[i].rig._sinkT = S[i].rig.dieT - 9; } for (let i = 0; i < A.length; i++) for (let j = i + 1; j < A.length; j++) { const a = A[i], b = A[j]; if ((a.rig.dieT > 1.6 && b.rig.dieT > 1.6) || !a.model || !b.model) continue; const wa = a.rig.dieT > 1.6 ? 0 : b.rig.dieT > 1.6 ? 2 : 1, wb2 = 2 - wa; /* (a body already lying stays put; the new one slides off it) */ const ha = a.rig.b && a.rig.b.get("Hips"), hb = b.rig.b && b.rig.b.get("Hips"); if (!ha || !hb) continue; const pa = ha.getWorldPosition(_v1), pb = hb.getWorldPosition(_v2); let dx = pb.x - pa.x, dz = pb.z - pa.z; /* (where the bodies are, not where they stood) */ const d = Math.hypot(dx, dz); if (d > 1.5) continue; if (d < 1e-3) { dx = 1; dz = 0; } else { dx /= d; dz /= d; } const m = Math.min(1.5 - d, 3.5 * vdt) / 2; /* (critic review 28: a lying body is 2.5 m long; 1.5 m between hips keeps them off each other) */ a.model.position.x -= dx * m * wa; a.model.position.z -= dz * m * wa; b.model.position.x += dx * m * wb2; b.model.position.z += dz * m * wb2; a.x = a.model.position.x; a.z = a.model.position.z; b.x = b.model.position.x; b.z = b.model.position.z; } /* (two bodies falling together slide apart, up to 0.9 m, so one does not land on the other) */ for (const v of A) if (v.rig.dieT < 0.05 && !v._stk) { v._stk = 1; for (const u of A) if (u !== v && u.rig._sinkT == null && u.rig.dieT > 0.5 && Math.hypot(u.x - v.x, u.z - v.z) < 0.9) u.rig._sinkT = u.rig.dieT; } } } } /* (critic review 11: the pile at your feet took over a quarter of the view in a Lucille fight, 14-16 bodies down at once. At most LIE_MAX bodies lie still within 9 m of the player; past that the longest-lying goes into the ground now) */
    if (this.gore) this.gore.update(vdt);
    { const hf = (v) => { if (v._gore && v.rig && v.model) v.headlessFloor(); }; for (const v of this.views.dying) hf(v); for (const v of this.views.mobs.values()) if (v.preDie != null) hf(v); } /* (round 55: a cut body is checked again last, after the slides above and after this frame's cuts: on a steep slope a slide of 4 cm changes the ground under the hips by as much, so a body brought down to the line sat 2 cm over it for 20 frames, and a kneeling body kept at its ground in the fall ended 0.056 m under it) */
    for (const v of this.views.npcs.values()) v.update(vdt, this.world, this.camera, this.fx);
    if (this.views.boss) { this.views.boss.update(vdt, this.world, this.camera, this.fx); this.bossLaserFx(); }
    if (this.views.demon) this.views.demon.update(vdt, this.world, this.camera, this.fx);
    this.contactPass();
    this.publish();
    if (!this.headless) { this.ui.updateHud(dt); this.allyTags.update(); }
    this.pickups.update(vdt);
    this.chests.update(vdt);
    if (this.stalls && this.player) updateStalls(this.stalls, this.player, vdt, this.now);
    this.muFx.update(vdt);
    this.render(this.scene, this.camera);
  }

  // Bullet Time look and sound: colour drains, the edges darken, and a low whoosh marks time bending and snapping back.
  bulletTimeFx(dt) {
    const m = 1 - (MU.bt - 0.2) / 0.8, was = this._btM || 0;
    if (m === was && !m) return;
    this._btM = m;
    const on = m > 0.35, hud = this.ui && this.ui.$('#hud');
    if (on !== !!this._btOn) {
      this._btOn = on;
      if (hud) hud.classList.toggle('bt', on);
      this.audio.play(on ? 'bt_in' : 'bt_out', 0.7);
    }
    const gp = this.gradePass;
    if (gp && gp.uniforms.uSat) {
      const u = gp.uniforms;
      if (!was || this._btBase === undefined || this._btGp !== gp) { if (!was || this._btGp !== gp) this._btBase = [u.uSat.value, u.uVig.value]; this._btGp = gp; }
      u.uSat.value = this._btBase[0] * (1 - 0.5 * m);
      u.uVig.value = this._btBase[1] + 0.45 * m;
    }
  }

  pollPad(dt) {
    if (this.intro || this.ps) { /* the movie and the title screen read the controller themselves: keep the menu from seeing those presses */
      const p = this.pad.get && this.pad.get(); if (p) { const b = p.buttons.map((x) => x.pressed || x.value > 0.5); this.pad.prev = b; if (b.some(Boolean)) this.pad.lastUse = performance.now(); }
      return;
    }
    if (this.mode === 'game' && this.pad.boardEdge()) this.ui.board(!this.ui.boardOn, true); /* touchpad (Xbox: both sticks): scoreboard on / off */
    const overlay = this.root.querySelector('.overlay.on:not(.soft)');
    const inGame = this.mode === 'game' && !overlay && !this.shopOpen && !this.blessOpen && !this.root.dataset.screen && !(this.ui.boardOn && this.pad.active); /* a menu screen opened over the game (Settings from the pause menu) is steered like any menu: the controller did nothing there (Nutty 2026-11-19) */
    if (!inGame) {
      const walk = this.mode === 'game' && this.ui.boardOn && this.pad.active && !overlay && !this.shopOpen && !this.blessOpen && !this.root.dataset.screen; /* scoreboard up: the left stick still walks, the d-pad steers the board (Nutty 2026-11-19) */
      this.pad.release(this.input); this.pad.nav(this.root, dt, walk); if (walk) this.pad.moveOnly(this.input); return;
    }
    const wasActive = this.pad.active;
    const ev = this.pad.apply(this.input, dt, this.now);
    if (!ev) return;
    if (this.pad.active !== wasActive) { this.ui.setLocked(this.inputLive(), false); this.ui.padHints(); }
    // With the lobby's CPU Run box checked, D-pad up toggles who plays: hands the run to the CPU, or takes it back. Unchecked it does nothing.
    if (ev.du && this.autoplay && !this.elemOpen) { if (this.brain && this.brain.mode === 'run') this.takeOver(); else if (!this.brain) this.giveToCpu(); return; }
    if (this.elemOpen && !this.elemStops()) {
      // Online the run carries on, so the D-pad doubles as the picker: left/right choose, X (DualShock) / A (Xbox) confirms (Nutty 2026-11-12; it was D-pad up).
      const I = this.input;
      if (ev.dl) { I.pressed.delete('Digit1'); this.elemMove(-1); }
      if (ev.dr) { I.pressed.delete('Digit2'); this.elemMove(1); }
      if (ev.du) this.elemMove(0, -1);
      if (ev.dd) this.elemMove(0, 1);
      if (ev.a) { I.pressed.delete('Space'); I.keys.delete('Space'); this.elemConfirm(); } // the press picks, it does not also jump
    }
    if (ev.dd && !this.elemOpen) this.cycleSpeed();
    // D-pad left / right: previous / next weapon, round all three slots. In the vote and
    // the element picker those same presses stay the 1 / 2 choices, so only turn them into a cycle outside those.
    if ((ev.dl || ev.dr) && !this.elemOpen && this.phase !== 'vote') { const I = this.input; I.pressed.delete('Digit1'); I.pressed.delete('Digit2'); I.wheel = ev.dr ? 1 : -1; }
    if (ev.shop) this.toggleShop();
    if (ev.pause) { this.padPaused = true; this.ui.setLocked(false, false); }
  }

  /* Controller rumble (strength 0..1, milliseconds), where the browser and the pad support it. */
  rumble(k, ms) {
    try {
      const nw = performance.now(); if (nw - (this._rmT || 0) < 45 && k <= (this._rmK || 0)) return; this._rmT = nw; this._rmK = k; /* a stronger one may cut in; equal ones do not pile up */
      if (!this.pad || !this.pad.active || !navigator.getGamepads) return;
      for (const gp of navigator.getGamepads()) { const va = gp && gp.vibrationActuator; if (va && va.playEffect) { va.playEffect('dual-rumble', { duration: ms, strongMagnitude: Math.min(1, k), weakMagnitude: Math.min(1, k * 0.7) }); break; } }
    } catch {}
  }

  /* Scoreboard up (Nutty 2026-11-19): you can still walk, jump and sprint; nothing fires and the view stays where it is. */
  boardInput() { const I = this.input, f = this.frozenInput(); f.keys = I.keys; f.ax = I.ax || 0; f.ay = I.ay || 0; return f; }
  /* Where a fallen Horde player gets back up (Nutty 2026-11-19): never on the spot they died. Each map has a ring of spawn points;
     the one chosen is clear ground, well away from that spot and as far from the enemies as it can be. */
  hordeRespawn(x, z) {
    const w = this.world, pts = [[0, 0]];
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; pts.push([Math.sin(a) * 34, Math.cos(a) * 34], [Math.sin(a + 0.39) * 68, Math.cos(a + 0.39) * 68]); }
    let best = null, bs = -1;
    for (const [px, pz] of pts) {
      if (Math.hypot(px - x, pz - z) < 24 || w.blocked(px, pz, 1.2) || (w.noPlace && w.noPlace(px, pz, 1.2))) continue;
      let near = 60; for (const v of this.views.mobs.values()) near = Math.min(near, Math.hypot(v.x - px, v.z - pz));
      if (this.views.boss) near = Math.min(near, Math.hypot(this.views.boss.x - px, this.views.boss.z - pz) * 0.6);
      const sc = near + Math.random() * 6;
      if (sc > bs) { bs = sc; best = [px, pz]; }
    }
    return best;
  }
  frozenInput() {
    return { keys: new Set(), pressed: new Set(), dx: 0, dy: 0, mouseDown: false, mouseClicked: false, rightClicked: false, aimHeld: false, wheel: 0 };
  }

  publish() {
    const p = this.player;
    const now = this.now;
    this.fxOut = this.fxOut.filter((f) => now - f.t < 1.5);
    this.party.set({
      ...p.presence(),
      n: this.myName, ch: this.loadout.ch, sk: this.loadout.sk, c: this.loadout.c, wp: this.loadout.w, ig: 1,
      h: this.hits.slice(-60),
      rq: this.reqs.slice(-20),
      f: this.fxOut.map((f) => f.e),
      v: this.myVote,
      hr: this.myReady || 0,
      lc: this.elemOpen ? 1 : 0,
      dk: this.dpDone || 0,
      host: this.isHost ? 1 : 0,
    });
  }

  // ---------------- networking sync ----------------
  syncWorld(w, dt) {
    // The sim publishes a new snapshot about every 50 ms; frames in between would only re-apply the same one.
    if (w === this.syncedW && this.world) return;
    this.syncedW = w;
    if (w.ep !== this.epoch) { this.epoch = w.ep; this.lastEv = 0; }
    if (w.ph === 'lobby') { if (!this.isHost) this.backToLobby(); return; }
    this.runSeed = w.rs || 0;
    MU.on = w.du ? 0 : (w.mu | 0) & MU_MASK;
    MU.bt = MU.on & BULLET_TIME ? Math.min(1, Math.max(0.05, (w.bt || 100) / 100)) : 1;
    if (MU.on && this.runStats) this.runStats.mutated = true; // a mutator run counts toward nothing
    this.duel = !!w.du; this.dp = w.dp || 0; this.dpt = w.pt || 0; this.duelWinner = w.wn || '';
    this.duelArena = this.duel ? (((w.ar | 0) % DUEL_BIOMES.length) + DUEL_BIOMES.length) % DUEL_BIOMES.length : 0; // which Duel Arena the host picked for this match
    { // Horde Mode: wave, enemies left, wave size, break clock, boss
      const was = this.hw ? this.hw[0] : 0;
      this.horde = !!w.hw; this.hw = w.hw || null;
      if (this.horde && this.hw[0] !== was) this.onWave(this.hw[0], was);
    }
    if (!this.world || this.world.seed !== w.sd || (this.duel && this.world.arenaIdx !== this.duelArena)) { this.loadRound(w.sd, w.rd);
      /* a returning player stands where they left (same map only) with the health they left with, not a fresh map's full heal */
      const rj = this._rj; if (rj && this.player) { this._rj = null; const p = this.player; if (rj.sd === w.sd && rj.pos && isFinite(rj.pos[0])) p.placeAt(rj.pos[0], rj.pos[1]); p.hp = Math.max(1, Math.min(p.stats.maxHp, rj.hp)); } }
    if (this.horde && this.player) { // the break has just begun: every player posts their wave numbers, and the summary goes up
      const rest = this.hw[3] > 0 && this.hw[0] > 0;
      if (rest && this._hsWave !== this.hw[0]) {
        this._hsWave = this.hw[0];
        const b = this.waveBase || { k: 0, pc: 0 }, p = this.player;
        this.party.set({ hs: [this.hw[0], p.totalKills - b.k, this.runStats.pcEarned - b.pc, p.pc] });
        this.ui.waveSummary(this.hw[0]);
        if (!p.alive || p.out) { // the wave is beaten: everyone who fell is back on their feet, next to a teammate
          const mate = [...this.views.players.values()].find((v) => v.alive);
          if (mate) p.placeAt(mate.pos.x + 1.5, mate.pos.z + 1.5);
          p.revive(1); p.deadT = 0; p.invulnUntil = this.now + 5; this.spec = null;
          if (this.shopOpen && this.hshop) { try { this.closeShop ? this.closeShop() : null; } catch {} }
          this.ui.toast('Wave beaten. You are back in the fight.', 'good');
        }
      }
    }
    this.round = w.rd;
    if (w.ph === 'play' && MU.on && this.round !== this._muRound) { this._muRound = this.round; this.ui.mutatorBanner(muList(MU.on), this.round === 0 ? 5 : 0); this.audio.play('mu_sting', 0.8); }
    if (w.ph === 'play' && this.round !== this._dailyRound) { this._dailyRound = this.round; if (this.dailyOn()) { Dailies.best('round', this.round + 1); if (stageIdx(this.runSeed, this.round) === 7) Ach.add('space'); } }
    this.tl = w.tl;
    this.endless = w.rl === 0;
    this.voteTally = w.vt;
    const ak = (w.ak && w.ak[this.party.myId]) || 0;
    if (ak) this.hits = this.hits.filter((h) => h[0] > ak);
    const rk = (w.rk && w.rk[this.party.myId]) || 0;
    if (rk) this.reqs = this.reqs.filter((r) => r[0] > rk);

    // Mobs. Building one body costs a few milliseconds (its skeleton is cloned and its gear fitted and collapsed
    // into the skin), so a whole wave arriving on one frame used to drop that frame. Only a handful are built per
    // frame now and the rest follow on the next ones; they arrive 55 m or more away, so none is seen to turn up late.
    const seen = new Set();
    const tint = this.world.biome.mobTint;
    let made = 0; const dEv = (w.e || []).some((e) => e[0] === 'd' && e[1] > this.lastEv), G9 = this.gore, cutNow = G9 && G9._cutF != null && (G9._fr | 0) - G9._cutF <= 1;
    const mkCap = (dEv || cutNow) && (this._mkWait | 0) < 3 ? 0 : 6; this._mkWait = mkCap ? 0 : (this._mkWait | 0) + 1; /* (round 52: not on a frame where a body dies or is cut: the fight's first kill and a new body built on the same frame took 2.8 MB and 20-25 ms together. Waits at most 3 frames) */
    for (const row of w.m || []) {
      seen.add(row[0]);
      let v = this.views.mobs.get(row[0]);
      if (!v && made >= mkCap) continue; // (its id stays in `seen`, so nothing is removed and it is built next frame)
      if (!v) { made++; v = new MobView(this.scene, row, tint); v.game = this; this.views.mobs.set(row[0], v); if (v.rig && this.gore) this.gore.prewarm(v.rig); if (!this._barWarm && v.bar && v.bar.children.length) { this._barWarm = 1; this._warmBar(v.bar); } if (!this._fxWarm && this.fx && this.player) { this._fxWarm = 1; const P0 = this.player.pos, q = [P0.x, this.world.heightAt(P0.x, P0.z) - 4, P0.z]; try { this.fx.shockwave(q, 3.4, 0xfff2c0, 0.32); this.fx.impact(q, [1, 1, 1]); this.fx.meleeHit(q, [0, 0, 1], 1, 'metal'); this.fx.meleeHit(q, [0, 0, 1], 1, 'flesh'); this.fx.warmTextures(this.renderer); if (this.fx.bloodFan) for (let i = 0; i < 6; i++) this.fx.bloodFan(q, [0, 0, 1], 1); /* (round 51: all six pooled fans made here, not one: the next kills each built a material of their own) */ this._warmMarks(q); if (this.fx.beam) { this.fx.beam('__warmA', q, [q[0], q[1] + 0.5, q[2]], { add: true, life: 0.05 }); this.fx.beam('__warmN', q, [q[0], q[1] + 0.5, q[2]], { add: false, life: 0.05 }); } /* (round 47: a beam of each blend, so the first one in a fight does not build its program while the frame waits, 34-41 ms) */ } catch (e) {} } /* (the parry's and the first hit's effects built once, under the ground, at the start: the first parry froze 0.6 s on the laptop film) */ if (this.mobHiOk && row[0] > (this.mobHi || 0)) this.mobSpawnSound(row[2] / 10, row[3] / 10); this.mobHi = Math.max(this.mobHi || 0, row[0]); }
      v.apply(row);
    }
    this.mobHiOk = true;
    /* a mob missing from this snapshot may have died in it: its body is held back until this snapshot's events are read, so the death event still finds it and it falls (Nutty 2026-11-30: enemies vanished the instant they died, the fall never seen) */
    const gone = this._gone = new Map(); for (const [id, v] of this.views.mobs) if (!seen.has(id)) { gone.set(id, v); this.views.mobs.delete(id); }
    // Boss.
    if (w.b) {
      if (!this.views.boss || this.views.boss.idx !== w.b[0]) { if (this.views.boss) this.views.boss.dispose(); this.views.boss = new BossView(this.scene, w.b); }
      this.views.boss.apply(w.b);
    } else if (this.views.boss) { this.views.boss.dispose(); this.views.boss = null; }
    // Demon.
    if (w.dm) {
      if (!this.views.demon) this.views.demon = new DemonView(this.scene, w.dm);
      this.views.demon.apply(w.dm);
    } else if (this.views.demon) { this.views.demon.dispose(); this.views.demon = null; }
    // NPCs.
    const seenN = new Set();
    for (const row of w.n || []) {
      seenN.add(row[0]);
      let v = this.views.npcs.get(row[0]);
      if (!v) { v = new NpcView(this.scene, row, this.nameOf(row[2])); this.views.npcs.set(row[0], v); }
      v.size = this.duel && v.def.summoned ? 2 : 1;
      v.apply(row);
    }
    for (const [id, v] of this.views.npcs) if (!seenN.has(id)) { this.views.npcs.delete(id); if (v.thrall && v.rig) { this.views.dying.push(v); this.audio.play('necro_fall', 0.6 * this.distVol(v.x, v.z)); continue; } if (v.rig) this.el.hellFade([v.x, v.y, v.z]); v.dispose(); }
    // Crates.
    if (w.oc) for (const id of w.oc) { const c = this.world.crates[id]; if (c && !c.opened) this.openCrateVisual(c); }
    // Events.
    const evs = (w.e || []).filter((e) => e[1] > this.lastEv).sort((a, b) => a[1] - b[1]);
    for (const e of evs) { this.lastEv = e[1]; this.handleEvent(e); }
    if (this._gone) { for (const v of this._gone.values()) v.dispose(); this._gone = null; }
    if (w.ph !== this.phase) { const prev = this.phase; this.phase = w.ph; this.onPhase(w.ph, prev); }
  }

  nameOf(id) {
    if (!this.party) return '';
    if (id === this.party.myId) return this.myName;
    const p = this.party.peers().find((x) => x.id === id);
    return p && p.p ? String(p.p.n || '') : '';
  }

  // How many milliseconds this frame may lend to measuring the map's solids (world.warmSolids). While there is
  // headroom it climbs, and the moment frames run long it drops away, so warming the map is never felt as a stutter.
  warmBudget(dt) {
    const b = this._wb ?? 3;
    this._wb = Math.max(0.5, Math.min(4.5, b + (dt < 1 / 70 ? 0.6 : dt > 1 / 45 ? -2 : -0.2)));
    { const p = this.player; if (p && p.pos) for (const v of this.views.mobs.values()) { const dx = v.x - p.pos.x, dz = v.z - p.pos.z; if (dx * dx + dz * dz < 1225) return 0; } } /* (critic review 15, kill hitches: not while a fight is on. Measuring one piece of the map's solids can take 30 ms, and the budget let one through mid-fight) */
    return this._wb;
  }

  // Every enemy body is a shader program of its own, and the GPU only builds one the first time that enemy is drawn:
  // a type you had not met yet cost a hitch the moment it walked into view. They are all built here instead, a couple
  // of milliseconds a frame behind the round banner, once per page, so the first sight of anything is free.
  queueWarm() {
    if (this._warmQ) return;
    // Three jobs for each kind of enemy, each small enough to sit inside one frame: build a body and compile its
    // shader programs, then build its far copy, then its middle one (lod.js caches both by geometry, so every body
    // of that kind afterwards finds them ready).
    this._warmQ = [];
    for (const k of Object.keys(MOB_LOOKS)) this._warmQ.push([k, 0], [k, 1], [k, 2]);
  }

  /* The weapon and shield in your own hands never blow out (critic round 3: "the blade goes fully white"). Their polished metal caught the sky
     and the sun at arm's length and the bloom spread it over a tenth of the view: each metal material on them gets its own copy with the
     reflection and the mirror finish held down, so a highlight stays a highlight. Checked once per held weapon. */
  tameHeld() {
    const p = this.player, r = p && p.model && p.model.userData.rig; if (!r || globalThis.__noTame) return;
    const BB = this._bbU || (this._bbU = { b: { value: 0 }, z0: { value: 0 }, z1: { value: 1 } }); /* (one set of uniforms for whatever is in hand) */
    if (this._bbW !== r.weapon) { this._bbW = r.weapon; this._bladeBlood = 0; } /* (a fresh weapon in hand is a clean one) */
    BB.b.value = this._bladeBlood ? this._bladeBlood * Math.max(0, 1 - (this.now - this._bladeBloodAt) / 20) : 0;
    let pend = null; for (const root of [r.weapon, r.shield]) {
      if (!root || root.userData.tamed) continue; root.userData.tamed = true;
      let z0 = 1e9, z1 = -1e9; if (root === r.weapon) root.traverse((o) => { if (o.isMesh && o.geometry) { const g = o.geometry; if (!g.boundingBox) g.computeBoundingBox(); z0 = Math.min(z0, g.boundingBox.min.z); z1 = Math.max(z1, g.boundingBox.max.z); } });
      if (root === r.weapon && z1 > z0) { BB.z0.value = z0 + (z1 - z0) * 0.4; BB.z1.value = z1; }
      /* (critic round 4: blades still went pure white at some angles; reflection 0.45 and a satin finish at least 0.55 rough keep a highlight a highlight) */
      root.traverse((o) => { if (!o.isMesh) return; const one = (m) => { if (!m || !(m.metalness > 0.4) || m.userData.tame) return m; const c = m.clone(); c.userData.tame = true; c.envMapIntensity = Math.min(c.envMapIntensity ?? 1, 0.45); c.roughness = Math.max(c.roughness ?? 0.5, 0.55); if (c.clearcoat) c.clearcoat = Math.min(c.clearcoat, 0.2); if (c.emissive && c.emissiveIntensity > 0.6) c.emissiveIntensity = 0.6;
        if (root === r.weapon) { /* blood on the blade (critic round 4): the outer 60% of it darkens to dried red after the first flesh hit, fading over 20 s or gone with a weapon switch; built in from the start so the first hit compiles nothing */
          c.onBeforeCompile = (sh) => { sh.uniforms.uBB = BB.b; sh.uniforms.uBZ0 = BB.z0; sh.uniforms.uBZ1 = BB.z1;
            sh.vertexShader = 'varying float vBZ;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vBZ = position.z;');
            sh.fragmentShader = 'uniform float uBB; uniform float uBZ0; uniform float uBZ1; varying float vBZ;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n { float bk = uBB * smoothstep(uBZ0, uBZ0 + 0.04, vBZ) * (0.75 + 0.25 * fract(sin(vBZ * 91.7) * 437.5)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.055, 0.016, 0.012), bk * 0.85); }'); }; /* (critic review 36: darker, older blood, so a bloody blade raised over the heads does not read as fresh red spray) */
          c.customProgramCacheKey = () => 'bladeBlood'; }
        return c; }; const nm = Array.isArray(o.material) ? o.material.map(one) : one(o.material); (pend || (pend = [])).push([o, nm]); });
      if (pend) { const R = this.renderer, P = pend; pend = null; const put = () => { for (const [o, nm] of P) o.material = nm; }; /* (round 53: the tamed copies are built into programs in the background first and put on once ready: put on at once, the first frame that drew them built the programs then and there, mid-fight) */ if (R && R.compileAsync && !globalThis.__tameSync) { const sc = new THREE.Scene(); for (const [o, nm] of P) { const m = new THREE.Mesh(o.geometry, nm); m.frustumCulled = false; sc.add(m); } const prev = R.getRenderTarget(); R.setRenderTarget(this.composer ? this.composer.readBuffer : null); try { R.compileAsync(sc, this.camera, this.scene).then(put, put); } catch (e) { put(); } finally { R.setRenderTarget(prev); } } else put(); }
    }
  }

  /* Hit weight in first person (critic round 4): the view dips on the frame a blow lands (see the camera), a short spray of blood comes back
     from the wound toward the eye on flesh, and the blade picks up blood. */
  hitWeight(at, mat) {
    this._strike = null; if (!this.fpNow) return; this._kickAt = this.now + 1e-4; /* (a hair after this frame: the dip starts on the next frame, the first one the weapon is held still on, not a frame before it; critic round 5) */
    if (mat !== 'flesh' && mat !== 'alien') return;
    this._bladeBlood = 1; this._bladeBloodAt = this.now;
    const c = this.camera.position, dx = c.x - at[0], dy = c.y - at[1], dz = c.z - at[2], d = Math.hypot(dx, dy, dz) || 1, col = mat === 'alien' ? [0.2, 0.5, 0.1] : [0.45, 0.02, 0.03];
    for (let i = 0; i < 9; i++) { const sp = 1.6 + Math.random() * 2.2, v = [dx / d * sp + (Math.random() - 0.5) * 1.6, dy / d * sp + Math.random() * 1.2, dz / d * sp + (Math.random() - 0.5) * 1.6];
      this.fx.debris.emit({ p: [at[0], at[1], at[2]], v, life: 0.14 + Math.random() * 0.03, s0: 0.022 + Math.random() * 0.02, s1: 0.01, c0: [col[0], col[1], col[2], 1], c1: [col[0] * 0.6, col[1], col[2], 0.8], g: 9, drag: 1.2 }); }
  }

  /* A cut left on the body where a blade landed (critic review 6: a slash mark instead of the whole body going red): a thin dark-red stroke on the
     side of the body facing the eye, laid along the cut, riding the chest as the body falls. One per body, gone with it. */
  _wmMake() { if (!this._wmG) { this._wmG = new THREE.PlaneGeometry(1, 1); const c = document.createElement('canvas'); c.width = 256; c.height = 48; const x = c.getContext('2d'); let sd = 7; const R = () => ((sd = (sd * 16807) % 2147483647) / 2147483647); /* (critic review 38: the wound read as one flat, evenly lit red band down the centre line. It is now a torn gash: broken into clots along its length, a near-black split down the middle with wet highlights at its lips, ragged edges and spatter, and it takes the scene's light) */
      for (let i = 0; i < 9; i++) { const cx = 20 + i * 27 + (R() - 0.5) * 14, rx = 10 + R() * 14, ry = 5 + R() * 7 * Math.sin(Math.PI * (i + 0.5) / 9); x.fillStyle = `rgba(${70 + R() * 40 | 0},${2 + R() * 6 | 0},${4 + R() * 6 | 0},${0.7 + R() * 0.3})`; x.beginPath(); x.ellipse(cx, 24 + (R() - 0.5) * 6, rx, ry, (R() - 0.5) * 0.5, 0, 6.3); x.fill(); }
      x.strokeStyle = 'rgba(18,0,2,0.95)'; x.lineWidth = 3; x.beginPath(); x.moveTo(14, 24); for (let px = 14; px < 242; px += 9) x.lineTo(px, 24 + (R() - 0.5) * 5 * Math.sin(Math.PI * px / 256)); x.stroke();
      x.strokeStyle = 'rgba(200,40,40,0.55)'; x.lineWidth = 1; for (const o of [-3, 3]) { x.beginPath(); x.moveTo(30, 24 + o); for (let px = 30; px < 226; px += 11) x.lineTo(px, 24 + o * (0.6 + R() * 0.8)); x.stroke(); }
      for (let i = 0; i < 40; i++) { x.fillStyle = `rgba(${60 + R() * 50 | 0},3,5,${0.4 + R() * 0.5})`; x.beginPath(); x.arc(R() * 256, 24 + (R() - 0.5) * 40 * Math.sin(Math.PI * R()), 0.6 + R() * 2.2, 0, 6.3); x.fill(); }
      const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; this._wmM = new THREE.MeshLambertMaterial({ map: tx, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, side: THREE.DoubleSide }); } }
  /* (critic review 15, kill hitches: the first blow of a session built the wound mark's, the blade smear's and the blood fan's shader programs while the frame waited, 35-58 ms. They are built once, under the ground, with the first enemy) */
  _warmMarks(q) { this._wmMake(); const sc = new THREE.Scene(); sc.fog = this.scene.fog; sc.environment = this.scene.environment; const w = new THREE.Mesh(this._wmG, this._wmM), sm = new THREE.Mesh(this._wmG, new THREE.MeshBasicMaterial({ color: 0x5a0508, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); w.position.set(q[0], q[1], q[2]); sm.position.set(q[0], q[1], q[2]); sc.add(w, sm); try { const prev = this.renderer.getRenderTarget(); this.renderer.setRenderTarget(this.composer ? this.composer.readBuffer : null); /* (the same target as the real frame, so the programs match) */ this.renderer.compile(sc, this.camera, this.scene); this.renderer.setRenderTarget(prev); } catch (e) {} }
  /* (round 47: the first health bar shown, on the first body that lived through a blow, built its two programs while the frame waited, 34-40 ms; built here with the first enemy, off screen) */
  _warmBar(bar) { const sc = new THREE.Scene(); sc.fog = this.scene.fog; sc.environment = this.scene.environment; /* (the warm scene takes the real one's fog: compile() reads fog from the scene it is given, and a program built without it is not the one the frame asks for) */ for (const c of bar.children) if (c.isMesh) { const m = new THREE.Mesh(c.geometry, c.material); m.position.set(0, -500, 0); sc.add(m); } try { const prev = this.renderer.getRenderTarget(); this.renderer.setRenderTarget(this.composer ? this.composer.readBuffer : null); this.renderer.compile(sc, this.camera, this.scene); this.renderer.setRenderTarget(prev); } catch (e) {} }
  woundMark(v, at, sd) {
    const rig = v && v.rig, bone = rig && rig.b && (rig.b.get('Spine2') || rig.b.get('Spine1')); if (!bone || this.settings.gore === false) return;
    this._wmMake();
    if (v._wm && v._wm.parent) v._wm.parent.remove(v._wm);
    const cam = this.camera, cp = cam.getWorldPosition(new THREE.Vector3()), bp = bone.getWorldPosition(new THREE.Vector3()), to = cp.clone().sub(bp); to.y = 0; const tl = to.length() || 1; to.multiplyScalar(1 / tl);
    const r = (v.base && v.base.radius ? v.base.radius : 0.4) * 0.52, m = new THREE.Mesh(this._wmG, this._wmM), rt = new THREE.Vector3(-to.z, 0, to.x), lat = Math.max(-r, Math.min(r, (at[0] - bp.x) * rt.x + (at[2] - bp.z) * rt.z)); m.position.copy(bp).addScaledVector(to, r).addScaledVector(rt, lat); m.position.y = Math.max(bp.y - 0.45, Math.min(bp.y + 0.55, at[1])); /* (critic review 12: centred where the weapon landed, across and up the body, head included; it sat on the chest whatever was struck) */
    /* faces the eye, turned to the cut's own slant as the eye sees it */
    const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), to).normalize(), sx = sd[0] * right.x + sd[2] * right.z, ang = Math.atan2(sd[1], sx);
    m.lookAt(m.position.clone().add(to)); m.rotateZ(ang); m.scale.set(0.2, 0.0375 * 1.6, 1); /* (critic review 38: the gash texture is 256x48) */ /* (critic review 12: a wound where the weapon landed, 0.2 m; the 0.44 m slash read as one stripe from neck to belt on every overhead) */ m.renderOrder = 2; this.scene.add(m); bone.attach(m); v._wm = m;
  }

  /* A kill within arm's reach in first person: 1-3 small spatters of blood in an outer corner of the view, gone in 0.6 s (critic round 4). */
  cornerBlood() {
    const host = this.root || document.body; let L = this._cbL; if (!L) { L = this._cbL = document.createElement('div'); L.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:5'; host.appendChild(L); }
    const n = 2 + Math.floor(Math.random() * 2), corner = Math.floor(Math.random() * 4); /* (2-3 drops, critic review 6) */
    for (let i = 0; i < n; i++) { const e = document.createElement('div'), s = 4 + Math.random() * 5, x = (corner & 1 ? 100 - s - Math.random() * 9 : Math.random() * 9), y = (corner & 2 ? 100 - s * 1.6 - Math.random() * 9 : Math.random() * 9);
      e.style.cssText = `position:absolute;left:${x}%;top:${y}%;width:${s}vw;height:${s * 0.8}vw;border-radius:${40 + Math.random() * 20}% ${50 + Math.random() * 30}% ${35 + Math.random() * 30}% ${55 + Math.random() * 20}%;background:radial-gradient(circle at 45% 40%, rgba(90,4,6,0.85), rgba(60,2,4,0.6) 55%, rgba(40,0,2,0) 72%);opacity:1;transition:opacity 0.6s linear;transform:rotate(${Math.random() * 360}deg)`;
      L.appendChild(e); requestAnimationFrame(() => { e.style.opacity = '0'; }); setTimeout(() => e.remove(), 700); }
  }

  warmTick(dt) {
    const q = this._warmQ;
    if (!q || !q.length || !this.renderer) return;
    /* Never while a fight is on: the work waits for the round banner, a walk between fights or a lull, of which a
       run has plenty, and a frame that already ran long pushes it back further. */
    if (dt > 1 / 52 || (this._wlast || 0) > 9) { this._wlast = (this._wlast || 0) * 0.55; return; }
    const p = this.player;
    if (this.views.mobs.size > 0 || (this.sim && this.sim.mobs && this.sim.mobs.size > 0)) { this._wlast = 0; return; } /* (critic review 40: only in a true lull, with no enemy alive anywhere: a fight's first frames, before its bodies had views, built a body here, 134 ms) */
    if (p) for (const v of this.views.mobs.values()) { const dx = v.x - p.pos.x, dz = v.z - p.pos.z; if (dx * dx + dz * dz < 1225) return; }
    const t0 = performance.now();
    const hold = this._warmS || (this._warmS = new THREE.Scene()); // a scene of its own: the real one is not walked again
    const [k, step] = q[0];
    try {
      if (step === 0) {
        /* (critic review 36: a fight opened at 17-49 fps for 0.6 s while a body was built and its programs linked here in one go. The build and the
           compile are now separate frames, and the programs link in the background (compileAsync, parallel shader compile): the queue waits for them) */
        if (this._warmP) { if (!this._warmP.done) { this._wlast = 0; return; } this._warmP = null; hold.remove(this._warmR.root); }
        else if (!this._warmR || this._warmK !== k) { this._warmR = makeMobRig(k); this._warmK = k; this._wlast = performance.now() - t0; return; }
        else {
          const r = this._warmR;
          if (r) {
            hold.add(r.root);
            const prev = this.renderer.getRenderTarget();
            this.renderer.setRenderTarget(this.composer ? this.composer.readBuffer : null); // the same target as the real frame, so the programs match
            if (this.renderer.compileAsync) { const P = { done: false }; this._warmP = P; this.renderer.compileAsync(hold, this.camera, this.scene).then(() => { P.done = true; }, () => { P.done = true; }); }
            else { this.renderer.compile(hold, this.camera, this.scene); hold.remove(r.root); } // the real scene's lights, so the programs are the ones the game will use
            this.renderer.setRenderTarget(prev);
            if (this._warmP) { this._wlast = performance.now() - t0; return; }
          }
        }
        this._warmK = null;
      } else if (step === 1 && this._warmR && this._warmR.full) {
        /* the lighter body copies are built a slice at a time, about 3 ms a frame (one whole build in one frame was a 20-70 ms hitch) */
        const it = this._warmIt || (this._warmIt = (function* (gs) { for (const g of gs) yield* lodWarm(g); })(this._warmR.full));
        let done = false; while (performance.now() - t0 < 3) { if (it.next().done) { done = true; break; } }
        if (!done) { this._wlast = 0; return; }
        this._warmIt = null;
      } else if (this._warmR && this._warmR.setLod) {
        this._warmR.setLod(step === 1 ? 100 : 30);
        if (step === 2) { this._warmR.setLod(0); this._warmR = null; }
      }
    } catch (e) { this._warmIt = null; /* a failed warm-up only costs the old hitch */ }
    q.shift();
    this._wlast = performance.now() - t0;
  }

  /* (round 49: every enemy look's shader programs, once per page while the round loads. The warm-up queue above only runs in a lull with no
     enemy alive, and a run's first fights had none: a look met for the first time built its programs mid-fight (10 after the first second
     in one fight). One body of each look, about 0.3 s of building behind the round load; the programs link in the background. Each material
     also goes on a plain mesh: a thrown limb or a dropped tool is drawn that way, and so are the plain and flat-shaded pickups) */
  warmPrograms() {
    if (this._progWarm || !this.renderer || !this.renderer.compileAsync) return; this._progWarm = true;
    const hold = new THREE.Scene(), seen = new Set(), box = new THREE.BoxGeometry(0.1, 0.1, 0.1);
    try {
      for (const k of Object.keys(MOB_LOOKS)) { const r = makeMobRig(k); if (!r) continue; hold.add(r.root); if (this.gore && this.gore.prewarm) this.gore.prewarm(r); /* (and its limb cut lists, in idle time: the first cut of a fresh page cost 7 ms against 2) */
        r.root.traverse((o) => { if (!o.isMesh || !o.material) return; for (const m of [].concat(o.material)) if (m && !seen.has(m)) { seen.add(m); if (o.isSkinnedMesh) hold.add(new THREE.Mesh(box, m)); } }); }
      hold.add(new THREE.Mesh(box, new THREE.MeshStandardMaterial()), new THREE.Mesh(box, new THREE.MeshStandardMaterial({ flatShading: true })));
      hold.traverse((o) => { o.visible = true; o.frustumCulled = false; });
      const prev = this.renderer.getRenderTarget(); this.renderer.setRenderTarget(this.composer ? this.composer.readBuffer : null);
      try { this.renderer.compileAsync(hold, this.camera, this.scene).then(() => { hold.clear(); this.firstUse(); }, () => hold.clear()); } finally { this.renderer.setRenderTarget(prev); }
    } catch (e) { /* a failed warm-up only costs the old hitch */ }
  }

  /* (round 50: a program built ahead still paid its first use on the first frame that drew with it: three.js reads the link log and every uniform location then. The first kill of a fresh page drew a cut limb with a program built here but never used, 7.8 ms of a 27 ms frame (4.2 ms of it the link log). Done here for every program built so far, while the round banner is up) */
  firstUse() { try { for (const pr of this.renderer.info.programs || []) if (pr && pr.getUniforms) pr.getUniforms(); } catch (e) { /* only costs the old hitch */ } this._fuI = (this.renderer.info.programs || []).length; }
  /* (and any program built after that, one a frame: the critic's first fight still met four built later, 3.6 ms on the first kill. A used program answers at once; an unused one costs about 1 ms, so a frame stops after the first that took any time) */
  firstUseStep() { const L = this.renderer && this.renderer.info.programs; if (!L) return; let i = Math.min(this._fuI | 0, L.length); const t0 = performance.now(); try { while (i < L.length) { const pr = L[i++]; if (pr && pr.getUniforms) pr.getUniforms(); if (performance.now() - t0 > 0.25) break; } } catch (e) { /* only costs the old hitch */ } this._fuI = i; }

  /* (round 60: the first kill of a fresh page ran 18-21 ms against 10 or less for every later kill. Nothing was built on it (no program, no texture):
     the kill's own code ran for the first time there, cold: the blow, the body's reaction, the cut, the fall, the blood. With one kill done before
     the fight the first fight kill took 12 ms. So once per page, as the round loads, one hidden body (in a scene of its own, 4 m under the ground)
     takes a killing blow, is cut and falls for 40 frames, and everything it left is cleared. What would be seen or heard or counted (the number, the
     hit marker, the sound, the rumble, the message to the others, the damage tally, the fan of blood on the ground) is held off while it runs.) */
  warmKill(n = 0) {
    if (this._killWarm) return; const p = this.player, G = this.gore, W = this.world;
    if (!p || !p.weapon || !p.pos || !W || !G || !G.on() || G.pieces.length || G.cuts.length || G.pools.length || this.views.dying.length) { if (n < 40) setTimeout(() => this.warmKill(n + 1), 250); return; }
    this._killWarm = true; const gi = MOB_TYPES.indexOf('grunt'); if (gi < 0) return;
    const hold = new THREE.Scene(), id = -977, nop = () => {}, saved = [], dd = p.damageDealt;
    const stub = (o, k, f) => { if (o && typeof o[k] === 'function') { saved.push([o, k, o[k]]); o[k] = f; } };
    let v = null;
    try {
      const row = [id, gi, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]; v = new MobView(hold, row, W.biome && W.biome.mobTint); v.game = this; if (!v.rig) return;
      const x = p.pos.x, z = p.pos.z, y = W.heightAt(x, z) - 4; v.x = x; v.y = y; v.z = z; v.yaw = 0; v.hp = 0.01; v.model.position.set(x, y, z); v.model.updateMatrixWorld(true);
      stub(this.ui, 'damageNumber', nop); stub(this.ui, 'hitmarker', nop); stub(this.audio, 'play', nop); stub(this, 'rumble', nop); stub(this, 'shake', nop); stub(this, 'queueHit', nop); stub(this, 'emitFx', nop); stub(this, 'dailyOn', () => false); stub(this.fx, 'bloodFan', nop); stub(p, 'heal', nop);
      const t = { kind: 'mob', id, x, y, z, h: v.vh || 1.8, view: v };
      this.damage(t, 9999, { sd: [0, -0.3, 1], at: [x, y + 1.5, z], zone: 'head', kx: 0, kz: 1, chain: true });
      for (let i = 0; i < 40; i++) { if (!v.dying(1 / 60)) break; G.update(1 / 60); }
    } catch (e) { /* a failed warm-up only costs the old hitch */ }
    finally {
      for (let i = saved.length - 1; i >= 0; i--) { const [o, k, f] = saved[i]; o[k] = f; }
      p.damageDealt = dd; this.hitSrc.delete(id); this.hitInfo.delete(id); this._strike = null;
      try { G.clear(); } catch (e) {} if (v) { try { hold.remove(v.model); } catch (e) {} } hold.clear();
    }
  }

  // Zombie Staff: its six zombie bodies and the hell pit are shader programs the game has never used, and compiling them on
  // the first slam froze the game for a moment. Build and compile them now, behind the round banner, once per page.
  warmSummons() {
    if (this._summonWarm) return;
    this._summonWarm = true;
    const rigs = [];
    for (let i = 0; i < 6; i++) { const r = makeMobRig('zombie' + i); if (r) { r.root.position.y = -300; this.scene.add(r.root); rigs.push(r); } }
    const pit = this.el.hellPitProbe(), hb = this.el.healBeamProbe();
    try {
      this.renderer.setRenderTarget(this.composer ? this.composer.readBuffer : null); // same target as the real frame, so the programs match
      this.renderer.compile(this.scene, this.camera);
    } catch (e) { /* a failed warm-up only costs the old hitch */ } finally { this.renderer.setRenderTarget(null); }
    for (const r of rigs) this.scene.remove(r.root);
    this.scene.remove(pit, hb); hb.geometry.dispose(); hb.material.dispose();
  }

  loadRound(seed, rd) {
    if (this.world) this.world.dispose();
    this.clearViews();
    this.fx.clearAll();
    this.timers = [];
    this.removeBedMesh();
    this.pickups.clear();
    this.muFx.clearRound();
    this.chests.clear((pu) => { if (this.player) this.player.takePowerup(pu); }); // a power-up left in a chest is yours anyway
    this.hitSrc = new Map();
    this.world = new World(this.scene, seed, rd, this.q, this.duel ? DUEL.stage : (this.forceStage ?? stageIdx(this.runSeed, rd)), { duel: this.duel, arena: this.duelArena, horde: !this.duel && seedFlags(this.runSeed).horde });
    this.fx.heightAt = (x, z) => this.world.heightAt(x, z);
    if (this.bake) this.bake.build(this.world);
    const b = this.world.biome;
    this.scene.fog.color.set(b.fog);
    this.scene.fog.density = b.fogDensity;
    this.fx.setFog(b.fogDensity);
    this.sun.color.set(b.sun);
    this.sun.intensity = b.sunI * SUN_GAIN;
    this.hemi.color.set(b.hemi[0]);
    this.hemi.groundColor.set(b.hemi[1]);
    this.hemi.intensity = b.hemiI;
    applyBiomeLook(this, b);
    healNormals(this.scene); this._healT = 2; // (again shortly after: some props finish building a moment later)
    this.queueWarm(); this.warmPrograms(); setTimeout(() => this.warmKill(), 300);
    if (this.loadout.w.includes('zombiestaff') || this.party.peers().some((q) => q.p && (q.p.wp || []).includes('healstaff'))) this.warmSummons(); // the Healing Staff's beam shader is warmed for every seat that can see one
    const p = this.player;
    // A duel's two fighters are the lobby's two named players: the other one's in-game flag may not have reached us yet, and both sides must agree who is first.
    const peers = (this.duel ? this.lobbyMembers() : this.party.peers().filter((x) => x.p && x.p.ig)).sort((a, c) => (a.id < c.id ? -1 : 1));
    const idx = Math.max(0, peers.findIndex((x) => x.me));
    const a = (idx / 5) * Math.PI * 2;
    if (this.duel) {
      const s = this.world.duelSpawn(idx);
      p.placeAt(s.x, s.z); p.yaw = s.yaw; p.pitch = 0.1;
      const wasDown = !p.alive; p.resetDuel(); p.invulnUntil = this.now + 3; /* 3 s spawn protection (Nutty 2026-11-18) */
      this.dpDone = 0; this.elemOpen = false; this.ui.elem(null);
    } else {
      p.placeAt(this.world.spawn.x + Math.cos(a) * 3, this.world.spawn.z + Math.sin(a) * 3);
      p.invulnUntil = this.now + 3;
      p.yaw = Math.atan2(this.world.arena.x - this.world.spawn.x, this.world.arena.z - this.world.spawn.z);
      p.pitch = 0.1;
    }
    if (rd > 0 && !this.duel) {
      // A fresh map heals everyone and brings fallen teammates back.
      if (!p.alive || p.out) p.revive(1);
      p.hp = p.stats.maxHp;
      this.runStats.roundsCleared = rd;
    }
    p.bedPos = null;
    p.cratesOpened = 0; // the 20% a chest adds to the next one starts over every round (Nutty 2026-11-13), so each round affords about 5 to 10
    this.stalls = null;
    if (this.horde && !this.duel) { try { this.stalls = buildStalls(this); } catch (e) { console.warn('stalls failed', e); } }
    this.ui.minimapBase(this.world.minimap);
    this.mapShots = this.duel || this.headless ? null : [performance.now() + 1200, performance.now() + 6500]; // the minimap is a picture of the map itself, taken from above (twice: the second catches late-loading scenery)
    if (this.duel) this.ui.banner('Duel Arena', b.name); else if (this.horde) this.ui.banner('Horde Mode', b.name); else this.ui.banner(rd >= CONFIG.rounds ? 'Bonus round' : 'Round ' + (rd + 1) + ' of ' + CONFIG.rounds, b.name);
    this.audio.play('round');
    // Braziers burn at camp.
    for (const br of this.world.braziers) this.brazier(br);
  }

  // One soft disc under each body, wherever the sun's shadow map does not reach it (PERF.mobShadow, and nothing
  // at all on the lowest tiers), fading in over the last few metres so the hand-over cannot be seen. A body in the
  // air gets a wider, fainter patch, which is what sells a leap or a flight as being off the ground.
  contactPass() {
    const C = this.contact;
    if (!C || !this.world) return;
    C.begin();
    const cx = this.camera.position.x, cz = this.camera.position.z, reach = PERF.mobShadow;
    const k = (bd) => (reach <= 0 ? 1 : bd < reach - 5 ? 0 : bd > reach ? 1 : (bd - (reach - 5)) / 5);
    const W = this.world;
    const put = (x, z, y, r, own) => {
      const bd = Math.hypot(x - cx, z - cz);
      if (bd > 120) return;
      const s = (own === false ? 1 : k(bd)) * /* (an enemy that was not picked to cast a real shadow gets the disc even up close) */ (1 - Math.max(0, Math.min(1, (bd - 95) / 25))); // and out altogether at the far edge of sight
      if (s <= 0.02) return;
      /* The disc lies flat, so on a hillside it is set at the highest ground it covers: its edge then floats a
         little on the downhill side, which cannot be seen (the edge has already faded out), where sinking into
         the slope would have cut the shadow in half. */
      const q = r * 1.1;
      let gy = W.heightAt(x, z);
      const h1 = W.heightAt(x + q, z), h2 = W.heightAt(x - q, z), h3 = W.heightAt(x, z + q), h4 = W.heightAt(x, z - q);
      if (h1 > gy) gy = h1;
      if (h2 > gy) gy = h2;
      if (h3 > gy) gy = h3;
      if (h4 > gy) gy = h4;
      C.add(x, gy, z, y, r, s);
    };
    for (const v of this.views.mobs.values()) if (v.seen !== false) put(v.x, v.z, v.y - v.ground, (v.base.radius || 0.5) * (v.model.scale.x || 1), v.shadPick);
    for (const v of this.views.npcs.values()) put(v.x, v.z, 0, 0.5);
    for (const v of this.views.dying) if (v.rig) put(v.x, v.z, Math.max(0, v.y - v.ground), (v.base.radius || 0.5) * 0.9);
    if (this.views.boss) { const b = this.views.boss; put(b.x, b.z, Math.max(0, (b.y || 0) - this.world.heightAt(b.x, b.z)), 1.5); }
    C.end();
  }

  brazier(pos) {
    const fx = this.fx;
    const light = fx.holdLight({}, 0xff8a3a, 6, 14);
    if (light) light.position.set(pos[0], pos[1] + 1, pos[2]);
    fx.add({
      update: () => {
        if (!this.world) return false;
        if (Math.random() < 0.55) fx.fire.emit({ p: [pos[0] + (Math.random() - 0.5) * 0.45, pos[1] - 0.05, pos[2] + (Math.random() - 0.5) * 0.45], v: [(Math.random() - 0.5) * 0.5, 2.6 + Math.random() * 0.8, (Math.random() - 0.5) * 0.5], life: 0.55 + Math.random() * 0.25, s0: 0.5, s1: 0.1, c0: [1, 0.5, 0.14, 0.7], c1: [0.8, 0.14, 0.02, 0], turb: 3 }); // separate tongues of orange flame (large pale sprites piled into one white ball)
        if (Math.random() < 0.1) fx.smoke.emit({ p: [pos[0], pos[1] + 1, pos[2]], v: [0, 1.2, 0], life: 2, s0: 0.6, s1: 2, c0: [0.2, 0.2, 0.2, 0.3], c1: [0.3, 0.3, 0.3, 0] });
        if (light) light.intensity = 6 + Math.sin(this.now * 17) * 1.5;
      },
      dispose: () => fx.releaseLight(light),
    });
  }

  handleEvent(e) {
    const [k] = e;
    const me = this.party.myId;
    const p = this.player;
    switch (k) {
      case 'a': {
        const [, , target, dmg, src, sl = 0, fz = 0, lk = 0, kx = 0, kz = 0, ln = 0] = e;
        if (target === me && p.takeDamage(dmg, src) && (sl || fz || lk || kx || kz || ln)) p.takeStatus({ sl, fz, lk, kx: kx / 10, kz: kz / 10, ln });
        break;
      }
      case 'p': {
        const [, , x, y, z, vx, vy, vz, dmg, style] = e;
        const pl = style === 4 || style === 5; /* purple plasma: 4 the Visitor's, 5 the Lizard man's smaller ball */ const col = style === 1 && this.views.boss ? new THREE.Color(this.views.boss.def.glow) : new THREE.Color(pl ? 0x6a3cc4 : style === 3 ? 0xfff2c0 : style === 2 ? 0xffc860 : 0x7dff3a); // 2: archer arrow, 3: a soldier's bullet, 4: the Visitor's bursting plasma
        let hit = false, back = false, held = null;
        const P0 = [x / 10, y / 10, z / 10], V0 = [vx / 10, vy / 10, vz / 10];
        if (style !== 1 && style !== 4) { /* every enemy's shot leaves from what it is shot with: the gun's muzzle, the staff's head, the ball or the light in the open palm (Nutty 2026-11-29: 'they don't shoot from their hands'), re-aimed at the same spot */
          let best = null, bd = 9; for (const v of this.views.mobs.values()) { if (!v.rig || !(v.rig.muz || v.rig.sup) || !v.base.ranged) continue; const d = (v.x - P0[0]) ** 2 + (v.z - P0[2]) ** 2; if (d < bd) { bd = d; best = v; } }
          const m = this._ms || (this._ms = new THREE.Vector3());
          if (best && best.rig.muzzleWorld(m) && (m.x - P0[0]) ** 2 + (m.y - P0[1]) ** 2 + (m.z - P0[2]) ** 2 < 16) {
            const sp = Math.hypot(V0[0], V0[1], V0[2]) || 1, t = Math.max(0.15, ((p.pos.x - P0[0]) * V0[0] + (p.pos.z - P0[2]) * V0[2]) / (V0[0] * V0[0] + V0[2] * V0[2] || 1));
            const ax = P0[0] + V0[0] * t - m.x, ay = P0[1] + V0[1] * t - m.y, az = P0[2] + V0[2] * t - m.z, L = Math.hypot(ax, ay, az) || 1;
            P0[0] = m.x; P0[1] = m.y; P0[2] = m.z; V0[0] = ax / L * sp; V0[1] = ay / L * sp; V0[2] = az / L * sp;
          }
        }
        const body = style === 2 || style === 3 ? this.mobShot(style, P0[0], P0[1], P0[2], V0[0], V0[1], V0[2]) : pl ? plasmaBody(this.scene, style === 5 ? 1.05 : 1.7) : null; /* (4: The Visitor's Halo blaster throws the same purple plasma the players' one does, bigger) */
        this.el.orb(P0, V0, {
          body, color: [col.r, col.g, col.b], size: style === 1 ? 1.5 : style === 5 ? 0.85 : style === 4 ? 1.3 : style === 2 ? 0.95 : style === 3 ? 0.5 : 1.15, dur: style === 3 ? 1.2 : 4,
          onUpdate: (pos, vel) => {
            if (hit || !p.alive) return;
            if (this.summons && this.summons.size) for (const sm of this.summons.values()) if (sm.mine && sm.live && Math.hypot(pos.x - sm.x, pos.z - sm.z) < sm.r && pos.y > sm.y - 0.4 && pos.y < sm.y + sm.h) { hit = true; this.summonHurt(sm, dmg * 3, false); this.fx.impact([pos.x, pos.y, pos.z], [col.r, col.g, col.b]); return false; } /* an enemy shot that reaches your summon hurts it */
            { // Absolute Zero: a shot inside the frozen air hangs where it is until the cold lets go.
              const zz = this.zeroZone;
              if (zz && this.now < zz.until && (pos.x - zz.x) ** 2 + (pos.z - zz.z) ** 2 < zz.r * zz.r) {
                if (!held) { held = vel.clone(); vel.set(0, 0, 0); }
                if (Math.random() < 0.15) this.fx.shard.emit({ p: [pos.x, pos.y, pos.z], v: [0, -0.3, 0], life: 0.5, s0: 0.3, s1: 0.1, c0: [0.85, 0.95, 1, 1], c1: [0.6, 0.85, 1, 0] });
                return;
              }
              if (held) { vel.copy(held); held = null; }
              // Tornado Life: a shot that reaches the funnel is swallowed.
              if (!back && this.windZones) for (const wz of this.windZones) if (this.now < wz.until && (pos.x - wz.x) ** 2 + (pos.z - wz.z) ** 2 < wz.r * wz.r) { hit = true; this.el.windDeflect([pos.x, pos.y, pos.z]); return false; }
            }
            if (back) {
              // Turned back by the Eye of the Storm: it strikes the first enemy in its way.
              const t = this.targets().find((q) => q.kind !== 'demon' && Math.hypot(q.x - pos.x, q.z - pos.z) < q.r + 0.8 && pos.y > q.y - 0.4 && pos.y < q.y + q.h + 0.4);
              if (t) { hit = true; this.damage(t, Math.max(1, dmg * 0.5) * p.stats.dmg * p.mm('eye') /* half of what the shot itself would have done (Nutty 2026-11-19) */, { kx: vel.x * 0.3, kz: vel.z * 0.3, at: [pos.x, pos.y, pos.z] }); this.el.windDeflect([pos.x, pos.y, pos.z]); return false; }
              return;
            }
            if (pl) {
              // Plasma bursts where it lands: a small blast that catches anyone standing close.
              const gy = this.world.heightAt(pos.x, pos.z);
              if (pos.y <= gy + 0.3) {
                hit = true;
                this.fx.explosion([pos.x, gy + 0.5, pos.z], 0.5, { color: [0.45, 0.2, 0.9], smoke: false }); this.fx.plasmaBurst([pos.x, gy + 0.5, pos.z], 1.6);
                this.audio.play('slam', this.distVol(pos.x, pos.z) * 0.35);
                if (Math.hypot(pos.x - p.pos.x, pos.z - p.pos.z) < 3.2 && p.pos.y - gy < 2.5) p.takeDamage(Math.round(dmg * 0.6), 'proj', [pos.x, pos.z]);
                return false;
              }
            }
            const dx = pos.x - p.pos.x, dy = pos.y - (p.pos.y + 1.1), dz = pos.z - p.pos.z;
            if (p.eyeOn() && dx * dx + dz * dz < p.eye.r * p.eye.r && dy > -2 && dy < 9) {
              // Eye of the Storm: the shot hits the swirl and is flung back where it came from (a little outward too).
              const ox = x / 10 - pos.x, oy = y / 10 - pos.y, oz = z / 10 - pos.z, ol = Math.hypot(ox, oy, oz) || 1, dl = Math.hypot(dx, dz) || 1;
              const sp = Math.max(48, Math.hypot(vel.x, vel.y, vel.z) * 2.4); /* flung back much faster than it came (Nutty 2026-11-18) */
              vel.set(ox / ol + dx / dl * 0.4, oy / ol, oz / ol + dz / dl * 0.4).normalize().multiplyScalar(sp);
              back = true;
              this.el.windDeflect([pos.x, pos.y, pos.z]);
              this.audio.play('deflect', 0.8);
              return;
            }
            if (dx * dx + dz * dz < 0.8 && Math.abs(dy) < 1.2) {
              hit = true;
              p.takeDamage(dmg, 'proj', [p.pos.x - vel.x, p.pos.z - vel.z]); /* where the shot came from, for the shield */
              this.fx.impact([pos.x, pos.y, pos.z], [col.r, col.g, col.b]);
              if (pl) { this.fx.explosion([pos.x, pos.y, pos.z], 0.5, { color: [0.45, 0.2, 0.9], smoke: false }); this.fx.plasmaBurst([pos.x, pos.y, pos.z], 1.6); }
              return false;
            }
          },
        });
        if (style === 0) this.audio.play('spit', this.distVol(x / 10, z / 10));
        if (pl) this.audio.play('shot_alienblaster', this.distVol(x / 10, z / 10) * 0.7);
        break;
      }
      case 's': {
        const [, , x, z, r10, d100, dmg] = e;
        const X = x / 10, Z = z / 10, R = r10 / 10, D = d100 / 100;
        this.el.telegraph([X, 0, Z], R, D);
        this.timers.push({ t: D, fn: () => {
          const y = this.world.heightAt(X, Z);
          this.fx.dustBurst([X, y, Z], R / 3);
          this.fx.shockwave([X, y, Z], R, 0xff7a50, 0.4);
          this.audio.play('slam', this.distVol(X, Z));
          this.shake(Math.max(0, 0.6 - this.distTo(X, Z) / 40));
          if (p.alive && Math.hypot(p.pos.x - X, p.pos.z - Z) < R && p.pos.y - y < 2.2) p.takeDamage(dmg, 'slam', [X, Z]);
        } });
        break;
      }
      case 'd': {
        const [, , id, killer, x, z, ti, risen] = e;
        const X = x / 10, Z = z / 10, y = this.world.heightAt(X, Z);
        let v = this.views.mobs.get(id); if (!v && this._gone && this._gone.has(id)) { v = this._gone.get(id); this._gone.delete(id); this.views.mobs.set(id, v); }
        if (muOn(PINATA)) this.muFx.pinata(X, y, Z, v ? v.vh : 2); // Piñata: confetti and candy instead of blood
        else if (!(v && v.hdK && v.hdK.melee && v.hdT && performance.now() - v.hdT < 600)) this.fx.blood([X, y + 1, Z]); /* (not after your own melee blow: the blade has already thrown its blood, and this round cluster of drops hung where the body had stood; critic round 5) */
        if (!(v && v.hdK && v.hdK.melee && v.hdT && performance.now() - v.hdT < 600)) this.fx.dustBurst([X, y, Z], 0.5, [0.25, 0.22, 0.2]); /* (no grey dust puff over your own melee kill, critic review 6) */
        if (v) {
          this.views.mobs.delete(id);
          if (risen) v.risen = true; // Necromancer: the body drops, then gets back up as yours (the thrall takes over from here)
          { const K = v.hdK, mine = K && v.hdT && performance.now() - v.hdT < 400; /* (your own blow, a moment ago) */
            /* (no slow motion on big kills: Nutty 2026-11-30) */
            if (mine && this.fpNow && p && Math.hypot(X - p.pos.x, Z - p.pos.z) < 2.4 + (v.base && v.base.radius || 0.5)) this.cornerBlood(); }
          if (v.rig && !v.base.bomb && (risen || !muOn(PINATA))) { if (v.rig._solo) v.rig.soloParts(false); /* (a far body falls with all its parts on) */ this.views.dying.push(v); if (!risen && !muOn(BIG_HEAD) && !muOn(LOWGRAV)) { const K = v.hdK; if (K && v.hdT && performance.now() - v.hdT < 400) this.gore.killed(v, id); else this.gore.started(v, id); } } else v.dispose(); // a piñata bursts: no body left
        }
        if (p && p.supperUntil > this.now) p.supperFeed([X, y + 1, Z]); // Last Supper: every death feeds the Necromancer
        /* Every player sees a coin for every kill, whoever made it, and each picks up their own (Nutty 2026-11-18): coins are not shared and never taken from a teammate. */
        const pcGain = p ? pcRoll(this.pcKill() * Math.min(2, p.stats.greed)) : 0; // PC bonuses stop at double
        if (p && killer !== me && (p.alive || !p.out)) this.pickups.dropCoins(X, Z, pcGain);
        if (killer === me) {
          p.totalKills++;
          this.countKill(id, v);
          this.pickups.dropCoins(X, Z, pcGain); // the PC drops as a coin where it died: walk over it
          this.muFx.kill(X, y, Z, pcGain); // Jackpot: every 20th kill bursts into gold
          this.audio.play('kill');
          { const hi = this.hitInfo && this.hitInfo.get(id); if (hi && hi.head) this.ui.hitmarker(true, true); else this.ui.hitmarker(true); this.rumble(0.85, 130); } /* a headshot kill keeps the yellow marker (Nutty 2026-11-18) */
          const tier = (MOBS[MOB_TYPES[ti]] || { tier: 1 }).tier;
          p.addXp(XP.kill[tier] * (1 + XP.perRound * (this.round || 0)));
          if (p.stats.burst) {
            this.areaDamage([X, y + 1, Z], 3.6 + 0.4 * p.stats.burst, (14 + 8 * p.stats.burst) * p.stats.dmg, { silentNum: true, kb: 5 });
            this.fx.explosion([X, y + 1, Z], 0.7);
          }
        }
        break;
      }
      case 'mk': {
        // Champion down: it drops health pickups (each player collects their own) and a PC bonus.
        const [, , , killer, x, z, seed] = e;
        const X = x / 10, Z = z / 10;
        this.pickups.spawn(X, Z, seed);
        this.fx.explosion([X, this.world.heightAt(X, Z) + 1.5, Z], 1.6);
        this.audio.play('explode', this.distVol(X, Z));
        if (killer === me) p.addXp(XP.mini);
        if (p.alive || !p.out) this.pickups.dropCoins(X, Z, this.pcKill() * MINI.pcMul, 6);
        this.ui.toast('Champion down. Grab the health pickups.', 'good');
        break;
      }
      case 'ek': {
        // Elite down: a bonus purse, and its colour bursts out.
        const [, , , killer, x, z, kind] = e;
        const X = x / 10, Z = z / 10, K = ELITE.kinds[kind];
        if (K) {
          this.fx.explosion([X, this.world.heightAt(X, Z) + 1.2, Z], 0.9);
          for (let i = 0; i < 18; i++) this.fx.glow.emit({ p: [X, this.world.heightAt(X, Z) + 1.2, Z], v: [(Math.random() - 0.5) * 9, Math.random() * 6, (Math.random() - 0.5) * 9], life: 0.7, s0: 0.8, s1: 0.1, c0: [...K.color, 1], c1: [...K.color, 0] });
          if (killer === me) { const pc = pcRoll(this.pcKill() * Math.min(2, p.stats.greed) * ELITE.pcMul); this.pickups.dropCoins(X, Z, pc, 3); } // no message: the gold coins on the ground say it
        }
        break;
      }
      case 'bx': {
        // Bomber blast: a warning ring, then the explosion hurts anyone still inside it.
        const [, , x, z, r10, d100, dmg] = e;
        const X = x / 10, Z = z / 10, R = r10 / 10, D = d100 / 100;
        this.el.telegraph([X, 0, Z], R, D, 0xff8a20);
        this.timers.push({ t: D, fn: () => {
          const y = this.world.heightAt(X, Z);
          this.fx.explosion([X, y + 0.8, Z], R / 3);
          this.fx.shockwave([X, y, Z], R, 0xffb050, 0.45);
          this.audio.play('explode', this.distVol(X, Z));
          this.shake(Math.max(0, 0.7 - this.distTo(X, Z) / 35));
          if (p.alive && Math.hypot(p.pos.x - X, p.pos.z - Z) < R && p.pos.y - y < 2.5) p.takeDamage(dmg, 'blast', [X, Z]);
        } });
        break;
      }
      case 'bk': {
        // A shield turned a hit aside: sparks on the guard side.
        const v = this.views.mobs.get(e[2]);
        if (v) { this.fx.impact([v.x + Math.sin(v.yaw) * 0.9, v.y + v.vh * 0.55, v.z + Math.cos(v.yaw) * 0.9], [0.85, 0.9, 1]); this.audio.play('hit', 0.8 * this.distVol(v.x, v.z)); }
        break;
      }
      case 'gf': {
        // A teammate shared PC.
        const [, , from, to, amt] = e;
        if (to === this.party.myId && p) {
          const pr = this.party.peers().find((q) => q.id === from);
          p.pc += amt; this.ui.coinPop(amt);
          this.audio.play('coin', 0.8);
          this.ui.toast(((pr && pr.p && pr.p.n) || 'A teammate') + ' shared ' + amt + ' PC with you', 'good');
        }
        break;
      }
      case 'bd': {
        const [, , killer, x, z] = e;
        const X = x / 10, Z = z / 10, y = this.world.heightAt(X, Z);
        this.fx.explosion([X, y + 3, Z], 3);
        this.fx.shockwave([X, y, Z], 20, 0xffe0a0, 1.2);
        this.audio.play('explode');
        this.shake(0.8);
        if (this.horde) { // Horde Mode: a boss pays 500 PC and one Deity Blessing, nothing else
          if (p.alive || !p.out) { p.pc += HORDE.bossPc; this.runStats.pcEarned += HORDE.bossPc; this.ui.coinPop(HORDE.bossPc); this.timers.push({ t: 2.2, fn: () => { if (this.horde && this.player && !this.blessOpen) this.offerBlessings(); } }); }
          this.runStats.bosses++;
          this.ui.banner('Boss defeated', '+' + HORDE.bossPc + ' PC · choose a Deity Blessing' + (killer === me ? ' · Final blow!' : ''));
          break;
        }
        if (p.alive || !p.out) {
          p.pc += CONFIG.pcPerBoss;
          this.runStats.pcEarned += CONFIG.pcPerBoss;
          if (this.dailyOn()) Dailies.add('pc', CONFIG.pcPerBoss);
          this.ui.coinPop(CONFIG.pcPerBoss);
          p.addXp(XP.boss);
        }
        // Perfect Points for the boss, banked on the spot (CPU and mutator runs earn nothing).
        const bpp = this.counts() && (p.alive || !p.out) ? CONFIG.ppPerBoss || 0 : 0;
        if (bpp && this.seat === 1) { addPP(bpp); this.runStats.pp = (this.runStats.pp || 0) + bpp; }
        this.runStats.bosses++;
        if ((p.alive || !p.out) && this.dailyOn()) {
          Dailies.add('bosses'); if (!p.deaths) Dailies.add('cleanBoss');
          Ach.add('boss:' + BOSSES[bossIdx(this.runSeed, this.round)].name);
          if (p.deaths) Ach.add('comebackBoss');
          if (this._bossT0 != null && this.now - this._bossT0 < 60) Ach.add('fastBoss');
          if (this._bossT0 != null && !((this._hurtAt || 0) >= this._bossT0)) Ach.add('noHitBoss');
          if (this._earlyTl > 360) Ach.add('earlyBoss');
        }
        if (this.counts()) { Unlocks.add('bosses'); if (stageIdx(this.runSeed, this.round) === 7) Unlocks.add('bossesSpace'); }
        if (this.counts() && BOSSES[bossIdx(this.runSeed, this.round)].name === 'The Visitor' && Unlocks.grant('visitor')) { this.ui.banner('The Visitor unlocked', 'Pick them in character select'); }
        this.ui.banner('Boss defeated', '+' + CONFIG.pcPerBoss + ' PC' + (bpp ? ' · +' + bpp + ' PP' : '') + (killer === me ? ' · Final blow!' : ''));
        break;
      }
      case 'h': {
        const [, , target, amt, npcId] = e;
        const nv = this.views.npcs.get(npcId);
        const tp = target === me ? [p.pos.x, p.pos.y + 1.4, p.pos.z] : this.playerChest(target);
        if (nv && tp) this.el.healBeam(nv.chest(), tp);
        if (target === me) { p.heal(amt); this.audio.play('heal', 0.5); this.ui.healFlash(); }
        break;
      }
      case 'nf': {
        const [, , id, x, z] = e;
        const nv = this.views.npcs.get(id);
        if (nv && nv.gun) { const y = this.world.heightAt(x / 10, z / 10) + 1.2; this.el.arrow(nv.chest(), [x / 10, y, z / 10]); this.audio.play('shot_pistol', 0.3 * this.distVol(nv.x, nv.z)); }
        break;
      }
      case 'ns': {
        const [, , id, type] = e;
        if (type === 'thrall') { this.timers.push({ t: 0.5, fn: () => { const nv = this.views.npcs.get(id); if (!nv) return; const y = this.world.heightAt(nv.x, nv.z); this.fx.shockwave([nv.x, y, nv.z], 2.6, 0x5aff9a, 0.5); for (let i = 0; i < 18; i++) this.fx.glow.emit({ p: [nv.x + (Math.random() - 0.5) * 1.2, y + 0.1, nv.z + (Math.random() - 0.5) * 1.2], v: [0, 2 + Math.random() * 3, 0], life: 0.7, s0: 0.5, s1: 0.1, c0: [0.4, 1, 0.55, 0.9], c1: [0.1, 0.7, 0.3, 0] }); this.audio.play('necro_rise', 0.7 * this.distVol(nv.x, nv.z)); } }); break; }
        this.timers.push({ t: 0.1, fn: () => { const nv = this.views.npcs.get(id); if (!nv) return; if (nv.rig) { this.el.hellPit([nv.x, nv.y, nv.z]); this.audio.play('hell_rise', 0.5 * this.distVol(nv.x, nv.z)); } else this.fx.shockwave([nv.x, nv.y, nv.z], 3, 0x9affb0, 0.6); } });
        break;
      }
      case 'nd': {
        const [, , , x, z] = e;
        this.fx.dustBurst([x / 10, this.world.heightAt(x / 10, z / 10), z / 10], 0.6);
        break;
      }
      case 'tp': {
        const [, , x, z] = e;
        const peers = this.party.peers().filter((q) => q.p && q.p.ig).sort((a, b) => (a.id < b.id ? -1 : 1));
        const idx = Math.max(0, peers.findIndex((q) => q.me));
        const a = (idx / 5) * Math.PI * 2 + Math.PI / 12;
        const X = x / 10 + Math.cos(a) * 22, Z = z / 10 + Math.sin(a) * 22;
        p.placeAt(X, Z);
        p.yaw = Math.atan2(x / 10 - X, z / 10 - Z);
        this.fx.shockwave([X, p.pos.y, Z], 4, 0xffffff, 0.5);
        this.removeBedMesh();
        p.bedPos = null;
        break;
      }
      case 'msg': { const t = String(e[2] || ''); if (t.includes(' · ')) this.ui.toast('Enemies this round: ' + t.split(' · ')[1]); break; }
      case 'dc': {
        if (this.headless) break;
        this.ui.duelCount(e[2]);
        this.audio.play(e[2] > 0 ? 'ui' : 'round');
        if (e[2] === 0) this.shake(0.3);
        break;
      }
      case 'dp':
        if (!this.headless) { this.ui.banner('Power-up round', 'Both fighters choose one'); this.audio.play('bless', 0.5); }
        break;
      case 'demon':
        this.audio.play('demon');
        this.ui.banner('Death', 'The ten minutes are up. She hunts you now');
        break;
      case 'dd': {
        const [, , killer, x, z] = e;
        const X = x / 10, Z = z / 10, y = this.world.heightAt(X, Z);
        this.fx.explosion([X, y + 2, Z], 3);
        this.fx.shockwave([X, y, Z], 16, 0x8fb0ff, 1.2);
        this.audio.play('explode');
        this.shake(0.7);
        if (p.alive || !p.out) p.addXp(XP.boss);
        this.ui.banner('Death has fallen', killer === me ? 'Final blow!' : '');
        break;
      }
      case 'extract': {
        const pos = [p.pos.x, p.pos.y, p.pos.z];
        this.fx.add({ dur: 4, update: () => { for (let i = 0; i < 6; i++) this.fx.glow.emit({ p: [pos[0] + (Math.random() - 0.5) * 2, pos[1] + Math.random() * 2, pos[2] + (Math.random() - 0.5) * 2], v: [0, 12, 0], life: 1, s0: 0.8, s1: 0.2, c0: [0.7, 0.9, 1, 1], c1: [0.7, 0.9, 1, 0] }); } });
        this.fx.flash([pos[0], pos[1] + 3, pos[2]], 0xbfe0ff, 40, 3, 30);
        break;
      }
      case 'lw': {
        // Thermes charges his eye lasers: blue telegraph discs along where the sweep will start, and a roar.
        const [, , x, z, yaw10, sw10, w10] = e;
        const X = x / 10, Z = z / 10, yaw = yaw10 / 10, sw = sw10 / 10, W = w10 / 10;
        for (let i = 1; i <= 5; i++) { const a = yaw + sw * (i / 5), d = 10 + i * 9; this.el.telegraph([X + Math.sin(a) * d, 0, Z + Math.cos(a) * d], 2.4, W + i * 0.4, 0x5aa8ff); }
        this.audio.play('roar', 0.7);
        break;
      }
      case 'qw': {
        const [, , x, z, w10, own] = e;
        this.el.telegraph([x / 10, 0, z / 10], 9, w10 / 10, own && this.views.boss ? this.views.boss.def.glow : 0x5aa8ff);
        break;
      }
      case 'qk': {
        // The ground smash: an expanding blue shockwave ring on the floor (a second one follows when he is enraged).
        const [, , x, z, n, rg, sp, own] = e;
        const X = x / 10, Z = z / 10, y = this.world.heightAt(X, Z);
        const T = { quakeRange: rg || THERMES.quakeRange, quakeSpeed: sp || THERMES.quakeSpeed }, dur = T.quakeRange / T.quakeSpeed; // other bosses' stomps send their own size
        const qc = own && this.views.boss ? this.views.boss.def.glow : 0x5aa8ff;
        this.fx.dustBurst([X, y, Z], 6);
        this.fx.shockwave([X, y, Z], T.quakeRange, qc, dur, 0.5);
        this.fx.shockwave([X, y, Z], T.quakeRange, 0xffffff, dur, 1.4);
        if (n > 1) this.timers.push({ t: 0.7, fn: () => this.fx.shockwave([X, y, Z], T.quakeRange, qc, dur, 0.5) });
        this.audio.play('slam', this.distVol(X, Z));
        this.shake(Math.max(0, 0.9 - this.distTo(X, Z) / 60));
        break;
      }
      case 'vt': {
        // The Visitor blinks: a green flash and a rising column of light where it left and where it lands.
        const [, , x0, z0, x1, z1] = e;
        for (const [X, Z] of [[x0 / 10, z0 / 10], [x1 / 10, z1 / 10]]) {
          const y = this.world.heightAt(X, Z);
          this.fx.shockwave([X, y, Z], 8, 0x7dffb0, 0.45);
          this.fx.flash([X, y + 6, Z], 0x7dffb0, 40, 0.3, 30);
          for (let i = 0; i < 16; i++) this.fx.glow.emit({ p: [X + (Math.random() - 0.5) * 4, y + Math.random() * 12, Z + (Math.random() - 0.5) * 4], v: [0, 7, 0], life: 0.55, s0: 1.3, s1: 0.1, c0: [0.5, 1, 0.7, 0.9], c1: [0.5, 1, 0.7, 0] });
        }
        if (this.views.boss) this.views.boss.snap = true;
        this.audio.play('deflect', Math.max(0.35, this.distVol(x1 / 10, z1 / 10)));
        break;
      }
      case 'ax': {
        // Thermes' axe: 1 overhead cleave (the slam warning shows where), 2 a wide sweep, 3 the whirlwind.
        const [, , kind, x, z, d100, yaw100, rng] = e;
        const X = x / 10, Z = z / 10;
        this.audio.play('swing', Math.max(0.5, this.distVol(X, Z)));
        if (kind === 2) {
          this.timers.push({ t: d100 / 100, fn: () => {
            const yw = yaw100 / 100;
            for (let i = 0; i < 26; i++) {
              const a = yw - 1.75 + (i / 25) * 3.5, r = rng * (0.55 + Math.random() * 0.45), px = X + Math.sin(a) * r, pz = Z + Math.cos(a) * r, py = this.world.heightAt(px, pz);
              this.fx.dustBurst([px, py, pz], 0.7);
              this.fx.spark.emit({ p: [px, py + 1, pz], v: [Math.sin(a) * 9, 3 + Math.random() * 4, Math.cos(a) * 9], life: 0.4, s0: 0.3, s1: 0.05, c0: [0.6, 0.85, 1, 1], c1: [0.3, 0.5, 1, 0], g: 10 });
            }
            this.audio.play('slam', this.distVol(X, Z) * 0.7);
            this.shake(Math.max(0, 0.5 - this.distTo(X, Z) / 50));
          } });
        } else if (kind === 3) this.audio.play('roar', 0.5);
        break;
      }
      case 'bw': { this.ui.toast(String(e[2] || ''), 'bad'); this.audio.play('roar', 0.6); break; } // a boss warning
      case 'mt': {
        // Thermes' meteor: a warning circle, a burning rock falling out of the sky for the whole warning, then the crash.
        const [, , x, z, r10, d100, dmg] = e;
        const X = x / 10, Z = z / 10, R = r10 / 10, D = d100 / 100, y = this.world.heightAt(X, Z);
        this.el.telegraph([X, 0, Z], R, D, 0xff5a1a);
        const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(R * 0.42, 1), new THREE.MeshStandardMaterial({ color: 0x2a1408, emissive: 0xd03a08, emissiveIntensity: 0.9, roughness: 0.9, flatShading: true }));
        const sx = X + 60, sz = Z - 35, sy = y + 170;
        rock.position.set(sx, sy, sz);
        this.scene.add(rock);
        let done = false;
        const fx = this.fx;
        fx.add({
          dur: D + 0.05,
          update: (dt, t) => {
            const k = Math.min(1, t / D), kk = k * k; // it speeds up as it comes down
            rock.position.set(sx + (X - sx) * kk, sy + (y - sy) * kk, sz + (Z - sz) * kk);
            rock.rotation.x += dt * 2.2; rock.rotation.z += dt * 1.4;
            const q = rock.position;
            for (let i = 0; i < fx.n(3); i++) fx.glow.emit({ p: [q.x + (Math.random() - 0.5) * R * 0.5, q.y + (Math.random() - 0.5) * R * 0.5, q.z + (Math.random() - 0.5) * R * 0.5], v: [(sx - X) * 0.05, 4, (sz - Z) * 0.05], life: 0.7, s0: R * 0.55, s1: 0.4, c0: [1, 0.55, 0.15, 0.9], c1: [1, 0.2, 0.05, 0] });
            fx.smoke.emit({ p: [q.x, q.y, q.z], v: [(sx - X) * 0.03, 2, (sz - Z) * 0.03], life: 1.6, s0: R * 0.5, s1: R * 1.1, c0: [0.12, 0.08, 0.07, 0.7], c1: [0.1, 0.08, 0.08, 0] });
          },
          dispose: () => { if (done) return; done = true; this.scene.remove(rock); rock.geometry.dispose(); rock.material.dispose(); },
        });
        this.timers.push({ t: D, fn: () => {
          const yy = this.world ? this.world.heightAt(X, Z) : y;
          fx.dustBurst([X, yy, Z], R / 2);
          fx.shockwave([X, yy, Z], R * 1.3, 0xff7a30, 0.55);
          fx.flash([X, yy + 2, Z], 0xffa040, 16, 0.3, 40);
          for (let i = 0; i < fx.n(26); i++) { const an = Math.random() * 6.28; fx.debris.emit({ p: [X, yy + 0.4, Z], v: [Math.cos(an) * (4 + Math.random() * 12), 6 + Math.random() * 14, Math.sin(an) * (4 + Math.random() * 12)], life: 0.8 + Math.random() * 0.8, s0: 0.3 + Math.random() * 0.6, s1: 0.2, c0: [0.35, 0.2, 0.12, 1], c1: [0.25, 0.15, 0.1, 0], g: 18, drag: 0.3 }); }
          this.audio.play('slam', this.distVol(X, Z));
          this.shake(Math.max(0, 1 - this.distTo(X, Z) / 60));
          if (p.alive && Math.hypot(p.pos.x - X, p.pos.z - Z) < R && p.pos.y - yy < 3) p.takeDamage(dmg, 'slam', [X, Z]);
        } });
        break;
      }
      case 'cw': {
        const [, , x, z, vx, vz] = e;
        const X = x / 10, Z = z / 10;
        for (let i = 1; i <= 6; i++) this.el.telegraph([X + (vx / 10) * i * 0.18, 0, Z + (vz / 10) * i * 0.18], 2.2, 0.8, 0xff5030);
        this.audio.play('roar', 0.6);
        break;
      }
      case 'sm': {
        const [, , x, z] = e;
        const X = x / 10, Z = z / 10, y = this.world.heightAt(X, Z);
        for (let i = 0; i < 12; i++) this.fx.smoke.emit({ p: [X, y + 0.5, Z], v: [(Math.random() - 0.5) * 3, Math.random() * 3, (Math.random() - 0.5) * 3], life: 1.5, s0: 1, s1: 3, c0: [0.1, 0.05, 0.12, 0.8], c1: [0.1, 0.05, 0.12, 0] });
        break;
      }
      case 'bl': {
        const [, , x0, z0, x1, z1] = e;
        for (const [X, Z] of [[x0 / 10, z0 / 10], [x1 / 10, z1 / 10]]) {
          const y = this.world.heightAt(X, Z);
          for (let i = 0; i < 20; i++) this.fx.smoke.emit({ p: [X, y + Math.random() * 2.5, Z], v: [(Math.random() - 0.5) * 4, Math.random() * 2, (Math.random() - 0.5) * 4], life: 1.2, s0: 1, s1: 3, c0: [0.05, 0.08, 0.16, 0.85], c1: [0.04, 0.06, 0.12, 0] });
          this.fx.flash([X, y + 2, Z], 0x5a8aff, 25, 0.4, 12);
        }
        this.audio.play('demon', 0.5);
        break;
      }
    }
    if (k === 'msg') this.ui.killfeed(e[2]);
  }

  // Closest living teammate whose body the ray passes through, before maxDist.
  teammateOnRay(o, d, maxDist) {
    let best = null;
    const c = new THREE.Vector3();
    for (const [id, v] of this.views.players) {
      if (!v.model.visible || v.dead) continue;
      for (const hy of [0.5, 1.0, 1.45]) {
        c.set(v.pos.x, v.pos.y + hy, v.pos.z).sub(o);
        const t = c.dot(d);
        if (t < 0.3 || t > maxDist) continue;
        const miss = c.addScaledVector(d, -t).length();
        if (miss < 0.42 && (!best || t < best.t)) best = { id, t, point: o.clone().addScaledVector(d, t) };
      }
    }
    return best;
  }

  healTeammate(id, amt) {
    this.emitFx(['heal', id, amt]);
    this.audio.play('heal', 0.35);
  }

  playerChest(id) {
    const v = this.views.players.get(id);
    return v ? [v.pos.x, v.pos.y + 1.4, v.pos.z] : null;
  }

  // Horde Mode: a new wave has begun.
  onWave(n, was) {
    if (n <= 0) return;
    const boss = n % HORDE.bossEvery === 0;
    if (!boss) { this.ui.banner('Wave ' + n, this.hw[2] + ' enemies'); this.audio.play('round'); }
    if (this.runStats) this.runStats.wave = n;
    if (this.dailyOn()) Ach.best('wave', n);
    const p = this.player;
    this.ui.waveSummary(null);
    if (p) this.waveBase = { k: p.totalKills, pc: this.runStats.pcEarned };
  }

  onPhase(ph, prev) {
    const p = this.player;
    this.ui.phase(ph, prev);
    if (ph === 'vote') { this.myVote = null; this.audio.play('round'); }
    if (ph === 'boss') {
      this._bossT0 = this.now;
      this.audio.play('roar');
      const def = BOSSES[this.horde && this.hw ? this.hw[4] : bossIdx(this.runSeed, this.round)] || BOSSES[0];
      this.ui.banner(def.name, this.horde ? 'Wave ' + this.hw[0] + ' boss' : this.round >= CONFIG.rounds ? 'Bonus boss' : 'Round ' + (this.round + 1) + ' boss');
    }
    if (this.seat !== 2 && ph === 'play') this.audio.startRunMusic(stageIdx(this.runSeed, this.round)); // each stage has its own song
    if (ph === 'spaceq') {
      this.unlockPointer();
      if (this.isHost && this.sim && (this.brain || this.headless || (this.runStats && this.runStats.cpuUsed))) this.answerSpace(false); // a run the CPU touched never goes to space
    }
    if (ph === 'sproam') { this.ui.banner('Loot up', 'The ship leaves for space in 60 seconds'); this.lockPointer(); }
    if (ph === 'bless') this.offerBlessings();
    if (ph === 'bless') this.runStats.roundsCleared = this.round + 1;
    if (ph === 'demon') this.ui.banner('Death', 'She will hunt you until you fall');
    if (this.seat !== 2) this.audio.setMusicIntensity(ph === 'boss' || ph === 'demon' ? 1 : 0);
    if (ph === 'over' || ph === 'win') this.endRun(ph === 'win');
    if (this.duel) this.onDuelPhase(ph, prev);
  }

  onDuelPhase(ph, prev) {
    if (ph === 'dcount') {
      this.duelEndOpen = false; this.ui.duelEnd(null);
      if (this.seat !== 2 && !this.headless) this.audio.startRunMusic(this.world && this.world.biome.stage != null ? this.world.biome.stage : DUEL.stage);
    }
    if (ph === 'duel' && (prev === 'dcount' || prev === 'dpick')) this.lockPointer();
    if (ph === 'dend') {
      this.dendAt = this.now;
      if (this.seat !== 2) this.audio.setMusicIntensity(1);
    }
  }

  // The winner screen: Rematch or Return to lobby.
  showDuelEnd() {
    const p = this.player, me = this.party.myId, w = this.duelWinner;
    this.duelEndOpen = true;
    this.elemOpen = false; this.ui.elem(null);
    const result = !w ? 'draw' : w === me ? 'win' : 'lose';
    const winner = w ? (w === me ? this.myName : this.nameOf(w) || 'Your opponent') : '';
    const t = Math.round(DUEL.len - (this.tl || 0));
    this.unlockPointer();
    this.audio.play(result === 'win' ? 'bless' : 'death', 0.8);
    if (result === 'win' && !this.isBot && this.seat !== 2) Ach.add('duelWins');
    this.ui.duelEnd({
      result, winner, timeUp: (this.tl || 0) <= 0,
      stats: [['Damage dealt', Math.round(p.damageDealt * DUEL.pvp)], ['Power-ups', p.powerups.length], ['Health left', Math.max(0, Math.ceil(p.hp)) + ' / ' + Math.round(p.stats.maxHp)], ['Match time', Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0')]],
    });
  }

  rematch() {
    if (!this.duel || this.phase !== 'dend') return;
    if (this.isHost) {
      if (!this.party.peers().some((q) => !q.me && q.p && q.p.ig)) { this.ui.toast('Your opponent has left the match', 'bad'); return; }
      this.sim.startDuel();
    } else this.request('rematch');
  }

  // Take the controls back from the CPU in the middle of an autoplay run.
  takeOver() {
    if (!this.brain || this.brain.mode !== 'run') return;
    this.input.pressed.delete('KeyP'); // so the same press doesn't hand them straight back
    this.brain = null;
    this.ui.cpuFlag(false);
    this.ui.toast('You have the controls. ' + this.ui.ctl('cpu') + ' hands them back to the CPU', 'good');
    this.ui.setLocked(false, false);
  }
  // Hand the controls (back) to the CPU mid-run. Solo runs only. Nothing a CPU-played run does counts toward the Unlockables.
  giveToCpu() {
    if (!this.autoplay) return; // only when the lobby's "CPU Run" box is checked
    if (this.brain || this.mode !== 'game' || this.duel || !this.party || !this.alone || !this.player || !this.player.alive) return;
    this.brain = new Bot(this, 'run');
    this.runStats.cpuUsed = true;
    this.ui.cpuFlag(true);
    this.ui.toast('The CPU has the controls. ' + this.ui.ctl('takeover') + ' takes them back', '');
  }

  // ---------------- remote players ----------------
  updateRemotePlayers(peers, dt) {
    const seen = new Set();
    for (const pr of peers) {
      if (pr.me || !pr.p || !pr.p.ig || !Array.isArray(pr.p.p)) continue;
      seen.add(pr.id);
      let v = this.views.players.get(pr.id);
      if (!v) { v = new RemotePlayerView(this.scene, pr.id, pr.p); v.audio = this.audio; v.game = this; this.views.players.set(pr.id, v); }
      v.size = this.duel ? DUEL.size : 1;
      v.update(pr.p, dt, this.camera, this.fx);
      if (pr.p.sh && !v.shieldWas) { if (v.armorFx) v.armorFx.end(); v.armorFx = this.el.rockArmor(() => [v.pos.x, v.pos.y, v.pos.z, v.yaw], 8); }
      else if (!pr.p.sh && v.shieldWas && v.armorFx) { v.armorFx.end(); v.armorFx = null; }
      v.shieldWas = pr.p.sh;
      // Their effects.
      if (Array.isArray(pr.p.f)) {
        const last = this.remoteFxSeen.get(pr.id) || 0;
        let max = last;
        for (const f of pr.p.f) {
          if (!Array.isArray(f) || f[0] <= last) continue;
          max = Math.max(max, f[0]);
          if (last === 0 && this.now < 2) continue;
          this.playRemoteFx(v, f);
        }
        this.remoteFxSeen.set(pr.id, max);
      }
    }
    for (const [id, v] of this.views.players) if (!seen.has(id)) { v.dispose(); this.views.players.delete(id); }
  }

  playRemoteFx(v, f) {
    const kind = f[1], a = f.slice(2);
    const P = (i) => [a[i] / 10, a[i + 1] / 10, a[i + 2] / 10];
    const D = (i) => [a[i] / 100, a[i + 1] / 100, a[i + 2] / 100];
    const vol = this.distVol(v.pos.x, v.pos.z);
    switch (kind) {
      case 'shot': {
        const wp = WEAPON_BY_ID[a[6]] || {};
        if (wp.bow || wp.bolt) {
          // Longbow / crossbow: a real arrow or bolt flies from the teammate's bow (no damage from this copy).
          const o = P(0), e = P(3); const hot = !!(v.flameUntil && this.now < v.flameUntil); // their Flaming Weapons: the arrow burns for everyone
          launchArrow(this, o, [e[0] - o[0], e[1] - o[1], e[2] - o[2]], wp.bolt ? { speed: wp.boltSpeed || 95, proto: boltProto(), fire: hot } : { speed: wp.speed || 60, style: longbowPick(), fire: hot });
        } else if (wp.eyes) {
          // Laser Vision: twin beams from that player's eyes (one event stands for a pair of pulses).
          const rig = v.model.userData.rig;
          this.fx.laserBeams(rig ? rig.eyesWorld() : [P(0), P(0)], P(3), 'r' + v.id, false, 0.2);
          if (Math.random() < 0.5) this.fx.laserHit(P(3));
        } else if (wp.energy) { this.fx.shotFx(wp, P(0), P(3), 'r' + v.id, false, 0.2); this.fx.pulseMuzzle(P(0)); }
        else if (wp.blast) this.fx.blast(P(0), P(3), 1.62);
        else { const hot = !!(v.flameUntil && this.now < v.flameUntil); this.fx.tracer(P(0), P(3), hot ? [1, 0.38, 0.06] : wp.tracer, wp.beamLen); if (hot) this.fx.fireShot(P(0), P(3), true); if (!wp.quiet) { const o = P(0), e = P(3); this.fx.muzzle(o, [e[0] - o[0], e[1] - o[1], e[2] - o[2]], undefined, flashSize(wp.id)); } }
        this.audio.play('shot_' + a[6], vol * (wp.quiet ? 0.5 : 0.7));
        break;
      }
      case 'rk': { const wp = WEAPONS[a[6]] || {}; this.launchProjectile(wp.proj || 'rocket', P(0), D(3), { speed: wp.speed || 50 }); this.fx.muzzle(P(0), D(3)); this.audio.play('shot_' + wp.id, vol); break; }
      case 'melee': this.audio.play('swing', vol * 0.6); break;
      case 'fq': this.el.fireball(P(0), D(3), { pierce: true, speed: 46, range: 130 }); this.audio.play('fire_cast', vol); break;
      case 'fw': this.el.firewall(P(0), P(3), 6, null, !this.duel); this.audio.play('inferno', vol); break; // in a duel the other fighter's fire wall stops your shots too
      case 'fr': this.el.inferno(() => [v.pos.x, v.pos.y, v.pos.z], 5, 8); this.audio.play('inferno', vol); break;
      case 'eq': this.audio.play('earth', vol); break;
      case 'fwp': { v.flameUntil = this.now + a[0] / 10; const c = [v.pos.x, v.pos.y + 1.2, v.pos.z]; this.fx.flash(c, 0xff7a20, 22, 0.35, 14); this.audio.play('inferno', vol * 0.8); break; } // Flaming Weapons: their weapon burns (views.js)
      case 'fi': igniteFx(this.fx, P(0)); break; // a flaming hit lands
      case 'er': this.el.quake(P(0), D(3), 22); this.audio.play('quake', vol); break;
      case 'eb': this.el.boulder(P(0), D(3), { hitTest: (pos) => this.targets().some((t) => Math.hypot(t.x - pos.x, t.z - pos.z) < t.r + 0.7 && pos.y < t.y + t.h + 0.4), onImpact: () => this.audio.play('quake', vol * 0.6) }); this.audio.play('earth', vol); break;
      case 'ep': { const pts = []; for (let i = 0; i + 2 < a.length; i += 3) pts.push(P(i)); this.el.pillars(pts, [v.pos.x, v.pos.y, v.pos.z]); this.audio.play('quake', vol); break; }
      case 'es': this.el.armorShock(P(0)); this.audio.play('earth', vol * 0.5); break;
      case 'sq': { const pts = []; for (let i = 0; i + 2 < a.length; i += 3) pts.push(P(i)); this.el.chain(pts); this.audio.play('zap', vol); break; }
      case 'sr': this.el.thunderstorm(P(0), a[3], 4, 13); this.audio.play('thunder', vol); break;
      case 'iq': this.el.frostNova(P(0), a[3] ? a[3] / 10 : 7); this.audio.play('ice', vol); break;
      case 'is': { const pts = []; for (let i = 3; i + 2 < a.length; i += 3) pts.push(P(i)); Vault.crystals(this, P(0), pts); this.audio.play('ice', vol); break; }
      // ---- the Elemental Vault ----
      case 'fs': { const o = P(0); for (let i = 3, k = 0; i + 2 < a.length; i += 3, k++) { const to = P(i), dx = to[0] - o[0], dz = to[2] - o[2], l = Math.hypot(dx, dz) || 1; Vault.seeker(this, o, [dx / l, 0.6, dz / l], null, to, null, k * 0.12); } this.audio.play('fire_cast', vol); break; }
      case 'bo': {
        const m = this._orbits || (this._orbits = new Map()), h = m.get(v);
        if (h && h.alive && a.length > 3) h.crumbleAt([a[1] / 10, a[2] / 10, a[3] / 10]); // one broke under a blow
        if (h && h.alive) h.set(a[0]);
        else if (a[0] > 0) m.set(v, Vault.orbit(this, () => (v.alive && this.views.players.get(v.id) === v ? [v.pos.x, v.pos.y + 1.25, v.pos.z] : null), a[0]));
        break;
      }
      case 'tb': Vault.blink(this, P(0), P(3)); this.audio.play('zap', vol); break;
      case 'nl': { // Life Drain: one pull of blood from that spot into the runner
        const at = P(0), end = this.now + 0.3;
        Vault.drain(this, () => (v.alive && this.now < end ? [v.pos.x, v.pos.y + 1.2, v.pos.z] : null), () => at, 0.3);
        this.fx.blood(at, [0.35, 0.05, 0.08]);
        break;
      }
      case 'na': Vault.acid(this, P(0), 8, 15); this.audio.play('necro_fall', vol); break;
      case 'nt': { // Black Thorn Vines: a[3] = seconds they stand; then 'nx' sends the thorns out
        Vault.vines(this, P(0), 7, a[3] / 10); this.audio.play('earth', vol); break;
      }
      case 'nx': { const o = P(0), ends = []; for (let i = 3; i + 2 < a.length; i += 3) ends.push(P(i)); Vault.thorns(this, o, ends.map((e) => () => e)); this.audio.play('swing', vol); break; }
      case 'ny': Vault.scythe(this, () => (v.alive ? [v.pos.x, v.pos.y, v.pos.z] : null), a[0] / 100); this.audio.play('swing', vol); break;
      case 'ng': { // Ghost Walk: that runner's spirit is out for a[3]/10 s; their body waits at P(0)
        const until = this.now + a[3] / 10, body = P(0);
        if (a[3] <= 0) { v.spiritEnd = 0; break; }
        v.spirit = true; v.spiritEnd = until;
        Vault.spirit(this, () => (v.alive && this.now < v.spiritEnd && this.views.players.get(v.id) === v ? [v.pos.x, v.pos.y, v.pos.z] : null), null, body, () => { v.spirit = false; });
        this.audio.play('necro_rise', vol);
        break;
      }
      case 'nc': Vault.crows(this, P(0), 8, 5); this.audio.play('wind', vol); break;
      case 'ns': { const until = this.now + 8; Vault.supper(this, () => (v.alive && this.now < until && this.views.players.get(v.id) === v ? [v.pos.x, v.pos.y, v.pos.z] : null), 8); break; }
      case 'rv': { /* a teammate held Use over you: back on your feet where you fell */
        const p = this.player;
        if (p && this.party && a[0] === this.party.myId && (p.out || !p.alive) && !this.duel) { p.revive(0.5); p.deadT = 0; p.invulnUntil = this.now + 3; this.spec = null; this.audio.play('heal'); this.ui.healFlash(); this.ui.toast('A teammate revived you.', 'good'); }
        break;
      }
      case 'cp': { const c = this.world.crates[a[0]], pu = POWERUP_BY_ID[a[1]]; if (c && pu) this.openCrateVisual(c, pu); break; } /* a chest someone else opened: its power-up floats there for anyone */
      case 'ct': this.chests.gone(a[0]); break; /* ...until somebody takes it */
      case 'nk': { const pm = Vault.deathPortal(this, 10); pm.set(P(0)); pm.burst(); this.fx.shockwave(P(0), 10, 0x2bff5a, 0.5); this.audio.play('thunder', 0.5 * vol); break; } /* Finger of Death let go: the portal flares where it was */
      case 'nd': { for (let i = 0; i + 3 < a.length; i += 4) Vault.soul(this, P(i), a[i + 3] / 10); this.audio.play('necro_fall', vol); break; }
      case 'nr': { const until = this.now + 10; Vault.raise(this, () => (v.alive && this.now < until && this.views.players.get(v.id) === v ? [v.pos.x, v.pos.y, v.pos.z] : null), 10); this.audio.play('necro_rise', vol); break; }
      case 'pr': { this.openView(a[0] === 'B' ? this.views.boss : a[0] === 'D' ? this.views.demon : this.views.mobs.get(a[0]), a[1] / 10); break; } /* another player's perfect parry: that attacker is thrown open here too */
      case 'gr': { if (!muOn(BIG_HEAD) && !muOn(LOWGRAV)) this.gore.remote(a[0], a[1], [a[2] / 100, a[3] / 100, a[4] / 100], a[5] ? 1 : 0); break; } /* another player's kill took a head or limb off (gore.js) */
      case 'tf': { // Tesla Fence: 1 = first post, 2 = both posts (strung), 3 = health % and where it was hit, 0 = destroyed
        const m = this._fences || (this._fences = new Map());
        let h = m.get(v); if (h && !h.alive) h = null;
        if (a[0] === 0) { if (h) h.end(true); m.delete(v); this.audio.play('thunder', vol); break; }
        if (a[0] === 3) { if (h) { h.hp(a[1] / 100); h.zap(a[2] / 100); } this.audio.play('zap', vol * 0.8); break; }
        if (a[0] === 1) { if (h) h.end(false); h = Vault.fence(this); m.set(v, h); h.post(P(1)); }
        else { if (!h) { h = Vault.fence(this); m.set(v, h); h.post(P(1)); } h.post(P(4)); }
        this.audio.play('zap', vol);
        break;
      }
      case 'fd': case 'rj': { // Dragon Breath / Pressure Jet: the stream follows where that runner faces
        const until = this.now + a[0] / 10;
        const ray = () => { if (!v.alive || this.now > until || this.views.players.get(v.id) !== v) return null; const cp = Math.cos(v.pitch || 0); return { o: [v.pos.x + Math.sin(v.yaw) * 0.6, v.pos.y + 1.45, v.pos.z + Math.cos(v.yaw) * 0.6], d: [Math.sin(v.yaw) * cp, -Math.sin(v.pitch || 0), Math.cos(v.yaw) * cp] }; };
        if (kind === 'fd') { Vault.breath(this, ray, a[0] / 10, 18); this.audio.play('inferno', vol); } else { Vault.jet(this, ray, a[0] / 10, 45); this.audio.play('ice', vol); }
        break;
      }
      case 'ms': v.sun = Vault.miniSun(this, P(0), 8, a[3] / 10, 8); this.audio.play('inferno', vol); break; // Mini Sun, and its growth after each kill
      case 'mg': if (v.sun) v.sun.grow(a[0] / 10, a[1] / 10); break;
      case 'sl': Vault.sunlance(this, P(0)); this.audio.play('inferno', vol); break;
      case 'dg': { // another runner's dragon: the same animal with the same habits; in a duel it hunts you
        const me = this.player;
        spawnDragon(this, { key: v.id + ':d', dur: a[0] / 10, yaw: a[1] / 100, owner: () => (v.alive && this.views.players.get(v.id) === v ? v.pos : null),
          targets: () => (this.duel ? (me && me.alive ? [{ id: 'me', kind: 'player', x: me.pos.x, y: me.pos.y, z: me.pos.z, r: 0.55 * DUEL.size, h: 1.85 * DUEL.size }] : []) : this.targets()) });
        break;
      }
      case 'pb': { // another runner's Polaris; in a duel he hunts you
        const me = this.player;
        spawnPolaris(this, { key: v.id + ':p', dur: a[0] / 10, yaw: a[1] / 100, owner: () => (v.alive && this.views.players.get(v.id) === v ? v.pos : null),
          targets: () => (this.duel ? (me && me.alive ? [{ id: 'me', kind: 'player', x: me.pos.x, y: me.pos.y, z: me.pos.z, r: 0.55 * DUEL.size, h: 1.85 * DUEL.size }] : []) : this.targets()) });
        break;
      }
      case 'gg': { // another runner's Golem: the same giant with the same habits; in a duel he throws at you
        const me = this.player;
        v.golem = spawnGolem(this, { key: v.id + ':g', dur: a[0] / 10, yaw: a[1] / 100, owner: () => (v.alive && this.views.players.get(v.id) === v ? v.pos : null),
          targets: () => (this.duel ? (me && me.alive ? [{ id: 'me', kind: 'player', x: me.pos.x, y: me.pos.y, z: me.pos.z, r: 0.55 * DUEL.size, h: 1.85 * DUEL.size }] : []) : this.targets()) });
        break;
      }
      case 'sd': { const sm = this.summons && this.summons.get(String(a[0])); if (sm) sm.st[sm.f] -= +a[1] || 0; break; } /* a summon was hurt on somebody else's screen */
      case 'gm': if (v.golem && v.golem.setRoam) v.golem.setRoam(!!a[0]); break; // their Golem switched between following and roaming
      case 'ga': Vault.airshot(this, P(0), D(3)); this.audio.play('wind', vol); break;
      case 'nv': this.fx.shockwave([v.pos.x, v.pos.y + 0.1, v.pos.z], a[0] / 10, a[1], 0.45); this.audio.play('gust', vol * 0.6); break; // an elemental power-up's burst
      case 'rw': (this._whirls || (this._whirls = new Map())).set(v, Vault.whirlpool(this, P(0))); this.audio.play('ice_big', vol); break;
      case 'rm': { const h = this._whirls && this._whirls.get(v); if (h) h.to = [a[0] / 10, 0, a[1] / 10]; break; }
      case 'rs': { // Snowball: it grows with the distance that runner rolls, the same rule as their own game uses
        const until = this.now + a[0] / 10, S = { r: 1.1, last: [v.pos.x, v.pos.z] };
        v.ball = true;
        Vault.snowball(this, () => {
          if (!v.alive || this.now > until || this.views.players.get(v.id) !== v) return null;
          const md = Math.hypot(v.pos.x - S.last[0], v.pos.z - S.last[1]); if (md < 20) S.r = Math.min(5.2, S.r + md * 0.034); S.last = [v.pos.x, v.pos.z];
          return { p: [v.pos.x, v.pos.y, v.pos.z], r: S.r };
        }, () => { v.ball = false; });
        this.audio.play('ice', vol);
        break;
      }
      case 'bm': Vault.meteor(this, P(0), () => this.audio.play('quake', vol)); this.audio.play('fire_cast', vol); break;
      case 'bs': Vault.stomp(this, P(0)); this.audio.play('quake', vol); break;
      case 'hr': this.healRain(P(0), !this.duel); this.audio.play('ice', vol); break;
      case 'az': { const c = P(0); Vault.zero(this, c); this.zeroZone = { x: c[0], z: c[2], r: 24, until: this.now + 5 }; this.audio.play('ice_big', vol); break; }
      case 'wc': { const until = this.now + a[0] / 10; v.mist = true; Vault.mist(this, () => (v.alive && this.now < until && this.views.players.get(v.id) === v ? [v.pos.x, v.pos.y, v.pos.z] : null), () => { v.mist = false; }); this.audio.play('howl', vol * 0.6); break; }
      case 'wt': {
        const x = a[0] / 10, z = a[1] / 10;
        if (a[2] || !v._tw || v._tw.until < this.now) {
          const w = v._tw = { x, z, r: Vault.TWISTER.r + 1, until: this.now + 6.2 }, cc = [x, z];
          this.windZones = (this.windZones || []).filter((q) => q.until > this.now); this.windZones.push(w);
          const steer = () => [0, 0, 1]; steer.at = () => [w.x, w.z]; steer.rate = 9; // follows the caster's reports, smoothed between them
          Vault.darkTornado(this, [x, this.world.heightAt(x, z), z - 3], steer, 6, 17, (c) => { cc[0] = c[0]; cc[1] = c[2]; });
          this.audio.play('cyclone', vol);
        } else { v._tw.x = x; v._tw.z = z; }
        break;
      }
      case 'ib': this.el.iceBarrier(P(0), P(3), 8); this.audio.play('ice_big', vol); break;
      // 'ic' with a 'P:id' target: a duelist sealed in ice (their own game emits it)
      case 'ic': { const tv = a[0] === 'B' ? this.views.boss : typeof a[0] === 'string' && a[0][0] === 'P' ? this.views.players.get(a[0].slice(2)) : this.views.mobs.get(a[0]); if (tv) this.el.encase(tv, a[1] / 10, a[2] / 10, a[3] ? a[3] / 10 : 10); break; }
      case 'gv': this.gravWell(P(0), v.id); break;
      case 'zs': this.fx.impact(P(0)); this.fx.shockwave(P(0), 5, 0xff5a1a, 0.45); this.audio.play('summon', vol); break;
      case 'hs': {
        const rig = v.model.userData.rig;
        this.el.holyBurst([v.pos.x, v.pos.y, v.pos.z], 0.5);
        this.healStaffFx(() => (rig ? rig.muzzleWorld().toArray() : [v.pos.x, v.pos.y + 1.6, v.pos.z]), a.slice(1), a[0], v.id, Math.max(0.25, vol));
        break;
      }
      case 'tw': this.el.tsunami(P(0), D(3), 24, 13); this.audio.play('ice_big', vol); break;
      case 'we': if (v.eyeFx) v.eyeFx.end(); v.eyeFx = this.el.eyeStorm(() => [v.pos.x, v.pos.y, v.pos.z], 6, a[0] / 10); this.audio.play('howl', vol); break;
      case 'ir': this.el.glacier(P(0), D(3), 26); this.audio.play('ice_big', vol); break;
      case 'tr': this.el.tremor(P(0), 9); this.audio.play('quake', vol); break;
      case 'sw': this.el.shockwave(P(0), 32, 40); this.audio.play('thunder', vol); break;
      case 'ts': this.el.strike(P(0)[0], P(0)[2], 1.8); this.audio.play('thunder', vol); break;
      case 'df': this.el.frostNova(P(0), 11); this.audio.play('ice_big', vol); break;
      case 'wv': this.el.stormVeil(() => [v.pos.x, v.pos.y, v.pos.z], () => [Math.sin(v.yaw), Math.cos(v.yaw)], 20, 3); this.audio.play('howl', vol); break;
      case 'dh': this.el.dash((CLASSES[a[0]] || NO_CLASS).element, [a[1] / 10, a[2] / 10, a[3] / 10], [a[4] / 10, a[5] / 10, a[6] / 10]); break;
      case 'wr': this.el.cyclone(P(0), D(3), 5, 6); this.audio.play('cyclone', vol); break;
      case 'die': this.fx.dustBurst([v.pos.x, v.pos.y, v.pos.z], 0.8); if (v.eyeFx) { v.eyeFx.end(); v.eyeFx = null; } break;
      case 'bld': this.fx.playerBlood(P(0), D(3), a[6] / 10); break;
      case 'heal': {
        const tv = this.views.players.get(a[0]);
        if (a[0] === this.party.myId && this.player) { const p = this.player; p.heal(a[1]); this.audio.play('heal', 0.5); this.ui.healFlash(); this.el.healAura([p.pos.x, p.pos.y, p.pos.z]); }
        else if (tv) this.el.healAura([tv.pos.x, tv.pos.y, tv.pos.z]);
        this.el.healAura([v.pos.x, v.pos.y, v.pos.z], 0.4);
        break;
      }
    }
  }

  emitFx(arr) {
    this.fxOut.push({ t: this.now, e: [++this.fxSeq, ...arr] });
  }

  /* (round 52: a blow is taken as a kill on the frame after it lands only if the sim agrees, when the sim runs here: the local guess from the bar missed a raised shield or an elite's shell, and the body fell, then got up 0.45 s later) */
  simDead(v) { const S = this.sim, m = S && S.mobs && S.mobs.get(v.id); return !S || !S.mobs || !m || m.hp <= 0; }
  queueHit(id, dmg, o = {}) {
    const h = [++this.hitSeq, id, Math.round(dmg), o.snare ? -o.snare : o.slow || 0 /* (a negative slow = held fast for that long: thorns) */, o.freeze || 0, o.burn || 0, q10(o.kx || 0), q10(o.kz || 0), o.lock || 0, o.launch || 0];
    this.hits.push(h);
  }

  giftPC(toId, amt) {
    const p = this.player;
    amt = Math.floor(amt / 10) * 10;
    if (!p || amt < 10 || p.pc < amt) return false;
    p.pc -= amt;
    this.request('gift', [toId, amt]);
    this.audio.play('ui');
    return true;
  }
  request(kind, arg) { this.reqs.push([++this.reqSeq, kind, arg]); }

  // ---------------- combat helpers ----------------
  targets() {
    const out = [];
    for (const v of this.views.mobs.values()) if (v.hp > 0) out.push(v.target());
    if (this.views.boss) out.push(this.views.boss.target());
    if (this.views.demon) out.push(this.views.demon.target());
    // Duel Arena: the other fighter is a target.
    if (this.duel && this.phase === 'duel' && this.summons) for (const s of this.summons.values()) if (!s.mine && s.live) out.push({ id: 'S:' + s.key, kind: 'summon', sm: s, x: s.x, y: s.y, z: s.z, r: s.r, h: s.h }); /* the other fighter's summon can be shot down */
    if (this.duel && this.phase === 'duel') for (const [id, v] of this.views.players) if (v.alive) out.push({ id: 'P:' + id, kind: 'player', x: v.pos.x, y: v.pos.y, z: v.pos.z, r: 0.42 * DUEL.size /* was 0.55: shots and fire beside a fighter counted as hits (Nutty 2026-11-18) */, h: 1.85 * DUEL.size, view: v });
    return out;
  }

  // Ray against vertical capsules; returns hits sorted by distance.
  rayHit(origin, dir, maxDist, pierce = 1) {
    const ground = this.groundRay(origin, dir, maxDist);
    const limit = ground.hit ? ground.dist : maxDist;
    const res = [];
    const hv = (this._hv = this._hv || new THREE.Vector3());
    for (const t of this.targets()) {
      // The real head first: wherever the body's head actually is (hunched, flying, leaning), a shot through it is a headshot.
      let headAt = -1;
      const hb = t.kind !== 'demon' && t.view && t.view.rig && t.view.rig.bn && t.view.rig.bn.head;
      if (hb) {
        hb.getWorldPosition(hv);
        const hr = Math.max(0.2, t.h * 0.105) * (t.big ? 2.1 : 1);
        hv.y += hr * 0.45; // the joint is at the base of the skull
        if (Math.abs(hv.x - t.x) < t.h && Math.abs(hv.z - t.z) < t.h && hv.y > t.y - 0.5 && hv.y < t.y + t.h * 1.6) {
          const vx = hv.x - origin.x, vy = hv.y - origin.y, vz = hv.z - origin.z, tca = vx * dir.x + vy * dir.y + vz * dir.z;
          const d2h = vx * vx + vy * vy + vz * vz - tca * tca;
          if (tca > 0 && d2h < hr * hr) { const th = tca - Math.sqrt(hr * hr - d2h); if (th <= limit) headAt = Math.max(0, th); }
        }
      }
      const headHit = () => { if (headAt < 0) return false; res.push({ t, dist: headAt, point: new THREE.Vector3(origin.x + dir.x * headAt, origin.y + dir.y * headAt, origin.z + dir.z * headAt), zone: 'head', head: true }); return true; };
      // Closest point between the ray and the target's vertical axis.
      const ox = origin.x - t.x, oz = origin.z - t.z;
      const a = dir.x * dir.x + dir.z * dir.z;
      if (a < 1e-6) { headHit(); continue; }
      const tc = -(ox * dir.x + oz * dir.z) / a;
      if (tc < 0 || tc > limit + t.r) { headHit(); continue; }
      const cx = ox + dir.x * tc, cz = oz + dir.z * tc;
      const d2 = cx * cx + cz * cz;
      if (d2 > t.r * t.r) { headHit(); continue; }
      const back = Math.sqrt((t.r * t.r - d2) / a);
      const th = Math.max(0, tc - back);
      if (th > limit) { headHit(); continue; } // behind the ground or a rock
      const y = origin.y + dir.y * th;
      if (y < t.y - 0.1 || y > t.y + t.h + 0.15) { headHit(); continue; }
      /* The body is not a barrel (Nutty 2026-11-18: shooting the air beside someone must not hit): on an upright, human-shaped target the
         legs are narrower than the shoulders, and above the shoulders only the real head counts. */
      if (t.kind !== 'demon' && t.h > t.r * 2.6) { const f = (y - t.y) / t.h, rk = f < 0.46 ? 0.62 : f < 0.84 ? 1 : 0.42; if (d2 > t.r * t.r * rk * rk) { headHit(); continue; } }
      if (headAt >= 0 && headAt <= th + 0.8) { headHit(); continue; }
      const point = new THREE.Vector3(origin.x + dir.x * th, y, origin.z + dir.z * th);
      const zone = t.kind === 'demon' ? 'body' : zoneOf(t, y, d2);
      res.push({ t, dist: th, point, zone, head: zone === 'head' });
    }
    res.sort((a, b) => a.dist - b.dist);
    return res.slice(0, pierce);
  }

  // The first thing a shot meets: the ground, or (in the Duel Arena) a wall or step.
  groundRay(origin, dir, maxDist) {
    const r = this.terrainRay(origin, dir, maxDist), w = this.world;
    if (w.solids.length) {
      const sd = w.rayBlock(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, maxDist);
      if (sd < r.dist) { r.copy(origin).addScaledVector(dir, sd); r.hit = true; r.dist = sd; }
    }
    // Trees, rocks, tombs and buildings stop bullets too (never the cover right beside the shooter, or a trunk
    // between a third-person camera and its player).
    const pl = this.player;
    let tMin = 0.3; // a body's own half-width: nothing solid can be nearer than that, so a wall you lean on still stops your shot
    if (pl) { const t = (pl.pos.x - origin.x) * dir.x + (pl.pos.y + 1.2 - origin.y) * dir.y + (pl.pos.z - origin.z) * dir.z; if (t > 0 && t < 12) tMin = t + 0.3; }
    const pd = w.rayProps(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, Math.min(maxDist, r.dist), tMin);
    if (pd < r.dist) { r.copy(origin).addScaledVector(dir, pd); r.hit = true; r.dist = pd; r.prop = true; }
    return r;
  }

  terrainRay(origin, dir, maxDist) {
    const w = this.world;
    let prev = 0;
    for (let d = 0.5; d <= maxDist; d += 1.5) {
      const x = origin.x + dir.x * d, y = origin.y + dir.y * d, z = origin.z + dir.z * d;
      if (y < w.heightAt(x, z)) {
        let lo = prev, hi = d;
        for (let i = 0; i < 8; i++) {
          const m = (lo + hi) / 2;
          const mx = origin.x + dir.x * m, my = origin.y + dir.y * m, mz = origin.z + dir.z * m;
          if (my < w.heightAt(mx, mz)) hi = m; else lo = m;
        }
        const r = new THREE.Vector3(origin.x + dir.x * hi, origin.y + dir.y * hi, origin.z + dir.z * hi);
        r.hit = true; r.dist = hi;
        return r;
      }
      prev = d;
    }
    const r = new THREE.Vector3().copy(origin).addScaledVector(dir, maxDist);
    r.hit = false; r.dist = maxDist;
    return r;
  }

  /* A perfect parry (player.js calls g.parryOpen(t, dur)): the attacker is thrown open at once, in the style of a guard impact. Its weapon is
     knocked back, arms flung wide, torso and head back, a stumble backward; it hangs open for dur seconds, then recovers into its guard
     (views.js passes st.open to the rig, mobrig.js draws it). t = a target from targets(), a mob or the boss. Every client sees it ('pr'). */
  parryOpen(t, dur) {
    if (!t || !(dur > 0)) return; const boss = t.kind === 'boss', v = boss ? (t.view || this.views.boss) : t.view || this.views.mobs.get(t.id); if (!v) return;
    this.openView(v, dur); this.emitFx(['pr', boss ? t.id || 'B' : t.id, Math.round(dur * 10)]);
  }
  /* Blood on your own weapon (critic review 10): a blow into flesh leaves a smear along the outer half of the blade, two thin crossed strips riding the weapon, which fades over 8 seconds. Made once per weapon object. */
  bladeSmear() {
    const p = this.player, rg = p && p.model && p.model.userData.rig, W = rg && rg.weapon, tl = W && W.userData._tipL; if (!W || !tl || this.settings.gore === false) return;
    let S = W.userData._smear;
    if (!S) { const L = tl.length(); if (L < 0.2) return; const m = new THREE.MeshBasicMaterial({ color: 0x5a0508, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), g = new THREE.Group(), geo = this._smG || (this._smG = new THREE.PlaneGeometry(1, 1));
      const ax = tl.clone().normalize(); g.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), ax); g.position.copy(tl).multiplyScalar(0.64);
      for (let i = 0; i < 2; i++) { const q = new THREE.Mesh(geo, m); q.scale.set(L * 0.5, 0.034, 1); q.rotation.x = i * Math.PI / 2; q.renderOrder = 3; g.add(q); }
      W.add(g); S = W.userData._smear = { g, m }; }
    S.m.opacity = 0.9; S.g.visible = true; this._smear = S; this._smearAt = this.now;
  }
  /* The line of sight through the point on the player's own blade where a parried weapon meets it (a little under half way up it; 52% across and 40% down the
     view when the blade's tip is not known yet). One object a frame, shared by every body that asks. */
  guardRayNow() {
    if (this._grAt === this.now && this._gr) return this._gr; const cam = this.camera, p = this.player, G = this._gr || (this._gr = { o: new THREE.Vector3(), d: new THREE.Vector3() });
    G.o.copy(cam.position); G.d.set(0.04, 0.2, 0.5).unproject(cam).sub(cam.position).normalize();
    const rg = p && p.model && p.model.userData.rig, W = rg && rg.weapon, tl = W && W.userData._tipL;
    if (W && tl) { W.updateWorldMatrix(true, false); const h = _grA.setFromMatrixPosition(W.matrixWorld), mid = _grB.copy(tl).applyMatrix4(W.matrixWorld).sub(h).multiplyScalar(0.45).add(h).sub(cam.position), ml = mid.length(); if (ml > 0.2 && ml < 2 && mid.dot(_grA.set(0, 0, -1).applyQuaternion(cam.quaternion)) > 0.1) G.d.copy(mid).divideScalar(ml); }
    this._grAt = this.now; return G;
  }
  openView(v, dur) { if (!v || !(dur > 0)) return; v.openUntil = this.now + dur; v.openAt = this.now; v.openDur = dur; v.openNew = true; }

  damage(t, dmg, o = {}) {
    const p = this.player;
    const pos = o.at || [t.x, t.y + t.h * 0.7, t.z];
    if (t.kind === 'demon') { this.ui.damageNumber(this.project(pos), 'IMMUNE', 'immune'); return; }
    if (t.kind === 'summon') { if (t.sm && t.sm.live) this.summonHurt(t.sm, dmg, !o.silentNum); return; }
    if (muOn(DRUNK)) dmg *= DRUNK_DMG; /* Drunk Aim mutator: everything you land hits twice as hard */
    /* Which way this blow travels (o.sd: a melee swing's own direction; otherwise straight away from the player), left on the target's view so its body is thrown that way (Nutty 2026-11-25). */
    if (t.view && t.kind !== 'player') { const v = t.view, h = v.hd || (v.hd = [0, 0, 0]); if (o.sd) { h[0] = o.sd[0]; h[1] = o.sd[1]; h[2] = o.sd[2]; } else { const dx = t.x - p.pos.x, dz = t.z - p.pos.z, dd = Math.hypot(dx, dz) || 1; h[0] = dx / dd; h[1] = 0; h[2] = dz / dd; } v.hdT = performance.now(); v.hdZ = o.zone || (o.head ? 'head' : '');
      /* what dealt it, for the way the body goes down if this is the blow that kills (mobrig.js die): a gun or not, and how heavy */
      { const wp = p.weapon, shot = !o.sd && (o.zone !== undefined || o.head !== undefined) && wp && wp.kind === 'gun', K = v.hdK || (v.hdK = {}); K.gun = shot; K.melee = !!o.sd; K.thrust = !!o.sd && Math.abs(o.sd[1]) < 0.25 && !!p.stab;
        K.hv = !!o.sd && !!wp && wp.kind === 'melee' && (wp.twoHanded || wp.dmg >= 100); /* a heavy blade, for gore.js */ K.w = o.dw || (shot ? (wp.proj || wp.pellets > 1 ? 2 : wp.dmg >= 70 ? 1.6 : 0.9) : o.sd ? (wp && wp.twoHanded ? 1.6 : wp && wp.fist ? 0.7 : 1) : o.chain || o.silent ? 0.8 : 1.3); K.zone = v.hdZ;
        /* Left 4 Dead 2-style gore and deaths (gore.js pickCut / deathKind): what kind of weapon, how far, and which side of the body the shot landed on */
        const wid = wp && wp.id || '', mel = !!o.sd && !!wp && wp.kind === 'melee'; K.saw = mel && wid === 'chainsaw'; K.bl = mel && (!!wp.blunt || /^(warhammer|lucille|sledge|bat|baton|pipe|wrench|crowbar|mace|club|maul|hammer|bare|healstaff|zombiestaff)$/.test(wid));
        K.lt = mel && !K.saw && (!!wp.fist || wid === 'knife' || wid === 'whip' || wp.dmg < 40); K.axe = mel && /axe/.test(wid); K.oh = mel && (o.sd[1] < -0.6 || !!o.ohm);
        if (mel && (K.bl || K.axe || K.oh)) { const py = pos.isVector3 ? pos.y : pos[1], hh = (py - (t.y || 0)) / (t.h || 1.8); if (hh > 0.78 || K.oh) K.zone = 'head'; } /* (critic review 12: a bat or an axe that lands on the head, or comes straight down, takes the head; the aim alone had called these body blows) */ K.pel = shot && wp.pellets > 1 ? 1 : 0; K.proj = shot && !!wp.proj; K.dist = Math.hypot(t.x - p.pos.x, t.z - p.pos.z); K.awx = (t.x - p.pos.x) / (K.dist || 1); K.awz = (t.z - p.pos.z) / (K.dist || 1); /* away from the killer, so the body is never thrown back onto them (mobrig.js die) */
        { const sn = Math.sin(v.yaw || 0), cs = Math.cos(v.yaw || 0); const px = pos.isVector3 ? pos.x : pos[0], pz = pos.isVector3 ? pos.z : pos[2]; K.ax = ((px - t.x) * cs - (pz - t.z) * sn) || 0; } } }
    // Physical power-ups: Killer Instinct crits, Executioner finishes the wounded, Heavy Rounds shove.
    if (!o.chain) { // the other duelist is an enemy like any other: crits, executes and shoves land on them too (Nutty 2026-11-11)
      if (p.stats.crit && Math.random() < p.stats.crit) { dmg *= 2; o = { ...o, crit: true }; }
      if (p.stats.execute && t.view && (t.kind === 'player' ? t.view.hp / (t.view.mh || 1) : t.view.hp) < 0.34) dmg *= 1 + p.stats.execute;
      if (p.stats.kb && !o.kx && !o.kz) { const dx = t.x - p.pos.x, dz = t.z - p.pos.z, dd = Math.hypot(dx, dz) || 1; o = { ...o, kx: dx / dd * p.stats.kb, kz: dz / dd * p.stats.kb }; }
    }
    // Flaming Weapons: a hit from the burning weapon (o.wf = when its fire ends) lands harder and sets the target alight until the
    // fire goes out or it dies. The same for a mob, a boss and the other duelist. A shot fired while it burned still carries the fire.
    if (o.wf && o.wf > this.now - 4) {
      dmg *= FLAME.dmg;
      o = { ...o, burn: Math.max(o.burn || 0, FLAME.minBurn, o.wf - this.now) };
      if (!o.silent && this.now - (this._ignT || -9) > 0.07) { this._ignT = this.now; igniteFx(this.fx, pos.toArray ? pos.toArray() : pos, t.kind === 'player' ? DUEL.size * 0.7 : 1); this.emitFx(['fi', ...(pos.toArray ? pos.toArray() : pos).map(q10)]); }
    }
    dmg = Math.round(dmg);
    const E = p.stats.elem;
    if (E && !o.chain) {
      // Elemental power-ups ride on every hit the player lands.
      o = { ...o };
      if (E.fire) o.burn = Math.max(o.burn || 0, 1 + E.fire);
      if (E.frost) {
        o.slow = Math.max(o.slow || 0, 1.5 + 0.5 * E.frost);
        if (Math.random() < Math.min(0.5, 0.03 + 0.04 * E.frost)) o.freeze = Math.max(o.freeze || 0, 1.2);
      }
      if (E.storm && dmg > 0 && t.kind !== 'player' && this.now - (this._chainT || -9) > 0.14) { // (a duel has no other target to arc to)
        this._chainT = this.now;
        const near = this.targets().filter((q) => q !== t && q.kind !== 'demon' && Math.hypot(q.x - t.x, q.z - t.z) < 8).sort((a, b) => Math.hypot(a.x - t.x, a.z - t.z) - Math.hypot(b.x - t.x, b.z - t.z));
        for (const q of near.slice(0, 1 + E.storm)) {
          this.fx.bolt([t.x, t.y + t.h * 0.6, t.z], [q.x, q.y + q.h * 0.6, q.z], { width: 0.35, dur: 0.18, color: 0xb8c8ff, branches: 1 });
          this.damage(q, dmg * 0.35, { chain: true, silent: true, at: [q.x, q.y + q.h * 0.6, q.z] });
        }
      }
    }
    if (t.kind === 'mob') this.hitSrc.set(t.id, o.src || 'player'); // who landed the last hit, for the kill counters
    if (t.kind === 'mob' && !o.chain) {
      const w = p.weapon || {};
      this.hitInfo.set(t.id, { head: !!o.head, wk: o.src ? 'gear' : w.kind === 'gear' ? 'gear' : w.kind === 'melee' ? 'melee' : (w.bow || w.bolt) ? 'bow' : 'gun' });
      if (o.head && !o.silent && this.dailyOn()) Dailies.add('headHits');
    }
    this.queueHit(t.id, dmg, o);
    // Against the other duelist the host scales hits down; show and count what actually lands.
    const eff = t.kind === 'player' ? Math.max(1, Math.round(dmg * DUEL.pvp)) : dmg;
    if (t.kind === 'player' && p.supperUntil > this.now && !o.silent) p.supperFeed(pos, 0.4); // Last Supper in a duel: every hit you land feeds you a little
    if (!o.kill) p.damageDealt += dmg; // Finger of Death kills outright: it is not damage for the records
    if (t.kind !== 'player' && dmg > 0 && !o.kill && this.dailyOn()) Dailies.add('dmg', Math.round(dmg));
    if (p.stats.lifesteal) p.heal(eff * p.stats.lifesteal);
    if (!o.silentNum && !o.silent) this.ui.damageNumber(this.project(pos), o.shown != null ? Math.round(o.shown * (eff / (dmg || 1))) : eff, o.head ? 'crit' : o.crit ? 'pcrit' : o.zone === 'arm' || o.zone === 'leg' ? 'limb' : t.kind === 'boss' ? 'boss' : '');
    if (!o.silent) { this.ui.hitmarker(false, !!o.head); this.audio.play('hit');
      /* Hit feel (Nutty 2026-11-28): every hit you land is felt in the controller, and a headshot or a crit kicks the view a touch. */
      if (o.sd) this.rumble(Math.min(1, 0.55 + dmg / 300), 110); else this.rumble(o.head || o.crit ? 0.6 : 0.3, o.head || o.crit ? 80 : 45);
      if ((o.head || o.crit) && !o.sd) this.shake(0.07); }
    if (o.at && !o.silent) { const at = Array.isArray(o.at) ? o.at : [o.at.x, o.at.y, o.at.z];
      /* a melee blow (o.sd = the blade's own direction): what flies off depends on what was hit, and it flies the way the blade went */
      if (o.sd) { const mat = t.kind === 'player' ? 'flesh' : hitMat(t.view && (t.kind === 'boss' ? t.view.rigKind || 'boss' + t.view.idx : t.view.type)), gh = mat === 'ghost' && t.view.rig && t.view.rig.look.ghost, hk = Math.max(0.4, Math.min(1.6, dmg / 70)); this.fx.meleeHit((() => { const cap = (t.y || 0) + (t.h || 1.8) * 0.78; if (at && at[1] > cap) return [at[0], cap, at[2]]; return at; })() /* (critic review 31: the blood starts no higher than the neck, so a blow to the head does not fan above the cap) */, o.sd2 || o.sd, hk, mat, gh ? [(gh >> 16 & 255) / 255, (gh >> 8 & 255) / 255, (gh & 255) / 255] : null, !!(t.view && t.view.hdK && t.view.hdK.bl)); if (t.kind !== 'player' && p && p.weapon && p.weapon.kind === 'melee') { this.hitWeight(at, mat); if (mat === 'flesh') this.bladeSmear(); if (mat === 'flesh' && t.view && !(t.view.hdK && t.view.hdK.bl)) this.woundMark(t.view, at, o.sd2 || o.sd);
          /* the body answers on this very frame (critic round 5: it stood unmoved for 8 frames after a bat landed): the rig is struck here, not when the health drop comes back from the sim */
          this._strike = t.view && t.view.rig && t.view.rig.strike ? t.view : null; /* (struck below, once the health left is known) */
          /* a chainsaw biting (critic round 5): the saw shakes in your hands and throws a spray up off the cut for as long as it is in the body */
          if (p.weapon.id === 'chainsaw') { this.shake(0.22); this.rumble(0.7, 90); this.fx.sawBite(at, o.sd, mat); } } if (mat === 'metal') this.audio.play('clang', 0.55 + 0.25 * hk); else if (mat === 'bone') this.audio.play('crack', 0.6); }
      else if (!o.noBlood) this.fx.blood(at, t.kind === 'boss' ? [0.3, 0.2, 0.05] : [0.35, 0.05, 0.08]); }
    // Local prediction: dim the bar right away.
    if (t.view && t.kind === 'mob') t.view.hp = Math.max(0.01, t.view.hp - dmg / (t.view.base.hp * (1 + 0.38 * (this.round || 0)) * (t.view.mini ? MINI.hpMul + (this.round || 0) * MINI.hpPerRound : 1)));
    if (this._strike) { const v = this._strike; this._strike = null; if (v === t.view && o.sd) { const sn = Math.sin(v.yaw || 0), cs = Math.cos(v.yaw || 0), K = v.hdK || {}; const dead = t.kind === 'mob' && v.hp <= 0.0101 && !v.mini && !(v.flags & 128) && !v.base.bomb && !v.fly; const react = () => { /* (critic review 14: run on the frame after the blow shows; until then the struck body is held as it was, views.js) */
        if (dead && this.simDead(v)) { if (hitMat(v.type) === 'flesh' && !(v.rig && v.rig.look && v.rig.look.ghost)) this.fx.bloodFan([v.x, 0, v.z], o.sd, Math.max(0.4, Math.min(1.6, dmg / 70))); /* (a fan of blood along the ground past the body, the way the killing blow went: critic review 7) */ v.preDie = performance.now(); v.preDieT = 0; if (v.bar) v.bar.visible = false; /* (no health bar left hanging over a body killed in one blow, critic review 6) */ v.preDieN = 3 * (this._pdK = this._pdAt === this.now ? (this._pdK || 0) + 1 : 0); this._pdAt = this.now; if (v.preDieN) v.rig.strike(o.sd[0] * cs - o.sd[2] * sn, o.sd[1], o.sd[0] * sn + o.sd[2] * cs, o.zone || (o.head ? 'head' : ''), !!K.bl, true, !!K.hv); /* (critic review 7: the body struck first goes on the hit frame itself, never held still while the weapon is on it; others killed by the same swing are rocked by it at once and go over 3 frames apart) */ if (!muOn(BIG_HEAD) && !muOn(LOWGRAV) && !muOn(PINATA)) this.gore.killed(v, t.id); } /* this blow should kill it: the body starts to fall on this frame (views.js), not 4-5 frames later when its death comes back from the sim (critic round 5: the trunk past 45 degrees within 6 frames of the blow) */
        else { let sx = o.sd[0], sz = o.sd[2]; if (K.awx !== undefined) { const c = sx * K.awx + sz * K.awz; if (c < 0.2) { sx += (0.2 - c) * K.awx; sz += (0.2 - c) * K.awz; } } /* (a body that lives is rocked away from you, never at the lens: a drawing cut like the katana and machete slashL runs back toward the player, critic review 9) */ v.rig.strike(sx * cs - sz * sn, o.ohm ? Math.min(o.sd[1], -0.8) : o.sd[1], sx * sn + sz * cs, o.zone || (o.head ? 'head' : ''), !!K.bl, false, !!K.hv || !!o.ohm || !!(p && p.weapon && p.weapon.id === 'bare' && p.meleeMove === 2) /* (critic review 38: the haymaker lands like a club: the head snaps round and he is rocked off his feet) */, p && p.weapon && p.weapon.id); } /* (ohm: an overhead move lands as a blow from above, whatever way the blade itself is pointing) */ }; if (this.fpNow && TARGET_HOLD > 0 && (dead || !o.ohm)) { if (v._react) v._react(); v._holdF = TARGET_HOLD; v._react = react; } else react(); /* (critic review 19: a body that lives is not held under a blow from above; it buckles with it) */ } }
  }

  // Gravity Gun well: every peer shows the vortex and its collapse; the host (sim) pulls and blasts the enemies.
  // Everyone but the shooter is dragged toward the centre here, on their own character: friends are only teased
  // and never hurt, while in the Duel Arena the host's lethal blast catches the other duelist as they arrive.
  gravWell(c, from) {
    const p = this.player;
    this.el.gravityWell(c, { dur: GRAV.dur, pull: GRAV.pull, blast: GRAV.blast, onCollapse: () => {
      const dist = this.distTo(c[0], c[2]);
      this.audio.play('grav_boom', Math.max(0.2, 1 - dist / 90));
      this.shake(Math.max(0, 0.7 - dist / 45));
    } });
    this.audio.play('grav_pull', Math.max(0.2, 1 - this.distTo(c[0], c[2]) / 90));
    if (p && p.alive && from !== this.party.myId && Math.hypot(p.pos.x - c[0], p.pos.z - c[2]) < GRAV.pull) p.gravPull = { x: c[0], z: c[2], t: GRAV.dur };
  }

  // Healing Staff, seen by everyone: a golden beam bends from `src()` (the crystal) to each ally id in `ids`, following them
  // for HEAL.beam seconds. The ally's own client does the healing (pct of max HP); the user's self heal is in Player.staffHeal.
  healStaffFx(src, ids, pct, from, vol = 0.9) {
    const p = this.player, me = this.party.myId, tgts = [];
    for (const id of ids) {
      const v = this.views.players.get(id);
      if (id === me && p) tgts.push(() => [p.pos.x, p.pos.y + 1.2, p.pos.z]);
      else if (v) tgts.push(() => [v.pos.x, v.pos.y + 1.2, v.pos.z]);
    }
    this.el.healBeams(src, tgts, HEAL.beam);
    this.audio.play('heal_staff', vol);
    if (from !== me && ids.includes(me) && p && p.alive) { p.heal(p.stats.maxHp * pct / 100); this.ui.healFlash(); }
  }

  // Rocket or grenade in flight. Every peer runs the visuals; only the shooter passes `dmg`, whose blast is
  // reported through the normal hits list (areaDamage -> damage -> queueHit), so the host stays the one
  // applying damage. The shooter's own character is never hurt by the blast.
  launchProjectile(kind, o, d, { dmg = 0, radius = 6, falloff = 0.5, kb = 12, speed = 50, mine = false, wf = 0 } = {}) {
    const w = this.world, rocket = kind === 'rocket';
    const touch = (pos) => {
      if (w.solidMove(pos)) return true; // trees, stones, tombs, buildings, duel walls and steps
      if (this._tgAt !== this.now) { this._tgAt = this.now; this._tg = this.targets(); }
      for (const t of this._tg) if (Math.hypot(t.x - pos.x, t.z - pos.z) < t.r + 0.25 && pos.y > t.y - 0.3 && pos.y < t.y + t.h + 0.3) return true;
      return false;
    };
    if (mine && this.player && this.duel) {
      // Duel fighters are drawn 2.25x, so the muzzle sits well out in front of the body: an opponent standing between the two
      // would be skipped. Walk from the body to the muzzle and burst on the first duelist in the way.
      const p = this.player, sy = p.pos.y + 1.2, dx = o[0] - p.pos.x, dy = o[1] - sy, dz = o[2] - p.pos.z, L = Math.hypot(dx, dy, dz);
      const foes = L > 0.5 ? this.targets().filter((t) => t.kind === 'player') : [];
      for (let s = 0.5; foes.length && s < L; s += 0.5) {
        const qx = p.pos.x + dx * s / L, qy = sy + dy * s / L, qz = p.pos.z + dz * s / L;
        if (foes.some((t) => Math.hypot(t.x - qx, t.z - qz) < t.r + 0.25 && qy > t.y - 0.3 && qy < t.y + t.h + 0.3)) { o = [qx, qy, qz]; break; }
      }
    }
    this.fx.projectile(kind, o, d, {
      speed, hitTest: touch, size: rocket ? 2 : 1.25,
      onExplode: (p) => {
        if (mine && dmg) this.areaDamage(p, radius, dmg, { falloff, kb, wf });
        const dist = this.distTo(p[0], p[2]);
        this.shake(Math.max(0, (rocket ? 0.6 : 0.35) - dist / 70));
        this.audio.play(rocket ? 'boom' : 'explode', Math.max(0.15, 1 - dist / 90));
      },
    });
  }

  // Damage every target within r of the ground segment a-b (a wall of fire, say).
  lineDamage(a, b, r, dmg, o = {}) {
    const vx = b[0] - a[0], vz = b[2] - a[2], L2 = vx * vx + vz * vz || 1;
    for (const t of this.targets()) {
      if (t.kind === 'demon') continue;
      const s = Math.max(0, Math.min(1, ((t.x - a[0]) * vx + (t.z - a[2]) * vz) / L2));
      const d = Math.hypot(t.x - (a[0] + vx * s), t.z - (a[2] + vz * s)) - (t.kind === 'player' ? t.r * 0.6 : t.r);
      if (d > (t.kind === 'player' ? r * 0.8 : r) || t.y > a[1] + 3.5) continue;
      this.damage(t, dmg, { ...o });
    }
  }

  areaDamage(c, r, dmg, o = {}) {
    let n = 0;
    for (const t of this.targets()) {
      if (t.kind === 'demon') continue;
      const dx = t.x - c[0], dz = t.z - c[2];
      const d = Math.hypot(dx, dz) - (t.kind === 'player' ? t.r * 0.6 : t.r); /* a fighter is hurt only when the effect reaches the body itself */
      if (d > r || Math.abs((t.y + t.h / 2) - c[1]) > 5 + t.h / 2) continue;
      const f = o.falloff ? 1 - o.falloff * Math.max(0, d) / r : 1;
      const dd = Math.hypot(dx, dz) || 1;
      this.damage(t, dmg * f, { ...o, kx: o.kb ? (dx / dd) * o.kb : 0, kz: o.kb ? (dz / dd) * o.kb : 0 });
      n++;
    }
    return n;
  }

  project(p) {
    const v = (this._pv = this._pv || new THREE.Vector3()).set(p[0], p[1], p[2]).project(this.camera);
    if (v.z > 1) return null;
    const t = performance.now(); if (!this._pvs || t - this._pvs[2] > 1000) this._pvs = [this.vw(), this.vh(), t]; /* (the view size, read at most once a second: reading it right after the HUD changed forced a page layout, 14 ms on a level-up, fps-wip 2026-11-30) */
    return [(v.x * 0.5 + 0.5) * this._pvs[0], (-v.y * 0.5 + 0.5) * this._pvs[1]];
  }

  /* The spawn sound now plays when a mob freshly appears, only loud enough for players close by (Nutty 2026-11-24). */
  mobSpawnSound(x, z) {
    const d = this.distTo(x, z), R = 30;
    if (!this.player || d > R || this.now - (this.mobSndT || 0) < 0.12) return;
    this.mobSndT = this.now;
    this.audio.play('spawn', 0.85 * Math.pow(1 - d / R, 1.6));
  }
  distTo(x, z) { const p = this.player; return p ? Math.hypot(p.pos.x - x, p.pos.z - z) : 0; }
  distVol(x, z) { return Math.max(0.05, Math.min(1, 1 - this.distTo(x, z) / 80)); }

  /* a melee blow landing: sx = the swing's sideways way across the view (+ right), sy = up (+) or down (-), a = how hard */
  kick(sx, sy, a) { if (this.settings.shake === false) return; if (this.fpNow) { this._kickP = [sx, sy, Math.min(0.05, a), this.now]; return; } /* (first person: the jolt starts with the hold, one frame after the blow; critic round 5) */ this.kickX = sx; this.kickY = sy; this.kickA = Math.min(0.05, a); }
  shake(a) { if (this.settings.shake === false) return; this.shakeAmt = Math.min(1, Math.max(this.shakeAmt, a)); }
  recoil(a) { if (this.player) this.player.pitch -= a * 0.012; }
  // Real recoil (data.js `rec`, degrees): each shot throws the muzzle up and a little sideways over a few frames; a burst
  // climbs harder shot by shot until it levels off; when the trigger rests, part of the kick settles back by itself.
  recoilW(wp, a) {
    const p = this.player, r = wp && wp.rec;
    if (!p) return;
    a *= p.stats.g.recoil; // Muzzle Brake
    this.rumble(Math.min(0.7, 0.14 + a * 0.3), a > 0.8 ? 70 : 38); /* the shot itself is felt: a tap for a pistol, a thump for a shotgun */
    if (!r) return this.recoil(a);
    const R = this.rcl || (this.rcl = { p: 0, y: 0, n: 0, t: -9, qp: 0, qy: 0, sum: 0 });
    if (this.now - R.t > 0.3) { R.n = 0; R.sum = 0; }
    R.n++; R.t = this.now;
    const D = Math.PI / 180, aim = 1 - 0.3 * (p.ads || 0);
    const tired = r.cap ? Math.max(0.18, 1 - R.sum / (r.cap * D)) : 1;
    const v = r.v * D * aim * (1 + Math.min(R.n - 1, 8) * (r.grow || 0)) * (R.n === 1 ? r.first || 1 : 1) * tired;
    const h = ((Math.random() * 2 - 1) * r.h + (r.b || 0) * (R.n > 2 ? 1 : 0.35)) * D * aim;
    R.qp += v; R.qy += h; R.sum += v;
    R.p += v * r.ret; R.y += h * r.ret;
  }
  recoilStep(dt) {
    const R = this.rcl, p = this.player;
    if (!R || !p) return;
    if (R.qp || R.qy) {
      const k = Math.min(1, dt * 30), dp = R.qp * k, dy = R.qy * k;
      R.qp = Math.abs(R.qp - dp) < 1e-6 ? 0 : R.qp - dp; R.qy = Math.abs(R.qy - dy) < 1e-6 ? 0 : R.qy - dy;
      p.pitch = Math.max(-1.1, p.pitch - dp); p.yaw -= dy;
    }
    if (this.now - R.t > 0.1 && (R.p || R.y)) {
      const k = Math.min(1, dt * 8), bp = R.p * k, by = R.y * k;
      R.p = Math.abs(R.p - bp) < 1e-6 ? 0 : R.p - bp; R.y = Math.abs(R.y - by) < 1e-6 ? 0 : R.y - by;
      p.pitch = Math.min(1.25, p.pitch + bp); p.yaw += by;
    }
  }

  // ---------------- camera / aim ----------------
  // Sights see-through: while aiming, every weapon mesh gets a ghost copy of its material that fades to ~12% opacity
  // inside a cone around the line of sight (view-space angle), so scopes, optics and iron sights never block the view.
  ghostSights(wm, a) {
    if (!this.ghostU) this.ghostU = { value: 0 };
    this.ghostU.value = a;
    if (a <= 0.02 && !wm.userData.ghosted) return;
    wm.userData.ghosted = a > 0.02;
    wm.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      const ud = o.userData;
      if (!ud.solidMat) ud.solidMat = o.material;
      if (a > 0.02) {
        if (ud.ghostMat === undefined) {
          const base = ud.solidMat;
          if (!base.isMeshStandardMaterial) ud.ghostMat = null;
          else {
            const g = base.clone(), prev = base.onBeforeCompile, U = this.ghostU;
            g.transparent = true; g.depthWrite = true;
            g.onBeforeCompile = (sh, r) => {
              if (prev) prev(sh, r);
              sh.uniforms.uGhost = U;
              sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uGhost;')
                .replace('#include <dithering_fragment>', `#include <dithering_fragment>
                  { float gz = max(vViewPosition.z, 0.001), gr = length(vViewPosition.xy) / gz;
                    float gm = max(1.0 - smoothstep(0.09, 0.3, gr), 1.0 - smoothstep(0.05, 0.16, gz));
                    gl_FragColor.a *= 1.0 - uGhost * gm * 0.88; }`);
            };
            const k = base.customProgramCacheKey; g.customProgramCacheKey = () => (k ? k.call(base) : '') + 'ghost';
            ud.ghostMat = g;
          }
        }
        if (ud.ghostMat && o.material !== ud.ghostMat) o.material = ud.ghostMat;
      } else if (o.material !== ud.solidMat) o.material = ud.solidMat;
    });
  }

  updateCamera(dt) {
    const p = this.player;
    let px = p.pos.x, py = p.pos.y, pz = p.pos.z;
    let yaw = p.yaw, pitch = p.pitch;
    if (p.out) {
      // Spectate a living teammate.
      // The camera rides behind them and looks where they look. Click / R2 = next player, right click / L2 = previous.
      const alive = [...this.views.players.values()].filter((v) => v.alive).sort((a, b) => (a.id < b.id ? -1 : 1));
      const n = alive.length;
      if (n) {
        let i = alive.findIndex((v) => v.id === this.specId);
        if (i < 0) i = 0;
        if (this.input.mouseClicked) i = (i + 1) % n;
        if (this.input.rightClicked) i = (i + n - 1) % n;
        const v = alive[i];
        this.specId = v.id; this.spec = { name: v.name, hp: v.hp, mh: v.mh, n };
        px = v.pos.x; py = v.pos.y; pz = v.pos.z; yaw = v.yaw; pitch = Math.max(-0.5, Math.min(0.9, (v.pitch || 0) + 0.12));
      } else this.spec = null;
    } else if (this.spec) this.spec = null;
    if (this.fpNow && this._parryAt != null && this.settings.shake !== false) { const kt = this.now - this._parryAt; if (kt >= 0 && kt < 0.25) { const x = Math.max(0, Math.min(1, (kt - 0.0167) / 0.05)); pitch += 0.026 * (kt < 0.0167 ? 1 : (1 - x) * (1 - x)); /* (critic review 18: a one-frame jolt of 1.5 degrees on the parry, gone within 3 frames) */ /* (critic review 12: 1.15 degrees, about 1.6% of the view, settled 6 frames after the parry; it was 0.6 degrees over 13 frames) */ } } /* a perfect parry kicks the view 1.4 degrees down, peaking on its 2nd frame and back over 12 more; no yaw, no roll (critic review 7) */
    this._punch = 0; if (this.fpNow && this._kickAt != null) { const kt = this.now - this._kickAt; if (kt >= 0 && kt < 0.19) { const x = Math.max(0, Math.min(1, (kt - 0.0334) / 0.15)); this._punch = kt < 0.025 ? 0.55 : 1 - x * x * (3 - 2 * x); /* (0.55 on the first hold frame, full on the second) */ pitch += 0.022 * this._punch; } } /* (critic review 6: the punch peaks on its 2nd frame, 1.26 degrees down, and eases back over 9 more; the camera also pushes 2.5 cm into the blow, below) */ /* hit weight (critic round 4): the view dips 1.25 degrees on the frame a blow lands and is back within 6 frames; no yaw, no roll */
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const dx = Math.sin(yaw) * cp, dy = -sp, dz = Math.cos(yaw) * cp;
    const rig = p.model.userData.rig;
    const ads = p.alive && !p.out ? p.ads : 0;
    const wpn = p.weapon;
    // Aim down sights always looks through the sights, even from the third-person view (Call of Duty style).
    // Nutty (2026-11-05): aiming no longer flips a third-person player into first person; third person just zooms in.
    const fp = this.settings.view === 'first' && !p.out && p.alive && rig && !p.snow; // rolling in a Snowball is always seen from behind
    this.fpNow = !!fp;
    if (rig) rig.firstPerson = !!fp;
    // Aim down sights: zoom in (scoped weapons a lot), and in first person line the eye up behind the gun.
    // Every weapon with `scope: true` (now or added later) is looked THROUGH in first person: see scope.js.
    const scoped = !!wpn.scope;
    const scopeK = fp && scoped ? Math.min(1, Math.max(0, (ads - 0.5) / 0.45)) : 0;
    if (!this.scope) this.scope = new ScopeView();
    this.scope.set(scopeK, this.scene, this.camera.aspect, RETICLES[wpn.reticle] || 0);
    const base = Math.max(55, Math.min(105, this.settings.fov || 70));
    const fovT = this.scope.zoomed ? scopeZoomFov(wpn) : base - (base - (fp ? (scoped ? 40 : 52) : 50 * base / 70)) * ads + (p.board ? (p.windK || 0) * 9 : 0); // sprinting on a board widens the view
    if (Math.abs(this.camera.fov - fovT) > 0.05) { this.camera.fov = fovT; this.camera.updateProjectionMatrix(); }
    if (fp) {
      // First person: eyes in the character's own head, which is hidden from view.
      const eye = rig.eyeWorld();
      const cam = this.camera;
      const pyT = this.now - (p.parryT ?? -9), pyK = pyT >= 0 && pyT < 0.36 ? Math.sin(Math.PI * Math.pow(pyT / 0.36, 0.6)) : 0; /* a parry: you lean in and bounce forward (Nutty 2026-11-19) */
      { const pyL = pyK * (this.fpNow ? 0.12 : 1); /* (first person, critic review 9: the eye leaned 0.2 m in past the weapon it holds, which slid 27% of the view to the right and swelled to fill it; through the eyes the lean is a nod of 2 cm) */ cam.position.copy(eye).add(new THREE.Vector3(dx * (CAM_LEAD + pyL * 0.2), -pyL * 0.05, dz * (CAM_LEAD + pyL * 0.2))); }
      // Looking through a scope: the weapon model would only block the view.
      const wm = p.model.userData.weapon;
      if (wm) { wm.visible = true; this.ghostSights(wm, wpn.adsHide ? ads : 0); } // sights, red dots and scopes stay solid: you look through them
      // Aiming down the sights no longer moves the camera to the gun (it ended up inside the body); the rig brings the
      // gun up to the eye instead (characters.js, st.ads), so this works for every character, present and future.
      cam.lookAt(cam.position.x + dx * 30, cam.position.y + dy * 30, cam.position.z + dz * 30);
      // Your head goes with a melee swing: the view rolls into the cut and dips with a chop, more for heavier weapons.
      if (p.meleeT > 0 && wpn.kind === 'melee' && !wpn.cane && this.settings.shake !== false) {
        const dur = Math.max(0.2, p.meleeDur || wpn.rate / p.stats.rate), ph = Math.min(1, Math.max(0, 1 - p.meleeT / dur));
        const mvC = moveOf(wpn, p.meleeMove), kk = Math.min(1, Math.max(0.6, wpn.rate / 0.6)); /* (a heavy two-hander no longer swings the head further: Nutty 2026-11-30, the view stays put) */
        if (mvC.cam) { const c = sampleCam(mvC, ph, this._mcam || (this._mcam = {})); cam.rotateY(c.yaw * kk); cam.rotateX(c.pitch * kk); cam.rotateZ(c.roll * kk); } /* the head goes with the cut the way it does in Dying Light: it turns back with the wind-up, then whips round and tips into the swing */
        else { const ps = samplePose(mvC, ph), w = Math.sin(ph * Math.PI); cam.rotateZ(-ps.az * 0.012 * w * kk); cam.rotateX(Math.min(0, ps.el) * 0.02 * w * kk); }
      }
      if (cam.near !== 0.04) { cam.near = 0.04; cam.updateProjectionMatrix(); }
      if (this._kickP && this.now > this._kickP[3] + 1e-4) { const K = this._kickP; this._kickP = null; this.kickX = K[0]; this.kickY = K[1]; this.kickA = K[2]; }
      if (this.kickA > 0.0005) this.kickA *= Math.exp(-dt * 16); /* (first person: the old jolt is replaced by the one punch, so the dip is 1.26 degrees in all, not that plus up to 1.4 more) */ if (this._punch > 0) cam.translateZ(-0.025 * this._punch); /* the blow landing: the view is jolted the way the weapon was going, and pushed a touch into it */
      if (this.shakeAmt > 0) { const s = this.shakeAmt * 0.06; cam.position.x += (Math.random() - 0.5) * s; cam.position.y += (Math.random() - 0.5) * s; this.shakeAmt = Math.max(0, this.shakeAmt - dt * 2.5); }
      /* Your arms and weapon are drawn in front of the world through your eyes (critic review 11: an enemy who came in close covered the bat with
         his head, and a parried staff lay over your blade). While they draw, their depth is squeezed into the front half of the depth range, so they
         still hide each other properly but nothing of the world more than 8 cm from the eye can cover them. The shadow pass does not call these. */
      if (!this._vmBefore) { const gl = this.renderer.getContext(), G = this; this._vmBefore = function () { if (G.fpNow) gl.depthRange(0, 0.5); }; this._vmAfter = function () { if (G.fpNow) gl.depthRange(0, 1); }; }
      if (p.model._vmW !== p.model.userData.weapon || (this._vmN = (this._vmN || 0) + 1) % 30 === 0) { p.model._vmW = p.model.userData.weapon; const d0 = THREE.Object3D.prototype.onBeforeRender; p.model.traverse((o) => { if (o.isMesh && o.onBeforeRender === d0) { o.onBeforeRender = this._vmBefore; o.onAfterRender = this._vmAfter; } }); }
      this.sun.position.set(px + SUN_OFFSET.x, py + SUN_OFFSET.y, pz + SUN_OFFSET.z);
      this.sun.target.position.set(px, py, pz);
      this.camBack = 0.2;
      return;
    }
    if (this.camera.near !== 0.1) { this.camera.near = 0.1; this.camera.updateProjectionMatrix(); }
    { const wm = p.model.userData.weapon; if (wm) { wm.visible = true; this.ghostSights(wm, 0); } } // out of the sights the gun is solid again
    // Up in a tree the foliage closes in, so the camera tucks in close.
    const high = p.climb || (p.onGround && p.pos.y - this.world.heightAt(p.pos.x, p.pos.z) > 2.5);
    const S = this.duel ? DUEL.size : 1; // a duel-sized fighter gets the camera pulled back in proportion
    const ball = p.snow ? p.snow.r : 0; // inside a Snowball the camera backs off and rises as the ball grows, so it never fills the view
    const back = (4.4 - 3.0 * Math.max(ads, p.aimIn || 0)) * (high ? 0.45 : 1) * S + ball * 3.2; // aiming: closer over the shoulder
    const rx = -Math.cos(yaw) * S, rz = Math.sin(yaw) * S;
    const pivot = new THREE.Vector3(px, py + 1.65 * S + ball * 1.1, pz); // chest height, even on a duel-sized fighter
    let dist = back;
    const w = this.world;
    // Pull in when terrain blocks the view.
    for (let s = 1; s <= 6; s++) {
      const k = (s / 6) * back;
      const x = pivot.x - dx * k + rx * 1.05, y = pivot.y - dy * k + 0.45 * S, z = pivot.z - dz * k + rz * 1.05;
      if (y < w.heightAt(x, z) + 0.35) { dist = Math.max(0.8, k - back / 6); break; }
    }
    // Inside a building the camera stays inside with you: pull in to just short of the first wall or roof behind you.
    for (let s = 1; s <= 12 && dist > 0.8; s++) {
      const k = (s / 12) * dist;
      if (w.inBuilding(pivot.x - dx * k + rx * 1.05, pivot.y - dy * k + 0.45 * S, pivot.z - dz * k + rz * 1.05)) { dist = Math.max(0.8, k - dist / 12 - 0.3); break; }
    }
    const cam = this.camera;
    cam.position.set(pivot.x - dx * dist + rx * 1.05, pivot.y - dy * dist + 0.45 * S, pivot.z - dz * dist + rz * 1.05);
    const gy = w.heightAt(cam.position.x, cam.position.z) + 0.35;
    if (cam.position.y < gy) cam.position.y = gy;
    cam.lookAt(cam.position.x + dx * 30, cam.position.y + dy * 30, cam.position.z + dz * 30);
    if (this.kickA > 0.0005) { cam.rotateY(-this.kickX * this.kickA * 0.6); cam.rotateX(this.kickY * this.kickA * 0.6); cam.translateZ(-this.kickA * 1.5); this.kickA *= Math.exp(-dt * 16); }
    if (this.shakeAmt > 0) {
      const s = this.shakeAmt * 0.12;
      cam.position.x += (Math.random() - 0.5) * s; cam.position.y += (Math.random() - 0.5) * s; cam.position.z += (Math.random() - 0.5) * s;
      this.shakeAmt = Math.max(0, this.shakeAmt - dt * 2.5);
    }
    // Shadows follow the player.
    this.sun.position.set(px + SUN_OFFSET.x, py + SUN_OFFSET.y, pz + SUN_OFFSET.z);
    this.sun.target.position.set(px, py, pz);
    this.camBack = dist;
  }

  updateAim() {
    const cam = this.camera;
    const o = this.aim.origin.copy(cam.position);
    const d = this.aim.dir.set(0, 0, -1).applyQuaternion(cam.quaternion);
    /* (frame time, critic review 11: this ray cost 0.42 ms a frame in a Lucille fight, marching 150 m through the props. With a melee weapon or bare
       fists in hand nothing reads it but abilities, so it reaches 60 m and is cast every other frame: about 0.14 ms a frame) */
    const pl = this.player, w = pl && pl.weapon, melee = !!(pl && (pl.fists || (w && w.kind === 'melee')));
    if (melee && (this._aimOdd = !this._aimOdd) && this.aim.point.lengthSq() > 0) return;
    if (melee) { const st = o.clone().addScaledVector(d, (this.camBack || 3.7) + 0.5); this.aim.point.copy(this.terrainRay(st, d, 25)); this.aim.target = null; return; } /* (critic review 15, kill hitches: with a melee weapon only the ground is looked for. The props and solids along the ray were measured on demand, and one look at ground not yet measured cost 27-56 ms in a fight) */
    const R = melee ? 25 : 150; /* (critic review 15: at 60 m the ray reached ground whose prop lookup had not been built yet and built it there and then, 27 ms) */
    // Start the ray at the player so things behind them aren't targeted.
    const start = o.clone().addScaledVector(d, (this.camBack || 3.7) + 0.5);
    const hits = this.rayHit(start, d, R, 1);
    if (hits.length) this.aim.point.copy(hits[0].point);
    else this.aim.point.copy(this.groundRay(start, d, R));
    this.aim.target = hits.length ? hits[0].t : null;
  }

  // ---------------- interactions ----------------
  /* Summons have health (Nutty 2026-11-19): the Dragon, the Golem and Polaris each carry a health bar and can be brought down before their
     time is up. In a duel the other fighter's summon is a target for everything you have; in a run and in Horde enemy shots that reach
     your summon hurt it (and enemies at the Golem's and Polaris' feet wear them down, as before). Every screen keeps its own copy, so
     damage is passed round with fx 'sd'. */
  summonTick(o, st, x, y, z, r, h, top, live, f = 'hp') {
    if (!o.key || globalThis.__noSm) return;
    const M = this.summons || (this.summons = new Map());
    let s = M.get(o.key);
    if (!s || s.st !== st) { if (s) s.bar.dispose(); s = { key: o.key, mine: !!o.mine, st, f, bar: Vault.summonBar(this, o.mine || !this.duel ? 0x58e07a : 0xff5a4a) }; M.set(o.key, s); }
    if (st.maxHp == null) st.maxHp = st[f];
    s.x = x; s.y = y; s.z = z; s.r = r; s.h = h; s.live = !!live && st[f] > 0; s.at = this.now;
    s.bar.set(x, y + top, z, s.live ? st[f] / st.maxHp : 0);
  }
  summonSweep() { const M = this.summons; if (!M || !M.size) return; for (const [k, s] of M) if (this.now - s.at > 0.4 || this.mode !== 'game') { s.bar.dispose(); M.delete(k); } }
  summonHurt(s, d, num) {
    d = Math.max(0, +d || 0); s.st[s.f] -= d;
    this.emitFx(['sd', s.key, Math.round(d)]);
    if (num) { this.ui.damageNumber(this.project([s.x, s.y + s.h * 0.7, s.z]), Math.round(d), 'body'); this.ui.hitMarker && this.ui.hitMarker(false); }
  }

  /* A tombstone stands wherever a player has fallen for good (out of revives), their own screen included, until they are back. */
  syncTombs() {
    const T = this.tombs || (this.tombs = new Map()), want = new Map(), p = this.player;
    if (this.mode === 'game' && this.world && p && this.party && !this.duel && !this.duelMode) {
      if (p.out) want.set('me', [p.pos.x, p.pos.z]);
      for (const q of this.party.peers()) if (!q.me && q.p && q.p.ig && q.p.out && Array.isArray(q.p.p)) want.set(String(q.id), [q.p.p[0] / 10, q.p.p[2] / 10]);
    }
    for (const [id, m] of T) if (!want.has(id)) { this.scene.remove(m); T.delete(id); }
    for (const [id, at] of want) {
      let m = T.get(id);
      if (!m) {
        if (!this._tombParts) {
          const mat = stoneMat([0.6, 0.6, 0.58]);
          this._tombParts = { mat, base: new THREE.BoxGeometry(1.0, 0.2, 0.5).translate(0, 0.1, 0), slab: new THREE.BoxGeometry(0.76, 0.85, 0.2).translate(0, 0.62, 0), top: new THREE.CylinderGeometry(0.38, 0.38, 0.2, 20, 1, false, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(-Math.PI / 2).translate(0, 1.045, 0) };
        }
        const P = this._tombParts; m = new THREE.Group();
        for (const g of [P.base, P.slab, P.top]) { const o = new THREE.Mesh(g, P.mat); o.castShadow = true; o.receiveShadow = true; m.add(o); }
        m.rotation.y = (at[0] * 7.3 + at[1] * 3.1) % 6.28; m.rotation.z = 0.04;
        this.scene.add(m); T.set(id, m);
        this.fx.dustBurst([at[0], this.world.heightAt(at[0], at[1]), at[1]], 0.7, [0.5, 0.5, 0.48]);
      }
      m.position.set(at[0], this.world.heightAt(at[0], at[1]) - 0.03, at[1]);
    }
  }

  interactions() {
    const p = this.player;
    if (!p.alive) { this.ui.prompt(null); return; }
    let prompt = null;
    if (p.climb) {
      this.ui.prompt(this.ui.ctlB('jump') + ' Leap off'); /* Nutty 2026-11-18: far fewer instructions on the tree */
      return;
    }
    /* Revive a fallen teammate (Nutty 2026-11-19): a tombstone stands where they fell. Go to it and HOLD Use (Square / X button / E) for
       10 seconds; it costs you half of the health you have. It can be done at any time while the match goes on. Runs and Horde only. */
    if (!this.duel && !this.duelMode && this.party && this.party.kind !== 'solo') {
      let who = null, wd = 3.2;
      for (const q of this.party.peers()) {
        if (q.me || !q.p || !q.p.ig || !q.p.out || !Array.isArray(q.p.p)) continue;
        const fx = q.p.p[0] / 10, fy = q.p.p[1] / 10, fz = q.p.p[2] / 10, d = Math.hypot(fx - p.pos.x, fz - p.pos.z);
        if (d < wd && Math.abs(fy - p.pos.y) < 4) { wd = d; who = q; }
      }
      if (who) {
        const NEED = 10, hold = this.input.keys.has('KeyE');
        this.rvT = hold && this.rvId === who.id ? (this.rvT || 0) + Math.min(0.1, Math.max(0, this.now - (this._rvNow || this.now))) : 0; this.rvId = who.id; this._rvNow = this.now;
        const nm = String(who.p.n || 'teammate').slice(0, 16).replace(/[&<>]/g, '');
        this.ui.prompt(hold ? 'Reviving ' + nm + ' · ' + Math.max(0, Math.ceil(NEED - this.rvT)) + ' s' : 'Hold ' + this.ui.ctlB('use') + ' 10 s to revive ' + nm + ' · costs half your health');
        if (hold && this.now - (this._rvFx || 0) > 0.25) { this._rvFx = this.now; const fp = who.p.p; this.fx.glow.emit({ p: [fp[0] / 10, fp[1] / 10 + 1, fp[2] / 10], life: 0.7, s0: 0.8, s1: 2.4 * (0.4 + this.rvT / NEED), c0: [0.4, 1, 0.55, 0.8], c1: [0.2, 0.9, 0.4, 0] }); }
        if (this.rvT >= NEED) {
          this.rvT = 0; p.hp = Math.max(1, p.hp * 0.5); this.ui.hurt && this.ui.hurt(0.2);
          this.emitFx(['rv', who.id]); this.audio.play('heal', 0.6); this.ui.toast('You revived ' + nm + ' for half your health', 'good');
        }
        return;
      }
      this.rvT = 0;
    }
    // Reroll dice: walk over one to bank a reroll for the level-up screen.
    const DCS = this.world.dice; if (DCS) for (let i = 0; i < DCS.length; i++) { const dc = DCS[i]; /* (fps, round 56: index loops and squared distances here, no iterators or closures: this runs every frame) */
      if (dc.taken) continue; { const ax = dc.x - p.pos.x, az = dc.z - p.pos.z; if (ax * ax + az * az > 1.8 * 1.8 || Math.abs(dc.y - p.pos.y) > 3) continue; }
      dc.taken = true; this.world.group.remove(dc.mesh);
      p.rerolls = (p.rerolls || 0) + 1;
      this.audio.play('crate', 0.6);
      this.fx.flash([dc.x, dc.y + 1, dc.z], 0xffd34a, 10, 0.6, 12);
      this.ui.toast('🎲 Reroll banked (' + p.rerolls + ')', 'good');
    }
    // Skateboards: E hops on a board lying nearby, or hops off the one you are riding.
    if (p.board) {
      this.ui.prompt(this.ui.ctlB('use') + ' Hop off the skateboard');
      if (this.input.pressed.has('KeyE')) p.dismountBoard();
      return;
    }
    let board = null, bdist = 2.4;
    const BDS = this.world.boards; if (BDS) for (let i = 0; i < BDS.length; i++) { const b = BDS[i];
      const ax = b.x - p.pos.x, az = b.z - p.pos.z; if (ax * ax + az * az >= bdist * bdist) continue; const d = Math.sqrt(ax * ax + az * az);
      if (d < bdist && Math.abs(b.y - p.pos.y) < 2) { bdist = d; board = b; }
    }
    if (board) {
      this.ui.prompt(this.ui.ctlB('use') + ' Ride skateboard');
      if (this.input.pressed.has('KeyE')) p.mountBoard();
      return;
    }
    const tree = p.nearTree();
    // A power-up floating over an opened chest, yours or a teammate's: Use (E / Square) takes it.
    const wait = this.chests.nearest(p);
    if (wait) {
      const info = puInfo(wait.pu, p.cls);
      this.ui.prompt(this.ui.ctlB('use') + ' Take ' + info.name);
      if (this.input.pressed.has('KeyE')) {
        this.chests.take(wait);
        p.takePowerup(wait.pu);
        this.emitFx(['ct', wait.c.id]);
        this.audio.play('buy');
        this.ui.toast(info.name + ' · ' + info.desc, 'good');
      }
      return;
    }
    let crateNear = false; { const CR = this.world.crates, px = p.pos.x, pz = p.pos.z; for (let i = 0; i < CR.length; i++) { const c = CR[i]; if (c.opened) continue; const ax = c.x - px, az = c.z - pz; if (ax * ax + az * az < 9) { crateNear = true; break; } } }
    if (tree && !p.board && !crateNear) {
      const high = p.pos.y > tree.gy + 1.2;
      this.ui.prompt(this.ui.ctlB('use') + ' ' + (high ? 'Climb down' : 'Climb tree'));
      if (this.input.pressed.has('KeyE')) p.startClimb(tree);
      return;
    }
    { const st = this.stallNear(p);
      if (st && !crateNear) {
        this.ui.prompt(this.ui.ctlB('use') + ' Shop · ' + st.shop.name);
        if (this.input.pressed.has('KeyE')) { this.hshop = st.shop.id; this.toggleShop(true); }
        return;
      } }
    let near = null, nd = 2.8;
    for (const c of this.world.crates) {
      if (c.opened) continue;
      const d = Math.hypot(c.x - p.pos.x, c.z - p.pos.z);
      if (d < nd) { nd = d; near = c; }
    }
    if (near) {
      const R = CHEST_RARITY[near.rar | 0];
      prompt = this.ui.ctlB('use') + ' Open <b style="color:' + R.css + '">' + R.name + '</b> chest · ' + this.cratePrice(near) + ' PC';
      if (this.input.pressed.has('KeyE')) this.openCrate(near);
    }
    const a = this.world.arena;
    const atAltar = !near && !this.horde && this.phase === 'play' && Math.hypot(a.x - p.pos.x, a.z - p.pos.z) < 7;
    // The altar only ever summons the boss, and only once the round clock has run out. Hold E to call it.
    if (false) { // (Nutty 2026-11-28: the boss can be summoned at any time, no waiting for the clock)
      const t = Math.ceil(this.tl), mm = Math.floor(t / 60), ss = t % 60;
      prompt = 'The altar is sealed · opens in ' + mm + ':' + (ss < 10 ? '0' : '') + ss;
      this.summonHold = 0;
    } else if (atAltar) {
      const now = performance.now(), dtH = Math.min(0.1, (now - (this.summonLast || now)) / 1000);
      this.summonLast = now;
      if (this.input.keys.has('KeyE')) this.summonHold = (this.summonHold || 0) + dtH; else this.summonHold = 0;
      const pct = Math.min(100, Math.round((this.summonHold / 2.5) * 10) * 10);
      prompt = this.summonHold > 0 ? 'Summoning the boss… ' + pct + '%' : '<b>Hold ' + this.ui.ctl('use') + '</b> Summon the boss' + (!this.endless && this.tl > 1 ? ' early' : '');
      if (this.summonHold >= 2.5) { this.summonHold = 0; this._earlyTl = this.endless ? 0 : this.tl; this.ach('summons'); this.request('early'); this.ui.toast('The altar answers…'); }
    } else { this.summonHold = 0; this.summonLast = 0; }
    this.ui.prompt(prompt);
  }

  openCrate(c) {
    const p = this.player;
    const cost = this.cratePrice(c);
    if (p.pc < cost) { this.ui.toast('Need ' + cost + ' PC to open this ' + CHEST_RARITY[c.rar | 0].name + ' chest', 'bad'); this.audio.play('deny'); return; }
    p.pc -= cost;
    p.cratesOpened = (p.cratesOpened || 0) + 1;
    if (this.dailyOn()) Dailies.add('crates');
    const r = mulberry32((this.world.seed ^ (c.id * 7919) ^ (this.hitSeq + this.reqSeq * 31)) >>> 0);
    // About four chests in ten hold an elemental power-up for a cooldown you carry; of the rest, half hold a special and half a stat or mastery (rollCrate).
    const pu = this.rollCrate(r, c.rar | 0);
    // The power-up isn't handed over yet: it rises out of the chest and waits for you to grab it.
    this.request('crate', c.id);
    this.openCrateVisual(c, pu);
    if (pu && pu.id) this.emitFx(['cp', c.id, pu.id]); /* everyone sees what came out, and anyone can take it */
  }

  // Swap the closed chest for the animated one and play the opening (chest.js). pu: what's inside, for the opener.
  openCrateVisual(c, pu) {
    if (c.opened) { if (pu) this.chests.offer(c, pu); return; }
    c.opened = true;
    c.mesh.visible = false;
    this.chests.open(c, pu);
    this.fx.dustBurst([c.x, c.y, c.z], 0.4, [0.45, 0.32, 0.2]);
  }

  // ---------------- shop ----------------
  toggleShop(force) {
    if (this.duel) return;
    let open = force ?? !this.shopOpen;
    if (this.horde && open && !this.hshop) { const st = this.player && this.stallNear(this.player); if (st) this.hshop = st.shop.id; else { this.ui.toast('Shops are the four stalls on the map: look for the carts', ''); open = false; } }
    if (!open) this.hshop = null;
    this.shopOpen = open;
    this.ui.shop(open);
    if (open) { this.unlockPointer(); }
    else this.lockPointer();
  }

  // Everything you can buy gets 10% dearer with each round.
  // Crates also get 3% dearer with every one you open this run, so a build grows over the whole run instead of all at once.
  // Normal chests start at 50 PC, Hard at 100 PC (Nutty 2026-11-13); both go up 50% a round and 20% for every chest opened that round (shop items keep the 30% a round).
  cratePrice(c) { const rk = c ? CHEST_RARITY[c.rar | 0].price : 1; if (this.horde) return Math.round(HORDE.crate * rk); return Math.round(rk * (!this.horde && seedFlags(this.runSeed).hard ? CONFIG.cratePriceHard : CONFIG.cratePrice) * Math.pow(1.5, this.round || 0) * (1 + 0.2 * (this.player ? this.player.cratesOpened || 0 : 0))); }
  price(base) { return Math.round(base * Math.pow(1.3, this.round || 0)); } // prices keep pace with what a round pays

  buy(item) {
    const p = this.player;
    const cost = this.price(NPCS[item] ? NPCS[item].cost : 0); // beds are gone (Nutty 2026-11-13)
    if (!cost) return;
    if (!p.alive) return;
    if (p.pc < cost) { this.audio.play('deny'); this.ui.toast('Not enough PC', 'bad'); return; }
    {
      const mine = [...this.views.npcs.values()].filter((v) => this.lastW && (this.lastW.n || []).some((r) => r[0] === v.id && r[2] === this.party.myId));
      if (mine.length >= 3) { this.ui.toast('You can lead up to 3 NPCs', 'bad'); this.audio.play('deny'); return; }
    }
    p.pc -= cost;
    { this.request('npc', item); this.ui.toast(NPCS[item].name + ' hired', 'good'); }
    this.audio.play('buy');
    this.ui.shop(true);
  }

  // ---------------- beds ----------------
  placeBedMesh(pos, yaw) {
    this.removeBedMesh();
    const g = new THREE.Group();
    const wood = new THREE.MeshStandardMaterial({ color: 0x4a3020, roughness: 0.8 });
    const cloth = new THREE.MeshStandardMaterial({ color: this.player.cls.color, roughness: 0.95 });
    const white = new THREE.MeshStandardMaterial({ color: 0xe8e2d0, roughness: 0.9 });
    const add = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; g.add(o); };
    add(new THREE.BoxGeometry(1.1, 0.25, 2.1), wood, 0, 0.2, 0);
    add(new THREE.BoxGeometry(1.0, 0.18, 2.0), white, 0, 0.4, 0);
    add(new THREE.BoxGeometry(1.02, 0.1, 1.4), cloth, 0, 0.5, 0.28);
    add(new THREE.BoxGeometry(0.7, 0.14, 0.35), white, 0, 0.55, -0.75);
    add(new THREE.BoxGeometry(1.1, 0.7, 0.08), wood, 0, 0.45, -1.05);
    g.position.set(pos.x, this.world.heightAt(pos.x, pos.z), pos.z);
    g.rotation.y = yaw;
    this.scene.add(g);
    this.bedMesh = g;
    this.fx.dustBurst([pos.x, g.position.y, pos.z], 0.4);
  }
  removeBedMesh() { if (this.bedMesh) { this.scene.remove(this.bedMesh); this.bedMesh = null; } }

  // Horde break: the Dash button readies you up for the next wave (Nutty 2026-12-01). The first press in a break is the ready-up
  // (it does not dash); after that Dash is Dash again. The host starts the wave once everyone in the run is ready (sim.hordeTick).
  hordeReadyKey() {
    const hw = this.hw, tag = hw[0] + 1, p = this.player;
    if (!(hw[3] > 0) || this.phase !== 'play' || this.myReady === tag || !p || p.out || this.isBot) return;
    if (this.shopOpen || this.blessOpen || this.elemOpen) return;
    if (hw[0] > 0 && hw[0] % HORDE.bossEvery === 0 && hw[3] > (HORDE.rest - 3.5) * 10) return; // a boss has just fallen: its blessing comes up first
    if (!this.input.pressed.has('KeyX')) return;
    this.input.pressed.delete('KeyX');
    this.myReady = tag; this.audio.play('ui');
  }

  // ---------------- vote / blessings ----------------
  voteKeys() {
    const I = this.input;
    const final = this.round >= CONFIG.rounds - 1;
    if (I.pressed.has('Digit1')) { I.pressed.delete('Digit1'); this.castVote('f'); }
    if (I.pressed.has('Digit2') && !final) { I.pressed.delete('Digit2'); this.castVote('x'); }
  }
  castVote(v) {
    this.myVote = v + this.round;
    this.audio.play('ui');
    this.ui.phase('vote');
  }

  offerBlessings() {
    if (this.mode !== 'game' || this.ranOver) return; /* never on the title screen or after the run has ended (Nutty 2026-11-18) */
    const p = this.player;
    const owned = new Set(p.blessings.map((b) => b.id));
    const r = mulberry32((this.world.seed + this.round * 13 + (this.party.myId || '').length * 97) >>> 0);
    const pool = BLESSINGS.filter((b) => !owned.has(b.id));
    const opts = [];
    while (opts.length < 9 && pool.length) opts.push(pool.splice(Math.floor(r() * pool.length), 1)[0]);
    this.blessOpts = opts;
    this.blessOpen = true;
    this.audio.play('bless');
    this.ui.bless(opts);
    this.unlockPointer();
  }
  blessKeys() {
    const I = this.input;
    ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9'].forEach((k, i) => { if (I.pressed.has(k) && this.blessOpts[i]) { I.pressed.delete(k); this.pickBlessing(i); } });
  }
  pickBlessing(i) {
    if (!this.blessOpen) return;
    const b = this.blessOpts[i];
    this.player.blessings.push(b);
    this.player.recomputeStats();
    this.ach('blessings'); this.achBuild();
    this.player.hp = this.player.stats.maxHp;
    this.blessOpen = false;
    this.ui.bless(null);
    this.ui.toast(b.name + ' is yours for the rest of the run', 'good');
    this.lockPointer();
  }

  // The Visitor's big beam: its blaster glows while it charges, then one red beam burns along the ground after its target, and smokes once it overheats.
  visitorBeamFx(v) {
    const m = v.muzzle(this._vm || (this._vm = new THREE.Vector3())), M = [m.x, m.y, m.z];
    if (v.flag === 1) { if (Math.random() < 0.6) this.fx.smoke.emit({ p: [...M], v: [(Math.random() - 0.5) * 1.5, 3, (Math.random() - 0.5) * 1.5], life: 1.2, s0: 0.8, s1: 2.6, c0: [0.75, 0.75, 0.75, 0.55], c1: [0.5, 0.5, 0.5, 0] }); return; }
    if (!v.lasering) { this._vc = 0; return; }
    if (v.laser == null) {
      // Charging: the glow at the muzzle swells and sparks are pulled in.
      this._vc = Math.min(1, (this._vc || 0) + 0.02);
      this.fx.glow.emit({ p: [...M], life: 0.12, s0: 1 + this._vc * 4, s1: 0.6, c0: [0.3, 0.65, 1, 0.9], c1: [0.15, 0.4, 1, 0] });
      const a = Math.random() * 6.28, r = 3 + Math.random() * 2;
      this.fx.spark.emit({ p: [M[0] + Math.cos(a) * r, M[1] + (Math.random() - 0.5) * 3, M[2] + Math.sin(a) * r], v: [-Math.cos(a) * r * 3, 0, -Math.sin(a) * r * 3], life: 0.3, s0: 0.25, s1: 0.05, c0: [0.6, 0.85, 1, 1], c1: [0.2, 0.5, 1, 0], g: 0 });
      return;
    }
    // One thick, steady, dead-straight beam from the blaster to the spot it is burning.
    const yaw = v.laser, D = v.beamD || 20, ex = v.x + Math.sin(yaw) * D, ez = v.z + Math.cos(yaw) * D, end = [ex, this.world.heightAt(ex, ez) + 0.2, ez];
    this.fx.beam('vb0', M, end, { color: [0.12, 0.42, 1], core: [0.5, 0.78, 1], width: 1.5, life: 0.12, ripple: false });
    this.fx.beam('vb1', M, end, { color: [0.1, 0.35, 1], core: [0.25, 0.55, 1], width: 3.4, life: 0.12, ripple: false, alpha: 0.16 });
    this.fx.glow.emit({ p: [...M], life: 0.1, s0: 3.6, s1: 2, c0: [0.6, 0.85, 1, 0.9], c1: [0.2, 0.5, 1, 0] });
    this.fx.glow.emit({ p: [...end], life: 0.14, s0: 2.5, s1: 4, c0: [0.5, 0.8, 1, 0.6], c1: [0.2, 0.45, 1, 0] });
    for (let i = 0; i < 3; i++) this.fx.spark.emit({ p: [...end], v: [(Math.random() - 0.5) * 12, 3 + Math.random() * 7, (Math.random() - 0.5) * 12], life: 0.35, s0: 0.3, s1: 0.05, c0: [0.7, 0.9, 1, 1], c1: [0.3, 0.5, 1, 0], g: 10 });
    if (Math.random() < 0.35) this.fx.dustBurst(end, 0.8);
  }

  // Thermes' eye lasers: twin ice-blue beams from his eyes to the ground, then along it to the end of the sweep, with sparks where they burn.
  bossLaserFx() {
    const v = this.views.boss;
    if (v && v.def.visitor) return this.visitorBeamFx(v);
    if (!v || v.laser == null || !v.eyes) return;
    const yaw = v.laser, T = THERMES, sx = Math.sin(yaw), cz = Math.cos(yaw);
    const gx = v.x + sx * 9, gz = v.z + cz * 9, gy = this.world.heightAt(gx, gz) + 0.5;
    const ex = v.x + sx * T.laserRange, ez = v.z + cz * T.laserRange, ey = this.world.heightAt(ex, ez) + 0.6;
    const mid = [gx, gy, gz], end = [ex, ey, ez];
    for (let i = 0; i < 2; i++) {
      const a = v.eyes[i];
      this.fx.beam('bl' + i, a, mid, { color: [0.3, 0.65, 1], core: [0.92, 0.98, 1], width: 0.55, life: 0.1, ripple: false });
      this.fx.beam('bh' + i, a, mid, { color: [0.25, 0.5, 1], core: [0.5, 0.8, 1], width: 1.3, life: 0.1, ripple: false, alpha: 0.25 });
    }
    this.fx.beam('bg', mid, end, { color: [0.3, 0.65, 1], core: [0.92, 0.98, 1], width: 0.9, life: 0.1, ripple: false });
    this.fx.beam('bgh', mid, end, { color: [0.25, 0.5, 1], core: [0.5, 0.8, 1], width: 2.2, life: 0.1, ripple: false, alpha: 0.22 });
    const k = 9 + Math.random() * (T.laserRange - 9), px = v.x + sx * k, pz = v.z + cz * k, py = this.world.heightAt(px, pz);
    this.fx.glow.emit({ p: [px, py + 0.4, pz], life: 0.15, s0: 1.2, s1: 2.4, c0: [0.5, 0.8, 1, 0.9], c1: [0.3, 0.5, 1, 0] });
    for (let i = 0; i < 2; i++) this.fx.spark.emit({ p: [px, py + 0.3, pz], v: [(Math.random() - 0.5) * 8, 2 + Math.random() * 5, (Math.random() - 0.5) * 8], life: 0.3, s0: 0.25, s1: 0.05, c0: [0.7, 0.9, 1, 1], c1: [0.3, 0.5, 1, 0], g: 10 });
    if (Math.random() < 0.2) this.fx.glow.emit({ p: [gx, gy, gz], life: 0.12, s0: 1.5, s1: 3, c0: [0.5, 0.8, 1, 0.8], c1: [0.3, 0.5, 1, 0] });
  }

  // The thing a hit on you came from, as a damage target (a mob id, or 'B' for the boss), for the shield parry.
  /* Where whoever dealt a hit is standing ([x, z]), for the shield, Boulder Orbit and the hit direction arcs. */
  attackerPos(src) {
    if (typeof src === 'number') { const v = this.views.mobs.get(src); return v ? [v.x, v.z] : null; }
    if (src === 'B') { const b = this.views.boss; return b ? [b.x, b.z] : null; }
    if (src === 'pvp' || src === 'gv') { for (const v of this.views.players.values()) if (v.alive && v.pos) return [v.pos.x, v.pos.z]; }
    return null;
  }
  attackerTarget(src) {
    if (src === 'B') return this.targets().find((t) => t.kind === 'boss') || null;
    if (typeof src !== 'number') return null;
    return this.targets().find((t) => t.kind === 'mob' && t.id === src) || null;
  }

  // Lifetime kill counters for the gear unlocks: where it happened, whether you were airborne, and what did the killing.
  // Daily Challenges count your own runs: not the CPU's, not the Duel Arena, and couch seat 2 shares seat 1's account.
  // Achievements (v146) count exactly when Daily Challenges do. achBuild: the build achievements, checked whenever the stats change.
  ach(stat, n) { if (this.dailyOn()) Ach.add(stat, n); }
  achBuild() {
    const p = this.player; if (!p || !this.dailyOn()) return;
    const s = p.stats, n = {}; let top = 0;
    for (const q of p.powerups) top = Math.max(top, (n[q.id] = (n[q.id] || 0) + 1));
    Ach.best('dmgX', s.dmg); Ach.best('maxHp', s.maxHp); Ach.best('speedX', s.speed); Ach.best('orbit', s.orbit);
    Ach.best('cdrPct', Math.round((1 - s.cdr) * 100)); Ach.best('armorPct', Math.round(s.armor * 100)); Ach.best('stack', top);
  }
  dailyOn() { return !this.isBot && !this.duel && this.seat !== 2 && !(this.runStats && (this.runStats.cpuUsed || this.runStats.mutated)); }
  // Unlockables, records and PP: never from a run the CPU touched or one with mutators on.
  counts() { return !(this.runStats && (this.runStats.cpuUsed || this.runStats.mutated)); }

  countKill(mobId, v) {
    const p = this.player, hard = seedFlags(this.runSeed).hard;
    { const kl = p.stats.g.killload, hw = p.weapon; if (kl && hw.kind === 'gun' && hw.mag > 1 && (this.hitInfo.get(mobId) || {}).wk === 'gun') p.ammo[p.cur] = Math.min(p.magOf(hw), p.ammo[p.cur] + Math.max(1, Math.round(p.magOf(hw) * kl))); } // Kill Feed
    if (!this.counts()) { this.hitSrc.delete(mobId); this.hitInfo.delete(mobId); return; } // the CPU's kills are not yours; mutator kills are just for fun
    if (this.dailyOn()) {
      const h = this.hitInfo.get(mobId) || { wk: 'gun' };
      const wk = this.hitSrc.get(mobId) && this.hitSrc.get(mobId) !== 'player' ? 'gear' : h.wk;
      Dailies.add('kills');
      if (h.head) Dailies.add('headKills');
      Dailies.add(wk + 'Kills');
      if (!p.onGround) Dailies.add('airKills');
      if (p.board) Dailies.add('boardKills');
      if (v && v.elite) Dailies.add('eliteKills');
      if (v && v.mini) Dailies.add('champKills');
      Dailies.best('runKills', p.totalKills);
      const kt = (this._killTs ||= []); kt.push(this.now); while (kt[0] < this.now - 1) kt.shift();
      Ach.best('multi', kt.length);
      if (this._ksAt !== (this._hurtAt || 0)) { this._ksAt = this._hurtAt || 0; this._ks = 0; }
      Ach.best('noHitKills', ++this._ks);
    }
    this.hitInfo.delete(mobId);
    Unlocks.add('kills');
    if (stageIdx(this.runSeed, this.round) === 7) Unlocks.add('killsSpace');
    if (!p.onGround) { Unlocks.add('killsAir'); if (hard) Unlocks.add('killsAirHard'); }
    if (this.hitSrc.get(mobId) === 'turret') Unlocks.add('killsTurret');
    this.hitSrc.delete(mobId);
  }

  // After Thermes: the host decides whether the run continues to the optional space round.
  answerSpace(yes) {
    if (!(this.isHost && this.sim)) return;
    this.sim.spaceAnswer(yes);
    if (yes) this.lockPointer();
  }

  // ---------------- game speed ----------------
  // D-pad down: normal, 2x, 3x, then back to normal. Only where this machine runs the whole game (solo and couch).
  cycleSpeed() {
    const k = this.party && this.party.kind;
    if (this.mode !== 'game') return;
    if (k !== 'solo' && k !== 'local') return; // online: no speed-up, and no message about it (Nutty 2026-11-11)
    if (!speedUnlocked()) { this.ui.toast('Game speed is locked: win 4 runs to earn it (see Unlockables)', 'bad', 'speed'); this.audio.play('deny'); return; }
    SPEED.n = SPEED.n >= 3 ? 1 : SPEED.n + 1;
    this.audio.play('ui');
    this.ui.toast(SPEED.n === 1 ? 'Normal speed' : 'Game speed ' + SPEED.n + 'x', '', 'speed');
  }

  // ---------------- elemental level-up ----------------
  elemStops() { const k = this.party && this.party.kind; return !!this.duel || k === 'solo' || k === 'local'; }
  openElem(kind = 'elem') {
    this.elemOpen = true;
    this.elemKind = kind;
    this.elemSel = 0;
    // Duel: five different power-ups drawn at random, fresh for every pick.
    this.elemOpts = kind === 'duel' ? [...DUEL_PICKS].sort(() => Math.random() - 0.5).slice(0, DUEL.offer) : levelOffer(this.player && this.player.cls, this.hordeOwn(), this.player && { elv: this.player.stats.elv, guns: this.player.hasGun(), kit: this.player.weapons });
    this.audio.play('bless');
    if (!this.headless) this.ui.elem(this.elemOpts, this.player, !this.elemStops(), kind);
    if (this.elemStops() && !this.headless) this.unlockPointer();
    this.elemAt = this.now;
  }
  elemKeys() {
    const I = this.input;
    // WASD moves the highlight too (Nutty 2026-11-13), whenever the pick has the game stopped; in a live co-op pick those keys still walk you
    if (this.elemStops()) for (const [k, dx, dy] of [['KeyA', -1, 0], ['KeyD', 1, 0], ['KeyW', 0, -1], ['KeyS', 0, 1]]) if (I.pressed.has(k)) { I.pressed.delete(k); this.elemMove(dx, dy); }
    if (I.pressed.has('ArrowLeft')) { I.pressed.delete('ArrowLeft'); this.elemMove(-1); }
    if (I.pressed.has('ArrowRight')) { I.pressed.delete('ArrowRight'); this.elemMove(1); }
    if (I.pressed.has('ArrowUp')) { I.pressed.delete('ArrowUp'); this.elemMove(0, -1); }
    if (I.pressed.has('ArrowDown')) { I.pressed.delete('ArrowDown'); this.elemMove(0, 1); }
    if (I.pressed.has('Enter')) { I.pressed.delete('Enter'); this.elemConfirm(); return; }
    if (I.pressed.has('Space')) { I.pressed.delete('Space'); I.keys.delete('Space'); this.elemConfirm(); return; } // Space bar picks the highlighted power-up
    if (I.pressed.has('KeyR')) { I.pressed.delete('KeyR'); this.rerollElem(); }
    for (let i = 0; i < this.elemOpts.length; i++) { const key = i === 9 ? 'Digit0' : 'Digit' + (i + 1); if (I.pressed.has(key)) { I.pressed.delete(key); this.pickElem(i); if (!this.elemOpen) return; } }
  }
  // A banked dice reroll swaps the ten level-up picks on screen for ten others.
  rerollElem() {
    const p = this.player;
    if (!this.elemOpen || this.elemKind !== 'elem' || !p) return;
    if (!(p.rerolls > 0)) { this.ui.toast('No rerolls. Find the dice lying around the map', 'bad'); this.audio.play('deny'); return; }
    p.rerolls--; this.ach('rerolls');
    this.elemOpts = rerollOffer(this.elemOpts, p.cls, this.hordeOwn(), p.weapons);
    this.elemSel = this.elemSel >= this.elemOpts.length ? this.elemOpts.length : 0; // rolled from the Roll button: stay on it
    this.audio.play('bless');
    this.ui.elem(this.elemOpts, p, !this.elemStops(), 'elem');
    this.ui.elemSel(this.elemSel);
  }
  // Move the highlight freely over the cards (two rows of five) and down to the Roll button under them. Index n = the Roll button.
  elemMove(dx, dy = 0) {
    const n = this.elemOpts.length, cols = n > 5 ? 5 : n, roll = this.elemKind === 'elem';
    let i = this.elemSel;
    if (i >= n) { if (dy < 0) i = Math.min(n - 1, n - cols + (this.elemCol ?? 2)); }
    else if (dx) { const r = Math.floor(i / cols), c = (i % cols + dx + cols) % cols; i = Math.min(n - 1, r * cols + c); }
    else if (dy) { const j = i + dy * cols; if (j >= 0 && j < n) i = j; else if (j >= n && roll) { this.elemCol = i % cols; i = n; } }
    if (i === this.elemSel) return;
    this.elemSel = i; this.ui.elemSel(i); this.audio.play('ui');
  }
  elemConfirm() { if (this.elemSel >= this.elemOpts.length) this.rerollElem(); else this.pickElem(this.elemSel); }
  pickElem(i) {
    const pu = this.elemOpts && this.elemOpts[i], p = this.player;
    if (!this.elemOpen || !pu || !p) return;
    const stops = this.elemStops();
    this.elemOpen = false;
    this.ui.elem(null);
    if (!this.headless) this.audio.play('crate', 0.7);
    if (this.elemKind === 'duel') {
      p.takePowerup(pu);
      this.dpDone = this.dp; // tells the host this fighter has chosen
      this.fx.shockwave([p.pos.x, p.pos.y + 0.1, p.pos.z], 7, 0xffd96a, 0.6);
      this.ui.toast(pu.icon + ' ' + puInfo(pu, p.cls).name, 'good');
      this.publish();
      if (stops && this.phase !== 'dpick') this.lockPointer();
      return;
    }
    p.elemPending = Math.max(0, p.elemPending - 1);
    const base = POWERUP_BY_ID[pu.id] || pu;
    for (let k = 0; k < (pu.rar || 1); k++) p.takePowerup(base); // Rare counts twice, Epic three times (v145)
    this.ach('picks'); if (pu.rar === 3) this.ach('epics'); this.achBuild();
    this.fx.shockwave([p.pos.x, p.pos.y + 0.1, p.pos.z], 7, pu.color ? parseInt(pu.color.slice(1), 16) : 0xffd96a, 0.6);
    const info = puInfo(pu, p.cls), n = pu.el ? p.stats.elem[pu.el] : p.powerups.filter((q) => q.id === pu.id).length;
    this.ui.toast((pu.rar ? pu.rarName.toUpperCase() + ' ' : '') + pu.icon + ' ' + info.desc + (pu.rar ? ' ×' + pu.rar : '') + (n > 1 ? ' (×' + n + ')' : ''), 'good'); // says what it does, not just its name (Nutty 2026-11-13)
    if (stops && p.elemPending <= 0) this.lockPointer();
  }

  // ---------------- ambient ----------------
  ambient(dt) {
    const b = this.world.biome.id;
    const c = this.camera.position;
    const fx = this.fx;
    const rp = (r) => [c.x + (Math.random() - 0.5) * r, c.y + (Math.random() - 0.3) * 10, c.z + (Math.random() - 0.5) * r];
    const n = this.q === 0 ? 0.4 : 1;
    if (b === 'graveyard' && Math.random() < 0.5 * n) {
      const p = rp(50); p[1] = this.world.heightAt(p[0], p[2]) + 0.6;
      fx.smoke.emit({ p, v: [0.4, 0.05, 0.2], life: 6, s0: 5, s1: 9, c0: [0.55, 0.58, 0.65, 0.12], c1: [0.55, 0.58, 0.65, 0], rotV: 0.1 });
    }
    if (b === 'forest' && Math.random() < 0.4 * n) fx.glow.emit({ p: rp(40), v: [(Math.random() - 0.5), (Math.random() - 0.5) * 0.4, (Math.random() - 0.5)], life: 4, s0: 0.35, s1: 0.35, c0: [0.8, 1, 0.4, 0.9], c1: [0.8, 1, 0.4, 0], turb: 1.5 });
    if (b === 'desert' && Math.random() < 0.6 * n) fx.debris.emit({ p: rp(40), v: [4, 0, 1.5], life: 3, s0: 0.06, s1: 0.06, c0: [1, 1, 1, 0.8], c1: [1, 1, 1, 0], turb: 2 });
    if (b === 'frozen' && Math.random() < 2 * n) { const p = rp(50); p[1] = c.y + 15; fx.shard.emit({ p, v: [1, -2.5, 0.5], life: 7, s0: 0.15, s1: 0.15, c0: [1, 1, 1, 0.9], c1: [1, 1, 1, 0.6], turb: 1.5 }); }
    if (b === 'volcanic' && Math.random() < 1 * n) { const p = rp(50); p[1] = this.world.heightAt(p[0], p[2]); fx.spark.emit({ p, v: [0.5, 2 + Math.random() * 2, 0.3], life: 4, s0: 0.12, s1: 0.04, c0: [1, 0.6, 0.2, 1], c1: [1, 0.2, 0, 0], turb: 2 }); }
    if (b === 'abyss' && Math.random() < 0.8 * n) { const p = rp(50); p[1] = this.world.heightAt(p[0], p[2]); fx.glow.emit({ p, v: [0, 1.5, 0], life: 5, s0: 0.3, s1: 0.1, c0: [0.7, 0.4, 1, 0.8], c1: [0.4, 0.2, 1, 0], turb: 1 }); }
  }

  // ---------------- end of run ----------------
  endRun(win) {
    this.forgetRejoin(); /* a finished match is not rejoined: next time it is the select screen again */
    this.ranOver = true; this.timers = []; if (this.blessOpen) { this.blessOpen = false; this.ui.bless(null); }
    const p = this.player;
    if (this.horde) {
      // Horde Mode keeps its own record (best wave) and leaves the run records and unlock goals alone.
      const wave = (this.hw && this.hw[0]) || (this.runStats && this.runStats.wave) || 1;
      const r = this.records; r.hordeBest = Math.max(r.hordeBest || 0, wave); LS.set('records', r);
      const cpu = !!this.runStats.cpuUsed;
      const reward = runReward({ win: false, round: Math.max(1, Math.ceil(wave / HORDE.bossEvery)), kills: p.totalKills, bosses: this.runStats.bosses || 0 });
      if (this.seat === 1 && !cpu) { addPP(reward); this.runStats.pp = (this.runStats.pp || 0) + reward; }
      const stats = { horde: true, wave, pp: this.runStats.pp, win: false, round: wave, kills: p.totalKills, pc: this.runStats.pcEarned, dmg: Math.round(p.damageDealt), deaths: p.deaths || 0, blessings: [], cls: p.cls.name, time: Math.round((performance.now() - this.runStats.start) / 1000), records: r };
      if (this.brain && this.brain.mode === 'run') { stats.cpu = this.brain.report(); window.__cpuReport = stats.cpu; }
      if (this.seat !== 2) this.audio.stopMusic();
      this.timers.push({ t: 2.5, fn: () => { this.unlockPointer(); this.ui.summary(stats); if (this.seat !== 2) this.audio.startLobbyMusic(); } });
      return;
    }
    const roundsReached = (this.round || 0) + 1;
    const mutated = !!this.runStats.mutated;
    const r = mutated ? { ...this.records } : this.records; // a mutator run leaves the records alone
    r.runs++;
    if (win) r.wins++;
    r.bestRound = Math.max(r.bestRound, roundsReached);
    r.bestKills = Math.max(r.bestKills, p.totalKills);
    r.totalKills += p.totalKills;
    if (!mutated) LS.set('records', r);
    const hardRun = seedFlags(this.runSeed).hard;
    const cpu = !!this.runStats.cpuUsed || mutated; // a run the CPU played (even partly), or with mutators on, earns nothing
    if (this.runStats.cpuUsed) this.ui.toast('CPU run: nothing counts toward the Unlockables', '');
    else if (mutated) this.ui.toast('Mutator run: just for fun, nothing counts', '');
    if (!cpu && win && hardRun && Unlocks.grant('space')) this.ui.toast('Hidden map unlocked: Crash Site Prime', 'good');
    if (!cpu) { Unlocks.add('runs'); Unlocks.max('bestRound', roundsReached); }
    if (this.dailyOn()) {
      Dailies.add('runs');
      if (win) {
        Dailies.add('wins'); if (hardRun) Dailies.add('winsHard'); if (!p.deaths) Dailies.add('cleanWins');
        const ws = (this.loadout.w || []).map((id) => WEAPON_BY_ID[id]).filter((w) => w && TIER(w) !== 3), ids = new Set(p.powerups.map((q) => q.id));
        if (ws.length && ws.every((w) => w.kind === 'melee')) Ach.add('meleeWin');
        if (ws.length && ws.every((w) => w.kind === 'gun')) Ach.add('gunWin');
        if (performance.now() - this.runStats.start < 35 * 60000) Ach.add('fastWin');
        if (Ach.inRun('crates') <= 2) Ach.add('frugalWin');
        if (ids.size === 1 && p.powerups.length >= 5) Ach.add('oneTrick');
        Ach.add('winEl:' + p.cls.id); Ach.add('winCh:' + this.loadout.ch);
        if (this.party.kind === 'local') Ach.add('couchWin'); else if (this.lobbyMembers().length >= 5) Ach.add('fiveWin');
      }
      Ach.flush();
      Dailies.flush();
    }
    if (win && !cpu) {
      Unlocks.add('wins'); Unlocks.add(hardRun ? 'winsHard' : 'winsNormal');
      const ws = (this.loadout.w || []).map((id) => WEAPON_BY_ID[id]).filter((w) => w && TIER(w) !== 3);
      if (ws.length && ws.every((w) => w.kind === 'gun') && Unlocks.grant('gunsWin')) this.ui.toast('Turret Pack unlocked', 'good');
    }
    const reward = runReward({ win, round: roundsReached, kills: p.totalKills, bosses: this.runStats.bosses || 0 });
    if (this.seat === 1 && !cpu) { addPP(reward); this.runStats.pp = (this.runStats.pp || 0) + reward; } // couch seat 2 shares seat 1's wallet
    const stats = {
      pp: this.runStats.pp, win, round: roundsReached, kills: p.totalKills, pc: this.runStats.pcEarned, dmg: Math.round(p.damageDealt), deaths: p.deaths || 0,
      blessings: p.blessings.map((b) => b.name), cls: p.cls.name, time: Math.round((performance.now() - this.runStats.start) / 1000), records: r,
    };
    if (this.brain && this.brain.mode === 'run') { stats.cpu = this.brain.report(); window.__cpuReport = stats.cpu; console.table(stats.cpu.rounds); }
    if (this.seat !== 2) this.audio.stopMusic();
    this.timers.push({ t: 2.5, fn: () => { this.unlockPointer(); this.ui.summary(stats); if (this.seat !== 2) this.audio.startLobbyMusic(); } });
  }
}
