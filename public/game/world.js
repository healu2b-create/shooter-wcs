// Décor : textures calculées à l'ouverture, maisons, bassins de sel, ciel. Aucun fichier image.
import * as T from 'three';
import { rng } from './map.js';
let M;      // carte en cours de construction

/* ---------- bruit périodique ---------- */
const hash = (x, y, s) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 2147483647 ^ 971); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const sm = t => t * t * (3 - 2 * t), mod = (a, n) => ((a % n) + n) % n;
function vn(u, v, f, s) { const x = u * f, y = v * f, a = Math.floor(x), b = Math.floor(y), p = sm(x - a), q = sm(y - b), h = (i, j) => hash(mod(i, f), mod(j, f), s); return (h(a, b) * (1 - p) + h(a + 1, b) * p) * (1 - q) + (h(a, b + 1) * (1 - p) + h(a + 1, b + 1) * p) * q; }
const fbm = (u, v, f, s, o = 4) => { let a = .5, r = 0, n = 0; for (let i = 0; i < o; i++) { r += a * vn(u, v, f, s + i); n += a; a *= .5; f *= 2; } return r / n; };
function voro(u, v, f, s) { const x = u * f, y = v * f, a = Math.floor(x), b = Math.floor(y); let d1 = 9, d2 = 9, id = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const h = mod(a + i, f), k = mod(b + j, f), px = a + i + .12 + .76 * hash(h, k, s), py = b + j + .12 + .76 * hash(h, k, s + 9), d = Math.hypot(px - x, py - y); if (d < d1) { d2 = d1; d1 = d; id = hash(h, k, s + 5); } else if (d < d2) d2 = d; } return [d1, d2, id]; }
const mix = (a, b, t) => a + (b - a) * t, clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;

export function texture(n, fn, bump = 2, aniso = 8) {     // fn(u,v) -> [hauteur, r, g, b, rugosité]
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = n; return c; }, A = mk(), B = mk(), C = mk();
  const ca = A.getContext('2d'), cb = B.getContext('2d'), cc = C.getContext('2d'), a = ca.createImageData(n, n), b = cb.createImageData(n, n), r = cc.createImageData(n, n), h = new Float32Array(n * n);
  for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i++) { const o = fn(x / n, y / n); h[i] = o[0]; const k = i * 4; a.data[k] = clamp(o[1]) * 255; a.data[k + 1] = clamp(o[2]) * 255; a.data[k + 2] = clamp(o[3]) * 255; a.data[k + 3] = 255; r.data[k] = 0; r.data[k + 1] = clamp(o[4] ?? .9) * 255; r.data[k + 2] = 0; r.data[k + 3] = 255; }
  for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i++) { const g = (X, Y) => h[mod(Y, n) * n + mod(X, n)], dx = (g(x - 1, y) - g(x + 1, y)) * bump * n / 256, dy = (g(x, y - 1) - g(x, y + 1)) * bump * n / 256, l = 1 / Math.hypot(dx, dy, 1), k = i * 4; b.data[k] = (dx * l * .5 + .5) * 255; b.data[k + 1] = (-dy * l * .5 + .5) * 255; b.data[k + 2] = (l * .5 + .5) * 255; b.data[k + 3] = 255; }
  ca.putImageData(a, 0, 0); cb.putImageData(b, 0, 0); cc.putImageData(r, 0, 0);
  const t = (c, s) => { const x = new T.CanvasTexture(c); x.wrapS = x.wrapT = T.RepeatWrapping; x.anisotropy = aniso; if (s) x.colorSpace = T.SRGBColorSpace; return x; };
  return { map: t(A, true), normalMap: t(B), roughnessMap: t(C), canvas: A };
}
export function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t; }

