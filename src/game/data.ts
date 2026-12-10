// Contenu du jeu : bulles, boss, tours, pièges, cartes, modes, vagues, succès.
import type { Achievement, Bonus, BubbleType, Diff, QuestKey, GameMode, Group, Kind, MapDef, Path, Pt, QueueItem, Terrain, TowerDef, Upgrade, WaveVariant, Zone } from './types';

export const W = 1024, H = 640;
export const TAU = Math.PI * 2;
export const KIND: Record<Kind, string> = { sharp: 'Perçant', explo: 'Explosif', cold: 'Glace', normal: 'Impact', magic: 'Énergie', glue: 'Glu', fire: 'Feu' };

// ---------- Géométrie des chemins ----------
export function prepPath(pts: Pt[]): Path {
  const seg: number[] = [], ang: number[] = [], inv: number[] = [];
  let len = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const dx = pts[i + 1][0] - pts[i][0], dy = pts[i + 1][1] - pts[i][1], s = Math.hypot(dx, dy);
    seg.push(s); ang.push(Math.atan2(dy, dx)); inv.push(s ? 1 / s : 0); len += s;
  }
  return { pts, seg, ang, inv, len };
}
export function posAt<T extends { x: number; y: number; a: number }>(P: Path, d: number, o: T): T {
  let i = 0;
  for (; i < P.seg.length; i++) { if (d <= P.seg[i]) break; d -= P.seg[i]; }
  if (i >= P.seg.length) { i = P.seg.length - 1; d = P.seg[i]; }
  const a = P.pts[i], b = P.pts[i + 1], t = Math.max(0, d) * P.inv[i];
  o.x = a[0] + (b[0] - a[0]) * t; o.y = a[1] + (b[1] - a[1]) * t; o.a = P.ang[i];
  return o;
}
export const pt = () => ({ x: 0, y: 0, a: 0 });
export function distToSeg(px: number, py: number, a: Pt, b: Pt) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy;
  const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / L));
  return Math.hypot(px - a[0] - t * dx, py - a[1] - t * dy);
}
export function pathDist(m: Pick<MapDef, 'P'>, x: number, y: number) {
  let d = Infinity;
  for (const P of m.P) for (let i = 0; i < P.seg.length; i++) d = Math.min(d, distToSeg(x, y, P.pts[i], P.pts[i + 1]));
  return d;
}
console.assert(distToSeg(5, 5, [0, 0], [10, 0]) === 5 && distToSeg(-3, 4, [0, 0], [10, 0]) === 5, 'distToSeg');
console.assert(Math.abs(posAt(prepPath([[0, 0], [10, 0], [10, 10]]), 15, pt()).y - 5) < 1e-9, 'posAt');

// ---------- Bulles et boss : chaque couche éclatée libère ses enfants ----------
type BubbleSrc = Partial<BubbleType> & Pick<BubbleType, 'n' | 'c' | 's' | 'r' | 'kids'>;
const BT_SRC: Record<string, BubbleSrc> = {
  red: { n: 'Rouge', c: '#e8453c', s: 1.0, r: 11, kids: [] },
  blue: { n: 'Bleue', c: '#2f8ae6', s: 1.4, r: 11.5, kids: ['red'] },
  green: { n: 'Verte', c: '#36b84a', s: 1.8, r: 12, kids: ['blue'] },
  yellow: { n: 'Jaune', c: '#f5cf1f', s: 2.8, r: 12.5, kids: ['green'] },
  pink: { n: 'Rose', c: '#f47cc0', s: 3.0, r: 12.5, kids: ['yellow'] },
  swift: { n: 'Fusée', c: '#ff5a1f', s: 4.4, r: 10.5, kids: ['pink'] },
  black: { n: 'Noire', c: '#26262e', s: 1.8, r: 9, kids: ['pink', 'pink'], immune: ['explo'] },
  white: { n: 'Blanche', c: '#eef1f6', s: 2.0, r: 9, kids: ['pink', 'pink'], immune: ['cold'] },
  purple: { n: 'Violette', c: '#8a3ad8', s: 3.0, r: 12, kids: ['pink', 'pink'], immune: ['magic', 'fire'] },
  gold: { n: 'Dorée', c: '#ffc61a', s: 2.4, r: 13, hp: 3, kids: ['yellow', 'yellow'], gold: true },
  zebra: { n: 'Zébrée', c: '#eef1f6', s: 1.8, r: 12.5, kids: ['black', 'white'], immune: ['explo', 'cold'] },
  lead: { n: 'Blindée', c: '#8f99a4', s: 1.0, r: 12.5, kids: ['black', 'black'], immune: ['sharp', 'cold'] },
  ghost: { n: 'Fantôme', c: '#c9d6ff', s: 2.2, r: 12, kids: ['white', 'white'], ghost: true },
  rainbow: { n: 'Prisme', c: '#ff7a00', s: 2.2, r: 13, kids: ['zebra', 'zebra'] },
  ceramic: { n: 'Céramique', c: '#b9733a', s: 2.5, r: 14, hp: 10, kids: ['rainbow', 'rainbow'] },
  drone_emp: { n: 'Drone IEM', c: '#0ea5e9', s: 2.25, r: 15, hp: 55, kids: ['purple', 'lead'], immune: ['magic'], unit: true, dark: '#0369a1', light: '#7dd3fc' },
  mecha: { n: 'Blindé Méca', c: '#64748b', s: 0.72, r: 22, hp: 180, kids: ['ceramic', 'lead', 'lead'], immune: ['sharp', 'cold'], unit: true, dark: '#334155', light: '#cbd5e1' },
  aegis: { n: 'Porteur Égide', c: '#8b5cf6', s: 0.9, r: 20, hp: 140, kids: ['zebra', 'zebra', 'purple'], immune: ['magic'], unit: true, dark: '#5b21b6', light: '#ddd6fe' },
  parasite: { n: 'Parasite', c: '#84cc16', s: 2.9, r: 13, hp: 35, kids: ['swift', 'swift'], unit: true, dark: '#3f6212', light: '#d9f99d' },
  saboteur: { n: 'Saboteur', c: '#f97316', s: 1.45, r: 19, hp: 320, kids: ['drone_emp', 'drone_emp', 'ceramic'], immune: ['explo'], unit: true, dark: '#9a3412', light: '#fed7aa' },
  d1: { n: 'Dirigeable', c: '#3f78c8', s: 1.0, r: 30, hp: 200, kids: ['ceramic', 'ceramic', 'ceramic', 'ceramic'], blimp: 1, dark: '#284f8a', light: '#86b4ec' },
  d2: { n: 'Cuirassé', c: '#c8423f', s: .5, r: 38, hp: 700, kids: ['d1', 'd1', 'd1', 'd1'], blimp: 2, dark: '#8a2422', light: '#ee8a7f' },
  d3: { n: 'Forteresse', c: '#3a9a52', s: .28, r: 48, hp: 4000, kids: ['d2', 'd2', 'd2', 'd2'], blimp: 3, dark: '#22663a', light: '#8fd6a2' },
  d4: { n: 'Léviathan Noir', c: '#1e1b4b', s: .22, r: 54, hp: 14000, kids: ['d3', 'd3', 'saboteur', 'saboteur'], blimp: 4, dark: '#09071a', light: '#818cf8' },
  ddt: { n: 'Furtif Noir', c: '#1f2937', s: 2.1, r: 34, hp: 550, kids: ['ceramic', 'ceramic', 'ceramic'], immune: ['sharp', 'explo'], blimp: 2, dark: '#090d16', light: '#64748b' },
  titan_shield: { n: 'Bastion Prismatique', c: '#7c3aed', s: .42, r: 44, hp: 2200, kids: ['mecha', 'mecha', 'aegis', 'aegis'], immune: ['magic', 'fire'], blimp: 3, dark: '#3b0764', light: '#d8b4fe' },
  phantom_blimp: { n: 'Spectre Astral', c: '#6366f1', s: .92, r: 36, hp: 1600, kids: ['ghost', 'ghost', 'drone_emp', 'drone_emp'], blimp: 2, ghost: true, dark: '#1e1b4b', light: '#c7d2fe' },
  behemoth: { n: 'Dreadnought Apex', c: '#991b1b', s: .18, r: 58, hp: 28000, kids: ['d4', 'ddt', 'ddt', 'titan_shield'], blimp: 5, dark: '#3b0a0a', light: '#fca5a5' },
  // Boss : énormes réserves de vie et une mécanique propre (voir bossAct dans engine.ts)
  boss1: { n: 'Colosse', c: '#7a4fd0', s: .22, r: 56, hp: 4500, kids: ['d2', 'd2'], blimp: 4, boss: 1, dark: '#3f2380', light: '#c2a6ff' },
  boss2: { n: 'Tempête', c: '#2fb6c9', s: .3, r: 56, hp: 15000, kids: ['d3', 'd3'], blimp: 4, boss: 2, dark: '#13606b', light: '#9cf0fb' },
  boss3: { n: 'Hydre', c: '#4a4a52', s: .2, r: 62, hp: 30000, kids: ['boss1', 'boss1'], blimp: 4, boss: 3, dark: '#1d1d22', light: '#9a9aa6' },
  boss4: { n: 'Cyber-Titan', c: '#00f0ff', s: .24, r: 60, hp: 48000, kids: ['boss2', 'd3'], blimp: 5, boss: 4, dark: '#005566', light: '#99f8ff' },
  boss5: { n: 'Oméga-Core', c: '#dc2626', s: .2, r: 64, hp: 110000, kids: ['d4', 'mecha', 'mecha', 'aegis'], blimp: 5, boss: 5, dark: '#450a0a', light: '#fca5a5' },
  boss6: { n: 'Singularité', c: '#111827', s: .19, r: 66, hp: 185000, kids: ['behemoth', 'ddt', 'ddt', 'phantom_blimp'], blimp: 5, boss: 6, dark: '#030712', light: '#f43f5e' },
};
export const BT = {} as Record<string, BubbleType>;
for (const [k, b] of Object.entries(BT_SRC))
  BT[k] = { hp: 1, immune: [], blimp: 0, boss: 0, gold: false, ghost: false, dark: b.c, light: b.c, rbe: 0, ...b, k };
const rbe = (k: string): number => BT[k].rbe ||= BT[k].hp + BT[k].kids.reduce((a, c) => a + rbe(c), 0);
for (const k in BT) rbe(k);
console.assert(BT.black.rbe === 11 && BT.ceramic.rbe === 104 && BT.d1.rbe === 616, 'rbe');
export const BOSS_TEXT: Record<number, string> = {
  1: 'Fait apparaître des céramiques en avançant.',
  2: "Se protège d'un bouclier et accélère par moments.",
  3: 'Libère des dirigeables, puis se divise en deux Colosses.',
  4: 'Riposte aux tirs et lance des impulsions IEM qui piratent vos tours.',
  5: 'Sabote vos tours contre rançon, génère un bouclier réactif et déploie Mécas et Égides.',
  6: "Distord le temps autour d'elle, devient intangible par phases et largue des Furtifs Noirs.",
};

// Régénération : remonte d'un cran toutes les 3 s, sans dépasser le type d'origine.
const REGROW: Record<string, string> = { red: 'blue', blue: 'green', green: 'yellow', yellow: 'pink', black: 'zebra', white: 'zebra', zebra: 'rainbow', rainbow: 'ceramic' };
export function regrowNext(t: string, max: string): string | null {
  const n = t === 'pink' ? (max === 'white' ? 'white' : 'black') : REGROW[t];
  return n && BT[n].rbe <= BT[max].rbe ? n : null;
}

