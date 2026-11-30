// Melee attack motions. Every melee weapon has its own attacks that alternate (a pair; the chainsaw has three), and so must every melee weapon added later:
// list it in WEAPON_MOVES with two moves true to how that weapon is really swung (an unlisted one gets forehand, backhand).
// The first attack after a pause is always the first move of the pair.
// A move is a path for the weapon's tip around the shoulders, as keyframes [time 0..1, az, el, reach]:
//   az: sideways angle (negative = the right side, positive = across to the left), el: height angle (up = positive),
//   reach: how far out the hands go (1 = normal; a thrust drives past it).
// Every move has the same rhythm so the hit lands where the eye expects it: wind-up to 0.28, the strike to about 0.55,
// the follow-through to 0.75, and the recovery back to guard at 1. The blade's edge (weapon +x) always leads the strike.
// type: 'sweep' hits across the weapon's whole arc, 'thrust' is a narrow lunge that reaches farther and hits harder,
// 'chop' is a heavy downward blow on a narrower arc that hits harder.

// The new attack motions are switched on for review first (test link / melee viewer) and go live once Nutty approves.
export const MELEE_V2 = true;

const M = (type, k, extra = {}) => ({ type, k, ...extra });
/* Full-body attacks (Nutty 2026-11-24, after Chivalry 2 and Dying Light): every cut is a real swing, not an arm waving a blade.
   A V3 move adds:
   - a 5th key column, tilt: the wrist. Positive lays the blade back behind the hands (cocked over the shoulder in the wind-up),
     negative lets the tip whip out ahead of them as it cuts through.
   - b: body keys [t, yaw, lean, bend, step]: the torso coils away in the wind-up (yaw, + = turned to the left), leans back to load
     an overhead and crunches forward into the blow (lean, + = forward), bends sideways (bend), and a foot steps in under the strike
     (step: + = left foot forward, - = right foot forward). The hips lead the shoulders (characters.js samples them a little ahead),
     so the swing travels up the body like a real one: legs, hips, chest, arms, then the wrist.
   - sk: which two keys are the strike (the edge leads from the first to the second); hit: the phase the blow lands.
   Keys are joined with smooth (monotone cubic) curves so the weapon never stops dead between them. */
const V3 = (type, k, b, extra = {}) => ({ type, k, b, v3: 1, sk: [1, 3], hit: 0.4, ...extra });

// The reference moves (most weapons pick two of these).
export const MOVES = {
  // Forehand: from the right shoulder, across the body to the left, level.
  fore: M('sweep', [[0, 0, -0.1, 1], [0.28, -1.3, 0.08, 0.95], [0.55, 1.0, -0.06, 1.05], [0.75, 1.35, -0.12, 1], [1, 0.25, -0.15, 0.92]]),
  // Backhand: the return cut, from the left back across to the right.
  back: M('sweep', [[0, 0, -0.1, 1], [0.28, 1.25, 0.12, 0.92], [0.55, -0.95, -0.04, 1.05], [0.75, -1.3, -0.1, 1], [1, -0.25, -0.15, 0.92]]),
  // Diagonal: high over the right shoulder, cutting down and across to the left hip.
  diag: M('sweep', [[0, 0, 0, 1], [0.28, -0.95, 1.05, 0.92], [0.55, 0.75, -0.45, 1.05], [0.75, 1.05, -0.62, 1], [1, 0.25, -0.22, 0.92]]),
  // Rising diagonal backhand: from low on the left, up and across to high on the right.
  rise: M('sweep', [[0, 0, -0.1, 1], [0.28, 0.95, -0.6, 0.92], [0.55, -0.8, 0.72, 1.05], [0.75, -1.05, 0.88, 1], [1, -0.25, 0.1, 0.92]]),
  // Stab: draw the hand back to the hip, drive straight out ahead, pull back.
  stab: M('thrust', [[0, 0, -0.08, 1], [0.28, -0.18, -0.02, 0.55], [0.45, 0, 0.02, 1.45], [0.6, 0, 0, 1.4], [1, 0, -0.1, 0.92]]),
  // Fencing lunge: the guard hand draws back a little, then the arm snaps straight and the whole body drives in behind the point; a quick recovery to guard.
  /* Shield thrust (Nutty 2026-11-19): the fencing lunge done from behind a raised shield. A little shorter, so the fist never leaves the handle. */
  sthrust: M('thrust', [[0, 0, 0.0, 0.95], [0.22, -0.08, 0.02, 0.6], [0.42, 0, 0.03, 1.36], [0.6, 0, 0.02, 1.32], [1, 0, 0, 0.95]], { lunge: 1, reachK: 1.3, dmgK: 1.25, arcK: 0.6 }),
  lunge: M('thrust', [[0, 0, 0.02, 1], [0.22, -0.1, 0.05, 0.62], [0.42, 0, 0.06, 1.62], [0.6, 0, 0.04, 1.58], [1, 0, 0, 0.95]], { lunge: 1, reachK: 1.35, dmgK: 1.25, arcK: 0.6 }),
  // Fencing cut: a fast diagonal slash from the high right down to the left, wrist-led.
  fcut: M('sweep', [[0, 0, 0.02, 1], [0.24, -0.8, 0.9, 0.95], [0.5, 0.7, -0.4, 1.12], [0.72, 0.95, -0.55, 1.02], [1, 0.15, -0.05, 0.95]]),
  // Overhead chop: lift it up past the head, bring it straight down in front.
  chop: M('chop', [[0, 0, 0, 1], [0.3, -0.2, 1.5, 0.85], [0.55, 0, -0.55, 1.05], [0.75, 0, -0.72, 1], [1, 0, -0.22, 0.92]]),
  // Uppercut: from low by the right hip up through the target.
  upper: M('sweep', [[0, 0, -0.1, 1], [0.28, -0.45, -0.72, 0.9], [0.55, 0.12, 0.9, 1.05], [0.75, 0.18, 1.02, 1], [1, 0, 0.1, 0.92]]),
  // Fists: a straight jab, then a hook from the right.
  jab: M('thrust', [[0, 0, -0.05, 1], [0.25, -0.1, 0, 0.7], [0.42, 0, 0.04, 1.4], [0.58, 0, 0.02, 1.35], [1, 0, -0.05, 0.95]]),
  hook: M('sweep', [[0, 0, -0.05, 1], [0.28, -1.05, 0.1, 0.85], [0.52, 0.6, 0.05, 1.05], [0.72, 0.85, 0, 1], [1, 0.15, -0.05, 0.95]]),
  // Bullwhip, overhead crack: the arm goes up and back over the shoulder, then snaps forward and down at the target.
  // The cord is simulated (weapons.js ropeMesh), so the sudden stop at the end of the snap is what makes the tip crack.
  lash: M('thrust', [[0, 0, 0, 1], [0.3, -0.35, 1.45, 0.8], [0.47, 0, 0.12, 1.3], [0.6, 0, -0.12, 1.35], [1, 0, -0.1, 0.92]], { reachK: 1.05 }),
  // Bullwhip, sidearm lash: a flat swing out to the side that whips round in front, level with the waist.
  sidelash: M('sweep', [[0, 0, -0.1, 1], [0.3, -1.4, 0.0, 0.85], [0.52, 0.55, -0.08, 1.25], [0.72, 0.9, -0.12, 1.2], [1, 0.2, -0.12, 0.92]]),
  // Fist weapons strike one hand at a time (characters.js pins the other hand at the guard). Right hand first.
  // Claws: a raking slash from high on the striking side, down and across the body. rakeL is its mirror for the left hand.
  rake: M('sweep', [[0, -0.15, 0.0, 0.9], [0.26, -0.85, 0.7, 0.8], [0.5, 0.35, -0.3, 1.25], [0.7, 0.7, -0.5, 1.1], [1, -0.1, -0.05, 0.92]]),
  rakeL: M('sweep', [[0, 0.15, 0.0, 0.9], [0.26, 0.85, 0.7, 0.8], [0.5, -0.35, -0.3, 1.25], [0.7, -0.7, -0.5, 1.1], [1, 0.1, -0.05, 0.92]]),
  // Bare hands: a straight right, then a left hook.
  cross: M('thrust', [[0, -0.1, -0.05, 0.9], [0.24, -0.25, 0, 0.6], [0.42, 0.05, 0.04, 1.45], [0.58, 0.05, 0.02, 1.4], [1, -0.05, -0.05, 0.95]]),
  hookL: M('sweep', [[0, 0.1, -0.05, 0.9], [0.28, 1.05, 0.1, 0.8], [0.52, -0.6, 0.05, 1.1], [0.72, -0.85, 0, 1], [1, -0.1, -0.05, 0.95]]),
  // Chainsaw, second attack: with the bar buried, rip it across from right to left, motor still biting.
  sawrip: M('sweep', [[0, 0, -0.12, 1], [0.25, -0.75, -0.02, 0.95], [0.5, 0.55, -0.18, 1.2], [0.78, 0.85, -0.24, 1.1], [1, 0.1, -0.12, 1]], { buck: 1 }),
  // Chainsaw, diagonal slash: lifted over the right shoulder and dragged down across the body to the left hip, motor biting all the way.
  sawdiag: M('sweep', [[0, 0, -0.12, 1], [0.27, -0.8, 0.85, 0.92], [0.52, 0.6, -0.4, 1.2], [0.78, 0.9, -0.55, 1.1], [1, 0.1, -0.12, 1]], { buck: 1 }),
  // Chainsaw: braced low with both hands and pushed into the target, the motor bucking while it cuts (no second move).
  saw: M('thrust', [[0, 0, -0.12, 1], [0.25, 0, -0.08, 0.72], [0.45, 0.05, -0.15, 1.3], [0.8, 0.1, -0.2, 1.3], [1, 0, -0.12, 1]], { buck: 1, reachK: 1, dmgK: 1, arcK: 1.6 }),
};

