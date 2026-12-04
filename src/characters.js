// Playable characters: realistic skinned models driven by motion-capture
// locomotion plus a procedural upper body (aiming, two-handed gun holds via
// arm IK with gripping fingers, horizontal melee swings, casting).
import { swingFire } from './flameweapon.js';
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { muOn, BIG_HEAD, HEAD_SCALE } from './mutators.js';
import { assetGLTF } from './assets.js';
import { retargetClip, boneKey, tposeArms } from './retarget.js';
import { mocapRest, MocapLayer, MOCAP, mocapReady } from './mocap.js';
/* First-person one-hand melee ready stance: hand position from the eye (x = its left, y up, z ahead) and the hand turn (Euler YXZ). __fpR tunes it live. */
/* First-person guard: [hand x (right), y (up), z (ahead) from the eye, blade direction x, y, z, edge facing x, y, z] (same axes as the meleemoves.js first-person keys); __fpG2 tunes it live */
const FP_GUARD1 = [0.33, -0.25, 0.58, -0.44, 0.76, 0.48, 0, 0.6, 0.8], FP_GUARD2 = [0.33, -0.25, 0.58, -0.44, 0.76, 0.48, 0, 0.6, 0.8], /* (critic review 9: lower and further off, was 0.31, -0.15, 0.5: the cross sits below 70% down and right of 60% across, the sword covers 11% of the screen) */ FP_GLIM = 1.0; /* (critic review 6: the blade stands more upright, its tip at about 45% across and 12% down, so it no longer lies across the middle of the view) */ /* (outside critic review 5: the guard filled about 40% of the view with the forearm and sleeve. The hand now stays low on the right, about 75%w 70%h, and the blade rises as a thin bar to about 35%w 20%h; arm and sleeve cover about 5% of the view and nothing but the blade is above 60% of its height. FP_GLIM: how far the wrist may cock for it, radians) */ /* (hilt high right at about 72%w 29%h, point low left at about 29%w 57%h: the critic's 30%w 55%h to 75%w 30%h, some 22 degrees on a wide screen) */
const FP_SHE = [-0.3, 0.95, -0.3]; /* (still laid across to the side, Nutty 2026-11-19, but turned edge-on to the eye and some 30 degrees up from level, so no flat sword lies across the view before a swing, outside critic review 4) */ /* first-person sword behind a shield at rest: its Euler (YXZ) */
const FP_SHL = [0.4, -1.2, -0.7]; /* the off arm tucked under a two-hander: [shoulder drop, shoulder spread (negative = in, toward the grip side), elbow pole out] added on top of FP_SH and FP_POLE; __fpShL tunes it live */
const FP_POLE = [-0.6, 0.5], FP_SH = [0.05, 0.85]; /* first-person shoulder drop and spread (m), through the moves that raise the arms (a move's fpSh scales it) */ /* first-person elbow pole: [down, out] from the shoulder */
const FP_VMS = { sword: 1.2, katana: [1.55, 1.55, 1.25], machete: 1.25, lucille: 1.2, fireaxe: 1.35, warhammer: 1.2, sledge: 1.15 }; /* first person only (critic review 7: the weapon read small next to a body at arm's length, the katana's blade under 1% of the view's width thick): the view-model is drawn this much bigger about the grip; the models themselves and third person are untouched */
const FP_LAG = globalThis.__fpLag || [0.55, 0.5]; /* (critic review 10: [0.35, 0.4] left the weapon to cross 40% of the view in the one frame after the hold; the exit is now spread over three) */ /* after the 2-frame hold the swing catches up with the clock: this share of the lost ground is left behind at first, shrinking by the second number each frame (critic review 7: it crept off the body over 7-9 frames with 0.9 and 0.6) */
const FP_HOLD2 = { lucille: [0.13, -0.02], fireaxe: [0.15, -0.08] }; /* (fire axe: the upper hand 0.23 m up the haft, critic review 12: one hand hid the other on f24 and f32) */ /* first person only (critic review 7, item 8: the two-handers showed one hand): where on the haft each fist closes, weapon space [right, left] (metres as drawn, the view-model scale included). The left fist is at the butt, 15 cm (bat, on the tape just above the knob) and 18 cm (axe, on the rubber grip) below the right one, as a right-handed swing holds an axe or a bat, so it sits in view under the right fist; the weapon itself is placed exactly as before (gp is unchanged, only the fists slide along the haft), so every path and hit frame stays where it was. Third person keeps wd.support. */
const FP_LIFT2 = 0.09; /* a two-hander's ready stance sits this much higher, so the lower (off) hand is in view */
const FP_REST = { p: [-0.29, -0.36, 0.695], e: [-0.65, 0.2, 0.15] }; /* (critic rule 5, 2026-11-30: grip in view low right, blade leaning up and left clear of the crosshair) */
/* Motion capture swings for the heroes (Nutty 2026-11-25: move like actors), seen in third person: which actor's clip plays for each kind of
   weapon and move. A move not listed here (only the fencing lunge now) keeps its hand-built keys. First person keeps its own view. */
export const HERO_MOCAP = { v: true };
const HMC = { one: { /* slashR / slashL: the actor's cuts came out flat and level (critic rule 15, 2026-11-30): the hand-built diagonals from each shoulder play instead, hips turning through them */ overhead: 'chop', thrust: 'stab1', cross: 'cross', hookL: 'hookL', jabL: 'jab', jabR: 'cross', haymaker: 'cross', rake: 'swipe', rakeL: 'swipeL', lash: 'lash', sidelash: 'in' }, /* (the fencing lunge was tried on the knife's stab 2026-11-25 and came out worse: arms flung wide, the point off the target. Its hand-built lunge stays.) */ shield: { slashR: 'ss1', slashL: 'ss3', sthrust: 'stab1' }, two: { slashR: 'gs1', slashL: 'gs3', overhead: 'chop', thrust: 'bstab', saw: 'bstab', sawdiag: 'gs3', sawrip: 'cut' } };
const _fistI = new THREE.Matrix4();
const HMC_NO = {} /* (the spear's thrusts and its one cut are captured now; these two have no clip that fits) */, HMASK = new Float32Array(22).fill(1), _mcM = new THREE.Matrix4(), _mcP = new THREE.Vector3(), _mcQ = new THREE.Quaternion(), _mcS = new THREE.Vector3();
import { buildSkeleton, boneMaterial } from './skeleton.js';
import { graspFit, thumbFit, handVerts, inMesh } from './mobrig.js';
import { buildLizard, animateTail } from './lizard.js';
import { buildReptilian } from './reptilian.js';
import { buildVeteranGear, buildDeathGear, buildAura, buildLongHair, animateAura, makeScythe, makeStaff } from './gear.js';
import { buildIronwood, buildCrown, recolorTexture } from './armor.js';
import { buildChad } from './chad.js';
import { moveOf, samplePose, sampleBody, sampleFP, strikeDir, MELEE_V2 } from './meleemoves.js';
import { buildQuill, animateSpark } from './quill.js';
import { SKINS, skinOf, DEFAULT_SKIN } from './skins.js';
import { makeWeapon } from './weapons.js';
import { findEyepiece, eyeRelief, CAM_LEAD } from './scope.js';
import { buildReaper, makeReaperScythe } from './reaper.js';
import { buildKnight } from './knight.js';
import { buildNinja } from './ninja.js';
import { buildCorsair } from './corsair.js';
import { buildGrey, buildAlien } from './grey.js';
import { buildThermes } from './thermes.js';

export const CHARACTERS = [
  { id: 'grey', name: 'The Visitor', role: 'Grey', blurb: 'Sinewy grey skin and two huge black eyes that never blink. It does not say where it is from. Light, quick and unsettling.', file: 'm10.glb', tposeArms: true, build: 'alien', height: 1.9, grip: { curl: 1.3, palm: 0.012 }, stats: { hp: 0.92, speed: 1.1 } }, // Nutty 2026-11-14: Mixamo #10 in medium grey, replaces the old drawn grey
  { id: 'veteran', name: 'Blitz', role: 'Tank', blurb: 'Black-ops plate from boots to visor and a habit of walking straight through the firefight. His bullets heal teammates.', file: 'blitz.glb', hand: 0.85, tposeArms: true, height: 1.97, bulk: 1.05, healShots: true, stats: { hp: 1.25, speed: 0.95 } }, // was The Veteran (Nutty 2026-11-05: Mixamo #2, renamed Blitz)
  { id: 'bonelord', name: 'Bonelord', role: 'Skeleton', blurb: 'A soldier\'s skeleton that refused to stay buried.', file: 'xbot.glb', build: 'skeleton', height: 1.86, stats: { hp: 0.9, speed: 1.08 } },
  /* Scalefang left the playable list (Nutty 2026-11-16: no finger bones, he could never hold a weapon cleanly). His body is now the enemy Lizard man (mobrig.js lizardman).
     { id: 'scalefang', name: 'Scalefang', role: 'Lizard', blurb: 'Cold-blooded hunter from the swamps. Tail and all.', file: 'xbot.glb', build: 'reptilian', height: 1.9, stats: { hp: 1.1, speed: 1.0 } }, */
  { id: 'ironwood', name: 'Ironwood', role: 'Super Soldier', blurb: 'Moss-green power armour, a visor that never blinks and exactly one plan: stand in front of everyone else.', file: 'soldier.glb', build: 'ironwood', height: 1.9, bulk: 1.1, hand: 0.74, stats: { hp: 1.2, speed: 0.96 } },
  { id: 'ragmon', name: 'Ragmon', role: 'Blank', blurb: 'A faceless figure with no past and nothing to hide behind. Nobody knows what Ragmon is. Ragmon does not know either.', file: 'ragmon.glb', tposeArms: true, height: 1.8, stats: { hp: 1.0, speed: 1.03 } }, // Nutty 2026-11-05: Mixamo #27
  { id: 'kratia', name: 'Kratia', role: 'Duelist', blurb: 'A red combat suit, silver hair and no patience for anyone slower than her. She hits first and keeps moving.', file: 'kratia.glb', tposeArms: true, height: 1.75, stats: { hp: 0.95, speed: 1.08 } }, // Nutty 2026-11-05: Mixamo #22
  { id: 'selena', name: 'Selena', role: 'Rogue', blurb: 'Hooded, cloaked in black leather and gone before the bodies hit the floor. Quiet, quick and hard to pin down.', file: 'selena.glb', tposeArms: true, height: 1.72, stats: { hp: 0.92, speed: 1.1 } }, // Nutty 2026-11-05: Mixamo #15
  /* removed from the game (Nutty 2026-11-17) { id: 'vanta', name: 'Vanta', role: 'Recon', blurb: 'A sealed black exo-suit and an orange visor that has never once looked away. Nobody has heard him speak; nobody has needed him to.', file: 'm35.glb', tposeArms: true, height: 1.82, stats: { hp: 1.05, speed: 1.0 } }, // Nutty 2026-11-14: Mixamo #35 */
  /* removed from the game (Nutty 2026-11-17) { id: 'amara', name: 'Amara', role: 'Duelist', blurb: 'Red tunic, quick feet and a grin that says she has already picked where to hit you. Light on armour, lighter on patience.', file: 'm39.glb', tposeArms: true, height: 1.74, stats: { hp: 0.95, speed: 1.06 } }, // Nutty 2026-11-14: Mixamo #39, brown skinned */
  { id: 'knight', name: 'Sir Aldric', role: 'Knight', blurb: 'Full plate, a great helm and a vow he takes far too seriously. Slow, loud and very hard to put down.', file: 'aldric.glb', tposeArms: true, height: 1.92, bulk: 0.95, stats: { hp: 1.25, speed: 0.92 } }, // Nutty 2026-11-05: Mixamo #1 body, same name (was the hand-built knight on veteran.glb)
  { id: 'ninja', name: 'Kiri', role: 'Ninja', blurb: 'Indigo shinobi garb, a masked face and no footsteps worth hearing. Fast, quiet, fragile.', file: 'kiri.glb', tposeArms: true, height: 1.76, stats: { hp: 0.9, speed: 1.12 } }, // Nutty 2026-11-06: the Mixamo ninja replaces the hand-built one
  { id: 'corsair', name: 'Captain Saltvane', role: 'Pirate Captain', blurb: 'Tricorne, frock coat, one good eye and a parrot that swears in four languages. Yo ho.', file: 'veteran.glb', tposeArms: true, build: 'corsair', height: 1.84, stats: { hp: 1.08, speed: 0.98 } },
];
for (const c of CHARACTERS) c.skins = SKINS[c.id] || [];
export const CHAR_BY_ID = Object.fromEntries(CHARACTERS.map((c) => [c.id, c]));
export const DEATH_DEF = { id: 'death', name: 'Death', file: 'sorceress.glb', build: 'reaper', height: 1.72 };

const V = (...a) => new THREE.Vector3(...a);
// Where a long gun's butt is, in weapon space (the back end of its stock), or null for guns without a stock.
// Measured once from the model and cached on it.
function buttOf(w) {
  const u = w.userData;
  if (u.butt !== undefined) return u.butt;
  w.updateMatrixWorld(true);
  let minZ = Infinity; const pts = [], v = new THREE.Vector3(), inv = new THREE.Matrix4().copy(w.matrixWorld).invert();
  w.traverse((o) => {
    if (!o.isMesh || !o.geometry || o === u.ammo) return;
    const P = o.geometry.attributes.position, M = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    for (let i = 0; i < P.count; i += 3) { v.fromBufferAttribute(P, i).applyMatrix4(M); pts.push(v.x, v.y, v.z); if (v.z < minZ) minZ = v.z; }
  });
  if (!(minZ < -0.12)) return (u.butt = null); // nothing reaches far enough back to be a stock
  let y = 0, n = 0;
  for (let i = 0; i < pts.length; i += 3) if (pts[i + 2] < minZ + 0.05) { y += pts[i + 1]; n++; }
  return (u.butt = V(0, n ? y / n : 0, minZ + 0.015));
}
const UP = V(0, 1, 0);
export const GRIP2 = { v: true, fp: -1.1 };
const NEWGRIP = (wd, isGun) => GRIP2.v && !isGun && wd.kind === 'melee' && !wd.bow && !wd.cane && !wd.fist && !wd.reaper && wd.id !== 'chainsaw';
const _edgeDown = new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), -Math.PI / 2), _edgeFP = new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), GRIP2.fp);
// A melee weapon's world rotation along its move: the shaft points out along `radial`, the edge (+x) leads the strike.
const _stp = new THREE.Vector3(), _pl = [0, 1, 2, 3, 4, 5, 6].map(() => new THREE.Vector3()), _plq = new THREE.Quaternion();
function moveBasis(p, dir, frame) {
  const ca = Math.cos(p.az), sa = Math.sin(p.az), ce = Math.cos(p.el), se = Math.sin(p.el);
  const z = V(sa * ce, se, ca * ce).normalize();
  const x = V(ca * ce, 0, -sa * ce).multiplyScalar(dir.daz).add(V(-sa * se, ce, -ca * se).multiplyScalar(dir.del));
  x.addScaledVector(z, -x.dot(z));
  if (x.lengthSq() < 1e-4) x.crossVectors(UP, z);
  x.normalize();
  const y = new THREE.Vector3().crossVectors(z, x);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)).premultiply(frame);
}
// Fist weapons keep their own left and right whichever way the strike travels (the left fist never crosses over to the
// right): the knuckles point out along the move, the weapon's x stays the wearer's left.
function fistBasis(p, frame) {
  const ca = Math.cos(p.az), sa = Math.sin(p.az), ce = Math.cos(p.el), se = Math.sin(p.el);
  const z = V(sa * ce, se, ca * ce).normalize();
  const x = new THREE.Vector3().crossVectors(UP, z).normalize();
  const y = new THREE.Vector3().crossVectors(z, x);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)).premultiply(frame);
}
const templates = new Map();
let animSource = null;

// A thin edge of the sun's (or moon's) own light along the side of a hero that faces it. Seen from behind against a bright
// map, dark kit was a flat cut-out with nothing separating it from the ground; a low sun really does catch that edge.
function sunRim(m) {
  if (!m.isMeshStandardMaterial || m.userData.sunRim || m.transparent) return m;
  m.userData.sunRim = true;
  const prev = m.onBeforeCompile, hasPrev = prev && prev.toString().includes('sh.');
  m.onBeforeCompile = (sh, r) => {
    if (hasPrev) prev.call(m, sh, r);
    sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `#if NUM_DIR_LIGHTS > 0
      { float rv = clamp(1.0 - abs(dot(normalize(vViewPosition), normal)), 0.0, 1.0);
        float sl = clamp(dot(normal, directionalLights[0].direction) * 0.7 + 0.45, 0.0, 1.0);
        outgoingLight += directionalLights[0].color * (rv * rv * rv) * sl * 0.075; }
      #endif
      #include <opaque_fragment>`);
  };
  const key = hasPrev ? prev.toString() : '';
  m.customProgramCacheKey = () => 'sunrim|' + key;
  m.needsUpdate = true;
  return m;
}

function bakePose(root, clip) {
  // Apply a pose clip (e.g. a T-pose) permanently to the rig's rest transforms.
  const mixer = new THREE.AnimationMixer(root);
  mixer.clipAction(clip).play(); mixer.setTime(0);
  const sv = []; root.traverse((o) => { if (o.isBone) sv.push([o, o.quaternion.clone(), o.position.clone()]); });
  mixer.stopAllAction(); mixer.uncacheRoot(root);
  sv.forEach(([o, q, p]) => { o.quaternion.copy(q); o.position.copy(p); });
  root.updateMatrixWorld(true);
}

export function bonesOf(root) { const m = new Map(); root.traverse((o) => { if (o.isBone && !m.has(boneKey(o.name))) m.set(boneKey(o.name), o); }); return m; }

function getAnimSource() {
  if (animSource) return animSource;
  const g = assetGLTF('xbot.glb');
  if (!g) return null;
  const root = SkeletonUtils.clone(g.scene);
  const clip = (n) => g.animations.find((c) => c.name === n);
  animSource = { root, clips: { idle: clip('idle'), walk: clip('walk'), run: clip('run') } };
  return animSource;
}

// Re-colours the textured body meshes of a template for a skin (clones the materials first).
function skinBodyMaterials(scene, def, skin) {
  const edit = (re, fn) => scene.traverse((o) => {
    if (!o.isMesh || !re.test(o.name)) return;
    o.material = Array.isArray(o.material) ? o.material.map((m) => fn(m.clone())) : fn(o.material.clone());
  });
  if (def.id === 'veteran' && def.file === 'veteran.glb' && skin.suit) {
    const r = skin.suit;
    edit(/Outfit_(Top|Bottom)/, (m) => {
      if (m.map && m.map.image) m.map = recolorTexture(m.map, skin.id, (h, sat, l) => [h + r.dh, sat * r.sk, l * r.lk + (r.l0 || 0)]).map;
      return m;
    });
  }
  // Mixamo heroes (one textured body each): a skin recolours every texture. `mx.h` set = repaint to that hue,
  // otherwise shift the existing colours. Skin-tone pixels are left alone unless keepSkin is false.
  // metal / rough make the surface shinier (the knight's plate).
  if (skin.mx && !def.build) {
    const r = skin.mx, keep = r.keepSkin !== false;
    const isSkin = (h, sat, l) => (h <= 42 || h >= 350) && sat >= 0.18 && sat <= 0.68 && l >= 0.28 && l <= 0.86;
    edit(/./, (m) => {
      if (m.map && m.map.image) m.map = recolorTexture(m.map, skin.id + 'mx', (h, sat, l) => {
        if (keep && isSkin(h, sat, l)) return null;
        return r.h != null ? [r.h, (r.s0 || 0) + sat * (r.sk ?? 1), (r.l0 || 0) + l * (r.lk ?? 1)] : [h + (r.dh || 0), sat * (r.sk ?? 1), (r.l0 || 0) + l * (r.lk ?? 1)];
      }).map;
      if (r.metal != null && 'metalness' in m) { m.metalness = r.metal; if (m.metalnessMap && r.metal > 0.5) m.metalnessMap = null; }
      if (r.rough != null && 'roughness' in m) { m.roughness = r.rough; m.roughnessMap = null; if ('clearcoat' in m && r.rough > 0.6) m.clearcoat = 0; if ('specularIntensity' in m && r.rough > 0.6) m.specularIntensity = 0.35; }
      if (r.env != null && 'envMapIntensity' in m) m.envMapIntensity = r.env;
      return m;
    });
  }
  if (def.id === 'nyx') {
    if (skin.outfit) {
      // Every piece of clothing becomes one colour (black or a solid colourway); skin tones are left alone.
      const o = skin.outfit;
      edit(/^Mesh$/, (m) => {
        if (m.map && m.map.image) m.map = recolorTexture(m.map, skin.id + 'o', (h, sat, l) => {
          if ((h <= 45 || h >= 345) && sat >= 0.12 && sat <= 0.5 && l >= 0.5) return null;
          if (o.black) return [h, sat * 0.06, 0.015 + l * 0.1];
          return [o.h, o.s, Math.max(0.05, Math.min(0.9, o.l + (l - 0.35) * 0.3))];
        }).map;
        return m;
      });
    }
    if (skin.eyes) edit(/^Mesh_2$/, (m) => { if (m.map && m.map.image) m.map = recolorTexture(m.map, skin.id + 'e', (h, sat, l) => (sat > 0.2 ? [h + skin.eyes.dh, sat, l] : null)).map; return m; });
    if (skin.hair) edit(/^Mesh_1$/, (m) => { m.color = new THREE.Color(skin.hair); return m; });
  }
}

export function getTemplate(def, skinId) {
  const skin = skinOf(def.id, skinId);
  const design = (globalThis.__design && globalThis.__design[def.id]) || def.design; // hero look options (dev viewer picks one; the game uses def.design)
  const key = def.id + ':' + skin.id + (design ? ':d' + design : '');
  if (templates.has(key)) return templates.get(key);
  const gltf = assetGLTF(def.file);
  const src = getAnimSource();
  if (!gltf || !src) return null;
  const scene = SkeletonUtils.clone(gltf.scene);
  scene.updateMatrixWorld(true);
  const tpose = gltf.animations.find((c) => /t-?pose/i.test(c.name));
  if (tpose) bakePose(scene, tpose);
  else if (def.tposeArms) tposeArms(scene);
  // Locomotion clips: the X Bot's own, or retargeted onto this rig.
  const clips = {};
  for (const k of ['idle', 'walk', 'run']) clips[k] = def.file === 'xbot.glb' ? src.clips[k] : retargetClip(src.root, src.clips[k], scene);
  // Measure before any build step (some collapse the original head).
  scene.updateMatrixWorld(true);
  const b0 = bonesOf(scene);
  const mrest = mocapRest(scene); /* the body's T-pose, for motion capture (mocap.js) */
  const top = b0.get('HeadTop_End') ? b0.get('HeadTop_End').getWorldPosition(new THREE.Vector3()).y : new THREE.Box3().setFromObject(scene).max.y;
  // Character-specific build on top of the rest pose.
  if (def.build === 'skeleton') {
    let geo = null; const sk = assetGLTF('skull.glb'); if (sk) sk.scene.traverse((o) => { if (o.isMesh) geo = o.geometry; });
    const grp = buildSkeleton(scene, geo || new THREE.SphereGeometry(1, 16, 12), { eyeColor: skin.eye || def.eye || 0x9fe8ff });
    if (skin.bone != null) {
      // Tint the shared bone material for this skin (the shader tweak is copied over).
      const shared = boneMaterial(), m = shared.clone();
      m.onBeforeCompile = shared.onBeforeCompile; m.customProgramCacheKey = shared.customProgramCacheKey;
      m.color.set(skin.bone); if (skin.metal) { m.metalness = skin.metal; m.roughness = 0.38; }
      for (const g of grp) g.material = m;
    }
    if (skin.crown || skin.ember) buildCrown(scene, skin);
  } else if (def.build === 'lizard') buildLizard(scene, { base: 0x5d7a2c, belly: 0xb8b072, ...(def.lizard || {}), ...(skin.lizard || {}), eye: skin.eye, body: def.body || 'goblin' });
  else if (def.build === 'reptilian') buildReptilian(scene, skin);
  else if (def.build === 'death') buildDeathGear(scene);
  else if (def.build === 'sorceress') buildAura(scene);
  else if (def.build === 'reaper') buildReaper(scene, { top });
  else if (def.build === 'ironwood') buildIronwood(scene, skin);
  else if (def.build === 'chad') buildChad(scene, skin);
  else if (def.build === 'quill') buildQuill(scene, design ? { ...skin, design } : skin);
  else if (def.build === 'knight') buildKnight(scene, design ? { ...skin, design } : skin);
  else if (def.build === 'ninja') buildNinja(scene, design ? { ...skin, design } : skin);
  else if (def.build === 'corsair') buildCorsair(scene, design ? { ...skin, design } : skin);
  else if (def.build === 'grey') buildGrey(scene, design ? { ...skin, design } : skin);
  else if (def.build === 'alien') buildAlien(scene, skin);
  else if (def.build === 'thermes') buildThermes(scene, skin);
  skinBodyMaterials(scene, def, skin);
  if (def.id === 'veteran' && def.file === 'veteran.glb') buildVeteranGear(scene, skin.gear);
  if (def.id === 'nyx') buildLongHair(scene, { color: skin.hair || 0xf2f2fa });
  scene.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; o.frustumCulled = false; const ms = Array.isArray(o.material) ? o.material : [o.material]; for (const m of ms) if (m) sunRim(m); } });
  // Normalise height and facing (+Z forward).
  scene.updateMatrixWorld(true);
  const b = bonesOf(scene);
  const la = b.get('LeftArm').getWorldPosition(new THREE.Vector3()), lf = b.get('LeftForeArm').getWorldPosition(new THREE.Vector3());
  const yaw = Math.atan2(-(lf.z - la.z), lf.x - la.x); // rotation that makes the left arm point +X
  const t = { def, skin, scene, clips, mrest, scale: (def.height / top) * 1.04, yaw: -yaw };
  templates.set(key, t);
  return t;
}

