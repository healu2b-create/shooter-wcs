// Races du mode « Guerre des races » : pouvoirs, niveaux, forme suprême. Tous les réglages sont ici.
export const MAX = 25, SUPREME_XP = 5000, BONUS = 1.12;          // forme suprême : +12 %
export const need = l => 100 + l * 20;                            // expérience pour passer du niveau l au suivant
const cumul = (a, b) => { let n = 0; for (let l = a; l < b; l++) n += need(l); return n; };
export const TOP = 100, FINAL_XP = 40000;                        // au-delà du niveau 100 : le palier final
const FULL = cumul(1, MAX), SUP = FULL + SUPREME_XP, CENT = SUP + cumul(MAX, TOP), FIN = CENT + FINAL_XP;
export const VIE = [100, 106, 112, 118, 125];                     // vie maximum, par palier
/* niveau complet d'après l'expérience : lvl 1 à 100, sup (forme suprême), pal (palier 0 à 4), part (avancée vers la suite) */
export function level(xp) {
  let l = 1, left = xp; while (l < MAX && left >= need(l)) { left -= need(l); l++; }
  if (l < MAX) return { lvl: l, sup: false, pal: 0, part: left / need(l), reste: need(l) - left }; if (left < SUPREME_XP) return { lvl: l, sup: false, pal: 0, part: left / SUPREME_XP, reste: SUPREME_XP - left };
  left -= SUPREME_XP; while (l < TOP && left >= need(l)) { left -= need(l); l++; }
  const fin = l === TOP && left >= FINAL_XP; return { lvl: l, sup: true, pal: fin ? 4 : palier(l), part: l < TOP ? left / need(l) : fin ? 1 : left / FINAL_XP, reste: l < TOP ? need(l) - left : fin ? 0 : FINAL_XP - left };
}
export const palier = l => l >= 100 ? 3 : l >= 75 ? 2 : l >= 50 ? 1 : 0;
export const xpFor = (l, sup, fin) => fin ? FIN : l > MAX ? SUP + cumul(MAX, l) : sup ? SUP : cumul(1, l);
/* les quatre modes : tranche de niveaux, et expérience où ils commencent et s'arrêtent */
export const MODES = {
  facile: { nom: 'Facile', de: 1, a: 25, min: 0, max: SUP, gain: 'Forme suprême' }, normal: { nom: 'Normal', de: 26, a: 50, min: SUP, max: xpFor(50), gain: 'Palier 1' },
  difficile: { nom: 'Difficile', de: 51, a: 75, min: xpFor(50), max: xpFor(75), gain: 'Palier 2' }, expert: { nom: 'Expert', de: 76, a: 100, min: xpFor(75), max: FIN, gain: 'Palier final' },
};
export const suivant = m => { const k = Object.keys(MODES); return k[k.indexOf(m) + 1] || null; };
export const modeFor = xp => Object.keys(MODES).filter(k => xp >= MODES[k].min).pop();
/* niveau joué dans un mode : un joueur trop fort est ramené au maximum. Sans mode (en ligne), on s'arrête à la forme suprême. */
export const plafond = m => m ? MODES[m].max : SUP;
export function brider(xp, m) { const l = level(Math.min(xp, plafond(m))); return m === 'facile' && l.sup ? { ...l, sup: false, part: 1 } : l; }
/* bonus en % de chaque stat choisie : +2 tous les 5 niveaux, 10 au palier */
export const bonus = l => [0, 1, 2, 3].map(i => !l.sup ? 0 : l.pal >= i + 1 ? 10 : i < 3 ? Math.max(0, Math.min(5, Math.floor((l.lvl - 25 - 25 * i) / 5))) * 2 : l.lvl === TOP ? Math.floor(l.part * 5) * 2 : 0);
export const places = l => l.sup ? Math.min(4, l.pal + 1) : 0;    // nombre de stats à choisir
export const GAIN = { kill: 100, head: 40, plant: 120, defuse: 150, win: 80 };
const pc = v => Math.round(v * 100) + '\u00a0%', s = v => v.toFixed(1).replace('.', ',').replace(',0', '') + '\u00a0s';

