# The Perfect Run, build v149: movement and combat animation review

Reviewer role: former animation and movement lead (first-person parkour and melee, Dying Light series). Internal studio review, no softening. Same reviewer and same standard as the v148 review (`../critic-v148/review.md`).

Material judged: the five v149 sheets in this folder, compared with the v148 sheets, the owner's Dying Light reference (`fp-reference/frames-1.jpg` to `frames-9.jpg`) and the 22 rules in the v148 STRICT prompt. I also used the developer's in-engine measurements: sword 33 frames (wind-up 0-10, strike 10-18, recovery 18-33), axe 54 frames, 5 degrees of camera roll, a wrist limiter at about 24 degrees, 132 fps at Ultra on an RTX 3060 laptop, corpses lie for 2 s and then sink, flyer legs fold 89-108 degrees, and trails fade within 0.24 s. Per the owner, the axe is one-handed by design, so rule 8 is not applied to it. No knife, two-hander, firing pistol or hip-fire recoil was filmed.

Positions are given as fractions of a panel (x from the left, y from the top). "R-L" is the right-to-left swing and "L-R" is the left-to-right swing in `fp-sword-swings.jpg`.

## Scores

| Area | v148 | **v149** |
|---|---|---|
| **Overall movement, physics and fluidity** | 1.9 | **2.2** |
| First-person melee | 1.4 | **2.3** |
| First-person guns and hands | 1.5 | **1.9** |
| Third-person locomotion | 2.0 | **2.3** |
| Third-person combat animation | 1.7 | **1.8** |
| Hit reactions and deaths | 3.0 | **3.0** |
| Flying enemies | 2.0 | **1.8** |

The overall score still leans toward first person, because that is the owner's target. It is a real step up from v148, though not a big one. The biggest v148 faults (the vertical blade at screen centre, no camera roll, a recovery that stalls, open-claw fists, a pistol seen edge-on as a bar) are fixed or halfway fixed. But collapsed trail streaks are still there, now in a different place, and first-person weapons still turn their pommels toward the camera. The flyers picked up a new and very visible clipping fault: wings now cover their heads.

## Sub-score review

**First-person melee: 2.3 (was 1.4).** This is the clearest improvement. In `fp-sword-swings.jpg` the R-L strike frames 13 and 15 hold the blade at about 45 to 50 degrees, tip in the upper right. The L-R strike frames 15 and 18 lie at about 40 degrees. No strike frame stands the blade upright at screen centre the way v148 swings row 1 frame 2 did. The camera now rolls with the swing. In R-L frames 13 to 18 the horizon drops to the right, and in L-R frames 13 to 18 it rises to the right. That fits the measured 5 degrees and finally gives the swing some body. The R-L recovery comes home: frame 33 puts the grip at about (0.68, 0.85), the blade clear of the crosshair, matching `sword_at_rest`. The timing is close to spec (10 / 8 / 15 frames). What still fails, in order of how much it hurts:
1. The weapon disappears during the wind-up. R-L frame 6, L-R frame 6, overhead frame 8 and axe frame 12 show no weapon at all, only a sleeve corner in the top right. Dying Light pulls the arm to the edge of the screen (`frames-4.jpg`, `frames-5.jpg`), so the player reads the coil. Here the player sees empty grass, and then the sword is suddenly mid-swing.
2. The pommel still points at the camera. In R-L frame 18 the blade has foreshortened to about 26% of screen height, pointing into the screen, and the gold pommel is the biggest weapon shape. In overhead frames 15, 18 and 22 and in axe frames 29 and 36 the grip is seen end-on, with the pommel or steel cap leading. L-R frame 13 shows the blade at roughly 90 degrees to the forearm on screen, which reads as a kink whatever the limiter says. A 24-degree limit is also over the 15-degree side-to-side budget, if that is the axis it limits.
3. The forearm is small. At the middle of the strike (frames 13 and 15) the forearm and hand cover about 4 to 8% of the frame. In the reference they cover a third. There is no motion blur or smear on any strike frame, so even the fast frames look posed.
4. The overhead is not really an overhead. Overhead frame 13 is almost the same pose as R-L frame 13 (blade up and to the right). The chop then drops down the right side instead of coming over the top and down the centre line.
5. The axe frame nearest the strike (25) lies close to horizontal with the head pointing right at y 0.63. That is the same failure as v148 row 3. It only points down by frame 29.