// ---- V3: the Chivalry-style set: two diagonal slashes (one from each shoulder), the overhead, and the thrust with a step. ----
// Phase rhythm: wind-up to 0.22, the cut through the target 0.32-0.44 (the hit at 0.4), follow-through to 0.62, back to guard at 1.
Object.assign(MOVES, {
  // Forehand diagonal: blade cocked over the right shoulder, the body coiled right; hips turn, the left foot steps in, and it cuts
  // down through the target to the left hip, the torso following round.
  slashR: V3('sweep', [[0, -0.2, 0.05, 0.95, 0.25], [0.22, -1.2, 0.98, 0.78, 1.15], [0.33, -0.45, 0.6, 0.98, 0.4], [0.44, 0.5, -0.2, 1.1, -0.3], [0.62, 1.15, -0.68, 1.0, -0.45], [1, 0.0, -0.08, 0.95, 0.2]],
    [[0, 0, 0, 0, 0], [0.22, -0.95, -0.14, 0.16, 0.1], [0.36, -0.15, 0.16, 0.02, 0.8], [0.46, 0.5, 0.32, -0.14, 1.15], [0.64, 0.85, 0.36, -0.18, 1], [1, 0, 0.02, 0, 0]]),
  // Backhand diagonal: the return cut from over the left shoulder down to the right hip; the right foot steps.
  slashL: V3('sweep', [[0, -0.2, 0.05, 0.95, 0.25], [0.22, 0.95, 0.95, 0.74, 1.15], [0.33, 0.35, 0.55, 0.98, 0.4], [0.44, -0.55, -0.2, 1.1, -0.3], [0.62, -1.15, -0.62, 1.0, -0.45], [1, -0.1, -0.08, 0.95, 0.2]],
    [[0, 0, 0, 0, 0], [0.22, 0.75, -0.12, -0.14, -0.1], [0.36, 0.08, 0.16, 0, -0.8], [0.46, -0.58, 0.3, 0.14, -1.15], [0.64, -0.85, 0.34, 0.18, -1], [1, 0, 0.02, 0, 0]]),
  // Overhead: raised high behind the head with the back arched, then brought straight down with the whole body crunching in behind it.
  overhead: V3('chop', [[0, -0.1, 0.05, 0.95, 0.25], [0.24, -0.15, 1.72, 0.7, 1.05], [0.34, -0.06, 0.95, 0.98, 0.3], [0.45, 0.02, -0.3, 1.12, -0.3], [0.64, 0.05, -0.82, 1.0, -0.4], [1, -0.08, -0.08, 0.95, 0.2]],
    [[0, 0, 0, 0, 0], [0.24, -0.2, -0.32, 0.04, 0.15], [0.36, -0.05, 0.1, 0, 0.8], [0.47, 0.04, 0.5, 0, 1.15], [0.66, 0.05, 0.55, 0, 1], [1, 0, 0.02, 0, 0]], { hit: 0.41, fpLs: 1 /* (first person: a two-hander's off arm is tucked in under the grip through the overhead, characters.js FP_SHL) */ }),
  // Thrust: the right shoulder draws back with the point at the target, then the hips square up, the right foot drives forward and the
  // arm spears straight out; a quick pull back to guard.
  thrust: V3('thrust', [[0, -0.12, 0.02, 0.95, 0], [0.24, -0.3, 0.04, 0.5, 0], [0.34, -0.12, 0.05, 1.0, 0], [0.44, 0, 0.04, 1.5, 0], [0.6, 0, 0.03, 1.45, 0], [1, -0.1, 0, 0.95, 0]],
    [[0, 0, 0, 0, 0], [0.24, -0.62, -0.06, 0.05, 0.1], [0.36, -0.1, 0.12, 0, -0.6], [0.46, 0.3, 0.3, -0.04, -1], [0.62, 0.3, 0.3, -0.04, -1], [1, 0, 0.02, 0, 0]], { sk: [1, 3], reachK: 1.25, dmgK: 1.2 }),
});
// ---- First person (Nutty 2026-11-24: "make the blade swings in first person view look like swings from Dying Light 1 + 2"). ----
// Seen through the eyes a swing is authored on the screen, not squeezed down from the third-person arc: the hand is drawn back out to
// the edge of the view with the blade laid back out of sight, then the whole length of the blade is dragged across the middle of the
// screen and out of the opposite bottom corner, and it comes back to the ready under the view. Keys: [phase, hand x (right), y (up),
// z (ahead) from the eye in metres, blade direction x, y, z]. fe: the way the edge faces through the cut. cam: the head going with
// it, [phase, yaw (left +), pitch (up +), roll (anticlockwise +)] in radians for a middling weapon (heavier ones move the head more).
/* (Nutty 2026-11-28: too much wrist, blade facing the wrong way. Rewritten: the hand stays in view, the blade always points away from you and forward, one clean arc from the raised shoulder down across to the far hip.) */
/* (Nutty 2026-11-30: the critic pass-2 first-person paths flipped the blade mid-cut and the head swung side to side, worst with two hands. Back to the steady
   paths from before (v148), the hand and blade turning smoothly the whole way; the view no longer yaws or rolls with a swing, only dips a touch with the blow.) */
/* (Nutty 2026-11-30 09:07, first person only: weapons move like a classic co-op zombie shooter's. A short snap up to one shoulder, then the blade
   sweeps fast across the whole screen and out the far low corner, and comes back up from below. Direction and timing match the same move in third
   person (right-high to left-low for slashR, the hit at 0.38-0.4). The blade turns smoothly the whole way, and the view stays level.) */
/* (outside critic 2026-11-30: the overhead now comes down as a steep diagonal with the blade laid across the upper view, never end-on to the eye; slash exits leave at 35-40 degrees, not flat; the recovery is back by 0.78) */
/* (outside critic review 3, 2026-11-30, Left 4 Dead 2 bar: every slash meets the target with the blade laid on a 35-55 degree diagonal through the middle of the
   view, hilt low on the near side and the tip high on the far one, held for the frames round the hit while the hands CARRY it across (no wiper pivot); the
   overhead chops down through the target end-on and finishes down and across, tip low left, hilt low right, 40-50 degrees off level; nothing leaves the frame
   from three frames before the hit to three after. Keys were measured on the screen (pw/fptrace) and set so that what the eye sees, after the arm and the
   straight wrist have had their say, lands on those marks. A hafted two-hander (bat, axe: fpH) and the knife and machete (fpw) bring the blade round
   differently from two fists on a hilt, so they carry their own paths where they need them.) */
const FPK = {
  slashR: { fe: [-0.75, -0.65, 0.1],
    fp: [[0,0.25,-0.34,0.42,-0.2,0.8,0.56], [0.16,0.221,-0.101,0.42,-0.218,0.495,0.841], [0.24,0.263,-0.068,0.42,-0.512,0.594,0.62], [0.3,0.244,-0.145,0.46,-0.607,0.572,0.552], [0.36,0.201,-0.181,0.5,-0.699,0.473,0.537], [0.41,0.127,-0.213,0.52,-0.704,0.369,0.607], [0.45,0.101,-0.232,0.52,-0.837,0.185,0.515], [0.49,0.048,-0.241,0.5,-0.807,-0.1,0.583], [0.64,-0.13,-0.241,0.46,-0.461,-0.323,0.826], [0.8,0.034,-0.218,0.42,-0.261,-0.011,0.965], [1,0.25,-0.34,0.42,-0.2,0.8,0.56]],
    cam: [[0, 0, 0, 0], [0.2, 0, 0.008, -0.008], [0.44, 0, -0.016, 0.016], [0.6, 0, -0.016, 0.012], [1, 0, 0, 0]] },
  slashL: { fe: [0, 1, 0], /* (the back of the blade turned up: a right hand cutting back from the left shoulder keeps its knuckles in line with the forearm, so the straight wrist leaves the blade where the keys put it; with the edge leading, the wrist folded over and the cut landed anywhere from 40 to 120 degrees) */
    fp: [[0,0.25,-0.34,0.42,-0.2,0.8,0.56], [0.16,-0.22,-0.05,0.44,0.33,0.223,0.917], [0.24,-0.207,-0.03,0.45,0.634,0.208,0.745], [0.3,-0.197,-0.093,0.48,0.743,0.281,0.608], [0.36,-0.156,-0.128,0.5,0.864,0.195,0.464], [0.41,-0.095,-0.16,0.52,0.907,0.277,0.318], [0.45,-0.064,-0.193,0.52,0.878,0.432,0.206], [0.49,-0.03,-0.209,0.5,0.911,0.363,0.194], [0.64,0.141,-0.216,0.46,0.876,0.401,0.27], [0.8,0.22,-0.26,0.42,0.4,0.75,0.5], [1,0.25,-0.34,0.42,-0.2,0.8,0.56]],
    cam: [[0, 0, 0, 0], [0.2, 0, 0.008, 0.008], [0.44, 0, -0.016, -0.016], [0.6, 0, -0.016, -0.012], [1, 0, 0, 0]] },
  overhead: { fe: [0, -1, 0.2], fpLim: 3, fpSh: 1, /* (fpSh: the first-person shoulders drop and spread through it, characters.js FP_SH, so the raised arms come up from the bottom corners) */ /* (outside critic review 4: the overhead is raised above the head with the tip up and back to the upper left, then whipped over and down through the target; the wrist is free to cock for it as a real overhead's does (the limit eases back in at either end of the swing)) */
    /* (dense keys: the strike is keyed every 0.03 on slerped blade chains, so no frame turns the blade more than about 25 degrees and none lays it flat) */
    fp: [[0,0.25,-0.34,0.42,-0.2,0.8,0.56], [0.1,0.184,0.35,0.61,-0.168,0.954,0.25], [0.15,0.18,0.287,0.61,-0.351,0.869,0.35], [0.2,0.208,0.279,0.62,-0.486,0.777,0.4], [0.235,0.21,0.284,0.62,-0.489,0.506,0.71], [0.27,0.217,0.286,0.62,-0.41,0.149,0.9], [0.297,0.218,0.243,0.62,-0.531,-0.034,0.847], [0.325,0.225,0.214,0.62,-0.624,-0.216,0.751], [0.353,0.221,0.181,0.62,-0.686,-0.387,0.616], [0.38,0.213,0.136,0.62,-0.713,-0.537,0.45], [0.41,0.209,0.07,0.62,-0.744,-0.534,0.402], [0.44,0.208,0.013,0.62,-0.772,-0.529,0.352], [0.47,0.202,-0.038,0.62,-0.798,-0.522,0.302], [0.5,0.186,-0.135,0.62,-0.821,-0.513,0.25], [0.527,0.185,-0.096,0.62,-0.812,-0.527,0.25], [0.553,0.181,-0.131,0.62,-0.803,-0.541,0.25], [0.58,0.174,-0.132,0.62,-0.793,-0.555,0.25], [0.61,0.183,-0.189,0.62,-0.757,-0.58,0.301], [0.64,0.178,-0.226,0.62,-0.718,-0.602,0.35], [0.67,0.186,-0.275,0.62,-0.638,-0.44,0.632], [0.7,0.173,-0.303,0.62,-0.486,-0.228,0.844], [0.73,0.178,-0.356,0.62,-0.28,0.01,0.96], [0.762,0.191,-0.336,0.62,-0.325,0.204,0.923], [0.795,0.194,-0.326,0.62,-0.357,0.39,0.849], [0.828,0.179,-0.318,0.62,-0.374,0.56,0.74], [0.86,0.136,-0.302,0.61,-0.376,0.706,0.6], [1,0.25,-0.34,0.42,-0.2,0.8,0.56]],
    fpOld: [[0,0.25,-0.34,0.42,-0.2,0.8,0.56], [0.16,0.2,0.02,0.38,-0.35,0.9,0.25], [0.26,0.22,-0.04,0.42,-0.6,0.6,0.5], [0.33,0.18,-0.08,0.46,-0.7,0.25,0.65], [0.4,0.1,-0.16,0.52,-0.45,-0.35,0.82], [0.47,0.07,-0.18,0.5,-0.5,-0.6,0.6], [0.6,0.06,-0.12,0.45,-0.6,-0.8,0.0], [0.68,0.1,-0.16,0.44,-0.6,-0.75,0.05], [0.82,0.18,-0.26,0.42,-0.35,0.05,0.93], [1,0.25,-0.34,0.42,-0.2,0.8,0.56]],
    cam: [[0, 0, 0, 0], [0.22, 0, 0.012, 0], [0.46, 0, -0.03, 0], [0.62, 0, -0.026, 0], [1, 0, 0, 0]] },
  thrust: { fe: [-0.3, -0.95, 0],
    fp: [[0, 0.25, -0.34, 0.42, -0.2, 0.8, 0.56], [0.14, 0.28, -0.26, 0.3, -0.15, 0.25, 0.95], [0.24, 0.32, -0.2, 0.16, -0.22, 0.08, 0.97], [0.34, 0.2, -0.2, 0.44, -0.14, 0.03, 0.99],
      [0.44, 0.07, -0.17, 0.72, -0.06, 0, 1], [0.6, 0.07, -0.18, 0.69, -0.06, 0, 1], [0.82, 0.22, -0.3, 0.46, -0.2, 0.35, 0.9], [1, 0.25, -0.34, 0.42, -0.2, 0.8, 0.56]],
    cam: [[0, 0, 0, 0], [0.24, 0, 0.004, 0], [0.44, 0, -0.008, 0], [0.6, 0, -0.006, 0], [1, 0, 0, 0]] },
};
for (const k in FPK) Object.assign(MOVES[k], FPK[k]);
Object.assign(MOVES.slashL, { fpH: [[0,0.25,-0.34,0.42,-0.2,0.8,0.56], [0.16,-0.241,-0.056,0.44,0.326,0.376,0.867], [0.24,-0.244,-0.038,0.45,0.77,0.503,0.392], [0.3,-0.24,-0.113,0.48,0.729,0.661,0.175], [0.36,-0.194,-0.151,0.5,0.79,0.59,0.165], [0.41,-0.142,-0.18,0.52,0.735,0.669,0.11], [0.45,-0.113,-0.207,0.52,0.734,0.671,0.109], [0.49,-0.054,-0.218,0.5,0.795,0.593,0.13], [0.64,0.126,-0.22,0.46,0.866,0.459,0.201], [0.8,0.22,-0.26,0.42,0.4,0.75,0.5], [1,0.25,-0.34,0.42,-0.2,0.8,0.56]],
  fpw: { knife: [[0,0.25,-0.34,0.42,-0.2,0.8,0.56], [0.16,-0.157,-0.031,0.44,0.392,0.285,0.875], [0.24,-0.099,-0.052,0.45,0.626,0.123,0.77], [0.3,-0.108,-0.11,0.48,0.697,0.085,0.712], [0.36,-0.153,-0.126,0.5,0.829,-0.048,0.557], [0.41,-0.037,-0.161,0.52,0.825,0.054,0.562], [0.45,-0.058,-0.162,0.52,0.88,-0.014,0.475], [0.49,-0.021,-0.155,0.5,0.889,-0.071,0.453], [0.64,0.099,-0.136,0.46,0.92,-0.111,0.376], [0.8,0.22,-0.22,0.42,0.4,0.75,0.5], [1,0.25,-0.34,0.42,-0.2,0.8,0.56]],
    machete: [[0,0.25,-0.34,0.42,-0.2,0.8,0.56], [0.16,-0.138,-0.048,0.44,0.408,0.341,0.847], [0.24,-0.122,-0.063,0.45,0.661,0.186,0.727], [0.3,-0.138,-0.112,0.48,0.786,0.108,0.608], [0.36,-0.12,-0.142,0.5,0.874,0.098,0.475], [0.41,-0.094,-0.162,0.52,0.919,0.09,0.383], [0.45,-0.064,-0.192,0.52,0.938,0.139,0.317], [0.49,-0.031,-0.202,0.5,0.965,0.118,0.235], [0.64,0.082,-0.194,0.46,0.938,0.261,0.227], [0.8,0.22,-0.26,0.42,0.4,0.75,0.5], [1,0.25,-0.34,0.42,-0.2,0.8,0.56]],
    katana: [[0,0.25,-0.34,0.42,-0.2,0.8,0.56], [0.16,-0.22,-0.043,0.44,0.233,0.222,0.947], [0.24,-0.198,-0.03,0.45,0.587,0.127,0.8], [0.3,-0.185,-0.117,0.48,0.717,0.09,0.691], [0.36,-0.138,-0.149,0.5,0.806,-0.025,0.591], [0.41,-0.082,-0.181,0.52,0.876,-0.001,0.482], [0.45,-0.06,-0.207,0.52,0.926,0.072,0.37], [0.49,-0.015,-0.2,0.5,0.939,0.001,0.345], [0.64,0.132,-0.209,0.46,0.962,0.219,0.16], [0.8,0.22,-0.26,0.42,0.4,0.75,0.5], [1,0.25,-0.34,0.42,-0.2,0.8,0.56]],
    axe: [[0,0.25,-0.34,0.42,-0.2,0.8,0.56], [0.16,-0.25,-0.052,0.44,0.107,0.869,0.482], [0.24,-0.262,-0.052,0.45,0.812,0.484,0.326], [0.3,-0.257,-0.127,0.48,0.634,0.768,0.09], [0.36,-0.211,-0.164,0.5,0.719,0.687,0.108], [0.41,-0.142,-0.194,0.52,0.727,0.678,0.11], [0.45,-0.117,-0.217,0.52,0.728,0.677,0.109], [0.49,-0.063,-0.232,0.5,0.789,0.601,0.13], [0.64,0.126,-0.23,0.46,0.87,0.448,0.207], [0.8,0.22,-0.26,0.42,0.4,0.75,0.5], [1,0.25,-0.34,0.42,-0.2,0.8,0.56]] } });