// ---------- Tours : 2 voies de 4 améliorations (+ super évolution, voir SUPER) ; une voie dépasse 2 seulement si l'autre reste ≤ 2 ----------
export const TOWERS: Record<string, TowerDef> = {
  mitra: {
    name: 'Mitrailleuse', cost: 200, cat: 'tir', desc: 'Tourelle polyvalente, tir rapide et précis.',
    base: { range: 135, rate: .7, dmg: 1, pierce: 2, kind: 'sharp', speed: 620, proj: 273, mode: 'proj', snd: 'shoot' },
    paths: [
      [['Balles perçantes', 140, '+1 perforation', t => { t.pierce += 1; }],
      ['Canon long', 110, '+30 portée', t => { t.range += 30; }],
      ['Triple canon', 480, 'Tire 3 balles à la fois', t => { t.multi = 3; }],
      ['Rafale infernale', 2800, 'Capacité : cadence x4 pendant 8 s. Tir +43 %', t => { t.rate *= .7; t.ab = 'rafale'; }]],
      [['Cadence rapide', 180, 'Tire 33 % plus vite', t => { t.rate *= .75; }],
      ['Optique thermique', 220, 'Détecte les bulles camouflées', t => { t.camo = true; }],
      ["Balles d'acier", 900, '+1 dégât, perce le blindage', t => { t.dmg += 1; t.kind = 'normal'; }],
      ['Gatling', 3600, 'Cadence x3,3', t => { t.rate *= .3; }]],
    ],
  },
  herisson: {
    name: 'Hérisson', cost: 300, cat: 'zone', desc: 'Projette des pointes dans toutes les directions.',
    base: { range: 90, rate: 1.25, dmg: 1, pierce: 1, kind: 'sharp', speed: 420, proj: 'spike', mode: 'burst', burst: 8, snd: 'shoot' },
    paths: [
      [['12 pointes', 220, '12 pointes par salve', t => { t.burst = 12; }],
      ['16 pointes', 300, '16 pointes par salve', t => { t.burst = 16; }],
      ['Lames', 1100, '+1 dégât, +2 perforation', t => { t.dmg += 1; t.pierce += 2; t.proj = 'blade'; }],
      ['Tempête de lames', 3200, 'Capacité : tempête de 72 lames. Cadence +66 %', t => { t.rate *= .6; t.ab = 'lames'; }]],
      [['Ressort', 200, 'Cadence +33 %', t => { t.rate *= .75; }],
      ['Longue portée', 180, '+25 portée', t => { t.range += 25; }],
      ['Pointes ardentes', 750, 'Pointes de feu : percent le blindage, +1 dégât', t => { t.kind = 'fire'; t.dmg += 1; t.proj = 'fire'; }],
      ['Anneau de feu', 2600, 'Brûle en continu tout ce qui est à portée', t => { t.mode = 'ring'; t.rate = .35; t.dmg += 1; }]],
    ],
  },
  roquette: {
    name: 'Lance-roquettes', cost: 600, cat: 'zone', desc: 'Roquettes à dégâts de zone. Sans effet sur les bulles noires et zébrées.',
    base: { range: 150, rate: 1.4, dmg: 1, pierce: 1, kind: 'explo', speed: 420, proj: 252, blast: 45, mode: 'proj', snd: 'rocket' },
    paths: [
      [['Grosse charge', 380, 'Explosion plus large', t => { t.blast = 65; }],
      ['Charge lourde', 600, '+1 dégât', t => { t.dmg += 1; }],
      ['Fragmentation', 900, "L'explosion projette 8 éclats perçants", t => { t.frags = 8; }],
      ['Frappe orbitale', 4800, 'Capacité : 1000 dégâts à chaque dirigeable. +2 dégâts', t => { t.dmg += 2; t.ab = 'orbitale'; }]],
      [['Longue portée', 250, '+40 portée', t => { t.range += 40; }],
      ['Chargeur rapide', 400, 'Cadence +43 %', t => { t.rate *= .7; }],
      ['Missiles chasseurs', 1700, 'Missiles guidés, x4 dégâts aux dirigeables', t => { t.homing = true; t.blimpMul = 4; }],
      ['Tête lourde', 5200, 'Énorme explosion, +4 dégâts', t => { t.blast = 110; t.dmg += 4; }]],
    ],
  },
  givre: {
    name: 'Cryo-tour', cost: 380, cat: 'zone', desc: 'Gèle les bulles proches. Sans effet sur les blanches et les dirigeables.',
    base: { range: 85, rate: 2.2, dmg: 1, pierce: 40, kind: 'cold', freeze: 1.2, mode: 'pulse', snd: 'frost' },
    paths: [
      [['Gel prolongé', 220, 'Gel plus long', t => { t.freeze = 2; }],
      ['Givre persistant', 320, 'Les bulles restent ralenties après le dégel', t => { t.chill = true; }],
      ['Glace profonde', 1300, 'Gèle les blanches et zébrées, ralentit les dirigeables', t => { t.deep = true; }],
      ['Ère glaciaire', 3000, 'Capacité : gèle tout pendant 6 s', t => { t.ab = 'glaciaire'; }]],
      [['Portée', 200, '+20 portée', t => { t.range += 20; }],
      ['Pulsation rapide', 350, 'Cadence +50 %', t => { t.rate *= .66; }],
      ['Glaçons', 950, '+2 dégâts par pulsation', t => { t.dmg += 2; }],
      ['Blizzard', 2700, '+40 portée, cadence x2, détecte le camouflage', t => { t.range += 40; t.rate *= .5; t.camo = true; }]],
    ],
  },
  sniper: {
    name: "Tireur d'élite", cost: 350, cat: 'tir', desc: 'Portée infinie, gros dégâts sur une seule cible.',
    base: { range: 9999, rate: 1.8, dmg: 2, pierce: 1, kind: 'sharp', mode: 'hitscan', snd: 'snipe' },
    paths: [
      [['Balles perforantes', 300, 'Perce le blindage', t => { t.kind = 'normal'; }],
      ['Calibre lourd', 500, '4 dégâts', t => { t.dmg = Math.max(t.dmg, 4); }],
      ['Anti-matériel', 2200, '9 dégâts, x2 aux dirigeables', t => { t.dmg = 9; t.blimpMul = 2; }],
      ['Fusil électromagnétique', 6000, '25 dégâts, traverse 3 cibles', t => { t.dmg = 25; t.pierce = 3; }]],
      [['Lunette thermique', 250, 'Détecte le camouflage', t => { t.camo = true; }],
      ['Culasse rapide', 400, 'Cadence +50 %', t => { t.rate *= .66; }],
      ['Semi-auto', 2000, 'Cadence x2,2', t => { t.rate *= .45; }],
      ['Ravitaillement', 4200, "Capacité : largue une caisse d'argent. Cadence +66 %", t => { t.rate *= .6; t.ab = 'ravitaillement'; }]],
    ],
  },
  glu: {
    name: 'Lanceur de glu', cost: 270, cat: 'soutien', desc: 'Englue les bulles pour les ralentir.',
    base: { range: 120, rate: 1.0, dmg: 0, pierce: 1, kind: 'glue', speed: 450, proj: 'glue', glueT: 6, glueF: .5, mode: 'proj', snd: 'glue' },
    paths: [
      [['Glu corrosive', 300, 'La glu ronge 1 couche toutes les 2 s', t => { t.acid = 2; }],
      ['Acide', 1000, 'Ronge 1 couche par seconde', t => { t.acid = 1; }],
      ['Dissolvant', 2500, 'Englue et ronge aussi les dirigeables', t => { t.glueBlimp = true; }],
      ['Marée de glu', 4500, "Capacité : englue et ronge tout l'écran", t => { t.ab = 'maree'; }]],
      [['Glu épaisse', 200, 'Ralentit davantage', t => { t.glueF = .3; }],
      ['Projection', 300, 'Englue 3 bulles par tir', t => { t.pierce = 3; }],
      ['Glu rapide', 500, 'Cadence x2', t => { t.rate *= .5; }],
      ['Super glu', 3000, 'Immobilise presque totalement', t => { t.glueF = .08; t.glueT = 8; }]],
    ],
  },
  tesla: {
    name: 'Bobine Tesla', cost: 750, cat: 'zone', desc: 'Arc électrique qui rebondit entre les bulles. Sans effet sur les violettes.',
    base: { range: 115, rate: 1.1, dmg: 1, pierce: 4, kind: 'magic', mode: 'chain', snd: 'zap' },
    paths: [
      [['Arc étendu', 450, '+2 rebonds', t => { t.pierce += 2; }],
      ['Surtension', 750, '+1 dégât', t => { t.dmg += 1; }],
      ['Arc géant', 1600, '+6 rebonds, +20 portée', t => { t.pierce += 6; t.range += 20; }],
      ['Tempête électrique', 5000, 'Capacité : cadence x5 pendant 10 s. +2 dégâts', t => { t.dmg += 2; t.ab = 'tempete'; }]],
      [['Condensateurs', 400, 'Cadence +25 %', t => { t.rate *= .8; }],
      ['Détecteur', 300, 'Détecte le camouflage', t => { t.camo = true; }],
      ['Arc focalisé', 1300, 'x3 dégâts aux dirigeables', t => { t.blimpMul = 3; }],
      ['Plasma', 6500, 'Cadence x2,5, +2 dégâts', t => { t.rate *= .4; t.dmg += 2; }]],
    ],
  },
  avion: {
    name: 'Escadrille', cost: 900, cat: 'zone', desc: 'Avion en patrouille qui mitraille dans toutes les directions.',
    base: { range: 0, rate: 1, dmg: 1, pierce: 3, kind: 'sharp', speed: 500, proj: 274, burst: 8, mode: 'plane', snd: 'shoot' },
    paths: [
      [['Tir rapide', 500, 'Cadence +43 %', t => { t.rate *= .7; }],
      ['Mitrailleuses x16', 700, '16 balles par salve', t => { t.burst = 16; }],
      ['Missiles chercheurs', 2500, 'Tire aussi des missiles guidés', t => { t.missiles = true; }],
      ['Bombardement', 7000, 'Capacité : tapis de bombes sur tout le parcours', t => { t.ab = 'bombard'; t.rate *= .8; }]],
      [['Balles lourdes', 400, '+3 perforation', t => { t.pierce += 3; }],
      ['Radar de bord', 450, 'Les missiles visent les bulles camouflées', t => { t.camo = true; }],
      ['Soute à bombes', 1800, 'Largue des bombes en vol', t => { t.bombs = true; }],
      ['Forteresse volante', 5500, '+2 dégâts, cadence x2, perce le blindage', t => { t.dmg += 2; t.rate *= .5; t.kind = 'normal'; }]],
    ],
  },
  char: {
    name: 'Char lourd', cost: 1000, cat: 'tir', desc: 'Obus puissants qui traversent plusieurs bulles. x2 contre les dirigeables.',
    base: { range: 145, rate: 1.3, dmg: 4, pierce: 3, kind: 'normal', speed: 700, proj: 275, blimpMul: 2, mode: 'proj', snd: 'boom' },
    paths: [
      [['Obus lourds', 600, '+3 dégâts', t => { t.dmg += 3; }],
      ['Télémètre', 400, '+25 portée', t => { t.range += 25; }],
      ['Obus explosifs', 1500, "Les obus explosent à l'impact", t => { t.blast = 50; }],
      ['Canon de 155', 6000, 'Capacité : salve de 10 obus. Dégâts x2', t => { t.dmg *= 2; t.ab = 'salve'; }]],
      [['Chargeur auto', 700, 'Cadence +33 %', t => { t.rate *= .75; }],
      ['Optique', 350, 'Détecte le camouflage', t => { t.camo = true; }],
      ['Double canon', 2500, 'Deux obus par tir', t => { t.multi = 2; t.twin = true; }],
      ['Mitrailleuse coaxiale', 4000, 'Ajoute une mitrailleuse rapide', t => { t.coax = true; }]],
    ],
  },
  radar: {
    name: 'Station radar', cost: 500, cat: 'soutien', desc: 'Soutien : les tours à portée détectent le camouflage.',
    base: { range: 130, mode: 'support' },
    paths: [
      [['Antennes', 300, '+40 portée de soutien', t => { t.range += 40; }],
      ['Brouilleur', 1500, 'Retire le camouflage et protège les tours proches du piratage IEM', t => { t.decamo = true; }],
      ['Ciblage avancé', 2000, 'Tours à portée : cadence +20 %', t => { t.bRate = .83; }],
      ['Commandement', 5000, 'Capacité : toutes les tours tirent 2x plus vite 10 s', t => { t.ab = 'commandement'; }]],
      [['Munitions perçantes', 500, 'Tours à portée : +1 perforation', t => { t.bPierce = 1; }],
      ['Obus blindés', 900, 'Tours à portée : percent le blindage', t => { t.bArmor = true; }],
      ['Télémétrie', 1200, 'Tours à portée : +15 % portée', t => { t.bRange = 1.15; }],
      ['Quartier général', 4000, 'Tours à portée : +1 dégât', t => { t.bDmg = 1; }]],
    ],
  },
  mine: {
    name: "Mine d'or", cost: 800, cat: 'soutien', desc: "Rapporte de l'argent à la fin de chaque vague.",
    base: { range: 0, mode: 'income', income: 80 },
    paths: [
      [['Filon', 400, '+60 $ par vague', t => { t.income += 60; }],
      ['Wagonnets', 900, '+100 $ par vague', t => { t.income += 100; }],
      ['Banque', 2400, '+220 $ par vague', t => { t.income += 220; }],
      ['Bourse', 5500, 'Capacité : +1500 $ immédiats. +300 $ par vague', t => { t.income += 300; t.ab = 'bourse'; }]],
      [['Ascenseur', 350, '+50 $ par vague', t => { t.income += 50; }],
      ['Infirmerie', 600, '+3 vies par vague', t => { t.heal = 3; }],
      ['Comptoir', 1800, '+200 $ par vague', t => { t.income += 200; }],
      ['Fort Knox', 6000, '+700 $ et +10 vies par vague', t => { t.income += 700; t.heal = 10; }]],
    ],
  },
  disque: {
    name: 'Lanceur de disques', cost: 330, cat: 'tir', desc: 'Lance des disques qui décrivent une boucle et reviennent.',
    base: { range: 125, rate: 1.1, dmg: 1, pierce: 5, kind: 'sharp', proj: 'disc', mode: 'proj', orbit: true, snd: 'shoot' },
    paths: [
      [['Disques tranchants', 200, '+4 perforation', t => { t.pierce += 4; }],
      ['Disques rouges', 450, '+1 dégât, percent le blindage', t => { t.dmg += 1; t.kind = 'normal'; }],
      ['Double lancer', 900, 'Deux disques en boucles opposées', t => { t.multi = 2; }],
      ['Disque géant', 3600, 'Capacité : un disque géant tourne autour de la tour', t => { t.ab = 'disque'; t.pierce += 6; }]],
      [['Lancer rapide', 220, 'Cadence +43 %', t => { t.rate *= .7; }],
      ['Bras long', 180, '+30 portée', t => { t.range += 30; }],
      ['Disques à fusion', 1200, 'x3 dégâts aux dirigeables', t => { t.blimpMul = 3; }],
      ['Glaive', 3200, 'Cadence x2,5, +6 perforation', t => { t.rate *= .4; t.pierce += 6; }]],
    ],
  },
  flamme: {
    name: 'Lance-flammes', cost: 600, cat: 'zone', desc: 'Arrose un cône de flammes. Le feu brûle même les bulles blindées.',
    base: { range: 80, rate: .35, dmg: 1, pierce: 3, kind: 'fire', cone: .35, mode: 'flame', snd: 'rocket' },
    paths: [
      [['Napalm', 350, 'Les bulles brûlent 3 s (1 couche/s)', t => { t.burn = 3; }],
      ['Jet long', 300, '+25 portée', t => { t.range += 25; }],
      ['Flamme bleue', 1300, '+1 dégât', t => { t.dmg += 1; }],
      ['Fournaise', 4200, 'Capacité : vague de feu géante autour de la tour', t => { t.ab = 'fournaise'; }]],
      [['Débit accru', 400, 'Cadence +43 %', t => { t.rate *= .7; }],
      ['Cône large', 500, 'Cône plus large, +3 bulles touchées', t => { t.cone = .6; t.pierce += 3; }],
      ['Détecteur thermique', 600, 'Détecte le camouflage', t => { t.camo = true; }],
      ['Dragon', 5500, 'Cadence x2, +2 dégâts, +4 bulles touchées', t => { t.rate *= .5; t.dmg += 2; t.pierce += 4; }]],
    ],
  },
  usine: {
    name: 'Usine à clous', cost: 700, cat: 'zone', desc: 'Dépose des tas de clous sur le chemin à sa portée.',
    base: { range: 110, rate: 2.4, dmg: 1, pierce: 6, kind: 'sharp', mode: 'factory', snd: 'place' },
    paths: [
      [['Gros tas', 400, 'Tas de 10 clous', t => { t.pierce = 10; }],
      ["Clous d'acier", 700, '+1 dégât, percent le blindage', t => { t.dmg += 1; t.kind = 'normal'; }],
      ['Mines à clous', 1800, 'Les tas explosent une fois usés', t => { t.pileBoom = true; }],
      ['Tapis infini', 5000, 'Capacité : couvre le chemin de clous. Tas de 30, +2 dégâts', t => { t.pierce = 30; t.dmg += 2; t.ab = 'tapis'; }]],
      [['Production accélérée', 450, 'Cadence +43 %', t => { t.rate *= .7; }],
      ['Grand terrain', 300, '+35 portée', t => { t.range += 35; }],
      ['Placement intelligent', 1100, 'Dépose les clous au plus près de la sortie', t => { t.smart = true; }],
      ['Chaîne industrielle', 4500, 'Cadence x3', t => { t.rate *= .33; }]],
    ],
  },
  mortier: {
    name: 'Mortier', cost: 650, cat: 'zone', desc: "Bombarde le point que tu choisis, n'importe où sur la carte. Touche les bulles camouflées.",
    base: { range: 9999, rate: 1.6, dmg: 1, pierce: 1, kind: 'explo', blast: 45, spread: 28, mode: 'mortar', snd: 'boom' },
    paths: [
      [['Gros obus', 400, 'Explosion plus large', t => { t.blast = 65; }],
      ['Obus lourds', 650, '+1 dégât', t => { t.dmg += 1; }],
      ['Obus incendiaires', 1400, 'Les bulles touchées brûlent 3 s', t => { t.burn = 3; }],
      ['Barrage', 5000, 'Capacité : déluge de 24 obus. +2 dégâts', t => { t.dmg += 2; t.ab = 'barrage'; }]],
      [['Rechargement', 350, 'Cadence +33 %', t => { t.rate *= .75; }],
      ['Précision', 300, 'Les obus tombent plus près du point visé', t => { t.spread = 10; }],
      ['Onde de choc', 1300, 'Étourdit les bulles touchées 0,6 s', t => { t.stun = .6; }],
      ['Artillerie lourde', 4800, 'Cadence x2,5, explosion énorme', t => { t.rate *= .4; t.blast = 85; }]],
    ],
  },
  harpon: {
    name: 'Lance-harpon', cost: 550, cat: 'tir', desc: 'Harpons lents mais dévastateurs contre les dirigeables et les boss (x6).',
    base: { range: 170, rate: 2, dmg: 3, pierce: 1, kind: 'sharp', speed: 650, proj: 'harpoon', blimpMul: 6, mode: 'proj', snd: 'snipe' },
    paths: [
      [['Harpon barbelé', 450, '+3 dégâts', t => { t.dmg += 3; }],
      ['Treuil', 600, 'Les dirigeables harponnés sont ralentis', t => { t.winch = true; }],
      ['Harpon explosif', 1500, "Le harpon explose à l'impact", t => { t.blast = 40; }],
      ['Remorquage', 5500, 'Capacité : ramène le plus gros dirigeable au départ', t => { t.ab = 'remorquage'; }]],
      [['Arbalète', 350, 'Cadence +43 %', t => { t.rate *= .7; }],
      ['Pointe tungstène', 400, 'Perce le blindage, +2 perforation', t => { t.kind = 'normal'; t.pierce += 2; }],
      ['Harpons multiples', 1600, 'Tire 3 harpons', t => { t.multi = 3; }],
      ['Baleinier', 5200, 'x12 aux dirigeables, +4 dégâts', t => { t.blimpMul = 12; t.dmg += 4; }]],
    ],
  },
  laser: {
    name: 'Canon laser', cost: 1150, cat: 'tir', desc: 'Rayon d’énergie continu. Surchauffe sur une cible puis impose un court refroidissement.',
    base: { range: 135, rate: .28, dmg: 1, pierce: 2, kind: 'magic', heatMax: 1.8, mode: 'beam', snd: 'zap' },
    paths: [
      [['Lentille', 600, '+2 bulles traversées', t => { t.pierce += 2; }],
      ['Surchauffe', 1100, 'Chauffe jusqu’à x3,5 puis refroidit 1,5 s', t => { t.heatMax = 2.5; }],
      ['Rayon prismatique', 3200, 'Trois rayons (secondaires à 45 %)', t => { t.multi = 3; }],
      ['Rayon solaire', 7000, 'Capacité : cadence x3,5 sans surchauffe 6 s. +2 dégâts', t => { t.dmg += 2; t.ab = 'solaire'; }]],
      [['Focalisation', 500, '+30 portée', t => { t.range += 30; }],
      ['Refroidissement', 900, 'Cadence +35 %, refroidit plus vite', t => { t.rate *= .74; }],
      ['Anti-dirigeable', 2100, 'x2,5 dégâts aux dirigeables', t => { t.blimpMul = 2.5; }],
      ['Faisceau de la mort', 7800, '+2 dégâts, perce les défenses magiques, voit le camouflage', t => { t.dmg += 2; t.kind = 'normal'; t.camo = true; }]],
    ],
  },
  vent: {
    name: 'Souffleur', cost: 450, cat: 'soutien', desc: 'Repousse les bulles en arrière sur le chemin. Sans effet sur les dirigeables.',
    base: { range: 90, rate: 1.6, dmg: 0, pierce: 30, push: 40, mode: 'push', snd: 'frost' },
    paths: [
      [['Rafale', 300, 'Repousse plus loin', t => { t.push = 60; }],
      ['Souffle puissant', 900, 'Repousse un peu les dirigeables', t => { t.pushB = true; }],
      ['Cyclone', 1500, 'Repousse très loin et éclate 1 couche', t => { t.push = 100; t.dmg = 1; }],
      ['Ouragan', 4000, "Capacité : repousse toutes les bulles de l'écran", t => { t.ab = 'ouragan'; }]],
      [['Ventilateur', 300, 'Cadence +43 %', t => { t.rate *= .7; }],
      ['Grand rayon', 350, '+30 portée', t => { t.range += 30; }],
      ['Désarmement', 1200, 'Retire camouflage et régénération des bulles soufflées', t => { t.strip = true; }],
      ['Typhon', 3800, 'Cadence x2,5', t => { t.rate *= .4; }]],
    ],
  },
  ruche: {
    name: 'Ruche de drones', cost: 750, cat: 'tir', desc: 'Des drones tournent autour de la ruche et tirent chacun de leur côté.',
    base: { range: 150, rate: .8, dmg: 1, pierce: 2, kind: 'sharp', speed: 520, proj: 274, mode: 'drone', drones: 2, snd: 'shoot' },
    paths: [
      [['Drone supplémentaire', 400, '3 drones', t => { t.drones = 3; }],
      ['Lasers de bord', 700, '+1 dégât, percent le blindage', t => { t.dmg += 1; t.kind = 'normal'; }],
      ['Essaim', 1800, '5 drones', t => { t.drones = 5; }],
      ['Nuée', 5000, 'Capacité : 12 drones kamikazes foncent sur les bulles', t => { t.ab = 'nuee'; }]],
      [['Moteurs', 300, 'Cadence +43 %', t => { t.rate *= .7; }],
      ['Capteurs', 350, 'Détecte le camouflage', t => { t.camo = true; }],
      ['Patrouille large', 900, '+60 portée, chaque drone part seul défendre une zone critique de la carte', t => { t.range += 60; t.roam = true; }],
      ['Drones lourds', 4200, '+3 dégâts, x3 aux dirigeables', t => { t.dmg += 3; t.blimpMul = 3; }]],
    ],
  },
  glacon: {
    name: 'Canon à glace', cost: 420, cat: 'tir', desc: 'Tire des éclats de glace qui ralentissent les bulles touchées.',
    base: { range: 140, rate: .9, dmg: 1, pierce: 1, kind: 'cold', speed: 520, proj: 'ice', slow: .5, mode: 'proj', snd: 'frost' },
    paths: [
      [['Givre', 250, 'Ralentissement plus fort', t => { t.slow = .3; }],
      ['Éclats', 600, 'Les projectiles se brisent en 5 éclats', t => { t.frags = 5; t.shatter = true; }],
      ['Gel profond', 1400, 'Touche les blanches, ralentit fortement les dirigeables', t => { t.deep = true; t.kind = 'normal'; }],
      ['Zéro absolu', 4500, 'Capacité : gèle tout 4 s et inflige 3 dégâts', t => { t.ab = 'zero'; }]],
      [['Cadence', 300, 'Cadence +43 %', t => { t.rate *= .7; }],
      ['Portée', 250, '+30 portée', t => { t.range += 30; }],
      ['Pointes de glace', 900, '+1 dégât, +2 perforation', t => { t.dmg += 1; t.pierce += 2; }],
      ['Avalanche', 4000, '3 projectiles, cadence x2', t => { t.multi = 3; t.rate *= .5; }]],
    ],
  },
  arbalete: {
    name: 'Arbalète', cost: 380, cat: 'tir', desc: 'Carreaux puissants avec 10 % de chances de coup critique (x5).',
    base: { range: 165, rate: 1.0, dmg: 2, pierce: 2, kind: 'sharp', speed: 820, proj: 'bolt', critChance: .1, mode: 'proj', snd: 'snipe' },
    paths: [
      [['Carreaux lourds', 300, '+1 dégât', t => { t.dmg += 1; }],
      ['Œil de lynx', 500, '20 % de critiques', t => { t.critChance = .2; }],
      ['Carreaux explosifs', 1500, 'Les carreaux explosent', t => { t.blast = 35; }],
      ['Tir mortel', 5000, 'Capacité : critiques garantis pendant 10 s', t => { t.ab = 'mortel'; }]],
      [['Rechargement rapide', 300, 'Cadence +43 %', t => { t.rate *= .7; }],
      ['Pointes acier', 450, 'Perce le blindage', t => { t.kind = 'normal'; }],
      ['Multitir', 1500, 'Tire 3 carreaux', t => { t.multi = 3; }],
      ['Baliste', 4800, '+5 dégâts, +4 perforation', t => { t.dmg += 5; t.pierce += 4; }]],
    ],
  },
  coffre: {
    name: 'Coffre-fort', cost: 900, cat: 'soutien', desc: 'Accumule de l\'argent avec intérêts à chaque vague. Retire-le quand tu veux.',
    base: { range: 0, mode: 'bank', income: 120, interest: .1, cap: 5000 },
    paths: [
      [['Intérêts', 500, 'Intérêts 15 % par vague', t => { t.interest = .15; }],
      ['Placement', 1200, '+200 $ déposés par vague', t => { t.income += 200; }],
      ['Grand coffre', 2000, 'Plafond 15 000 $', t => { t.cap = 15000; }],
      ['Salle des marchés', 6000, 'Capacité : double le contenu du coffre', t => { t.ab = 'marche'; t.cap = 30000; }]],
      [['Dépôt', 400, '+80 $ déposés par vague', t => { t.income += 80; }],
      ['Assurance', 700, '+2 vies par vague', t => { t.heal = 2; }],
      ['Coffre blindé', 1500, 'Intérêts 20 % par vague', t => { t.interest = Math.max(t.interest, .2); }],
      ['Réserve fédérale', 5500, '+400 $ par vague, intérêts 25 %', t => { t.income += 400; t.interest = .25; }]],
    ],
  },
  navire: {
    name: 'Navire', cost: 450, cat: 'tir', terrain: 'eau', desc: "Se pose uniquement sur l'eau. Boulets de canon qui percent le blindage.",
    base: { range: 165, rate: .95, dmg: 1, pierce: 3, kind: 'normal', speed: 560, proj: 273, multi: 2, mode: 'proj', snd: 'shoot' },
    paths: [
      [['Bordée', 300, 'Tire 3 boulets', t => { t.multi = 3; }],
      ['Poudre noire', 450, '+1 dégât', t => { t.dmg += 1; }],
      ['Torpilles', 1400, 'Boulets explosifs, x3 aux dirigeables', t => { t.blast = 40; t.blimpMul = 3; t.proj = 252; }],
      ['Cuirassé', 4200, '5 boulets, +2 dégâts', t => { t.multi = 5; t.dmg += 2; }]],
      [['Longue-vue', 200, '+30 portée', t => { t.range += 30; }],
      ['Vigie', 300, 'Détecte les bulles camouflées', t => { t.camo = true; }],
      ['Équipage entraîné', 900, 'Cadence +50 %', t => { t.rate *= .66; }],
      ['Porte-canons', 3800, 'Cadence x2, +2 perforation', t => { t.rate *= .5; t.pierce += 2; }]],
    ],
  },
  ver: {
    name: 'Ver des sables', cost: 500, cat: 'zone', terrain: 'sable', desc: 'Se pose uniquement sur le sable. Jaillit et frappe toutes les bulles autour de lui.',
    base: { range: 75, rate: 1.6, dmg: 1, pierce: 1, kind: 'normal', mode: 'ring', snd: 'boom' },
    paths: [
      [['Mâchoires', 350, '+1 dégât', t => { t.dmg += 1; }],
      ['Grand ver', 400, '+20 portée', t => { t.range += 20; }],
      ['Secousses', 1300, 'Étourdit les bulles 0,5 s', t => { t.stun = .5; }],
      ['Ver géant', 4000, '+2 dégâts, +30 portée', t => { t.dmg += 2; t.range += 30; }]],
      [['Fouisseur', 300, 'Cadence +33 %', t => { t.rate *= .75; }],
      ['Sens sismique', 350, 'Détecte les bulles camouflées', t => { t.camo = true; }],
      ['Tempête de sable', 1100, 'Cadence +50 %', t => { t.rate *= .66; }],
      ['Nid de vers', 3600, 'Cadence x2, +1 dégât, x3 aux dirigeables', t => { t.rate *= .5; t.dmg += 1; t.blimpMul = 3; }]],
    ],
  },
  plante: {
    name: 'Plante carnivore', cost: 400, cat: 'tir', terrain: 'herbe', desc: "Se pose uniquement sur l'herbe. Croque les bulles à courte portée, gros dégâts.",
    base: { range: 95, rate: 1.5, dmg: 4, pierce: 1, kind: 'sharp', blimpMul: 2, mode: 'hitscan', snd: 'glue' },
    paths: [
      [['Crocs', 350, '+2 dégâts', t => { t.dmg += 2; }],
      ['Tige longue', 300, '+25 portée', t => { t.range += 25; }],
      ['Sève acide', 1200, 'Perce le blindage, x3 aux dirigeables', t => { t.kind = 'normal'; t.blimpMul = 3; }],
      ['Dionée géante', 4200, '+8 dégâts', t => { t.dmg += 8; }]],
      [['Digestion rapide', 300, 'Cadence +33 %', t => { t.rate *= .75; }],
      ['Racines', 400, 'Croque 2 bulles', t => { t.pierce = 2; }],
      ['Floraison', 1300, 'Cadence +50 %, détecte le camouflage', t => { t.rate *= .66; t.camo = true; }],
      ['Jardin carnivore', 3800, 'Croque 5 bulles, cadence x2', t => { t.pierce = 5; t.rate *= .5; }]],
    ],
  },
  res_uranium: {
    name: "Foreuse d'Uranium", cost: 180, cat: 'logistique', desc: "Se pose près d'un gisement d'uranium. Extrait le minerai pour les centrales nucléaires.",
    base: { mode: 'res_extract' },
    paths: [
      [['Forage profond', 220, 'Extraction +50 %', t => { t.resProdMul = (t.resProdMul ?? 1) * 1.5; }],
      ['Double foret', 480, 'Extraction +60 %', t => { t.resProdMul = (t.resProdMul ?? 1) * 1.6; }],
      ['Cœur enrichi', 950, 'Extraction x2', t => { t.resProdMul = (t.resProdMul ?? 1) * 2; }]],
      [['Silo blindé', 160, 'Stockage +50 %', t => { t.resCapMul = (t.resCapMul ?? 1) * 1.5; }],
      ['Convoyeur long', 320, 'Portée de câble +30 %', t => { t.resRangeMul = (t.resRangeMul ?? 1) * 1.3; }]],
    ],
  },
  res_nuclear: {
    name: 'Centrale Nucléaire', cost: 340, cat: 'logistique', desc: "Transforme l'uranium en électricité (45 MW). Relie-la par câble aux pylônes, Laser, Tesla, Radar...",
    base: { mode: 'res_plant', range: 115 },
    paths: [
      [['Réacteur II', 420, 'Production +50 % MW', t => { t.resProdMul = (t.resProdMul ?? 1) * 1.5; }],
      ['Fusion froide', 980, 'Production x2 MW', t => { t.resProdMul = (t.resProdMul ?? 1) * 2; }]],
      [['Réseau haute tension', 240, 'Portée aura & câbles +35 %', t => { t.resRangeMul = (t.resRangeMul ?? 1) * 1.35; }],
      ['Refroidissement', 520, 'Stockage uranium x2', t => { t.resCapMul = (t.resCapMul ?? 1) * 2; }]],
    ],
  },
  res_pump: {
    name: 'Pompe à Pétrole', cost: 160, cat: 'logistique', desc: "Se pose près d'un gisement de pétrole. Extrait le pétrole brut.",
    base: { mode: 'res_extract' },
    paths: [
      [['Pompe haute pression', 200, 'Extraction +50 %', t => { t.resProdMul = (t.resProdMul ?? 1) * 1.5; }],
      ['Forage offshore', 440, 'Extraction x2', t => { t.resProdMul = (t.resProdMul ?? 1) * 2; }]],
      [['Cuve étendue', 150, 'Stockage +50 %', t => { t.resCapMul = (t.resCapMul ?? 1) * 1.5; }],
      ['Oléoduc long', 280, 'Portée tuyau +30 %', t => { t.resRangeMul = (t.resRangeMul ?? 1) * 1.3; }]],
    ],
  },
  res_fuel: {
    name: 'Raffinerie Carburant', cost: 250, cat: 'logistique', desc: 'Raffine le pétrole en carburant pour Escadrille, Char lourd et Lance-flammes (+35 % si électrifiée).',
    base: { mode: 'res_plant', range: 135 },
    paths: [
      [['Craquage catalytique', 280, 'Production +50 %', t => { t.resProdMul = (t.resProdMul ?? 1) * 1.5; }],
      ['Super-raffinerie', 620, 'Production x2', t => { t.resProdMul = (t.resProdMul ?? 1) * 2; }]],
      [['Citerne pressurisées', 200, 'Aura & portée +35 %', t => { t.resRangeMul = (t.resRangeMul ?? 1) * 1.35; }],
      ['Réservoir géant', 380, 'Stockage x2', t => { t.resCapMul = (t.resCapMul ?? 1) * 2; }]],
    ],
  },
  res_chem: {
    name: 'Usine Chimique & Cryo', cost: 260, cat: 'logistique', desc: 'Produit les agents chimiques & cryo pour Glu, Cryo-tour et Canon à glace (+35 % si électrifiée).',
    base: { mode: 'res_plant', range: 155 },
    paths: [
      [['Synthèse rapide', 290, 'Production +50 %', t => { t.resProdMul = (t.resProdMul ?? 1) * 1.5; }],
      ['Complexe cryo', 650, 'Production x2', t => { t.resProdMul = (t.resProdMul ?? 1) * 2; }]],
      [['Diffuseur large', 220, 'Aura & portée +35 %', t => { t.resRangeMul = (t.resRangeMul ?? 1) * 1.35; }],
      ['Cuves azote', 390, 'Stockage x2', t => { t.resCapMul = (t.resCapMul ?? 1) * 2; }]],
    ],
  },
  res_iron: {
    name: 'Mine de Fer', cost: 140, cat: 'logistique', desc: "Se pose près d'un gisement de fer. Extrait le minerai pour les munitions.",
    base: { mode: 'res_extract' },
    paths: [
      [['Excavatrice', 180, 'Extraction +50 %', t => { t.resProdMul = (t.resProdMul ?? 1) * 1.5; }],
      ['Mine automatisée', 420, 'Extraction x2', t => { t.resProdMul = (t.resProdMul ?? 1) * 2; }]],
      [['Wagonnets', 140, 'Stockage +50 %', t => { t.resCapMul = (t.resCapMul ?? 1) * 1.5; }],
      ['Convoyeur acier', 260, 'Portée conduit +30 %', t => { t.resRangeMul = (t.resRangeMul ?? 1) * 1.3; }]],
    ],
  },
  res_ammo: {
    name: 'Usine à Munitions', cost: 220, cat: 'logistique', desc: 'Produit balles, obus et bombes pour les tours balistiques et Escadrille dans son aura (165 px).',
    base: { mode: 'res_plant', range: 165 },
    paths: [
      [['Chaîne de montage', 260, 'Production +50 %', t => { t.resProdMul = (t.resProdMul ?? 1) * 1.5; }],
      ['Munitions enrichies', 620, 'Production x2 et +20 % dégâts aux tours livrées', t => { t.resProdMul = (t.resProdMul ?? 1) * 2; }]],
      [['Drones livreurs', 240, 'Aura de livraison +40 %', t => { t.resRangeMul = (t.resRangeMul ?? 1) * 1.4; }],
      ['Dépôt blindé', 340, 'Stockage x2', t => { t.resCapMul = (t.resCapMul ?? 1) * 2; }]],
    ],
  },
  res_runway: {
    name: 'Piste de Décollage', cost: 240, cat: 'logistique', desc: "Indispensable pour faire voler l'Escadrille (point de pivot) dans son rayon (190 px).",
    base: { mode: 'res_runway', range: 190 },
    paths: [
      [['Piste longue', 220, 'Rayon de contrôle +40 %', t => { t.resRangeMul = (t.resRangeMul ?? 1) * 1.4; }],
      ['Tour de contrôle', 450, 'Rayon +50 % supplémentaire', t => { t.resRangeMul = (t.resRangeMul ?? 1) * 1.5; }]],
      [['Balises nocturnes', 180, 'Rayon de contrôle +25 %', t => { t.resRangeMul = (t.resRangeMul ?? 1) * 1.25; }]],
    ],
  },
  res_hq: {
    name: 'QG (Stockage)', cost: 200, cat: 'logistique', desc: "Reçoit par câble le surplus des usines et foreuses (+200 de chaque ressource). Les améliorations des tours consomment ce stock.",
    base: { mode: 'res_storage' },
    paths: [
      [['Entrepôts', 260, 'Capacité x2', t => { t.resCapMul = (t.resCapMul ?? 1) * 2; }],
      ['Logistique avancée', 520, 'Capacité x2 supplémentaire', t => { t.resCapMul = (t.resCapMul ?? 1) * 2; }]],
      [['Convoyeur long', 140, 'Portée de câble +35 %', t => { t.resRangeMul = (t.resRangeMul ?? 1) * 1.35; }]],
    ],
  },
  res_depot: {
    name: 'Dépôt', cost: 120, cat: 'logistique', desc: "Point de collecte supplémentaire pour les producteurs éloignés du QG (+300 de chaque ressource).",
    base: { mode: 'res_storage' },
    paths: [
      [['Silos', 180, 'Capacité x2', t => { t.resCapMul = (t.resCapMul ?? 1) * 2; }]],
      [['Convoyeur long', 100, 'Portée de câble +35 %', t => { t.resRangeMul = (t.resRangeMul ?? 1) * 1.35; }]],
    ],
  },
  res_pylon: {
    name: 'Pylône / Relais', cost: 60, cat: 'logistique', desc: "Étend le réseau de câbles électriques et alimente les tours dans son aura (110 px).",
    base: { mode: 'res_relay', range: 110 },
    paths: [
      [['Haute tension', 110, 'Portée câble & aura +40 %', t => { t.resRangeMul = (t.resRangeMul ?? 1) * 1.4; }],
      ['Relais géant', 260, 'Portée câble & aura +50 %', t => { t.resRangeMul = (t.resRangeMul ?? 1) * 1.5; }]],
      [['Câblage renforcé', 90, 'Portée câble +25 %', t => { t.resRangeMul = (t.resRangeMul ?? 1) * 1.25; }]],
    ],
  },
  res_battery: {
    name: 'Batterie Industrielle', cost: 180, cat: 'logistique', desc: "Stocke l'excédent d'électricité (+300 MW·s) pour éviter les pannes de courant.",
    base: { mode: 'res_battery' },
    paths: [
      [['Cellules lithium', 220, 'Capacité x2 (600 MW·s)', t => { t.resCapMul = (t.resCapMul ?? 1) * 2; }],
      ['Supercondensateur', 480, 'Capacité x2.5 (1500 MW·s)', t => { t.resCapMul = (t.resCapMul ?? 1) * 2.5; }]],
      [['Connecteur long', 140, 'Portée câble +35 %', t => { t.resRangeMul = (t.resRangeMul ?? 1) * 1.35; }]],
    ],
  },
  res_conveyor: {
    name: 'Convoyeur / Relais', cost: 50, cat: 'logistique', desc: 'Relaie n’importe quelle ressource (fer, pétrole, uranium, munitions, chimie, électricité) sur toute la carte.',
    base: { mode: 'res_conveyor', range: 95 },
    paths: [
      [['Bande rapide', 90, 'Débit et aura +40 %', t => { t.resProdMul = (t.resProdMul ?? 1) * 1.4; t.resRangeMul = (t.resRangeMul ?? 1) * 1.4; }],
      ['Double voie', 220, 'Débit x2', t => { t.resProdMul = (t.resProdMul ?? 1) * 2; }]],
      [['Long convoyeur', 80, 'Portée de câble +45 %', t => { t.resRangeMul = (t.resRangeMul ?? 1) * 1.45; }]],
    ],
  },
  res_solar: {
    name: 'Panneau Solaire', cost: 190, cat: 'logistique', desc: 'Produit 22 MW d’électricité propre partout sans uranium (Méta Énergie Verte).',
    base: { mode: 'res_solar', range: 115 },
    paths: [
      [['Cellules haut rendement', 260, 'Production +50 % (33 MW)', t => { t.resProdMul = (t.resProdMul ?? 1) * 1.5; }],
      ['Centrale solaire', 580, 'Production x2 (66 MW)', t => { t.resProdMul = (t.resProdMul ?? 1) * 2; }]],
      [['Réseau étendu', 180, 'Aura & portée câble +35 %', t => { t.resRangeMul = (t.resRangeMul ?? 1) * 1.35; }]],
    ],
  },
  res_synth: {
    name: 'Assembleur Polyvalent', cost: 300, cat: 'logistique', desc: 'Usine multi-recettes commutable : Pétrochimie (Carburant+Chimie), Thermique (30 MW), ou Fonderie Export (Munitions + $/s).',
    base: { mode: 'res_synth', range: 155, synthRecipe: 0 },
    paths: [
      [['Turbines avancées', 320, 'Production +50 %', t => { t.resProdMul = (t.resProdMul ?? 1) * 1.5; }],
      ['Usine automatisée', 700, 'Production x2', t => { t.resProdMul = (t.resProdMul ?? 1) * 2; }]],
      [['Bras logistiques', 220, 'Aura & portée +35 %', t => { t.resRangeMul = (t.resRangeMul ?? 1) * 1.35; }],
      ['Tampon étendu', 360, 'Stockage x2', t => { t.resCapMul = (t.resCapMul ?? 1) * 2; }]],
    ],
  },
};
// Super évolutions : 5e niveau de chaque voie, une seule tour de chaque type peut l'avoir par voie.
const SUPER: Record<string, [Upgrade, Upgrade]> = {
  mitra: [['Ouragan de plomb', 12000, '5 balles par tir, +2 dégâts, +2 perforation', t => { t.multi = 5; t.dmg += 2; t.pierce += 2; }],
  ['Minigun céleste', 14000, 'Cadence x3, +2 dégâts', t => { t.rate *= .33; t.dmg += 2; }]],
  herisson: [['Maelström', 11000, '32 lames, +2 dégâts, +3 perforation', t => { t.burst = 32; t.dmg += 2; t.pierce += 3; }],
  ['Soleil ardent', 13000, '+60 portée, +3 dégâts, cadence x2', t => { t.range += 60; t.dmg += 3; t.rate *= .5; }]],
  roquette: [['Apocalypse', 18000, '+5 dégâts, 16 éclats, x3 aux dirigeables', t => { t.dmg += 5; t.frags = 16; t.blimpMul = Math.max(t.blimpMul, 3); }],
  ['Ogive nucléaire', 20000, 'Explosion gigantesque, +8 dégâts, cadence x2', t => { t.blast = 170; t.dmg += 8; t.rate *= .5; }]],
  givre: [['Hiver éternel', 10000, 'Gel de 3 s, +60 portée, +3 dégâts', t => { t.freeze = 3; t.range += 60; t.dmg += 3; }],
  ['Cœur de glace', 12000, '+6 dégâts par pulsation, cadence x2', t => { t.dmg += 6; t.rate *= .5; }]],
  sniper: [['Canon orbital', 20000, '80 dégâts, traverse 6 cibles, x3 aux dirigeables', t => { t.dmg = 80; t.pierce = 6; t.blimpMul = 3; }],
  ["Escouade d'élite", 16000, 'Cadence x3, +10 dégâts', t => { t.rate *= .33; t.dmg += 10; }]],
  glu: [['Glu dévorante', 12000, 'Ronge 3 couches par seconde, englue 6 bulles', t => { t.acid = .33; t.pierce = 6; }],
  ['Ambre', 11000, 'Fige les bulles 12 s, englue 8 bulles', t => { t.glueF = .02; t.glueT = 12; t.pierce = 8; }]],
  tesla: [['Colère divine', 20000, '+20 rebonds, +4 dégâts', t => { t.pierce += 20; t.dmg += 4; }],
  ['Réacteur à fusion', 22000, 'Cadence x3, +4 dégâts, x5 aux dirigeables', t => { t.rate *= .33; t.dmg += 4; t.blimpMul = 5; }]],
  avion: [['Escadrille complète', 22000, '32 balles par salve, +3 dégâts', t => { t.burst = 32; t.dmg += 3; }],
  ['Bombardier furtif', 20000, 'Cadence x2, +4 dégâts, +6 perforation', t => { t.rate *= .5; t.dmg += 4; t.pierce += 6; }]],
  char: [['Destructeur', 22000, '+15 dégâts, obus à large explosion', t => { t.dmg += 15; t.blast = 90; }],
  ['Mastodonte', 20000, 'Cadence x2,5, trois obus par tir', t => { t.rate *= .4; t.multi = 3; }]],
  radar: [['Satellite', 15000, 'Portée de soutien x2, tours à portée : cadence +35 %', t => { t.range *= 2; t.bRate = .74; }],
  ['État-major', 16000, 'Tours à portée : +2 dégâts, +30 % portée', t => { t.bDmg = 2; t.bRange = 1.3; }]],
  mine: [['Empire financier', 15000, '+1200 $ par vague', t => { t.income += 1200; }],
  ['Mine de diamants', 16000, '+1500 $ et +20 vies par vague', t => { t.income += 1500; t.heal = 20; }]],
  disque: [['Tourbillon', 14000, 'Quatre disques, +3 dégâts, +8 perforation', t => { t.multi = 4; t.dmg += 3; t.pierce += 8; }],
  ['Lame stellaire', 13000, 'Cadence x2,5, +3 dégâts, x5 aux dirigeables', t => { t.rate *= .4; t.dmg += 3; t.blimpMul = 5; }]],
  flamme: [['Phénix', 16000, 'Brûlure de 6 s, +3 dégâts, +40 portée', t => { t.burn = 6; t.dmg += 3; t.range += 40; }],
  ['Dragon ancien', 18000, 'Cône immense, +4 dégâts, +10 bulles touchées', t => { t.cone = 1.1; t.dmg += 4; t.pierce += 10; }]],
  usine: [['Champ de mines', 18000, 'Tas de 60 clous, +4 dégâts', t => { t.pierce = 60; t.dmg += 4; }],
  ['Méga-usine', 16000, 'Cadence x3, +2 dégâts', t => { t.rate *= .33; t.dmg += 2; }]],
  mortier: [['Pluie de feu', 16000, '+5 dégâts, brûlure de 6 s, explosion large', t => { t.dmg += 5; t.burn = 6; t.blast = 95; }],
  ['Batterie lourde', 18000, 'Cadence x3, +3 dégâts, étourdit 1,2 s', t => { t.rate *= .33; t.dmg += 3; t.stun = 1.2; }]],
  harpon: [['Léviathan', 18000, '+20 dégâts, grosse explosion', t => { t.dmg += 20; t.blast = 80; }],
  ['Chasseur de colosses', 20000, 'x25 aux dirigeables, 5 harpons', t => { t.blimpMul = 25; t.multi = 5; }]],
  laser: [['Prisme divin', 20000, 'Cinq rayons, +3 dégâts', t => { t.multi = 5; t.dmg += 3; }],
  ['Rayon annihilateur', 22000, '+8 dégâts, +6 bulles traversées', t => { t.dmg += 8; t.pierce += 6; }]],
  vent: [['Tornade', 12000, 'Repousse très loin, même les dirigeables, éclate 3 couches', t => { t.push = 180; t.dmg = 3; t.pushB = true; }],
  ['Tempête sans fin', 11000, 'Cadence x3, +60 portée', t => { t.rate *= .33; t.range += 60; }]],
  ruche: [['Ruche-mère', 15000, '10 drones, +2 dégâts', t => { t.drones = 10; t.dmg += 2; }],
  ['Escadron fantôme', 17000, 'Cadence x2,5, +4 dégâts', t => { t.rate *= .4; t.dmg += 4; }]],
  glacon: [['Comète glacée', 14000, '+4 dégâts, 10 éclats, x3 aux dirigeables', t => { t.dmg += 4; t.frags = 10; t.blimpMul = 3; }],
  ['Blizzard éternel', 13000, '5 projectiles, cadence x2, +2 dégâts', t => { t.multi = 5; t.rate *= .5; t.dmg += 2; }]],
  arbalete: [['Carreau du jugement', 16000, '+8 dégâts, 40 % de critiques', t => { t.dmg += 8; t.critChance = .4; }],
  ['Baliste royale', 17000, '5 carreaux, cadence x2, +3 dégâts', t => { t.multi = 5; t.rate *= .5; t.dmg += 3; }]],
  coffre: [['Banque centrale', 15000, 'Intérêts 35 %, plafond 80 000 $', t => { t.interest = .35; t.cap = 80000; }],
  ['Trésor national', 16000, '+1200 $ et +10 vies par vague', t => { t.income += 1200; t.heal = Math.max(t.heal, 10); }]],
  navire: [['Armada', 15000, '8 boulets, +4 dégâts, x5 aux dirigeables', t => { t.multi = 8; t.dmg += 4; t.blimpMul = 5; }],
  ['Flotte fantôme', 16000, 'Cadence x3, +3 dégâts', t => { t.rate *= .33; t.dmg += 3; }]],
  ver: [['Dévoreur des dunes', 14000, '+5 dégâts, +40 portée, x5 aux dirigeables', t => { t.dmg += 5; t.range += 40; t.blimpMul = 5; }],
  ['Séisme', 13000, 'Cadence x2, étourdit 1 s', t => { t.rate *= .5; t.stun = 1; }]],
  plante: [['Mâchoire primordiale', 15000, '+20 dégâts, x5 aux dirigeables', t => { t.dmg += 20; t.blimpMul = 5; }],
  ['Forêt vorace', 14000, 'Croque 10 bulles, cadence x2, +3 dégâts', t => { t.pierce = 10; t.rate *= .5; t.dmg += 3; }]],
};
for (const k in TOWERS) if (SUPER[k]) TOWERS[k].paths.forEach((p, i) => p.push(SUPER[k][i]));
export const TOWER_KEYS = Object.keys(TOWERS);
export const CATS: [TowerDef['cat'], string][] = [['tir', 'Tir'], ['zone', 'Zone'], ['soutien', 'Soutien'], ['logistique', 'Logistique']];
// Touches physiques (e.code) : même position en AZERTY et QWERTY
export const HOTKEYS = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0', 'Minus',
  'KeyU', 'KeyI', 'KeyO', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'KeyB', 'KeyN', 'KeyV', 'KeyX', 'KeyC', 'KeyF'];
