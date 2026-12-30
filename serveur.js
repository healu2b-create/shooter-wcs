// Serveur de Shooter WCS : distribue la page, fait tourner les parties et ouvre autant de salons que nécessaire.
import http from 'node:http';
import { readFile, readdir } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { randomInt } from 'node:crypto';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { createSim, TICK } from './public/game/sim.js';
import { RACES, xpFor, MAX } from './public/game/races.js';
import { getMap } from './public/game/map.js';
import * as comptes from './comptes.js';
import { VERSION, packWorld, packRoster, packOwn, packEvent, wants, readCmd, diff } from './public/game/wire.js';

/* ---------- réglages ---------- */
const PORT = Number(process.env.PORT) || 8080;
const MAX_SALONS = Number(process.env.MAX_SALONS) || 20;       // parties en même temps
const PLACES = 10;                                             // joueurs par partie, 5 par équipe
const INACTIF = 90, PAUSE_MATCH = 12, SNAP = 2;                // secondes, secondes, pas de jeu entre deux envois (64 / 2 = 32 par seconde)
const CIBLE = Number(process.env.CIBLE) || 0;                  // points pour gagner ; 0 : 8 manches, ou 40 éliminations en mêlée
const PAR_ADRESSE = Number(process.env.PAR_ADRESSE) || 20;                                        // connexions depuis une même box

const ECO = process.env.ECO === '1';                           // petit serveur : deux pas de jeu à la fois, commandes groupées par deux

/* ---------- salons ---------- */
const salons = new Map(), clients = new Set(), ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const code = () => { let c; do c = Array.from({ length: 4 }, () => ABC[randomInt(ABC.length)]).join(''); while (salons.has(c)); return c; };
const base = c => c.split('-')[0];
class Salon {
  constructor(id, o) { this.id = id; this.o = o; this.joueurs = new Map(); this.vide = Date.now(); this.n = randomInt(SNAP); this.evs = []; this.roster = ''; this.neuf(); }
  neuf() {
    const { mode, races, niv, level } = this.o, xp = niv === 'moi' ? 0 : xpFor(niv === 'sup' ? MAX : +niv, niv === 'sup');
    this.S = createSim({ online: true, human: false, mode, level, target: CIBLE || (mode === 'melee' ? (races ? 100 : 40) : 8), races: races ? { xp } : null }); this.fin = 0; this.evs.length = 0; this.roster = ''; this.vu = {};
  }
  get places() { return PLACES - this.joueurs.size; }
  placer(c, camp, libre = false) {
    const o = this.o, fixe = o.niv !== 'moi', xp = fixe ? xpFor(o.niv === 'sup' ? MAX : +o.niv, o.niv === 'sup') : c.store[c.race] || 0;
    const p = this.S.join({ name: c.nom, team: camp, race: c.race, xp, store: fixe ? null : c.compte ? tirelire(c) : c.store, libre }); if (!p) return false; this.joueurs.set(c, p); this.roster = ''; return true;
  }
  entrer(c, camp) { if (!this.places || !this.placer(c, camp)) return false; c.salon = this; this.vide = 0; this.saluer(c); return true; }
  saluer(c) { c.plein = true; c.vu = {}; const { mode, races, niv } = this.o; c.dire({ t: 'salon', v: VERSION, code: this.id, id: this.joueurs.get(c).id, mode, races, niv, prive: this.o.prive, cible: this.S.target, lot: ECO ? 2 : 1, w: packWorld(this.S), r: packRoster(this.S), me: packOwn(this.joueurs.get(c), this.S) }); }
  sortir(c) { const p = this.joueurs.get(c); if (!p) return; this.joueurs.delete(c); this.S.leave(p); this.roster = ''; c.salon = null; if (c.compte) comptes.sortirDuJeu(c.compte, c.couper); if (!this.joueurs.size) this.vide = Date.now(); }
  changer(c) {      // changement de camp : libre entre amis, sans déséquilibrer une partie publique
    const p = this.joueurs.get(c), autre = p.team === 'garde' ? 'contre' : 'garde', n = t => [...this.joueurs.values()].filter(q => q.team === t).length; if (n(autre) >= 5 || (!this.o.prive && n(autre) > n(p.team))) { c.dire({ t: 'info', m: 'L\'autre équipe est déjà au complet ou plus nombreuse.' }); return; }
    this.joueurs.delete(c); this.S.leave(p); this.placer(c, autre, true); this.saluer(c);
  }
  pas() {
    const S = this.S; S.tick(); if (S.events.length) { for (const e of S.events) { if (e.type === 'match') { this.fin = Date.now() + PAUSE_MATCH * 1000; } this.evs.push(packEvent(e)); } S.events.length = 0; }
    if (++this.n % SNAP) return; const r = JSON.stringify(packRoster(S)), neuf = r !== this.roster, monde = packWorld(S), w = JSON.stringify(diff(monde, this.vu)); let tout = ''; this.roster = r;
    for (const [c, p] of this.joueurs) {
      if (c.ws.bufferedAmount > 60000) { c.manque = (c.manque || 0) + 1; c.plein = true; if (c.manque > 160) c.ws.terminate(); continue; } c.manque = 0;       // connexion trop lente : on saute des images, puis on renvoie tout
      const ev = this.evs.filter(e => wants(e, p.id)); if (c.plein) { c.vu = {}; tout ||= JSON.stringify(monde); }
      c.ws.send(`{"t":"w","w":${c.plein ? tout : w},"me":${JSON.stringify(diff(packOwn(p, S), c.vu))}${ev.length ? `,"ev":${JSON.stringify(ev)}` : ''}${neuf || c.plein ? `,"r":${r}` : ''}}`); c.plein = false;
    }
    this.evs.length = 0;
    if (this.fin && Date.now() > this.fin) { const l = [...this.joueurs].map(([c, p]) => [c, p.team]); this.joueurs.clear(); this.neuf(); for (const [c, t] of l) if (this.placer(c, t, true)) this.saluer(c); }
  }
}
function trouver(o) {       // partie publique : la plus remplie qui a encore de la place, sinon on en ouvre une
  let best = null; for (const s of salons.values()) if (!s.o.prive && s.o.mode === o.mode && s.o.races === o.races && s.places && (!best || s.joueurs.size > best.joueurs.size)) best = s; return best || ouvrir(code(), { ...o, prive: false, niv: 'moi', level: 'normal' });
}
function ouvrir(id, o) { if (salons.size >= MAX_SALONS) { for (const s of salons.values()) if (!s.joueurs.size) { salons.delete(s.id); break; } if (salons.size >= MAX_SALONS) return null; } const s = new Salon(id, o); salons.set(id, s); console.log(`+ salon ${id} (${o.mode}${o.races ? ', races' : ''}${o.prive ? ', privé' : ''}) : ${salons.size} ouvert(s)`); return s; }
function parCode(id) {      // salon plein : les suivants vont dans ABCD-2, ABCD-3...
  const b = base(id), exact = salons.get(id); if (exact?.places) return exact; const l = [...salons.values()].filter(s => base(s.id) === b); if (!l.length) return null; const libre = l.find(s => s.places); if (libre) return libre; let n = 2; while (salons.has(`${b}-${n}`)) n++; return ouvrir(`${b}-${n}`, l[0].o);
}