/* ---------- matières ---------- */
export function aoPatch(m) {   // l'occlusion calculée par sommet n'assombrit que la lumière ambiante ; « rim » : liseré de la couleur du camp
  const rim = m.userData.rim; m.customProgramCacheKey = () => rim ? 'rim' : 'ao';
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float ao; varying float vAo;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAo = ao;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vAo;' + (rim ? '\nuniform vec3 rim;' : '')).replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= vAo; reflectedLight.indirectSpecular *= vAo * vAo;');
    if (rim) { s.uniforms.rim = { value: new T.Color(...rim) }; s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight += rim * pow(1. - saturate(dot(normal, normalize(vViewPosition))), 2.6);\n#include <opaque_fragment>'); }
  }; return m;
}
function materials(N) {
  const big = N; N = Math.min(N, 512);
  const mat = (t, o = {}) => aoPatch(new T.MeshStandardMaterial({ map: t.map, normalMap: t.normalMap, roughnessMap: t.roughnessMap, vertexColors: true, metalness: 0, ...o }));
  const plaster = texture(big, (u, v) => { const n = fbm(u, v, 5, 3, 5), f = fbm(u, v, 40, 8, 2), p = fbm(u, v, 3, 21, 4), chip = clamp((p + (f - .5) * .07 - .735) * 60), stain = fbm(u, v * .4, 9, 31, 3); const c = .9 + (n - .5) * .16 + (f - .5) * .07 - clamp(stain - .56) * .32; return [n * .5 + f * .34 - chip * .7, mix(c, .74, chip), mix(c * .99, .66, chip), mix(c * .97, .55, chip), .93]; }, 2.4);
  const pave = texture(big, (u, v) => { const w = .035 * (fbm(u, v, 6, 4, 2) - .5), [a, b, id] = voro(mod(u + w, 1), mod(v + w, 1), 7, 2), e = clamp((b - a) * 7), n = fbm(u, v, 14, 6, 4), g = .62 + id * .2 + (n - .5) * .22, s = sm(e); return [s * .8 + n * .3, mix(.62, g * 1.06, s), mix(.55, g * .985, s), mix(.44, g * .86, s), mix(.97, .8, s)]; }, 3.2);
  const stone = texture(N, (u, v) => { const row = Math.floor(v * 4), uu = mod(u * 2 + (row % 2) * .5, 2), k = Math.floor(uu), fu = uu - k, fv = v * 4 - row, e = clamp(Math.min(fu, 1 - fu) * 26) * clamp(Math.min(fv, 1 - fv) * 13), n = fbm(u, v, 10, 12, 5), id = hash(k, row, 3), g = .74 + id * .12 + (n - .5) * .26; return [sm(e) * .7 + n * .45, g * mix(.72, 1.03, e), g * mix(.68, .97, e), g * mix(.6, .86, e), .88]; }, 2.6);
  const salt = texture(N / 2, (u, v) => { const [a, b] = voro(u, v, 6, 14), e = 1 - clamp((b - a) * 9), n = fbm(u, v, 20, 9, 3), g = .86 + n * .16; return [e * .7 + n * .4, g + e * .06, g * .93 + e * .08, g * .92 + e * .09, .8]; }, 2.6);
  const tile = texture(N / 2, (u, v) => { const row = Math.floor(v * 6), fv = v * 6 - row, x = mod(u * 8 + (row % 2) * .5, 8), k = Math.floor(x), fx = x - k, arch = Math.sin(fx * Math.PI), id = hash(k, row, 8), n = fbm(u, v, 24, 5, 3), sh = clamp(fv * 5), g = (.75 + id * .3 + (n - .5) * .3) * mix(.55, 1, sh) * mix(.62, 1, arch); return [arch * .9 + fv * .5, g * .82, g * .45, g * .32, .86]; }, 4);
  const crate = texture(N, (u, v) => { const b = .1, edge = u < b || u > 1 - b || v < b || v > 1 - b, d = Math.abs(u - v) < .055 && !edge, hor = edge && (v < b || v > 1 - b), pl = edge || d ? 0 : Math.floor((v - b) / .16), fr = edge || d ? .5 : ((v - b) / .16) % 1, gx = hor || !edge ? u : v, gy = hor || !edge ? v : u; const gr = fbm(gx * .5, gy, 4, 17, 2) * .4 + vn(gx * .25, gy, 64, 19) * .6, seam = edge || d ? 1 : clamp(Math.min(fr, 1 - fr) * 12); const rim = edge ? clamp(Math.min(Math.abs(u - b), Math.abs(u - 1 + b), Math.abs(v - b), Math.abs(v - 1 + b)) * 60 + .3) : 1; const g = (.62 + hash(pl, 3, 4) * .14 + (gr - .5) * .34 + (edge || d ? .1 : 0)) * mix(.35, 1, seam) * mix(.6, 1, rim); return [(edge ? 1.2 : d ? .95 : .35) + gr * .16 + seam * .2, g, g * .74, g * .46, .82]; }, 2.6);
  { const g = crate.canvas.getContext('2d'), n = N; g.save(); g.translate(n * .5, n * .5); g.globalAlpha = .78; g.fillStyle = '#4a1f24'; g.textAlign = 'center'; g.font = `800 ${n * .17}px "Hanken Grotesk", Arial, sans-serif`; g.fillText('SEL', -n * .16, n * .3); g.font = `800 ${n * .09}px "Big Shoulders", "Arial Narrow", sans-serif`; g.fillText('GROS 50 KG', n * .1, -n * .26); g.restore(); crate.map.needsUpdate = true; }
  const slat = texture(N / 4, (u, v) => { const f = mod(v * 14, 1), e = u < .08 || u > .92, n = fbm(u * .3, v, 20, 2, 3), g = .82 + (n - .5) * .3; return e ? [1, g, g, g, .7] : [.2 + f * .8, g * mix(.45, 1, f), g * mix(.45, 1, f), g * mix(.45, 1, f), .7]; }, 2);
  const fabric = texture(N / 4, (u, v) => { const s = mod(u * 4, 1) < .5, n = fbm(u, v, 30, 2, 2), g = .9 + (n - .5) * .16; return [n * .3, s ? g : g * .82, s ? g * .97 : g * .3, s ? g * .92 : g * .34, .95]; }, 1);
  const plain = { map: null, normalMap: null, roughnessMap: null };
  return {
    plaster: mat(plaster, { normalScale: new T.Vector2(.7, .7) }), pave: mat(pave), stone: mat(stone), salt: mat(salt), tile: mat(tile, { side: T.DoubleSide }), crate: mat(crate), slat: mat(slat), fabric: mat(fabric, { side: T.DoubleSide }),
    paint: mat(plain, { roughness: .62 }), metal: mat(plain, { roughness: .42, metalness: .75 }), glass: mat(plain, { roughness: .08, metalness: .2 }), glow: new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
  };
}