MOVES.slashL.fp1 = MOVES.slashL.fpw.machete; /* (any other one-handed blade cuts back like the machete) */
Object.assign(MOVES.overhead, { fpH: [[0,0.25,-0.34,0.42,-0.2,0.8,0.56], [0.1,0.23,0.228,0.61,-0.168,0.954,0.25], [0.15,0.209,0.291,0.61,-0.351,0.869,0.35], [0.2,0.213,0.275,0.62,-0.486,0.777,0.4], [0.235,0.23,0.253,0.62,-0.489,0.506,0.71], [0.27,0.249,0.237,0.62,-0.41,0.149,0.9], [0.297,0.256,0.189,0.62,-0.531,-0.034,0.847], [0.325,0.266,0.143,0.62,-0.624,-0.216,0.751], [0.353,0.27,0.101,0.62,-0.686,-0.387,0.616], [0.38,0.274,0.069,0.62,-0.713,-0.537,0.45], [0.41,0.261,0.005,0.62,-0.744,-0.534,0.402], [0.44,0.243,-0.034,0.62,-0.772,-0.529,0.352], [0.47,0.226,-0.082,0.62,-0.798,-0.522,0.302], [0.5,0.206,-0.132,0.62,-0.821,-0.513,0.25], [0.527,0.205,-0.142,0.62,-0.812,-0.527,0.25], [0.553,0.201,-0.147,0.62,-0.803,-0.541,0.25], [0.58,0.19,-0.166,0.62,-0.793,-0.555,0.25], [0.61,0.19,-0.183,0.62,-0.757,-0.58,0.301], [0.64,0.202,-0.222,0.62,-0.718,-0.602,0.35], [0.67,0.214,-0.275,0.62,-0.638,-0.44,0.632], [0.7,0.212,-0.31,0.62,-0.486,-0.228,0.844], [0.73,0.209,-0.352,0.62,-0.28,0.01,0.96], [0.762,0.218,-0.338,0.62,-0.325,0.204,0.923], [0.795,0.216,-0.333,0.62,-0.357,0.39,0.849], [0.828,0.195,-0.333,0.62,-0.374,0.56,0.74], [0.86,0.188,-0.336,0.61,-0.376,0.706,0.6], [1,0.25,-0.34,0.42,-0.2,0.8,0.56]] });
MOVES.thrust.fpw = { knife: [[0,0.25,-0.34,0.42,-0.2,0.8,0.56], [0.14,0.2,-0.22,0.38,-0.15,0.35,0.92], [0.24,0.18,-0.2,0.36,-0.2,0.15,0.97], [0.34,0.16,-0.2,0.46,-0.14,0.05,0.99], [0.44,0.08,-0.17,0.62,-0.08,0.02,1], [0.6,0.08,-0.18,0.6,-0.08,0.02,1], [0.82,0.2,-0.3,0.46,-0.2,0.35,0.9], [1,0.25,-0.34,0.42,-0.2,0.8,0.56]] }; /* (the knife is drawn back only to the hip, then driven straight out at the crosshair, point first) */
Object.assign(MOVES.lunge, { fp: FPK.thrust.fp, fe: FPK.thrust.fe, cam: FPK.thrust.cam });
/* The rest of the wall (Nutty 2026-11-25: claws, fists, whip and chainsaw were still arm-only). Each gets its own body: the hips load and turn, the weight
   steps in under the blow and the feet stay planted (same body keys as a V3 move: [t, yaw, lean, bend, step]); the whip is also seen through the first-person
   swings. */
const BODY2 = {
  rake: [[0, 0, 0, 0, 0], [0.26, -0.7, -0.1, 0.1, 0.1], [0.4, -0.1, 0.14, 0, 0.7], [0.5, 0.45, 0.28, -0.1, 1], [0.7, 0.7, 0.3, -0.14, 0.9], [1, 0, 0.02, 0, 0]],
  rakeL: [[0, 0, 0, 0, 0], [0.26, 0.7, -0.1, -0.1, -0.1], [0.4, 0.1, 0.14, 0, -0.7], [0.5, -0.45, 0.28, 0.1, -1], [0.7, -0.7, 0.3, 0.14, -0.9], [1, 0, 0.02, 0, 0]],
  cross: [[0, 0, 0, 0, 0], [0.24, -0.45, -0.04, 0.04, 0.1], [0.34, -0.05, 0.08, 0, 0.6], [0.42, 0.55, 0.2, -0.04, 0.9], [0.58, 0.55, 0.2, -0.04, 0.85], [1, 0, 0.02, 0, 0]],
  hookL: [[0, 0, 0, 0, 0], [0.28, 0.6, -0.04, -0.08, -0.1], [0.4, 0.1, 0.08, 0, -0.3], [0.52, -0.65, 0.16, 0.1, -0.55], [0.72, -0.8, 0.16, 0.12, -0.5], [1, 0, 0.02, 0, 0]],
  lash: [[0, 0, 0, 0, 0], [0.3, -0.3, -0.26, 0.04, 0.1], [0.4, -0.08, 0.08, 0, 0.7], [0.47, 0.1, 0.36, 0, 1], [0.6, 0.12, 0.4, 0, 0.9], [1, 0, 0.02, 0, 0]],
  sidelash: [[0, 0, 0, 0, 0], [0.3, -0.85, -0.08, 0.1, 0.1], [0.42, -0.2, 0.1, 0, 0.7], [0.52, 0.5, 0.2, -0.1, 1], [0.72, 0.8, 0.22, -0.12, 0.9], [1, 0, 0.02, 0, 0]],
  saw: [[0, 0, 0, 0, 0], [0.25, -0.2, -0.08, 0, 0.1], [0.45, 0.1, 0.26, 0, 0.9], [0.8, 0.12, 0.3, 0, 0.9], [1, 0, 0.02, 0, 0]],
  sawdiag: [[0, 0, 0, 0, 0], [0.27, -0.7, -0.12, 0.12, 0.1], [0.4, -0.1, 0.14, 0, 0.7], [0.52, 0.45, 0.3, -0.12, 1], [0.78, 0.7, 0.32, -0.16, 0.95], [1, 0, 0.02, 0, 0]],
  sawrip: [[0, 0, 0, 0, 0], [0.25, -0.6, -0.04, 0.06, 0.1], [0.5, 0.4, 0.2, -0.06, 0.9], [0.78, 0.7, 0.22, -0.08, 0.9], [1, 0, 0.02, 0, 0]],
};
for (const k in BODY2) MOVES[k].b = BODY2[k];
for (const k of ['saw', 'sawdiag', 'sawrip']) MOVES[k].fpSh = 1; /* (first person: the chainsaw's arms come up from the bottom corners, characters.js FP_SH) */
/* Round 4 of the outside critic's first-person pass (review 4, 2026-11-30). fpwX[weapon] (or ['@' + hold]) gives that weapon its own edge facing (fe),
   wrist limit (lim, over the stretch 'from' of the swing when given) and roll (0: the edge stays where fe puts it), characters.js.
   - knife and machete back cuts (slashL): the edge leads into the target, turned away from the eye, so the blade reads thin, never the flat; the knife is
     held out and small (about 15% of the view's height) and its hand stays right of 30% of the width;
   - knife slashR: the hand travels from about 85% to 20% of the width, edge first; knife thrust: punched in to about 55%w 60%h, point on the crosshair;
   - sword, katana and the hafted two-handers (bat, axes, hammers: fpH) carry the slashR through to about 35% of the width, then come home low across the
     bottom of the view to the right (the wrist freed after the hit), not back over the top left;
   - the sword behind a shield (viking) cuts back from the left on its own path: the 65 degree flip three frames in is gone;
   - the overheads are held 0.16 further out along the same line of sight, so the raised forearms cover no more than a quarter of the view;
   - the chainsaw in first person is held out with the bar reaching forward into the view, the arms low (fpw.chainsaw: the third-person swings are unchanged). */
