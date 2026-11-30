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
    [[0, 0, 0, 0, 0], [0.24, -0.2, -0.32, 0.04, 0.15], [0.36, -0.05, 0.1, 0, 0.8], [0.47, 0.04, 0.5, 0, 1.15], [0.66, 0.05, 0.55, 0, 1], [1, 0, 0.02, 0, 0]], { hit: 0.41 }),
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
    fp: [[0,0.25,-0.34,0.42,-0.2,0.8,0.56], [0.16,0.2,0.02,0.38,-0.35,0.9,0.25], [0.26,0.22,-0.04,0.42,-0.6,0.6,0.5], [0.33,0.18,-0.08,0.46,-0.7,0.25,0.65], [0.4,0.1,-0.16,0.52,-0.45,-0.35,0.82], [0.47,0.07,-0.18,0.5,-0.5,-0.6,0.6], [0.6,0.06,-0.12,0.45,-0.6,-0.8,0.0], [0.68,0.1,-0.16,0.44,-0.6,-0.75,0.05], [0.82,0.18,-0.26,0.42,-0.35,0.05,0.93], [1,0.25,-0.34,0.42,-0.2,0.8,0.56]],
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
Object.assign(MOVES.overhead, { fpH: [[0,0.25,-0.34,0.42,-0.2,0.8,0.56], [0.16,0.2,0.02,0.38,-0.35,0.9,0.25], [0.26,0.22,0.06,0.38,-0.45,0.85,0.2], [0.33,0.18,-0.04,0.46,-0.6,0.3,0.75], [0.4,0.1,-0.16,0.52,-0.45,-0.35,0.82], [0.47,0.07,-0.18,0.5,-0.5,-0.6,0.6], [0.6,0.06,0.0,0.45,-0.7,-0.5,0.4], [0.68,0.1,-0.07,0.44,-0.6,-0.5,0.6], [0.82,0.18,-0.26,0.42,-0.35,0.05,0.93], [1,0.25,-0.34,0.42,-0.2,0.8,0.56]] });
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
const fpOf = (src, remap) => ({ fe: FPK[src].fe, fp: FPK[src].fp.map((r) => [remap ? remap(r[0]) : r[0], ...r.slice(1)]), cam: FPK[src].cam.map((r) => [remap ? remap(r[0]) : r[0], ...r.slice(1)]) });
Object.assign(MOVES.lash, fpOf('overhead')); Object.assign(MOVES.sidelash, fpOf('slashR')); /* (the chainsaw keeps its own first-person view: its body is too big to be drawn back across the screen like a blade) */ /* the fencing lunge is seen through the same first-person thrust */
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