// Zombie Staff slam: 0..1 lift of the upright staff over a swing's progress (rise, hold, drive down at ~0.52, settle).
const caneLift = (m) => (m <= 0 ? 0 : m < 0.34 ? smooth(m / 0.34) : m < 0.38 ? 1 : m < 0.52 ? 1 - smooth((m - 0.38) / 0.14) : 0);

// ---------- small bone helpers ----------
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3();
function setWorldQuat(bone, qw) {
  bone.parent.getWorldQuaternion(_q2);
  bone.quaternion.copy(_q2.invert().multiply(qw));
  bone.updateMatrixWorld(true);
}
function rotateWorld(bone, axis, angle) {
  if (!bone || Math.abs(angle) < 1e-5) return;
  bone.getWorldQuaternion(_q);
  const r = new THREE.Quaternion().setFromAxisAngle(axis, angle);
  setWorldQuat(bone, r.multiply(_q));
}
function basis(f, p) {
  const z = new THREE.Vector3().crossVectors(f, p).normalize();
  const pp = new THREE.Vector3().crossVectors(z, f).normalize();
  return new THREE.Matrix4().makeBasis(f.clone().normalize(), pp, z);
}

// Two-bone IK: rotate upper and lower so `end` reaches `target`, bending toward `pole`.
const _ikA = new THREE.Vector3(), _ikB = new THREE.Vector3(), _ikC = new THREE.Vector3(), _ikT = new THREE.Vector3(), _ikD = new THREE.Vector3(), _ikP = new THREE.Vector3(), _ikE = new THREE.Vector3(), _ikU = new THREE.Vector3(), _ikW = new THREE.Vector3(), _ikQ = new THREE.Quaternion(), _ikR = new THREE.Quaternion(); /* (round 51: scratch for twoBoneIK, which made about 15 vectors and quaternions on every call, several calls a frame) */
function twoBoneIK(upper, lower, end, target, pole) {
  const a = upper.getWorldPosition(_ikA);
  const b = lower.getWorldPosition(_ikB);
  const c = end.getWorldPosition(_ikC);
  const lab = a.distanceTo(b), lbc = b.distanceTo(c);
  const t = _ikT.copy(target);
  let dist = a.distanceTo(t);
  const maxR = (lab + lbc) * 0.999;
  if (dist > maxR) { t.sub(a).setLength(maxR).add(a); dist = maxR; }
  dist = Math.max(dist, Math.abs(lab - lbc) + 1e-3);
  const d = _ikD.copy(t).sub(a).normalize();
  const pv = _ikP.copy(pole).sub(a); pv.sub(_ikU.copy(d).multiplyScalar(pv.dot(d))).normalize();
  const cosA = THREE.MathUtils.clamp((lab * lab + dist * dist - lbc * lbc) / (2 * lab * dist), -1, 1);
  const sinA = Math.sqrt(1 - cosA * cosA);
  const e = _ikE.copy(a).addScaledVector(d, cosA * lab).addScaledVector(pv, sinA * lab);
  // Upper bone.
  _q.setFromUnitVectors(_ikU.copy(b).sub(a).normalize(), _ikW.copy(e).sub(a).normalize());
  const uq = upper.getWorldQuaternion(_ikQ);
  setWorldQuat(upper, _ikR.copy(_q).multiply(uq));
  // Lower bone.
  const b2 = lower.getWorldPosition(_ikB), c2 = end.getWorldPosition(_ikC);
  const lq = lower.getWorldQuaternion(_ikQ);
  _q.setFromUnitVectors(c2.sub(b2).normalize(), _ikU.copy(t).sub(b2).normalize());
  setWorldQuat(lower, _ikR.copy(_q).multiply(lq));
}

const FINGERS = ['Index', 'Middle', 'Ring', 'Pinky'];
// ---- Measured weapon holds (Nutty 2026-11-15: every character holds every weapon with a real grip, nothing through the hand) ----
// The weapon's own shape is read where the hand goes: its cross-section gives the handle's true size and middle, the palm is seated
// on it, the fingers are solved round it (mobrig graspFit) and then eased off the real meshes together with the thumb (thumbFit).
/* Guns whose support hand has a real upright handle to hold (weapon space: the top of that handle). */
/* Guns whose pistol grip sits behind the weapon's origin: how far back (weapon space, metres). */
const GRIPZ = { shotgun: -0.07, coach: -0.06 };
const PLAIN_FITS = globalThis.__plainFits = new Map(), PLAIN_WAIT = { Index: [0.3, 0.3, 0.3], Middle: [0.3, 0.3, 0.3], Ring: [0.3, 0.3, 0.3], Pinky: [0.3, 0.3, 0.3], Thumb: 0 }; /* (plainFit results; the loose hold shown for the few frames while one is measured) */
const PLAIN_TRIG = { pistol: [0, -0.018, 0.02], revolver: [0, -0.006, 0.018], hpistol: [0, -0.016, 0.018], magnum: [0, -0.004, 0.018], _blaster: [0, -0.02, 0.036] }; /* the face of each pistol's trigger, where the trigger finger's pad rests (gun's own frame; guns.js trig(), blasters.js trigger) */
const PLAIN_GRIP = [0, -0.05, -0.022]; /* first person, the plain pistol wrap: the palm on the middle of the grip (in the gun's own frame), not on the gun's origin up at the frame line, where the hand closed over the slide (fpfix 2026-11-30) */
/* Guns whose body sits right on top of the grip: the main hand holds this far down it (metres). */
const GRIPDN = { gravgun: 0.052 };
const VGRIP = { minigun: [0, 0.002, 0.272], grenadel: [0, 0, 0.312], pulse: [0, 0, 0.22], icegun: [0, -0.012, 0.23], gravgun: [0, -0.012, 0.23], smg: [0, -0.075, 0.12] };
export const HOLDS = new Map(); /* worked-out holds, by hero | weapon | hand | place. holds-data.js ships them ready-made (pw/herocheck.mjs BAKE=1 writes it) so nothing is worked out mid-game; one that is missing or whose weapon has changed shape is worked out on the spot */
let BAKED_HOLDS = {}; /* assets/holds.json: fetched in the background at start-up (about 1 MB), never waited for */
try { fetch(new URL('../assets/holds.json', import.meta.url)).then((r) => (r.ok ? r.json() : {})).then((o) => { BAKED_HOLDS = o || {}; }).catch(() => {}); } catch (e) { /* no fetch (tests) */ }
const holdSig = (wpn) => { if (wpn.userData.holdSig == null) { let n = 0; wpn.traverse((o) => { if (o.isMesh && o.geometry && o.geometry.attributes.position) n += o.geometry.attributes.position.count; }); wpn.userData.holdSig = n; } return wpn.userData.holdSig; };
export function bakeHolds() { const o = {}; for (const [k, S] of HOLDS) if (S) o[k] = [+S.wf.toFixed(4), +S.wp.toFixed(4), +S.wa.toFixed(4), S.dbg ? (/\|g\d$/.test(k) && S.dbg.bar === false ? 99 : S.dbg.palm | 0) : 0, S.sig, S.quats.map(([n, q]) => [n.replace(/^.*Hand/, ''), +q.x.toFixed(4), +q.y.toFixed(4), +q.z.toFixed(4), +q.w.toFixed(4)])]; return o; }
const _hrc = new THREE.Raycaster(), _hrd = new THREE.Vector3(0.36, 0.48, 0.8), HOLD_MAT = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
function nearMeshes(wpn, p, r) { /* world-space copies of every visible weapon part that comes within r of p */
  const out = [], bb = new THREE.Box3(), sp = new THREE.Sphere(p, r); wpn.updateMatrixWorld(true);
  wpn.traverse((o) => { const pa = o.isMesh && o.geometry && o.geometry.attributes.position; if (!pa || pa.count < 4 || o.isSkinnedMesh) return; for (let q = o; q; q = q.parent) { if (!q.visible) return; if (q === wpn) break; }
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); bb.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld); if (!bb.intersectsSphere(sp)) return;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', pa.clone()); if (o.geometry.index) g.setIndex(o.geometry.index.clone()); g.applyMatrix4(o.matrixWorld); g.computeBoundingSphere(); out.push(new THREE.Mesh(g, HOLD_MAT)); });
  return out;
}
function sliceGrip(meshes, c, ax, e1, e2, k, planes, seed) { /* the handle's cross-section round c (planes: distances along ax; e1, e2: across the palm and out of it): the solid blob nearest `seed`, its half sizes and its middle (metres) */
  const W = 0.078 * k, N = 52, cs = 2 * W / N, tv = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], dd = [0, 0, 0], q = new THREE.Vector3();
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, got = 0;
  for (const s of planes) { const segs = [];
    for (const m of meshes) { const pa = m.geometry.attributes.position, ix = m.geometry.index, nt = (ix ? ix.count : pa.count) / 3;
      for (let t = 0; t < nt; t++) { for (let i = 0; i < 3; i++) { tv[i].fromBufferAttribute(pa, ix ? ix.getX(t * 3 + i) : t * 3 + i).sub(c); dd[i] = tv[i].dot(ax) - s; }
        if ((dd[0] < 0) === (dd[1] < 0) && (dd[1] < 0) === (dd[2] < 0)) continue; const pt = [];
        for (let i = 0; i < 3; i++) { const j = (i + 1) % 3; if ((dd[i] < 0) === (dd[j] < 0)) continue; q.copy(tv[i]).lerp(tv[j], dd[i] / (dd[i] - dd[j])); pt.push(q.dot(e1), q.dot(e2)); }
        if (pt.length === 4 && Math.max(Math.abs(pt[0]), Math.abs(pt[2])) < W * 1.6 && Math.max(Math.abs(pt[1]), Math.abs(pt[3])) < W * 1.6) segs.push(pt); } }
    if (segs.length < 3) continue;
    /* a cell is solid when the outline shuts it in on all four sides (overlapping parts of one mesh do not fool this the way counting crossings does) */
    const g = new Uint8Array(N * N);
    for (let iy = 0; iy < N; iy++) { const y = -W + (iy + 0.5) * cs + 1e-5, xs = []; for (const [ax0, ay0, bx0, by0] of segs) if ((ay0 < y) !== (by0 < y)) xs.push(ax0 + (bx0 - ax0) * (y - ay0) / (by0 - ay0)); if (xs.length < 2) continue; const lo = Math.min(...xs), hi = Math.max(...xs);
      for (let ix2 = 0; ix2 < N; ix2++) { const x = -W + (ix2 + 0.5) * cs; if (x > lo && x < hi) g[iy * N + ix2] = 1; } }
    for (let ix2 = 0; ix2 < N; ix2++) { const x = -W + (ix2 + 0.5) * cs + 1e-5, ys = []; for (const [ax0, ay0, bx0, by0] of segs) if ((ax0 < x) !== (bx0 < x)) ys.push(ay0 + (by0 - ay0) * (x - ax0) / (bx0 - ax0)); const lo = ys.length > 1 ? Math.min(...ys) : 1, hi = ys.length > 1 ? Math.max(...ys) : -1;
      for (let iy = 0; iy < N; iy++) { const y = -W + (iy + 0.5) * cs; if (!(y > lo && y < hi)) g[iy * N + ix2] = 0; } }
    let bi = -1, bd = (0.03 * k) ** 2; for (let n = 0; n < N * N; n++) if (g[n]) { const x = -W + (n % N + 0.5) * cs - seed[0], y = -W + (((n / N) | 0) + 0.5) * cs - seed[1], d2 = x * x + y * y; if (d2 < bd) { bd = d2; bi = n; } }
    if (bi < 0) continue; got++;
    const st = [bi]; g[bi] = 2; while (st.length) { const n = st.pop(), cx = n % N, cy = (n / N) | 0, x = -W + (cx + 0.5) * cs, y = -W + (cy + 0.5) * cs;
      if (x - cs / 2 < x0) x0 = x - cs / 2; if (x + cs / 2 > x1) x1 = x + cs / 2; if (y - cs / 2 < y0) y0 = y - cs / 2; if (y + cs / 2 > y1) y1 = y + cs / 2;
      if (cx > 0 && g[n - 1] === 1) { g[n - 1] = 2; st.push(n - 1); } if (cx < N - 1 && g[n + 1] === 1) { g[n + 1] = 2; st.push(n + 1); } if (cy > 0 && g[n - N] === 1) { g[n - N] = 2; st.push(n - N); } if (cy < N - 1 && g[n + N] === 1) { g[n + N] = 2; st.push(n + N); } } }
  if (!got) return null;
  const mx = 0.034 * k, my = 0.03 * k, hr = Math.min((x1 - x0) / 2, mx), hy = Math.min((y1 - y0) / 2, my);
  /* a section too big for a hand: the bar that is fitted is the part of it lying against the palm */
  return { hr, hy, cf: (x1 - x0) / 2 > mx ? Math.max(x0 + hr, Math.min(x1 - hr, seed[0])) : (x0 + x1) / 2, cp: y0 + hy, big: ((x1 - x0) / 2 > mx) + ((y1 - y0) / 2 > my), raw: [x0, x1, y0, y1] };
}



// Shield on the left forearm: offset (metres at 1.8 m tall) and rotation about the forearm bone. Tuned by eye.
const SHIELD_MOUNT = { pos: [0, 0.14, 0.03], rot: [0, 0, Math.PI / 2] };
// A mixer only writes a bone when its animated value changed since the last frame. A body held still (frozen, dead) gets the same value
// every frame, so nothing is written, and the extra rotations this rig lays on top of the clip pile up frame after frame: the body
// twists out of shape (Nutty 2026-11-13: frozen enemies distorted). This makes the next update write every bone again.
function rewritePose(mixer) { const b = mixer._bindings, n = mixer._nActiveBindings; if (!b || n === undefined) return; const k = mixer._accuIndex | 0; for (let i = 0; i < n; i++) { const pm = b[i]; pm.buffer[k * pm.valueSize + pm.valueSize] = NaN; } }

/* first person, a perfect parry (critic review 12): your guard is knocked at once, held 2 frames, swings back past where it was by about a seventh and settles by P+8 */
const FP_PK_KN = [[0.012, 0], [0.055, 0.72], [0.2, 1]];
function fpParryK(t) { if (t < 0.012) return 0; /* (critic review 14: the blades meet on P with your guard where it was; the knock shows from P+1) */ const sm = (x) => x * x * (3 - 2 * x); const KN = globalThis.__fpPKk || FP_PK_KN, PE = KN[KN.length - 1][0]; if (t < PE) { let j = 1; while (j < KN.length - 1 && KN[j][0] < t) j++; const a = KN[j - 1], b = KN[j]; return a[1] + (b[1] - a[1]) * Math.max(0, Math.min(1, (t - a[0]) / (b[0] - a[0]))); } /* (critic review 30: eased in over 5 frames, not at once) */ /* (critic review 47: 72% of the knock by P+3.5, while the blades are still crossed, then the rest slowly to P+12, so once they part they part at an even pace, never more than about 6% of the view in a frame) */ const u = Math.min(1, (t - PE) / 0.12); return u < 0.72 ? 1 - 1.15 * sm(u / 0.72) : -0.15 * (1 - sm((u - 0.72) / 0.28)); }
export class CharacterRig {
  constructor(def, opts = {}) {
    this.def = def;
    this.skinId = skinOf(def.id, opts.skin).id;
    const tpl = getTemplate(def, this.skinId);
    this.root = new THREE.Group();
    this.ok = !!tpl;
    if (!tpl) return;
    this.model = SkeletonUtils.clone(tpl.scene);
    this.model.rotation.y = tpl.yaw;
    const bulk = def.bulk || 1;
    this.model.scale.set(tpl.scale * bulk, tpl.scale, tpl.scale * bulk);
    this.root.add(this.model);
    this.h0 = this.h = def.height / 1.8; // h: the rig's offsets scale with the character's height, and with setScale
    this.k = 1;
    this.root.updateMatrixWorld(true);
    this.b = bonesOf(this.model);
    this.tail = []; this.model.traverse((o) => { if (/^tail_\d+$/.test(o.name)) this.tail[+o.name.slice(5)] = o; });
    if (this.tail.length) { this.model.userData.tail = this.tail; this.model.userData.tailBase = this.tail.map((s) => s.rotation.x); this.model.userData.tailLift = 0; }
    this.model.traverse((o) => { if (o.name === 'aura') this.model.userData.aura = o.material; if (o.name === 'spark_orb') this.model.userData.spark = o; });
    // Rest hand frames (wrist->knuckles and palm normal) for grip orientation.
    if (def.hand) { for (const sd of ['Left', 'Right']) { const hb = this.b.get(sd + 'Hand'); if (hb) hb.scale.multiplyScalar(def.hand); } this.model.updateMatrixWorld(true); } /* (a body whose gauntlets are too big to close round a grip: smaller hands) */
    this.handRest = {};
    for (const sd of ['Left', 'Right']) {
      const hb = this.b.get(sd + 'Hand'), m1 = this.b.get(sd + 'HandMiddle1'), i1 = this.b.get(sd + 'HandIndex1'), p1 = this.b.get(sd + 'HandPinky1');
      if (!hb || !m1) continue;
      const hp = hb.getWorldPosition(new THREE.Vector3());
      const f = m1.getWorldPosition(new THREE.Vector3()).sub(hp).normalize();
      let palm;
      if (i1 && p1) {
        const s = i1.getWorldPosition(new THREE.Vector3()).sub(p1.getWorldPosition(new THREE.Vector3())).normalize();
        palm = new THREE.Vector3().crossVectors(f, s).multiplyScalar(sd === 'Left' ? 1 : -1).normalize();
      } else palm = V(0, -1, 0);
      const len = hp.distanceTo(m1.getWorldPosition(new THREE.Vector3()));
      this.handRest[sd] = { m: basis(f, palm), q: hb.getWorldQuaternion(new THREE.Quaternion()), len, len0: len };
    }
    this.fingerRest = {}; this.gfit = {}; this.boneByName = new Map(); this.model.traverse((o) => { if (o.isBone && !this.boneByName.has(o.name)) this.boneByName.set(o.name, o); });
    for (const sd of ['Left', 'Right']) { const a = []; for (const fn of ['Thumb', ...FINGERS]) for (let j = 1; j <= 4; j++) { const b = this.b.get(sd + 'Hand' + fn + j); if (b) a.push([b, b.quaternion.clone()]); } if (a.length >= 8 && this.handRest[sd]) this.fingerRest[sd] = a; }
    // Laser Vision: a glowing orb over each eye, lit by st.eyes / st.eyeGlow (see update and eyesWorld).
    this.eyeMat = new THREE.MeshBasicMaterial({ color: 0xff2412, toneMapped: false });
    this.eyeGlow = [0, 1].map(() => { const o = new THREE.Mesh(new THREE.SphereGeometry(0.024 * this.h0, 12, 8), this.eyeMat); o.visible = false; o.frustumCulled = false; this.root.add(o); return o; });
    this.eyesOn = false; this.pitch = 0;
    this.mixer = new THREE.AnimationMixer(this.model);
    this.mo = tpl.mrest ? new MocapLayer(this.b, tpl.mrest) : null; this._mcG = null; this._mcGF = null; this._mcGid = null; this._mcW = 0; this._mcD = 0.6; this._mcPrev = 0;
    this.actions = {};
    for (const k of ['idle', 'walk', 'run']) { const a = this.mixer.clipAction(tpl.clips[k]); a.play(); a.setEffectiveWeight(k === 'idle' ? 1 : 0); this.actions[k] = a; }
    this.lastPos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.first = true;
    this.legYaw = 0; this.blend = { idle: 1, walk: 0, run: 0 };
    this.weapon = null; this.weaponId = null;
    this.deadT = 0; this.t = Math.random() * 10;
    this.swipeOut = []; this.swipeId = ++RIG_UID; // blade spans traced this frame; the owner hands them to FX.swipe (flushSwipes)
    this.root.userData.setWeapon = (id) => this.setWeapon(id);
    this.root.userData.anim = (st, dt, t) => this.update(st, dt);
    this.root.userData.rig = this;
  }

  // Draw the whole character k times its normal size (Duel Arena fighters): the hand reach and every offset follow,
  // and the weapon grows with the body.
  setScale(k) {
    if (!this.ok || k === this.k) return;
    this.k = k;
    this.root.scale.setScalar(k);
    this.h = this.h0 * k;
    for (const r of Object.values(this.handRest)) r.len = r.len0 * k;
    this.root.updateMatrixWorld(true);
  }

  setWeapon(id) {
    if (!this.ok || id === this.weaponId) return;
    if (this.weapon) this.root.remove(this.weapon);
    this.weaponId = id;
    this.weapon = id ? (id === 'scythe' ? makeScythe() : id === 'reaperScythe' ? makeReaperScythe() : id === 'staff' ? makeStaff() : makeWeapon(id)) : null;
    if (this.weapon) this.root.add(this.weapon);
    this.root.userData.weapon = this.weapon;
    // A sword-and-shield's shield straps onto the left forearm (SHIELD_MOUNT: where on the arm, in forearm space).
    if (this.shield) { this.shield.parent && this.shield.parent.remove(this.shield); this.shield = null; }
    const sh = this.weapon && this.weapon.userData.shield, fa = this.b && this.b.get('LeftForeArm');
    if (sh && fa) {
      this.shield = sh;
      sh.position.set(...SHIELD_MOUNT.pos).multiplyScalar(this.h / (fa.getWorldScale(new THREE.Vector3()).y || 1));
      sh.quaternion.setFromEuler(new THREE.Euler(...SHIELD_MOUNT.rot, 'YXZ'));
      sh.scale.setScalar(1 / (fa.getWorldScale(new THREE.Vector3()).y || 1));
      sh.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      fa.add(sh);
    }
  }