export const RACES = {
  humains: { name: 'Humains', sup: 'Roi d\'Hiver', color: '#7fcdf5', skin: '#c98f6c', motto: 'Se glisser derrière les lignes.',
    make: (v, b) => ({ inv: v(.25, .55) * b, frost: { c: v(.09, .17) * b }, blink: v(8, 13) * b, cache: 5, cd: v(22, 14) }),
    passif: ['Camouflage', p => `Reste immobile ${s(p.cache)}\u00a0: tu deviens totalement invisible, arme comprise. Bouger ou tirer te révèle.`],
    list: p => [['Voile', `Tu es à moitié transparent (${pc(p.inv)}). Les bots te repèrent moins vite.`], ['Balles de gel', `${pc(p.frost.c)} de chance de geler la vue\u00a0: figée une demi-seconde, puis en retard une demi-seconde.`]], ult: ['Téléportation', p => `Bond de ${Math.round(p.blink)} m vers ton viseur. Vise plus haut pour gagner l'étage ou un perchoir.`] },
  orques: { name: 'Orques', sup: 'Colosse de Guerre', color: '#ff6a4a', skin: '#6c9a45', motto: 'Frapper fort, revenir encore.',
    make: (v, b) => ({ crit: { c: v(.1, .18) * b, m: v(1.4, 1.9) }, nade: v(1.15, 1.7) * b, stock: 3, refill: 8, rein: v(.15, .4) * b, chain: v(20, 32) * b, cd: v(24, 16) }),
    passif: ['Réserve de grenades', p => `Une grenade revient dans ton sac toutes les ${p.refill} s, jusqu'à ${p.stock}.`],
    list: p => [['Coup critique', `${pc(p.crit.c)} de chance d'infliger ${pc(p.crit.m - 1)} de dégâts en plus.`], ['Grenade critique', `Tes explosives font ${pc(p.nade - 1)} de dégâts en plus.`], ['Réincarnation', `${pc(p.rein)} de chance de revenir avec tes armes, une fois par manche.`]], ult: ['Éclair en chaîne', p => `${Math.round(p.chain)} dégâts, puis rebondit sur deux autres ennemis.`] },
  morts: { name: 'Morts-vivants', sup: 'Faucheur Éternel', color: '#7de08a', skin: '#b4bfa8', motto: 'Se nourrir au contact.',
    make: (v, b) => ({ steal: v(.12, .32) * b, claw: v(1.2, 2) * b, run: v(1.04, 1.18), leap: v(38, 62) * b, eat: .15, cd: v(16, 10) }),
    passif: ['Dévoreur', p => `Passe sur le cadavre d'un ennemi que tu as tué\u00a0: tu récupères ${pc(p.eat)} de ta vie manquante.`],
    list: p => [['Vol de vie', `Tu récupères ${pc(p.steal)} des dégâts que tu infliges.`], ['Griffes', `Au couteau\u00a0: dégâts × ${p.claw.toFixed(1).replace('.', ',')} et course ${pc(p.run - 1)} plus rapide.`]], ult: ['Bond funèbre', p => `Tu sautes sur ta proie\u00a0: ${Math.round(p.leap)} dégâts au contact, rendus en vie.`] },
  elfes: { name: 'Elfes', sup: 'Souveraine des Ronces', color: '#ffc04a', skin: '#e3bd9c', motto: 'Brûler et clouer sur place.',
    make: (v, b) => ({ burn: { c: v(.17, .32) * b, d: v(3, 5.5) * b }, root: { c: v(.06, .12) * b, t: .5 }, ring: v(8, 12) * b, shield: .25, cd: v(24, 16) }),
    passif: ['Acharnement', p => `Tue ta cible\u00a0: ${pc(p.shield)} des dégâts que tu lui as faits te reviennent en bouclier.`],
    list: p => [['Balles de feu', `${pc(p.burn.c)} de chance d'enflammer\u00a0: ${Math.round(p.burn.d * 4)} dégâts en 2 s.`], ['Entrave', `${pc(p.root.c)} de chance de clouer sur place une demi-seconde\u00a0: ni pas, ni saut, ni téléportation, ni bond.`]], ult: ['Ronces ardentes', p => `Immobilise une demi-seconde et enflamme les ennemis à moins de ${Math.round(p.ring)} m.`] },
};
const recharge = { nom: 'Recharge du pouvoir', f: (w, k) => { w.cd /= k; } };
export const STATS = {
  humains: { gel: { nom: 'Balles de gel', f: (w, k) => { w.frost.c *= k; } }, voile: { nom: 'Voile', f: (w, k) => { w.inv *= k; } }, bond: { nom: 'Distance de téléportation', f: (w, k) => { w.blink *= k; } }, cache: { nom: 'Délai du camouflage', f: (w, k) => { w.cache /= k; } }, recharge },
  orques: { crit: { nom: 'Coup critique', f: (w, k) => { w.crit.c *= k; } }, nade: { nom: 'Grenade critique', f: (w, k) => { w.nade = 1 + (w.nade - 1) * k; } }, rein: { nom: 'Réincarnation', f: (w, k) => { w.rein *= k; } }, chaine: { nom: 'Éclair en chaîne', f: (w, k) => { w.chain *= k; } }, recharge },
  morts: { vol: { nom: 'Vol de vie', f: (w, k) => { w.steal *= k; } }, griffes: { nom: 'Griffes', f: (w, k) => { w.claw *= k; } }, bond: { nom: 'Bond funèbre', f: (w, k) => { w.leap *= k; } }, repas: { nom: 'Dévoreur', f: (w, k) => { w.eat *= k; } }, recharge },
  elfes: { feu: { nom: 'Balles de feu', f: (w, k) => { w.burn.c *= k; } }, brule: { nom: 'Dégâts du feu', f: (w, k) => { w.burn.d *= k; } }, entrave: { nom: 'Entrave', f: (w, k) => { w.root.c *= k; } }, ronces: { nom: 'Ronces ardentes', f: (w, k) => { w.ring *= k; } }, recharge },
};
/* stats retenues : le choix du joueur, complété dans l'ordre de la liste s'il en manque */
export function choix(race, l, dons) { const t = Object.keys(STATS[race]), c = [...new Set((dons || []).filter(k => t.includes(k)))]; for (const k of t) if (!c.includes(k)) c.push(k); return c.slice(0, places(l)); }
export function powers(race, lvl, sup, l, dons) { const n = Math.min(lvl, MAX), w = RACES[race].make((a, b) => a + (b - a) * (n - 1) / (MAX - 1), sup ? BONUS : 1); if (l?.sup) { const b = bonus(l); choix(race, l, dons).forEach((k, i) => { if (b[i]) STATS[race][k].f(w, 1 + b[i] / 100); }); } return w; }
export const title = p => p.sup ? RACES[p.race].sup : RACES[p.race].name;
export const rang = p => p.sup && p.lvl <= MAX ? '' : ' ' + p.lvl;
export const nomPalier = n => n === 4 ? 'Palier final' : `Palier ${n}`;
