// Règles du jeu, sans aucun affichage : joueurs, armes, bots, manches.
// Le joueur humain et les bots passent par les mêmes commandes (cmd), donc un mode en ligne pourra s'y brancher.
import { getMap, mapFor, rng, GRAV } from './map.js';
import { RACES, STATS, powers, brider, plafond, palier, MODES, VIE, GAIN, xpFor } from './races.js';
const HEAD = 2.6;      // une balle dans la tête fait 2,6 fois les dégâts
const D = Math.PI / 180, clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const wrap = a => { a = (a + Math.PI) % (2 * Math.PI); return (a < 0 ? a + 2 * Math.PI : a) - Math.PI; };
export const TICK = 1 / 64;

// ads : zoom de la visée au clic droit (0.7 = champ de vision réduit à 70 %) ; viser resserre le tir et ralentit la marche
// kick : recul vertical par balle (degrés), sway : dérive latérale, spread : dispersion debout (degrés)
// balles de gel des Humains : vue figée, puis en retard, puis un répit avant de pouvoir être regelé (secondes)
export const GEL = { fige: .5, lent: .5, repit: 2 };
const REGEN = { wait: 4, rate: 5 };      // secondes sans tirer ni être visé, puis points de vie rendus par seconde
export const ARMS = {
  couteau: { name: 'Couteau à sel', cat: 'couteau', slot: 3, price: 0, dmg: 40, rate: .5, speed: 1, melee: true, draw: .4 },
  goeland: { name: 'Goéland 9', cat: 'pistolet', slot: 2, price: 200, dmg: 16, clip: 15, res: 60, rate: .105, auto: true, range: .8, spread: .32, move: 1.0, kick: 0.36, sway: 0.06, max: 1.1, reload: 2.1, speed: .98, ads: 0.84, draw: .45, pen: .55, reward: 300, info: 'Pistolet de départ, rapide et stable. Il tire tant que tu appuies.' },
  cormoran: { name: 'Cormoran .50', cat: 'pistolet', slot: 2, price: 700, dmg: 34, clip: 7, res: 28, rate: .26, range: .84, spread: .5, move: 3, kick: 2.3, sway: 0.35, max: 5, reload: 2.2, speed: .96, ads: 0.82, draw: .55, pen: .85, reward: 300, info: 'Lent, mais presque mortel en pleine tête.' },
  sterne: { name: 'Sterne 5', cat: 'mitraillette', slot: 1, price: 1250, dmg: 14, clip: 30, res: 120, rate: .072, auto: true, range: .74, spread: .75, move: 1.1, kick: 0.38, sway: 0.22, max: 2.6, reload: 2.3, speed: .97, ads: 0.8, draw: .5, pen: .6, reward: 600, info: 'Tire en courant. Double prime par élimination.' },
  bernache: { name: 'Bernache', cat: 'fusil à pompe', slot: 1, price: 1700, dmg: 11, pellets: 9, clip: 7, res: 32, rate: .88, range: .45, spread: 2.6, move: .8, kick: 2.6, sway: 0.3, max: 4.5, reload: 2.9, speed: .92, ads: 0.86, draw: .6, pen: .55, reward: 900, info: 'Imbattable au coin d\'un tunnel, inutile de loin.' },
  fregate: { name: 'Frégate M', cat: 'fusil d\'assaut', slot: 1, price: 2900, dmg: 19, clip: 30, res: 90, rate: .09, auto: true, range: .97, spread: .28, move: 4.2, kick: 0.48, sway: 0.25, max: 2.8, reload: 3, speed: .9, ads: 0.7, draw: .7, pen: .77, reward: 300, info: 'Presque pas de recul, tir précis.' },
  albatros: { name: 'Albatros 7', cat: 'fusil d\'assaut', slot: 1, price: 2700, dmg: 20, clip: 30, res: 90, rate: .1, auto: true, range: .98, spread: .32, move: 4.6, kick: 0.7, sway: 0.38, max: 4, reload: 2.5, speed: .88, ads: 0.74, draw: .7, pen: .78, reward: 300, info: 'Frappe plus fort, recul un peu plus marqué.' },
  heron: { name: 'Héron', cat: 'fusil de précision', slot: 1, price: 4750, dmg: 85, clip: 5, res: 20, rate: 1.45, range: .99, spread: .03, noscope: 5, move: 5, kick: 1.6, sway: 0.15, max: 3, reload: 3.6, speed: .82, draw: .9, pen: .97, scope: 24, reward: 100, info: 'Une balle en tête suffit, deux au torse. Lunette tant que tu gardes la visée.' },
};
export const GEAR = {
  gilet: { name: 'Gilet et casque', price: 1000, info: 'Réduit les dégâts, protège la tête.' },
  he: { name: 'Grenade explosive', price: 300, info: 'Jusqu\'à 98 dégâts au contact.' },
  flash: { name: 'Grenade aveuglante', price: 200, info: 'Aveugle ceux qui la regardent.' },
  smoke: { name: 'Fumigène', price: 300, info: 'Bouche une ligne de vue 15 s.' },
  kit: { name: 'Pince de désamorçage', price: 400, team: 'garde', info: 'Désamorce en 5 s au lieu de 10.' },
};
export const TEAMS = { garde: 'Garde', contre: 'Contrebande' };
export const other = t => t === 'garde' ? 'contre' : 'garde';
const NAMES = { garde: ['Maëlle', 'Yvon', 'Soizic', 'Gaël', 'Riwan', 'Nolwenn'], contre: ['La Mouette', 'Tonio', 'Vipère', 'Bosco', 'Zélie', 'Le Borgne'] };
export const LEVELS = {
  facile: { react: .62, err: 5.2, turn: 200, head: .08, track: 3.2, burst: [2, 4], label: 'Facile' },
  normal: { react: .40, err: 3.2, turn: 320, head: .2, track: 5, burst: [3, 6], label: 'Normal' },
  difficile: { react: .25, err: 1.9, turn: 480, head: .3, track: 7.5, burst: [3, 8], label: 'Difficile' },
  expert: { react: .16, err: 1.1, turn: 700, head: .4, track: 10, burst: [4, 10], label: 'Expert' },
};
export const RULES = { freeze: 5, buy: 22, live: 115, over: 5, fuse: 40, plant: 3, defuse: 10, kit: 5 };

