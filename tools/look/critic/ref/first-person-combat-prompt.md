# Prompt: First-person weapon grip, swings, hands and hit feel (The Perfect Run)

Reference: five Dying Light clips Nutty sent on 2026-11-29 (pistol handling across DL1, DL2 and The Beast; a legendary sword vs a stick; DL2 "Cyber Hands" machete combat; DL2 cinematic finishers; The Beast takedowns). Frame sheets are next to this file (frames-1.jpg to frames-9.jpg).

---

## The prompt

Rebuild first-person melee and gun handling in The Perfect Run so it reads like Dying Light 2 and The Beast. These are the rules, taken from the reference footage:

### 1. The wrist is never bent like a broken joint
- The forearm and the hand are one straight, solid line for a fist grip. The wrist only moves within a real human range: about 15 degrees side to side, and about 40 degrees forward or back, never more.
- The weapon's angle comes from the **shoulder and elbow**, not the wrist. To aim the blade differently, rotate the whole arm (shoulder roll and forearm twist), and keep the hand locked to the forearm.
- A one-handed blade sits in the fist at roughly a right angle to the forearm, edge forward, like a hammer grip. The blade never points back at the camera.
- Test: freeze any frame of any swing. If you can see a visible kink where the hand meets the forearm, the frame fails.

### 2. Hands on weapons
- Fingers fully wrapped around the handle: all four fingers closed, thumb over the top of the fingers (not floating, not through the handle). Knuckles and gloves are clearly visible. Hands are big in frame and look heavy, like real hands, with gloves, straps and wrist wraps.
- Two-handed weapons (great sword, axe, hammer): both hands on the handle, about one fist apart, the top hand near the guard, elbows bent, and the weapon held diagonally across the lower right of the screen at rest.
- Pistol: one hand, held low and right of the screen centre, wrist straight, index finger on the trigger, the slide clearly visible. The off hand comes in only to reload or inspect.
- At rest the weapon sits in the lower right third of the screen, angled up and slightly inward. The weapon never covers the crosshair while idle.

### 3. Swings
- Every swing has three clear parts: **wind-up** (the arm pulls back and out of frame on the opposite side, about 0.15 s), **strike** (fast, about 0.08 to 0.12 s, the blade crosses the screen on a diagonal from one corner toward the opposite corner, with heavy motion blur), and **recovery** (the arm follows through out of the far edge of the screen, then comes back to rest, about 0.25 s).
- The swing comes from the body: the camera itself turns a little into the swing (about 3 to 6 degrees of roll and yaw), and the shoulder leads, then the elbow, then the hand and the weapon trail behind.
- Swings come in from the edges of the screen; the forearm fills a big part of the frame at the moment of the strike.
- Alternate the swings: right-to-left diagonal down, then left-to-right diagonal down, then an overhead chop. Never a flat horizontal slash.
- Heavy weapons are slower in the wind-up and carry momentum after the hit; light weapons (knife, machete) are quick and snappy.

### 4. Hit feel
- **Hit stop:** on contact, freeze the weapon and the enemy for 40 to 80 ms (longer for heavy weapons and kills).
- **Camera:** a short sharp shake in the direction of the swing on contact, plus a tiny push forward.
- **The enemy reacts in the direction of the hit:** its head and upper body snap the way the blade was moving, it staggers back a step, and a strong hit knocks it off its feet or sends it flying (the sword clip throws enemies several metres).
- **Gore and particles:** a burst of blood spray and sparks along the cut line, blood decals on the ground, and on a kill sometimes a limb comes off. Keep it in step with what the game already allows.
- **Sound:** a heavy, wet thud for flesh, a metallic clang on armour, a whoosh on a miss.
- **Special kills:** a brief slow-motion moment (about 0.3 s at 30% speed) on finishers or big kills, optionally with the colour drained toward grey.
- **Finishers and takedowns:** the camera can leave the normal first-person view for a moment, follow the hands into the enemy, then snap back.

### 5. Guns
- Recoil: the gun kicks up and back toward the camera, with a big bright muzzle flash and smoke, and then settles back to rest. The camera kicks up a little too.
- Reloads and inspections are full hand animations: the off hand comes in, grabs the magazine or the slide, and the gun tilts toward the camera to show it.

### 6. Rules for the build
- Apply this to every melee weapon and gun on the Weapon Wall, in all modes.
- Keep the existing gates: no hand overlapping a weapon (grip checks), 60 fps.
- Prove it with frame-by-frame strips of every swing (wind-up, strike, recovery) for a one-handed sword, a two-handed weapon, a knife and a pistol, each side by side with the matching reference frame. Nutty sees these pictures before anything goes on the test link.
