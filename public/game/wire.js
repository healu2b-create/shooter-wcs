// Format des messages entre le serveur et les joueurs. Partagé par les deux.
import { ARMS } from './sim.js';
export const VERSION = 3;
export const WK = [...Object.keys(ARMS), 'he', 'flash', 'smoke', 'bombe', ''];
export const PH = ['freeze', 'live', 'over', 'done'], ST = ['carried', 'ground', 'planted', 'defused', 'exploded'];
const r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000, r4 = v => Math.round(v * 1e4) / 1e4;
export const quant = { yaw: r4, move: r2 };

/* ---------- commandes du joueur : [numéro, lacet, tangage, avant, côté, boutons, arme choisie, instant vu] ---------- */
const BITS = ['jump', 'crouch', 'walk', 'fire', 'alt', 'reload', 'use', 'ult', 'pick', 'drop'];
export const packCmd = c => [c.n, c.yaw, c.pitch, c.cmd.f, c.cmd.s, BITS.reduce((n, k, i) => n | (c.cmd[k] ? 1 << i : 0), 0), c.cmd.sel ? WK.indexOf(c.cmd.sel) : -1, r3(c.seen)];
const num = (v, a, b) => typeof v === 'number' && Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : null;
export function readCmd(a) {      // tout ce qui vient d'un joueur est vérifié
  if (!Array.isArray(a) || a.length !== 8) return null; const n = num(a[0], 0, 1e9), yaw = num(a[1], -4, 4), pitch = num(a[2], -1.56, 1.56), f = num(a[3], -1, 1), s = num(a[4], -1, 1), b = num(a[5], 0, 1023), w = num(a[6], -1, WK.length - 1), seen = num(a[7], 0, 1e7);
  if ([n, yaw, pitch, f, s, b, w, seen].includes(null)) return null; const cmd = { f, s, sel: w >= 0 ? WK[w | 0] : null }; BITS.forEach((k, i) => { cmd[k] = !!(b & (1 << i)); }); return { n, yaw, pitch, cmd, seen };
}

/* ---------- état du monde ---------- */
export function packWorld(S) {
  const b = S.bomb; return {
    t: r3(S.time), h: PH.indexOf(S.phase), u: r2(S.until), e: r2(S.buyEnd), n: S.round, s: [S.score.garde, S.score.contre], o: S.over || 0,
    p: S.players.map(p => [(p.alive ? 1 : 0) | (p.ground ? 2 : 0) | (p.scope ? 4 : 0) | (p.act ? 8 : 0) | (p.chill > S.time ? 16 : 0) | (p.rooted > S.time ? 32 : 0) | (p.fire ? 64 : 0) | (p.spotted > S.time ? 128 : 0) | (p.ads > .5 ? 256 : 0) | (p.revive ? 512 : 0) | (p.cloak ? 1024 : 0), Math.round(p.x * 100), Math.round(p.y * 100), Math.round(p.z * 100), Math.round(p.yaw * 1000), Math.round(p.pitch * 1000), Math.round(p.crouch * 10), WK.indexOf(p.cur), Math.max(0, Math.ceil(p.hp))]),
    b: b ? [ST.indexOf(b.state), b.carrier ? b.carrier.id : -1, r2(b.x), r2(b.y), r2(b.z), b.site || 0, r2(b.t || 0)] : 0,
    g: S.nades.map(n => [n.id, WK.indexOf(n.k), r2(n.x), r2(n.y), r2(n.z)]), f: S.smokes.map(n => [n.id, r2(n.x), r2(n.y), r2(n.z), r2(n.t0), r2(n.t)]), d: S.drops.map(d => [d.id, WK.indexOf(d.k), r2(d.x), r2(d.y), r2(d.z), r2(d.yaw)]),
  };
}
export const packRoster = S => S.players.map(p => [p.name, p.team === 'garde' ? 0 : 1, p.human ? 1 : 0, p.race || 0, p.lvl || 0, p.sup ? 1 : 0, p.kills, p.deaths, Math.round(p.damage)]);
export function packOwn(p, S) {   // ce que seul le joueur concerné a besoin de savoir
  const left = v => v > S.time ? r2(v - S.time) : 0, inv = {}; for (const k in p.inv) inv[k] = [p.inv[k].clip, p.inv[k].res];
  return { a: p.ack, m: [r4(p.x), r4(p.y), r4(p.z), r4(p.vx), r4(p.vy), r4(p.vz), p.ground ? 1 : 0, r3(p.crouch)], hp: r2(p.hp), ar: Math.ceil(p.armor), mo: p.money, k: p.kit ? 1 : 0, i: inv, g: [p.nade.he, p.nade.flash, p.nade.smoke], c: WK.indexOf(p.cur), rl: left(p.reloading), ac: p.act ? [p.act.type, r2(S.time - p.act.t0), p.act.dur] : 0, ul: left(p.ultAt), sl: r2(p.slow), fl: [r2(p.flash), r2(p.flashMax)], rs: left(p.respawn), ge: left(p.chill), pa: Math.round(S.passif(p) * 20) / 20, co: S.reste(p).map(c => [r2(c.x), r2(c.y), r2(c.z)]), x: p.prog ? [p.prog.race, p.prog.xp, p.prog.next || 0] : 0 };
}