  // st: { speed (m/s), pitch (+down), gun, melee (0..1 swing progress, 0 = none), cast, dead, sprint }
  update(st, dt) {
    if (!this.ok) return;
    this.t += dt;
    const root = this.root;
    root.updateMatrixWorld(true);
    // Velocity in the character's own frame from position changes.
    const wp = root.getWorldPosition(new THREE.Vector3());
    if (this.first) { this.lastPos.copy(wp); this.first = false; }
    const v = wp.clone().sub(this.lastPos).divideScalar(Math.max(1e-4, dt)); v.y = 0;
    this.lastPos.copy(wp);
    if (v.length() > 30) v.set(0, 0, 0);
    this.vel.lerp(v, Math.min(1, dt * 10));
    const yaw = root.getWorldQuaternion(new THREE.Quaternion());
    const local = this.vel.clone().applyQuaternion(yaw.clone().invert());
    const speed = st.speed != null ? Math.max(st.speed, 0) : local.length();
    const moving = local.length() > 0.4;

    // --- locomotion blend ---
    const s = Math.min(speed, local.length() + 0.5);
    const tw = { idle: Math.max(0, 1 - s / 1.6), walk: Math.max(0, 1 - Math.abs(s - 2.2) / 2.2), run: THREE.MathUtils.clamp((s - 3) / 3, 0, 1) };
    if (st.dead) { tw.idle = 1; tw.walk = tw.run = 0; }
    const tot = tw.idle + tw.walk + tw.run || 1;
    const back = moving && local.z < -0.3 * local.length();
    for (const k of ['idle', 'walk', 'run']) {
      this.blend[k] += (tw[k] / tot - this.blend[k]) * Math.min(1, dt * 8);
      this.actions[k].setEffectiveWeight(this.blend[k]);
    }
    const dir = back ? -1 : 1;
    this.actions.walk.timeScale = dir * THREE.MathUtils.clamp(s / (1.5 * this.h), 0.6, 1.8);
    this.actions.run.timeScale = dir * THREE.MathUtils.clamp(s / (4.6 * this.h), 0.7, 1.5);
    if (st.dead || !dt) rewritePose(this.mixer);
    this.mixer.update(st.dead ? 0 : dt);

    // --- legs turn toward the movement, chest stays on the aim ---
    let targetLeg = 0;
    if (moving) { targetLeg = Math.atan2(local.x, local.z); if (back) targetLeg = Math.atan2(-local.x, -local.z); }
    targetLeg = THREE.MathUtils.clamp(targetLeg, -1.0, 1.0);
    this.legYaw += (targetLeg - this.legYaw) * Math.min(1, dt * 8);
    this.model.updateMatrixWorld(true);
    const B = this.b;
    const up = UP;
    const right = V(-1, 0, 0).applyQuaternion(yaw);
    const fwd = V(0, 0, 1).applyQuaternion(yaw);
    rotateWorld(B.get('Hips'), up, this.legYaw);

    // Swing / aim posture.
    const melee = this._mOut = this.firstPerson && !globalThis.__noFpHold ? this.fpHoldPhase(st.melee || 0, dt, st.fpBit || 0) : st.melee || 0; /* (first person: the weapon in your hands stops dead for two frames where the blade bites, outside critic review 4) */
    const wpn = this.weapon, wd = wpn ? wpn.userData : null;
    if (wd && wd.kind === 'melee' && wd.style === 'whip') wd.lash = melee; // drives the bullwhip cord (weapons.js ropeMesh)
    const isGun = !!(wd && wd.kind === 'gun') && st.gun !== false;
    let twist = 0;
    let swingAng = 0, thr = 0, ovh = 0;
    if (melee > 0) {
      // Wind up to the right, cut across horizontally to the left, recover.
      const e = melee < 0.28 ? -1.25 * Math.sin((melee / 0.28) * Math.PI / 2) : melee < 0.62 ? -1.25 + 2.55 * smooth((melee - 0.28) / 0.34) : 1.3 * (1 - smooth((melee - 0.62) / 0.38));
      const wide = Math.max(1, (st.arc || 0) / 146); // the blade sweeps at least as far as the hit arc
      const sty = wd && wd.style;
      if (sty === 'thrust' || sty === 'whip') {
        // Stabs and lashes go out ahead of you instead of across: draw back, then drive forward and recover.
        thr = melee < 0.28 ? -0.35 * Math.sin((melee / 0.28) * Math.PI / 2) : melee < 0.5 ? -0.35 + 1.35 * smooth((melee - 0.28) / 0.22) : 1 - smooth((melee - 0.5) / 0.5);
        swingAng = sty === 'whip' ? e * 0.5 : 0; twist = sty === 'whip' ? swingAng * 0.45 : e * 0.12;
      } else if (sty === 'smash' || sty === 'chop') {
        // Overhead: lift it high, bring it down on the target.
        ovh = THREE.MathUtils.clamp(-e * 0.95, -0.55, 1.2);
        swingAng = sty === 'chop' ? e * 0.4 : 0; twist = swingAng * 0.45;
      } else { swingAng = e * wide; twist = swingAng * 0.45; }
    }
    // Melee weapons follow their own pair of attack motions (meleemoves.js); st.move picks which one this swing is.
    let mvPose = null, mvDir = null, fistGuard = null; let lungeK = 0, sth = 0, bod = null, hipYaw = 0; let mvCur = null;
    if (MELEE_V2 && melee > 0 && wd && wd.kind === 'melee' && !wd.cane && !wd.reaper) {
      const mv = moveOf({ id: wd.id, shield: !!wd.shield, fist: !!wd.fist }, st.move);
      mvPose = samplePose(mv, melee); mvDir = strikeDir(mv); mvCur = mv; this._fpChop = mv.type === "chop" || mv.nm === "haymaker"; /* (critic review 37: the haymaker does not hang on the face either: its forearm is off the face by HIT+3) */
      if (wd.shield && mv.lunge) sth = 1; /* the thrust from behind the shield */
      twist = mvPose.az * (mv.type === 'chop' ? 0.15 : 0.45);
      if (mv.b) { /* the whole body swings (Nutty 2026-11-24): the hips lead, the chest follows, the head stays on the target */
        bod = sampleBody(mv, melee, this._bod || (this._bod = {}));
        const lead = sampleBody(mv, Math.min(1, melee + 0.06), this._bodL || (this._bodL = {}));
        const fpK = this.firstPerson ? 0.35 : 1;
        hipYaw = lead.yaw * 0.45 * fpK; twist = (bod.yaw - hipYaw) * fpK;
      }
      if (mv.lunge) lungeK = Math.max(0, Math.min(1, (mvPose.r - 1) / 0.6)); /* a fencing lunge: the body goes in behind the point */
    }
    const pitch = THREE.MathUtils.clamp(st.pitch || 0, -1.1, 1.2);
    this.pitch = pitch;
    /* Shield (Nutty 2026-11-19): the block eases up and down instead of snapping, and a parry is a short punch of the shield with the body
       leaning in behind it. st.parry = seconds since the parry landed. */
    if (!(this.firstPerson && st.parry != null && st.parry >= 0 && st.parry < 0.03)) /* (held through the two contact frames of a parry, below) */ this._bk = (this._bk || 0) + ((st.block && !(this.firstPerson && st.parry > 0.12 && st.parry < 0.85) ? 1 : 0) - (this._bk || 0)) * Math.min(1, (dt || 0.016) * 16); /* (critic review 22: after a perfect parry your guard drops aside for most of a second, so your blade is off his head and chest while he reels) */
    const parryT = st.parry != null && st.parry >= 0 ? Math.max(0, st.parry - (this.firstPerson ? 0.03 : 0)) : -1; /* (first person: your guard stays where the blow met it for two frames, the attacker's blade held on it, before it is knocked back; critic review 8) */
    const parryK = parryT < 0 ? 0 : this.firstPerson ? fpParryK(st.parry) /* (critic review 11: through the eyes the blade is jolted at once, held 2 frames and comes back over 8; it had been the same pixels from P-2 to P+9) */ : parryT < 0.36 ? Math.sin(Math.PI * Math.pow(parryT / 0.36, 0.6)) : 0;
    this._parryK = parryK;
    const spine = ['Spine', 'Spine1', 'Spine2'].map((k) => B.get(k)).filter(Boolean);
    /* Idle breathing (Nutty 2026-11-24): standing still, the chest slowly rises and falls (a slow in-breath, a longer out-breath) and the
       shoulders lift with it. */
    const still = st.dead ? 0 : Math.max(melee > 0 ? 0 : 0.35, this.blend.idle - (melee > 0 ? 1 : 0)) * (this.firstPerson ? 0.3 : 1); /* (Nutty 2026-11-28: you could barely see it: deeper, a little quicker, and it carries on at a third while moving) */
    const bc = (this.t + (this.bph || (this.bph = Math.random() * 9))) / 3.4 % 1, br = bc < 0.4 ? smooth(bc / 0.4) : 1 - smooth((bc - 0.4) / 0.6);
    const breathK = br * still;
    { const hp0 = B.get('Hips'); if (hp0 && this._hipSet) { if (hp0.position.distanceToSquared(this._hipSet) < 1e-10) hp0.position.copy(this._hipBase); this._hipSet = null; } } /* (a stride's hip drop from the last frame is taken back off if the clip did not already reset it) */
    /* Motion capture swing (third person): the body is the actor's from the clip, timed so the clip's blow lands exactly when this move's does. The wind-up is
       the last stretch of the actor's own, played a little quicker; the follow-through runs at the actor's own speed and fades back to the ready stance. On the
       move the legs keep running and the capture takes the body from the waist up. */
    let mcW = 0;
    { const pm = this._mcPrev; this._mcPrev = melee; if (melee > 0 && dt > 0) { const dm = melee - (pm < melee ? pm : 0); if (dm > 1e-4) this._mcD += (THREE.MathUtils.clamp(dt / dm, 0.25, 2) - this._mcD) * (pm < melee && pm > 0 ? 0.3 : 1); } }
    if (mvCur && this.mo && HERO_MOCAP.v && mocapReady.v && !this.firstPerson && !st.dead && !HMC_NO[wd.id] && (wd.fist ? this._mcGF : this._mcG) && this._mcGid === this.weaponId) {
      const mc = MOCAP[(HMC[wd.shield ? 'shield' : wd.twoHanded ? 'two' : 'one'])[mvCur.nm]];
      if (mc) { const hit = mvCur.hit || 0.4, D = this._mcD, pre = Math.min(mc.hit, hit * D * 2.2), /* (a quick weapon plays the actor's wind-up faster, up to about twice; quicker than that and it starts part way in) */ tc = melee < hit ? mc.hit - pre * (1 - melee / hit) : mc.hit + (melee - hit) * D;
        mcW = smooth(Math.min(1, melee / 0.1)) * (1 - smooth(Math.max(0, Math.min(1, (melee - 0.76) / 0.24))));
        const stl = Math.max(0, Math.min(1, this.blend.idle)), hips = B.get('Hips'); HMASK[0] = stl; for (let i = 14; i < 22; i++) HMASK[i] = stl;
        if (!this._hipSet) this._hipBase = (this._hipBase || new THREE.Vector3()).copy(hips.position);
        this.mo.apply(mc, tc, mcW, dt, HMASK, stl, null); this.mo.live = false;
        this._hipSet = (this._hipKeep || (this._hipKeep = new THREE.Vector3())).copy(hips.position);
        hips.updateWorldMatrix(false, true);
        bod = null; hipYaw = 0; twist = 0; }
    }
    this._mcW = mcW;
    /* Planted feet (Nutty 2026-11-25): where each foot stands before the swing moves the body is kept, and the legs are solved back onto those spots afterwards,
       so the hips can turn, sink and travel over the feet without the soles sliding. */
    let plant = null;
    if (bod && !this.firstPerson && !st.dead && B.get('LeftFoot') && B.get('RightFoot') && B.get('LeftLeg') && B.get('RightLeg') && B.get('LeftUpLeg') && B.get('RightUpLeg')) {
      plant = this._plant || (this._plant = { L: [V(), new THREE.Quaternion()], R: [V(), new THREE.Quaternion()] });
      for (const k of ['Left', 'Right']) { const f = B.get(k + 'Foot'); f.getWorldPosition(plant[k[0]][0]); f.getWorldQuaternion(plant[k[0]][1]); }
    }
    if (hipYaw) { rotateWorld(B.get('Hips'), up, hipYaw); if (!plant) for (const lg of ['LeftUpLeg', 'RightUpLeg']) if (B.get(lg)) rotateWorld(B.get(lg), up, -hipYaw); } /* the hips turn into the swing; the feet stay planted */
    /* Weight (Nutty 2026-11-28: "too stiff, move like a parkour game"): the body leans into speeding up and sits back when stopping, banks
       into turns and sidesteps, tucks its knees in the air and sinks into its legs on landing. */
    let wF = 0, wS = 0, airK = 0, landK = 0;
    if (!this.firstPerson && !st.dead && dt > 0) {
      const lv = this._lv || (this._lv = local.clone()), ax = (local.x - lv.x) / dt, az = (local.z - lv.z) / dt; lv.copy(local);
      const yn = Math.atan2(fwd.x, fwd.z), yr = this._ywp === undefined ? 0 : Math.atan2(Math.sin(yn - this._ywp), Math.cos(yn - this._ywp)) / dt; this._ywp = yn;
      const e = Math.min(1, dt * 7), C = THREE.MathUtils.clamp, mv = melee > 0 ? 0.3 : 1;
      this._wF = (this._wF || 0) + (C(az * 0.014 + (st.sprint ? 0.09 : 0) + Math.max(0, local.z) * 0.009, -0.17, 0.26) * mv - (this._wF || 0)) * e;
      this._wS = (this._wS || 0) + (C(-(ax * 0.014 + yr * 0.03 * Math.min(1, speed / 4) + local.x * 0.012), -0.2, 0.2) * mv - (this._wS || 0)) * e;
      this._air = (this._air || 0) + ((st.air ? 1 : 0) - (this._air || 0)) * Math.min(1, dt * 10);
      wF = this._wF; wS = this._wS; airK = this._air;
      if (st.land != null && st.land >= 0 && st.land < 0.34) landK = Math.sin(Math.PI * Math.pow(st.land / 0.34, 0.55)) * (st.landK || 0.6);
      const hips = B.get('Hips'), UL = B.get('LeftUpLeg'), UR = B.get('RightUpLeg'), LL = B.get('LeftLeg'), LR = B.get('RightLeg');
      if (hips && UL && UR && LL && LR) {
        rotateWorld(hips, right, -wF * 0.35); rotateWorld(hips, fwd, wS * 0.35);
        { /* standing: the feet come in under the hips and the weight rests on one leg, shifting slowly from side to side, the free knee soft (Nutty 2026-11-29: "fix the broad legged stance ... extremely stiff") */
          const SK = globalThis.__stance || [0.115, 0.08, 0.2, 0.35], tgt = (this.blend.idle || 0) * (1 - airK) * (melee > 0 || st.block ? 0.5 : 1); this._stK = (this._stK || 0) + (tgt - (this._stK || 0)) * Math.min(1, dt * 5);
          const k = this._stK, a = -SK[0] * k, ws = 0.45 + 0.55 * Math.sin(this.t * SK[3] + (this.ph || 0)), /* (the weight sits mostly on one hip, rocking over to the other now and then) */ LF = B.get('LeftFoot'), RF = B.get('RightFoot');
          if (k > 0.01) { rotateWorld(UL, fwd, a); rotateWorld(UR, fwd, -a); if (LF) rotateWorld(LF, fwd, -a); if (RF) rotateWorld(RF, fwd, a);
            rotateWorld(hips, fwd, ws * SK[1] * k); rotateWorld(UL, fwd, -ws * SK[1] * k); rotateWorld(UR, fwd, -ws * SK[1] * k);
            /* both knees soft (about 12 degrees, the hips sinking to match), the free one more, so the stance is never locked straight or mirror-even (critic rule 13) */
            const kb0 = 0.2 * k, ps0 = hips.parent.getWorldScale(new THREE.Vector3()).y || 1; hips.position.y -= 0.9 * this.h * (1 - Math.cos(kb0)) / ps0;
            for (const [u, l, f] of [[UL, LL, LF], [UR, LR, RF]]) { rotateWorld(u, right, kb0); rotateWorld(l, right, -2 * kb0); if (f) rotateWorld(f, right, kb0); }
            const fl = ws > 0 ? [UL, LL, LF] : [UR, LR, RF], kb = Math.abs(ws) * SK[2] * k; rotateWorld(fl[0], right, kb); rotateWorld(fl[1], right, -2 * kb); if (fl[2]) rotateWorld(fl[2], right, kb); } }
        if (airK > 0.02) { const tuck = airK * C(0.55 + (st.vy || 0) * 0.07, 0.25, 1); rotateWorld(UL, right, 0.75 * tuck); rotateWorld(LL, right, -1.1 * tuck); rotateWorld(UR, right, 0.2 * tuck); rotateWorld(LR, right, -0.7 * tuck); }
        if (landK > 0.01) { /* the hips drop and both knees take the weight, feet staying where they landed */
          const d = 0.11 * this.h * landK, a = Math.acos(Math.max(0.2, 1 - d / (0.5 * this.h))), ps = hips.parent.getWorldScale(new THREE.Vector3()).y || 1;
          hips.position.y -= d / ps;
          for (const [u, l, f] of [[UL, LL, B.get('LeftFoot')], [UR, LR, B.get('RightFoot')]]) { rotateWorld(u, right, a); rotateWorld(l, right, -2 * a); if (f) rotateWorld(f, right, a); }
        }
      }
    }
    for (const sb of spine) {
      if (wF || wS) { rotateWorld(sb, right, -(wF * 0.65 + landK * 0.2) / spine.length); rotateWorld(sb, fwd, wS * 0.65 / spine.length); }
      rotateWorld(sb, up, (-this.legYaw + twist) / spine.length);
      if (bod && !this.firstPerson) { rotateWorld(sb, right, -bod.lean / spine.length); rotateWorld(sb, fwd, bod.bend / spine.length); } /* leaning back to load, crunching into the blow, bending to the side */
      if (breathK) rotateWorld(sb, right, breathK * 0.13 / spine.length);
      rotateWorld(sb, right, -(isGun || melee > 0 ? pitch * 0.7 : pitch * 0.35) / spine.length);
      if (lungeK) { rotateWorld(sb, right, -lungeK * 0.3 / spine.length); } /* leaning in, sword shoulder leading */
      if (!this.firstPerson && (this._bk > 0.01 || parryK)) rotateWorld(sb, right, -(this._bk * 0.08 + parryK * 0.3) / spine.length); /* braced behind the shield; a parry leans right in */
    }
    if (this.firstPerson) lungeK = 0;
    this._sth = (this._sth || 0) + (sth - (this._sth || 0)) * Math.min(1, (dt || 0.016) * 14);
    this._lunge = lungeK;
    if (lungeK) { /* the lunge's legs: front knee bent over the foot, back leg straight, hips low */
      rotateWorld(B.get('RightUpLeg'), right, lungeK * 0.96); rotateWorld(B.get('RightLeg'), right, -lungeK * 0.96);
      rotateWorld(B.get('LeftUpLeg'), right, -lungeK * 0.66); rotateWorld(B.get('LeftFoot'), right, lungeK * 0.5);
    }
    if (B.get('Neck')) rotateWorld(B.get('Neck'), right, -pitch * 0.15);
    if (B.get('Head')) rotateWorld(B.get('Head'), right, -pitch * 0.15);
    if (bod && !this.firstPerson) { /* the eyes stay on the target while the body coils and uncoils under them */
      for (const hb of ['Neck', 'Head']) if (B.get(hb)) { rotateWorld(B.get(hb), up, -bod.yaw * 0.28); rotateWorld(B.get(hb), right, bod.lean * 0.3); }
      /* The free arm is a counterweight (Nutty 2026-11-25: move like an actor): it lags behind the turning shoulders instead of being carried round like a plank,
         swings back as the body crunches forward, and the elbow folds and lifts away from the ribs with the effort of the swing. */
      if (wd && !wd.support && !wd.shield && !wd.fist && !wd.cane && !wd.reaper && B.get('LeftArm') && B.get('LeftForeArm')) {
        const e = Math.min(1, Math.abs(bod.yaw) * 0.9 + Math.abs(bod.step) * 0.35), la = B.get('LeftArm'), lf = B.get('LeftForeArm');
        rotateWorld(la, up, -bod.yaw * 0.42); rotateWorld(la, right, -bod.lean * 0.7 + e * 0.12); rotateWorld(la, fwd, e * 0.24);
        rotateWorld(lf, right, e * 0.75); rotateWorld(lf, up, -bod.yaw * 0.2);
      }
      const stp = bod.step; /* a foot steps in under the strike: + the left foot, - the right; the front knee bends, the back leg straightens */
      const fl = stp > 0 ? 'Left' : 'Right', bl = stp > 0 ? 'Right' : 'Left', a = Math.abs(stp) * (0.4 + 0.6 * this.blend.idle);
      if (plant) {
        /* a real stride on planted feet: the front foot lifts, travels and lands flat ahead; the back foot stays where it stood and only its heel comes up;
           the hips sink and travel forward over the front foot, so the weight goes into the blow */
        const hips = B.get('Hips'), H = this.h, air = Math.sin(Math.PI * Math.min(1, a)) * (a < 0.98 ? 1 : 0);
        const tF = _pl[0].copy(plant[fl[0]][0]).addScaledVector(fwd, a * 0.3 * H); tF.y += air * 0.05 * H;
        const tB = _pl[1].copy(plant[bl[0]][0]).addScaledVector(fwd, a * 0.03 * H); tB.y += a * 0.04 * H;
        hips.updateWorldMatrix(true, true);
        const hw = hips.getWorldPosition(_pl[2]); hw.addScaledVector(fwd, a * 0.15 * H); hw.y -= a * 0.035 * H;
        const setHips = () => { if (!this._hipSet) this._hipBase = (this._hipBase || new THREE.Vector3()).copy(hips.position); hips.position.copy(hips.parent.worldToLocal(_pl[3].copy(hw))); hips.updateWorldMatrix(false, true); this._hipSet = (this._hipKeep || (this._hipKeep = new THREE.Vector3())).copy(hips.position); };
        setHips();
        /* the hips come down as far as the longer reach needs (a leg never has to stretch past its own length) */
        let drop = 0;
        for (const [sd, t] of [[fl, tF], [bl, tB]]) { const p = B.get(sd + 'UpLeg').getWorldPosition(_pl[4]), kn = B.get(sd + 'Leg').getWorldPosition(_pl[5]), an = B.get(sd + 'Foot').getWorldPosition(_pl[6]);
          const L = (p.distanceTo(kn) + kn.distanceTo(an)) * 0.985, dh2 = (p.x - t.x) ** 2 + (p.z - t.z) ** 2; drop = Math.max(drop, (p.y - t.y) - Math.sqrt(Math.max(1e-4, L * L - dh2))); }
        if (drop > 1e-4) { hw.y -= drop; setHips(); }
        for (const [sd, t, front] of [[fl, tF, 1], [bl, tB, 0]]) { const up2 = B.get(sd + 'UpLeg'), lg = B.get(sd + 'Leg'), ft = B.get(sd + 'Foot');
          const pole = lg.getWorldPosition(_pl[4]).addScaledVector(fwd, 0.6 * H).addScaledVector(right, (sd === 'Left' ? -1 : 1) * 0.1 * H);
          twoBoneIK(up2, lg, ft, t, pole);
          setWorldQuat(ft, _plq.copy(plant[sd[0]][1])); /* the sole keeps facing the way it stood */
          if (front) rotateWorld(ft, right, -air * 0.22); else rotateWorld(ft, right, a * 0.34); /* toes up through the step; the back heel peels off the ground */
        }
      } else if (a > 0.01 && B.get(fl + 'UpLeg') && B.get('LeftFoot') && B.get('RightFoot')) {
        const hips = B.get('Hips'), fy = (n) => B.get(n).getWorldPosition(_stp).y; hips.updateWorldMatrix(true, true); const y0 = [fy('LeftFoot'), fy('RightFoot')];
        rotateWorld(B.get(fl + 'UpLeg'), right, a * 0.74); rotateWorld(B.get(fl + 'Leg'), right, -a * 0.92); rotateWorld(B.get(fl + 'Foot'), right, a * 0.18);
        rotateWorld(B.get(bl + 'UpLeg'), right, -a * 0.42); rotateWorld(B.get(bl + 'Leg'), right, -a * 0.22); rotateWorld(B.get(bl + 'Foot'), right, a * 0.36);
        hips.updateWorldMatrix(true, true); const rise = Math.min(fy('LeftFoot') - y0[0], fy('RightFoot') - y0[1]);
        const hw = hips.getWorldPosition(new THREE.Vector3()); hw.y -= Math.max(0, rise); hw.addScaledVector(fwd, a * 0.09 * this.h);
        this._hipBase = (this._hipBase || new THREE.Vector3()).copy(hips.position); hips.position.copy(hips.parent.worldToLocal(hw)); hips.updateWorldMatrix(false, true); this._hipSet = (this._hipKeep || (this._hipKeep = new THREE.Vector3())).copy(hips.position);
      }
    }
    if (breathK) { /* shoulders lift a little with each breath, the head stays level */
      for (const [sd, sg] of [['Left', 1], ['Right', -1]]) { const sh = B.get(sd + 'Shoulder'); if (sh) rotateWorld(sh, fwd, sg * breathK * 0.1); }
      if (B.get('Head')) rotateWorld(B.get('Head'), right, -breathK * 0.09);
    }

    { /* the free arm swings against the stride on the move, forward as the right foot goes forward, elbow bent (critic rule 14) */
      const wdA = wd, lfb = B.get('LeftFoot'), rfb = B.get('RightFoot'), la = B.get('LeftArm'), lfa = B.get('LeftForeArm'), mvK = Math.min(1, (this.blend.run || 0) + (this.blend.walk || 0) * 0.6);
      if (!this.firstPerson && !st.dead && wdA && wdA.kind === 'melee' && !wdA.twoHanded && !wdA.shield && !wdA.fist && !st.cast && !(st.melee > 0) && lfb && rfb && la && lfa && mvK > 0.02) {
        const fw3 = fwd, fd = THREE.MathUtils.clamp(rfb.getWorldPosition(new THREE.Vector3()).sub(lfb.getWorldPosition(new THREE.Vector3())).dot(fw3) / (this.h || 1), -0.7, 0.7);
        rotateWorld(la, right, fd * 1.1 * mvK); rotateWorld(lfa, right, (0.5 + Math.max(0, fd) * 0.6) * mvK); }
    }
    // Heavy builds carry the free arm away from the lats, slightly forward with a soft elbow.
    const ap = this.def.armPose;
    if (ap && !st.dead) {
      for (const [sd, sg] of [['Left', 1], ['Right', -1]]) {
        const a = B.get(sd + 'Arm'), fa = B.get(sd + 'ForeArm');
        if (!a || !fa) continue;
        rotateWorld(a, fwd, sg * ap.out);
        rotateWorld(a, right, ap.fwd);
        rotateWorld(fa, right, ap.bend);
      }
    }

    // --- weapon placement and arms --- (Laser Vision holds nothing: the arms stay free)
    if (wpn && !st.dead && !wd.eyes) {
      const ls = B.get('LeftArm').getWorldPosition(new THREE.Vector3()), rs = B.get('RightArm').getWorldPosition(new THREE.Vector3());
      const sc = ls.clone().add(rs).multiplyScalar(0.5);
      const h = this.h;
      const aimQ = yaw.clone().multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), pitch));
      let gp, gq, reaperL = 0;
      if (wd.bow && isGun) {
        // Archery (Nutty 2026-11-05: the bow used to shove forward on the draw). The bow arm reaches out toward the aim
        // and stays put; the string hand (the weapon origin = the nock) starts at the bow and pulls back to the cheek
        // as the draw builds. wd.support is the grip in weapon space, which bowDraw slides forward with the draw, so
        // placing the grip and backing the origin off from it puts the nock exactly where the draw says.
        const fp = this.firstPerson, K = this.k;
        const headP = fp ? this.eyeWorld() : B.get('Head').getWorldPosition(new THREE.Vector3());
        const bobY = moving ? Math.sin(this.t * (st.sprint ? 13 : 9)) * (st.sprint ? 0.012 : 0.005) : 0;
        // First person (Nutty 2026-11-05): hands swapped, the bow in the right hand out to the right, the left hand draws.
        const reach = fp ? V(-0.11, -0.19 + bobY, 0.62).multiplyScalar(K) : V(-0.03, -0.07, 0.6).multiplyScalar(h);
        gq = aimQ.clone().multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), fp ? 0.3 : -0.05)); // a slight cant, like a real archer
        const grip = headP.clone().add(reach.applyQuaternion(aimQ));
        gp = grip.clone().sub(wd.support.clone().applyQuaternion(gq));
      } else if (this.firstPerson) {
        // First person: the weapon lives in the camera's frame, arms reach for it.
        this._fpShK = 0; this._fpLk = 0; this._fpW = 0; this._fpLW = 0; this._fpX = null;
        const eye = this.eyeWorld();
        let bob = moving ? Math.sin(this.t * (st.sprint ? 13 : 9)) * (st.sprint ? 0.014 : 0.007) : Math.sin(this.t * 1.6) * 0.002;
        let bobX = moving ? Math.cos(this.t * (st.sprint ? 6.5 : 4.5)) * 0.008 : 0;
        { /* the weapon trails the look a touch and settles back (first person only, Nutty 2026-11-30): turn right and it lags to the left, look up and it dips */
          const f = V(0, 0, 1).applyQuaternion(aimQ), yw = Math.atan2(f.x, f.z), pt = Math.asin(Math.max(-1, Math.min(1, f.y))), S = this._sw || (this._sw = { y: yw, p: pt, x: 0, z: 0 });
          let dy = yw - S.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); const dp = pt - S.p; S.y = yw; S.p = pt;
          const ad = 1 - (st.ads || 0), kd = Math.min(1, dt * 9);
          const iv = dt > 1e-4 ? 1 / dt : 0; S.x += (Math.max(-0.03, Math.min(0.03, -dy * iv * 0.008)) - S.x) * kd; S.z += (Math.max(-0.02, Math.min(0.02, -dp * iv * 0.006)) - S.z) * kd; /* (eye space +x is the left of the view: turning left (yaw up) leaves the weapon to the right) */
          if (dt > 0 && ad > 0.01) { bobX += S.x * ad; } }
        bob += (this._sw ? this._sw.z : 0) * (1 - (st.ads || 0));
        const K = this.k; // a duel-sized fighter holds its (equally enlarged) weapon proportionally further out
        if (isGun) {
          // Fist weapons: both wrists up ahead of you. Pulse Cannon: braced low on the right shoulder, barrel out in front.
          const off = wd.fist ? V(0, -0.21 + bob, 0.44) : wd.shoulder ? V(-0.29 + bobX, -0.34 + bob, 0.32) : wd.pistol ? V(-0.13 + bobX, -0.16 + bob, 0.45) : V(-0.16 + bobX, -0.19 + bob, 0.4);
          // Aiming down the sights: the GUN comes up to the eye (the camera never leaves the head, so it can't end up
          // inside the body). The sight line sits adsUp above the barrel's axis; the muzzle ends adsBack ahead of the eye.
          const ads = st.ads || 0;
          if (ads > 0.001 && !wd.fist && !wd.shoulder && wd.muzzle) {
            const e = ads * ads * (3 - 2 * ads), mz = wd.muzzle;
            if (st.scope && wd.eyepiece === undefined) wd.eyepiece = findEyepiece(wpn);
            const ep = st.scope ? wd.eyepiece : null;
            // A scope: the eye goes to its eye relief behind the ocular lens. Open sights: behind the rear sight.
            // Open sights and red dots: the eye sits exactly on the gun's own sight line (weapons.js sightOf), so the shot
            // lands where the sights line up. A gun with no sights: a little above the barrel.
            const sl = wd.sight;
            const sight = ep ? V(-ep.p.x, -ep.p.y, eyeRelief(ep) + CAM_LEAD - ep.p.z) : sl ? V(-sl.x, -sl.y, (st.adsBack ?? 0.78) + 0.16 - mz.z) : V(-mz.x, -(mz.y + (st.adsUp ?? 0.075)), (st.adsBack ?? 0.78) + 0.16 - mz.z);
            if (wd.pistol && !ep && globalThis.__pADS) sight.add(V(__pADS[0], __pADS[1], __pADS[2])); /* (Nutty 2026-12-01: a pistol aims like every other gun. The eye sits on its own sight line and the front sight is on the crosshair; it used to be held 2 cm out and 10 cm nearer, pitched 12.6 degrees down and turned 8.6 degrees in, its sights 5-12% of the view above the crosshair) */ /* (critic pass 2: the rear sight on the crosshair within 3% of the screen) */ /* a pistol is held a hair low and out, the eye just over the slide: its top and rear sight show, not a thin black bar on the crosshair (critic rule 10) */
            off.lerp(sight, e);
          }
          const rk = (st.recoil || 0) * (1 - 0.8 * (st.ads || 0));
          if (st.recoil) { off.z -= (wd.shoulder ? 0.02 : 0.05) * st.recoil * (1 - 0.5 * (st.ads || 0)); off.y += 0.012 * rk; }
          if (wd.pistol && !wd.fist && !wd.shoulder) { const hk = 1 - (st.ads || 0); off.x -= 0.035 * hk; off.y -= 0.012 * hk; }
          gp = eye.clone().add(off.multiplyScalar(K).applyQuaternion(aimQ));
          gq = aimQ.clone();
          if (wd.pistol && !wd.fist && !wd.shoulder && !st.reload) { const hk = 1 - (st.ads || 0), ak = 1 - hk; gq.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler((globalThis.__pADS ? __pADS[3] : 0) * ak, 0.09 * hk + (globalThis.__pADS ? __pADS[4] : 0) * ak, -0.12 * hk - (globalThis.__pADS ? __pADS[5] : 0) * ak, 'YXZ'))); } /* (at the hip: muzzle a little in toward the middle, the slide canted to show its side) */
          if (st.recoil) gq.multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), (wd.shoulder ? -0.03 : -0.1) * rk));
          const special = wd.fist || wd.shoulder;
          if (st.reload) {
            if (wd.shoulder) gp.add(V(0, -0.03, -0.03).applyQuaternion(aimQ)); // recharging: the cannon sags a little
            else if (wd.fist) { gq.multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), 0.55)); gp.add(V(0, 0.03, -0.05).applyQuaternion(aimQ)); }
            else { gq.multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), -0.6)).multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), 0.45)); gp.add(V(0.03, -0.06, -0.04).applyQuaternion(aimQ)); }
          }
          if (st.sprint && !st.reload) {
            if (special) gp.add(V(0, -0.05, -0.03).applyQuaternion(aimQ));
            else { gq = aimQ.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.35, 0.45, 0.2, 'YXZ'))); gp = eye.clone().add(V(-0.13 + bobX, -0.23 + bob, 0.34).multiplyScalar(K).applyQuaternion(aimQ)); }
          }
        } else {
          const twoH = wd.twoHanded;
          if (wd.cane) {
            // Zombie Staff: planted upright at the right of the view like a walking stick; the slam lifts it overhead and drives it down.
            const L = caneLift(melee);
            gp = eye.clone().add(V(-0.3 + bobX, -0.7 + bob + L * 0.6, 0.52).multiplyScalar(K).applyQuaternion(yaw));
            gq = yaw.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2 + 0.1 - L * 0.12, -0.08, 0, 'YXZ')));
          } else if (mvPose && mvCur && (mvCur.fp || (mvCur.fpw && mvCur.fpw[wd.id])) && !wd.fist) { /* (a move may draw only one weapon this way: the chainsaw's fpw) */
            /* First person, the Dying Light way (Nutty 2026-11-24): the hand is drawn back to the edge of the view with the blade laid back
               out of sight, then the whole blade is dragged across the middle of the screen and out of the far bottom corner (meleemoves.js
               FPK). The ready stance is blended in and out at the ends, so it leaves from and comes home to wherever this weapon is carried. */
            const hold = wd.shield ? '' : !twoH ? '1' : wd.support && wd.support.z > 0.05 ? 'H' : '', F = sampleFP(mvCur, melee, this._fpk || (this._fpk = {}), hold, wd.id), sm = THREE.MathUtils.smoothstep, X0 = (mvCur.fpwX && (mvCur.fpwX[wd.id] || mvCur.fpwX['@' + hold])) || null, bI = (X0 && X0.bi) || mvCur.fpBi || [0.2, 0.76, 0.96], w = sm(melee, 0, bI[0]) * (1 - sm(melee, bI[1], bI[2])); /* (bi: where the ready stance hands over to the keys and back; a move keyed off screen early, critic review 7, takes over sooner) */ /* (the ready stance flows into the wind-up and back out of the follow-through: no snap at either end) */ this._fpShK = w * (mvCur.fpSh || 0); this._fpW = w; const X = this._fpX = X0; this._fpLW = X && X.from ? w * sm(melee, X.from[0], X.from[1]) : w; this._fpLk = twoH ? w * ((X && X.ls) ?? mvCur.fpLs ?? 0) : 0; /* (from: [start, end] of the stretch of the swing where that wrist is freed, eased in) */ /* (fpwX[weapon]: that weapon's own edge facing (fe), wrist limit (lim) and roll (roll: 0 holds the edge where fe puts it, 1 lets the fist roll it as it likes) through this move, meleemoves.js) */
            const mzR = wpn && wpn.userData.muzzle, rch = mzR ? (mzR.z ?? mzR[2] ?? 0.9) : 0.9, kz = (F.z + (twoH ? 0.26 : Math.min(0.22, Math.max(0, (rch - 0.55) * 0.45)))) / Math.max(0.2, F.z); /* (two hands are held further out along the same line of sight, so a two-hander lands on the same spot of the screen as a one-hander: one set of keys draws both; a long one-handed blade such as the machete is held a little further out too, so its tip stays in view, outside critic review 3) */ const sx = wd.shield ? 0.1 + F.x * 0.62 : F.x * kz; /* (two hands travel nearly as far across the view as one: outside critic 2026-11-30, the grip must cross a third of the screen) */ /* (a shield arm keeps the left of the view; two hands cannot go as far out to the side) */
            const R0 = globalThis.__fpR || FP_REST, p0 = wd.shield ? V(-0.3, -0.36, 0.4) : V(R0.p[0], R0.p[1] + (twoH ? FP_LIFT2 : 0), R0.p[2]) /* (the same two-hand lift as the ready stance, so the swing comes home to it with no drop: the off hand stays in view through the recovery, critic review 3) */, q0 = wd.shield ? new THREE.Quaternion().setFromEuler(new THREE.Euler(...(globalThis.__fpShE || FP_SHE), 'YXZ')) : new THREE.Quaternion().setFromEuler(new THREE.Euler(R0.e[0], R0.e[1], R0.e[2], 'YXZ')); if (NEWGRIP(wd, isGun)) q0.multiply(_edgeFP);
            const sy = F.y * kz; const hp = p0.lerp(V(-sx, sy, F.z * kz), w); /* (a two-hander a little higher than before so the lower hand stays in view: critic 2026-11-30) */ /* (both fists on one haft put the near forearm against the lens: a two-hander is held further out and a shade lower, so the swing is seen and not worn) */ hp.x += bobX * (1 - w); hp.y += bob * (1 - w);
            { const L = hp.length(), mn = twoH ? 0.54 : wd.shield ? 0.46 : 0.44; if (L > 1e-4 && L < mn) hp.multiplyScalar(mn / L); } /* (the wind-up draws the fist back toward the head: held no nearer than this, a forearm can never be pressed against the lens) */
            gp = eye.clone().add(hp.multiplyScalar(K).applyQuaternion(aimQ));
            const bz = V(-F.bx, F.by, F.bz).normalize(), fe = (this._fpX && this._fpX.fe) || mvCur.fe, bx = V(-fe[0], fe[1], fe[2]); bx.addScaledVector(bz, -bx.dot(bz)).normalize();
            const qk = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(bx, new THREE.Vector3().crossVectors(bz, bx), bz));
            if (wd.shield && !globalThis.__oldShB) { /* (the sword behind a shield leaves its rest, laid across the bottom of the view, by turning its point straight round to the swing's line and only then rolling the edge: a quaternion slerp between the two crossed hemispheres part-way and flipped the blade 65 degrees in one frame, outside critic review 4) */
              const d0 = V(0, 0, 1).applyQuaternion(q0), x0 = V(1, 0, 0).applyQuaternion(q0), qa = new THREE.Quaternion().setFromUnitVectors(d0, bz), qw = new THREE.Quaternion().slerp(qa, w);
              const dz = d0.applyQuaternion(qw), dx = x0.applyQuaternion(qw), bp = bx.clone().addScaledVector(dz, -bx.dot(dz)); if (bp.lengthSq() > 1e-8) { bp.normalize(); dx.applyAxisAngle(dz, Math.atan2(new THREE.Vector3().crossVectors(dx, bp).dot(dz), dx.dot(bp)) * w); } /* (the edge rolls round to the key's by the shorter way, a share at a time) */
              gq = aimQ.clone().multiply(new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(dx, new THREE.Vector3().crossVectors(dz, dx), dz)));
            } else gq = aimQ.clone().multiply(q0.slerp(qk, w));
          } else if (mvPose) {
            this._fpShK = THREE.MathUtils.smoothstep(melee, 0, 0.15) * (1 - THREE.MathUtils.smoothstep(melee, 0.8, 1)) * (mvCur && mvCur.fpSh || 0);
            const pivot = eye.clone().add(V(0, -0.15, 0.16).multiplyScalar(K).applyQuaternion(aimQ));
            // squeezed so the whole swing stays in the first-person view (downward strikes most of all: the camera can't see your feet)
            const p2 = { az: mvPose.az * 0.6, el: mvPose.el >= 0 ? mvPose.el * 0.6 : mvPose.el * 0.28, r: mvPose.r };
            const ca = Math.cos(p2.az), ce = Math.cos(p2.el);
            const radial = V(Math.sin(p2.az) * ce, Math.sin(p2.el), ca * ce).normalize().applyQuaternion(aimQ);
            gp = pivot.clone().addScaledVector(radial, (wd.fist ? 0.36 : twoH ? 0.42 : 0.48) * p2.r * K);
            gq = wd.fist ? fistBasis(p2, aimQ) : moveBasis(p2, mvDir, aimQ);
            if (mvPose.tilt && !wd.fist) gq.multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), -mvPose.tilt * 0.55)); /* the wrist: cocked back, then the tip whips through */
            if (sth) gp.add(V(-0.17, -0.05, 0).multiplyScalar(K).applyQuaternion(aimQ)); /* past the shield's edge, not through it */
            if (wd.fist) { const FG = wd.id === 'bare' ? globalThis.__fistG || [-0.15, 0.46, -0.45] : [-0.3, 0.4, -0.12]; const gIn = mvCur && mvCur.guardIn && melee > 0 ? THREE.MathUtils.smoothstep(melee, 0.15, 0.45) * (1 - THREE.MathUtils.smoothstep(melee, 0.8, 0.95)) : 0; /* (the haymaker: the guard fist pulls in to the chin as the other swings, critic review 18) */ fistGuard = { p: eye.clone().add(V(-0.07 * gIn, FG[0] + bob + 0.07 * gIn, FG[1] + 0.02 * gIn).multiplyScalar(K).applyQuaternion(aimQ)), q: aimQ.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(FG[2], 0, 0, 'YXZ'))) };
              { const sm2 = THREE.MathUtils.smoothstep, gw = Math.max(1 - sm2(melee, 0, 0.12), sm2(melee, 0.8, 1)); if (gw > 0.001) { gp.lerp(fistGuard.p, gw); gq.slerp(fistGuard.q, gw); } } /* the punching fist leaves from and comes home to the guard, no snap on the last frame (critic 2026-11-30) */ }
          } else if (melee > 0) {
            const pivot = eye.clone().add(V(0, -0.24, 0.02).multiplyScalar(K).applyQuaternion(aimQ));
            const a = swingAng * 0.75;
            const radial = V(Math.sin(a) * Math.cos(ovh), -0.12 + Math.sin(ovh), Math.cos(a) * Math.cos(ovh)).normalize().applyQuaternion(aimQ);
            gp = pivot.clone().addScaledVector(radial, ((wd.fist ? 0.36 : twoH ? 0.42 : 0.48) + thr * 0.5) * K);
            const yAxis = V(0, 1, 0).applyQuaternion(aimQ);
            gq = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(yAxis, radial).normalize(), yAxis, radial));
            gq.multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -0.2));
          } else {
            if (wd.fist) {
              // Both fists up and forward, blades pointing out ahead.
              const bareG = wd.id === 'bare' && !st.sprint, FG = globalThis.__fistG || [-0.15, 0.46, -0.45]; /* bare hands: both fists up in front of the chin, knuckles tipped up, forearms rising from the bottom of the view */
              const fbk = st.sprint ? 0 : (this._bk || 0); /* guarding: both fists come up in front of the face */
              gp = eye.clone().add(V(0, (st.sprint ? -0.42 : bareG ? FG[0] : -0.3) + bob + 0.13 * fbk, (st.sprint ? 0.34 : bareG ? FG[1] : 0.4) - 0.05 * fbk).multiplyScalar(K).applyQuaternion(aimQ));
              gq = aimQ.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(st.sprint ? 0.25 : bareG ? FG[2] : -0.12, 0, 0, 'YXZ')));
            } else {
            const R0 = globalThis.__fpR || FP_REST; gp = eye.clone().add(V(R0.p[0] + bobX, R0.p[1] + bob + (twoH ? FP_LIFT2 : 0), R0.p[2]).multiplyScalar(K).applyQuaternion(aimQ)); /* (a two-hander rests a little higher: the lower hand in view) */
            gq = aimQ.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(R0.e[0], R0.e[1], R0.e[2], 'YXZ')));
            const ng = NEWGRIP(wd, isGun); if (ng && !wd.shield) gq.multiply(_edgeFP);
            if (wd.shield) { /* held low on the right with the blade turned across to the side, clear of the shield (Nutty 2026-11-19) */
              const b = this._bk || 0;
              gp = eye.clone().add(V(-0.3 + bobX - 0.04 * b, -0.36 + bob - 0.03 * b, 0.4 - 0.06 * b).multiplyScalar(K).applyQuaternion(aimQ));
              const E = globalThis.__fpShE || FP_SHE; gq = aimQ.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(E[0], E[1] - 0.5 * b, E[2] + 0.3 * b, 'YXZ')));
              if (ng) gq.multiply(_edgeFP);
            }
            if (!wd.shield && (this._bk || 0) > 0.01) { /* guard (Nutty 2026-11-30, every melee weapon on the aim button): the weapon comes up across the view, hilt low on the right, the blade rising to the upper left, the edge toward the enemy; __fpG tunes it [x, y, z, pitch, yaw, roll] */
              const b = this._bk, s = b * b * (3 - 2 * b), G = globalThis.__fpG2 || (twoH ? FP_GUARD2 : FP_GUARD1); /* (outside critic review 4: the guard must not read as the ready stance. The weapon is raised high and laid across the view, hilt up on the right at about (75%, 30%) of the screen, the blade sloping down to the left to about (30%, 55%), some 35 degrees, the edge turned up to meet the blow) */
              gp.lerp(eye.clone().add(V(-G[0] + bobX * 0.3, G[1] + bob * 0.3, G[2]).multiplyScalar(K).applyQuaternion(aimQ)), s);
              const gz = V(-G[3], G[4], G[5]).normalize(), gx = V(-G[6], G[7], G[8]); gx.addScaledVector(gz, -gx.dot(gz)).normalize();
              const qg = aimQ.clone().multiply(new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(gx, new THREE.Vector3().crossVectors(gz, gx), gz))); gq.slerp(qg, s);
              const pk = this._parryK || 0; if (Math.abs(pk) > 0.005) { gq.premultiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1).applyQuaternion(aimQ), 0.21 * pk)); gp.add(V(-0.12 * pk, 0.016 * pk, -0.025 * pk).multiplyScalar(K).applyQuaternion(aimQ)); } /* (6 degrees and about 3% of the view toward the right, critic review 11) */ /* a parry knocks your blade back about 7 degrees and two fingers toward you (it was 17 degrees and a hand's width: with the guard fully up the sword swelled across the right of the view, critic review 9) */ }
            { const pt = st.parry, lw = this.firstPerson && pt != null && pt > 0.1 && pt < 0.95 && !(melee > 0) ? THREE.MathUtils.smoothstep(pt, 0.08, 0.55) * (1 - THREE.MathUtils.smoothstep(pt, 0.8, 0.95)) : 0; if (lw > 0.001) { gp.add(V(-0.22 * lw, (globalThis.__lwY ?? 0) * lw /* (critic review 48: no drop after a parry; at -0.15 only the guard and a stub of the blade showed from P+21 to P+48, now 43% of it) */, 0.05 * lw).multiplyScalar(K).applyQuaternion(aimQ)); gq.slerp(aimQ.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(...(globalThis.__lwE || [0, 0.3, -2.5]) /* (round 50: turned about the line of sight, point down and to the left across his legs: the old turn, point down and away, hid the blade behind your fist from P+21 and swung it through the line of sight on the way) */, 'YXZ'))), lw); } } /* (critic review 47: half as far down, 0.15 m, so some of the blade stays in view from P to P+48) */ /* (critic review 23: after a perfect parry your weapon drops low and to the right, point down and away, so it never crosses his head or shoulders while he reels) */
            if (st.sprint) { gq = aimQ.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.3, 0.2, 0.5, 'YXZ'))); if (ng) gq.multiply(_edgeFP); }
            }
          }
        }
      } else if (isGun) {
        const pistol = wd.pistol, special = wd.fist || wd.shoulder;
        const off = wd.fist ? V(0, -0.09, 0.36) : wd.shoulder ? V(-0.11, -0.12, 0.17) : pistol ? V(-0.03, -0.07, 0.46) : V(-0.13, -0.11, 0.24);
        off.multiplyScalar(h);
        if (st.recoil) off.z -= (wd.shoulder ? 0.015 : 0.035) * st.recoil * h;
        gp = sc.clone().add(off.applyQuaternion(aimQ));
        gq = aimQ.clone();
        // Long guns with a stock: the butt goes into the right shoulder pocket (Nutty 2026-11-05: guns used to float out
        // at arm's length), so the grip hand sits by the chest and the support hand reaches the forend.
        const butt = !pistol && !special ? buttOf(wpn) : null;
        if (butt) {
          const pocket = B.get('RightArm').getWorldPosition(new THREE.Vector3()).add(V(0.07, -0.05, 0.05).multiplyScalar(h).applyQuaternion(aimQ));
          if (st.recoil) pocket.add(V(0, 0, -0.03 * st.recoil * h).applyQuaternion(aimQ));
          gp = pocket.sub(butt.clone().applyQuaternion(gq));
        }
        if (st.recoil) gq.multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), (wd.shoulder ? -0.04 : -0.12) * st.recoil));
        if (st.reload) {
          if (wd.shoulder) gp.add(V(0, -0.02 * h, 0));
          else if (wd.fist) gq.multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), 0.5));
          else gq.multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), -0.5)).multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), 0.35));
        }
        if (st.sprint && !st.reload && special) gp.add(V(0, -0.04 * h, 0));
        else if (st.sprint && !st.reload) { gq = yaw.clone().multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), 0.7)).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), 0.5)); gp = sc.clone().add(V(-0.1, -0.22, 0.2).multiplyScalar(h).applyQuaternion(yaw)); }
      } else if (wd.reaper) {
        // Death's scythe: a two-handed sweep (see reaperPose). The torso frame carries the twist set above.
        const tq = yaw.clone().multiply(new THREE.Quaternion().setFromAxisAngle(UP, twist));
        const rp = reaperPose(melee, sc, tq, st.reaperLunge || 0);
        gp = rp.gp; gq = rp.gq; reaperL = rp.left;
      } else {
        const twoH = wd.twoHanded;
        if (wd.cane) {
          // Zombie Staff: held upright at the right hip like a cane; the slam lifts it over the head and drives the butt into the ground.
          const L = caneLift(melee);
          gp = sc.clone().add(V(-0.32, -0.5 + L * 0.82, 0.2).multiplyScalar(h).applyQuaternion(yaw));
          gq = yaw.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2 + 0.05 - L * 0.1, -0.05, 0, 'YXZ')));
        } else if (mcW > 0 && this._mcG) {
          /* the weapon rides the actor's right hand, held exactly as this body holds it at the ready (this._mcG); it eases out of and back into the ready stance */
          const rh = B.get('RightHand'); rh.updateWorldMatrix(true, false);
          _mcM.multiplyMatrices(rh.matrixWorld, this._mcG).decompose(_mcP, _mcQ, _mcS);
          gp = sc.clone().add(V(twoH ? -0.12 : -0.2, -0.4, twoH ? 0.22 : 0.2).multiplyScalar(h).applyQuaternion(yaw)).lerp(_mcP, mcW);
          gq = yaw.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(twoH ? -0.35 : 0.35, twoH ? 0.3 : 0.12, 0, 'YXZ'))).multiply(_edgeDown).slerp(_mcQ, mcW);
          /* a whip is led by the wrist: the arm is the actor's throw, but the handle points along the lash's own path (cocked back, then snapped out at the target),
             or the cord would fly wherever a throwing hand happens to turn */
          if (wd.style === 'whip' && mvPose) gq.slerp(moveBasis({ az: mvPose.az, el: mvPose.el - 0.05, r: mvPose.r }, mvDir, yaw), mcW * smooth(Math.max(0, Math.min(1, (melee - 0.12) / 0.14))) * (1 - smooth(Math.max(0, Math.min(1, (melee - 0.74) / 0.18)))));
        } else if (mvPose) {
          const pivot = sc.clone().add(V(0, -0.1 * h, 0));
          const p2 = { az: mvPose.az, el: mvPose.el - 0.05, r: mvPose.r };
          const ce = Math.cos(p2.el);
          const radial = V(Math.sin(p2.az) * ce, Math.sin(p2.el), Math.cos(p2.az) * ce).normalize().applyQuaternion(yaw);
          gp = pivot.clone().addScaledVector(radial, (wd.fist ? 0.3 : twoH ? 0.42 : 0.5) * (twoH ? Math.min(1.38, p2.r) : p2.r) * h); /* (both hands stay on a two-handed haft at full stretch) */
          gq = wd.fist ? fistBasis(p2, yaw) : moveBasis(p2, mvDir, yaw);
          if (mvPose.tilt && !wd.fist) gq.multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), -mvPose.tilt * (twoH ? 0.6 : 1))); /* (two hands on the grip cock the wrists less) the wrist: the blade laid back over the shoulder in the wind-up, the tip whipping out ahead as it cuts through */
          if (sth) gp.add(V(-0.34, -0.16, 0).multiplyScalar(h).applyQuaternion(yaw)); /* Shield thrust (Nutty 2026-11-19): the sword hand goes past the shield's right edge, clear of the shield and the shield arm, just holding the handle */
          if (wd.fist) fistGuard = { p: sc.clone().add(V(0, -0.2, 0.28).multiplyScalar(h).applyQuaternion(yaw)), q: yaw.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.12, 0, 0, 'YXZ'))) };
          if (twoH) gq.multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -0.15));
        } else if (melee > 0) {
          const pivot = sc.clone().add(V(0, -0.1 * h, 0));
          const r = ((wd.fist ? 0.3 : twoH ? 0.42 : 0.5) + thr * 0.55) * h;
          const a = swingAng;
          const radial = V(Math.sin(a) * Math.cos(ovh), -0.05 + Math.sin(ovh), Math.cos(a) * Math.cos(ovh)).normalize().applyQuaternion(yaw);
          gp = pivot.clone().addScaledVector(radial, r);
          // Blade lies flat along the radius, edge leading the cut.
          const zAxis = radial.clone();
          const yAxis = UP.clone();
          gq = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(yAxis, zAxis).normalize(), yAxis, zAxis));
          if (twoH) gq.multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -0.15));
        } else {
          // Ready stance: weapon held low at the right side, blade angled forward and up.
          if (wd.fist) {
            // Fists guarding the chest, blades forward; pumping low and back while sprinting.
            gp = sc.clone().add(V(0, st.sprint ? -0.3 : -0.2, st.sprint ? 0.2 : 0.28).multiplyScalar(h).applyQuaternion(yaw));
            gq = yaw.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(st.sprint ? 0.3 : -0.12, 0, 0, 'YXZ')));
          } else {
          gp = sc.clone().add(V(twoH ? -0.12 : -0.2, -0.4, twoH ? 0.22 : 0.2).multiplyScalar(h).applyQuaternion(yaw));
          gq = yaw.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(twoH ? -0.35 : 0.35, twoH ? 0.3 : 0.12, 0, 'YXZ')));
          if (st.sprint) gq = yaw.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.2, 0.1, 0, 'YXZ')));
          if (NEWGRIP(wd, isGun)) gq.multiply(_edgeDown); /* carried edge down, the palm on the flat */
          if (!wd.shield && (this._bk || 0) > 0.01) { /* guard, seen from outside: the weapon raised across the chest, blade rising to the left of the head; __tpG tunes it */
            const b = this._bk, s = b * b * (3 - 2 * b), G = globalThis.__tpG || [twoH ? -0.05 : -0.12, -0.08, 0.34, -0.7, 1.05, 0.25]; /* (within ~15 degrees of the first-person guard, outside critic 2026-11-30) */
            gp.lerp(sc.clone().add(V(G[0], G[1], G[2]).multiplyScalar(h).applyQuaternion(yaw)), s);
            const qg = yaw.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(G[3], G[4], G[5], 'YXZ'))); if (NEWGRIP(wd, isGun)) qg.multiply(_edgeDown); gq.slerp(qg, s); }
          { /* the weapon arm swings with the stride, forward as the opposite foot goes forward (critic rule 14: no arms frozen at the chest on the run) */
            const lfb = B.get('LeftFoot'), rfb = B.get('RightFoot'), mvK = Math.min(1, (this.blend.run || 0) + (this.blend.walk || 0) * 0.6);
            if (lfb && rfb && mvK > 0.02 && !twoH) { const fw3 = V(0, 0, 1).applyQuaternion(yaw), fd = THREE.MathUtils.clamp(lfb.getWorldPosition(new THREE.Vector3()).sub(rfb.getWorldPosition(new THREE.Vector3())).dot(fw3) / (h || 1), -0.7, 0.7);
              gp.addScaledVector(fw3, fd * 0.42 * h * mvK); gp.y += Math.abs(fd) * 0.06 * h * mvK; gq.premultiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0).applyQuaternion(yaw), -fd * 0.35 * mvK)); } }
          }
        }
      }
      { const v = this.firstPerson && wd.kind === 'melee' && !wd.fist && !wd.halves ? FP_VMS[wd.id] || 1 : 1, vs = typeof v === 'number' ? [v, v, v] : v, v0 = wd._vmv || [1, 1, 1]; if (vs[0] !== v0[0] || vs[2] !== v0[2]) { const rx = vs[0] / v0[0], rz = vs[2] / v0[2]; for (const c of wpn.children) { c.position.set(c.position.x * rx, c.position.y * rx, c.position.z * rz); c.scale.set(c.scale.x * rx, c.scale.y * rx, c.scale.z * rz); } wd._vmv = vs; wd._vms = vs[2]; } } /* (the first-person view-model scale, FP_VMS: the weapon's parts are scaled about its grip, so both hands keep their holds; [thickness, thickness, length] thickens a slim blade more than it lengthens it) */
      // Weapon object in root-local space.
      const inv = root.matrixWorld.clone().invert();
      const m = new THREE.Matrix4().compose(gp, gq, V(1, 1, 1)).premultiply(inv);
      m.decompose(wpn.position, wpn.quaternion, wpn.scale);
      wpn.scale.setScalar(1); // the root's own scale (setScale) then enlarges the weapon with the body
      wpn.updateMatrixWorld(true);
      // Fist weapons strike one hand at a time (Nutty 2026-11-12): attack 1 the right arm only, attack 2 the left arm
      // only. The striking half rides the move with the weapon; the other half is pinned back at the guard.
      const fistOn = wd.halves && fistGuard && !(mcW > 0 && this._mcGF) ? (mvCur && mvCur.hand != null ? mvCur.hand : (st.move | 0) % 2) : -1; /* (a move may name its fist: the bare hands' left jab, right jab and right haymaker, Nutty 2026-12-02) */ /* (in a captured punch both arms are the actor's, so neither fist is pinned back at the guard) */
      if (wd.halves) {
        for (let i = 0; i < 2; i++) {
          const hf = wd.halves[i];
          const hb = mcW > 0 && this._mcGF && this._mcGF[i] ? B.get(i ? 'LeftHand' : 'RightHand') : null;
          if (hb) {
            /* the half sits in its own hand exactly as it does at the ready, eased in and out with the clip */
            hb.updateWorldMatrix(true, false);
            _mcM.multiplyMatrices(hb.matrixWorld, this._mcGF[i]).premultiply(_fistI.copy(wpn.matrixWorld).invert()).decompose(_mcP, _mcQ, _mcS);
            if (mcW >= 0.999) { hf.position.copy(_mcP); hf.quaternion.copy(_mcQ); }
            else { hf.position.lerp(_mcP, mcW); hf.quaternion.slerp(_mcQ, mcW); }
            hf.scale.setScalar(1);
          } else if (fistOn >= 0 && i !== fistOn) {
            const mG = new THREE.Matrix4().compose(fistGuard.p, fistGuard.q, new THREE.Vector3().setFromMatrixScale(wpn.matrixWorld));
            mG.premultiply(wpn.matrixWorld.clone().invert()).decompose(hf.position, hf.quaternion, hf.scale);
            hf.scale.setScalar(1);
          } else { hf.position.set(0, 0, 0); hf.quaternion.identity(); }
        }
        wpn.updateMatrixWorld(true);
      }
      if (wd.reaper) {
        // Right hand on the shaft, left hand joins for the swing. Weapon axes: z shaft, x blade, y = z cross x.
        const R = (a) => a.clone().applyQuaternion(gq);
        this.grab('Right', gp, R(V(1, 0, 0)), R(V(0, 1, 0)), 1.0, right, h, 'grip');
        if (reaperL > 0.02) {
          const lh = B.get('LeftHand'), q0 = lh.getWorldQuaternion(new THREE.Quaternion()), p0 = lh.getWorldPosition(new THREE.Vector3());
          const sp = wd.support.clone().applyMatrix4(wpn.matrixWorld);
          const rest = this.handRest.Left;
          // Blend the target from where the free hand already is toward the shaft.
          const tgt = sp.clone().lerp(p0.clone().addScaledVector(R(V(1, 0, 0)), rest.len * 0.75), 1 - reaperL);
          this.grab('Left', tgt, R(V(1, 0, 0)), R(V(0, -1, 0)), 0.9 * reaperL, right.clone().negate(), h);
          if (reaperL < 0.98) setWorldQuat(lh, lh.getWorldQuaternion(new THREE.Quaternion()).slerp(q0, 1 - reaperL));
        }
      } else if (wd.fist) {
        // Punching grip: both fists close round their knuckle bars, knuckles pointing along the blades.
        // Each fist follows its own half of the weapon (one may be striking while the other holds the guard).
        const hm = (i) => (wd.halves ? wd.halves[i].matrixWorld : wpn.matrixWorld);
        const hq = (i) => (wd.halves ? wd.halves[i].getWorldQuaternion(new THREE.Quaternion()) : gq);
        const qR = hq(0), qL = hq(1);
        this._clench = wd.id === 'bare'; /* bare hands: a full clenched fist, thumb folded down across the fingers (Nutty 2026-11-29: "using a single finger instead of a full clenched fist") */
        this.grab('Right', wd.fist[0].clone().applyMatrix4(hm(0)), V(0, 0, 1).applyQuaternion(qR), V(1, 0, 0).applyQuaternion(qR), 1.0, right, h);
        this.grab('Left', wd.fist[1].clone().applyMatrix4(hm(1)), V(0, 0, 1).applyQuaternion(qL), V(-1, 0, 0).applyQuaternion(qL), 1.0, right.clone().negate(), h);
        this._clench = false;
      } else {
      // Right hand to the grip. Hand frames in weapon space.
      const wq = gq;
      /* A blade is held the way a real one is (Nutty 2026-11-25: move like actors): the thumb toward the blade, the knuckles along the edge, the palm on the flat.
         (Before, the hand sat the other way round on the handle, blade out of the little-finger side, and the wrist had to fold back to point it.) */
      const nf = NEWGRIP(wd, isGun);
      const gripF = isGun ? V(0, -0.35, 1) : nf ? V(1, 0, 0) : V(0, 1, 0); // knuckles direction
      // A bow in first person is held mirrored: the right hand on the grip, the left on the string.
      const swap = !!(wd.bow && this.firstPerson), mir = swap ? -1 : 1, gripH = swap ? 'Left' : 'Right', supH = swap ? 'Right' : 'Left';
      const gripP = nf ? V(0, 1, 0) : V(mir, 0, 0); // palm faces the weapon's left side (a blade: its flat)
      gripF.normalize().applyQuaternion(wq); gripP.applyQuaternion(wq);
      const fh2 = this.firstPerson && !isGun && (globalThis.__fpH2 || FP_HOLD2)[wd.id], gz = fh2 ? fh2[0] : !globalThis.__oldHold && isGun && GRIPZ[wd.id], gpt = () => { if (!gz) return gp; wpn.updateMatrixWorld(true); return V(0, 0, gz).applyMatrix4(wpn.matrixWorld); }; /* (these guns' grips sit behind the weapon's own origin) */
      const mainGrab = () => { this._gax = isGun || wd.bow || globalThis.__oldHold ? null : V(0, 0, 1).applyQuaternion(wq); this._plainHold = this.firstPerson && !!wd.pistol; /* (a pistol seen through the eyes: the plain wrap, all four fingers closed round the grip; the fitted hold left them straight along its side, critic rule 10) */ const r = this.grab(gripH, this._plainHold && !globalThis.__oldPlain ? (wpn.updateMatrixWorld(true), V(...(globalThis.__plainGrip || PLAIN_GRIP)).applyMatrix4(wpn.matrixWorld)) : gpt(), gripF, gripP, 1.0, swap ? right.clone().negate() : right, h, isGun ? 'ggrip' : 'grip'); this._gax = null; this._plainHold = false; return r; };
      /* an arm that cannot quite reach where the weapon was put: the weapon comes to the hand (not in first person, where the sights must stay on the eye) */
      const follow = (ms) => { if (!ms || (this.firstPerson && (isGun || wd.bow)) || ms.lengthSq() < 4e-6 || ms.lengthSq() > (isGun || wd.bow ? 0.04 : 0.6)) return false; /* (a sword thrust out past the arm's reach comes back into the fist, in any view) */ gp.add(ms); wpn.position.add(ms.clone().applyQuaternion(root.getWorldQuaternion(new THREE.Quaternion()).invert()).divideScalar(this.k)); wpn.updateMatrixWorld(true); return true; };
      const wrOn = this.firstPerson && !isGun && !wd.bow && !wd.fist && !wd.halves && !globalThis.__noWrist; /* (the first-person wrist step below grabs the grip several times a frame: those trial grabs run light and one full grab ends it, Lucille fights lost ~10 fps to them) */
      this._lite = wrOn && !globalThis.__noLite; let ms0 = mainGrab();
      /* The straight wrist (Nutty 2026-11-29, from the Dying Light clips: "especially the bend in the wrist"): in first person the fist and the
         forearm are one solid line. The knuckles may lean no more than a real wrist allows off the line of the forearm; past that it is the WEAPON
         that turns about the fist, so the blade's angle comes from the shoulder and the elbow and never from a folded wrist. */
      if (!this.firstPerson || isGun || !(melee > 0 || (this._bk || 0) > 0.02)) { this._wrRoll = null; this._wrAx = null; } /* (the roll and tilt below run on from frame to frame only through a swing or a guard) */
      if (this.firstPerson && !isGun && !wd.bow && !wd.fist && !wd.halves && !globalThis.__noWrist) {
        const lo = B.get(gripH + 'ForeArm'), ha = B.get(gripH + 'Hand'), mid = B.get(gripH + 'HandMiddle1'), fpL = (this._fpX && this._fpX.lim) || (mvCur && mvCur.fpLim), lim0 = globalThis.__wristLim ?? (mvCur && melee > 0 && fpL ? (wd.twoHanded || wd.shield ? 0.42 : 0.62) + (fpL - (wd.twoHanded || wd.shield ? 0.42 : 0.62)) * (this._fpLW || 0) /* (eased in and out with the swing, so the ready stance's straight wrist comes back without a jump) */ : mvCur && mvCur.type === 'thrust' && melee > 0 ? 1.6 : !wd.twoHanded && !wd.shield && melee > 0 ? 0.62 : 0.42), /* (a one-handed blade's cut may cock the wrist a little more, about 35 degrees, as a real wrist does: held to 24 the knife and machete exits flipped flat or turned to the lens, outside critic review 3) */ /* (a stab keeps the point on the crosshair: the wrist may cock for it, outside critic 2026-11-30) */ kn = new THREE.Vector3();
        const gbk = wd.shield || globalThis.__wristLim != null ? 0 : (this._bk || 0), lim = lim0 + Math.max(0, (globalThis.__fpGLim ?? FP_GLIM) - lim0) * gbk * gbk * (3 - 2 * gbk); /* (the guard: the wrist cocks to lay the blade up across the view from a low hand, outside critic review 5) */
        const gq0 = gq.clone(), gp0 = gp.clone(), gF0 = gripF.clone(), gP0 = gripP.clone(), hp0 = ha ? ha.getWorldPosition(new THREE.Vector3()) : null; /* (kept to smooth the wrist's correction below) */
        if (lo && ha && mid && !globalThis.__noRoll) { /* first the blade is rolled about its own length until the back of the fist lies along the forearm: where the blade points is untouched, only which way its edge faces */
          const hpW = ha.getWorldPosition(new THREE.Vector3()), u = hpW.clone().sub(lo.getWorldPosition(new THREE.Vector3())).normalize(), bzW = V(0, 0, 1).applyQuaternion(gq).normalize();
          mid.getWorldPosition(kn).sub(hpW).normalize(); const up_ = u.clone().addScaledVector(bzW, -u.dot(bzW)), kp = kn.clone().addScaledVector(bzW, -kn.dot(bzW));
          if (up_.lengthSq() > 0.04 && kp.lengthSq() > 0.04) { up_.normalize(); kp.normalize(); let ang = Math.atan2(new THREE.Vector3().crossVectors(kp, up_).dot(bzW), kp.dot(up_)); /* (continuous, Nutty 2026-11-30 laptop film: the blade turned 71-130 deg between two frames when kp and up_ were near opposite and atan2 jumped from +PI to -PI. The roll is taken on the branch nearest last frame's, clamped, and moves at most 0.15 rad a frame, easing in; it starts afresh whenever no swing or guard is on) */ const pr = this._wrRoll; if (pr != null) { while (ang - pr > Math.PI) ang -= 2 * Math.PI; while (ang - pr < -Math.PI) ang += 2 * Math.PI; } ang = THREE.MathUtils.clamp(ang, -1.4, 1.4) * (this._fpX && this._fpX.roll != null ? 1 - (1 - this._fpX.roll) * (this._fpLW || 0) : 1); { const rb = globalThis.__fpRb ?? (this._fpX && this._fpX.rb); this._rbA = 0; if (rb && melee > 0) { const R = (this._fpX && this._fpX.rbw) || [0.12, 0.3, 0.6, 0.78], s2 = THREE.MathUtils.smoothstep, rk = rb * s2(melee, R[0], R[1]) * (1 - s2(melee, R[2], R[3])); ang += rk; this._rbA = Math.abs(rk); } } /* (outside critic review 5: a cut that came through edge-on to the eye read as an invisible line. fpwX[weapon].rb rolls the blade that many radians about its own length through the strike (rbw: [in from, in to, out from, out to]), so its flat catches the eye; where it points is untouched) */ if (pr != null) ang = this._fh && this._fh.on ? pr : pr + THREE.MathUtils.clamp((ang - pr) * 0.6, -0.15, 0.15); /* (held still through the contact hold) */ this._wrRoll = ang;
            if (Math.abs(ang) > 0.05) { const dq = new THREE.Quaternion().setFromAxisAngle(bzW, ang); gp.sub(hpW).applyQuaternion(dq).add(hpW); gq.premultiply(dq); gripF.applyQuaternion(dq); gripP.applyQuaternion(dq);
              new THREE.Matrix4().compose(gp, gq, V(1, 1, 1)).premultiply(inv).decompose(wpn.position, wpn.quaternion, wpn.scale); wpn.scale.setScalar(1); wpn.updateMatrixWorld(true); ms0 = mainGrab(); } } }
        for (let n = 0; lo && ha && mid && n < 3; n++) {
          const hpW = ha.getWorldPosition(new THREE.Vector3()), u = hpW.clone().sub(lo.getWorldPosition(new THREE.Vector3())).normalize();
          mid.getWorldPosition(kn).sub(hpW).normalize(); /* (the back of the hand as it really lies: wrist to knuckle) */ const a = Math.acos(THREE.MathUtils.clamp(kn.dot(u), -1, 1)); this._wristA = n ? this._wristA : a;
          const limR = lim + (this._rbA || 0); /* (the wrist is allowed the roll it was just given, so the blade stays pointing where it was) */ if (a <= limR + 0.01) break;
          const ax = new THREE.Vector3().crossVectors(kn, u); if (ax.lengthSq() < 1e-8) break; ax.normalize(); let turn = a - limR;
          /* (near a full fold the tilt axis can flip sign from one frame to the next and the blade would swing the other way round: it keeps last frame's side, turning the other way about it to the same limit) */ if (n === 0) { const pa = this._wrAx; if (pa && a > 2.6 && ax.dot(pa) < 0) { ax.negate(); turn = 2 * Math.PI - a - limR; } this._wrAx = (pa || new THREE.Vector3()).copy(ax); }
          const dq = new THREE.Quaternion().setFromAxisAngle(ax, turn);
          gp.sub(hpW).applyQuaternion(dq).add(hpW); gq.premultiply(dq); gripF.applyQuaternion(dq); gripP.applyQuaternion(dq);
          new THREE.Matrix4().compose(gp, gq, V(1, 1, 1)).premultiply(inv).decompose(wpn.position, wpn.quaternion, wpn.scale); wpn.scale.setScalar(1); wpn.updateMatrixWorld(true);
          ms0 = mainGrab();
        }
        if (hp0 && !globalThis.__noWrSmooth) { const freeW = !!(mvCur && melee > 0 && fpL && ((melee < 0.5 && !(this._fpX && this._fpX.from)) || (this._fpLW || 0) > (globalThis.__freeWk ?? 0.98))); /* (eased again as the limit closes back in at the ends of the swing, so the returning wrist does not snap the blade round) */ /* (not through a swing that frees the wrist (the overhead): its limit eases in and out with the swing, and the eased correction, taken about the blade's axis of a frame before, dragged the blade behind its path) */ /* The wrist's correction (roll + tilt) is eased from frame to frame, never more than ~8 degrees a frame: where the limit switches
             from rolling to tilting the weapon (a fully cocked wrist late in a cut) the raw correction could leap 80 degrees in one frame (laptop film 2026-11-30). */
          const C = gq.clone().multiply(gq0.clone().invert()), aI = aimQ.clone().invert(), Cr = aI.clone().multiply(C).multiply(aimQ), P = this._wrC;
          let Cs = Cr; if (P && this._fh && this._fh.on) Cs = P; else if (P && !freeW) { const d = 2 * Math.acos(Math.min(1, Math.abs(P.dot(Cr)))), mx = 0.14 + (this._fpX && this._fpX.bi ? 0.3 * (this._fpLW || 0) : 0); /* (a move keyed from the ready stance straight off screen, critic review 7: the wrist's catch-up quickens as it is freed, so it is not left behind and then snapped free) */ if (d > mx) Cs = P.clone().slerp(Cr, mx / d); }
          this._wrC = Cs.clone(); const Cw = aimQ.clone().multiply(Cs).multiply(aI);
          if (P && Cs !== Cr) { gq.copy(Cw).multiply(gq0); gp.copy(gp0).sub(hp0).applyQuaternion(Cw).add(hp0); gripF.copy(gF0).applyQuaternion(Cw); gripP.copy(gP0).applyQuaternion(Cw);
            new THREE.Matrix4().compose(gp, gq, V(1, 1, 1)).premultiply(inv).decompose(wpn.position, wpn.quaternion, wpn.scale); wpn.scale.setScalar(1); wpn.updateMatrixWorld(true); ms0 = mainGrab(); } }
      } else this._wrC = null;
      if (this._lite) { this._lite = false; ms0 = mainGrab(); }
      follow(ms0);
      // Blade spans for the swipe trail: only while the cut itself is under way. Taken after the wrist and reach corrections, so the ribbon is drawn off the blade where it really is (outside critic 2026-11-30: it ran 3-5 frames ahead of the weapon).
      if (melee > 0.2 && melee < (this.firstPerson ? 0.6 : 0.74) && wd.swipe) { wpn.updateMatrixWorld(true);
        const c = this.root.getWorldPosition(new THREE.Vector3());
        for (let i = 0; i < wd.swipe.length; i++) if (fistOn < 0 || i === fistOn) this.swipeOut.push({ k: i, ph: melee, b: wd.swipe[i][0].clone().applyMatrix4(wpn.matrixWorld), t: wd.swipe[i][1].clone().applyMatrix4(wpn.matrixWorld), c });
      }
      // Left hand: support point or free. With a shield: held at the side, or raised square in front of the chest to block.
      const supP = wd.cane ? (melee > 0 ? V(0, 0, 0.34) : null) : fh2 ? V(0, 0, fh2[1]) : wd.support; /* (FP_HOLD2: first person, the left fist at the butt below the right) */
      if (wd.shield) {
        /* Carried: on the forearm at the left side, face turned outward. Blocking: the forearm comes across the body and the shield
           stands square to the front, covering chest and chin. Parry: it punches forward. The shield's face is then set squarely on the
           forearm for whatever body this is, so it never hangs at the angle the arm happened to roll to. */
        const fp = this.firstPerson, bk = this._bk || 0, pk = this._parryK || 0, e = bk * bk * (3 - 2 * bk);
        const eyeP = fp ? this.eyeWorld() : B.get('Head').getWorldPosition(new THREE.Vector3());
        const fr = fp ? aimQ : yaw, K2 = fp ? this.k : h;
        const idle = fp ? V(0.36, -0.5, 0.5) : V(0.3, -0.62, 0.26), blk = fp ? V(0.14, -0.42, 0.5) : V(0.08, -0.4, 0.34);
        const off = idle.lerp(blk, e); off.z += pk * (fp ? 0.09 : 0.3); off.y += pk * (fp ? 0.05 : 0.02);
        off.x += (this._sth || 0) * e * (fp ? 0.07 : 0.11); /* the shield slides aside a little to let the thrust out */
        const pt = eyeP.clone().add(off.multiplyScalar(K2).applyQuaternion(fr));
        const fDir = V(-0.25 - 0.75 * e, 0.25 + 0.2 * e, 1 - 0.85 * e).normalize().applyQuaternion(fr); /* fingers forward at the side; across the body when blocking */
        const mcA = mcW > 0 ? ['LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand'].map((n) => B.get(n)).filter(Boolean).map((b) => [b, b.quaternion.clone()]) : null;
        this.grab('Left', pt, fDir, V(-1 + e, 0, -e).normalize().applyQuaternion(fr), 0.95, V(0.5, -0.6 - 0.3 * e, -0.6 + 0.6 * e).normalize().applyQuaternion(fr), h);
        if (mcA) { for (const [b, q0] of mcA) b.quaternion.slerp(q0, mcW); mcA[0][0].updateWorldMatrix(false, true); } /* in a motion capture swing the shield arm is the actor's own */
        const sh = this.shield, fa = B.get('LeftForeArm'), lh = B.get('LeftHand');
        if (sh && fa && lh) {
          fa.updateWorldMatrix(true, false); lh.updateWorldMatrix(true, false);
          const ep = fa.getWorldPosition(new THREE.Vector3()), hp = lh.getWorldPosition(new THREE.Vector3()), ax = hp.clone().sub(ep), al = ax.length() || 1; ax.divideScalar(al);
          const n0 = V((fp ? 0.45 : 0.9) * (1 - e), 0.05, 0.45 + 0.55 * e).normalize().applyQuaternion(fr), n = n0.clone().addScaledVector(ax, -ax.dot(n0) * (1 - e)).normalize(); /* (carried it lies along the forearm; raised it is turned square to the front by the grip) */
          if (Math.abs(ax.y) < 0.85) { const nv = new THREE.Vector3().crossVectors(ax, V(0, 1, 0)).normalize(); if (nv.dot(n0) < 0) nv.negate(); n.lerp(nv, 0.85 * (1 - e)).normalize(); } /* it stands upright, never lying flat like a tray */ /* its face: out to the side when carried, to the front when blocking */
          const yv = V(0, 1, 0).addScaledVector(n, -n.y).normalize(), zv = new THREE.Vector3().crossVectors(n, yv).normalize(); /* (the shield's face looks down its own x axis, its top is y) */
          const wq2 = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(n, yv, zv));
          const fq = fa.getWorldQuaternion(new THREE.Quaternion()), fs = fa.getWorldScale(new THREE.Vector3()).y || 1;
          sh.quaternion.copy(fq.invert().multiply(wq2));
          const wp = hp.clone().addScaledVector(ax, 0.05 * h * (1 - e)).addScaledVector(n, 0.085 * h); /* a round shield is held by the grip behind its boss: the fist sits inside the dome */
          sh.position.copy(fa.worldToLocal(wp)); sh.scale.setScalar(1 / fs);
        }
      } else if (supP) {
        let f, p, gun2 = false; const topBar = !globalThis.__oldHold && wd.id === 'chainsaw'; const vg = !globalThis.__oldHold && isGun && VGRIP[wd.id];
        if (wd.bow) { f = V(-0.25 * mir, 0.05, 1).normalize(); p = V(-mir, 0, -0.15).normalize(); } // fist round the riser, arm straight at the target
        else if (isGun && wd.pistol) { f = V(0.3, -0.5, 1).normalize(); p = V(-1, 0.3, 0).normalize(); }
        else if (isGun) { gun2 = !globalThis.__oldHold; f = gun2 ? V(-0.906, 0, 0.423) : V(-0.45, 0.1, 1).normalize(); p = V(0, 1, 0); } /* a long gun's fore-end lies across the palm, fingers up its far side */
        else if (nf) { f = V(1, 0, 0); p = V(0, -1, 0); } /* both hands hold a haft the same way round (the blade out of the thumb side) */
        else if (topBar) { f = V(-1, 0, 0); p = V(0, -1, 0); } /* a chainsaw's top handle bar: the hand comes over it, palm down */
        else { f = V(0, -1, 0); p = V(1, 0, 0); }
        f.applyQuaternion(wq); p.applyQuaternion(wq);
        /* a gun with a real front handle: the support hand holds it the way the other holds the grip (unless this body's arm cannot get there: then it stays on the old hold for good) */
        const vf = V(0, -0.04, 1).normalize().applyQuaternion(wq), vp = V(-mir, 0, 0).applyQuaternion(wq), vOff = this.vgOff || (this.vgOff = {});
        const haft = !isGun && !wd.bow, supGrab = () => { if (vg && (vOff[wd.id] | 0) < 25) { const ms = this.grab(supH, V(...vg).applyMatrix4(wpn.matrixWorld), vf, vp, 1.0, swap ? right : right.clone().negate(), h, 'ggrip'); if (ms.length() / this.k < 0.05 || wd.id === "minigun") { vOff[wd.id] = 0; return ms; } vOff[wd.id] = (vOff[wd.id] | 0) + 1; if (vOff[wd.id] < 25) return ms; /* (out of reach for a moment while the weapon comes up is nothing; out of reach for good and the hand goes under the fore-end instead) */ if (globalThis.__holdDbg) (globalThis.__vgLog || (globalThis.__vgLog = [])).push([this.def.id, wd.id, +(ms.length() / this.k).toFixed(3), this.missBy && this.missBy.Left]); } const sl = topBar ? V(0, 0.2, 0.235) : supP.clone(); if (gun2) sl.z -= 0.07; /* (the hand lies across the fore-end, its middle where its heel used to be) */ const sp = sl.clone().applyMatrix4(wpn.matrixWorld);
          const bar = gun2 || topBar ? V(0, 0, 1).applyQuaternion(wq) : haft ? sp.clone().sub(gp).normalize() : null;
          return this.grab(supH, sp, f, p, 0.9, swap ? right : right.clone().negate(), h, 'sup', bar, gun2 ? Math.max(0, sl.z - 0.1) : topBar ? 0 : haft ? Math.max(0, sp.distanceTo(gp) / this.k - 0.12) : 0); };
        for (let it = 0; it < 4; it++) { if (!follow(supGrab())) break; follow(mainGrab()); } if (follow(mainGrab())) supGrab(); /* (a full-stretch thrust: back and forth until both hands are on it) */ /* (and once more if the main hand is still off its mark) */ /* still out of the support arm's reach: the weapon comes in to it, and both hands take hold again */
      } else if (isGun && wd.pistol && (!this.firstPerson || st.reload || (st.ads || 0) > 0.02)) { /* (first person, Nutty 2026-11-29 from the Dying Light clips: a pistol is held in one hand, low and right, at the hip; Nutty 2026-11-30: aiming down the sights it is held in BOTH hands, the left coming up to cup the grip as the aim comes in) */
        // Cup the pistol grip from below.
        const sp = V(0.02, -0.07, -0.01).applyMatrix4(wpn.matrixWorld), cf = V(-0.2, -0.3, 1).normalize().applyQuaternion(wq), cp = V(-1, 0.4, 0).normalize().applyQuaternion(wq);
        const ak = this.firstPerson && !st.reload ? THREE.MathUtils.smoothstep(st.ads || 0, 0.02, 0.85) : 1;
        if (ak >= 0.999) this.grab('Left', sp, cf, cp, 0.8, right.clone().negate(), h, 'ease');
        else { /* on the way up from the hip: the hand travels from the side to the grip and takes its fitted cup only once it is there */
          const tp = this.eyeWorld().clone().add(V(0.3, -0.8, 0.06).multiplyScalar(this.k).applyQuaternion(yaw)).lerp(sp, ak);
          this.grab('Left', tp, V(0, -1, 0.15).normalize().applyQuaternion(yaw).lerp(cf, ak).normalize(), V(-1, 0, 0).applyQuaternion(yaw).lerp(cp, ak).normalize(), 0.4 + 0.3 * ak, right.clone().negate(), h); /* (no fitted site until it arrives: a fit is measured once where the hand first is, and kept) */
        }
      } else if (isGun && wd.pistol) { /* first person, one hand on the pistol: the other arm hangs at the side, out of the view (it used to hover under the gun with its fingers out) */
        const tp = this.eyeWorld().clone().add(V(0.3, -0.8, 0.06).multiplyScalar(this.k).applyQuaternion(yaw));
        this.grab('Left', tp, V(0, -1, 0.15).normalize().applyQuaternion(yaw), V(-1, 0, 0).applyQuaternion(yaw), 0.4, right.clone().negate(), h);
      } else if (st.cast) {
        const tp = sc.clone().add(V(0.12, -0.05, 0.55).multiplyScalar(h).applyQuaternion(aimQ));
        this.grab('Left', tp, V(0, 0.2, 1).normalize().applyQuaternion(aimQ), V(0, 0, 1).applyQuaternion(aimQ), 0.1, right.clone().negate(), h);
      } else if (this.firstPerson && !isGun && !wd.fist && !wd.bow && !wd.cane && !wd.reaper) { /* first person, a one-handed blade: the free arm hangs at the side, a loose fist, out of the view (it used to drift into the swing with its fingers spread) */
        const tp = this.eyeWorld().clone().add(V(0.3, -0.8, 0.06).multiplyScalar(this.k).applyQuaternion(yaw));
        this.grab('Left', tp, V(0, -1, 0.15).normalize().applyQuaternion(yaw), V(-1, 0, 0).applyQuaternion(yaw), 0.6, right.clone().negate(), h);
      }
      }
    }
    /* a pair of fists at the ready: where each half sits in its own hand (a motion capture punch keeps it there) */
    if (wpn && wd && this.mo && !st.dead && !this.firstPerson && wd.fist && wd.halves && wd.kind === 'melee' && melee <= 0 && !st.sprint && !isGun) {
      const hs = [B.get('RightHand'), B.get('LeftHand')];
      if (hs[0] && hs[1]) { const o = []; for (let i = 0; i < 2; i++) { hs[i].updateWorldMatrix(true, false); wd.halves[i].updateWorldMatrix(true, false); o.push(new THREE.Matrix4().copy(hs[i].matrixWorld).invert().multiply(wd.halves[i].matrixWorld)); } this._mcGF = o; this._mcGid = this.weaponId; } }
    /* the hold as it stands at the ready: where the weapon sits in the right hand (a motion capture swing keeps it there) */
    if (wpn && wd && this.mo && !st.dead && !this.firstPerson && wd.kind === 'melee' && melee <= 0 && !wd.fist && !wd.cane && !wd.reaper && !wd.eyes && !st.sprint && !isGun) {
      const rh = B.get('RightHand'); if (rh) { rh.updateWorldMatrix(true, false); wpn.updateWorldMatrix(true, false); this._mcG = (this._mcG || new THREE.Matrix4()).copy(rh.matrixWorld).invert().multiply(wpn.matrixWorld); this._mcGid = this.weaponId; } }
    // Web Swing: the left arm reaches up the line to its anchor in the sky (st.swing, world position).
    if (st.swing && !st.dead) {
      const a = Array.isArray(st.swing) ? V(st.swing[0], st.swing[1], st.swing[2]) : st.swing;
      const la = B.get('LeftArm');
      if (la) {
        const sp = la.getWorldPosition(new THREE.Vector3()), dir = a.clone().sub(sp).normalize();
        this.grab('Left', sp.clone().addScaledVector(dir, 0.56 * this.h), dir, V(0, 0, -1).applyQuaternion(yaw), 0.95, right.clone().negate(), this.h);
      }
    }
    // Laser Vision: the eyes burn red (not in first person, where the head is collapsed and the beams start by the camera).
    const eyesOn = !!st.eyes && !st.dead && !this.firstPerson;
    if (eyesOn !== this.eyesOn) { this.eyesOn = eyesOn; for (const o of this.eyeGlow) o.visible = eyesOn; }
    if (eyesOn) {
      const pts = this.eyesWorld(), inv = this.root.matrixWorld.clone().invert(), gk = st.eyeGlow ?? 0.5;
      this.eyeGlow.forEach((o, i) => { o.position.copy(pts[i]).applyMatrix4(inv); o.scale.setScalar(0.8 + 0.6 * gk); });
      this.eyeMat.color.setRGB(0.7 + 1.3 * gk, 0.16 * gk, 0.1 * gk);
    }

    // --- extras ---
    if (this.model.userData.tail) animateTail(this.model, this.t, dt, speed, 0);
    if (this.model.userData.aura) animateAura(this.model, this.t, st.auraI != null ? st.auraI : 1);
    if (this.model.userData.spark) animateSpark(this.model.userData.spark, this.t, speed, this.firstPerson || st.dead);

    // First person: collapse the head (and anything worn on it) so the camera sees out.
    const hb = B.get('Head');
    if (hb) { const k = this.firstPerson ? 0.001 : muOn(BIG_HEAD) ? HEAD_SCALE * 0.92 : 1; /* Big Head mutator: yours too */ if (hb.scale.x !== k) { hb.scale.setScalar(k); hb.updateMatrixWorld(true); } }

    // --- death: topple backwards ---
    if (st.dead) this.deadT = Math.min(1, this.deadT + dt * 1.8); else this.deadT = Math.max(0, this.deadT - dt * 4);
    const k = smooth(this.deadT);
    this.model.rotation.x = -k * 1.45;
    const lg = this._lunge || 0;
    this.model.position.y = (k * 0.12 - lg * 0.19) * this.h0; // root-local: the root's scale already applies
    this.model.position.z = (-k * 0.5 + lg * 0.3) * this.h0;
  }

  /* The contact hold, first person only (outside critic review 4, Left 4 Dead 2 bar: "on the contact frame, hold the viewmodel still for 2 frames, 33 ms,
     on the viewmodel only; the world keeps running, not slow motion"). The swing's phase comes from player.js, which drags it at half speed for a
     few frames when the blade lands (hitStop); that slow-down is the cue. The pose shown freezes on the frame the blade bit for the next two frames
     (~33 ms at 60 fps, held by time so it is the same at any frame rate), then catches up with the real phase over a few frames. Once a swing. */
  fpHoldPhase(m, dt, bit = 0) {
    const H = this._fh || (this._fh = { p: 0, r: 0, t: 0, sh: 0, lag: 0, done: false });
    if (!(m > 0)) { H.p = 0; H.r = 0; H.t = 0; H.lag = 0; H.done = false; H.sh = 0; H.on = false; return m; }
    if (m < H.p - 0.02 || !(dt > 0)) { H.on = false; if (m < H.p - 0.02) { H.r = 0; H.t = 0; H.lag = 0; H.done = false; } H.p = m; H.sh = m; return m; } /* (a new swing) */
    const r = (m - H.p) / dt; H.p = m; let out = m; H.on = false;
    if (bit > 0 && !H.done && m > 0.1 && m < 0.85) { H.done = true; H.r = 0; H.lag = 0; out = Math.max(m - 0.025, Math.min(bit, m + 0.08)); H.t = (globalThis.__fpHoldT ?? (this._fpChop ? 0.001 : 0.017)) + dt * 0.5; H.on = true; H.sh = out; return out; } /* (_fpChop: a blow from above stops on the collarbone for four frames, critic review 19) */ /* (the blow landed this frame: show the pose authored on the body (fpHit), at most 0.08 of the swing ahead of the clock or 0.025 behind it (a sliced sweep can land a frame after the blade met the body), and hold it for the next two frames) */
    if (H.t > 0) { H.t -= dt; if (H.t > 1e-4) { out = H.sh; H.on = true; } else { H.t = 0; H.lag = (m - H.sh) * FP_LAG[0]; out = m - H.lag; } }
    else if (!H.done && H.r > 0 && m > 0.15 && m < 0.8 && r < H.r * 0.72) { H.done = true; H.t = (globalThis.__fpHoldT ?? 0.033) - dt * 0.5; out = H.sh; H.on = true; } /* (the blade just bit: hold the pose it bit with) */
    else { H.r = r; if (H.lag > 1e-4) { H.lag *= Math.pow(FP_LAG[1], dt * 60); out = m - H.lag; } else H.lag = 0; }
    H.sh = out; return out;
  }

  // Put a hand (wrist) so its palm sits on `point`, knuckles along f, palm facing p.
  grab(sd, point, f, p, curl, outward, h, site = null, bar = null, slide = 0) {
    const B = this.b, rest = this.handRest[sd];
    const upper = B.get(sd + 'Arm'), lower = B.get(sd + 'ForeArm'), hand = B.get(sd + 'Hand');
    if (!upper || !lower || !hand || !rest) return;
    const fN = f.clone().normalize(), pN = p.clone().normalize();
    const fit = this.def && this.def.grip; if (fit) curl *= fit.curl; // a body with long thin fingers closes them further and holds its palm nearer the grip
    /* first person: the weapon lives in the camera's frame, and a short-armed body (or one looking steeply up or down the sights) cannot reach it from where its shoulders are.
       The shoulder is carried toward the weapon by whatever the arm is short (Nutty 2026-11-29: open hands left behind under a pistol held out ahead of them) */
    const aP0 = this._armP0 || (this._armP0 = {}); if (!aP0[sd]) aP0[sd] = upper.position.clone(); else if (!upper.position.equals(aP0[sd])) { upper.position.copy(aP0[sd]); upper.updateWorldMatrix(true, true); }
    const sh = upper.getWorldPosition(new THREE.Vector3());
    { const S = this.firstPerson && !globalThis.__oldSh ? globalThis.__fpSh || FP_SH : null, sk = this._fpShK || 0; if (S && sk > 0.001 && (S[0] || S[1])) { sh.y -= S[0] * sk * this.k; sh.addScaledVector(outward, S[1] * sk * this.k); upper.position.copy(upper.parent.worldToLocal(sh.clone())); upper.updateWorldMatrix(false, true); } }
    { const SL = this.firstPerson && sd === 'Left' ? globalThis.__fpShL || FP_SHL : null, lk = this._fpLk || 0; if (SL && lk > 0.001) { sh.y -= SL[0] * lk * this.k; sh.addScaledVector(outward, SL[1] * lk * this.k); upper.position.copy(upper.parent.worldToLocal(sh.clone())); upper.updateWorldMatrix(false, true); } } /* (outside critic review 5: through an overhead the off arm came up across the left half of the view. Both hands stay on a two-hander (Nutty's rule), so through the moves that ask for it (fpLs, or fpwX[weapon].ls) the off arm's shoulder is carried down and in under the grip and its elbow tucked: the forearm comes up from the bottom edge beside the other one, stacked, as a shooter's two-hand view arms do) */ /* (first person, through a swing: the shoulders sit lower and wider than the body's own, as a game's view arms do, so arms raised to the middle of the view rise from the bottom corners instead of filling it: outside critic review 4, arms at most a quarter of the screen) */
    let H = null, wrist = null;
    if (site && this.weapon && this.fingerRest[sd] && curl >= 0.75 && !globalThis.__oldHold && !this._clench && !this._plainHold) { /* (bare fists skip the fitted hold: it wrapped open claws round nothing; the clench below makes a real fist, critic rule 12) */
      const key = this.weaponId + '|' + sd + '|' + site + (this.firstPerson ? '|fp' : ''), fitAt = (kk, pt) => { let F = this.gfit[kk]; if (F === undefined) { const k3 = kk.replace('|fp', ''); /* (first person takes the hold already worked out and checked for this body and weapon seen from outside, when there is one: the same hand on the same handle) */
        F = this.gfit[kk] = this.fitHold(sd, site, pt, fN, pN, curl, globalThis.__fpBaked && k3 !== kk && BAKED_HOLDS[this.def.id + '|' + k3] ? k3 : kk, bar, outward); } return F; };
      const aN = new THREE.Vector3().crossVectors(fN, pN).normalize(), p2 = new THREE.Vector3().crossVectors(aN, fN), at = (F, pt) => pt.clone().addScaledVector(fN, F.wf * this.k).addScaledVector(p2, F.wp * this.k).addScaledVector(aN, F.wa * this.k); /* (fN, p2, aN: square to each other even when the palm direction given is not quite square to the fingers) */
      H = fitAt(key, point); if (H) wrist = at(H, point);
      if (H && site === 'grip' && this._gax && !bar) { /* a handle with a guard that crowds the hand (curved quillons, a knuckle bow): the hand takes hold a little further down the handle if it sits closer there */
        let bp = point; for (let q = 1; q <= 3; q++) { const pt = point.clone().addScaledVector(this._gax, -q * 0.015 * this.k), F = fitAt(key + '|g' + q, pt); if (F && !F.dbg.palm && F.dbg.bar !== false && F.wp > H.wp + 0.008) { H = F; bp = pt; } } wrist = at(H, bp); }
      if (H && bar && slide > 0) { /* a hand on a fore-end or a haft takes hold where the arm can reach it: it is fitted afresh every few centimetres back along it */
        const el = lower.getWorldPosition(new THREE.Vector3()), L = (sh.distanceTo(el) + el.distanceTo(hand.getWorldPosition(new THREE.Vector3()))) * 0.985, bz = bar.clone().normalize(), st = 0.035 * this.k;
        let q = 0; const qm = Math.floor(slide * this.k / st + 1e-6); while (q < qm && at(H, point.clone().addScaledVector(bz, -q * st)).distanceTo(sh) > L) q++; /* (how far back, judged with the first fit; then fitted there) */
        if (!q && H.dbg.palm) for (let q2 = 1; q2 <= Math.min(qm, 6); q2++) { const pt = point.clone().addScaledVector(bz, -q2 * st), F = fitAt(key + '|s' + q2, pt); if (F && !F.dbg.palm) { H = F; wrist = at(F, pt); break; } } /* (no clean hold at the usual place, under a fat round body say: the nearest clean one back along it) */
        let fb = null; for (let n = 0; q > 0 && n < 4; n++, q--) { const pt = point.clone().addScaledVector(bz, -q * st), F = fitAt(key + '|s' + q, pt); if (F && !F.dbg.palm) { H = F; wrist = at(F, pt); fb = null; break; } if (F && F.dbg.palm === 98 && !fb) fb = [F, pt]; } if (fb && H.dbg.palm) { H = fb[0]; wrist = at(fb[0], fb[1]); } /* (nothing snug within reach and too far for the weapon to come in: a clear but looser hold where the arm does reach beats a hand left short of the weapon) */ } /* (no clean hold that far back, on a magazine say: the nearest good place is taken and the weapon comes in the rest of the way) */
    }
    if (!wrist) wrist = point.clone().addScaledVector(fN, -rest.len * 0.75).addScaledVector(pN, -(fit ? fit.palm : 0.025) * h);
    if (this._plainHold && this._pfit && !globalThis.__oldPlain) { const S = this._pfit[this.weaponId + '|' + sd]; if (S && S.off) wrist.addScaledVector(pN, -S.off); } /* (the palm stands off the grip by what plainFit measured) */
    if ((this.firstPerson || site === 'ggrip') && !globalThis.__noReach) { const el = lower.getWorldPosition(new THREE.Vector3()), L = (sh.distanceTo(el) + el.distanceTo(hand.getWorldPosition(new THREE.Vector3()))) * (this.firstPerson ? 0.94 : 0.985), d = wrist.distanceTo(sh);
      /* (seen from outside only a gun or bow hand, and by no more than a hand's breadth: enough that a walking body's sway never slides the fist along the grip, Nutty 2026-11-29) */
      if (d > L) { sh.addScaledVector(wrist.clone().sub(sh).normalize(), this.firstPerson ? Math.min(d - L, (globalThis.__fpSlide ?? 9) * this.k) : Math.min(d - L, 0.09 * this.k)); upper.position.copy(upper.parent.worldToLocal(sh.clone())); upper.updateWorldMatrix(false, true); } }
    const fpP = this.firstPerson && !globalThis.__oldPole ? globalThis.__fpPole || FP_POLE : null, pole = fpP ? sh.clone().add(V(0, fpP[0], 0)).addScaledVector(outward, fpP[1] + (sd === 'Left' ? (globalThis.__fpShL || FP_SHL)[2] * (this._fpLk || 0) : 0)) : sh.clone().add(V(0, -0.6, -0.15)).addScaledVector(outward, 0.5); /* (first person: the elbows are carried lower and further out, so the forearms come up into the view from the bottom corners instead of across it, outside critic review 4: arms at most a quarter of the screen) */
    twoBoneIK(upper, lower, hand, wrist, pole);
    if (H && !this._lite) { /* some skeletons (armour, twisted arm bones) leave the wrist a centimetre or two off the mark: aimed again by the error */
      const hp = new THREE.Vector3(), aim = wrist.clone(); for (let n = 0; n < 14; n++) { hand.getWorldPosition(hp); if (hp.distanceToSquared(wrist) < 2.5e-7) break; aim.add(wrist).sub(hp); twoBoneIK(upper, lower, hand, aim, pole); } }
    // Orient the hand.
    const des = basis(fN, pN);
    const R = des.clone().multiply(rest.m.clone().transpose());
    const qR = new THREE.Quaternion().setFromRotationMatrix(R);
    setWorldQuat(hand, qR.multiply(rest.q.clone()));
    if (H) { if (!this._lite) for (const [b, q] of H.quats) b.quaternion.copy(q); /* (a trial hold inside the first-person wrist step only needs where the hand lands and how it turns: the fingers and the fine re-aim are left to the last grab of the frame, perf) */ const ms = hand.getWorldPosition(new THREE.Vector3()).sub(wrist); if (globalThis.__holdDbg) (this.missBy || (this.missBy = {}))[sd] = [+ms.length().toFixed(3), +wrist.distanceTo(sh).toFixed(3), +(sh.distanceTo(lower.getWorldPosition(new THREE.Vector3())) + lower.getWorldPosition(new THREE.Vector3()).distanceTo(hand.getWorldPosition(new THREE.Vector3()))).toFixed(3)]; return ms; } // the measured hold: every finger joint as it was solved round this weapon
    // Curl fingers around the grip.
    if (curl > 0) {
      const axis = new THREE.Vector3().crossVectors(fN, pN).normalize();
      if (this._clench) { const T = globalThis.__thumb || [1.45, 1.95, 1.45, 0.9, -1.5, 1.0, 0.8] /* (critic pass 2: the knuckle joints a little less, the middle and end joints more, so every fingertip tucks in behind the knuckle line; thumb across) */, sg = sd === 'Left' ? -1 : 1, fr = this.fingerRest[sd]; if (fr) for (const [b, q] of fr) b.quaternion.copy(q);
        { /* the fingers are first drawn together alongside the middle finger, as a clenched hand does on any body (a resting hand spreads them: the fist read as a claw with its fingertips apart, critic rule 12) */
          const m1 = B.get(sd + 'HandMiddle1'), m2 = B.get(sd + 'HandMiddle2'); if (m1 && m2) { const flat = (v) => v.addScaledVector(pN, -v.dot(pN)).normalize(), md = flat(m2.getWorldPosition(new THREE.Vector3()).sub(m1.getWorldPosition(new THREE.Vector3())));
            for (const fn of ['Index', 'Ring', 'Pinky']) { const f1 = B.get(sd + 'Hand' + fn + '1'), f2 = B.get(sd + 'Hand' + fn + '2'); if (!f1 || !f2) continue; const fd = flat(f2.getWorldPosition(new THREE.Vector3()).sub(f1.getWorldPosition(new THREE.Vector3()))); rotateWorld(f1, pN, 0.85 * Math.atan2(new THREE.Vector3().crossVectors(fd, md).dot(pN), fd.dot(md))); } } }
        for (const fn of FINGERS) for (let j = 1; j <= 3; j++) rotateWorld(B.get(sd + 'Hand' + fn + j), axis, T[j - 1]);
        const th = B.get(sd + 'HandThumb1'), th2 = B.get(sd + 'HandThumb2'), th3 = B.get(sd + 'HandThumb3'); if (th) { rotateWorld(th, fN, sg * T[3]); rotateWorld(th, pN, -sg * T[4]); if (th2) rotateWorld(th2, axis, T[5]); if (th3) rotateWorld(th3, axis, T[6]); }
        return; }
      const plainCurl = (s) => { /* s: how far each finger closes, 1 = the old plain wrap */
        for (const fn of FINGERS) for (let j = 1; j <= 3; j++) { const k = s ? (Array.isArray(s[fn]) ? s[fn][j - 1] : s[fn]) : 1; rotateWorld(B.get(sd + 'Hand' + fn + j), axis, k * curl * [0, 1.05, 1.25, 0.85][j]); } /* (s[fn]: one scale for the finger, or one per joint) */
        const th = B.get(sd + 'HandThumb1'); if (th) { const k = s ? s.Thumb : 1; rotateWorld(th, fN, (sd === 'Left' ? -1 : 1) * 0.35 * curl * k); rotateWorld(B.get(sd + 'HandThumb2'), axis, 0.4 * curl * k); } };
      if (this._plainHold && this.weapon && !globalThis.__oldPlain) { { const fr = this.fingerRest[sd]; if (fr) { for (const [b, q] of fr) b.quaternion.copy(q); B.get(sd + "Hand").updateMatrixWorld(true); } } /* (the wrap starts from the resting hand, as plainFit measured it) */ const C = PLAIN_FITS, key = this.def.id + '|' + this.weaponId + '|' + sd; let S = C.get(key); /* (measured once per body + gun + hand for the whole session, spread over the first frames it is held) */
        if (!S || S.it) { if (!S) { S = { it: null, ctx: {} }; C.set(key, S); S.it = this.plainFit(sd, S.ctx); } Object.assign(S.ctx, { fN, pN, curl: plainCurl, until: performance.now() + (globalThis.__plainBudget || 2.5) }); const r = S.it.next(); if (r.done) { S = r.value; C.set(key, S); } }
        plainCurl(S.it ? PLAIN_WAIT : S); (this._pfit || (this._pfit = {}))[this.weaponId + '|' + sd] = S.it ? null : S; return; }
      plainCurl(null);
    }
  }

  /* The plain pistol wrap in first person (critic: "fingers sink into the grip"), measured once per body + gun + hand: how far each finger and the
     thumb may close before it would enter the gun, and how far the palm must stand off the grip so no finger root starts inside it. Each finger
     closes until it rests on the outside of the grip (the trigger finger on the trigger or along the guard). Fingers are sampled every quarter
     segment and tested against the gun's own meshes by ray parity. First person only; seen from outside the fitted hold is used. */
  *plainFit(sd, ctx) {
    const B = this.b, hand = B.get(sd + 'Hand'), res = { Index: 1, Middle: 1, Ring: 1, Pinky: 1, Thumb: 1, off: 0 };
    const rc = new THREE.Raycaster(), D = [V(1, 0.013, 0.021).normalize(), V(0.017, 1, 0.011).normalize(), V(0.019, 0.007, 1).normalize()];
    const NAMES = [...FINGERS, 'Thumb'], all = []; for (const fn of NAMES) for (let j = 1; j <= 4; j++) { const b = B.get(sd + 'Hand' + fn + j); if (b) all.push(b); }
    let meshes = [], sides = [], saved = [];
    const restore = () => { all.forEach((b, i) => b.quaternion.copy(saved[i])); hand.updateMatrixWorld(true); };
    const begin = () => { meshes = []; this.weapon.traverse((o) => { if (o.isMesh && o.visible && !o.isSkinnedMesh) { o.updateMatrixWorld(true); meshes.push(o); } }); sides = []; for (const m of meshes) for (const q of [].concat(m.material)) if (q) { sides.push([q, q.side]); q.side = THREE.DoubleSide; } const fr = this.fingerRest[sd]; if (fr) for (const [b, q] of fr) b.quaternion.copy(q); hand.updateMatrixWorld(true); saved = all.map((b) => b.quaternion.clone()); }; /* (from the resting hand every time: the same start for every slice, whatever the last frame left on the fingers) */
    const end = () => { restore(); for (const [q, s] of sides) q.side = s; };
    const inside = (P) => { let dep = 9; for (const d of D) { rc.set(P, d); rc.far = 0.6; const hit = rc.intersectObjects(meshes, false); if (hit.length % 2 === 0) return 0; dep = Math.min(dep, hit[0].distance); } return dep; };
    const pts = (fn) => { const P = []; for (let j = 1; j <= 3; j++) { const b = B.get(sd + 'Hand' + fn + j); if (b) P.push(b.getWorldPosition(new THREE.Vector3())); } const b4 = B.get(sd + 'Hand' + fn + '4'); if (b4) P.push(b4.getWorldPosition(new THREE.Vector3())); else if (P.length >= 2) P.push(P[P.length - 1].clone().lerp(P[P.length - 2], -0.8)); return P; };
    const pen = (P, T, segs, sum) => { let s = 0; for (let i = 0; i + 1 < P.length && i < segs; i++) for (let k = 0; k < 4; k++) { s += inside(P[i].clone().lerp(P[i + 1], k / 4).add(T)); if (s && !sum) return s; } return s; }; /* (stops at the first point inside unless the total is wanted) */
    const zero = { Index: 0, Middle: 0, Ring: 0, Pinky: 0, Thumb: 0 }, T = new THREE.Vector3();
    if (!hand || !this.weapon) return res;
    begin();
    try {
      /* 1) the palm's stand-off: the least that clears the palm and every finger's first segment, fingers open */
      restore(); ctx.curl(zero); const h0 = hand.getWorldPosition(new THREE.Vector3()), roots = NAMES.map(pts), palm = ['Index', 'Middle', 'Pinky'].map((fn) => { const b = B.get(sd + 'Hand' + fn + '1'); return b ? [h0, b.getWorldPosition(new THREE.Vector3())] : null; }).filter(Boolean);
      let best = 0, bestP = 1e9; for (let off = 0; off <= 0.036 * this.k + 1e-9; off += 0.003 * this.k) { T.copy(ctx.pN).multiplyScalar(-off); let p = 0; for (const P of palm) p += pen(P, T, 1, true); for (const P of roots) p += pen(P, T, 1, true); if (p < bestP - 1e-6) { bestP = p; best = off; } if (p === 0) break; }
      res.off = best;
      /* 2) the four fingers close joint by joint, a tenth at a time in turn (knuckle, middle, end), each joint stopping where its next step would
         enter the gun: the finger wraps round the outside of the grip as a real one does, instead of stopping stiff at the first touch.
         The work is spread over frames, about 2.5 ms a frame (all of it at once was a 130 ms frame on the first draw of a pistol). */
      const trg = PLAIN_TRIG[this.weaponId] || (/blaster/.test(this.weaponId || '') ? PLAIN_TRIG._blaster : null);
      if (sd === 'Right' && trg) { /* the trigger finger: the pad of its last joint as near the face of the trigger as it can come without entering the gun */
        const want = () => V(...trg).applyMatrix4(this.weapon.matrixWorld), cand = [];
        for (let a1 = 0; a1 <= 1.3001; a1 += 0.1) for (let a2 = 0; a2 <= 1.3001; a2 += 0.1) { restore(); ctx.curl({ ...zero, Index: [a1, a2, a2] }); const P = pts('Index'); T.copy(ctx.pN).multiplyScalar(-res.off); const pad = P[P.length - 2].clone().lerp(P[P.length - 1], 0.5).add(T); cand.push([pad.distanceTo(want()), +a1.toFixed(2), +a2.toFixed(2)]); }
        cand.sort((x, y) => x[0] - y[0]); res.Index = null;
        for (const [d, a1, a2] of cand) { restore(); ctx.curl({ ...zero, Index: [a1, a2, a2] }); T.copy(ctx.pN).multiplyScalar(-res.off); if (pen(pts('Index'), T, 3) === 0) { res.Index = [a1, a2, a2]; res.trigCm = +(d * 100).toFixed(1); break; } if (performance.now() > ctx.until) { end(); yield; begin(); } } }
      for (const fn of FINGERS) { if (fn === 'Index' && Array.isArray(res.Index)) continue; const a = [0, 0, 0], live = [true, true, true];
        for (let n = 0; n < 60 && live.some(Boolean); n++) { const j = n % 3; if (!live[j]) continue; const t = a.slice(); t[j] = +(t[j] + 0.1).toFixed(2);
          if (t[j] > 1.3) { live[j] = false; continue; } restore(); ctx.curl({ ...zero, [fn]: t }); T.copy(ctx.pN).multiplyScalar(-res.off); if (pen(pts(fn), T, 3) === 0) a[j] = t[j]; else live[j] = false;
          if (performance.now() > ctx.until) { end(); yield; begin(); } }
        res[fn] = a; }
      { let pick = -1.6; for (let s = 1.15; s >= -1.6 - 1e-9; s -= 0.05) { restore(); ctx.curl({ ...zero, Thumb: s }); T.copy(ctx.pN).multiplyScalar(-res.off); if (pen(pts('Thumb'), T, 3) === 0) { pick = s; break; } if (performance.now() > ctx.until) { end(); yield; begin(); } } res.Thumb = +pick.toFixed(2); }
    } finally { end(); }
    if (globalThis.__plainDbg) (globalThis.__plainLog || (globalThis.__plainLog = [])).push({ w: this.weaponId, sd, ...res });
    return res;
  }

  // Work out, once per character + weapon + hand, how this hand holds this weapon (see "Measured weapon holds" above).
  // Returns { wf, wp: the wrist from the grip point along the knuckle and palm directions (metres at normal size), quats: [[bone, turn]] }.
  fitHold(sd, site, point, fN, pN, curl, key, bar, outward) {
    const gk = this.def.id + '|' + key, sig = holdSig(this.weapon); let S = HOLDS.get(gk);
    if (S === undefined && !globalThis.__noBaked) { const Bk = BAKED_HOLDS[gk]; if (Bk && Bk[4] === sig) { S = { wf: Bk[0], wp: Bk[1], wa: Bk[2], sig, short: true, quats: Bk[5].map(([n, x, y, z, w]) => [n, new THREE.Quaternion(x, y, z, w).normalize()]), dbg: { palm: Bk[3] } }; HOLDS.set(gk, S); } }
    if (S && S.sig !== sig) S = undefined; /* (the weapon's model has changed since this was worked out) */
    if (S === undefined) {
      S = null; const t0 = performance.now();
      const B = this.b, rest = this.handRest[sd], hand = B.get(sd + 'Hand'), k = this.k, len = rest.len, fr = this.fingerRest[sd];
      const meshes = nearMeshes(this.weapon, point, 0.2 * k);
      if (meshes.length) {
        const p0 = hand.position.clone(), q0 = hand.quaternion.clone(), axis = new THREE.Vector3().crossVectors(fN, pN).normalize();
        for (const [b, q] of fr) b.quaternion.copy(q);
        hand.parent.updateWorldMatrix(true, false);
        const qR = new THREE.Quaternion().setFromRotationMatrix(basis(fN, pN).multiply(rest.m.clone().transpose())); setWorldQuat(hand, qR.multiply(rest.q.clone()));
        const upper = B.get(sd + 'Arm'), lower = B.get(sd + 'ForeArm'), hq = hand.getWorldQuaternion(new THREE.Quaternion()), pole = upper.getWorldPosition(new THREE.Vector3()).add(V(0, -0.6, -0.15)).addScaledVector(outward, 0.5);
        /* the hand is put exactly at w, on an arm bent toward it as it will be in play (skin by the wrist follows the forearm) */
        const put = (w) => { hand.position.copy(p0); twoBoneIK(upper, lower, hand, w, pole); upper.updateWorldMatrix(false, true); setWorldQuat(hand, hq.clone()); hand.position.copy(hand.parent.worldToLocal(w.clone())); hand.updateWorldMatrix(false, true); };
        const sk = []; this.model.traverse((o) => { if (!o.isSkinnedMesh || !o.geometry.attributes.skinIndex) return; const hv = handVerts(o, sd), ge = o.geometry, ud = ge.userData.palmAll || (ge.userData.palmAll = {});
          if (!ud[sd]) { const si = ge.attributes.skinIndex, sw = ge.attributes.skinWeight, A = { palm: [], Thumb: [], Index: [], Middle: [], Ring: [], Pinky: [] }, re = new RegExp(sd + 'Hand(Thumb|Index|Middle|Ring|Pinky)?\\d?$'), grp = o.skeleton.bones.map((b) => { const m = re.exec(b.name); return m ? m[1] || 'palm' : null; });
            for (let i = 0; i < si.count; i++) { let bi = 0, bw = -1; for (let q = 0; q < 4; q++) { const w = sw.getComponent(i, q); if (w > bw) { bw = w; bi = si.getComponent(i, q); } } if (grp[bi]) A[grp[bi]].push(i); }
            for (const g2 in A) { const cap = globalThis.__holdFull ? 1e9 : g2 === 'palm' ? 700 : 320; if (A[g2].length > cap) { const a = A[g2], st = a.length / cap, t = []; for (let q = 0; q < cap; q++) t.push(a[Math.floor(q * st)]); A[g2] = t; } } /* (a very dense hand is thinned evenly: the fit must stay a matter of milliseconds) */ ud[sd] = A; }
          sk.push([o, ud[sd]]); }); /* (every palm point, not a sample: the palm is what is seated on the weapon) */
        const v = new THREE.Vector3(), inside = (grp) => { let n = 0; for (const [o, V] of sk) for (const i of V[grp]) { o.getVertexPosition(i, v); v.applyMatrix4(o.matrixWorld); if (inMesh(v, meshes)) n++; } return n; };
        /* the same with a hair of room: a point within 2.5 mm of going in counts as in (the arm never lands the wrist to the millimetre) */
        const MG = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map((d) => new THREE.Vector3(...d).multiplyScalar(0.0025 * k)), v2 = new THREE.Vector3(), near = (grp) => { let n = 0; for (const [o, V] of sk) for (const i of V[grp]) { o.getVertexPosition(i, v); v.applyMatrix4(o.matrixWorld); let hit = inMesh(v, meshes); for (let q = 0; q < 6 && !hit; q++) hit = inMesh(v2.copy(v).add(MG[q]), meshes); if (hit) n++; } return n; };
        /* the handle's own line (bar, or straight across the knuckles), the hand's knuckle row and how far the two are tipped apart */
        const sg = sd === 'Left' ? -1 : 1, kv = new THREE.Vector3().crossVectors(fN, pN).multiplyScalar(sg).normalize(), wv = bar ? bar.clone().normalize() : kv.clone(); if (wv.dot(kv) < 0) wv.negate();
        const tilt = Math.max(-0.6, Math.min(0.6, Math.round(wv.dot(fN) / Math.max(0.3, wv.dot(kv)) * 20) / 20)), uv = fN.clone().addScaledVector(wv, -fN.dot(wv)).normalize();
        /* a gun's grip hangs below the point the hand is given (the top of the grip): it is measured, and held, a little way down it */
        const down = site === 'ggrip' ? wv.clone().multiplyScalar(wv.y > 0 ? -1 : 1) : null; let dn = 0.034 * k;
        if (down) { /* how far down: the middle finger goes just under the trigger guard, so the first clear space in front of the grip is looked for */
          const pre = sliceGrip(meshes, point.clone().addScaledVector(down, dn), down, uv, pN, k, [0.004 * k, 0.026 * k], [-0.03 * k, 0]);
          if (pre) { const fr0 = pre.cf + pre.hr + 0.014 * k, pp = new THREE.Vector3(); for (let t = 0.012 * k; t <= 0.07 * k; t += 0.003 * k) { pp.copy(point).addScaledVector(down, t).addScaledVector(uv, fr0); if (!inMesh(pp, meshes)) { dn = Math.max(dn, Math.min(0.07 * k, t + Math.max(0.014 * k, 0.12 * len) + 0.003 * k)); break; } } } }
          if (sd === 'Right' && GRIPDN[this.weaponId]) dn = Math.max(dn, GRIPDN[this.weaponId] * k); /* (a body right on top of the grip: held lower) */
        const c = down ? point.clone().addScaledVector(down, dn) : point;
        const sl = site === 'ease' ? null : sliceGrip(meshes, c, down || wv, uv, pN, k, down ? [-0.012 * k, 0.012 * k] : [-0.02 * k, 0, 0.02 * k], down ? [-0.03 * k, 0] : [0, 0]); let G = null;
        put(point.clone().addScaledVector(fN, -len * 0.75).addScaledVector(pN, -0.06 * k)); this.model.updateMatrixWorld(true);
        if (sl) { G = graspFit(this.model, sd, sl.hr / len, tilt, 'H:' + this.def.id, sl.hy / len); if (G && !G.good) G = null; }
        let w;
        if (G) { const C = c.clone().addScaledVector(uv, sl.cf).addScaledVector(pN, sl.cp); w = C.addScaledVector(uv, -G.a * fN.dot(uv) * len).addScaledVector(wv, -G.a * fN.dot(wv) * len).addScaledVector(pN, -G.b * len); }
        if (G) { /* seat the palm on the real grip (the open hand is brought in until its skin touches), then solve the fingers again round the handle where it now lies */
          let d = 0; const lim = G.b * len - sl.hy; for (let t = 0.002 * k; t < lim; t += 0.002 * k) { put(w.clone().addScaledVector(pN, t)); if (inside('palm')) break; d = t; }
          d = Math.max(0, d - 0.003 * k); const bf = Math.round((G.b - d / len) * 100) / 100;
          if (d > 0) { put(w); this.model.updateMatrixWorld(true); const G2 = graspFit(this.model, sd, sl.hr / len, tilt, 'H:' + this.def.id, sl.hy / len, bf); if (G2 && G2.good) { G = G2; w.addScaledVector(pN, (G.b0 = G.b, d)); } } }
        else { // no clean handle to wrap (a hand under a fore-end, a cupped hand): the old closed hand, to be eased off the weapon below
          w = point.clone().addScaledVector(fN, -len * 0.75).addScaledVector(pN, -0.025 * this.h);
          const fj = {}, quats = [], shut = {}, qq = new THREE.Quaternion();
          for (const fn of FINGERS) { fj[fn] = []; for (let j = 1; j <= 3; j++) { const b = B.get(sd + 'Hand' + fn + j); if (!b) continue; const ang = curl * [0, 1.05, 1.25, 0.85][j], q0b = b.quaternion.clone(), la = axis.clone().applyQuaternion(b.getWorldQuaternion(new THREE.Quaternion()).invert()).normalize();
            b.quaternion.copy(q0b).multiply(qq.setFromAxisAngle(la, ang)); b.updateWorldMatrix(false, true); fj[fn].push([b.name, q0b, la, ang]); quats.push([b.name, b.quaternion.clone()]); shut[fn] = (shut[fn] || 0) + ang; } }
          const th = B.get(sd + 'HandThumb1'), th2 = B.get(sd + 'HandThumb2'); if (th) { rotateWorld(th, fN, (sd === 'Left' ? -1 : 1) * 0.35 * curl); quats.push([th.name, th.quaternion.clone()]); if (th2) { rotateWorld(th2, axis, 0.4 * curl); quats.push([th2.name, th2.quaternion.clone()]); } }
          for (const [b, q] of fr) b.quaternion.copy(q);
          G = { a: 0.75, b: 0.25, r: 0.2, kl: 1, quats, key: 'H:' + this.def.id + '|' + sd + '|ease' + curl.toFixed(2), shut, fat: {}, dbg: {}, fj, good: true };
        }
        // seat the palm: straight back off the weapon until none of the palm's own skin is inside it
        put(w); let bn = inside('palm'), bw = w.clone(); for (let n = 1; n <= 12 && bn; n++) { const t = w.clone().addScaledVector(pN, -0.003 * k * n); put(t); const c = inside('palm'); if (c < bn) { bn = c; bw = t; } }
        put(bw); this.model.updateMatrixWorld(true);
        const T = thumbFit(G, this.model, sd, meshes, gk);
        { /* with the fingers and thumb closed the palm's skin has shifted: checked once more as it will really be, and eased back if it now touches */
          for (const [n, q] of T.quats) { const b = this.boneByName.get(n); if (b) b.quaternion.copy(q); } put(bw);
          let c0 = inside('palm'); for (let n = 1; n <= 5 && c0; n++) { const t = bw.clone().addScaledVector(pN, -0.002 * k * n); put(t); const c = inside('palm'); if (c < c0) { c0 = c; bw = t; } } bn = c0; }
        { /* last, on every point of the hand (not a sample) and as the hand will really be: each finger is squeezed shut until its skin meets the weapon, let off a hair, the thumb swung clear, and the whole hand eased back if anything still touches */
          const qq = new THREE.Quaternion(), qi = new THREE.Quaternion(), now = new Map(T.quats.map(([n, q]) => [n, q.clone()])), kz = (0.22 * len) ** 2, kn = new THREE.Vector3();
          /* points of a group inside the weapon; mg: within 2.5 mm counts too; skip: the soft skin right at the knuckle (a handle presses into it) is left out */
          const cnt = (grp, mg, skip) => { let n = 0; for (const [o, V] of sk) for (const i of V[grp]) { o.getVertexPosition(i, v); v.applyMatrix4(o.matrixWorld); if (skip && v.distanceToSquared(kn) < kz) continue; let hit = inMesh(v, meshes); for (let q = 0; mg && q < 6 && !hit; q++) hit = inMesh(v2.copy(v).add(MG[q]), meshes); if (hit) n++; } return n; };
          const turn = (J, a) => { J.ang = a; J.b.quaternion.copy(J.q0).multiply(qq.setFromAxisAngle(J.la, a)); J.b.updateWorldMatrix(false, true); now.set(J.b.name, J.b.quaternion.clone()); };
          const FJ = {}; for (const fn of FINGERS) FJ[fn] = (G.fj[fn] || []).map(([n, q0, la]) => { const b = this.boneByName.get(n); if (!b) return null; qi.copy(q0).invert().multiply(b.quaternion); return { b, q0, la, ang: 2 * Math.atan2(qi.x * la.x + qi.y * la.y + qi.z * la.z, qi.w) }; }).filter(Boolean);
          const settle = () => { for (const fn of FINGERS) { const js = FJ[fn]; if (!js.length) continue;
            js[0].b.getWorldPosition(kn);
            if (!cnt(fn, false, true)) for (let ji = 0; ji < js.length; ji++) { const J = js[ji], mx = [1.5, 1.65, 1.2][ji]; while (J.ang + 0.06 <= mx) { const a0 = J.ang; turn(J, a0 + 0.06); if (cnt(fn, false, true)) { turn(J, a0); break; } } }
            for (let n = 0; n < 40 && cnt(fn, true, true); n++) { const J = js[2] && js[2].ang > 0.02 ? js[2] : js[1] && js[1].ang > 0.02 ? js[1] : js[0]; if (J === js[0] && J.ang <= -0.6) break; turn(J, J === js[0] ? J.ang - 0.05 : Math.max(0, J.ang - 0.05)); } } };
          settle();
          /* long fingers on a slim grip: the first joint lies against the grip, so the easing above opened the whole finger out straight past it. The outer two joints are closed again as far as they go without touching anything more */
          for (const fn of FINGERS) { const js = FJ[fn]; if (js.length < 3 || js[1].ang + js[2].ang > 2.2) continue; js[0].b.getWorldPosition(kn); const c0 = cnt(fn, false, true);
            for (let ji = 1; ji < 3; ji++) { const J = js[ji], mx = [1.5, 1.65, 1.2][ji]; while (J.ang + 0.06 <= mx) { const a0 = J.ang; turn(J, a0 + 0.06); if (cnt(fn, false, true) > c0) { turn(J, a0); break; } } } }
          const t1 = B.get(sd + 'HandThumb1'); let tc = t1 ? cnt('Thumb', true, false) : 0;
          for (let n = 0; n < 14 && tc; n++) { const iq = t1.getWorldQuaternion(new THREE.Quaternion()).invert(), qb = t1.quaternion.clone(); let bq = null, bc = tc;
            for (const ax of [fN, pN, axis]) for (const sg2 of [0.1, -0.1]) { t1.quaternion.copy(qb).multiply(qq.setFromAxisAngle(ax.clone().applyQuaternion(iq).normalize(), sg2)); t1.updateWorldMatrix(false, true); const c = cnt('Thumb', true, false); if (c < bc) { bc = c; bq = t1.quaternion.clone(); } }
            if (!bq) { t1.quaternion.copy(qb); t1.updateWorldMatrix(false, true); break; } t1.quaternion.copy(bq); t1.updateWorldMatrix(false, true); tc = bc; now.set(t1.name, bq.clone()); }
          /* the thumb closes round the handle toward the first finger (a long thumb was left lying straight up the haft, which reads as an open hand): turned a little at a time, whichever way brings its tip nearer the finger without touching the weapon */
          if (site === 'grip' || site === 'ggrip' || site === 'sup') { const tip = B.get(sd + 'HandThumb4') || B.get(sd + 'HandThumb3'), tgt = B.get(sd + 'HandIndex2'), ths = [1, 2, 3].map((j) => B.get(sd + 'HandThumb' + j)).filter(Boolean);
            if (tip && tgt && ths.length && !globalThis.__noThumbWrap) { const tp = new THREE.Vector3(), tg = tgt.getWorldPosition(new THREE.Vector3()), dist = () => tip.getWorldPosition(tp).distanceTo(tg), used = new Map(), cT = cnt('Thumb', true, false); let d0 = dist();
              const greedy = (bs, mxN) => { let d = dist(); for (let n = 0; n < mxN && d > 0.3 * len; n++) { let best = null, bd = d - 1e-4;
                for (const b of bs) { if ((used.get(b) | 0) >= 8) continue; const iq = b.getWorldQuaternion(new THREE.Quaternion()).invert(), qb = b.quaternion.clone();
                  for (const ax of [fN, pN, axis]) for (const s2 of [0.12, -0.12]) { b.quaternion.copy(qb).multiply(qq.setFromAxisAngle(ax.clone().applyQuaternion(iq).normalize(), s2)); b.updateWorldMatrix(false, true); const d2 = dist(); if (d2 < bd && cnt('Thumb', true, false) <= cT) { bd = d2; best = [b, b.quaternion.clone()]; } }
                  b.quaternion.copy(qb); b.updateWorldMatrix(false, true); }
                if (!best) break; best[0].quaternion.copy(best[1]); best[0].updateWorldMatrix(false, true); used.set(best[0], (used.get(best[0]) | 0) + 1); d = bd; } return d; };
              const q0s = ths.map((b) => b.quaternion.clone()), setAll = (qs) => { ths.forEach((b, k2) => b.quaternion.copy(qs[k2])); ths[0].updateWorldMatrix(false, true); };
              d0 = greedy(ths, 22); let bestQ = ths.map((b) => b.quaternion.clone());
              /* the straight way to the finger runs through the handle, so the small steps above stop at once on a long thumb. The thumb's root is also tried swung well out to either side and the outer joints closed from there: this is how it gets round the handle instead of lying along it */
              if (d0 > 0.45 * len && !globalThis.__noThumbGrid) { const SW = [-1.05, -0.55, 0, 0.55, 1.05];
                for (const a1 of SW) for (const a2 of SW) { if (!a1 && !a2) continue; setAll(q0s); used.clear(); const b = ths[0];
                  let iq = b.getWorldQuaternion(new THREE.Quaternion()).invert(); if (a1) { b.quaternion.multiply(qq.setFromAxisAngle(pN.clone().applyQuaternion(iq).normalize(), a1)); b.updateWorldMatrix(false, true); iq = b.getWorldQuaternion(new THREE.Quaternion()).invert(); }
                  if (a2) { b.quaternion.multiply(qq.setFromAxisAngle(fN.clone().applyQuaternion(iq).normalize(), a2)); b.updateWorldMatrix(false, true); }
                  if (cnt('Thumb', true, false) > cT) continue; const d = greedy(ths.slice(1), 10);
                  if (d < d0 - 0.004) { d0 = d; bestQ = ths.map((b2) => b2.quaternion.clone()); } } }
              setAll(bestQ); ths.forEach((b) => now.set(b.name, b.quaternion.clone())); this._thumbD = d0 / len; } }
          const all = () => cnt('palm', true, false) + cnt('Index', false, false) + cnt('Middle', false, false) + cnt('Ring', false, false) + cnt('Pinky', false, false) + cnt('Thumb', false, false);
          let far = false; let c0 = all(); const ways = [pN.clone().negate(), fN.clone().negate(), axis.clone(), axis.clone().negate()];
          for (let n = 0; n < 8 && c0; n++) { let bt = null, bc = c0; for (const st of [0.002, 0.006, 0.018]) { for (const d of ways) { const t = bw.clone().addScaledVector(d, st * k); put(t); const c = all(); if (c < bc) { bc = c; bt = t; } } if (bt) break; } if (!bt) break; bw = bt; c0 = bc; } /* (away from the weapon, back along the fingers, or up or down the handle: whichever clears most) */
          if (c0) { /* nothing nearby is clear (under a fat round body, say): the hand is opened flat, taken straight back off the weapon until it is clear, and closed onto it again from there */
            for (const fn of FINGERS) for (const J of FJ[fn]) turn(J, 0);
            for (let t = 0.004; t <= 0.12; t += 0.004) { const q = bw.clone().addScaledVector(pN, -t * k); put(q); if (!all()) { bw = q; c0 = 0; far = t > 0.03; break; } }
            if (!c0) { settle(); c0 = all(); } }
          put(bw); bn = c0;
          if (!bn && site === 'sup' && far) bn = 98; /* (clear only because the hand left the weapon: a poor hold) */
          if (!bn && site === 'sup') { let sa = 0, sm = 0; for (const fn of FINGERS) for (const J of FJ[fn].slice(0, 2)) { sa += J.ang; sm++; } if (sm && sa / sm < 0.45) bn = 98; } /* (clear of the weapon but lying open on it: counted as a poor hold, so a closed one nearby is preferred) */
          T.quats2 = [...now.entries()]; }
        const tipD = globalThis.__holdDbg ? ['', 'Middle1', 'Middle3', 'Pinky1'].map((n) => { const b = B.get(sd + 'Hand' + n); return b ? this.weapon.worldToLocal(b.getWorldPosition(new THREE.Vector3())).toArray().map((x) => +(x * 100).toFixed(1)) : null; }) : null;
        const off = bw.clone().sub(point);
        S = { sig, wf: off.dot(fN) / k, wp: off.dot(new THREE.Vector3().crossVectors(axis, fN)) / k, wa: off.dot(axis) / k, quats: T.quats2 || T.quats, dbg: { sl, bar: G.r !== 0.2, tilt, tipD, gb: [G.a, G.b, len / k, G.dbg.bt || 0], fat: G.fat, eased: T.quats.map(([n, q], i) => [n.replace(/^.*Hand/, ''), +(2 * Math.acos(Math.min(1, Math.abs(q.dot((G.quats.find((e) => e[0] === n) || [0, q])[1]))))).toFixed(2)]).filter((e) => e[1] > 0.01), palm: bn, shut: G.shut } };
        hand.position.copy(p0); hand.quaternion.copy(q0); for (const [b, q] of fr) b.quaternion.copy(q); this.model.updateMatrixWorld(true);
        for (const m of meshes) m.geometry.dispose();
      }
      HOLDS.set(gk, S); if (globalThis.__holdDbg) (globalThis.__holdT || (globalThis.__holdT = [])).push(+(performance.now() - t0).toFixed(0));
    }
    if (!S) return null;
    const quats = []; for (const [n, q] of S.quats) { const b = S.short ? this.b.get(sd + 'Hand' + n) : this.boneByName.get(n); if (b) quats.push([b, q]); }
    return { wf: S.wf, wp: S.wp, wa: S.wa, quats, dbg: S.dbg };
  }

  // Eye position: just in front of and above the head joint.
  eyeWorld() {
    const hb = this.b.get('Head');
    if (!hb) return this.root.getWorldPosition(new THREE.Vector3()).add(V(0, 1.65, 0));
    const yaw = this.root.getWorldQuaternion(new THREE.Quaternion());
    return hb.getWorldPosition(new THREE.Vector3()).add(V(0, 0.075 * this.h, 0.07 * this.h).applyQuaternion(yaw));
  }

  muzzleWorld() {
    if (!this.weapon) return this.root.getWorldPosition(new THREE.Vector3()).add(V(0, 1.5, 0));
    this.root.updateMatrixWorld(true);
    return this.weapon.userData.muzzle.clone().applyMatrix4(this.weapon.matrixWorld);
  }

  // The two eyes in world space ([left, right] as the character sees them), following the head's aim. `fp` is an
  // offset {x, y, z} (metres at normal size) used in first person to start the beams beside and below the camera.
  eyesWorld(fp = null) {
    const hb = this.b.get('Head'), h = this.h;
    const q = this.root.getWorldQuaternion(new THREE.Quaternion()).multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), this.pitch || 0));
    const base = hb ? hb.getWorldPosition(new THREE.Vector3()) : this.root.getWorldPosition(new THREE.Vector3()).add(V(0, 1.6 * h, 0));
    const out = [];
    for (const sx of [1, -1]) out.push(base.clone().add((fp ? V(sx * fp.x, fp.y, fp.z) : V(sx * 0.033, 0.07, 0.085)).multiplyScalar(h).applyQuaternion(q)));
    return out;
  }

  // A hand's world position (the Web Swing line is drawn from the left one).
  handWorld(sd) {
    const b = this.b.get(sd + 'Hand');
    return b ? b.getWorldPosition(new THREE.Vector3()) : this.root.getWorldPosition(new THREE.Vector3()).add(V(0, 1.4 * this.h, 0));
  }
}