/* ---------- horloge ---------- */
const PAS = ECO ? 2 : 1;
let avant = performance.now(), dette = 0, retard = 0;                // retard : retard moyen de l'horloge, en ms (visible dans /api/etat)
function horloge() {
  const t = performance.now(); retard += (Math.max(0, (t - avant) / 1000 + dette - PAS * TICK) * 1000 - retard) * .02; dette = Math.min(dette + (t - avant) / 1000, .25); avant = t;
  while (dette >= TICK) { dette -= TICK; for (const s of salons.values()) if (s.joueurs.size) try { s.pas(); } catch (e) { console.error(`salon ${s.id}`, e); s.neuf(); const l = [...s.joueurs.keys()]; s.joueurs.clear(); for (const c of l) if (s.placer(c)) s.saluer(c); } }
  setTimeout(horloge, Math.max(1, Math.ceil((PAS * TICK - dette) * 1000 - (performance.now() - t))));      // on ne se réveille que pour le prochain pas
}
setInterval(() => {
  const t = Date.now(); for (const s of salons.values()) if (!s.joueurs.size && s.vide && t - s.vide > (s.o.prive ? 600000 : 20000)) { salons.delete(s.id); console.log(`- salon ${s.id} fermé`); }
  for (const c of clients) { if (!c.vivant) { c.ws.terminate(); continue; } c.vivant = false; c.ws.ping(); if (c.salon && t - c.bouge > INACTIF * 1000) { c.dire({ t: 'dehors', m: 'Tu as été inactif trop longtemps, un bot a pris ta place.' }); c.ws.close(); } }
}, 10000);