**First-person guns and hands: 1.9 (was 1.5).** The hip pistol (`third-person-and-pistol.jpg`, panel 1) now reads as a pistol. It is seen from the side and above, with a distinct slide top and a white rear-sight dot, the fingers are wrapped on the grip, and it sits at x 0.58 to 0.75, y 0.68 to 1.0. The trigger finger still cannot be picked out. The aimed pistol (`fp-overhead-axe-fists-pistol.jpg`, `pistol_aimed`) is still unacceptable. It is a dark vertical slab seen from directly behind, rolled about 90 degrees, with no readable slide. Its top sits around y 0.60, about 10% of screen height below the crosshair. Worse, the hand is a flat open palm laid along the side of the gun with the fingers straight, not gripping it. The fists (`fists_at_rest`) have moved from the v148 open claws toward a fist. The left hand reads as a closed lump, but the right hand is still a half-curled claw with separate fingertips showing, and the knuckles face left, not forward. `punch_frame_8` extends the arm properly toward the target, but the fist at the end is a small, unreadable knob.

**Third-person locomotion: 2.3 (was 2.0).** The idles (`third_person_sword_idle`, `third_person_pistol_idle`) now stand with the feet about 1.1 shoulder widths apart, a clear change from `stance.jpg`. But the knees are still almost locked (about 5 degrees), the hips are centred, and the two idles share the same lower body. The run (`third_person_run`) now has arm swing: the rear arm is bent at about 90 degrees and pumping, and the hands are no longer both tucked at the chest. That fixes the worst of v148. The sword arm, though, is held out stiff and nearly straight, with the blade lanced forward horizontally at waist height, which no runner does. In `third_person_run_other_stride` both hands cluster in front of the torso, one at the chest and one at the hip. The weapon no longer passes through the legs, which is good.

**Third-person combat: 1.8 (was 1.7).** Very little changed. In `third_person_sword_strike` the arm is still thrown straight out at shoulder height, with the blade about 10 to 15 degrees from horizontal. That is the flat slash the rules ban. The follow-through now ends low across the body, so it no longer repeats the strike frame. That is the one real fix. The torso faces the camera almost the same way in both frames, so the shoulder turn is well under 30 degrees. No wind-up frame was filmed. `third_person_punch` is again a cocked arm at the chest: the lead arm is bent at about 100 degrees, the arm is not extended, and there is no step. `third_person_axe_chop` is acceptable as a one-handed chop, with the head down, the off arm thrown back and a slight forward lean. Its wind-up was not filmed.

**Deaths: 3.0 (unchanged).** Some of v148's faults are fixed and some new ones have appeared. The headshot (`deaths.jpg`, row 1, 0.3 s) now buckles at the knees as it falls back, so the rigid plank is gone. The body shot (row 4, 0.5 s) collapses into a natural seated fall, the best physical moment on the sheet. No corpse pops back up: in every row the last frames (1.8, 2.5 and 3.0 s) are identical. But "resetting bones every frame" has swapped the sit-ups for a freeze, and the frozen poses are ones no limp body can hold. The headshot corpse stays reclined at about 35 degrees, head and shoulders up with nothing under its back, from 0.5 s to 3.0 s. The leg-shot corpse holds one leg pointing straight up in the air for 2.5 s. The thrust corpse holds a forearm raised from 1.1 s to 3.0 s. The shotgun and two-hander launches (0.3 s) fly as rigid T-poses with locked knees and arms straight out, not as flailing bodies. The thrust reaction frames at 0.12, 0.3 and 0.5 s are nearly identical, so it stalls before falling. The capture also loses the body in four rows (leg shot, side slash, overhead chop, two-hander): from 0.5 s or 0.75 s on, the torso falls outside its column and is cut off at the cell edge, so the torso and ground contact cannot be checked there. The 2 s lie-then-sink cannot be seen on this sheet. The directional readability that earned the 3.0 is still intact.

**Flyers: 1.8 (was 2.0).** The legs now tuck (all four fold the knees, roughly matching the measured 89 to 108 degrees, though most of that range is still over the 90-degree limit). The Gloomwing's body rises as the wing comes down (frames 1 to 4) and drops as it rises again (frames 6 to 8), which is the right phase. But all four flyers now share one body: a kneeling crawl pitched about 45 degrees nose-down, arms hanging, shins folded up behind. That body pitch holds constant in every frame, so the one-template problem from v148 has got worse, not better. Wing clipping is now worse than in v148, because wings cover heads. Skyhunter frames 6 to 8: the grey wing sits over the skull, which disappears. Surgeon frames 4 to 6: the moth wings swallow his head. Wasp frames 2, 3, 4 and 8: a wing sweeps forward over the head, which no insect does. Smearing remains: Skyhunter frame 5 is a fan of thin white streaks, and the Surgeon's wings have sawtooth, stretched edges (frames 2, 5 and 6). They are still flat cards. The size of the bob is wrong in both directions. The Surgeon's head drops about 60 px, roughly 40% of body height, while the Wasp's barely moves. The Skyhunter sinks while its wings beat down, which is the wrong phase. The Gloomwing's wing tips are cut off by the top of the cell in frames 1 to 3, 7 and 8.