// ---------- Death's scythe poses ----------
// Key poses in the torso frame (x = her left, y up, z forward), relative to the shoulder centre:
// the right-hand grip g, the shaft direction s (butt to head) and the direction the blade points b.
const RK = {
  rest: { g: V(-0.21, -0.36, 0.2), s: V(0.05, 1, 0.3), b: V(0.6, -0.2, 0.8) },
  wind: { g: V(-0.27, -0.06, -0.06), s: V(-0.3, 0.7, -0.65), b: V(0.9, 0.15, -0.3) },
  cut: { g: V(-0.1, -0.3, 0.34), s: V(0.8, 0.1, 0.6), b: V(0.6, -0.1, -0.8) },
  follow: { g: V(0.03, -0.27, 0.22), s: V(0.75, 0.1, -0.4), b: V(-0.4, -0.2, -0.75) },
};
for (const k of Object.values(RK)) { k.s.normalize(); k.b.sub(k.s.clone().multiplyScalar(k.b.dot(k.s))).normalize(); k.q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(k.b, new THREE.Vector3().crossVectors(k.s, k.b), k.s)); }
const _rq = new THREE.Quaternion();
function reaperPose(m, sc, tq, lunge) {
  const T = [[0, RK.rest], [0.26, RK.wind], [0.44, RK.cut], [0.62, RK.follow], [1, RK.rest]];
  let g, q;
  if (m <= 0) { g = RK.rest.g.clone(); q = RK.rest.q.clone(); } else {
    let i = 0; while (i < T.length - 2 && m > T[i + 1][0]) i++;
    let t = clamp01((m - T[i][0]) / (T[i + 1][0] - T[i][0]));
    t = i === 0 ? smooth(t) : i === 1 ? Math.pow(t, 1.5) : i === 2 ? 1 - (1 - t) * (1 - t) : smooth(t);
    g = T[i][1].g.clone().lerp(T[i + 1][1].g, t);
    q = _rq.copy(T[i][1].q).slerp(T[i + 1][1].q, t).clone();
  }
  const gp = sc.clone().add(g.applyQuaternion(tq));
  const gq = tq.clone().multiply(q);
  const left = m > 0 ? smooth(m / 0.12) * (1 - smooth((m - 0.82) / 0.16)) : 0;
  return { gp, gq, left };
}
const clamp01 = (x) => Math.max(0, Math.min(1, x));