/* ---------- page et fichiers ---------- */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), 'public'), TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' }, cache = new Map();
async function fichier(p) { if (cache.has(p)) return cache.get(p); const f = normalize(join(ROOT, p)); if (f !== ROOT && !f.startsWith(ROOT + sep)) return null; try { const b = await readFile(f), x = extname(f), o = { type: TYPES[x] || 'application/octet-stream', b, z: x === '.woff2' ? null : gzipSync(b) }; cache.set(p, o); return o; } catch { return null; } }
const etat = () => ({ joueurs: [...salons.values()].reduce((n, s) => n + s.joueurs.size, 0), salons: [...salons.values()].filter(s => s.joueurs.size).length, libres: MAX_SALONS - salons.size, retard: Math.round(retard * 10) / 10 });
const web = http.createServer(async (q, r) => {
  const json = (o, c = 200) => { r.writeHead(c, { 'content-type': 'application/json', 'cache-control': 'no-store' }); r.end(JSON.stringify(o)); };
  let u; try { u = decodeURIComponent(new URL(q.url, 'http://x').pathname); } catch { r.writeHead(400).end(); return; } if (await comptes.repondre(q, r, u, adresse(q))) return; if (q.method !== 'GET' && q.method !== 'HEAD') { r.writeHead(405).end(); return; }
  if (u === '/api/etat') return json(etat());
  if (u.startsWith('/api/salon/')) { const id = u.slice(11).toUpperCase(), s = salons.get(id) || [...salons.values()].find(s => base(s.id) === base(id)); return s ? json({ code: id, mode: s.o.mode, races: s.o.races, niv: s.o.niv, joueurs: s.joueurs.size, places: PLACES }) : json({ erreur: 'introuvable' }, 404); }
  const f = await fichier(u === '/' ? '/index.html' : u); if (!f) { r.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Page introuvable'); return; }
  const h = { 'content-type': f.type, 'cache-control': u.startsWith('/lib/') ? 'public, max-age=604800' : 'no-cache', 'x-content-type-options': 'nosniff' }; if (f.z && /\bgzip\b/.test(q.headers['accept-encoding'] || '')) { h['content-encoding'] = 'gzip'; r.writeHead(200, h); r.end(q.method === 'HEAD' ? undefined : f.z); } else { r.writeHead(200, h); r.end(q.method === 'HEAD' ? undefined : f.b); }
});

/* ---------- joueurs ---------- */
const propre = s => String(s ?? '').normalize('NFC').replace(/[^\p{L}\p{N} _.'-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 16) || 'Joueur';
const lireStore = o => { const r = {}; for (const k in RACES) { const v = Number(o?.[k]); r[k] = Number.isFinite(v) ? Math.min(xpFor(MAX, true), Math.max(0, Math.floor(v))) : 0; } return r; };
// chaque point gagné en ligne part aussitôt dans le compte du joueur
const tirelire = c => new Proxy(c.store, { set(o, k, v) { if (Object.hasOwn(RACES, k)) { comptes.gagnerEnLigne(c.compte, k, v - (o[k] || 0)); o[k] = v; } return true; } });
const adresse = q => String(q.headers['cf-connecting-ip'] || String(q.headers['x-forwarded-for'] || '').split(',')[0] || q.socket.remoteAddress);
const wss = new WebSocketServer({ server: web, path: '/jeu', maxPayload: 4096, perMessageDeflate: false });
wss.on('connection', (ws, q) => {
  const ip = adresse(q), c = { ws, ip, vivant: true, salon: null, nom: 'Joueur', race: 'humains', store: lireStore(), bouge: Date.now(), quota: 260, compte: null, couper: () => { c.dire({ t: 'dehors', m: 'Ton compte vient de se connecter ailleurs.' }); ws.close(); }, dire: o => { if (ws.readyState === 1) ws.send(JSON.stringify(o)); } };
  if ([...clients].filter(k => k.ip === ip).length >= PAR_ADRESSE) { c.dire({ t: 'erreur', m: 'Trop de connexions depuis cette adresse.' }); ws.close(); return; }
  clients.add(c); const recharge = setInterval(() => { c.quota = Math.min(260, c.quota + 110); }, 1000);
  ws.on('pong', () => { c.vivant = true; }); ws.on('error', () => {}); ws.on('close', () => { clearInterval(recharge); clients.delete(c); c.salon?.sortir(c); });
  // le compte est lu avant d'entrer ; une page d'un autre site ne peut pas s'en servir
  const compte = comptes.actif && comptes.depuisLeJeu(q) ? comptes.qui(q).catch(e => { console.error('compte :', e.message); return undefined; }) : Promise.resolve(null);
  ws.on('message', (d, bin) => { try { lire(d, bin); } catch (e) { console.error('message refusé', e.message); } });
  function lire(d, bin) {
    if (bin || --c.quota < 0) { if (c.quota < -400) ws.terminate(); return; } let m; try { m = JSON.parse(d); } catch { return; } if (!m || typeof m !== 'object') return; c.vivant = true; const p = c.salon?.joueurs.get(c), S = c.salon?.S;
    if (m.t === 'c' && p) {      // commandes de jeu
      if (!Array.isArray(m.c) || m.c.length > 40) return; let last = p.queue.length ? p.queue.at(-1).n : p.ack;
      for (const a of m.c) { const k = readCmd(a); if (!k || k.n <= last) continue; last = k.n; if (p.queue.length < 40) p.queue.push(k); if (k.cmd.f || k.cmd.s || k.cmd.fire || k.yaw !== c.yaw) c.bouge = Date.now(); c.yaw = k.yaw; }
    } else if (m.t === 'p') c.dire({ t: 'p', n: m.n });
    else if (m.t === 'achat' && p) { const e = S.buy(p, String(m.k)); if (e) c.dire({ t: 'info', m: e }); else if (S.mode === 'melee' && ['cormoran', 'sterne', 'bernache', 'albatros', 'fregate', 'heron'].includes(m.k) && m.k !== 'cormoran') p.loadout = m.k; }
    else if (m.t === 'race' && p) { if (typeof m.r === 'string' && Object.hasOwn(RACES, m.r)) { c.race = m.r; S.pickRaceFor(p, m.r); } } else if (m.t === 'camp' && p) c.salon.changer(c);
    else if (m.t === 'entrer' && !c.salon && !c.entre) { c.entre = true; compte.then(k => { c.entre = false; if (ws.readyState === 1 && !c.salon) entrer(m, k); }).catch(e => console.error('entrée', e.message)); }
  }
  function entrer(m, k) {
    if (m.v !== VERSION) { c.dire({ t: 'erreur', m: 'Le jeu a été mis à jour. Recharge la page.' }); return; }
    c.nom = propre(m.nom); c.race = typeof m.race === 'string' && Object.hasOwn(RACES, m.race) ? m.race : 'humains'; if (k === undefined) { c.dire({ t: 'erreur', m: 'Ton compte ne répond pas. Réessaie dans un instant.' }); return; } c.compte = k; c.store = k ? { ...k.xp } : comptes.actif ? lireStore() : lireStore(m.store); c.bouge = Date.now(); const mode = m.mode === 'melee' ? 'melee' : 'charge', races = !!m.races; let s;
    if (m.salon) { s = parCode(String(m.salon).toUpperCase().slice(0, 9)); if (!s) { c.dire({ t: 'erreur', m: 'Ce salon est fermé. Lance une partie ou crée un nouveau salon.', ferme: true }); return; } }
    else if (m.creer) s = ouvrir(code(), { mode, races, prive: true, niv: ['moi', '12', '25', 'sup'].includes(m.niv) ? m.niv : 'moi', level: ['facile', 'normal', 'difficile', 'expert'].includes(m.level) ? m.level : 'normal' });
    else s = trouver({ mode, races }); if (k) comptes.entrerEnJeu(k, c.couper); if (!s || !s.entrer(c)) c.dire({ t: 'erreur', m: 'Le serveur est plein pour le moment. Réessaie dans quelques minutes.' });
  }
});
// Avant d'ouvrir : cartes, fichiers compressés et moteur sont prêts, pour ne pas figer les parties plus tard
for (const id of ['salins', 'halle']) { getMap(id); const S = createSim({ online: true, human: false, mode: 'charge', target: 8, seed: 1, races: id === 'halle' ? { xp: 0 } : null }); for (let i = 0; i < 240; i++) { S.tick(); if (i % 2) { packWorld(S); packOwn(S.players[0], S); } S.events.length = 0; } }
for (const d of ['', '/game', '/lib', '/lib/polices']) for (const f of await readdir(join(ROOT, d), { withFileTypes: true })) if (f.isFile()) await fichier(`${d}/${f.name}`);
avant = performance.now(); horloge();
web.listen(PORT, () => console.log(`Shooter WCS est prêt : http://localhost:${PORT}  (${MAX_SALONS} parties au maximum)`));
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, async () => { for (const c of clients) c.dire({ t: 'dehors', m: 'Le serveur redémarre. Reviens dans une minute.' }); if (comptes.actif) await Promise.race([comptes.toutEnregistrer().catch(() => {}), new Promise(r => setTimeout(r, 15000))]); setTimeout(() => process.exit(0), 200); });
if (comptes.actif) comptes.ouvrir().catch(e => console.error('base injoignable au démarrage :', e.message));
