// Affichage, commandes et interface. Les règles sont dans sim.js, la carte dans map.js.
import * as T from 'three';
import { getMap, mapFor, ETAGE } from './map.js';
import { createSim, ARMS, GEAR, TEAMS, TICK, GEL, wrap } from './sim.js';
import { buildWorld, canvasTex, SUN } from './world.js';
import { gun, arms, soldier, poseSoldier, veil, allege } from './models.js';
import { RACES, STATS, MODES, VIE, powers, level, xpFor, title, rang, nomPalier, brider, modeFor, suivant, bonus, places, choix, MAX } from './races.js';
import { createFx } from './fx.js';
import * as A from './sound.js';
import { connect } from './net.js';
import { isTouch, createTouch, landscape, leaveLandscape, orient } from './touch.js';

const $ = i => document.getElementById(i), clamp = (v, a, b) => v < a ? a : v > b ? b : v, esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const money = n => n.toLocaleString('fr-FR').replace(/\u202f|\u00a0/g, ' ') + ' $', stage = $('jeu'), vue = $('vue');
const opt = { sens: 2, fov: 90, vol: .7, qual: 'auto', recul: 1, visee: 'maintenir', tsens: 1, assiste: 'oui', auto: 'non', race: 'humains', dons: {}, essai: 'moi', nom: '', avec: 'ligne', ...(() => { try { return JSON.parse(localStorage.getItem('fdp') || '{}'); } catch { return {}; } })() };
const serveur = !!document.querySelector('meta[name=serveur]'); let net = null, copain = '';   // net : partie en ligne en cours
const save = () => { try { localStorage.setItem('fdp', JSON.stringify(opt)); } catch { /* stockage indisponible */ } };

/* ---------- ordinateur ou téléphone ? ---------- */
let touch = isTouch(); const lite = touch; allege.on = lite;   // lite : décor et ombres allégés, décidé une fois au chargement
function device(t) { touch = t; document.documentElement.classList.toggle('tel', t); stage.classList.toggle('tel', t); }
device(touch);

/* ---------- moteur d'image ---------- */
let R; try { R = new T.WebGLRenderer({ canvas: $('c'), antialias: true, powerPreference: 'high-performance' }); } catch { $('golab').textContent = 'WebGL indisponible'; $('note').textContent = 'Ce navigateur ne peut pas afficher la 3D. Active l\'accélération matérielle dans ses réglages.'; throw new Error('webgl'); }
R.shadowMap.enabled = true; R.shadowMap.type = T.PCFShadowMap; R.toneMapping = T.ACESFilmicToneMapping; R.toneMappingExposure = .92; R.autoClear = false;
const scene = new T.Scene(), cam = new T.PerspectiveCamera(74, 1, .05, 700), vm = new T.Scene(), vcam = new T.PerspectiveCamera(54, 1, .01, 6); scene.fog = new T.Fog('#cfe0e2', 70, 330); cam.rotation.order = 'YXZ';
const vsun = new T.DirectionalLight('#ffe0b0', 2.6); vm.add(vsun, vsun.target); const vflash = new T.PointLight('#ffc37a', 0, 3); vflash.position.set(.1, 0, -.9); vm.add(vflash); const vsoin = new T.PointLight('#ff2418', 0, 3); vsoin.position.set(-.15, .12, -.25); vm.add(vsoin);
const fx = createFx(scene, lite ? 1 : 3); let M = getMap('salins'), world, scale = 1, W = 0, H = 0;
const maxScale = () => ({ auto: Math.min(devicePixelRatio, lite ? 1.5 : 1.75), haute: Math.min(devicePixelRatio, 2), moyenne: Math.min(devicePixelRatio, 1), basse: .62 })[opt.qual];
function size() { const w = vue.clientWidth, h = vue.clientHeight; if (!w || !h) return; W = w; H = h; R.setPixelRatio(maxScale() * scale); R.setSize(w, h, false); cam.aspect = vcam.aspect = w / h; cam.updateProjectionMatrix(); vcam.updateProjectionMatrix(); }
function quality() { scale = 1; if (world) { const n = opt.qual === 'basse' ? 1024 : opt.qual === 'moyenne' || (lite && opt.qual === 'auto') ? 2048 : 4096; if (world.sun.shadow.mapSize.x !== n) { world.sun.shadow.mapSize.set(n, n); world.sun.shadow.map?.dispose(); world.sun.shadow.map = null; } } size(); }
// cartes : chacune est construite une seule fois, quand on en a besoin
const mondes = {}, encours = {};
function charger(id, onStep) { return encours[id] ||= buildWorld(R, { map: getMap(id), detail: opt.qual === 'basse' ? 256 : opt.qual === 'moyenne' || lite ? 512 : 1024, lite, onStep }).then(async w => { const s = new T.Scene(); s.environment = w.envMap; s.fog = scene.fog; s.add(w.group); await R.compileAsync(s, cam).catch(() => {}); return mondes[id] = w; }).catch(e => { delete encours[id]; throw e; }); }
function montrer(id) { if (world === mondes[id]) return; if (world) { scene.remove(world.group); world.sun.shadow.map?.dispose(); world.sun.shadow.map = null; } M = getMap(id); world = mondes[id]; scene.add(world.group); scene.environment = vm.environment = world.envMap; plan = null; quality(); }
const ro = new ResizeObserver(size); ro.observe(vue);

/* ---------- état de la vue ---------- */
let S = null, playing = false, paused = false, buying = false, acc = 0, last = 0, t = 0, view = { yaw: 0, pitch: 0 }, keys = {}, spec = null, choice = null, azerty = (navigator.language || 'fr').startsWith('fr'), free = false, visible = true, stepOff = 0, noise = 0, tab = false, ended = false;
const bodies = new Map(), drops = new Map(), flying = new Map(); let bombMesh = null;
const lerpA = (a, b, k) => a + wrap(b - a) * k;

/* ---------- images des armes (rendues une fois) ---------- */
const ICON = {};
function icons() {
  const c = document.createElement('canvas'), r = new T.WebGLRenderer({ canvas: c, antialias: true, alpha: true, preserveDrawingBuffer: true }), s = new T.Scene(); r.setSize(760, 282, false); r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.15;
  s.environment = new T.PMREMGenerator(r).fromScene((() => { const e = new T.Scene(); e.background = new T.Color('#b9cdd0'); const q = (x, y, z, w, h, i) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(i, i, i), side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); e.add(m); }; q(0, 6, 2, 9, 3, 9); q(-6, 2, 5, 3, 4, 5); q(5, -3, 4, 5, 2, 1.5); return e; })()).texture; const l = new T.DirectionalLight('#fff2df', 2.4); l.position.set(-1, 3, 2.5); s.add(l);
  for (const k of [...Object.keys(ARMS), 'he', 'flash', 'smoke', 'bombe']) { const g = gun(k); g.rotation.y = Math.PI / 2; g.updateMatrixWorld(true); s.add(g); const b = new T.Box3().setFromObject(g), z = b.getSize(new T.Vector3()), m = b.getCenter(new T.Vector3()), h = Math.max(z.y * 1.12, z.x * 1.06 / (760 / 282)) / 2, o = new T.OrthographicCamera(-h * 760 / 282, h * 760 / 282, h, -h, .01, 10); o.position.set(m.x - .0, m.y + .22, m.z + 2); o.lookAt(m); r.clear(); r.render(s, o); ICON[k] = c.toDataURL('image/png'); s.remove(g); }
  // portraits des races
  r.setSize(420, 400, false); r.toneMappingExposure = .72; const o2 = new T.OrthographicCamera(-.66, .66, .63, -.63, .01, 10); o2.position.set(0, 1.5, 4); s.add(new T.HemisphereLight('#dff0ff', '#a88', .3));
  for (const [k, tm] of [['humains', 'garde'], ['orques', 'contre'], ['morts', 'garde'], ['elfes', 'contre']]) { const g = soldier(tm, k), w = gun(k === 'morts' ? 'couteau' : k === 'orques' ? 'bernache' : k === 'elfes' ? 'heron' : 'fregate'); g.userData.hold.add(w); g.rotation.y = Math.PI - .55; for (let i = 0; i < 4; i++) poseSoldier(g, { crouch: 0, ground: true, pitch: .02 }, 0, .03, 0, 0, 0); s.add(g); r.clear(); r.render(s, o2); ICON['r_' + k] = c.toDataURL('image/png'); s.remove(g); }
  r.dispose(); r.forceContextLoss();
}

/* ---------- arme en main ---------- */
const VM = new Map(); let held = null; const anim = { draw: 0, kick: 0, kv: 0, bx: 0, by: 0, sx: 0, sy: 0, rel: 0, relLen: 1, bolt: 0, swing: 0, bob: 0, arme: 0, garde: 0 };
function vmodel(k, team) { const id = k + team; if (!VM.has(id)) { const g = new T.Group(), w = gun(k), a = arms(k, team); g.add(w, a.r); if (a.l) g.add(a.l); g.userData = { ...w.userData, w, r: a.r, l: a.l, l0: a.l?.position.clone() }; VM.set(id, g); } return VM.get(id); }
function drawHands(p, dt, moving) {
  const id = p.cur + p.team; if (held?.id !== id) { if (held) vm.remove(held.g); held = p.cur ? { id, g: vmodel(p.cur, p.team) } : null; if (held) vm.add(held.g); anim.draw = 1; anim.rel = 0; anim.swing = 0; }
  if (!held) return; const g = held.g, u = g.userData, h = u.hold, a = anim; a.draw = Math.max(0, a.draw - dt * 3.2); a.kv += (-a.kick * 260 - a.kv * 22) * dt; a.kick += a.kv * dt; a.swing = Math.max(0, a.swing - dt * 3.4); a.bolt = Math.max(0, a.bolt - dt / (p.cur === 'heron' ? .95 : p.cur === 'bernache' ? .6 : .09));
  const vl = p.cloak ? .72 : 0; if ((held.veil || 0) !== vl) { held.veil = vl; veil(g, vl); }
  const sp = moving; a.bob += dt * (4 + sp * 1.55) * (sp > .4 && p.ground ? 1 : 0); const bk = clamp(sp / 6, 0, 1) * (p.ground ? 1 : .2); a.bx += (Math.sin(a.bob) * .012 * bk - a.bx) * Math.min(1, dt * 12); a.by += (Math.abs(Math.cos(a.bob)) * -.011 * bk - a.by) * Math.min(1, dt * 12); a.sx *= Math.exp(-dt * 9); a.sy *= Math.exp(-dt * 9);
  const e = a.draw * a.draw; let rx = -e * .9 + a.kick * 1.1, ry = a.sx * .9, rz = a.sx * .5, x = h[0] + a.bx + a.sx * .12, y = h[1] + a.by - e * .16 + a.sy * .1 + (p.ground ? 0 : clamp(p.vy * .0025, -.02, .02)) - p.crouch * .006, z = h[2] + a.kick * .55;
  if (p.ads && u.sight) { const k = p.ads * p.ads * (3 - 2 * p.ads), q = 1 - k, [sy, sz] = u.sight; x = x * q + (a.bx * .12) * k; y = y * q + (-sy + a.by * .12) * k; z = z * q + (sz + a.kick * .4) * k; rx = rx * q + a.kick * .12 * k; ry = ry * q + a.sx * .1 * k; rz *= q; }
  u.mag.position.set(0, 0, 0); u.mag.visible = true; u.bolt.position.set(0, 0, 0); u.bolt.rotation.z = 0; if (u.l) { u.l.position.copy(u.l0); u.l.rotation.set(0, 0, 0); }
  if (p.reloading) {
    const q = clamp(1 - (p.reloading - S.time) / ARMS[p.cur].reload, 0, 1), env = Math.sin(Math.min(1, Math.min(q * 5, (1 - q) * 5)) * Math.PI / 2); rx += env * .16; rz += env * -.42; ry += env * .28; y += env * .015; x -= env * .02;
    const out = q < .16 ? 0 : q < .3 ? (q - .16) / .14 : q < .42 ? 1 : q < .56 ? 1 - (q - .42) / .14 : 0; u.mag.position.set(-.02 * out, -.3 * out, .05 * out); u.mag.visible = out < .98; const b = q > .78 && q < .92 ? Math.sin((q - .78) / .14 * Math.PI) : 0; u.bolt.position.z = b * .055;
    if (u.l) { const m = new T.Vector3(-.01, -.17 - .28 * out, -.1), k = clamp(Math.min((q - .06) * 9, (.68 - q) * 9), 0, 1), kb = clamp(Math.min((q - .7) * 12, (.96 - q) * 14), 0, 1); u.l.position.lerp(m, k * (p.cur === 'bernache' ? .55 : 1)); u.l.position.lerp(m.set(.02, .05, -.04 + b * .055), kb); }
  } else if (a.bolt > 0) { const b = a.bolt; if (p.cur === 'heron') { const q = 1 - b, s = q > .3 && q < .8 ? Math.sin((q - .3) / .5 * Math.PI) : 0; u.bolt.rotation.z = q > .2 && q < .9 ? .9 : 0; u.bolt.position.z = s * .09; rz -= s * .12; rx += s * .05; } else if (p.cur === 'bernache') { const s = b < .75 ? Math.sin(b / .75 * Math.PI) : 0; u.bolt.position.z = s * .1; if (u.l) u.l.position.z += s * .1; } else u.bolt.position.z = Math.sin(b * Math.PI) * .038; }
  if (p.cur === 'couteau') { const s = Math.sin(a.swing * Math.PI); ry += .5 + s * 1.1; x -= s * .16; z -= s * .16; rx -= .15 + s * .3; rz += .3; }
  const tenue = u.nade && p.cook ? 1 : 0; if (tenue && !a.garde) A.play.click(3300, .4); a.garde = tenue; a.arme += (tenue - a.arme) * Math.min(1, dt * 14);      // goupille retirée, bras en arrière
  if (u.nade) { y += a.arme * .075; z += a.arme * .07; x += a.arme * .02; rx += a.arme * .5; }
  if (p.act) { y -= .1; rx -= .35; }
  g.position.set(x, y, z); g.rotation.set(rx, ry, rz, 'YXZ'); vflash.intensity = Math.max(0, vflash.intensity - dt * 90); vsoin.intensity = Math.max(0, vsoin.intensity - dt * 9); g.visible = !(p.scope && ARMS[p.cur]?.scope);
}
function muzzleOf(p) {   // position de la bouche du canon dans le monde
  if (p === focus() && held && !third) { const m = held.g.userData.muzzle.clone().applyEuler(held.g.rotation).add(held.g.position); m.x *= .9; m.applyEuler(cam.rotation).add(cam.position); return { x: m.x, y: m.y, z: m.z }; }
  const b = bodies.get(p.id); if (b?.w) { const v = b.w.localToWorld(b.w.userData.muzzle.clone()); return { x: v.x, y: v.y, z: v.z }; } return { x: p.x, y: S.eye(p) - .1, z: p.z };
}

