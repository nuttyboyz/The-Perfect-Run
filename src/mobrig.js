// Realistic monsters: each mob type is a skinned, motion-captured creature
// (goblin ghouls, lizardmen, risen skeletons, a hexing clown, an armoured
// juggernaut, spectral wraiths) with a procedural layer on top for posture,
// claw swipes, casting, hit flinches and a falling death.
import * as THREE from 'three';
import { lodSet, lodReady, lodLevel } from './lod.js';
import { PERF } from './perf.js';
const FAR_SOLO = 45; // metres: past this a body drops its small parts (soloParts)
import { MOBS, MOB_MIN_H, MOB_ARMS, MOB_ARM_POOL } from './data.js';
import { MOB_ARM_GEO, mobArmParts } from './mobarms.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { getTemplate, bonesOf } from './characters.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MOB_SIZE, MOB_TALL } from './data.js';
import { animateTail } from './lizard.js';
import { necroRobe, necroStaffParts, necroStaffSleeve } from './necrogear.js';
import { real } from './realmat.js';
import { solidOf } from './solid.js';
import { MocapLayer, MOCAP, mocapReady } from './mocap.js';
import { muOn, BIG_HEAD, HEAD_SCALE } from './mutators.js';
import { WING_KINDS, wingParts } from './mobwings.js';
import { deathKind } from './gore.js';

// h: standing height in metres. hunch: forward lean of the spine (radians).
// float: hover height for spirits. bulk: horizontal thickening.
/* What a body is made of where a blade lands on it: 'metal' (plate and hard armour: sparks and a ring), 'bone' (chips and dust), 'ghost' (a wisp, nothing solid),
   'alien' (their own blood), else flesh. Game.damage picks the hit effect by it. */
const HARD = new Set(['juggernaut', 'bulwark', 'riot', 'trooper', 'gruk', 'warmaiden', 'knight', 'dreadknight', 'gobchief', 'boss3', 'boss13', 'boss15']);
export const NO_MOCAP = { v: false }; /* tests: the hand-built swings */
/* Motion capture moves by what the body holds (mocap.js; clips in assets/mocap.json, made by pw/mocappack.mjs). A mob takes them in turn. */
const MV_ONE = ['chop', 'cut', 'out', 'in', 'ss3', 'ss1', 'jab'], MV_SHIELD = ['ss1', 'ss3', 'chop', 'out', 'in'], MV_TWO = ['gs1', 'chop', 'gs3', 'cut'], MV_FIST = ['hook', 'cross', 'mpunch', 'hookL', 'kick'], MV_ZOMBIE = ['zatk', 'mpunch', 'zatk', 'hook', 'swipe', 'swipeL'], MV_HEAVY = ['slam', 'swipe', 'slam', 'zatk', 'swipeL', 'cross'], MV_STAFF = ['staffcast', 'staff2', 'staff3'], MV_CAST = ['cast1', 'cast2', 'cast3', 'cast5']; /* (slam: both fists raised and driven into the ground; staffcast: one arm thrust out, the staff levelled; cast1/cast2: a two-handed throw and a two-handed push; jab: a short sword thrust, drawn back at once; kick: a front kick; staff2/staff3: one-armed casts, the staff levelled by aimPoint; cast3: thrown from over the head; cast5: an upright two-handed thrust) */
const MV_DIE = { b: ['dieB1', 'dieB2', 'dieB3'], f: ['dieF1', 'dieF2'], h: ['dieH', 'dieB1'] };
const MV_HIT = { l: ['reactL', 'imp2'], r: ['reactR', 'imp3'], f: ['gut', 'imp1'] };
export const MOB_WIND = 0.36, MOB_WIND_BIG = 0.9; /* seconds from the start of a swing to the blow (sim.js lands the damage then) */
export const PLANT_OFF = { v: false };
const MASK = new Float32Array(22).fill(1); /* tests: the old sliding feet */
const _tipOf = new WeakMap();
/* Leg solving for planted feet (Nutty 2026-11-25): world-space two-bone IK with nothing allocated. */
const _pk = Array.from({ length: 14 }, () => new THREE.Vector3()), _pq = Array.from({ length: 5 }, () => new THREE.Quaternion());
function setWQ(bone, qw) { bone.parent.matrixWorld.decompose(_pk[10], _pq[3], _pk[11]); bone.quaternion.copy(_pq[3].invert().multiply(qw)).normalize(); bone.updateMatrixWorld(true); }
function legIK(up, lo, end, t, pole) {
  const a = up.getWorldPosition(_pk[4]), b = lo.getWorldPosition(_pk[5]), c = end.getWorldPosition(_pk[6]);
  const lab = a.distanceTo(b), lbc = b.distanceTo(c), tt = _pk[7].copy(t); let dist = a.distanceTo(tt); const maxR = (lab + lbc) * 0.999;
  if (dist > maxR) { tt.sub(a).setLength(maxR).add(a); dist = maxR; } dist = Math.max(dist, Math.abs(lab - lbc) + 1e-3);
  const d = _pk[8].copy(tt).sub(a).normalize(), pv = _pk[9].copy(pole).sub(a); pv.addScaledVector(d, -pv.dot(d)).normalize();
  const cosA = clamp((lab * lab + dist * dist - lbc * lbc) / (2 * lab * dist), -1, 1), sinA = Math.sqrt(1 - cosA * cosA);
  const e = _pk[12].copy(a).addScaledVector(d, cosA * lab).addScaledVector(pv, sinA * lab);
  _pq[0].setFromUnitVectors(b.sub(a).normalize(), e.sub(a).normalize()); up.getWorldQuaternion(_pq[1]); setWQ(up, _pq[0].multiply(_pq[1]));
  const b2 = lo.getWorldPosition(_pk[5]), c2 = end.getWorldPosition(_pk[6]);
  _pq[0].setFromUnitVectors(c2.sub(b2).normalize(), tt.sub(b2).normalize()); lo.getWorldQuaternion(_pq[1]); setWQ(lo, _pq[0].multiply(_pq[1]));
}
export function hitMat(kind) {
  const k = String(kind || '').replace(/^echo/, 'boss'), l = MOB_LOOKS[k]; if (!l) return 'flesh';
  return l.ghost ? 'ghost' : HARD.has(k) || l.build === 'knight' ? 'metal' : l.build === 'skeleton' ? 'bone' : l.build === 'grey' || l.build === 'alien' ? 'alien' : 'flesh';
}
export const MOB_LOOKS = {
  grunt: { file: 'm04.glb', tposeArms: true, h: 1.8, hunch: 0.32, rough: 0.75 }, // #4 zombie soldier
  runner: { file: 'm07.glb', tposeArms: true, h: 1.62, hunch: 0.6, bulk: 0.9 }, // #7 rotted woman
  spitter: { file: 'xbot.glb', build: 'lizard', body: 'xbot', lizard: { base: 0x5e7a14, belly: 0xe2d27a }, h: 1.8, hunch: 0.25, cast: true },
  crawler: { file: 'xbot.glb', build: 'skeleton', eye: 0xff4a2a, h: 1.4, hunch: 0.95 },
  brute: { file: 'm14.glb', tposeArms: true, h: 3.0, hunch: 0.28, bulk: 1.2, fistK: 0.55, thumbK: 0.001, thumbOut: -0.8, oneHand: true } /* (oneHand: his axe swings with the armed set: diagonals and an overhead, Nutty 2026-11-25) */, // #14 shirtless strongman
  wraith: { file: 'xbot.glb', build: 'skeleton', eye: 0x9fe8ff, h: 2.0, hunch: 0.2, ghost: 0x7fd8ff, float: 0.45 },
  hexer: { file: 'clown.glb', h: 2.0, hunch: 0.1, tint: 0xb9a6d6, cast: true, orb: 0xb06aff },
  ravager: { file: 'm11.glb', tposeArms: true, h: 2.45, hunch: 0.5, bulk: 1.1 }, // #11 dark flesh monster
  juggernaut: { file: 'soldier.glb', h: 3.4, hunch: 0.12, tint: 0x7c7f8c, bulk: 1.25, visor: 0xff3a1a },
  banshee: { file: 'sorceress.glb', h: 1.95, hunch: 0.05, ghost: 0xff8ad0, float: 0.6, cast: true },
  // Flyers: a winged imp that dives, and a bone archer that hovers and shoots.
  gloomwing: { file: 'm10.glb', tposeArms: true, h: 1.55, hunch: 0.35, bulk: 0.9, fly: true, wings: { kind: 'bat', membrane: 0x8a4a6a, bone: 0x2a1820, span: 1 } }, // #10 red flesh
  skyhunter: { file: 'xbot.glb', build: 'skeleton', eye: 0x9fe8ff, h: 1.9, hunch: 0.15, fly: true, hand: 0x9fe8ff, wings: { kind: 'feather', membrane: 0xcfd6dc, bone: 0xd8d0bc, span: 1 } },
  // Summoned from hell by the Zombie Staff: the rigged veteran avatar rotted green-grey (see rotDress), arms out in front, glowing eyes.
  // Variants. gear: rigid props (see buildGear). tele: glow colour while winding up an ability. aura: ambient particles.
  bulwark: { file: 'soldier.glb', h: 2.2, hunch: 0.08, tint: 0x6486bb, bulk: 1.2, visor: 0xffc040, gear: ['tower'], tele: [0.9, 0.9, 1] },
  bomber: { file: 'clown.glb', h: 1.5, hunch: 0.3, tint: 0xf09040, lift: 0.3, gear: ['keg'], tele: [1, 0.45, 0.1], aura: 'spark' },
  pouncer: { file: 'm19.glb', tposeArms: true, h: 1.5, hunch: 0.95, lift: 0.22, bulk: 0.9, gear: ['ridge'], tele: [1, 0.9, 0.3] }, // #19 wrapped mummy
  hatchling: { file: 'xbot.glb', build: 'lizard', body: 'xbot', lizard: { base: 0xe2d41c, belly: 0xfff6a0 }, h: 0.95, hunch: 0.5 },
  cinder: { file: 'xbot.glb', build: 'lizard', body: 'xbot', lizard: { base: 0x9a1c0c, belly: 0xff7a20 }, h: 2.15, hunch: 0.3, gear: ['embers'], aura: 'fire' },
  venomfang: { file: 'clown.glb', h: 1.75, hunch: 0.5, tint: 0xa8e048, lift: 0.2, gear: ['sacs'], aura: 'poison' },
  necro: { file: 'xbot.glb', build: 'skeleton', eye: 0x7dffb0, h: 2.0, hunch: 0.25, gear: ['robe', 'staff'], tele: [0.4, 1, 0.65], aura: 'wisp', fistK: 1 }, /* (fistK: his hand closes round the staff) */
  boneling: { file: 'xbot.glb', build: 'skeleton', eye: 0x7dffb0, h: 1.15, hunch: 0.6 },
  archer: { file: 'soldier.glb', h: 1.9, hunch: 0.15, tint: 0xa48c58, lift: 0.2, gear: ['bow', 'quiver'], tele: [1, 0.95, 0.7] },
  troll: { file: 'm03.glb', tposeArms: true, h: 3.0, hunch: 0.3, lift: 0.16, bulk: 1.3, gear: ['club'] }, // #3 big old man in a coat
  ogre: { file: 'soldier.glb', h: 3.5, hunch: 0.2, tint: 0xc08068, lift: 0.06, bulk: 1.5, slam: true, tele: [1, 0.5, 0.3] }, /* (Nutty 2026-11-25: the stone balls he had for fists are gone; he smashes with his own hands) */
  // Goblins: the ghoul's goblin body, green-skinned, small and quick; the shaman wears a robe and carries a skull staff, the chief a club and a shield.
  goblin: { file: 'm05.glb', tposeArms: true, h: 1.35, hunch: 0.55, bulk: 0.9, lift: 0.08, gear: ['dagger'] }, // #5 purple imp
  gobshaman: { file: 'm23.glb', tposeArms: true, h: 1.5, hunch: 0.35, bulk: 0.9, lift: 0.08, cast: true, orb: 0x8aff30, gear: ['staff'], tele: [0.5, 1, 0.2] }, // #23 red hooded cleric
  gobchief: { file: 'm06.glb', tposeArms: true, h: 2.2, hunch: 0.3, bulk: 1.2, lift: 0.06, slam: true, gear: ['club', 'tower'], tele: [1, 0.7, 0.2] }, // #6 crusader
  // Humans: the hero bodies turned hostile. Cutthroat = the pirate build, Shadow Blade = the ninja, the rifleman a plain soldier, the witch a hooded woman.
  bandit: { file: 'veteran.glb', tposeArms: true, build: 'corsair', h: 1.84, hunch: 0.25, tint: 0xb8a898, gear: ['blade'] }, /* out of the game (Nutty 2026-11-25: he wore Captain Saltvane's coat); see MOBS.bandit */
  rifleman: { file: 'veteran.glb', tposeArms: true, h: 1.9, hunch: 0.15, tint: 0x9a9a8a, gear: ['rifle'], tele: [1, 0.9, 0.6] },
  assassin: { file: 'veteran.glb', tposeArms: true, build: 'ninja', h: 1.74, hunch: 0.3, gear: ['blade'], tele: [0.6, 0.2, 1] },
  witch: { file: 'michelle.glb', h: 1.72, hunch: 0.1, tint: 0x7a5a9a, lift: 0.1, cast: true, orb: 0xc040ff, gear: ['robe'], tele: [0.8, 0.3, 1] },
  // The hidden space map: aliens in every shape and colour. The grey build (the Visitor's body, designs 1 short dome / 2 tall egg / 3 broad brow) in
  // their own skins (skins.js mob_*), plus insectoids, floaters and a bruiser on the other rigs.
  zorp: { file: 'veteran.glb', tposeArms: true, build: 'grey', design: 1, h: 1.15, hunch: 0.35 },
  skree: { file: 'xbot.glb', build: 'lizard', body: 'xbot', lizard: { base: 0x1fb8c8, belly: 0xbff5ff }, h: 2.9, hunch: 0.5 }, // was a knee-high skitterer; Nutty wants nothing small
  gloop: { file: 'veteran.glb', tposeArms: true, build: 'grey', design: 3, h: 1.65, hunch: 0.25, bulk: 1.25 },
  gruk: { file: 'm18.glb', tposeArms: true, h: 3.0, hunch: 0.28, bulk: 1.3, slam: true, tele: [1, 0.5, 0.3] }, // #18 armoured trooper
  lanky: { file: 'veteran.glb', tposeArms: true, build: 'grey', design: 2, h: 2.7, hunch: 0.1, bulk: 0.9, tele: [0.8, 0.5, 1] },
  stinger: { file: 'veteran.glb', tposeArms: true, build: 'grey', design: 1, h: 1.8, hunch: 0.4, tele: [1, 0.9, 0.3] },
  brainer: { file: 'sorceress.glb', h: 2.0, hunch: 0.05, ghost: 0xff7ad0, float: 0.7, cast: true, orb: 0xff5ad0 },
  warden: { file: 'veteran.glb', tposeArms: true, build: 'grey', design: 3, h: 2.6, hunch: 0.15, bulk: 1.3, slam: true, tele: [0.3, 1, 0.9] },
  // The rest of the Mixamo bodies (Nutty 2026-11-05). Their weapons come from MOB_ARM_POOL (data.js), one at random per mob.
  shambler: { file: 'm12.glb', tposeArms: true, h: 1.85, hunch: 0.4, rough: 0.75 }, // #12 rotting man in jeans
  deadcop: { file: 'm13.glb', tposeArms: true, h: 1.85, hunch: 0.35 }, // #13 zombie police officer
  convict: { file: 'm42.glb', tposeArms: true, h: 1.85, hunch: 0.38, rough: 0.8 }, // #42 zombie prisoner in stripes
  trooper: { file: 'm16.glb', tposeArms: true, h: 1.85, hunch: 0.12 }, // #16 helmeted infantryman
  lizardman: { file: 'xbot.glb', build: 'reptilian', h: 1.95, hunch: 0.12 }, /* the old playable Scalefang, now an enemy (Nutty 2026-11-16): one carries a spear, one throws purple plasma */
  warmaiden: { file: 'm17.glb', tposeArms: true, h: 1.85, hunch: 0.1 }, // #17 armoured warrior woman
  riot: { file: 'm21.glb', tposeArms: true, h: 1.9, hunch: 0.1, bulk: 1.05 }, // #21 SWAT trooper
  surgeon: { file: 'surgeon.glb', tposeArms: true, h: 2.6, hunch: 0.2, fly: true, wings: { kind: 'moth', membrane: 0xc9b89a, bone: 0x3a3028, span: 1 } },
  wasp: { file: 'm29.glb', tposeArms: true, h: 2.8, hunch: 0.35, bulk: 0.95, fly: true, wings: { kind: 'insect', membrane: 0xcfe6ee, bone: 0x1a1408, span: 1, alpha: 0.5 } }, // #29 striped alien
  // The Hot Springs Valley's boss and the hidden space map's boss, The Visitor (boss rigs are boss + BOSSES index).
  boss7: { file: 'gus.glb', tposeArms: true, h: 8.6, hunch: 0.3, bulk: 1.0, slam: true, hands: 0x9aff6a }, // old Mossback body retired (goblin body removed 2026-11-05)
  boss8: { file: 'm10.glb', tposeArms: true, build: 'alien', h: 10.5, hunch: 0.08, bulk: 1.0, aim: true, float: 2.4 }, // Nutty 2026-11-14: the new Visitor (Mixamo #10, grey, black eyes); // floats; views.js puts the weapon wall's own Alien Blaster in its hand (Nutty 2026-11-11)
  // Mixamo bosses (Nutty 2026-11-05): the characters' own textures, scaled up to boss height.
  boss9: { file: 'warlord.glb', tposeArms: true, h: 8.0, hunch: 0.12, bulk: 1.0, slam: true, hands: 0x9a3aff },
  boss10: { file: 'archmage.glb', tposeArms: true, h: 7.6, hunch: 0.1, bulk: 1.0, slam: true, hands: 0xff5ad0 },
  boss11: { file: 'flayed.glb', tposeArms: true, h: 8.4, hunch: 0.3, bulk: 1.05, slam: true, hands: 0xff4a3a },
  boss12: { file: 'rotgut.glb', tposeArms: true, h: 7.0, hunch: 0.35, bulk: 1.0, slam: true, hands: 0x9aff4a },
  boss13: { file: 'king.glb', tposeArms: true, h: 8.8, hunch: 0.05, bulk: 1.0, slam: true, hands: 0xffd04a },
  boss14: { file: 'gus.glb', tposeArms: true, h: 8.2, hunch: 0.1, bulk: 1.0, slam: true, hands: 0xffa040 },
  boss15: { file: 'm37.glb', tposeArms: true, h: 8.4, hunch: 0.08, bulk: 1.0, slam: true, gear: ['zweihander'], oneHand: true, two: true }, // Nutty 2026-11-14: Mixamo #37 with a two-handed sword
  // Knights: the player's own plate-armour build as an enemy; the dread knight is bigger, blackened and smashes the ground.
  knight: { file: 'veteran.glb', tposeArms: true, build: 'knight', h: 2.0, hunch: 0.1, bulk: 0.95, gear: ['sword', 'kite'], tele: [0.9, 0.9, 1] },
  dreadknight: { file: 'veteran.glb', tposeArms: true, build: 'knight', h: 2.4, hunch: 0.12, bulk: 1.1, tint: 0x3a2a3a, lift: 0.12, slam: true, gear: ['greatsword'], tele: [1, 0.2, 0.2] },
  // Bosses: giants built from the same bodies, one per round.
  boss0: { file: 'xbot.glb', build: 'skeleton', eye: 0x7dffb0, h: 8.0, hunch: 0.25, bulk: 1.15, slam: true, hands: 0x7dffb0 },
  boss1: { file: 'xbot.glb', build: 'lizard', body: 'xbot', lizard: { base: 0x557f1e, belly: 0xd6e48a }, h: 8.0, hunch: 0.35, bulk: 1.2, slam: true, hands: 0xb6ff4a },
  boss2: { file: 'archmage.glb', tposeArms: true, h: 7.6, hunch: 0.35, bulk: 1.0, slam: true },
  boss3: { file: 'soldier.glb', h: 8.2, hunch: 0.1, tint: 0x9cc4e8, bulk: 1.2, visor: 0x9fe8ff, slam: true },
  boss4: { file: 'warlord.glb', tposeArms: true, h: 8.8, hunch: 0.3, bulk: 1.0, slam: true, hands: 0xff6a1a },
  boss5: { file: 'sorceress.glb', h: 9.2, hunch: 0.0, ghost: 0xb08aff, float: 1.2, cast: true, hands: 0xd9a0ff },
};

// The Zombie Staff's dead: six variants of one grave-risen body (see ZV / rotDress), picked by npc id so five in a row all differ.
for (let i = 0; i < 6; i++) MOB_LOOKS['zombie' + i] = { file: 'veteran.glb', tposeArms: true, rot: true, zv: i, h: 1.34, hunch: 0.7, reach: 1.25, lurch: 1, limp: i % 2 ? -1 : 1 };

// Mobs stand taller (skeletons a bit more still); bosses keep their giant height.
for (const [k, l] of Object.entries(MOB_LOOKS)) {
  if (k.startsWith('boss')) continue;
  const g = MOB_SIZE * MOB_TALL * (l.build === 'skeleton' ? 1.2 : 1);
  l.h *= g; if (l.float) l.float *= MOB_SIZE * MOB_TALL;
}

for (const [k, l] of Object.entries(MOB_LOOKS)) if (k.startsWith('boss')) delete l.hands; // no balls of light on the bosses' hands (Nutty 2026-11-11)
// Fear's echoes: the beaten bosses, back at roughly twice a mob's height.
for (const i of [0, 1, 2, 3, 4, 5, 7, 8, 9, 10, 11, 12, 13, 14, 15]) { const b = MOB_LOOKS['boss' + i]; if (b) MOB_LOOKS['echo' + i] = { ...b, h: (b.h || 8) * 0.5 }; }
// Thermes: the shirtless demonic viking deity (src/thermes.js), purple pulsing skin, blue aura, laser eyes.
// No short mobs (Nutty 2026-11-05): every regular mob stands at least MOB_MIN_H, and its hit size grows with it.
for (const [k, l] of Object.entries(MOB_LOOKS)) {
  if (k.startsWith('boss') || k.startsWith('echo') || !(l.h < MOB_MIN_H)) continue;
  const f = MOB_MIN_H / l.h;
  l.h = MOB_MIN_H; if (l.float) l.float *= f;
  const m = MOBS[k]; if (m) { m.scale *= f; m.height *= f; m.radius *= Math.min(f, 1.35); }
}
MOB_LOOKS.boss6 = { file: 'veteran.glb', tposeArms: true, build: 'thermes', h: 22, hunch: 0.1, bulk: 1.3, slam: true }; // his giant axe is held in his fist: makeVikingAxe below, placed by BossView

const V = (...a) => new THREE.Vector3(...a);
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _r = new THREE.Quaternion();
const AX = V(1, 0, 0), AY = V(0, 1, 0), AZ = V(0, 0, 1);

/* The turn part of a world matrix, the same however the body faces (round 56). A girth-scaled body's bones carry a little shear, so the
   columns of their parents' matrices are not quite square to each other; three.js reads a turn out of such a matrix by whichever of
   its terms is largest, and which one that is changes with the way the body faces on the map: the same zombie folded up to 2 degrees
   more or less under the same overhead, by the way it faced. Squared up here (side axis, then up made square to it) before reading. */
const _wm = new THREE.Matrix4(), _wa = new THREE.Vector3(), _wb = new THREE.Vector3(), _wc = new THREE.Vector3();
function wrot(m, q) { const e = m.elements; _wa.set(e[0], e[1], e[2]).normalize(); _wb.set(e[4], e[5], e[6]); _wb.addScaledVector(_wa, -_wb.dot(_wa)).normalize(); _wc.crossVectors(_wa, _wb); _wm.makeBasis(_wa, _wb, _wc); return q.setFromRotationMatrix(_wm); }

// Rotate a bone about a world axis. Only this bone's world matrix is
// refreshed (from its parent's); children catch up when they are rotated
// next or when the renderer updates the scene graph.
function rotWorld(bone, axisWorld, angle) {
  if (!bone || Math.abs(angle) < 1e-4) return;
  const parent = bone.parent;
  if (globalThis.__oldDq) parent.matrixWorld.decompose(_v1, _q2, _v2); else wrot(parent.matrixWorld, _q2);
  _q.copy(_q2).multiply(bone.quaternion);
  _r.setFromAxisAngle(axisWorld, angle);
  bone.quaternion.copy(_q2.invert().multiply(_r.multiply(_q))).normalize(); /* (round 47: kept at unit length; a parent matrix with any shear left it a little long or short, and three.js turns that into scale: the spine grew by up to 1.5% per bone, so the same zombie stood 3 degrees more or less bent from run to run) */
  bone.updateMatrix();
  bone.matrixWorld.multiplyMatrices(parent.matrixWorld, bone.matrix);
}
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3();
// Refresh a chain's world matrices top-down (after edits to ancestors).
const _SD1 = ['Left', 'Right'], _SD2 = [['Left', 1], ['Right', -1]], _SD3 = [['Left', 1, 0], ['Right', -1, 3]], _SD78 = [['Left', 7], ['Right', 8]]; /* (round 51: the sides as constants, not new arrays on every frame of every death) */
const DIE_SETTLE = [['Spine', 'Neck', 0.8], ['Neck', 'Head', 0.6], ['LeftArm', 'LeftForeArm', 1.6], ['RightArm', 'RightForeArm', 1.6], ['LeftForeArm', 'LeftHand', 1.8], ['RightForeArm', 'RightHand', 1.8], ['LeftUpLeg', 'LeftLeg', 1.4], ['RightUpLeg', 'RightLeg', 1.4], ['LeftLeg', 'LeftFoot', 1.6], ['RightLeg', 'RightFoot', 1.6]]; /* (die(): which bones sink onto the ground, trunk first, and how far each may turn) */
/* die(): three ways a man-sized body can end up lying, picked at random for each death so no two bodies in a row lie the same (critic round 5).
   Per pose: left arm [out from the side, swung fore/aft, elbow bend], right arm [the same three], head turn, left knee, right knee, turn of the whole body (all rad or 0..1). */
const DIE_TUNE = globalThis.__dieTune || (globalThis.__dieTune = { cap: 0.7, capBl: 1.2, pull: 0.9, pullBl: 0.62, slumpK: 1.6, knockT: 0.3, quickT: 0.4, buckle: 0.06, push: 0.065, snap: [0.09, 0.08, 0.04, 0.05] }); /* (push: metres the trunk is driven back along the blow in the first two frames; snap: radians the lower spine, chest, neck and head are each turned along the blow on the hit frame, so the chest goes about 10 degrees and the head about 15) */
const OH_FOLD = globalThis.__ohFold || (globalThis.__ohFold = [0.3, 0.3, 0.2]); /* (radians at the lower spine, the middle and the chest) */
const DIE_POSE = [[1.35, -0.3, 1.2, 0.3, -0.5, 0.9, 0.5, 0.25, 0.95, -0.6], [0.45, -0.6, 0.55, 0.75, -0.2, 1.45, -0.45, 0.85, 0.2, 0.38], [0.8, -0.9, 1.5, 1.3, -0.4, 0.7, 0.2, 0.5, 0.55, 0.65]]; /* (the last: each body lies turned 20-40 degrees off the line of the blow, critic review 6) */
const _dsv = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
const _deu = new THREE.Euler(), _dq = new THREE.Quaternion(), _dq2 = new THREE.Quaternion(), _dUP = new THREE.Vector3(0, 1, 0);
const LEGT = new Float32Array(57 * 3); for (let i = 0; i < 57; i++) { const p = (i - 28) * 0.044; LEGT[i * 3] = p; LEGT[i * 3 + 1] = Math.cos(p); LEGT[i * 3 + 2] = Math.sin(p); } /* (die(): the turns about the upright a leg's bend is searched over, within 70 degrees) */
/* where each recorded fall lays the head, as an angle round the upright in the body's own frame (0 = straight ahead, +Z; measured from the clips' last frames in assets/mocap.json) */
export const DIE_YAW = { dieB1: -3.05, dieB2: 3.0, dieB3: -3.0, dieF1: -0.61, dieF2: 0.23, dieH: -3.12 };
function chain(...bs) { for (const b of bs) if (b) { b.updateMatrix(); b.matrixWorld.multiplyMatrices(b.parent.matrixWorld, b.matrix); } }

// Rotate a bone by a world-space rotation vector (axis * angle): pitch, twist and
// roll of a spine bone become one matrix update instead of three.
const _w = new THREE.Vector3();
function rotVec(bone, x, y, z) {
  if (!bone) return;
  const ang = Math.sqrt(x * x + y * y + z * z);
  if (ang < 1e-4) return;
  const parent = bone.parent;
  if (globalThis.__oldDq) parent.matrixWorld.decompose(_v1, _q2, _v2); else wrot(parent.matrixWorld, _q2);
  _q.copy(_q2).multiply(bone.quaternion);
  _r.setFromAxisAngle(_w.set(x / ang, y / ang, z / ang), ang);
  bone.quaternion.copy(_q2.invert().multiply(_r.multiply(_q))).normalize(); /* (round 47: kept at unit length; a parent matrix with any shear left it a little long or short, and three.js turns that into scale: the spine grew by up to 1.5% per bone, so the same zombie stood 3 degrees more or less bent from run to run) */
  bone.updateMatrix();
  bone.matrixWorld.multiplyMatrices(parent.matrixWorld, bone.matrix);
}

// Body frame of the mob being animated: side, up, forward (3 floats each).
const AXS = new Float64Array(9);
// A mixer only writes a bone when its animated value changed since the last frame. A body held still (frozen, dead) gets the same value
// every frame, so nothing is written, and the extra rotations this rig lays on top of the clip pile up frame after frame: the body
// twists out of shape (Nutty 2026-11-13: frozen enemies distorted). This makes the next update write every bone again.
function rewritePose(mixer) { const b = mixer._bindings, n = mixer._nActiveBindings; if (!b || n === undefined) return; const k = mixer._accuIndex | 0; for (let i = 0; i < n; i++) { const pm = b[i]; pm.buffer[k * pm.valueSize + pm.valueSize] = NaN; } }
function rv(bone, pitch, twist, roll) {
  rotVec(bone, AXS[0] * pitch + AXS[3] * twist + AXS[6] * roll, AXS[1] * pitch + AXS[4] * twist + AXS[7] * roll, AXS[2] * pitch + AXS[5] * twist + AXS[8] * roll);
}
const { smoothstep: ss, clamp } = THREE.MathUtils;
const _bw = Array.from({ length: 8 }, () => new THREE.Vector3());
const _wl = Array.from({ length: 8 }, () => new THREE.Vector3());
const _ik = Array.from({ length: 8 }, () => new THREE.Vector3()), _iq = Array.from({ length: 6 }, () => new THREE.Quaternion());
const TAU = Math.PI * 2;
// Attack/hit timing helpers.
const TWOP = [0.1, -0.2, 0.16, 0.35, 0.1];
/* Mob swing keys: [u, armRaise, armSweep, foreBend, torso twist, lean forward, lunge (body heights), wrist (+ cocks the blade back; a spear tips forward)]. Wind-up to 0.32, the strike
   through the target 0.32-0.46, follow-through to 0.64, back to the guard at 1. left = the free arm's swing offset. */
const SWING = {
  diagR: { left: 0.25, k: [[0, 0, 0, 0, 0, 0, 0, 0], [0.32, 2.15, -0.95, -1.25, -0.5, -0.12, -0.06, 0.75], [0.4, 1.2, -0.1, -0.5, 0, 0.15, 0.12, 0.35], [0.46, 0.45, 0.6, -0.2, 0.32, 0.3, 0.26, -0.25], [0.64, -0.1, 1.0, -0.15, 0.45, 0.34, 0.28, -0.55], [1, 0, 0, 0, 0, 0, 0, 0]] },
  diagL: { left: -0.15, k: [[0, 0, 0, 0, 0, 0, 0, 0], [0.32, 2.0, 0.8, -1.45, 0.38, -0.1, -0.05, 0.7], [0.4, 1.15, 0.2, -0.6, 0.05, 0.14, 0.12, 0.3], [0.46, 0.45, -0.45, -0.2, -0.28, 0.28, 0.25, -0.25], [0.64, -0.05, -0.85, -0.12, -0.38, 0.32, 0.27, -0.5], [1, 0, 0, 0, 0, 0, 0, 0]] },
  over: { left: 0.1, k: [[0, 0, 0, 0, 0, 0, 0, 0], [0.32, 2.85, -0.15, -1.65, -0.1, -0.26, -0.07, 0.85], [0.4, 1.9, -0.05, -0.6, -0.03, 0.12, 0.12, 0.4], [0.47, 0.85, 0.05, -0.15, 0.02, 0.4, 0.28, -0.2], [0.64, 0.12, 0.05, -0.12, 0.04, 0.45, 0.3, -0.45], [1, 0, 0, 0, 0, 0, 0, 0]] },
  staff: { left: 0.3, k: [[0, 0, 0, 0, 0, 0, 0, 0], [0.3, 2.2, -0.25, -1.0, -0.22, -0.12, -0.02, 0], [0.46, 1.35, 0, -0.25, 0.16, 0.2, 0.08, 0], [0.68, 1.3, 0, -0.25, 0.16, 0.2, 0.08, 0], [1, 0, 0, 0, 0, 0, 0, 0]] },
  thrust: { left: 0.2, k: [[0, 0, 0, 0, 0, 0, 0, 0], [0.3, 0.75, -0.45, -1.55, -0.48, -0.06, -0.08, 1.25], [0.38, 1.1, -0.15, -0.8, -0.1, 0.12, 0.12, 1.65], [0.46, 1.38, 0.05, -0.05, 0.26, 0.3, 0.34, 2.1], [0.62, 1.35, 0.05, -0.08, 0.26, 0.3, 0.34, 2.08], [1, 0, 0, 0, 0, 0, 0, 0]] },
};
// Monotone cubic through the keys, every channel at once (smooth, no dead stops between keys, never past a key).
const _sw = new Float64Array(7);
function sampleSwing(sw, u) {
  const k = sw.k, n = k.length;
  let i = 0; while (i < n - 2 && u > k[i + 1][0]) i++;
  const t0 = k[i][0], t1 = k[i + 1][0], h = Math.max(1e-4, t1 - t0), x = clamp((u - t0) / h, 0, 1), x2 = x * x, x3 = x2 * x;
  for (let c = 1; c <= 7; c++) {
    const tan = (j) => { if (j <= 0 || j >= n - 1) return 0; const a = (k[j][c] - k[j - 1][c]) / (k[j][0] - k[j - 1][0]), b = (k[j + 1][c] - k[j][c]) / (k[j + 1][0] - k[j][0]); return a * b <= 0 ? 0 : 2 / (1 / a + 1 / b); };
    _sw[c - 1] = (2 * x3 - 3 * x2 + 1) * k[i][c] + (x3 - 2 * x2 + x) * h * tan(i) + (-2 * x3 + 3 * x2) * k[i + 1][c] + (x3 - x2) * h * tan(i + 1);
  }
  return _sw;
}
const STAFFP = [-0.07, -0.3, 0.13, 0.08, -0.04]; // the staff hand: beside the hip, a little forward; the staff leans a touch forward and out
export const BOWP = [0.3, 0.03, 0.12, -0.55, -0.75, 0.1, 0.06];
const wrapPi = (d) => d - TAU * Math.round(d / TAU);

// Walk/run stride of a template, measured once from its own clips: how fast the
// planted foot travels backwards at clip speed (so the body can move at exactly
// that speed and the feet do not skate), plus the cycle phase of the left heel strike
// so the walk and run cycles can share one phase while they blend.
function measureStride(tpl) {
  if (tpl.stride) return tpl.stride;
  const fb = { vw: 1.3 * tpl.scale, vr: 2.2 * tpl.scale, dw: 0.9667, dr: 0.7, ow: 0.208, or: 0.283 };
  try {
    const root = SkeletonUtils.clone(tpl.scene);
    root.scale.setScalar(tpl.scale);
    const b = bonesOf(root);
    const feet = [b.get('LeftFoot'), b.get('RightFoot')];
    if (!feet[0] || !feet[1]) return (tpl.stride = fb);
    const mixer = new THREE.AnimationMixer(root);
    const out = { ...fb };
    const N = 36, pos = [new Float32Array((N + 1) * 3), new Float32Array((N + 1) * 3)], p = new THREE.Vector3();
    for (const name of ['walk', 'run']) {
      const clip = tpl.clips[name], dur = clip.duration;
      const act = mixer.clipAction(clip); act.play();
      for (let i = 0; i <= N; i++) {
        act.time = (dur * i) / N; mixer.update(0); root.updateMatrixWorld(true);
        for (let f = 0; f < 2; f++) { feet[f].getWorldPosition(p); p.toArray(pos[f], i * 3); }
      }
      act.stop(); mixer.uncacheAction(clip);
      let sum = 0, cnt = 0, strike = 0;
      for (let f = 0; f < 2; f++) {
        let ymin = 1e9, ymax = -1e9, zi = 0, zmax = -1e9;
        for (let i = 0; i <= N; i++) { const y = pos[f][i * 3 + 1]; if (y < ymin) ymin = y; if (y > ymax) ymax = y; }
        const lim = ymin + 0.25 * (ymax - ymin) + 0.01;
        for (let i = 0; i < N; i++) {
          if (pos[f][i * 3 + 1] < lim && pos[f][(i + 1) * 3 + 1] < lim) { sum += Math.hypot(pos[f][(i + 1) * 3] - pos[f][i * 3], pos[f][(i + 1) * 3 + 2] - pos[f][i * 3 + 2]) / (dur / N); cnt++; }
        }
        if (f === 0) { for (let i = 0; i < N; i++) { const z = pos[0][i * 3 + 2] * Math.cos(tpl.yaw) - pos[0][i * 3] * Math.sin(tpl.yaw); if (z > zmax) { zmax = z; zi = i; } } strike = zi / N; }
      }
      if (cnt > 6) { const v = sum / cnt; if (name === 'walk') { out.vw = v; out.dw = dur; out.ow = strike; } else { out.vr = v; out.dr = dur; out.or = strike; } }
    }
    mixer.uncacheRoot(root);
    out.lw = out.vw * out.dw; out.lr = out.vr * out.dr;
    return (tpl.stride = out);
  } catch (e) { return (tpl.stride = fb); }
}

function ghostMaterial(color) {
  const m = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.6, transparent: true, opacity: 0.55, depthWrite: false, roughness: 0.4, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <dithering_fragment>', `#include <dithering_fragment>
      float fr = pow(clamp(1.0 - abs(dot(normalize(vViewPosition), normal)), 0.0, 1.0), 2.0);
      gl_FragColor.a *= 0.25 + fr * 1.2;
      gl_FragColor.rgb += emissive * fr * 0.8;
      if (any(isnan(gl_FragColor)) || any(isinf(gl_FragColor))) discard;`);
  };
  return m;
}

// Moonlit rim so dark creatures still read against a night scene.
function addRim(m, color = 0x8fa4d8, k = 0.17) { /* (k was 0.55: with the low sun behind them a crowd glowed at every edge and read as glass, critic round 4) */
  if (m.userData.rim) return m;
  m.userData.rim = true;
  const prev = m.onBeforeCompile;
  const hasPrev = prev && prev.toString().includes('sh.');
  m.onBeforeCompile = (sh, r) => {
    if (hasPrev) prev.call(m, sh, r);
    sh.uniforms.uRim = { value: new THREE.Color(color).multiplyScalar(k) };
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uRim;')
      .replace('#include <opaque_fragment>', `{ float rv = clamp(1.0 - abs(dot(normalize(vViewPosition), normal)), 0.0, 1.0); outgoingLight += uRim * rv * rv * rv; }
      #include <opaque_fragment>`);
  };
  const key = hasPrev ? prev.toString() : '';
  m.customProgramCacheKey = () => 'rim|' + key;
  m.needsUpdate = true;
  return m;
}

// Per-type material dressing, applied once to the shared template.
function dress(tpl, look) {
  if (tpl.dressed) return;
  tpl.dressed = true;
  const ghost = look.ghost ? ghostMaterial(look.ghost) : null;
  const done = new Map();
  const fix = (m) => {
    if (done.has(m)) return done.get(m);
    let n = m;
    if (ghost) n = ghost;
    else if (m.onBeforeCompile && m.onBeforeCompile.toString().includes('sh.') && !look.tint) n = m; // custom shader (lizard skin): keep as is
    else {
      n = m.clone();
      if (m.onBeforeCompile && m.onBeforeCompile.toString().includes('sh.')) { n.onBeforeCompile = m.onBeforeCompile; n.customProgramCacheKey = m.customProgramCacheKey; } // a tinted hero kit keeps its wear shader
      if (look.tint && n.color) n.color.multiply(new THREE.Color(look.tint));
      // Dark textures swallow a tint: `lift` adds the tint back as a faint glow so the colour still reads at a glance.
      if (look.tint && look.lift && n.emissive) n.emissive.copy(new THREE.Color(look.tint)).multiplyScalar(look.lift);
      if (look.rough != null && 'roughness' in n) n.roughness = look.rough;
    }
    if (!ghost && (n.isMeshStandardMaterial || n.isMeshPhysicalMaterial)) addRim(n);
    done.set(m, n);
    return n;
  };
  tpl.scene.traverse((o) => {
    if (!o.isMesh || !o.visible) return;
    if (look.visor && /visor/i.test(o.name)) { o.material = new THREE.MeshStandardMaterial({ color: 0x110302, emissive: look.visor, emissiveIntensity: 2.4, roughness: 0.2, metalness: 0.6 }); return; }
    o.material = Array.isArray(o.material) ? o.material.map(fix) : fix(o.material);
    if (ghost) o.castShadow = false;
  });
}

// Rotting dead flesh for a rigged avatar (look.rot): skin goes grey-green with dark necrotic patches, caked grave mud and dried blood
// round the mouth and chest; the clothes are filthy, dark and torn (ragged hems and holes cut with noise); the eyes are milky.
// Done in the shader from the bind-pose position (no extra textures). Each variant (ZV) also cuts parts away in the shader
// (a forearm, a shin, a jaw, a patch of skull, a belly) and glues bone, torn flesh and entrails on as a few merged rigid meshes.
const ROT_GLSL = `
  varying vec3 vBind;
  float vHell = 0.;
  float rh(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float rn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
    return mix(mix(mix(rh(i), rh(i + vec3(1,0,0)), f.x), mix(rh(i + vec3(0,1,0)), rh(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(rh(i + vec3(0,0,1)), rh(i + vec3(1,0,1)), f.x), mix(rh(i + vec3(0,1,1)), rh(i + vec3(1,1,1)), f.x), f.y), f.z); }`;
function rotMaterial(src, kind, y0, hh, zc) {
  const m = new THREE.MeshStandardMaterial({ map: src.map || null, color: src.color ? src.color.clone() : 0xffffff, roughness: kind === 'skin' ? 0.82 : 0.95, metalness: 0, side: kind === 'skin' || kind === 'shoe' ? THREE.FrontSide : THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBind;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBind = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>' + ROT_GLSL + (kind === 'shoe' ? 'const bool kind_shoe = true;' : 'const bool kind_shoe = false;'))
      .replace('#include <color_fragment>', `#include <color_fragment>
        ${zc.cut}
        vec3 q = vBind * ${(1 / hh * 1.8).toFixed(3)};
        float ny = (vBind.y - ${y0.toFixed(4)}) / ${hh.toFixed(4)};
        float lum = dot(diffuseColor.rgb, vec3(.3, .59, .11));
        float bl = rn(q * 5.) * .6 + rn(q * 13.) * .4;
        ${kind === 'skin' ? `
        vec3 flesh = mix(vec3(lum) * vec3(.62, .82, .5), vec3(.27, .36, .22), .45);
        flesh = mix(flesh, vec3(.13, .19, .15), smoothstep(.42, .7, bl));
        flesh *= .75 + .5 * rn(q * 31.);
        float wound = smoothstep(.84, .88, rn(q * 13. + 21.));
        flesh = mix(flesh, vec3(.34, .05, .03), wound);
        flesh = mix(flesh, vec3(.1, .05, .04), smoothstep(.8, .9, rn(q * 17. + 1.)) * .8);
        float vein = smoothstep(.02, .0, abs(rn(q * 5. + 3.) - .5)) * smoothstep(.55, .8, rn(q * 2. + 9.));
        diffuseColor.rgb = flesh;
        vHell = 0.;` : `
        vec3 rag = vec3(lum) * vec3(.5, .46, .4) * .7;
        rag = mix(rag, vec3(.16, .04, .03), smoothstep(.66, .78, rn(q * 6. + 4.)) * .85);
        rag = mix(rag, vec3(.07, .06, .05), smoothstep(.5, .75, rn(q * 9. + 8.)) * .7);
        diffuseColor.rgb = rag * (.5 + .6 * bl);
        float cut = ${kind === 'top' ? 'ny - (.5 + .09 * rn(q * 12.))' : kind === 'bottom' ? 'ny - (.1 + .1 * rn(q * 11.))' : '1.'};
        if (kind_shoe) diffuseColor.rgb = vec3(lum) * .3;
        if (cut < 0. || rn(q * 15. + 2.) > .83) discard;`}
        ${zc.blood}
        float mud = smoothstep(.5, .78, rn(q * 4. + 11.) * .65 + (1. - ny) * .45 + rn(q * 23.) * .15);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.2, .14, .09) * (.7 + .5 * rn(q * 30.)), mud * ${kind === 'skin' ? '.6' : '.85'});`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        ${kind === 'skin' ? 'totalEmissiveRadiance += vec3(1., .3, .04) * vHell * 0.36; /* (30% of what it was: the orange glow lit whole crowds, critic round 4) */' : ''}`);
  };
  addRim(m, 0xff6a2a, 0.04);
  m.customProgramCacheKey = () => 'zrot|' + kind + '|' + zc.key; // addRim keys the program on the shader source, which is the same for every kind
  return m;
}
// Variants: which parts are gone or torn open. arm/leg: side whose forearm (hand = just the hand) / shin is missing; gut: belly torn open
// with entrails; ribs: ribcage showing; jaw: jaw torn away; skull: a patch of skull showing; strips: hanging strips of flesh.
const ZV = [
  { arm: 'Right', gut: 1, strips: 1 },
  { leg: 'Left', ribs: 1, strips: 1 },
  { jaw: 1, skull: 1, arm: 'Left', hand: 1 },
  { gut: 1, jaw: 1, strips: 1 },
  { ribs: 1, arm: 'Left', skull: 1 },
  { leg: 'Right', skull: 1, gut: 1 },
];
function zombieParts(tpl, hh, vi) {
  const v = ZV[vi % ZV.length], sc = tpl.scene, bones = bonesOf(sc), s = hh / 1.8;
  sc.updateMatrixWorld(true);
  const P = (n) => bones.get(n).getWorldPosition(V());
  const f = (x) => x.toFixed(4), v3 = (p) => f(p.x) + ',' + f(p.y) + ',' + f(p.z);
  const M = {
    bone: new THREE.MeshStandardMaterial({ color: 0xd8cfae, roughness: 0.75 }),
    flesh: new THREE.MeshStandardMaterial({ color: 0x5c1214, roughness: 0.55, side: THREE.DoubleSide }),
    gut: new THREE.MeshStandardMaterial({ color: 0xb87078, roughness: 0.35, emissive: 0x2a0c10 }),
    hole: new THREE.MeshBasicMaterial({ color: 0x240606, side: THREE.DoubleSide }),
  };
  const cut = [], blood = [], key = [vi];
  const add = (bone, geo, mat) => { const m = new THREE.Mesh(geo, mat); sc.add(m); bones.get(bone).attach(m); };
  const sph = (c, r) => cut.push(`if (distance(vBind, vec3(${v3(c)})) < ${f(r)}) discard;`);
  const stain = (c, r, k = 0.85) => blood.push(`{ float b = smoothstep(${f(r)}, ${f(r * 0.3)}, distance(vBind, vec3(${v3(c)})) + (rn(q * 18.) - .5) * ${f(r * 0.8)}); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.24, .03, .04), b * ${f(k)}); }`);
  const ell = (c, rx, ry, rz) => new THREE.SphereGeometry(1, 10, 8).scale(rx * s, ry * s, rz * s).translate(c.x, c.y, c.z);
  const tube = (pts, r, seg = 14) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), seg, r * s, 6);
  const along = (a, b, r, seg = 7) => { const d = b.clone().sub(a), g = new THREE.CylinderGeometry(r * s, r * s * 1.15, d.length(), seg); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.clone().normalize())); return g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); };
  const fwd = (p, d, y = 0) => p.clone().add(V(0, y * s, d * s));
  // dried blood round the mouth and down the chest, on every zombie
  const head = P('Head'), mouth = fwd(head, 0.09, 0.05), chest = fwd(P('Spine2'), 0.12);
  stain(mouth, 0.1 * s); stain(fwd(head, 0.08, -0.04), 0.12 * s, 0.8); stain(chest, 0.2 * s, 0.7); stain(fwd(P('Spine1'), 0.12), 0.14 * s, 0.6);
  // limbs: the shader cuts everything beyond a point along the bone (a half-line, so the hand and fingers go too)
  const limb = (a, b, tmin, r) => cut.push(`{ vec3 a = vec3(${v3(a)}), d = vec3(${v3(b.clone().sub(a))}); float t = dot(vBind - a, d) / dot(d, d); if (t > ${f(tmin)} && length(vBind - a - d * t) < ${f(r)}) discard; }`);
  if (v.arm) {
    const E = P(v.arm + 'ForeArm'), W = P(v.arm + 'Hand'), t = v.hand ? 0.93 : 0.5, C = E.clone().lerp(W, t), dir = W.clone().sub(E).normalize();
    limb(E, W, t, 0.16 * s);
    add(v.arm + 'ForeArm', along(C.clone().addScaledVector(dir, -0.02 * s), C.clone().addScaledVector(dir, 0.07 * s), 0.011), M.bone);
    add(v.arm + 'ForeArm', new THREE.TorusGeometry(0.034 * s, 0.014 * s, 6, 10).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), dir)).translate(C.x, C.y, C.z), M.flesh);
    add(v.arm + 'ForeArm', along(C.clone().addScaledVector(dir, -0.04 * s), C.clone().addScaledVector(dir, 0.01 * s), 0.036), M.flesh);
    stain(C, 0.14 * s, 0.9);
  }
  if (v.leg) {
    const K = P(v.leg + 'Leg'), A = P(v.leg + 'Foot'), t = 0.5, C = K.clone().lerp(A, t), dir = A.clone().sub(K).normalize();
    limb(K, A, t, 0.24 * s);
    add(v.leg + 'Leg', along(C, A.clone().add(V(0, -0.04 * s, 0)), 0.014), M.bone); // a bare shin bone to limp on
    add(v.leg + 'Leg', along(C.clone().addScaledVector(dir, -0.05 * s), C.clone().addScaledVector(dir, 0.03 * s), 0.05), M.flesh);
    stain(C, 0.2 * s, 0.9);
  }
  if (v.gut || v.ribs) {
    const c = v.gut ? fwd(P('Spine'), 0.13, -0.02) : chest.clone().add(V(0, 0.02 * s, 0));
    sph(c, (v.gut ? 0.12 : 0.13) * s);
    add(v.gut ? 'Spine' : 'Spine2', ell(c.clone().add(V(0, 0, -0.035 * s)), 0.1, v.gut ? 0.11 : 0.12, 0.05), M.hole);
    stain(c, 0.2 * s, 0.9);
    if (v.gut) {
      // entrails: thick pink-grey loops spilling out of the belly and hanging down the front of the legs
      const loops = [];
      for (let k = 0; k < 5; k++) {
        const dx = (k - 2) * 0.05 * s, pts = [], len = (0.12 + ((k * 7) % 4) * 0.07) * s;
        for (let j = 0; j <= 7; j++) { const u = j / 7; pts.push(V(c.x + dx + Math.sin(u * 9 + k * 2) * 0.03 * s, c.y + 0.03 * s - u * len, c.z + 0.07 * s + Math.cos(u * 8 + k) * 0.025 * s + u * 0.03 * s)); }
        loops.push(tube(pts, 0.017 + (k % 2) * 0.004, 20));
      }
      add('Hips', mergeGeometries(loops.map((g) => g.toNonIndexed())), M.gut);
    }
    if (v.ribs) {
      const ribs = [], r0 = chest.clone();
      for (let k = 0; k < 5; k++) ribs.push(new THREE.TorusGeometry(0.1 * s, 0.0075 * s, 5, 12, Math.PI).rotateX(Math.PI / 2).scale(1, 1, 0.8).translate(c.x, c.y + (k - 2) * 0.034 * s, c.z - 0.085 * s));
      ribs.push(along(V(c.x, c.y - 0.09 * s, c.z + 0.0), V(c.x, c.y + 0.1 * s, c.z + 0.0), 0.009, 5).toNonIndexed());
      add('Spine2', mergeGeometries(ribs.map((g) => (g.index ? g.toNonIndexed() : g))), M.bone);
    }
  }
  if (v.jaw) {
    const c = fwd(head, 0.075, 0.035);
    sph(c, 0.075 * s);
    add('Head', ell(fwd(head, 0.055, 0.045), 0.06, 0.055, 0.04), M.hole);
    // the torn lower jaw dangling on a strip of flesh, teeth showing
    const jc = fwd(head, 0.1, -0.1);
    add('Head', mergeGeometries([new THREE.TorusGeometry(0.045 * s, 0.009 * s, 5, 10, Math.PI).rotateX(-Math.PI / 2).translate(jc.x, jc.y, jc.z).toNonIndexed(), along(fwd(head, 0.07, 0.0), fwd(head, 0.1, -0.08), 0.008, 5).toNonIndexed()]), M.bone);
    add('Head', along(fwd(head, 0.06, -0.01), fwd(head, 0.09, -0.08), 0.012, 5), M.flesh);
    stain(c, 0.12 * s, 0.9);
  }
  if (v.skull) {
    const c = head.clone().add(V(0.045 * s, 0.17 * s, -0.01 * s));
    sph(c, 0.065 * s);
    add('Head', ell(c.clone().add(V(0, -0.012 * s, 0)), 0.062, 0.05, 0.062), M.hole);
    add('Head', new THREE.SphereGeometry(0.052 * s, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(c.x, c.y - 0.012 * s, c.z), M.bone);
    add('Head', new THREE.TorusGeometry(0.06 * s, 0.01 * s, 5, 12).rotateX(Math.PI / 2).translate(c.x, c.y, c.z), M.flesh);
    stain(c, 0.1 * s, 0.9);
  }
  if (v.strips) {
    const st = [], at = P('Spine2');
    [[0.15, 0.04, 0.1, 0.26, 0.3], [-0.16, 0.0, 0.08, 0.2, -0.25], [0.04, -0.06, 0.13, 0.16, 0.1], [-0.05, 0.08, -0.13, 0.22, 0.2]].forEach(([x, y, z, l, rot]) => {
      st.push(new THREE.BoxGeometry(0.04 * s, l * s, 0.008 * s).translate(0, -l * s / 2, 0).rotateZ(rot).translate(at.x + x * s, at.y + y * s, at.z + z * s));
    });
    add('Spine2', mergeGeometries(st.map((g) => g.toNonIndexed())), M.flesh);
  }
  return { cut: cut.join('\n'), blood: blood.join('\n'), key: key.join('') };
}
function rotDress(tpl, look) {
  const box = new THREE.Box3().setFromObject(tpl.scene), y0 = box.min.y, hh = Math.max(0.1, box.max.y - box.min.y);
  const zc = zombieParts(tpl, hh, look.zv || 0);
  const mats = {};
  const get = (kind, src) => mats[kind + src.uuid] || (mats[kind + src.uuid] = rotMaterial(src, kind, y0, hh, zc));
  tpl.scene.traverse((o) => {
    if (!o.isMesh || o.userData.zpart) return;
    const n = o.name || '';
    if (/Eye/i.test(n)) o.material = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.8, 0.78, 0.5).multiplyScalar(0.85), toneMapped: false }); // milky, dull yellow
    else if (/Head|Body/i.test(n)) o.material = get('skin', o.material);
    else if (/Outfit_Top/i.test(n)) o.material = get('top', o.material);
    else if (/Outfit_Bottom/i.test(n)) o.material = get('bottom', o.material);
    else if (/Footwear/i.test(n)) o.material = get('shoe', o.material);
    else if (/Beard|Teeth/i.test(n)) { o.material = o.material.clone(); o.material.color.multiply(new THREE.Color(0.75, 0.7, 0.45)); }
  });
}

// Collapse a built creature (skinned body plus rigid parts glued to bones)
// into one skinned mesh per material: dozens of draw calls become a few.
function collapse(root) {
  root.updateMatrixWorld(true);
  const bones = []; root.traverse((o) => { if (o.isBone) bones.push(o); });
  const bIdx = new Map(bones.map((b, i) => [b, i]));
  const inverses = bones.map((b) => b.matrixWorld.clone().invert());
  const byMat = new Map();
  const meshes = []; root.traverse((o) => { if (o.isMesh) meshes.push(o); });
  const m4 = new THREE.Matrix4(), acc = new THREE.Matrix4(), tmp = new THREE.Matrix4(), nm = new THREE.Matrix3();
  const v = new THREE.Vector3(), n = new THREE.Vector3();
  // A hero-kit mesh (knight plate, pirate coat, ninja cloth) is one skinned mesh with a material per geometry group: split it into
  // one piece per group so each lands in its material's bucket like any other mesh.
  const pieces = [];
  for (const mesh of meshes) {
    let vis = mesh.visible; for (let p = mesh.parent; p && vis; p = p.parent) vis = p.visible;
    if (!vis) continue;
    if (!Array.isArray(mesh.material)) { pieces.push([mesh, mesh.geometry, mesh.material]); continue; }
    const geo = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
    for (const gr of geo.groups) {
      const sub = new THREE.BufferGeometry();
      for (const [k, a] of Object.entries(geo.attributes)) sub.setAttribute(k, new THREE.BufferAttribute(a.array.slice(gr.start * a.itemSize, (gr.start + gr.count) * a.itemSize), a.itemSize));
      pieces.push([mesh, sub, mesh.material[gr.materialIndex]]);
    }
  }
  for (const [mesh, src, material] of pieces) {
    const cnt = src.attributes.position.count;
    const pos = new Float32Array(cnt * 3), nor = new Float32Array(cnt * 3), uv = new Float32Array(cnt * 2);
    const si = new Uint16Array(cnt * 4), sw = new Float32Array(cnt * 4);
    const P = src.attributes.position, N = src.attributes.normal, U = src.attributes.uv, C = src.attributes.color;
    let rigidBone = null;
    if (!mesh.isSkinnedMesh) { for (let p = mesh.parent; p; p = p.parent) if (p.isBone) { rigidBone = p; break; } }
    const rb = rigidBone ? bIdx.get(rigidBone) : 0;
    for (let i = 0; i < cnt; i++) {
      if (mesh.isSkinnedMesh) {
        const sk = mesh.skeleton, SI = src.attributes.skinIndex, SW = src.attributes.skinWeight;
        acc.set(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
        for (let k = 0; k < 4; k++) {
          const w = SW.getComponent(i, k); if (!w) continue;
          const bone = sk.bones[SI.getComponent(i, k)];
          tmp.multiplyMatrices(bone.matrixWorld, sk.boneInverses[SI.getComponent(i, k)]);
          for (let e = 0; e < 16; e++) acc.elements[e] += tmp.elements[e] * w;
          si[i * 4 + k] = bIdx.get(bone); sw[i * 4 + k] = w;
        }
        m4.multiplyMatrices(acc, mesh.bindMatrix);
      } else {
        m4.copy(mesh.matrixWorld);
        si[i * 4] = rb; sw[i * 4] = 1;
      }
      v.fromBufferAttribute(P, i).applyMatrix4(m4);
      if (v.x !== v.x || v.y !== v.y || v.z !== v.z) v.set(pos[0], pos[1], pos[2]); // a kit's stray NaN vertex (the ninja's cloth has a few) folds into a flat triangle instead of breaking the bounds
      pos.set([v.x, v.y, v.z], i * 3);
      if (N) { nm.getNormalMatrix(m4); n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); nor.set([n.x, n.y, n.z], i * 3); }
      if (U) uv.set([U.getX(i), U.getY(i)], i * 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    if (src.index) g.setIndex(Array.from(src.index.array));
    else g.setIndex([...Array(cnt).keys()]);
    if (!N) g.computeVertexNormals();
    // Vertex colours ride along for materials that read them (every piece in such a bucket gets one, so they still merge).
    if (material.vertexColors) g.setAttribute('color', C && C.itemSize === 3 ? new THREE.BufferAttribute(C.array.slice(0, cnt * 3), 3) : new THREE.BufferAttribute(new Float32Array(cnt * 3).fill(1), 3));
    if (!byMat.has(material)) byMat.set(material, []);
    byMat.get(material).push(g);
  }
  for (const m of meshes) m.removeFromParent();
  const skel = new THREE.Skeleton(bones, inverses);
  for (const [mat, geos] of byMat) {
    const g = mergeGeometries(geos, false);
    if (!g) continue;
    g.computeBoundingSphere();
    const sm = new THREE.SkinnedMesh(g, mat);
    sm.castShadow = true;
    root.add(sm);
    sm.bind(skel, new THREE.Matrix4());
  }
}

// ---------- rigid gear (shields, kegs, staffs, robes ...) ----------
// Pieces are modelled in the creature's own frame (metres for a 1.8 m body; +Y up, +Z forward, +X its left), placed from
// the bones of the rest pose, and glued to a bone as rigid meshes BEFORE collapse(): they get skinned into the body mesh
// and cost one extra draw call per material (not per piece, not per mob).
const GEAR_MATS = {
  steel: () => new THREE.MeshStandardMaterial({ color: 0x8896b0, roughness: 0.38, metalness: 0.75 }),
  gold: () => new THREE.MeshStandardMaterial({ color: 0xd2a22e, roughness: 0.3, metalness: 0.85 }),
  wood: () => new THREE.MeshStandardMaterial({ color: 0x7a5232, roughness: 0.8 }),
  bone: () => new THREE.MeshStandardMaterial({ color: 0xe6dab0, roughness: 0.6 }),
  stone: () => new THREE.MeshStandardMaterial({ color: 0x7c7466, roughness: 0.9 }),
  cloth: () => new THREE.MeshStandardMaterial({ color: 0x1d1830, roughness: 0.95, side: THREE.DoubleSide }),
  rag: () => new THREE.MeshStandardMaterial({ color: 0x3a2e24, roughness: 1, side: THREE.DoubleSide }),
  gun: () => new THREE.MeshStandardMaterial({ color: 0x2b2d31, roughness: 0.42, metalness: 0.7 }),
  poly: () => new THREE.MeshStandardMaterial({ color: 0x18191b, roughness: 0.7, metalness: 0.1 }),
  rust: () => new THREE.MeshStandardMaterial({ color: 0x6b4a36, roughness: 0.75, metalness: 0.45 }),
  iron: () => new THREE.MeshStandardMaterial({ color: 0x5c5f66, roughness: 0.5, metalness: 0.7 }),
  plank: () => new THREE.MeshStandardMaterial({ color: 0x8a6a46, roughness: 0.9 }),
  glowO: () => new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff7a1a).multiplyScalar(2.2), toneMapped: false }),
  glowG: () => new THREE.MeshBasicMaterial({ color: new THREE.Color(0x8aff30).multiplyScalar(2.0), toneMapped: false }),
  glowC: () => new THREE.MeshBasicMaterial({ color: new THREE.Color(0x7dffb0).multiplyScalar(2.2), toneMapped: false }),
  alien: () => new THREE.MeshStandardMaterial({ color: 0x1a2c30, roughness: 0.22, metalness: 0.65 }),
  alienLight: () => new THREE.MeshStandardMaterial({ color: 0x4a6a70, roughness: 0.3, metalness: 0.5 }),
  glowR: () => new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff2a3a).multiplyScalar(2.4), toneMapped: false }),
  glowB: () => new THREE.MeshBasicMaterial({ color: new THREE.Color(0x4aa0ff).multiplyScalar(2.2), toneMapped: false }),
  plasmaD: () => new THREE.MeshBasicMaterial({ color: 0x35106e, toneMapped: false }),
  plasmaL: () => new THREE.MeshBasicMaterial({ color: 0x8a5cf0, transparent: true, opacity: 0.45, depthWrite: false, toneMapped: false, side: THREE.BackSide }),
  // enemy hand weapons (mobarms.js): forged steel, leather and wood, rusted iron; the colours ride on the vertices
  wSteel: () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.8, envMapIntensity: 1.2 }),
  wSoft: () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.0 }),
  wRust: () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.55 }),
  axeSteel: () => new THREE.MeshStandardMaterial({ color: 0x9aa2b0, roughness: 0.3, metalness: 0.9 }),
  axeHaft: () => new THREE.MeshStandardMaterial({ color: 0x2a1c14, roughness: 0.75 }),
  // the Necromancer's kit (necrogear.js): scanned-surface materials, colours on the vertices. The odd scale gives each its own instance.
  nWool: () => { const m = real('wool', { scale: 2.503 }); m.side = THREE.DoubleSide; return m; },
  nWood: () => real('wood', { scale: 2.003 }), nBone: () => real('bone', { scale: 2.003 }), nIron: () => real('plate', { scale: 2.003 }),
  nHide: () => real('leather', { scale: 3.003 }), nRope: () => real('rope', { scale: 5.003 }),
  nFeather: () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide }),
};
// Weapons a mob carries from MOB_ARMS: on armed types the template leaves its old weapon out and each mob gets its own.
/* A real shield on the arm (Nutty 2026-11-25: the Knight Errant's shield went straight through him). Like the player's (characters.js) it is
   its own piece, not glued into the skin: every frame it is set on the forearm standing upright, its face turned out at his side while he
   carries it and square to the front while he blocks. */
const KITE_MATS = {};
/* The kite shield's painted face (critic round 4: a bare grey placeholder): a field of worn blue with a gold cross, a darker border, scuffs and
   chips down to the steel, painted once on a canvas. Its UVs are the shield shape's own coordinates (x -0.33..0.33, y -0.58..0.42). */
function kiteFace() {
  const N = 256, c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d');
  x.fillStyle = '#1f2f58'; x.fillRect(0, 0, N, N);
  for (let i = 0; i < 2200; i++) { const a = Math.random(); x.fillStyle = `rgba(${a < 0.5 ? '10,16,34' : '70,86,120'},${0.05 + Math.random() * 0.08})`; x.fillRect(Math.random() * N, Math.random() * N, 2 + Math.random() * 6, 1 + Math.random() * 3); }
  x.fillStyle = '#b8922e'; x.fillRect(N * 0.43, N * 0.06, N * 0.14, N * 0.82); x.fillRect(N * 0.14, N * 0.24, N * 0.72, N * 0.12);
  x.strokeStyle = '#151c30'; x.lineWidth = N * 0.05; x.strokeRect(N * 0.02, N * 0.02, N * 0.96, N * 0.96);
  for (let i = 0; i < 140; i++) { x.fillStyle = `rgba(150,150,150,${0.35 + Math.random() * 0.4})`; const r = 1 + Math.random() * 3.5; x.beginPath(); x.ellipse(Math.random() * N, Math.random() * N, r * (1 + Math.random() * 2), r, Math.random() * 3, 0, 7); x.fill(); }
  for (let i = 0; i < 40; i++) { x.strokeStyle = `rgba(20,20,24,${0.25 + Math.random() * 0.3})`; x.lineWidth = 1; x.beginPath(); const sx = Math.random() * N, sy = Math.random() * N; x.moveTo(sx, sy); x.lineTo(sx + (Math.random() - 0.5) * 60, sy + (Math.random() - 0.5) * 30); x.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.repeat.set(1 / 0.66, 1 / 1.0); t.offset.set(0.33 / 0.66, 0.58);
  return new THREE.MeshStandardMaterial({ map: t, metalness: 0.25, roughness: 0.62 });
}
function makeKite(h) {
  const sh = new THREE.Shape();
  sh.moveTo(-0.3, 0.42); sh.lineTo(0.3, 0.42); sh.lineTo(0.33, 0.06); sh.lineTo(0.18, -0.42); sh.lineTo(0, -0.58); sh.lineTo(-0.18, -0.42); sh.lineTo(-0.33, 0.06); sh.closePath();
  const plate = new THREE.ExtrudeGeometry(sh, { depth: 0.05, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.015, bevelSegments: 1 });
  plate.rotateY(Math.PI / 2).translate(-0.02, -0.16, 0); /* its face looks down +x, its top is +y, the arm sits at x 0, the grip in its upper third as a kite shield is really held */
  const boss = mergeGeometries([new THREE.SphereGeometry(0.085, 12, 10).scale(0.55, 1, 1), new THREE.BoxGeometry(0.03, 0.7, 0.06)].map((g) => g.translate(-0.05, -0.14, 0)).map((g) => (g.index ? g.toNonIndexed() : g)));
  const g = new THREE.Group();
  const m1 = KITE_MATS.steel || (KITE_MATS.steel = GEAR_MATS.steel()), m2 = KITE_MATS.gold || (KITE_MATS.gold = GEAR_MATS.gold()), mf = KITE_MATS.face || (KITE_MATS.face = kiteFace());
  for (const [geo, m] of [[plate, [mf, m1]], [boss, m2]]) { const o = new THREE.Mesh(geo, m); o.castShadow = true; o.receiveShadow = true; g.add(o); } /* (the faces painted, the rim bare steel) */
  g.scale.setScalar(0.88 * h / 1.8);
  return g;
}
const _kv = [0, 1, 2, 3, 4].map(() => new THREE.Vector3()), _kq = new THREE.Quaternion(), _km = new THREE.Matrix4(), UPV = new THREE.Vector3(0, 1, 0);
const _rvq = new THREE.Quaternion(), _rvp = new THREE.Quaternion(), _rve = new THREE.Euler();
/* turn a bone by x, y, z in the body's own frame, on top of the pose it already has */
function rvw(bone, x, y, z) { if (!bone) return; _rvq.setFromEuler(_rve.set(x, y, z, 'YXZ')); bone.quaternion.multiply(_rvq).normalize(); bone.updateMatrixWorld(true); }
const WEAPON_GEAR = new Set(['blade', 'dagger', 'sword', 'greatsword', 'zweihander', 'club', 'rifle', ...Object.values(MOB_ARMS).map((a) => a.gear)]);
const SHARED_MATS = {};
const NUDGE = new Map(); export const NUDGES = NUDGE;
function buildGear(tpl, look, names = look.gear, shared = null) {
  const scene = tpl.scene;
  scene.updateMatrixWorld(true);
  const bones = bonesOf(scene), s = look.h / 1.8;
  const toI = new THREE.Matrix4().makeScale(tpl.scale, tpl.scale, tpl.scale).multiply(new THREE.Matrix4().makeRotationY(tpl.yaw));
  const toT = toI.clone().invert(); const mmW = new THREE.Vector3().setFromMatrixScale(toT).x * s * 0.001; /* one millimetre of a 1.8 m body, in the template's space */
  const mats = shared || {};
  const mat = (k) => mats[k] || (mats[k] = (() => { const m = GEAR_MATS[k](); if (m.isMeshStandardMaterial) { const k0 = m.customProgramCacheKey ? m.customProgramCacheKey() : ''; addRim(m); if (k0) { const k1 = m.customProgramCacheKey; m.customProgramCacheKey = () => k1() + '|' + k0; } } return m; })());
  const bp = (n) => (bones.get(n) ? bones.get(n).getWorldPosition(V()).applyMatrix4(toI) : V());
  const ID = { u: V(0, 1, 0), f: V(0, 0, 1) };
  // Frame along a limb: Y runs hand -> elbow (up, once the arm hangs), Z is as far forward as that allows.
  const limb = (hand, fore) => {
    const u = bp(fore).sub(bp(hand)).normalize(), f = V(0, 0, 1).addScaledVector(u, -u.z).normalize();
    return { u, f };
  };
  const put = (bone, matKey, geo, o = [0, 0, 0], fr = ID, rot) => {
    const b = bones.get(bone); if (!b) return;
    const y = fr.u, z = fr.f, x = V().crossVectors(y, z).normalize();
    const M = new THREE.Matrix4().makeBasis(x, y, z);
    const origin = bp(bone).addScaledVector(x, o[0] * s).addScaledVector(y, o[1] * s).addScaledVector(z, o[2] * s);
    M.setPosition(origin);
    if (rot) geo.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot)));
    geo.scale(s, s, s);
    geo.applyMatrix4(M).applyMatrix4(toT);
    const m = new THREE.Mesh(geo, mat(matKey));
    scene.add(m); b.attach(m); return m;
  };
  // An empty marker glued to a bone (the muzzle, the fore-grip): p in the same space bp() works in.
  const mark = (bone, name, p) => { const b = bones.get(bone); if (!b) return; const m = new THREE.Object3D(); m.name = name; m.position.copy(p).applyMatrix4(toT); scene.add(m); b.attach(m); };
  // The closed fist of a hand, from its own finger bones: d along the fingers, k along the knuckles (little finger to index), pn out of
  // the palm, palm = the middle of the grip (relative to the wrist). null on a body without finger bones.
  const fist = (sd, hr = 0.016, tilt = 0, hy = hr) => {
    const g = (n) => bones.get(sd + 'Hand' + n); if (!g('Middle1') || !g('Index1') || !g('Pinky1')) return null;
    const H = bp(sd + 'Hand'), M = bp(sd + 'HandMiddle1'), d = M.clone().sub(H).normalize(), hm = M.distanceTo(H) / s;
    const k = bp(sd + 'HandIndex1').sub(bp(sd + 'HandPinky1')); k.addScaledVector(d, -k.dot(d)).normalize();
    const pn = V().crossVectors(k, d).normalize().multiplyScalar(sd === 'Left' ? -1 : 1);
    if (tilt === true) { const kk = bp(sd + 'HandIndex1').sub(bp(sd + 'HandPinky1')); tilt = Math.round(Math.min(0.4, Math.max(0, kk.dot(d) / (kk.dot(k) || 1))) * 20) / 20; } // (true: along this hand's own knuckle row)
    // the handle rests on the palm's skin and the fingers are closed onto it (graspFit); hr in metres on a 1.8 m body
    const G = graspFit(scene, sd, hr / hm, tilt, look.ck, hy / hm);
    if (!G || !G.good || (NEW_HOLD.size && !NEW_HOLD.has(look.ck))) return { H, d, k, pn, hm, r: 0.016, old: true, tilt, palm: H.clone().lerp(M, 0.82).addScaledVector(pn, 0.034 * s).sub(H) };
    mark(sd + 'Hand', 'grasp:' + G.key, H.clone());
    return { H, d, k, pn, hm, r: G.r * hm, tilt, palm: d.clone().multiplyScalar(G.a * hm * s).addScaledVector(pn, G.b * hm * s) };
  };
  // How thick a handle is where the hand closes on it: parts as [[mat, geo], ...], the handle running along axis ax (0 x, 1 y, 2 z) through c.
  const gripR = (parts, ax = 1, c = [0, 0, 0], half = 0.035, wide = false) => { let m0 = 0, m1 = 0; const i0 = (ax + 1) % 3, i1 = (ax + 2) % 3;
    for (const [, geo] of parts) { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { if (Math.abs(p.getComponent(i, ax) - c[ax]) > half) continue; m0 = Math.max(m0, Math.abs(p.getComponent(i, i0) - c[i0])); m1 = Math.max(m1, Math.abs(p.getComponent(i, i1) - c[i1])); } }
    return m0 && m1 ? (wide ? Math.max(m0, m1) : Math.sqrt(m0 * m1)) : 0.016; };
  // The handle's real cross-section where the hand closes on it: every triangle of the parts is cut by three planes across the grip and
  // the cut's half size is taken along z (across the palm) and x (out of the palm). Guards and bows further than 3.5 cm out are not the handle.
  const gripX = (parts) => { let mz = 0, mx = 0; const A = V(), B = V();
    for (const [, geo] of parts) { const p = geo.attributes.position, ix = geo.index, n = ix ? ix.count : p.count;
      for (let t = 0; t < n; t += 3) { const i = [0, 1, 2].map((q) => (ix ? ix.getX(t + q) : t + q));
        for (const y of [-0.03, 0, 0.03]) for (let e = 0; e < 3; e++) { A.fromBufferAttribute(p, i[e]); B.fromBufferAttribute(p, i[(e + 1) % 3]); if ((A.y - y) * (B.y - y) > 0 || A.y === B.y) continue;
          const k = (y - A.y) / (B.y - A.y), x = A.x + (B.x - A.x) * k, z = A.z + (B.z - A.z) * k; if (x * x + z * z > 0.035 * 0.035) continue; mz = Math.max(mz, Math.abs(z)); mx = Math.max(mx, Math.abs(x)); } } }
    if (!mz || !mx) return [0.016, 0.016]; mz = Math.min(0.028, mz) + 0.001; mx = Math.min(0.028, mx) + 0.001; return Math.abs(mz - mx) < 0.0025 ? [Math.max(mz, mx), Math.max(mz, mx)] : [mz, mx]; };
  // After a weapon's parts are hung in a hand: fit the thumb to the weapon's real shape and point the hand's grasp marker at the result.
  // A weapon that still sits a few millimetres inside the palm's skin after it was hung (thick mitten hands, a fat stock) is eased off
  // it: the smallest shift, of up to 14 mm on a 1.8 m body, that leaves no point of the palm inside. The fingers are refitted after.
  const SPH = []; for (let i = 0; i < 42; i++) { const t = Math.acos(1 - 2 * (i + 0.5) / 42), ph = i * 2.399963; SPH.push(V(Math.sin(t) * Math.cos(ph), Math.sin(t) * Math.sin(ph), Math.cos(t))); }
  const clearPalm = (sd, hb, meshes, wid) => { if (!meshes.length || globalThis.__noClear) return 0; const ck = (look.ck || look.file) + '|' + look.h + '|' + sd + '|' + wid;
    if (NUDGE.has(ck)) { const l = NUDGE.get(ck); if (l) for (const m of meshes) m.position.add(l); return 0; } /* (worked out once for a body and a weapon: every mob of the kind hangs its own copy) */
    NUDGE.set(ck, null); scene.updateMatrixWorld(true);
    /* the skin at the wrist moves over the hand as the wrist bends: the points are taken with the wrist straight and bent each way, all brought back to where the hand is now */
    const pts = [], v = V(), sks = []; scene.traverse((o) => { if (o.isSkinnedMesh && o.geometry.attributes.skinIndex && nearHand(o, sd).length) sks.push(o); });
    { const q0 = hb.quaternion.clone(), m0 = hb.matrixWorld.clone(), qq = new THREE.Quaternion(), inv = new THREE.Matrix4();
      const T = tpl.clips || (tplCache.get(look.ck) || {}).clips, tr = T && T.idle && T.idle.tracks.find((t) => t.name.endsWith(sd + 'Hand.quaternion')), cs = [q0]; if (tr) cs.push(new THREE.Quaternion().fromArray(tr.values, 0)); /* (and round the wrist's own idle pose, which is not the pose the body was built in) */
      for (const qc of cs) for (const [ax, an] of [[null, 0], [V(1, 0, 0), 0.35], [V(1, 0, 0), -0.35], [V(0, 0, 1), 0.35], [V(0, 0, 1), -0.35], [V(1, 0, 0), 0.7], [V(1, 0, 0), -0.7], [V(0, 0, 1), 0.7], [V(0, 0, 1), -0.7], [V(0, 1, 0), 0.5], [V(0, 1, 0), -0.5]]) {
        hb.quaternion.copy(qc); if (ax) hb.quaternion.multiply(qq.setFromAxisAngle(ax, an)); hb.updateWorldMatrix(false, true); inv.copy(hb.matrixWorld).invert();
        for (const o of sks) for (const i of nearHand(o, sd)) { o.getVertexPosition(i, v); v.applyMatrix4(o.matrixWorld).applyMatrix4(inv).applyMatrix4(m0); const c = v.clone(); c.core = !ax; pts.push(c); } }
      hb.quaternion.copy(q0); hb.updateWorldMatrix(false, true); }
    if (!pts.length) return 0; const sides = meshes.map((m) => m.material.side); for (const m of meshes) m.material.side = THREE.DoubleSide;
    const S = solidOf(meshes), q = V(), cnt = (off) => { let n = 0; for (const p of pts) { q.copy(p); if (off) q.sub(off); if (S.inside(q)) n++; } return n; };
    let best = null; const n0 = cnt(null);
    if (n0) { const near = pts.filter((p) => { for (const d of SPH) { q.copy(p).addScaledVector(d, -0.016 * mmW * 1000); if (S.inside(q)) return true; } return S.inside(p); }), o = V(); /* (only points within reach of the largest shift can ever end up inside) */
      const c2 = (off) => { let n = 0; for (const p of near) { q.copy(p).sub(off); if (S.inside(q)) n++; } return n; };
      for (let mm = 1.5; mm <= 14.01 && !best; mm += 1.25) for (const d of SPH) { o.copy(d).multiplyScalar(mm * mmW); if (!c2(o)) { best = o.clone(); o.copy(d).multiplyScalar((mm + 2) * mmW); if (!c2(o)) best.copy(o); /* (2 mm of air where there is room: the skin at the wrist moves as the wrist bends) */ break; } }
      if (!best) { const core = near.filter((p) => p.core), c3 = (off) => { let n = 0; for (const p of core) { q.copy(p).sub(off); if (S.inside(q)) n++; } return n; }; /* no shift clears every bend of the wrist: the one that clears the wrist as it is held, and leaves the fewest points inside when bent */
        let bn = c2(o.set(0, 0, 0)), b0 = c3(o); for (let mm = 1.5; mm <= 14.01; mm += 1.25) for (const d of SPH) { o.copy(d).multiplyScalar(mm * mmW); const k0 = c3(o); if (k0 > b0) continue; const k = c2(o); if (k0 < b0 || k < bn) { b0 = k0; bn = k; best = o.clone(); } } }
      if (globalThis.__nudLog) globalThis.__nudLog.push([ck, n0, near.length, best ? c2(best) : -1]); }
    meshes.forEach((m, i) => { m.material.side = sides[i]; });
    if (best) { const il = new THREE.Matrix3().setFromMatrix4(hb.matrixWorld).invert(); const l = best.clone().applyMatrix3(il); NUDGE.set(ck, l); for (const m of meshes) { m.position.add(l); m.updateMatrixWorld(true); } }
    return n0; };
  const seal = (sd, wid, meshes) => { const hb = bones.get(sd + 'Hand'); if (!hb) return; meshes = meshes.filter(Boolean); clearPalm(sd, hb, meshes, wid); let mk = null; for (const c of hb.children) if ((c.name || '').startsWith('grasp:')) mk = c; if (!mk) return;
    const G = GRASP.get(mk.name.slice(6)); if (!G) return; mk.name = 'grasp:' + thumbFit(G, scene, sd, meshes.filter(Boolean), wid).key; };
  // A gun in the right fist (Nutty 2026-11-14: "make their guns fit inside their hands, gripped"). parts are built barrel along -Y,
  // sights +Z, pistol grip toward -Z; grip = the middle of the pistol grip, which lands in the palm with the fingers wrapped round it;
  // muz = the barrel tip, fore = where the other hand holds it (markers the rig reads).
  const gunPut = (parts, grip, muz, fore) => {
    const F = fist('Right', 0.032, 0, 0.023); let fr, o; // a pistol grip: about 6 cm deep and 4.5 cm thick
    if (F) { fr = { u: F.d.clone().negate(), f: F.k }; const x = V().crossVectors(fr.u, fr.f).normalize(); o = [F.palm.dot(x) / s - grip[0], F.palm.dot(fr.u) / s - grip[1], F.palm.dot(fr.f) / s - grip[2]]; }
    else { fr = limb('RightHand', 'RightForeArm'); o = [0, 0, 0.04]; }
    seal('Right', 'gun' + parts.map(([, g]) => g.attributes.position.count).join('.'), parts.map(([mk, geo]) => put('RightHand', mk, geo, o, fr)));
    const x = V().crossVectors(fr.u, fr.f).normalize(), at = (q) => bp('RightHand').addScaledVector(x, (o[0] + q[0]) * s).addScaledVector(fr.u, (o[1] + q[1]) * s).addScaledVector(fr.f, (o[2] + q[2]) * s);
    mark('RightHand', 'muzzle', at(muz)); if (fore) mark('RightHand', 'foregrip', at(fore));
    mark('RightHand', 'breech', at([muz[0], grip[1], muz[2]])); mark('RightHand', 'gunup', at([muz[0], grip[1], muz[2] + 0.3]));
  };
  const cyl = (r0, r1, h, seg = 10) => new THREE.CylinderGeometry(r1, r0, h, seg);
  const cone = (r, h, seg = 8) => new THREE.ConeGeometry(r, h, seg);
  const ball = (r) => new THREE.SphereGeometry(r, 12, 10);
  const merge = (arr) => mergeGeometries(arr.map((g) => (g.index ? g.toNonIndexed() : g)));
  const G = {
    // Bulwark: a kite shield strapped over the chest.
    tower() {
      const sh = new THREE.Shape();
      sh.moveTo(-0.42, 0.52); sh.lineTo(0.42, 0.52); sh.lineTo(0.46, 0.08); sh.lineTo(0.27, -0.5); sh.lineTo(0, -0.7); sh.lineTo(-0.27, -0.5); sh.lineTo(-0.46, 0.08); sh.closePath();
      const plate = new THREE.ExtrudeGeometry(sh, { depth: 0.07, bevelEnabled: true, bevelSize: 0.025, bevelThickness: 0.02, bevelSegments: 1 });
      plate.scale(0.82, 0.82, 1);
      put('Spine2', 'steel', plate, [0, 0.0, 0.27]);
      put('Spine2', 'gold', merge([ball(0.12).scale(1, 1, 0.55).translate(0, 0.05, 0.16), new THREE.BoxGeometry(0.07, 0.86, 0.04).translate(0, -0.05, 0.12), new THREE.BoxGeometry(0.66, 0.06, 0.04).translate(0, 0.32, 0.12)]), [0, 0.0, 0.27]);
    },
    // Bomber: a powder keg with a lit fuse strapped to its back.
    keg() {
      put('Spine2', 'wood', merge([cyl(0.19, 0.21, 0.5, 12).translate(0, 0, 0), cyl(0.02, 0.02, 0.14, 6).translate(0, 0.31, 0)]), [0, -0.08, -0.3]);
      put('Spine2', 'steel', merge([new THREE.TorusGeometry(0.205, 0.022, 6, 14).rotateX(Math.PI / 2).translate(0, 0.14, 0), new THREE.TorusGeometry(0.205, 0.022, 6, 14).rotateX(Math.PI / 2).translate(0, -0.14, 0)]), [0, -0.08, -0.3]);
      put('Spine2', 'glowO', ball(0.075).translate(0, 0.4, 0), [0, -0.08, -0.3]);
    },
    // Pouncer: a ridge of bone spikes down the back.
    ridge() {
      const at = [['Hips', 0.16], ['Spine', 0.2], ['Spine1', 0.24], ['Spine2', 0.26], ['Neck', 0.2]];
      at.forEach(([bn, h], i) => put(bn, 'bone', cone(0.05 + i * 0.004, h, 6).rotateX(-0.9).translate(0, h / 2, 0), [0, 0.04, -0.14]));
    },
    // Cinderfiend: glowing shoulder and back spikes.
    embers() {
      for (const sd of _SD1) {
        const k = sd === 'Left' ? 1 : -1;
        put(sd + 'Shoulder', 'glowO', merge([cone(0.07, 0.42, 6).rotateZ(-0.5 * k).translate(0.09 * k, 0.22, 0), cone(0.05, 0.28, 6).rotateZ(-0.9 * k).translate(0.13 * k, 0.1, 0.08)]), [0, 0.05, -0.02]);
      }
      put('Spine2', 'glowO', merge([cone(0.06, 0.34, 6).rotateX(-0.6).translate(0, 0.2, 0), cone(0.05, 0.26, 6).rotateX(-0.6).translate(0.14, 0.12, 0), cone(0.05, 0.26, 6).rotateX(-0.6).translate(-0.14, 0.12, 0)]), [0, 0.0, -0.17]);
    },
    // Venomfang: swollen venom sacs on its back.
    sacs() {
      put('Spine2', 'glowG', merge([ball(0.17).translate(0, 0.02, 0), ball(0.12).translate(0.18, -0.12, 0.02), ball(0.1).translate(-0.16, -0.16, 0.0), ball(0.08).translate(0.02, 0.22, 0.04)]), [0, 0, -0.24]);
    },
    // Necromancer: a hooded mantle, a ragged robe and a skull-topped staff.
    robe() { necroRobe({ put, bp, s, has: (n) => !!bones.get(n) }); },
    staff() {
      // Carried upright: the shaft lies along the knuckle row inside the closed fist (MobRig.twoPose stands it up); beside the wrist on a body without finger bones.
      const parts = necroStaffParts(), [gz, gx] = gripX(parts), F = fist('Right', Math.max(gz, gx), true);
      if (F && !F.old) { const w = F.k.clone().addScaledVector(F.d, F.tilt).normalize(), e = F.d.clone().addScaledVector(w, -F.d.dot(w)).normalize(), x = V().crossVectors(w, e).normalize(), palm = F.palm;
        const so = globalThis.__so ?? look.staffOut ?? 0; /* (bone hands: the shaft stands a little further off the palm) */
        const o = [palm.dot(x) / s - 0.004 + so, palm.dot(w) / s - 0.05, palm.dot(e) / s + 0.004];
        seal('Right', 'staff', parts.map(([mk, geo]) => put('RightHand', mk, geo, o, { u: w, f: e })));
        /* Bare bone fingers are far thinner than the flesh hand the fit closes, so they hovered round the shaft (Nutty 2026-11-24). A leather grip as thick as that missing flesh fills the fist: the bones now rest on it. Added after the fit, which still closes on the bare shaft. */
        if (look.build === 'skeleton') for (const [mk, geo] of necroStaffSleeve(Math.max(gz, gx) + 0.07 * F.hm, 0.95 * F.hm)) put('RightHand', mk, geo, o, { u: w, f: e });
        const at = F.H.clone().add(palm); mark('RightHand', 'staffat', at); mark('RightHand', 'stafftop', at.clone().addScaledVector(w, 0.5 * s)); return; }
      const fr = limb('RightHand', 'RightForeArm'); let o = [0, 0, 0.05];
      const x = V().crossVectors(fr.u, fr.f).normalize();
      o[0] += 0.045 * Math.sign(x.x * bp('RightHand').x || 1); // a hand's width clear of the robe
      for (const [mk, geo] of parts) put('RightHand', mk, geo, o, fr);
    },
    bow() {
      const F = fist('Left', 0.0215); let fr, o; const bm = []; // (the bow's grip: 4 cm through with its wrap)
      if (F) { fr = { u: F.k, f: F.d }; const x = V().crossVectors(fr.u, fr.f).normalize(); o = [F.palm.dot(x) / s, F.palm.dot(fr.u) / s, F.palm.dot(fr.f) / s + 0.02]; }
      else { fr = limb('LeftHand', 'LeftForeArm'); o = [0, 0.0, 0.06]; }
      const pts = []; for (let i = 0; i <= 12; i++) { const t = i / 12 * 2 - 1; pts.push(V(0, t * 0.74, -0.34 * t * t)); }
      const line = (a, b, r = 0.005) => { const d = b.clone().sub(a), g = cyl(r, r, d.length(), 4); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.clone().normalize())); const c = a.clone().add(b).multiplyScalar(0.5); return g.translate(c.x, c.y, c.z); };
      const top = V(0, 0.74, -0.34), bot = V(0, -0.74, -0.34), pull = V(0, 0, -0.66);
      bm.push(put('LeftHand', 'wood', merge([new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, 0.017, 6), cone(0.016, 0.07, 6).translate(0, 0.76, -0.35), cone(0.016, 0.07, 6).rotateX(Math.PI).translate(0, -0.76, -0.35)]), o, fr));
      bm.push(put('LeftHand', 'rag', cyl(0.0205, 0.0205, 0.17, 8), o, fr)); if (F) seal('Left', 'bow', bm);
      const sd = put('LeftHand', 'bone', merge([line(top, pull), line(bot, pull)]), o, fr); if (sd) sd.name = 'strDrawn';
      const sl = put('LeftHand', 'bone', line(top, bot), o, fr); if (sl) { sl.name = 'strLoose'; sl.visible = false; }
      const ar = put('LeftHand', 'wood', merge([cyl(0.009, 0.009, 0.8, 5).rotateX(Math.PI / 2).translate(0.044, 0.02, -0.26), new THREE.BoxGeometry(0.002, 0.06, 0.12).translate(0.044, 0.02, -0.6), new THREE.BoxGeometry(0.06, 0.002, 0.12).translate(0.044, 0.02, -0.6)]), o, fr); if (ar) ar.name = 'nock';
      const ah = put('LeftHand', 'steel', cone(0.022, 0.08, 4).rotateX(Math.PI / 2).translate(0.044, 0.02, 0.18), o, fr); if (ah) ah.name = 'nockHead';
      const x = V().crossVectors(fr.u, fr.f).normalize();
      mark('LeftHand', 'pull', bp('LeftHand').addScaledVector(x, (o[0] + 0.044) * s).addScaledVector(fr.u, (o[1] + 0.02) * s).addScaledVector(fr.f, (o[2] - 0.66) * s));
      mark('LeftHand', 'muzzle', bp('LeftHand').addScaledVector(x, o[0] * s).addScaledVector(fr.u, o[1] * s).addScaledVector(fr.f, (o[2] + 0.2) * s));
    },
    quiver() {
      put('Spine2', 'wood', merge([cyl(0.075, 0.085, 0.55, 8).translate(0, 0.0, 0), cone(0.04, 0.12, 4).translate(0.02, 0.34, 0), cone(0.04, 0.12, 4).translate(-0.03, 0.31, 0.03)]), [0.1, 0.02, -0.26], ID, [0.0, 0.0, -0.35]);
    },
    // Cave Troll: a big spiked club.
    club() {
      const fr = limb('RightHand', 'RightForeArm');
      const spikes = []; for (let i = 0; i < 6; i++) { const a = i * 1.05; spikes.push(cone(0.03, 0.11, 5).rotateZ(-Math.PI / 2).translate(0.2, 0, 0).rotateY(a).translate(0, 0.46 + (i % 2) * 0.1, 0)); }
      put('RightHand', 'wood', merge([cyl(0.05, 0.06, 0.7, 8).translate(0, 0.15, 0), cyl(0.1, 0.2, 0.32, 10).translate(0, 0.52, 0), ...spikes]), [0, 0, 0.06], fr);
    },
    // Zombie: ragged strips of cloth hanging off the waist and shoulders.
    rags() {
      const strip = (w, l, tilt) => new THREE.BoxGeometry(w, l, 0.012).translate(0, -l / 2, 0).rotateX(tilt);
      const hips = [[0.14, 0.34, 0.1, 0.3], [-0.12, 0.42, 0.14, 0.4], [0.02, 0.3, -0.05, -0.2], [-0.2, 0.28, 0.1, -0.1], [0.22, 0.26, 0.05, 0.1]];
      put('Hips', 'rag', merge(hips.map(([x, l, tz, rx]) => strip(0.08, l, rx).translate(x, 0.02, 0.17 + tz * 0.3))), [0, -0.02, 0]);
      put('Spine2', 'rag', merge([strip(0.1, 0.34, 0.2).translate(0.12, 0.02, -0.18), strip(0.07, 0.26, -0.1).translate(-0.1, 0.0, -0.2), strip(0.09, 0.22, 0.1).translate(0.0, 0.04, 0.2)]), [0, 0.1, 0]);
      put('LeftArm', 'rag', merge([strip(0.06, 0.2, 0.3).translate(0.0, -0.1, 0.06)]), [0, 0, 0]);
      put('RightArm', 'rag', merge([strip(0.06, 0.26, -0.2).translate(0.0, -0.08, 0.06)]), [0, 0, 0]);
    },
    // Blades. A sword or dagger in the right hand (blade along the forearm's up axis, like the staff), a two-hander for the dread knight.
    blade() {
      const st = merge([new THREE.BoxGeometry(0.06, 0.95, 0.012).translate(0, 0.62, 0), cone(0.03, 0.12, 4).rotateY(Math.PI / 4).translate(0, 1.15, 0)]), gd = merge([new THREE.BoxGeometry(0.22, 0.04, 0.05).translate(0, 0.14, 0), cyl(0.015, 0.015, 0.2, 8).translate(0, 0.02, 0), ball(0.028).translate(0, -0.1, 0)]);
      if (hold([['steel', st.clone().rotateY(-Math.PI / 2)], ['gold', gd.clone().rotateY(-Math.PI / 2)]], 'blade')) return; // in the fist when the body has finger bones
      const fr = limb('RightHand', 'RightForeArm');
      put('RightHand', 'steel', st, [0, 0, 0.05], fr); put('RightHand', 'gold', gd, [0, 0, 0.05], fr);
    },
    dagger() {
      const fr = limb('RightHand', 'RightForeArm');
      put('RightHand', 'steel', merge([new THREE.BoxGeometry(0.045, 0.42, 0.01).translate(0, 0.3, 0), cone(0.022, 0.08, 4).rotateY(Math.PI / 4).translate(0, 0.55, 0)]), [0, 0, 0.05], fr);
      put('RightHand', 'wood', merge([new THREE.BoxGeometry(0.12, 0.03, 0.04).translate(0, 0.08, 0), cyl(0.018, 0.018, 0.14, 6).translate(0, 0.0, 0)]), [0, 0, 0.05], fr);
    },
    sword() {
      const fr = limb('RightHand', 'RightForeArm');
      put('RightHand', 'steel', merge([new THREE.BoxGeometry(0.07, 1.05, 0.014).translate(0, 0.68, 0), cone(0.035, 0.14, 4).rotateY(Math.PI / 4).translate(0, 1.27, 0)]), [0, 0, 0.05], fr);
      put('RightHand', 'gold', merge([new THREE.BoxGeometry(0.26, 0.045, 0.06).translate(0, 0.15, 0), cyl(0.022, 0.022, 0.2, 6).translate(0, 0.02, 0), ball(0.04).translate(0, -0.1, 0)]), [0, 0, 0.05], fr);
    },
    greatsword() {
      const fr = limb('RightHand', 'RightForeArm');
      put('RightHand', 'steel', merge([new THREE.BoxGeometry(0.11, 1.5, 0.02).translate(0, 0.95, 0), cone(0.055, 0.2, 4).rotateY(Math.PI / 4).translate(0, 1.8, 0)]), [0, 0, 0.06], fr);
      put('RightHand', 'gold', merge([new THREE.BoxGeometry(0.36, 0.05, 0.07).translate(0, 0.2, 0), cyl(0.026, 0.026, 0.34, 6).translate(0, 0.0, 0), ball(0.05).translate(0, -0.2, 0)]), [0, 0, 0.06], fr);
    },
    // A true two-hander (Nutty 2026-11-14: "give #37 a two handed sword"): the long grip lies across the closed right fist, blade out past
    // the thumb, and the left hand takes the grip below it (the 'foregrip' marker the rig reaches for).
    zweihander() {
      // The handle runs through the real channel of the closed fist (look.fistAt, measured on this body with pw/gripcheck.mjs: how far
      // along the fingers, how far out of the palm, how wide, all in hand lengths), never through the palm or the fingers.
      const F = fist('Right', 0.017); let fr, o, hm = 0.1, fr0 = 0.017;
      if (F) { hm = F.hm; fr0 = F.r; const c = F.palm;
        fr = { u: F.k, f: F.pn }; const x = V().crossVectors(fr.u, fr.f).normalize(); o = [c.dot(x) / s, c.dot(fr.u) / s - 0.1 * hm, c.dot(fr.f) / s]; } // (the four fingers are centred a little to the ring-finger side of the middle one)
      else { fr = limb('RightHand', 'RightForeArm'); o = [0, 0, 0.06]; }
      const hw = 0.5 * hm, gr = Math.min(0.019, fr0 * 0.93), gy = hw + 0.04, ly = -(2 * hw + 0.012), pe = ly - hw - 0.02; // half a fist, grip radius, guard, left fist, grip end
      const blade = new THREE.BufferGeometry(), W = 0.058, T = 0.017, y0 = gy + 0.05, y1 = y0 + 1.04, y2 = y0 + 1.26; // a diamond-section blade tapering to the point
      { const P = [], ring = (y, w, t) => [[-w, y, 0], [0, y, t], [w, y, 0], [0, y, -t]], a = ring(y0, W, T), b = ring(y1, W * 0.72, T * 0.8), tip = [0, y2, 0];
        for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; P.push(...a[i], ...a[j], ...b[j], ...a[i], ...b[j], ...b[i], ...b[i], ...b[j], ...tip); }
        blade.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); blade.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(P.length / 3 * 2), 2)); blade.computeVertexNormals(); }
      const zm = []; zm.push(put('RightHand', 'wSteel', merge([blade, new THREE.BoxGeometry(0.085, 0.2, 0.03).translate(0, y0 + 0.02, 0).toNonIndexed()]), o, fr)); // (the unsharpened ricasso above the guard)
      zm.push(put('RightHand', 'iron', merge([new THREE.BoxGeometry(0.56, 0.04, 0.05).translate(0, gy + 0.02, 0), ball(0.04).translate(0.28, gy + 0.02, 0), ball(0.04).translate(-0.28, gy + 0.02, 0), ball(0.042).scale(1, 0.8, 1).translate(0, pe - 0.03, 0)]), o, fr));
      zm.push(put('RightHand', 'axeHaft', cyl(gr, gr, gy - pe, 12).translate(0, (gy + pe) / 2, 0), o, fr));
      const x = V().crossVectors(fr.u, fr.f).normalize(), at = (y) => bp('RightHand').addScaledVector(x, o[0] * s).addScaledVector(fr.u, (o[1] + y) * s).addScaledVector(fr.f, o[2] * s);
      mark('RightHand', 'foregrip', at(ly + 0.1 * hm)); mark('RightHand', 'bladeup', at(ly + 0.1 * hm + 0.5));
      seal('Right', 'zwei', zm); fist('Left', gr); // (the other fist closes just as far)
    },
    // Knight Errant: a kite shield on the left forearm.
    kite() {
      const fr = limb('LeftHand', 'LeftForeArm');
      const sh = new THREE.Shape();
      sh.moveTo(-0.3, 0.4); sh.lineTo(0.3, 0.4); sh.lineTo(0.33, 0.05); sh.lineTo(0.18, -0.4); sh.lineTo(0, -0.55); sh.lineTo(-0.18, -0.4); sh.lineTo(-0.33, 0.05); sh.closePath();
      const plate = new THREE.ExtrudeGeometry(sh, { depth: 0.05, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.015, bevelSegments: 1 });
      plate.rotateY(Math.PI / 2);
      put('LeftForeArm', 'steel', plate, [-0.14, 0.12, 0.0], fr);
      put('LeftForeArm', 'gold', merge([ball(0.09).scale(0.55, 1, 1).translate(-0.17, 0.1, 0), new THREE.BoxGeometry(0.03, 0.6, 0.06).translate(-0.17, 0.08, 0)]), [0, 0.0, 0.0], fr);
    },
    // Deserter Rifleman: a bolt-action rifle held across the body in both hands.
    rifle() {
      const fr = limb('RightHand', 'RightForeArm');
      put('RightHand', 'wood', merge([new THREE.BoxGeometry(0.05, 0.5, 0.08).translate(0, 0.1, 0.02), new THREE.BoxGeometry(0.06, 0.26, 0.12).translate(0, -0.22, 0.03)]), [0, 0, 0.05], fr);
      put('RightHand', 'steel', merge([cyl(0.014, 0.014, 0.75, 8).translate(0, 0.72, 0.0), cyl(0.03, 0.03, 0.12, 8).translate(0, 0.28, 0.0), new THREE.BoxGeometry(0.02, 0.1, 0.03).translate(0.05, 0.22, 0.03)]), [0, 0, 0.05], fr);
    },
    // ---- Mob weapons (MOB_ARMS). Guns point along -u: forward once the forearm is raised to hip-fire; stock along the forearm. ----
    arifle() {
      gunPut([['gun', merge([new THREE.BoxGeometry(0.055, 0.5, 0.1).translate(0, -0.16, 0.03), cyl(0.016, 0.016, 0.42, 8).translate(0, -0.6, 0.05), new THREE.BoxGeometry(0.03, 0.06, 0.05).translate(0, -0.36, 0.1), cyl(0.022, 0.022, 0.07, 8).translate(0, -0.8, 0.05)])],
        ['poly', merge([new THREE.BoxGeometry(0.05, 0.08, 0.17).rotateX(0.25).translate(0, -0.24, -0.1), new THREE.BoxGeometry(0.045, 0.3, 0.08).translate(0, 0.2, 0.0), new THREE.BoxGeometry(0.04, 0.05, 0.13).rotateX(-0.3).translate(0, -0.02, -0.075), new THREE.BoxGeometry(0.06, 0.22, 0.05).translate(0, -0.47, 0.0)])]],
        [0, -0.02, -0.075], [0, -0.84, 0.05], [0, -0.47, -0.07]);
    },
    smg() {
      gunPut([['gun', merge([new THREE.BoxGeometry(0.05, 0.34, 0.09).translate(0, -0.1, 0.03), cyl(0.014, 0.014, 0.16, 8).translate(0, -0.34, 0.05)])],
        ['poly', merge([new THREE.BoxGeometry(0.04, 0.06, 0.22).translate(0, -0.14, -0.13), new THREE.BoxGeometry(0.04, 0.05, 0.13).rotateX(-0.3).translate(0, 0.0, -0.075), new THREE.BoxGeometry(0.03, 0.2, 0.03).translate(0, 0.14, 0.04)])]],
        [0, 0.0, -0.075], [0, -0.43, 0.05], globalThis.__smgFore || (look.ck === 'juggernaut' ? [0, -0.3, -0.05] : ['rifleman', 'riot', 'bulwark'].includes(look.ck) ? [0, -0.14, -0.27] : [0, -0.24, -0.07])); /* (2026-11-24: where the other hand goes, per body, so its fingers are not inside the magazine: under the fore-end, or cupping the foot of the magazine) */
    },
    pistol() {
      gunPut([['gun', merge([new THREE.BoxGeometry(0.035, 0.22, 0.05).translate(0, -0.1, 0.075), cyl(0.009, 0.009, 0.03, 6).translate(0, -0.22, 0.085)])],
        ['poly', new THREE.BoxGeometry(0.034, 0.055, 0.14).rotateX(-0.25).translate(0, -0.02, 0.0)]],
        [0, -0.02, 0.0], [0, -0.24, 0.085], null);
    },
    shotgun() {
      gunPut([['gun', merge([cyl(0.02, 0.02, 0.62, 8).translate(0, -0.52, 0.06), cyl(0.015, 0.015, 0.5, 8).translate(0, -0.48, 0.025), new THREE.BoxGeometry(0.055, 0.28, 0.08).translate(0, -0.08, 0.04)])],
        ['wood', merge([cyl(0.032, 0.032, 0.2, 8).translate(0, -0.5, 0.03), new THREE.BoxGeometry(0.05, 0.34, 0.09).translate(0, 0.2, -0.01), new THREE.BoxGeometry(0.04, 0.05, 0.13).rotateX(-0.3).translate(0, 0.02, -0.065)])]],
        [0, 0.02, -0.065], [0, -0.84, 0.06], [0, -0.5, -0.05]);
    },
    crossbow() {
      const pts = []; for (let i = 0; i <= 8; i++) { const t = i / 8 * 2 - 1; pts.push(V(t * 0.36, -0.5 + 0.09 * (1 - t * t), 0.05)); }
      gunPut([['wood', merge([new THREE.BoxGeometry(0.05, 0.62, 0.06).translate(0, -0.22, 0.04), new THREE.BoxGeometry(0.045, 0.22, 0.08).translate(0, 0.16, 0.0), new THREE.BoxGeometry(0.04, 0.05, 0.13).rotateX(-0.3).translate(0, 0.0, -0.05)])],
        ['iron', merge([new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 12, 0.016, 6), new THREE.BoxGeometry(0.72, 0.006, 0.006).translate(0, -0.33, 0.06), new THREE.BoxGeometry(0.012, 0.36, 0.012).translate(0, -0.3, 0.08)])]],
        [0, 0.0, -0.05], [0, -0.55, 0.08], [0, -0.36, -0.04]);
    },
    // The Visitor's Alien Blaster, boss sized: a glossy organic pistol with a red emitter crystal between two prongs. Points along -u like the guns.
    ablaster() {
      const fr = limb('RightHand', 'RightForeArm');
      put('RightHand', 'alien', merge([ball(0.075).scale(0.75, 2.7, 1.05).translate(0, -0.2, 0.07), cone(0.016, 0.2, 5).rotateX(Math.PI).translate(0.05, -0.47, 0.07), cone(0.016, 0.2, 5).rotateX(Math.PI).translate(-0.05, -0.47, 0.07)]), [0, 0.02, 0.0], fr);
      put('RightHand', 'alienLight', merge([new THREE.BoxGeometry(0.02, 0.3, 0.06).translate(0, -0.2, 0.16), new THREE.BoxGeometry(0.05, 0.08, 0.18).rotateX(-0.25).translate(0, 0.0, -0.01)]), [0, 0.02, 0.0], fr);
      put('RightHand', 'glowB', merge([new THREE.OctahedronGeometry(0.036, 0).scale(0.8, 2.0, 0.8).translate(0, -0.44, 0.07), cyl(0.008, 0.008, 0.3, 6).translate(0.058, -0.2, 0.07), cyl(0.008, 0.008, 0.3, 6).translate(-0.058, -0.2, 0.07)]), [0, 0.02, 0.0], fr);
    },
    // Thermes' axe, seen nowhere else: a long dark haft, one huge bearded blade with glowing runes, a back spike and gold bands.
    axe() {
      const fr = limb('RightHand', 'RightForeArm');
      put('RightHand', 'wood', cyl(0.024, 0.028, 0.95, 8).translate(0, 0.33, 0), [0, 0, 0.05], fr);
      const sh = new THREE.Shape(); sh.moveTo(0, -0.05); sh.lineTo(0.08, -0.06); sh.quadraticCurveTo(0.22, -0.12, 0.25, -0.14); sh.quadraticCurveTo(0.28, 0.02, 0.25, 0.16); sh.quadraticCurveTo(0.2, 0.12, 0.08, 0.06); sh.lineTo(0, 0.05); sh.closePath();
      const head = new THREE.ExtrudeGeometry(sh, { depth: 0.022, bevelEnabled: false }).translate(0, 0, -0.011).rotateY(-Math.PI / 2);
      put('RightHand', 'steel', merge([head.translate(0, 0.74, 0.01), new THREE.BoxGeometry(0.05, 0.11, 0.06).translate(0, 0.74, -0.02)]), [0, 0, 0.05], fr);
    },
    mace() {
      const fr = limb('RightHand', 'RightForeArm');
      const spikes = []; for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; spikes.push(cone(0.025, 0.09, 5).rotateZ(-Math.PI / 2).translate(0.1, 0, 0).rotateY(a).translate(0, 0.66 + (i % 2) * 0.05, 0)); }
      put('RightHand', 'wood', cyl(0.024, 0.026, 0.7, 8).translate(0, 0.22, 0), [0, 0, 0.05], fr);
      put('RightHand', 'iron', merge([ball(0.09).translate(0, 0.66, 0), ...spikes, cyl(0.035, 0.035, 0.05, 8).translate(0, -0.12, 0)]), [0, 0, 0.05], fr);
    },
    // The Lizard man's plasma: no gun, a ball of dark purple plasma gathered over his open hand (his body has no finger bones to hold a grip).
    plasmaorb() {
      /* The ball floats just off his PALM (Nutty 2026-11-16: it sat above his arm). Palm side = x of the hand frame; fingers run away from the forearm. The three markers let aimGun turn the palm at the target with the fingers up, and the shot leaves from the ball. */
      const fr = limb('RightHand', 'RightForeArm'), x = V().crossVectors(fr.u, fr.f).normalize(), PS = globalThis.__ps || [0.24, -0.085, 0]; /* (2026-11-24: clear of the hand; at 0.13 his whole hand sat inside the ball) */
      put('RightHand', 'plasmaD', new THREE.SphereGeometry(0.05, 28, 20), PS, fr);
      put('RightHand', 'plasmaL', new THREE.SphereGeometry(0.07, 28, 20), PS, fr);
      const base = bp('RightHand').addScaledVector(fr.u, PS[1] * s).addScaledVector(fr.f, PS[2] * s);
      mark('RightHand', 'breech', base); mark('RightHand', 'muzzle', base.clone().addScaledVector(x, PS[0] * s)); mark('RightHand', 'gunup', base.clone().addScaledVector(fr.u, -0.1 * s));
    },
    spear() {
      const fr = limb('RightHand', 'RightForeArm');
      put('RightHand', 'wood', cyl(0.022, 0.024, 2.0, 8).translate(0, 0.45, 0), [0, 0, 0.05], fr);
      put('RightHand', 'steel', merge([cone(0.045, 0.3, 4).rotateY(Math.PI / 4).scale(1, 1, 0.35).translate(0, 1.6, 0), cyl(0.03, 0.03, 0.08, 8).translate(0, 1.44, 0)]), [0, 0, 0.05], fr);
    },
    pipe() {
      const fr = limb('RightHand', 'RightForeArm');
      put('RightHand', 'rust', merge([cyl(0.026, 0.026, 0.9, 8).translate(0, 0.33, 0), cyl(0.036, 0.036, 0.08, 8).translate(0, 0.78, 0), cyl(0.026, 0.026, 0.14, 8).rotateZ(Math.PI / 2).translate(0.07, 0.8, 0)]), [0, 0, 0.05], fr);
    },
    cleaver() {
      const fr = limb('RightHand', 'RightForeArm');
      put('RightHand', 'wood', new THREE.BoxGeometry(0.035, 0.16, 0.03).translate(0, 0.02, 0), [0, 0, 0.05], fr);
      put('RightHand', 'steel', new THREE.BoxGeometry(0.13, 0.28, 0.008).translate(0.045, 0.24, 0), [0, 0, 0.05], fr);
    },
    plank() {
      const fr = limb('RightHand', 'RightForeArm');
      const nails = []; for (let i = 0; i < 5; i++) nails.push(cyl(0.004, 0.004, 0.12, 4).rotateX(Math.PI / 2).translate(((i % 2) - 0.5) * 0.05, 0.55 + i * 0.07, 0.04));
      put('RightHand', 'plank', new THREE.BoxGeometry(0.1, 0.95, 0.03).translate(0, 0.38, 0), [0, 0, 0.05], fr);
      put('RightHand', 'iron', merge(nails), [0, 0, 0.05], fr);
    },
    machete() {
      const fr = limb('RightHand', 'RightForeArm');
      put('RightHand', 'poly', new THREE.BoxGeometry(0.035, 0.15, 0.03).translate(0, 0.02, 0), [0, 0, 0.05], fr);
      put('RightHand', 'steel', merge([new THREE.BoxGeometry(0.065, 0.6, 0.008).translate(0.01, 0.4, 0), cone(0.035, 0.1, 3).scale(1, 1, 0.2).translate(0.015, 0.74, 0)]), [0, 0, 0.05], fr);
    },
    shovel() {
      const fr = limb('RightHand', 'RightForeArm');
      put('RightHand', 'wood', merge([cyl(0.022, 0.022, 1.1, 8).translate(0, 0.35, 0), new THREE.BoxGeometry(0.14, 0.03, 0.03).translate(0, -0.2, 0)]), [0, 0, 0.05], fr);
      put('RightHand', 'rust', merge([new THREE.BoxGeometry(0.2, 0.28, 0.012).translate(0, 1.04, 0.0), cyl(0.03, 0.03, 0.1, 8).translate(0, 0.88, 0)]), [0, 0, 0.05], fr);
    },
    // Ogre Smasher: stone fists.
    fists() {
      for (const sd of _SD1) put(sd + 'Hand', 'stone', merge([ball(0.12), ball(0.06).translate(0.07, 0.09, 0.07), ball(0.06).translate(-0.07, 0.09, 0.07), ball(0.06).translate(0, 0.1, -0.07)]), [0, 0, 0]);
    },
  };
  // Hand weapons from mobarms.js: gripped in the fist and tipped forward, the edge leading, so a swing of the arm is a swing of the weapon.
  // The grip sits in the palm, lying along the knuckles, where the closed fingers (MobRig.gripHand) wrap it: worked out from the hand's
  // own finger bones, so it fits every body. Bodies without finger bones fall back to a guess from the forearm.
  // A one-hand weapon (parts built grip at the origin along +Y, edge toward +Z) laid in the right fist: the handle lies across the palm
  // along the hand's own knuckle row and each finger closes onto it. false on a body without finger bones.
  const hold = (parts, id) => { const has = (n) => bones.get(n); if (!has('RightHandMiddle1') || !has('RightHandIndex1') || !has('RightHandPinky1')) return false;
    const [hr, hy] = gripX(parts), F = fist('Right', hr, true, hy), d = F.d, k = F.k; // d: along the fingers, k: along the knuckles (little finger to index)
    const w = F.old ? k.clone().multiplyScalar(0.86).addScaledVector(d, 0.5).normalize() : k.clone().addScaledVector(d, F.tilt).normalize(), e = d.clone().addScaledVector(w, -d.dot(w)).normalize(); // weapon axis, and where its edge faces
    const x = V().crossVectors(w, e).normalize(), palm = F.palm, o = [palm.dot(x) / s, palm.dot(w) / s, palm.dot(e) / s];
    seal('Right', id, parts.map(([mk, geo]) => put('RightHand', mk, geo, o, { u: w, f: e }))); return true; };
  for (const id in MOB_ARM_GEO) G['w_' + id] = () => { const parts = mobArmParts(id);
    if (!hold(parts, id)) { const fr = limb('RightHand', 'RightForeArm'); const ms = parts.map(([mk, geo]) => put('RightHand', mk, geo, [0, 0, 0.05], fr, [2.1, 0, 0])).filter(Boolean); if (ms.length) clearPalm('Right', bones.get('RightHand'), ms, id); } };
  for (const n of names) if (G[n]) G[n]();
}

const tplCache = new Map();
/* Bodies rigged with fewer finger bones than a hand has (a mitten rig: one chain bends all four fingers; or only two chains) could not close
   on a weapon at all: everything that fits a fist reads the knuckle row from Index, Middle and Pinky (Nutty 2026-11-29: the Cave Troll's axe
   lay against an open hand). The missing chains are added as plain bones beside the real ones. They carry no skin, but they give the hand
   its full knuckle row, so the fit runs and the real chain closes the fingers round the handle. */
function fillFingers(scene) {
  const B = bonesOf(scene);
  for (const sd of _SD1) {
    const g = (n) => B.get(sd + 'Hand' + n), H = g(''); if (!H) continue;
    const has = ['Index', 'Middle', 'Ring', 'Pinky'].filter((f) => g(f + '1'));
    if (!has.length || (g('Index1') && g('Middle1') && g('Pinky1'))) continue;
    const src = has[0], sp = g(src + '1').position, d = sp.clone().normalize(), L = sp.length();
    let k = null, slots = {};
    if (has.length >= 2) { const o = g(has[has.length - 1] + '1').position; k = sp.clone().sub(o); /* toward the first finger from the last one there is */
      const order = ['Index', 'Middle', 'Ring', 'Pinky'], i0 = order.indexOf(src), i1 = order.indexOf(has[has.length - 1]), step = k.clone().multiplyScalar(1 / (i1 - i0));
      for (const f of order) if (!g(f + '1')) slots[f] = sp.clone().addScaledVector(step, -(order.indexOf(f) - i0));
    } else { const T = g('Thumb1'); k = T ? T.position.clone().sub(sp) : new THREE.Vector3(sd === 'Left' ? -1 : 1, 0, 0); k.addScaledVector(d, -k.dot(d)); if (k.lengthSq() < 1e-10) continue; k.normalize();
      const w = L * 0.75; let n = 0; for (const f of ['Index', 'Middle', 'Ring', 'Pinky']) { if (f !== src) { n++; slots[f] = sp.clone().addScaledVector(k, -w * n / 6); } } }
    for (const f in slots) { let par = H;
      for (let j = 1; j <= 4; j++) { const o = g(src + j); if (!o) break; const b = new THREE.Bone(); b.name = o.name.replace(src, f); b.position.copy(j === 1 ? slots[f] : o.position); b.quaternion.copy(o.quaternion); b.scale.copy(o.scale); par.add(b); par = b; } }
  }
  scene.updateMatrixWorld(true);
}
function mobTemplate(kind) {
  if (tplCache.has(kind)) return tplCache.get(kind);
  const look = MOB_LOOKS[kind];
  if (!look) return null;
  const def = { id: 'mob_' + kind, file: look.file, tposeArms: look.tposeArms, build: look.build, design: look.design, body: look.body, lizard: look.lizard, eye: look.eye, height: look.h };
  const tpl = getTemplate(def);
  look.ck = kind;
  if (tpl && !tpl.scene.userData.fingersFilled) { tpl.scene.userData.fingersFilled = true; fillFingers(tpl.scene); }
  if (tpl) { if (look.rot) rotDress(tpl, look); dress(tpl, look); if (look.gear) buildGear(tpl, look, (MOB_ARM_POOL[kind] ? look.gear.filter((n) => !WEAPON_GEAR.has(n)) : look.gear.filter((n) => n !== 'bow')).filter((n) => n !== 'kite')); collapse(tpl.scene); }
  tplCache.set(kind, tpl);
  return tpl;
}

// One bat wing (the right one; the left is mirrored): arm bones, finger bones and a
// membrane stretched between them. Flap bending is done in the vertex shader.
function wingGeometry(boneCol, memCol) {
  const J = { S: V(0, 0, 0), E: V(1.0, 0.35, 0.25), W: V(2.0, 0.5, 0.05), F1: V(3.5, 0.15, -0.55), F2: V(3.1, -0.1, -1.5), F3: V(2.3, -0.2, -2.2), T: V(0.35, -0.12, -1.6) };
  const P = V(1.5, 0.15, -0.95);
  const ring = [J.S, J.E, J.W, J.F1, J.F2, J.F3, J.T];
  const tris = [];
  const sd = (a, b, c, n) => {
    if (n === 0) { tris.push(a, b, c); return; }
    const ab = a.clone().lerp(b, 0.5), bc = b.clone().lerp(c, 0.5), ca = c.clone().lerp(a, 0.5);
    sd(a, ab, ca, n - 1); sd(ab, b, bc, n - 1); sd(ca, bc, c, n - 1); sd(ab, bc, ca, n - 1);
  };
  for (let i = 0; i < ring.length; i++) sd(P, ring[i], ring[(i + 1) % ring.length], 2);
  const mem = new THREE.BufferGeometry().setFromPoints(tris);
  mem.computeVertexNormals();
  const col = (g, c) => { const k = new THREE.Color(c), a = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) { a[i] = k.r; a[i + 1] = k.g; a[i + 2] = k.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
  col(mem, memCol);
  const bones = [];
  const bone = (a, b, r0, r1) => {
    const len = a.distanceTo(b);
    const g = new THREE.CylinderGeometry(r1, r0, len, 6, 1, false).toNonIndexed();
    g.deleteAttribute('uv');
    g.translate(0, len / 2, 0).rotateX(0);
    const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize());
    g.applyQuaternion(q).translate(a.x, a.y, a.z);
    bones.push(col(g, boneCol));
  };
  bone(J.S, J.E, 0.07, 0.055); bone(J.E, J.W, 0.055, 0.045);
  for (const f of [J.F1, J.F2, J.F3]) bone(J.W, f, 0.04, 0.012);
  bone(J.E, J.T, 0.03, 0.02);
  mem.deleteAttribute('uv');
  return mergeGeometries([mem, ...bones]);
}
// ---- How a hand really holds something (Nutty 2026-11-15: "all characters, present and future, all have realistic grip, no overlapping
// and fits correctly"). The fingers are closed by fistCurl; fistChannel then MEASURES, on the body's own skin, the empty channel the
// closed fingers and the palm enclose. Every handle is laid through that channel and the fist is closed only as far as the handle's
// thickness allows, so nothing passes through the palm or the fingers. pw/gripcheck.mjs counts any skin left inside a weapon.
const CURLS = [1, 0.85, 0.7, 0.55];
function fistCurl(B, sd, curl = 1, tk = curl) {
  const H = B.get(sd + 'Hand'), g = (n) => B.get(sd + 'Hand' + n), out = [];
  if (!H || !g('Middle1') || !g('Index1') || !g('Pinky1')) return out;
  const wp = (b) => b.getWorldPosition(new THREE.Vector3());
  const d = wp(g('Middle1')).sub(wp(H)).normalize(), k = wp(g('Index1')).sub(wp(g('Pinky1'))); k.addScaledVector(d, -k.dot(d)).normalize();
  const pn = new THREE.Vector3().crossVectors(k, d).normalize().multiplyScalar(sd === 'Left' ? -1 : 1), axis = new THREE.Vector3().crossVectors(d, pn).normalize();
  const turn = (b, ax, ang) => { if (!b) return; const la = ax.clone().applyQuaternion(b.getWorldQuaternion(new THREE.Quaternion()).invert()).normalize();
    out.push([b, b.quaternion.clone().multiply(new THREE.Quaternion().setFromAxisAngle(la, ang))]); };
  for (const f of ['Index', 'Middle', 'Ring', 'Pinky']) [1.2, 1.35, 0.9].forEach((ang, j) => turn(g(f + (j + 1)), axis, ang * curl));
  const t1 = g('Thumb1'), t2 = g('Thumb2');
  if (t1 && t2) { const dt = wp(t2).sub(wp(t1)).normalize(), ta = new THREE.Vector3().crossVectors(dt, pn).normalize(); [0.5, 0.45, 0.55].forEach((ang, j) => turn(g('Thumb' + (j + 1)), ta, ang * tk)); }
  return out;
}
// graspFit: the handle (a round bar of radius hr, in hand lengths, along the knuckle line tipped `tilt` toward the fingers) is laid on
// the palm's own skin, then every finger joint in turn is closed until that finger's skin touches the bar, and the thumb after them.
// Returns where the bar's middle sits (a along the fingers, b out of the palm, hand lengths from the wrist) and each bone's closed turn.
export const GRASP = new Map();
// Bodies whose new hold has been checked in close-up pictures AND reads 0 in pw/gripcheck.mjs. Every other body keeps its old hold
// until it has been looked at the same way (2026-11-15: knight, goblin and the soldier bodies came out with an open hand, so they wait).
const NEW_HOLD = new Set(); // empty = every body with finger bones (2026-11-15: all read 0 or near 0; bandit, warmaiden, knight, dread knight, shambler and the soldier gun hands are clear of the weapon but still loose round it, see pw/rigshot.mjs tag x-1)
// Every skin point the hand carries a good share of (0.3 and up: the palm, the wrist's edge, the web of the thumb), but not the fingers
// past their first joint, which the grasp fit closes and opens.
export function nearHand(o, sd) {
  const ge = o.geometry, ud = ge.userData.nearV || (ge.userData.nearV = {}); if (ud[sd]) return ud[sd];
  const si = ge.attributes.skinIndex, sw = ge.attributes.skinWeight, out = [], bones = o.skeleton.bones, re = new RegExp(sd + 'Hand$');
  if (si && sw) for (let i = 0; i < si.count; i++) { let h = 0; for (let q = 0; q < 4; q++) { const b = bones[si.getComponent(i, q)]; if (b && re.test(b.name)) h += sw.getComponent(i, q); } if (h >= 0.3) out.push(i); }
  return (ud[sd] = out);
}
export function handVerts(o, sd) {
  const ge = o.geometry, ud = ge.userData.graspV || (ge.userData.graspV = {}); if (ud[sd]) return ud[sd];
  const si = ge.attributes.skinIndex, sw = ge.attributes.skinWeight, out = { palm: [], Thumb: [], Index: [], Middle: [], Ring: [], Pinky: [] }, bones = o.skeleton.bones;
  if (si && sw) for (let i = 0; i < si.count; i++) { let bi = 0, bw = -1; for (let q = 0; q < 4; q++) { const w = sw.getComponent(i, q); if (w > bw) { bw = w; bi = si.getComponent(i, q); } }
    const m = bones[bi] && new RegExp(sd + 'Hand(Thumb|Index|Middle|Ring|Pinky)?\\d?$').exec(bones[bi].name); if (m) out[m[1] || 'palm'].push(i); }
  for (const k in out) if (out[k].length > 500) { const a = out[k], st = a.length / 500, t = []; for (let q = 0; q < 500; q++) t.push(a[Math.floor(q * st)]); out[k] = t; }
  return (ud[sd] = out);
}
export function graspFit(root, sd, hr, tilt = 0, key = null, hy = hr, bfix = null) { /* bfix: the bar's height off the palm is given (the palm has been seated on the real weapon), not measured here */ // hr: half the handle's size across the palm, hy: half its size out of the palm (hy !== hr: a flat-sided grip)
  hr = Math.max(0.06, Math.round(hr * 50) / 50); hy = Math.max(0.06, Math.round(hy * 50) / 50);
  const ck = key && [key, sd, hr, tilt, hy].join('|') + (bfix != null ? '|b' + bfix : ''); if (ck && GRASP.has(ck)) return GRASP.get(ck);
  const B = bonesOf(root), g = (n) => B.get(sd + 'Hand' + n), H = g(''); let res = null;
  if (H && g('Middle1') && g('Middle2') && g('Index1') && g('Pinky1')) {
    root.updateMatrixWorld(true);
    const wp = (b) => b.getWorldPosition(new THREE.Vector3()), Hp = wp(H), M = wp(g('Middle1')), hm = M.distanceTo(Hp), d = M.clone().sub(Hp).normalize();
    const kv = wp(g('Index1')).sub(wp(g('Pinky1'))), kl = kv.length() / hm; kv.addScaledVector(d, -kv.dot(d)).normalize();
    const pn = new THREE.Vector3().crossVectors(kv, d).normalize().multiplyScalar(sd === 'Left' ? -1 : 1), axis = new THREE.Vector3().crossVectors(d, pn).normalize();
    const w = kv.clone().addScaledVector(d, tilt).normalize(), u = d.clone().addScaledVector(w, -d.dot(w)).normalize(); // the bar's axis, and across it in the palm's plane
    const sk = []; root.traverse((o) => { if (o.isSkinnedMesh && o.geometry.attributes.skinIndex) sk.push([o, handVerts(o, sd)]); });
    const s0 = wp(g('Pinky1')).sub(Hp).dot(w) / hm - 0.3 * kl, s1 = wp(g('Index1')).sub(Hp).dot(w) / hm + 0.3 * kl, v = new THREE.Vector3();
    // every skin point of a group, as [across, out of palm, along] in hand lengths from the wrist
    let pivot = null; // while a joint is being closed, skin right at that joint (which hardly moves) does not stop it
    const each = (grp, fn, all = false) => { for (const [o, V] of sk) for (const i of V[grp]) { o.getVertexPosition(i, v); v.applyMatrix4(o.matrixWorld); if (pivot && v.distanceToSquared(pivot) < 0.04 * hm * hm) continue; v.sub(Hp); const al = v.dot(w) / hm; if (!all && (al < s0 || al > s1)) continue; if (fn(v.dot(u) / hm, v.dot(pn) / hm) === false) return false; } return true; };
    const A = Math.min(0.8, Math.max(0.55, 0.88 - hr)); // the bar's middle sits its own thickness and a finger's back from the knuckles
    const a0 = A * d.dot(u), aw = A * d.dot(w); let b0 = 0.1; // (the bar's middle, across and along its own axis)
    const boxy = hy !== hr, sk2 = 0.025, inside = (x, y) => (boxy ? ((x - a0) / (hr + sk2)) ** 4 + ((y - b0) / (hy + sk2)) ** 4 < 1 : (x - a0) * (x - a0) + (y - b0) * (y - b0) < (hr + sk2) * (hr + sk2)); // (sk2: a hair of air between skin and handle)
    if (bfix != null) b0 = bfix; else { const tops = []; each('palm', (x, y) => { const t = Math.abs(x - a0) / hr; if (t < 1) tops.push(y + hy * (boxy ? Math.pow(1 - t ** 4, 0.25) : Math.sqrt(1 - t * t))); }); tops.sort((p, q) => p - q);
      if (tops.length) b0 = Math.max(b0, tops[tops.length - 1] + 0.02); } // rest it on the palm's skin
    const clear = (grp, all) => each(grp, (x, y) => !inside(x, y), all);
    // Each finger is closed by its BONES: a joint turns until the bone it carries (fattened by the finger's own measured thickness)
    // lies against the bar. Skin creasing at a bending joint cannot stop it early, which is what left open hands beside the weapon.
    const P2 = (p) => { const q = p.clone().sub(Hp); return [q.dot(u) / hm, q.dot(pn) / hm]; }, kid = (b) => b.children.find((c) => c.isBone);
    const endOf = (b) => { const c = kid(b); if (c) return wp(c); const p = wp(b); return p.clone().add(p.clone().sub(wp(b.parent)).multiplyScalar(0.8)); };
    const fat = {}, _l3 = new THREE.Line3(), _cp = new THREE.Vector3(); // each finger's own half thickness: how far its skin sits from its bones
    for (const f of ['Index', 'Middle', 'Ring', 'Pinky']) { const bs = [1, 2, 3].map((n) => g(f + n)).filter(Boolean), segs = bs.map((b) => [wp(b), endOf(b)]), ds = [];
      for (const [o, V] of sk) for (const i of V[f]) { o.getVertexPosition(i, v); v.applyMatrix4(o.matrixWorld); let m = 1e9; for (const [p, e] of segs) { _l3.set(p, e).closestPointToPoint(v, true, _cp); m = Math.min(m, _cp.distanceTo(v)); } ds.push(m / hm); }
      ds.sort((p, q) => p - q); fat[f] = Math.min(0.14, Math.max(0.05, ds.length ? ds[Math.floor(ds.length * 0.5)] : 0.09)); }
    const segClear = (f, bone) => { const A = P2(wp(bone)), E = P2(endOf(bone)), t = fat[f] + 0.008, rx = hr + t, ry = hy + t;
      for (let i = 2; i <= 8; i++) { const x = A[0] + (E[0] - A[0]) * i / 8 - a0, y = A[1] + (E[1] - A[1]) * i / 8 - b0; if (boxy ? (x / rx) ** 4 + (y / ry) ** 4 < 1 : x * x + y * y < rx * rx) return false; } return true; };
    const openOk = () => ['Index', 'Middle', 'Ring', 'Pinky'].every((f) => [1, 2, 3].every((j) => !g(f + j) || segClear(f, g(f + j))));
    const bt0 = b0; for (let n = 0; n < 30 && bfix == null && !openOk(); n++) b0 += 0.02; // (and clear of the open fingers' roots)
    const quats = [], keep = [], shut = {}, fj = {}, dbg = {};
    const close = (grp, bone, ax, max, first) => { if (!bone) return; keep.push([bone, bone.quaternion.clone()]);
      const la = ax.clone().applyQuaternion(bone.getWorldQuaternion(new THREE.Quaternion()).invert()).normalize(), q0 = bone.quaternion.clone(), q = new THREE.Quaternion(); let ok = 0;
      for (let ang = 0.05; ang <= max + 1e-6; ang += 0.05) { bone.quaternion.copy(q0).multiply(q.setFromAxisAngle(la, ang)); bone.updateWorldMatrix(false, true); let c = true; for (let b2 = bone; b2 && c; b2 = kid(b2)) c = segClear(grp, b2); if (!c) break; ok = ang; }
      bone.quaternion.copy(q0).multiply(q.setFromAxisAngle(la, ok)); bone.updateWorldMatrix(false, true); (fj[grp] || (fj[grp] = [])).push({ bone, q0, la, ang: ok }); };
    // All three joints of a finger are solved together (a thick handle needs the knuckle bent less and the next joint more, which closing
    // them one after another never finds): of every bend that keeps the finger's bones clear of the bar, take the one that hugs it closest.
    const cu = d.dot(u), solve = (f, lax = 0) => { const bs = [1, 2, 3].map((n) => g(f + n)).filter(Boolean); if (bs.length < 2) return [0, 0, 0];
      const P = bs.map((b) => wp(b)); P.push(endOf(bs[bs.length - 1])); const pd = P.map((p) => { const q = p.clone().sub(Hp); return [q.dot(d) / hm, q.dot(pn) / hm]; }), x0 = P2(P[0])[0], n = bs.length;
      const L = [], ph = []; for (let i = 0; i < n; i++) { const dx = pd[i + 1][0] - pd[i][0], dy = pd[i + 1][1] - pd[i][1]; L.push(Math.hypot(dx, dy)); ph.push(Math.atan2(dy, dx)); }
      const t = lax ? (lax > 1 ? 0.02 : fat[f] * 0.5) : fat[f] + 0.008, rx = hr + t, ry = hy + t, lev = (X, Y) => (boxy ? Math.pow((X / rx) ** 4 + (Y / ry) ** 4, 0.25) : Math.hypot(X, Y) / rx), MX = [1.5, 1.65, 1.2]; let best = [0, 0, 0], bc = 1e9;
      for (let t1 = 0; t1 <= MX[0]; t1 += 0.075) for (let t2 = 0; t2 <= MX[1]; t2 += 0.075) for (let t3 = 0; t3 <= (n > 2 ? MX[2] : 0); t3 += 0.1) { const th = [t1, t2, t3]; let px = pd[0][0], py = pd[0][1], acc = 0, cost = 0, ok = true, wx = (x0 - a0), wy = py - b0, wrap = 0;
        for (let sg = 0; sg < n && ok; sg++) { acc += th[sg]; const an = ph[sg] + acc, ex = px + L[sg] * Math.cos(an), ey = py + L[sg] * Math.sin(an);
          for (let i = sg ? 1 : lax > 2 ? 9 : 2; i <= 8; i++) { const X = x0 + (px + (ex - px) * i / 8 - pd[0][0]) * cu - a0, Y = py + (ey - py) * i / 8 - b0, lv = lev(X, Y); if (lv < 1 || (sg && Y + b0 < pd[0][1] + 0.04)) { ok = false; break; } if (sg) cost += lv - 1; }
          const vx = x0 + (ex - pd[0][0]) * cu - a0, vy = ey - b0; wrap += Math.atan2(wx * vy - wy * vx, wx * vx + wy * vy); wx = vx; wy = vy; // (how far round the bar the finger has come)
          px = ex; py = ey; }
        if (ok && (cost = cost * 0.04 - wrap) < bc) { bc = cost; best = th; } }
      if (!(bc > 1e8 && lax < 3)) { let px = pd[0][0], py = pd[0][1], acc = 0; for (let sg = 0; sg < n; sg++) { acc += best[sg]; px += L[sg] * Math.cos(ph[sg] + acc); py += L[sg] * Math.sin(ph[sg] + acc); } (solve.dbg || (solve.dbg = {}))[f] = [x0 + (px - pd[0][0]) * cu, py, lax, ...ph.map((x) => +x.toFixed(2))]; }
      return bc > 1e8 && lax < 3 ? solve(f, lax + 1) : best; }; // (a knuckle that sits right against the bar: tried again with less and less room kept)
    // then checked against the finger's real skin: any of it inside the bar and the finger is solved again a little fatter (a looser wrap, same shape)
    const hard = (x, y) => (boxy ? ((x - a0) / hr) ** 4 + ((y - b0) / hy) ** 4 < 1 : (x - a0) * (x - a0) + (y - b0) * (y - b0) < hr * hr), q2 = new THREE.Quaternion();
    for (const f of ['Index', 'Middle', 'Ring', 'Pinky']) { const js = [1, 2, 3].map((j) => g(f + j)).filter(Boolean).map((bone) => ({ bone, q0: bone.quaternion.clone(), la: null, ang: 0 })); if (!js.length) continue;
      for (const J of js) keep.push([J.bone, J.q0.clone()]);
      const set = (th) => { for (const J of js) J.bone.quaternion.copy(J.q0); js[0].bone.updateWorldMatrix(false, true);
        js.forEach((J, i) => { J.la = axis.clone().applyQuaternion(J.bone.getWorldQuaternion(new THREE.Quaternion()).invert()).normalize(); J.ang = th[i]; J.bone.quaternion.copy(J.q0).multiply(q2.setFromAxisAngle(J.la, J.ang)); J.bone.updateWorldMatrix(false, true); }); };
      let bt = null, bn = 1e9; const f0 = fat[f];
      for (let n = 0; n < 5; n++) { for (const J of js) J.bone.quaternion.copy(J.q0); js[0].bone.updateWorldMatrix(false, true); const th = solve(f); set(th); /* (solved from the open hand every time) */ let c = 0; pivot = wp(js[0].bone); each(f, (x, y) => { if (hard(x, y)) c++; }); pivot = null; // (the soft skin right at the knuckle is pressed in by a handle, it does not count)
        if (c < bn) { bn = c; bt = th; } if (!c) break; fat[f] += 0.015; }
      fat[f] = f0; set(bt); fj[f] = js; { const e = P2(endOf(js[js.length - 1].bone)), k1 = P2(wp(js[0].bone)); (dbg[f] = ((solve.dbg || {})[f] || []).map((x) => +x.toFixed(2))).push('act', +e[0].toFixed(2), +e[1].toFixed(2), 'kn', +k1[0].toFixed(2), +k1[1].toFixed(2), 'bar', +a0.toFixed(2), +b0.toFixed(2)); } }
    { // a finger the solver could not close (its knuckle sits right on the bar) closes like the finger next to it: a fist closes together
      const FS = ['Index', 'Middle', 'Ring', 'Pinky'].filter((f) => fj[f]), sum = (f) => fj[f].reduce((p, J) => p + J.ang, 0), top = Math.max(...FS.map(sum));
      for (const f of FS) { if (f === 'Pinky' || sum(f) >= Math.min(1.1, top * 0.6)) continue; /* (not the little finger: it ends beside the pommel or the butt) */ const i = FS.indexOf(f); let src = null; for (let k = 1; k < 4 && !src; k++) for (const o of [FS[i + k], FS[i - k]]) if (o && sum(o) >= top * 0.6 && !src) src = o; if (!src) continue;
        const js = fj[f]; for (const J of js) J.bone.quaternion.copy(J.q0); js[0].bone.updateWorldMatrix(false, true);
        js.forEach((J, n) => { J.la = axis.clone().applyQuaternion(J.bone.getWorldQuaternion(new THREE.Quaternion()).invert()).normalize(); J.ang = (fj[src][n] || fj[src][fj[src].length - 1]).ang; J.bone.quaternion.copy(J.q0).multiply(q2.setFromAxisAngle(J.la, J.ang)); J.bone.updateWorldMatrix(false, true); }); }
      for (const f of FS) for (const J of fj[f]) { quats.push([J.bone.name, J.bone.quaternion.clone()]); shut[f] = (shut[f] || 0) + J.ang; } }
    const fjo = {}; for (const f in fj) fjo[f] = fj[f].map((J) => [J.bone.name, J.q0.clone(), J.la.clone(), J.ang]);
    const t1 = g('Thumb1'), t2 = g('Thumb2');
    if (t1 && t2) { // the thumb: swung out of the handle's way first (it lies along it in the open hand), then closed onto it like the fingers
      const ta = new THREE.Vector3().crossVectors(wp(t2).sub(wp(t1)).normalize(), pn).normalize(); keep.push([t1, t1.quaternion.clone()]);
      const q0 = t1.quaternion.clone(), q = new THREE.Quaternion(), iq = t1.getWorldQuaternion(new THREE.Quaternion()).invert(), cnt = () => { let n = 0; each('Thumb', (x, y) => { if (inside(x, y)) n++; }, true); return n; };
      let bestQ = q0.clone(), bestN = cnt();
      if (bestN) for (const ax of [d, u, pn]) for (const sg of [1, -1]) for (let ang = 0.15; ang <= 1.5 && bestN; ang += 0.15) { const la = ax.clone().applyQuaternion(iq).normalize(); t1.quaternion.copy(q0).multiply(q.setFromAxisAngle(la, ang * sg)); t1.updateWorldMatrix(false, true); const n = cnt(); if (n < bestN) { bestN = n; bestQ = t1.quaternion.clone(); } }
      t1.quaternion.copy(bestQ); t1.updateWorldMatrix(false, true);
      const closeT = (bone, max) => { if (!bone) return; if (bone !== t1) keep.push([bone, bone.quaternion.clone()]); const la = ta.clone().applyQuaternion(bone.getWorldQuaternion(new THREE.Quaternion()).invert()).normalize(), b0q = bone.quaternion.clone(); let ok = 0;
        if (!bestN) for (let ang = 0.07; ang <= max + 1e-6; ang += 0.07) { bone.quaternion.copy(b0q).multiply(q.setFromAxisAngle(la, ang)); bone.updateWorldMatrix(false, true); if (!clear('Thumb', true)) break; ok = ang; }
        bone.quaternion.copy(b0q).multiply(q.setFromAxisAngle(la, ok)); bone.updateWorldMatrix(false, true); quats.push([bone.name, bone.quaternion.clone()]); };
      closeT(t1, 0.6); closeT(g('Thumb2'), 0.55); closeT(g('Thumb3'), 0.65);
    }
    // round it: the fingertip has come back past the handle's middle, on its far side from the palm
    let round = 0; for (const f of ['Index', 'Middle', 'Ring', 'Pinky']) { const tb = g(f + '4') || g(f + '3'); if (!tb) continue; const q = wp(tb).sub(Hp); if (q.dot(u) / hm < a0 + hr * 0.6 && q.dot(pn) / hm > b0 - hr * 0.5) round++; }
    for (const [b, q] of keep) b.quaternion.copy(q);
    root.updateMatrixWorld(true);
    // good: at least three fingers really closed and came round it. A body whose fingers will not close this way keeps its old hold.
    dbg.bt = +bt0.toFixed(2); res = { a: A, b: b0, r: hr, kl, quats, key: ck, shut, fat, dbg, fj: fjo, good: ['Index', 'Middle', 'Ring', 'Pinky'].filter((f) => (shut[f] || 0) >= 1.0).length >= 3 };
  }
  if (ck) GRASP.set(ck, res);
  return res;
}
// thumbFit: once the weapon itself hangs in the hand, the thumb is tested against the weapon's real shape (guard, receiver, blade root,
// not just the handle) and swung to the nearest place where none of its skin is inside it, then closed until it touches.
const _rc = new THREE.Raycaster(), _rd = new THREE.Vector3(0.36, 0.48, 0.8);
/* is this point inside the weapon: an odd number of surfaces crossed looking three different ways (one way alone is fooled by a flat or open part, a slot, a rail tooth) */
const _rds = [_rd, new THREE.Vector3(-0.62, -0.7, 0.35).normalize(), new THREE.Vector3(0.55, -0.3, -0.78).normalize()];
export function inMesh(v, meshes) { return solidOf(meshes).inside(v); }
export function thumbFit(G, root, sd, meshes, wid) {
  const ck = G.key + '|' + wid; if (GRASP.has(ck)) return GRASP.get(ck);
  const B = bonesOf(root), g = (n) => B.get(sd + 'Hand' + n), t1 = g('Thumb1'), t2 = g('Thumb2'), t3 = g('Thumb3'), out = { ...G, key: ck, quats: G.quats.slice() };
  GRASP.set(ck, out); if (!t1 || !t2 || !meshes.length) return out;
  const tb = [t1, t2, t3].filter(Boolean), keep = tb.map((b) => b.quaternion.clone()), byName = new Map(G.quats);
  root.updateMatrixWorld(true);
  const sk = []; root.traverse((o) => { if (o.isSkinnedMesh && o.geometry.attributes.skinIndex) { const V = handVerts(o, sd).Thumb, st = Math.max(1, V.length / 140), idx = []; for (let q = 0; q < V.length; q += st) idx.push(V[Math.floor(q)]); sk.push([o, idx]); } });
  const sides = meshes.map((m) => m.material.side); for (const m of meshes) { m.material.side = THREE.DoubleSide; if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere(); }
  const v = new THREE.Vector3(), cnt = () => { let n = 0; for (const [o, idx] of sk) for (const i of idx) { o.getVertexPosition(i, v); v.applyMatrix4(o.matrixWorld); if (inMesh(v, meshes)) n++; } return n; };
  if (G.fj) { // the fingers, closed as the bare handle allowed, are eased back off anything else of the weapon they ended up inside (guard, receiver, a fat grip)
    const byN = new Map(); root.traverse((o) => { if (o.isBone && !byN.has(o.name)) byN.set(o.name, o); });
    const qq = new THREE.Quaternion(), all = [], fq = new Map();
    for (const f in G.fj) { const js = G.fj[f].map(([n, q0, la, ang]) => ({ b: byN.get(n), q0, la, ang })).filter((J) => J.b); for (const J of js) { all.push([J.b, J.b.quaternion.clone()]); J.b.quaternion.copy(J.q0).multiply(qq.setFromAxisAngle(J.la, J.ang)); } if (js[0]) js[0].b.updateWorldMatrix(false, true);
      const fs = []; for (const [o] of sk) { const V = handVerts(o, sd)[f], st = Math.max(1, V.length / 240), idx = []; for (let q = 0; q < V.length; q += st) idx.push(V[Math.floor(q)]); fs.push([o, idx]); }
      const kn = js[0] ? js[0].b.getWorldPosition(new THREE.Vector3()) : null, k2 = kn ? 0.04 * kn.distanceToSquared(g('').getWorldPosition(new THREE.Vector3())) : 0;
      const bad = () => { for (const [o, idx] of fs) for (const i of idx) { o.getVertexPosition(i, v); v.applyMatrix4(o.matrixWorld); if (kn && v.distanceToSquared(kn) < k2) continue; if (inMesh(v, meshes)) return true; } return false; };
      for (let n = 0; n < 62 && bad(); n++) { const J = js[2] && js[2].ang > 0 ? js[2] : js[1] && js[1].ang > 0 ? js[1] : js[0]; if (!J || J.ang <= -0.55) break; J.ang = J === js[0] ? J.ang - 0.1 : Math.max(0, J.ang - 0.1); /* (a finger that is still in the way when straight lifts back off the weapon, as a trigger finger lies along the frame) */ J.b.quaternion.copy(J.q0).multiply(qq.setFromAxisAngle(J.la, J.ang)); J.b.updateWorldMatrix(false, true); }
      for (const J of js) fq.set(J.b.name, J.b.quaternion.clone()); }
    out.quats = out.quats.map(([n, q]) => [n, fq.get(n) || q]);
    for (const [b, q] of all) b.quaternion.copy(q); root.updateMatrixWorld(true); }
  const wp = (b) => b.getWorldPosition(new THREE.Vector3()), H = g(''), d = wp(g('Middle1')).sub(wp(H)).normalize(), kv = wp(g('Index1')).sub(wp(g('Pinky1'))); kv.addScaledVector(d, -kv.dot(d)).normalize();
  const pn = new THREE.Vector3().crossVectors(kv, d).normalize().multiplyScalar(sd === 'Left' ? -1 : 1), ta = new THREE.Vector3().crossVectors(wp(t2).sub(wp(t1)).normalize(), pn).normalize();
  const q0 = keep[0], q = new THREE.Quaternion(), iq = t1.getWorldQuaternion(new THREE.Quaternion()).invert();
  for (const b of tb) { const gq = byName.get(b.name); if (gq) b.quaternion.copy(gq); b.updateWorldMatrix(false, true); }
  if (cnt()) { // where the handle alone put it is inside something: start again from the open thumb
    tb.forEach((b, i) => { b.quaternion.copy(keep[i]); }); t1.updateWorldMatrix(false, true);
    let bestQ = q0.clone(), bestN = cnt();
    for (let ang = 0.15; ang <= 1.5 && bestN; ang += 0.15) for (const ax of [d, kv, pn]) for (const sg of [1, -1]) { if (!bestN) break; const la = ax.clone().applyQuaternion(iq).normalize(); t1.quaternion.copy(q0).multiply(q.setFromAxisAngle(la, ang * sg)); t1.updateWorldMatrix(false, true); const n = cnt(); if (n < bestN) { bestN = n; bestQ = t1.quaternion.clone(); } }
    t1.quaternion.copy(bestQ); t1.updateWorldMatrix(false, true);
    for (const [b, max] of [[t1, 0.5], [t2, 0.55], [t3, 0.65]]) { if (!b) continue; const la = ta.clone().applyQuaternion(b.getWorldQuaternion(new THREE.Quaternion()).invert()).normalize(), b0 = b.quaternion.clone(); let ok = 0;
      if (!bestN) for (let ang = 0.1; ang <= max + 1e-6; ang += 0.1) { b.quaternion.copy(b0).multiply(q.setFromAxisAngle(la, ang)); b.updateWorldMatrix(false, true); if (cnt()) break; ok = ang; }
      b.quaternion.copy(b0).multiply(q.setFromAxisAngle(la, ok)); b.updateWorldMatrix(false, true); }
    const names = new Set(tb.map((b) => b.name)); out.quats = out.quats.filter(([n]) => !names.has(n)); for (const b of tb) out.quats.push([b.name, b.quaternion.clone()]);
  }
  tb.forEach((b, i) => { b.quaternion.copy(keep[i]); }); root.updateMatrixWorld(true);
  meshes.forEach((m, i) => { m.material.side = sides[i]; });
  return out;
}
let _wingGeo = {};

const PARRY_WRIST = globalThis.__parryWrist ?? 0.7;
const TAKE = globalThis.__take || (globalThis.__take = { tilt: 0.36, g0: 0.4, a: 0.05, b: 0.35, R: 1.6, trvMin: 0.5, trvMax: 1.0, knSl: 0.5 }), _takeAx = new THREE.Vector3(); /* critic review 12: bodies take the blow, then drop */
const SV_BACK = globalThis.__svBack || [0.05, -0.22]; const OHP = globalThis.__ohp ?? 1.9, OHS = globalThis.__ohs || [0.18, 0.13, 0.085]; const SINK_V = 0.28; const OPV_W = [1.1, 0.85, 1.05, 0.9, 1.0, 0.9]; /* (critic review 47: a narrower spread; at 1.2 the third parry threw the blades apart 7-8% of the view in a frame) */ const OH_PF = { fireaxe: { pk: 1.16, hv: 0.07, back: 0.6, dn: 0.14, kn: 1.1, bk: 0.26, af: -1.4, tw: 1.4 }, katana: { pk: 0.6, hv: 0.085, back: 0.75, tw: 2.2 }, sword: { pk: 0.74, hv: 0.01, back: 0.75, tw: 0.2 }, machete: { pk: 0.73, hv: 0.13, back: 0.5, rl: 1.6, bk: 0.12, tw: 2.6, af: -1.5 }, lucille: { pk: 1.25, hv: 0.03, back: 0.6, rock: 0.8, step: 0.12, rkT: [0.07, 0.34] } }; /* (critic review 38: under a blow from above each weapon its own shape: the axe drives him down toward a knee and holds him there, the katana twists him away with little bow, the sword bows him, the machete drops the struck shoulder hardest, the bat rocks him back and he staggers a step) */ /* m/s a body goes into the ground once it has lain (critic review 12: no faster than 0.3 m/s; it was about 0.65) */
const KNOCK_HOLD = globalThis.__knockHold ?? 0.085, KN_SINK = globalThis.__knSink ?? 0.3, KN_SLT = globalThis.__knSlt ?? 0.12;
const _skV = new THREE.Vector3(); const KILL_SINK = 0.17; /* (critic review 16: as the knees buckle the body drops a fifth of its height, so a killing blow reads as a death within 6 frames; 0.07 before) */
const RC_FRONT_W = 0; /* (critic review 16: the recorded front flinch at 0.9 threw a body that lived forward at you after a heavy overhead, its face 19% of the view wide) */
const RC_SIDE_W = globalThis.__rcSideW ?? 0.55, RC_SIDE_SP = globalThis.__rcSideSp ?? 2, RC_SIDE_E = globalThis.__rcSideE ?? 0.75, FR_CAP = globalThis.__frCap ?? 0.3; /* (critic review 11: a body that lived through a katana or machete slashR bent 50-55 degrees sideways, peaking 10 frames after the blow: the recorded side flinch (weighted 0.9) on top of the spring's own 30-degree side bend. The side flinches now play at 0.55, twice as fast, and fade to a quarter between 3 and 9 frames after the blow, so the bend peaks about 3 frames after the blow and is mostly gone by 10; the spring bends at most 0.3 rad at the lower chest) */
export class MobRig {
  // Close the right hand into a fist round a grip: each finger joint is turned toward the palm about the knuckle line, the thumb
  // folds over. The axes come from the hand's own bones in the rest pose, so it works on every rig. Held every frame in update().
  gripHand(sd = 'Right') {
    this.model.updateMatrixWorld(true);
    this.grip = this.grip || [];
    const G = !(globalThis.__nograsp ?? this.look.fistOnly) && this.grasp && this.grasp[sd];
    if (G) { const byName = new Map(); this.model.traverse((o) => { if (o.isBone && !byName.has(o.name)) byName.set(o.name, o); }); for (const [n, q] of G.quats) { const b = byName.get(n); if (b) { this.grip.push([b, q]); b.quaternion.copy(q); } } return; }
    { const fk = globalThis.__fk ?? this.look.fistK ?? 1, tk = globalThis.__tk ?? this.look.thumbK ?? fk, to = globalThis.__to ?? this.look.thumbOut ?? 0;
      for (const e of fistCurl(bonesOf(this.model), sd, fk, tk)) { if (to && /Thumb1$/.test(e[0].name)) e[1].multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), to)); this.grip.push(e); e[0].quaternion.copy(e[1]); } }
  }
  // Where this mob's shot leaves its weapon (world space); false when it carries nothing that shoots.
  muzzleWorld(out) { const m = this.muz || this.sup; if (!m) return false; m.getWorldPosition(out); return true; }
  // Two-bone reach: bend the elbow (F) to the right length, then swing the whole arm (U) so the wrist (H) lands just short of G (world).
  reach(U, F, H, G, pad) {
    const S = _ik[0].setFromMatrixPosition(U.matrixWorld), E = _ik[1].setFromMatrixPosition(F.matrixWorld), W = _ik[2].setFromMatrixPosition(H.matrixWorld);
    const a = S.distanceTo(E), b = E.distanceTo(W), tv = _ik[4].copy(G).sub(S), c = clamp(tv.length() - pad, Math.abs(a - b) + 0.02, a + b - 0.01);
    const es = _ik[5].copy(S).sub(E), ew = _ik[6].copy(W).sub(E), th0 = es.angleTo(ew), th1 = Math.acos(clamp((a * a + b * b - c * c) / (2 * a * b), -1, 1));
    const ax = _ik[7].crossVectors(es, ew); if (ax.lengthSq() < 1e-8) return; ax.normalize();
    const R1 = _iq[0].setFromAxisAngle(ax, th1 - th0), W2 = ew.applyQuaternion(R1).add(E).sub(S).normalize(), R2 = _iq[1].setFromUnitVectors(W2, tv.normalize());
    const Uw = U.getWorldQuaternion(_iq[2]), Fw = F.getWorldQuaternion(_iq[3]), Pw = U.parent.getWorldQuaternion(_iq[4]);
    F.quaternion.copy(_iq[5].copy(Uw).invert()).multiply(R1).multiply(Fw);
    U.quaternion.copy(Pw.invert()).multiply(R2).multiply(Uw);
  }
  // Every body holds its gun the same true way (Nutty 2026-11-14: "all the enemies' weapons face the correct way"): the forearm is turned
  // until the barrel points dead ahead (lifted by the kick of a shot) and rolled until the sights are on top.
  aimGun(kick) {
    const F = this.bn.rfa; if (!F || !this.muz || !this.breech || !this.gup) return;
    this.pivot.updateMatrixWorld(true);
    const fw = _bw[0].set(AXS[6], AXS[7], AXS[8]), up = _bw[2].set(AXS[3], AXS[4], AXS[5]);
    const br = _bw[1].setFromMatrixPosition(this.breech.matrixWorld), bd = _bw[3].setFromMatrixPosition(this.muz.matrixWorld).sub(br).normalize();
    const want = _bw[4].copy(fw).addScaledVector(up, 0.02 + 0.3 * kick).normalize();
    this.turnBone(F, _iq[0].setFromUnitVectors(bd, want));
    const gu = _bw[5].setFromMatrixPosition(this.gup.matrixWorld).sub(_bw[1].setFromMatrixPosition(this.breech.matrixWorld)); gu.addScaledVector(want, -gu.dot(want)).normalize();
    const t = _bw[3].copy(up).addScaledVector(want, -up.dot(want)).normalize();
    this.turnBone(F, _iq[0].setFromAxisAngle(want, Math.atan2(want.dot(_bw[6].crossVectors(gu, t)), gu.dot(t))));
  }
  // The left hand goes to the gun's fore-grip.
  reachLeft() {
    const N = this.bn, H = this.b.get('LeftHand'); if (!N.lua || !N.lfa || !H || !this.fore) return;
    this.pivot.updateMatrixWorld(true);
    this.reach(N.lua, N.lfa, H, _ik[3].setFromMatrixPosition(this.fore.matrixWorld), 0.07 * this.h);
  }
  /* The thrust's last word (Nutty 2026-11-25: "the entire spear is pointing backwards"): whatever the shoulder, elbow, spine and twist have
     done, the weapon hand is turned so the weapon's far end points at the target, dipping a little. w = how much of that is on (0 to 1).
     The weapon's own direction in the hand is measured once from its real meshes (hand to its furthest point). */
  /* Planted feet under an armed swing (Nutty 2026-11-25). The body's travel (the pivot's shift: the lunge, a shove from a blow) is taken back out of the feet:
     the back foot stays where it stood and only its heel comes up, the front foot (side: + left, - right) lifts, travels ahead of the body and lands flat,
     and the hips come down as far as the split needs. k = how far into the stride (0..1.15), lunge = the body's forward travel. */
  plantFeet(side, k, lunge) {
    const N = this.bn, LF = this.b.get('LeftFoot'), RF = this.b.get('RightFoot'), piv = this.pivot, P = piv.position; if (!LF || !RF || !N.lul || !N.rul || !N.lll || !N.rll) return;
    const legs = side > 0 ? [[N.lul, N.lll, LF], [N.rul, N.rll, RF]] : [[N.rul, N.rll, RF], [N.lul, N.lll, LF]];
    P.y -= 0.02 * this.h * k; piv.updateMatrixWorld(true);
    const sc = piv.parent.matrixWorld.getMaxScaleOnAxis(), H = this.h * sc, air = k < 0.98 ? Math.sin(Math.PI * Math.min(1, k)) : 0, fw = Math.max(0, lunge) * sc;
    const ox = (AXS[0] * P.x + AXS[3] * P.y + AXS[6] * P.z) * sc, oy = (AXS[1] * P.x + AXS[4] * P.y + AXS[7] * P.z) * sc, oz = (AXS[2] * P.x + AXS[5] * P.y + AXS[8] * P.z) * sc;
    let drop = 0;
    for (let i = 0; i < 2; i++) { const [up, lo, ft] = legs[i], t = ft.getWorldPosition(_pk[i]);
      t.x -= ox; t.y -= oy; t.z -= oz; /* where this foot stands when the body has not moved */
      const ah = i ? fw * 0.3 : fw + 0.1 * H * k, lift = i ? 0.03 * H * k : 0.05 * H * air;
      t.x += AXS[6] * ah + AXS[3] * lift; t.y += AXS[7] * ah + AXS[4] * lift; t.z += AXS[8] * ah + AXS[5] * lift;
      const p = up.getWorldPosition(_pk[4]), kn = lo.getWorldPosition(_pk[5]), an = ft.getWorldPosition(_pk[6]), Lg = (p.distanceTo(kn) + kn.distanceTo(an)) * 0.985, dh2 = (p.x - t.x) ** 2 + (p.z - t.z) ** 2;
      drop = Math.max(drop, (p.y - t.y) - Math.sqrt(Math.max(1e-6, Lg * Lg - dh2))); }
    if (drop > 1e-4) { P.y -= Math.min(drop, 0.2 * H) / sc; piv.updateMatrixWorld(true); }
    for (let i = 0; i < 2; i++) { const [up, lo, ft] = legs[i], t = _pk[i], sd = (i ? -side : side) > 0 ? 1 : -1; ft.getWorldQuaternion(_pq[4]);
      const pole = lo.getWorldPosition(_pk[13]); pole.x += (AXS[6] * 0.6 + AXS[0] * 0.1 * sd) * H; pole.y += (AXS[7] * 0.6 + AXS[1] * 0.1 * sd) * H; pole.z += (AXS[8] * 0.6 + AXS[2] * 0.1 * sd) * H;
      legIK(up, lo, ft, t, pole);
      /* the sole keeps facing the way it stood; the back heel peels up, the front toes lift through the step */
      const ang = i ? 0.32 * k : -0.2 * air; _pq[0].setFromAxisAngle(_pk[12].set(AXS[0], AXS[1], AXS[2]), ang); setWQ(ft, _pq[0].multiply(_pq[4])); }
  }
  /* The held weapon's own line in the hand's frame: from the hand to its furthest point (wpnTip, wpnDir), measured once. */
  wpnAxis() {
    if (this.wpnDir !== undefined) return this.wpnDir;
    const H = this.bn.rh; if (!H) return (this.wpnDir = null);
    let bd = 0; const P = new THREE.Vector3(), best = new THREE.Vector3(); H.updateWorldMatrix(true, true); const inv = new THREE.Matrix4().copy(H.matrixWorld).invert();
    H.traverse((o) => { if (!o.isMesh || o.isSkinnedMesh) return; const pa = o.geometry.attributes.position, st = Math.max(1, (pa.count / 300) | 0); for (let i = 0; i < pa.count; i += st) { P.fromBufferAttribute(pa, i).applyMatrix4(o.matrixWorld).applyMatrix4(inv); const d = P.lengthSq(); if (d > bd) { bd = d; best.copy(P); } } });
    /* gear welded into a skinned mesh: every vertex carried by the hand bone alone, measured in the bind pose (once per shared geometry) */
    this.root.traverse((o) => { if (!o.isSkinnedMesh) return; const bi = o.skeleton.bones.indexOf(H); if (bi < 0) return; const g = o.geometry; let c = _tipOf.get(g);
      if (!c) { const pa = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, cnt = pa.count, tip = new THREE.Vector3(); let d2 = 0;
        for (let i = 0; i < cnt; i++) { if (!((si.getX(i) === bi && sw.getX(i) > 0.99) || (si.getY(i) === bi && sw.getY(i) > 0.99))) continue; P.fromBufferAttribute(pa, i).applyMatrix4(o.bindMatrix).applyMatrix4(o.skeleton.boneInverses[bi]); const d = P.lengthSq(); if (d > d2) { d2 = d; tip.copy(P); } }
        _tipOf.set(g, (c = { tip, d2 })); }
      if (c.d2 > bd) { bd = c.d2; best.copy(c.tip); } });
    this.wpnTip = bd > 0 ? best.clone() : null; this.wpnDir = bd > 0 ? best.normalize() : null;
    return this.wpnDir;
  }
  /* The cutting part of the weapon in the world (b = a third of the way up it, t = its tip) while a swing is cutting; false when there is nothing to trace. */
  bladeSpan(b, t) {
    if (!(this.trailU > 0) || !this.wpnAxis()) return false;
    const H = this.bn.rh; H.updateWorldMatrix(true, false);
    t.copy(this.wpnTip).applyMatrix4(H.matrixWorld); b.copy(this.wpnTip).multiplyScalar(0.38).applyMatrix4(H.matrixWorld);
    return b.distanceToSquared(t) > 0.09;
  }
  aimPoint(w, dip = 0.1) {
    const H = this.bn.rh; if (!H || w <= 0) return;
    this.wpnAxis();
    const d0 = this.wpnDir; if (!d0) return;
    this.pivot.updateMatrixWorld(true);
    H.parent.matrixWorld.decompose(_bw[5], _iq[2], _bw[6]); const hq = _iq[3].copy(_iq[2]).multiply(H.quaternion), cur = _bw[3].copy(d0).applyQuaternion(hq).normalize();
    const des = _bw[4].set(AXS[6] - AXS[3] * dip, AXS[7] - AXS[4] * dip, AXS[8] - AXS[5] * dip).normalize(), dq = _iq[4].setFromUnitVectors(cur, des);
    if (w < 1) dq.slerp(_iq[5].identity(), 1 - w);
    H.quaternion.copy(_iq[2].invert().multiply(dq.multiply(hq)));
  }
  // A two-handed sword at rest: the sword hand in front of the belly, the forearm rolled and the wrist set until the blade stands up
  // and a little forward, so the grip below the fist is where the other hand can close on it.
  twoPose(P, upM = this.bup, atM = this.fore) {
    const N = this.bn, RH = this.b.get('RightHand'); if (!N.rua || !N.rfa || !RH || !upM || !atM) return;
    const fw = _bw[0].set(AXS[6], AXS[7], AXS[8]), lf = _bw[1].set(AXS[0], AXS[1], AXS[2]), up = _bw[2].set(AXS[3], AXS[4], AXS[5]);
    this.pivot.updateMatrixWorld(true);
    const G = _bw[3].setFromMatrixPosition(N.rua.matrixWorld).addScaledVector(lf, P[0] * this.h).addScaledVector(up, P[1] * this.h).addScaledVector(fw, P[2] * this.h);
    this.reach(N.rua, N.rfa, RH, G, 0); N.rua.updateWorldMatrix(false, true);
    const want = _bw[4].copy(up).addScaledVector(fw, P[3]).addScaledVector(lf, P[4]).normalize();
    const cur = () => _bw[5].setFromMatrixPosition(upM.matrixWorld).sub(_bw[6].setFromMatrixPosition(atM.matrixWorld)).normalize();
    const d = _bw[7].setFromMatrixPosition(RH.matrixWorld).sub(_bw[6].setFromMatrixPosition(N.rfa.matrixWorld)).normalize();
    const k = cur(); k.addScaledVector(d, -k.dot(d)); const t = _bw[6].copy(want).addScaledVector(d, -want.dot(d));
    if (k.lengthSq() > 1e-4 && t.lengthSq() > 1e-4) { k.normalize(); t.normalize(); this.turnBone(N.rfa, _iq[0].setFromAxisAngle(d, Math.atan2(d.dot(_ik[0].crossVectors(k, t)), k.dot(t)))); }
    this.turnBone(RH, _iq[0].setFromUnitVectors(cur(), want));
  }
  // The left fist closes round the handle below the right one: its knuckle line is laid along the handle and the channel of the closed
  // fist (look.fistAt) is brought onto the handle's axis, so the handle passes between palm and fingers and through neither.
  wrapLeft() {
    const N = this.bn, g = (n) => this.b.get('LeftHand' + n), LH = g(''), M = g('Middle1'), I = g('Index1'), K = g('Pinky1');
    if (!N.lua || !N.lfa || !LH || !M || !I || !K || !this.fore || !this.bup) { this.reachLeft(); return; }
    const ch = this.grasp && this.grasp.Left, FA = ch ? [ch.a, ch.b] : [0.82, 0.27], wp = (b, o) => o.setFromMatrixPosition(b.matrixWorld);
    this.pivot.updateMatrixWorld(true);
    const T = wp(this.fore, _wl[0]), A = wp(this.bup, _wl[1]).sub(T).normalize();
    for (let it = 0; it < 4; it++) {
      const H = wp(LH, _wl[2]), d = wp(M, _wl[3]).sub(H), hm = d.length(); d.normalize();
      const k = wp(I, _wl[4]).sub(wp(K, _wl[5])); k.addScaledVector(d, -k.dot(d)).normalize();
      this.turnBone(LH, _iq[0].setFromUnitVectors(k, A));
      const d2 = wp(M, _wl[3]).sub(H).normalize(), k2 = wp(I, _wl[4]).sub(wp(K, _wl[5])); k2.addScaledVector(d2, -k2.dot(d2)).normalize();
      const pn = _wl[5].crossVectors(k2, d2).normalize().negate();
      const C = _wl[6].copy(H).addScaledVector(d2, FA[0] * hm).addScaledVector(pn, FA[1] * hm).addScaledVector(k2, -0.1 * hm);
      const G = _wl[7].copy(H).add(T).sub(C);
      this.reach(N.lua, N.lfa, LH, G, 0); N.lua.updateWorldMatrix(false, true);
    }
    const H = wp(LH, _wl[2]), d = wp(M, _wl[3]).sub(H).normalize(), k = wp(I, _wl[4]).sub(wp(K, _wl[5])); k.addScaledVector(d, -k.dot(d)).normalize();
    this.turnBone(LH, _iq[0].setFromUnitVectors(k, A));
  }
  // Turn a bone (in world space) by R, or so that its child lies along dir.
  turnBone(b, R) { const Pw = b.parent.getWorldQuaternion(_iq[4]), Bw = b.getWorldQuaternion(_iq[3]); b.quaternion.copy(Pw.invert()).multiply(R).multiply(Bw); b.updateWorldMatrix(false, true); }
  aimBone(b, child, dir) { const c = _bw[6].setFromMatrixPosition(child.matrixWorld).sub(_bw[7].setFromMatrixPosition(b.matrixWorld)).normalize(); this.turnBone(b, _iq[0].setFromUnitVectors(c, dir)); }
  // An archer at full draw: the bow arm straight out at the target with the stave upright, the string hand on the drawn string.
  // rel 1 = just loosed (the hand flies back off the string), kick = the bow arm's jump.
  bowPose(rel, kick) {
    const N = this.bn, b = this.b, LH = b.get('LeftHand'), RH = b.get('RightHand'); if (!N.lua || !N.lfa || !LH) return;
    const fw = _bw[0].set(AXS[6], AXS[7], AXS[8]), lf = _bw[1].set(AXS[0], AXS[1], AXS[2]), up = _bw[2].set(AXS[3], AXS[4], AXS[5]);
    this.pivot.updateMatrixWorld(true);
    const dir = _bw[3].copy(fw).addScaledVector(lf, BOWP[0]).addScaledVector(up, BOWP[1] + 0.08 * kick).normalize();
    this.aimBone(N.lua, N.lfa, dir); this.aimBone(N.lfa, LH, dir);
    const i1 = b.get('LeftHandIndex1'), p1 = b.get('LeftHandPinky1');
    if (i1 && p1) { // roll the straight arm until the knuckle line (the stave) stands upright
      const k = _bw[4].setFromMatrixPosition(i1.matrixWorld).sub(_bw[5].setFromMatrixPosition(p1.matrixWorld)); k.addScaledVector(dir, -k.dot(dir)).normalize();
      const t = _bw[5].copy(up).addScaledVector(lf, BOWP[2]); t.addScaledVector(dir, -t.dot(dir)).normalize();
      this.turnBone(N.lua, _iq[0].setFromAxisAngle(dir, Math.atan2(dir.dot(_bw[6].crossVectors(k, t)), k.dot(t))));
    }
    if (this.pull && N.rua && N.rfa && RH) {
      this.aimBone(N.rua, N.rfa, _bw[4].copy(fw).multiplyScalar(BOWP[3]).addScaledVector(lf, BOWP[4]).addScaledVector(up, BOWP[5]).normalize());
      const G = _bw[5].setFromMatrixPosition(this.pull.matrixWorld).addScaledVector(fw, -0.32 * this.h * rel).addScaledVector(up, -0.1 * this.h * rel);
      this.reach(N.rua, N.rfa, RH, G, BOWP[6] * this.h);
    }
  }
  constructor(kind) {
    this.kind = kind;
    // 'type@weapon': an armed mob (MOB_ARMS). Same body template; the weapon is glued to this mob's own hand bone.
    const [kb, arm] = kind.split('@'), A = arm && MOB_ARMS[arm];
    this.armId = arm || null; this.atkN = 0;
    this.shielded = ['shield', 'tower', 'kite'].some((q) => (MOB_LOOKS[kb] && MOB_LOOKS[kb].gear || []).includes(q));
    this.look = A ? { ...MOB_LOOKS[kb], aim: !!A.ranged, palm: A.gear === 'plasmaorb' } : { ...(MOB_LOOKS[kb] || {}) };
    // Whoever holds a weapon strikes with it (Nutty 2026-11-13: sword carriers were smashing down with both fists). A mob given a melee
    // weapon, or whose own kit has one, swings the weapon hand: big "slam" bodies use the one-handed overhead cleave, the rest the cross cut.
    { const own = (this.look.gear || []).some((q) => !['fists', 'tower', 'robe', 'shield', 'staff', 'bow', 'quiver'].includes(q));
      if (!A && (this.look.gear || []).includes('bow')) this.look.bow = true;
      if ((A && !A.ranged) || (!A && own && !this.look.cast)) { this.look.oneHand = true; this.look.cast = false; } }
    const tpl = mobTemplate(kb); this.look.ck = kb;
    this.root = new THREE.Group();
    this.ok = !!tpl;
    if (!tpl) return;
    this.model = SkeletonUtils.clone(tpl.scene);
    if (A) { const had = new Set(); this.model.traverse((o) => had.add(o)); buildGear({ scene: this.model, scale: tpl.scale, yaw: tpl.yaw }, this.look, [A.gear], SHARED_MATS);
      if (A.gear !== 'plasmaorb') { this.armObjs = []; this.model.traverse((o) => { if (!had.has(o) && o.isMesh && !o.isSkinnedMesh) this.armObjs.push(o); }); } } /* (the pieces of this mob's own weapon: on death they leave the hand and fall, dropArm) */
    if (this.look.bow) buildGear({ scene: this.model, scale: tpl.scale, yaw: tpl.yaw }, this.look, ['bow'], SHARED_MATS);
    this.grasp = {}; this.model.traverse((o) => { const n = o.name || ''; if (n.startsWith('grasp:')) { const G = GRASP.get(n.slice(6)); if (G) this.grasp[n.split('|')[1]] = G; } }); // how each fist closes on what it holds
    this.sup = this.model.getObjectByName('stafftop') || null; this.sat = this.model.getObjectByName('staffat') || null;
    if (A || this.look.oneHand || this.sup || this.look.fistK) this.gripHand(); // the weapon hand closes round what it holds (fistK: a body that came with its weapon, the Brute, closes its fingers this far round the handle)
    if (this.look.bow) this.gripHand('Left');
    this.muz = this.model.getObjectByName('muzzle') || null; this.fore = this.model.getObjectByName('foregrip') || null; this.pull = this.model.getObjectByName('pull') || null; this.bup = this.model.getObjectByName('bladeup') || null; this.breech = this.model.getObjectByName('breech') || null; this.gup = this.model.getObjectByName('gunup') || null;
    if (this.fore) this.gripHand('Left');
    if (this.look.bow) this.bowBits = ['strDrawn', 'strLoose', 'nock', 'nockHead'].map((n) => this.model.getObjectByName(n));
    this.model.rotation.y = tpl.yaw;
    const bulk = this.look.bulk || 1;
    this.model.scale.set(tpl.scale * bulk, tpl.scale, tpl.scale * bulk);
    this.pivot = new THREE.Group(); // tipped over on death
    this.pivot.add(this.model);
    this.root.add(this.pivot);
    this.model.traverse((o) => { if (o.isMesh) { o.frustumCulled = true; o.castShadow = !this.look.ghost; } });
    /* (round 50: a skinned body works out its culling sphere the first frame it is drawn, by skinning every vertex: 4.6 ms on the frame a new body came into view (profiled, the 7.17 s frame of the critic's warm sword fight). It gets one now from its rest pose instead, half as wide again so no swing or fall leaves it, the same for every body of its kind) */
    this.model.traverse((o) => { if (!o.isSkinnedMesh || o.boundingSphere) return; const g = o.geometry; if (!g.boundingSphere) g.computeBoundingSphere(); if (g.boundingSphere) { o.boundingSphere = g.boundingSphere.clone(); o.boundingSphere.radius *= 1.5; } });
    this.bodies = []; this.model.traverse((o) => { if (o.isSkinnedMesh && o.castShadow) this.bodies.push(o); }); // LOD + shadow switching (lod.js)
    this.full = this.bodies.map((m) => m.geometry); this.lod = 0; this.shadow = true;
    this.b = bonesOf(this.model);
    if ((this.look.gear || []).includes('kite') && this.b.get('LeftForeArm') && this.b.get('LeftHand')) { this.kite = makeKite(this.look.h); this.root.add(this.kite); this.bk = 0; } /* his shield is its own piece, set on the arm every frame (fitShield) */
    this.mo = tpl.mrest ? new MocapLayer(this.b, tpl.mrest) : null; /* motion capture player (mocap.js) */
    // Bones a build shrank (the lizard goblin's hidden head) keep that size: the clips carry scale tracks that would put it back to 1.
    this.keepScale = []; for (const b of this.b.values()) if (Math.abs(b.scale.x - 1) > 1e-3) this.keepScale.push([b, b.scale.clone()]);
    this.h = this.look.h / 1.8;
    this.mixer = new THREE.AnimationMixer(this.model);
    this.actions = {};
    for (const k of ['idle', 'walk', 'run']) { const a = this.mixer.clipAction(tpl.clips[k]); a.play(); a.setEffectiveWeight(k === 'idle' ? 1 : 0); a.time = Math.random() * a.getClip().duration; this.actions[k] = a; }
    // Walk and run are driven by one shared stride phase (set by hand each update) so the feet
    // keep ground contact and the two cycles stay in step while they blend.
    this.actions.walk.timeScale = 0; this.actions.run.timeScale = 0;
    this.stride = measureStride(tpl);
    this.cyc = Math.random();
    this.bw = 0; this.bwk = 0; this.brn = 0; // idle/walk/run weights are bi = 1 - bwk - brn
    this.blend = { idle: 1, walk: 0, run: 0 };
    // Per-instance character: cadence, posture, idle rhythm, so a pack does not move in lockstep.
    this.ph = Math.random() * 6.283; this.vary = 0.96 + Math.random() * 0.08; this.hunchVar = (Math.random() - 0.5) * 0.14;
    this.headTilt = (Math.random() - 0.5) * 0.1; this.t = 0;
    // Smoothed motion state, derived from the transform the view sets each frame.
    this.spf = 0; this.spS = 0; this.yr = 0; this.lastYaw = null;
    this.fl = 0; this.flv = 0; this.flImp = 0; this.flSide = 1; this.flinch = 0; this.flX = 0; this.flY = 0; this.flZ = -1; this.flHead = 1;
    this.atkT = -1; this.atkArm = true; this.atkDur = 0.5; this.lungeZ = 0;
    this.pP = 0; this.pB = 0;
    this.tail = []; this.model.traverse((o) => { if (/^tail_\d+$/.test(o.name)) this.tail[+o.name.slice(5)] = o; });
    if (this.tail.length) { this.model.userData.tail = this.tail; this.model.userData.tailBase = this.tail.map((s) => s.rotation.x); if (this.model.userData.tailLift === undefined) this.model.userData.tailLift = 0; }
    this.atkDur = this.look.slam ? 1.25 : this.look.cast ? 0.7 : this.look.aim ? 0.35 : this.look.bow ? 1.1 : 0.5; // slams land near the 1.2 s ground telegraph
    this.hover = !!(this.look.fly || this.look.float);
    const g = (k) => this.b.get(k) || null;
    this.bn = { sp: g('Spine'), sp1: g('Spine1'), sp2: g('Spine2'), neck: g('Neck'), head: g('Head'), lsh: g('LeftShoulder'), rsh: g('RightShoulder'),
      lua: g('LeftArm'), rua: g('RightArm'), rh: g('RightHand'), lfa: g('LeftForeArm'), rfa: g('RightForeArm'), lul: g('LeftUpLeg'), rul: g('RightUpLeg'), lll: g('LeftLeg'), rll: g('RightLeg') };
    this.orbs = [];
    const glow = this.look.orb || this.look.hands;
    if (glow) {
      const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(glow).multiplyScalar(2.2), toneMapped: false });
      for (const sd of this.look.hands ? ['Right', 'Left'] : ['Right']) {
        const o = new THREE.Mesh(new THREE.SphereGeometry(0.09 * (this.look.h / 1.8), 16, 12), mat);
        o.userData.hand = sd + 'Hand';
        this.root.add(o); this.orbs.push(o);
      }
    }
    if (this.look.horns) this.addHorns();
    if (this.look.wings) this.addWings();
    if (this.look.hand && !this.muz) { /* a caster with empty hands holds its bolt as a small light in the right palm: the shot leaves from there (game.js 'p') */
      const H = this.b.get('RightHand'), M = this.b.get('RightHandMiddle1') || H; if (H) { const o = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), new THREE.MeshBasicMaterial({ color: this.look.hand })); o.name = 'muzzle'; this.root.updateMatrixWorld(true); const wp = M.getWorldPosition(new THREE.Vector3()); H.add(o); o.position.copy(H.worldToLocal(wp)); const ws = H.getWorldScale(new THREE.Vector3()); o.scale.setScalar(1.4 * this.h / (ws.x || 1)); this.muz = o; this.handOrb = o; } }
    this.acc = 1; this.dieT = -1; // (1, not 0: a far-off body is posed on its very first frame; it stood arms-out for a third of a second)
  }

  addWings() {
    /* (Nutty 2026-11-29: every flyer had the same flat wing. Each kind now has its own, built in mobwings.js, and its own beat.) */
    const w = this.look.wings, K = WING_KINDS[w.kind] || WING_KINDS.bat, S = this.look.h * K.size * (w.span || 1) / 3.5;
    this.wingK = K; this.wings = [];
    this.wingT = Math.random() * 6; this.wingFold = 0; this.wingGl = 0; this.wingBeat = 0; this.wingSeed = Math.random() * 40;
    for (const part of wingParts(w.kind || 'bat', w.bone, w.membrane)) for (const side of [1, -1]) {
      const mat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: w.kind === 'insect' ? 0.25 : 0.75, metalness: 0, transparent: !!w.alpha, opacity: w.alpha || 1, depthWrite: !w.alpha, forceSinglePass: !!w.alpha }); /* (round 54: see-through wings are drawn in one pass: three draws a see-through two-sided material twice, back faces then front, and switches its program both times, so every frame it looked the program up again, about 9 MB of garbage in a 5 s fight) */
      mat.emissive = new THREE.Color(w.membrane).multiplyScalar(w.kind === 'insect' ? 0.22 : 0.06);
      const flap = { value: 0 };
      mat.userData.flap = flap;
      mat.onBeforeCompile = (sh) => {
        sh.uniforms.uFlap = flap;
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uFlap;')
          .replace('#include <begin_vertex>', `#include <begin_vertex>
            float wx = clamp(abs(position.x) * 0.3, 0.0, 1.0);
            transformed.y += uFlap * wx * wx * 1.1;
            transformed.z -= abs(uFlap) * wx * 0.3;
            transformed.x *= 1.0 - 0.1 * abs(uFlap) * wx;`);
      };
      mat.customProgramCacheKey = () => 'mobwing' + (w.alpha ? 'a' : '');
      const m = new THREE.Mesh(part.geo, mat);
      m.frustumCulled = false; m.castShadow = !w.alpha;
      const g = new THREE.Group();
      g.add(m);
      g.scale.set(S * side, S, S);
      g.position.set(0.1 * this.look.h * side, this.look.h * (0.7 + (part.y || 0)), this.look.h * (-0.12 + (part.z || 0) * 0.3)); /* (hinged at the shoulder blades, behind the neck: no wing root sits where the head turns, critic rule 20) */
      g.userData.side = side; g.userData.lag = part.lag || 0;
      this.pivot.add(g);
      this.wings.push(g);
    }
  }

  animWings(dt, st) {
    const K = this.wingK, climb = THREE.MathUtils.clamp(st.vy || 0, -12, 12), sp = st.speed || 0;
    // Dives sweep the wings back; climbing and hovering beat hard; a bird or a bat at speed holds them out and coasts between bursts of beats.
    const dive = THREE.MathUtils.smoothstep(-climb, 2, 9), dead = this.dieT >= 0;
    const coast = K.glide && !dead && sp > 3 && climb < 1.5 ? Math.max(0, Math.sin(this.t * 0.9 + this.wingSeed)) * K.glide : 0;
    this.wingGl += (Math.min(1, coast * 1.6) - this.wingGl) * Math.min(1, dt * 3);
    const gl = this.wingGl, live = (1 - dive * 0.85) * (1 - gl * 0.9);
    this.wingT += dt * K.rate * (1 + Math.max(0, climb) * 0.05 + (K.flutter ? 0.35 * Math.sin(this.t * 3.1 + this.wingSeed) : 0)) * (0.35 + 0.65 * live + (K.buzz ? 0.6 : 0));
    this.wingFold += ((dead ? 1 : dive) - this.wingFold) * Math.min(1, dt * 8);
    const f = this.wingFold;
    this.wingBeat = dead ? 0 : Math.sin(this.wingT) * live; /* (hoverPose: the body rises on the down-stroke) */
    for (const g of this.wings) {
      const ph = this.wingT - g.userData.lag, amp = K.amp * (K.buzz ? 1 : live);
      /* the down-stroke is quicker than the lift back up (a real wing beat is not a pendulum) */
      const sw = Math.sin(ph + 0.35 * Math.sin(ph));
      const a = dead ? -1.0 : Math.min(1.0, K.mid + gl * 0.12 - f * 0.4 + sw * amp); /* (raised no further than this, the wing stays out to the side of the head at the top of the beat) */
      g.rotation.z = a * g.userData.side;
      g.rotation.y = (f * K.sweep + gl * 0.08 + (K.buzz ? 0.06 : 0.1 + 0.06 * (1 + Math.cos(ph)) * live)) * g.userData.side; /* always swept a little back, further on the way up and folded right back in a dive: a wing never sweeps forward past the neck over the head (critic rule 20) */
      g.rotation.x = K.buzz ? 0.25 + 0.3 * Math.cos(ph) : 0.1 * Math.cos(ph) * live - gl * 0.05; /* the wing twists: leading edge down as it pushes down */
      g.children[0].material.userData.flap.value = dead ? 0.3 : -Math.cos(ph) * K.bend * (K.buzz ? 0.6 : live) + gl * 0.12;
    }
  }

  addHorns() {
    const head = this.b.get('Head');
    if (!head) return;
    this.root.updateMatrixWorld(true);
    const mat = new THREE.MeshStandardMaterial({ color: 0x2a1a14, roughness: 0.35, metalness: 0.1 });
    const top = (this.b.get('HeadTop_End') || head).getWorldPosition(V());
    const hp = head.getWorldPosition(V());
    const S = this.h * (this.look.hornScale || 1);
    for (const s of [-1, 1]) {
      // A curved ram horn: a tapered tube along a spiral.
      const pts = []; for (let i = 0; i <= 12; i++) { const t = i / 12; pts.push(V(s * (0.05 + t * 0.16), 0.02 + Math.sin(t * 2.4) * 0.12, -t * 0.08 + Math.sin(t * 3.0) * 0.03).multiplyScalar(S)); }
      const curve = new THREE.CatmullRomCurve3(pts);
      const g = new THREE.TubeGeometry(curve, 24, 0.028 * S, 8);
      const p = g.attributes.position, c = V(), tan = V();
      for (let i = 0; i < p.count; i++) { const seg = Math.floor(i / 9) / 24; curve.getPoint(seg, c); c.fromBufferAttribute(p, i).sub(curve.getPoint(seg, tan)).multiplyScalar(1 - seg * 0.85).add(curve.getPoint(seg, tan)); p.setXYZ(i, c.x, c.y, c.z); }
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat);
      m.position.copy(hp.clone().lerp(top, 0.75)).add(V(0, 0, 0.02 * S));
      m.castShadow = true;
      this.root.add(m);
      head.attach(m);
    }
  }

  // Pitch, bank and sway of the whole body for things that hang in the air. The body tips about
  // its middle, not its feet, so a bank reads as a lean and not as a sideways slide.
  hoverPose(dt, st) {
    const L = this.look, k = 1 - Math.exp(-dt * 6), K = this.wingK;
    /* A flyer is carried by its wings (Nutty 2026-11-29: "they fly straight and stiff ... from far away you can barely tell if they're moving"):
       it leans into the way it is going, rolls hard into every turn, rises on each down-stroke and sinks between them, and drifts and
       yaws a little all the time, the way nothing in the air ever hangs dead still. */
    const pitchT = L.fly ? clamp((st.pitch || 0) + clamp(this.spf * 0.085, 0, 0.7) * (K && K.pk !== undefined ? K.pk : 1), -0.7, 1.25) : clamp(this.spf * 0.03, 0, 0.3); /* (each kind its own carriage at speed: a bat dives into it, a bird and a moth fly flatter, a wasp hangs level; critic rule 22) */
    this.pP += (pitchT - this.pP) * k;
    const bankT = clamp(-this.yr * (L.fly ? 0.34 : 0.05), L.fly ? -0.85 : -0.5, L.fly ? 0.85 : 0.5);
    this.pB += (bankT - this.pB) * (L.fly ? 1 - Math.exp(-dt * 3.5) : k);
    const sway = Math.sin(this.t * (L.fly ? 1.7 : 1.3) + this.ph) * (L.fly ? 0.07 : 0.04);
    const piv = this.pivot, cy = L.h * 0.6;
    let bob = 0, yawW = 0, drift = 0, nod = 0;
    if (L.fly && K && this.dieT < 0) {
      const b = this.wingBeat || 0;
      this.bobY = (this.bobY || 0) + ((K.buzz ? -Math.sin(this.wingT + 0.2) * K.bob + Math.sin(this.t * 3.3 + this.ph) * 0.012 : -Math.sin(this.wingT + 0.2) * K.bob * (0.45 + 0.55 * Math.abs(b))) * L.h - (this.bobY || 0)) * Math.min(1, dt * (K.buzz ? 40 : 14)); /* (highest at the end of each down-stroke, so the body rises while the wings push down: critic rule 21) */
      bob = this.bobY + Math.sin(this.t * 0.8 + this.ph * 1.3) * 0.015 * L.h;
      yawW = Math.sin(this.t * 1.1 + this.ph * 2.1) * 0.12; drift = Math.sin(this.t * 0.7 + this.ph) * 0.07 * L.h;
      nod = (K.nod ?? 0.05) * Math.sin(this.wingT + 0.4) * Math.abs(b) + (K.lean || 0) * (K.glide ? 1 - (this.wingGl || 0) * 1.6 : 1) + (K.flut || 0) * (Math.sin(this.t * 3.1 + this.ph * 1.7) * 0.7 + Math.sin(this.t * 7.3 + this.ph) * 0.3) * (K.buzz ? Math.sin(this.t * 23) : 1);
    }
    piv.rotation.set(this.pP + nod, yawW, this.pB + sway);
    _v1.set(0, cy, 0).applyEuler(piv.rotation);
    piv.position.set(-_v1.x + drift, cy - _v1.y + bob, -_v1.z + this.lungeZ - (this.opZ || 0));
  }

  // st: { speed, attack (1 -> 0 as the swing plays), frozen, hit, pitch/vy (flyers) }
  // Distance detail: lighter body copies further out (lod.js).
  setLod(d) {
    if (!this.ok) return;
    const lv = lodLevel(d); // (shadow casting by distance is the frame governor's job: PERF.mobShadow in views.js)
    if (lv !== this.lod) { const sets = lv ? this.full.map(lodReady) : null; if (!sets || sets.every(Boolean)) { this.lod = lv; this.bodies.forEach((m, i) => { m.geometry = lv ? sets[i][lv] : this.full[i]; }); } } /* (round 50: a lighter copy not built yet is built a slice a frame (lod.js lodStep) and the body keeps its full mesh till then: built in one go it was 9.4 ms of the 7.17 s frame, profiled) */
    const solo = d > FAR_SOLO * Math.min(1, PERF.lod || 1);
    if (solo !== !!this._solo) this.soloParts(solo);
  }
  /* Past FAR_SOLO metres a body is a few dozen pixels tall: its small parts (hair, pouches, small gear, a few cm across at that range) stop
     being drawn and only the body and anything big (a shield, a long weapon) stay. Each was a draw call of its own; 80 bodies out there drew
     about 220 (fps-wip 2026-11-30). They are taken off every camera's layers, not hidden, so nothing that shows or hides parts is overridden. */
  soloParts(on) {
    this._solo = on;
    if (!this._xp) {
      const rad = (o) => { const g = o.geometry; if (!g.boundingSphere) g.computeBoundingSphere(); return (g.boundingSphere ? g.boundingSphere.radius : 0) * o.getWorldScale(_v1).x; };
      let main = null, r0 = 0; for (const b of this.bodies) { const r = rad(b); if (r > r0) { r0 = r; main = b; } }
      this._xp = []; if (main) this.model.traverse((o) => { if (o.isMesh && o !== main && rad(o) < r0 * 0.35) this._xp.push(o); });
    }
    for (const o of this._xp) { if (on) { if (o.layers.mask) { o.userData._lm = o.layers.mask; o.layers.mask = 0; } } else if (!o.layers.mask) o.layers.mask = o.userData._lm || 1; }
  }

  // Big Head mutator: the head bone (and whatever it wears) blown up; back to normal when it is off.
  headSize() {
    const h = this.bn && this.bn.head;
    if (!h) return;
    if (!this._hb) this._hb = h.scale.clone();
    const k = muOn(BIG_HEAD) ? HEAD_SCALE : 1;
    if (k !== 1 || this._hk !== 1) { h.scale.copy(this._hb).multiplyScalar(k); this._hk = k; }
  }
  /* This mob's next armed swing: spears thrust (every third a hack), everything else turns through a diagonal from the right, the
     backhand diagonal from the left and an overhead. */
  swingKeys() {
    const n = this.atkN | 0, id = this.armId || '';
    if (this.sup) return SWING.staff; /* a staff is raised, then levelled at the target (Nutty 2026-11-25: the Necromancer swept his sideways) */
    if (id === 'spear') return n % 3 === 2 ? SWING.diagR : SWING.thrust;
    if (this.shielded) return n % 2 ? SWING.over : SWING.diagR; /* a shield bearer cuts from his open side and overhead, never back across his own shield */
    return [SWING.diagR, SWING.diagL, SWING.over][n % 3];
  }
  /* The recorded move for this body's next attack, or null (it keeps its hand-built one): shooters, floating casters, flyers, spears
     and the bosses' specials have none. */
  pickMove() { const L = this.look; if (this.bk > 0.3) return null; if (!this.mo || !mocapReady.v || NO_MOCAP.v || L.aim || L.bow || L.float || L.fly || this.hover || this.wings || this.atkKind >= 2 || this.lod >= 2) return null;
    const armed = L.oneHand || this.armId || (this.sup && !L.cast); let set;
    if (L.cast) set = this.sup ? MV_STAFF : MV_CAST; else
    if (armed) { if (this.armId === 'spear') return null; /* (tried the actor's stab on a spear carrier 2026-11-25: he whips the pole upright in the wind-up and then freezes at full stretch; the hand-built thrust reads better, so it stays) */ set = this.sup ? MV_STAFF : L.two && this.fore ? MV_TWO : this.shielded ? MV_SHIELD : MV_ONE; }
    else set = L.slam ? MV_HEAVY : L.reach ? MV_ZOMBIE : MV_FIST;
    return MOCAP[set[((this.atkN | 0) + (this.mvSeed === undefined ? (this.mvSeed = (Math.random() * 7) | 0) : this.mvSeed)) % set.length]] || null; }
  update(st, dt, far = 0) {
    if (!this.ok) return;
    if (this.strikeN > 0) this.strikeN--; if (this.lgN > 0) this.lgN--;
    if (st.hit && !(this.strikeN > 0)) this.flImp += (this.look.slam ? 0.4 : 1) * (st.hpow || 1); /* (not twice for one blow: strike() has already rocked it, on the frame the blade landed) */ /* (hpow: a blow that takes a bigger share of its health rocks it harder) */
    /* Which way the blow travelled, in this body's own frame (x to its left, y up, z forward), and whether it landed on the head (Nutty 2026-11-25: bodies are thrown the way the blade went, as in Dying Light). No direction given: shoved straight back, tipping to a random side. */
    if (st.hit || st.stagger) { if (st.hx !== undefined) { this.flX = st.hx; this.flY = st.hy; this.flZ = st.hz; this.flHead = st.hzone === 'head' ? 1.7 : st.hzone === 'leg' ? 0.5 : 1; } else { this.flX = (Math.random() < 0.5 ? 0.38 : -0.38); this.flY = 0; this.flZ = -1; this.flHead = 1; } }
    if (st.stagger) this.flImp += this.look.slam ? 0.5 : 1.4; // a staggering hit rocks the whole body
    if (st.openStart) { this.opT = 0; this.opPend = true; const on = this._opN = (this._opN || 0) + 1; const OW = globalThis.__opvW || OPV_W; this._opV = [OW[(on - 1) % OW.length], on % 2 ? 1 : -1]; { const rh = this.b && this.b.get("RightHand"); let hx = 0; if (rh) { rh.getWorldPosition(_skV); this.root.worldToLocal(_skV); hx = _skV.x; } this._opHx = hx; this._opSd = hx < (globalThis.__opHx0 ?? 0) ? 1 : -1; { const C = this._opCam; this._opScr = 0; if (C) { const e = this.root.matrixWorld.elements, cr = _skV.set(1, 0, 0).applyQuaternion(C.quaternion); this._opScr = Math.sign((e[0] * cr.x + e[1] * cr.y + e[2] * cr.z) * this._opSd); this._opD = Math.hypot(e[12] - C.position.x, e[14] - C.position.z); } } /* (round 51: +1 when the reel carries him right across your view, toward your blade, -1 when left, away from it) */ if (globalThis.__opHxLog) globalThis.__opHxLog.push([on, +hx.toFixed(3), this._opSd, this._opV[1], this._opD != null ? +this._opD.toFixed(2) : null, this._opScr]); } /* (round 50: the reel goes the way the blow came from: a weapon parried on the far side of his body sends him the other way across your view) */ } /* (round 47: the variety comes from the parry's count on this body, not a roll: the same parry reels the same way every time it is played, so two runs of the test agree, and each parry still differs from the last) */ /* (critic review 27: each parry reels a little differently: how wide the arms go and which side leads) */ /* a perfect parry threw it open (views.js st.open): kept until the next pose, even on a far body that skips frames */
    // Motion state from the transform the view just set: smoothed speed (jittery snapshot
    // interpolation would otherwise make the stride stutter), turn rate, a slower speed for acceleration.
    const root = this.root, yaw = root.rotation.y;
    if (this.lastYaw === null) this.lastYaw = yaw;
    const dyaw = wrapPi(yaw - this.lastYaw); this.lastYaw = yaw;
    this.t += dt;
    this.yr += (clamp(dyaw / Math.max(dt, 1e-3), -8, 8) - this.yr) * (1 - Math.exp(-dt * 9));
    this.spf += ((st.frozen ? 0 : st.speed) - this.spf) * (1 - Math.exp(-dt * 8));
    this.spS += (this.spf - this.spS) * (1 - Math.exp(-dt * 2.5));
    if (this.wings) this.animWings(dt, st);
    if (this.hover) this.hoverPose(dt, st);
    // Distant or off-screen mobs animate at a lower rate (far = seconds between updates).
    this.acc += dt;
    if (far && this.acc < far) return;
    dt = this.posed ? this.acc : dt; this.posed = true; this.acc = 0; if (this.opT !== undefined) this.opT += dt; // (the first pose takes one plain frame, not the head start acc was given)
    const L = this.look, S = this.stride, b = this.b;
    const frozen = !!st.frozen, rs = root.scale.x || 1;
    const sp = L.fly || frozen ? 0 : this.spf, sl = sp / rs; // gait speed, in the rig's own metres
    // ---- locomotion: blend idle/walk/run, one shared stride phase, feet matched to ground speed ----
    const run = ss(sl, S.vw * 1.25, S.vr * 0.95);
    const walk = ss(sl, S.vw * 0.12, S.vw * 0.55) * (1 - run);
    const k = 1 - Math.exp(-dt * 8);
    this.bwk += (walk - this.bwk) * k; this.brn += (run - this.brn) * k;
    if (this.bwk < 0.004) this.bwk = 0; if (this.brn < 0.004) this.brn = 0; // let the mixer skip dead clips
    const A = this.actions;
    A.idle.setEffectiveWeight(1 - this.bwk - this.brn); A.walk.setEffectiveWeight(this.bwk); A.run.setEffectiveWeight(this.brn);
    if (!frozen && sl > 0.05) {
      const rb = this.brn / Math.max(1e-3, this.bwk + this.brn);
      const f = Math.min(1.9, sl / (S.lw * (1 - rb) + S.lr * rb)) * this.vary;
      this.cyc += f * dt; this.cyc -= Math.floor(this.cyc);
      A.walk.time = ((this.cyc + S.ow) % 1) * S.dw; A.run.time = ((this.cyc + S.or) % 1) * S.dr;
      if (this.tail.length) animateTail(this.model, this.t, dt, sp, this.yr, TAU * f * 0.5 + 1.2);
    } else if (this.tail.length) animateTail(this.model, this.t, dt, 0, this.yr, 1.6);
    // ---- attack timeline: anticipation, fast strike with overshoot, recovery (own clock, not the noisy network value) ----
    const a = Math.min(1, st.attack || 0);
    if (a > 0.7 && this.atkArm && !(st.open > 0)) { this.atkArm = false; this.atkT = 0; this.atkKind = (st.kind | 0) || (L.oneHand && L.slam ? 1 : 0); this.atkN++;
      /* a swing recorded from an actor, where there is one for what this body holds: the last of its wind-up is fitted to the time the blow takes to land */
      if (this.atkDur0 === undefined) this.atkDur0 = this.atkDur; const mc = this.pickMove(); if (this.mc && this.mo) this.mo.cut();
      this.mc = mc; if (mc) { this.mcWind = st.wind || (L.slam ? MOB_WIND_BIG : MOB_WIND); this.mcPre = Math.min(mc.hit, this.mcWind * (L.slam ? 1.1 : 1.35)); this.atkDur = this.mcWind + (mc.dur - mc.hit); } else this.atkDur = this.atkDur0;
    } else if (a < 0.3) this.atkArm = true;
    let u = -1; this.trailU = 0; let plantK = -1, plantSide = 1, plantL = 0;
    if (this.atkT >= 0) { this.atkT += dt; if (this.atkT >= this.atkDur) { this.atkT = -1; this.mc = null; } else u = this.atkT / this.atkDur; }
    if (st.stagger && this.mc && !L.slam) { this.atkT = -1; this.mc = null; u = -1; if (this.mo) this.mo.cut(0.2); } /* a staggering hit stops a man-sized enemy's swing (sim.js takes the blow away too) */
    if (this.opPend) { this.opLock = this.lockRay && this._akS && this._akN === (this.poseN | 0) && this.lod < 2 ? { ray: this.lockRay, H: null } : null; this.lockRay = null; /* (parried in the player's own first-person view, mid-swing: parryLock holds the blade on their guard) */ }
    this.poseN = (this.poseN | 0) + 1;
    if (this.opPend) { this.opPend = false; this.atkT = -1; this.mc = null; u = -1; this.rc = null; if (this.mo) this.mo.cut(0.1); } /* thrown open: whatever swing it was in is gone, at once, whatever its size */
    /* struck hard: a recorded flinch from the side the blow came from, under the spring that rocks the body */
    if ((st.stagger || (st.hit && (st.hpow || 1) > 1.25)) && this.mo && mocapReady.v && !NO_MOCAP.v && !this.mc && !L.float && !L.fly && !this.hover && !L.slam && this.lod < 2) {
      const hx = st.hx || 0, set = MV_HIT[Math.abs(hx) < 0.35 ? 'f' : hx > 0 ? 'r' : 'l'], rc = MOCAP[set[(this.atkN + (this.hitN = (this.hitN | 0) + 1)) % set.length]]; if (rc) { if (this.rc) this.mo.cut(0.1); this.rc = rc; this.rcT = 0; this.rcW = Math.abs(hx) < 0.35 ? RC_FRONT_W : RC_SIDE_W; this.rcSd = Math.abs(hx) >= 0.35; } }
    if (frozen || !dt) rewritePose(this.mixer);
    this.mixer.update(frozen ? 0 : dt);
    for (const [b, sc] of this.keepScale) b.scale.copy(sc);
    if (this.grip) for (const [b, q] of this.grip) b.quaternion.copy(q);
    this.headSize();
    if (this.mo) { const mo = this.mo, mc = this.mc; let on = false;
      if (mc && u >= 0 && !frozen) { const T = this.atkT, W = this.mcWind, tc = T < W ? mc.hit - this.mcPre * (1 - T / W) : mc.hit + (T - W);
        const w = ss(T, 0, L.slam ? 0.22 : 0.1) * (1 - ss(T, this.atkDur - 0.3, this.atkDur)), still = this.robed === undefined ? ((this.robed = (L.gear || []).includes('robe')) ? 0 : 1 - ss(sp, 0.5, 1.6)) : this.robed ? 0 : 1 - ss(sp, 0.5, 1.6); /* (under a robe the actor's crouch pushes a knee out through the cloth, so a robed caster takes the capture from the waist up only) */ /* on the move the legs keep walking and the hips stay square: the capture takes the body from the waist up */
        MASK[0] = still; for (let i = 14; i < 22; i++) MASK[i] = still;
        mo.apply(mc, tc, w, dt, MASK, still, null); on = true; this.rc = null;
        this.trailU = !L.cast && !this.sup && T > W - 0.13 && T < W + 0.1 ? 0.3 + (T - (W - 0.13)) / 0.23 * 0.3 : 0; }
      else if (this.rc && !frozen) { const rc = this.rc, sd = !!this.rcSd; this.rcT += dt * (sd ? RC_SIDE_SP : 1); if (this.rcT >= rc.dur) this.rc = null; else { const T = this.rcT, w = ss(T, 0, 0.07) * (1 - ss(T, rc.dur - 0.3, rc.dur)) * (this.rcW ?? 0.9) * (sd ? 1 - RC_SIDE_E * ss(T, RC_SIDE_SP * 0.05, RC_SIDE_SP * 0.15) : 1), still = 1 - ss(sp, 0.5, 1.6);
          MASK[0] = still; for (let i = 14; i < 22; i++) MASK[i] = still; mo.apply(rc, T, w, dt, MASK, still, null); on = true; } }
      if (!on && mo.live) mo.stop(); }
    root.updateMatrixWorld(true);
    // Axes of the body's own frame (+Z forward, +X its left, so a tilted flyer pitches about its own side).
    const e = this.pivot.matrixWorld.elements;
    for (let c = 0; c < 3; c++) {
      const o = c === 0 ? 0 : c === 1 ? 4 : 8, ix = 1 / Math.sqrt(e[o] * e[o] + e[o + 1] * e[o + 1] + e[o + 2] * e[o + 2]);
      AXS[c * 3] = e[o] * ix; AXS[c * 3 + 1] = e[o + 1] * ix; AXS[c * 3 + 2] = e[o + 2] * ix;
    }
    const N = this.bn;

    // ---- hit reaction: a spring kicked by each hit, so the torso snaps back and rebounds ----
    if (this.flImp > 0) { this.flv += 7.5 * this.flImp; this.flImp = 0; this.flSide = Math.random() < 0.5 ? 1 : -1; }
    if (Math.abs(this.fl) + Math.abs(this.flv) > 1e-3) {
      const n = Math.min(4, Math.ceil(dt / 0.02)), h = Math.min(dt, 0.1) / n;
      for (let i = 0; i < n; i++) { this.flv += (-150 * this.fl - 13 * this.flv) * h; this.fl += this.flv * h; }
    } else this.fl = this.flv = 0;
    const flinch = clamp(this.fl, -0.8, 1.6) * 0.55;

    let sp1 = 0, sp2 = 0, spY = 0, headP = 0, lunge = 0, armRaise = 0, armSweep = 0, foreBend = 0, castLift = 0, pulse = 0, atkE = 0;
    let down = 0, up2 = 0, rec = 0, stride = 0;
    const mcOn = !!this.mc && u >= 0;
    if (mcOn) { atkE = Math.sin(Math.PI * Math.min(1, u * 1.2)); this.swLeft = undefined; this.swThrust = false; this.swStaff = 0; this.swWrist = 0; } else
    if (u >= 0) {
      atkE = Math.sin(Math.PI * Math.min(1, u * 1.2));
      /* an armed slam body (Dread Knight, Warchief, the zweihander boss) cuts with the new swings too, not the old stiff cleave */
      this.newSw = this.atkKind === 1 && (L.oneHand || this.armId) && !L.aim && !L.bow;
      if (L.slam && !(this.atkKind >= 2) && !this.newSw) {
        // Both fists rise slowly, hang, then a heavy smash with a rebound.
        up2 = ss(u, 0, 0.5); down = ss(u, 0.6, 0.7); rec = ss(u, 0.78, 1);
        const reb = Math.sin(Math.PI * ss(u, 0.7, 0.88)) * 0.1;
        armRaise = (-2.7 * up2 + 2.1 * down + reb) * (1 - rec);
        foreBend = -0.6 * up2 * (1 - down);
        sp1 = (-0.25 * up2 + 0.7 * down) * (1 - rec); sp2 = reb * 0.6; headP = 0.25 * down * (1 - rec);
        lunge = this.h * (-0.06 * up2 * (1 - down) + 0.2 * down * (1 - rec));
      } else if (L.cast) {
        // Arms gather, hold, then throw forward and settle.
        castLift = ss(u, 0, 0.45) * (1 - ss(u, 0.66, 1));
        pulse = Math.sin(Math.PI * ss(u, 0.48, 0.66));
        sp2 = -0.25 * castLift * (1 - ss(u, 0.45, 0.55)) + 0.3 * pulse; headP = 0.12 * pulse;
        lunge = this.h * (-0.04 * castLift + 0.08 * pulse);
      } else if (L.bow) {
        // Loosed: the bow arm jumps, the string hand flies back; then a new arrow is drawn (the hold pose below is the full draw).
        const k = Math.sin(Math.PI * ss(u, 0, 0.3)) * (1 - ss(u, 0.3, 1));
        sp2 = -0.05 * k; foreBend = 1 - ss(u, 0.55, 1); armRaise = k;
      } else if (L.aim) {
        // A shot: the gun kicks up and back, the shoulders take it.
        const k = Math.sin(Math.PI * ss(u, 0, 0.35)) * (1 - ss(u, 0.35, 1));
        sp2 = -0.08 * k; headP = -0.05 * k; lunge = -this.h * 0.03 * k; foreBend = k;
      } else if (L.oneHand || this.armId || (this.sup && !L.cast)) {
        /* Armed swings (Nutty 2026-11-24, after Chivalry 2): no flat sweeps. Diagonal hacks from each shoulder and an overhead in turn,
           a spear thrusts. The wind-up coils the body and cocks the weapon behind the head, the strike drives down through the target
           with the hips and a step, then the weapon follows through low and comes back. */
        const sw = this.swingKeys(), K = sampleSwing(sw, u);
        armRaise = K[0]; armSweep = K[1] * (this.shielded ? 0.55 : 1); foreBend = K[2]; spY = K[3]; sp2 = K[4] * 0.55; sp1 = K[4] * 0.45; headP = -K[4] * 0.35;
        lunge = this.h * K[5]; this.swLeft = sw.left; this.swWrist = K[6]; this.swThrust = sw === SWING.thrust; this.trailU = !this.swThrust && sw !== SWING.staff && u > 0.3 && u < 0.6 ? u : 0; this.swStaff = sw === SWING.staff ? ss(u, 0.3, 0.46) * (1 - ss(u, 0.68, 0.95)) * 0.85 : 0; stride = clamp(K[5] / 0.28, 0, 1.15) * (sw === SWING.diagL ? -1 : 1); plantSide = sw === SWING.diagL ? -1 : 1; plantK = Math.abs(stride); plantL = lunge;
      } else {
        // Wind up to the right (weight back), strike across the body, overshoot, recover.
        const wind = ss(u, 0, 0.3), rake = ss(u, 0.3, 0.46), back = ss(u, 0.52, 1);
        const ov = Math.sin(Math.PI * ss(u, 0.46, 0.76)) * 0.35;
        armRaise = (wind - back) * 1.45;
        armSweep = (-1.1 * wind + 2.1 * rake + ov) * (1 - back);
        foreBend = -0.5 * armRaise * (1 - rake * 0.7);
        spY = armSweep * 0.3; sp2 = rake * (1 - back) * 0.3 - 0.12 * wind * (1 - rake); headP = 0.28 * rake * (1 - back);
        lunge = this.h * (-0.07 * wind * (1 - rake) + 0.32 * rake * (1 - back));
      }
    }

    // ---- posture: hunch, lean into acceleration and turns, breathing, head leading the turn and scanning ----
    const idleW = 1 - this.bwk - this.brn, tt = this.t, ph = this.ph;
    const hunch = ((L.hunch || 0) + this.hunchVar) * (1 + this.brn * 0.3);
    const slamK = L.slam ? 0.5 : 1;
    const lean = clamp((this.spf - this.spS) * 0.07 + this.spf * 0.014, -0.26, 0.34) * slamK * (frozen ? 0 : 1); /* (Nutty 2026-11-28, too stiff: the weight goes forward with speed and harder into every start, stop and turn) */
    const roll = clamp(-this.yr * this.spf * 0.018 / rs, -0.28, 0.28) * slamK;
    const calm = frozen ? 0 : 1 - Math.min(1, atkE * 2);
    /* Breathing (Nutty 2026-11-24): a slow, visible rise and fall of the chest when standing (a quicker, smaller one on the move). */
    const bph = ((tt * 0.24 + ph * 0.16) % 1), bw = bph < 0.4 ? ss(bph, 0, 0.4) : 1 - ss(bph, 0.4, 1);
    const qh = this.wT != null && this.wDn > 0.9 && !globalThis.__ohBr ? 1 - ss(this.wT, 0, 0.05) * (1 - ss(this.wT, 0.55, 0.9)) : 1;
    const breath = (bw - 0.5) * (0.13 * idleW + 0.05 * (1 - idleW)) * (frozen ? 0 : 1) * (u >= 0 ? 0.3 : 1) * qh; /* (round 56, qh: held under a blow from above, with the idle look about and sway; the chest's rise and fall moved the fold's peak by up to 2 degrees, by where in its breath the blow came) */
    const scan = (Math.sin(tt * 0.45 + ph) * 0.3 + Math.sin(tt * 1.1 + ph * 2) * 0.08) * idleW * calm * qh;
    const lead = clamp(this.yr * 0.09, -0.3, 0.3) * calm;
    const sway = Math.sin(tt * 0.5 + ph * 1.7) * 0.025 * idleW * calm * qh;
    if (L.float || L.fly) {
      // Spirits and flyers hang with their legs trailing behind.
      const tr = -0.35 - sp * 0.04 - this.spf * 0.012;
      if (L.fly) { /* the legs hang loose and are left behind: they swing back as it speeds up, kick with each wing beat, trail to the outside of a turn, one knee always a little more bent than the other */
        const b = this.wingBeat || 0, lagP = clamp(0.25 - this.pP * 0.9 - this.spf * 0.03, -0.9, 0.5), kick = Math.cos(this.wingT - 1.1) * 0.1 * Math.abs(b), out = this.pB * 0.5, dng = Math.sin(tt * 1.3 + ph) * 0.07;
        /* flying forward the legs fold up under it, knees past a right angle, the way a bat or a falcon carries them (critic rule 22); hanging still they let down */
        const tk = ss(this.spf, 0.8, 3.5) * (this.wingK && this.wingK.buzz ? 0.2 : 1); /* (a wasp flies with its legs dangling) */
        rv(N.lul, lagP * (1 - tk) - 0.22 * tk + kick + dng, 0, -0.07 + out); rv(N.rul, lagP * (1 - tk) - 0.08 * tk - kick * 0.6 - dng, 0, 0.07 + out); /* (thighs near in line with the leaning body, shins folded back under it: not kneeling in the air) */
        rv(N.lll, 0.5 + 0.9 * tk + kick * 1.2 + Math.max(0, this.pP) * 0.4 * (1 - tk), 0, 0); rv(N.rll, 0.75 + 0.7 * tk - kick * 0.8 + Math.max(0, this.pP) * 0.4 * (1 - tk), 0, 0); /* (knees folded to just under a right angle, critic rule 22) */
        rv(N.sp, -this.pP * 0.18 + Math.cos(this.wingT - 0.7) * 0.05 * Math.abs(b), 0, -this.pB * 0.2); /* the back arches against the lean and gives with each beat */
        rv(N.neck, -this.pP * 0.35, 0, -this.pB * 0.3); rv(N.head, -this.pP * 0.35, 0, -this.pB * 0.3); /* the head stays level, eyes on the prey */
        if (u < 0 && !frozen) { /* arms: held ready below the chest, claws forward; reaching out ahead in a dive */
          const dv = clamp((this.pP - 0.35) * 2, 0, 1), fl = Math.cos(this.wingT - 0.9) * 0.08 * Math.abs(b);
          rv(N.lua, -0.35 - dv * 0.95 + fl, -0.25 + dv * 0.15, 0); rv(N.rua, -0.35 - dv * 0.95 - fl, 0.25 - dv * 0.15, 0);
          rv(N.lfa, -1.05 + dv * 0.75 + dng, 0, 0); rv(N.rfa, -1.05 + dv * 0.75 - dng, 0, 0);
        }
      } else { rv(N.lul, tr, 0, 0); rv(N.rul, tr, 0, 0); rv(N.lll, 0.5, 0, 0); rv(N.rll, 0.5, 0, 0); }
    }
    rv(N.sp, hunch * 0.45 + lean * 0.3, 0, roll * 0.3 + sway);
    /* the blow: shoved back (or folded forward under a downward blow), the top tipped and turned the way the weapon went */
    const fDown = clamp((-this.flY - 0.6) / 0.35, 0, 1), fBack = -this.flZ, fP = flinch * (0.12 * fDown - fBack * (1 - 0.7 * fDown)) /* (critic review 15: a blow from above no longer folds the body forward at you, head into the lens; 0.75 before) */, fR = clamp(-flinch * 1.05 * this.flX, -FR_CAP, FR_CAP), /* (at most 30 degrees of side bend) */ fT = flinch * 1.1 * this.flX, fH = this.flHead * 1.25; /* (only a blow coming steeply down folds the body forward; a slash, which also runs downhill, rocks it to the side it went and snaps the head that way: every hit used to double the body over the same way, critic round 3) */
    let oh = 0; if (this.ohT !== undefined) { this.ohT += dt; if (this.ohT > 0.7) this.ohT = undefined; else oh = (this.wCls === "blunt" ? 0.15 : this.wCls === "cut" ? 0.13 : 0.16) * ss(this.ohT, 0, 0.05) * (1 - ss(this.ohT, 0.22, 0.7)); } /* (a blade or axe from above drives the head down further at once: critic review 19) */ /* (0.6: the flinch itself folds it some 12 degrees more) */ /* (folded 25-35 degrees over 4 frames by a heavy overhead blow, strike(); up again over half a second) */
    if (oh > 0.001) rv(N.sp, OHP * OH_FOLD[0] * oh * (((globalThis.__ohPF || OH_PF)[this.wId] || {}).pk ?? 1), 0, 0); /* (critic review 41: the first fold scales with the weapon too; the fire axe peaked near 58 degrees whatever its own bow) */ /* (critic review 20: under a blow from above the trunk now pitches forward over the hips as they drop; OHP sign/size) */ /* (critic review 16: the trunk rocks back under a heavy blow from above while the head is driven down; it folded forward, at you) */
    rv(N.sp1, hunch * 0.3 + lean * 0.35 + fP + sp1 - 0.6 * OH_FOLD[1] * oh, spY + fT * 0.5, roll * 0.35 + fR - sway * 0.5);
    rv(N.sp2, hunch * 0.25 + lean * 0.35 + breath + sp2 + fP * 0.4 - 0.6 * OH_FOLD[2] * oh, fT * 0.5, roll * 0.35 + fR * 0.5);
    rv(N.neck, -hunch * 0.55 - lean * 0.4 - breath * 0.5 + headP * 0.4 + 0.04 * oh, /* (a heavy blow on the skull: the head is snapped down with the fold, about 35 degrees between neck and head) */ (scan + lead) * 0.35, this.headTilt * 0.4 - roll * 0.3);
    rv(N.head, -hunch * 0.3 - lean * 0.2 - breath * 0.5 + headP * 0.6 + fP * 0.6 * fH + 0.04 * oh, (scan + lead) * 0.65 + fT * 0.8 * fH, this.headTilt * 0.6 - roll * 0.3 + fR * 0.6 * fH);
    /* Thrown open by a perfect parry (guard impact): torso bent back, head back, with a jolt as it lands; laid over whatever the pose is
       (mocap or hand-built), so it works on every body. Bosses, giants and slam bodies open about 40%; flyers are only knocked back. */
    const opFly = !!(L.fly || L.float || this.hover || this.wings), opS = (String(this.kind || '').startsWith('boss') || L.slam || L.h >= 3.4) ? 0.4 : 1;
    const opK = (st.open || 0) * ss(this.opT || 0, 0, 0.06) * opS, opA = opK * (1 + 0.35 * Math.sin(Math.PI * Math.min(1, (this.opT || 0) / 0.28)));
    if (opA > 0.001) { if (N.sp) rv(N.sp, -0.32 * opK, 0, 0); /* (critic review 19: the trunk stays tipped back past 10 degrees until he recovers) */ rv(N.sp1, -0.3 * opA, 0, 0); rv(N.sp2, -0.24 * opA, 0, 0); if (!opFly) { rv(N.neck, -0.06 * opA, 0, 0); rv(N.head, -0.1 * opA, 0, 0); } /* (critic review 20: head back against the chest at most 45 degrees; it reached 70-85 with the trunk tipped back too) */ }
    chain(N.sp, N.sp1, N.sp2, N.neck, N.head, N.lsh, N.rsh);
    // Arms.
    if (mcOn && N.rh && !frozen && this.lod < 2 && this.sup) { const T = this.atkT, W = this.mcWind; /* (the arm is an actor's cast, and the wrist levels the staff at the target as the hand-built one did) */
      this.aimPoint(ss(T, W - 0.22, W - 0.05) * (1 - ss(T, W + 0.3, W + 0.6)), -0.12); }
    if (u >= 0 && !mcOn) {
      if (L.fly && L.hand) { /* the flying caster throws from its right hand: the arm is already out at the target as the bolt leaves it, then drawn back to the shoulder for the next */
        const out = 1 - ss(u, 0.12, 0.5), back = ss(u, 0.3, 0.6) * (1 - ss(u, 0.75, 1));
        rv(N.rua, -1.45 * out - 0.3 + 0.9 * back, 0.18 * out + 0.5 * back, 0); rv(N.rfa, -0.12 * out - 1.5 * back - 0.5 * (1 - out) * (1 - back), 0, 0);
        rv(N.lua, -0.3 + 0.35 * out, -0.35, 0); rv(N.lfa, -0.9, 0, 0); rv(N.sp2, 0, -0.3 * out + 0.25 * back, 0);
      } else if (L.fly) { /* a diving flyer rakes with both claws: arms flung wide and high, then torn down and in across the prey */
        const w0 = ss(u, 0, 0.22), cut = ss(u, 0.22, 0.42), rec = ss(u, 0.6, 1), up = w0 * (1 - cut), dn = cut * (1 - rec);
        rv(N.lua, -1.5 * up - 0.75 * dn - 0.35 * rec, -0.7 * up + 0.55 * dn, 0); rv(N.rua, -1.5 * up - 0.75 * dn - 0.35 * rec, 0.7 * up - 0.55 * dn, 0);
        rv(N.lfa, -0.5 * up - 1.2 * dn - 1.0 * rec, 0, 0); rv(N.rfa, -0.5 * up - 1.2 * dn - 1.0 * rec, 0, 0);
        rv(N.sp1, -0.25 * up + 0.45 * dn, 0, 0); rv(N.lll, 0.9 * dn, 0, 0); rv(N.rll, 0.9 * dn, 0, 0); rv(N.lul, -0.7 * dn, 0, 0); rv(N.rul, -0.7 * dn, 0, 0); /* the feet come forward with the claws, like a striking hawk */
      } else
      if (L.slam && this.atkKind === 1 && !this.newSw) {
        rv(N.rua, armRaise * 1.1, 0, 0); rv(N.rfa, foreBend, 0, 0); rv(N.lua, armRaise * 0.15, 0, 0); // one-handed overhead cleave
      } else if (L.slam && !this.atkKind) {
        rv(N.lua, armRaise, 0, 0); rv(N.rua, armRaise, 0, 0); rv(N.lfa, foreBend, 0, 0); rv(N.rfa, foreBend, 0, 0);
      } else if (L.cast) {
        const lift = castLift, ang = -1.35 * lift - 0.35 * pulse, yw = 0.35 * lift;
        rv(N.lua, ang, -yw, 0); rv(N.rua, ang, yw, 0);
        rv(N.lfa, -0.3 * lift, 0, 0); rv(N.rfa, -0.3 * lift, 0, 0);
      } else if (!L.aim && !L.bow && this.swLeft !== undefined && (L.oneHand || this.armId || (this.sup && !L.cast))) {
        rv(N.rua, -armRaise, armSweep, 0); rv(N.rfa, foreBend, 0, 0);
        /* (Nutty 2026-11-25: the spear pointed BACKWARDS through its thrust. A thrust now levels the weapon exactly: whatever the shoulder, elbow and spine have turned, the wrist turns back, so the point always leads at the target, dipping a little.) */
        if (N.rh && this.swThrust) { rv(N.rh, armRaise - foreBend - sp1 - sp2, 0, 0); this.aimPoint(clamp(armRaise / 0.6, 0, 1)); } else
        if (N.rh && this.swStaff) this.aimPoint(this.swStaff, -0.3); else
        if (N.rh && this.swWrist) rv(N.rh, this.swWrist, 0, 0); /* the wrist: cocked back in the wind-up, snapping through the cut */
        if (!this.shielded) { rv(N.lua, -0.25 - armRaise * 0.18, -armSweep * 0.35 + this.swLeft, 0); rv(N.lfa, -0.5, 0, 0); } /* the free arm balances the swing (a shield stays up) */
        rv(N.neck, 0, -spY * 0.35, 0); rv(N.head, 0, -spY * 0.3, 0); /* eyes stay on the target */
      } else if (!L.aim && !L.bow) {
        rv(N.rua, -armRaise, armSweep, 0); rv(N.rfa, foreBend, 0, 0); rv(N.lua, -armRaise * 0.5, armSweep * 0.4, 0);
      }
    }
    // Shooters hold their gun at the hip, pointed ahead, the other hand on the fore-grip; foreBend carries the recoil.
    if (L.aim && !frozen) {
      const k = u >= 0 ? foreBend : 0;
      if (L.palm) { const PP = globalThis.__pp || [-0.75, 0.55, -1.1]; rv(N.rua, PP[0] - 0.35 * k, PP[1], 0); rv(N.rfa, PP[2], 0, 0); } /* the plasma thrower holds his hand up in front, palm at the target, and shoves it forward as he lets go */ else { rv(N.rua, -0.3 - 0.15 * k, 0.2, 0); rv(N.rfa, -1.22 - 0.3 * k, 0, 0); }
      if (this.lod < 2) this.aimGun(k);
      if (this.fore) { rv(N.lua, -0.7, -0.5, 0); rv(N.lfa, -1.25, 0, 0); if (this.lod < 2) this.reachLeft(); }
    }
    // Archers stand at full draw: bow arm straight out, string hand at the cheek. Loosing lets the hand fly back, then it draws again.
    if (L.bow && !frozen) {
      const rel = u >= 0 ? foreBend : 0, kick = u >= 0 ? armRaise : 0; // rel 1 just loosed -> 0 drawn again
      this.bowPose(rel, kick);
      const B = this.bowBits; if (B) { const drawn = rel < 0.25; if (B[0]) B[0].visible = drawn; if (B[1]) B[1].visible = !drawn; if (B[2]) B[2].visible = drawn; if (B[3]) B[3].visible = drawn; }
    }
    if (this.sup && u < 0 && !frozen && this.lod < 2) this.twoPose(STAFFP, this.sup, this.sat); // a staff stands upright in the fist at the bearer's side
    // A two-handed sword: carried upright in front at rest, and whatever the sword arm does, the other hand stays on the grip.
    if (L.two && this.fore) {
      if (u < 0 && !frozen && this.lod < 2) this.twoPose(TWOP); else if (u < 0 && !frozen) { rv(N.rua, -0.45, 0.3, 0); rv(N.rfa, -1.05, 0, 0); }
      rv(N.lua, -0.6, -0.45, 0); rv(N.lfa, -1.1, 0, 0);
      if (this.lod < 2) this.wrapLeft();
    }
    // Zombies: arms hang out in front, uneven and swaying (one higher, one drooping), the head lolls to one side, and the gait is a
    // limp: one leg stiff and dragging, a hitch and a hip drop on every step on it, the whole body lurching.
    if (L.reach) {
      const lu = (L.lurch || 0) * (frozen ? 0 : 1), side = L.limp || 1, mv = clamp(this.spf * 0.3, 0, 1) * lu, cy = Math.sin(this.cyc * TAU), stp = cy * mv;
      if (u < 0) {
        const hi = L.reach + Math.sin(tt * 1.3 + ph) * 0.1, lo = L.reach - 0.45 + Math.sin(tt * 1.7 + ph * 2) * 0.12;
        rv(N.lua, -(side > 0 ? hi : lo), -0.18, 0); rv(N.rua, -(side > 0 ? lo : hi), 0.18, 0);
        rv(N.lfa, -0.3, 0, 0); rv(N.rfa, -0.55, 0, 0);
      }
      rv(N.sp1, 0, stp * 0.25, stp * 0.12 * side); rv(N.neck, 0.18, -stp * 0.2, 0.32 * side); rv(N.head, 0.2, -stp * 0.15, 0.3 * side + Math.sin(tt * 2.3 + ph) * 0.05);
      // the bad leg: hip hitched up and the leg held stiff and swung out and back
      const hip = side > 0 ? N.lul : N.rul, knee = side > 0 ? N.lll : N.rll, hit = Math.max(0, cy) * mv;
      rv(hip, -0.3 * hit, 0, 0.18 * side * hit); rv(knee, 0.4 * hit, 0, 0); rv(N.sp, 0, 0, -0.14 * side * hit);
    }
    if (opA > 0.001 && !opFly) { /* the arms flung wide and up, the weapon hand carried back over the shoulder; then a stumble of a step or two backward */
      /* (critic review 7: the weapon itself must read as knocked back. The first 4 frames are the weapon alone, snapped back about 30 degrees at
         the wrist and the elbow by the blow; the arms then fling open over the next 10 frames instead of in the same 4) */
      const FLR = globalThis.__flR || [0.04, 0.43] /* (round 51: from 0.04 s, was 0.05, and over to 0.43: the blades were under 6% of the view apart at P+4 on 3 of 24 parries; 1 of 24 now) */, fl = (st.open || 0) * opS * ss(this.opT || 0, FLR[0], FLR[1]) /* (critic review 36: thrown open over about 20 frames; over 10 the blades parted 11-15% of the view in one frame) */, flA = fl * (1 + 0.35 * Math.sin(Math.PI * Math.min(1, Math.max(0, (this.opT || 0) - 0.07) / 0.3)) + 0.18 * Math.sin((this.opT || 0) * 9) * ss(this.opT || 0, 0.3, 0.5)) /* (critic review 22: the arms keep swaying as he reels; they had hung still from P+30) */, kb = (st.open || 0) * opS * ((R) => globalThis.__kbSS ? ss(this.opT || 0, 0, R) : Math.min(1, Math.max(0, (this.opT || 0) / R)))(globalThis.__kbR ?? (this._opScr > 0 ? globalThis.__kbRR ?? 0.18 : 0.3)) /* (round 54: the knock back at the wrist ramps evenly from P, not on an S curve: the S curve was slowest at the start, so the blades were 5.8% apart at P+4, and fastest in the middle, so they parted 6.1% in one frame at P+5) */ /* (round 51: a reel to the right, toward your blade, knocks the weapon back over 11 frames, not 18: his blade crossed yours at P+3 and was only 4.8-5.6% of the view clear of it at P+4) */ * (1 - 0.6 * ss(this.opT || 0, 0.3, 0.6)); /* (critic review 12: the weapon is turned back at the wrist, away from you, about 70 degrees and held there 0.3 s; a long haft had swung down across the lens) */
      { const V = this._opV || [1, 1], a = flA * V[0]; rv(N.lua, -0.2 * a, -0.5 * a * (V[1] > 0 ? 1 : 0.5), 0); rv(N.rua, -0.15 * a, 0.55 * a * (V[1] > 0 ? 0.5 : 1), 0); } /* (critic review 24: arms out and down, never level with the shoulders) */ /* (flung out to the sides and low, the weapon never above his head: critic review 12) */ rv(N.lfa, -0.35 * flA, 0, 0); rv(N.rfa, -0.4 * flA, 0, 0);
      if (kb > 0.002 && N.rh && N.rua && N.rfa && this.wpnAxis()) { chain(N.rua, N.rfa, N.rh); /* the knock itself: the weapon turned at the wrist about 30 degrees back, away from whoever parried it (the body faces its own +z) */
        const q = N.rh.getWorldQuaternion(_dq), d = _dsv[0].copy(this.wpnDir).applyQuaternion(q), e = this.root.matrixWorld.elements, bk = _dsv[1].set(-e[8], -e[9], -e[10]).normalize(), ax = _dsv[2].crossVectors(d, bk);
        if (ax.lengthSq() > 1e-6) { ax.normalize(); if ((this.opT || 0) < 0.02 || !this._kbAx) { (this._kbAx || (this._kbAx = new THREE.Vector3())).copy(ax).applyQuaternion(_dq2.copy(q).invert()); } else ax.copy(this._kbAx).applyQuaternion(q).normalize(); const an = PARRY_WRIST * kb; rotVec(N.rh, ax.x * an, ax.y * an, ax.z * an); chain(N.rh); } } /* (critic review 21: the knock turns the weapon about the same axis in the hand every frame; worked out afresh each frame it flipped as the arm swung) */
      if (!globalThis.__noPW && fl > 0.01 && N.rh && this.wpnAxis()) { chain(N.rua, N.rfa, N.rh); const q = N.rh.getWorldQuaternion(_dq), d = _dsv[0].copy(this.wpnDir).applyQuaternion(q).normalize(), tg = _dsv[1].set(0, -1, 0), ax = _dsv[2].crossVectors(d, tg); const an = Math.acos(Math.max(-1, Math.min(1, d.dot(tg)))) * (st.open || 0) * opS * Math.min(1, Math.max(0, ((this.opT || 0) - 0.03) / (this._opScr > 0 ? globalThis.__pwRR ?? 0.3 : 0.6))) /* (round 51: a reel to the right lets the weapon fall point down twice as fast, and turn up to 0.16 rad a frame, not 0.1, below) */ * 1.0; if (ax.lengthSq() > 1e-6 && an > 1e-3) { ax.normalize(); rotVec(N.rh, ax.x * an, ax.y * an, ax.z * an); chain(N.rh); } } /* (critic review 20: once flung open the weapon hangs point down, below his shoulder, eased in over 10 frames; it had stood up above his head and flipped) */ if (N.rh && (st.open || 0) > 0) { const q = N.rh.getWorldQuaternion(new THREE.Quaternion()); if (this._pwq && this._pwqT === (this.poseN | 0) - 1) { const an = this._pwq.angleTo(q); const PWL = globalThis.__pwl ?? (this._opScr > 0 ? globalThis.__pwlR ?? 0.16 : 0.1); if (an > PWL) { q.copy(this._pwq).slerp(N.rh.getWorldQuaternion(_dq), PWL / an); setWQ(N.rh, q); chain(N.rh); } } (this._pwq || (this._pwq = new THREE.Quaternion())).copy(q); this._pwqT = this.poseN | 0; } /* (and the weapon never turns more than 23 degrees in a frame while he reels) */
      const ph = (this.opT || 0) / 0.26; if (ph < 4 && this.lod < 2) { /* (critic review 21: four stumble steps, the last two after P+30, so he never stands frozen while open) */ const n = ph | 0, kk = Math.sin(Math.PI * (ph - n)) * opK * (n < 2 ? 1 : 0.7), ul = n % 2 ? N.lul : N.rul, ll = n % 2 ? N.lll : N.rll; rv(ul, 0.45 * kk, 0, 0); rv(ll, 0.75 * kk, 0, 0); } }
    { /* (critic review 47: 0.4 x height, was 0.15: his hips are 0.3 m or more back by P+15 whatever lunge the parry caught him in) */ const tz = !globalThis.__noReel && (st.open > 0 || (this.opT ?? 9) < (globalThis.__opHold ?? 0.9)) ? /* (__noReel, test only: the control parry, the whole reel off) */ (globalThis.__opTz ?? 0.46) /* (round 51: 0.46 x height, from 0.4, thrown back over 11 frames, not 13; held to P+54 whether or not he is still open, and no longer eased a second time with the lunge: his hips were 0.19-0.28 m back at P+12, and back under 0.3 m by P+45 to P+48 as he walked back in) */ * this.h * opS * (opFly ? 1.4 : 1) * ss(this.opT || 0, 0, globalThis.__opZR ?? 0.18) : 0 /* (critic review 19: about 2 m in 3 frames with the knock-back; now at most 1 m, spread over 13 frames) */ /* (critic review 17: thrown back about 0.55 m by P+8, was 0.1 m then; it walks back in as it recovers) */, oz = this.opZ || 0; /* (the stumble back; it walks back in to its place as it recovers) */
      this.opZ = oz + (tz - oz) * (1 - Math.exp(-dt * (tz > oz ? 30 : 3.5))); if (this.opZ < 1e-4 && !tz) this.opZ = 0; }
    // Weight thrown into a strike, recoil from a hit.
    /* A stride under the strike (Nutty 2026-11-24): the front foot goes out with the knee bent, the back leg trails, the hips sink. */
    let sink = 0;
    const planted = plantK >= 0 && !L.float && !L.fly && !this.hover && !frozen && this.lod < 2 && sp < 0.6 && !PLANT_OFF.v;
    if (stride && !planted && !L.float && !L.fly && !this.hover) { const k = Math.abs(stride), fu = stride > 0 ? N.lul : N.rul, fk = stride > 0 ? N.lll : N.rll, bu = stride > 0 ? N.rul : N.lul, bk = stride > 0 ? N.rll : N.lll;
      rv(fu, -0.55 * k, 0, 0); rv(fk, 0.6 * k, 0, 0); rv(bu, 0.32 * k, 0, 0); rv(bk, 0.16 * k, 0, 0); sink = 0.034 * this.h * k * k; } /* (pitch + tips the top forward, so a leg, hanging below its joint, swings BACK with +: the front thigh takes -, a knee flexes with +) */
    { const lz = lunge * (this.lgN > 0 ? 1 - Math.min(1, this.lgN / 12) : 1) /* (no lunge at the player for the 12 frames after a blow lands on it, easing back over the next 12) */ - flinch * 0.1 * this.h * fBack; this.lungeZ = this._lz0 == null ? lz : this.lungeZ + (lz - this.lungeZ) * Math.min(1, (dt || 0.016) * 14); this._lz0 = 1; } /* (eased: dropped at once on the frame of a blow, the body jumped 0.3 m back in one frame, critic review 13) */
    let sbx = 0, sbz = 0; if (this.sb > 0) { /* a blunt blow: half a step given the way it went, over 6 frames, held, then taken back (critic round 5) */ this.sb = Math.max(0, this.sb - dt * 2); const u = 1 - this.sb, a = ss(u, 0, 0.25) * (1 - ss(u, 0.6, 1)) * 0.34 * (this.sbA ?? 1) / (this.root.scale.x || 1); /* (0.14 m of it on the frame of the blow) */ sbx = this.sbX * a; sbz = this.sbZ * a; }
    let swx = 0, swz = 0; { const T = this.opT; if (T !== undefined && T > 0.2 && T < 1.0 && this.dieT < 0) { const k = ss(T, 0.2, 0.3) * (1 - ss(T, 0.85, 1.0)), ph = (T - 0.25) * 13 * ((this._opV && this._opV[1]) || 1); swx = Math.cos(ph) * 0.055 * k; swz = Math.sin(ph) * 0.04 * k; } if (globalThis.__noReel) swx = 0; if (T !== undefined && T < 1.4 && this.dieT < 0) { const sd = (this._opV && this._opV[1]) || 1; const SD = globalThis.__opSd ?? this._opSd ?? -1, scr = (this._opScr || 0) * SD * (this._opSd || -1), SS = globalThis.__opSS || (scr < 0 ? globalThis.__opSSL || [0.1, 0.26] /* (round 58: from 0.065-0.36: the step to the left starts 6 frames in and rises quicker, to the same width. Parry 3 parted the blades 5.8-5.9% of the view a frame at P+4 to P+6, partly with the step's first few centimetres; a check of parry 3, 4 and parry 2 forced to the left: pace 5.5 and forced −1 at P+8 −0.168 m (was 5.8-5.9 and −0.142). A later start alone (0.08-0.11 s) or a slower knock or back-throw did not hold both) */ /* (round 54: starts 4 frames in and is over sooner, from 0.02-0.44: on the left the blades parted 6.1-6.3% of the view in a frame at P+4 and P+5, while the step forced to the left was 0.11 m out at P+8) */ : globalThis.__opSSR || ((this._opN || 1) % OPV_W.length === 2 ? globalThis.__opSSR2 || [0.0, 0.26] : globalThis.__opSSRo || [0.06, 0.32]) /* (round 60: the second throw of the cycle (the lightest, 0.85) steps with your blade from the start, 0.0 s, and is out by 0.26 s; the others from 0.06 s again, out by 0.32 s. On check runs parry 2 parted the blades 5.4% of the view a frame at most and parry 7 was 6.2-6.6% apart at P+4; a later start for the others (0.07-0.08 s) took parry 4 to 5.7-5.8 a frame. One timing for all could not hold both: from 0.0 s parry 2 parted the blades 5.5% of the view a frame at most but parries 4 and 7 were under 6% apart at P+4; from 0.03 s parry 7 was 6.0-6.2% apart at P+4 and parry 2 still 5.7 a frame) */ /* (round 59: the step to the right starts 2 frames sooner, from 0.06 s: parry 2 parted the blades 5.8-5.9% of the view in one frame at P+3, his blade dropping as yours rose; stepping with yours sooner, 5.7. From 0.0 s it was 5.5, but parries 4 and 7 were then under 6% apart at P+4. The knock, the fling and the weapon falling point down did not change it) */); /* (round 51: the step away from your blade, to the left, is slower: there the blades parted 6.5-6.9% of the view in a frame. The step toward it, to the right, starts 4 frames later: his body carried his blade along with yours, and they were 4.8-5.9% of the view apart at P+4) */ /* (critic review 48: the step starts with the throw, so the hips are 0.12 m or more to the side by P+8; it was held back to P+24, where the side was looked for before) */ if (!globalThis.__noReel) swx += (globalThis.__opSd ?? this._opSd ?? -1) /* (always to the same side, away from your blade: stepping the other way brought his body across it in the P+16 to P+36 hold) */ * (scr < 0 ? globalThis.__opSideL ?? 1.85 /* (round 57: 1.85 from 1.73: forced to the left the step was −0.131 to −0.132 m at P+8, under the −0.14 asked; at 1.85 −0.142 to −0.143 on three loads, and parry 3 and 4 kept pace 5.6-5.9 as at 1.73. An earlier start (0.04 s) or a slower ramp (to 0.40-0.44 s) was tried: the first pushed parry 3 pace to 6.2-6.4, the second took the forced step back to −0.08 to −0.11) */ /* (round 56: 1.73 from 1.6: forced to the left the step was −0.116 to −0.12 m at P+8 on three loads, under the −0.12 floor; at 1.73 −0.131, pace ≤5.8 and gap at P+4 ≥6 on 12 of 12 in a check) */ : globalThis.__opSide ?? 1.0) * this.h /* (round 53: by the side it steps to on screen, also when the side is forced: forced to the left where its own side was the right, it stepped with the right's late start, 0.108 m at P+8) */ /* (round 52: a wider step, 1.0 x height, 1.35 to the left where it starts slower: his hips 0.8 m or more to the side by P+15 on every parry, from 0.54-0.87) */ * (SS[0] < 0 ? 1 - (1 - Math.min(1, T / SS[1])) ** 2 : ss(T, SS[0], SS[1])) * (1 - ss(T, 1.1, 1.5)); /* (critic review 39: the step itself falls between P+24 and P+48, where it is looked for) */ } /* (critic review 37: a stagger to one side, about a quarter of a metre, out and back over a second; he had only crept back and forward) */ } /* (critic review 34: while he gathers himself after a parry he keeps shifting his weight, hips moving all the time, instead of standing square) */
    if (!this.hover) this.pivot.position.set(swx + flinch * 0.14 * this.h * this.flX + sbx, -sink - Math.max(0, flinch) * 0.05 * this.h * fDown, this.lungeZ - (this.opZ || 0) + sbz + swz); /* (round 51: the parry's stumble back no longer goes through the lunge's own easing: eased twice, his hips were only 0.19-0.26 m back at P+12) */
    { const tg = st.shv > 0.12 && this.dieT < 0 && !this.hover && this.wT == null && !(st.open > 0) ? Math.min(1, (st.shv - 0.12) / 0.5) : 0; this._shs = (this._shs || 0) + (tg - (this._shs || 0)) * Math.min(1, (dt || 0.016) * (tg > (this._shs || 0) ? 14 : 4)); if (this.pivot && this.dieT < 0 && !this.hover) this.pivot.rotation.x = (globalThis.__shS ?? -0.16) * (this._shs || 0); /* (leans back, away from what drives it) */ if (this._shs > 0.01) { const sh = this._shs; this._shp = (this._shp || 0) + (dt || 0.016) * 9; if (N.sp1) rv(N.sp1, -0.3 * sh, 0, 0); if (N.sp2) rv(N.sp2, -0.12 * sh, 0, 0); const ph = Math.sin(this._shp), lu = ph > 0 ? N.lul : N.rul, ll = ph > 0 ? N.lll : N.rll; if (lu) rv(lu, 0.55 * sh * Math.abs(ph), 0, 0); if (ll) rv(ll, 0.9 * sh * Math.abs(ph), 0, 0); } } /* (critic review 23: a body shoved back by another leans back about 17 degrees and steps with it) */
    if (this.wT != null) { this.wT += dt || 0; const e = ss(this.wT, 0, this.wDn > 0.9 ? (globalThis.__ohIn ?? 0.085) : 0.1) /* (critic review 43: from above, over about 5 frames, so no frame turns the trunk more than about 12 degrees) */ * (1 - ss(this.wT, this.wHv && this.wDn > 0.9 ? 0.32 : 0.16, this.wHv && this.wDn > 0.9 ? 0.85 : 0.56)) * (this.wK || 0); /* (critic review 22: under an axe or club from above he stays down past +12, then rises) */ /* (critic review 19: under a blow from above it buckles at once, 3 frames, instead of standing still while the blade slides down) */ if (this.wT > (this.wHv ? 0.9 : 0.6)) this.wT = null; else if (e > 0.001 && !this.hover && this.dieT < 0) { /* (critic review 17: a blow that does not kill has weight: over 6 frames the knees give and the body drops, more under a heavy weapon and most under one from above (knees about 40 degrees, the head about a tenth of the view at 1.7 m), held, then back over half a second; a light blade's cut turns the trunk further) */
      if (!this.hover && this.pivot && !(this.wDn > 0.9)) { const eb = ss(this.wT, 0, 0.13) * (1 - ss(this.wT, 0.3, 0.6)) * (this.wK || 0.4) / Math.max(0.4, this.wK || 0.4); const bk = this.wCls === "blunt" ? 0.2 : 1; this.pivot.position.z -= SV_BACK[0] * this.h * eb * bk; if (N.sp) rv(N.sp, SV_BACK[1] * eb * bk, 0, 0); } /* (critic review 24: a body cut from the side is driven back and leans away from you; the twist had brought its head 25% nearer) */
      if (!this.hover && this.pivot) this.pivot.position.y -= (this.wDn > 0.9 ? OHS[2] * (this.wHv ? 1.5 : 1.25) : 0.012) * this.h * e; /* (critic review 21: a heavy head, axe or club, drives the hips lower than a sword) */ /* (critic review 20: the hips come down with the knees, about 10 cm under a blow from above) */
      const d = e * (this.wDn || 0.55); for (const [u, l] of [[N.lul, N.lll], [N.rul, N.rll]]) { if (u) rv(u, -0.25 * d, 0, 0); if (l) rv(l, 0.5 * d, 0, 0); }
      if (N.sp1) { const sg = Math.sign(this.flX || 1), c = this.wCls, k = e / Math.max(0.4, this.wK || 0.4); /* (critic review 18: each kind of weapon moves a body that lives its own way: a fine blade turns the trunk away along the cut, a cleaver or axe bends it over sideways, a club rocks it back with the head snapped down) */
        if (this.wDn > 0.9) { const fk = this.wHv ? 1.8 : 2.2, O2 = globalThis.__oh2 || [0.21, 0.15, 0.08, 0.03, 0.27], ek = e / Math.max(0.4, this.wK || 0.4), PF = (globalThis.__ohPF || OH_PF)[this.wId] || {}, R0 = this.root.scale, pk = (PF.pk ?? 1) * (R0.y > 0 && R0.x / R0.y > 1.01 ? 1 + (globalThis.__ohHv ?? PF.hv ?? 0) : 1) /* (round 56, hv: a thick-set body's fold from above, per weapon; it had been read through a turn that shifted with the way the body faced, wrot() above, and is set back to round 49's peaks) */, e2 = ss(this.wT, 0.04, 0.12) * (1 - (PF.back ?? globalThis.__ohBack ?? 0.75) * ss(this.wT, 0.13, 0.21)) * ek; /* (critic review 38: each weapon its own way from above, OH_PF) */ /* (critic review 37: a stagger, not a frozen bow: the second fold peaks about +7 and the trunk comes back up some by +12) */
        const DG = (globalThis.__ohDiag || { cut: [0.17, 0.3, 0], chop: [0.3, 0.32, 0], blunt: [0.2, 0.3, 0.1] })[this.wCls] || [0.2, 0.2, 0], sg = Math.sign(this.flX || 1), dg = ss(this.wT, 0.02, 0.12) * ek; /* (critic review 37: the bow follows the diagonal cut: the struck shoulder goes down and the trunk turns with the blade, a fine blade turning it most, a cleaver or axe dropping the shoulder most, a club adding a rock forward) */
        const twk = PF.tw ?? 1, rlk = PF.rl ?? 1, rk = (PF.rock || 0) * ss(this.wT, (PF.rkT || [0.09])[0], (PF.rkT || [0, 0.22])[1]) * ek; /* (rkT: when the rock back starts and ends; critic review 47: the bat threw him back up 10.8 degrees in one frame) */
        rv(N.sp1, pk * (OHS[0] * e * fk + O2[0] * e2) + DG[2] * dg - rk, DG[1] * 0.6 * sg * dg * twk, DG[0] * 0.6 * sg * dg * rlk); if (N.sp2) rv(N.sp2, pk * (OHS[1] * e * fk + O2[1] * e2) - rk * 0.6, DG[1] * 0.4 * sg * dg * twk, DG[0] * 0.4 * sg * dg * rlk);
        if (this.pivot && !this.hover) { if (PF.dn) this.pivot.position.y -= PF.dn * this.h * ek * ss(this.wT, 0.03, 0.14); if (PF.step) this.pivot.position.z -= PF.step * this.h * ss(this.wT, 0.08, 0.24) * ek; if (PF.bk) this.pivot.position.z -= PF.bk * this.h * ss(this.wT, 0.05, 0.2) * ek; } /* (bk: driven further back, so your returning axe or machete passes in front of his bowed head, critic review 38) */ /* (the axe drives him down toward a knee; the bat rocks him back a step) */
        if (PF.kn) { const kd = PF.kn * ek * ss(this.wT, 0.03, 0.14), lead = sg > 0; if (lead ? N.lul : N.rul) rv(lead ? N.lul : N.rul, -0.5 * kd, 0, 0); if (lead ? N.lll : N.rll) rv(lead ? N.lll : N.rll, 1.0 * kd, 0, 0); } if (PF.step) { const st2 = Math.sin(Math.PI * ss(this.wT, 0.1, 0.3)) * ek, bu = sg > 0 ? N.rul : N.lul, bl = sg > 0 ? N.rll : N.lll; if (bu) rv(bu, 0.45 * st2, 0, 0); if (bl) rv(bl, 0.8 * st2, 0, 0); } /* (a knee down under the axe; a foot lifted and set back under the bat) */
        { const AF = PF.af ?? globalThis.__ohArm ?? -0.8, af = ss(this.wT, 0.03, 0.12) * ek; if (N.lua) rv(N.lua, AF * af, 0, 0); if (N.rua) rv(N.rua, AF * af, 0, 0); } /* (critic review 37: the arms come forward of the hips as it folds, instead of trailing behind) */ if (this.pivot && !this.hover) { this.pivot.position.z -= (O2[2] * e2 + (O2[4] ?? 0.1) * e / Math.max(0.4, this.wK || 0.4)) * this.h; this.pivot.position.y -= O2[3] * this.h * e2; } /* (critic review 36: the fold goes on deepening from +4 to +12 instead of stopping at once, and the hips go back as the trunk pitches, so the head drops below the carry, away from you) */ if (N.neck) rv(N.neck, 0.04 * e, 0, 0); if (N.head) rv(N.head, 0.04 * e, 0, 0); } /* (critic review 19: from above, every weapon buckles it straight down, the head bowed; the twist, lean or rock of each weapon's side blow is not laid on it) */
        else if (c === 'cut') { const tw = 0.78 * k * sg * Math.min(1, this.wT / 0.13); /* (spread over 8 frames: at most about 15 degrees a frame, critic review 21) */ rv(N.sp1, 0, tw * 0.5, 0); if (N.sp2) rv(N.sp2, 0, tw * 0.5, 0); }
        else if (c === 'chop') { const rl = 0.45 * k * sg, rr = Math.min(1, this.wT / 0.13); rv(N.sp1, 0.05 * k, 1.0 * k * sg * rr, rl * 0.55); /* (critic review 20: the machete slashL turned it only 9 degrees; a cleaver turns the trunk too) */ if (N.sp2) rv(N.sp2, 0, 0, rl * 0.45); }
        else { const tb = 0.32 * k * sg * Math.min(1, this.wT / 0.13); rv(N.sp1, -0.1 * e, tb, 0); if (N.sp2) rv(N.sp2, -0.08 * e, tb, 0); /* (critic review 23: a club turns him away too) */ if (N.head) rv(N.head, (this.wDn > 0.9 ? -0.05 : 0.12) * e, 0, 0); } } } } /* (the feet give with the blow: a step to the side it was struck toward, a dip under a downward one) */
    if (planted) this.plantFeet(plantSide, plantK, plantL);
    this.fitShield(dt, st);
    this.parryLock(st, u);
    for (const o of this.orbs) {
      const hand = b.get(o.userData.hand);
      if (hand) { hand.getWorldPosition(o.position); this.root.worldToLocal(o.position); o.position.y += 0.08 * this.h; }
      o.scale.setScalar(1 + Math.sin(tt * 8 + ph) * 0.15 + atkE * 0.8);
    }
  }

  /* The shield on the arm (Nutty 2026-11-25). Carried: it hangs at his left side, face turned out, standing upright on the forearm.
     Blocking: the forearm comes across and the shield stands square to the front, covering chest and head. Same fit as the player's. */
  fitShield(dt, st) {
    const k = this.kite; if (!k) return;
    const want = st && st.block ? 1 : 0; this.bk += (want - this.bk) * Math.min(1, (dt || 0.016) * 9);
    const e = this.bk * this.bk * (3 - 2 * this.bk), b = this.b, fa = b.get('LeftForeArm'), lh = b.get('LeftHand');
    if (!fa || !lh) return;
    if (e > 0.01) { /* the arm comes up across the chest and the head drops behind the rim */
      rvw(fa, -0.95 * e, 0.5 * e, 0); const ua = b.get('LeftArm'); if (ua) rvw(ua, -0.6 * e, 0.5 * e, 0.3 * e);
      const hd = b.get('Head'); if (hd) rvw(hd, 0.18 * e, 0, 0);
    }
    this.root.updateMatrixWorld(true);
    const ep = fa.getWorldPosition(_kv[0]), hp = lh.getWorldPosition(_kv[1]);
    const ax = _kv[2].copy(hp).sub(ep); const al = ax.length() || 1; ax.divideScalar(al);
    const q = this.root.getWorldQuaternion(_kq);
    const n = _kv[3].set(0.95 * (1 - e), 0.05, 0.3 + 0.7 * e).normalize().applyQuaternion(q); /* out at his side when carried, to the front when blocking */
    const n0 = _kv[4].copy(n);
    n.addScaledVector(ax, -ax.dot(n) * (1 - e)).normalize();
    if (Math.abs(ax.y) < 0.85) { const nv = _kv[0].copy(ax).cross(UPV).normalize(); if (nv.dot(n0) < 0) nv.negate(); n.lerp(nv, 0.85 * (1 - e)).normalize(); } /* it stands upright, never flat like a tray */
    const yv = _kv[1].set(0, 1, 0).addScaledVector(n, -n.y).normalize(), zv = _kv[4].copy(n).cross(yv).normalize();
    _km.makeBasis(n, yv, zv);
    const wq = _kq.setFromRotationMatrix(_km);
    const H = this.h;
    const wp = lh.getWorldPosition(_kv[0]).addScaledVector(ax, 0.06 * H * (1 - e) + 0.02 * H).addScaledVector(n, 0.05 * H);
    k.position.copy(this.root.worldToLocal(wp));
    k.quaternion.copy(this.root.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(wq));
  }

  // Killed. HOW it goes down follows how it was killed (Nutty 2026-11-29: "die depending on how they were killed ... match the weapon used, how
  // it was swung, where it hit, and with a gun the same rules apply"). this.kill = { gun, w (weight of the blow: 0.7 light .. 2 a blast), zone },
  // set by the view from the last blow, and flX/flY/flZ = the way that blow travelled in the body's own frame (x to its side, y up, z < 0 from the front):
  //   launch  a blast, a shotgun up close, a great weapon swung level: thrown off its feet the way the blow went, turning in the air, landing and sliding
  //   crush   a blow from above: the knees give and it is driven straight down, folding forward onto its face
  //   head    a bullet in the head: the head snaps away, everything goes slack at once and it drops where it stood
  //   leg     a leg taken out: that leg is kicked from under it and it pitches over it onto its side
  //   spin    a cut or shot across the body, or in the arm: turned right round by it, corkscrewing down the way the blow went
  //   fold    a thrust: doubles over the point, hangs a moment, slides off backward
  //   (else)  hit from the front falls back, from behind falls forward: a recorded fall where there is one, turned toward the blow
  // Flyers fold their wings and tumble out of the sky. The body lies where it fell for a few seconds before it sinks. Returns true while still playing.
  /* A melee blow has just landed on this body (game.js damage, on the frame of the hit; critic round 5: the body stood unmoved for 8 frames
     after a bat hit it, because the flinch waited for the health drop to come back from the sim). The flinch spring is set straight to a
     rocked pose, at least 10 degrees of trunk for a blade and 15 for a blunt weapon, and a blunt blow also takes half a step out of it.
     hx, hy, hz = the way the blow travels in the body's own frame. */
  /* The fall was started early on a blow that should have killed (views.js preDie) and the death never came: back on its feet. */
  /* The weapon leaves the dead hand (critic review 7: it stood rigid and upright out of the corpse): its pieces are taken off the hand into one
     group under the root, which drops under gravity from where the hand let go, turns over as it falls until its length lies flat on the ground
     beside the body, and later sinks with the body and goes with it. */
  dropArm() {
    const A = this.armObjs, H = this.bn && this.bn.rh; if (!A || !A.length || !H || this._drop) return;
    const R = this.root, F = new THREE.Group(); H.updateWorldMatrix(true, false);
    F.scale.set(1 / (R.scale.x || 1), 1 / (R.scale.y || 1), 1 / (R.scale.z || 1)); R.add(F); F.updateMatrixWorld(true); /* (a frame under the root with its girth taken out, in metres: a weapon turned over inside a squashed frame would be stretched) */
    const g = new THREE.Group(); g.applyMatrix4(H.matrixWorld); F.attach(g);
    const keep = []; for (const m of A) { if (!m.parent) continue; keep.push([m, m.parent, m.position.clone(), m.quaternion.clone(), m.scale.clone()]); g.attach(m); }
    const pv = new THREE.Vector3(), g0 = A[0] && A[0].geometry, ck = g0 && g0.userData, dk = A.length + ':' + g.scale.x.toFixed(3) + ',' + g.scale.y.toFixed(3) + ',' + g.scale.z.toFixed(3), pts = ck && ck._dropK === dk ? ck._dropPts : []; if (!pts.length) { for (const m of g.children) { const pa = m.geometry && m.geometry.attributes.position; if (!pa) continue; m.updateMatrix(); const st = Math.max(1, (pa.count / 16) | 0); for (let i = 0; i < pa.count; i += st) pts.push(pv.fromBufferAttribute(pa, i).applyMatrix4(m.matrix).multiply(g.scale).clone()); } if (ck) { ck._dropPts = pts; ck._dropK = dk; } } /* (a sample of the weapon's own points, in metres about the grip; kept on its geometry, which every mob carrying that weapon shares, for the same body scale) */
    let far = null, fd = 0; for (const q of pts) { const d = q.lengthSq(); if (d > fd) { fd = d; far = q; } } /* (its length: grip to its furthest point) */
    const q0 = g.quaternion.clone(), p0 = g.position.clone(), a = (far ? far.clone() : new THREE.Vector3(0, 1, 0)).applyQuaternion(q0).normalize(), f = new THREE.Vector3(a.x, 0, a.z);
    if (f.lengthSq() < 1e-4) f.set(-(this.dZ || 0), 0, this.dX || 1); f.normalize();
    const qF = new THREE.Quaternion().setFromUnitVectors(a, f).multiply(q0), qT = new THREE.Quaternion(), qr = new THREE.Quaternion();
    const sd = new THREE.Vector3(-f.z, 0, f.x), qt = new THREE.Quaternion(); let best = 1e9, low = 0;
    for (let j = -2; j <= 2; j++) for (let i = 0; i < 12; i++) { /* tipped and rolled about its length until it lies on its flat, the least height off the ground */
      qt.setFromAxisAngle(sd, j * 0.13).multiply(qr.setFromAxisAngle(f, i * Math.PI / 6)).multiply(qF); let lo = 1e9, hi = -1e9;
      for (const q of pts) { const y = pv.copy(q).applyQuaternion(qt).y; if (y < lo) lo = y; if (y > hi) hi = y; }
      const hgt = hi - lo + 0.004 * (Math.abs(j) + Math.min(i, 12 - i)); if (hgt < best) { best = hgt; qT.copy(qt); low = lo; } }
    const dx = this.dX || 0, dz = this.dZ || 0, wy = Math.max(0.05, p0.y - low);
    const hb = this.b.get('Hips'), hq = hb ? F.worldToLocal(hb.getWorldPosition(new THREE.Vector3())) : p0.clone(), sx = p0.x - hq.x, sz = p0.z - hq.z, sl = Math.hypot(sx, sz) || 1;
    this._drop = { F, g, keep, p0, q0, qT, hb, side: [sx / sl * 0.32, sz / sl * 0.32], end: null, yR: 0.012 - low, fT: Math.sqrt(2 * wy / 9.8), sy: R.scale.y || 1 }; /* (side: it comes down a hand's length off the body's side it was held on) */
  }
  dropStep(t, sinkT) {
    const D = this._drop; if (!D) return; const g = D.g, ft = Math.min(t, D.fT), u = ft / D.fT;
    const y = D.p0.y + (D.yR - D.p0.y) * u * u /* (falls from the hand to lying on the ground, accelerating) */ + 0.035 * Math.sin(Math.min(1, Math.max(0, t - D.fT) / 0.14) * Math.PI) /* (one small bounce) */ - Math.max(0, t - sinkT) * (this._sv || SINK_V) / (this.root.scale.x || 1) * D.sy /* (sinks with the body) */ - Math.max(0, t - (globalThis.__dropGo ?? 1.5)) * 0.9 / (this.root.scale.x || 1) * D.sy; /* (critic review 39: a dropped tool lies flat and is gone into the ground by 2 s, whatever the body does) */
    if (!D.end) { const e = D.hb ? D.F.worldToLocal(D.hb.getWorldPosition(_dsv[4])) : D.p0, ex = e.x + D.side[0], ez = e.z + D.side[1], w = u * u * (3 - 2 * u); /* (carried along with the body as it is thrown, so it lands beside it) */
      g.position.set(D.p0.x + (ex - D.p0.x) * w, y, D.p0.z + (ez - D.p0.z) * w); if (u >= 1 && t > 0.5) D.end = true; } else g.position.y = y;
    const k = Math.min(1, t / (D.fT * 0.95)); g.quaternion.slerpQuaternions(D.q0, D.qT, k * k * (3 - 2 * k));
  }
  undie() {
    if (this._drop) { for (const [m, par, p, q, sc] of this._drop.keep) { par.add(m); m.position.copy(p); m.quaternion.copy(q); m.scale.copy(sc); } this.root.remove(this._drop.F); this._drop = null; } /* (the weapon back in the hand) */
    if (this.dieT < 0) return; this.dieT = -1; this.dmc = null; this.dk = ''; this._legK = null; this._sinkT = null; this._sv = null; this._sD = null; this._svK = undefined;
    if (this._gs0) { const [a, b, k] = this._gs0; this.root.scale.set(a, b, a); this.pivot.scale.set(1, 1, 1); if (this.pos0) { this.pos0.x /= k; this.pos0.z /= k; } this._gs0 = null; this.gS = 1; } /* (its girth back on the root) */
    if (this._dieQ) { for (const [bn, q] of this._dieQ) bn.quaternion.copy(q); this._dieQ = null; }
    this.pivot.rotation.order = 'XYZ'; this.pivot.rotation.set(this.rot0 || 0, this.rotY0 || 0, this.rotZ0 || 0); if (this.pos0) this.pivot.position.copy(this.pos0); this.fl = this.flv = 0;
  }
  strike(hx, hy, hz, zone, blunt, lethal, heavy, wid) {
    if (this.dieT >= 0) return;
    if (heavy && hy < -0.75 && !this.look.slam && !this.hover) { this.ohT = 0; this.sb = 1; this.sbX = 0; this.sbZ = hz > 0.3 ? 1 : -1; } /* (a heavy weapon brought down on it, critic review 8: the trunk folds forward under it and it is driven a short step back; the fold is in update, by ohT) */
    const big = (this.look.slam ? 0.4 : 1) * (wid === 'bare' && heavy ? (globalThis.__hayK ?? 2.8) /* (round 50: 2.8 from 1.9: through the eyes the trunk turned 13.5-15.7 degrees by hit+6, 18 asked; now about 21) */ : 1), want = (lethal ? (blunt ? 1.3 : 1.1) : blunt ? 0.55 : 0.4) * big; /* (critic review 17: a body that lives folds less, 0.55 and 0.4 (0.82 and 0.5): with the knees giving as well its head went down 13-17% of the view) */ /* (lethal: it is already going over before the fall proper starts) */
    this.flX = hx; this.flY = hy; this.flZ = hz; this.flHead = zone === 'head' ? 1.7 : zone === 'leg' ? 0.5 : 1;
    this.flv = Math.max(this.flv, (want - this.fl) * 4.5 + (blunt ? 2.4 : 1.4) * big); /* (critic review 21: a little softer at first, so the body is still on the blade on the next frame and turns at most about 15 degrees a frame) */ /* (critic review 15: no snap after the hold: the flinch is driven by the spring from where the body was, reaching its peak over about 4 frames, instead of being set at full on the first) */ this.flImp = 0; this.strikeN = 14; this.lgN = 24;
    if (!lethal && !this.look.slam && !this.hover) { this.wT = 0; this.wK = blunt || heavy || hy < -0.6 ? 1 : 0.4; this.wDn = hy < -0.78 ? 1 : 0.55; /* (critic review 23: only a blow from straight above (an overhead lands at -0.8 or lower); a diagonal slash at -0.6 had been buckled straight down and never turned) */ this.wLt = !(blunt || heavy); this.wId = (wid || '').replace(/_.*/, ''); this.wHv = /axe|hammer|sledge|lucille|maul|club/.test(wid || '') ? 1 : 0; this.wCls = blunt ? 'blunt' : /katana|sword|fencing|knife/.test(wid || '') ? 'cut' : 'chop'; } /* (critic review 17: a blow that does not kill has weight, below in update) */
    if (!this.look.slam && !this.hover) { const n = Math.hypot(hx, hz); this.sbA = wid === "bare" && heavy ? (globalThis.__haySb ?? 1.9) : blunt || heavy ? 0.9 : 0.7; /* (critic review 39: the haymaker knocks him back a full step) */ /* (critic review 10: a blade's blow also takes it a short step away, 0.25 m, as a blunt one takes 0.34; a body that lived through a side cut stood its ground and its own next lunge brought its head to twice the size) */ if (n > 0.2) { this.sb = 1; this.sbX = hx / n; this.sbZ = hz / n; } }
  }
  dieKind(dk) { /* sets up a death kind (gore.js deathKind); 'drop' is the leg fall, faster and over the side the leg went from */
    let T = dk === 'launch' ? 0.72 : dk === 'head' ? 0.42 : dk === 'crush' ? 0.5 : dk === 'spin' ? 0.68 : dk === 'leg' ? 0.6 : dk === 'fold' ? 0.62 : dk === 'slump' ? 0.78 : dk === 'knock' ? 0.62 : this.look.slam ? 0.85 : 0.55; T *= 0.86 + Math.random() * 0.28; this._dVar = Math.random(); /* (critic review 23: and the knees go a little sooner or later, so the hip curves differ) */ /* (critic review 21: the falls of one kind were identical for every weapon; each now runs a little faster or slower) */
    if (dk === 'drop') { dk = 'leg'; T = 0.4; this.kside = this.gore === 5 ? 1 : -1; } /* (kside > 0: the left leg is the one gone) */
    if (this.dQuick) T = dk === 'launch' ? 0.38 : dk === 'knock' ? DIE_TUNE.knockT : DIE_TUNE.quickT; if (this.dQuick && dk === 'slump' && this.gore === 1) T = globalThis.__dcT ?? 0.95; /* (round 53: 0.95 s, from 0.75: a plain slump with its head off reached 0.8 m in a median 10 frames, the kneeling ones 15) */ /* (round 52: a body with its head off goes down over about 15 frames to below 0.8 m, from 6: the critic could not see it fall) */ /* (critic review 9: standing to flat in 18-24 frames; at 0.22 s and 0.12 s it was down in about 6) */ /* (man-sized bodies are down within 20 frames whatever the kind, critic round 5: they slid upright for two metres before folding) */
    this.dk = dk; this.fallT = T;
  }
  /* The parry's contact frame (critic review 8: on the frame of a perfect parry the attacker snapped to standing with its weapon at its side, and the
     arms only flew up 7 frames later, so the two blades never met). While a body swings, the pose of its chest and both arms is kept from frame to
     frame. Parried in the player's own first-person view (game.js parryOpen leaves lockRay: the eye and the line of sight through the point on the
     guard, 55% across and 45% down the view), that last swing pose is put back with the upper arms turned so the middle of its blade lies on that
     line, and held for 2 frames: the blade is seen on the guard where the sparks are. Over the next 6 frames the weapon arm is thrown 30 degrees
     back, up and away from the player, and from there it eases into the open pose over 10 more. */
  /* Turn the weapon arm (and the other upper arm with it) so the middle of the blade lies on a line of sight (ray.o, ray.d), by the fraction k of the way; then
     turn the arm about the line from shoulder to blade-middle so the tip points as far from the eye as it can (critic review 10: aimed at the guard the
     weapon came point-first at the lens, a wedge over 10-30% of the screen). Works on the pose as it stands; world matrices of the arm must be current. */
  aimArm(ray, k) {
    const N = this.bn; if (!(k > 0) || !this.wpnAxis() || !this.wpnTip) return;
    const Sv = _dsv[0], M = _dsv[1], TG = _dsv[2], AX = _dsv[3], hp = _dsv[4];
    const o = ray.o, d = ray.d, ps = this._aimPush || (this._aimPush = new THREE.Vector3()), dl = Math.hypot(d.x, d.z) || 1, hx = d.x / dl, hz = d.z / dl, rsc = this.root.scale.x || 1, yw = this.root.rotation.y; ps.set(0, 0, 0);
    const back = (m) => { const sh = m / rsc, wx = hx * sh, wz = hz * sh, lx = wx * Math.cos(yw) - wz * Math.sin(yw), lz = wx * Math.sin(yw) + wz * Math.cos(yw); ps.x += lx; ps.z += lz; this.pivot.position.x += lx; this.pivot.position.z += lz; this.pivot.updateMatrixWorld(true); }; /* (the whole body set m metres back along the ground, away from the eye) */
    let Lm = 0, t0 = 0, h2 = 0;
    const geo = () => { Sv.setFromMatrixPosition(N.rua.matrixWorld); hp.setFromMatrixPosition(N.rh.matrixWorld); M.copy(this.wpnTip).applyMatrix4(N.rh.matrixWorld).sub(hp).multiplyScalar(0.55).add(hp); Lm = M.distanceTo(Sv); t0 = (Sv.x - o.x) * d.x + (Sv.y - o.y) * d.y + (Sv.z - o.z) * d.z; TG.copy(o).addScaledVector(d, t0); h2 = Lm * Lm - TG.distanceToSquared(Sv); };
    geo();
    if (Lm * Lm - h2 >= (Lm + 0.5) * (Lm + 0.5)) return; /* (an attacker whose blade would fall more than half a metre short of that line keeps the pose it struck in) */
    if (h2 > 0 && t0 - Math.sqrt(h2) < 0.8) { back((0.8 - (t0 - Math.sqrt(h2))) * k); geo(); } /* (a body so close that its blade would meet that line nearer than 0.8 m from the eye steps back first: aimed from where it stood, the weapon ran on past the guard and lay across the lower view as a slab) */
    TG.copy(o).addScaledVector(d, h2 > 0 ? t0 - Math.sqrt(h2) : t0); /* (where the blade's middle can reach that line, on the player's side of the shoulder) */
    M.sub(Sv).normalize(); TG.sub(Sv).normalize(); AX.crossVectors(M, TG); const sn = AX.length(), an = Math.atan2(sn, M.dot(TG));
    if (sn > 1e-5 && an > 1e-3) { AX.multiplyScalar(an * k / sn); rotVec(N.rua, AX.x, AX.y, AX.z); chain(N.rfa, N.rh); if (N.lua) { rotVec(N.lua, AX.x, AX.y, AX.z); chain(N.lfa); } }
    /* the twist: about the shoulder-to-middle line, the tip is carried round to where it is furthest along the line of sight */
    Sv.setFromMatrixPosition(N.rua.matrixWorld); hp.setFromMatrixPosition(N.rh.matrixWorld); const tip = TG.copy(this.wpnTip).applyMatrix4(N.rh.matrixWorld); M.copy(tip).sub(hp).multiplyScalar(0.55).add(hp);
    const ax = AX.copy(M).sub(Sv).normalize(), v = tip.sub(M), vp = hp.copy(v).addScaledVector(ax, -v.dot(ax)), dp = M.set(d.x, d.y, d.z).addScaledVector(ax, -(d.x * ax.x + d.y * ax.y + d.z * ax.z));
    if (vp.lengthSq() > 1e-5 && dp.lengthSq() > 1e-5) { const th = Math.atan2(_dsv[0].crossVectors(vp, dp).dot(ax), vp.dot(dp)) * k; if (Math.abs(th) > 1e-3) { rotVec(N.rua, ax.x * th, ax.y * th, ax.z * th); chain(N.rfa, N.rh); } }
    /* and no part of the weapon within 0.6 m of the eye: the whole body is set back along the line of sight by what is missing (the lunge itself brought the weapon to 0.2-0.4 m) */
    { hp.setFromMatrixPosition(N.rh.matrixWorld); const tp = TG.copy(this.wpnTip).applyMatrix4(N.rh.matrixWorld); let need = 0; for (let i = 0; i <= 6; i++) { const q = _dsv[0].copy(hp).lerp(tp, i / 6).sub(o), al = q.x * hx + q.z * hz, pr = q.lengthSq() - al * al; if (pr < 0.36) need = Math.max(need, Math.sqrt(0.36 - pr) - al); } /* (how far along the ground, away from the eye, each point must go to stand 0.6 m off) */
      if (need > 1e-3) back(need * k); }
  }
  parryLock(st, u) {
    const N = this.bn; if (!N.rua || !N.rh) return;
    if (!this._akA) { const seen = new Set(); this._akA = []; this.b.forEach((bn) => { if (bn && bn.isBone && !seen.has(bn)) { seen.add(bn); this._akA.push(bn); } }); this._akArm = new Set([N.lsh, N.lua, N.lfa, N.rsh, N.rua, N.rfa, N.rh]); this._akHip = this.b.get('Hips') || null; }
    const A = this._akA, n = A.length, piv = this.pivot, hip = this._akHip;
    if (u >= 0 && this.lod < 2) { /* the whole pose it swings in, kept from frame to frame: every bone, where the hips ride, and the lunge */
      const S = this._akS || (this._akS = { q: A.map(() => new THREE.Quaternion()), pp: new THREE.Vector3(), pq: new THREE.Quaternion(), hp: new THREE.Vector3() });
      for (let i = 0; i < n; i++) S.q[i].copy(A[i].quaternion); S.pp.copy(piv.position); S.pq.copy(piv.quaternion); if (hip) S.hp.copy(hip.position); this._akQ = S; this._akN = this.poseN | 0; }
    /* The last four frames of a swing at a player who is guarding in first person (views.js leaves guardRay): the weapon is steered toward the guard, a quarter more each frame, so that if the blow is parried the hand is already nearly there (critic review 10: it jumped 25-45% of the view between P-1 and P) */
    if (u >= 0 && this.lod < 2 && this.guardRay && !this.opLock) { const wd = this.mc ? this.mcWind : (st.wind || 0.5), k = clamp((this.atkT - (wd - 0.085)) / 0.07, 0, 1); if (k > 0) { this.pivot.updateMatrixWorld(true); this.aimArm(this.guardRay, k); } }
    const OL = this.opLock; if (!OL) return; const T = this.opT || 0, S = this._akS; if (this.mixer) rewritePose(this.mixer); /* (the next frame starts every bone from its clip again, not from what is laid over it here) */ if (T > ((globalThis.__opW || [0.22, 0.55])[1] + 0.01) || !(st.open > 0) || !S) { this.opLock = null; return; }
    const C = this._akC || (this._akC = { q: A.map(() => new THREE.Quaternion()), pp: new THREE.Vector3(), pq: new THREE.Quaternion(), hp: new THREE.Vector3() });
    for (let i = 0; i < n; i++) C.q[i].copy(A[i].quaternion); C.pp.copy(piv.position); C.pq.copy(piv.quaternion); if (hip) C.hp.copy(hip.position); /* (the open pose as built this frame) */
    /* the body: as it lunged for the parry frame and the next (critic review 9: it jumped a metre back and to half its size in one frame, the lunge
       gone with the swing), then eased into the stagger over the following six */
    const WB = globalThis.__wb || [0.02, 0.36] /* (critic review 47: eased out of the lunge over 20 frames, was 12; that easing was what flung his blade off yours fastest) */, wb = ss(T, WB[0], WB[1]), ARM = this._akArm, arm = [N.lsh, N.lua, N.lfa, N.rsh, N.rua, N.rfa, N.rh];
    for (let i = 0; i < n; i++) { const bn = A[i]; if (ARM.has(bn)) continue; bn.quaternion.copy(S.q[i]); if (wb > 0) bn.quaternion.slerp(C.q[i], wb); }
    piv.position.copy(S.pp).lerp(C.pp, wb); if (OL.push) piv.position.addScaledVector(OL.push, 1 - wb); piv.quaternion.copy(S.pq).slerp(C.pq, wb); if (hip) hip.position.copy(S.hp).lerp(C.hp, wb);
    const ix = (bn) => A.indexOf(bn), Sv = _dsv[0], M = _dsv[1], TG = _dsv[2], AX = _dsv[3];
    if (!OL.H || (T < 0.036 && OL.ray.live)) { if (OL.ray.live) OL.ray.live(); /* (both contact frames follow the guard as it is this frame: it may still be rising) */
      for (const bn of arm) if (bn) bn.quaternion.copy(S.q[ix(bn)]); piv.updateMatrixWorld(true);
      if (OL.push) piv.position.sub(OL.push); piv.updateMatrixWorld(true); this.aimArm(OL.ray, 1); OL.push = (OL.push || new THREE.Vector3()).copy(this._aimPush);
      OL.H = OL.H || arm.map(() => new THREE.Quaternion()); for (let i = 0; i < arm.length; i++) if (arm[i]) OL.H[i].copy(arm[i].quaternion);
      OL.M0 = (OL.M0 || new THREE.Vector3()).setFromMatrixPosition(N.rh.matrixWorld).sub(Sv.setFromMatrixPosition(N.rua.matrixWorld)).normalize(); } /* (M0: the way the weapon arm points in the world on the contact frame) */
    for (let i = 0; i < arm.length; i++) if (arm[i]) arm[i].quaternion.copy(OL.H[i]); piv.updateMatrixWorld(true);
    const THR = globalThis.__thR || [0.4, 0.6], th = THR ? 0.8 * (THR[1] * Math.min(1, Math.max(0, (T - 0.017) / 0.28)) + (1 - THR[1]) * ss(T, 0.017, THR[0])) : 0.8 * Math.min(1, Math.max(0, (T - 0.017) / 0.28)); /* (critic review 30: the arm leaves your blade over about 12 frames, not 4) (critic review 47: 60% at an even pace and 40% eased over 23 frames) */ /* (critic review 12, a clash: the arm is thrown back from the parry frame, about 10 degrees by P+2 and 35 by P+5; it had been held on the guard for 2 frames and was still at 0 on P+4) */
    { /* the arm is set in the world, not on the trunk: the trunk moves under it, and the blade would leave the guard with it */
      const d = OL.ray.d, want = _dsv[4].copy(OL.M0); TG.set(d.x * 0.35, -1, d.z * 0.35).normalize(); /* (down and a little away: thrown up over his head it read as a fresh wind-up, critic review 12) */ AX.crossVectors(want, TG); if (th > 1e-3 && AX.lengthSq() > 1e-6) want.applyAxisAngle(AX.normalize(), th);
      Sv.setFromMatrixPosition(N.rua.matrixWorld); M.setFromMatrixPosition(N.rh.matrixWorld).sub(Sv).normalize(); AX.crossVectors(M, want); const sn = AX.length(), an = Math.atan2(sn, M.dot(want));
      if (sn > 1e-5 && an > 1e-3) { AX.multiplyScalar(an / sn); rotVec(N.rua, AX.x, AX.y, AX.z); chain(N.rfa, N.rh); } }
    const OW = globalThis.__opW || [0.22, 0.55], w = ss(T, OW[0], OW[1]); /* (critic review 39: the weapon arm stays thrown out longer before it settles into the open pose; settling by P+18 swung the blade back across yours at P+11-13) */ if (w > 0) { for (const bn of arm) if (bn) bn.quaternion.slerp(C.q[ix(bn)], w); piv.updateMatrixWorld(true); }
  }
  /* The fall's own shape for its kind at a moment of it: the pivot's tip (rx, rz), turn (ry) and move (mx, my, mz), before aimFall's turn toward the blow. */
  fallPose(tf, t, p, e, f) {
    const dk = this.dk, hold = this.dQuick ? DIE_TUNE.buckle : dk === 'fold' ? 0.3 : 0, T = this.fallT, kind = this.fallKind, d = this.fallDir, X = this.kx, Z = this.kz, back = Z <= 0.3, dmc = this.dmc;
    let rx = dmc ? 0 : kind === 0 ? -1.45 : kind === 1 ? 1.45 : (back ? -0.35 : 0.35), rz = dmc ? 0 : kind === 2 ? -1.45 * d : 0.12 * d * (kind === 0 ? 1 : -1), ry = 0, mx = 0, mz = 0, my = 0, limp = 1;
    if (dk === 'launch') { const far = Math.min((1.6 + this.kw * 0.9) * this.h * 1.8, 1.0 / Math.max(0.2, this.root.scale.x || 1)), q = 1 - Math.exp(-tf * 3.2); /* (no more than about 0.55 m of throw on top of the carry, critic round 4) */ /* thrown: up and away, turning over, then sliding to a stop */
      rx = back ? -1.5 : 1.5; rz = 0.25 * d; ry = X * 1.6 * e; mx = X * far * q * 0.55; mz = Z * far * q * 0.55; my = Math.min(Math.sin(Math.PI * p) * 0.42 * this.h * 1.8, 0.3 / Math.max(0.2, this.root.scale.x || 1)) * (p < 1 ? 1 : 0); }
    else if (dk === 'crush') { rx = back ? -1.42 : 1.42; rz = 0.1 * d; my = -0.34 * this.look.h * Math.sin(Math.PI * Math.min(1, p * 1.0)) * (1 - p); mz = (back ? -0.12 : 0.12) * this.look.h * e; limp = 0.5; } /* driven down: sinks at the knees before the body tips over them */
    else if (dk === 'head') { rx = back ? -1.47 : 1.47; rz = 0.2 * d * (back ? 1 : -1); mz = (back ? -1 : 1) * 0.16 * this.look.h * e; limp = 0.25; }
    else if (dk === 'leg') { rx = back ? -1.45 : 1.45; rz = -0.16 * this.kside; ry = 0.55 * this.kside * e; my = -0.2 * this.look.h * Math.sin(Math.PI * p) * (1 - p); mz = (back ? -0.2 : 0.2) * this.look.h * e; limp = 0.6; }
    else if (dk === 'spin') { const sg = Math.abs(X) > 0.1 ? Math.sign(X) : d; ry = -sg * Math.PI * (this.dQuick ? 0.42 : 0.5) * (1 - Math.pow(1 - Math.min(1, tf / (T * 1.15)), 1.8)); /* (critic review 20: turned about 100 degrees, at most about 15 a frame; it was a half turn and more at 24-31 degrees a frame) */ /* (quick: half a turn about its own length, see ord below) */ rx = (back ? -1.45 : 1.45); rz = 0.14 * d; mx = X * 0.4 * this.look.h * e; mz = Z * 0.25 * this.look.h * e; }
    else if (dk === 'fold') { rx = -1.45; rz = 0.1 * d; mz = -0.3 * this.look.h * e - 0.06 * this.look.h * ss(t, 0, hold); }
    else if (dk === 'slump') { /* no head: the knees go and it drops straight down onto them, then tips over, slack */
      const sink = this.kneel ? ss(t, 0.05, this.gore === 1 ? (globalThis.__knT ?? 0.42) : 0.185) /* (onto its knees over 8 frames from the blow) */ : ss(tf, 0, T * 0.45), tip = this.kneel ? ss(tf, T * 0.5, T) : this.dQuick ? 1 - Math.pow(1 - Math.min(1, tf / T), 2.2) : ss(tf, T * 0.3, T * 1.05); /* (quick: it tips as the knees go, not after) */
      rx = (Z < -0.3 ? -1.45 : 1.45) * (f > 1e-3 ? tip / f : 0); rz = 0.12 * d * (f > 1e-3 ? tip / f : 0); my = -(this.kneel ? KN_SINK : 0.3) * this.look.h * sink * (1 - tip); /* (critic review 11, kneeling: the folded legs already bring it down onto its knees; the extra 0.3 of its height dropped the head to 0.4 m, out of the bottom of the view) */ mz = (Z < -0.3 ? -0.1 : 0.12) * this.look.h * tip; limp = 0.3; }
    else if (dk === 'knock') { /* a heavy melee blow from the side: lifted a little and knocked over sideways the way it went, sliding to a stop */
      const sg = Math.abs(X) > 0.1 ? Math.sign(X) : d, far = Math.min((0.9 + 0.5 * this.kw) * this.h, 0.7 / Math.max(0.2, this.root.scale.x || 1)), q = 1 - Math.exp(-tf * 4);
      rx = back ? -0.3 : 0.3; rz = -1.45 * sg; mx = sg * far * q * 0.7; mz = Z * far * q * 0.25; my = Math.sin(Math.PI * p) * 0.16 * this.h * (p < 1 ? 1 : 0); limp = 1.2; }
    const o = this._fp || (this._fp = {}); o.rx = rx; o.ry = ry; o.rz = rz; o.mx = mx; o.my = my; o.mz = mz; o.limp = limp; o.ord = dk === 'leg' || (dk === 'spin' && !this.dQuick) || dk === 'launch' ? 'YXZ' : 'XYZ'; /* (a quick spin turns the body about its own length as it tips one way (XYZ); turned about the upright after tipping (YXZ) the laid-out body swept round like a clock hand through 200 degrees, its hips 1.5 m out and back in 15 frames, across the camera: critic review 8) */ return o;
  }
  /* Turn the whole fall round the upright so the head comes down along the way the body is sent (this.dA), whatever the kind or the recorded
     clip lays it, and work out how far the body is carried that way: at least 0.55 m (so it leaves at 2.5 m/s, 1.8 m/s over its first 0.15 s) and far enough that it
     comes to rest at least 1.35 m from whoever killed it (this.kd, the distance at the blow). */
  aimFall() {
    const rs = this.root.scale.x || 1; let nA, ex = 0, ez = 0;
    if (this.dmc) nA = DIE_YAW[this.dmc.id] ?? (/^dieF/.test(this.dmc.id || '') ? 0 : Math.PI);
    else { const P = this.fallPose(9, 9, 1, 1, 1); _deu.set(P.rx, P.ry, P.rz, P.ord); const v = _dsv[0].set(0, this.look.h * 0.9, 0).applyEuler(_deu); nA = Math.atan2(v.x + P.mx, v.z + P.mz); ex = P.mx; ez = P.mz; }
    let dy = this.dA - nA; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); this.dYaw = dy;
    const c = Math.cos(dy), s = Math.sin(dy), Ex = (ex * c + ez * s) * rs, Ez = (-ex * s + ez * c) * rs, sl = this.slide * 0.25 * rs;
    const aX = this.awX ?? 0, aZ = this.awZ ?? -1, dist = this.kd > 0 ? this.kd : 0, px = aX * dist + Ex + this.dX * sl, pz = aZ * dist + Ez + this.dZ * sl, pd = px * this.dX + pz * this.dZ, R = TAKE.R; /* (critic review 12: 1.6, was 1.95; critic review 9: 0.6 m further out than 1.35, the pile filled the bottom 35-40% of the view) */
    const q = pd * pd - (px * px + pz * pz) + R * R, need = dist > 0 && q > 0 ? -pd + Math.sqrt(q) : 0;
    this.trv = Math.min(TAKE.trvMax, Math.max(TAKE.trvMin, need)) / rs; /* (critic review 12: 0.3 to 1.0 m, was 0.55 to 1.7) */ /* (at most 1.1 m, about 1.5 m with a knock or throw on top: it leaves the blow at about 2.5 m/s and stops; critic round 4) */
    if (this.dQuick) { /* the pose's own turn off the line of the fall, kept within 50 degrees of straight away from the killer (critic review 8: at least 60% of where the body goes is away from the player) */
      let off = this.dA + DIE_POSE[this.dPose][9] - Math.atan2(aX, aZ); off = Math.atan2(Math.sin(off), Math.cos(off)); off = clamp(off, -0.87, 0.87); const dy = this.dYaw + Math.atan2(aX, aZ) + off - this.dA; this.dYaw = Math.atan2(Math.sin(dy), Math.cos(dy)); this.dAf = Math.atan2(aX, aZ) + off; } else this.dAf = null;
  }
  die(dt) {
    const first = this.dieT < 0, L = this.look;
    if (first) {
      this.dieT = 0; this._sv = null; this._sD = null; this._sDur = 0; this._svK = undefined; for (let _i1 = 0, _a1 = this.orbs; _i1 < _a1.length; _i1++) { const o = _a1[_i1]; o.visible = false; } if (this.handOrb) this.handOrb.visible = false;
      { /* a thick-set body's girth is moved off the root onto the pivot for the fall (critic review 8: a corpse stretched as it went down): on the root it widens whatever lies along the world's x and z, so a body laid flat grew 20-32% longer; on the pivot it stays the body's own width */
        const R = this.root.scale, a = R.x, b = R.y; if (!this._gs0 && b > 0 && Math.abs(a / b - 1) > 0.01 && Math.abs(R.z - a) < 1e-4) { const k = a / b; this._gs0 = [a, b, k]; R.set(b, b, b); this.pivot.scale.set(k, 1, k); this.pivot.position.x *= k; this.pivot.position.z *= k; this.gS = k; } }
      this.rot0 = this.pivot.rotation.x; this.rotZ0 = this.pivot.rotation.z; this.rotY0 = this.pivot.rotation.y; this.pos0 = this.pivot.position.clone();
      const fast = this.spf / (this.root.scale.x || 1) > this.stride.vr * 0.9 && !L.fly;
      const K = this.kill || {}, X = this.flX || 0, Y = this.flY || 0, Z = this.flZ ?? -1, wt = K.w || 1, air = !!(L.fly || L.float || this.hover || this.wings);
      /* the way the body is sent (critic 2026-11-30: bodies fell back toward the camera and filled the screen): the blow's own way along the ground,
         any part of it that points back at the killer taken out, leaning a little away from the killer; awX/awZ = away from the killer in this frame (views.js) */
      const aX = this.awX ?? 0, aZ = this.awZ ?? -1; let bx = X, bz = Z, bn = Math.hypot(bx, bz);
      if (bn < 0.2) { bx = aX; bz = aZ; bn = 1; } bx /= bn; bz /= bn;
      const bk0 = bx * aX + bz * aZ; if (bk0 < 0) { bx -= bk0 * aX; bz -= bk0 * aZ; }
      bn = Math.hypot(bx, bz); if (bn < 0.25) { bx = aX; bz = aZ; } else { bx /= bn; bz /= bn; }
      { /* at least 60% of the push is away from the killer (critic review 8), the rest along the blade's way across them */
        const c = bx * aX + bz * aZ; if (c < 0.6) { let px = bx - c * aX, pz = bz - c * aZ; const pl = Math.hypot(px, pz); if (pl > 1e-3) { px /= pl; pz /= pl; bx = 0.6 * aX + 0.8 * px; bz = 0.6 * aZ + 0.8 * pz; } else { bx = aX; bz = aZ; } } }
      this.dX = bx; this.dZ = bz; this.dA = Math.atan2(bx, bz); this.rX = X; this.rZ = Z;
      this.fallDir = Math.abs(bx) > 0.2 ? Math.sign(bx) : Math.random() < 0.5 ? 1 : -1;
      const big = !!L.slam || this.look.h >= 3.4; /* (a giant is not thrown about like a man) */
      /* which death (gore.js deathKind, Left 4 Dead 2-style on top of the recorded falls): a leg gone drops it at once, a head gone or burst
         collapses it where it stands, a heavy blunt blow launches it, a heavy melee blow from the side knocks it sideways off its feet */
      const dk = air ? '' : deathKind(K, X, Y, Z, this.gore | 0, big);
      this.gk = this.gore | 0; this.dAir = air; this.dBig = big;
      const r = Math.random();
      this.fallKind = L.fly ? 2 : dk ? 0 : fast ? (bz > 0.3 ? (r < 0.8 ? 1 : 2) : 0) : bz > 0.3 ? 1 : 0; /* (0 onto its back, 1 onto its face, 2 onto its side) */
      this.slide = fast ? Math.min(2.2, this.spf * 0.25) * this.h * 0.5 : 0;
      this.impact = false;
      this.kx = bx; this.kz = bz; this.kw = wt; this.kside = Math.random() < 0.5 ? 1 : -1;
      this.dQuick = !air && !big; this.dPose = (Math.random() * 3) | 0; /* (dQuick: the fast, short fall of critic round 5, for anything man-sized on its feet; dPose: which of DIE_POSE it ends in) */
      this.dieKind(dk);
      const ovh = !air && !big && Y < -0.75 && (this.gore | 0) !== 4 && (this.gore | 0) !== 5; /* an overhead: the knees go and it drops where it stood within 0.4 s, nothing thrown sideways (critic round 4) */
      this.kneel = ovh && !!K.melee; /* (every melee weapon, critic review 9: the katana and machete overheads slid the body back upright) */ /* (killed by a heavy weapon from above, critic review 8: it drops to its knees, is seen on them, and only then goes over) */
      if (ovh) { this.dieKind('slump'); if (!this.dQuick) this.fallT = 0.4; else if (this.kneel) this.fallT = 0.5; }
      /* a recorded death (knees give, the body folds and drops the way the blow sent it) instead of the stiff topple: for anything on its feet that is not at a run, when the kill does not call for a fall of its own */
      this.dmc = null; this.mc = null; this.rc = null;
      if (!this.dk && !this.dQuick && this.mo && mocapReady.v && !NO_MOCAP.v && !fast && !air && this.lod < 2 && !(bz > 0.3 && !L.slam)) { /* (not for man-sized bodies any more: the recorded falls take over a second to fold, and the critic wants the trunk past 45 degrees in 6 frames) */ /* (not the forward recorded falls: one ended frozen on hands and knees, critic round 4; forward deaths take the drawn fall, which ends flat and slack) */ const set = MV_DIE[L.slam ? 'h' : 'b']; this.dmc = MOCAP[set[(Math.random() * set.length) | 0]] || null; if (this.dmc) this.mo.cut(0.18); }
      this.aimFall(); if (ovh) this.trv = Math.min(this.trv, 0.12 / (this.root.scale.x || 1));
      if (!air) this.dropArm();
    }
    else if (this.gore && this.gk !== this.gore && this.dieT < 0.25 && !this.dAir) { /* the cut came over the network a moment after the fall began: it takes over */
      this.gk = this.gore | 0; const dk2 = deathKind(this.kill, this.rX, this.flY || 0, this.rZ, this.gk, this.dBig); if (dk2) { this.dmc = null; this.dieKind(dk2); if (this.kneel && this.dk === 'slump' && this.dQuick) this.fallT = 0.5; else this.kneel = false; this.aimFall(); } }
    this.dieT += dt;
    const dk = this.dk, hold = this.dQuick ? (dk === 'knock' ? KNOCK_HOLD : DIE_TUNE.buckle) : dk === 'fold' ? 0.3 : 0; /* (critic review 11: a body knocked over by a heavy blow (Lucille) slid away upright through the 5-frame buckle; it goes over from the 2nd frame: the trunk is past 20 degrees by hit+4 and 45 by hit+8) */ /* (quick falls, critic review 6: the knees buckle for 5 frames, the body carried along the blow, before it goes over: hit to flat in 18-24 frames, it read as under 10) */ /* (a thrust: held on the point first) */
    const t = this.dieT, tf = Math.max(0, t - hold), T = this.fallT, p = Math.min(1, tf / T);
    // gravity-like topple: eases in, then a damped rebound after the impact
    const e = this.dQuick ? 1 - Math.pow(1 - p, 2.2) : p * p * (1.5 - 0.5 * p); /* (quick: thrown over by the blow, fastest at the start; the trunk is past 45 degrees in 6 frames) */
    const after = Math.max(0, tf - T), reb = 1 - 0.07 * Math.sin(Math.min(1, after * 2.2) * Math.PI) * Math.exp(-after * 1.5);
    const f = e * (after > 0 ? reb : 1);
    const piv = this.pivot, kind = this.fallKind, d = this.fallDir, X = this.kx, Z = this.kz, back = Z <= 0.3;
    const dmc = this.dmc, P = this.fallPose(tf, t, p, e, f), rx = P.rx, rz = P.rz, ry = P.ry, mx = P.mx, mz = P.mz, my = P.my, limp = P.limp;
    piv.rotation.order = P.ord; /* (turned first, then tipped over: the body always ends flat on the ground whichever way the blow span it) */
    const blendIn = ss(t, 0, 0.12); // continue smoothly from the pose the mob died in (critic review 13: over 7 frames for a quick fall too, was 3)
    piv.rotation.x = (this.rot0 * (1 - blendIn) + rx * f * blendIn);
    piv.rotation.z = (this.rotZ0 * (1 - blendIn) + rz * f * blendIn);
    piv.rotation.y = this.rotY0 * (1 - blendIn) + ry * blendIn;
    if (this.wings) this.animWings(dt, { vy: 0 });
    const LIE = 0.6; /* (critic review 18: gone by 2.2 s after landing: it lies 0.6 s and takes 0.9 s to sink) */ /* (Nutty 2026-11-30: two seconds on the floor, then gone. Critic review 13: gone within 2.3 s of settling and sinking no faster than 0.3 m/s; so it lies 1 s and takes 1.2 s to go under: about 2 s on the floor in all) */ /* seconds the body lies where it fell before the ground takes it */
    const lift = dmc ? 0 : 0.1 * this.h * Math.min(1, Math.abs(piv.rotation.x) / 1.2 + Math.abs(piv.rotation.z) / 1.2), sinkT = Math.max(globalThis.__sinkMin ?? 1.0, this._sinkT ?? ((dmc ? Math.min(1.3, (dmc.dur / dmc.sp) + 0.25) : 1.1) + LIE)); this._sinkAt = sinkT; /* (round 53: no body starts into the ground before 1 s after its death, whatever sends it: 40 of 787 were gone in under 1.5 s, 9 under 1 s) */
    if (t >= sinkT && (this._sv == null || this._svK !== this._sinkK)) { const _t0 = globalThis.__svLog ? performance.now() : 0; /* (critic review 48: a body sank 0.25 m and was taken away with up to 1.3 m of it still showing. It now goes down by its own height above the ground, measured once as it starts to sink, over the same 0.9 s, so nothing of it is left when it goes) */
      this.root.updateMatrixWorld(true); const gy = this.root.getWorldPosition(_skV).y; let top = gy; this.root.traverse((o) => { if (!o.isSkinnedMesh || !o.visible || !o.geometry.attributes.position) return; o.skeleton.update(); const n = o.geometry.attributes.position.count; for (let i = 0; i < n; i += 10) { o.getVertexPosition(i, _skV); o.applyBoneTransform(i, _skV); _skV.applyMatrix4(o.matrixWorld); if (_skV.y > top) top = _skV.y; } }); /* (from the mesh, every tenth vertex: the weapon in a dead hand is part of the body mesh and can stand 0.9 m above every bone) */
      const k = this._sinkK || 1, base = this._sinkK ? 0.7 : 0.25, D = Math.max(base, top - gy + 0.08); this._svK = this._sinkK; this._sD = D; this._sv = Math.min(D / (base / (SINK_V * k)), 1.15); this._sDur = D / this._sv; /* (round 50: never faster than 1.15 m/s, under 0.02 m a frame: a body with a weapon standing up from the dead hand went down at 1.57 m/s; it takes a little longer instead) */ if (globalThis.__svLog) globalThis.__svLog.push([+(top - gy).toFixed(2), +D.toFixed(2), +(performance.now() - _t0).toFixed(2)]); } /* (read by the side-view test: when this body starts to go under) */ /* (_sinkT: views.js sends a body lying at the player's feet down sooner) */
    /* the whole fall turned round the upright toward the way the body is sent (aimFall), and the body carried that way: it leaves with the blow
       (0.55 m or more, eased out at 4.5/s: 2.5 m/s at first) and never back toward the killer; a body killed at a run keeps sliding the same way */
    const yw = (this.dYaw || 0) * ss(t, 0, this.dQuick ? 0.16 : 0.3), cy = Math.cos(yw), sy = Math.sin(yw);
    if (yw) piv.quaternion.premultiply(_dq.setFromAxisAngle(_dUP, yw));
    { const tk = TAKE.tilt * ss(t, 0, 0.06) /* (critic review 20: over 4 frames, at most about 15 degrees a frame; it was all on the first) */ * (1 - ss(t, 0.12, 0.3)), dl = Math.hypot(this.dX || 0, this.dZ || 0); if (tk > 1e-4 && dl > 1e-3) { piv.quaternion.premultiply(_dq.setFromAxisAngle(_takeAx.set(this.dZ / dl, 0, -this.dX / dl), tk)); this._tkB = 0.55 * this.look.h * Math.sin(tk) / dl; } else this._tkB = 0; } /* (about the hips, not the feet: the hips are held where they were, _tkB below, so the head is not thrown back and does not shrink in the view) */ /* (critic review 12: the body takes the blow: on the frame after it the whole body is rocked about 12 degrees along the blow, about its feet, before it drops) */
    const go = (this.trv || 0) * (1 - Math.exp(-t * (this.dQuick ? 10 : 4.5))) + this.slide * (1 - Math.exp(-t * 4)) / 4 * (kind === 1 ? 1 : kind === 0 ? 0.2 : 0.4);
    const bkl = this.dQuick ? ss(t, 0, dk === 'slump' ? Math.max(hold, globalThis.__bklS ?? 0.5) : hold) * (1 - ss(tf, 0, T)) : 0; /* (round 51: a body with its head off sank 0.2 m in the first frame after the cut; its buckle is spread over 12 frames, about 0.06 m a frame at first) */ /* (the buckle: it sinks a hand's breadth at the knees before it tips) */
    let ox = mx * cy + mz * sy + this.dX * go, oz = -mx * sy + mz * cy + this.dZ * go;
    if (this.dQuick && this.kill && this.kill.melee) { /* a melee kill carries the feet no more than this (critic round 5: about 1.2 m of travel for a blade and 2 m for a blunt weapon, measured at the hips once it lies; lying down is itself about 0.9 m of that) */
      const rsq = this.root.scale.x || 1, cap = (this.kill.bl ? DIE_TUNE.capBl : DIE_TUNE.cap) / rsq, ol = Math.hypot(ox, oz); if (ol > cap) { ox *= cap / ol; oz *= cap / ol; }
      /* and the feet go out from under it, back along the fall, so the body folds down near where it stood instead of laying its whole length out beyond that spot */
      const pull = (this.kill.bl ? DIE_TUNE.pullBl : DIE_TUNE.pull) * (dk === 'slump' ? DIE_TUNE.slumpK : 1) * e / rsq, la = this.dAf ?? (this.dA || 0), lx = Math.sin(la), lz = Math.cos(la); ox -= lx * pull; oz -= lz * pull; } /* (dAf: the way it actually lies, with its pose's turn) */
    if (this.dQuick) { const pk = DIE_TUNE.push * ss(t, 0.004, 0.08) / (this.root.scale.x || 1); ox += this.dX * pk; oz += this.dZ * pk; } /* (critic review 7: the trunk is driven 5-8 cm back along the blow over the first two frames, not held as it stood) */
    if (this.kneel) { const sl = TAKE.knSl * ss(t, 0.1, 0.4) / (this.root.scale.x || 1); /* (critic review 12: the 0.9 m slide from the blow read as skating upright; 0.5 m once the knees have gone) */ /* (critic review 11: from the frame of the blow, mostly within 6 frames) */ /* (0.9 m from the 2nd frame, was 0.4 m) */ ox += this.dX * sl; oz += this.dZ * sl; } /* (from the 3rd frame after the blow it slides back, away from the player, critic review 9) */
    { const gt = TAKE.g0 + (1 - TAKE.g0) * ss(t, TAKE.a, TAKE.b); ox *= gt; oz *= gt; } /* (critic review 12: it took the blow and slid 0.8-1.7 m in 6 frames, upright. Now the feet stay put while the knees go: about 0.3 m at most in the first 6 frames, the rest of the way as it falls) */
    if (this._drop) this.dropStep(t, sinkT);
    piv.position.set(this.pos0.x * (1 - blendIn) + ox, this.pos0.y * (1 - blendIn) + lift + my - KILL_SINK * (0.6 + 0.8 * (this._dVar ?? 0.5)) * this.look.h * bkl * (this.kneel && dk === 'slump' ? (globalThis.__bklK ?? 0.35) : 1) /* (round 51: on its knees the folded legs already take it down; the full buckle on top put the hips 7 cm under the ground for a few frames) */ - Math.max(0, t - sinkT) * (this._sv || SINK_V * (this._sinkK || 1)) / (this.root.scale.x || 1), this.pos0.z * (1 - blendIn) + oz);
    if (this.mixer && t < (this.dQuick && !dmc ? Math.min(sinkT - LIE + 1.4, hold + T + 0.85) : sinkT - LIE + 1.4)) { /* (once it lies still nothing is animated any more) */ /* (fps, round 11: a quick fall has settled 0.75 s after it lands (the settle ends at 0.45 s, the leg turns are kept from 0.7 s, the head roll and chest bounce end by 0.5 s), but every bone was still re-posed until 2.5 s after the blow. With nine bodies down at once in a Lucille fight that was 1.2 ms a frame) */
      { /* every frame starts from the same pose before the fall's bends are laid on (they used to pile up frame after frame on bones the clip does not drive: heads turned round and bodies sat back up; critic rule 18) */
        if (!this._dieQ) { this._dieQ = []; this.b.forEach((bn) => { if (bn && bn.quaternion) this._dieQ.push([bn, bn.quaternion.clone()]); }); }
        for (let _i2 = 0, _a2 = this._dieQ; _i2 < _a2.length; _i2++) { const bn = _a2[_i2][0], q = _a2[_i2][1]; bn.quaternion.copy(q); } }
      { const mdt = dt * Math.max(0, 1 - t * 2); if (mdt > 0 || this._mz0 !== this._dieQ || globalThis.__mzAll) this.mixer.update(mdt); this._mz0 = mdt > 0 ? null : this._dieQ; } /* (fps, round 56: once the clip has stopped, from 0.5 s, a second update at the same time writes no bone (the mixer only writes a value that changed), so it is not run: it was 8.8 MB of garbage in 5 s of fight, one of the largest) */
      for (let _i3 = 0, _a3 = this.keepScale; _i3 < _a3.length; _i3++) { const b = _a3[_i3][0], sc = _a3[_i3][1]; b.scale.copy(sc); }
      this.headSize();
      if (dmc) this.mo.apply(dmc, Math.min(dmc.dur, t * dmc.sp), ss(t, 0, 0.16), dt, null, 1, null);
      this.root.updateMatrixWorld(true);
      // limbs go slack: arms fling out and trail, head lags the fall
      const b = this.b, w = dmc ? 0 : ss(t, 0, 0.45) * (1 - ss(t, 0.6, 1.3) * 0.35) * limp; /* (flung out as it goes, then settling, never swinging back: critic rule 18, no arm pops once it is down) */
      const E = piv.matrixWorld.elements, rs = this.root.scale.x || 1, rg = rs * (this.gS || 1); /* (rg: the pivot's side and front axes carry the girth while it falls) */
      const Sx = E[0] / rg, Sy = E[1] / rg, Sz = E[2] / rg, Fx = E[8] / rg, Fy = E[9] / rg, Fz = E[10] / rg;
      const pitch = (bone, a) => rotVec(bone, Sx * a, Sy * a, Sz * a), sp = b.get('Spine'), sp1 = b.get('Spine1'), sp2 = b.get('Spine2'), neck = b.get('Neck'), head = b.get('Head');
      if (!dmc && dk) { /* what the blow does to the body itself, before and as it falls */
        const hit = ss(t, 0, 0.09), ease = 1 - ss(tf, T * 0.8, T * 1.6) * 0.15; /* (once down the body stays as it landed: the head no longer lifts back up, critic rule 18) */
        if (dk === 'head') { pitch(neck, (back ? 0.5 : -0.4) * hit); chain(neck, head); pitch(head, (back ? 0.75 : -0.6) * hit); pitch(sp2, (back ? 0.2 : -0.2) * hit); } /* (+ = thrown back) */
        else if (dk === 'slump') { const kn = (this.kneel ? ss(t, 0.02, 0.12) : ss(tf, 0, T * 0.35)) * (1 - ss(tf, T * 0.9, T * 1.8) * 0.55), k = hit * ease; if (this.kneel) { const kf = -0.75 * ss(t, 0.03, 0.12) * (1 - ss(tf, T * 0.5, T) * 0.6), hd = -0.6 * ss(t, 0, 0.04) * (1 - ss(tf, T * 0.5, T) * 0.5); /* (critic review 10: the torso tips about 20 degrees AWAY from the player as it kneels, the head still driven down; folded toward the player it went under the camera and the view was an empty field) */ /* (1.25: folded no more than 25 degrees toward the player, critic review 9: at 1.7 it bowed 27-36 degrees into the camera; hd: the head is driven down over the first 2 frames) */ /* (1.7: the blow's own snap rocks the chest some 15 degrees the other way first) */ const fs = Z <= 0.3 ? 1 : -1; /* (toward the blow: the pivot's own front is the way the body is sent) */ pitch(sp, fs * OH_FOLD[0] * kf); chain(sp, sp1); pitch(sp1, fs * OH_FOLD[1] * kf); chain(sp1, sp2); pitch(sp2, fs * OH_FOLD[2] * kf); chain(sp2, neck); pitch(neck, fs * 0.3 * hd); chain(neck, head); pitch(head, fs * 0.3 * hd); } /* (on its knees it is folded forward under the blow, the same 25-35 degrees over 4 frames as a body that lives through it) */ else { pitch(sp1, (Z < -0.3 ? 0.15 : -0.3) * k); chain(sp1, sp2); pitch(sp2, (Z < -0.3 ? 0.1 : -0.25) * k); }
          for (let _i4 = 0, _a4 = _SD1; _i4 < _a4.length; _i4++) { const sd = _a4[_i4]; const ul = b.get(sd + 'UpLeg'), ll = b.get(sd + 'Leg'); pitch(ul, -0.85 * kn); chain(ul, ll); pitch(ll, 1.6 * kn); } } /* (the knees buckle under it) */
        else if (dk === 'knock') { const sg = Math.abs(X) > 0.1 ? Math.sign(X) : d, k = hit * ease; rotVec(sp1, Fx * 0.35 * sg * k, Fy * 0.35 * sg * k, Fz * 0.35 * sg * k); chain(sp1, sp2); rotVec(sp2, Fx * 0.25 * sg * k, Fy * 0.25 * sg * k, Fz * 0.25 * sg * k); } /* (bent round the blow) */
        else if (dk === 'crush') { const k = hit * ease; pitch(sp, -0.3 * k); chain(sp, sp1, sp2); pitch(sp1, -0.35 * k); chain(sp1, sp2); pitch(sp2, -0.3 * k); chain(sp2, neck, head); pitch(head, -0.5 * k);
          const kn = Math.sin(Math.PI * Math.min(1, p)) * 1.0; for (let _i5 = 0, _a5 = _SD1; _i5 < _a5.length; _i5++) { const sd = _a5[_i5]; const ul = b.get(sd + 'UpLeg'), ll = b.get(sd + 'Leg'); pitch(ul, -0.9 * kn); chain(ul, ll); pitch(ll, 1.7 * kn); } }
        else if (dk === 'fold') { const k = ss(t, 0, 0.12) * (1 - ss(tf, 0.05, T * 0.9) * 0.75); pitch(sp, -0.35 * k); chain(sp, sp1, sp2); pitch(sp1, -0.4 * k); chain(sp1, sp2); pitch(sp2, -0.3 * k); chain(sp2, neck, head, b.get('LeftShoulder'), b.get('RightShoulder')); pitch(head, -0.4 * k);
          for (let _i6 = 0, _a6 = _SD1; _i6 < _a6.length; _i6++) { const sd = _a6[_i6]; const ua = b.get(sd + 'Arm'); chain(ua); pitch(ua, (this.dQuick ? -0.3 : -0.7) * k); } } /* (hands come to the wound) */
        else if (dk === 'leg') { const sd = this.kside > 0 ? 'Left' : 'Right', ul = b.get(sd + 'UpLeg'), ll = b.get(sd + 'Leg'), k = hit * (1 - ss(tf, T * 0.8, T * 1.7) * 0.55); /* (the taken-out leg folds as it goes, then settles toward the ground instead of sticking up once face down) */ pitch(ul, 0.8 * k); chain(ul, ll); pitch(ll, 1.3 * k); pitch(sp1, -0.3 * k); }
        else if (dk === 'spin') { const sg = Math.abs(X) > 0.1 ? Math.sign(X) : d, k = hit * ease; rotVec(sp1, 0, -sg * 0.22 * k, 0); chain(sp1, sp2); rotVec(sp2, 0, -sg * 0.18 * k, 0); chain(sp2, neck, head); rotVec(head, 0, sg * 0.5 * k, 0); } /* (the shoulders are turned by it, the head left behind) */
        chain(sp, sp1, sp2, neck, head, b.get('LeftShoulder'), b.get('RightShoulder'));
      }
      if (!dmc && dk !== 'crush' && dk !== 'launch' && dk !== 'slump') { /* the knees give first, so no body goes over stiff as a plank: bent past 20 degrees before the trunk is half way down (critic rule 17), a little bend left as it lies */
        const kk = (this.dQuick ? ss(t, 0, hold + T * 0.2) : ss(tf, 0, T * 0.4)) * (1 - ss(tf, T, T * 1.8) * 0.45), lg = dk === 'leg' ? (this.kside > 0 ? 'Right' : 'Left') : null;
        for (let _i7 = 0, _a7 = _SD1; _i7 < _a7.length; _i7++) { const sd = _a7[_i7]; if (dk === 'leg' && sd !== lg) continue; const ul = b.get(sd + 'UpLeg'), ll = b.get(sd + 'Leg'); if (!ul || !ll) continue; const kq = this.dQuick ? kk * (0.45 + 1.1 * DIE_POSE[this.dPose][sd === 'Left' ? 7 : 8]) : kk; /* (each pose leaves the legs bent differently) */ pitch(ul, -0.42 * kq); chain(ul, ll); pitch(ll, 0.85 * kq); }
      }
      if (this.dQuick) { /* arms and head for the pose this death ends in (critic round 5): each arm goes its own way with the elbow bent, so no frame shows both arms straight out to the sides, and three bodies killed the same way lie three different ways */
        const V = DIE_POSE[this.dPose], wq = (dk === 'launch' ? ss(tf, T * 0.5, T * 1.2) : ss(t, 0, 0.18)) * Math.max(0.6, Math.min(1, limp)), fl = wq * (kind === 1 ? -1 : 1), Ux = E[4] / rs, Uy = E[5] / rs, Uz = E[6] / rs;
        if (wq > 0.01) {
          if (dk !== 'head' && dk !== 'crush') rotVec(head, Sx * -0.4 * fl + Ux * V[6] * wq, Sy * -0.4 * fl + Uy * V[6] * wq, Sz * -0.4 * fl + Uz * V[6] * wq);
          chain(neck, head, b.get('LeftShoulder'), b.get('RightShoulder'));
          for (let _i8 = 0, _a8 = _SD3; _i8 < _a8.length; _i8++) { const sdn = _a8[_i8][0], sg = _a8[_i8][1], o = _a8[_i8][2]; const ua = b.get(sdn + 'Arm'), fa = b.get(sdn + 'ForeArm'), a = V[o] * wq * sg, s2 = V[o + 1] * fl, el = -V[o + 2] * wq * sg;
            rotVec(ua, Sx * s2 + Fx * a, Sy * s2 + Fy * a, Sz * s2 + Fz * a); if (fa) rotVec(fa, Fx * el, Fy * el, Fz * el); }
        }
      } else if (w > 0.01) {
        const fl = w * (kind === 1 ? -1 : 1);
        if (dk !== 'head' && dk !== 'crush') rotVec(head, Sx * -0.5 * fl, Sy * -0.5 * fl, Sz * -0.5 * fl);
        chain(neck, head, b.get('LeftShoulder'), b.get('RightShoulder'));
        rotVec(b.get('LeftArm'), Sx * -0.7 * fl + Fx * 0.9 * w, Sy * -0.7 * fl + Fy * 0.9 * w, Sz * -0.7 * fl + Fz * 0.9 * w);
        rotVec(b.get('RightArm'), Sx * -0.7 * fl - Fx * 0.9 * w, Sy * -0.7 * fl - Fy * 0.9 * w, Sz * -0.7 * fl - Fz * 0.9 * w);
      }
      if (dk === 'launch' && !dmc) { /* thrown bodies go loose, not rigid (critic rule 17): the arms trail up and back behind the flight and flail, the knees fold, the head lags */
        const air = ss(tf, 0, 0.08) * (1 - ss(tf, T * 0.85, T * 1.5) * 0.7), fw = Math.sin(t * 13) * 0.45 * air, kb = back ? 1 : -1;
        for (let _i9 = 0, _a9 = _SD2; _i9 < _a9.length; _i9++) { const sd = _a9[_i9][0], sg = _a9[_i9][1]; const ua = b.get(sd + 'Arm'), fa = b.get(sd + 'ForeArm'), ul = b.get(sd + 'UpLeg'), ll = b.get(sd + 'Leg');
          const a1 = (1.1 * kb + sg * fw) * air; rotVec(ua, Sx * a1, Sy * a1, Sz * a1); chain(ua, fa); const a2 = (0.9 + 0.3 * sg * Math.sin(t * 11)) * air * kb; rotVec(fa, Sx * a2, Sy * a2, Sz * a2);
          const k1 = (-0.7 - 0.25 * sg * Math.sin(t * 9)) * air; pitch(ul, k1); chain(ul, ll); pitch(ll, 1.3 * air); }
        pitch(head, -0.45 * kb * air); chain(neck, head);
      }
      /* Gravity settle (critic rules 18-19): once down, every limb and the trunk sink until they rest on the ground. Each joint turns its bone toward
         straight down, only as far as the floor allows and never back up, from the trunk out to the hands and feet, so no leg is left in the air,
         no forearm stays raised and no torso is propped on nothing. Worked from the same start pose every frame, so it eases in and then holds. */
      const wS = (dmc ? 0.6 : 1) * ss(tf, T * (dk === 'launch' ? 0.95 : 0.6), T + 0.45);
      if (wS > 0.01) { this.root.updateMatrixWorld(true);
        const rsc = this.root.scale.x || 1, gy = this.root.getWorldPosition(_dsv[0]).y + 0.05 * this.look.h * rsc, DN = _dsv[1].set(0, -1, 0);
        for (let _i10 = 0, _a10 = DIE_SETTLE; _i10 < _a10.length; _i10++) { const pn = _a10[_i10][0], cn = _a10[_i10][1], mx = _a10[_i10][2]; const bn = b.get(pn), cb = b.get(cn); if (!bn || !cb) continue;
          const pB = bn.getWorldPosition(_dsv[2]), v = cb.getWorldPosition(_dsv[3]).sub(pB), L = v.length(); if (L < 1e-4) continue; v.divideScalar(L);
          const th = Math.acos(clamp(v.dot(DN), -1, 1)), tt = Math.acos(clamp((pB.y - gy) / L, -1, 1)); if (th <= tt + 0.02) continue;
          const ax = _dsv[4].crossVectors(v, DN); if (ax.lengthSq() < 1e-6) ax.set(Sx, Sy, Sz); ax.normalize();
          const ang = Math.min(mx, th - tt) * wS * (this.dQuick && (pn === 'LeftArm' || pn === 'RightArm') ? 0.45 : 1); /* (quick falls: the upper arms keep most of the pose they fell in; laid fully down, both arms ended straight out to the sides) */ rotVec(bn, ax.x * ang, ax.y * ang, ax.z * ang); bn.updateMatrixWorld(true); }
      }
      /* no body lands as a plank (critic review 7): as it comes to rest each leg bends at the hip and the knee, 25-40 degrees, turned about the
         upright so the bend lies along the ground (the settle above has laid it down; a bend lifting the knee would only be pressed flat again) */
      if (this.dQuick && !dmc) { const wb = ss(tf, T * 0.5, T + 0.35); if (wb > 0.01) { const V = DIE_POSE[this.dPose], hp = b.get('Hips'), s2 = b.get('Spine2'); this.root.updateMatrixWorld(true);
        const tr = s2 && hp ? s2.getWorldPosition(_dsv[0]).sub(hp.getWorldPosition(_dsv[1])).normalize() : null;
        /* the turn about the upright (within 70 degrees) that leaves the angle between a and b nearest want */
        const best = (a, bv, want) => { let bp = 0, be = 1e9; for (let i = 0; i < 57; i++) { const p = LEGT[i * 3], c = LEGT[i * 3 + 1], sn = LEGT[i * 3 + 2], x = bv.x * c + bv.z * sn, z = -bv.x * sn + bv.z * c, l = Math.sqrt(x * x + bv.y * bv.y + z * z) || 1, an = Math.acos(clamp((a.x * x + a.y * bv.y + a.z * z) / l, -1, 1)), e = Math.abs(an - want) + Math.abs(p) * 0.02; if (e < be) { be = e; bp = p; } } return bp; };
        for (let _i11 = 0, _a11 = _SD78; _i11 < _a11.length; _i11++) { const sd = _a11[_i11][0], vi = _a11[_i11][1]; const ul = b.get(sd + 'UpLeg'), ll = b.get(sd + 'Leg'), ft = b.get(sd + 'Foot'); if (!tr || !ul || !ll || !ft) continue;
          const lk = this._legK || (this._legK = {}), done = tf > T + 0.7 && lk[sd + 'h'] != null; /* (once it lies still the two turns are kept, not searched for again) */
          let ph = done ? lk[sd + 'h'] : best(tr, ll.getWorldPosition(_dsv[2]).sub(ul.getWorldPosition(_dsv[3])), Math.PI - (0.5 + 0.2 * V[vi])); lk[sd + 'h'] = ph; rotVec(ul, 0, ph * wb, 0); chain(ul, ll, ft); /* (trunk to thigh: 29-40 degrees short of straight) */
          if (!done) { const t2 = ll.getWorldPosition(_dsv[2]).sub(ul.getWorldPosition(_dsv[3])).normalize(); ph = best(t2, ft.getWorldPosition(_dsv[4]).sub(ll.getWorldPosition(_dsv[3])), 0.44 + 0.26 * V[vi]); lk[sd + 'k'] = ph; } else ph = lk[sd + 'k']; rotVec(ll, 0, ph * wb, 0); chain(ll, ft); } } } /* (thigh to shin: 25-40 degrees) */
      /* the settle (critic review 9: a body is never a statue in its first half second): as it lands the chest bounces twice and dies away over 12 frames, and the head rolls to one side over 12 */
      if (this.dQuick && !dmc && after > 0) { const bo = Math.sin(after * 24) * Math.exp(-after * 8) * (after < 0.5 ? 1 : 0), hr = 0.42 * ss(after, 0.03, 0.23) * (this.kside || 1); if (Math.abs(bo) > 0.005) { pitch(sp1, 0.11 * bo); chain(sp1, sp2); pitch(sp2, 0.08 * bo); chain(sp2, neck, head, b.get('LeftShoulder'), b.get('RightShoulder')); } rotVec(head, Fx * hr, Fy * hr, Fz * hr); }
      /* the first 7 frames ease out of the pose it was struck in (critic review 6: the body is held as it stood for the hold frames, then snapped upright before falling; the fall's own pose has no lean, lunge or flinch in it) */
      if (this.dQuick && t < 0.12 && this._dieQ) { const wl = ss(t, 0, 0.12); for (let _i12 = 0, _a12 = this._dieQ; _i12 < _a12.length; _i12++) { const bn = _a12[_i12][0], q = _a12[_i12][1]; _dq.copy(bn.quaternion); bn.quaternion.copy(q).slerp(_dq, wl); } this.root.updateMatrixWorld(true); }
      /* the blow lands on this very frame (critic review 7: the struck body stood still for 7-9 frames while the weapon rested on it): the chest and head are
         snapped 10-15 degrees the way the blow sends them on the hit frame itself, then handed over to the fall */
      if (this.dQuick && t < 0.4) { const sk = ss(t, 0, 0.06) * (1 - ss(t, 0.12, 0.4)); if (sk > 0.001) {
        const rw = this.root.matrixWorld.elements, rs = this.root.scale.x || 1, wx = (rw[0] * this.dX + rw[8] * this.dZ) / rs, wz = (rw[2] * this.dX + rw[10] * this.dZ) / rs, wn = Math.hypot(wx, wz) || 1, Ax = wz / wn, Az = -wx / wn, S = DIE_TUNE.snap;
        for (let i = 0; i < 4; i++) { const bn = [sp1, sp2, neck, head][i]; if (!bn) continue; const a = S[i] * sk; rotVec(bn, Ax * a, 0, Az * a); bn.updateMatrixWorld(true); } } }
    }
    return t < sinkT + Math.max((this._sinkK ? 0.7 : 0.25) / (SINK_V * (this._sinkK || 1)), this._sDur || 0); /* (the same time as before: _sv is set so the whole depth _sD is gone through in it) */ /* (critic review 41: a body sent down to make room goes a full 0.7 m under, over about 30 frames, before it is taken away: at 0.25 m it vanished in one frame with most of it still showing) */ /* (a lying body is under the ground by 0.25 m, 0.9 s after it starts to sink: critic review 17, gone within 2.2 s of landing) */
  }
}

// Thermes' giant Viking axe, seen nowhere else. Its origin is the grip (where his fist closes), +Y runs up the haft to the head, +Z is the blade edge.
export function makeVikingAxe() {
  const g = new THREE.Group(), GY = -0.1;
  const add = (geo, k) => { const m = new THREE.Mesh(geo.translate(0, GY, 0), GEAR_MATS[k]()); m.castShadow = true; g.add(m); };
  const cyl = (r0, r1, h, seg = 10) => new THREE.CylinderGeometry(r1, r0, h, seg), cone = (r, h, seg = 8) => new THREE.ConeGeometry(r, h, seg);
  add(cyl(0.03, 0.036, 1.75, 10).translate(0, 0.5, 0), 'axeHaft');
  const sh = new THREE.Shape(); sh.moveTo(0, -0.08); sh.lineTo(0.1, -0.1); sh.quadraticCurveTo(0.36, -0.2, 0.47, -0.46); sh.quadraticCurveTo(0.58, -0.06, 0.48, 0.32); sh.quadraticCurveTo(0.34, 0.17, 0.1, 0.09); sh.lineTo(0, 0.08); sh.closePath();
  const head = new THREE.ExtrudeGeometry(sh, { depth: 0.04, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 1 }).translate(0, 0, -0.02).rotateY(-Math.PI / 2);
  add(mergeGeometries([head.translate(0, 1.15, 0.02), cone(0.06, 0.34, 4).rotateX(-Math.PI / 2).translate(0, 1.15, -0.2), cone(0.045, 0.3, 4).translate(0, 1.52, 0), cone(0.04, 0.16, 4).rotateX(Math.PI).translate(0, -0.45, 0)].map((q) => (q.index ? q.toNonIndexed() : q))), 'axeSteel');
  add(mergeGeometries([cyl(0.05, 0.05, 0.07, 10).translate(0, 0.98, 0), cyl(0.05, 0.05, 0.07, 10).translate(0, 1.32, 0), cyl(0.045, 0.045, 0.05, 10).translate(0, -0.34, 0), cyl(0.042, 0.042, 0.04, 10).translate(0, 0.25, 0)]), 'gold');
  add(mergeGeometries([new THREE.BoxGeometry(0.07, 0.035, 0.2).translate(0, 1.15, 0.22), new THREE.BoxGeometry(0.07, 0.16, 0.03).translate(0, 1.1, 0.34), new THREE.BoxGeometry(0.07, 0.03, 0.1).rotateX(0.6).translate(0, 1.0, 0.3)]), 'glowB');
  return g;
}

export function makeMobRig(kind) {
  const r = new MobRig(kind);
  return r.ok ? r : null;
}

// Build every template up front so the first spawn of a type doesn't hitch.
export function warmMobs() { for (const k in MOB_LOOKS) mobTemplate(k); }
