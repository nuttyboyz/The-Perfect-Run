// third-person look at the hero from outside: window.TP = { w: slot | 'bare', frames, move: 0/1, tag, cam: [x,y,z] offset in the hero's frame (z ahead), attack: {m, ph} }
const g = window.__game, p = g.player, T = window.TP, rig = p.model.userData.rig; if (T.glob) Object.assign(globalThis, T.glob);
try { g.ui.setView('third', true); } catch (e) {} g.settings.view = 'third'; try { g.sim.mobs.clear(); } catch (e) {}
p.fists = T.w === 'bare'; if (!p.fists) p.cur = T.w; p.model.userData.setWeapon(p.heldId());
p.meleeT = 0; if (T.yaw !== undefined) p.yaw = T.yaw;
const wp = p.weapon, dur = Math.max(0.2, wp.rate / p.stats.rate), I = g.input;
for (let f = 0; f < (T.frames || 40); f++) { if (T.move) { I.keys && I.keys.add('KeyW'); } if (T.attack) { p.meleeMove = T.attack.m; p.meleeT = (1 - T.attack.ph) * dur; } p.pitch = 0.1; g.now += 1 / 60; { const qq = f % 8 !== 0 && f < (T.frames || 40) - 3; g.gameFrame(1 / 60, qq); if (qq) g.fx.update(1 / 60); } }
I.keys && I.keys.delete('KeyW');
const V = p.model.position.clone(), sn = Math.sin(p.yaw), cs = Math.cos(p.yaw), c = T.cam || [0.6, 1.3, 3.2];
const cam = g.camera.clone(); cam.position.set(p.pos.x + sn * c[2] + cs * c[0], p.pos.y + c[1], p.pos.z + cs * c[2] - sn * c[0]); cam.lookAt(p.pos.x, p.pos.y + (T.look ?? 1.0), p.pos.z); cam.fov = 38; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
g.renderer.setRenderTarget(null); g.renderer.render(g.scene, cam);
return { img: g.renderer.domElement.toDataURL('image/jpeg', 0.9), save: '/home/claude/home/vis/look/gp2/' + T.tag + '.jpg', wp: wp.id, sp: p.speedNow, fp: rig.firstPerson, stK: rig._stK };
