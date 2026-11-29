// The sign-in screen (Nutty 2026-11-28): one switch between Admin (everything unlocked) and Regular (things are locked until
// you earn them). No passwords for either. It starts on Admin, remembers the last choice, and is shown while the game loads,
// so it costs no extra wait. Mouse, keyboard (left / right, Enter) and controller (d-pad or stick, the bottom face button).
import { Profile } from './profile.js';

const KEY = 'perfectrun.mode';
export function runModeGate() {
  const el = document.getElementById('login');
  if (!el) { Profile.enterAdmin(); return Promise.resolve(); }
  try { if (sessionStorage.getItem('perfectrun.session') === 'guest') { Profile.enterAdmin(); return Promise.resolve(); } } catch {} // automated tests go straight in
  let mode = 'admin';
  try { if (localStorage.getItem(KEY) === 'regular') mode = 'regular'; } catch {}
  const sw = el.querySelector('#mg-switch'), note = el.querySelector('#mg-note'), go = el.querySelector('#mg-go');
  const NOTE = { admin: 'Everything is unlocked: every hero, weapon, gear and stage.', regular: 'Start from scratch. Heroes, weapons and gear unlock as you play, and your progress is saved on this device.' };
  const draw = () => { sw.dataset.mode = mode; note.textContent = NOTE[mode]; sw.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode)); };
  return new Promise((done) => {
    let alive = true, raf = 0, padWas = true, axWas = 0;
    const set = (m) => { if (m !== mode) { mode = m; draw(); } };
    const finish = () => {
      if (!alive) return; alive = false;
      cancelAnimationFrame(raf); window.removeEventListener('keydown', onKey, true);
      try { localStorage.setItem(KEY, mode); } catch {}
      if (mode === 'admin') Profile.enterAdmin(); else Profile.enterRegular();
      el.classList.remove('on');
      done();
    };
    const onKey = (e) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') { set('admin'); e.preventDefault(); }
      else if (e.code === 'ArrowRight' || e.code === 'KeyD') { set('regular'); e.preventDefault(); }
      else if (e.code === 'Enter' || e.code === 'Space' || e.code === 'NumpadEnter') { e.preventDefault(); finish(); }
      e.stopPropagation();
    };
    window.addEventListener('keydown', onKey, true);
    sw.querySelectorAll('button').forEach((b) => (b.onclick = () => set(b.dataset.mode)));
    go.onclick = finish;
    const tick = () => {
      if (!alive) return;
      let down = false, ax = 0;
      try { for (const p of navigator.getGamepads ? navigator.getGamepads() : []) { if (!p) continue; if (p.buttons[0] && p.buttons[0].pressed) down = true; const x = (p.axes[0] || 0) + ((p.buttons[15] && p.buttons[15].pressed) ? 1 : 0) - ((p.buttons[14] && p.buttons[14].pressed) ? 1 : 0); if (Math.abs(x) > 0.5) ax = Math.sign(x); } } catch {}
      if (ax && ax !== axWas) set(ax < 0 ? 'admin' : 'regular');
      axWas = ax;
      if (down && !padWas) { finish(); return; }
      padWas = down;
      raf = requestAnimationFrame(tick);
    };
    draw(); el.classList.add('on'); raf = requestAnimationFrame(tick);
  });
}