export const HOTLABEL = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', ')', 'U', 'I', 'O', 'G', 'H', 'J', 'K', 'L', 'B', 'N', 'V', 'X', 'C', 'F'];
export const ABKEYS = ['KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT', 'KeyY'], ABLABEL = ['A', 'Z', 'E', 'R', 'T', 'Y'];

export const ABIL: Record<string, { n: string; cd: number; cost: number }> = {
  rafale: { n: 'Rafale infernale', cd: 45, cost: 350 }, lames: { n: 'Tempête de lames', cd: 40, cost: 400 }, orbitale: { n: 'Frappe orbitale', cd: 60, cost: 900 },
  glaciaire: { n: 'Ère glaciaire', cd: 50, cost: 450 }, ravitaillement: { n: 'Ravitaillement', cd: 60, cost: 150 }, maree: { n: 'Marée de glu', cd: 45, cost: 500 },
  tempete: { n: 'Tempête électrique', cd: 50, cost: 650 }, bombard: { n: 'Bombardement', cd: 45, cost: 800 }, salve: { n: 'Salve de 155', cd: 35, cost: 550 },
  commandement: { n: 'Commandement', cd: 60, cost: 1100 }, bourse: { n: 'Bourse', cd: 90, cost: 250 }, disque: { n: 'Disque géant', cd: 40, cost: 450 },
  fournaise: { n: 'Fournaise', cd: 40, cost: 550 }, tapis: { n: 'Tapis infini', cd: 45, cost: 600 }, barrage: { n: 'Barrage', cd: 45, cost: 650 },
  remorquage: { n: 'Remorquage', cd: 60, cost: 750 }, solaire: { n: 'Rayon solaire', cd: 50, cost: 850 }, ouragan: { n: 'Ouragan', cd: 55, cost: 550 },
  nuee: { n: 'Nuée', cd: 45, cost: 700 }, zero: { n: 'Zéro absolu', cd: 50, cost: 600 }, mortel: { n: 'Tir mortel', cd: 50, cost: 650 }, marche: { n: 'Salle des marchés', cd: 120, cost: 400 },
};
export const abilityCost = (k: string, wave: number, noCash = false): number => {
  if (noCash) return 0;
  const base = ABIL[k]?.cost ?? 0;
  const scale = wave > 80 ? 1 + (wave - 80) * 0.02 : 1;
  return Math.round(base * scale / 10) * 10;
};

