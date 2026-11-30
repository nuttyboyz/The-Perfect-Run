# The Perfect Run, build v148: movement and combat animation review

Reviewer role: former animation and movement lead (first-person parkour and melee, Dying Light series). Internal studio review, no softening.

Material judged: the six v148 frame sheets in this folder, the owner's Dying Light reference sheets (`fp-reference/frames-1.jpg` to `frames-9.jpg`) and the owner's rules (`fp-reference/first-person-combat-prompt.md`). These are still frames, so this review covers poses, silhouettes, timing you can read from a frame sequence, and readability. It does not cover live frame rate, sound or how the controls feel. Rifles, the bow, knives and two-handers in first person do not appear in any frame, so they are not scored.

## Scores

| Area | Score /5 |
|---|---|
| **Overall movement, physics and fluidity** | **1.9** |
| First-person melee | 1.4 |
| First-person guns and hands | 1.5 |
| Third-person locomotion | 2.0 |
| Third-person combat animation | 1.7 |
| Hit reactions and deaths | 3.0 |
| Flying enemies | 2.0 |

The overall score leans toward first person, because that is the owner's stated target and it is the weakest area.

## Review

**First-person melee is the main problem.** In `first-person-swings.jpg`, row 1 (diagonal slash), frame 2 is labelled the strike, but the sword is standing straight up at screen centre. Dying Light 2 (`frames-4.jpg` and `frames-5.jpg`, Cyber Hands) shows the blade and forearm smeared across the lower half of the screen from one corner toward the other. In frames 3 and 4 the pommel is the biggest and closest object, and the blade lies flat across the lower screen. That reads as a wrist rolled about 90 degrees, breaking owner rule 1. The trail ribbon in frames 3 and 4 sits in the upper left, nowhere near the blade,. Row 2 (overhead chop) ends in frames 3 and 4 with the sword lying sideways, pointing right. Row 3 (battle axe) does the same thing. The axe is a two-handed weapon held in one hand in all four frames, against owner rule 2. It also ends small and dead centre, so it carries no weight. In every row, frames 3 and 4 are almost identical, which means the recovery stalls instead of returning to the lower-right rest position. The horizon and the watchtower stay level in all 12 frames, so the camera never rolls into the swing. Dying Light gets much of its weight from 3 to 6 degrees of camera roll. At the moment of the strike the forearm takes up less than a tenth of the frame. In the reference it takes up a third or more.

**One recurring bug:** a thin, vertical, see-through streak (a trail that has collapsed to a single line) shows up in swings row 2 frames 3 and 4, row 3 frames 3 and 4, and `first-person-hands.jpg` panels 1 and 2, where it runs straight through the aimed pistol.

**Guns and hands.** In `first-person-hands.jpg` panel 1, the hip pistol sits low and right, as in Dying Light 1 (`frames-1.jpg`, row 3). Placement is right, but the pistol is a flat black slab with no visible slide detail or trigger finger. Panel 2 (aimed) turns the gun edge-on, so it shows as a thin black bar sitting over the crosshair. Panel 3 (fists) shows open, claw-like hands with splayed fingers, not closed fists. Alien or not, a punch needs a closed striking shape, as Zeno Clash always gives it.

**Third-person locomotion.** In `third-person.jpg`, row 1 panel 1 the running stride has a good silhouette: long reach and a high back kick. But both hands are tucked at the chest, so there is no arm swing opposite the legs, and the sword hangs from the hip into the back leg. Panel 3 (pistol idle) is bolt upright with locked knees, like a mannequin. In `stance.jpg` the "after" pose differs from "before" only in a slightly narrower stance (feet about 15% closer). The knees are still straight and the pose is still symmetrical. Elden Ring idles keep the knees soft and the weight on one hip.

**Third-person combat.** Row 2, the sword swing, has a decent coiled wind-up (frame 1, knees bent). Frames 2 and 3 then show a flat horizontal slash at shoulder height with the arm stuck straight out. The hips stay square and the follow-through matches the strike frame. The owner's rules ban flat horizontal slashes and Mordhau never ships a swing without a hip turn. Row 3 frame 2 (axe strike) is the best combat pose in the build: forward lean, off arm thrown out, head driven down to the knee. Its trail, though, sweeps far to the right of the character, well beyond the axe's reach. The axe wind-up (frame 1) is straight-legged, and the punch (frame 3) is a cocked arm with no step and no hip turn.

