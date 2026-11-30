// Test daemon: one browser kept open on the game's menu, driven over HTTP so a check costs seconds, not a fresh game load.
//   node pwd.mjs            start (port 8790).   bash pe.sh '<js>' runs an async function body in the page (THREE, R = mobrig, g = game, sc, cam in scope).
//   POST /reload            load the page again (after a source edit).   POST /quit   close.
// A result { img: dataURL, save: '/path.jpg', ... } is written to disk and the rest returned.
import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';
import fs from 'fs'; import http from 'http';
const PORT = +(process.env.DPORT || 8791), SRC = process.env.PORT || 8765;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let page = null, errs = [];
const boot = async () => {
  if (page) await page.close().catch(() => {});
  page = await browser.newPage({ viewport: { width: +(process.env.VW || 1600), height: +(process.env.VH || 900) } }); errs = [];
  await page.addInitScript(() => { try { sessionStorage.setItem('perfectrun.session', 'guest'); } catch {} });
  page.on('pageerror', (e) => { if (!/Pointer/.test(e.message)) errs.push(e.message.slice(0, 300)); });
  await page.route('https://cdn.jsdelivr.net/**', (route) => { const m = route.request().url().match(/npm\/three@[^/]+\/(.*)$/); if (!m) return route.abort(); route.fulfill({ body: fs.readFileSync('/home/claude/pw/node_modules/three/' + m[1]), contentType: 'text/javascript' }); });
  await page.goto('http://localhost:' + SRC + '/game-scan/index.html?nointro');
  await page.waitForFunction(() => window.__game && window.__game.menu, null, { timeout: 240000 });
  await page.evaluate(async () => {
    const g = window.__game; g.renderer.setAnimationLoop(null);
    const A = await import('./src/assets.js'); if (A.whenAssets) await A.whenAssets();
    const THREE = await import('three'), R = await import('./src/mobrig.js');
    const sc = new THREE.Scene(); sc.background = new THREE.Color(0x4a505a); sc.environment = g.menu.scene.environment || null;
    sc.add(new THREE.HemisphereLight(0xffffff, 0x5a544c, 1.1)); const dl = new THREE.DirectionalLight(0xfff2dc, 2.4); dl.position.set(3, 6, 5); sc.add(dl);
    sc.add(new THREE.Mesh(new THREE.CircleGeometry(12, 32).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x3c4046, roughness: 1 })));
    const cam = new THREE.PerspectiveCamera(32, 400 / 460, 0.1, 100);
    Object.assign(window, { THREE, R, g, sc, cam, dl });
    window.size = (w, h) => { g.renderer.setPixelRatio(1); g.renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }; window.size(400, 460);
    window.mk = (kind) => { if (window.cur) sc.remove(window.cur.root); const r = R.makeMobRig(kind); sc.add(r.root); window.cur = r; for (let k = 0; k < 30; k++) r.update({ speed: 0, attack: 0 }, 1 / 60, 0); return r; };
    window.atk = () => { const r = window.cur; r.update({ speed: 0, attack: 1 }, 1 / 60, 0); window.u = 1 / 60 / r.atkDur; };
    window.to = (u) => { const r = window.cur; while (window.u < u - 1e-6) { const d = Math.min(1 / 60, (u - window.u) * r.atkDur); r.update({ speed: 0, attack: 0.5 }, d, 0); window.u += d / r.atkDur; } };
    window.finish = () => { const r = window.cur; for (let k = 0; k < 90; k++) r.update({ speed: 0, attack: 0 }, 1 / 60, 0); };
    window.idle = (n = 1, st = {}) => { const r = window.cur; for (let k = 0; k < n; k++) r.update({ speed: 0, attack: 0, ...(k ? {} : st) }, 1 / 60, 0); };
    // a picture of the current mob: vw = the camera's angle round it (0 front, 1.57 its left side), zoom = 1 whole body
    window.shot = (vw = 0, zoom = 1, at = null) => { const r = window.cur, H = r.look.h * 1.2 || 2; const d = (H * 2.6 + 1) / zoom; const c = at || [0, H * 0.5, 0.4]; cam.position.set(c[0] + Math.sin(vw) * d, c[1] + H * 0.12 / zoom, c[2] + Math.cos(vw) * d); cam.lookAt(c[0], c[1], c[2]); g.renderer.setRenderTarget(null); g.renderer.render(sc, cam); return g.renderer.domElement.toDataURL('image/jpeg', 0.9); };
    // several pictures side by side in one image
    window.sheet = async (urls, cols = urls.length) => { const ims = await Promise.all(urls.map((u) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = u; }))); const w = ims[0].width, h = ims[0].height, rows = Math.ceil(ims.length / cols), cv = document.createElement('canvas'); cv.width = w * cols; cv.height = h * rows; const cx = cv.getContext('2d'); ims.forEach((im, k) => cx.drawImage(im, (k % cols) * w, ((k / cols) | 0) * h)); return cv.toDataURL('image/jpeg', 0.88); };
  });
};
await boot();
http.createServer(async (req, res) => {
  let body = ''; for await (const c of req) body += c;
  const done = (o) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o) + '\n'); };
  try {
    if (req.url === '/quit') { done({ ok: 1 }); await browser.close(); process.exit(0); }
    if (req.url === '/goto') { const t = Date.now(); await page.goto(body.trim()); await page.waitForFunction(() => window.ready, null, { timeout: 240000 }); return done({ ok: 1, ms: Date.now() - t, errs }); }
    if (req.url === '/reload') { const t = Date.now(); await boot(); return done({ ok: 1, ms: Date.now() - t, errs }); }
    const r = await page.evaluate(async (src) => { try { const f = new (Object.getPrototypeOf(async function () {}).constructor)(src); return { v: await f() }; } catch (e) { return { err: String(e.stack || e).slice(0, 700) }; } }, body);
    if (r.v && typeof r.v === 'object' && r.v.img && r.v.save) { fs.writeFileSync(r.v.save, Buffer.from(r.v.img.split(',')[1], 'base64')); delete r.v.img; }
    if (errs.length) { r.pageErrors = errs.slice(-3); errs = []; }
    done(r);
  } catch (e) { done({ fail: String(e).slice(0, 500) }); }
}).listen(PORT, () => console.log('pwd ready', PORT));
