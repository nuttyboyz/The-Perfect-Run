const g = window.__game, p = g.player; const rig = p.model.userData.rig || p.rig;
try { g.ui.setView('first', true); } catch (e) {} g.settings.view = 'first';
if (window.TH) globalThis.__thumb = window.TH; else delete globalThis.__thumb; p.fists = true; p.model.userData.setWeapon(p.heldId());
for (let f = 0; f < 8; f++) { g.now += 1 / 60; g.gameFrame(1 / 60, f < 7); }
const V = p.model.position.clone(); const w = rig.weapon.getWorldPosition(V.clone()), rh = rig.b.get('RightHand').getWorldPosition(V.clone());
const cam = g.camera.clone(); const fw = new p.model.position.constructor(0, 0, -1).applyQuaternion(g.camera.quaternion); const D = [fw.x * 0.35, 0.05, fw.z * 0.35];
cam.position.copy(rh).add(V.set(...D)); cam.lookAt(rh); cam.fov = 40; cam.near = 0.02; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
g.renderer.setRenderTarget(null); g.renderer.render(g.scene, cam);
return { img: g.renderer.domElement.toDataURL('image/jpeg', 0.9), save: '/home/claude/home/vis/look/gp2/' + (window.FDT || 'dbg') + '.jpg' };
