import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';
import fs from 'fs';
const out = '/home/claude/home/vis/rig_'; fs.mkdirSync(out, { recursive: true });
const LIST = JSON.parse(process.argv[2]);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 900, height: 1125 } });
await page.addInitScript(() => { try { sessionStorage.setItem('perfectrun.session', 'guest'); } catch {} });
page.on('pageerror', (e) => { if (!/Pointer/.test(e.message)) console.log('PAGEERROR', e.message.slice(0, 300)); });
await page.route('https://cdn.jsdelivr.net/**', (route) => { const m = route.request().url().match(/npm\/three@[^/]+\/(.*)$/); if (!m) return route.abort(); route.fulfill({ body: fs.readFileSync('/home/claude/pw/node_modules/three/' + m[1]), contentType: 'text/javascript' }); });
await page.goto('http://localhost:' + (process.env.PORT || 8765) + '/game-scan/index.html');
await page.waitForFunction(() => window.__game && window.__game.menu, null, { timeout: 240000 });
await page.evaluate(async () => {
  const g = window.__game; await g.playSolo(); g.forceStage = 2; g.setLoadout({ ch: 'veteran', c: 'pyre', w: ['ar', 'sword', 'pistol'] }); g.startRun();
  for (let i = 0; i < 400 && g.mode !== 'game'; i++) await new Promise((r) => setTimeout(r, 250));
  g.renderer.setAnimationLoop(null);
  const THREE = await import('three'), D = await import('./src/data.js'), R = await import('./src/mobrig.js'), SP = await import('./src/spacemobs.js');
  window.__C = await import('./src/characters.js'); window.__M = await import('./src/models.js'); const sc = new THREE.Scene(); sc.background = new THREE.Color(0x596069); sc.environment = g.scene.environment;
  sc.add(new THREE.HemisphereLight(0xffffff, 0x5a544c, 1.1)); const dl = new THREE.DirectionalLight(0xfff2dc, 2.4); dl.position.set(3, 6, 5); sc.add(dl);
  sc.add(new THREE.Mesh(new THREE.CircleGeometry(12, 32).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x3c4046, roughness: 1 })));
  const cam = new THREE.PerspectiveCamera(30, 900 / 1125, 0.1, 100); let cur = null; window.__S = { sc, cam, THREE, R, D, g, dl };
  window.show = (type, arm, rot, tag) => { if (cur) sc.remove(cur); const kind = arm ? type + '@' + arm : type; let root = null, how = 'rig';
    if (type === 'death') { const C = window.__C, M = window.__M; root = C.makeCharacterModel('death', M.makeDemon); root.userData.setWeapon('reaperScythe'); root.scale.setScalar(1.7); for (let k = 0; k < 40; k++) root.userData.anim({ speed: 0, attack: 0, melee: 0, pitch: 0, auraI: 1 }, 1 / 60, k / 60); }
    const r = type !== 'death' && R.MOB_LOOKS[type] ? R.makeMobRig(kind) : null;
    if (r) { root = r.root; for (let k = 0; k < 40; k++) r.update({ speed: 0, attack: tag === 'k' ? 0.5 : 0 }, 1 / 60, k / 60); } if (r) { if (window.__pre) window.__pre(r, THREE); }
    else if (type !== 'death') { how = 'space'; root = SP.makeSpaceMonster(type); if (root.userData.anim) root.userData.anim({ speed: 0, attack: 0, phase: 0 }, 0.016, 0); }
    root.rotation.y = rot; root.position.set(0, 0, 0); sc.add(root); cur = root; root.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(root), H = bb.max.y - Math.min(0, bb.min.y), cy = (bb.max.y + Math.min(0, bb.min.y)) / 2, W = Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z);
    const d = Math.max(H * 2.25, W * 2.6) + 0.5; cam.position.set(d * 0.1, cy + H * 0.12, d); if (tag[0] === 'x') { const B = {}; root.traverse((o) => { if (o.isBone) { const m = /RightHand(Middle1|Index1|Pinky1)?$/.exec(o.name); if (m && !B[m[1] || 'H']) B[m[1] || 'H'] = o.getWorldPosition(new THREE.Vector3()); } });
      const dd = B.Middle1.clone().sub(B.H), hm = dd.length(); dd.normalize(); const kv = B.Index1.clone().sub(B.Pinky1); kv.addScaledVector(dd, -kv.dot(dd)).normalize(); const w = kv.clone().addScaledVector(dd, 0.3).normalize();
      const c = B.H.clone().addScaledVector(dd, 0.8 * hm), sg = +tag.slice(1) || 1; const oc = new THREE.OrthographicCamera(-0.72 * hm, 0.72 * hm, 0.6 * hm, -1.2 * hm, hm * 4.3, hm * 40); oc.position.copy(c).addScaledVector(w, sg * hm * 5); oc.up.copy(dd).negate(); oc.lookAt(c); dl.position.copy(oc.position); window.__oc = oc; } else if (tag[0] === 'c') { let hr = null; const RX = tag.includes('L') ? /LeftHand$/ : /RightHand$/; root.traverse((o) => { if (o.isBone && RX.test(o.name)) hr = o; }); const p = hr.getWorldPosition(new THREE.Vector3()); const k = H / 8, a = +tag.slice(1).replace('L', '') || 0; cam.position.set(p.x + Math.sin(a) * 2.1 * k, p.y + 0.5 * k, p.z + Math.cos(a) * 2.1 * k); cam.lookAt(p.x, p.y - 0.1 * k, p.z); dl.position.copy(cam.position).add(new THREE.Vector3(0, 1, 0)); } else if (tag[0] === 'h') { let hr = null; root.traverse((o) => { if (o.isBone && /RightHand$/.test(o.name)) hr = o; }); const p = hr.getWorldPosition(new THREE.Vector3()); const k = H / 8, a = +tag.slice(1) || 0; cam.position.set(p.x + Math.sin(a) * 4.5 * k, p.y + 1.6 * k, p.z + Math.cos(a) * 4.5 * k); cam.lookAt(p.x, p.y - 0.3 * k, p.z); } else if (tag === 'z') { cam.position.set(-0.9, H * 0.86, 2.3); cam.lookAt(-0.35, H * 0.8, 0); } else cam.lookAt(0, cy, 0); cam.updateProjectionMatrix();
    const CM = tag[0] === 'x' ? window.__oc : cam; g.renderer.setRenderTarget(null); g.renderer.render(sc, CM); g.renderer.render(sc, CM);
    const b = (arm ? D.armedBase(type, D.MOB_ARM_IDS.indexOf(arm) + 1) : D.MOBS[type]) || { name: type };
    return { img: g.renderer.domElement.toDataURL('image/jpeg', 0.92), name: b.name, how, H: +H.toFixed(2), pstyle: b.pstyle ?? null, range: b.range, dmg: b.dmg, fly: !!b.fly }; };
});

