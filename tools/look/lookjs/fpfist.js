const g = window.__game, p = g.player;
try { g.ui.setView('first', true); } catch (e) {} g.settings.view = 'first'; try { g.sim.mobs.clear(); } catch (e) {}
p.fists = true; p.model.userData.setWeapon(p.heldId());
const wp = p.weapon, dur = Math.max(0.2, wp.rate / p.stats.rate), F = window.FF || {};
for (let f = 0; f < 6; f++) { if (F.ph !== undefined) { p.meleeMove = F.m | 0; p.meleeT = (1 - F.ph) * dur; } p.pitch = 0; g.now += 1 / 60; g.gameFrame(1 / 60, f < 5); }
const out = { img: g.renderer.domElement.toDataURL('image/jpeg', 0.9), save: '/home/claude/home/vis/look/gp2/' + (F.tag || 'fist') + '.jpg', wp: wp.id, held: p.heldId(), keys: Object.keys(p.model.userData.rig.gfit).filter((k) => /fist/.test(k)) }; p.fists = false; return out;