/* ---------- personnages ---------- */
const RGB = Object.fromEntries(Object.entries(RACES).map(([k, r]) => { const c = new T.Color(r.color); return [k, [c.r * 1.5, c.g * 1.5, c.b * 1.5]]; }));
function body(p) { let b = bodies.get(p.id); const race = p.race || null; if (!b || b.team !== p.team || b.race !== race) { if (b) scene.remove(b.g); b = { g: soldier(p.team, race), team: p.team, race, veil: -1, k: null, w: null, dead: 0 }; scene.add(b.g); bodies.set(p.id, b); } return b; }
let third = false; const focus = () => !S ? null : playing ? (S.you.alive ? S.you : spec) : null;
// repère au-dessus des coéquipiers : rond clair pour la Garde, losange rouge pour la Contrebande
const REP = {}; const repere = team => { const m = REP[team] ||= new T.SpriteMaterial({ map: canvasTex(64, 64, g => { g.translate(32, 32); g.lineWidth = 7; g.strokeStyle = '#0a2a32'; g.fillStyle = team === 'garde' ? '#9fe6da' : '#ff6b80'; g.beginPath(); if (team === 'garde') g.arc(0, 0, 17, 0, 7); else { g.moveTo(0, -23); g.lineTo(23, 0); g.lineTo(0, 23); g.lineTo(-23, 0); g.closePath(); } g.stroke(); g.fill(); }), transparent: true, depthWrite: false, toneMapped: false, sizeAttenuation: false }); const s = new T.Sprite(m); s.scale.setScalar(.022); s.position.y = 2.12; return s; };
function drawBodies(al, dt) {
  const f = third ? null : focus();
  for (const p of S.players) {
    const b = body(p), g = b.g, u = g.userData, cache = p.alive && p.cloak, ami = p.team === S.you?.team; g.visible = p !== f && !(cache && !ami); if (b.k !== p.cur && p.alive) { if (b.w) u.hold.remove(b.w); b.w = p.cur ? gun(p.cur) : null; b.k = p.cur; if (b.w) { if (b.w.userData.nade || p.cur === 'couteau') b.w.position.set(0, 0, .02); u.hold.add(b.w); } b.veil = -1; }
    const allie = playing && p.alive && p !== S.you && p.team === S.you.team; if (allie && !b.rep) g.add(b.rep = repere(p.team)); if (b.rep) b.rep.visible = allie;
    const vk = cache ? .85 : p.alive && p.pw?.inv ? Math.round(p.pw.inv * 100) / 100 : 0; if (b.veil !== vk) { b.veil = vk; veil(g, vk); }
    if (p.sup && p.alive && !cache && Math.random() < dt * 26) fx.aura(p, RGB[p.race]);
    if (!g.visible && p.alive) continue; b.off = (b.off || 0) + (p.stepUp || 0); if (p !== S.you) p.stepUp = 0; b.off *= Math.exp(-dt * 14);
    g.position.set(p.px + (p.x - p.px) * al, p.py + (p.y - p.py) * al - b.off, p.pz + (p.z - p.pz) * al);
    if (p.alive) { b.dead = 0; g.rotation.set(0, b.yaw = lerpA(b.yaw ?? p.yaw, p.yaw, Math.min(1, dt * 18)), 0, 'YXZ'); const sp = Math.hypot(p.vx, p.vz), s = Math.sin(p.yaw), c = Math.cos(p.yaw), fw = sp > .3 ? (-s * p.vx - c * p.vz) / sp : 0, sd = sp > .3 ? (c * p.vx - s * p.vz) / sp : 0; poseSoldier(g, p, t, dt, fw, sd * (fw < -.25 ? -1 : 1), sp); }
    else { if (!b.dead) { b.side = Math.random() < .5 ? -1 : 1; b.tw = (Math.random() - .5) * .8; } b.dead = Math.min(1, (b.dead || .001) + dt * 2.3); const e = 1 - Math.pow(1 - b.dead, 2.4), k = b.dead > .8 ? Math.sin((b.dead - .8) * 15.7) * .03 : 0; g.rotation.set(b.side * (e * 1.5 + k), (b.yaw || 0) + b.tw * e, 0, 'YXZ'); g.position.y += .13 * e; u.L[0].rotation.x = .3 * e; u.R[0].rotation.x = -.2 * e; u.L[1].rotation.x = -.7 * e; u.chest.rotation.x = b.side * -.2 * e; u.head.rotation.x = .35 * e * b.side; u.hips.position.y = .93; }
  }
}
function sync(map, list, key, make, place) { const seen = new Set(); for (const o of list) { seen.add(o); let m = map.get(o); if (!m) { m = make(o); scene.add(m); map.set(o, m); } place(m, o); } for (const [o, m] of map) if (!seen.has(o)) { scene.remove(m); map.delete(o); } }
function drawThings() {
  sync(drops, S.drops, 0, d => { const g = gun(d.k); g.rotation.set(0, d.yaw, Math.PI / 2); return g; }, (m, d) => m.position.set(d.x, d.y + .03, d.z));
  sync(flying, S.nades, 0, n => gun(n.k), (m, n) => { m.position.set(n.x, n.y, n.z); m.rotation.x += .2; m.rotation.y += .13; });
  const b = S.bomb, on = b && (b.state === 'ground' || b.state === 'planted' || b.state === 'defused'); if (!bombMesh) { bombMesh = gun('bombe'); bombMesh.scale.setScalar(1.25); scene.add(bombMesh); } bombMesh.visible = !!on; if (on) bombMesh.position.set(b.x, b.y + .09, b.z);
}

/* ---------- événements du jeu : sons, effets, messages ---------- */
let annT = 0, hitT = 0, dmgs = []; const radio = [], feed = [];
function announce(a, b = '', s = 2.6) { $('annonce').querySelector('b').textContent = a; $('annonce').querySelector('span').textContent = b; $('annonce').classList.add('on'); annT = s; }
const say = (who, txt) => { radio.push({ who, txt, t: 5 }); if (radio.length > 4) radio.shift(); drawRadio(); }, drawRadio = () => { $('radio').innerHTML = radio.map(r => `<div><b class="${r.who.team === 'garde' ? 'g' : 'k'}">${esc(r.who.name)}</b> ${esc(r.txt)}</div>`).join(''); };
const POWER = { feu: 'feu', eclair: 'éclair', bond: 'bond funèbre' }, weapon = k => (ARMS[k] || GEAR[k])?.name || POWER[k] || 'charge';
const drawFeed = () => { $('feed').innerHTML = feed.map(f => `<div class="${f.me ? 'moi' : ''}">${f.by ? `<span class="${f.bt === 'garde' ? 'g' : 'k'}">${esc(f.by)}</span>` : ''}${ICON[f.k] ? `<img src="${ICON[f.k]}" alt="${esc((ARMS[f.k] || GEAR[f.k] || { name: 'Charge' }).name)}">` : POWER[f.k] ? `<u>${POWER[f.k]}</u>` : ''}${f.head ? '<u>tête</u>' : ''}<span class="${f.pt === 'garde' ? 'g' : 'k'}">${esc(f.p)}</span></div>`).join(''); };
function events() {
  const you = playing ? S.you : null, f = focus();
  for (const e of S.events) {
    const p = e.p, own = p && p === f, at = p && !own ? { x: p.x, y: p.y + 1.3, z: p.z } : null;
    switch (e.type) {
      case 'shot': { const m = muzzleOf(p); A.play.shot(e.k, at); if (!own && at) { const q = e.ends[0], dx = q.x - p.x, dy = q.y - S.eye(p), dz = q.z - p.z, c = cam.position, t = clamp(((c.x - p.x) * dx + (c.y - S.eye(p)) * dy + (c.z - p.z) * dz) / (dx * dx + dy * dy + dz * dz || 1), 0, 1), f = { x: p.x + dx * t, y: S.eye(p) + dy * t, z: p.z + dz * t }; if (t > .1 && Math.hypot(p.x - c.x, p.z - c.z) > 5 && Math.hypot(f.x - c.x, f.y - c.y, f.z - c.z) < 1.7) A.play.frole(f); } if (own) { anim.kick = Math.max(anim.kick, 0) + .0; anim.kv += ({ heron: 2, bernache: 2.1, cormoran: 1.7, albatros: .72, fregate: .52, sterne: .42, goeland: .85 }[e.k] || .6) * (own && p === S.you ? clamp(opt.recul, .2, 1.6) : 1); anim.bolt = 1; vflash.intensity = 7; } fx.muzzle(m, own ? 1 - .65 * p.ads : 1); e.ends.forEach((q, i) => { if (i < 5 && (i || Math.random() < .75)) fx.tracer(m, q); }); if (e.k !== 'bernache' || own) fx.shell({ x: p.x + (m.x - p.x) * .35, y: m.y - .02, z: p.z + (m.z - p.z) * .35, floor: p.y }, p.yaw); break; }
      case 'hit': if (e.kind === 'body') { fx.body(e); if (p === you) { hitT = .16; $('touche').style.filter = e.head ? 'drop-shadow(0 0 1px #f2b84f) sepia(1) saturate(6)' : ''; A.play.hit(e.head); } } else if (e.nx !== undefined) { fx.impact(e); A.play.wall(e, e.mat); } break;
      case 'hurt': if (p === you) { A.play.hurt(); if (e.by && e.by !== p) dmgs.push({ x: e.by.x, z: e.by.z, t: 1.1 }); sang = Math.min(.85, sang + e.dmg / 70); } break;
      case 'kill': feed.push({ by: e.by && e.by !== p ? e.by.name : '', bt: e.by?.team, k: e.k, head: e.head, p: p.name, pt: p.team, me: e.by === you || p === you, t: 6 }); if (feed.length > 5) feed.shift(); drawFeed(); if (you && p !== you && p.team === you.team && S.mode === 'charge') say(p, `est à terre : ${M.placeName(p.x, p.z, p.y)}`); if (p === you) { spec = null; closeBuy(); if (e.by && e.by !== p) announce('Éliminé', `par ${e.by.name}, ${weapon(e.k)}${S.races ? `, ${title(e.by).toLowerCase()}` : ''}`, 2.4); } break;
      case 'step': A.play.step(own ? null : { x: p.x, y: p.y, z: p.z }, e.wet); if (e.wet) fx.splash(p); break;
      case 'land': if (e.v > 3) { A.play.land(own ? null : at, e.v); if (own) anim.kv -= Math.min(.7, e.v * .08); } break;
      case 'reload': A.play.reload(e.t, at); break; case 'draw': if (own) A.play.click(1500, .2); break; case 'empty': if (own) A.play.click(3000, .3); break; case 'scope': if (own) A.play.click(2600, .12); break;
      case 'swing': A.play.swing(at); if (own) anim.swing = 1; break; case 'buy': if (p === you) A.play.cash(); break; case 'throw': A.play.swing(at); if (you && p !== you && p.team === you.team) say(p, { he: 'Grenade !', flash: 'Flash !', smoke: 'Fumigène !' }[e.k]); break;
      case 'bounce': A.play.tink(e); break; case 'boom': A.play.boom(e, e.big); fx.boom(e, e.big); noise = Math.min(1, noise + (e.big ? 1 : .8 * Math.exp(-Math.hypot(e.x - cam.position.x, e.z - cam.position.z) / 12))); break;
      case 'flash': A.play.bang(e); fx.pop(e); if (f && f.flash > .8) A.play.ring(f.flash); break; case 'smoke': A.play.hiss(e); fx.smoke(e); break;
      case 'beep': A.play.beep(e); fx.light(e.x, e.y + .3, e.z, 5, .1, '#ff3030', 5); break;
      case 'round': feed.length = radio.length = 0; drawFeed(); drawRadio(); fx.clear(); spec = null; if (you) { view.yaw = you.yaw; view.pitch = 0; choice = null; if (S.mode === 'charge') announce(`Manche ${e.n}`, you.team === 'garde' ? 'Protège les sites A et B' : S.bomb.carrier === you ? 'Tu portes la charge : pose-la en A ou en B' : 'Escorte la charge jusqu\'en A ou en B', 4); else announce('Mêlée', `Première équipe à ${S.target} points`, 3); S.you.stepUp = 0; } break;
      case 'live': if (you) A.play.tick(1300); break; case 'half': if (you) setTimeout(() => announce('Changement de camp', you.team === 'garde' ? 'Tu passes dans la Garde' : 'Tu passes à la Contrebande', 4), 60); break;
      case 'planted': announce('Charge posée', `Site ${e.site}, explosion dans 40 s`, 3); A.play.tick(500); break; case 'defused': A.play.tick(1500); break; case 'defusing': A.play.click(2100, .4, .1, at); break;
      case 'bombdrop': if (you?.team === 'contre') say(p, 'a perdu la charge'); break; case 'bombtake': if (p === you) announce('Tu portes la charge', 'Pose-la en A ou en B', 2.4); break;
      case 'proc': { const by = e.by === you && e.by, me = p === you, q = { x: p.x, y: p.y, z: p.z }; if (e.kind === 'frost') { fx.puff(q, [.7, 1.6, 2.8], 12, 1.4); A.play.chill(at); } if (e.kind === 'burn') { fx.puff(q, [3, 1.3, .3], 14, 1.6); } if (e.kind === 'root') { fx.thorn(p); A.play.whoosh(at, false); } if (e.kind === 'crit') { const c = { x: p.x, y: p.y + 1.15, z: p.z }; if (e.by?.race === 'orques') { if (e.tir) fx.tracer(muzzleOf(e.by), c, VERT); fx.glow(c, [.1, 1.5, .15], '#4dff5a', .5); } else fx.puff({ x: p.x, y: p.y + .9, z: p.z }, [3, .5, .4], 9, 3, .5); A.play.crit(at); } if (e.kind === 'heal') { if (own && !third) vsoin.intensity = 3; else fx.glow({ x: p.x, y: p.y + 1.15, z: p.z }, [1.8, .07, .05], '#ff2a1c', .42); } if (e.kind === 'mange') { if (own && !third) vsoin.intensity = 4; fx.glow({ x: p.x, y: p.y + .5, z: p.z }, [1.8, .07, .05], '#ff2a1c', .5); A.play.devore(at); if (me) proc(`Dévoré, +${e.n} vie`, '#ff6b5e'); } if (e.kind === 'bouclier') { if (!(own && !third)) fx.glow({ x: p.x, y: p.y + 1.15, z: p.z }, [1.5, .9, .2], '#ffc04a', .45); if (me) A.play.tick(1150); if (me) proc(`+${e.n} bouclier`, RACES.elfes.color); } if (e.kind === 'rein') fx.puff(q, [3, 1.1, .7], 30, 2); if (by && !me) proc({ crit: `Critique ${e.n}`, frost: 'Vue gelée', burn: 'Enflammé', root: 'Entravé' }[e.kind], p === you ? '' : e.kind === 'crit' && by.race === 'orques' ? '#7dff6a' : RACES[by.race].color); if (e.kind === 'heal' && me) proc(`+${e.n} vie`, '#ff6b5e'); if (e.kind === 'rein' && me) announce('Réincarnation', 'Tu reviens dans un instant avec tes armes', 1.9); break; }
      case 'ult': if (e.kind === 'blink') { fx.puff(e.from, RGB.humains, 26, 1.6); fx.puff(e.to, RGB.humains, 26, 1.6); A.play.whoosh(own ? null : e.to, true); if (p === you) { cam.fov = Math.min(140, cam.fov + 26); cam.updateProjectionMatrix(); } } if (e.kind === 'chain') { if (own) { const m = held ? muzzleOf(p) : e.pts[0]; e.pts[0] = { x: m.x, y: m.y - .1, z: m.z }; } fx.bolt(e.pts); A.play.zap(at); } if (e.kind === 'leap') { fx.puff(p, RGB.morts, 20, 2); A.play.whoosh(at, true); } if (e.kind === 'ring') { fx.ring(p, e.r, RGB.elfes); A.play.whoosh(at, false); } if (own) anim.kv += 1.6; break;
      case 'noult': A.play.tick(260); announce(p.rooted > S.time ? 'Immobilisé' : p.pw.chain ? 'Aucune cible en vue' : 'Pas la place', '', .9); break;
      case 'xp': proc(`+${e.n} exp.`, '#ffffff'); saveXp(); break;
      case 'level': A.play.level(); fx.puff(p, RGB[p.race], 40, 2.4); { const m = S.palier, n = m && suivant(m); if (e.fin) announce(`Mode ${MODES[m].nom.toLowerCase()} terminé`, n ? `${MODES[m].gain} débloqué${m === 'facile' ? 'e' : ''}. Passe en mode ${MODES[n].nom.toLowerCase()} après cette partie.` : 'Palier final : tu as tout débloqué.', 5); else if (e.pal) announce(nomPalier(e.pal), `Ta vie passe à ${VIE[e.pal]}`, 3.4); else announce(e.sup ? RACES[p.race].sup : `Niveau ${e.lvl}`, e.sup ? 'Forme suprême débloquée' : e.lvl === MAX ? `Encore ${nb(level(S.prog.xp).reste)} exp. et tu gagnes la forme suprême` : 'Tes pouvoirs progressent', e.lvl === MAX ? 4.5 : 2.8); } break;
      case 'spawn': p.born = S.time; if (e.rein && p === you) announce('De retour', 'Tes armes sont avec toi', 1.6); if (p === you) { view.yaw = p.yaw; view.pitch = 0; } { const b = bodies.get(p.id); if (b) b.yaw = p.yaw; } break;
      case 'end': if (you) { announce(`${TEAMS[e.win]} : ${S.mode === 'melee' ? 'victoire' : 'manche gagnée'}`, { elim: 'Équipe adverse éliminée', boom: 'La charge a explosé', defuse: 'Charge désamorcée', temps: 'Temps écoulé', score: 'Score atteint' }[e.why], 4.6); A.play.jingle(e.win === you.team); } break;
      case 'match': if (playing) endMatch(e.win); else attract(); break;
    }
  } S?.events.splice(0);
}

