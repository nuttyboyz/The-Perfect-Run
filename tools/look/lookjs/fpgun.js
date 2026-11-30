// first-person held-weapon stills: window.FG = { w: slot, ads: 0..1, pitch, tag, reload, sprint }
const g = window.__game, p = g.player, FG = window.FG;
try { g.ui.setView('first', true); } catch (e) {} g.settings.view = 'first';
try { g.sim.mobs.clear(); } catch (e) {}
p.cur = FG.w; p.fists = false; p.model.userData.setWeapon(p.heldId());
const keep = () => { p.ads = FG.ads || 0; p.aimIn = FG.ads || 0; p.pitch = FG.pitch ?? 0; };
const I = g.input; const was = I.aim; 
for (let f = 0; f < 12; f++) { keep(); if (FG.ads) { I.aimHeld = true; I.keys && I.keys.add('MouseRight'); } g.now += 1 / 60; g.gameFrame(1 / 60, f < 11); keep(); }
keep(); g.gameFrame(1 / 600, false);
const rig = p.model.userData.rig || p.rig;
return { img: g.renderer.domElement.toDataURL('image/jpeg', 0.9), save: '/home/claude/home/vis/look/gp2/' + FG.tag + '.jpg', wp: p.weapon.id, ads: p.ads, gfit: rig && rig.gfit ? Object.fromEntries(Object.entries(rig.gfit).map(([k, v]) => [k, v ? (v.dbg ? JSON.stringify(v.dbg).slice(0, 80) : 'ok') : v])) : 'norig' };