Object.assign(MOVES.slashL.fpw, { knife: [[0,0.25,-0.34,0.42,-0.2,0.8,0.56], [0.12,-0.101,-0.169,0.6,0.073,0.832,0.55], [0.16,-0.075,-0.171,0.6,0.182,0.776,0.605], [0.2,-0.069,-0.175,0.6,0.288,0.705,0.648], [0.24,-0.19,-0.074,0.6,0.389,0.622,0.68], [0.28,-0.134,-0.113,0.6,0.437,0.562,0.702], [0.32,-0.134,-0.117,0.6,0.482,0.499,0.72], [0.36,-0.078,-0.146,0.6,0.543,0.366,0.756], [0.4,-0.049,-0.163,0.6,0.574,0.322,0.753], [0.44,-0.017,-0.189,0.6,0.596,0.257,0.761], [0.48,0.035,-0.207,0.6,0.611,0.23,0.757], [0.52,0.073,-0.219,0.6,0.641,0.147,0.754], [0.56,0.118,-0.248,0.6,0.548,0.37,0.75], [0.6,0.15,-0.262,0.6,0.533,0.418,0.736], [0.64,0.201,-0.287,0.6,0.516,0.464,0.72], [0.69,0.212,-0.299,0.6,0.423,0.583,0.693], [0.74,0.255,-0.324,0.6,0.321,0.689,0.65], [0.78,0.264,-0.332,0.6,0.169,0.755,0.634], [0.82,0.295,-0.34,0.6,0.012,0.8,0.6], [0.86,0.362,-0.363,0.6,-0.145,0.822,0.55], [1,0.25,-0.34,0.42,-0.2,0.8,0.56]],
  machete: [[0,0.25,-0.34,0.42,-0.2,0.8,0.56], [0.12,-0.069,-0.168,0.5,-0.082,0.933,0.35], [0.16,-0.052,-0.157,0.5,0.094,0.921,0.379], [0.2,-0.068,-0.137,0.5,0.266,0.879,0.396], [0.24,-0.11,-0.105,0.5,0.43,0.809,0.4], [0.28,-0.095,-0.119,0.5,0.515,0.762,0.392], [0.32,-0.098,-0.126,0.5,0.595,0.709,0.38], [0.36,-0.078,-0.133,0.5,0.729,0.586,0.354], [0.4,-0.051,-0.161,0.5,0.735,0.567,0.372], [0.44,-0.014,-0.168,0.5,0.75,0.553,0.363], [0.48,0.012,-0.178,0.5,0.763,0.538,0.358], [0.52,0.038,-0.193,0.5,0.775,0.521,0.357], [0.56,0.082,-0.21,0.5,0.738,0.577,0.35], [0.6,0.1,-0.218,0.5,0.7,0.608,0.376], [0.64,0.14,-0.238,0.5,0.659,0.637,0.4], [0.69,0.162,-0.254,0.5,0.506,0.746,0.433], [0.74,0.194,-0.275,0.5,0.335,0.828,0.45], [0.78,0.206,-0.275,0.5,0.176,0.86,0.48], [0.82,0.222,-0.284,0.5,0.013,0.868,0.497], [0.86,0.264,-0.302,0.5,-0.15,0.853,0.5], [1,0.25,-0.34,0.42,-0.2,0.8,0.56]],
  viking: [[0,0.25,-0.34,0.42,-0.2,0.8,0.56], [0.12,-0.099,-0.217,0.5,-0.468,0.811,0.35], [0.17,-0.165,-0.179,0.5,-0.225,0.914,0.337], [0.22,-0.318,-0.096,0.5,0.033,0.953,0.3], [0.25,-0.295,-0.107,0.5,0.182,0.935,0.303], [0.28,-0.284,-0.109,0.5,0.326,0.896,0.3], [0.31,-0.266,-0.121,0.5,0.652,0.693,0.306], [0.34,-0.254,-0.144,0.5,0.647,0.691,0.322], [0.38,-0.196,-0.158,0.5,0.742,0.59,0.317], [0.42,-0.145,-0.168,0.5,0.753,0.578,0.313], [0.46,-0.09,-0.182,0.5,0.746,0.594,0.301], [0.5,-0.053,-0.193,0.5,0.781,0.547,0.3], [0.55,0.016,-0.213,0.5,0.797,0.508,0.325], [0.6,0.079,-0.226,0.5,0.811,0.468,0.35], [0.65,0.1,-0.229,0.5,0.81,0.122,0.574], [0.7,0.133,-0.231,0.5,0.671,-0.244,0.7], [0.733,0.176,-0.241,0.5,0.455,-0.286,0.843], [0.767,0.227,-0.257,0.5,0.208,-0.307,0.929], [0.8,0.26,-0.263,0.5,-0.054,-0.308,0.95], [0.85,0.255,-0.246,0.5,-0.533,0.016,0.846], [0.9,0.201,-0.108,0.5,-0.828,0.335,0.45], [1,0.25,-0.34,0.42,-0.2,0.8,0.56]] });
MOVES.slashL.fpwX = {'knife': {'fe': [0.3, -0.3, 0.9], 'lim': 3, 'roll': 0}, 'machete': {'fe': [0.3, -0.3, 0.9], 'lim': 3, 'roll': 0}, 'viking': {'fe': [0.3, -0.3, 0.9], 'lim': 3, 'roll': 0}};
Object.assign(MOVES.slashR, { fpw: { sword: [[0,0.25,-0.34,0.42,-0.2,0.8,0.56], [0.16,0.23,-0.109,0.42,-0.218,0.495,0.841], [0.24,0.276,-0.061,0.42,-0.512,0.594,0.62], [0.3,0.252,-0.114,0.46,-0.607,0.572,0.552], [0.36,0.175,-0.163,0.5,-0.651,0.442,0.617], [0.41,0.066,-0.206,0.52,-0.553,0.217,0.804], [0.45,-0.016,-0.227,0.52,-0.5,0.095,0.861], [0.49,-0.058,-0.247,0.5,-0.807,-0.1,0.583], [0.56,-0.122,-0.256,0.48,-0.923,-0.163,0.35], [0.64,-0.192,-0.215,0.46,-0.785,-0.286,0.55], [0.72,-0.086,-0.183,0.44,-0.425,-0.507,0.75], [0.8,0.018,-0.171,0.43,0.263,-0.456,0.85], [0.88,0.061,-0.191,0.42,0.547,0.459,0.7], [1,0.25,-0.34,0.42,-0.2,0.8,0.56]],
  katana: [[0,0.25,-0.34,0.42,-0.2,0.8,0.56], [0.16,0.221,-0.101,0.42,-0.218,0.495,0.841], [0.24,0.263,-0.068,0.42,-0.512,0.594,0.62], [0.3,0.244,-0.145,0.46,-0.607,0.572,0.552], [0.36,0.201,-0.181,0.5,-0.699,0.473,0.537], [0.41,0.127,-0.213,0.52,-0.704,0.369,0.607], [0.45,0.101,-0.232,0.52,-0.837,0.185,0.515], [0.49,0.048,-0.241,0.5,-0.807,-0.1,0.583], [0.56,-0.122,-0.256,0.48,-0.923,-0.163,0.35], [0.64,-0.192,-0.215,0.46,-0.785,-0.286,0.55], [0.72,-0.086,-0.183,0.44,-0.425,-0.507,0.75], [0.8,0.018,-0.171,0.43,0.263,-0.456,0.85], [0.88,0.061,-0.191,0.42,0.547,0.459,0.7], [1,0.25,-0.34,0.42,-0.2,0.8,0.56]],
  knife: [[0,0.25,-0.34,0.42,-0.2,0.8,0.56], [0.12,0.332,-0.128,0.6,-0.145,0.822,0.55], [0.16,0.36,-0.143,0.6,-0.23,0.765,0.601], [0.2,0.368,-0.153,0.6,-0.311,0.698,0.645], [0.24,0.481,-0.057,0.6,-0.389,0.622,0.68], [0.28,0.38,-0.115,0.6,-0.427,0.57,0.702], [0.32,0.352,-0.133,0.6,-0.464,0.516,0.72], [0.36,0.237,-0.151,0.6,-0.45,0.481,0.752], [0.4,0.148,-0.172,0.6,-0.528,0.394,0.752], [0.44,0.063,-0.189,0.6,-0.582,0.289,0.76], [0.48,-0.026,-0.204,0.6,-0.622,0.207,0.755], [0.52,-0.116,-0.218,0.6,-0.658,0.071,0.75], [0.56,-0.224,-0.248,0.6,-0.53,0.414,0.74], [0.6,-0.259,-0.265,0.6,-0.568,0.397,0.721], [0.64,-0.444,-0.28,0.6,-0.606,0.378,0.7], [0.69,-0.175,-0.305,0.6,-0.535,0.517,0.668], [0.74,-0.128,-0.339,0.6,-0.45,0.643,0.62], [0.78,-0.011,-0.336,0.6,-0.375,0.704,0.602], [0.82,0.017,-0.35,0.6,-0.297,0.759,0.579], [0.86,0.185,-0.36,0.6,-0.216,0.807,0.55], [1,0.25,-0.34,0.42,-0.2,0.8,0.56]] },
  fpH: [[0,0.25,-0.34,0.42,-0.2,0.8,0.56], [0.16,0.23,-0.105,0.42,-0.218,0.495,0.841], [0.24,0.276,-0.064,0.42,-0.512,0.594,0.62], [0.3,0.252,-0.113,0.46,-0.607,0.572,0.552], [0.36,0.16,-0.166,0.5,-0.631,0.421,0.652], [0.41,0.062,-0.203,0.52,-0.484,0.141,0.864], [0.45,-0.012,-0.224,0.52,-0.401,-0.031,0.915], [0.49,-0.058,-0.254,0.5,-0.807,-0.1,0.583], [0.56,-0.122,-0.253,0.48,-0.923,-0.163,0.35], [0.64,-0.19,-0.208,0.46,-0.785,-0.286,0.55], [0.72,-0.094,-0.182,0.44,-0.425,-0.507,0.75], [0.8,0.022,-0.173,0.43,0.263,-0.456,0.85], [0.88,0.082,-0.234,0.42,0.547,0.459,0.7], [1,0.25,-0.34,0.42,-0.2,0.8,0.56]],
  fpwX: {'sword': {'lim': 3, 'from': [0.5, 0.6]}, 'katana': {'lim': 3, 'from': [0.5, 0.6]}, '@H': {'lim': 3, 'from': [0.5, 0.6]}, 'knife': {'fe': [-0.3, -0.3, 0.9], 'lim': 3, 'roll': 0}} });