/* ---------- interface ---------- */
const GLYPH = { humains: 'M12 2v20M3.4 7l17.2 10M20.6 7 3.4 17M12 6l-2.5-2.5M12 6l2.5-2.5M12 18l-2.5 2.5M12 18l2.5 2.5', orques: 'M5 21 16 8M12 4c1 4 4 7 9 8 1-5-1-9-3-10-2 0-4 1-6 2ZM12 4l6 6', morts: 'M5 11a7 7 0 1 1 14 0c0 3-2 4-2 6H7c0-2-2-3-2-6ZM9 12h.1M15 12h.1M10 17v4M14 17v4', elfes: 'M4 20C4 9 10 3 20 3c1 11-5 16-13 15M4 20 14 9' };
const glyph = r => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${GLYPH[r]}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const procs = []; function proc(text, color) { if (!text) return; const l = procs.find(q => q.text === text && q.t > .7); if (l) { l.t = 1.3; return; } procs.push({ text, color, t: 1.3 }); if (procs.length > 5) procs.shift(); drawProcs(); } const drawProcs = () => { $('coups').innerHTML = procs.map(q => `<div style="color:${q.color}">${esc(q.text)}</div>`).join(''); };
const store = (() => { try { return JSON.parse(localStorage.getItem('fdp-xp') || '{}'); } catch { return {}; } })();
/* comptes Discord : sur le site seulement, quand le serveur les propose */
let compte = { actif: false }, gains = {}, comptePret = null, avis = '';
const envoi = (u, o, vite) => fetch(`api/compte/${u}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(o || {}), keepalive: !!vite }).then(async r => { const j = await r.json(); if (!r.ok) throw new Error(j.erreur || 'refusé'); return j; });
const remplir = xp => { for (const k in store) delete store[k]; Object.assign(store, xp); };
const invite = () => compte.actif && !compte.connecte;      // en ligne sans compte : on part du niveau 1 et rien n'est gardé
/* les points gagnés contre des bots partent par petits paquets */
async function pousser(vite) { const l = gains; gains = {}; for (const k in l) { const [race, mode] = k.split('/'); try { const r = await envoi('gain', { race, mode, n: l[k] }, vite); if (!playing && !Object.keys(gains).length) remplir(r.xp); } catch { gains[k] = (gains[k] || 0) + l[k]; } } }
async function chargerCompte() {
  let c; try { c = await (await fetch('api/moi', { cache: 'no-store', signal: AbortSignal.timeout(9000) })).json(); } catch { return; } if (playing) return; compte = c.erreur ? { actif: false } : c;
  if (compte.connecte) {
    avis = ''; const avant = { ...store }; remplir(compte.xp); if (Object.keys(compte.dons).length) opt.dons = compte.dons; else if (Object.keys(opt.dons).length) envoi('dons', { dons: opt.dons }).catch(() => {});
    if (!compte.repris && Object.values(avant).some(v => v > 0)) try { const r = await envoi('reprendre', { xp: avant }); remplir(r.xp); compte.repris = true; if (r.nouveau) avis = 'tes niveaux ont été repris.'; } catch { /* nouvel essai à la prochaine visite */ }
    if (!opt.nom) { opt.nom = compte.nom; $('nom').value = compte.nom; save(); }
  }
  drawCompte();
}
function drawCompte() { const c = compte; $('compte').hidden = $('donnees').hidden = !c.actif; $('cin').hidden = !!c.connecte; $('cout').hidden = !c.connecte; $('cnom').textContent = c.connecte ? `Connecté : ${c.nom}${avis ? `, ${avis}` : ''}` : avis || 'Sans compte, tes niveaux en ligne ne sont pas gardés.'; $('cin').href = `auth/discord${copain ? `?salon=${copain}` : ''}`; $('effacer').hidden = !c.connecte; }
function saveXp() { if (!S?.prog || !conf?.races?.keep) return; if (compte.connecte) { const r = S.prog.race, n = S.prog.xp - (store[r] || 0); if (n > 0) { store[r] = S.prog.xp; if (!net && S.palier) { const k = `${r}/${S.palier}`; gains[k] = (gains[k] || 0) + n; } } return; } store[S.prog.race] = Math.max(store[S.prog.race] || 0, S.prog.xp); try { localStorage.setItem('fdp-xp', JSON.stringify(store)); } catch { /* stockage indisponible */ } }
const VERT = new T.Color(.005, .42, .03); let cachE = false, sang = 0, soinT = 0, soinP = null, soinV = 0, txt = {}; const set = (id, v) => { if (txt[id] !== v) { txt[id] = v; $(id).textContent = v; } }, html = (id, v) => { if (txt[id] !== v) { txt[id] = v; $(id).innerHTML = v; } };
const K = c => ({ KeyW: 'Z', KeyA: 'Q', KeyQ: 'A', KeyZ: 'W' }[c] && azerty ? { KeyW: 'Z', KeyA: 'Q', KeyQ: 'A', KeyZ: 'W' }[c] : c.replace('Key', ''));
let pingT = 0, pings = ''; const nadeNames = ['he', 'flash', 'smoke']; let sacT = 0, sacKey = '', heN = 1;
function slots(p) { const l = [[1, S.slotOf(p, 1)], [2, S.slotOf(p, 2)], [3, 'couteau']].filter(s => s[1]); for (const n of nadeNames) if (p.nade[n]) l.push([4, n]); if (S.bomb?.carrier === p) l.push([5, 'bombe']); return l; }
function hud(dt) {
  const y = S.you, p = focus() || y, a = ARMS[p.cur], inv = p.inv[p.cur];
  set('pv', String(p.alive ? Math.ceil(p.hp) : 0)); soinT = p === soinP && p.alive && p.hp > soinV && S.time - (p.born || 0) > 1 ? .4 : Math.max(0, soinT - dt); soinP = p; soinV = p.hp; $('pv').classList.toggle('bas', p.hp < 30 && !soinT); $('pv').classList.toggle('soin', soinT > 0); set('gi', String(Math.ceil(p.armor)));
  set('arme', a?.name || GEAR[p.cur]?.name || (p.cur === 'bombe' ? 'Charge' : '')); html('bal', inv && a?.clip ? `${inv.clip} <small>/ ${inv.res}</small>` : nadeNames.includes(p.cur) ? String(p.nade[p.cur]) : '');
  html('argent', S.mode === 'charge' ? money(y.money) : ''); html('lieu', (p.alive ? M.placeName(p.x, p.z, p.y) : '') + pings); set('sg', String(S.score.garde)); set('sc', String(S.score.contre));
  const b = S.bomb, left = S.phase === 'over' ? 0 : Math.max(0, S.until - S.time), pl = b?.state === 'planted'; const s = Math.ceil(left - .001); set('temps', pl ? 'Charge' : S.phase === 'over' ? '–' : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`); $('temps').classList.toggle('alerte', pl || (S.phase === 'live' && left < 11));
  for (const [id, tm] of [['pg', 'garde'], ['pc', 'contre']]) html(id, S.players.filter(q => q.team === tm).sort((m, n) => n.alive - m.alive).map(q => `<i class="${q.alive ? '' : 'x'}"></i>`).join(''));
  // sac
  const l = slots(p), key = l.map(x => x[1]).join() + p.cur + p.nade.flash + p.nade.he; if (key !== sacKey) { if (p === y && p.nade.he > heN && S.time - (p.born || 0) > 3) A.play.click(1500, .35); heN = p.nade.he; sacKey = key; sacT = 2.2; $('sac').innerHTML = l.map(([n, k]) => `<div class="${k === p.cur ? 'on' : ''}"><img src="${ICON[k]}" alt="">${p.nade[k] > 1 ? '×' + p.nade[k] : ''}<kbd>${n}</kbd></div>`).join(''); } sacT -= dt; $('sac').classList.toggle('on', sacT > 0);
  // viseur
  const sc = p.scope && a?.scope, show = p.alive && !sc && !(a?.scope) && !third; $('mire').style.display = show && p.ads < .4 ? '' : 'none'; $('point').style.opacity = show && p.ads > .85 && held?.g.userData.sight?.[2] ? 1 : 0; $('lunette').style.display = sc && !third ? 'block' : 'none';
  if (show) { const g = 3 + Math.tan((S.inaccuracy(p) * .9 + Math.hypot(p.punchP, p.punchY) * 8) * Math.PI / 180) / Math.tan(cam.fov * Math.PI / 360) * H / 2, i = $('mire').children, q = g.toFixed(1); if (txt.g !== q) { txt.g = q; i[0].style.top = -g - 9 + 'px'; i[1].style.top = g + 'px'; i[2].style.left = -g - 9 + 'px'; i[3].style.left = g + 'px'; } }
  hitT = Math.max(0, hitT - dt); $('touche').style.opacity = hitT > 0 ? 1 : 0; sang = Math.max(0, sang - dt * .9); $('sang').style.opacity = Math.max(sang, y.alive && y.hp < 30 ? .3 : 0); $('blanc').style.opacity = clamp(p.flash / 1.4, 0, 1);
  dmgs = dmgs.filter(d => (d.t -= dt) > 0); $('dir').innerHTML = dmgs.map(d => `<i style="opacity:${Math.min(1, d.t * 1.6)};transform:rotate(${-wrap(Math.atan2(-(d.x - cam.position.x), -(d.z - cam.position.z)) - cam.rotation.y)}rad)"></i>`).join('');
  if (annT > 0 && (annT -= dt) <= 0) $('annonce').classList.remove('on'); for (const [q, d] of [[feed, drawFeed], [radio, drawRadio]]) { let n = 0; for (const f of q) f.t -= dt; while (q.length && q[0].t <= 0) { q.shift(); n++; } if (n) d(); }
  // race : niveau, expérience, pouvoir et états
  $('race').hidden = !S.races; if (S.races) {
    const l = S.niveau(S.prog.xp), left = Math.max(0, y.ultAt - S.time), cd = y.pw?.cd || 1; html('remb', glyph(y.race)); $('race').style.setProperty('--c', RACES[y.race].color); set('rnom', title(y)); set('rniv', !l.sup || l.lvl > MAX ? `Niveau ${l.lvl}${l.pal ? `, ${nomPalier(l.pal).toLowerCase()}` : ''}` : 'Forme suprême'); if (l.lvl === MAX && !l.sup) set('rniv', S.palier && l.part === 1 ? 'Niveau 25, mode terminé' : `Niveau 25, suprême à ${Math.floor(l.part * 100)} %`); $('rexp').style.width = l.part * 100 + '%';
    set('rult', RACES[y.race].ult[0]); set('rcd', left > 0 ? String(Math.ceil(left)) : K('KeyF')); $('rbout').classList.toggle('pret', left <= 0); $('rbout').style.setProperty('--p', clamp(left / cd, 0, 1) * 100 + '%');
    const pa = net ? y.passif || 0 : S.passif(y), w = y.pw, mets = w?.eat ? S.reste(y) : []; set('rpas', !w ? '' : w.cache ? (y.cloak ? 'Invisible' : RACES[y.race].passif[0]) : w.refill ? `Grenades ${y.nade.he}/${S.stock(y)}` : mets.length && y.hp <= 99 ? 'Cadavre à dévorer' : RACES[y.race].passif[0]); $('rpas').style.setProperty('--p', (w?.eat ? (mets.length && y.hp <= 99 ? 1 : 0) : w?.shield ? 0 : pa) * 100 + '%');
    if (y.alive && y.hp <= y.hpMax - 1) for (const c of mets) if (Math.random() < dt * 22) fx.aura(c, [2, .12, .08]);
    if (!!y.cloak !== cachE) { cachE = !!y.cloak; if (cachE) A.play.whoosh(null, true); }
    const e = []; if (p.rooted > S.time) e.push(['Immobilisé', '#b7e07a']); if (p.chill > S.time) e.push(['Vue gelée', '#9fdcff']); if (p.fire) e.push(['En feu', '#ffb35a']); html('etat', e.map(([a, c]) => `<b style="color:${c}">${a}</b>`).join(' ')); $('givre').style.opacity = p.chill > S.time ? .8 : 0; $('braise').style.opacity = p.fire ? .75 : 0;
  }
  if (procs.length) { let n = 0; for (const q of procs) q.t -= dt; while (procs.length && procs[0].t <= 0) { procs.shift(); n++; } if (n) drawProcs(); }
  if (net && buying) { const k = y.money + Object.keys(y.inv).join() + y.armor + y.kit + Object.values(y.nade).join(); if (txt.shop !== k) { txt.shop = k; drawShop($('dit').textContent); } }
  if (!net) pings = ''; else if ((pingT -= dt) < 0) { pingT = 1; const n = Math.round(net.ping * 1000); pings = n ? `<small class="${n > 160 ? 'dur' : n > 90 ? 'lent' : ''}">${n} ms</small>` : ''; }
  // qui est au bout du viseur : nom de l'allié, ou race et niveau de l'ennemi
  { let w = '', col = ''; if (y.alive && (net || S.races)) { const e = S.eye(y); let ba = .06; for (const q of S.players) { if (q === y || !q.alive) continue; const ally = q.team === y.team, dx = q.x - y.x, dz = q.z - y.z, d = Math.hypot(dx, dz), a = Math.hypot(wrap(Math.atan2(-dx, -dz) - cam.rotation.y), Math.atan2(q.y + 1.2 - e, d) - cam.rotation.x) - .3 / d; if (a >= ba || (!ally && (!q.race || d > 34 * (1 - (q.pw?.inv || 0)))) || !S.sees(y, q)) continue; ba = a; const r = q.race ? `${title(q)}${rang(q)}` : ''; w = ally ? [net ? q.name : '', r].filter(Boolean).join(', ') : r; col = ally ? '' : RACES[q.race].color; } } set('nomvu', w); if (txt.nomc !== col) { txt.nomc = col; $('nomvu').style.color = col; } }
  // aide contextuelle
  let h = ''; if (!y.alive) h = spec && playing ? `Tu suis ${spec.name}. ${touch ? '' : 'Clic : joueur suivant'}` : S.mode === 'melee' ? 'Retour dans un instant' : ''; else if (touch) h = S.phase === 'freeze' ? 'Pouce gauche : marcher. Pouce droit : viser.' : ''; else if (S.canBuy(y) && !buying && (S.phase === 'freeze' || S.mode === 'charge' && !S.slotOf(y, 1))) h = `${K('KeyB')} : acheter`; else if (b && S.phase === 'live') { if (b.carrier === y && M.inSite(y)) h = `Maintiens ${K('KeyE')} pour poser la charge`; else if (pl && y.team === 'garde' && Math.hypot(b.x - y.x, b.z - y.z) < 1.5 && Math.abs(b.y - y.y) < 1.2) h = `Maintiens ${K('KeyE')} pour désamorcer`; } if (!h && y.alive && !touch) { const d = S.drops.find(d => Math.hypot(d.x - y.x, d.z - y.z) < 1.6 && Math.abs(d.y - y.y) < 1.2); if (d) h = `${K('KeyE')} : prendre ${ARMS[d.k].name}`; } if (p.act) h = p.act.type === 'plant' ? 'Pose de la charge' : 'Désamorçage'; set('aide', h);
  $('prog').hidden = !p.act; if (p.act) $('prog').firstElementChild.style.width = clamp((S.time - p.act.t0) / p.act.dur, 0, 1) * 100 + '%';
  if (touch) pad(); radar(p);
}
let plan = null;
function radarBase(haut) {      // un dessin par niveau : l'étage est clair quand on y est, en transparence quand on est dessous
  const c = document.createElement('canvas'), k = 12; c.width = M.W * k; c.height = M.H * k; const g = c.getContext('2d'), rect = b => g.fillRect((b.x0 / 2 + M.W / 2) * k, (b.z0 / 2 + M.H / 2) * k, (b.x1 - b.x0) / 2 * k, (b.z1 - b.z0) / 2 * k);
  g.globalAlpha = haut ? .42 : 1; for (let r = 0; r < M.H; r++) for (let q = 0; q < M.W; q++) { const h = M.grid[r][q]; if (h === '#' || h === 'b') continue; g.fillStyle = h === '1' ? '#d6ebe7' : h === '~' ? '#f0788c' : h === 't' ? '#5f8f96' : '<>^v'.includes(h) ? '#b9d6d2' : '#93b9b8'; g.fillRect(q * k, r * k, k + .5, k + .5); }
  g.globalAlpha = 1; if (M.etage) { g.fillStyle = haut ? '#e6f3f0' : '#e6f3f03a'; for (const b of M.boxes) if (b.kind === 'deck' || (b.kind === 'stone' && b.y1 === ETAGE && b.y0 < 0)) rect(b); g.fillStyle = '#d6ebe7'; for (const b of M.boxes) if (b.kind === 'stone' && b.y0 === 0 && M.H === 40) { g.globalAlpha = .25; rect(b); } g.globalAlpha = 1; for (const q of M.perches) { g.fillStyle = '#4aa9dc'; g.fillRect((q.x / 2 + M.W / 2 - .7) * k, (q.z / 2 + M.H / 2 - .7) * k, 1.4 * k, 1.4 * k); } }
  g.fillStyle = '#0a2a3288'; for (const b of M.boxes) if ((b.kind === 'crate' || b.kind === 'low' || b.kind === 'hidden') && (b.y0 > 3) === (haut && M.etage) && b.y0 < 5) rect(b); return c;
}
function radar(p) {
  plan ||= [radarBase(false), M.etage ? radarBase(true) : null]; const haut = M.etage && p.y > 2.4; const c = $('radar'), g = c.getContext('2d'), w = c.width, z = 6.2, k = 12 / M.CELL, yaw = cam.rotation.y; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, w); g.save(); g.beginPath(); g.arc(w / 2, w / 2, w / 2 - 6, 0, 7); g.fillStyle = '#0a2a32c8'; g.fill(); g.clip();
  g.translate(w / 2, w / 2); g.rotate(yaw); g.scale(z / k, z / k); const px = cam.position.x, pz = cam.position.z, X = x => (x - px) * k, Z = q => (q - pz) * k; g.drawImage(plan[haut ? 1 : 0], X(M.wx(0)), Z(M.wz(0)));
  const up = (x, q, f) => { let a = X(x), b = Z(q); const d = Math.hypot(a, b), m = (w / 2 - 26) * k / z; if (d > m) { a *= m / d; b *= m / d; } g.save(); g.translate(a, b); g.rotate(-yaw); g.scale(k / z, k / z); f(); g.restore(); };
  for (const [n, s] of Object.entries(M.sites)) up(s.x, s.z, () => { g.fillStyle = '#b8233f'; g.font = '800 44px "Big Shoulders Stencil",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(n, 0, 2); });
  for (const q of S.players) { if (!q.alive || q === p) continue; const ally = q.team === p.team; if (!ally && (q.spotted < S.time || q.cloak)) continue; up(q.x, q.z, () => { const dy = q.y - p.y; if (Math.abs(dy) > 2) { g.globalAlpha = .75; g.fillStyle = ally ? '#ffffff' : '#ff8ea0'; g.beginPath(); const v = dy > 0 ? -1 : 1; g.moveTo(-6, v * 15); g.lineTo(6, v * 15); g.lineTo(0, v * 23); g.fill(); g.scale(.78, .78); } g.fillStyle = ally ? '#ffffff' : '#ff2f4f'; g.strokeStyle = '#0a2a32'; g.lineWidth = 3; g.beginPath(); if (ally) { g.rotate(yaw - q.yaw); g.moveTo(0, -13); g.lineTo(9, 9); g.lineTo(0, 4); g.lineTo(-9, 9); } else { g.moveTo(0, -11); g.lineTo(11, 0); g.lineTo(0, 11); g.lineTo(-11, 0); } g.closePath(); g.stroke(); g.fill(); }); }
  const b = S.bomb; if (b && (b.state === 'planted' || p.team === 'contre') && b.state !== 'defused' && b.carrier !== p) up(b.x, b.z, () => { g.fillStyle = '#f2b84f'; g.strokeStyle = '#0a2a32'; g.lineWidth = 3; g.fillRect(-8, -6, 16, 12); g.strokeRect(-8, -6, 16, 12); });
  g.restore(); g.save(); g.translate(w / 2, w / 2); g.fillStyle = '#f2b84f'; g.strokeStyle = '#0a2a32'; g.lineWidth = 4; g.beginPath(); g.moveTo(0, -17); g.lineTo(12, 12); g.lineTo(0, 5); g.lineTo(-12, 12); g.closePath(); g.stroke(); g.fill(); g.restore();
}
function board(target, over) {
  const row = p => `<tr class="${net && !p.human ? 'bot ' : ''}${p === S.you ? 'moi' : ''} ${p.alive || over ? '' : 'mort'}"><td>${esc(p.name)}${net && !p.human ? ' <span class="rc">bot</span>' : ''}${p.race ? ` <span class="rc">${title(p)}${rang(p)}</span>` : ''}</td><td>${p.kills}</td><td>${p.deaths}</td><td>${Math.round(p.damage)}</td><td>${S.mode === 'charge' && p.team === S.you.team ? money(p.money) : ''}</td></tr>`;
  target.innerHTML = `<table class="tab"><thead><tr><th>Joueur</th><th>Élim.</th><th>Morts</th><th>Dégâts (manche)</th><th>Argent</th></tr></thead>${['garde', 'contre'].map(tm => `<tbody class="${tm === 'garde' ? '' : 'kb'}"><tr class="e"><th colspan="4">${TEAMS[tm]}</th><td>${S.score[tm]}</td></tr>${S.players.filter(p => p.team === tm).sort((a, b) => b.kills - a.kills || a.deaths - b.deaths).map(row).join('')}</tbody>`).join('')}</table>`;
}

/* ---------- achats ---------- */
const SHOP = [['cormoran', '1'], ['sterne', '2'], ['bernache', '3'], ['albatros', '4'], ['fregate', '5'], ['heron', '6'], ['gilet', '7'], ['he', '8'], ['flash', '9'], ['smoke', '0'], ['kit', 'K']];
function drawShop(msg = '') { const y = S.you; $('bourse').textContent = S.mode === 'melee' ? 'Tout est gratuit' : money(y.money); $('dit').textContent = msg; $('etal').innerHTML = SHOP.filter(([k]) => !(GEAR[k]?.team && GEAR[k].team !== y.team) && !(S.mode === 'melee' && (k === 'gilet' || k === 'kit' || k === 'he'))).map(([k, n]) => { const o = ARMS[k] || GEAR[k], has = !!y.inv[k] || (k === 'gilet' && y.armor >= 100) || (k === 'kit' && y.kit) || (y.nade[k] >= (k === 'flash' ? 2 : k === 'he' ? S.stock(y) : 1)); return `<button type="button" data-k="${k}" class="${has ? 'eu' : S.mode === 'charge' && y.money < o.price ? 'cher' : ''}" title="${esc(o.info)}">${ICON[k] ? `<img src="${ICON[k]}" alt="">` : ''}<b><kbd>${n}</kbd>${o.name}</b><span>${S.mode === 'melee' ? '' : has ? 'acquis' : o.price + ' $'}</span></button>`; }).join(''); }
function openBuy() { if (!playing || paused || !S.canBuy(S.you)) { if (playing && S.you.alive) announce('Trop tard pour acheter', 'Les achats se font au départ, en début de manche', 1.8); return; } buying = true; keys = {}; drawShop(); $('achat').hidden = false; document.exitPointerLock?.(); }
function closeBuy(lock) { if (!buying) return; buying = false; $('achat').hidden = true; if (lock) grab(); }
function buy(k) { const e = S.buy(S.you, k); if (S.mode === 'melee' && ARMS[k]?.slot === 1 && !e) S.you.loadout = k; drawShop(e || `${(ARMS[k] || GEAR[k]).name} : c'est à toi.`); if (e) A.play.tick(300); }
$('etal').addEventListener('click', e => { const b = e.target.closest('button'); if (b) buy(b.dataset.k); }); $('finachat').onclick = () => closeBuy(true);

/* ---------- souris, clavier ---------- */
const c = $('c'), locked = () => document.pointerLockElement === vue;
function grab() { if (touch) { free = true; return; } free = false; try { const r = vue.requestPointerLock({ unadjustedMovement: true }); r?.catch?.(() => { try { const q = vue.requestPointerLock(); q?.catch?.(() => { free = true; }); } catch { free = true; } }); } catch { free = true; } setTimeout(() => { if (!playing || paused || buying || choosing || ended || locked()) return; if (net && !grab.vu) { grab.vu = true; pause(true); } else free = true; }, 700); }
document.addEventListener('pointerlockchange', () => { if (locked()) { free = false; return; } if (playing && !buying && !choosing && !ended && !free) pause(true); });
function pause(on) { if (!playing || ended) return; paused = on; keys = {}; tab = false; pads.clear(); $('tableau').hidden = true; $('pause').hidden = !on; if (!net) A.pause(on); if (!on) grab(); }
// gelé par un Humain : la vue ne répond plus, puis suit avec retard
const traine = { y: 0, p: 0 };
function bouge(dy, dp) { view.yaw = wrap(view.yaw + dy); view.pitch = clamp(view.pitch + dp, -1.55, 1.55); }
function tourne(dy, dp) { const r = S.you.alive ? S.you.chill - S.time : 0; if (r > GEL.lent) { traine.y = traine.p = 0; return false; } if (r > 0) { traine.y += dy; traine.p += dp; } else bouge(dy, dp); return true; }
function rattrape(dt) { if (!S.you.alive || S.you.chill - S.time > GEL.lent) { traine.y = traine.p = 0; return; } const k = 1 - Math.exp(-dt * (S.you.chill > S.time ? 3.5 : 16)), a = traine.y * k, b = traine.p * k; if (!a && !b) return; traine.y -= a; traine.p -= b; if (Math.abs(traine.y) + Math.abs(traine.p) < 1e-4) traine.y = traine.p = 0; bouge(a, b); }
document.addEventListener('mousemove', e => { if (touch || !playing || paused || choosing || buying || ended || !(locked() || free)) return; const z = cam.fov / vfov(opt.fov), k = opt.sens * .022 * Math.PI / 180 * (S.you.scope || S.you.ads ? z : 1); if (Math.abs(e.movementX) > 700) return; if (!tourne(-e.movementX * k, -e.movementY * k)) return; anim.sx = clamp(anim.sx + e.movementX * .0009, -.12, .12); anim.sy = clamp(anim.sy + e.movementY * .0007, -.09, .09); });
vue.addEventListener('mousedown', e => { if (touch || !playing || paused || choosing || buying || ended) return; e.preventDefault(); if (!locked() && !free) { grab(); return; } if (!S.you.alive) { nextSpec(1); return; } if (e.button === 0) keys.fire = true; if (e.button === 2) keys.alt = true; });
addEventListener('mouseup', e => { if (e.button === 0) keys.fire = false; if (e.button === 2) keys.alt = false; }); vue.addEventListener('contextmenu', e => { if (playing) e.preventDefault(); });
vue.addEventListener('wheel', e => { if (!playing || paused || buying || ended) return; e.preventDefault(); const y = S.you, l = slots(y).map(s => s[1]), i = l.indexOf(y.cur); if (l.length > 1) y.cmd.sel = l[(i + (e.deltaY > 0 ? 1 : -1) + l.length) % l.length]; }, { passive: false });
addEventListener('blur', () => { keys = {}; });
addEventListener('keydown', e => {
  if (!playing) return; const k = e.code; if (k === 'KeyW' && e.key.length === 1) { const z = e.key.toLowerCase() === 'z'; if (z !== azerty && 'zw'.includes(e.key.toLowerCase())) { azerty = z; help(); } }
  if (ended) return; if (choosing) { if (k === 'KeyN' || k === 'Escape') { e.preventDefault(); closeRaces(); } return; } if (buying) { const f = SHOP.find(s => 'Digit' + s[1] === k || 'Numpad' + s[1] === k || 'Key' + s[1] === k); if (f) { buy(f[0]); e.preventDefault(); } if (k === 'KeyB' || k === 'Escape') { closeBuy(true); e.preventDefault(); } return; }
  if (k === 'Escape' && free) { pause(!paused); return; } if (paused) return; e.preventDefault(); if (e.repeat) return; keys[k] = true; const y = S.you;
  if (k === 'Tab') { tab = true; return; } if (k === 'KeyB') { openBuy(); return; } if (k === 'KeyN' && S.races) { openRaces(true); return; } if (k === 'KeyF' && y.alive) y.cmd.ult = true; if (!y.alive) { if (k === 'Space') nextSpec(1); return; }
  if (k === 'Digit1') y.cmd.sel = S.slotOf(y, 1); if (k === 'Digit2') y.cmd.sel = S.slotOf(y, 2); if (k === 'Digit3') y.cmd.sel = 'couteau'; if (k === 'Digit4') { const n = nadeNames.filter(q => y.nade[q]); if (n.length) y.cmd.sel = n[(n.indexOf(y.cur) + 1) % n.length]; } if (k === 'Digit5') y.cmd.sel = 'bombe'; if (k === 'KeyQ') y.cmd.sel = y.inv[y.last] ? y.last : S.best(y); if (k === 'KeyG') y.cmd.drop = true; if (k === 'KeyE') y.cmd.pick = true;
});
addEventListener('keyup', e => { keys[e.code] = false; if (e.code === 'Tab') tab = false; });
function nextSpec(d) { const l = S.alive(S.you.team).filter(p => p !== S.you); if (!l.length) { spec = null; return; } spec = l[(l.indexOf(spec) + d + l.length) % l.length]; }
let aimOn = false, aimWas = false, aimGun = '';
function command() { rattrape(1 / 64); const y = S.you, c = y.cmd; if (!y.alive) { aimOn = false; return; } if (aimGun !== y.cur) { aimGun = y.cur; aimOn = false; } if (keys.alt && !aimWas) aimOn = !aimOn; aimWas = !!keys.alt; y.yaw = view.yaw; y.pitch = view.pitch; const on = !buying && !choosing; c.f = on ? (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) : 0; c.s = on ? (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) : 0; c.jump = !!keys.Space; c.crouch = !!(keys.KeyC || (azerty && keys.ControlLeft)); c.walk = !!keys.ShiftLeft; c.fire = !!keys.fire; if (touch) { c.f = on ? pads.y : 0; c.s = on ? pads.x : 0; if (pads.mag && pads.mag < .5) c.walk = true; if (autoFire) c.fire = ARMS[y.cur]?.auto || !y.held; }
  c.alt = (touch || opt.visee === 'basculer') && (ARMS[y.cur]?.ads || ARMS[y.cur]?.scope) ? aimOn : !!keys.alt; c.reload = !!keys.KeyR; c.use = !!keys.KeyE; }

/* ---------- manette tactile ---------- */
let autoFire = false, slowK = 1; const late = new Set();   // un appui très bref compte quand même : il est relâché après un pas de jeu
const pads = createTouch(stage, $('tactile'), {
  active: () => playing && !paused && !buying && !choosing && !ended,
  look(dx, dy) { if (!S?.you.alive) return; const k = opt.tsens * .0056 * (cam.fov / vfov(opt.fov)) * slowK; if (!tourne(-dx * k, -dy * k * .85)) return; anim.sx = clamp(anim.sx + dx * .0012, -.12, .12); anim.sy = clamp(anim.sy + dy * .0009, -.09, .09); },
  press(b, on) { if (b === 'board') { tab = on; return; } const k = { fire: 'fire', fire2: 'fire', alt: 'alt', jump: 'Space', reload: 'KeyR', use: 'KeyE' }[b]; if (on) { keys[k] = true; late.delete(k); if (b === 'use') S.you.cmd.pick = true; } else late.add(k); },
  tap(b) {
    const y = S.you, l = slots(y); if (b === 'pause') { pause(true); return; } if (b === 'next') { nextSpec(1); return; } if (!y.alive) return;
    if (b === 'crouch') keys.KeyC = !keys.KeyC; if (b === 'buy') openBuy(); if (b === 'ult') y.cmd.ult = true;
    if (b === 'nade') { const n = nadeNames.filter(q => y.nade[q]); if (n.length) y.cmd.sel = n[(n.indexOf(y.cur) + 1) % n.length]; }
    if (b === 'arme') { const n = l.filter(s => s[0] !== 4).map(s => s[1]), i = n.indexOf(y.cur); y.cmd.sel = i < 0 ? S.best(y) : n[(i + 1) % n.length]; }
  },
});
function pad() {      // état des boutons
  const y = S.you, B = pads.btn, b = S.bomb, a = ARMS[y.cur], inv = y.inv[y.cur], sh = (k, on) => { if (B[k].hidden === on) B[k].hidden = !on; }, tx = (e, v) => { if (e.textContent !== v) e.textContent = v; }, live = y.alive;
  for (const k of ['fire', 'fire2', 'alt', 'jump', 'crouch', 'reload', 'arme']) sh(k, live); sh('nade', live && nadeNames.some(n => y.nade[n])); sh('ult', live && !!S.races); sh('next', !live && S.mode === 'charge' && !!spec); sh('buy', live && S.canBuy(y) && (S.phase === 'freeze' || S.mode === 'charge' ? S.phase === 'freeze' || !S.slotOf(y, 1) : S.time < (y.born || 0) + 4));
  let u = ''; if (live && b && S.phase === 'live') { if (b.carrier === y && M.inSite(y)) u = 'Poser la charge'; else if (b.state === 'planted' && y.team === 'garde' && Math.hypot(b.x - y.x, b.z - y.z) < 1.5 && Math.abs(b.y - y.y) < 1.2) u = 'Désamorcer'; } if (!u && live) { const d = S.drops.find(d => Math.hypot(d.x - y.x, d.z - y.z) < 1.6 && Math.abs(d.y - y.y) < 1.2); if (d) u = `Prendre ${ARMS[d.k].name}`; } if (!u && keys.KeyE && !B.use.classList.contains('app')) keys.KeyE = false; if (y.act && !u) u = 'Maintiens'; sh('use', !!u); if (u) tx(B.use, u);
  B.crouch.classList.toggle('actif', !!keys.KeyC); B.alt.classList.toggle('actif', y.ads > .3 || !!y.scope); B.nade.classList.toggle('actif', nadeNames.includes(y.cur));
  const src = ICON[y.cur] || ICON.couteau, im = B.arme.firstElementChild; if (im.src !== src) im.src = src; tx(B.arme.lastElementChild, inv && a?.clip ? `${inv.clip} / ${inv.res}` : nadeNames.includes(y.cur) ? `× ${y.nade[y.cur]}` : '');
  if (S.races) { const left = Math.max(0, y.ultAt - S.time); if (B.ult.dataset.r !== y.race) { B.ult.dataset.r = y.race; B.ult.firstElementChild.innerHTML = glyph(y.race); B.ult.style.setProperty('--c', RACES[y.race].color); } tx(B.ult.lastElementChild, left > 0 ? String(Math.ceil(left)) : ''); B.ult.classList.toggle('pret', left <= 0); }
}
function assist(dt) {     // au pouce : le viseur ralentit sur un ennemi visible et s'en rapproche doucement
  slowK = 1; autoFire = false; const y = S.you, a = ARMS[y.cur]; if (!y.alive || !a || a.melee || S.phase === 'freeze') return; let best = null, ba = .13, by = 0, bp = 0, bd = 0; const e = S.eye(y);
  for (const q of S.enemies(y)) { const dx = q.x - y.x, dz = q.z - y.z, d = Math.hypot(dx, dz); if (d > 48) continue; const yw = wrap(Math.atan2(-dx, -dz) - view.yaw - y.punchY), pt = Math.atan2(q.y + 1.28 - q.crouch * .42 - e, d) - view.pitch - y.punchP, g = Math.hypot(yw, pt); if (g < ba && S.sees(y, q)) { best = q; ba = g; by = yw; bp = pt; bd = d; } }
  if (!best) return; const on = ba < .3 / bd;
  if (opt.assiste === 'oui' && !(y.chill > S.time)) { slowK = ba < .07 ? .55 : .8; if (pads.looking || pads.mag > .2 || keys.fire) { const k = 1 - Math.exp(-dt * (keys.fire || y.ads ? 4.2 : 2)); view.yaw = wrap(view.yaw + by * k); view.pitch = clamp(view.pitch + bp * k * .7, -1.5, 1.5); } }
  if (opt.auto === 'oui' && on && bd < (a.pellets ? 11 : 42) && (!a.scope || y.scope)) autoFire = true;
}
const reorient = () => { orient(stage, pads); size(); }; for (const t of ['resize', 'orientationchange']) addEventListener(t, reorient); document.addEventListener('fullscreenchange', reorient);
function enter() { stage.classList.add('joue'); $('accueil').hidden = true; if (touch) { document.documentElement.classList.add('enjeu'); stage.dataset.y = scrollY; } reorient(); }
function leave() { stage.classList.remove('joue'); $('accueil').hidden = false; document.documentElement.classList.remove('enjeu'); if (touch) { leaveLandscape(); scrollTo(0, 0); } reorient(); }

/* ---------- parties ---------- */
function cleanup() { for (const b of bodies.values()) scene.remove(b.g); bodies.clear(); for (const m of [...drops.values(), ...flying.values()]) scene.remove(m); drops.clear(); flying.clear(); fx.clear(); feed.length = radio.length = 0; dmgs = []; sang = noise = 0; sacKey = ''; txt = {}; if (held) { vm.remove(held.g); held = null; } }
function attract() { cleanup(); playing = false; montrer('halle'); S = createSim({ human: false, level: 'normal', target: 99, races: { xp: xpFor(12) }, seed: 11 + (Math.random() * 1e6 | 0) }); for (let i = 0; i < 64 * 9; i++) { S.tick(); } S.events.length = 0; }
let conf = null, choosing = false, pick = opt.race, base = 'charge';
/* ---------- choix de la race ---------- */
const startLevel = () => document.querySelector('input[name=niv]:checked').value;
const val = n => document.querySelector(`input[name=${n}]:checked`)?.value;
// essai libre : un niveau au choix, sans toucher à la progression
const ESSAIS = { moi: 0, 1: 0, 12: xpFor(12), 25: xpFor(25), sup: xpFor(25, true), 50: xpFor(50), 75: xpFor(75), 100: xpFor(100), fin: xpFor(0, true, true) };
const xpSolo = r => opt.essai === 'moi' ? store[r] || 0 : ESSAIS[opt.essai] ?? 0;
const solo = () => !(playing ? net : pending?.net), modeJeu = () => playing ? S.palier : val('pal') || 'facile';
const xpDe = r => { if (playing) return conf.races.keep ? store[r] || 0 : S.prog.xp; if (solo()) return xpSolo(r); const v = !pending.creer ? (salonInfo?.niv || 'moi') : startLevel(); return v === 'moi' ? (invite() ? 0 : store[r] || 0) : xpFor(v === 'sup' ? MAX : +v, v === 'sup'); };
const preview = r => brider(xpDe(r), solo() ? modeJeu() : null);
const ouverte = r => !solo() || !playing || !S.palier || xpDe(r) >= MODES[S.palier].min;      // en pleine partie, une race trop faible pour le mode reste fermée
/* contre des bots : modes par niveau et stats à renforcer */
function modesPour(garde) { const xp = xpSolo(pick), haut = modeFor(xp), v = garde && xp >= MODES[val('pal')]?.min ? val('pal') : haut; for (const k in MODES) { const i = $('p_' + k); i.disabled = xp < MODES[k].min; i.checked = k === v; } }
function drawSolo() {
  const bots = solo() && !playing; $('versbots').hidden = playing || solo(); $('fsolo').hidden = $('fpal').hidden = !bots; $('dons').hidden = true; if (!bots) { if (!playing) $('rdit').textContent = invite() ? 'Invité : tu pars du niveau 1 et rien n\'est gardé. Connecte-toi avec Discord pour garder tes niveaux.' : 'En ligne, on monte jusqu\'à la forme suprême.'; return; }
  const xp = xpSolo(pick), m = modeJeu(), l = brider(xp, m), n = places(l), b = bonus(l), pris = (opt.dons[pick]?.length || !n ? opt.dons[pick] || [] : opt.dons[pick] = choix(pick, l, [])).slice(0, n);
  $('rdit').textContent = xp >= MODES[m].max && (suivant(m) || xp > MODES[m].max) ? `Mode déjà terminé : tu joues au niveau ${MODES[m].a}, sans gagner d'expérience.` : opt.essai !== 'moi' ? 'Essai libre : ta progression ne bouge pas.' : '';
  if (!n) return; $('dons').hidden = false; $('dlab').textContent = `Vie ${VIE[l.pal]}. ${pris.length < n ? `Encore ${n - pris.length} stat${n - pris.length > 1 ? 's' : ''} à choisir` : n > 1 ? `Tes ${n} stats renforcées` : 'Ta stat renforcée'}`;
  $('dliste').innerHTML = Object.entries(STATS[pick]).map(([k, t]) => { const i = pris.indexOf(k); return `<button type="button" data-d="${k}" aria-pressed="${i >= 0}">${t.nom}${i >= 0 ? `<b>${b[i] ? `+${b[i]} %` : `dès le niveau ${30 + 25 * i > 100 ? 100 : 30 + 25 * i}`}</b>` : ''}</button>`; }).join('');
}
// ce qu'il reste à gagner avant la prochaine étape, écrit sur chaque carte
const nb = n => Math.ceil(n).toLocaleString('fr-FR');
function objectif(xp, m) {
  const l = level(xp); if (m === 'facile' && l.sup) return ['Forme suprême gagnée, active en mode normal', 1]; if (!m && l.sup) return ['Forme suprême atteinte', 1]; if (m && xp >= MODES[m].max) return [suivant(m) ? `Terminé, continue en mode ${MODES[suivant(m)].nom.toLowerCase()}` : 'Tout est débloqué', 1];
  return [`Encore ${nb(l.reste)} exp. avant ${l.lvl === MAX && !l.sup ? 'la forme suprême' : l.lvl === 100 ? 'le palier final' : `le niveau ${l.lvl + 1}`}`, l.part];
}
const redessine = garde => { if (!playing && solo()) modesPour(garde); drawRaces(); drawSolo(); };
let prete = 0; function preparer() { const b = $('entrer'); if (mondes.halle) { b.disabled = false; return; } b.disabled = true; const dit = k => { b.textContent = `Préparation de la carte, ${Math.round(k * 100)} %`; }; dit(prete); charger('halle', k => { prete = k; if (b.disabled) dit(k); }).then(() => { b.disabled = false; b.textContent = 'Entrer dans la partie'; }).catch(e => { console.error(e); b.textContent = 'Carte indisponible, recharge la page'; }); }
function drawRaces() { $('races4').innerHTML = Object.entries(RACES).map(([k, r]) => { const l = preview(k), p = powers(k, l.lvl, l.sup, l, opt.dons[k]), ok = ouverte(k); return `<button type="button" ${ok ? '' : 'disabled '}data-r="${k}" class="${k === pick ? 'eu' : ''}" aria-pressed="${k === pick}" style="--c:${r.color}"><img src="${ICON['r_' + k]}" alt=""><h3>${l.sup ? r.sup : r.name}</h3><em>${!ok ? `Niveau ${level(xpDe(k)).lvl}, trop bas pour ce mode` : !l.sup || l.lvl > MAX ? `Niveau ${l.lvl}${l.pal ? `, ${nomPalier(l.pal).toLowerCase()}` : ''}` : 'Forme suprême'}</em>${ok ? (([t, a]) => `<div class="obj"><i style="width:${a * 100}%"></i></div><small>${t}</small>`)(objectif(xpDe(k), solo() ? modeJeu() : null)) : ''}<p class="pas"><b>Passif : ${r.passif[0]}.</b> ${r.passif[1](p)}</p>${r.list(p).map(([a, b]) => `<p><b>${a}.</b> ${b}</p>`).join('')}<p><b>${r.ult[0]}${touch ? '' : ` (${K('KeyF')})`}.</b> ${r.ult[1](p)} Toutes les ${Math.round(p.cd)} s.</p></button>`; }).join(''); }
function openRaces(inGame) { choosing = true; keys = {}; if (inGame) pick = S.prog.next || S.prog.race; const lien = pending?.net && copain && !pending.creer; $('avant').hidden = !!inGame || !!lien; $('fniv').hidden = !pending?.net || !pending.creer; $('essai').value = opt.essai in ESSAIS ? opt.essai : (opt.essai = 'moi'); $('rtitre').textContent = inGame ? 'Changer de race' : 'Choisis ta race'; $('entrer').textContent = inGame ? 'Valider' : 'Entrer dans la partie'; $('rdit').textContent = inGame ? (S.phase === 'freeze' ? 'Le changement est immédiat.' : 'Le changement se fera à ta prochaine vie.') : ''; redessine(false); $('races').hidden = false; if (!inGame) preparer(); document.exitPointerLock?.(); pads.clear(); }
function closeRaces(ok) { choosing = false; $('races').hidden = true; if (!playing) { if (touch) leave(); return; } if (ok && net) { if (pick !== (S.prog.next || S.prog.race)) S.pickRace(pick); } else if (ok && pick !== S.prog.race) { if (conf.races.keep) saveXp(); S.pickRace(pick); if (S.prog.race === pick && conf.races.keep) swapXp(); } opt.race = pick; save(); grab(); }
function swapXp() { S.forceXp(store[S.prog.race] || 0); }
$('races4').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; pick = b.dataset.r; A.wake(); A.play.tick(700); redessine(false); });
$('dliste').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const n = places(brider(xpSolo(pick), modeJeu())), l = (opt.dons[pick] || []).slice(0, n), k = b.dataset.d, i = l.indexOf(k); if (i >= 0) l.splice(i, 1); else if (l.length < n) l.push(k); else l[n - 1] = k; if (!l.length) l.push(k); opt.dons[pick] = l; if (compte.connecte) { clearTimeout(donsT); donsT = setTimeout(() => envoi('dons', { dons: opt.dons }).catch(() => {}), 900); } save(); A.wake(); A.play.tick(850); drawRaces(); drawSolo(); });
$('versbots').onclick = () => { opt.avec = 'bots'; save(); $('a2').checked = true; accueil(); pending = { mode: 'races', team: val('team') || 'garde', level: 'facile' }; openRaces(false); };      // des parties en ligne aux modes par niveau
$('avant').addEventListener('change', e => { if (e.target.id === 'essai') { opt.essai = e.target.value; save(); redessine(false); } else redessine(true); }); $('annuler').onclick = () => closeRaces(false);
$('entrer').onclick = async () => { if (playing) { closeRaces(true); return; } const v = startLevel(), keep = opt.essai === 'moi'; opt.race = pick; save(); choosing = false; $('races').hidden = true; if (pending.net) { online({ ...pending, mode: document.querySelector('input[name=base]:checked').value, races: true, niv: v }); return; } const m = modeJeu(); start({ ...pending, level: m, mode: val('base'), races: { race: pick, xp: xpSolo(pick), keep, palier: m, dons: opt.dons } }); await full(); grab(); };
let pending = null, donsT = 0;
function begin(sim, o) {
  montrer(mapFor(o.races));
  conf = o; cleanup(); A.wake(); A.pause(false); A.setVolume(opt.vol); S = sim; S.recoil = net ? 1 : opt.recul; playing = true; paused = buying = ended = free = choosing = false; stage.classList.toggle('enligne', !!net); $('changer').hidden = !o.races; procs.length = 0; drawProcs(); acc = 0; keys = {};
  for (const i of ['tableau', 'pause', 'achat', 'races', 'attente']) $(i).hidden = true; $('hud').hidden = false; $('tactile').hidden = !touch; pads.clear(); enter(); view.yaw = S.you.yaw; view.pitch = 0;
}
function start(o) {
  const sim = createSim({ ...o, target: o.mode === 'melee' ? (o.races ? 100 : 40) : 8 }); if (o.races?.keep) sim.prog.store = { ...store }; begin(sim, o); if (o.mode === 'melee') { S.you.loadout = 'fregate'; S.give(S.you, 'fregate'); S.you.armor = 100; S.select(S.you, 'fregate'); }
}