export const TRAPS: Record<string, { name: string; short: string; icon: string; cost: number; desc: string }> = {
  clous: { name: 'Tapis de clous', short: 'Clous', icon: 'map-pin', cost: 40, desc: 'Posé sur le chemin : éclate 20 couches puis disparaît (ou en fin de vague).' },
  bombe: { name: 'Mine terrestre', short: 'Mine', icon: 'alert-triangle', cost: 75, desc: 'Posée sur le chemin : explose au passage (4 dégâts, grande zone).' },
  colle: { name: 'Flaque de glu', short: 'Glu', icon: 'sparkles', cost: 55, desc: 'Posée sur le chemin : englue les 30 premières bulles qui passent.' },
};

// ---------- Cartes : tuiles Kenney (sol / chemin), un ou deux chemins ----------
// Nouvelles cartes en fin de liste : l'index sert de clé aux records et sauvegardes.
const MAP_SRC: Omit<MapDef, 'P' | 'zones'>[] = [
  {
    name: 'Prairie', level: 'Débutant', ground: 158, road: 159, edge: '#7b5530', decor: [131, 132, 134, 135, 136, 137],
    paths: [[[-40, 96], [224, 96], [224, 288], [96, 288], [96, 544], [480, 544], [480, 192], [736, 192], [736, 448], [1064, 448]]]
  },
  {
    name: 'Dunes', level: 'Débutant', ground: 161, road: 160, edge: '#6f7f86', decor: [133, 135, 136, 137, 138],
    paths: [[[-40, 560], [160, 560], [160, 96], [384, 96], [384, 448], [608, 448], [608, 96], [864, 96], [864, 680]]]
  },
  {
    name: 'Oasis', level: 'Intermédiaire', ground: 158, road: 161, edge: '#c9a46a', decor: [131, 133, 134, 135],
    paths: [[[-40, 180], [720, 180], [720, 520], [320, 520], [320, 70], [900, 70], [900, 680]]]
  },
  {
    name: 'Carrière', level: 'Intermédiaire', ground: 160, road: 159, edge: '#5a3d22', decor: [136, 137, 138, 132],
    paths: [[[512, -40], [512, 80], [920, 80], [920, 560], [100, 560], [100, 200], [780, 200], [780, 440], [260, 440], [260, 320], [600, 320]]]
  },
  {
    name: 'Deux routes', level: 'Avancé', ground: 159, road: 160, edge: '#55636a', decor: [132, 136, 137, 138], startBonus: 150,
    paths: [[[-40, 100], [220, 100], [220, 275], [460, 275], [460, 140], [740, 140], [740, 275], [1064, 275]],
    [[-40, 540], [220, 540], [220, 365], [460, 365], [460, 500], [740, 500], [740, 365], [1064, 365]]]
  },
  {
    name: 'Éclair', level: 'Expert', ground: 161, road: 159, edge: '#7b5530', decor: [133, 135, 136, 138],
    paths: [[[1064, 110], [620, 110], [420, 530], [-40, 530]]]
  },
  {
    name: 'Serpentin', level: 'Débutant', ground: 161, road: 159, edge: '#7b5530', decor: [133, 135, 136, 137],
    paths: [[[80, -40], [80, 560], [252, 560], [252, 80], [424, 80], [424, 560], [596, 560], [596, 80], [768, 80], [768, 560], [940, 560], [940, -40]]]
  },
  {
    name: 'Lagon', level: 'Intermédiaire', ground: 158, road: 160, edge: '#55636a', decor: [131, 132, 134, 136],
    paths: [[[-40, 320], [160, 320], [160, 80], [860, 80], [860, 560], [160, 560], [160, 440], [700, 440], [700, 210], [320, 210], [320, 320], [540, 320]]]
  },
  {
    name: 'Croisement', level: 'Avancé', ground: 158, road: 159, edge: '#7b5530', decor: [131, 132, 135, 137], startBonus: 150,
    paths: [[[-40, 100], [240, 100], [240, 230], [420, 230], [604, 410], [784, 410], [784, 530], [1064, 530]],
    [[-40, 540], [240, 540], [240, 410], [420, 410], [604, 230], [784, 230], [784, 110], [1064, 110]]]
  },
  {
    name: 'Autoroute', level: 'Expert', ground: 160, road: 159, edge: '#5a3d22', decor: [136, 137, 138, 132],
    paths: [[[-40, 320], [1064, 320]]]
  },
  {
    name: 'Spirale', level: 'Avancé', ground: 161, road: 160, edge: '#6f7f86', decor: [133, 135, 137, 138],
    paths: [[[-40, 60], [960, 60], [960, 580], [70, 580], [70, 170], [850, 170], [850, 470], [180, 470], [180, 290], [620, 290]]]
  },
  {
    name: 'Trois voies', level: 'Expert', ground: 158, road: 161, edge: '#c9a46a', decor: [131, 132, 134, 135], startBonus: 250,
    paths: [[[-40, 95], [320, 95], [320, 240], [720, 240], [720, 130], [1064, 130]],
    [[-40, 320], [240, 320], [240, 280], [520, 280], [520, 360], [800, 360], [800, 320], [1064, 320]],
    [[-40, 545], [320, 545], [320, 400], [720, 400], [720, 510], [1064, 510]]]
  },
];