/* ---------- assemblage de géométrie ---------- */
const col = new T.Color(), DIRS = [];
{ const n = 18; for (let i = 0; i < n; i++) { const y = (i + .5) / n, r = Math.sqrt(1 - y * y), a = i * 2.39996; DIRS.push([Math.cos(a) * r, y, Math.sin(a) * r]); } }
export function aoAt(x, y, z, nx, ny, nz) {
  const near = M.around(x, z); let o = 0, w = 0; for (const [a, b, c] of DIRS) { let dx, dy, dz; if (ny > .5) { dx = a; dy = b; dz = c; } else if (ny < -.5) { dx = a; dy = -b; dz = c; } else if (Math.abs(nx) > .5) { dx = b * nx; dy = a; dz = c; } else { dx = a; dy = c; dz = b * nz; } const k = .35 + b; w += k; const h = M.ray(x + nx * .04, y + ny * .04, z + nz * .04, dx, dy, dz, 7, near); if (h) o += k * Math.pow(1 - h.t / 7, .8); }
  const s = 1 - o / w; return .06 + .94 * Math.pow(clamp(s * 1.12), 1.25);
}
export class Bag {
  constructor() { this.b = {}; }
  get(m) { return this.b[m] ||= { p: [], n: [], u: [], c: [], a: [] }; }
  tri(m, P, N, U, C, A) { const g = this.get(m); for (let i = 0; i < 3; i++) { g.p.push(...P[i]); g.n.push(...N[i]); g.u.push(...U[i]); g.c.push(...C); g.a.push(A[i]); } }
  quad(m, a, b, c, d, n, uv, C, A) { this.tri(m, [a, b, c], [n, n, n], [uv[0], uv[1], uv[2]], C, [A[0], A[1], A[2]]); this.tri(m, [a, c, d], [n, n, n], [uv[0], uv[2], uv[3]], C, [A[0], A[2], A[3]]); }
  // boîte découpée en carreaux d'environ 1 m, avec occlusion par sommet ; les morceaux cachés sont sautés
  box(m, x0, y0, z0, x1, y1, z1, color, { s = 1, cell = 1, own = null, unit = false, faces = 'xXyYzZ', bake = true, shade = null } = {}) {
    const lo = [x0, y0, z0], hi = [x1, y1, z1]; col.set(color); const base = [col.r, col.g, col.b];
    for (const f of faces) {
      const ax = 'xyz'.indexOf(f.toLowerCase()), sg = f === f.toLowerCase() ? -1 : 1, U = ax === 0 ? 2 : 0, V = ax === 1 ? 2 : 1, n = [0, 0, 0]; n[ax] = sg; const w = sg > 0 ? hi[ax] : lo[ax];
      const nu = Math.max(1, Math.round((hi[U] - lo[U]) / cell)), nv = Math.max(1, Math.round((hi[V] - lo[V]) / cell)), vis = [];
      const at = (i, j) => { const p = [0, 0, 0]; p[ax] = w; p[U] = mix(lo[U], hi[U], i / nu); p[V] = mix(lo[V], hi[V], j / nv); return p; };
      const A = new Float32Array((nu + 1) * (nv + 1)).fill(-1), ao = (i, j) => { const k = j * (nu + 1) + i; if (A[k] >= 0) return A[k]; if (!bake) return A[k] = 1; const p = at(i, j), q = p.slice(); q[U] += i === 0 ? .06 : i === nu ? -.06 : 0; q[V] += j === 0 ? .06 : j === nv ? -.06 : 0; return A[k] = aoAt(...q, ...n); };
      const flip = (ax === 0 ? -1 : ax === 1 ? -1 : 1) * sg < 0;
      const uv = (i, j, p) => unit ? [(ax === 0) === (sg > 0) ? 1 - i / nu : i / nu, j / nv] : ax === 1 ? [p[0] / s, p[2] / s] : [p[U] / s, p[1] / s];
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
        const c = at(i + .5, j + .5); c[ax] += sg * .03; const eu = Math.max(0, (hi[U] - lo[U]) / nu / 2 - .01), ev = Math.max(0, (hi[V] - lo[V]) / nv / 2 - .01); let hid = false;
        const X = ax === 0 ? 0 : eu, Y = ax === 1 ? 0 : ev, Z = ax === 0 ? eu : ax === 1 ? ev : 0; for (const b of M.around(c[0], c[2])) if (b !== own && b.kind !== 'hidden' && c[0] - X > b.x0 && c[0] + X < b.x1 && c[1] - Y > b.y0 && c[1] + Y < b.y1 && c[2] - Z > b.z0 && c[2] + Z < b.z1) { hid = true; break; } if (hid) continue;
        const a = at(i, j), b = at(i + 1, j), d = at(i + 1, j + 1), e = at(i, j + 1), C = shade ? shade(c, base, n) : base;
        if (flip) this.quad(m, a, e, d, b, n, [uv(i, j, a), uv(i, j + 1, e), uv(i + 1, j + 1, d), uv(i + 1, j, b)], C, [ao(i, j), ao(i, j + 1), ao(i + 1, j + 1), ao(i + 1, j)]);
        else this.quad(m, a, b, d, e, n, [uv(i, j, a), uv(i + 1, j, b), uv(i + 1, j + 1, d), uv(i, j + 1, e)], C, [ao(i, j), ao(i + 1, j), ao(i + 1, j + 1), ao(i, j + 1)]);
      }
    }
  }
  // n'importe quelle géométrie three, placée par une matrice
  geo(m, g, mtx, color, ao = 1, uvs = 1) {
    if (g.index) g = g.toNonIndexed(); const P = g.attributes.position, N = g.attributes.normal, V = g.attributes.uv, v = new T.Vector3(), nm = new T.Matrix3().getNormalMatrix(mtx), o = this.get(m); col.set(color);
    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(mtx); o.p.push(v.x, v.y, v.z); const a = typeof ao === 'function' ? ao(v) : ao; v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); o.n.push(v.x, v.y, v.z); o.u.push(V ? V.getX(i) * uvs : 0, V ? V.getY(i) * uvs : 0); o.c.push(col.r, col.g, col.b); o.a.push(a); }
  }
  meshes(mats, { cast = true, receive = true } = {}) {
    const out = new T.Group(); for (const k in this.b) { const b = this.b[k], g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(b.p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(b.n, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(b.u, 2)); g.setAttribute('color', new T.Float32BufferAttribute(b.c, 3)); g.setAttribute('ao', new T.Float32BufferAttribute(b.a, 1)); const m = new T.Mesh(g, mats[k]); m.name = k; m.castShadow = cast && k !== 'glow'; m.receiveShadow = receive; out.add(m); } return out;
  }
}
export const mtx = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz, 'YXZ')), new T.Vector3(sx, sy, sz));

