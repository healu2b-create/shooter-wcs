// Partie en ligne, côté joueur : envoie les commandes, prédit ses propres gestes et affiche les autres avec un léger retard.
import { createSim, TICK, wrap } from './sim.js';
import { powers } from './races.js';
import { VERSION, WK, PH, ST, packCmd, quant, readEvent, patch } from './wire.js';
const mix = (a, b, k) => a + (b - a) * k;

export function connect({ url, hello, onRoom, onInfo, onError, onClose }) {
  const ws = new WebSocket(url), N = { ws, S: null, code: '', ping: 0, err: { x: 0, y: 0, z: 0 }, delay: .1, room: null, closed: false, stats: { corr: 0, max: 0, n: 0 } };
  let monde = {}, moi = {}, snaps = [], evs = [], sent = [], out = [], seq = 0, off = -1e9, act = 0, offs = [], pings = new Map(), pn = 0, timer = 0;
  const now = () => performance.now() / 1000, say = o => { if (ws.readyState === 1) ws.send(JSON.stringify(o)); };
  ws.onopen = () => { say({ t: 'entrer', v: VERSION, ...hello }); timer = setInterval(() => { pings.set(++pn, now()); say({ t: 'p', n: pn }); if (pings.size > 9) pings.delete(pn - 9); }, 2000); };
  ws.onclose = () => { clearInterval(timer); if (!N.closed) { N.closed = true; onClose(N.why); } };
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.t === 'w') take(m); else if (m.t === 'salon') room(m); else if (m.t === 'p') { const t = pings.get(m.n); if (t) { pings.delete(m.n); const d = now() - t; N.ping = N.ping ? mix(N.ping, d, .3) : d; } }
    else if (m.t === 'info') onInfo(m.m); else if (m.t === 'erreur') { N.closed = true; ws.close(); onError(m.m, m.ferme); } else if (m.t === 'dehors') { N.why = m.m; }
  };
  function clock(t) {      // heure du serveur, d'après le paquet arrivé le plus vite parmi les derniers
    const o = t - now(); offs.push(o); if (offs.length > 60) offs.shift(); const best = Math.max(...offs), late = [...offs].sort((a, b) => a - b)[Math.floor(offs.length * .08)]; off = off < -1e8 || Math.abs(best - off) > .3 ? best : mix(off, best, .1);
    N.delay = mix(N.delay, Math.min(.25, Math.max(.05, .038 + (best - late))), .05);
  }
  function room(m) {
    snaps = []; evs = []; monde = {}; moi = {}; sent = []; out = []; offs = []; off = -1e9; seq = Math.max(seq, m.me.a); N.code = m.code; N.room = m;
    const S = N.S = createSim({ client: true, human: false, mode: m.mode, target: m.cible, races: m.races ? { xp: 0 } : null }); S.you = S.players[m.id]; S.you.human = true; if (m.races) S.you.prog = { race: m.me.x[0], xp: m.me.x[1], next: null }; S.time = m.w.t;
    S.buy = wrapBuy(S); S.pickRace = r => { if (S.phase !== 'freeze') S.prog.next = r; say({ t: 'race', r }); };
    roster(m.r); take(m, true); const y = S.you, p = m.w.p[m.id]; y.yaw = p[4] / 1000; y.pitch = 0; S.events.length = 0; onRoom(m, S);
  }
  const wrapBuy = S => { const local = S.buy; void local; return (p, k) => { if (!S.canBuy(p)) return 'Achat possible au départ, en début de manche.'; act = now(); say({ t: 'achat', k }); return null; }; };
  function roster(r) { const S = N.S; r.forEach(([name, tm, human, race, lvl, sup, k, d, dmg], i) => { const p = S.players[i]; p.name = name; p.team = tm ? 'contre' : 'garde'; p.human = !!human; p.kills = k; p.deaths = d; p.damage = dmg; if (race && (p.race !== race || p.lvl !== lvl || p.sup !== !!sup)) { p.race = race; p.lvl = lvl; p.sup = !!sup; p.pw = powers(race, lvl, !!sup); } }); }
  function take(m, first) {
    const S = N.S; if (!S) return; if (Array.isArray(m.w.p)) monde = {}; const w = monde = patch(monde, m.w); moi = { ...moi, ...m.me }; m = { ...m, me: moi }; clock(w.t); if (m.r) roster(m.r); snaps.push(w); if (snaps.length > 60) snaps.shift();
    const f = PH[w.h]; S.phase = f; S.until = w.u; S.buyEnd = w.e; S.round = w.n; S.score = { garde: w.s[0], contre: w.s[1] }; S.over = w.o || null;
    S.bomb = w.b ? { state: ST[w.b[0]], carrier: w.b[1] >= 0 ? S.players[w.b[1]] : null, x: w.b[2], y: w.b[3], z: w.b[4], site: w.b[5] || null, t: w.b[6] } : null;
    keep(S.smokes, w.f, ([id, x, y, z, t0, t]) => ({ id, x, y, z, t0, t })); keep(S.drops, w.d, ([id, k, x, y, z, yaw]) => ({ id, k: WK[k], x, y, z, yaw }));
    for (const e of m.ev || []) evs.push({ at: w.t, e }); own(m.me, w.p[S.you.id], first);
  }
  function keep(list, src, make) { const old = new Map(list.map(o => [o.id, o])); list.length = 0; for (const a of src) list.push(old.get(a[0]) || make(a)); }
  function own(me, raw, first) {
    const S = N.S, p = S.you, T = S.time, born = !p.alive && (raw[0] & 1), [x, y, z, vx, vy, vz, g, cr] = me.m; sent = sent.filter(c => c.n > me.a);
    p.alive = !!(raw[0] & 1); p.revive = raw[0] & 512 ? 1 : 0; p.hp = me.hp; p.armor = me.ar; p.money = me.mo; p.kit = !!me.k; p.slow = me.sl; p.ultAt = T + me.ul; p.respawn = T + me.rs; p.chill = me.ge ? T + me.ge : 0; p.rooted = raw[0] & 32 ? T + .1 : 0; p.fire = raw[0] & 64 ? {} : null; p.spotted = 0; p.cloak = !!(raw[0] & 1024) && !(T - p.still < .3); p.passif = me.pa; S.restes = me.co.map(([x, y, z]) => ({ by: p, x, y, z, t: 1e9 }));
    if (me.fl[0] > p.flash + .15 || me.fl[0] < p.flash - .3) { p.flash = me.fl[0]; } p.flashMax = me.fl[1]; p.act = me.ac ? { type: me.ac[0], t0: T - me.ac[1], dur: me.ac[2], lock: true } : null; if (me.x && p.prog) { p.prog.race = me.x[0]; p.prog.xp = me.x[1]; p.prog.next = me.x[2] || null; }
    if (first || born || !p.alive || now() - act > N.ping + .16) {      // arme et munitions : on ne corrige que si rien n'est en route
      const inv = {}; for (const k in me.i) inv[k] = { clip: me.i[k][0], res: me.i[k][1] }; p.inv = inv; [p.nade.he, p.nade.flash, p.nade.smoke] = me.g; const cur = WK[me.c]; if (cur !== p.cur) { p.cur = cur; p.scope = p.ads = p.shots = 0; p.next = T + .1; } if (!me.rl) { if (p.reloading) p.reloading = 0; } else if (!p.reloading || Math.abs(p.reloading - T - me.rl) > .25) p.reloading = T + me.rl;
    }
    const st = { x, y, z, vx, vy, vz, ground: !!g, crouch: cr }; if (!p.alive || first) { Object.assign(p, st, { px: x, py: y, pz: z, pcrouch: cr }); sent = p.alive ? sent : []; N.err = { x: 0, y: 0, z: 0 }; return; }
    const e = S.reconcile(st, sent), d = Math.hypot(e.x, e.y, e.z); if (!born) { N.stats.n++; N.stats.corr += d; N.stats.max = Math.max(N.stats.max, d); } if (d > 1.6 || born) N.err = { x: 0, y: 0, z: 0 }; else { N.err.x += e.x; N.err.y += e.y; N.err.z += e.z; }
  }
  /* appelé avant chaque pas de jeu local */
  N.record = view => {
    const S = N.S, p = S.you; view.yaw = quant.yaw(wrap(view.yaw)); view.pitch = quant.yaw(view.pitch); p.yaw = view.yaw; p.pitch = view.pitch; const c = p.cmd; c.f = quant.move(c.f || 0); c.s = quant.move(c.s || 0);
    const k = { n: ++seq, yaw: p.yaw, pitch: p.pitch, cmd: { ...c }, seen: Math.max(0, now() + off - N.delay) }; if (p.alive) sent.push(k); if (sent.length > 128) sent.shift(); out.push(packCmd(k)); c.ult = false; if (c.sel || c.drop || c.reload || c.fire || p.cook || p.reloading) act = now(); if (!p.alive) { c.sel = null; c.pick = c.drop = false; }
    if (out.length >= (N.room.lot || 1)) { if (ws.bufferedAmount < 60000) say({ t: 'c', c: out }); out = []; }
  };
  /* appelé à chaque image : heure, autres joueurs, événements arrivés à maturité */
  N.frame = dt => {
    const S = N.S, real = now() + off, g = real - S.time; if (Math.abs(g) > .25) S.time = real; else S.time += g * Math.min(1, dt * 3); const T = real - N.delay; let i = snaps.length - 1; while (i > 0 && snaps[i].t > T) i--; const a = snaps[i], b = snaps[Math.min(i + 1, snaps.length - 1)], k = b.t > a.t ? Math.min(1.2, Math.max(0, (T - a.t) / (b.t - a.t))) : 0, h = Math.max(.001, b.t - a.t);
    for (const p of S.players) {
      if (p === S.you) continue; const A = a.p[p.id], B = b.p[p.id], jump = Math.hypot(A[1] - B[1], A[3] - B[3]) > 170, q = jump ? 0 : k, f = A[0]; p.alive = !!(f & 1); p.ground = !!(f & 2); p.scope = f & 4 ? 1 : 0; p.act = f & 8 ? (p.act || { type: 'plant', t0: S.time, dur: 3 }) : null; p.chill = f & 16 ? S.time + .1 : 0; p.rooted = f & 32 ? S.time + .1 : 0; p.fire = f & 64 ? {} : null; p.spotted = f & 128 ? S.time + .2 : 0; p.ads = f & 256 ? 1 : 0; p.cloak = !!(f & 1024);
      p.x = p.px = mix(A[1], B[1], q) / 100; p.y = p.py = mix(A[2], B[2], q) / 100; p.z = p.pz = mix(A[3], B[3], q) / 100; p.yaw = wrap((A[4] + wrap((B[4] - A[4]) / 1000) * 1000 * q) / 1000); p.pitch = mix(A[5], B[5], q) / 1000; p.crouch = p.pcrouch = mix(A[6], B[6], q) / 10; p.vx = jump ? 0 : (B[1] - A[1]) / 100 / h; p.vz = jump ? 0 : (B[3] - A[3]) / 100 / h; p.cur = WK[A[7]]; p.hp = A[8];
    }
    const G = b.g; keep(S.nades, a.g.length ? a.g : G, ([id, kk, x, y, z]) => ({ id, k: WK[kk], x, y, z })); for (const n of S.nades) { const A = a.g.find(q => q[0] === n.id), B = G.find(q => q[0] === n.id) || A; if (A) { n.x = mix(A[2], B[2], k); n.y = mix(A[3], B[3], k); n.z = mix(A[4], B[4], k); } }
    if (S.bomb?.carrier) { S.bomb.x = S.bomb.carrier.x; S.bomb.y = S.bomb.carrier.y; S.bomb.z = S.bomb.carrier.z; }
    const id = S.you.id; for (let j = 0; j < evs.length;) { const { at, e } = evs[j]; if (at > T && !(e.p === id || e.by === id)) { j++; continue; } evs.splice(j, 1); const o = readEvent(e, S); if ((e.type === 'spawn' && e.p === id)) S.you.yaw = e.yaw; if (e.type === 'round') S.you.yaw = wrap(e.yaws[id]); S.events.push(o); }
    const z = Math.exp(-dt * 12); N.err.x *= z; N.err.y *= z; N.err.z *= z;
  };
  N.say = say; N.leave = () => { N.closed = true; clearInterval(timer); ws.close(); };
  return N;
}