// ---------- Terrains : sol de la carte + taches (eau, herbe, sable) près du chemin, pour les tours à terrain imposé ----------
const GROUND_T: Record<number, Terrain> = { 158: 'herbe', 159: 'terre', 160: 'roche', 161: 'sable' };
export const baseTerrain = (m: Pick<MapDef, 'ground'>) => GROUND_T[m.ground] ?? 'terre';
function genZones(ground: number, P: Path[], seed: number): Zone[] {
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, base = GROUND_T[ground], zones: Zone[] = [];
  const clear = (x: number, y: number, r: number, own: Zone | null) => x - r > 14 && y - r > 14 && x + r < W - 14 && y + r < H - 14 &&
    pathDist({ P }, x, y) > r + 34 && zones.every(z => z === own || z.c.every(([a, b, q]) => Math.hypot(a - x, b - y) > q + r + 30));
  for (const k of ['eau', 'herbe', 'sable'] as Terrain[]) {
    if (k === base) continue;
    for (let R = 70; R >= 30; R -= 10) {
      let best: Zone | null = null, bd = Infinity;
      for (let i = 0; i < 400; i++) { // la tache la plus proche du chemin : c'est là qu'une tour sert
        const x = rnd() * W, y = rnd() * H;
        if (!clear(x, y, R, null)) continue;
        const d = pathDist({ P }, x, y);
        if (d < bd) { bd = d; best = { k, c: [[x, y, R]] }; }
      }
      if (!best) continue;
      zones.push(best);
      const [x, y] = best.c[0];
      for (let j = 0; j < 3; j++) { // quelques lobes pour une forme moins ronde
        const a = rnd() * TAU, r = R * (.45 + rnd() * .25), x2 = x + Math.cos(a) * R * .75, y2 = y + Math.sin(a) * R * .75;
        if (clear(x2, y2, r, best)) best.c.push([x2, y2, r]);
      }
      break;
    }
  }
  return zones;
}
export function terrainAt(m: MapDef, x: number, y: number): Terrain {
  for (const z of m.zones) if (z.c.some(([a, b, r]) => (a - x) ** 2 + (b - y) ** 2 <= r * r)) return z.k;
  return baseTerrain(m);
}
// Une tour à terrain imposé ne va que là ; les autres vont partout sauf sur l'eau.
export function terrainOk(m: MapDef, x: number, y: number, k?: string) {
  const need = k ? TOWERS[k]?.terrain : undefined, here = terrainAt(m, x, y);
  return need ? here === need : here !== 'eau';
}
export const MAPS: MapDef[] = MAP_SRC.map((m, i) => { const P = m.paths.map(prepPath); return { ...m, P, zones: genZones(m.ground, P, 7 + i * 131) }; });
console.assert(MAPS.every(m => (['eau', 'herbe', 'sable'] as Terrain[]).every(k => baseTerrain(m) === k || m.zones.some(z => z.k === k))), 'terrains');