export function createSim({ mode = 'charge', team = 'garde', level = 'normal', target = 8, human = true, online = false, client = false, races = null, map = null, seed = (Math.random() * 1e9) | 0, name = 'Toi' } = {}) {
  const M = getMap(map || mapFor(races)), R = rng(seed), ev = [], S = {
    mode, target, time: 0, phase: 'freeze', until: 0, round: 0, score: { garde: 0, contre: 0 }, streak: { garde: 0, contre: 0 }, players: [], nades: [], smokes: [], drops: [], bomb: null, events: ev, over: null, level, half: target - 1,
  };
  let mute = false, uid = 0;      // mute : pendant qu'on rejoue des commandes, ni son ni effet
  const emit = (type, o = {}) => { if (!mute) ev.push({ type, ...o }); };
  const skill = LEVELS[level], names = Object.keys(LEVELS), up = LEVELS[names[Math.min(3, names.indexOf(level) + 1)]], mates = { ...skill };
  for (const k of ['react', 'err', 'turn', 'head', 'track']) mates[k] += (up[k] - skill[k]) * .3;   // tes coéquipiers sont un peu meilleurs que tes adversaires

  /* ---------- joueurs ---------- */
  let id = 0;
  const mk = (team, human) => ({
    id: id++, team, human, name: '', x: 0, y: 0, z: 0, px: 0, py: 0, pz: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, h: 1.8, ground: true, crouch: 0, pcrouch: 0, stepUp: 0,
    hp: 100, hpMax: 100, armor: 0, kit: false, money: 800, inv: {}, nade: { he: 0, flash: 0, smoke: 0 }, cur: 'goeland', last: 'couteau', ads: 0, next: 0, reloading: 0, shots: 0, punchP: 0, punchY: 0, scope: 0, held: false,
    kills: 0, deaths: 0, alive: true, flash: 0, flashMax: 0, act: null, cmd: { f: 0, s: 0 }, stepDist: 0, damage: 0, ai: null, slow: 0, spotted: 0, respawn: 0,
  });
  for (const t of ['garde', 'contre']) for (let i = 0; i < 5; i++) S.players.push(mk(t, human && !online && !client && t === team && i === 0));
  const you = S.players.find(p => p.human) || null; S.you = you; S.recoil = 1; S.races = !!races;
  const RK = Object.keys(RACES), newProg = o => ({ race: Object.hasOwn(RACES, o.race || '') ? o.race : 'humains', xp: o.xp ?? 0, next: null, store: o.store || null, dons: o.dons || {} }); if (you && races) you.prog = newProg(races);
  Object.defineProperty(S, 'prog', { get: () => S.you?.prog || null });
  const humans = () => S.players.filter(p => p.human);
  const label = () => { for (const t of ['garde', 'contre']) { let n = 0; for (const p of S.players) if (p.team === t) if (p.human) p.name ||= name; else p.name ||= NAMES[t].find(x => !S.players.some(q => q.team === t && q.name === x)) || NAMES[t][n++]; } };
  label();
  const enemies = p => S.players.filter(q => q.team !== p.team && q.alive);
  const alive = t => S.players.filter(p => p.team === t && p.alive);
  // tenir un angle demande plus d'avance contre des bots rapides : petit bonus de réflexes à la Garde
  const edge = { facile: .92, normal: .74, difficile: .64, expert: .28 }[level] ** (globalThis.EDGE ?? M.garde), tuned = s => S.mode === 'charge' ? { ...s, react: s.react * edge, err: s.err * edge } : s, sk = { garde: [tuned(skill), tuned(mates)], contre: [skill, mates] };
  const skillOf = p => sk[p.team][you && p.team === you.team ? 1 : 0];
  const eye = p => p.y + 1.63 - .52 * p.crouch;
  S.eye = eye;
  const arm = p => ARMS[p.cur], isNade = c => c === 'he' || c === 'flash' || c === 'smoke';
  const slotOf = (p, s) => Object.keys(p.inv).find(k => ARMS[k].slot === s);
  const give = (p, k) => { const s = ARMS[k].slot, old = slotOf(p, s); if (old) delete p.inv[old]; p.inv[k] = { clip: ARMS[k].clip || 0, res: ARMS[k].res || 0 }; };
  function select(p, k) {
    if (!k || k === p.cur || !p.alive) return; if (!isNade(k) && k !== 'bombe' && !p.inv[k]) return; if (isNade(k) && !p.nade[k]) return; if (k === 'bombe' && S.bomb?.carrier !== p) return;
    if (!isNade(p.cur) && p.cur !== 'bombe') p.last = p.cur; p.cur = k; p.reloading = 0; p.scope = 0; p.shots = 0; p.next = S.time + (ARMS[k]?.draw ?? .45); p.act = null; p.cook = 0; emit('draw', { p });
  }
  const best = p => slotOf(p, 1) || slotOf(p, 2) || 'couteau';
  function place(p, s) {      // léger décalage au hasard, mais jamais dans un mur
    const y = Math.max(0, M.floorAt(s.x, s.z, s.y || 0, 1.6) || 0); let x = s.x, z = s.z; for (let i = 0; i < 6; i++) { const a = s.x + (R() - .5) * .4, b = s.z + (R() - .5) * .4; if (!M.blocked(a, y + .02, b, 1.78)) { x = a; z = b; break; } }
    p.x = p.px = x; p.z = p.pz = z; p.y = p.py = y; p.yaw = p.spawnYaw = s.yaw ?? R() * 6.28; p.pitch = 0; p.vx = p.vy = p.vz = 0; p.crouch = 0; p.h = 1.8; p.ground = true; }
  function fresh(p, keep) {
    if (!keep) { p.inv = {}; give(p, 'couteau'); give(p, 'goeland'); p.armor = 0; p.kit = false; p.nade = { he: 0, flash: 0, smoke: 0 }; }
    p.nade.he = Math.max(1, p.nade.he); p.cook = p.nadeT = 0; p.combat = S.time;      // tout le monde part avec une grenade
    for (const k in p.inv) if (ARMS[k].clip) { p.inv[k].clip = ARMS[k].clip; p.inv[k].res = ARMS[k].res; }
    Object.assign(p, { hp: 100, alive: true, reloading: 0, shots: 0, punchP: 0, punchY: 0, scope: 0, ads: 0, flash: 0, act: null, slow: 0, next: S.time + .4, spotted: 0, ultAt: S.time + (S.mode === 'melee' ? 2 : 8), cmd: { f: 0, s: 0 }, damage: 0, recu: {} });
    dress(p); p.hp = p.hpMax; p.cur = best(p); p.ai = p.human || client ? null : newAi(p);
  }
  const newAi = p => ({ path: null, pi: 0, goal: null, target: null, react: 0, seen: null, think: R() * .1, errP: 0, errY: 0, burst: 0, rest: 0, strafe: 0, strafeT: 0, stuck: 0, sx: p.x, sz: p.z, st: 0, look: null, role: null, wait: 0, seed: (R() * 1e6) | 0, nade: 0 });

  /* ---------- races ---------- */
  // passif des Humains : invisible après quelques secondes sans bouger ni tirer
  const reveal = p => { p.still = S.time; p.cloak = false; };
  // passif des Morts-vivants : les cadavres de ses victimes, à dévorer pendant 10 s
  S.restes = []; const reste = p => S.restes.filter(c => c.by === p && c.t > S.time);
  S.reste = reste;
  S.passif = p => { const w = p.pw; return !w || !p.alive ? 0 : w.cache ? clamp((S.time - p.still) / w.cache, 0, 1) : w.refill ? (p.nade.he >= stock(p) ? 1 : p.nadeT ? clamp(1 - (p.nadeT - S.time) / w.refill, 0, 1) : 0) : 0; };
  const cran = races?.palier || null, niveau = xp => brider(xp, cran); S.palier = cran; S.niveau = niveau;      // mode par niveau (contre des bots) ; en ligne, aucun
  function setRace(p, race, l, dons) { p.race = race; p.lvl = l.lvl; p.sup = l.sup; p.pal = l.pal; p.pw = powers(race, l.lvl, l.sup, l, dons); const m = VIE[l.pal]; if (p.alive && m > p.hpMax) p.hp += m - p.hpMax; p.hpMax = m; p.hp = Math.min(p.hp, m); }
  const fiche = (lvl, me, n) => lvl > 25 ? { lvl, sup: true, pal: me.pal === 4 && n === 2 ? 4 : palier(lvl), part: 0 } : { lvl, sup: me.sup && n === 2, pal: 0, part: 0 };
  function dress(p) {      // au début d'une manche ou d'une vie
    if (!races) { p.pw = null; return; }
    if (p.human) { const g = p.prog; if (g.next) { g.race = g.next; g.next = null; if (g.store) g.xp = g.store[g.race] || 0; } setRace(p, g.race, niveau(g.xp), g.dons[g.race]); }
    else {      // les bots suivent le niveau moyen des joueurs présents
      const l = humans(), xp = l.length ? l.reduce((n, q) => n + (q.prog?.xp || 0), 0) / l.length : races.xp || 0, me = niveau(xp), n = S.players.filter(q => q.team === p.team).indexOf(p);
      setRace(p, you || online ? RK[(n + S.round * (p.team === 'garde' ? 1 : 3) + (p.team === 'garde' ? 0 : 2)) % 4] : RK[(R() * 4) | 0], fiche(clamp(me.lvl + Math.round(R() * 5 - 3), cran ? MODES[cran].de : 1, cran ? MODES[cran].a : 25), me, n), null);
      if (p.sup && p.lvl > 25) { const t = Object.keys(STATS[p.race]).sort(() => R() - .5); setRace(p, p.race, { lvl: p.lvl, sup: true, pal: p.pal, part: 0 }, t); }
    }
    p.chill = p.gelSafe = p.rooted = p.rootSafe = p.leap = 0; p.fire = null; reveal(p);
  }
  function gain(p, n) { const g = p?.prog; if (!races || !p?.human || !g) return; const max = plafond(cran); if (g.xp >= max) return; const a = niveau(g.xp); n = Math.min(n, max - g.xp); g.xp += n; if (g.store) g.store[g.race] = g.xp; const b = niveau(g.xp), fin = !!cran && g.xp >= max; emit('xp', { p, n }); if (b.lvl > a.lvl || b.sup !== a.sup || b.pal > a.pal || fin) { setRace(p, g.race, b, g.dons[g.race]); emit('level', { p, lvl: b.lvl, sup: b.sup && !a.sup, pal: b.pal > a.pal ? b.pal : 0, fin }); } }
  S.pickRaceFor = (p, r) => { const g = p.prog; if (!Object.hasOwn(RACES, r) || !g) return; if (S.phase === 'freeze' && p.alive) { g.race = r; g.next = null; if (g.store) g.xp = g.store[r] || 0; dress(p); } else g.next = r; };
  S.pickRace = r => S.pickRaceFor(S.you, r);
  S.forceXp = xp => { S.prog.xp = xp; if (S.you.alive) dress(S.you); };
  S.forceLevel = (l, sup) => S.forceXp(xpFor(l, sup));
  const root = (q, by, t) => { if (!q.alive || S.time < q.rootSafe) return; q.rooted = S.time + t; q.leap = 0; q.rootSafe = S.time + t + 2.5; emit('proc', { p: q, by, kind: 'root' }); };
  const burn = (q, by, d) => { if (!q.alive) return; q.fire = { by, d, n: 4, next: S.time + .5 }; emit('proc', { p: q, by, kind: 'burn' }); };
  // un coup porté par une balle : critique avant, gel, feu, entrave et vol de vie après
  function strike(q, dmg, by, k, head, odds = 1) {
    const w = by.pw; let crit = false; if (w?.crit && R() < w.crit.c * odds) { dmg *= w.crit.m; crit = true; }
    const got = hurt(q, dmg, by, k, head); if (!w || !got) return; if (crit) emit('proc', { p: q, by, kind: 'crit', n: got, tir: 1 });
    if (w.frost && q.alive && S.time >= q.gelSafe && R() < w.frost.c * odds) { q.chill = S.time + GEL.fige + GEL.lent; q.gelSafe = q.chill + GEL.repit; emit('proc', { p: q, by, kind: 'frost' }); }
    if (w.burn && R() < w.burn.c * odds) burn(q, by, w.burn.d); if (w.root && R() < w.root.c * odds) root(q, by, w.root.t); heal(by, got);
  }
  function heal(p, got) { const w = p.pw; if (!w?.steal || !p.alive || p.hp >= p.hpMax) return; const n = Math.min(p.hpMax - p.hp, got * w.steal); p.hp += n; if (n >= 1) emit('proc', { p, by: p, kind: 'heal', n: Math.round(n) }); }
  function ult(p) {
    const w = p.pw; if (!w || !p.alive || S.phase !== 'live' || S.time < p.ultAt || p.act) return false; if (p.rooted > S.time && (w.blink || w.leap)) { if (p.human) emit('noult', { p }); return false; } const f = dir(p.yaw, p.pitch), e = eye(p); let done = false;
    if (w.blink) {
      const l = Math.hypot(f[0], f[2]) || 1, dx = f[0] / l, dz = f[2] / l;
      // vise un étage, une passerelle ou un perchoir : on arrive là où on regarde ; sinon, tout droit sur le même niveau
      const tan = f[1] / l, spot = pick => { for (let t = w.blink; t > 2; t -= .3) { const x = p.x + dx * t, z = p.z + dz * t; for (const h of M.layers(x, z).sort((a, b) => b - a)) if (pick(h, t) && !M.blocked(x, h, z, 1.8) && (M.clear(p.x, e, p.z, x, h + 1.5, z) || (h < p.y - 1 && M.clear(p.x, e, p.z, x, e, z) && M.clear(x, e, z, x, h + 1.5, z)) || (h > p.y + 1 && M.clear(p.x, e, p.z, p.x, h + 1.5, p.z) && M.clear(p.x, h + 1.5, p.z, x, h + 1.5, z)))) return { x, y: h, z }; } };
      const to = (tan > .12 && spot((h, t) => h > p.y + 1 && Math.abs(h + .7 - e - tan * t) < 1.5)) || (tan < -.3 && spot((h, t) => h < p.y - 1 && Math.abs(h + .7 - e - tan * t) < 1.5)) || spot(h => h < p.y + 1);
      if (to) { const from = { x: p.x, y: p.y, z: p.z }; p.x = p.px = to.x; p.z = p.pz = to.z; p.y = p.py = to.y; p.vy = 0; if (p.ai) p.ai.path = null; emit('ult', { p, kind: 'blink', from, to }); done = true; }
    } else if (w.chain) {
      const seen = enemies(p).map(q => { const dx = q.x - p.x, dy = q.y + 1.1 - e, dz = q.z - p.z, d = Math.hypot(dx, dy, dz); return { q, d, a: Math.acos(clamp((dx * f[0] + dy * f[1] + dz * f[2]) / d, -1, 1)) }; }).filter(o => o.d < 20 && o.a < .5 && S.sees(p, o.q)).sort((a, b) => a.a - b.a);
      if (seen.length) { const pts = [{ x: p.x, y: e - .25, z: p.z }], hit = []; let c = seen[0].q, d = w.chain; while (c && hit.length < 3) { hit.push(c); pts.push({ x: c.x, y: c.y + 1.1, z: c.z }); const o = c; hurt(o, d, p, 'eclair', false); d *= .75; c = enemies(p).filter(q => !hit.includes(q) && Math.hypot(q.x - o.x, q.z - o.z) < 9 && M.clear(o.x, o.y + 1.2, o.z, q.x, q.y + 1.2, q.z)).sort((m, n) => Math.hypot(m.x - o.x, m.z - o.z) - Math.hypot(n.x - o.x, n.z - o.z))[0]; } emit('ult', { p, kind: 'chain', pts }); done = true; }
    } else if (w.leap) { const l = Math.hypot(f[0], f[2]) || 1; p.vx = f[0] / l * 13.5; p.vz = f[2] / l * 13.5; p.vy = 4.6 + clamp(f[1], 0, .6) * 5; p.ground = false; p.leap = S.time + 1.1; emit('ult', { p, kind: 'leap' }); done = true; }
    else if (w.ring) { emit('ult', { p, kind: 'ring', r: w.ring }); for (const q of enemies(p)) if (Math.hypot(q.x - p.x, q.z - p.z) < w.ring && voit(p, q)) { q.rootSafe = 0; root(q, p, .5); burn(q, p, w.burn.d); } done = true; }
    if (done) { p.ultAt = S.time + w.cd; reveal(p); } else if (p.human) emit('noult', { p }); return done;
  }
  const stock = p => p.pw?.stock || 1;      // grenades explosives qu'on peut porter
  S.stock = stock;
  function raceStep(p) {
    if (p.pw.cache) { if (S.phase !== 'live' || p.act || !p.ground || p.cmd.f || p.cmd.s || Math.hypot(p.vx, p.vz) > .4) reveal(p); else p.cloak = S.time - p.still >= p.pw.cache; }
    if (p.pw.eat && p.hp <= p.hpMax - 1 && S.restes.length) { const c = reste(p).find(c => Math.hypot(c.x - p.x, c.z - p.z) < 1.4 && Math.abs(c.y - p.y) < 1.2); if (c) { S.restes.splice(S.restes.indexOf(c), 1); const n = Math.max(1, (p.hpMax - p.hp) * p.pw.eat); p.hp = Math.min(p.hpMax, p.hp + n); emit('proc', { p, by: p, kind: 'mange', n: Math.round(n) }); } }
    if (p.pw.refill && S.phase === 'live') { if (p.nade.he >= stock(p)) p.nadeT = 0; else if (!p.nadeT) p.nadeT = S.time + p.pw.refill; else if (S.time >= p.nadeT) { p.nade.he++; p.nadeT = 0; } }
    if (p.fire && S.time >= p.fire.next) { const f = p.fire; f.next += .5; if (--f.n <= 0) p.fire = null; hurt(p, f.d, f.by, 'feu', false); if (!p.alive) return; }
    if (p.leap > S.time) { for (const q of enemies(p)) if (Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) < 1.5) { p.leap = 0; p.vx *= .2; p.vz *= .2; const got = hurt(q, p.pw.leap, p, 'bond', false); if (got) { const n = Math.min(100 - p.hp, got); p.hp += n; emit('proc', { p: q, by: p, kind: 'crit', n: got }); } break; } } else if (p.ground) p.leap = 0;
    if (p.cmd.ult) { p.cmd.ult = false; ult(p); }
  }
  function revive(p) { const k = p.saved; p.saved = null; p.revive = 0; p.inv = k.inv; p.armor = k.armor; p.kit = k.kit; p.nade = k.nade; fresh(p, true); place(p, M.spawns[p.team][(R() * 5) | 0]); if (p.ai) { role(p, 0); p.ai.wait = 0; } emit('spawn', { p, rein: true }); }

  /* ---------- achats ---------- */
  const canBuy = p => p.alive && (S.mode === 'melee' || ((S.phase === 'freeze' || (S.phase === 'live' && S.time < S.buyEnd)) && M.inSpawn(p, p.team)));
  function buy(p, k) {
    if (!Object.hasOwn(ARMS, k) && !Object.hasOwn(GEAR, k)) return 'Article inconnu.'; if (k === 'couteau') return 'Déjà dans ton sac.';
    if (!canBuy(p)) return 'Achat possible au départ, en début de manche.';
    const a = ARMS[k], g = GEAR[k], price = S.mode === 'melee' ? 0 : (a || g).price;
    if (g?.team && g.team !== p.team) return 'Réservé à la Garde.';
    if (p.money < price) return 'Pas assez d\'argent.';
    if (a) { if (p.inv[k]) return 'Déjà dans ton sac.'; const old = slotOf(p, a.slot); if (old && a.slot === 1) drop(p, old); give(p, k); p.cur = ''; select(p, k); }
    else if (k === 'gilet') { if (p.armor >= 100) return 'Déjà équipé.'; p.armor = 100; } else if (k === 'kit') { if (p.kit) return 'Déjà équipé.'; p.kit = true; }
    else { if (k === 'he' && S.mode === 'melee') return 'Tu en reçois une à chaque retour.'; if (p.nade[k] >= (k === 'flash' ? 2 : k === 'he' ? stock(p) : 1)) return 'Tu ne peux pas en porter plus.'; p.nade[k]++; }
    p.money -= price; emit('buy', { p, k }); return null;
  }
  function drop(p, k) { const w = p.inv[k]; if (!w || ARMS[k].slot !== 1) return; delete p.inv[k]; S.drops.push({ id: ++uid, k, clip: w.clip, res: w.res, x: p.x, y: p.y, z: p.z, yaw: R() * 6.28 }); if (S.drops.length > 14) S.drops.shift(); }
  function botBuy(p) {
    const m = () => p.money, want = R();
    if (S.mode === 'melee') { const l = ['sterne', 'fregate', 'albatros', 'fregate', 'albatros', 'heron', 'bernache']; give(p, l[(R() * l.length) | 0]); p.armor = 100; p.cur = best(p); return; }
    const prim = slotOf(p, 1);
    if (!prim) {
      if (m() >= 5750 && want < .22) buy(p, 'heron'); else if (m() >= 3700) buy(p, p.team === 'garde' ? 'fregate' : 'albatros');
      else if (m() >= 2250 && (S.streak[p.team] !== 1 || want < .4)) buy(p, want < .8 ? 'sterne' : 'bernache'); else if (m() >= 700 && S.round > 1 && want < .3) buy(p, 'cormoran');
    }
    if (m() >= 1000 && (slotOf(p, 1) || S.round === 1)) buy(p, 'gilet');
    if (p.team === 'garde' && m() >= 400 && R() < .6) buy(p, 'kit');
    for (const k of ['smoke', 'he', 'flash']) if (slotOf(p, 1) && m() >= 300 && R() < .5) buy(p, k);
    p.cur = best(p); p.next = 0;
  }
  const pay = (p, n) => { if (S.mode === 'charge') p.money = clamp(p.money + n, 0, 16000); };

  /* ---------- manches ---------- */
  function startRound() {
    S.round++; S.restes = [];
    if (S.mode === 'charge' && S.round === S.half + 1) {      // changement de camp à la mi-temps
      for (const p of S.players) { p.team = other(p.team); p.alive = false; p.money = 800; if (!p.human) p.name = ''; }
      const { garde, contre } = S.score; S.score = { garde: contre, contre: garde }; S.streak = { garde: 0, contre: 0 }; label(); emit('half');
    }
    S.nades.length = S.smokes.length = S.drops.length = 0; S.phase = 'freeze'; S.until = S.time + (S.mode === 'melee' ? 1 : RULES.freeze); S.buyEnd = S.until + RULES.buy - RULES.freeze; S.bomb = null;
    S.plan = { site: R() < .5 ? 'A' : 'B', rush: R() < .25, delay: 2 + R() * 14 };
    for (const t of ['garde', 'contre']) {
      const l = S.players.filter(p => p.team === t), sp = [...M.spawns[t]].sort(() => R() - .5);
      l.forEach((p, i) => { p.revive = 0; p.saved = null; p.reined = false; fresh(p, p.alive && S.round > 1); place(p, sp[i]); if (p.ai) { botBuy(p); role(p, i); } });
    }
    if (S.mode === 'charge') { const l = alive('contre'), c = l.find(p => p.human && R() < .5) || l.filter(p => !p.human)[(R() * 4) | 0] || l[0]; S.bomb = { state: 'carried', carrier: c, x: c.x, y: c.y, z: c.z, site: null, t: 0 }; }
    emit('round', { n: S.round, yaws: S.players.map(p => +p.spawnYaw.toFixed(3)) });
  }
  function endRound(win, why) {
    if (S.phase === 'over') return; S.phase = 'over'; S.until = S.time + RULES.over; S.score[win]++; const lose = other(win);
    S.streak[win] = 0; S.streak[lose] = Math.min(4, S.streak[lose] + 1);
    for (const p of S.players) pay(p, p.team === win ? (why === 'boom' || why === 'defuse' ? 3250 : 3000) : 2900 + 300 * (S.streak[lose] - 1) + (why === 'defuse' && p.team === 'contre' ? 800 : 0));
    for (const p of humans()) if (p.team === win) gain(p, GAIN.win); emit('end', { win, why }); if (S.score[win] >= S.target) S.over = win;
  }
  function role(p, i) {
    const a = p.ai; a.role = null;
    if (S.mode === 'melee') return;
    if (p.team === 'garde') { const n = S.players.filter(q => q.team === 'garde').indexOf(p); a.role = ['A', 'B', 'M', 'A', 'B'][(n + S.round) % 5]; post(p, a.role); }
    else {
      const site = R() < .86 ? S.plan.site : (S.plan.site === 'A' ? 'B' : 'A'), rt = M.routes[site][(R() * M.routes[site].length) | 0]; a.role = site;
      a.way = rt.pts.map(q => ({ y: q.y, x: q.x + (R() - .5) * 2, z: q.z + (R() - .5) * 2 })); a.wait = S.plan.rush ? 0 : S.plan.delay * (.7 + R() * .5);
    }
  }
  const siteSpot = (k, r, need) => { const s = k === 'M' ? M.milieu : M.sites[k]; return M.randomSpot(R, (x, z, y) => { const d = Math.hypot(x - s.x, z - s.z) + Math.max(0, Math.abs(y - s.y) - 1.3) * 1.4; return d < r && y > -.1 && (!need || need(x, y, z)); }) || { x: s.x, z: s.z, y: s.y }; };
  function post(p, k) {       // choisir un angle à tenir : un point qui voit une entrée du site
    const ch = M.chokes[k][(R() * M.chokes[k].length) | 0];
    const far = p.inv.heron || p.inv.fregate || p.inv.albatros; const s = siteSpot(k, 13, (x, y, z) => { const d = Math.hypot(x - ch.x, z - ch.z); return d > (k === 'M' ? 13 : far ? 10 : 6) && d < 30 && M.clear(x, y + 1.5, z, ch.x, ch.y + 1.4, ch.z); });
    go(p, s, .2); p.ai.hold = ch; p.ai.repost = S.time + 25 + R() * 25;
  }
  const go = (p, s, wig = 1.5) => { const a = p.ai, t = a.goal = { x: s.x, z: s.z, y: s.y || 0 }; a.path = M.findPath(p, t, wig, a.seed + S.round * 7) || [t]; a.pi = 0; };

  /* ---------- dégâts ---------- */
  function hurt(q, dmg, by, k, head) {
    if (client || mute) return 0;      // en ligne, seul le serveur décide des dégâts
    if (!q.alive || S.phase === 'freeze') return 0; if (by && by !== q && by.team === q.team) return 0;
    const magic = k === 'feu' || k === 'eclair'; if (q.armor > 0 && k !== 'chute' && !magic) { const pen = ARMS[k]?.pen ?? .6, r = dmg * pen; q.armor = Math.max(0, q.armor - (dmg - r) * .5); dmg = r; }
    q.combat = S.time; if (by && by !== q) by.combat = S.time;
    dmg = Math.min(q.hp, Math.max(1, Math.round(dmg))); q.hp -= dmg; if (by && by !== q) q.recu[by.id] = (q.recu[by.id] || 0) + dmg; q.slow = Math.max(q.slow, k === 'chute' || magic ? 0 : .35); if (!magic) q.punchP += (head ? 2.2 : .8) * (q.armor ? .5 : 1) * D; emit('hurt', { p: q, by, dmg, head, k }); if (by && by !== q) by.damage += dmg;
    if (q.ai && by && !q.ai.target) { q.ai.look = { y: by.y, x: by.x + (R() - .5) * 4, z: by.z + (R() - .5) * 4, t: S.time + 1.6 }; }
    if (q.hp <= 0) die(q, by, k, head); return dmg;
  }
  function die(q, by, k, head) {
    q.alive = false; q.cloak = false; q.deaths++; q.act = null; q.scope = 0; q.respawn = S.time + 3; q.fire = null; q.leap = 0; const back = q.pw?.rein && !q.reined && S.phase === 'live' && R() < q.pw.rein, pr = slotOf(q, 1);
    if (back) { q.reined = true; q.revive = S.time + (S.mode === 'melee' ? 1 : 1.8); q.saved = { inv: q.inv, armor: Math.max(q.armor, 50), kit: q.kit, nade: q.nade }; emit('proc', { p: q, by: q, kind: 'rein' }); } else if (pr) drop(q, pr);
    if (S.bomb?.carrier === q) dropBomb(q);
    if (by && by !== q) { by.kills++; pay(by, ARMS[k]?.reward ?? 300); gain(by, GAIN.kill + (head ? GAIN.head : 0)); if (S.mode === 'melee' && S.phase === 'live') S.score[by.team]++; }
    emit('kill', { p: q, by, k, head });
    if (by && by !== q && by.alive && by.pw) {
      if (by.pw.eat) { const y = M.floorAt(q.x, q.z, q.y, 6); S.restes = S.restes.filter(c => c.t > S.time); S.restes.push({ by, x: q.x, y: isNaN(y) ? q.y : y, z: q.z, t: S.time + 10 }); }
      // passif des Elfes : plus ils ont blessé leur cible, plus sa mort leur rend de bouclier
      if (by.pw.shield) { const n = Math.min(100 - by.armor, (q.recu[by.id] || 0) * by.pw.shield); if (n >= 1) { by.armor += n; emit('proc', { p: by, by, kind: 'bouclier', n: Math.round(n) }); } }
    }
    q.inv = {}; q.armor = 0; q.kit = false; q.nade = { he: 0, flash: 0, smoke: 0 };
    if (S.mode === 'melee' && S.score[by?.team] >= S.target && S.phase === 'live') { S.phase = 'over'; S.until = S.time + 5; S.over = by.team; emit('end', { win: by.team, why: 'score' }); }
  }
  function dropBomb(q) { S.bomb = { ...S.bomb, state: 'ground', carrier: null, x: q.x, y: q.y, z: q.z, free: S.time + 1 }; if (q.cur === 'bombe') q.cur = best(q); emit('bombdrop', { p: q }); }

  /* ---------- tir ---------- */
  const seg = (o, d, cx, cy, cz, hx, hy, hz) => { let a = -1e9, b = 1e9; const c = [cx, cy, cz], h = [hx, hy, hz]; for (let i = 0; i < 3; i++) { const v = 1 / (d[i] || 1e-9), t0 = (c[i] - h[i] - o[i]) * v, t1 = (c[i] + h[i] - o[i]) * v; a = Math.max(a, Math.min(t0, t1)); b = Math.min(b, Math.max(t0, t1)); } return a <= b && b > 0 ? Math.max(a, 0) : null; };
  // un joueur en ligne voit les autres avec un léger retard : on teste son tir là où il les voyait (350 ms au plus)
  const hist = [];
  function seenBy(p, q) { if (!online || !p.human || !p.seen || hist.length < 2) return q; const t = clamp(p.seen, S.time - .35, S.time); let i = hist.length - 1; while (i > 0 && hist[i].t > t) i--; const a = hist[i], b = hist[Math.min(i + 1, hist.length - 1)], k = b.t > a.t ? clamp((t - a.t) / (b.t - a.t), 0, 1) : 0, A = a.P[q.id], B = b.P[q.id]; if (Math.abs(A[0] - B[0]) + Math.abs(A[2] - B[2]) > 1.5) return q; return { x: A[0] + (B[0] - A[0]) * k, y: A[1] + (B[1] - A[1]) * k, z: A[2] + (B[2] - A[2]) * k, crouch: A[3] + (B[3] - A[3]) * k, yaw: A[4] }; }
  function hitBody(o, d, q) {
    const c = q.crouch * .52, y = q.y, fx = -Math.sin(q.yaw) * .1, fz = -Math.cos(q.yaw) * .1; let t, best = null;
    const oc = [o[0] - q.x - fx, o[1] - (y + 1.66 - c), o[2] - q.z - fz], b = oc[0] * d[0] + oc[1] * d[1] + oc[2] * d[2], cc = oc[0] ** 2 + oc[1] ** 2 + oc[2] ** 2 - .0225, D2 = b * b - cc;
    if (D2 > 0 && (t = -b - Math.sqrt(D2)) > 0) best = { t, mul: HEAD, head: true };
    if ((t = seg(o, d, q.x, y + 1.3 - c, q.z, .24, .21, .24)) !== null && (!best || t < best.t)) best = { t, mul: 1 };
    if ((t = seg(o, d, q.x, y + 1.0 - c * .8, q.z, .22, .14, .22)) !== null && (!best || t < best.t)) best = { t, mul: 1.25 };
    if ((t = seg(o, d, q.x, y + .43 - c * .15, q.z, .21, .43 - c * .15, .21)) !== null && (!best || t < best.t)) best = { t, mul: .75 };
    return best;
  }
  S.inaccuracy = p => {
    const w = arm(p); if (!w || w.melee) return 0; const sp = Math.hypot(p.vx, p.vz) / 6.985;
    return ((w.scope && !p.scope ? w.noscope : w.spread) + w.move * Math.max(0, sp - .12) + (p.ground ? 0 : 5)) * (p.crouch > .5 && p.ground ? .72 : 1) * (1 - (w.pellets ? .25 : .5) * p.ads) + Math.min(p.shots, 12) * (w.pellets ? 0 : .025);
  };
  // une balle qui passe à moins de 2 m compte comme un tir reçu, même ratée
  function frolés(p, o, ends) {
    for (const q of enemies(p)) { const y = q.y + 1; for (const e of ends) { const dx = e.x - o[0], dy = e.y - o[1], dz = e.z - o[2], t = clamp(((q.x - o[0]) * dx + (y - o[1]) * dy + (q.z - o[2]) * dz) / (dx * dx + dy * dy + dz * dz || 1), 0, 1); if (Math.hypot(o[0] + dx * t - q.x, o[1] + dy * t - y, o[2] + dz * t - q.z) < 2) { q.combat = S.time; break; } } }
  }
  function fire(p, alt) {
    const w = arm(p), k = p.cur, inv = p.inv[k]; reveal(p);
    if (w.melee) {
      p.next = S.time + (alt ? 1.1 : w.rate); p.combat = S.time; emit('swing', { p, alt }); const o = [p.x, eye(p), p.z], d = dir(p.yaw, p.pitch);
      for (const q of enemies(p)) { const g = seenBy(p, q), h = hitBody(o, d, g) || hitBody(o, dir(p.yaw + .15, p.pitch), g) || hitBody(o, dir(p.yaw - .15, p.pitch), g); if (h && h.t < 1.75) { const back = Math.cos(wrap(p.yaw - q.yaw)) > .5; { const cl = p.pw?.claw || 1, got = hurt(q, (alt ? (back ? 200 : 65) : (back ? 90 : 40)) * cl, p, k, false); if (got) heal(p, got * 1.5); } if (!client) emit('hit', { p, q, kind: 'body', x: o[0] + d[0] * h.t, y: o[1] + d[1] * h.t, z: o[2] + d[2] * h.t }); return; } }
      const m = M.ray(...o, ...d, 1.7); if (m) emit('hit', { p, kind: 'wall', ...m }); return;
    }
    if (!inv) return;
    if (inv.clip <= 0) { if (!p.held) emit('empty', { p }); p.next = S.time + .25; startReload(p); return; }
    inv.clip--; p.next = S.time + w.rate; p.reloading = 0; p.spotted = S.time + 1.2;
    const inac = S.inaccuracy(p) * D, o = [p.x, eye(p), p.z], ends = [];
    for (let i = 0; i < (w.pellets || 1); i++) {
      const a = R() * 6.283, r = inac * Math.sqrt(R()) * (w.pellets ? 1 : .5 + R() * .5), d = dir(p.yaw + p.punchY + Math.cos(a) * r, p.pitch + p.punchP + Math.sin(a) * r);
      const wall = M.ray(...o, ...d, 150); let best = null, who = null;
      for (const q of enemies(p)) { const h = hitBody(o, d, seenBy(p, q)); if (h && h.t < (wall ? wall.t : 150) && (!best || h.t < best.t)) { best = h; who = q; } }
      const t = best ? best.t : wall ? wall.t : 80, e = { x: o[0] + d[0] * t, y: o[1] + d[1] * t, z: o[2] + d[2] * t }; ends.push(e);
      if (who) { if (!client) emit('hit', { p, q: who, kind: 'body', head: best.head, ...e }); strike(who, w.dmg * best.mul * Math.pow(w.range, t / 12.7), p, k, !!best.head, w.pellets ? .3 : 1); }
      else if (wall) emit('hit', { p, kind: 'wall', nx: wall.nx, ny: wall.ny, nz: wall.nz, mat: wall.box.kind, ...e });
    }
    emit('shot', { p, k, ends }); noise(p, 45); p.combat = S.time; if (!client) frolés(p, o, ends);
    // recul : d'abord vers le haut, puis de gauche à droite, toujours pareil pour une arme donnée
    p.shots = Math.min(p.shots + 1, 40); const f = p.human ? S.recoil : 1, n = p.shots, up = f * w.kick * (n < 9 ? 1 : .35) * (p.crouch > .5 ? .8 : 1) * (1 - .25 * p.ads) * D, cap = w.max * D * Math.max(f, .01);
    p.punchP = Math.min(cap, p.punchP + up); p.punchY += f * w.sway * D * (n < 4 ? (R() - .5) * .8 : Math.sin(n * .42 + w.price) * 1.1 + (R() - .5) * .5); p.punchY = clamp(p.punchY, -cap * .6, cap * .6);
  }
  const dir = (y, p) => { const c = Math.cos(p); return [-Math.sin(y) * c, Math.sin(p), -Math.cos(y) * c]; };
  S.dir = dir;
  function startReload(p) { const w = arm(p), i = p.inv[p.cur]; if (!w?.clip || !i || p.reloading || i.clip >= w.clip || i.res <= 0) return; p.reloading = S.time + w.reload; p.scope = 0; emit('reload', { p, t: w.reload }); }
  function throwNade(p, soft) {
    const k = p.cur; p.cook = 0; reveal(p); p.combat = S.time; p.nade[k]--; if (client) { emit('throw', { p, k }); p.cur = ''; select(p, best(p)); return; } const d = dir(p.yaw, p.pitch + (soft ? .05 : .16)), v = soft ? 9.2 : 21.5;
    S.nades.push({ id: ++uid, k, by: p, x: p.x + d[0] * .4, y: eye(p) - .05, z: p.z + d[2] * .4, vx: d[0] * v + p.vx * .8, vy: d[1] * v + Math.max(0, p.vy) * .5, vz: d[2] * v + p.vz * .8, t: S.time + (k === 'smoke' ? 1.9 : 1.6), n: 0 });
    emit('throw', { p, k }); p.cur = ''; select(p, best(p));
  }
  function noise(p, rad) { for (const q of enemies(p)) if (q.ai && !q.ai.target && Math.hypot(q.x - p.x, q.z - p.z) < rad * (.4 + R() * .6) && (rad < 20 || M.clear(q.x, eye(q), q.z, p.x, p.y + 1.5, p.z))) { q.ai.look = { y: p.y, x: p.x + (R() - .5) * 5, z: p.z + (R() - .5) * 5, t: S.time + 1.4 }; } }

  /* ---------- un pas de jeu pour un joueur ---------- */
  function glide(p, c, dt) {      // déplacement seul : identique sur le serveur et chez le joueur
    const w = arm(p), frozen = S.phase === 'freeze', busy = p.act && p.act.lock;
    // accroupi
    const want = c.crouch ? 1 : 0; if (want > p.crouch || (want < p.crouch && !M.blocked(p.x, p.y, p.z, 1.8))) p.crouch = clamp(p.crouch + Math.sign(want - p.crouch) * dt * 7, 0, 1); p.h = 1.8 - .5 * p.crouch;
    // déplacement façon Source : friction au sol, accélération, contrôle en l'air
    let max = 6.985 * (w?.speed ?? .96) * (p.scope ? .6 : 1 - .32 * p.ads) * (p.slow ? .72 : 1); if (p.crouch > .5 && p.ground) max *= .36; else if (c.walk) max *= .52; if (p.pw) { if (p.cur === 'couteau' && p.pw.run) max *= p.pw.run; if (p.rooted > S.time) { max = 0; p.vx = p.vz = 0; } } if (frozen || busy) max = 0;
    const sy = Math.sin(p.yaw), cy = Math.cos(p.yaw); let ix = -sy * c.f + cy * c.s, iz = -cy * c.f - sy * c.s; const il = Math.hypot(ix, iz); if (il > 0) { ix /= il; iz /= il; }
    if (p.ground) {
      if (c.jump && !frozen && !busy && !(p.rooted > S.time)) { p.vy = 7.35; p.ground = false; emit('jump', { p }); }
      else { const v = Math.hypot(p.vx, p.vz); if (v > 0) { const k = Math.max(0, v - Math.max(v, 2) * 5.4 * dt) / v; p.vx *= k; p.vz *= k; } }
    }
    if (il > 0) { const cur = p.vx * ix + p.vz * iz, lim = p.ground ? max : Math.min(max, .8), add = lim - cur; if (add > 0) { const a = Math.min(add, (p.ground ? 7.5 : 12) * max * dt); p.vx += ix * a; p.vz += iz * a; } }
    if (!p.ground) p.vy -= GRAV * dt; else p.vy = Math.min(p.vy, 0);
    const air = !p.ground; if (p.ground) p.vy = -.5; p.land = 0; M.moveBody(p, dt);
    if (air && p.ground) { const v = -(p.land || 0); emit('land', { p, v }); if (v > 14.5) hurt(p, (v - 14.5) * 9, null, 'chute'); }
    // bruits de pas
    const v = Math.hypot(p.vx, p.vz); if (p.ground && v > 3.96) { p.stepDist += v * dt; if (p.stepDist > 2.35) { p.stepDist = 0; emit('step', { p, wet: p.y < -.2 }); noise(p, 13); } }
  }
  function step(p, dt) {
    const c = p.cmd; p.px = p.x; p.py = p.y; p.pz = p.z; p.pcrouch = p.crouch;
    p.flash = Math.max(0, p.flash - dt); p.slow = Math.max(0, p.slow - dt);
    if (c.sel) { select(p, c.sel); c.sel = null; } if (c.drop) { c.drop = false; if (!client) S.drop(p); } if (p.pw && !client) { raceStep(p); if (!p.alive) return; }
    const w = arm(p), frozen = S.phase === 'freeze', busy = p.act && p.act.lock;
    // visée : clic droit maintenu
    const aim = w?.ads && c.alt && !p.reloading && !busy && S.time >= p.next - .12 - (w.rate || 0) ? 1 : 0; p.ads = clamp(p.ads + Math.sign(aim - p.ads) * dt * 6.5, 0, 1); if (!w?.ads) p.ads = 0;
    glide(p, c, dt);
    // recul qui retombe
    const rec = S.time - p.next > .02 ? 12 : 3.4, k = Math.exp(-rec * dt); p.punchP *= k; p.punchY *= k; if (S.time > p.next + .22) p.shots = Math.max(0, p.shots - dt * 28);
    // lunette : un seul grossissement, tant que la visée est maintenue
    if (w?.scope) { const z = c.alt && !p.reloading && !busy ? 1 : 0; if (z !== p.scope) { p.scope = z; emit('scope', { p }); } }
    if (p.reloading && S.time >= p.reloading) { const i = p.inv[p.cur], n = Math.min(w.clip - i.clip, i.res); i.clip += n; i.res -= n; p.reloading = 0; p.shots = 0; }
    if (frozen) { p.held = c.fire; p.cook = 0; use(p, dt, false); return; }
    // grenade : la touche enfoncée la garde en main, la relâcher la lance
    if (!isNade(p.cur) || busy) p.cook = 0; else if (c.fire && !p.held) p.cook = 1; else if (c.alt && !p.altHeld && !p.cook) p.cook = 2;
    if (c.reload && !isNade(p.cur) && p.cur !== 'bombe') startReload(p);
    if (S.time >= p.next && !busy) {
      if (isNade(p.cur)) { if (p.cook && !c.fire && !c.alt) throwNade(p, p.cook === 2); }
      else if (p.cur !== 'bombe') {
        if (c.fire && (w.auto || !p.held || w.melee) && !p.reloading) fire(p, false);
        else if (c.fire && p.reloading && w.pellets && p.inv[p.cur].clip > 0) p.reloading = 0;
        else if (c.alt && !p.altHeld && w.melee) fire(p, true);
      }
    }
    p.held = c.fire; p.altHeld = c.alt; use(p, dt, c.use || (p.cur === 'bombe' && c.fire));
    if (client) { c.pick = false; return; }
    // ramasser
    const b = S.bomb; if (b?.state === 'ground' && p.team === 'contre' && S.time > b.free && Math.hypot(b.x - p.x, b.z - p.z) < 1.1 && Math.abs(b.y - p.y) < 1) { S.bomb = { ...b, state: 'carried', carrier: p }; emit('bombtake', { p }); }
    if (c.pick) { c.pick = false; let bd = 1.8, bi = -1; S.drops.forEach((d, i) => { const q = Math.hypot(d.x - p.x, d.z - p.z); if (q < bd) { bd = q; bi = i; } }); if (bi >= 0) { const d = S.drops.splice(bi, 1)[0], o = slotOf(p, 1); if (o) drop(p, o); p.inv[d.k] = { clip: d.clip, res: d.res }; p.cur = ''; select(p, d.k); } }
    else if (p.ai && !slotOf(p, 1)) { const i = S.drops.findIndex(d => Math.hypot(d.x - p.x, d.z - p.z) < 1.3); if (i >= 0) { const d = S.drops.splice(i, 1)[0]; p.inv[d.k] = { clip: d.clip, res: d.res }; select(p, d.k); } }
  }
  function use(p, dt, on) {
    if (client) return;
    const b = S.bomb; if (!b || S.phase !== 'live') { p.act = null; return; }
    const still = p.ground && Math.hypot(p.vx, p.vz) < 2.5;
    const plant = on && b.carrier === p && M.inSite(p) && still, def = on && b.state === 'planted' && p.team === 'garde' && Math.hypot(b.x - p.x, b.z - p.z) < 1.5 && Math.abs(b.y - p.y) < 1.2 && still && (!b.by || b.by === p || !b.by.alive || b.by.act?.type !== 'defuse');
    if (!plant && !def) { p.act = null; return; }
    if (!p.act) { p.act = { type: plant ? 'plant' : 'defuse', t0: S.time, dur: plant ? RULES.plant : p.kit ? RULES.kit : RULES.defuse, lock: true }; if (def) b.by = p; emit(plant ? 'planting' : 'defusing', { p }); }
    if (S.time - p.act.t0 >= p.act.dur) {
      if (plant) { const site = M.inSite(p); S.bomb = { state: 'planted', carrier: null, site, x: p.x - Math.sin(p.yaw) * .4, y: p.y, z: p.z - Math.cos(p.yaw) * .4, t: S.time + RULES.fuse, beep: 0 }; if (p.cur === 'bombe') p.cur = best(p); pay(p, 300); gain(p, GAIN.plant); emit('planted', { p, site }); alive('garde').forEach(q => q.ai && retake(q)); alive('contre').forEach(q => q.ai && guard(q)); }
      else { b.state = 'defused'; pay(p, 300); gain(p, GAIN.defuse); emit('defused', { p }); endRound('garde', 'defuse'); }
      p.act = null;
    }
  }
  const retake = q => { q.ai.role = 'bomb'; const s = siteSpot(S.bomb.site, 14); go(q, s, 3); q.ai.hold = null; };
  const guard = q => { q.ai.role = 'guard'; q.ai.use = false; const s = siteSpot(S.bomb.site, 11, (x, y, z) => M.clear(x, y + 1.5, z, S.bomb.x, S.bomb.y + .4, S.bomb.z)); go(q, s, 1); const l = M.chokes[S.bomb.site]; q.ai.hold = l[(R() * l.length) | 0]; };

  /* ---------- bots ---------- */
  const smoked = (ax, ay, az, bx, by, bz) => { for (const s of S.smokes) { const dx = bx - ax, dy = by - ay, dz = bz - az, l = dx * dx + dy * dy + dz * dz, t = clamp(((s.x - ax) * dx + (s.y + 1.2 - ay) * dy + (s.z - az) * dz) / l, 0, 1); if (Math.hypot(ax + dx * t - s.x, ay + dy * t - s.y - 1.2, az + dz * t - s.z) < 2.7 * Math.min(1, (S.time - s.t0) * 1.6)) return true; } return false; };
  S.sees = (p, q) => !(q.cloak && q.team !== p.team) && voit(p, q);      // un Humain camouflé n'est vu d'aucun ennemi
  const voit = (p, q) => { const e = eye(p); for (const y of [eye(q), q.y + 1.0 - q.crouch * .3]) if (M.clear(p.x, e, p.z, q.x, y, q.z) && !smoked(p.x, e, p.z, q.x, y, q.z)) return true; return false; };
  function think(p) {
    const skill = skillOf(p), a = p.ai, now = S.time; a.think = now + .09 + R() * .04;
    let best = null, bd = 1e9;
    if (p.flash < .5) for (const q of enemies(p)) {
      const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz), ang = Math.abs(wrap(Math.atan2(-dx, -dz) - p.yaw)); if (ang > (q === a.target ? 1.6 : 1) && d > 2.5) continue; if (q.pw?.inv && d > 40 * (1 - q.pw.inv * .8) && q !== a.target) continue; if (!S.sees(p, q)) continue;
      const s = d + (q === a.target ? -8 : 0) + ang * 6; if (s < bd) { bd = s; best = q; }
    }
    if (best) {
      if (best !== a.target) { const d = Math.hypot(best.x - p.x, best.z - p.z); a.react = now + skill.react * (.75 + R() * .6) * (a.look && a.look.t > now ? .75 : 1) * (Math.hypot(p.vx, p.vz) > 2 ? 1.4 : a.hold ? .32 : .9) + (d > 25 ? .08 : 0) + (best.pw?.inv || 0) * .28; const e = skill.err * D * (1 + R()) * (Math.hypot(p.vx, p.vz) > 2 ? 1.45 : a.hold ? .38 : 1); a.errY = (R() < .5 ? -1 : 1) * e; a.errP = (R() - .35) * e; a.aimHead = R() < skill.head; a.burst = 0; }
      a.target = best; a.seen = { x: best.x, y: best.y, z: best.z, t: now }; best.spotted = now + 2;
      if (S.mode === 'charge' && p.team === 'garde' && S.bomb?.state !== 'planted') {   // prévenir les autres
        const near = M.inSite(best) || (best.x > M.cotes[1] ? 'A' : best.x < M.cotes[0] ? 'B' : null); if (near && enemies(p).filter(q => q.spotted > now && Math.abs(q.x - best.x) < 20).length >= (S.time - S.live0 > 25 ? 1 : 2)) for (const q of alive('garde')) if (q.ai && !q.ai.target && q.ai.role !== near && R() < .4) { q.ai.role = near; post(q, near); }
      }
    } else if (a.target) { if (!a.target.alive) a.target = null; else if (now - a.seen.t > .35) { a.look = { y: a.seen.y, x: a.seen.x, z: a.seen.z, t: now + 2.2 }; a.lost = { ...a.seen }; a.target = null; if (R() < .6) a.nade = now + .2; } }
    if (p.pw && now >= p.ultAt && now > a.react && R() < .22) { const q = a.target, d = q ? Math.hypot(q.x - p.x, q.z - p.z) : 99, w = p.pw; if ((w.chain && d < 18) || (w.leap && d > 2.5 && d < 9.5) || (w.ring && d < w.ring * .85) || (w.blink && ((q && p.hp < 45) || (!q && a.path && a.path.length > 25 && R() < .1)))) p.cmd.ult = true; }
    // grenades
    if (a.nade && now > a.nade && a.lost && !a.target) {
      a.nade = 0; const d = Math.hypot(a.lost.x - p.x, a.lost.z - p.z), k = ['he', 'flash', 'smoke'].find(k => p.nade[k] && (k !== 'smoke' || d > 10)); const f = [(a.lost.x - p.x) / d, .12, (a.lost.z - p.z) / d], w = d > 7 && M.ray(p.x, eye(p), p.z, ...f, 12); if (k && d > 7 && d < 34 && (!w || w.t > 9)) a.throwing = { k, x: a.lost.x, z: a.lost.z, d, t: now + .75 };
    }
    // un Humain se téléporte sur un perchoir ou à l'étage, y reste un moment, puis redescend
    if (p.pw?.blink && M.etage && !a.target && !a.hop && now >= p.ultAt && now > (a.perch || 0) && now > S.live0 + 6 && S.bomb?.state !== 'planted' && S.bomb?.carrier !== p && !p.act && R() < .12) {
      const w = p.pw.blink, e = eye(p), ok = h => { const d = Math.hypot(h.x - p.x, h.z - p.z); return h.y > p.y + 2 && d > 3 && d < w - .4 && M.clear(p.x, e, p.z, h.x, h.y + 1.5, h.z); };
      const l = M.perches.filter(ok); if (l.length) { const h = l[(R() * l.length) | 0]; if (!S.players.some(q => q !== p && q.alive && Math.hypot(q.x - h.x, q.y - h.y, q.z - h.z) < 2)) a.hop = { ...h, t: now + 1.6 }; }
    }
    if (a.perch > now) { if (S.bomb?.state === 'planted' || S.bomb?.carrier === p) a.perch = 0; else return; }
    // objectifs
    const b = S.bomb, arrived = !a.path;
    if (S.mode === 'melee') { const c = p.pw?.eat && p.hp < 80 && !a.target && reste(p).find(c => c !== a.repas && Math.hypot(c.x - p.x, c.z - p.z) < 14); if (c) { a.repas = c; go(p, c, 0); a.repost = now + 5; } else if (arrived || now > (a.repost || 0)) { const e = enemies(p), q = e[(R() * e.length) | 0], s = q && R() < .6 ? q : M.randomSpot(R, (x, z, y) => y > -.1); go(p, s, 3); a.repost = now + 12; } }
    else if (p.team === 'contre') {
      if (b.state === 'ground') { const l = alive('contre').filter(q => q.ai).sort((m, n) => Math.hypot(m.x - b.x, m.z - b.z) - Math.hypot(n.x - b.x, n.z - b.z)); if (l[0] === p && a.role !== 'fetch') { a.role = 'fetch'; go(p, b, 0); } }
      else if (a.role === 'fetch') { a.role = S.plan.site; a.way = null; const s = siteSpot(a.role, 5); go(p, s); }
      if (b.state === 'planted') { if (a.role !== 'guard') guard(p); }
      else if (b.carrier === p) { const s = M.sites[a.site ||= S.plan.site]; if (M.inSite(p) && !a.target && arrived) a.use = true; else { a.use = false; if (!a.way?.length && (arrived || !a.toSite)) { const t = siteSpot(a.site, 3.2, (x, y, z) => M.inSite({ x, y, z })); go(p, t, 1); a.toSite = true; } } }
      if (a.way && !a.target) { if (!a.way.length) { a.way = null; } else if (arrived) { const n = a.way.shift(); if (!a.way.length && now < S.live0 + a.wait) { a.way.unshift(n); a.idle = now; } else { go(p, n); if (!a.way.length) a.way = null; } } }
      else if (arrived && b.carrier !== p && a.role !== 'guard' && !a.target && now > (a.repost || 0)) { const s = siteSpot(b.state === 'carried' && b.carrier?.human ? a.role : S.plan.site, 9); go(p, s); a.repost = now + 6 + R() * 8; }
    } else {
      if (b.state === 'planted') {
        if (a.role !== 'bomb') retake(p); const d = Math.hypot(b.x - p.x, b.z - p.z, (b.y - p.y) * 2), left = b.t - now, need = p.kit ? 5 : 10, helper = b.by && b.by !== p && b.by.alive && b.by.act?.type === 'defuse';
        const first = alive('garde').filter(q => q.ai).sort((m, n) => Math.hypot(m.x - b.x, m.z - b.z) - Math.hypot(n.x - b.x, n.z - b.z))[0] === p;
        if (!helper && first && (arrived || d < 16 || left < 18) && !a.target) { if (d > 1.1) { if (!a.toBomb || arrived) { go(p, b, 0); a.toBomb = true; } } else if (left > need * .5) a.use = true; } if (a.target || helper || d > 1.4) a.use = false;
      } else if (now > (a.repost || 0) && arrived && !a.target) post(p, a.role === 'bomb' ? 'M' : a.role);
    }
  }
  const lift = (p, q) => clamp(Math.atan2((q.y ?? p.y) + 1.4 - eye(p), Math.max(3, Math.hypot(q.x - p.x, q.z - p.z))), -.6, .6);
  function drive(p, dt) {
    const skill = skillOf(p), a = p.ai, c = p.cmd, now = S.time; c.f = c.s = 0; c.fire = c.alt = c.jump = c.crouch = c.walk = c.use = c.reload = false;
    if (now >= a.think) think(p);
    if (S.phase === 'freeze') return;
    const inv = p.inv[p.cur], w = arm(p); let tyaw = p.yaw, tp = 0, mx = 0, mz = 0, rate = skill.turn * D, k = skill.track;
    if (a.throwing && !a.target) {
      const t = a.throwing; if (now <= t.t && p.cur !== t.k) c.sel = t.k; tyaw = Math.atan2(-(t.x - p.x), -(t.z - p.z)); const soft = t.d < 14; tp = soft ? clamp((t.d - 8) * .1, -.2, .5) : clamp((t.d - 22) * .03 - .04, -.28, .3); turn(p, tyaw, tp, rate, 9, dt); if (now > t.t) { const on = p.cur === t.k && now < t.t + .15; c.fire = on && !soft; c.alt = on && soft; if (now > t.t + .3) a.throwing = null; } return;
    }
    if (a.hop) {
      const h = a.hop; if (a.target || now > h.t || p.act) a.hop = null; else {
        tyaw = Math.atan2(-(h.x - p.x), -(h.z - p.z)); tp = Math.atan2(h.y + .7 - eye(p), Math.hypot(h.x - p.x, h.z - p.z)); turn(p, tyaw, tp, rate, 14, dt);
        if (Math.abs(wrap(tyaw - p.yaw)) < .05 && Math.abs(tp - p.pitch) < .04) { a.hop = null; if (ult(p) && p.y > h.y - .5) { a.perch = now + 7 + R() * 7; a.repost = a.perch; const l = Object.values(M.chokes).flat().filter(c => M.clear(p.x, eye(p), p.z, c.x, c.y + 1.4, c.z)); a.hold = l[(R() * l.length) | 0] || M.milieu; } }
        return;
      }
    }
    a.throwing = null; if (isNade(p.cur) || p.cur === 'bombe' || p.cur === '') c.sel = best(p);
    const q = a.target;
    if (q && q.alive) {
      const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz); const ty = a.aimHead ? q.y + 1.66 - q.crouch * .52 : q.y + 1.25 - q.crouch * .42;
      const dec = Math.exp(-k * .42 * dt); a.errY *= dec; a.errP *= dec; const mv = Math.hypot(q.vx, q.vz) * skill.err * .0022; a.errY += (R() - .5) * mv; a.errP += (R() - .5) * mv * .5;
      tyaw = Math.atan2(-dx, -dz) + a.errY - p.punchY * .75; tp = Math.atan2(ty - eye(p), d) + a.errP - p.punchP * .75;
      turn(p, tyaw, tp, rate, 16, dt); const off = Math.hypot(wrap(Math.atan2(-dx, -dz) - p.yaw - p.punchY), Math.atan2(ty - eye(p), d) - p.pitch - p.punchP);
      const far = d > 14, sees = a.seen.t > now - .25;
      if (w?.scope && d > 7) c.alt = true;
      if (w?.ads && d > 15 && !p.reloading) c.alt = true;
      if (now > a.react && now > a.rest && sees && off < Math.max(.022, .34 / d) * (w?.pellets ? 2.4 : 1.5)) {
        if (!w.scope || p.scope || d < 7) { c.fire = w.auto ? true : !p.held; if (c.fire && now >= p.next) { a.burst++; const [m, n] = skill.burst, lim = far ? m + R() * (n - m) : 14; if (a.burst > lim && w.auto) { a.rest = now + .18 + R() * .25; a.burst = 0; } } }
      }
      if (inv && inv.clip === 0) { const s = slotOf(p, 2); if (w.slot === 1 && d < 14 && s && p.inv[s].clip > 0) c.sel = s; else c.reload = true; }
      if (now > a.strafeT) { a.strafe = R() < .3 ? 0 : a.strafe > 0 ? -1 : 1; a.strafeT = now + .35 + R() * .55; }
      const shooting = c.fire || now < a.rest - .15, stop = far && shooting && w?.move > 2;
      if (!stop) { mx = Math.cos(p.yaw) * a.strafe; mz = -Math.sin(p.yaw) * a.strafe; if ((w?.pellets || w?.cat === 'mitraillette' || w?.melee) && d > 5) { mx += dx / d * 1.2; mz += dz / d * 1.2; } if (w?.scope) { mx *= .4; mz *= .4; } }
      else if (Math.hypot(p.vx, p.vz) > 1.2) { mx = -p.vx; mz = -p.vz; } else c.crouch = a.burst > 3 && level !== 'facile';
      if (mx || mz) { if (isNaN(M.floorAt(p.x + mx * .8, p.z + mz * .8, p.y))) { mx = mz = 0; a.strafe *= -1; } }
    } else {
      if (inv && w?.clip && inv.clip < w.clip * .45 && inv.res > 0 && !p.reloading) c.reload = true;
      if (!p.reloading && p.cur !== best(p) && !a.use) c.sel = best(p);
      if (a.path) {
        const P = a.path; let far = a.pi; for (let j = Math.min(P.length - 1, a.pi + 9); j > a.pi; j--) if (M.walkLine(p.x, p.z, P[j].x, P[j].z, p.y, P[j].y)) { far = j; break; } a.pi = far; const n = P[a.pi]; let dx = n.x - p.x, dz = n.z - p.z, d = Math.hypot(dx, dz);
        if (d < .45) { if (a.pi >= P.length - 1) a.path = null; else a.pi++; }
        mx = dx / (d || 1); mz = dz / (d || 1); const l = P[Math.min(P.length - 1, a.pi + 4)], ld = Math.hypot(l.x - p.x, l.z - p.z); if (ld > .8) tyaw = Math.atan2(-(l.x - p.x), -(l.z - p.z)) + Math.sin(now * 1.3 + p.id) * .22;
        if (p.ground && n.y > p.y + 1.6 && a.goal && now > (a.re || 0) && !M.walkLine(p.x, p.z, n.x, n.z, p.y, n.y)) { a.re = now + 1; go(p, a.goal, 1); return; }      // tombé de l'étage : autre chemin
        // coincé ?
        if (now > a.st) { if (Math.hypot(p.x - a.sx, p.z - a.sz) < .35) { a.stuck++; if (a.stuck === 1) c.jump = true; else if (a.goal) { a.seed += 99; go(p, a.goal, 4); if (a.stuck > 4) { a.path = null; a.stuck = 0; } } } else a.stuck = 0; a.sx = p.x; a.sz = p.z; a.st = now + .6; }
        
      } else if (a.hold) { tp = lift(p, a.hold); tyaw = Math.atan2(-(a.hold.x - p.x), -(a.hold.z - p.z)) + Math.sin(now * .7 + p.id * 2) * .28; if (w?.scope) c.alt = true; }
      else tyaw = p.yaw + Math.sin(now * .8 + p.id) * .02;
      if (a.look && a.look.t > now) { tyaw = Math.atan2(-(a.look.x - p.x), -(a.look.z - p.z)); tp = lift(p, a.look); }
      if (a.use) { c.use = true; mx = mz = 0; }
      turn(p, tyaw, tp, rate * .75, a.look && a.look.t > now ? 9 : 5, dt);
    }
    // écarter les coéquipiers
    for (const o of S.players) if (o !== p && o.alive && o.team === p.team) { const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz); if (d < .85 && d > .01 && (mx || mz)) { mx += dx / d * .7 + dz / d * .3; mz += dz / d * .7 - dx / d * .3; } }
    if (mx || mz) { const sy = Math.sin(p.yaw), cy = Math.cos(p.yaw); c.f = -sy * mx - cy * mz; c.s = cy * mx - sy * mz; }
  }
  function turn(p, y, pi, rate, k, dt) { const gel = p.chill - S.time; if (gel > GEL.lent) return; if (gel > 0) rate *= .25; const dy = wrap(y - p.yaw), dp = pi - p.pitch, m = rate * dt; p.yaw = wrap(p.yaw + clamp(dy * Math.min(1, k * dt), -m, m)); p.pitch = clamp(p.pitch + clamp(dp * Math.min(1, k * dt), -m, m), -1.5, 1.5); }

  /* ---------- grenades et charge ---------- */
  function stepNades(dt) {
    for (let i = S.nades.length - 1; i >= 0; i--) {
      const n = S.nades[i]; n.vy -= GRAV * .75 * dt; let left = dt;
      for (let k = 0; k < 3 && left > 1e-5; k++) { const v = Math.hypot(n.vx, n.vy, n.vz); if (v < .05) break; const h = M.ray(n.x, n.y, n.z, n.vx / v, n.vy / v, n.vz / v, v * left + .06); if (!h) { n.x += n.vx * left; n.y += n.vy * left; n.z += n.vz * left; break; } const t = Math.max(0, h.t - .06); n.x += n.vx / v * t; n.y += n.vy / v * t; n.z += n.vz / v * t; left -= t / v; const dn = n.vx * h.nx + n.vy * h.ny + n.vz * h.nz; n.vx = (n.vx - 2 * dn * h.nx) * (h.nx ? .45 : .72); n.vy = (n.vy - 2 * dn * h.ny) * (h.ny ? .4 : .8); n.vz = (n.vz - 2 * dn * h.nz) * (h.nz ? .45 : .72); if (v > 1.5) emit('bounce', { x: n.x, y: n.y, z: n.z }); }
      if (S.time < n.t) continue; S.nades.splice(i, 1);
      if (n.k === 'smoke') { S.smokes.push({ id: ++uid, x: n.x, y: n.y, z: n.z, t0: S.time, t: S.time + 15 }); emit('smoke', { x: n.x, y: n.y, z: n.z }); }
      else if (n.k === 'he') blast(n.x, n.y + .1, n.z, 98, 8.5, n.by, 'he');
      else {
        emit('flash', { x: n.x, y: n.y, z: n.z });
        for (const q of S.players) { if (!q.alive) continue; const e = eye(q), dx = n.x - q.x, dy = n.y - e, dz = n.z - q.z, d = Math.hypot(dx, dy, dz); if (d > 28 || !M.clear(q.x, e, q.z, n.x, n.y + .1, n.z)) continue; const f = S.dir(q.yaw, q.pitch), dot = (f[0] * dx + f[1] * dy + f[2] * dz) / d, t = (dot > .5 ? 4 : dot > 0 ? 2.2 : .7) * (1 - d / 40); if (t > q.flash) { q.flash = q.flashMax = t; if (q.ai && t > 1) q.ai.target = null; } }
      }
    }
    for (let i = S.smokes.length - 1; i >= 0; i--) if (S.time > S.smokes[i].t) S.smokes.splice(i, 1);
  }
  function blast(x, y, z, dmg, rad, by, k) { emit('boom', { x, y, z, big: k === 'charge' }); for (const q of S.players) { if (!q.alive) continue; const d = Math.hypot(q.x - x, q.y + 1 - y, q.z - z); if (d < rad && (k === 'charge' || M.clear(x, y + .2, z, q.x, q.y + 1.1, q.z) || M.clear(x, y + .2, z, q.x, eye(q), q.z))) { const f = 1 - d / rad; q.vx += (q.x - x) / d * f * 5; q.vz += (q.z - z) / d * f * 5; { const m = k === 'he' && by?.pw?.nade || 1, got = hurt(q, dmg * f * m * (k === 'charge' ? 1.6 : 1.15), by, k, false); if (m > 1 && got && by !== q) emit('proc', { p: q, by, kind: 'crit', n: got }); } } } }

  /* ---------- horloge ---------- */
  /* ---------- en ligne ---------- */
  // côté serveur : les commandes arrivent numérotées, une par pas de jeu ; on rattrape doucement un paquet en retard
  function obey(p, dt) {
    const Q = p.queue; p.credit = Math.min(24, (p.credit ?? 24) + 1.02); let n = Math.min(p.credit | 0, Q.length > 12 ? 3 : Q.length > 5 ? 2 : 1); p.credit -= Math.min(n, Q.length); p.px = p.x;      // une commande par pas de jeu, plus un petit rattrapage après une coupure : impossible d'aller plus vite que les autres
    p.py = p.y; p.pz = p.z;
    if (!Q.length) { p.starve = (p.starve || 0) + 1; if (p.starve > 20 && p.alive) { Object.assign(p.cmd, { f: 0, s: 0, fire: false, alt: false, jump: false, use: false }); step(p, dt); } return; }
    p.starve = 0;
    while (n-- && Q.length) { const c = Q.shift(); p.ack = c.n; p.seen = c.seen; if (!p.alive) continue; p.yaw = c.yaw; p.pitch = c.pitch; Object.assign(p.cmd, c.cmd); step(p, dt); }
  }
  S.join = ({ name, team, race, xp, store, libre }) => {        // un vrai joueur prend la place d'un bot
    const n = t => S.players.filter(p => p.human && p.team === t).length; let t = team === 'garde' || team === 'contre' ? team : R() < .5 ? 'garde' : 'contre'; if ((!libre && n(t) > n(other(t))) || n(t) >= 5) t = other(t);
    const l = S.players.filter(p => !p.human && p.team === t), p = l.find(p => p.alive && S.bomb?.carrier !== p) || l[0]; if (!p) return null;
    Object.assign(p, { human: true, name, ai: null, kills: 0, deaths: 0, queue: [], ack: 0, seen: 0, starve: 0, act: null, cmd: { f: 0, s: 0 }, loadout: 'fregate', prog: races ? newProg({ race, xp, store }) : null });
    if (races) { if (p.alive) dress(p); } if (S.mode === 'melee' && p.alive) { give(p, 'fregate'); p.armor = 100; p.cur = 'fregate'; } return p;
  };
  S.leave = p => { p.human = false; p.prog = null; p.queue = null; p.name = ''; label(); p.cmd = { f: 0, s: 0 }; p.act = null; p.ai = newAi(p); if (p.alive && S.phase !== 'over') role(p, 0); };
  // côté joueur : repartir de la position confirmée par le serveur et rejouer ce qu'il n'a pas encore reçu
  S.reconcile = (st, cmds) => {
    const p = S.you, o = { x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch, stepUp: p.stepUp, stepDist: p.stepDist, land: p.land }; Object.assign(p, st); p.h = 1.8 - .5 * p.crouch; mute = true;
    for (const c of cmds) { p.yaw = c.yaw; p.pitch = c.pitch; glide(p, c.cmd, TICK); } mute = false; p.yaw = o.yaw; p.pitch = o.pitch; p.stepUp = o.stepUp; p.stepDist = o.stepDist;
    const e = { x: o.x - p.x, y: o.y - p.y, z: o.z - p.z }; p.px -= e.x; p.py -= e.y; p.pz -= e.z; return e;
  };
  S.tick = () => {
    const dt = TICK; S.time += dt;
    if (client) { const p = S.you; if (p?.alive) step(p, dt); else if (p) { p.px = p.x; p.py = p.y; p.pz = p.z; } return; }
    if (online) { hist.push({ t: S.time - dt, P: S.players.map(p => [p.x, p.y, p.z, p.crouch, p.yaw]) }); if (hist.length > 30) hist.shift(); }
    if (S.phase === 'freeze' && S.time >= S.until) { S.phase = 'live'; S.live0 = S.time; S.until = S.time + (S.mode === 'melee' ? (target > 60 ? 900 : 600) : RULES.live); emit('live'); }
    if (S.phase === 'over' && S.time >= S.until) { if (S.over) { if (!S.done) { S.done = true; emit('match', { win: S.over }); } return; } startRound(); }
    for (const p of S.players) { if (!p.alive) { p.px = p.x; p.py = p.y; p.pz = p.z; if (p.revive && S.time >= p.revive && S.phase === 'live') revive(p); if (p.queue) obey(p, dt); continue; } if (p.queue) { obey(p, dt); continue; } if (p.ai) drive(p, dt); step(p, dt); }
    // hors combat : la vie remonte doucement
    if (S.phase === 'live') for (const p of S.players) if (p.alive && p.hp < p.hpMax && S.time - p.combat > REGEN.wait) p.hp = Math.min(p.hpMax, p.hp + REGEN.rate * dt);
    // filet de sécurité : quelqu'un hors de la carte revient à son départ
    for (const p of S.players) if (p.alive && !client && !(p.y > -3 && Math.abs(p.x) < M.W && Math.abs(p.z) < M.H)) { place(p, M.spawns[p.team][p.id % 5]); if (p.ai) p.ai.path = null; S.hors = (S.hors || 0) + 1; }
    for (let i = 0; i < S.players.length; i++) for (let j = i + 1; j < S.players.length; j++) { const a = S.players[i], b = S.players[j]; if (!a.alive || !b.alive || Math.abs(a.y - b.y) > 1.5) continue; const dx = a.x - b.x, dz = a.z - b.z, d = Math.hypot(dx, dz); if (d < .6 && d > .001 && S.phase !== 'freeze') { const f = (.6 - d) * 9 / d; a.vx += dx * f * dt * 8; a.vz += dz * f * dt * 8; b.vx -= dx * f * dt * 8; b.vz -= dz * f * dt * 8; } }
    stepNades(dt);
    const b = S.bomb; if (b?.state === 'carried') { b.x = b.carrier.x; b.y = b.carrier.y; b.z = b.carrier.z; }
    if (S.mode === 'melee') { for (const p of S.players) if (!p.alive && !p.revive && S.time > p.respawn && S.phase === 'live') { let best = null, bs = -1e9; for (let i = 0; i < 12; i++) { const s = M.randomSpot(R, (x, z, y) => y > -.1), e = enemies(p); if (!s) continue; const d = Math.min(40, ...e.map(q => Math.hypot(q.x - s.x, q.z - s.z))) - (e.some(q => S.sees(q, { ...s, crouch: 0, y: s.y })) ? 25 : 0); if (d > bs) { bs = d; best = s; } } const keep = p.human ? p.loadout : null; p.reined = false; fresh(p, false); place(p, best || M.spawns[p.team][0]); if (p.ai) botBuy(p); else { p.armor = 100; if (keep) give(p, keep); p.cur = best0(p); } emit('spawn', { p }); } if (S.phase === 'live' && S.time > S.until) { const w = S.score.garde >= S.score.contre ? 'garde' : 'contre'; S.phase = 'over'; S.until = S.time + 5; S.over = w; emit('end', { win: w, why: 'temps' }); } return; }
    if (b?.state === 'planted' && S.phase !== 'done') {
      const left = b.t - S.time; if (S.time > b.beep && left > 0) { b.beep = S.time + clamp(left / 34, .09, 1); emit('beep', { x: b.x, y: b.y, z: b.z, left }); }
      if (left <= 0) { b.state = 'exploded'; if (S.phase === 'live') endRound('contre', 'boom'); const ph = S.phase; blast(b.x, b.y + .3, b.z, 260, 19, null, 'charge'); S.phase = ph; }
    }
    if (S.phase !== 'live') return;
    const up2 = t => S.players.filter(p => p.team === t && (p.alive || p.revive)).length, g = up2('garde'), k = up2('contre');
    if (!g) endRound('contre', 'elim'); else if (!k && b.state !== 'planted') endRound('garde', 'elim'); else if (S.time > S.until && b.state !== 'planted') endRound('garde', 'temps');
  };
  const best0 = p => best(p);
  Object.assign(S, { buy, canBuy, select, best, slotOf, drop: p => { const k = slotOf(p, 1); if (p.cur === 'bombe') { dropBomb(p); return; } if (k && p.cur === k) { drop(p, k); p.cur = ''; select(p, best(p)); } }, enemies, alive, give, switchLast: p => select(p, p.inv[p.last] ? p.last : best(p)) });
  if (client) { S.phase = 'freeze'; S.round = 1; for (const p of S.players) fresh(p); return S; }
  startRound(); return S;
}
