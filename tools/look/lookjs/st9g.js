window.ST=9;window.TIER=0;
// start a solo run on stage ST (window.ST) and freeze the loop
const g = window.__game, st = window.ST ?? 9;
if (g.mode !== 'game') { await g.playSolo(); g.setLoadout({ ch: 'grey', c: 'pyre', w: ['pistol', 'sword', 'axe'] }); g.forceStage = st; g.startRun();
  for (let i = 0; i < 600 && g.mode !== 'game'; i++) await new Promise((r) => setTimeout(r, 250)); }
else { g.forceStage = st; try { g.sim.mobs.clear(); } catch (e) {} g.loadRound(g.runSeed, 0); }
g.renderer.setAnimationLoop(null); g.inputLive = () => true; if (g.gov) { g.gov.tick = () => {}; }
for (let i = 0; i < 60 && !(g.world && g.player); i++) { g.frame(); await new Promise((r) => setTimeout(r, 500)); }
window.onResize && 0; g.renderer.setPixelRatio(1); g.onResize();
if (g.gov) g.gov.apply(window.TIER ?? 0);
for (let f = 0; f < 150; f++) { g.now += 1 / 60; g.gameFrame(1 / 60, true); } try { g.sim.mobs.clear(); } catch (e) {}
for (let f = 0; f < 3; f++) { g.renderer.shadowMap.needsUpdate = true; g.gameFrame(1 / 60, false); }
const B = g.bake;
return { mode: g.mode, biome: g.world.biome.id, tier: g.gov.name, ready: B.ready, statics: B.statics.length, bakes: B.bakes, texel: B.texel, aniso: g.renderer.capabilities.getMaxAnisotropy(), maxS: g.renderer.capabilities.maxSamples, size: [g.renderer.domElement.width, g.renderer.domElement.height], pr: g.renderer.getPixelRatio() };
