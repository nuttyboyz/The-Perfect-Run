// one first-person melee frame: window.F1 = { w, m, ph, tag, noWrist }
const g = window.__game, p = g.player, F = window.F1; globalThis.__noWrist = !!F.noWrist;
try { g.ui.setView('first', true); } catch (e) {} g.settings.view = 'first';
p.cur = F.w; p.fists = false; p.model.userData.setWeapon(p.heldId()); try { g.sim.mobs.clear(); } catch (e) {}
const wp = p.weapon, dur = Math.max(0.2, wp.rate / p.stats.rate), t0 = performance.now(), T = [];
for (let f = 0; f < 2; f++) { p.meleeMove = F.m; p.meleeT = (1 - F.ph) * dur; p.pitch = 0; g.now += 1 / 600; g.gameFrame(1 / 600, false); T.push(Math.round(performance.now() - t0)); }
const rig = p.model.userData.rig;
return { img: g.renderer.domElement.toDataURL('image/jpeg', 0.9), save: '/home/claude/home/vis/look/gp2/' + F.tag + '.jpg', T, wristA: rig._wristA, thumbD: rig._thumbD, wp: wp.id };