/* ---------- ciel ---------- */
export const SUN = new T.Vector3(.62, .62, .48).normalize();
function sky() {
  const m = new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, fog: false, uniforms: { sun: { value: SUN }, time: { value: 0 } },
    vertexShader: 'varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position,1.); gl_Position = p.xyww; }',
    fragmentShader: `varying vec3 d; uniform vec3 sun; uniform float time;
      float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
      float f(vec2 p){ float a=.5,r=0.; for(int i=0;i<5;i++){ r+=a*n(p); p=p*2.03+7.1; a*=.5; } return r; }
      void main(){ vec3 v=normalize(d); float y=max(v.y,0.), s=max(dot(v,sun),0.);
        vec3 c=mix(vec3(.72,.87,.93),vec3(.08,.38,.74),pow(smoothstep(0.,.75,y),.62)); c=mix(c,vec3(1.,.86,.72),pow(1.-y,9.)*.45);
        c+=vec3(1.,.82,.55)*(pow(s,9.)*.16+pow(s,220.)*.7)+vec3(1.,.95,.85)*smoothstep(.9994,.9997,s)*14.;
        vec2 q=v.xz/(y+.13)*1.05+time*.004; float k=f(q*vec2(.9,1.5)), w=smoothstep(.52,.86,k)*smoothstep(.02,.2,v.y); float l=f(q*vec2(.9,1.5)+sun.xz*.25);
        c=mix(c,mix(vec3(.80,.84,.90),vec3(1.12,1.07,1.),smoothstep(-.12,.2,k-l)),w*.82);
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
  const s = new T.Mesh(new T.SphereGeometry(300, 32, 20), m); s.frustumCulled = false; s.renderOrder = -10; return s;
}

/* ---------- construction ---------- */
const WALLS = ['#f4ece0', '#e8b46e', '#e59a8a', '#f2d596', '#cfe0dc', '#d98a62', '#f6efe4', '#eec48b'], BASE = ['#3f8f93', '#b8584b', '#c78a3a', '#6c8f8b', '#a8776a'], SHUT = ['#1f7c84', '#b1423f', '#2a5f86', '#7d9b52', '#e0d6c4'];
let shared = null;      // matières et reflets : calculés une fois, partagés par toutes les cartes
export async function buildWorld(renderer, { map, detail = 512, lite = false, onStep = () => {} } = {}) {
  M = map; const kx = M.W / 40, kz = M.H / 30, group = new T.Group(), rnd = rng(4242), wait = () => new Promise(r => setTimeout(r, 0));
  shared ||= { mats: materials(detail), env: null }; const mats = shared.mats; onStep(.35); await wait();
  const B = new Bag(), dirt = (c, b, n) => { if (n[1] > .5) return b; const g = clamp((c[1] - .2) / 1.2, 0, 1) * .16 + .84, k = g * (.96 + .08 * hash(Math.floor(c[0]), Math.floor(c[2] + c[1]), 4)); return [b[0] * k, b[1] * k * .995, b[2] * k * .98]; };
  const patch = (c, b) => { const k = .9 + .16 * vn(c[0] / 80 + .5, c[2] / 80 + .5, 14, 6); return [b[0] * k, b[1] * k, b[2] * k]; };
  let i = 0; const box = new T.BoxGeometry(1, 1, 1);
  const put = (m, x, y, z, w, h, d, c, ry = 0, ao = .85, rx = 0) => B.geo(m, box, mtx(x, y, z, rx, ry, 0, w, h, d), c, ao);
  for (const b of M.boxes) {
    if (b.kind === 'hidden') continue;
    const a = [b.x0, b.y0, b.z0, b.x1, b.y1, b.z1];
    if (b.kind === 'pave') B.box('pave', ...a, '#f3e3c8', { s: 3.2, own: b, faces: 'Y', shade: patch });
    else if (b.kind === 'stone') B.box('stone', ...a, '#f1e2ca', { s: 2, own: b, faces: 'xXYzZ', cell: b.x1 - b.x0 < 2.1 ? .5 : 1, shade: patch });
    else if (b.kind === 'salt') { B.box('salt', ...a, '#f2c9c4', { s: 3, own: b, faces: 'Y' }); for (const [x0, z0, x1, z1] of [[b.x0 - .12, b.z0, b.x0 + .12, b.z1], [b.x1 - .12, b.z0, b.x1 + .12, b.z1], [b.x0, b.z0 - .12, b.x1, b.z0 + .12], [b.x0, b.z1 - .12, b.x1, b.z1 + .12]]) B.box('stone', x0, -.4, z0, x1, .035, z1, '#f6ece0', { s: 2, own: b, faces: 'xXYzZ' }); }
    else if (b.kind === 'low') { B.box('plaster', ...a, '#f4ece0', { s: 4, own: b, faces: 'xXzZ', cell: .5, shade: dirt }); B.box('stone', b.x0 - .05, b.y1 - .07, b.z0 - .05, b.x1 + .05, b.y1 + .03, b.z1 + .05, '#e9d6b8', { s: 2, own: b }); }
    else if (b.kind === 'deck') {      // plancher de l'étage : dalles dessus, poutres dessous
      B.box('pave', ...a, '#f6e6cc', { s: 3.2, own: b, faces: 'Y', shade: patch }); B.box('stone', ...a, '#e9d6b8', { s: 2, own: b, faces: 'xXzZ', cell: 1 }); B.box('slat', b.x0, b.y0, b.z0, b.x1, b.y1, b.z1, '#a87a52', { s: 1.4, own: b, faces: 'y', cell: 1 });
      const w = b.x1 - b.x0, d = b.z1 - b.z0, ns = d >= w; for (let q = 1; q < (ns ? d : w); q += 2) put('slat', ns ? (b.x0 + b.x1) / 2 : b.x0 + q, b.y0 - .1, ns ? b.z0 + q : (b.z0 + b.z1) / 2, ns ? w : .2, .22, ns ? .2 : d, '#7d5638', 0, .42);
    }
    else if (b.kind === 'pillar') { B.box('stone', ...a, '#f6ead6', { s: 2, own: b, faces: 'xXzZ', cell: .7 }); for (const y of [0, b.y1 - .22]) B.box('stone', b.x0 - .08, y, b.z0 - .08, b.x1 + .08, y + .22, b.z1 + .08, '#e9d6b8', { s: 2, cell: 1 }); }
    else if (b.kind === 'tower') {      // perchoir : tour lisse à bande bleue, sans escalier
      B.box('plaster', ...a, '#e8f1f3', { s: 4, own: b, faces: 'xXzZ', cell: 1, shade: dirt }); B.box('stone', b.x0 - .06, b.y1 - .3, b.z0 - .06, b.x1 + .06, b.y1, b.z1 + .06, '#f3e6d0', { s: 2, faces: 'xXyYzZ', cell: .6 }); B.box('paint', b.x0 - .015, 3.7, b.z0 - .015, b.x1 + .015, 4.1, b.z1 + .015, '#4aa9dc', { faces: 'xXzZ', cell: 1 });
      for (const [x, z] of [[b.x0, 0], [b.x1, 0], [0, b.z0], [0, b.z1]]) B.geo('glow', new T.OctahedronGeometry(.16, 0), mtx(x || (b.x0 + b.x1) / 2, 4.5, z || (b.z0 + b.z1) / 2, 0, 0, 0, x ? .5 : 1, 1.5, z ? .5 : 1), '#8fe0ff');
    }
    else if (b.kind === 'crate') B.box('crate', ...a, ['#fff0dc', '#e9cfae', '#dfe3d8'][Math.floor(b.v * 3)], { unit: true, own: b, faces: 'xXYzZ', cell: .7 });
    else if (b.kind === 'house') {
      const c = b.over ? '#efe2cc' : WALLS[Math.floor(b.tint * WALLS.length)], w = b.x1 - b.x0, d = b.z1 - b.z0; B.box('plaster', ...a, c, { s: 4, own: b, faces: b.over ? 'xXyYzZ' : 'xXYzZ', shade: dirt });
      if (!b.over && b.tint > .38 && Math.min(w, d) >= 4) roof(B, b, rnd); else B.box('stone', b.x0 - .1, b.y1 - .02, b.z0 - .1, b.x1 + .1, b.y1 + .26, b.z1 + .1, '#f3e6d0', { s: 2, own: b, faces: 'xXyYzZ', cell: 2, bake: false });
    }
    if (++i % 45 === 0) { onStep(.35 + .4 * i / M.boxes.length); await wait(); }
  }
  /* façades : soubassement, fenêtres, portes, auvents, lampes */
  const top = (x, z) => { let h = 0; for (const b of M.boxes) if (b.kind === 'house' && x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1) h = Math.max(h, b.y1); return h; };
  const lamps = [];
  for (let r = 0; r < M.H; r++) for (let c = 0; c < M.W; c++) for (const [dx, dz, ry] of [[1, 0, Math.PI / 2], [-1, 0, -Math.PI / 2], [0, 1, 0], [0, -1, Math.PI]]) {
    if (M.open(c, r) || M.grid[r]?.[c] === 'b' || !M.open(c + dx, r + dz)) continue; const ch = M.grid[r + dz][c + dx]; if (ch === 't') continue;
    const deck = M.up[r + dz][c + dx] === 'F'; const x = M.wx(c + .5) + dx, z = M.wz(r + .5) + dz, f = ch === '1' ? 1.2 : ch === '~' ? -.4 : 0, H = top(x - dx * .5, z - dz * .5), k = hash(c, r, dx * 3 + dz + 11), k2 = hash(c, r, dx + dz * 5 + 40), zone = (c >> 2) * 7 + (r >> 2);
    const at = (u, y, o) => [x + dx * o + (dz ? u : 0), y, z + dz * o + (dx ? u : 0)];
    if (!'<>^v'.includes(ch)) { const w = dx ? [.05, .85, 2] : [2, .85, .05]; B.box('plaster', x - w[0] / 2, f, z - w[2] / 2, x + w[0] / 2, f + .85 + hash(zone, 1, 1) * .3, z + w[2] / 2, BASE[Math.floor(hash(zone, 2, 9) * BASE.length)], { s: 4, faces: (dx > 0 ? 'X' : dx < 0 ? 'x' : dz > 0 ? 'Z' : 'z') + 'Y', shade: dirt }); }
    const along = dx ? r : c, sh = SHUT[Math.floor(hash(zone, 5, 2) * SHUT.length)], n = new T.Vector3(dx, 0, dz);
    const block = (m, u, y, o, w, h, d, cc, ao = .8) => { const p = at(u, y, o); put(m, p[0], p[1], p[2], w, h, d, cc, ry, ao); };
    const ao = aoAt(x + dx * .1, f + 3.2, z + dz * .1, dx, 0, dz);
    if (along % 2 === 0 && k < .62 && H > f + 4.7 && !deck) window_(f + 3.35); if (deck && along % 2 === 0 && k < .7 && H > 7.4) window_(5.75);
    if (along % 2 === 0 && H > f + 7.2 && k2 < .6 && !deck) window_(f + 5.9);
    function window_(y) { block('paint', 0, y, .01, .92, 1.3, .06, '#16262b', ao); block('stone', 0, y - .74, .08, 1.24, .12, .26, '#f3e6d0', ao); block('stone', 0, y + .73, .04, 1.2, .14, .16, '#f3e6d0', ao); block('paint', 0, y, .05, .05, 1.3, .05, '#efe7da', ao); block('paint', 0, y + .1, .05, .92, .05, .05, '#efe7da', ao); const shut = k2 > .82; block('slat', shut ? -.24 : -.74, y, shut ? .09 : .05, .46, 1.34, .05, sh, ao); block('slat', shut ? .24 : .74, y, shut ? .09 : .05, .46, 1.34, .05, sh, ao); if (k2 < .22) { block('paint', 0, y - .5, .24, 1.05, .2, .22, '#a3543c', ao); for (let j = 0; j < 7; j++) { const p = at(-.42 + j * .14, y - .34 + hash(j, c, r) * .1, .24 + hash(j, r, c) * .06); B.geo('paint', new T.IcosahedronGeometry(.1 + hash(j, 1, c) * .05, 0), mtx(...p), j % 3 ? '#4d7a3d' : '#e2536b', ao); } } }
    if (along % 2 === 1 && f === 0 && k2 > .7 && k < .7) { block('stone', 0, 1.18, .03, 1.5, 2.36, .1, '#f1e2ca', ao); block('slat', 0, 1.08, .07, 1.12, 2.12, .08, sh, ao); block('metal', .4, 1.05, .14, .05, .16, .06, '#d6b26a', ao); block('stone', 0, .06, .2, 1.5, .12, .4, '#e9d6b8', ao); if (k < .32) { const p = at(0, 2.75, .62); B.geo('fabric', new T.PlaneGeometry(2, 1.35, 1, 1), mtx(p[0], p[1], p[2], -1.12, ry, 0), k2 > .85 ? '#ffd9a0' : '#ffffff', .9); block('fabric', 0, 2.36, 1.2, 2, .2, .02, '#ffffff', .9); } }
    if (along % 4 === 2 && k2 < .34 && k > .5 && !deck) { block('metal', 0, f + 2.75, .2, .05, .05, .4, '#24292b', ao); const p = at(0, f + 2.55, .4); B.geo('metal', new T.ConeGeometry(.17, .2, 6), mtx(p[0], p[1] + .16, p[2]), '#24292b', ao); B.geo('glow', new T.CylinderGeometry(.09, .07, .22, 6), mtx(...p), '#ffdfa0'); }
    void n;
  }
  // sous l'étage : quelques lanternes
  if (M.etage) for (const [c, r] of [[22, 20], [30, 20], [26, 16.6], [26, 23.4]]) { const x = M.wx(c), z = M.wz(r); B.geo('metal', new T.ConeGeometry(.26, .16, 10, 1, true), mtx(x, 2.96, z), '#1f6a70', .6); B.geo('glow', new T.SphereGeometry(.09, 8, 6), mtx(x, 2.88, z), '#ffe2ac'); lamps.push([x, 2.6, z]); }
  onStep(.82); await wait();
  /* tunnels : poutres et lampes */
  for (const b of M.boxes) if (b.over) { const lx = b.x1 - b.x0, lz = b.z1 - b.z0, ns = lz >= lx, L = ns ? lz : lx; for (let q = .25; q < L; q += 2) { const x = ns ? (b.x0 + b.x1) / 2 : b.x0 + q, z = ns ? b.z0 + q : (b.z0 + b.z1) / 2; put('slat', x, 2.98, z, ns ? lx : .22, .24, ns ? .22 : lz, '#8a6242', 0, .35); } const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2; for (const q of L > 9 ? [-.27, .27] : [0]) { const x = ns ? cx : cx + q * L, z = ns ? cz + q * L : cz; B.geo('metal', new T.ConeGeometry(.26, .16, 10, 1, true), mtx(x, 2.76, z), '#1f6a70', .6); B.geo('glow', new T.SphereGeometry(.09, 8, 6), mtx(x, 2.68, z), '#ffe2ac'); lamps.push([x, 2.45, z]); } for (const s of [-1, 1]) { const x = ns ? cx : cx + s * (lx / 2 + .06), z = ns ? cz + s * (lz / 2 + .06) : cz; put('stone', x, 3.22, z, ns ? lx : .16, .34, ns ? .16 : lz, '#f3e6d0', 0, .9); } }
  /* objets */
  for (const d of M.deco) {
    const ao = v => .35 + .65 * clamp((v.y - d.y) / .7);
    if (d.type === 'barrel') { const c = ['#8d5a36', '#2b7f86', '#a4483e'][Math.floor(d.v * 3)]; const g = new T.LatheGeometry([[0, 0], [.27, 0], [.31, .25], [.325, .5], [.31, .75], [.27, 1], [.24, 1], [.24, .95], [0, .95]].map(p => new T.Vector2(...p)), 16); B.geo('slat', g, mtx(d.x, d.y, d.z, 0, d.v * 6), c, ao, 1); for (const y of [.12, .33, .67, .88]) B.geo('metal', new T.CylinderGeometry(.325 - Math.abs(y - .5) * .07, .325 - Math.abs(y - .5) * .07, .045, 16, 1, true), mtx(d.x, d.y + y, d.z), '#5c5a55', ao); }
    if (d.type === 'salt') { const g = new T.ConeGeometry(d.R, d.h, 22, 7), p = g.attributes.position; for (let j = 0; j < p.count; j++) { const x = p.getX(j), y = p.getY(j), z = p.getZ(j), a = Math.atan2(z, x), f = (y + d.h / 2) / d.h; const k = 1 + (hash(Math.round(a * 3.5 + 20), Math.round(f * 7), 3) - .5) * .16 * (1 - f) + Math.sin(f * 3.14) * .12; p.setXYZ(j, x * k, y - (f > .95 ? .16 * d.h / 2 : 0), z * k); } g.computeVertexNormals(); B.geo('salt', g, mtx(d.x, d.y + d.h / 2 - .05, d.z), '#ffffff', v => .55 + .45 * clamp((v.y - d.y) / 1), 3); }
    if (d.type === 'sacks') { const g = new T.SphereGeometry(.5, 10, 7), p = g.attributes.position; for (let j = 0; j < p.count; j++) { const q = v => Math.sign(v) * Math.pow(Math.abs(v) * 2, .55) / 2; p.setXYZ(j, q(p.getX(j)), q(p.getY(j)), q(p.getZ(j))); } g.computeVertexNormals(); const long = d.w >= d.d, L = long ? d.w : d.d, D = long ? d.d : d.w; for (let row = 0; row < 4; row++) { const n = Math.round(L / .74) - (row % 2 && L > 1 ? 1 : 0); for (let j = 0; j < n; j++) { const u = (j - (n - 1) / 2) * L / Math.round(L / .74); B.geo('plaster', g, mtx(d.x + (long ? u : 0), d.y + .13 + row * .26, d.z + (long ? 0 : u), 0, (long ? 0 : Math.PI / 2) + (hash(row, j, 7) - .5) * .12, 0, L / Math.round(L / .74) * 1.04, .3, D), hash(j, row, 3) > .5 ? '#d9c39a' : '#cdb488', v => .4 + .6 * clamp((v.y - d.y) / 1.1), .5); } } }
    if (d.type === 'boat') { const g = new T.BufferGeometry(), P = [], n = 14, sec = t => { const w = .72 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t), 2.6)), .6) + .02, k = .26 * t * t; return [[-w, .78 + k], [-w * .86, .4 + k * .6], [-w * .42, .1 + k * .8], [0, .04 + k], [w * .42, .1 + k * .8], [w * .86, .4 + k * .6], [w, .78 + k]]; }; for (let j = 0; j < n; j++) { const a = -1 + 2 * j / n, b = -1 + 2 * (j + 1) / n, A = sec(a), C = sec(b); for (let q = 0; q < 6; q++) { const v = [[...A[q], a * 2.1], [...A[q + 1], a * 2.1], [...C[q + 1], b * 2.1], [...C[q], b * 2.1]]; P.push(...v[0], ...v[1], ...v[2], ...v[0], ...v[2], ...v[3]); const w = v.map(e => [e[0] * .93, e[1] + .02, e[2] * .98]); P.push(...w[0], ...w[2], ...w[1], ...w[0], ...w[3], ...w[2]); } } g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); const R = mtx(d.x, d.y, d.z, 0, d.along ? 0 : Math.PI / 2); B.geo('paint', g, R, '#e8eef0', v => .4 + .6 * clamp((v.y - d.y) / .6)); const add = (x, y, z, w, h, l, c) => B.geo('paint', box, R.clone().multiply(mtx(x, y, z, 0, 0, 0, w, h, l)), c, .8); for (const s of [-1, 1]) add(s * .66, .74, 0, .07, .12, 2.7, '#e2536b'); add(0, .56, -.5, 1.2, .05, .28, '#b98a58'); add(0, .56, .7, 1.2, .05, .28, '#b98a58'); add(.2, .68, .1, .05, .05, 2.6, '#b98a58'); }
  }
  /* linge et câbles au-dessus des ruelles */
  const line = (x0, z0, x1, z1, y, cloth) => { const n = 12, P = []; for (let j = 0; j <= n; j++) { const t = j / n; P.push(new T.Vector3(mix(x0, x1, t), y - Math.sin(t * Math.PI) * .45, mix(z0, z1, t))); } B.geo('paint', new T.TubeGeometry(new T.CatmullRomCurve3(P), 16, .014, 4), mtx(0, 0, 0), '#2a2a2a'); if (cloth) for (let j = 1; j < n - 1; j += 2) { const p = P[j], h = .5 + hash(j, 2, 2) * .5, ry = Math.atan2(-(z1 - z0), x1 - x0); B.geo('paint', new T.PlaneGeometry(.55, h, 3, 3), mtx(p.x, p.y - h / 2, p.z, 0, ry), ['#ffffff', '#e2536b', '#f2d596', '#7fb8bb'][j % 4], .9); B.geo('paint', new T.PlaneGeometry(.55, h), mtx(p.x, p.y - h / 2, p.z, 0, ry + Math.PI), ['#ffffff', '#e2536b', '#f2d596', '#7fb8bb'][j % 4], .9); } };
for (const [a, b, c, d, y, k] of M.linges) line(M.wx(a), M.wz(b), M.wx(c), M.wz(d), y, !!k);
  /* au loin : montagne de sel, phare, clocher, moulin */
  const far = (m, g, x, y, z, c, ry = 0) => B.geo(m, g, mtx(x * kx, y, z * kz, 0, ry), c, 1);
  const cone = (x, z, R, h) => { const g = new T.ConeGeometry(R, h, 40, 8), p = g.attributes.position; for (let j = 0; j < p.count; j++) { const a = Math.atan2(p.getZ(j), p.getX(j)), k = 1 + (vn(a / 6.283 + .5, p.getY(j) / h + .5, 16, 4) - .5) * .22; p.setX(j, p.getX(j) * k); p.setZ(j, p.getZ(j) * k); } g.computeVertexNormals(); far('salt', g, x, h / 2 - 1, z, '#ffffff'); }; cone(72, 6, 26, 19); cone(92, 26, 24, 15); cone(80, -20, 17, 12);
  far('paint', new T.CylinderGeometry(2.1, 3, 24, 20), 52, 12, -44, '#fbf7ef'); for (const y of [7, 15]) far('paint', new T.CylinderGeometry(3 - .0375 * y + .04, 3 - .0375 * (y - 4) + .04, 4, 20), 52, y, -44, '#d9465f'); far('metal', new T.CylinderGeometry(2.6, 2.6, .4, 20), 52, 24.2, -44, '#24292b'); far('glow', new T.CylinderGeometry(1.2, 1.2, 1.8, 12), 52, 25.3, -44, '#fff0c4'); far('paint', new T.ConeGeometry(1.8, 1.8, 16), 52, 27, -44, '#d9465f');
  far('plaster', new T.BoxGeometry(5, 20, 5), 2, 10, -41, '#f2d9ac'); far('stone', new T.BoxGeometry(5.6, .5, 5.6), 2, 15, -41, '#f3e6d0'); for (const q of [0, Math.PI / 2]) far('paint', new T.BoxGeometry(1.5, 2.6, 5.1), 2, 17.4, -41, '#1c3036', q); far('tile', new T.ConeGeometry(4, 4.4, 4), 2, 22.2, -41, '#ffffff', Math.PI / 4);
  far('plaster', new T.CylinderGeometry(3.2, 4.3, 13, 20), -47, 6.5, -2, '#fbf5ea'); far('tile', new T.ConeGeometry(3.9, 3.4, 20), -47, 14.7, -2, '#ffffff');
  const world = B.meshes(mats); for (const m of world.children) if (m.name === 'pave' || m.name === 'glass') m.castShadow = false; group.add(world);
  /* ailes du moulin */
  const W = new Bag(); for (let j = 0; j < 4; j++) { const R = mtx(0, 0, 0, 0, 0, j * Math.PI / 2); W.geo('paint', box, R.clone().multiply(mtx(0, 3.6, 0, 0, 0, 0, .18, 7.2, .14)), '#6d4a30'); W.geo('paint', box, R.clone().multiply(mtx(.72, 4.4, 0, 0, .18, 0, 1.3, 5.2, .05)), '#fff8ec'); } const sails = W.meshes(mats); sails.position.set(-47 * kx + 4.1, 13, -2 * kz); sails.rotation.y = Math.PI / 2; const spin = new T.Group(); while (sails.children.length) spin.add(sails.children[0]); sails.add(spin); group.add(sails);
  /* eau : bassins roses et mer */
  const wave = texture(256, (u, v) => { const n = fbm(u, v, 6, 5, 4) + .5 * fbm(u, v, 13, 8, 3); return [n, 1, 1, 1, 0]; }, 5), wm = wave.normalMap; wm.repeat.set(1, 1);
  const water = new T.MeshStandardMaterial({ color: '#e8647c', roughness: .06, metalness: 0, transparent: true, opacity: .8, normalMap: wm, normalScale: new T.Vector2(.16, .16), envMapIntensity: 1.5 });
  for (const b of M.boxes) if (b.kind === 'salt') { const w = b.x1 - b.x0, d = b.z1 - b.z0, g = new T.PlaneGeometry(w, d), uv = g.attributes.uv; for (let j = 0; j < uv.count; j++) uv.setXY(j, uv.getX(j) * w / 5, uv.getY(j) * d / 5); const m = new T.Mesh(g, water); m.rotation.x = -Math.PI / 2; m.position.set((b.x0 + b.x1) / 2, -.13, (b.z0 + b.z1) / 2); m.receiveShadow = true; group.add(m); }
  const sea = new T.Mesh(new T.PlaneGeometry(900, 900), new T.MeshStandardMaterial({ color: '#2b8794', roughness: .18, normalMap: wm.clone(), normalScale: new T.Vector2(.5, .5) })); sea.material.normalMap.repeat.set(90, 90); sea.rotation.x = -Math.PI / 2; sea.position.y = -1.6; group.add(sea);
  /* lettres des sites et flèches peintes au pochoir */
  const F = '"Big Shoulders Stencil", "Arial Narrow", Impact, sans-serif';
  const sign = (txt, x, y, z, ry, w, h, c = '#b8303f') => { const t = canvasTex(Math.round(256 * w / h), 256, (g, W, H) => { g.fillStyle = c; g.font = `800 ${H * .92}px ${F}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, W / 2, H * .53); g.globalCompositeOperation = 'destination-out'; for (let j = 0; j < 500; j++) { g.globalAlpha = Math.random() * .5; g.fillRect(Math.random() * W, Math.random() * H, 1 + Math.random() * 5, 1 + Math.random() * 3); } }); const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshStandardMaterial({ map: t, transparent: true, roughness: .9, polygonOffset: true, polygonOffsetFactor: -2 })); m.position.set(x, y, z); m.rotation.y = ry; m.receiveShadow = true; group.add(m); };
  for (const [txt, c, y, r, q, w, h] of M.signes) sign(txt, M.wx(c) + q * .04, y, M.wz(r) + (q ? 0 : .04), q * Math.PI / 2, w, h);
  for (const [k, s] of Object.entries(M.sites)) { const w = s.x1 - s.x0, d = s.z1 - s.z0, t = canvasTex(512, Math.round(512 * d / w), (g, W, H) => { g.strokeStyle = '#d9465f'; g.lineWidth = 16; g.setLineDash([46, 26]); g.strokeRect(12, 12, W - 24, H - 24); g.setLineDash([]); g.globalAlpha = .75; g.fillStyle = '#d9465f'; g.font = `800 ${H * .5}px ${F}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(k, W / 2, H * .53); g.globalCompositeOperation = 'destination-out'; g.globalAlpha = .55; for (let j = 0; j < 900; j++) { const q = 1 + Math.random() * 7; g.fillRect(Math.random() * W, Math.random() * H, q, q * .6); } }); const m = new T.Mesh(new T.PlaneGeometry(w, d), new T.MeshStandardMaterial({ map: t, transparent: true, roughness: .95, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.set(s.x, s.y + .012, s.z); m.receiveShadow = true; group.add(m); }
  /* lumières */
  const S = sky(); group.add(S);
  const sun = new T.DirectionalLight('#ffe0b0', 3.5); sun.position.copy(SUN).multiplyScalar(95 * kx); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); Object.assign(sun.shadow.camera, { left: -52 * kx, right: 52 * kx, top: 42 * kz, bottom: -42 * kz, near: 20, far: 190 * kx }); sun.shadow.normalBias = .045; sun.shadow.bias = -.0002; sun.shadow.radius = 2.2; group.add(sun, sun.target);
  // téléphone : la lueur des lampes est peinte dans le décor au lieu d'être calculée à chaque image
  if (lite) for (const m of world.children) { const P = m.geometry.attributes.position, O = m.geometry.attributes.ao; for (let i = 0; i < P.count; i++) for (const [x, y, z] of lamps) { const d = Math.hypot(P.getX(i) - x, P.getY(i) - y, P.getZ(i) - z); if (d < 8) O.setX(i, Math.max(O.getX(i), .8 * Math.pow(1 - d / 8, .8))); } }
  else for (const [x, y, z] of lamps) { const l = new T.PointLight('#ffb765', 11, 9, 1.8); l.position.set(x, y, z); group.add(l); }
  onStep(.95); await wait();
  if (!shared.env) {
    const env = new T.Scene(), s2 = sky(); env.add(s2); const ground = new T.Mesh(new T.CircleGeometry(290, 24), new T.MeshBasicMaterial({ color: '#c9ad86' })); ground.rotation.x = -Math.PI / 2; ground.position.y = -4; env.add(ground); const pm = new T.PMREMGenerator(renderer), tm = renderer.toneMapping; renderer.toneMapping = T.NoToneMapping; shared.env = pm.fromScene(env, .02).texture; renderer.toneMapping = tm;
  }
  return { group, sun, envMap: shared.env, mats, tick(t) { S.material.uniforms.time.value = t; spin.rotation.z = t * .5; wm.offset.set(t * .012, t * .008); sea.material.normalMap.offset.set(t * .01, 0); } };
}
function roof(B, b, rnd) {
  const o = .3, x0 = b.x0 - o, x1 = b.x1 + o, z0 = b.z0 - o, z1 = b.z1 + o, y = b.y1, w = x1 - x0, d = z1 - z0, h = Math.min(w, d) * (.17 + rnd() * .06), wide = w >= d, i = Math.min(w, d) / 2, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const R = wide ? [[x0 + i, y + h, cz], [x1 - i, y + h, cz]] : [[cx, y + h, z0 + i], [cx, y + h, z1 - i]], A = [x0, y, z0], C = [x1, y, z0], D = [x1, y, z1], E = [x0, y, z1], v = new T.Vector3(), q = new T.Vector3(), n = new T.Vector3();
  const face = pts => { v.set(...pts[1]).sub(q.set(...pts[0])); n.set(...pts[2]).sub(q).cross(v).negate().normalize(); if (n.y < 0) n.negate(); const N = [n.x, n.y, n.z], ex = Math.abs(n.x) > Math.abs(n.z), uv = p => [(ex ? p[2] : p[0]) / 2.4, (y + h - p[1]) / h * i * 1.05 / 2.4], c = [1, 1, 1]; for (let k = 1; k + 1 < pts.length; k++) B.tri('tile', [pts[0], pts[k], pts[k + 1]], [N, N, N], [uv(pts[0]), uv(pts[k]), uv(pts[k + 1])], c, [1, 1, 1]); };
  if (wide) { face([E, D, R[1], R[0]]); face([C, A, R[0], R[1]]); face([A, E, R[0]]); face([D, C, R[1]]); } else { face([A, E, R[1], R[0]]); face([D, C, R[0], R[1]]); face([C, A, R[0]]); face([E, D, R[1]]); }
  B.box('stone', x0 + .06, y - .16, z0 + .06, x1 - .06, y, z1 - .06, '#f3e6d0', { s: 2, faces: 'xXyzZ', cell: 3, bake: false });
}