export const MODES: GameMode[] = [
  { k: 'std', name: 'Standard', desc: 'Survis à toutes les vagues pour gagner la médaille.' },
  { k: 'apoc', name: 'Apocalypse', desc: "Les vagues s'enchaînent sans pause et sans fin. Tiens le plus longtemps possible." },
  { k: 'defl', name: 'Déflation', desc: '20 000 $ au départ, puis plus aucun gain. Mines et coffres interdits.', ban: ['mine', 'coffre'], money: 20000, noCash: true },
  { k: 'half', name: 'Demi-argent', desc: 'Les bulles rapportent moitié moins.', cashMul: .5 },
  { k: 'eco', name: 'Disette', desc: 'Aucun bonus de fin de vague, mines et coffres interdits.', ban: ['mine', 'coffre'], noBonus: true },
  { k: 'hard', name: 'Sans retour', desc: 'Impossible de vendre une tour. Les améliorations sont limitées au niveau 3.', noSell: true, maxTier: 3 },
  { k: 'fast', name: 'Turbo', desc: 'Toutes les bulles vont 40 % plus vite.', fastBubbles: true },
  { k: 'res', name: 'Ressources', desc: 'Mode logistique : exploite les gisements, construis des usines, tire des câbles et alimente tes tours !', money: 1100, resources: true },
];

