// Coups de feu, impacts et explosions calculés une fois puis rejoués : du bruit façonné et saturé, sans note de musique.
// Un tir = claquement très bref, souffle dont l'aigu s'éteint vite, coup sourd, mécanique, échos de la rue.
const bruit = () => Math.random() * 2 - 1, exp = Math.exp, tanh = Math.tanh;
/* filtre à un pôle, assez pour sculpter du bruit */
const pole = (f, sr) => 1 - exp(-6.2832 * f / sr);
/* résonance courte : une pièce de métal ou de bois frappée */
function frappe(o, sr, t0, modes, g, dur) { const s = t0 * sr | 0; for (const [f, a] of modes) { const w = 6.2832 * f / sr, p = Math.random() * 6; for (let i = 0, n = Math.min(o.length - s, dur * 7 * sr | 0); i < n; i++) o[s + i] += Math.sin(w * i + p) * a * g * exp(-i / (dur * sr)); } for (let i = 0, n = Math.min(o.length - s, .004 * sr | 0); i < n; i++) o[s + i] += bruit() * g * .8 * (1 - i / n); }
function fin(o, drive, crete) { let m = 0, c = 0; for (let i = 0; i < o.length; i++) { c += (o[i] - c) * .002; o[i] = tanh((o[i] - c) * drive); const a = Math.abs(o[i]); if (a > m) m = a; } const n = o.length, k = crete / (m || 1), f = Math.min(n, 900); for (let i = 0; i < n; i++) o[i] *= k * (i > n - f ? (n - i) / f : 1); return o; }