MOVES.thrust.fpw.knife = [[0,0.25,-0.34,0.42,-0.2,0.8,0.56], [0.14,0.2,-0.22,0.38,-0.15,0.35,0.92], [0.24,0.18,-0.2,0.36,-0.2,0.15,0.97], [0.34,0.083,-0.125,0.46,-0.14,0.05,0.99], [0.44,-0.015,-0.129,0.62,-0.06,0.036,0.998], [0.6,-0.013,-0.135,0.6,-0.026,0.059,0.998], [0.82,0.2,-0.3,0.46,-0.2,0.35,0.9], [1,0.25,-0.34,0.42,-0.2,0.8,0.56]];
Object.assign(MOVES.saw, { fpw: { chainsaw: [[0,0.25,-0.34,0.42,-0.2,0.8,0.56], [0.12,0.288,-0.172,0.55,-0.563,0.44,0.7], [0.163,0.332,-0.188,0.55,-0.558,0.436,0.707], [0.207,0.338,-0.198,0.55,-0.552,0.431,0.713], [0.25,0.34,-0.205,0.55,-0.547,0.427,0.72], [0.3,0.305,-0.179,0.55,-0.523,0.386,0.759], [0.35,0.269,-0.15,0.55,-0.498,0.344,0.796], [0.4,0.23,-0.12,0.55,-0.471,0.3,0.83], [0.45,0.157,-0.058,0.55,-0.442,0.255,0.86], [0.5,0.187,-0.092,0.55,-0.442,0.255,0.86], [0.55,0.179,-0.096,0.55,-0.442,0.255,0.86], [0.6,0.183,-0.09,0.55,-0.442,0.255,0.86], [0.65,0.182,-0.092,0.55,-0.442,0.255,0.86], [0.7,0.187,-0.093,0.55,-0.442,0.255,0.86], [0.75,0.187,-0.093,0.55,-0.442,0.255,0.86], [0.8,0.124,-0.046,0.55,-0.442,0.255,0.86], [0.85,0.151,-0.088,0.55,-0.497,0.314,0.809], [0.9,0.118,-0.151,0.55,-0.548,0.37,0.75], [1,0.25,-0.34,0.42,-0.2,0.8,0.56]] }, fe: [0, 1, 0], fpLim: 3 });
Object.assign(MOVES.sawdiag, { fpw: { chainsaw: [[0,0.25,-0.34,0.42,-0.2,0.8,0.56], [0.12,0.334,-0.037,0.55,-0.575,0.556,0.6], [0.17,0.34,-0.041,0.55,-0.566,0.535,0.627], [0.22,0.296,-0.091,0.55,-0.556,0.513,0.654], [0.27,0.332,-0.005,0.55,-0.545,0.491,0.68], [0.313,0.296,-0.001,0.55,-0.529,0.457,0.715], [0.357,0.25,-0.013,0.55,-0.512,0.422,0.749], [0.4,0.193,-0.035,0.55,-0.493,0.385,0.78], [0.46,0.115,-0.082,0.55,-0.495,0.361,0.79], [0.52,0.012,-0.144,0.55,-0.497,0.336,0.8], [0.572,0.016,-0.138,0.55,-0.511,0.334,0.792], [0.624,0.001,-0.142,0.55,-0.524,0.332,0.785], [0.676,-0.006,-0.146,0.55,-0.537,0.329,0.777], [0.728,0.012,-0.15,0.55,-0.55,0.327,0.768], [0.78,-0.12,-0.146,0.55,-0.563,0.325,0.76], [0.84,-0.059,-0.154,0.55,-0.578,0.363,0.731], [0.9,-0.098,-0.249,0.55,-0.592,0.399,0.7], [1,0.25,-0.34,0.42,-0.2,0.8,0.56]] }, fe: [0, 1, 0], fpLim: 3 });
Object.assign(MOVES.sawrip, { fpw: { chainsaw: [[0,0.25,-0.34,0.42,-0.2,0.8,0.56], [0.12,0.304,-0.176,0.55,-0.618,0.357,0.7], [0.163,0.322,-0.196,0.55,-0.621,0.322,0.714], [0.207,0.337,-0.177,0.55,-0.623,0.287,0.728], [0.25,0.351,-0.154,0.55,-0.624,0.252,0.74], [0.3,0.322,-0.108,0.55,-0.611,0.247,0.753], [0.35,0.275,-0.08,0.55,-0.597,0.241,0.765], [0.4,0.202,-0.082,0.55,-0.584,0.236,0.777], [0.45,0.141,-0.087,0.55,-0.57,0.23,0.789], [0.5,0.085,-0.097,0.55,-0.556,0.225,0.8], [0.547,0.061,-0.096,0.55,-0.554,0.23,0.8], [0.593,0.04,-0.101,0.55,-0.552,0.234,0.8], [0.64,0.009,-0.102,0.55,-0.55,0.239,0.8], [0.687,-0.013,-0.103,0.55,-0.548,0.244,0.8], [0.733,-0.015,-0.113,0.55,-0.546,0.249,0.8], [0.78,-0.187,-0.081,0.55,-0.544,0.254,0.8], [0.84,-0.111,-0.098,0.55,-0.574,0.301,0.762], [0.9,-0.17,-0.194,0.55,-0.601,0.347,0.72], [1,0.25,-0.34,0.42,-0.2,0.8,0.56]] }, fe: [0, 1, 0], fpLim: 3 });
/* Round 5 of the outside critic's first-person pass (review 5, 2026-11-30). These paths were drawn on the screen (hand place and blade angle, frame by
   frame) and fitted in the running game; the wrist is free through them (lim 3, eased in over 'from') and the edge is held where fe puts it (roll 0), so
   the blade is exactly where the keys say. Checked against a target 1.7 m off at the crosshair (chest about 50%w 52%h, head about 50%w 33%h).
   - slashR (sword, katana, machete; fpH: bat, fire axe, hammers): on the hit phase the blade lies through the target's chest and shoulder (hilt about
     60%w 67%h, tip about 29%w 16%h, 45 degrees), is carried, then the tip leads down to a low point at about 16-45%w 80-85%h with most of the blade
     still in view, and rises home at under 15 degrees a frame. The edge is rolled about 27 degrees off the line of sight, so the flat shows through
     the cut (it read as a wire). The tip no longer hops up on the hit frame.
   - slashL (sword, katana, machete): a real sweep. The tip starts upper left (about 30%w 10%h), leads the hand through the target on a 45-50 degree
     diagonal at the hit and ends lower right (about 80%w 85%h): the blade turns about 105 degrees through the cut.
   - both hands stay on every two-hander (Nutty's rule). Through the overhead (fpLs) and these slashes (ls) the off arm is tucked in under the grip,
     its forearm coming up from the bottom edge beside the other one (characters.js FP_SHL).
   - the overhead: the hands ride lower (the raised grip peaks at about 40% of the view's height, not 12%) and the turn-over is spread evenly and
     comes a little later, so the blade is across the target's chest on the hit phase and the two forearms cover under 20% of the view.
   - knife slashR and slashL are carried higher and nearer the middle: the blade is on the chest at the hit. */