// Rang du joueur : l'XP gagnée à chaque vague débloque les tours.
export const TOWER_RANK: Record<string, number> = {
  mitra: 1, herisson: 1, glu: 2, disque: 2, roquette: 3, glacon: 3, givre: 4, arbalete: 4, sniper: 5, flamme: 5, mine: 6, ruche: 6,
  tesla: 7, usine: 7, char: 8, coffre: 8, mortier: 9, radar: 9, avion: 10, harpon: 11, laser: 12, vent: 13,
  plante: 3, ver: 5, navire: 6,
  res_uranium: 1, res_nuclear: 1, res_pump: 1, res_fuel: 1, res_chem: 1, res_iron: 1, res_ammo: 1, res_runway: 1, res_pylon: 1, res_battery: 1, res_hq: 1, res_depot: 1,
  res_conveyor: 1, res_solar: 1, res_synth: 1,
};
export const xpFor = (r: number) => 100 * (r - 1) * r / 2;
export const rankOf = (xp: number) => { let r = 1; while (xp >= xpFor(r + 1)) r++; return r; };
console.assert(rankOf(0) === 1 && rankOf(100) === 2 && rankOf(299) === 2 && rankOf(300) === 3, 'rangs');
// Prochaine tour à débloquer : de quoi garder un objectif en vue (null quand tout est débloqué).
export function nextUnlock(xp: number) {
  const r = rankOf(xp), k = Object.keys(TOWER_RANK).filter(t => TOWER_RANK[t] > r).sort((a, b) => TOWER_RANK[a] - TOWER_RANK[b])[0];
  return k ? { k, rank: TOWER_RANK[k], need: xpFor(TOWER_RANK[k]) - xp } : null;
}
console.assert(nextUnlock(0)?.rank === 2 && nextUnlock(1e9) === null, 'prochain déblocage');

// ---------- Défi du jour : même carte, difficulté et mode pour tout le monde, partie courte ----------
export const DAILY_WAVES = 30, DAILY_XP = 300;
export const today = (d = new Date()) => Math.floor((d.getTime() - d.getTimezoneOffset() * 6e4) / 864e5); // jour local
export function dailyOf(day: number) {
  let s = day * 2654435761 % 2147483647 || 1;
  const rnd = () => (s = s * 16807 % 2147483647) / 2147483647;
  const modes = MODES.map((_, i) => i).filter(i => MODES[i].k !== 'apoc' && !MODES[i].resources); // l'Apocalypse et Ressources ne sont pas dans le défi du jour
  // Facile ou Moyen seulement : le défi doit rester à la portée d'un joueur qui revient chaque jour
  return { mi: Math.floor(rnd() * MAPS.length), di: Math.floor(rnd() * 2), mode: modes[Math.floor(rnd() * modes.length)] };
}
// Bonus de série : +50 XP par jour consécutif, plafonné à 10 jours.
export const dailyXp = (streak: number) => DAILY_XP + 50 * (Math.min(10, Math.max(1, streak)) - 1);
console.assert(dailyOf(20000).mi === dailyOf(20000).mi && dailyOf(20000).mode !== 1 && dailyXp(1) === 300 && dailyXp(30) === 750, 'défi du jour');

// ---------- Bonus de vague : toutes les 5 vagues, 1 à choisir parmi 3 (b : effet durable, cumulable 3 fois ; sans b : effet immédiat) ----------
export const PERK_EVERY = 5;
export const PERKS: Record<string, { n: string; d: string; icon: string; cash?: boolean; b?: (B: Bonus) => void }> = {
  cadence: { n: 'Tirs rapides', d: '+8 % de cadence pour toutes les tours', icon: 'clock', b: B => { B.rate *= .92; } },
  portee: { n: 'Longue-vue', d: '+8 % de portée pour toutes les tours', icon: 'search', b: B => { B.range *= 1.08; } },
  perfo: { n: 'Pointes affûtées', d: '+1 perforation pour toutes les tours', icon: 'arrow-up', b: B => { B.pierce++; } },
  blimp: { n: 'Anti-dirigeable', d: '+25 % de dégâts aux dirigeables et aux boss', icon: 'crown', b: B => { B.blimp += .25; } },
  soldes: { n: 'Soldes', d: '-6 % sur les tours et les améliorations', icon: 'card', b: B => { B.cost *= .94; } },
  butin: { n: 'Butin', d: "+15 % d'argent par bulle éclatée", icon: 'piggy-bank', cash: true, b: B => { B.cash += .15; } },
  prime: { n: 'Prime de vague', d: '+60 $ à chaque fin de vague', icon: 'star', cash: true, b: B => { B.bonus += 60; } },
  magot: { n: 'Magot', d: 'Une grosse somme tout de suite (300 $ + 40 $ par vague passée)', icon: 'sparkles', cash: true },
  vies: { n: 'Trousse de secours', d: '+15 % de tes vies de départ, tout de suite', icon: 'heart' },
  apex: { n: 'Surpuissance', d: '+12 % de dégâts pour toutes les tours', icon: 'star', b: B => { B.dmgMul = (B.dmgMul ?? 1) * 1.12; } },
  anti_emp: { n: 'Blindage IEM', d: '-45 % de coût et de durée de sabotage IEM', icon: 'zap', b: B => { B.empResist = Math.min(0.8, (B.empResist ?? 0) + 0.45); } },
};

// ---------- Laboratoire : améliorations permanentes payées en jetons (1 par niveau de difficulté toutes les 10 vagues, plus victoires et missions) ----------
export const LAB: Record<string, { n: string; d: string; icon: string }> = {
  depart: { n: 'Capital de départ', d: '+50 $ au début de chaque partie', icon: 'piggy-bank' },
  vies: { n: 'Réserves', d: '+4 % de vies', icon: 'heart' },
  cadence: { n: 'Entraînement', d: '+2 % de cadence de tir', icon: 'clock' },
  portee: { n: 'Optique', d: '+2 % de portée', icon: 'search' },
  butin: { n: 'Négoce', d: "+3 % d'argent par bulle", icon: 'card' },
  revente: { n: 'Brocante', d: '+2 % à la revente', icon: 'arrow-left' },
  xp: { n: 'Érudition', d: "+5 % d'XP par vague", icon: 'star' },
};
export const LAB_COST = [3, 6, 10, 15, 20]; // prix de chaque niveau

// ---------- Maîtrise : chaque type de tour gagne un niveau (+3 % de cadence) à force d'éclater des bulles ----------
export const MAST = [500, 2500, 10000, 40000, 150000];
export const mastLvl = (pops = 0) => MAST.filter(m => pops >= m).length;

// ---------- Missions du jour : 3 objectifs tirés selon le jour, mesurés depuis le début de la journée ----------
export const QUEST_XP = 150, QUEST_TOK = 2;
export const QUESTS: { k: QuestKey; n: number; txt: string }[] = [
  { k: 'pops', n: 2000, txt: 'Éclater 2 000 bulles' }, { k: 'blimps', n: 5, txt: 'Abattre 5 dirigeables' }, { k: 'bosses', n: 1, txt: 'Vaincre un boss' },
  { k: 'abilities', n: 5, txt: 'Lancer 5 capacités' }, { k: 'golds', n: 2, txt: 'Éclater 2 bulles dorées' }, { k: 'towers', n: 30, txt: 'Poser 30 tours' },
  { k: 'waves', n: 40, txt: 'Terminer 40 vagues' }, { k: 'wins', n: 1, txt: 'Gagner une partie' },
];
export function questsOf(day: number): number[] {
  let s = day * 40503 % 2147483647 || 1;
  const pool = QUESTS.map((_, i) => i), out: number[] = [];
  while (out.length < 3) out.push(pool.splice((s = s * 16807 % 2147483647) % pool.length, 1)[0]);
  return out;
}
console.assert(new Set(questsOf(20000)).size === 3 && questsOf(7).join() === questsOf(7).join() && mastLvl(499) === 0 && mastLvl(2500) === 2, 'missions et maîtrise');

export const DIFFS: Diff[] = [
  { name: 'Facile', lives: 200, money: 650, cost: .85, waves: 40, sell: .8, boss: .3 },
  { name: 'Moyen', lives: 150, money: 650, cost: 1, waves: 60, sell: .75, boss: .6 },
  { name: 'Difficile', lives: 100, money: 650, cost: 1.08, waves: 80, sell: .7, boss: .85 },
  { name: 'Impossible', lives: 1, money: 650, cost: 1.2, waves: 100, sell: .7, boss: 1 },
];

// ---------- Vagues : budget de couches (RBE) croissant, composition selon les types débloqués ----------
const UNLOCK: [string, number][] = [['red', 1], ['blue', 2], ['green', 5], ['yellow', 10], ['pink', 13], ['swift', 15], ['black', 16], ['white', 18],
['purple', 30], ['zebra', 22], ['lead', 24], ['ghost', 34], ['rainbow', 27], ['ceramic', 32], ['d1', 40],
['parasite', 48], ['mecha', 56], ['d2', 60], ['titan_shield', 64], ['drone_emp', 65], ['ddt', 70], ['aegis', 72], ['d3', 80], ['saboteur', 82], ['phantom_blimp', 84], ['d4', 95], ['behemoth', 110]];
const budget = (n: number) => 10 * n + .55 * n * n + (n > 40 ? 1500 * (1.1 ** Math.min(45, n - 40) - 1) : 0) + (n > 85 ? 80000 * (1.075 ** (n - 85) - 1) : 0);
export const BOSS_WAVES: Record<number, [string, number][]> = {
  25: [['boss1', 1]], 40: [['d1', 1]], 50: [['boss2', 1]], 60: [['d2', 1]], 75: [['boss3', 1]], 80: [['d3', 1]],
  90: [['boss4', 1]], 100: [['boss3', 1], ['boss4', 1]], 105: [['d4', 1]], 115: [['boss5', 1]], 120: [['boss4', 2]], 125: [['boss4', 1], ['boss5', 1]],
  135: [['boss6', 1]],
};
export const isBossWave = (n: number) => (BOSS_WAVES[n] ?? []).some(([t]) => BT[t].boss > 0) || (n > 135 && n % 15 === 0);

export const WAVE_VARIANTS: WaveVariant[] = [
  { k: 'blitz', n: 'Raid Furtif', tag: 'Furtif', color: '#0369a1', speedMul: 1.18, desc: 'Unités rapides et camouflées : prévoyez des détecteurs et du contrôle.' },
  { k: 'armor', n: 'Armada Blindée', tag: 'Blindage', color: '#b45309', hpMul: 1.22, desc: 'Dirigeables et Mécas fortifiés (+22 % PV) : percez le blindage.' },
  { k: 'phalanx', n: 'Phalange Prismatique', tag: 'Prisme', color: '#7e22ce', desc: 'Bastions prismatiques et Égides anti-magie : variez les types de dégâts.' },
  { k: 'jamming', n: 'Assaut Cyber-IEM', tag: 'Cyber', color: '#0e7490', desc: 'Drones IEM et Saboteurs en pointe : protégez vos tours avec des Radars.' },
  { k: 'spectral', n: 'Marée Spectrale', tag: 'Spectre', color: '#4338ca', desc: 'Spectres astraux intangibles par phases : couvrez tout le parcours.' },
  { k: 'juggernaut', n: 'Convoi Titan', tag: 'Titan', color: '#b91c1c', hpMul: 1.15, desc: 'Colosses lourds à très hauts PV : test pur de dégâts monocible.' },
  { k: 'surge', n: 'Assaut Combiné', tag: 'Combiné', color: '#be123c', speedMul: 1.15, desc: 'Escadron tactique mixte (+15 % vitesse) : menace rapide, lourde et blindée.' },
];
export const ANOMALIES = WAVE_VARIANTS;
export function waveAnomaly(n: number): WaveVariant | null {
  if (n < 45) return null;
  if (isBossWave(n)) return WAVE_VARIANTS[6];
  return WAVE_VARIANTS[(n - 45) % WAVE_VARIANTS.length];
}

