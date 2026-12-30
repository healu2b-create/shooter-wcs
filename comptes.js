// Comptes : connexion avec Discord, niveaux gardés dans une base Postgres. Sans réglages, tout ce module reste éteint et le jeu marche comme avant.
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { RACES, STATS, MODES, xpFor, MAX } from './public/game/races.js';

const E = process.env, ID = (E.DISCORD_CLIENT_ID || '').trim(), SECRET = (E.DISCORD_CLIENT_SECRET || '').trim(), URL_BASE = (E.DATABASE_URL || '').trim();
const SITE = (E.ADRESSE || E.RENDER_EXTERNAL_URL || `http://localhost:${E.PORT || 8080}`).replace(/\/+$/, ''), HOTE = new URL(SITE).host, SUR = SITE.startsWith('https:');
const DISCORD = E.DISCORD_TEST || 'https://discord.com', RETOUR = `${SITE}/auth/retour`;
const BANNIS = new Set((E.BANNIS || '').split(/[\s,;]+/).filter(Boolean)), AGE_MIN = Number(E.AGE_MIN) || 0;       // comptes refusés ; âge minimum d'un compte Discord, en jours
export const actif = !!(ID && SECRET && URL_BASE);

const SUP = xpFor(MAX, true), FIN = MODES.expert.max, LISTE = Object.keys(RACES), MOIS = 30 * 864e5;
const PAR_MINUTE = 800, RESERVE = 8000;       // contre des bots, l'expérience est annoncée par la page : on n'accepte que ce qu'une vraie partie peut donner
const vide = () => Object.fromEntries(LISTE.map(r => [r, 0]));
const lire = (o, max) => { const r = vide(); for (const k of LISTE) { const v = Number(o?.[k]); if (Number.isFinite(v)) r[k] = Math.min(max, Math.max(0, Math.floor(v))); } return r; };
const lireDons = o => { const r = {}; for (const k of LISTE) if (Array.isArray(o?.[k])) r[k] = [...new Set(o[k].filter(d => typeof d === 'string' && Object.hasOwn(STATS[k], d)))].slice(0, 4); return r; };

/* ---------- base ---------- */
let bd = null, pret = null;
export function ouvrir() {
  return pret ||= (async () => {
    const { default: pg } = await import('pg'); bd = new pg.Pool({ connectionString: URL_BASE, max: 4, idleTimeoutMillis: 20000, connectionTimeoutMillis: 12000 }); bd.on('error', e => console.error('base :', e.message));
    await sql(`create table if not exists joueurs (id text primary key, nom text not null, xp jsonb not null default '{}', dons jsonb not null default '{}', repris boolean not null default false, banni boolean not null default false, cree timestamptz not null default now(), vu timestamptz not null default now())`); console.log('comptes Discord : prêts');
  })().catch(e => { pret = null; bd?.end().catch(() => {}); bd = null; throw e; });
}
/* la base gratuite s'endort : une requête coupée au réveil est retentée une fois */
async function sql(q, v) { try { return (await bd.query(q, v)).rows; } catch (e) { if (e.code && !/^(57|08)/.test(e.code) && !/^E[A-Z]+$/.test(e.code)) throw e; await new Promise(r => setTimeout(r, 400)); return (await bd.query(q, v)).rows; } }
const base = async (q, v) => { await ouvrir(); return sql(q, v); };

/* comptes en mémoire tant qu'ils servent : une seule copie par joueur, partagée entre la page et la partie en ligne */
const memoire = new Map();
async function compte(id) {
  let c = memoire.get(id); if (!c) { c = { id, lu: null, xp: vide(), du: vide(), dons: {}, nom: '', repris: false, banni: false, reserve: RESERVE, t: Date.now(), vu: Date.now(), en: null }; memoire.set(id, c); }
  c.vu = Date.now(); c.lu ||= base('select nom, xp, dons, repris, banni from joueurs where id = $1', [id]).then(([l]) => { if (!l) return false; Object.assign(c, { nom: l.nom, xp: lire(l.xp, FIN), dons: lireDons(l.dons), repris: l.repris, banni: l.banni }); return true; });
  try { if (!await c.lu) { memoire.delete(id); return null; } } catch (e) { memoire.delete(id); throw e; } return c.banni || BANNIS.has(id) ? null : c;
}
/* on enregistre ce qui a été gagné, pas un total : deux pages ouvertes ne s'effacent pas l'une l'autre */
function gagner(c, race, n) { n = Math.min(Math.floor(n), FIN - c.xp[race]); if (!(n > 0)) return 0; c.xp[race] += n; c.du[race] += n; return n; }
export async function enregistrer(c) {
  if (c.occupe) return c.occupe; const du = c.du; if (!LISTE.some(r => du[r])) return; c.du = vide();
  return c.occupe = base(`update joueurs set vu = now(), xp = xp || jsonb_build_object(${LISTE.map((r, i) => `'${r}', least(${FIN}, coalesce((xp->>'${r}')::int, 0) + $${i + 2}::int)`).join(', ')}) where id = $1`, [c.id, ...LISTE.map(r => du[r])])
    .catch(e => { for (const r of LISTE) c.du[r] += du[r]; console.error('sauvegarde :', e.message); }).finally(() => { c.occupe = null; });
}
export const toutEnregistrer = async () => { for (const c of memoire.values()) { await c.occupe; await enregistrer(c); } };
if (actif) setInterval(() => { const t = Date.now(); for (const [id, c] of memoire) { enregistrer(c); if (!c.en && t - c.vu > 600000 && !c.occupe && !LISTE.some(r => c.du[r])) memoire.delete(id); } for (const [k, v] of quotas) if (t > v.t) quotas.delete(k); }, 45000).unref();

