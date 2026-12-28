// Cartes du jeu, creusées dans une grille de cases de 2 m.
// Tout le décor solide est fait de boîtes alignées (AABB) : collisions, tirs et navigation s'en servent.
// Une carte peut avoir un étage : la navigation connaît plusieurs hauteurs par case.
export const CELL = 2, GRAV = 20.3, STEP = 0.45, RAD = 0.35;
export const ETAGE = 3.6;
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function create(W, H, def) {
  const wx = c => (c - W / 2) * CELL, wz = r => (r - H / 2) * CELL;
  /* ---------- plan ---------- */
  // rez-de-chaussée : # maison, . sol, ~ bassin, 1 terrasse, t passage couvert, <>^v marches, b passerelle sur un bloc plein
  // étage : F plancher à 3,60 m
  const grid = Array.from({ length: H }, () => Array(W).fill('#')), up = Array.from({ length: H }, () => Array(W).fill(''));
  const fill = g => (c0, r0, c1, r1, ch) => { for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) g[r][c] = ch; }, carve = fill(grid), floor = fill(up);
  def.plan({ carve, floor });
  const open = (c, r) => c >= 0 && r >= 0 && c < W && r < H && grid[r][c] !== '#' && grid[r][c] !== 'b';
  /* ---------- boîtes ---------- */
  const boxes = [], deco = [], rnd = rng(def.seed), hMin = def.murs?.[0] ?? 5.4, hVar = def.murs?.[1] ?? 3.4;   // {x0,y0,z0,x1,y1,z1,kind,tint}
  const add = (x0, y0, z0, x1, y1, z1, kind, o = {}) => { const b = { x0, y0, z0, x1, y1, z1, kind, ...o }; boxes.push(b); return b; };
  function merge(G, test, maxW, maxH, cb) {
    const done = Array.from({ length: H }, () => Array(W).fill(false));
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
      if (done[r][c] || !test(G[r][c])) continue;
      const ch = G[r][c]; let w = 1, h = 1;
      const ok = (cc, rr) => cc < W && rr < H && !done[rr][cc] && G[rr][cc] === ch;
      while (w < maxW && ok(c + w, r)) w++;
      grow: while (h < maxH) { for (let i = 0; i < w; i++) if (!ok(c + i, r + h)) break grow; h++; }
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) done[r + j][c + i] = true;
      cb(c, r, w, h, ch);
    }
  }
  const cells = (y0, y1, kind, o) => (c, r, w, h) => add(wx(c), y0, wz(r), wx(c + w), typeof y1 === 'function' ? y1() : y1, wz(r + h), kind, o?.());
  merge(grid, ch => ch && '.t<>^v'.includes(ch), 40, 40, cells(-1, 0, 'pave'));
  merge(grid, ch => ch === '1', 40, 40, cells(-1, 1.2, 'stone'));
  merge(grid, ch => ch === '~', 40, 40, cells(-1.4, -.4, 'salt'));
  merge(grid, ch => ch === 't', 40, 40, (c, r, w, h) => add(wx(c), 3.1, wz(r), wx(c + w), (def.murs ? hMin : 6) + rnd() * 1.5, wz(r + h), 'house', { tint: rnd(), over: true }));
  merge(grid, ch => ch === '#', 5, 5, (c, r, w, h) => add(wx(c), -1, wz(r), wx(c + w), hMin + rnd() * hVar, wz(r + h), 'house', { tint: rnd() }));
  merge(grid, ch => ch === 'b', 40, 40, cells(-1, ETAGE, 'stone'));
  merge(up, ch => ch === 'F', 12, 12, cells(ETAGE - .3, ETAGE, 'deck'));
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {   // escaliers : 4 marches de 30 cm
    const ch = grid[r][c], i = '<>^v'.indexOf(ch); if (i < 0) continue;
    for (let s = 0; s < 4; s++) {
      const y = 0.3 * (s + 1), a = s * 0.5, x = wx(c), z = wz(r);
      if (ch === '>') add(x + a, 0, z, x + 2, y, z + 2, 'stone');
      if (ch === '<') add(x, 0, z, x + 2 - a, y, z + 2, 'stone');
      if (ch === '^') add(x, 0, z, x + 2, y, z + 2 - a, 'stone');
      if (ch === 'v') add(x, 0, z + a, x + 2, y, z + 2, 'stone');
    }
  }
  /* ---------- objets : coordonnées en cases ---------- */
  const crate = (c, r, y = 0, s = 1.3) => add(wx(c) - s / 2, y, wz(r) - s / 2, wx(c) + s / 2, y + s, wz(r) + s / 2, 'crate', { v: rnd() });
  const stack = (c, r, y = 0) => { crate(c, r, y); crate(c + 0.04, r - 0.03, y + 1.3, 1.2); };
  const wall = (c0, r0, c1, r1, y, h) => add(wx(c0), y, wz(r0), wx(c1), y + h, wz(r1), 'low');
  const barrel = (c, r, y = 0) => { const x = wx(c), z = wz(r); add(x - .32, y, z - .32, x + .32, y + 1, z + .32, 'hidden'); deco.push({ type: 'barrel', x, y, z, v: rnd() }); };
  const salt = (c, r, y, R, h) => { const x = wx(c), z = wz(r); add(x - R * .74, y, z - R * .74, x + R * .74, y + h * .42, z + R * .74, 'hidden'); add(x - R * .4, y, z - R * .4, x + R * .4, y + h * .8, z + R * .4, 'hidden'); deco.push({ type: 'salt', x, y, z, R, h }); };
  const sacks = (c, r, y, w, d) => { const x = wx(c), z = wz(r); add(x - w / 2, y, z - d / 2, x + w / 2, y + 1.05, z + d / 2, 'hidden'); deco.push({ type: 'sacks', x, y, z, w, d }); };
  const boat = (c, r, y, along) => { const x = wx(c), z = wz(r), a = along ? .75 : 2.1, b = along ? 2.1 : .75; add(x - a, y, z - b, x + a, y + .95, z + b, 'hidden'); deco.push({ type: 'boat', x, y, z, along }); };
  const pillar = (c, r) => add(wx(c) - .3, 0, wz(r) - .3, wx(c) + .3, ETAGE - .3, wz(r) + .3, 'pillar');
  // grand escalier jusqu'à l'étage : 12 marches de 30 cm sur 6 m, larges de n cases
  const stairs = (c, r, dir, n = 2) => { for (let s = 0; s < 12; s++) { const y = .3 * (s + 1), a = s * .5, x = wx(c), z = wz(r); if (dir === '>') add(x + a, 0, z, x + 6, y, z + 2 * n, 'stone'); if (dir === '<') add(x, 0, z, x + 6 - a, y, z + 2 * n, 'stone'); if (dir === '^') add(x, 0, z, x + 2 * n, y, z + 6 - a, 'stone'); if (dir === 'v') add(x, 0, z + a, x + 2 * n, y, z + 6, 'stone'); } };
  // perchoir : tour sans escalier, on n'y monte qu'en se téléportant
  const perches = [];
  const perch = (c, r, h = 5.3, s = 3) => { const x = wx(c), z = wz(r), a = s / 2; add(x - a, 0, z - a, x + a, h, z + a, 'tower'); for (const i of [-1, 1]) for (const j of [-1, 1]) add(x + i * (a - .25) - .25, h, z + j * (a - .25) - .25, x + i * (a - .25) + .25, h + .75, z + j * (a - .25) + .25, 'low'); perches.push({ x, z, y: h }); };
  def.objets({ crate, stack, wall, barrel, salt, sacks, boat, pillar, stairs, perch, add, wx, wz });

  /* ---------- lieux ---------- */
  const P = (c, r, y = 0) => ({ x: wx(c), z: wz(r), y }), sites = {};
  for (const k in def.sites) { const s = sites[k] = { ...def.sites[k] }; s.x0 = wx(s.c0); s.x1 = wx(s.c1); s.z0 = wz(s.r0); s.z1 = wz(s.r1); s.x = (s.x0 + s.x1) / 2; s.z = (s.z0 + s.z1) / 2; }
  const inSite = p => { for (const k in sites) { const s = sites[k]; if (p.x > s.x0 && p.x < s.x1 && p.z > s.z0 && p.z < s.z1 && Math.abs(p.y - s.y) < .8) return k; } return null; };
  const spawns = {}; for (const t in def.departs) { const { pts, vers } = def.departs[t]; spawns[t] = pts.map(([c, r]) => ({ x: wx(c), z: wz(r), y: 0, yaw: Math.atan2(-(vers[0] - c), -(vers[1] - r)) })); }
  const inSpawn = (p, team) => { const [a, b, c, d] = def.departs[team].zone; return p.x > wx(a) && p.x < wx(c) && p.z > wz(b) && p.z < wz(d); };
  const routes = {}, chokes = {}; for (const k in def.voies) routes[k] = def.voies[k].map(l => ({ pts: l.map(p => P(...p)) })); for (const k in def.entrees) chokes[k] = def.entrees[k].map(p => P(...p));
  const placeName = (x, z, y = 0) => { const c = x / CELL + W / 2, r = z / CELL + H / 2; for (const [n, a, b, d, e, y0 = -2, y1 = 99] of def.lieux) if (c >= a && c < d && r >= b && r < e && y >= y0 && y < y1) return n; return def.nom; };

  /* ---------- lancer de rayon ---------- */
  function ray(ox, oy, oz, dx, dy, dz, max = 200, list = boxes) {
    let best = max, hit = null, ax = 0, sg = 0;
    const ix = 1 / (dx || 1e-9), iy = 1 / (dy || 1e-9), iz = 1 / (dz || 1e-9);
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      let a = (b.x0 - ox) * ix, c = (b.x1 - ox) * ix, t0 = a < c ? a : c, t1 = a < c ? c : a, ax0 = 0;
      a = (b.y0 - oy) * iy; c = (b.y1 - oy) * iy; let n = a < c ? a : c, f = a < c ? c : a; if (n > t0) { t0 = n; ax0 = 1; } if (f < t1) t1 = f; if (t0 > t1) continue;
      a = (b.z0 - oz) * iz; c = (b.z1 - oz) * iz; n = a < c ? a : c; f = a < c ? c : a; if (n > t0) { t0 = n; ax0 = 2; } if (f < t1) t1 = f;
      if (t0 > t1 || t1 < 0 || t0 < 0 || t0 >= best) continue;
      best = t0; hit = b; ax = ax0;
    }
    if (!hit) return null;
    sg = ax === 0 ? -Math.sign(dx) : ax === 1 ? -Math.sign(dy) : -Math.sign(dz);
    return { t: best, x: ox + dx * best, y: oy + dy * best, z: oz + dz * best, nx: ax === 0 ? sg : 0, ny: ax === 1 ? sg : 0, nz: ax === 2 ? sg : 0, box: hit };
  }
  function clear(ax, ay, az, bx, by, bz) {
    const dx = bx - ax, dy = by - ay, dz = bz - az, d = Math.hypot(dx, dy, dz) || 1e-6;
    return !ray(ax, ay, az, dx / d, dy / d, dz / d, d - .02);
  }
  
  /* ---------- déplacement d'un corps ---------- */
  const E = 1e-4;
  // boîtes rangées par carrés de 4 m : on ne teste que les voisines
  const BC = Math.ceil(W / 2), BR = Math.ceil(H / 2), bins = Array.from({ length: BC * BR }, () => []), bc = x => Math.min(BC - 1, Math.max(0, Math.floor((x + W) / 4))), br = z => Math.min(BR - 1, Math.max(0, Math.floor((z + H) / 4)));
  for (const b of boxes) for (let r = br(b.z0 - .5); r <= br(b.z1 + .5); r++) for (let c = bc(b.x0 - .5); c <= bc(b.x1 + .5); c++) bins[r * BC + c].push(b);
  function blocked(x, y, z, h, rad = RAD) {
    const l = bins[br(z) * BC + bc(x)]; for (let i = 0; i < l.length; i++) { const b = l[i]; if (x + rad > b.x0 + E && x - rad < b.x1 - E && z + rad > b.z0 + E && z - rad < b.z1 - E && y + h > b.y0 + E && y < b.y1 - E) return b; }
    return null;
  }
  function axis(p, k, d) {
    p[k] += d; let b = blocked(p.x, p.y, p.z, p.h); if (!b) return;
    if (p.ground || p.vy <= 0) {       // monter une marche
      const oy = p.y; let top = b.y1, n = 0;
      while (top - oy <= STEP + E && n++ < 4) { p.y = top; b = blocked(p.x, p.y, p.z, p.h); if (!b) { p.stepUp = (p.stepUp || 0) + (p.y - oy); return; } top = b.y1; }
      p.y = oy; b = blocked(p.x, p.y, p.z, p.h);
    }
    let n = 0;
    while (b && n++ < 4) {      // sortir par le côté le plus proche, jamais à travers le mur
      const lo = b[k + '0'] - RAD, hi = b[k + '1'] + RAD, to = p[k] - lo < hi - p[k] ? lo : hi; if (Math.abs(to - p[k]) > Math.abs(d) + .35) break; p[k] = to; b = blocked(p.x, p.y, p.z, p.h);
    }
    p['v' + k] = 0;
  }
  function moveBody(p, dt) {
    const was = p.ground;
    axis(p, 'x', p.vx * dt); axis(p, 'z', p.vz * dt);
    const oy = p.y; p.y += p.vy * dt; let b = blocked(p.x, p.y, p.z, p.h);
    p.ground = false;
    if (b) {
      if (p.vy <= 0) { p.y = b.y1; let n = 0; while ((b = blocked(p.x, p.y, p.z, p.h)) && n++ < 4) p.y = b.y1; p.ground = true; } else p.y = b.y0 - p.h;
      p.land = p.vy; p.vy = 0;
    } else if (was && p.vy <= 0) {     // rester collé en descendant une marche
      const y = p.y; p.y = oy - STEP; b = blocked(p.x, p.y, p.z, p.h);
      if (b) { let n = 0; do { p.y = b.y1; b = blocked(p.x, p.y, p.z, p.h); } while (b && n++ < 4); p.stepUp = (p.stepUp || 0) + (p.y - oy); p.ground = true; p.vy = 0; } else p.y = y;
    }
    if (p.y < -20) { p.y = 5; p.vy = 0; }
  }
  
  // boîtes à moins de 8 m, pour le calcul des ombres douces du décor
  const autour = new Map(), around = (x, z) => { const a = Math.floor(x / 4), b = Math.floor(z / 4), k = a * 1000 + b; let l = autour.get(k); if (!l) autour.set(k, l = boxes.filter(q => q.x1 > a * 4 - 8 && q.x0 < a * 4 + 12 && q.z1 > b * 4 - 8 && q.z0 < b * 4 + 12)); return l; };
  /* ---------- navigation : grille de 1 m, plusieurs hauteurs par case ---------- */
  const NW = W * 2, NH = H * 2, LV = 4, N = NW * NH, nh = new Float32Array(N * LV).fill(NaN), kind = new Uint8Array(N * LV);   // kind : 1 accessible à pied, 2 perchoir
  const nx = i => (i % NW) + .5 - W, nz = i => Math.floor(i / NW) + .5 - H, cellAt = (x, z) => { const a = Math.floor(x + W), b = Math.floor(z + H); return a < 0 || b < 0 || a >= NW || b >= NH ? -1 : b * NW + a; };
  const near = new Float32Array(N * LV), okh = (a, b) => Math.abs(a - b) < .65;
  const slot = (i, y) => { for (let l = 0; l < LV; l++) if (kind[i * LV + l] && okh(nh[i * LV + l], y)) return i * LV + l; return -1; };
  {
    const cand = i => { const x = nx(i), z = nz(i), hs = []; for (const b of boxes) if (x + .4 > b.x0 && x - .4 < b.x1 && z + .4 > b.z0 && z - .4 < b.z1 && !blocked(x, b.y1, z, 1.8, .4) && !hs.some(h => Math.abs(h - b.y1) < .01)) hs.push(b.y1); return hs.sort((a, b) => a - b); };
    const memo = new Map(), put = (i, h, k) => { for (let l = 0; l < LV; l++) if (!kind[i * LV + l]) { nh[i * LV + l] = h; kind[i * LV + l] = k; return i * LV + l; } return -1; };
    const q = [put(cellAt(spawns.garde[0].x, spawns.garde[0].z), 0, 1)];
    for (const p of perches) { const i = cellAt(p.x + .01, p.z + .01); for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const j = i + dz * NW + dx; if (!blocked(nx(j), p.y, nz(j), 1.8, .4) && blocked(nx(j), p.y - .1, nz(j), 1.8, .1)) put(j, p.y, 2); } }
    while (q.length) {
      const n = q.shift(), i = (n / LV) | 0, a = i % NW, b = (i / NW) | 0;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const c = a + dx, d = b + dz, j = d * NW + c; if (c < 0 || d < 0 || c >= NW || d >= NH) continue;
        if (!memo.has(j)) memo.set(j, cand(j));
        const h = memo.get(j).find(h => okh(h, nh[n])); if (h === undefined || slot(j, h) >= 0) continue; const m = put(j, h, 1); if (m >= 0) q.push(m);
      }
    }
    for (let n = 0; n < N * LV; n++) if (kind[n]) { const i = (n / LV) | 0; let k = 0; for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (slot(i + dz * NW + dx, nh[n]) < 0) k++; near[n] = k * .16; }
  }
  const floorAt = (x, z, y, tol = .7) => { const i = cellAt(x, z); let best = NaN, bd = tol; if (i >= 0) for (let l = 0; l < LV; l++) if (kind[i * LV + l]) { const d = Math.abs(nh[i * LV + l] - y); if (d < bd) { bd = d; best = nh[i * LV + l]; } } return best; };
  const layers = (x, z) => { const i = cellAt(x, z), o = []; if (i >= 0) for (let l = 0; l < LV; l++) if (kind[i * LV + l]) o.push(nh[i * LV + l]); return o; };
  function node(x, z, y = 0) {
    const i = cellAt(x, z); let best = -1, bd = 1e9; if (i >= 0) for (let l = 0; l < LV; l++) if (kind[i * LV + l]) { const d = Math.abs(nh[i * LV + l] - y); if (d < bd) { bd = d; best = i * LV + l; } } if (best >= 0 && bd < 1.6) return best;
    bd = 1e9; for (let n = 0; n < N * LV; n++) if (kind[n]) { const j = (n / LV) | 0, d = (nx(j) - x) ** 2 + (nz(j) - z) ** 2 + 6 * (nh[n] - y) ** 2; if (d < bd) { bd = d; best = n; } } return best;
  }
  // graphe compact : 8 voisins par point, et les sauts vers le bas (d'un étage au sol, jamais l'inverse)
  const pts = [], num = new Int32Array(N * LV).fill(-1); for (let n = 0; n < N * LV; n++) if (kind[n]) { num[n] = pts.length; pts.push(n); }
  const Q = pts.length, qx = new Float32Array(Q), qz = new Float32Array(Q), qy = new Float32Array(Q), nb = new Int32Array(Q * 9).fill(-1), drop = new Map(), DIR = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  pts.forEach((n, q) => {
    const i = (n / LV) | 0, a = i % NW, b = (i / NW) | 0, y = nh[n]; qx[q] = nx(i); qz[q] = nz(i); qy[q] = y; const down = [];
    DIR.forEach(([dx, dz], d) => {
      const j = (b + dz) * NW + a + dx, m = slot(j, y);
      if (m >= 0) { if (d < 4 || (slot(b * NW + a + dx, y) >= 0 && slot((b + dz) * NW + a, y) >= 0)) nb[q * 9 + d] = num[m]; return; }
      if (d > 3 || y < 2) return; const low = k => { let t = -1; for (let l = 0; l < LV; l++) if (kind[k * LV + l] && nh[k * LV + l] < y - 1 && (t < 0 || nh[k * LV + l] > nh[t])) t = k * LV + l; return t; };
      if (blocked(nx(j), y + .02, nz(j), 1.7, .3)) return; let t = low(j); if (t < 0) { const k = j + dz * NW + dx; if (!blocked(nx(k), y + .02, nz(k), 1.7, .3)) t = low(k); } if (t >= 0) down.push(num[t]);
    });
    if (down.length) drop.set(q, down);
  });
  const G = new Float32Array(Q), F = new Float32Array(Q), from = new Int32Array(Q), shut = new Uint8Array(Q), cost = pts.map(n => 1 + near[n] + (nh[n] < -.1 ? .5 : 0));
  function findPath(A, B, wiggle = 0, seed = 1) {
    const s = num[node(A.x, A.z, A.y || 0)], e = num[node(B.x, B.z, B.y || 0)]; G.fill(1e9); shut.fill(0); const ex = qx[e], ez = qz[e], heap = [s]; G[s] = 0; F[s] = 0; from[s] = -1;
    const pop = () => { const t = heap[0], l = heap.pop(); if (heap.length) { let i = 0; const f = F[l]; for (;;) { let a = 2 * i + 1; if (a >= heap.length) break; if (a + 1 < heap.length && F[heap[a + 1]] < F[heap[a]]) a++; if (f <= F[heap[a]]) break; heap[i] = heap[a]; i = a; } heap[i] = l; } return t; };
    const link = (n, m, g) => { if (g >= G[m]) return; G[m] = g; from[m] = n; const f = F[m] = g + Math.hypot(qx[m] - ex, qz[m] - ez) * 1.15; let i = heap.length; heap.push(m); while (i) { const p = (i - 1) >> 1; if (F[heap[p]] <= f) break; heap[i] = heap[p]; i = p; } heap[i] = m; };
    while (heap.length) {
      const n = pop(); if (shut[n]) continue; shut[n] = 1; if (n === e) break;
      for (let d = 0; d < 8; d++) { const m = nb[n * 9 + d]; if (m < 0 || shut[m]) continue; const w = wiggle ? wiggle * ((Math.imul(((qx[m] + W) >> 2) * 73 + ((qz[m] + H) >> 2) * 151 + seed, 2654435761) >>> 24) / 255) : 0; link(n, m, G[n] + (d > 3 ? 1.414 : 1) * (cost[m] + w)); }
      const l = drop.get(n); if (l) for (const m of l) if (!shut[m]) link(n, m, G[n] + 5);
    }
    if (!shut[e]) return null;
    const out = []; for (let n = e; n >= 0; n = from[n]) out.push({ x: qx[n], z: qz[n], y: qy[n] }); return out.reverse();
  }
  function walkLine(x0, z0, x1, z1, y0 = 0, y1) {
    const d = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(d / .25), px = -(z1 - z0) / (d || 1) * .3, pz = (x1 - x0) / (d || 1) * .3;
    for (const s of [-1, 1]) { let y = y0; for (let k = 0; k <= n; k++) { const h = floorAt(x0 + (x1 - x0) * k / n + px * s, z0 + (z1 - z0) * k / n + pz * s, y, k ? .65 : 1.2); if (isNaN(h)) return false; y = h; } if (y1 !== undefined && Math.abs(y - y1) > .7) return false; }
    return true;
  }
  const walk = []; for (let n = 0; n < N * LV; n++) if (kind[n] === 1) walk.push(n);
  function randomSpot(rand, test) { for (let k = 0; k < 400; k++) { const n = walk[(rand() * walk.length) | 0], i = (n / LV) | 0; if (!test || test(nx(i), nz(i), nh[n])) return { x: nx(i), z: nz(i), y: nh[n] }; } return null; }
  return { id: def.id, nom: def.nom, W, H, CELL, wx, wz, grid, up, open, boxes, deco, perches, sites, inSite, spawns, inSpawn, routes, chokes, placeName, milieu: P(...def.milieu), cotes: def.cotes.map(wx), garde: def.garde, ray, clear, blocked, moveBody, around, NW, NH, cellAt, floorAt, layers, node, findPath, walkLine, randomSpot, walk: walk.length, signes: def.signes || [], linges: def.linges || [], etage: up.some(r => r.includes('F')) };
}