function smooth(x) { x = THREE.MathUtils.clamp(x, 0, 1); return x * x * (3 - 2 * x); }

let RIG_UID = 0;
// Hands the blade spans a rig traced this frame to FX.swipe (call right after the rig's anim()).
export function flushSwipes(model, fx) {
  const r = model && model.userData.rig;
  if (!r || !r.swipeOut || !r.swipeOut.length) return;
  const hot = !!model.userData.flaming; // Flaming Weapons: the trail is fire, and flames pour off the blade as it cuts
  for (const s of r.swipeOut) {
    if (hot) { fx.swipe(r.swipeId + ':' + s.k, s.b, s.t, s.c, s.ph, r.firstPerson ? 0.8 : 1.25, [1, 0.42, 0.08], r.firstPerson ? 0.12 : undefined); swingFire(fx, s.b, s.t, r.firstPerson ? 0.5 : (model.userData.fwK || 1)); }
    else fx.swipe(r.swipeId + ':' + s.k, s.b, s.t, s.c, s.ph, r.firstPerson ? 0.75 : 1, undefined, r.firstPerson ? 0.12 : undefined); /* (a shorter trail seen through the eyes) (first person a little stronger: the ribbon now fades wherever it would streak, critic rule 9) */
  }
  r.swipeOut.length = 0;
}

