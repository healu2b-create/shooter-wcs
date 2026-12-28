// Tous les sons sont fabriqués à la volée avec Web Audio.
let A = null, out, rev, noise, vol = .7; const L = { x: 0, y: 0, z: 0 };
export function wake() {
  if (A) { A.resume(); return; } try { A = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
  out = A.createGain(); out.gain.value = vol; const c = A.createDynamicsCompressor(); c.threshold.value = -14; c.ratio.value = 5; c.attack.value = .002; c.release.value = .16; out.connect(c).connect(A.destination);
  noise = A.createBuffer(1, A.sampleRate * 2, A.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const n = A.sampleRate * 1.5, ir = A.createBuffer(2, n, A.sampleRate); for (let k = 0; k < 2; k++) { const e = ir.getChannelData(k); let l = 0; for (let i = 0; i < n; i++) { const t = i / n; l += ((Math.random() * 2 - 1) - l) * (.55 - .45 * t); e[i] = l * Math.pow(1 - t, 3.4) * (i < 600 ? i / 600 : 1); } }
  rev = A.createConvolver(); rev.buffer = ir; const g = A.createGain(); g.gain.value = .55; rev.connect(g).connect(out); ambient();
}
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
const GUN = { goeland: [.13, 2600, 190, .55], cormoran: [.24, 1700, 120, .95], sterne: [.1, 3000, 210, .5], bernache: [.34, 1300, 95, 1.05], fregate: [.15, 2500, 150, .72], albatros: [.19, 1800, 125, .85], heron: [.5, 1500, 85, 1.25] };
export const play = {
  shot(k, pos) { if (!A || !GUN[k]) return; const [l, f, b, g] = GUN[k], t = A.currentTime, v = bus(pos, pos ? .95 : .62, k === 'heron' ? .5 : .28, 9), r = .95 + Math.random() * .1; burst(v, t, .018, 'highpass', 5200, 3000, g * .7); burst(v, t, l, 'bandpass', f * r, f * .28, g * 1.5, .6); burst(v, t, l * 1.8, 'lowpass', f * .55, 140, g * .8); tone(v, t, l * .9, 'sine', b * r, b * .32, g * 1.25); },
  step(pos, wet) { if (!A || !near(pos, 24)) return; const t = A.currentTime, v = bus(pos, pos ? .5 : .16, .1, 2.6); if (wet) { burst(v, t, .16, 'bandpass', 900 + Math.random() * 500, 2600, .5, 1.6); burst(v, t + .03, .12, 'highpass', 2200, 4200, .16); } else { burst(v, t, .05, 'lowpass', 900 + Math.random() * 300, 180, .9); burst(v, t + .035, .035, 'bandpass', 2300 + Math.random() * 900, 1500, .14, 2); } },
  land(pos, h) { if (!A || !near(pos, 24)) return; const v = bus(pos, .35 + h * .04, .15, 3), t = A.currentTime; burst(v, t, .1, 'lowpass', 700, 90, 1); },
  click(f = 2400, g = .25, d = 0, pos) { if (!A || !near(pos, 18)) return; const v = bus(pos, 1, .08, 2.5), t = A.currentTime + d; burst(v, t, .03, 'bandpass', f, f * .6, g * 2.2, 3); tone(v, t, .03, 'square', f * .32, f * .2, g * .12); },
  reload(len, pos) { this.click(1700, .32, len * .16, pos); this.click(1200, .4, len * .56, pos); this.click(2600, .34, len * .82, pos); this.click(1900, .4, len * .88, pos); },
  hit(head) { if (!A) return; const v = bus(null, .5, 0), t = A.currentTime; if (head) { tone(v, t, .16, 'triangle', 2100, 1500, .5); tone(v, t, .1, 'sine', 3150, 2900, .25); } burst(v, t, .05, 'bandpass', head ? 3200 : 1300, 500, .6, 1.4); },
  hurt() { if (!A) return; const v = bus(null, .7, .05), t = A.currentTime; burst(v, t, .12, 'lowpass', 900, 120, 1); tone(v, t, .12, 'sine', 170, 60, .7); },
  wall(pos, mat) { if (!A || !near(pos, 26)) return; const v = bus(pos, .55, .2, 3), t = A.currentTime; burst(v, t, .07, 'bandpass', mat === 'crate' ? 700 : 2600 + Math.random() * 1600, 500, .7, 2); },
  boom(pos, big) { if (!A) return; const v = bus(pos, big ? 1.7 : 1.35, .7, big ? 30 : 13), t = A.currentTime, l = big ? 2.4 : 1.1; burst(v, t, .05, 'highpass', 3000, 1200, .8); burst(v, t, l, 'lowpass', 2400, 60, 1.8); tone(v, t, l * .7, 'sine', 95, 24, 1.8); if (big) burst(v, t + .12, 2.2, 'bandpass', 420, 90, 1.2); },
  bang(pos) { if (!A) return; const v = bus(pos, 1.2, .6, 12), t = A.currentTime; burst(v, t, .3, 'bandpass', 4200, 900, 1.6, .5); tone(v, t, .1, 'sine', 320, 80, .9); },
  ring(s) { if (!A) return; const v = bus(null, .12, 0); tone(v, A.currentTime, s, 'sine', 3800, 3700, .5, .05); },
  hiss(pos) { if (!A) return; burst(bus(pos, .8, .3, 5), A.currentTime, 1.9, 'bandpass', 3600, 1500, .6, .6); },
  tink(pos) { if (!A || !near(pos, 20)) return; const v = bus(pos, .4, .2, 3); tone(v, A.currentTime, .07, 'triangle', 1500 + Math.random() * 500, 900, .4); },
  beep(pos) { if (!A) return; tone(bus(pos, .55, .3, 6), A.currentTime, .11, 'square', 1870, 1870, .16); },
  swing(pos) { if (!A) return; burst(bus(pos, .4, .1, 3), A.currentTime, .16, 'bandpass', 700, 2100, .7, 1.4); },
  jingle(win) { if (!A) return; const v = bus(null, .3, .5), t = A.currentTime; (win ? [392, 494, 587, 784] : [440, 392, 330, 262]).forEach((f, i) => { tone(v, t + i * .13, .55, 'triangle', f, f, .5, .01); tone(v, t + i * .13, .4, 'sine', f * 2, f * 2, .12, .01); }); },
  zap(pos) { if (!A) return; const v = bus(pos, 1, .5, 9), t = A.currentTime; for (let i = 0; i < 4; i++) burst(v, t + i * .045, .07, 'bandpass', 5200 - i * 700, 1600, 1, 1.2); tone(v, t, .3, 'sawtooth', 140, 45, .35); },
  whoosh(pos, up) { if (!A) return; const v = bus(pos, .9, .5, 7), t = A.currentTime; burst(v, t, .4, 'bandpass', up ? 500 : 2600, up ? 3200 : 400, .9, 1.6); tone(v, t, .35, 'sine', up ? 330 : 620, up ? 990 : 180, .3, .02); },
  chill(pos) { if (!A || !near(pos, 22)) return; const v = bus(pos, .35, .4, 5), t = A.currentTime; for (const f of [2400, 3100, 3900]) tone(v, t, .25, 'sine', f, f * .92, .18); },
  crit(pos) { if (!A || !near(pos, 26)) return; const v = bus(pos, .6, .2, 6), t = A.currentTime; tone(v, t, .16, 'square', 190, 70, .35); burst(v, t, .08, 'bandpass', 1900, 700, 1, 1.4); },
  level() { if (!A) return; const v = bus(null, .32, .6), t = A.currentTime; [523, 659, 784, 1047, 1319].forEach((f, i) => tone(v, t + i * .075, .7, 'triangle', f, f, .45, .01)); },
  tick(f = 900) { if (!A) return; tone(bus(null, .22, 0), A.currentTime, .05, 'triangle', f, f * .9, .5); }, cash() { this.click(3200, .2); this.click(4200, .16, .07); },
};
function ambient() {
  const s = A.createBufferSource(); s.buffer = noise; s.loop = true; const f = A.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420; const g = A.createGain(); g.gain.value = .035; const o = A.createOscillator(), og = A.createGain(); o.frequency.value = .11; og.gain.value = .018; o.connect(og).connect(g.gain); s.connect(f).connect(g).connect(out); s.start(); o.start();
  const gull = () => { if (A.state === 'running') { const v = bus({ x: L.x + (Math.random() - .5) * 60, y: 22, z: L.z + (Math.random() - .5) * 60 }, .5, .7, 12); let t = A.currentTime; const n = 2 + (Math.random() * 3 | 0); for (let i = 0; i < n; i++) { tone(v, t, .26, 'sawtooth', 1250 + Math.random() * 200, 820, .05, .05); t += .3; } } setTimeout(gull, 9000 + Math.random() * 16000); }; setTimeout(gull, 5000);
}