function pushGroup(G: Group[], t: string, c: number, camo = false, rg = false, fort = false) {
  if (c <= 0) return;
  const same = G.find(g => g.t === t && !!g.camo === camo && !!g.rg === rg && !!g.fort === fort);
  if (same) same.c += c;
  else G.push({ t, c, camo, rg, fort });
}

export function waveGroups(n: number): Group[] {
  const avail = UNLOCK.filter(u => u[1] <= n).map(u => u[0]);
  let B = budget(n);
  const G: Group[] = [];
  const anom = waveAnomaly(n);
  const boss = BOSS_WAVES[n] ?? (n > 135 && n % 15 === 0
    ? [[n % 30 === 0 ? 'boss6' : 'boss5', Math.max(1, Math.floor((n - 95) / 40))]] as [string, number][]
    : null);
  if (boss) { for (const [t, c] of boss) pushGroup(G, t, c); B *= BT[boss[0][0]].boss ? .35 : .5; }

  // Vagues 45+ : variantes tactiques structurées avec unités/dirigeables d'élite (aucun spam de mini-ballons).
  if (n >= 45 && anom) {
    const heavyBlimp = n >= 110 ? 'behemoth' : n >= 95 ? 'd4' : n >= 80 ? 'd3' : n >= 60 ? 'd2' : 'd1';
    const midBlimp = n >= 84 ? 'phantom_blimp' : n >= 64 ? 'titan_shield' : n >= 60 ? 'd2' : 'd1';
    const fastElite = n >= 70 ? 'ddt' : 'parasite';
    const alloc = (t: string, frac: number, maxC: number, camo = false, rg = false, fort = false) => {
      const unitRbe = BT[t].rbe * (fort ? 1.8 : 1);
      const c = Math.max(1, Math.min(maxC, Math.round((B * frac) / Math.max(1, unitRbe))));
      pushGroup(G, t, c, camo || t === 'ddt', rg, fort);
    };

    switch (anom.k) {
      case 'blitz':
        alloc(fastElite, .48, 16, true, false, n >= 95);
        alloc(n >= 48 ? 'parasite' : 'swift', .3, 24, true, n >= 55, false);
        alloc('ghost', .22, 18, true, true, false);
        break;
      case 'armor':
        alloc(heavyBlimp, .55, 14, false, false, true);
        alloc(n >= 56 ? 'mecha' : 'lead', .27, 16, false, false, true);
        alloc('ceramic', .18, 22, false, false, true);
        break;
      case 'phalanx':
        alloc(n >= 64 ? 'titan_shield' : 'd1', .48, 12, false, false, n >= 90);
        alloc(n >= 72 ? 'aegis' : 'purple', .32, 16, n >= 85, false, n >= 80);
        alloc('ceramic', .2, 20, false, true, true);
        break;
      case 'jamming':
        alloc(n >= 65 ? 'drone_emp' : 'ceramic', .36, 16, n >= 80, false, false);
        if (n >= 82) alloc('saboteur', .26, 10, false, false, n >= 105);
        alloc(midBlimp, .38, 12, n >= 70, false, n % 2 === 0);
        break;
      case 'spectral':
        alloc(n >= 84 ? 'phantom_blimp' : 'd1', .5, 12, false, false, n >= 100);
        alloc('ghost', .28, 20, n >= 65, true, false);
        alloc('rainbow', .22, 20, false, true, false);
        break;
      case 'juggernaut':
        alloc(heavyBlimp, .68, 12, false, false, n >= 75);
        alloc(n >= 56 ? 'mecha' : 'ceramic', .32, 16, false, false, true);
        break;
      default:
        alloc(heavyBlimp, .44, 12, false, false, n >= 70);
        alloc(fastElite, .3, 14, true, false, false);
        alloc(n >= 72 ? 'aegis' : 'mecha', .26, 14, false, false, true);
        break;
    }
    if (n >= 80 && anom.k !== 'jamming' && n % 3 === 0) {
      pushGroup(G, n >= 95 ? 'saboteur' : 'drone_emp', Math.min(8, 2 + Math.floor((n - 75) / 10)));
    }
    if (n % 10 === 5) pushGroup(G, 'gold', 1 + Math.floor(n / 30));
    return G;
  }

  const ti = Math.max(0, avail.findLastIndex(t => BT[t].rbe * 10 <= B));
  const mix: [string, number][] = [[avail[ti], .45], [avail[Math.max(0, ti - 1)], .3], [avail[Math.max(0, ti - 3)], .25]];
  mix.forEach(([t, f], i) => {
    const rawC = Math.max(1, Math.round(B * f / BT[t].rbe));
    const camo = t === 'ddt' || (n >= 20 && !BT[t].blimp && ((i === 1 && n % 2 === 0) || (i === 0 && n >= 45 && n % 3 === 0)));
    const rg = n >= 25 && !BT[t].blimp && !BT[t].unit && t !== 'lead' && ((i === 2 && n % 3 !== 0) || (i === 0 && n >= 50 && n % 2 === 1));
    pushGroup(G, t, rawC, camo, rg, false);
  });
  if (n % 10 === 5) pushGroup(G, 'gold', 1 + Math.floor(n / 30)); // bulle dorée bonus
  return G;
}

export function buildQueue(n: number, nPaths: number): QueueItem[] {
  const q: QueueItem[] = [];
  let start = 0, k = 0;
  const anom = waveAnomaly(n);
  const pace = Math.max(.24, (1 - n / 90) * ((anom?.speedMul ?? 1) > 1.1 ? .78 : 1));
  for (const g of waveGroups(n)) {
    const base = BT[g.t].boss ? 6 : BT[g.t].blimp ? 2.2 : BT[g.t].unit ? .75 : g.t === 'ceramic' ? .5 : .38;
    const gap = Math.max(.05, Math.min(base * pace, 20 / g.c));
    for (let i = 0; i < g.c; i++) q.push({ t: g.t, time: start + i * gap, camo: g.camo, rg: g.rg, fort: g.fort, p: k++ % nPaths });
    start += g.c * gap * .55 + .5;
  }
  return q.sort((a, b) => a.time - b.time);
}
console.assert(waveGroups(1).length === 1 && waveGroups(1)[0].t === 'red', 'vague 1');
console.assert(waveGroups(25).some(g => g.t === 'boss1') && buildQueue(30, 2).length > 20, 'vagues');

// ---------- Succès ----------
export const ACHIEVEMENTS: Achievement[] = [
  { id: 'pop1k', n: 'Éclateur', d: 'Éclater 1 000 bulles', icon: 'sparkles', test: s => s.pops >= 1000 },
  { id: 'pop10k', n: 'Machine à éclater', d: 'Éclater 10 000 bulles', icon: 'sparkles', test: s => s.pops >= 10000 },
  { id: 'pop100k', n: 'Légende du pop', d: 'Éclater 100 000 bulles', icon: 'sparkles', test: s => s.pops >= 100000 },
  { id: 'gold', n: "Chercheur d'or", d: 'Éclater 10 bulles dorées', icon: 'piggy-bank', test: s => s.golds >= 10 },
  { id: 'blimp1', n: 'Chasseur de dirigeables', d: 'Abattre un dirigeable', icon: 'star', test: s => s.blimps >= 1 },
  { id: 'blimp100', n: 'Fléau des airs', d: 'Abattre 100 dirigeables', icon: 'star', test: s => s.blimps >= 100 },
  { id: 'boss1', n: 'Tueur de géants', d: 'Vaincre un boss', icon: 'crown', test: s => s.bosses >= 1 },
  { id: 'hydra', n: "L'Hydre est tombée", d: "Vaincre l'Hydre", icon: 'crown', test: s => s.hydra >= 1 },
  { id: 'cyber', n: 'Pare-feu brisé', d: 'Vaincre le Cyber-Titan', icon: 'zap', test: s => (s.cyber ?? 0) >= 1 },
  { id: 'singularity', n: 'Horizon des événements', d: 'Vaincre la Singularité (vague 135)', icon: 'crown', test: s => (s.singularity ?? 0) >= 1 },
  { id: 'win0', n: 'Premiers pas', d: 'Gagner une partie en Facile', icon: 'check', test: s => s.winDiffs.includes(0) },
  { id: 'win1', n: 'Stratège', d: 'Gagner une partie en Moyen', icon: 'check', test: s => s.winDiffs.includes(1) },
  { id: 'win2', n: 'Général', d: 'Gagner une partie en Difficile', icon: 'check', test: s => s.winDiffs.includes(2) },
  { id: 'win3', n: 'Intouchable', d: 'Gagner une partie en Impossible', icon: 'crown', test: s => s.winDiffs.includes(3) },
  { id: 'perfect', n: 'Sans une égratignure', d: 'Gagner sans perdre une seule vie', icon: 'heart', test: s => s.perfect },
  { id: 'apoc30', n: 'Survivant', d: 'Atteindre la vague 30 en Apocalypse', icon: 'clock', test: s => s.apocBest >= 30 },
  { id: 'defl', n: 'Économe', d: 'Gagner en Déflation', icon: 'piggy-bank', test: s => s.winModes.includes('defl') },
  { id: 'hard', n: 'Pas de regrets', d: 'Gagner en Sans retour', icon: 'lock', test: s => s.winModes.includes('hard') },
  { id: 'tier4', n: 'Spécialiste', d: 'Amener une tour au niveau 4', icon: 'arrow-up', test: s => s.t4types.length >= 1 },
  { id: 'tier4x10', n: 'Collectionneur', d: 'Niveau 4 sur 10 types de tours différents', icon: 'grid', test: s => s.t4types.length >= 10 },
  { id: 'towers500', n: 'Bâtisseur', d: 'Poser 500 tours au total', icon: 'home', test: s => s.towers >= 500 },
  { id: 'ab50', n: 'Pouvoirs', d: 'Utiliser 50 capacités', icon: 'sparkles', test: s => s.abilities >= 50 },
  { id: 'sell100', n: 'Brocanteur', d: 'Vendre 100 tours', icon: 'card', test: s => s.sold >= 100 },
  { id: 'rich', n: 'Millionnaire', d: 'Avoir 20 000 $ en même temps', icon: 'piggy-bank', test: s => s.maxMoney >= 20000 },
  { id: 'rank10', n: 'Vétéran', d: 'Atteindre le rang 10', icon: 'star', test: (_s, p) => rankOf(p.xp) >= 10 },
  { id: 'rank20', n: 'Maître', d: 'Atteindre le rang 20', icon: 'crown', test: (_s, p) => rankOf(p.xp) >= 20 },
  { id: 'combo500', n: 'Réaction en chaîne', d: "Faire un combo de 500 bulles éclatées d'affilée", icon: 'sparkles', test: s => s.combo >= 500 },
  { id: 'daily7', n: 'Fidèle au poste', d: 'Réussir le défi du jour 7 jours de suite', icon: 'clock', test: (_s, p) => p.daily.streak >= 7 },
  { id: 'lab10', n: 'Chercheur', d: 'Acheter 10 niveaux au laboratoire', icon: 'search', test: (_s, p) => Object.values(p.lab).reduce((a, v) => a + v, 0) >= 10 },
  { id: 'mast3', n: "Maître d'armes", d: 'Atteindre la maîtrise 3 avec une tour', icon: 'arrow-up', test: (_s, p) => Object.values(p.mast).some(v => mastLvl(v) >= 3) },
  { id: 'maps', n: 'Globe-trotter', d: 'Gagner sur 6 cartes différentes', icon: 'globe', test: s => s.mapsWon.length >= 6 },
  { id: 'devmode', n: 'Mode développeur', d: 'Écrire « devmode » : bonus secret et maîtrise rapide du mode Turbo', icon: 'sparkles', secret: true, test: () => false },
  { id: 'konami', n: 'Code Konami', d: "Entrer le code secret : débloque l'IA qui joue à ta place", icon: 'sparkles', secret: true, test: () => false },
];