/* ---------- événements : sons, effets, annonces ---------- */
const PRIVATE = new Set(['xp', 'level', 'buy', 'noult']), LOCAL = new Set(['shot', 'swing', 'draw', 'empty', 'reload', 'scope', 'jump', 'land', 'step', 'throw']);
const HUSH = new Set(['draw', 'empty', 'scope', 'jump']);        // inutiles aux autres
export function packEvent(e) { const o = {}; for (const k in e) { const v = e[k]; if (v === undefined) continue; if (k === 'p' || k === 'q' || k === 'by') o[k] = v ? v.id : -1; else if (k === 'ends') o.ends = v.map(q => [r2(q.x), r2(q.y), r2(q.z)]); else if (k === 'pts') o.pts = v.map(q => ({ x: r2(q.x), y: r2(q.y), z: r2(q.z) })); else if (k === 'box') continue; else o[k] = typeof v === 'number' ? r2(v) : v; } if (e.type === 'spawn') o.yaw = r3(e.p.spawnYaw); return o; }
export function wants(e, id) {      // cet événement doit-il partir vers ce joueur ?
  if (PRIVATE.has(e.type)) return e.p === id; if (e.p === id && (LOCAL.has(e.type) || (e.type === 'hit' && e.kind === 'wall'))) return false;   // déjà joué chez lui, sans attendre
  return !HUSH.has(e.type);
}
export function readEvent(o, S) { const e = { ...o }; for (const k of ['p', 'q', 'by']) if (k in e) e[k] = e[k] >= 0 ? S.players[e[k]] : null; if (e.ends) e.ends = e.ends.map(([x, y, z]) => ({ x, y, z })); return e; }

/* ---------- économie : on n'envoie que ce qui a changé depuis le message précédent ---------- */
export function diff(o, old) {      // old : textes du message précédent, clé par clé ; les joueurs sont comparés un par un
  const r = {}; for (const k in o) { if (k === 'p') { const l = {}; let n = 0; o.p.forEach((a, i) => { const t = a.join(); if (old['p' + i] !== t) { old['p' + i] = t; l[i] = a; n++; } }); if (n) r.p = l; continue; } const t = JSON.stringify(o[k]); if (old[k] !== t) { old[k] = t; r[k] = o[k]; } } return r;
}
export function patch(o, d) { const r = { ...o, ...d }; if (o.p) { r.p = o.p; if (d.p) { r.p = o.p.slice(); for (const i in d.p) r.p[i] = d.p[i]; } } return r; }
