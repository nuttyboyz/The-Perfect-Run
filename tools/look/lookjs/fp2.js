// first-person melee frame N (60 fps) of a swing, played from its start so the trail is real: window.F2 = { w, m, n, tag }
const g = window.__game, p = g.player, F = window.F2;
try { g.ui.setView('first', true); } catch (e) {} g.settings.view = 'first';
p.cur = F.w; p.fists = F.w === 'bare'; p.model.userData.setWeapon(p.heldId()); try { g.sim.mobs.clear(); } catch (e) {}
const wp = p.weapon, dur = Math.max(0.2, wp.rate / p.stats.rate);
for (let i = 0; i < 20; i++) { p.meleeT = 0; p.pitch = 0; g.now += 1 / 60; g.gameFrame(1 / 60, i < 19); if (i < 19) g.fx.update(1 / 60); }
for (let i = 0; i <= F.n; i++) { p.meleeMove = F.m; p.meleeT = Math.max(0, dur - i / 60); p.pitch = 0; g.now += 1 / 60; g.gameFrame(1 / 60, i < F.n - 1); if (i < F.n - 1) g.fx.update(1 / 60); }
const cam = g.camera, rgt = cam.position.clone().set(1, 0, 0).applyQuaternion(cam.getWorldQuaternion(cam.quaternion.clone())), roll = Math.atan2(rgt.y, Math.hypot(rgt.x, rgt.z)) * 57.3;
return { img: g.renderer.domElement.toDataURL('image/jpeg', 0.9), save: '/home/claude/home/vis/look/gp2/' + F.tag + '.jpg', dur: +dur.toFixed(3), frames: Math.round(dur * 60), roll: +roll.toFixed(1), wp: wp.id };
