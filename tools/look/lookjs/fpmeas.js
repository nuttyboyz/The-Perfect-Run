// measure first-person melee poses without rendering: window.FM = { w, m, phs: [..] }
const g = window.__game, p = g.player, F = window.FM; globalThis.__noWrist = !!F.noWrist;
try { g.ui.setView('first', true); } catch (e) {} g.settings.view = 'first';
p.cur = F.w; p.fists = false; p.model.userData.setWeapon(p.heldId()); try { g.sim.mobs.clear(); } catch (e) {}
const wp = p.weapon, dur = Math.max(0.2, wp.rate / p.stats.rate), rig = p.model.userData.rig, cam = g.camera, out = [];
const W = rig.weapon; const V = () => cam.position.clone().set(0, 0, 0);
let zmin = 1e9, zmax = -1e9; { W.updateMatrixWorld(true); const inv = W.matrixWorld.clone().invert(), v = V(); W.traverse((o) => { if (!o.isMesh || !o.geometry.attributes.position) return; const a = o.geometry.attributes.position; for (let i = 0; i < a.count; i += 7) { v.fromBufferAttribute(a, i).applyMatrix4(o.matrixWorld).applyMatrix4(inv); if (v.z < zmin) zmin = v.z; if (v.z > zmax) zmax = v.z; } }); }
const scr = (w) => { const v = w.clone().project(cam); return [+(v.x * 0.5 + 0.5).toFixed(3), +(0.5 - v.y * 0.5).toFixed(3)]; };
for (const ph of F.phs) {
  for (let f = 0; f < 2; f++) { p.meleeMove = F.m; p.meleeT = (1 - ph) * dur; p.pitch = 0; g.now += 1 / 600; g.gameFrame(1 / 600, false); }
  W.updateMatrixWorld(true); cam.updateMatrixWorld(true);
  const tip = V().set(0, 0, zmax).applyMatrix4(W.matrixWorld), pom = V().set(0, 0, zmin).applyMatrix4(W.matrixWorld);
  const st = scr(tip), sp = scr(pom), ang = Math.round(Math.atan2(-(st[1] - sp[1]) * 9, (st[0] - sp[0]) * 16) * 57.3);
  const B = rig.b, hs = B.get('RightHand'), fa = B.get('RightForeArm'), hw = hs.getWorldPosition(V()), fw = fa.getWorldPosition(V());
  const mid = B.get('RightHandMiddle1').getWorldPosition(V()), u = hw.clone().sub(fw).normalize(), kn = mid.clone().sub(hw).normalize(), wr = Math.round(Math.acos(Math.max(-1, Math.min(1, u.dot(kn)))) * 57.3);
  const rgt = V().set(1, 0, 0).applyQuaternion(cam.getWorldQuaternion(cam.quaternion.clone())), roll = +(Math.atan2(rgt.y, Math.hypot(rgt.x, rgt.z)) * 57.3).toFixed(1);
  const bd = tip.clone().sub(pom).normalize(), bf = Math.round(Math.acos(Math.max(-1, Math.min(1, bd.dot(u)))) * 57.3);
  out.push({ ph, tip: st, pom: sp, hand: scr(hw), elbow: scr(fw), ang, wrist0: +(rig._wristA * 57.3).toFixed(0), wrist: wr, bladeVsForearm: bf, roll, tipD: +tip.distanceTo(cam.position).toFixed(2), pomD: +pom.distanceTo(cam.position).toFixed(2) });
}
return { w: wp.id, m: F.m, dur: +dur.toFixed(3), rows: out };