/* ========== Les Salins : la carte classique ========== */
const salins = {
  id: 'salins', nom: 'Les Salins', seed: 77,
  plan({ carve }) {
    // Contrebandiers au sud
    carve(14, 25, 25, 28, '.');
    // ruelle ouest, puis tunnel vers B
    carve(4, 25, 13, 27, '.'); carve(4, 18, 8, 24, '.'); carve(9, 20, 11, 23, '~'); carve(5, 13, 7, 17, 't');
    // site B (terrasse surélevée au nord-ouest)
    carve(2, 4, 12, 12, '.'); carve(2, 4, 6, 7, '1'); carve(7, 5, 7, 6, '<'); carve(4, 8, 5, 8, '^'); carve(9, 10, 11, 12, '~');
    // liaisons B
    carve(13, 9, 15, 10, 't'); carve(13, 4, 14, 5, '.');
    // Garde au nord
    carve(15, 2, 24, 5, '.');
    // milieu
    carve(18, 6, 20, 9, '.'); carve(16, 10, 23, 15, '.'); carve(17, 16, 20, 20, '.'); carve(19, 20, 22, 24, '.');
    // passage couvert ouest <-> milieu
    carve(9, 18, 16, 18, 't');
    carve(18, 12, 20, 12, '#');   // le kiosque coupe la ligne de tir d'un départ à l'autre
    // milieu -> A (rampe courte)
    carve(24, 11, 24, 12, '>'); carve(25, 11, 29, 12, '1'); carve(28, 10, 29, 10, '1');
    // site A
    carve(28, 3, 37, 12, '.'); carve(28, 4, 33, 9, '1'); carve(28, 10, 29, 12, '1'); carve(34, 6, 34, 7, '<'); carve(31, 10, 32, 10, '^');
    carve(25, 3, 27, 4, '.');
    // long : la grande rue le long des bassins
    carve(33, 13, 37, 24, '.'); carve(28, 15, 31, 22, '~'); carve(32, 14, 32, 23, '.'); carve(26, 25, 37, 27, '.');
  },
  objets({ crate, stack, wall, barrel, salt, sacks, boat }) {
    // site A
    stack(32.4, 5.1, 1.2); crate(33.2, 5.1, 1.2); crate(29.2, 7.6, 1.2); crate(29.2, 8.3, 1.2, 1.1); sacks(31.1, 8.7, 1.2, 2.2, .7);
    crate(36.9, 8.2); stack(37.4, 7.4); barrel(34.6, 10.6); barrel(34.95, 10.85); boat(36, 4.3, 0, false); wall(30, 9.8, 31, 10, 1.2, .9);
    // long
    wall(31.86, 14, 32.14, 17, 0, .95); wall(31.86, 19, 32.14, 23, 0, .95);
    stack(37.4, 18.4); crate(36.7, 18.4); crate(33.5, 21.5); barrel(33.2, 14.3); barrel(33.55, 14.2); sacks(35.2, 13.6, 0, 2.4, .7);
    salt(29.4, 17, -.4, 1.7, 2.1); salt(30.4, 20.4, -.4, 1.5, 1.8); salt(28.9, 21.2, -.4, 1.2, 1.4);
    boat(36.3, 26.8, 0, false); crate(27.2, 25.5); barrel(33.4, 27.6);
    // milieu
    stack(21.4, 12.5); crate(17.6, 13.4); crate(18.35, 13.4, 0, 1.1); barrel(16.5, 14.5); barrel(16.5, 14.9); crate(23.4, 14.5); crate(17.5, 10.6);
    crate(17.5, 17.2); crate(18.2, 17.2, 0, 1.1); sacks(20.2, 20.3, 0, 1.8, .7); crate(22.4, 22.6); barrel(19.5, 23.4);
    crate(20.5, 7.4); barrel(18.4, 8.6);
    // ouest et B
    crate(4.5, 20.4); stack(8.5, 24.4); barrel(8.4, 19.4); salt(10.2, 21.8, -.4, 1.5, 1.9); boat(5.2, 26.9, 0, false); crate(12.5, 25.5);
    stack(8.8, 8.6); crate(8.8, 9.3); crate(8.1, 8.6, 0, 1.1); wall(4.6, 11.4, 7.4, 11.6, 0, 1.05); crate(2.5, 11.4); salt(10.1, 11.2, -.4, 1.4, 1.7);
    stack(2.5, 4.5, 1.2); crate(5.6, 4.5, 1.2); sacks(6.4, 7.3, 1.2, .7, 1.6); barrel(12.5, 6.5); barrel(12.55, 6.9); crate(11.4, 4.5);
    // Garde, sud
    boat(17.4, 2.6, 0, false); crate(23.4, 5.4); stack(24.4, 2.5); crate(15.5, 28.4); stack(24.5, 28.4); barrel(16.3, 28.5);
  },
  sites: { A: { c0: 29.6, r0: 4, c1: 34, r1: 8.4, y: 1.2 }, B: { c0: 2.6, r0: 4.6, c1: 7, r1: 8, y: 1.2 } },
  departs: {
    garde: { zone: [14, 2, 25, 6], vers: [19.2, 8], pts: [[16.5, 4.3], [18.2, 3.8], [20, 4.3], [21.8, 3.8], [23, 4.6]] },
    contre: { zone: [14, 25, 26, 29], vers: [20.6, 21], pts: [[16.2, 26.4], [18, 27], [20, 26.4], [21.8, 27], [23.6, 26.4]] },
  },
  voies: { A: [[[30, 26.4], [35.5, 23], [35, 15.5]], [[21, 22], [18.6, 18.5], [22.4, 12.5]]], B: [[[9, 26], [6.3, 21], [6.4, 17]], [[21, 22], [18.6, 18.5], [17, 11.6]]] },
  entrees: { A: [[35, 13.6], [25.5, 12, 1.2], [26.5, 4]], B: [[6.4, 12.6], [13, 10], [13.4, 5]], M: [[18.7, 16.5], [24, 12], [16, 10]] },
  garde: 1, milieu: [19.5, 8], cotes: [14, 24],
  lieux: [
    ['Terrasse A', 28, 3, 34, 10], ['Site A', 28, 3, 38, 13], ['Court', 24, 10, 30, 13], ['Bassins', 28, 15, 32, 23], ['Grande rue', 32, 13, 38, 25],
    ['Terrasse B', 2, 4, 7, 8], ['Site B', 2, 4, 13, 13], ['Tunnel', 5, 13, 8, 18], ['Passage', 9, 18, 17, 19], ['Porte B', 13, 9, 16, 11], ['Saline ouest', 9, 20, 12, 24], ['Ruelle ouest', 4, 18, 14, 28],
    ['Poste de garde', 13, 2, 28, 6], ['Milieu', 16, 6, 24, 16], ['Ruelle du milieu', 17, 16, 23, 25], ['Quai sud', 14, 25, 38, 29],
  ],
  // lettres peintes : texte, case, hauteur, case, angle, largeur, hauteur
  signes: [['A', 36, 3.5, 3, 0, 3, 3], ['B', 9, 3.2, 4, 0, 3, 3], ['A', 38, 3.4, 12.5, -1, 2.4, 2.4], ['B', 13, 3.2, 7.5, -1, 2.4, 2.4], ['← B', 16.9, 2.6, 10, 0, 2.6, 1.1], ['A →', 22.6, 2.6, 10, 0, 2.6, 1.1], ['← B', 14.5, 3, 25, 0, 2.8, 1.2], ['A →', 25, 3, 25, 0, 2.8, 1.2]],
  linges: [[17, 19.2, 21, 19, 4.8, 1], [4, 19.6, 9, 20, 4.7, 1], [18, 8, 21, 7.4, 4.7, 1], [19, 22, 23, 22.6, 5, 0], [33, 24.4, 38, 24, 5, 0], [16, 12, 24, 13.4, 5.2, 0]],
};