## Rule table

| # | Rule | Verdict | Evidence |
|---|---|---|---|
| 1 | Diagonal strike path | PARTIAL | R-L 13/15 at about 45 degrees and L-R 15/18 at about 40 degrees, with no vertical blade at centre; but R-L 18 flattens to about 15-20 degrees and foreshortens, and the L-R tip rises from lower left (frame 13) to upper left (frame 15) before it descends. |
| 2 | Overhead/axe end low, not sideways | PARTIAL | Overhead 18/22 and axe 29/36 point down below y 0.75; axe 25 lies near-horizontal pointing right with the head at y 0.63. |
| 3 | Blade never points at camera | FAIL | R-L 18: blade about 26% of screen height, pommel the biggest weapon shape; overhead 15-22 and axe 29/36 seen pommel-first; L-R 13 reads as a wrist kink; a 24-degree limiter is over the 15-degree side-to-side limit. |
| 4 | Timing by frame count | PARTIAL | Measured 10 / 8 / 15: the strike is 1 frame over 5-7. Axe 54 frames is over the heavy maximum (about 49). The strips mark no phase boundaries. |
| 5 | Recovery returns to rest | PARTIAL | R-L 33 matches the rest pose (grip about (0.68, 0.85), crosshair clear); the L-R, overhead and axe strips stop before rest; only 2 of 15 recovery frames are sampled. |
| 6 | Camera joins the swing | PASS | Horizon visibly tilts in opposite directions in R-L 13-18 and L-R 13-18, matching the measured 5 degrees with a return to 0. The required horizon overlay with a printed angle was still not drawn. |
| 7 | Forearm fills the strike | FAIL | Forearm and hand cover about 4-8% of the frame at R-L/L-R 13-15 (needs 15% or more); the wind-up frames show no arm at all. |
| 8 | Two-handed weapons use two hands | NOT SHOWN | The axe is exempt by owner decision; no two-hander was filmed. |
| 9 | Trails attach to weapon, no streak | FAIL | Thin streaks in overhead 15/18/22, axe 25/29 and L-R 15; trail detached from the tip in R-L 18 (upper left of the blade) and L-R 18 (follows the hilt, not the tip). |
| 10 | Aimed pistol reads as pistol | FAIL | `pistol_aimed`: a vertical slab seen from behind, rolled about 90 degrees, top about 10% below the crosshair, flat open hand. |
| 11 | Hip pistol detail | PARTIAL | Slide top and rear sight distinct, position in range; the index finger on the trigger cannot be seen. |
| 12 | Fists closed | PARTIAL | Left fist reads closed; the right is still a half-curled claw with fingertips separated and knuckles facing left. |
| 13 | Idle stance | PARTIAL | Feet now about 1.1 shoulder widths (a clear change from `stance.jpg`); knees about 5 degrees, hips centred, pose symmetrical. |
| 14 | Run arm swing | PARTIAL | Rear arm pumps at about 90 degrees and the weapon is clear of the legs; the sword arm is held out straight with the blade lanced forward; both hands sit in front of the torso in `run_other_stride`. |
| 15 | Third-person sword swing | FAIL | Strike blade about 10-15 degrees from horizontal at shoulder height; shoulder turn well under 30 degrees; no wind-up frame. The follow-through no longer repeats the strike. |
| 16 | Axe and punch | FAIL | Punch: arm not extended (elbow about 100 degrees), no step, little hip turn. The axe's two-hand clause is exempt; axe wind-up not filmed; no axe trail visible. |
| 17 | No plank falls | PARTIAL | Headshot 0.3 s and side slash 0.5 s now bend the knees; shotgun and two-hander 0.3 s launch as locked-knee rigid T-poses. |
| 18 | Corpses settle and stay down | PARTIAL | Last three frames identical in every row and no pop-ups; but the frozen poses hold a leg straight up (leg shot), a raised forearm (thrust) and a propped 35-degree torso (headshot). |
| 19 | No crumpled balls, no floating | FAIL | Headshot torso held about 35 degrees off the ground with no support from 0.5-3.0 s; in leg shot, side slash, overhead and two-hander the torso leaves its cell, so the 70% torso check fails as filmed. |
| 20 | Flyers: no clipping or smearing | FAIL | Wing over the head: Skyhunter 6-8, Surgeon 4-6, Wasp 2-4 and 8. Streaked feathers in Skyhunter 5; sawtooth wing edges on Surgeon 2/5/6. |
| 21 | Wings drive the body | FAIL | Gloomwing phase is right, but the Surgeon bobs about 40% of body height, the Wasp about 0, and the Skyhunter sinks on the downstroke; no head-y printout; mirroring cannot be checked side-on. |
| 22 | Distinct flight | FAIL | Legs tuck, but measured 89-108 degrees (mostly over 90). All four share the same constant kneeling-crawl body pitch, so the curves match within 10 degrees; no pitch chart was supplied. |