/* ---------- partie en ligne ---------- */
export function entrerEnJeu(c, deconnecter) { c.en?.(); c.en = deconnecter; }
export function sortirDuJeu(c, deconnecter) { if (c.en === deconnecter) c.en = null; enregistrer(c); }
export const gagnerEnLigne = (c, race, n) => gagner(c, race, n);

/* ---------- session : un cookie signé, illisible par la page ---------- */
const CLE = createHmac('sha256', SECRET || randomBytes(32)).update('session').digest(), signer = t => createHmac('sha256', CLE).update(t).digest('base64url');
const sceller = o => { const t = Buffer.from(JSON.stringify(o)).toString('base64url'); return `${t}.${signer(t)}`; };
function desceller(s) { const [t, g] = String(s || '').split('.'); if (!t || !g) return null; const a = Buffer.from(g), b = Buffer.from(signer(t)); if (a.length !== b.length || !timingSafeEqual(a, b)) return null; try { const o = JSON.parse(Buffer.from(t, 'base64url')); return o.fin > Date.now() ? o : null; } catch { return null; } }
const cookies = q => Object.fromEntries(String(q.headers.cookie || '').split(/;\s*/).map(c => { const i = c.indexOf('='); return [c.slice(0, i), c.slice(i + 1)]; }));
const cookie = (n, v, s) => `${n}=${v}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${s}${SUR ? '; Secure' : ''}`;
const memeSite = q => { const o = q.headers.origin; if (!o) return false; try { return new URL(o).host === HOTE || new URL(o).host === q.headers.host; } catch { return false; } };
export async function qui(q) { if (!actif) return null; const s = desceller(cookies(q).wcs); return s?.id ? compte(s.id) : null; }
export const depuisLeJeu = memeSite;