/* dur : souffle (s) ; haut, bas : coupure de l'aigu au départ et à la fin (Hz) ; corps : coup sourd (Hz) ; g : poids du coup sourd ; queue : échos (s) */
export const FEU = {
  goeland: { dur: .026, haut: 9500, bas: 900, corps: 170, g: .9, queue: .09, meca: .034, acier: .10, drive: 2.6 },
  cormoran: { dur: .046, haut: 8200, bas: 520, corps: 105, g: 1.5, queue: .17, meca: .06, acier: .08, drive: 3.4 },
  sterne: { dur: .022, haut: 9000, bas: 1000, corps: 190, g: .75, queue: .07, meca: .03, acier: .13, drive: 2.4 },
  bernache: { dur: .07, haut: 6500, bas: 380, corps: 82, g: 1.9, queue: .24, meca: 0, acier: 0, drive: 3.8 },
  fregate: { dur: .034, haut: 10500, bas: 750, corps: 135, g: 1.1, queue: .13, meca: .036, acier: .09, drive: 3 },
  albatros: { dur: .043, haut: 8800, bas: 560, corps: 112, g: 1.4, queue: .16, meca: .045, acier: .11, drive: 3.4 },
  heron: { dur: .075, haut: 11000, bas: 420, corps: 74, g: 2, queue: .34, meca: 0, acier: 0, drive: 4.2 },
};
export function tir(k, sr) {
  const c = FEU[k], n = (c.queue * 4.2 + .12) * sr | 0, o = new Float32Array(n), v = .94 + Math.random() * .12; let a = 0, b = 0, d = 0, e = 0, h = 0, l = 0; const kc = pole(c.corps * v * 1.5, sr), kd = pole(c.corps * .45, sr), kq = pole(1500, sr);
  for (let i = 0; i < n; i++) {
    const t = i / sr, x = bruit(), y = bruit(), u = 1 - exp(-t / .0004);
    const onde = t < .0011 ? 1 - t / .00055 : 0;                                       // onde de choc : un aller-retour d'une milliseconde
    const claque = x * exp(-t / .0022) * 1.1;
    const kf = pole((c.bas + (c.haut - c.bas) * exp(-t / (c.dur * .45))) * v, sr); a += (x - a) * kf; b += (a - b) * kf; const souffle = (b * 1.9 + a * .5) * exp(-t / c.dur) * u;
    d += (y - d) * kc; e += (d - e) * kc; h += (e - h) * kd; const sourd = (e - h) * 9 * c.g * exp(-t / (c.dur * 1.5)) * (1 - exp(-t / .0025));
    l += (y - l) * kq * exp(-t / (c.queue * 1.6)); const q = l * .2 * exp(-t / c.queue) * (1 - exp(-t / .03));
    o[i] = onde * 1.2 + claque + souffle * 1.35 + sourd + q;
  }
  for (const [r, g] of [[.019, .2], [.037, .15], [.061, .11], [.094, .08]]) { const s = r * (.85 + Math.random() * .3) * (.6 + c.queue * 3) * sr | 0; let m = 0; for (let i = n - 1; i >= s; i--) { m += (o[i - s] - m) * .22; o[i] += m * g; } }   // façades proches
  fin(o, c.drive, 1); if (c.meca) { frappe(o, sr, c.meca, [[2380 * v, .5], [3910 * v, .4], [5730 * v, .3]], c.acier, .005); frappe(o, sr, c.meca * 1.75, [[1740 * v, .5], [3120 * v, .4], [4870 * v, .25]], c.acier * .8, .006); } return o;
}
export function impact(mat, sr) {
  const n = .26 * sr | 0, o = new Float32Array(n), v = .85 + Math.random() * .3; let a = 0, b = 0; const bois = mat === 'crate';
  for (let i = 0; i < n; i++) { const t = i / sr, x = bruit(), k = pole((bois ? 1500 : 5200) * v * exp(-t / .03) + 320, sr); a += (x - a) * k; b += (a - b) * k; o[i] = x * exp(-t / .0012) * .9 + b * 2.2 * exp(-t / (bois ? .017 : .012)); }
  if (bois) frappe(o, sr, .0005, [[310 * v, .8], [540 * v, .5], [870 * v, .3]], .5, .012);
  else for (let j = 0; j < 9; j++) { const s = (.02 + Math.random() * .17) * sr | 0, g = .22 * Math.random() * (1 - s / n), l = (.0015 + Math.random() * .003) * sr | 0; for (let i = 0; i < l * 3 && s + i < n; i++) o[s + i] += bruit() * g * exp(-i / l); }   // éclats de plâtre qui retombent
  return fin(o, 1.8, .9);
}
export function touche(tete, sr) {      // balle qui porte : mat au corps, casque frappé à la tête
  const n = .16 * sr | 0, o = new Float32Array(n); let a = 0, b = 0;
  for (let i = 0; i < n; i++) { const t = i / sr, x = bruit(), k = pole(tete ? 2600 : 900 * exp(-t / .03) + 160, sr); a += (x - a) * k; b += (a - b) * k; o[i] = x * exp(-t / .0009) * (tete ? .9 : .35) + b * (tete ? 1.6 : 4) * exp(-t / (tete ? .012 : .024)); }
  if (tete) frappe(o, sr, .0004, [[1870, .5], [2930, .45], [4310, .35], [6120, .2]], .55, .013); return fin(o, 2, .9);
}
export function sifflet(sr) {      // balle qui frôle : un claquement sec et un souffle, pas une note
  const n = .13 * sr | 0, o = new Float32Array(n); let a = 0, b = 0;
  for (let i = 0; i < n; i++) { const t = i / sr, x = bruit(), k = pole(7500 * exp(-t / .028) + 700, sr); a += (x - a) * k; b += (x - b) * pole(900, sr); o[i] = (t < .0007 ? 1 - t / .00035 : 0) * .9 + x * exp(-t / .0012) * .7 + (a - b) * .75 * exp(-t / .026); } return fin(o, 1.6, .8);
}
export function explosion(gros, sr) {
  const T = gros ? 3 : 1.7, n = T * sr | 0, o = new Float32Array(n), D = gros ? .5 : .2; let a = 0, b = 0, d = 0, e = 0, h = 0; const kc = pole(gros ? 75 : 95, sr), kd = pole(28, sr);
  for (let i = 0; i < n; i++) { const t = i / sr, x = bruit(), y = bruit(), k = pole((gros ? 4200 : 6000) * exp(-t / (D * .35)) + 260, sr); a += (x - a) * k; b += (a - b) * k; d += (y - d) * kc; e += (d - e) * kc; h += (e - h) * kd; const gr = .7 + .3 * Math.sin(t * 47 + Math.sin(t * 19) * 3); o[i] = (t < .002 ? 1 - t / .001 : 0) * 1.5 + x * exp(-t / .003) * 1.2 + b * 2.4 * exp(-t / D) * (t > .05 ? gr : 1) + (e - h) * 17 * exp(-t / (D * 1.5)) * (1 - exp(-t / .004)); }
  for (let j = 0; j < (gros ? 40 : 18); j++) { const s = (.18 + Math.random() * T * .55) * sr | 0, g = .12 * Math.random() * (1 - s / n), l = (.002 + Math.random() * .006) * sr | 0; for (let i = 0; i < l * 4 && s + i < n; i++) o[s + i] += bruit() * g * exp(-i / l); }   // gravats
  return fin(o, 3, 1);
}
export function clic(sr) { const n = .05 * sr | 0, o = new Float32Array(n); frappe(o, sr, 0, [[2140, .5], [3530, .45], [5210, .3]], .8, .005); return fin(o, 1.2, .8); }