**Deaths are the strongest work.** In `deaths.jpg` each reaction reads in the direction of the hit: the side slash spins the body, the overhead chop drives it face-first, the shotgun launches it. That is close to Dying Light 2's sense of being flung (`frames-7.jpg`, last panel). The faults are physical. The headshot frame 2 falls back as a rigid plank, pivoting at the feet, with no knee buckle. The leg shot frames 4 to 6 collapse into a ball, then pop back up with an arm raised. The side slash frame 6 and the headshot frame 5 sit up after landing. In the thrust row, frame 5 lies horizontal above the floor. The two-hander row, frames 5 and 6, crumples into a compact lump. The ragdolls (physics-driven bodies) have loose joint limits and never settle.

**Flying enemies.** In `flying-mobs.jpg`, all four flyers use the same body-pitch arc: hanging upright in frames 1 to 4, nose-down by frames 6 to 8. One template, four skins. The Surgeon's moth wings are flat cards. In frame 1 a wing passes edge-on straight through his body, and in frame 7 a wing sits in front of his torso. The Skyhunter's wings hold the same raised V for frames 1 to 4, then smear into doubled feather streaks in frames 7 and 8. The Wasp wing cuts through the body in frame 6. Body height barely changes across the wingbeats, so the wings are not lifting anything. Monster Hunter's flyers rise on each downstroke.

**Verdict:** the deaths show the team can get direction and readability right. First-person melee, which is the whole point of the Dying Light comparison, is still posed rather than animated.

---

## STRICT prompt for Claude (developer)

Claude: rework v148's movement and attacks under these rules. They are ordered by impact. Each rule has a pass/fail check that can be judged from a still frame or a frame strip. A rule passes only when every frame cited for it passes. Screen positions are fractions of the width (x, 0 = left) and height (y, 0 = top). Strips are captured from the game's fixed-step clock at **60 frames per second** (each frame 16.7 ms), not from wall-clock time, so frame counts equal timings even in the slow software renderer.

### A. First-person melee (highest impact)

1. **Diagonal strike path.** One-handed sword: right-to-left diagonal down, then left-to-right diagonal down, then overhead. In every strike frame, the blade's long axis is 30 to 60 degrees from horizontal. The blade tip travels from one screen quadrant to the diagonally opposite one. No strike frame has the blade vertical (within 15 degrees) inside x 0.35 to 0.65.
   *Fail check:* any strike frame like v148 swings row 1 frame 2 (vertical blade at centre).
2. **Overhead and axe chops end low and forward, not sideways.** In the final strike frame, the blade or axe head is below y 0.75 and points down and away (tip lower than grip). It never lies horizontal pointing right, as in v148 swings rows 2 and 3, frames 3 and 4.
3. **Blade never points at the camera.** In every frame, the pommel is not the largest weapon part on screen. The blade's visible length is at least 35% of screen height in the strike frames. Wrist bend between forearm and hand stays within 15 degrees side to side and 40 degrees forward or back, with no visible kink.
4. **Timing by frame count (60 fps).** Wind-up 8 to 10 frames (0.13 to 0.17 s). Strike 5 to 7 frames (0.08 to 0.12 s). Recovery 14 to 16 frames (0.23 to 0.27 s). Heavy weapons (axe, two-hander): wind-up 14 to 18 frames, recovery 20 to 24 frames.
   *Check:* each strip is labelled with frame numbers, and its phase boundaries are marked.
5. **Recovery returns to rest.** No two consecutive recovery frames are identical (weapon moves at least 2% of the screen per frame until rest). The last frame matches the idle pose within 3% of the screen: grip centre at x 0.62 to 0.80, y 0.70 to 0.95, and the blade does not cover the crosshair (a 5% box at centre).
6. **Camera joins the swing.** The horizon rolls 3 to 6 degrees in the swing direction during the strike, then returns to 0 within the recovery.
   *Check:* draw a horizon overlay line on every frame and print the measured angle on it. 0 degrees in every strike frame fails, as in all v148 swing rows.
7. **Forearm fills the strike.** In the middle strike frame, the forearm and hand together cover at least 15% of the frame area and enter from a screen edge.
8. **Two-handed weapons use two hands.** The battle axe and all two-handers show both hands on the handle in every frame, about one fist apart (gap of 0.8 to 1.5 hand widths), with the top hand near the head or guard.
9. **Trails attach to the weapon.** The leading edge of the trail is within 2% of the screen from the blade tip in every frame, and the trail is never drawn when the weapon is still. No thin vertical streak appears in any frame of any strip, first or third person.
   *Check:* v148 shows the streak in swings rows 2 and 3, frames 3 and 4, and hands panels 1 and 2. All of these must come back clean.

