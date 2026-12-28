// Téléphone et tablette : détection, passage en paysage, manette tactile.
export const isTouch = () => matchMedia('(pointer:coarse)').matches && navigator.maxTouchPoints > 0;

const I = {   // icônes des boutons
  fire: '<path d="M12 3c2.6 2 3.5 5 3.5 8v5h-7v-5c0-3 .9-6 3.5-8ZM8 20.5h8" fill="currentColor" fill-opacity=".35"/>', alt: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/><path d="M12 3.5V8M12 16v4.5M3.5 12H8M16 12h4.5"/>',
  jump: '<path d="M5 13l7-8 7 8M5 20l7-8 7 8"/>', crouch: '<path d="M5 4l7 8 7-8M5 11l7 8 7-8"/>', reload: '<path d="M19.5 9A8 8 0 1 0 20 13.5M20 4v5.5h-5.5"/>',
  nade: '<circle cx="11" cy="14.5" r="6.5"/><path d="M9 8V5h5v3M14 5c3-1 5 1 5 4"/>', pause: '<path d="M8 5v14M16 5v14"/>', board: '<path d="M4 6h16M4 12h16M4 18h16"/>',
};
const ico = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${I[k]}</svg>`;

export function createTouch(stage, root, { look, press, tap, active }) {
  root.innerHTML = `<div id="manche-t"><i></i></div>
    ${[['fire', 'Tirer'], ['fire2', 'Tirer, main gauche'], ['alt', 'Viser'], ['jump', 'Sauter'], ['crouch', 'S\'accroupir'], ['reload', 'Recharger'], ['nade', 'Grenade']].map(([k, l]) => `<button type="button" data-b="${k}" aria-label="${l}">${ico(k === 'fire2' ? 'fire' : k)}</button>`).join('')}
    <button type="button" data-b="ult" aria-label="Pouvoir de race"><span></span><b></b></button><button type="button" data-b="arme" aria-label="Changer d'arme"><img alt=""><b></b></button>
    <button type="button" data-b="use"></button><button type="button" data-b="buy">Acheter</button><button type="button" data-b="next">Suivre un autre joueur</button>
    <button type="button" data-b="pause" aria-label="Pause">${ico('pause')}</button><button type="button" data-b="board" aria-label="Scores">${ico('board')}</button>`;
  const T = { x: 0, y: 0, mag: 0, looking: false, rotated: false }, P = new Map(), stick = root.querySelector('#manche-t'), knob = stick.firstElementChild, btn = Object.fromEntries([...root.querySelectorAll('[data-b]')].map(b => [b.dataset.b, b]));
  // quand l'image est tournée de 90°, les coordonnées du doigt doivent l'être aussi
  const loc = e => T.rotated ? [e.clientY, innerWidth - e.clientX] : (r => [e.clientX - r.left, e.clientY - r.top])(stage.getBoundingClientRect());
  const place = (el, x, y) => { el.style.transform = `translate(${x}px,${y}px)`; }, R = () => Math.max(44, Math.min(70, root.clientHeight * .15));
  function release(id) { const q = P.get(id); if (!q) return; P.delete(id); if (q.kind === 'stick') { T.x = T.y = T.mag = 0; stick.classList.remove('on'); } if (q.b) { btn[q.b].classList.remove('app'); if (q.hold) press(q.b, false); } T.looking = [...P.values()].some(p => p.kind === 'look'); }
  root.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' && e.button) return; e.preventDefault(); if (!active()) return; try { root.setPointerCapture(e.pointerId); } catch { /* sans importance */ }
    const [x, y] = loc(e), b = e.target.closest?.('[data-b]')?.dataset.b;
    if (b) { btn[b].classList.add('app'); const hold = ['fire', 'fire2', 'alt', 'jump', 'reload', 'use', 'board'].includes(b); P.set(e.pointerId, { kind: b === 'fire' || b === 'fire2' || b === 'alt' ? 'look' : 'b', b, hold, x, y }); if (hold) press(b, true); else tap(b); }
    else if (x < root.clientWidth * .42 && ![...P.values()].some(p => p.kind === 'stick')) { P.set(e.pointerId, { kind: 'stick', ox: x, oy: y, x, y }); stick.classList.add('on'); place(stick, x, y); place(knob, 0, 0); }
    else P.set(e.pointerId, { kind: 'look', x, y });
    T.looking = [...P.values()].some(p => p.kind === 'look');
  });
  root.addEventListener('pointermove', e => {
    const q = P.get(e.pointerId); if (!q) return; const [x, y] = loc(e), dx = x - q.x, dy = y - q.y; q.x = x; q.y = y;
    if (q.kind === 'look') look(dx, dy);
    if (q.kind === 'stick') { let a = x - q.ox, b = y - q.oy; const d = Math.hypot(a, b), r = R(); if (d > r) { q.ox += a * (1 - r / d); q.oy += b * (1 - r / d); a *= r / d; b *= r / d; place(stick, q.ox, q.oy); } place(knob, a, b); T.mag = Math.min(1, d / r); if (T.mag < .16) T.x = T.y = 0; else { T.x = a / r; T.y = -b / r; } }
  });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) root.addEventListener(t, e => release(e.pointerId));
  root.addEventListener('contextmenu', e => e.preventDefault());
  return Object.assign(T, { btn, clear() { for (const id of [...P.keys()]) release(id); } });
}

/* ---------- paysage obligatoire ---------- */
export async function landscape() {
  try { await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); } catch { /* refusé, ou iPhone : l'image est tournée à la place */ }
  try { await screen.orientation.lock('landscape'); } catch { /* idem */ }
}
export function leaveLandscape() { try { screen.orientation.unlock(); } catch { /* rien à libérer */ } if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); }
export function orient(stage, T) {   // écran resté en portrait : on tourne l'image, le joueur tourne son téléphone
  const on = stage.classList.contains('tel') && stage.classList.contains('joue'); T.rotated = on && innerHeight > innerWidth; stage.classList.toggle('tourne', T.rotated);
  stage.style.setProperty('--pw', innerWidth + 'px'); stage.style.setProperty('--ph', innerHeight + 'px');
}
