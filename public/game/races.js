// Races du mode « Guerre des races » : pouvoirs, niveaux, forme suprême. Tous les réglages sont ici.
export const MAX = 25, SUPREME_XP = 5000, BONUS = 1.12;          // forme suprême : +12 %
export const need = l => 100 + l * 20;                            // expérience pour passer du niveau l au suivant
const FULL = Array.from({ length: MAX - 1 }, (_, i) => need(i + 1)).reduce((a, b) => a + b, 0);
export function level(xp) { let l = 1, left = xp; while (l < MAX && left >= need(l)) { left -= need(l); l++; } const sup = xp >= FULL + SUPREME_XP; return { lvl: l, sup, part: l < MAX ? left / need(l) : sup ? 1 : left / SUPREME_XP }; }
export const xpFor = (l, sup) => sup ? FULL + SUPREME_XP : Array.from({ length: l - 1 }, (_, i) => need(i + 1)).reduce((a, b) => a + b, 0);
export const GAIN = { kill: 100, head: 40, plant: 120, defuse: 150, win: 80 };
const pc = v => Math.round(v * 100) + '\u00a0%', s = v => v.toFixed(1).replace('.', ',').replace(',0', '') + '\u00a0s';

export const RACES = {
  humains: { name: 'Humains', sup: 'Roi d\'Hiver', color: '#7fcdf5', skin: '#c98f6c', motto: 'Se glisser derrière les lignes.',
    make: (v, b) => ({ inv: v(.25, .55) * b, frost: { c: v(.09, .17) * b }, blink: v(8, 13) * b, cache: 5, cd: v(22, 14) }),
    passif: ['Camouflage', p => `Reste immobile ${p.cache} s\u00a0: tu deviens totalement invisible, arme comprise. Bouger ou tirer te révèle.`],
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
export const powers = (race, lvl, sup) => RACES[race].make((a, b) => a + (b - a) * (lvl - 1) / (MAX - 1), sup ? BONUS : 1);
export const title = p => p.sup ? RACES[p.race].sup : RACES[p.race].name;