// node seqshot.mjs '[["type","arm",{"kill":{...},"fl":[x,y,z],"times":[...]} | {"fly":1,...},"tag"]]'  -> /home/claude/home/vis/seq/<type><tag>_<n>.jpg
const outS = '/home/claude/home/vis/seq/'; fs.mkdirSync(outS, { recursive: true });
await page.evaluate(() => { const { sc, cam, THREE, R, g, dl } = window.__S; let cur = null;
  window.seq = (type, arm, o, n) => { const S = window.__seq || (window.__seq = {});
    if (n === 0) { if (cur) sc.remove(cur); const r = R.makeMobRig(arm ? type + '@' + arm : type); cur = r.root; sc.add(cur); S.r = r; S.t = 0; r.root.rotation.y = o.rot ?? 0;
      for (let k = 0; k < 40; k++) { r.update({ speed: o.speed || 0, attack: 0, yr: 0 }, 1 / 60); } S.t = 40 / 60;
      if (o.kill) { r.kill = o.kill; r.flX = o.fl[0]; r.flY = o.fl[1]; r.flZ = o.fl[2]; r.dieT = -1; } S.done = 0;
      const H = r.look.h; S.H = H; const view = o.view || [5.2, 0.55, 2.2]; cam.position.set(view[0] * H / 2, H * view[1] + 0.3, view[2] * H); cam.lookAt(o.kill ? -0 : 0, H * (o.kill ? 0.3 : 0.55), o.kill ? -H * 0.5 : 0); cam.fov = 34; cam.updateProjectionMatrix(); dl.position.set(3, 6, 5); }
    const r = S.r, T = o.times[n]; while (S.done < T - 1e-6) { const dt = Math.min(1 / 60, T - S.done); if (o.kill) r.die(dt); else { S.t += dt; if (o.turn) cur.rotation.y += (typeof o.turn === 'string' ? new Function('t', 'return ' + o.turn)(S.done) : o.turn) * dt; r.update(typeof o.st === 'string' ? new Function('t', 'return ' + o.st)(S.done) : (o.st || { speed: 0 }), dt); } S.done += dt; }
    cur.updateMatrixWorld(true); g.renderer.setRenderTarget(null); g.renderer.render(sc, cam); g.renderer.render(sc, cam);
    const P = {}; cur.traverse((b) => { if (b.isBone) { const m = /(Hips|Head|Spine1|LeftUpLeg|LeftLeg|LeftFoot)$/.exec(b.name); if (m && !P[m[1]]) { const v = b.getWorldPosition(new THREE.Vector3()); P[m[1]] = [v.x, v.y, v.z].map((x) => +x.toFixed(2)); } } }); let vis = 0, nm = 0; cur.traverse((m) => { if (m.isMesh) { nm++; if (m.visible) vis++; } }); return { P, vis, nm, piv: [r.pivot.rotation.x, r.pivot.rotation.y, r.pivot.rotation.z, r.pivot.position.y].map((x) => +x.toFixed(2)), img: g.renderer.domElement.toDataURL("image/jpeg", 0.9), dk: r.dk, fk: r.fallKind, wb: r.wingBeat }; }; });
await page.evaluate((g) => { if (g) Object.assign(globalThis, JSON.parse(g)); }, process.env.GLOB || '');
for (const [t, w, o, tag] of LIST) { for (let n = 0; n < o.times.length; n++) { const r = await page.evaluate(([t, w, o, n]) => { try { return window.seq(t, w, o, n); } catch (e) { return { err: e.stack.slice(0, 600) }; } }, [t, w, o, n]); if (r.err) { console.log(t, tag, 'ERR', r.err); break; } fs.writeFileSync(outS + t + tag + '_' + n + '.jpg', Buffer.from(r.img.split(',')[1], 'base64')); if (n === o.times.length - 1) 0; console.log(t, tag, n, JSON.stringify(r.P), r.vis + "/" + r.nm, JSON.stringify(r.piv)); } }
await browser.close();