**Count: 1 PASS, 10 PARTIAL, 10 FAIL, 1 NOT SHOWN.** By the prompt's own rule, any FAIL blocks shipping.

Proof still missing from the v148 checklist: phase markers and a rule-of-thirds grid on the strips, a horizon overlay with printed angles, the matching reference frame beside each first-person strip, knife, two-hander and firing-pistol strips, the third-person sword wind-up, a head-y printout and pitch chart for the flyers, and death cells wide enough to hold the whole body.

## Top 5 remaining fixes, in order

1. **Keep the weapon and forearm in frame, big, and never pommel-first.**
   - During the wind-up, park the weapon at the opposite edge of the screen with the forearm visible. At least 25% of the blade should be on screen in frames 4 to 10, not off-screen as in R-L 6 and L-R 6.
   - Bring the viewmodel closer, or use a narrower viewmodel FOV, until the forearm and hand cover 15% or more of the frame at strike frame 14.
   - Aim the blade with shoulder and forearm twist, not the wrist. Clamp the angle between the blade axis and the camera's view direction to at least 45 degrees on every frame, so R-L 18, overhead 15-22 and axe 29/36 stop showing the pommel end-on.
   - Add per-object motion blur or a smear mesh on strike frames 11 to 17.
   - Give the overhead its own path: from above the top-centre of the screen down to the lower centre-right. Do not reuse the start of the R-L swing.
2. **Fix the trail.**
   - Build the ribbon from blade tip and blade base sockets sampled every fixed step, with the leading edge locked to the tip socket.
   - When the swept area per step falls below a threshold (the blade moving along its own axis, as in an overhead or axe chop seen end-on), stop emitting new trail, so a ribbon never collapses into a line.
   - Re-capture overhead 15/18/22, axe 25/29, L-R 15/18 and R-L 18 and show them clean.
3. **Rebuild the aimed pistol and the right fist.**
   - Aimed pistol: three-quarters from behind and above, rolled level, with the slide top and rear sight within 3% of screen height of the crosshair. Close all four fingers around the grip with the thumb on the far side and the index finger on the trigger. No flat palm.
   - Hip pistol: show the trigger finger.
   - Right fist: fingers fully curled behind the knuckle line, thumb across, knuckles facing forward, matching the left fist.
4. **Let ragdolls actually settle before freezing.**
   - Replace the "reset bones every frame" freeze with full ragdoll under gravity, with joint damping and tighter limb joint limits. Freeze or sleep only once every body's speed stays under about 2 cm/s for 0.3 s. No limb may freeze above its parent joint without support (leg-shot leg, thrust forearm, headshot torso).
   - On launches (shotgun, two-hander), release joint stiffness at impact so limbs trail and flail instead of flying as a T-pose.
   - Re-capture all eight deaths with cells wide enough to hold the whole body.
5. **Separate and de-clip the flyers.**
   - Collision: add a keep-out cone around the head and neck that every wing bone is clamped against. Move the wing roots behind the shoulder blades and limit forward sweep, so no wing reaches past the neck. This fixes Wasp 2-4 and 8, Surgeon 4-6 and Skyhunter 6-8.
   - Wing geometry: replace the streaking feather cards (Skyhunter 5) with a hinged feather fan, and fix the stretched sawtooth wing UVs on the Surgeon.
   - Distinct bodies: give each flyer its own body pose and pitch curve. For example: the Gloomwing pitches up on the downstroke, the Wasp stays level with legs dangling and a fast, short beat, the Skyhunter glides with long pauses, and the Surgeon flutters erratically.
   - Bob: tune it to 3-8% of body height, rising on the downstroke for all four (the Skyhunter currently sinks).
   - Proof: print head y and body pitch per frame, as the rules require.

The next item after these five is the third-person sword strike and punch (rules 15 and 16): a 30 to 60 degree descending strike with 30 degrees or more of shoulder turn, a filmed wind-up, and a punch with the arm 80% or more extended, a 25-degree shoulder turn and a half-foot step.

**Verdict:** v149 is the first build where the first-person sword starts to move like a swing rather than a pose. The diagonal path, the camera roll and the return to rest are real wins. It is still not Dying Light: the weapon vanishes at the moment the player should read it, the forearm is too small to carry weight, the pommel keeps turning toward the lens, and trails still collapse into streaks. Fix 1 and 2 above, and first-person melee could reach about 3.