/* ========== La Halle haute : la carte de la Guerre des races, avec un étage ========== */
const halle = {
  id: 'halle', nom: 'La Halle haute', seed: 1207, murs: [7.6, 3.6],
  plan({ carve, floor }) {
    // départs
    carve(20, 2, 31, 6, '.'); carve(20, 33, 31, 37, '.');
    // grande place, avec la halle au milieu et son bassin sous le puits de lumière
    carve(15, 11, 36, 28, '.'); carve(24, 18, 27, 21, '~');
    floor(20, 15, 31, 24, 'F'); floor(24, 18, 27, 21, '');
    carve(24, 7, 27, 10, '.'); carve(24, 29, 27, 32, '.');
    // ouest : cour basse du site B, coursive en U au-dessus
    carve(3, 12, 12, 26, '.'); floor(3, 12, 5, 20, 'F'); floor(6, 12, 12, 13, 'F'); floor(6, 16, 12, 17, 'F'); carve(13, 16, 14, 17, 'b'); floor(15, 16, 19, 17, 'F');
    carve(13, 21, 14, 22, 't'); carve(13, 24, 14, 25, 't');
    // est : cour du site A, dont la terrasse est à l'étage
    carve(39, 12, 48, 27, '.'); floor(40, 15, 46, 21, 'F'); carve(37, 22, 38, 23, 'b'); floor(32, 22, 36, 23, 'F'); floor(39, 22, 46, 23, 'F'); carve(37, 13, 38, 14, 't'); carve(37, 25, 38, 26, 't');
    // rues extérieures
    carve(6, 3, 19, 5, '.'); carve(6, 6, 9, 11, '.'); carve(32, 3, 45, 5, '.'); carve(42, 6, 45, 11, '.');
    carve(6, 34, 19, 36, '.'); carve(6, 27, 9, 33, '.'); carve(32, 34, 45, 36, '.'); carve(42, 28, 45, 33, '.');
    carve(10, 29, 12, 31, '~'); carve(39, 7, 41, 9, '~');
  },
  objets({ crate, stack, wall, barrel, salt, sacks, boat, pillar, stairs, perch }) {
    const E = 3.6;
    // escaliers de la halle, un par côté, et ceux des deux cours
    stairs(17, 20, '>'); stairs(32, 18, '<'); stairs(22, 12, 'v'); stairs(28, 25, '^');
    stairs(3, 21, '^'); stairs(9, 9 + 5, '>', 2); stairs(47, 21, '^'); stairs(41, 12, 'v');
    // piliers
    for (const [c, r] of [[20.3, 15.3], [24, 15.3], [28, 15.3], [31.7, 15.3], [20.3, 24.7], [24, 24.7], [28, 24.7], [31.7, 24.7], [23.7, 17.7], [28.3, 17.7], [23.7, 22.3], [28.3, 22.3], [20.3, 18.6], [31.7, 21.4]]) pillar(c, r);
    for (const [c, r] of [[5.7, 14.6], [5.7, 18.4], [9, 13.7], [9, 16.2], [12, 17.7], [17, 16.2], [40.3, 15.3], [46.7, 15.3], [40.3, 19], [46.7, 18.6], [43.5, 18], [41, 23.7], [45, 23.7], [34.5, 23.7]]) pillar(c, r);
    // garde-corps de l'étage, avec des ouvertures pour sauter
    wall(20, 15, 22, 15.12, E, .95); wall(24, 15, 27, 15.12, E, .95); wall(29.5, 15, 32, 15.12, E, .95); wall(20, 24.88, 23, 25, E, .95); wall(25, 24.88, 28, 25, E, .95); wall(30, 24.88, 32, 25, E, .95);
    wall(20, 18, 20.12, 20, E, .95); wall(20, 22, 20.12, 25, E, .95); wall(31.88, 15, 32, 18, E, .95); wall(31.88, 20, 32, 22, E, .95);
    wall(23.88, 18, 24, 20.6, E, .95); wall(28, 19.4, 28.12, 22, E, .95); wall(24, 17.88, 26, 18, E, .95); wall(26, 22, 28, 22.12, E, .95);
    wall(15, 15.88, 19, 16, E, .95); wall(16, 18, 20, 18.12, E, .95); wall(33, 21.88, 37, 22, E, .95); wall(32, 24, 36, 24.12, E, .95);
    wall(6, 14, 6.12, 16, E, .95); wall(6, 18, 6.12, 20, E, .95); wall(7, 18, 11, 18.12, E, .95); wall(6, 13.88, 9, 14, E, .95);
    wall(40, 15, 40.12, 19, E, .95); wall(43.4, 15, 47, 15.12, E, .95); wall(46.88, 15, 47, 20, E, .95); wall(39, 23.88, 42, 24, E, .95); wall(44, 23.88, 47, 24, E, .95);
    // perchoirs : réservés à ceux qui se téléportent
    perch(17, 13); perch(35, 26.6); perch(10.8, 24.2); perch(41.2, 26.2); perch(26, 12.2, 5.3, 2.6); perch(26, 27.6, 5.3, 2.6);
    // place
    stack(16, 19); crate(16.8, 19.5); crate(34.5, 15.4); stack(35.4, 15.2); barrel(16, 27.4); barrel(16.4, 27.6); boat(20.4, 27.6, 0, false); boat(31.2, 11.9, 0, false); crate(19, 24.3); crate(33.2, 24.9); sacks(18.6, 14.6, 0, 2.2, .7); sacks(33.6, 20.9, 0, 2.2, .7); crate(31.6, 27.4); crate(22.4, 11.7 + .0);
    salt(25.2, 20.6, -.4, 1.3, 1.5); salt(27, 18.9, -.4, 1, 1.1); crate(21.6, 22.6); crate(30.4, 17.4); stack(29.6, 22.8); barrel(22.6, 17); barrel(22.9, 17.3);
    // étage de la halle
    crate(21.2, 23.6, E); crate(30.6, 16.3, E); stack(22.4, 16.2, E); crate(29.8, 23.4, E, 1.1); sacks(26, 16.4, E, 2.4, .7); sacks(26, 23.7, E, 2.4, .7); barrel(31.2, 19.3, E); barrel(20.7, 20.7 + 1.6, E);
    // site B, en bas
    stack(8.4, 20.6); crate(9.2, 20.7); crate(8.3, 23.6, 0, 1.1); sacks(6.6, 22.4, 0, .7, 2.2); barrel(12.4, 20.4); barrel(12.4, 20.8); crate(11.6, 18.9); crate(4.2, 13, E); crate(4.4, 18.4, E, 1.1); crate(11.6, 12.7, E); wall(8.6, 25.6, 11, 25.74, 0, 1.05);
    // site A, à l'étage, et le dessous
    stack(44.6, 16.2, E); crate(45.4, 16.3, E); crate(41, 20.4, E); sacks(43.4, 19.8, E, 2.2, .7); crate(45.6, 22.4, E, 1.1); crate(42, 17, 0); stack(45.6, 19.4); crate(43.4, 21.2); barrel(40.8, 13); barrel(47.6, 13.4); crate(48.3, 17.4); boat(45.4, 26.4, 0, false); crate(39.7, 18);
    // rues
    crate(12.4, 3.6); stack(18.4, 5.4); barrel(7, 9.6); crate(8.8, 7.5); crate(34, 3.6); stack(40.4, 5.3); crate(43, 8.6); barrel(45.4, 7); boat(14, 35.9, 0, false); crate(10.6, 34.6); crate(7.2, 30.4); stack(8.9, 28.6); crate(37, 36.2); stack(41.4, 34.6); crate(44.6, 31); barrel(42.5, 29.4); salt(11, 30, -.4, 1.4, 1.7); salt(40.2, 8.2, -.4, 1.4, 1.8);
    crate(24.6, 8.6); barrel(27.5, 9.4); crate(27.3, 30.4); barrel(24.5, 31.2); stack(20.8, 2.8); crate(31, 6); stack(31.2, 36.9); crate(21, 33.7);
  },
  sites: { A: { c0: 41.4, r0: 16.6, c1: 45, r1: 20, y: 3.6 }, B: { c0: 6.8, r0: 20.8, c1: 11, r1: 23.6, y: 0 } },
  departs: {
    garde: { zone: [19, 2, 33, 8], vers: [26, 9], pts: [[22.6, 4.6], [24.4, 4], [26, 4.8], [27.6, 4], [29.4, 4.6]] },
    contre: { zone: [19, 32, 33, 38], vers: [26, 30], pts: [[22.6, 35.4], [24.4, 36], [26, 35.2], [27.6, 36], [29.4, 35.4]] },
  },
  voies: {
    A: [[[36, 35], [43.6, 34.6], [43.8, 29]], [[26, 30.5], [29, 28.6], [29, 23.6, 3.6]], [[26, 30.5], [34, 28.2], [40, 25.5]]],
    B: [[[15, 35], [7.8, 34.8], [7.6, 29]], [[26, 30.5], [21, 26], [15.6, 24.6]], [[26, 30.5], [22, 26.4], [20.8, 17, 3.6]]],
  },
  entrees: {
    A: [[33.5, 23, 3.6], [44, 24.6], [40, 13.4], [47.6, 24.6]], B: [[13, 22], [13, 25], [7.6, 27], [6, 17, 3.6]], M: [[31.5, 26.4], [16, 22.4], [26, 30], [21, 19.4, 3.6]],
  },
  garde: -.05, milieu: [26, 14], cotes: [15, 37],
  lieux: [
    ['Terrasse A', 39, 14, 48, 24, 3], ['Cour A', 39, 12, 49, 28], ['Coursive B', 3, 12, 13, 21, 3], ['Cour B', 3, 12, 13, 27], ['Passerelle ouest', 13, 15, 20, 18, 3], ['Passerelle est', 32, 21, 39, 24, 3],
    ['Étage de la halle', 20, 14, 32, 25, 3], ['Sous la halle', 20, 14, 32, 25], ['Porte B', 13, 20, 15, 26], ['Porte A', 37, 12, 39, 27], ['Grande place', 15, 11, 37, 29], ['Poste de garde', 20, 2, 32, 11], ['Quai sud', 20, 29, 32, 38],
    ['Rue nord-ouest', 6, 3, 20, 12], ['Rue nord-est', 32, 3, 46, 12], ['Rue sud-ouest', 6, 27, 20, 37], ['Rue sud-est', 32, 28, 46, 37],
  ],
  signes: [['A', 43, 6, 12, 0, 2.8, 2.8], ['A', 49, 5.6, 19, -1, 3, 3], ['B', 8, 5.8, 12, 0, 2.6, 2.6], ['B', 3, 2.2, 23.8, 1, 2.6, 2.2], ['← B', 17, 5.4, 11, 0, 3, 1.3], ['A →', 34, 5.4, 11, 0, 3, 1.3], ['← B', 21.6, 4, 33, 0, 2.8, 1.2], ['A →', 30, 4, 33, 0, 2.8, 1.2]],
  linges: [[6, 31.6, 10, 31.8, 5.4, 1], [42, 31.6, 46, 31.8, 5.4, 1], [24, 9, 28, 9.2, 5.6, 1], [24, 30.8, 28, 30.6, 5.6, 1], [15, 26, 20, 28, 6.6, 0], [32, 12.4, 37, 14, 6.6, 0]],
};

const DEFS = { salins: [40, 30, salins], halle: [52, 40, halle] }, made = {};
export const getMap = id => made[id] ||= create(...(DEFS[id] || DEFS.salins));
export const mapFor = races => races ? 'halle' : 'salins';