MOVES.slashR.fpw.sword = [[0,0.25,-0.34,0.42,-0.36,0.92,0.16], [0.1,0.255,-0.14,0.5,-0.43,0.881,0.2], [0.135,0.268,-0.118,0.5,-0.478,0.86,0.177], [0.169,0.289,-0.085,0.5,-0.551,0.821,0.15], [0.204,0.301,-0.089,0.5,-0.608,0.781,0.143], [0.238,0.313,-0.064,0.5,-0.648,0.748,0.14], [0.273,0.294,-0.073,0.5,-0.664,0.733,0.148], [0.307,0.258,-0.086,0.5,-0.676,0.719,0.164], [0.342,0.2,-0.103,0.5,-0.686,0.702,0.188], [0.377,0.162,-0.121,0.5,-0.7,0.683,0.209], [0.411,0.119,-0.151,0.5,-0.726,0.65,0.224], [0.446,0.094,-0.168,0.5,-0.788,0.568,0.238], [0.48,0.07,-0.191,0.5,-0.848,0.454,0.274], [0.515,0.038,-0.212,0.5,-0.898,0.306,0.316], [0.55,0.012,-0.215,0.5,-0.926,0.139,0.351], [0.584,-0.005,-0.224,0.5,-0.925,-0.004,0.38], [0.619,-0.026,-0.231,0.5,-0.905,-0.118,0.409], [0.653,-0.025,-0.237,0.5,-0.886,-0.107,0.451], [0.688,-0.013,-0.247,0.5,-0.86,-0.029,0.509], [0.723,-0.006,-0.252,0.5,-0.831,0.067,0.553], [0.757,0.025,-0.253,0.5,-0.789,0.197,0.581], [0.792,0.063,-0.256,0.5,-0.722,0.346,0.599], [0.826,0.089,-0.239,0.5,-0.659,0.471,0.586], [0.861,0.13,-0.225,0.5,-0.593,0.6,0.536], [0.895,0.168,-0.208,0.5,-0.529,0.724,0.442], [0.93,0.197,-0.189,0.5,-0.477,0.826,0.3], [1,0.25,-0.34,0.42,-0.36,0.92,0.16]];
MOVES.slashR.fpwX.sword = {"lim":3,"roll":0,"from":[0.08,0.24],"ls":1,"fe":[-0.35,-0.33,0.88]};
MOVES.slashR.fpw.katana = [[0,0.25,-0.34,0.42,-0.36,0.92,0.16], [0.1,0.255,-0.14,0.5,-0.43,0.881,0.2], [0.135,0.268,-0.118,0.5,-0.478,0.86,0.177], [0.169,0.289,-0.085,0.5,-0.551,0.821,0.15], [0.204,0.301,-0.094,0.5,-0.608,0.781,0.143], [0.238,0.312,-0.068,0.5,-0.648,0.748,0.14], [0.273,0.293,-0.075,0.5,-0.664,0.733,0.148], [0.307,0.254,-0.091,0.5,-0.676,0.719,0.164], [0.342,0.193,-0.111,0.5,-0.686,0.702,0.188], [0.377,0.151,-0.124,0.5,-0.7,0.683,0.209], [0.411,0.118,-0.15,0.5,-0.726,0.65,0.224], [0.446,0.089,-0.172,0.5,-0.788,0.568,0.238], [0.48,0.066,-0.196,0.5,-0.848,0.454,0.274], [0.515,0.042,-0.211,0.5,-0.898,0.306,0.316], [0.55,0.011,-0.215,0.5,-0.926,0.139,0.351], [0.584,0.003,-0.217,0.5,-0.925,-0.004,0.38], [0.619,-0.027,-0.23,0.5,-0.905,-0.118,0.409], [0.653,-0.023,-0.237,0.5,-0.886,-0.107,0.451], [0.688,-0.017,-0.243,0.5,-0.86,-0.029,0.509], [0.723,-0.011,-0.252,0.5,-0.831,0.067,0.553], [0.757,0.02,-0.25,0.5,-0.789,0.197,0.581], [0.792,0.053,-0.258,0.5,-0.722,0.346,0.599], [0.826,0.089,-0.239,0.5,-0.659,0.471,0.586], [0.861,0.13,-0.225,0.5,-0.593,0.6,0.536], [0.895,0.168,-0.208,0.5,-0.529,0.724,0.442], [0.93,0.197,-0.189,0.5,-0.477,0.826,0.3], [1,0.25,-0.34,0.42,-0.36,0.92,0.16]];
MOVES.slashR.fpwX.katana = {"lim":3,"roll":0,"from":[0.08,0.24],"ls":1,"fe":[-0.35,-0.33,0.88],"rb":0.5,"rbw":[0.2,0.3,0.6,0.74]}; /* (rb: the narrow blade is rolled about 29 degrees through the strike so its flat shows, critic review 6) */
MOVES.slashR.fpw.machete = [[0,0.25,-0.34,0.42,-0.36,0.92,0.16], [0.1,0.255,-0.14,0.5,-0.43,0.881,0.2], [0.135,0.268,-0.118,0.5,-0.478,0.86,0.177], [0.169,0.289,-0.085,0.5,-0.551,0.821,0.15], [0.204,0.292,-0.1,0.5,-0.608,0.781,0.143], [0.238,0.312,-0.079,0.5,-0.648,0.748,0.14], [0.273,0.293,-0.086,0.5,-0.664,0.733,0.148], [0.307,0.254,-0.095,0.5,-0.676,0.719,0.164], [0.342,0.193,-0.115,0.5,-0.686,0.702,0.188], [0.377,0.155,-0.132,0.5,-0.7,0.683,0.209], [0.411,0.127,-0.158,0.5,-0.726,0.65,0.224], [0.446,0.096,-0.172,0.5,-0.788,0.568,0.238], [0.48,0.075,-0.196,0.5,-0.848,0.454,0.274], [0.515,0.044,-0.21,0.5,-0.898,0.306,0.316], [0.55,0.023,-0.214,0.5,-0.926,0.139,0.351], [0.584,0.013,-0.212,0.5,-0.925,-0.004,0.38], [0.619,-0.018,-0.223,0.5,-0.905,-0.118,0.409], [0.653,-0.013,-0.233,0.5,-0.886,-0.107,0.451], [0.688,-0.008,-0.241,0.5,-0.86,-0.029,0.509], [0.723,-0.002,-0.248,0.5,-0.831,0.067,0.553], [0.757,0.03,-0.251,0.5,-0.789,0.197,0.581], [0.792,0.06,-0.257,0.5,-0.722,0.346,0.599], [0.826,0.089,-0.239,0.5,-0.659,0.471,0.586], [0.861,0.13,-0.225,0.5,-0.593,0.6,0.536], [0.895,0.168,-0.208,0.5,-0.529,0.724,0.442], [0.93,0.197,-0.189,0.5,-0.477,0.826,0.3], [1,0.25,-0.34,0.42,-0.36,0.92,0.16]];
MOVES.slashR.fpwX.machete = {"lim":3,"roll":0,"from":[0.08,0.24],"ls":1,"fe":[-0.35,-0.33,0.88]};
MOVES.slashR.fpH = [[0,0.25,-0.34,0.42,-0.36,0.92,0.16], [0.1,0.255,-0.14,0.5,-0.43,0.881,0.2], [0.135,0.268,-0.118,0.5,-0.478,0.86,0.177], [0.169,0.289,-0.085,0.5,-0.551,0.821,0.15], [0.204,0.338,-0.072,0.5,-0.608,0.781,0.143], [0.238,0.334,-0.054,0.5,-0.648,0.748,0.14], [0.273,0.297,-0.067,0.5,-0.664,0.733,0.148], [0.307,0.252,-0.087,0.5,-0.676,0.719,0.164], [0.342,0.199,-0.107,0.5,-0.686,0.702,0.188], [0.377,0.152,-0.13,0.5,-0.7,0.683,0.209], [0.411,0.121,-0.149,0.5,-0.726,0.65,0.224], [0.446,0.097,-0.169,0.5,-0.788,0.568,0.238], [0.48,0.07,-0.194,0.5,-0.848,0.454,0.274], [0.515,0.042,-0.21,0.5,-0.898,0.306,0.316], [0.55,0.017,-0.215,0.5,-0.926,0.139,0.351], [0.584,-0.005,-0.225,0.5,-0.925,-0.004,0.38], [0.619,-0.026,-0.23,0.5,-0.905,-0.118,0.409], [0.653,-0.025,-0.238,0.5,-0.886,-0.107,0.451], [0.688,-0.016,-0.245,0.5,-0.86,-0.029,0.509], [0.723,-0.006,-0.252,0.5,-0.831,0.067,0.553], [0.757,0.027,-0.254,0.5,-0.789,0.197,0.581], [0.792,0.059,-0.257,0.5,-0.722,0.346,0.599], [0.826,0.089,-0.239,0.5,-0.659,0.471,0.586], [0.861,0.13,-0.225,0.5,-0.593,0.6,0.536], [0.895,0.168,-0.208,0.5,-0.529,0.724,0.442], [0.93,0.197,-0.189,0.5,-0.477,0.826,0.3], [1,0.25,-0.34,0.42,-0.36,0.92,0.16]];
MOVES.slashR.fpwX['@H'] = {"lim":3,"roll":0,"from":[0.08,0.24],"fe":[-0.75,-0.65,0.1],"ls":1};
MOVES.slashL.fpw.sword = [[0,0.25,-0.34,0.42,-0.36,0.92,0.16], [0.1,0.023,-0.168,0.5,-0.295,0.907,0.3], [0.135,-0.051,-0.14,0.5,-0.262,0.877,0.402], [0.169,-0.16,-0.099,0.5,-0.204,0.812,0.547], [0.204,-0.246,-0.111,0.5,-0.148,0.75,0.645], [0.238,-0.257,-0.078,0.5,-0.085,0.73,0.678], [0.273,-0.237,-0.079,0.5,0.036,0.774,0.632], [0.307,-0.219,-0.082,0.5,0.2,0.806,0.557], [0.342,-0.182,-0.1,0.5,0.412,0.797,0.441], [0.377,-0.151,-0.11,0.5,0.573,0.739,0.355], [0.411,-0.11,-0.133,0.5,0.695,0.648,0.313], [0.446,-0.072,-0.149,0.5,0.798,0.523,0.3], [0.48,-0.051,-0.166,0.5,0.885,0.344,0.313], [0.515,-0.013,-0.188,0.5,0.929,0.134,0.345], [0.55,0.008,-0.195,0.5,0.917,-0.07,0.392], [0.584,0.01,-0.201,0.5,0.876,-0.207,0.436], [0.619,0.018,-0.205,0.5,0.827,-0.308,0.471], [0.653,0.015,-0.211,0.5,0.793,-0.298,0.531], [0.688,0.039,-0.227,0.5,0.744,-0.087,0.663], [0.723,0.061,-0.236,0.5,0.645,0.13,0.753], [0.757,0.09,-0.24,0.5,0.538,0.312,0.783], [0.792,0.116,-0.242,0.5,0.381,0.465,0.799], [0.826,0.155,-0.219,0.5,0.226,0.597,0.77], [0.861,0.175,-0.209,0.5,0.033,0.745,0.666], [0.895,0.194,-0.196,0.5,-0.152,0.84,0.521], [0.93,0.208,-0.182,0.5,-0.289,0.891,0.35], [1,0.25,-0.34,0.42,-0.36,0.92,0.16]];
MOVES.slashL.fpwX.sword = {"lim":3,"roll":0,"from":[0.08,0.24],"ls":1,"fe":[0.4,-0.37,0.84]};
MOVES.slashL.fpw.katana = [[0,0.25,-0.34,0.42,-0.36,0.92,0.16], [0.1,0.023,-0.168,0.5,-0.295,0.907,0.3], [0.135,-0.051,-0.14,0.5,-0.262,0.877,0.402], [0.169,-0.16,-0.099,0.5,-0.204,0.812,0.547], [0.204,-0.245,-0.123,0.5,-0.148,0.75,0.645], [0.238,-0.267,-0.079,0.5,-0.085,0.73,0.678], [0.273,-0.239,-0.078,0.5,0.036,0.774,0.632], [0.307,-0.21,-0.08,0.5,0.2,0.806,0.557], [0.342,-0.169,-0.103,0.5,0.412,0.797,0.441], [0.377,-0.144,-0.107,0.5,0.573,0.739,0.355], [0.411,-0.104,-0.133,0.5,0.695,0.648,0.313], [0.446,-0.069,-0.151,0.5,0.798,0.523,0.3], [0.48,-0.042,-0.172,0.5,0.885,0.344,0.313], [0.515,-0.012,-0.188,0.5,0.929,0.134,0.345], [0.55,0.015,-0.194,0.5,0.917,-0.07,0.392], [0.584,0.018,-0.196,0.5,0.876,-0.207,0.436], [0.619,0.018,-0.201,0.5,0.827,-0.308,0.471], [0.653,0.014,-0.21,0.5,0.793,-0.298,0.531], [0.688,0.034,-0.223,0.5,0.744,-0.087,0.663], [0.723,0.05,-0.235,0.5,0.645,0.13,0.753], [0.757,0.081,-0.239,0.5,0.538,0.312,0.783], [0.792,0.107,-0.247,0.5,0.381,0.465,0.799], [0.826,0.155,-0.219,0.5,0.226,0.597,0.77], [0.861,0.175,-0.209,0.5,0.033,0.745,0.666], [0.895,0.194,-0.196,0.5,-0.152,0.84,0.521], [0.93,0.208,-0.182,0.5,-0.289,0.891,0.35], [1,0.25,-0.34,0.42,-0.36,0.92,0.16]];
MOVES.slashL.fpwX.katana = {"lim":3,"roll":0,"from":[0.03,0.3],"ls":1,"fe":[0.4,-0.37,0.84]}; /* (the wrist is freed over more frames: the blade popped 27.8 degrees at frame 5) */
MOVES.slashL.fpw.machete = [[0,0.25,-0.34,0.42,-0.36,0.92,0.16], [0.1,0.023,-0.168,0.5,-0.295,0.907,0.3], [0.135,-0.051,-0.14,0.5,-0.262,0.877,0.402], [0.169,-0.16,-0.099,0.5,-0.204,0.812,0.547], [0.204,-0.253,-0.129,0.5,-0.148,0.75,0.645], [0.238,-0.268,-0.09,0.5,-0.085,0.73,0.678], [0.273,-0.239,-0.09,0.5,0.036,0.774,0.632], [0.307,-0.21,-0.091,0.5,0.2,0.806,0.557], [0.342,-0.169,-0.111,0.5,0.412,0.797,0.441], [0.377,-0.148,-0.118,0.5,0.573,0.739,0.355], [0.411,-0.113,-0.135,0.5,0.695,0.648,0.313], [0.446,-0.074,-0.153,0.5,0.798,0.523,0.3], [0.48,-0.051,-0.172,0.5,0.885,0.344,0.313], [0.515,-0.022,-0.183,0.5,0.929,0.134,0.345], [0.55,0.005,-0.187,0.5,0.917,-0.07,0.392], [0.584,0.009,-0.19,0.5,0.876,-0.207,0.436], [0.619,0.009,-0.196,0.5,0.827,-0.308,0.471], [0.653,0.008,-0.204,0.5,0.793,-0.298,0.531], [0.688,0.029,-0.219,0.5,0.744,-0.087,0.663], [0.723,0.035,-0.235,0.5,0.645,0.13,0.753], [0.757,0.074,-0.239,0.5,0.538,0.312,0.783], [0.792,0.107,-0.245,0.5,0.381,0.465,0.799], [0.826,0.155,-0.219,0.5,0.226,0.597,0.77], [0.861,0.175,-0.209,0.5,0.033,0.745,0.666], [0.895,0.194,-0.196,0.5,-0.152,0.84,0.521], [0.93,0.208,-0.182,0.5,-0.289,0.891,0.35], [1,0.25,-0.34,0.42,-0.36,0.92,0.16]];
MOVES.slashL.fpwX.machete = {"lim":3,"roll":0,"from":[0.08,0.24],"ls":1,"fe":[0.4,-0.37,0.84]};
MOVES.overhead.fp = [[0,0.25,-0.34,0.42,-0.2,0.8,0.56], [0.1,0.184,0.107,0.61,-0.168,0.954,0.25], [0.15,0.18,0.067,0.61,-0.351,0.869,0.35], [0.2,0.208,0.061,0.62,-0.47,0.695,0.544], [0.235,0.201,0.065,0.62,-0.493,0.54,0.682], [0.27,0.2,0.066,0.62,-0.465,0.359,0.809], [0.297,0.195,0.038,0.62,-0.427,0.207,0.88], [0.325,0.197,0.019,0.62,-0.477,0.057,0.877], [0.353,0.188,-0.002,0.62,-0.562,-0.089,0.823], [0.38,0.177,-0.032,0.62,-0.629,-0.226,0.744], [0.41,0.17,-0.074,0.62,-0.681,-0.371,0.631], [0.44,0.168,-0.112,0.62,-0.721,-0.537,0.438], [0.47,0.162,-0.145,0.62,-0.759,-0.532,0.376], [0.5,0.148,-0.208,0.62,-0.792,-0.524,0.313], [0.527,0.15,-0.182,0.62,-0.819,-0.514,0.254], [0.553,0.149,-0.205,0.62,-0.811,-0.529,0.25], [0.58,0.147,-0.206,0.62,-0.799,-0.547,0.25], [0.61,0.162,-0.243,0.62,-0.767,-0.574,0.288], [0.64,0.163,-0.267,0.62,-0.689,-0.532,0.491], [0.67,0.179,-0.299,0.62,-0.619,-0.411,0.669], [0.7,0.173,-0.317,0.62,-0.518,-0.269,0.812], [0.73,0.178,-0.351,0.62,-0.39,-0.112,0.914], [0.762,0.191,-0.338,0.62,-0.297,0.078,0.952], [0.795,0.194,-0.332,0.62,-0.345,0.313,0.885], [0.828,0.179,-0.327,0.62,-0.372,0.528,0.763], [0.86,0.136,-0.316,0.61,-0.376,0.706,0.6], [1,0.25,-0.34,0.42,-0.2,0.8,0.56]];
MOVES.overhead.fpH = [[0,0.25,-0.34,0.42,-0.2,0.8,0.56], [0.1,0.23,0.028,0.61,-0.168,0.954,0.25], [0.15,0.209,0.069,0.61,-0.351,0.869,0.35], [0.2,0.213,0.059,0.62,-0.47,0.695,0.544], [0.235,0.221,0.044,0.62,-0.493,0.54,0.682], [0.27,0.232,0.034,0.62,-0.465,0.359,0.809], [0.297,0.233,0.003,0.62,-0.427,0.207,0.88], [0.325,0.238,-0.027,0.62,-0.477,0.057,0.877], [0.353,0.237,-0.054,0.62,-0.562,-0.089,0.823], [0.38,0.238,-0.075,0.62,-0.629,-0.226,0.744], [0.41,0.222,-0.117,0.62,-0.681,-0.371,0.631], [0.44,0.203,-0.142,0.62,-0.721,-0.537,0.438], [0.47,0.186,-0.173,0.62,-0.759,-0.532,0.376], [0.5,0.168,-0.206,0.62,-0.792,-0.524,0.313], [0.527,0.17,-0.212,0.62,-0.819,-0.514,0.254], [0.553,0.169,-0.216,0.62,-0.811,-0.529,0.25], [0.58,0.163,-0.228,0.62,-0.799,-0.547,0.25], [0.61,0.169,-0.239,0.62,-0.767,-0.574,0.288], [0.64,0.187,-0.264,0.62,-0.689,-0.532,0.491], [0.67,0.207,-0.299,0.62,-0.619,-0.411,0.669], [0.7,0.212,-0.322,0.62,-0.518,-0.269,0.812], [0.73,0.209,-0.349,0.62,-0.39,-0.112,0.914], [0.762,0.218,-0.34,0.62,-0.297,0.078,0.952], [0.795,0.216,-0.336,0.62,-0.345,0.313,0.885], [0.828,0.195,-0.336,0.62,-0.372,0.528,0.763], [0.86,0.188,-0.338,0.61,-0.376,0.706,0.6], [1,0.25,-0.34,0.42,-0.2,0.8,0.56]];
/* Critic review 6: the overhead must read as one. The tip stands at the top middle of the view (about 50% across, 10-17% down), comes down a line
   within 25 degrees of upright to the target's head and chest, and the weapon stays long on the screen (33-44% of the view's width; it shrank to a
   stub pointing away). The hands stay low on the right (hilt about 74% across, 85% down), so no arm is in the middle of the view and both hands
   of a two-hander show. The blade itself lies on a 30-45 degree diagonal through the cut (Nutty's rule: cuts are diagonal). Worked out from the
   camera (70 degree view) and checked with tools/look armcov.js. */
{ const R = [0, 0.25, -0.34, 0.42, -0.2, 0.8, 0.56];
  MOVES.overhead.fp = [R, [0.14, 0.27, -0.24, 0.5, -0.35, 0.85, 0.38], [0.26, 0.274, -0.224, 0.5, -0.40, 0.88, 0.25], [0.36, 0.274, -0.224, 0.5, -0.40, 0.76, 0.5], [0.46, 0.274, -0.23, 0.5, -0.44, 0.53, 0.72], [0.54, 0.27, -0.24, 0.5, -0.52, 0.2, 0.83], [0.64, 0.26, -0.26, 0.5, -0.58, -0.2, 0.79], [0.8, 0.25, -0.3, 0.48, -0.45, 0.3, 0.84], [1, ...R.slice(1)]];
  MOVES.overhead.fpH = [R, [0.14, 0.27, -0.24, 0.5, -0.38, 0.87, 0.3], [0.26, 0.274, -0.224, 0.5, -0.44, 0.89, 0.15], [0.36, 0.274, -0.224, 0.5, -0.44, 0.79, 0.45], [0.46, 0.274, -0.23, 0.5, -0.475, 0.565, 0.68], [0.54, 0.27, -0.24, 0.5, -0.55, 0.22, 0.8], [0.64, 0.26, -0.26, 0.5, -0.62, -0.18, 0.75], [0.8, 0.25, -0.3, 0.48, -0.45, 0.3, 0.84], [1, ...R.slice(1)]]; }
