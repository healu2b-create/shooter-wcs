// Tous les sons sont fabriqués à la volée avec Web Audio ; tirs, impacts et explosions sont calculés d'avance (tirs.js).
import { FEU, tir, impact, touche, sifflet, explosion, clic } from './tirs.js';
let A = null, out, rev, noise, vol = .7; const L = { x: 0, y: 0, z: 0 };
export function wake() {
  if (A) { A.resume(); return; } try { A = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
  out = A.createGain(); out.gain.value = vol; const c = A.createDynamicsCompressor(); c.threshold.value = -14; c.ratio.value = 5; c.attack.value = .002; c.release.value = .16; out.connect(c).connect(A.destination);
  noise = A.createBuffer(1, A.sampleRate * 2, A.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const n = A.sampleRate * 1.5, ir = A.createBuffer(2, n, A.sampleRate); for (let k = 0; k < 2; k++) { const e = ir.getChannelData(k); let l = 0; for (let i = 0; i < n; i++) { const t = i / n; l += ((Math.random() * 2 - 1) - l) * (.55 - .45 * t); e[i] = l * Math.pow(1 - t, 3.4) * (i < 600 ? i / 600 : 1); } }
  rev = A.createConvolver(); rev.buffer = ir; const g = A.createGain(); g.gain.value = .55; rev.connect(g).connect(out); ambient(); prepare();
}
/* banque de tirs et d'impacts : trois versions de chaque pour ne jamais entendre deux fois la même */
const BANK = {}; let todo = [];
function add(id, make, n = 3) { BANK[id] = []; for (let i = 0; i < n; i++) todo.push([id, make]); }
function prepare() {      // un son à la fois, entre deux images : l'entrée dans la partie ne se bloque pas
  for (const k in FEU) add(k, r => tir(k, r)); add('mur', r => impact('mur', r)); add('crate', r => impact('crate', r)); add('corps', r => touche(false, r)); add('tete', r => touche(true, r), 2); add('frole', sifflet); add('boum', r => explosion(false, r), 2); add('boumgros', r => explosion(true, r), 1); add('clic', clic, 1);
  todo.sort((a, b) => BANK[a[0]].length - BANK[b[0]].length); const next = () => { const j = todo.shift(); if (!j) return; make(j); setTimeout(next, 12); }; next();
}
function make([id, f]) { const d = f(A.sampleRate), b = A.createBuffer(1, d.length, A.sampleRate); b.copyToChannel(d, 0); BANK[id].push(b); }
function sample(to, id, g = 1, rate = 1, at = 0) { if (!BANK[id].length) { const i = todo.findIndex(j => j[0] === id); if (i < 0) return; make(todo.splice(i, 1)[0]); } const l = BANK[id], s = A.createBufferSource(), e = A.createGain(); s.buffer = l[(Math.random() * l.length) | 0]; s.playbackRate.value = rate * (.96 + Math.random() * .08); e.gain.value = g; s.connect(e).connect(to); s.start(A.currentTime + at); }
export const setVolume = v => { vol = v; if (out) out.gain.value = v; };
export const pause = on => { if (A) on ? A.suspend() : A.resume(); };
export function listener(x, y, z, yaw) { L.x = x; L.y = y; L.z = z; if (!A) return; const l = A.listener, f = [-Math.sin(yaw), 0, -Math.cos(yaw)]; if (l.positionX) { const t = A.currentTime; l.positionX.setValueAtTime(x, t); l.positionY.setValueAtTime(y, t); l.positionZ.setValueAtTime(z, t); l.forwardX.setValueAtTime(f[0], t); l.forwardY.setValueAtTime(0, t); l.forwardZ.setValueAtTime(f[2], t); } else { l.setPosition(x, y, z); l.setOrientation(...f, 0, 1, 0); } }
function bus(pos, g = 1, wet = .25, ref = 5) {
  const v = A.createGain(); v.gain.value = g; let end = v;
  if (pos) { const d = Math.hypot(pos.x - L.x, (pos.y ?? L.y) - L.y, pos.z - L.z), f = A.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = Math.max(900, 17000 * Math.exp(-d / 28)); const p = A.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = ref; p.rolloffFactor = 1.15; const q = p.positionX; if (q) { p.positionX.value = pos.x; p.positionY.value = pos.y ?? L.y; p.positionZ.value = pos.z; } else p.setPosition(pos.x, pos.y ?? L.y, pos.z); v.connect(f).connect(p); end = p; wet = Math.min(.8, wet + d / 70); }
  end.connect(out); const w = A.createGain(); w.gain.value = wet; end.connect(w).connect(rev); return v;
}
function burst(to, t, len, type, f0, f1, g, q = .7) { const s = A.createBufferSource(); s.buffer = noise; const f = A.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + len); const e = A.createGain(); e.gain.setValueAtTime(g, t); e.gain.exponentialRampToValueAtTime(.0008, t + len); s.connect(f).connect(e).connect(to); s.start(t, Math.random() * 1.5, len + .02); }
function tone(to, t, len, type, f0, f1, g, a = .001) { const o = A.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + len); const e = A.createGain(); e.gain.setValueAtTime(.0001, t); e.gain.exponentialRampToValueAtTime(g, t + a); e.gain.exponentialRampToValueAtTime(.0008, t + len); o.connect(e).connect(to); o.start(t); o.stop(t + len + .02); }
const near = (p, r) => !p || Math.hypot(p.x - L.x, p.z - L.z) < r;
const LOUD = { goeland: .62, cormoran: .9, sterne: .55, bernache: 1, fregate: .74, albatros: .84, heron: 1.12 };
export const play = {
  shot(k, pos) { if (!A || !LOUD[k]) return; sample(bus(pos, pos ? .78 : .46, k === 'heron' ? .4 : .2, 9), k, LOUD[k]); },
  frole(pos) { if (!A) return; sample(bus(pos, .9, .1, 2), 'frole', .8); },
  step(pos, wet) { if (!A || !near(pos, 24)) return; const t = A.currentTime, v = bus(pos, pos ? .5 : .16, .1, 2.6); if (wet) { burst(v, t, .16, 'bandpass', 900 + Math.random() * 500, 2600, .5, 1.6); burst(v, t + .03, .12, 'highpass', 2200, 4200, .16); } else { burst(v, t, .05, 'lowpass', 900 + Math.random() * 300, 180, .9); burst(v, t + .035, .035, 'bandpass', 2300 + Math.random() * 900, 1500, .14, 2); } },
  land(pos, h) { if (!A || !near(pos, 24)) return; const v = bus(pos, .35 + h * .04, .15, 3), t = A.currentTime; burst(v, t, .1, 'lowpass', 700, 90, 1); },
  click(f = 2400, g = .25, d = 0, pos) { if (!A || !near(pos, 18)) return; const v = bus(pos, 1, .08, 2.5); sample(v, 'clic', g * 1.5, f / 2400, d); burst(v, A.currentTime + d, .025, 'bandpass', f * .8, f * .5, g * 1.4, 1.2); },
  reload(len, pos) { this.click(1700, .32, len * .16, pos); this.click(1200, .4, len * .56, pos); this.click(2600, .34, len * .82, pos); this.click(1900, .4, len * .88, pos); },
  hit(head) { if (!A) return; sample(bus(null, .5, 0), head ? 'tete' : 'corps', head ? 1 : .85); },
  hurt() { if (!A) return; const v = bus(null, .8, .05); sample(v, 'corps', 1, .8); burst(v, A.currentTime, .1, 'lowpass', 500, 90, 1); },
  wall(pos, mat) { if (!A || !near(pos, 26)) return; sample(bus(pos, .6, .2, 3), mat === 'crate' ? 'crate' : 'mur', .8); },
  boom(pos, big) { if (!A) return; sample(bus(pos, big ? 1.8 : 1.4, .5, big ? 30 : 13), big ? 'boumgros' : 'boum', 1); },
  bang(pos) { if (!A) return; const v = bus(pos, 1.2, .6, 12), t = A.currentTime; burst(v, t, .3, 'bandpass', 4200, 900, 1.6, .5); tone(v, t, .1, 'sine', 320, 80, .9); },
  ring(s) { if (!A) return; const v = bus(null, .12, 0); tone(v, A.currentTime, s, 'sine', 3800, 3700, .5, .05); },
  hiss(pos) { if (!A) return; burst(bus(pos, .8, .3, 5), A.currentTime, 1.9, 'bandpass', 3600, 1500, .6, .6); },
  tink(pos) { if (!A || !near(pos, 20)) return; const v = bus(pos, .4, .2, 3); sample(v, 'clic', .5, .55 + Math.random() * .12); },
  beep(pos) { if (!A) return; tone(bus(pos, .55, .3, 6), A.currentTime, .11, 'square', 1870, 1870, .16); },
  swing(pos) { if (!A) return; burst(bus(pos, .4, .1, 3), A.currentTime, .16, 'bandpass', 700, 2100, .7, 1.4); },
  jingle(win) { if (!A) return; const v = bus(null, .3, .5), t = A.currentTime; (win ? [392, 494, 587, 784] : [440, 392, 330, 262]).forEach((f, i) => { tone(v, t + i * .13, .55, 'triangle', f, f, .5, .01); tone(v, t + i * .13, .4, 'sine', f * 2, f * 2, .12, .01); }); },
  zap(pos) { if (!A) return; const v = bus(pos, 1, .5, 9), t = A.currentTime; for (let i = 0; i < 4; i++) burst(v, t + i * .045, .07, 'bandpass', 5200 - i * 700, 1600, 1, 1.2); tone(v, t, .3, 'sawtooth', 140, 45, .35); },
  whoosh(pos, up) { if (!A) return; const v = bus(pos, .9, .5, 7), t = A.currentTime; burst(v, t, .4, 'bandpass', up ? 500 : 2600, up ? 3200 : 400, .9, 1.6); tone(v, t, .35, 'sine', up ? 330 : 620, up ? 990 : 180, .3, .02); },
  devore(pos) { if (!A || !near(pos, 16)) return; const v = bus(pos, .7, .1, 3), t = A.currentTime; for (const d of [0, .11, .2]) { burst(v, t + d, .07, 'lowpass', 1500, 260, .9, 1.2); burst(v, t + d + .02, .03, 'bandpass', 3200, 1500, .3, 1); } },
  chill(pos) { if (!A || !near(pos, 22)) return; const v = bus(pos, .35, .4, 5), t = A.currentTime; for (const f of [2400, 3100, 3900]) tone(v, t, .25, 'sine', f, f * .92, .18); },
  crit(pos) { if (!A || !near(pos, 26)) return; const v = bus(pos, .6, .2, 6), t = A.currentTime; tone(v, t, .16, 'square', 190, 70, .35); burst(v, t, .08, 'bandpass', 1900, 700, 1, 1.4); },
  level() { if (!A) return; const v = bus(null, .32, .6), t = A.currentTime; [523, 659, 784, 1047, 1319].forEach((f, i) => tone(v, t + i * .075, .7, 'triangle', f, f, .45, .01)); },
  tick(f = 900) { if (!A) return; tone(bus(null, .22, 0), A.currentTime, .05, 'triangle', f, f * .9, .5); }, cash() { this.click(3200, .2); this.click(4200, .16, .07); },
};
function ambient() {
  const s = A.createBufferSource(); s.buffer = noise; s.loop = true; const f = A.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420; const g = A.createGain(); g.gain.value = .035; const o = A.createOscillator(), og = A.createGain(); o.frequency.value = .11; og.gain.value = .018; o.connect(og).connect(g.gain); s.connect(f).connect(g).connect(out); s.start(); o.start();
  const gull = () => { if (A.state === 'running') { const v = bus({ x: L.x + (Math.random() - .5) * 60, y: 22, z: L.z + (Math.random() - .5) * 60 }, .5, .7, 12); let t = A.currentTime; const n = 2 + (Math.random() * 3 | 0); for (let i = 0; i < n; i++) { tone(v, t, .26, 'sawtooth', 1250 + Math.random() * 200, 820, .05, .05); t += .3; } } setTimeout(gull, 9000 + Math.random() * 16000); }; setTimeout(gull, 5000);
}