/* ---------- pages ---------- */
const quotas = new Map(); function trop(cle, max) { const t = Date.now(); let v = quotas.get(cle); if (!v || t > v.t) quotas.set(cle, v = { n: 0, t: t + 60000 }); return ++v.n > max; }
const corps = q => new Promise((ok, non) => { let s = ''; q.setEncoding('utf8'); q.on('data', d => { s += d; if (s.length > 4096) { non(new Error('trop long')); q.destroy(); } }); q.on('end', () => { try { ok(JSON.parse(s || '{}') || {}); } catch (e) { non(e); } }); q.on('error', non); });
const profil = c => ({ actif: true, connecte: true, nom: c.nom, xp: c.xp, dons: c.dons, repris: c.repris });
export async function repondre(q, r, u, ip) {      // vrai si la demande concernait les comptes
  if (u !== '/api/moi' && !u.startsWith('/auth/') && !u.startsWith('/api/compte/')) return false;
  const json = (o, c = 200, h = {}) => { r.writeHead(c, { 'content-type': 'application/json', 'cache-control': 'no-store', ...h }); r.end(JSON.stringify(o)); return true; }, aller = (l, h = {}) => { r.writeHead(302, { location: l, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', ...h }); r.end(); return true; };
  if (!actif) return u === '/api/moi' ? json({ actif: false }) : json({ erreur: 'inactif' }, 404);
  if (trop(ip, 120)) return json({ erreur: 'Trop de demandes, attends une minute.' }, 429);
  try {
    if (q.method === 'GET') {
      if (u === '/api/moi') { const c = await qui(q); return json(c ? profil(c) : { actif: true, connecte: false }); }
      const p = new URL(q.url, SITE).searchParams;
      if (u === '/auth/discord') {
        const etat = randomBytes(18).toString('base64url'), preuve = randomBytes(48).toString('base64url'), salon = (p.get('salon') || '').match(/^[A-Z0-9]{4}(-\d+)?$/)?.[0] || '';
        const l = new URLSearchParams({ response_type: 'code', client_id: ID, scope: 'identify', redirect_uri: RETOUR, state: etat, prompt: 'none', code_challenge: createHash('sha256').update(preuve).digest('base64url'), code_challenge_method: 'S256' });
        return aller(`${DISCORD}/oauth2/authorize?${l}`, { 'set-cookie': cookie('wcs_etat', sceller({ etat, preuve, salon, fin: Date.now() + 600000 }), 600) });
      }
      if (u === '/auth/retour') {
        const e = desceller(cookies(q).wcs_etat), fini = cookie('wcs_etat', '', 0), chez = m => aller(`/${e?.salon ? `?salon=${e.salon}${m ? '&' : ''}` : m ? '?' : ''}${m ? `compte=${m}` : ''}`, { 'set-cookie': fini });
        if (!e || e.etat !== p.get('state')) return chez('expire'); if (!p.get('code')) return chez('refuse');
        const t = await fetch(`${DISCORD}/api/oauth2/token`, { method: 'POST', signal: AbortSignal.timeout(10000), headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'authorization_code', code: p.get('code'), redirect_uri: RETOUR, code_verifier: e.preuve, client_id: ID, client_secret: SECRET }) }); if (!t.ok) { console.error('discord, jeton :', t.status); return chez('erreur'); }
        const m = await fetch(`${DISCORD}/api/users/@me`, { signal: AbortSignal.timeout(10000), headers: { authorization: `Bearer ${(await t.json()).access_token}` } }); if (!m.ok) { console.error('discord, profil :', m.status); return chez('erreur'); }
        const d = await m.json(), id = String(d.id || ''); if (!/^\d{5,25}$/.test(id)) return chez('erreur'); const nom = String(d.global_name || d.username || '').normalize('NFC').replace(/[^\p{L}\p{N} _.'-]/gu, '').trim().slice(0, 16) || 'Joueur';
        if (AGE_MIN && Date.now() - (Number(BigInt(id) >> 22n) + 1420070400000) < AGE_MIN * 864e5) return chez('recent');
        const [l] = await base('insert into joueurs (id, nom) values ($1, $2) on conflict (id) do update set nom = $2, vu = now() returning banni', [id, nom]); if (l.banni || BANNIS.has(id)) return chez('banni'); const c = memoire.get(id); if (c) c.nom = nom;
        return aller(`/${e.salon ? `?salon=${e.salon}` : ''}`, { 'set-cookie': [fini, cookie('wcs', sceller({ id, fin: Date.now() + MOIS }), MOIS / 1000)] });
      }
      return json({ erreur: 'introuvable' }, 404);
    }
    if (q.method !== 'POST') return json({ erreur: 'refusé' }, 405); if (!memeSite(q)) return json({ erreur: 'refusé' }, 403);
    if (u === '/api/compte/sortir') return json({ ok: true }, 200, { 'set-cookie': cookie('wcs', '', 0) });
    const c = await qui(q); if (!c) return json({ erreur: 'non connecté' }, 401); const m = await corps(q);
    if (u === '/api/compte/gain') {      // expérience gagnée contre des bots
      const mode = Object.hasOwn(MODES, m.mode) ? MODES[m.mode] : null, n = Math.floor(Number(m.n)); if (!mode || !Object.hasOwn(RACES, m.race) || !(n > 0)) return json({ erreur: 'refusé' }, 400);
      const t = Date.now(); c.reserve = Math.min(RESERVE, c.reserve + (t - c.t) / 60000 * PAR_MINUTE); c.t = t; const xp = c.xp[m.race], ok = xp >= mode.min ? Math.min(n, Math.floor(c.reserve), mode.max - xp) : 0; if (ok > 0) { c.reserve -= ok; gagner(c, m.race, ok); } return json({ xp: c.xp });
    }
    if (u === '/api/compte/dons') { c.dons = lireDons(m.dons); await base('update joueurs set dons = $2 where id = $1', [c.id, c.dons]); return json({ ok: true }); }
    if (u === '/api/compte/reprendre') {      // une seule fois : les niveaux gardés jusqu'ici dans le navigateur, forme suprême au maximum
      const v = lire(m.xp, SUP); if (!LISTE.some(r => v[r])) return json(profil(c)); await enregistrer(c); const [l] = await base('update joueurs set repris = true where id = $1 and not repris returning id', [c.id]); c.repris = true;
      if (l) { for (const r of LISTE) gagner(c, r, v[r] - c.xp[r]); await enregistrer(c); } return json({ ...profil(c), nouveau: !!l });
    }
    if (u === '/api/compte/effacer') { c.en?.(); c.du = vide(); await c.occupe; memoire.delete(c.id); await base('delete from joueurs where id = $1', [c.id]); return json({ ok: true }, 200, { 'set-cookie': cookie('wcs', '', 0) }); }
    return json({ erreur: 'introuvable' }, 404);
  } catch (e) { console.error('comptes :', e.message); if (r.headersSent) return true; return u.startsWith('/auth/') ? aller('/?compte=erreur') : json({ erreur: 'La sauvegarde ne répond pas. Réessaie dans un instant.' }, 503); }
}