/* ---------- en ligne ---------- */
let salonInfo = null, essais = 0, demande = null;
const lienSalon = () => `${location.origin}${location.pathname}?salon=${net?.code || copain}`;
const attente = m => { $('attente').hidden = !m; if (m) $('attmsg').textContent = m; };
function online(o) {      // o : { mode, races, race, creer, niv, level, salon }
  demande = { nom: opt.nom, race: opt.race, store, ...o }; essais = 0; A.wake(); if (!stage.classList.contains('joue')) { enter(); full(); } attente('Connexion à la partie'); ouvrirLigne();
}
function ouvrirLigne() {
  net?.leave(); const n = connect({
    url: `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/jeu`, hello: { ...demande, store },
    onRoom(m, sim) { const id = mapFor(m.races); if (!mondes[id]) { attente('Préparation de la carte'); charger(id).then(() => { if (!n.closed) this.onRoom(m, sim); }).catch(() => sortirLigne('La carte n\'a pas pu être préparée. Recharge la page.')); return; } essais = 0; const suite = playing && net === n && net.vu; net = n; n.vu = true; copain = m.code; salonInfo = { mode: m.mode, races: m.races, niv: m.niv }; $('invit').textContent = `Tu étais dans le salon ${m.code}.`; demande.salon = m.code; demande.creer = false; try { history.replaceState(null, '', `?salon=${m.code}`); } catch { /* sans importance */ } $('lien').value = lienSalon(); $('codesalon').textContent = m.code; begin(sim, { mode: m.mode, races: m.races ? { keep: m.niv === 'moi' && !invite() } : null, net: true }); if (m.races) opt.race = sim.prog.race; if (!suite || !locked()) grab(); announce(`Salon ${m.code}`, S.you.team === 'garde' ? 'Tu joues dans la Garde' : 'Tu joues à la Contrebande', 3.5); },
    onInfo(m) { if (buying) { drawShop(m); A.play.tick(300); } else announce(m, '', 2.6); },
    onError(m, ferme) { sortirLigne(m); if (ferme) oublier(); },
    onClose(why) { if (net !== n && net) return; if (why) { sortirLigne(why); return; } if (++essais > 5) { sortirLigne('La connexion au serveur a été perdue.'); return; } attente('Connexion perdue, nouvel essai'); setTimeout(ouvrirLigne, 700 * essais); },
  }); net ||= n; if (essais) net = n;
}
function sortirLigne(m) { attente(''); if (playing) quit(); else { net = null; leave(); } $('note').textContent = m; refreshEtat(); }
function oublier() { copain = ''; salonInfo = null; try { history.replaceState(null, '', location.pathname); } catch { /* sans importance */ } accueil(); }
function accueil() {      // adapte le formulaire : en ligne ou contre des bots, avec ou sans lien d'invitation
  drawCompte();
  const f = $('accueil'); f.dataset.avec = serveur ? opt.avec : 'bots'; f.classList.toggle('invite', !!copain && opt.avec === 'ligne'); const joins = serveur && opt.avec === 'ligne' && copain; $('creer').textContent = joins ? 'Jouer ailleurs' : 'Créer un salon privé'; if (!$('go').disabled) $('golab').textContent = joins ? `Rejoindre ${copain}` : 'Jouer';
}
async function refreshEtat() { if (!serveur) return; try { const e = await (await fetch('api/etat', { cache: 'no-store' })).json(); $('monde').textContent = e.joueurs ? `${e.joueurs} joueur${e.joueurs > 1 ? 's' : ''} en ligne, ${e.salons} partie${e.salons > 1 ? 's' : ''} en cours. Les places vides sont prises par des bots.` : 'Personne en ligne pour l\'instant : ouvre la partie, des bots t\'attendent.'; } catch { $('monde').textContent = 'Serveur injoignable pour le moment.'; } }
if (serveur) {
  document.documentElement.classList.add('serveur'); const q = new URLSearchParams(location.search).get('salon')?.toUpperCase().match(/^[A-Z0-9]{4}(-\d+)?$/)?.[0]; $('nom').value = opt.nom; $(opt.avec === 'ligne' ? 'a1' : 'a2').checked = true;
  $('nom').addEventListener('input', e => { opt.nom = e.target.value.trim(); save(); }); for (const i of ['a1', 'a2']) $(i).addEventListener('change', e => { opt.avec = e.target.value; save(); accueil(); });
  if (q) { copain = q; opt.avec = 'ligne'; $('a1').checked = true; fetch(`api/salon/${q}`, { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(i => { salonInfo = i; if (!i) { oublier(); $('note').textContent = `Le salon ${q} est fermé. Lance une partie ou crée un nouveau salon.`; } else { $('invit').textContent = `On t'attend dans le salon ${q} : ${i.races ? 'guerre des races, ' : ''}${i.mode === 'melee' ? 'mêlée' : 'pose de charge'}, ${i.joueurs} joueur${i.joueurs > 1 ? 's' : ''} sur ${i.places}.`; accueil(); } }).catch(() => {}); }
  comptePret = chargerCompte(); setInterval(() => pousser(), 20000); addEventListener('pagehide', () => pousser(true)); $('cout').onclick = async () => { await pousser(); try { await envoi('sortir'); } catch { /* le cookie expirera */ } location.reload(); };
  $('effacer').onclick = async e => { const b = e.target; if (!b.dataset.sur) { b.dataset.sur = '1'; b.textContent = 'Confirmer : tout effacer pour toujours'; setTimeout(() => { delete b.dataset.sur; b.textContent = 'Supprimer mon compte'; }, 6000); return; } try { gains = {}; await envoi('effacer'); location.reload(); } catch (x) { b.textContent = x.message; } };
  { const p = new URLSearchParams(location.search), m = { refuse: 'Connexion annulée. Tu peux jouer en invité.', expire: 'La connexion a expiré. Réessaie.', erreur: 'La connexion avec Discord n\'a pas abouti. Réessaie dans un instant.', banni: 'Ce compte n\'a plus accès au jeu avec sauvegarde.', recent: 'Ce compte Discord est trop récent.' }[p.get('compte')]; if (p.has('compte')) { p.delete('compte'); try { history.replaceState(null, '', location.pathname + (p.size ? `?${p}` : '')); } catch { /* sans importance */ } if (m) avis = m; } }
  accueil(); refreshEtat(); setInterval(() => { if (!playing && !document.hidden) refreshEtat(); }, 15000);
  $('creer').onclick = () => { if (!$('accueil').reportValidity()) return; if (copain) { oublier(); return; } lancer(true); };
  $('copier').onclick = async () => { const l = lienSalon(); if (touch && navigator.share) { try { await navigator.share({ title: 'Shooter WCS', text: 'Rejoins ma partie', url: l }); return; } catch (e) { if (e.name === 'AbortError') return; } } try { await navigator.clipboard.writeText(l); $('copier').textContent = 'Lien copié'; } catch { $('lien').select(); $('copier').textContent = 'Sélectionné : copie-le'; } setTimeout(() => { $('copier').textContent = 'Inviter'; }, 2000); };
  $('camp').onclick = () => { net?.say({ t: 'camp' }); pause(false); };
}
function lancer(creer) {
  const f = new FormData($('accueil')), m = f.get('mode'), i = copain && salonInfo, races = i ? i.races : m === 'races', o = { net: true, creer, salon: copain && !creer ? copain : undefined, mode: i ? i.mode : m === 'melee' ? 'melee' : 'charge', races, level: 'normal' }; $('note').textContent = '';
  if (races) { pending = o; A.wake(); if (touch) { enter(); full(); } openRaces(false); } else online(o);
}
function quit() { if (compte.connecte) { if (net) setTimeout(() => { if (!playing) chargerCompte(); }, 1500); else pousser(); } if (net) { const n = net; net = null; n.leave(); } stage.classList.remove('enligne'); playing = false; ended = false; document.exitPointerLock?.(); if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {}); A.pause(true); choosing = false; for (const i of ['hud', 'tableau', 'pause', 'achat', 'races', 'attente']) $(i).hidden = true; $('tactile').hidden = true; leave(); attract(); size(); if (serveur) { accueil(); refreshEtat(); } }
const aFini = () => { const m = S.palier; return m && S.prog.xp >= MODES[m].max ? suivant(m) : null; };      // mode suivant, s'il vient de s'ouvrir
function endMatch(win) {
  if (compte.connecte && !net) pousser(); ended = true; const y = S.you; if (!net) document.exitPointerLock?.(); $('tsuite').hidden = !net; $('ttitre').textContent = win === y.team ? 'Victoire' : 'Défaite'; $('tscore').textContent = `${S.score.garde} à ${S.score.contre}`; board($('tcorps'), true); $('tfin').hidden = !!net; { const n = !net && S.races && aFini(); $('rejouer').textContent = n ? `Passer en mode ${MODES[n].nom.toLowerCase()}` : 'Rejouer'; $('stats').hidden = !S.races; } $('tableau').hidden = false; if (!net) $('rejouer').focus(); }
async function full() { if (touch) { await landscape(); reorient(); return; } try { await stage.requestFullscreen({ navigationUI: 'hide' }); } catch { /* refusé : on joue dans la page */ } }
$('accueil').addEventListener('submit', async e => { e.preventDefault(); if (serveur && opt.avec === 'ligne') { lancer(false); return; } const f = new FormData(e.target); const o = { mode: f.get('mode'), team: f.get('team'), level: f.get('level') }; if (o.mode === 'races') { pending = o; A.wake(); if (touch) { enter(); full(); } openRaces(false); return; } if (!mondes.salins) { enter(); full(); attente('Préparation de la carte'); try { await charger('salins'); } catch { attente(''); leave(); $('note').textContent = 'La carte n\'a pas pu être préparée. Recharge la page.'; return; } } start(o); await full(); grab(); });
for (const i of ['m1', 'm2']) $(i).addEventListener('change', () => { charger('salins').catch(() => {}); });      // la carte des modes classiques se prépare dès qu'on les choisit
$('rejouer').onclick = () => { if (conf.races) { conf.races.race = S.prog.race; conf.races.xp = S.prog.xp; const n = aFini(); if (n) conf.level = conf.races.palier = n; } start(conf); grab(); }; $('stats').onclick = () => { const o = conf; quit(); pending = { mode: 'races', team: o.team, level: o.level }; if (touch) { enter(); full(); } openRaces(false); }; $('retour').onclick = quit; $('quitter').onclick = quit; $('changer').onclick = () => { $('pause').hidden = true; paused = false; if (!net) A.pause(false); openRaces(true); }; $('reprendre').onclick = () => pause(false); $('plein').onclick = () => document.fullscreenElement ? document.exitFullscreen() : full();
const vfov = h => 2 * Math.atan(Math.tan(h * Math.PI / 360) * .75) * 180 / Math.PI;   // réglage 4:3 comme sur les anciens FPS
const lab = () => { $('vtsens').textContent = Math.round(opt.tsens * 100) + ' %'; $('vsens').textContent = (+opt.sens).toFixed(2).replace('.', ','); $('vfov').textContent = opt.fov + '°'; $('vvol').textContent = Math.round(opt.vol * 100) + ' %'; $('vrecul').textContent = opt.recul ? Math.round(opt.recul * 100) + ' %' : 'aucun'; };
for (const k of ['sens', 'tsens', 'fov', 'vol', 'recul', 'visee', 'assiste', 'auto', 'qual']) { $(k).value = opt[k]; $(k).addEventListener('input', e => { opt[k] = ['qual', 'visee', 'assiste', 'auto'].includes(k) ? e.target.value : +e.target.value; if (k === 'vol') A.setVolume(opt.vol); if (k === 'qual') quality(); if (S && !net) S.recoil = opt.recul; lab(); save(); }); } lab();

/* ---------- caméra ---------- */
// accueil : une suite de plans fixes ou lents, entrecoupés de plans qui suivent un bot
const v1 = new T.Vector3(), v2 = new T.Vector3(), mm = new T.Matrix4();
const SHOTS = [[-14, 7.5, 16, -11, 6.9, 13, 0, 2, -4], 'garde', [6, 6.5, -14, 3, 6.1, -14, -14, 2, 0], 'contre', [20, 9, -20, 17, 8.2, -17, 0, 2, 0]]; let shot = 0, shotT = 0, star = null;
function attractCam(dt) {
  shotT += dt / 8; const q = SHOTS[shot % SHOTS.length], follow = typeof q === 'string';
  if (follow && (!star || !star.alive || star.team !== q)) star = S.alive(q)[(Math.random() * 5) | 0] || null;
  if (shotT > 1 || (follow && (!star || S.phase !== 'live'))) { shot++; shotT = 0; star = null; if (follow) return attractCam(0); }
  if (follow) { const y = star.yaw, fresh = shotT < .02; v1.set(star.x, star.y + 1.75, star.z); const dx = Math.sin(y + .32), dz = Math.cos(y + .32), h = M.ray(v1.x, v1.y, v1.z, dx, .12, dz, 2.7), d = (h ? h.t : 2.7) - .25; v2.set(v1.x + dx * d, v1.y + .12 * d, v1.z + dz * d); cam.position.lerp(v2, fresh ? 1 : Math.min(1, dt * 7)); v2.set(star.x - Math.sin(y) * 9, star.y + 1.3, star.z - Math.cos(y) * 9); }
  else { const e = shotT * shotT * (3 - 2 * shotT); cam.position.set(q[0] + (q[3] - q[0]) * e, q[1] + (q[4] - q[1]) * e, q[2] + (q[5] - q[2]) * e); v2.set(q[6], q[7], q[8]); }
  mm.lookAt(cam.position, v2, cam.up); if (follow && shotT >= .02) { quat.setFromRotationMatrix(mm); cam.quaternion.slerp(quat, Math.min(1, dt * 5)); } else cam.rotation.setFromRotationMatrix(mm, 'YXZ');
}
const quat = new T.Quaternion();
function camera(al, dt) {
  const f = focus(); let fov = 58;
  if (f) {
    const own = f === S.you; if (f.stepUp) { stepOff += f.stepUp; f.stepUp = 0; } stepOff *= Math.exp(-dt * 13); const cr = f.pcrouch + (f.crouch - f.pcrouch) * al; cam.position.set(f.px + (f.x - f.px) * al, f.py + (f.y - f.py) * al + 1.63 - .52 * cr - stepOff, f.pz + (f.z - f.pz) * al); if (net && own) { cam.position.x += net.err.x; cam.position.y += net.err.y; cam.position.z += net.err.z; }
    const yaw = own ? view.yaw : lerpA(cam.rotation.y, f.yaw, Math.min(1, dt * 16)), pit = own ? view.pitch : cam.rotation.x + (f.pitch - cam.rotation.x) * Math.min(1, dt * 16); noise = Math.max(0, noise - dt * 1.4); const n = noise * noise * .05; cam.rotation.set(clamp(pit + f.punchP + Math.sin(t * 61) * n, -1.56, 1.56), yaw + f.punchY + Math.sin(t * 47) * n, Math.sin(t * 53) * n * .6, 'YXZ');
    fov = vfov(opt.fov); const sc = ARMS[f.cur]?.scope; if (f.scope && sc) fov = vfov(sc); else if (f.ads) fov *= 1 - (1 - ARMS[f.cur].ads) * f.ads; A.listener(cam.position.x, cam.position.y, cam.position.z, cam.rotation.y);
  } else if (playing) { const y = S.you; cam.position.lerp(v1.set(y.x + Math.sin(view.yaw) * 2.2, y.y + 2.6, y.z + Math.cos(view.yaw) * 2.2), Math.min(1, dt * 4)); cam.rotation.set(-.6, view.yaw, 0, 'YXZ'); if (S.mode === 'charge' && !y.alive && S.time > y.respawn - 1) nextSpec(1); fov = 70; }
  else attractCam(dt);
  if (playing && spec && !spec.alive) spec = null; const k = fov < 40 || cam.fov < 40 ? 1 : Math.min(1, dt * 14), nf = cam.fov + (fov - cam.fov) * k; if (Math.abs(nf - cam.fov) > .01) { cam.fov = nf; cam.updateProjectionMatrix(); }
}

/* ---------- boucle ---------- */
let slow = 0, fast = 0;
function advance(dt) {
  t += dt; if (net || (!paused && !(choosing && playing))) { acc += dt; let n = 0; while (acc >= TICK && n++ < 12) { if (playing) { if (touch) assist(TICK); command(); if (late.size) { for (const k of late) keys[k] = false; late.clear(); } if (net) net.record(view); } S.tick(); acc -= TICK; } if (n >= 12) acc = 0; }
  if (net && net.S === S) net.frame(dt); const al = clamp(acc / TICK, 0, 1), d = paused && !net ? 0 : dt; camera(al, d); const f = focus(); if (f) drawHands(f, d, Math.hypot(f.vx, f.vz)); drawBodies(al, d); events(); drawThings(); fx.step(d); world.tick(t); if (playing) hud(d);
  if (playing && !ended) { const on = tab && !paused; if (on || !$('tableau').hidden) { $('tableau').hidden = !on; if (on) { $('tfin').hidden = true; $('ttitre').textContent = 'Scores'; $('tsuite').hidden = true; $('tscore').textContent = net ? `Salon ${net.code}, ${Math.round(net.ping * 1000)} ms` : S.mode === 'charge' ? `Manche ${S.round}` : ''; board($('tcorps')); } } }
}
function render() {
  if (lite) { R.shadowMap.autoUpdate = (frame++ & 1) === 0 || !world.sun.shadow.map; } R.clear(); R.render(scene, cam); const f = focus(); if (f && f.alive && held && !third) { vsun.position.copy(SUN).applyQuaternion(cam.quaternion.clone().invert()).multiplyScalar(3); const shade = M.ray(cam.position.x, cam.position.y, cam.position.z, SUN.x, SUN.y, SUN.z, 60); shadeK += ((shade ? 0 : 1) - shadeK) * .16; vsun.intensity = .25 + 2.6 * shadeK; vm.environmentIntensity = .38 + .5 * shadeK; R.clearDepth(); R.shadowMap.autoUpdate = false; R.render(vm, vcam); R.shadowMap.autoUpdate = true; }
}
let shadeK = 1, frame = 0;
function loop(now) {
  requestAnimationFrame(loop); const raw = (now - last) / 1000; last = now; if (manual || document.hidden || (!playing && !visible)) return; const dt = Math.max(0, Math.min(.1, raw)); advance(dt); render();
  if (opt.qual === 'auto' && raw < .5) { if (raw > .024) slow++; else if (raw < .013) fast++; if (slow + fast > 90) { if (slow > 55 && scale > .5) { scale = Math.max(.5, scale * .85); size(); } else if (fast > 85 && scale < 1) { scale = Math.min(1, scale * 1.1); size(); } slow = fast = 0; } }
}
new IntersectionObserver(e => { visible = e[0].isIntersecting; }, { rootMargin: '50px' }).observe(stage);
document.addEventListener('visibilitychange', () => { if (document.hidden && playing && !ended) { if (buying) closeBuy(); if (choosing) closeRaces(false); pause(true); } });

/* ---------- page autour du jeu ---------- */
function help() { $('touches').innerHTML = (touch ? [['Pouce gauche', 'Marcher. Peu poussé, tu avances sans bruit.'], ['Pouce droit', 'Viser, partout sur la moitié droite'], ['Cible', 'Tirer. Glisse sans lâcher pour suivre un ennemi.'], ['Lunette', 'Viser, un appui pour entrer, un autre pour sortir'], ['Arme', 'Passer à l\'arme suivante'], ['Grenade', 'Choisir une grenade. Garde Cible appuyé pour la tenir, relâche pour la lancer.'], ['Rond coloré', 'Pouvoir de ta race'], ['Pause', 'Réglages tactiles, aide à la visée, tir automatique']] : [[['KeyW', 'KeyA', 'KeyS', 'KeyD'].map(K).join(' '), 'Se déplacer'], ['Souris', 'Viser et tirer'], ['Clic droit', 'Viser tant que tu appuies, ou coup de couteau appuyé'], [K('KeyR'), 'Recharger'], ['Espace', 'Sauter'], [azerty ? 'Ctrl ou C' : 'C', 'S\'accroupir'], ['Maj', 'Marcher sans bruit'], [K('KeyB'), 'Acheter'], [K('KeyE'), 'Poser, désamorcer, ramasser'], ['1 à 5', 'Choisir : arme, pistolet, couteau, grenades, charge'], ['Grenade', 'Clic maintenu : tu la gardes en main. Tu relâches : elle part. Clic droit : lancer court.'], [K('KeyQ'), 'Reprendre l\'arme précédente'], [K('KeyG'), 'Lâcher son arme ou la charge'], [K('KeyF'), 'Pouvoir de ta race'], [K('KeyN'), 'Changer de race'], ['Tab', 'Voir les scores'], ['Échap', 'Pause et réglages']]).map(([k, l]) => `<div><kbd>${k}</kbd>${l}</div>`).join(''); }
function pageArms() { const l = ['goeland', 'cormoran', 'sterne', 'bernache', 'fregate', 'albatros', 'heron'], q = (n, v, tx) => `<span>${n}</span><i style="--v:${Math.round(clamp(v, .03, 1) * 100)}%"></i><b>${tx}</b>`; $('rate').innerHTML = l.map(k => { const w = ARMS[k], d = w.dmg * (w.pellets || 1), cad = Math.round(60 / w.rate); return `<article class="arme"><img src="${ICON[k]}" alt="${w.name}, ${w.cat}"><header><h3>${w.name}</h3><b>${k === 'goeland' ? 'Offert' : money(w.price)}</b></header><p>${w.info}</p><div class="jauges">${q('Dégâts', d / 100, d)}${q('Coups par minute', cad / 833, cad)}${q('Recul', w.kick / 2.7, w.kick < .6 ? 'faible' : w.kick < 1.2 ? 'moyen' : 'fort')}</div></article>`; }).join(''); }
function pageRaces() { $('fiches').innerHTML = Object.entries(RACES).map(([k, r]) => { const p = powers(k, MAX, false); return `<article style="--c:${r.color}"><img src="${ICON['r_' + k]}" alt="${r.name}"><h3>${r.name}</h3><p>${r.motto}</p><ul><li>Passif : ${r.passif[0]}<small>${r.passif[1](p)}</small></li>${r.list(p).map(([a]) => `<li>${a}</li>`).join('')}<li>${r.ult[0]}</li></ul><p class="sup">Forme suprême : ${r.sup}</p></article>`; }).join(''); }
function pagePlan() {
  const k = 20, X = c => (c * k).toFixed(0), sol = h => h === '1' ? '#fff' : h === '~' ? '#f0788c' : h === 't' ? '#5b8089' : '<>^v'.includes(h) ? '#e3efec' : '#f8e3b4', line = (p, c, w = 7) => `<polyline points="${p.map(q => X(q[0]) + ',' + X(q[1])).join(' ')}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"/>`, tx = (s, c, r, b) => `<text x="${X(c)}" y="${X(r)}"${b ? ' class="big"' : ''}>${s}</text>`;
  const rows = (G, W, H, f) => { const o = []; for (let r = 0; r < H; r++) { let c = 0; while (c < W) { const h = G[r][c], a = c; while (c < W && G[r][c] === h) c++; const q = f(h); if (q) o.push(`<rect x="${a * k}" y="${r * k}" width="${(c - a) * k + .6}" height="${k + .6}" fill="${q}"/>`); } } return o.join(''); }, box = (m, b, c) => `<rect x="${(b.x0 / 2 + m.W / 2) * k}" y="${(b.z0 / 2 + m.H / 2) * k}" width="${(b.x1 - b.x0) / 2 * k}" height="${(b.z1 - b.z0) / 2 * k}" fill="${c}"/>`;
  const a = getMap('salins'); $('plan').innerHTML = `<svg viewBox="26 26 748 548" role="img" aria-label="Plan des Salins : trois voies partent du sud vers les sites A, au nord-est, et B, au nord-ouest"><rect width="800" height="600" fill="#0e4a56" rx="6"/>${rows(a.grid, 40, 30, h => h === '#' ? '' : sol(h))}${a.boxes.filter(b => b.kind === 'crate' || b.kind === 'low').map(b => box(a, b, '#8a4f2b')).join('')}${line([[24, 26.6], [34.9, 26.2], [35.2, 14], [35.4, 11.4]], '#b8233f')}${line([[19.4, 25.4], [21, 22.6], [18.8, 18.8], [18.8, 16.4], [21.8, 14], [23.8, 11.6], [27.4, 11.6]], '#0a2a32')}${line([[18.8, 16.4], [17, 14], [16.8, 10], [12.6, 9.6]], '#0a2a32')}${line([[15, 26.6], [7, 25.8], [6.4, 18], [6.4, 12.4]], '#0b7285')}${tx('A', 31.2, 7.4, 1)}${tx('B', 4.6, 7, 1)}${tx('Départ de la Garde', 20, 3.4)}${tx('Départ de la Contrebande', 20, 28)}${tx('Bassins', 29.95, 18.9)}</svg>`;
  const h = getMap('halle'); $('plan2').innerHTML = `<svg viewBox="40 20 960 760" role="img" aria-label="Plan de la Halle haute : une grande place centrale à étage, le site B dans la cour basse à l'ouest, le site A sur la terrasse à l'est, reliés par des passerelles"><rect width="1040" height="800" fill="#0e4a56" rx="6"/>${rows(h.grid, 52, 40, c => c === '#' || c === 'b' ? '' : sol(c))}${h.boxes.filter(b => b.y0 < 3 && (b.kind === 'crate' || b.kind === 'low')).map(b => box(h, b, '#8a4f2b')).join('')}<g opacity=".93">${h.boxes.filter(b => b.kind === 'deck' || (b.kind === 'stone' && b.y0 < 0)).map(b => box(h, b, '#fffaf0')).join('')}</g>${h.boxes.filter(b => b.kind === 'stone' && b.y0 === 0).map(b => box(h, b, '#0b72852e')).join('')}${h.boxes.filter(b => b.y0 > 3 && b.y0 < 5 && (b.kind === 'crate' || b.kind === 'low')).map(b => box(h, b, '#8a4f2b')).join('')}${h.boxes.filter(b => b.kind === 'tower').map(b => box(h, b, '#1c86c4')).join('')}${tx('A', 43.4, 19.6, 1)}${tx('B', 8.9, 23.3, 1)}${tx('Départ de la Garde', 26, 4.4)}${tx('Départ de la Contrebande', 26, 35.4)}${tx('Halle', 22, 21.8)}</svg>`;
}
const greet = () => { help(); $('note').textContent = touch ? 'Téléphone détecté : commandes tactiles, écran en paysage.' : 'Ordinateur détecté : clavier et souris.'; }; greet(); pagePlan();
// un ordinateur à écran tactile bascule selon ce qui touche vraiment le bouton Jouer
$('go').addEventListener('pointerdown', e => { const t = e.pointerType !== 'mouse'; if (t !== touch) { device(t); greet(); } });
let manual = false;
(async () => {
  const bar = k => { $('barre').style.width = k * 100 + '%'; }; bar(.1); try { await Promise.race([document.fonts.load('800 40px "Big Shoulders Stencil"'), new Promise(r => setTimeout(r, 1500))]); } catch { /* police de secours */ }
await charger('halle', bar); await comptePret; montrer('halle'); icons(); pageArms(); pageRaces(); attract(); bar(1);
  R.compile(scene, cam); $('go').disabled = false; $('golab').textContent = 'Jouer'; accueil();
  last = performance.now(); requestAnimationFrame(loop);
})().catch(e => { $('golab').textContent = 'Chargement impossible'; $('note').textContent = 'Le village n\'a pas pu être préparé. Recharge la page pour réessayer.'; console.error(e); });
// accès pour les essais automatiques
window.fdp = { get S() { return S; }, view, get keys() { return keys; }, start, charger, scene, advance, render, get M() { return M; }, manual: v => { manual = v; }, cam, R, buy, openBuy, closeBuy, openRaces, closeRaces, opt, get net() { return net; }, pads, assist, third: v => { third = v; }, quit, pause, shot: v => { shot = v; shotT = .3; star = null; } };