/* Critic review 6: no arm in the middle of the view (30-70% across, 25-80% down), and the weapon on the body at the hit. The slashes' hands crossed
   the view at 60-75% of its height with the blade passing at head height; through the cut they are now carried lower (by d metres at the 0.5 m key
   depth, eased in and out), so the hands cross under the middle and the blade comes through the chest and shoulder. */
{ const sm = (x, a, b) => { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); }, lower = (K, d) => K.map((r) => [r[0], r[1], +(r[2] - d * sm(r[0], 0.1, 0.25) * (1 - sm(r[0], 0.75, 0.93))).toFixed(4), ...r.slice(3)]);
  for (const w of ['sword', 'katana', 'machete']) { MOVES.slashR.fpw[w] = lower(MOVES.slashR.fpw[w], 0.06); MOVES.slashL.fpw[w] = lower(MOVES.slashL.fpw[w], 0.09); }
  MOVES.slashR.fpH = lower(MOVES.slashR.fpH, 0.09); }
MOVES.slashR.fpw.knife = [[0,0.25,-0.34,0.42,-0.2,0.8,0.56], [0.12,0.332,-0.128,0.6,-0.145,0.822,0.55], [0.16,0.36,-0.143,0.6,-0.23,0.765,0.601], [0.2,0.368,-0.153,0.6,-0.311,0.698,0.645], [0.24,0.485,-0.051,0.6,-0.389,0.622,0.68], [0.28,0.396,-0.092,0.6,-0.427,0.57,0.702], [0.32,0.385,-0.086,0.6,-0.464,0.516,0.72], [0.36,0.287,-0.08,0.6,-0.45,0.481,0.752], [0.4,0.211,-0.082,0.6,-0.528,0.394,0.752], [0.44,0.133,-0.089,0.6,-0.582,0.289,0.76], [0.48,0.042,-0.108,0.6,-0.622,0.207,0.755], [0.52,-0.059,-0.136,0.6,-0.658,0.071,0.75], [0.56,-0.182,-0.189,0.6,-0.53,0.414,0.74], [0.6,-0.235,-0.23,0.6,-0.568,0.397,0.721], [0.64,-0.435,-0.266,0.6,-0.606,0.378,0.7], [0.69,-0.175,-0.305,0.6,-0.535,0.517,0.668], [0.74,-0.128,-0.339,0.6,-0.45,0.643,0.62], [0.78,-0.011,-0.336,0.6,-0.375,0.704,0.602], [0.82,0.017,-0.35,0.6,-0.297,0.759,0.579], [0.86,0.185,-0.36,0.6,-0.216,0.807,0.55], [1,0.25,-0.34,0.42,-0.2,0.8,0.56]];
MOVES.slashL.fpw.knife = [[0,0.25,-0.34,0.42,-0.2,0.8,0.56], [0.12,-0.101,-0.169,0.6,0.073,0.832,0.55], [0.16,-0.075,-0.171,0.6,0.182,0.776,0.605], [0.2,-0.069,-0.175,0.6,0.288,0.705,0.648], [0.24,-0.194,-0.068,0.6,0.389,0.622,0.68], [0.28,-0.15,-0.09,0.6,0.437,0.562,0.702], [0.32,-0.167,-0.07,0.6,0.482,0.499,0.72], [0.36,-0.128,-0.075,0.6,0.543,0.366,0.756], [0.4,-0.112,-0.073,0.6,0.574,0.322,0.753], [0.44,-0.087,-0.089,0.6,0.596,0.257,0.761], [0.48,-0.033,-0.111,0.6,0.611,0.23,0.757], [0.52,0.016,-0.137,0.6,0.641,0.147,0.754], [0.56,0.076,-0.189,0.6,0.548,0.37,0.75], [0.6,0.126,-0.227,0.6,0.533,0.418,0.736], [0.64,0.192,-0.273,0.6,0.516,0.464,0.72], [0.69,0.212,-0.299,0.6,0.423,0.583,0.693], [0.74,0.255,-0.324,0.6,0.321,0.689,0.65], [0.78,0.264,-0.332,0.6,0.169,0.755,0.634], [0.82,0.295,-0.34,0.6,0.012,0.8,0.6], [0.86,0.362,-0.363,0.6,-0.145,0.822,0.55], [1,0.25,-0.34,0.42,-0.2,0.8,0.56]];
/* First-person hit phases (critic review 6: "the hit lands before the weapon reaches the body"). Per move and weapon, the phase at which the blade is
   closest to the chest of a target 1.7 m off at the crosshair, measured in the running game with the swing passing through an unstruck target
   (tools: holdkick.js ghost). Only the first-person view uses these (player.js); third person keeps each move's own hit. */