### B. First-person guns and hands

10. **Aimed pistol reads as a pistol.** The gun is seen three-quarters from behind and above. Slide top and rear sight are visible, and on-screen width is at least 2.5 times the gun's edge thickness. The rear sight sits within 3% of screen height of the crosshair, and the frame does not block the crosshair.
    *Fail check:* the v148 hands panel 2 edge-on bar.
11. **Hip pistol detail.** The index finger is visible on the trigger and the slide outline is distinct from the frame. Position stays as in v148 panel 1 (x 0.60 to 0.75, y 0.65 to 0.95).
12. **Fists are closed.** All four fingers are curled with no fingertip past the knuckle line, and the thumb is across the fingers. Left fist sits at x 0.15 to 0.35 and right fist at x 0.65 to 0.85, both at y 0.65 to 0.90, with knuckles facing forward.
    *Fail check:* v148 panel 3's open claws.

### C. Third person

13. **Idle stance.** Knees bent 10 to 20 degrees, feet 1.0 to 1.2 shoulder widths apart, hips shifted toward one foot (the pose is not mirror-symmetrical). This applies to the sword idle and the pistol idle.
    *Check:* show a before/after pair that clearly differs from `stance.jpg`.
14. **Run arm swing.** In the run's widest-stride frame, the arm opposite the forward leg is forward, with an elbow angle of 70 to 110 degrees. Both hands are never at the chest at once. The sheathed or hip weapon does not pass through either leg in any frame.
15. **Third-person sword swing.** Strike path is 30 to 60 degrees from horizontal, never flat. Shoulders turn at least 30 degrees between the wind-up and follow-through frames. The follow-through frame puts the weapon on the opposite side of the body from the wind-up, and does not repeat the strike frame.
16. **Axe and punch.** The axe uses two hands, and its wind-up bends the knees at least 15 degrees. The axe trail stays within the arm-plus-weapon reach (at most 1.1 times that radius). The punch strike frame shows the arm extended to at least 80%, the shoulders turned at least 25 degrees, and the lead foot moved forward by at least half a foot length.

### D. Hit reactions and deaths (keep the directional design)

17. **No plank falls.** Knees bend at least 20 degrees before the torso passes 45 degrees from vertical (v148 headshot frame 2 fails).
18. **Corpses settle and stay down.** The last 3 frames of every death strip (sampled 0.5 s apart, at least 2.5 s after impact) are identical within 2 pixels. There are no sit-ups or arm pops (v148 headshot frame 5, side slash frame 6, leg shot frame 5 fail).
19. **No crumpled balls, no floating.** The torso's visible length is at least 70% of its standing length in every frame. Once the torso passes horizontal, some body part is touching the ground (v148 leg shot frame 4, two-hander frames 5 and 6, and thrust frame 5 fail).

### E. Flying enemies

20. **No clipping or smearing.** In 16 frames covering one full wingbeat per flyer, no wing passes through the body and no wing shows doubled or streaked geometry (v148 Surgeon frames 1 and 7, Wasp frame 6, Skyhunter frames 7 and 8 fail).
21. **Wings drive the body.** Left and right wings mirror within 15 degrees unless the flyer is turning. The body rises 3 to 8% of its own height during the downstroke and sinks during the upstroke (measure the head's y in each frame and print it).
22. **Distinct flight.** In forward flight, legs tuck (knee angle at most 90 degrees). The four flyers must not share the same body-pitch curve: overlay their per-frame body pitch on one chart, and no two curves may match within 10 degrees across all 16 frames.

### Proof required before anything ships

- Labelled frame strips at 60 fps with frame number and milliseconds on each frame, a rule-of-thirds grid, and the horizon angle printed. Required strips: all three one-handed sword swings, battle axe, one two-hander, knife, fists, and pistol at hip, aimed and firing (first person); run, idle, sword, axe and punch (third person); all eight deaths; all four flyers.
- Each first-person strip placed beside the matching owner reference frame (`frames-1`, `-4`, `-5`, `-7`).
- A table listing rules 1 to 22, each with PASS or FAIL and the frame that proves it. Any FAIL blocks shipping.
- The same v148 views re-captured from the same camera positions, so before and after can be compared frame for frame.
- Confirmation that the existing grip-overlap checks and the 60 fps gate still pass.
- The owner sees the strips and the table before the build goes to the test link.