// The four Horde shop owners (Nutty 2026-11-14, from the numbered Mixamo sheets: #43 Uriel, #21 the soldier, #40 Peasant Girl, #20 Elvis).
// Not playable: they only stand behind their counters (hordeshops.js).
export const KEEPER_DEFS = {
  keepMelee: { id: 'keepMelee', name: 'Blacksmith', file: 'm43.glb', tposeArms: true, height: 2.0 },
  keepGun: { id: 'keepGun', name: 'Quartermaster', file: 'm21.glb', tposeArms: true, height: 1.9 },
  keepElem: { id: 'keepElem', name: 'Sage', file: 'm40.glb', tposeArms: true, height: 1.72 },
  keepGear: { id: 'keepGear', name: 'Tinkerer', file: 'king.glb', tposeArms: true, height: 1.85 },
};
export function makeCharacter(id, skin) {
  const def = id === 'death' ? DEATH_DEF : (KEEPER_DEFS[id] || CHAR_BY_ID[id] || CHAR_BY_ID.veteran);
  return new CharacterRig(def, { skin });
}

// A scene-ready character: the realistic rig when its assets loaded, otherwise
// the old procedural humanoid so the game still runs.
export function makeCharacterModel(id, fallback, skin) {
  const rig = makeCharacter(id, skin);
  if (rig.ok) {
    rig.root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
    return rig.root;
  }
  return fallback ? fallback() : rig.root;
}

// Size a character model from makeCharacterModel: the rig scales with its offsets, the fallback humanoid as a whole.
export function setCharacterScale(model, k) {
  const rig = model.userData.rig;
  if (rig) rig.setScale(k); else if (model.scale.x !== k) model.scale.setScalar(k);
}

// Footstep flavour per character (see Audio.footstep).
export const STEP_KIND = { ragmon: 'soft', kratia: 'boot', selena: 'soft', veteran: 'boot', ironwood: 'heavy', gigachad: 'heavy', bonelord: 'bone', scalefang: 'claw', nyx: 'soft', quill: 'soft', knight: 'heavy', ninja: 'soft', corsair: 'boot', grey: 'soft', vanta: 'boot', amara: 'soft' };

// Distance-driven steps: call every frame with the speed and whether the body is on the ground.
// Returns the new stride accumulator; plays at most one step per call.
export function stepAccum(acc, dt, speed, grounded, play) {
  if (!grounded || speed < 1.2) return Math.min(acc, 0.6);
  acc += speed * dt;
  const stride = speed > 8 ? 3.1 : 2.2;
  if (acc >= stride) { acc -= stride; play(Math.min(1, 0.35 + speed / 14)); }
  return acc;
}