/* (measured after the slashes were lowered and the overheads re-keyed: the middle of the stretch where the blade is within 6% of the view's width of the body's head-to-chest line) */
MOVES.slashR.fpHit = { sword: 0.42, katana: 0.44, machete: 0.44, knife: 0.5, lucille: 0.39, fireaxe: 0.37, warhammer: 0.35, sledge: 0.31 };
MOVES.slashL.fpHit = { sword: 0.43, katana: 0.44, machete: 0.44, knife: 0.5, lucille: 0.43 };
MOVES.overhead.fpHit = { sword: 0.6, katana: 0.56, machete: 0.6, lucille: 0.49, fireaxe: 0.43, warhammer: 0.44, sledge: 0.45 };
const fpOf = (src, remap) => ({ fe: FPK[src].fe, fp: (FPK[src].fpOld || FPK[src].fp).map((r) => [remap ? remap(r[0]) : r[0], ...r.slice(1)]), cam: FPK[src].cam.map((r) => [remap ? remap(r[0]) : r[0], ...r.slice(1)]) });
Object.assign(MOVES.lash, fpOf('overhead')); /* (the whip keeps the old overhead keys, fpOld: its crack has no free wrist) */ Object.assign(MOVES.sidelash, fpOf('slashR')); /* (the chainsaw keeps its own first-person view: its body is too big to be drawn back across the screen like a blade) */ /* the fencing lunge is seen through the same first-person thrust */
export function sampleFP(mv, t, out = {}, hold = '', wid = '') { const k = (wid && mv.fpw && mv.fpw[wid]) || (hold && mv['fp' + hold]) || mv.fp; /* (a move may carry its own path for a hold: fp1 for a one-handed weapon, where the single wrist turns the blade differently from two fists on a hilt; fpH for a hafted two-hander (bat, axe), its lower hand at the butt and the upper one up the shaft; fpw[weapon id] for one weapon whose own grip and length want their own path) */ out.x = mono(k, 1, t); out.y = mono(k, 2, t); out.z = mono(k, 3, t); out.bx = mono(k, 4, t); out.by = mono(k, 5, t); out.bz = mono(k, 6, t); return out; }
export function sampleCam(mv, t, out = {}) { const k = mv.cam; if (!k) { out.yaw = out.pitch = out.roll = 0; return out; } out.yaw = mono(k, 1, t); out.pitch = mono(k, 2, t); out.roll = mono(k, 3, t); return out; }
// Which moves each melee weapon uses, in order (they alternate, attack after attack).
// Researched against how each weapon is really used:
export const WEAPON_MOVES = {
  /* (Nutty 2026-11-24: no more flat horizontal slashes. Chivalry 2's three attacks: the slash, alternating from each shoulder, the overhead
     and the stab.) */
  knife: ['slashR', 'thrust', 'slashL'], // a slashing cut, a stab, the return cut
  sword: ['slashR', 'slashL', 'overhead'], // longsword: diagonal from the right, diagonal back from the left, then the overhead
  katana: ['slashR', 'slashL', 'overhead'], // kesa-giri, gyaku kesa-giri, then the overhead cut (shomen)
  machete: ['slashR', 'slashL', 'overhead'], // hacking diagonals, then a chop from above
  spear: ['thrust', 'thrust', 'slashR'], // two thrusts, then the blade swung down across
  axe: ['overhead', 'slashR', 'slashL'], // a one-handed axe: overhead chop, then hacks from each side
  fireaxe: ['overhead', 'slashR'], // a two-handed felling chop, then a diagonal chop
  warhammer: ['overhead', 'slashR'], // a crushing overhead blow, then a diagonal smash
  sledge: ['overhead', 'slashR'], // a demolition slam from overhead, then a heavy diagonal swing
  lucille: ['slashR', 'overhead', 'slashL'], // a bat swung down from over the shoulder, a clubbing overhead, then the backswing
  claws: ['rake', 'rakeL'], // raking slashes: the right arm only, then the left arm only
  bare: ['cross', 'hookL'], // a straight right, then a left hook
  whip: ['lash', 'sidelash'], // the overhead crack, then the sidearm lash
  fencing: ['lunge', 'slashR'], // the classic lunge, then a diagonal slash
  chainsaw: ['saw', 'sawdiag', 'sawrip'], // three attacks in turn: drive the bar straight in, a diagonal slash down, then a level rip across (hold the attack and it keeps going)
};
// Sword-and-shield sets (and any new one-handed sword) slash, then stab past the shield's rim.
/* Nutty 2026-11-19: the stab belongs to the raised shield only. Shield down: a forehand cut, then a backhand cut. Shield up (blocking): the
   attack is always the straight thrust past the shield's rim (player.js melee picks move 2). */
export const SHIELD_MOVES = ['slashR', 'slashL', 'sthrust'];
// Any future melee weapon that isn't listed: forehand, then backhand.
export const DEFAULT_MOVES = ['slashR', 'slashL'];

for (const k in MOVES) MOVES[k].nm = k; /* (each move knows its own name: characters.js picks the actor's clip by it) */
export function movesFor(wp) {
  if (!wp) return DEFAULT_MOVES;
  if (WEAPON_MOVES[wp.id]) return WEAPON_MOVES[wp.id];
  if (wp.shield) return SHIELD_MOVES;
  if (wp.fist) return WEAPON_MOVES.claws;
  return DEFAULT_MOVES;
}
export const moveOf = (wp, i) => { const l = movesFor(wp), n = l.length; return MOVES[l[(((i | 0) % n) + n) % n]]; };

const sm = (x) => x * x * (3 - 2 * x);
// The weapon's place along a move at phase t (0..1): { az, el, r }.
// Monotone cubic through the keys (Fritsch-Carlson): smooth, never overshooting a key, and only stopping where the keys say so.
function mono(k, c, t) {
  const n = k.length;
  if (t <= k[0][0]) return k[0][c];
  if (t >= k[n - 1][0]) return k[n - 1][c];
  let i = 0;
  while (i < n - 2 && t > k[i + 1][0]) i++;
  const sl = (j) => (k[j + 1][c] - k[j][c]) / Math.max(1e-4, k[j + 1][0] - k[j][0]);
  const tan = (j) => {
    if (j === 0 || j === n - 1) return 0; // starts and ends at rest
    const a = sl(j - 1), b = sl(j);
    if (a * b <= 0) return 0; // a turning point: the weapon (or body) changes direction there
    const w1 = 2 * (k[j + 1][0] - k[j][0]) + (k[j][0] - k[j - 1][0]), w2 = (k[j + 1][0] - k[j][0]) + 2 * (k[j][0] - k[j - 1][0]);
    return (w1 + w2) / (w1 / a + w2 / b);
  };
  const h = k[i + 1][0] - k[i][0], u = Math.min(1, Math.max(0, (t - k[i][0]) / Math.max(1e-4, h))), u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * k[i][c] + (u3 - 2 * u2 + u) * h * tan(i) + (-2 * u3 + 3 * u2) * k[i + 1][c] + (u3 - u2) * h * tan(i + 1);
}
// The body along a V3 move at phase t: { yaw, lean, bend, step } (zeros for older moves).
export function sampleBody(mv, t, out = { yaw: 0, lean: 0, bend: 0, step: 0 }) {
  if (!mv || !mv.b) { out.yaw = out.lean = out.bend = out.step = 0; return out; }
  out.yaw = mono(mv.b, 1, t); out.lean = mono(mv.b, 2, t); out.bend = mono(mv.b, 3, t); out.step = mono(mv.b, 4, t);
  return out;
}
export function samplePose(mv, t, out = { az: 0, el: 0, r: 1 }) {
  const k = mv.k;
  if (mv.v3) { out.az = mono(k, 1, t); out.el = mono(k, 2, t); out.r = mono(k, 3, t); out.tilt = mono(k, 4, t); return out; }
  out.tilt = 0;
  let i = 0;
  while (i < k.length - 2 && t > k[i + 1][0]) i++;
  const a = k[i], b = k[i + 1];
  const u = sm(Math.min(1, Math.max(0, (t - a[0]) / Math.max(1e-4, b[0] - a[0]))));
  out.az = a[1] + (b[1] - a[1]) * u;
  out.el = a[2] + (b[2] - a[2]) * u;
  out.r = a[3] + (b[3] - a[3]) * u;
  if (mv.buck && t > 0.3 && t < 0.85) { out.el += Math.sin(t * 160) * 0.025; out.az += Math.sin(t * 117) * 0.02; } // the saw bucks as it bites
  return out;
}
// The way the strike travels (in the same az/el terms), used to point the edge forward through the cut.
export function strikeDir(mv) {
  if (mv._dir) return mv._dir;
  const k = mv.k, sk = mv.sk || [1, 2], a = k[sk[0]], b = k[sk[1]];
  mv._dir = { daz: b[1] - a[1], del: b[2] - a[2] };
  return mv._dir;
}
// How a move changes the hit itself.
export function hitShape(mv, wp) {
  if (mv.type === 'thrust') return { arc: Math.min(wp.arc, 40) * (mv.arcK || 1), reach: mv.reachK || 1.2, dmg: mv.dmgK || 1.15 };
  if (mv.type === 'chop') return { arc: wp.arc * 0.6, reach: 1, dmg: 1.15 };
  return { arc: wp.arc, reach: 1, dmg: 1 };
}
