// IA qui joue à la place du joueur (débloquée par le code Konami).
// Principe : on lit la composition des prochaines vagues, chemin par chemin (couches, camouflage,
// bulles résistantes, dirigeables et boss), on estime ce que chaque tour inflige selon sa mécanique
// et la portion de chaque chemin qu'elle couvre, puis on achète l'action (nouvelle tour ou
// amélioration, notée sur la meilleure suite d'améliorations qu'elle ouvre) qui comble le plus
// gros manque par dollar. Quand la défense est assurée, l'argent part dans l'économie.
// Banc d'essai : node scripts/bot-bench.mjs
import { BT, H, MODES, TOWERS, TOWER_KEYS, TRAPS, W, buildQueue, isBossWave, pathDist, posAt, terrainOk, waveAnomaly } from './data';
import {
  abilityGroups, buyUpgrade, canPlace, placeTower, placeTrap, priceOf, rebootTower, sell, sellValue, startWave, toggleOverclock, towerOk, upState, useAbilityGroup, withdraw,
} from './engine';
import { ANNEX_DEFS, annexAt, canPlaceAnnex, placeAnnexBuilding } from './annex';
import { ghostTower } from './render';
import { LINK_MAX_DIST, RES_BUILDING, TOWER_RES_REQ, canPayRes, isResBuilding, toggleLink, upgradeResCost } from './resources';
import type { AnnexBuildingType, AnnexRecipe, Buffs, Game, Kind, MapDef, Tower, Trap } from './types';

// Bulles qui résistent à certains dégâts : il faut des tours capables de les toucher, elles.
const RES = ['lead', 'black', 'white', 'purple', 'zebra'];
// Catégories de besoin, pour chaque chemin : 0 couches, 1 camouflage, 2 dirigeables/boss,
// 3..7 dégâts qui passent sur chaque bulle résistante, 8 couches lâchées en route par un boss (seules
// les tours placées plus loin sur le chemin les rattrapent). Un vecteur = NC catégories x NP chemins.
const LATE = 3 + RES.length, NC = LATE + 1;
type Vec = number[];
let NP = 1;
const zero = (): Vec => new Array(NC * NP).fill(0);

// ---------- Carte : échantillons des chemins et emplacements possibles ----------
interface Spot { x: number; y: number; d: Float32Array[]; cc?: Map<number, number[]>; tv?: number } // cc : couverture déjà calculée, par portée // d[p] : distances triées aux échantillons du chemin p
interface MapInfo { m: MapDef; pts: { x: number; y: number }[][]; spots: Spot[]; len: number[]; end: number[]; ones: number[]; halves: number[]; mortar: number[] } // end : dernier point visible du chemin
let MI: MapInfo | null = null;
const STEP = 10;
function mapInfo(m: MapDef): MapInfo {
  NP = m.P.length;
  if (MI?.m === m) return MI;
  const pts = m.P.map(P => {
    const out: { x: number; y: number }[] = [];
    for (let d = 0; d < P.len; d += STEP) {
      const o = posAt(P, d, { x: 0, y: 0, a: 0 });
      if (o.x > 0 && o.y > 0 && o.x < W && o.y < H) out.push({ x: o.x, y: o.y });
    }
    return out;
  });
  const spots: Spot[] = [];
  for (let y = 24; y <= H - 24; y += 20) for (let x = 24; x <= W - 24; x += 20) {
    if (pathDist(m, x, y) < 40 || m.decorObjs!.some(o => Math.hypot(o.x - x, o.y - y) < o.r + 14)) continue;
    spots.push({ x, y, d: pts.map(ps => Float32Array.from(ps.map(p => Math.hypot(p.x - x, p.y - y))).sort()) });
  }
  const end = m.P.map(P => {
    let d = P.len;
    for (const o = { x: 0, y: 0, a: 0 }; d > 0; d -= 5) { posAt(P, d, o); if (o.x > 20 && o.y > 20 && o.x < W - 20 && o.y < H - 20) break; }
    return d;
  });
  const len = m.P.map(P => P.len);
  return MI = { m, pts, spots, len, end, ones: len.map(() => 1), halves: len.map(() => .5), mortar: len.map((_, q) => (q ? 0 : 300)) };
}
// Longueur (px) de chaque chemin à portée R. Résultat gardé sur l'emplacement : à ne pas modifier par l'appelant.
function covAt(s: Spot, R: number) {
  const cc = s.cc ??= new Map<number, number[]>();
  let out = cc.get(R);
  if (out) return out;
  out = s.d.map(d => {
    let lo = 0, hi = d.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (d[mid] < R) lo = mid + 1; else hi = mid; }
    return lo * STEP;
  });
  if (cc.size > 24) cc.clear();
  cc.set(R, out);
  return out;
}
// Même chose pour une tour posée : ses distances triées sont calculées une fois (une tour ne bouge pas).
const towerSpot = new WeakMap<Tower, Spot>();
function covT(t: Tower, R: number) {
  let sp = towerSpot.get(t);
  if (!sp) towerSpot.set(t, sp = { x: t.x, y: t.y, d: MI!.pts.map(ps => Float32Array.from(ps.map(p => Math.hypot(p.x - t.x, p.y - t.y))).sort()) });
  return covAt(sp, R);
}
// Part de la couverture pondérée par la position sur le chemin (0 à l'entrée, 1 à la sortie) :
// une bulle lâchée par un boss à mi-chemin n'est rattrapée que par les tours situées après.
const lateCache = new Map<number, Map<number | string, number[]>>(); // portée -> position -> résultat
let lateN = 0;
function lateAt(x: number, y: number, R: number) {
  let byR = lateCache.get(R);
  if (!byR) lateCache.set(R, byR = new Map());
  const key = Number.isInteger(x) && Number.isInteger(y) ? x * 4096 + y : x + '|' + y;
  let l = byR.get(key);
  if (!l) {
    if (lateN > 20000) { lateCache.clear(); lateN = 0; lateCache.set(R, byR = new Map()); }
    lateN++;
    byR.set(key, l = MI!.pts.map(ps => {
      let a = 0, n = 0;
      for (let j = 0; j < ps.length; j++) { const p = ps[j]; if ((p.x - x) ** 2 + (p.y - y) ** 2 < R * R) { a += j / ps.length; n++; } }
      return n ? a / n : 0;
    }));
  }
  return l;
}
// Portée utile pour la couverture : l'avion patrouille autour de sa piste.
const reach = (t: Tower, bf: Buffs) => (t.mode === 'plane' ? 200 : t.range * bf.range);

// ---------- Modèle des tours : dégâts/s effectifs selon la mécanique ----------
const NOBUF: Buffs = { range: 1, rate: 1, camo: false, pierce: 0, dmg: 0, armor: false };
const isEco = (t: Tower) => t.mode === 'income' || t.mode === 'bank';
// Pour un type de dégât : quelles bulles de RES il touche (rien si le type est absent).
const okTab = new Map<string, boolean[]>(), none = RES.map(() => false);
function resists(kind: string | undefined) {
  if (!kind) return none;
  let r = okTab.get(kind);
  if (!r) okTab.set(kind, r = RES.map(b => !BT[b].immune.includes(kind as Kind)));
  return r;
}
// Contribution d'une tour à chaque catégorie de chaque chemin, selon sa couverture cov[p] (px).
function contrib(t: Tower, bf: Buffs, cov: number[]): Vec {
  const v = zero();
  if (t.mode === 'support' || isEco(t) || isResBuilding(t.type)) return v;
  const r = t.rate * bf.rate, d = t.dmg + (t.dmg > 0 ? bf.dmg : 0), p = t.pierce + bf.pierce, m = t.multi || 1;
  let kind = t.kind === 'sharp' && bf.armor ? 'normal' : t.kind;
  const crit = 1 + 4 * (t.critChance || 0), bm = t.blimpMul || 1;
  let dps = 0, bdps = 0, camo = t.camo || bf.camo;
  switch (t.mode) {
    case 'proj':
      if (t.kind === 'glue') { // ralentit (vaut un peu de dégâts) et ronge avec l'acide
        const glued = Math.min(p, 3) * t.glueT / r;
        dps = (t.acid ? glued / t.acid : 0) + (1 - t.glueF) * Math.min(p, 3) / r * .5;
        bdps = t.glueBlimp && t.acid ? 8 / t.acid : 0; kind = 'normal';
        break;
      }
      dps = d * Math.min(p, 1 + (p - 1) * .7) * m / r * crit;
      bdps = d * m / r * bm * crit;
      if (t.blast) { const bd = t.kind === 'explo' ? d : Math.ceil(d / 2); dps += bd * 3 * m / r; bdps += bd * m / r * bm; }
      if (t.frags) dps += t.frags * .4 * m / r;
      if (t.homing) dps *= 1.1;
      if (t.coax) { dps += 12; bdps += 6; }
      break;
    case 'burst': dps = d * p * t.burst / r * .3; bdps = d * t.burst / r * .4 * bm; break;
    case 'ring': dps = d * 6 / r; bdps = d / r; break;
    case 'pulse': // le gel ne tue pas : il compte peu
      dps = d * Math.min(p, 8) / r + t.freeze * Math.min(p, 8) / r * (t.chill ? .4 : .25); bdps = t.deep ? d / r : 0;
      kind = t.deep ? 'normal' : 'cold'; camo = true; break;
    case 'hitscan': dps = d * p / r * crit; bdps = d / r * bm * crit; break;
    case 'factory': dps = d * p / r * .6 + (t.pileBoom ? 3 / r : 0); bdps = d / r * .5; camo = true; break;
    case 'mortar': dps = d * 4 / r + (t.burn ? 3 / r : 0) + (t.stun ? 2 / r : 0); bdps = d / r; camo = true; kind = 'explo'; break;
    case 'flame': dps = d * Math.min(p, 6) / r + (t.burn ? t.burn * Math.min(p, 6) / r * .4 : 0); bdps = d / r * bm; break;
    case 'beam': {
      const effM = (1 + (m - 1) * .45) * (t.up[1] >= 2 ? .84 : .72);
      dps = d * (1 + t.heatMax * .3) * Math.min(p, 4) * effM / r;
      bdps = d * (1 + t.heatMax) * effM / r * bm;
      break;
    }
    case 'chain': dps = d * p / r * .8; bdps = d / r * bm; kind = 'magic'; break;
    case 'plane':
      dps = d * p * t.burst / r * .25 + (t.missiles ? 10 : 0) + (t.bombs ? 8 + (t.up[1] > 3 ? 6 : 0) : 0);
      bdps = d * t.burst / r * .2 + (t.missiles ? 6 : 0); camo = true; break;
    case 'drone': dps = t.drones * d * Math.min(p, 2) / r; bdps = t.drones * d / r * bm; break;
    case 'push': dps = (t.dmg ? d * Math.min(p, 10) / r : 0) + t.push * Math.min(p, 10) / r / 100; bdps = 0; kind = 'normal'; camo = true; break;
  }
  if (t.ab) { dps *= 1.2; bdps *= 1.2; }
  // Portée infinie : partagée entre les chemins. Le mortier vise par défaut le milieu du premier chemin.
  const inf = t.range * bf.range >= 2000 && t.mode !== 'mortar';
  const c = t.mode === 'mortar' ? MI!.mortar : cov, tot = c.reduce((a, x) => a + x, 0);
  const late = inf ? MI!.ones : t.mode === 'mortar' ? MI!.halves : lateAt(t.x, t.y, reach(t, bf)), ok = resists(kind);
  for (let q = 0; q < NP; q++) {
    const share = inf ? 1 / NP : tot ? c[q] / tot * Math.min(1, tot / 300) : 0, o = q * NC;
    v[o] = dps * share; v[o + 1] = camo ? v[o] : 0;
    // Un dirigeable subit bdps pendant le temps qu'il passe à portée : bdps x longueur couverte.
    v[o + 2] = bdps * (inf ? MI!.len[q] : c[q]) / 1000;
    for (let i = 0; i < ok.length; i++) v[o + 3 + i] = ok[i] ? v[o] : 0;
    v[o + LATE] = v[o] * late[q];
  }
  return v;
}
// Buffs qu'une station radar donnerait à une tour placée en (x, y)
function buffsAt(towers: Tower[], x: number, y: number): Buffs {
  const bf = { ...NOBUF };
  for (const r of towers) {
    if (r.mode !== 'support' || Math.hypot(x - r.x, y - r.y) > r.range) continue;
    bf.camo = true;
    if (r.bRate) bf.rate = Math.min(bf.rate, r.bRate);
    if (r.bPierce) bf.pierce = 1;
    if (r.bArmor) bf.armor = true;
    if (r.bRange) bf.range = Math.max(bf.range, r.bRange);
    if (r.bDmg) bf.dmg = 1;
  }
  return bf;
}

// ---------- Ce que demandent les prochaines vagues ----------
const layersCache = new Map<string, number>();
function matchesResUnit(t: string, b: string): boolean {
  if (t === b) return true;
  if (!BT[t].unit) return false;
  return (b === 'lead' && BT[t].immune.includes('sharp'))
    || (b === 'black' && BT[t].immune.includes('explo'))
    || (b === 'white' && BT[t].immune.includes('cold'))
    || (b === 'purple' && BT[t].immune.includes('magic'));
}
function layersOf(t: string, b: string): number {
  const k = t + ':' + b, hit = layersCache.get(k);
  if (hit !== undefined) return hit;
  const self = matchesResUnit(t, b) ? BT[t].hp * (t === 'mecha' || t === 'aegis' || t === 'saboteur' ? 1.35 : 1) : 0;
  const val = self + BT[t].kids.reduce((a, c) => a + layersOf(c, b), 0);
  layersCache.set(k, val);
  return val;
}
const blimpPart = (t: string): number => (BT[t].blimp ? BT[t].hp : 0) + BT[t].kids.reduce((a, c) => a + blimpPart(c), 0);
// Comme dans le moteur : ce que libère un boss descend de 2 crans en Facile, 1 en Moyen.
const soft = (t: string, boss: number, n = boss < .5 ? 2 : boss < .7 ? 1 : 0): string => n ? soft(BT[t].kids[0] ?? t, boss, n - 1) : t;
// PV x vitesse de chaque coque de dirigeable (le boss et ses enfants avancent à des vitesses différentes)
const blimpWork = (t: string, boss: number): number => (BT[t].blimp ? BT[t].hp * (BT[t].boss ? boss : 1) * 50 * BT[t].s : 0)
  + BT[t].kids.reduce((a, c) => a + blimpWork(BT[t].boss ? soft(c, boss) : c, boss), 0);
// Ajoute un flux de bulles de type t (bulles/s) sur le chemin o (décalage dans le vecteur).
function addLayers(v: Vec, o: number, t: string, perSec: number, camo: boolean, hpMul = 1) {
  const unitMul = (t === 'mecha' || t === 'aegis' || t === 'saboteur' ? 1.35 : 1) * (BT[t].hp > 1 ? hpMul : 1);
  const l = (BT[t].rbe - blimpPart(t)) * perSec * unitMul;
  v[o] += l; if (camo) v[o + 1] += l;
  RES.forEach((b, i) => { v[o + 3 + i] += layersOf(t, b) * perSec * hpMul; });
}
const needCache = new Map<string, Vec>();
function waveNeed(S: Game, n: number): Vec {
  const key = S.mi + ':' + S.di + ':' + S.mode + ':' + n + ':' + TUNE.boss + ':' + TUNE.burst;
  const hit = needCache.get(key);
  if (hit) return hit;
  const anom = waveAnomaly(n);
  const waveHpMul = n >= 80 ? 1 + (n - 80) * 0.035 : 1;
  const waveSpdMul = n > 80 ? 1 + Math.min(0.45, (n - 80) * 0.008) : 1;
  const fast = (S.MD.fastBubbles ? 1.4 : 1) * waveSpdMul * (anom?.k === 'surge' ? 1.22 : 1);
  const anomBlimpMul = anom?.k === 'armor' ? 1.25 : 1;
  const anomLayerMul = anom?.k === 'phalanx' ? 1.2 : 1;
  const v = zero(), q = buildQueue(n, NP);
  const T = (q.length ? q[q.length - 1].time : 0) + 8;
  for (const it of q) {
    const B = BT[it.t], f = it.fort ? 2 : 1, o = it.p * NC, cross = MI!.len[it.p] / (50 * B.s * fast);
    // Dirigeable : il faut lui infliger ses PV pendant sa traversée, soit PV x vitesse (« dégâts/s x px »).
    // Tempête : bouclier 2,5 s sur 7. Cyber-Titan (4) : IEM. Oméga-Core (5) : bouclier réactif + sabotage.
    if (B.blimp) {
      const bossMul = B.boss === 2 ? 2.4 : B.boss === 5 ? 1.55 : B.boss === 4 ? 1.3 : 1;
      v[o + 2] += blimpWork(it.t, S.D.boss ?? 1) * f * fast * waveHpMul * anomBlimpMul / 1000 * bossMul * (B.boss ? TUNE.boss : 1);
    }
    // Ce que les boss lâchent en route (pendant environ la moitié de leur traversée).
    if (B.boss === 1) {
      const t = soft('ceramic', S.D.boss ?? 1);
      addLayers(v, o, t, 3 / 4, !!it.camo, waveHpMul);
      v[o + LATE] += (BT[t].rbe - blimpPart(t)) * 3 / 4 * waveHpMul;
    }
    if (B.boss === 3) v[o + 2] += cross * .5 / 6 * 2 * blimpWork(soft('d1', S.D.boss ?? 1), 1) * fast * waveHpMul / 1000 / 2;
    if (B.boss === 5) {
      addLayers(v, o, 'mecha', 1 / 6, false, waveHpMul * 2);
      addLayers(v, o, 'aegis', 1 / 6, false, waveHpMul);
      v[o + LATE] += (BT.mecha.rbe * 2 + BT.aegis.rbe) / 6 * waveHpMul;
    }
    // Les couches cachées dans un dirigeable sortent au fil de sa traversée, pas toutes au début de la vague.
    // Celles d'un boss sortent d'un coup à sa mort : il faut les éclater en quelques secondes (TUNE.burst).
    if (B.boss) for (const k of B.kids) addLayers(v, o, soft(k, S.D.boss ?? 1), 1 / TUNE.burst, !!it.camo, waveHpMul);
    else addLayers(v, o, it.t, (it.rg ? 1.3 : 1) / (B.blimp ? T + cross : T) * anomLayerMul, !!it.camo, waveHpMul * (it.fort ? 1.8 : 1));
  }
  for (let q2 = 0; q2 < NP; q2++) {
    const o = q2 * NC;
    v[o] *= fast; v[o + 1] *= fast;
    v[o + LATE] *= fast;
    for (let i = 3; i < LATE; i++) if (v[o + i]) v[o + i] = Math.max(3, v[o + i] * fast); // une seule bulle résistante qui passe coûte cher
  }
  needCache.set(key, v);
  return v;
}

// Réglages de l'IA, ajustés par node scripts/bot-tune.mjs (le banc d'essai peut les remplacer).
export const TUNE = {
  k1: 1.6, k2: 1.25, k3: 1.1, // marge de sécurité selon les vies (1 vie, moins de 120, plus)
  leak: 1.3, kmax: 2.5, // prudence en plus après une fuite, et son plafond
  safe: 1.25, // dégâts visés par rapport au besoin
  margin: 3, // plafond du surplus, en multiple du besoin à venir
  urgent: 4, later: 2, extra: .3, // poids : manque urgent, manque à venir, surplus
  spot: .02, // coût d'une place, en fraction de l'argent disponible
  roi: .3, // rentabilité minimale d'un achat d'économie
  save: .95, // action abordable acceptée si elle vaut au moins cette part de la meilleure
  rush: .9, // même chose quand la défense manque
  low: .4, high: .9, // ... et selon les vies restantes : on n'épargne plus sous « low », pleinement au-dessus de « high » (part des vies de départ)
  blimp: 3, // poids des dégâts anti-dirigeable
  boss: 1, // besoin anti-boss en plus (les tours se dispersent sur ce qu'il lâche)
  burst: 12, // secondes pour éclater tout ce qu'un boss libère à sa mort
  traps: 2, // mines d'urgence gardées en réserve quand il reste 20 vies ou moins
};

// ---------- État de l'IA pour la partie en cours ----------
let cur: Game | null = null, tick = 0, K = 1, lastLives = 0, lastWave = 0, waveLives = 0, leaking = false, soldWave = -1;
// Attente : quand rien n'est achetable, « want » est l'argent qu'il faudrait ; tant que la partie n'a pas changé
// (waitKey) et que l'argent n'y est pas, on ne refait pas tout le calcul (3 s au plus).
let want = Infinity, waitKey = '', waitCash = 0, waitN = 0;
let myTraps: { p: number; d: number; tr: Trap }[] = [], trapSpent = 0; // pièges d'urgence posés par l'IA, et ce qu'ils ont coûté pendant la vague

function reset(S: Game) {
  cur = S; tick = 0; waitKey = ''; myTraps = []; trapSpent = 0; spotCache.clear(); chainCache.clear(); lateCache.clear(); hubFail.clear(); hubAt.clear(); convClock = -99; lateN = 0; freeN = -1; soldWave = -1; lastLives = waveLives = S.lives; lastWave = S.wave;
  K = S.lives <= 1 ? TUNE.k1 : S.lives < 120 ? TUNE.k2 : TUNE.k3; // une seule vie : marge de sécurité plus grande
  mapInfo(S.m);
}

export function botAct(S: Game, dt: number) {
  if (cur !== S) reset(S);
  if (!S.running && S.autoT <= 0 && !S.over) startWave();
  emergency(S);
  if ((tick -= dt) > 0) return;
  tick = .5;
  // À chaque nouvelle vague, l'IA devient plus prudente pour le reste de la partie selon ce que la vague précédente
  // a coûté : 10 % des vies perdues, ou deux mines d'urgence, = prudence maximale (TUNE.leak).
  if (S.wave !== lastWave) {
    K = Math.min(TUNE.kmax, K * (1 + (TUNE.leak - 1) * Math.min(1, Math.max(0, waveLives - S.lives) / (waveLives * .1) + trapSpent / (2 * priceOf(TRAPS.bombe.cost)))));
    lastWave = S.wave; waveLives = S.lives; trapSpent = 0;
  }
  // Une fuite déclenche un achat urgent ; un piège d'urgence aussi : sans lui, la bulle passait.
  leaking = S.lives < lastLives || trapSpent > 0;
  lastLives = S.lives;
  // Réactivation automatique des tours sabotées, par priorité de valeur/DPS
  const sab = S.towers.filter(t => t.sabotaged);
  if (sab.length) {
    sab.sort((a, b) => ((diag.per.get(b) ?? 0) * 10 + b.spent) - ((diag.per.get(a) ?? 0) * 10 + a.spent));
    for (const t of sab) if (S.money >= (t.rebootCost ?? 0)) rebootTower(t);
  }
  abilities(S);
  if (S.MD.resources) { wire(S); storage(S); maintainRes(S); bridgeLane(S); }
  if (S.annex?.unlocked && !leaking && stepBotAnnex(S)) { tick = 0; return; }
  const key = S.wave + ':' + S.running + ':' + leaking + ':' + S.lives + ':' + S.towers.length;
  if (key === waitKey && S.money - reserve(S) < waitCash && --waitN > 0) return;
  want = Infinity;
  if (!spend(S)) { waitKey = key; waitCash = want; waitN = 6; return; }
  waitKey = '';
  tick = 0; // un achat par image au plus : un gros retrait se dépense vite sans figer l'écran
  // Les tours fortes contre les dirigeables visent la bulle la plus grosse (le boss) plutôt que la première.
  for (const t of S.towers) if (t.blimpMul > 1 || t.mode === 'hitscan') t.prio = 2;
}

// Pièges à empiler pour détruire entièrement une bulle : [clous, mines]. Une mine fait 4 dégâts de zone (le reste
// passe à la première bulle libérée) ; des clous n'en font qu'un par bulle : ils servent contre ce qui résiste aux explosions.
const planCache = new Map<string, [number, number]>();
function trapPlan(t: string, hp = BT[t].hp, left = 0): [number, number] {
  const B = BT[t], full = hp === B.hp && !left, hit = full && planCache.get(t);
  if (hit) return hit;
  const kids = (carry: number) => B.kids.map((k, i) => trapPlan(k, BT[k].hp, i ? 0 : carry))
    .reduce((a, b) => (b[0] + b[1] > a[0] + a[1] ? b : a), [0, 0] as [number, number]);
  let out: [number, number];
  if (!B.immune.includes('explo')) {
    if (left > 0) out = hp > left ? trapPlan(t, hp - left) : kids(left - hp);
    else if (hp <= 1 && !B.kids.length) out = [1, 0]; // dernière couche : des clous suffisent, pour 20 bulles
    else { const [c, b] = trapPlan(t, hp, 4); out = [c, b + 1]; }
  } else if (B.immune.includes('sharp')) out = [0, 0]; // aucun piège n'y fait rien
  else { const [c, b] = hp > 1 ? trapPlan(t, hp - 1) : kids(0); out = [c + 1, b]; }
  if (full) planCache.set(t, out);
  return out;
}
console.assert(trapPlan('red').join() === '1,0' && trapPlan('pink').join() === '1,1' && trapPlan('black').join() === '2,1', 'trapPlan');

// Bulles près de la sortie : on empile juste devant la première les pièges qu'il faut pour détruire la plus coriace.
// Revu à chaque image : ce qui survit à une pile en reçoit une autre plus loin.
function emergency(S: Game) {
  if (myTraps.length) { const live = new Set(S.traps); myTraps = myTraps.filter(o => o.tr.left > 0 && live.has(o.tr)); }
  S.m.P.forEach((P, p) => {
    const end = MI!.end[p]; // au-delà, le chemin sort de l'écran : un piège n'y sert à rien
    let front = 0, loss = 0, c = 0, b = 0;
    for (const e of S.enemies) {
      if (!e.alive || e.p !== p || BT[e.t].blimp || e.d < end * .82) continue;
      const pl = trapPlan(e.t, Math.ceil(e.hp));
      front = Math.max(front, e.d); loss += BT[e.t].rbe; c = Math.max(c, pl[0]); b = Math.max(b, pl[1]);
    }
    // Avec beaucoup de vies, une petite fuite coûte moins cher que les pièges : on garde l'argent pour la défense.
    if (!front || (S.lives > 20 && loss < S.lives * .1)) return;
    const d = Math.min(end, front + 40), at = posAt(P, d, { x: 0, y: 0, a: 0 });
    if (d <= front) return;
    for (const o of myTraps) if (o.p === p && o.d > front) { if (o.tr.k === 'clous') c--; else b--; }
    for (const [k, n] of [['clous', c], ['bombe', b]] as const) for (let i = 0; i < n; i++)
      if (placeTrap(k, at.x, at.y)) { myTraps.push({ p, d, tr: S.traps[S.traps.length - 1] }); trapSpent += priceOf(TRAPS[k].cost); }
  });
}
// Argent gardé de côté pour ces pièges quand chaque vie compte.
const reserve = (S: Game) => (S.lives <= 20 ? TUNE.traps * priceOf(TRAPS.bombe.cost) : 0);

// Bonus de vague : dégâts anti-boss et argent d'abord ; les vies seulement quand il en reste peu.
const PERK_ORDER = ['magot', 'prime', 'butin', 'blimp', 'cadence', 'perfo', 'soldes', 'portee', 'vies'];
export function botPerk(S: Game) {
  const o = S.lives < S.D.lives * .4 ? ['vies', ...PERK_ORDER] : PERK_ORDER;
  return S.pick!.map((k, i) => [o.indexOf(k), i]).sort((x, y) => x[0] - y[0])[0][1];
}

function abilities(S: Game) {
  const alive = S.enemies.filter(e => e.alive), blimp = alive.some(e => BT[e.t].blimp);
  const boss = alive.some(e => BT[e.t].boss > 0);
  const bigBlimp = alive.some(e => BT[e.t].blimp >= 2 || (BT[e.t].blimp > 0 && e.d > S.m.P[e.p].len * .45));
  // Une vague bien remplie suffit : une compétence gratuite attend peu, une payante sert contre une vraie menace.
  const busy = blimp || alive.length >= 12 || alive.some(e => e.d > S.m.P[e.p].len * .45);
  for (const g of abilityGroups()) {
    if (!g.ready || !g.affordable) continue;
    if (g.k === 'bourse') { if (g.cost < 1500) useAbilityGroup(g.k); continue; }
    if (g.k === 'ravitaillement') { if (g.cost < 400 + 20 * S.wave) useAbilityGroup(g.k); continue; }
    if (g.k === 'marche') { if (g.towers.some(t => (t.bank ?? 0) > Math.max(t.cap * .35, g.cost * 1.5))) useAbilityGroup(g.k); continue; }
    if (g.k === 'orbitale' || g.k === 'remorquage') {
      if (blimp && (leaking || boss || bigBlimp || g.cost === 0 || S.money >= g.cost * 2.5)) useAbilityGroup(g.k);
      continue;
    }
    if (g.k === 'solaire') {
      const hot = g.towers.some(t => (t.overheat ?? 0) > t.heatMax * .55 || (t.coolT ?? 0) > 0);
      if ((hot || blimp) && (leaking || S.money >= g.cost * 1.5)) useAbilityGroup(g.k);
      continue;
    }
    if (g.cost === 0 ? busy : (leaking || boss || bigBlimp || (busy && S.money >= g.cost * 3.5))) useAbilityGroup(g.k);
  }
  for (const t of S.towers) if (t.mode === 'bank' && (t.bank ?? 0) >= t.cap * .95) withdraw(t);
}

// Diagnostic pour le banc d'essai : besoins et capacités par catégorie (chemins additionnés).
export const diag = { raw: [] as Vec[], need: [] as number[], soon: [] as number[], have: [] as number[], top: [] as string[], per: new WeakMap<Tower, number>() }; // per : couches/s estimées de chaque tour
const fold = (v: Vec) => Array.from({ length: NC }, (_, i) => v.reduce((a, x, j) => a + (j % NC === i ? x : 0), 0));

interface Action { cost: number; score: number; run: () => unknown; name: string; t?: Tower; wait?: boolean } // wait : le stock de ressources du QG manque encore

// Achète la meilleure action ; renvoie true si un achat a eu lieu.
function spend(S: Game): boolean {
  const cash = S.money - reserve(S);
  // Besoin urgent : la vague en cours (un boss met plusieurs minutes à traverser) et les 3 prochaines.
  // Besoin à venir : jusqu'à 10 vagues (boss), préparé en épargnant.
  const need = zero(), soon = zero(), have = zero(), from = S.running ? S.wave : S.wave + 1;
  for (let n = from; n <= S.wave + 10; n++) {
    const w = waveNeed(S, n);
    const bossAnticip = isBossWave(n) && n <= S.wave + 5 ? (n <= S.wave + 4 ? .85 : .65) : 0;
    for (let i = 0; i < w.length; i++) {
      if (n <= S.wave + 3) need[i] = Math.max(need[i], w[i] * K);
      else if (bossAnticip && i % NC === 2) need[i] = Math.max(need[i], w[i] * K * bossAnticip);
      soon[i] = Math.max(soon[i], w[i] * K);
    }
  }
  const covs = new Map<Tower, number[]>(), now = new Map<Tower, Vec>(); // now : contribution actuelle de chaque tour
  for (const t of S.towers) {
    const c = covT(t, reach(t, t.bf)), v = contrib(t, t.bf, c); covs.set(t, c); now.set(t, v); let l = 0; for (let q = 0; q < NP; q++) l += v[q * NC]; diag.per.set(t, l);
    for (let i = 0; i < v.length; i++) have[i] += v[i];
  }
  diag.need = fold(need); diag.soon = fold(soon); diag.have = fold(have); diag.raw = [need, have];
  const deficit = need.map((n, i) => Math.max(0, n * TUNE.safe - have[i]));
  const later = soon.map((n, i) => Math.max(0, n * TUNE.safe - have[i] - deficit[i]));
  // Marge plafonnée à 3x le besoin à venir : au-delà, on garde l'argent au lieu de remplir la carte.
  // Le plafond monte avec la fortune : un trésor qui dort ne sauve aucune vie.
  const margin = soon.map((n, i) => Math.max(0, n * TUNE.margin * (1 + Math.max(0, cash) / 3000) - have[i] - deficit[i] - later[i]));
  if (leaking) for (let q = 0; q < NP; q++) deficit[q * NC] = Math.max(deficit[q * NC], need[q * NC] * .5 + 5);
  // Urgence = la vague en cours et la prochaine seulement : un manque 2 ou 3 vagues plus loin (un boss) se prépare
  // en épargnant pour la meilleure action, au lieu de disperser l'argent dans tout ce qui est abordable.
  const short = leaking || [from, S.wave + 1].some(n => waveNeed(S, n).some((x, i) => x * K * TUNE.safe - have[i] > x * K * .05 + .5));
  const nowShort = leaking || waveNeed(S, from).some((x, i) => x * K * TUNE.safe - have[i] > x * K * .05 + .5);
  // Prochaine vague bien au-delà de l'armée actuelle (un boss) : l'économie doit avoir rapporté avant.
  let threat = S.wave + 11;
  for (let n = from; n <= S.wave + 10 && threat > S.wave + 10; n++) {
    if (waveNeed(S, n).some((x, i) => x * K > have[i] * 2 + 2)) threat = n;
  }
  const rem = (MODES[S.mode].k === 'apoc' ? 100 : S.D.waves) - S.wave;
  const Hz = Math.min(rem - 1, 15, threat - S.wave - 1);
  // Boss trop fort pour l'armée actuelle, ou dernière vague : coffres et mines ne rapporteront plus à temps,
  // on les revend pour la défense. Ils seront rachetés après si ça vaut encore le coup.
  if (S.running && !S.MD.noSell && (rem <= 0 || (isBossWave(S.wave) && short))) {
    const e = S.towers.find(isEco);
    if (e) { if (e.mode === 'bank') withdraw(e); sell(e); freeN = -1; spotCache.clear(); return true; }
  }
  // Les coffres servent d'épargne : on les vide dès qu'il manque de la défense ou qu'une menace arrive.
  if (short || threat - S.wave <= 2) for (const t of S.towers) if (t.mode === 'bank' && (t.bank ?? 0) > 50) withdraw(t);
  // Valeur d'un gain, en fraction du besoin de chaque case (unités différentes : couches/s, dégâts x px) :
  // manques urgents d'abord, puis ceux à venir ; le surplus de dégâts compte un peu, comme marge.
  const value = (g: Vec) => g.reduce((a, x, i) => {
    const y = Math.max(0, x), u = Math.min(y, deficit[i]), l = Math.min(y - u, later[i]);
    const m = Math.min(y - u - l, margin[i]);
    // Les dégâts anti-dirigeable coûtent bien plus cher par fraction de besoin : sans poids en plus, ils passent
    // toujours après les couches et le boss arrive sans défense (TUNE.blimp).
    const w = i % NC === 2 ? TUNE.blimp : 1;
    return a + (u ? u / need[i] * TUNE.urgent * w : 0) + (l ? l / soon[i] * TUNE.later * w : 0) + (i % NC === 0 && m > 0 ? m / Math.max(need[i], 10) * TUNE.extra : 0);
  }, 0);

  const acts: Action[] = [], eco: (Action & { roi: number })[] = [], blocked: { kinds: HubKind[]; score: number }[] = [];
  if (S.MD.resources) { // tours à nourrir : un manque de stock ou d'électricité passe avant tout achat de défense
    const kd = starved(S);
    if (kd) {
      if (upgradeResNode(S, kd)) return true;
      const r = buildHub(S, kd);
      if (r === true) return true;
      if (r) { want = Math.min(want, r); return false; }
    }
  }
  const combatCount = S.towers.filter(t => !isResBuilding(t.type) && !isEco(t) && t.mode !== 'support').length;
  const hasCombat = combatCount > 0;
  // Améliorations : chaque achat est noté sur la meilleure suite d'améliorations qu'il commence
  // (un harpon seul est faible, avec ses harpons multiples il devient le meilleur anti-boss).
  for (const t of S.towers) {
    if (isResBuilding(t.type)) continue;
    for (const p of [0, 1]) {
      if (upState(t, p)) continue;
      const wait = !canPayRes(S, upgradeResCost(S, t, p)); // le stock du QG paie aussi les améliorations : on attend qu'il se remplisse
      const u = TOWERS[t.type].paths[p][t.up[p]], cost = priceOf(u[1]), name = t.type + ' ' + p + '>' + (t.up[p] + 1);
      if (isEco(t)) {
        const c2 = { ...t, up: [...t.up] as [number, number] }; u[3](c2); c2.up[p]++;
        eco.push({ cost, score: 0, roi: ecoRoi(c2, t, cost, Hz), run: () => buyUpgrade(t, p), name }); continue;
      }
      let best = 0;
      for (const [c2, total] of chains(S, t, p)) {
        let g: Vec;
        if (t.mode === 'support') g = radarGain(S, t, c2, covs);
        else {
          const a = now.get(t)!, b = contrib(c2, t.bf, covT(t, reach(c2, t.bf)));
          g = b.map((x, i) => x - a[i]);
        }
        best = Math.max(best, value(g) / total);
      }
      if (best > 0) acts.push({ cost, score: best, run: () => buyUpgrade(t, p), name, t, wait });
    }
  }
  const ecoCap = S.wave < 25 ? (NP > 1 || S.D.boss >= .8 ? 1 : 2) : 8;
  // Nouvelles tours : on essaie les meilleurs emplacements, la tour notée sur sa meilleure suite d'améliorations.
  for (const k of TOWER_KEYS) {
    if (!towerOk(k) || TOWERS[k].cat === 'logistique' || (S.MD.resources && k === 'avion')) continue; // avion : piste + 2 ressources, non géré
    const cost = priceOf(TOWERS[k].cost), gt = ghosts[k] ??= ghostTower(k, 0, 0);
    if (isEco(gt)) {
      // Économie bridée avant la vague 25 pour garantir les fonds anti-boss, et hors de portée du chemin.
      const sp = hasCombat && S.towers.filter(isEco).length < ecoCap ? farSpot(S, true, k) : null;
      if (sp) eco.push({ cost, score: 0, roi: ecoRoi(gt, null, cost, Hz), run: () => placeTower(k, sp.x, sp.y), name: '+' + k });
      continue;
    }
    // Un emplacement coûte aussi de la place : plus on est riche, plus on préfère améliorer que poser.
    // Sans la filière de ressources qu'elle réclame, la tour est « bloquée » : en ouverture, on tolère le stock initial (55 %).
    const rawMiss = S.MD.resources ? needKinds(k).filter(kd => !prods(S, kd).length) : [];
    const allowStartup = !hasCombat && rawMiss.every(kd => kd !== 'energy' && cash >= cost && cash < cost + hubCost(kd));
    const miss = allowStartup ? [] : rawMiss;
    const spotPenalty = S.MD.resources && combatCount >= 10 ? 1.35 : 1;
    const spotCost = (cost + cash * TUNE.spot + miss.reduce((a, kd) => a + hubCost(kd) * .35, 0)) * spotPenalty;
    let best = 0, at: Spot | null = null;
    for (const s of candidates(S, k, gt)) {
      const t0 = { ...gt, x: s.x, y: s.y };
      let sc: number;
      if (gt.mode === 'support') sc = value(radarGain(S, null, t0, covs)) / spotCost;
      else {
        const bf = buffsAt(S.towers, s.x, s.y);
        sc = value(contrib(t0, bf, covAt(s, reach(t0, bf)))) / spotCost;
        for (const [c2, total] of chains(S, t0, -1)) sc = Math.max(sc, value(contrib(c2, bf, covAt(s, reach(c2, bf)))) / (total + spotCost));
      }
      if (sc > best) { best = sc; at = s; }
    }
    if (at && miss.length) blocked.push({ kinds: miss, score: best });
    else if (at && best > 0) { const s = at; acts.push({ cost, score: best, run: () => placeTower(k, s.x, s.y), name: '+' + k }); }
  }
  const bossSoonMissing = threat - S.wave <= 5 && Array.from({ length: NP }, (_, q) => have[q * NC + 2] < soon[q * NC + 2] * .75).some(Boolean);
  // Défense assurée pour les 3 prochaines vagues : on investit si ça rapporte avant la prochaine menace.
  eco.sort((a, b) => b.roi - a.roi);
  if (!short && !bossSoonMissing && eco[0]?.roi >= TUNE.roi) {
    diag.top = eco.slice(0, 4).map(a => `${a.name} ${a.cost}$ roi ${a.roi.toFixed(2)}`);
    if (eco[0].cost > cash) { want = eco[0].cost; return false; } // on épargne pour elle
    eco[0].run();
    return true;
  }
  acts.sort((a, b) => b.score - a.score);
  const bk = blocked.sort((a, b) => b.score - a.score).find(b => hubFail.get(b.kinds[0]) !== S.towers.length);
  if (bk && bk.score > (acts[0]?.score ?? 0) * 1.1 && (!nowShort || !acts.some(a => a.cost <= cash && !a.wait))) { // la meilleure tour attend sa filière : on la construit d'abord
    const r = buildHub(S, bk.kinds[0]);
    if (r === true) return true;
    if (r) { want = Math.min(want, r); return false; }
    hubFail.set(bk.kinds[0], S.towers.length);
  }
  diag.top = acts.slice(0, 8).map(a => `${a.name} ${a.cost}$ ${(a.score * 1000).toFixed(1)}`);
  const top = acts[0];
  if (!top || top.score <= 0) return false;
  // On épargne pour l'action la plus rentable, sauf si une autre presque aussi bonne est déjà abordable. Quand la
  // défense manque, on est moins difficile (TUNE.rush), sans tout dépenser en petites améliorations : c'est le triple
  // rayon à 2 600 $ qui bat le boss, pas vingt mitrailleuses. Fuite en cours : tout ce qui est abordable.
  // Dirigeable ou boss déjà loin sur le chemin : plus le temps d'épargner non plus.
  const panic = leaking || S.enemies.some(e => e.alive && BT[e.t].blimp && e.d > MI!.len[e.p] * .6);
  // Épargner pendant que la défense manque coûte des vies : plus il en reste peu, moins on attend (TUNE.low, TUNE.high).
  const health = Math.min(1, Math.max(0, (S.lives / S.D.lives - TUNE.low) / Math.max(.01, TUNE.high - TUNE.low)));
  if (S.MD.resources && top.wait && !panic && !nowShort && combatCount >= 3 && S.towers.some(isStore)) return false;
  const min = panic ? 0 : nowShort ? TUNE.rush * health : TUNE.save;
  const pick = acts.find(a => a.cost <= cash && !a.wait && a.score >= top.score * min);
  if (!pick) {
    for (const a of acts) if (a.score >= top.score * min && a.cost < want) want = a.cost;
    return !top.wait && sellForTop(S, top, need, have, covs);
  }
  pick.run();
  return true;
}

// Changement de stratégie : si la meilleure action n'est pas abordable, on revend une tour qui ne comble
// plus aucun manque quand ça finance cette action.
// Une revente par vague au plus, pour ne pas osciller.
function sellForTop(S: Game, top: Action, need: Vec, have: Vec, covs: Map<Tower, number[]>): boolean {
  if (soldWave === S.wave || S.MD.noSell) return false;
  const gap = top.cost - S.money + reserve(S), def = (h: number, i: number) => Math.max(0, need[i] * TUNE.safe - h);
  let worst: Tower | null = null, wl = Infinity;
  for (const t of S.towers) {
    const v = sellValue(t);
    if (t === top.t || t.mode === 'support' || isEco(t) || isResBuilding(t.type) || v < gap || v <= 0) continue;
    const loss = contrib(t, t.bf, covs.get(t)!).reduce((a, x, i) => a + (def(have[i] - x, i) - def(have[i], i)) / (need[i] || 1) * 4, 0) / v;
    if (loss < wl) { wl = loss; worst = t; }
  }
  if (!worst || wl > 0) return false; // revendre une tour utile coûte 25 % et creuse un trou dans la défense
  sell(worst);
  soldWave = S.wave; freeN = -1; spotCache.clear(); // même nombre de tours après le rachat : caches périmés
  return true;
}

const ghosts: Record<string, Tower> = {}; // modèle de chaque type, en lecture seule

// Suites d'améliorations possibles d'une tour : [tour améliorée, coût total].
// p = 0 ou 1 : celles qui commencent par la voie p ; p = -1 : toutes (tour neuve).
// Mis en cache : le résultat ne dépend que du type, du niveau et des plafonds (et de la position pour un radar).
const chainCache = new Map<string, [Tower, number][]>();
function chains(S: Game, t: Tower, p: number): [Tower, number][] {
  // 5e niveau (super évolution) : une seule tour de chaque type par voie
  const max = (q: number) => S.MD.maxTier ?? (S.towers.some(o => o !== t && o.type === t.type && o.up[q] === 5) ? 4 : TOWERS[t.type].paths[q].length);
  const m0 = max(0), m1 = max(1), key = t.type + '|' + t.up + '|' + m0 + '|' + m1 + (t.mode === 'support' ? '|' + t.x + '|' + t.y : '');
  let all = chainCache.get(key);
  if (!all) {
    all = chainList(t, m0, m1);
    if (chainCache.size > 5000) chainCache.clear();
    chainCache.set(key, all);
  }
  return p < 0 ? all : all.filter(([c]) => c.up[p] !== t.up[p]);
}
function chainList(t: Tower, m0: number, m1: number): [Tower, number][] {
  const out: [Tower, number][] = [];
  for (let a = t.up[0]; a <= m0; a++) for (let b = t.up[1]; b <= m1; b++) {
    if ((a > 2 && b > 2) || (a === t.up[0] && b === t.up[1])) continue;
    const c = { ...t, up: [...t.up] as [number, number] };
    let cost = 0;
    for (const [q, n] of [[0, a], [1, b]] as const) for (let i = c.up[q]; i < n; i++) { const u = TOWERS[t.type].paths[q][i]; u[3](c); cost += priceOf(u[1]); }
    c.up = [a, b];
    out.push([c, cost]);
  }
  return out;
}

// Rentabilité d'un achat d'économie : (argent rapporté dans H vagues - coût) / coût.
function ecoRoi(after: Tower, before: Tower | null, cost: number, Hz: number) {
  if (Hz < 1) return -1;
  const ret = (t: Tower | null) => {
    if (!t) return 0;
    if (t.mode !== 'bank') return (t.income + (t.ab === 'bourse' ? 1000 : 0)) * Hz;
    let b = 0; // le coffre capitalise : on simule ses H vagues (plafond compris)
    for (let i = 0; i < Hz; i++) b = Math.min(t.cap, (b + t.income) * (1 + t.interest));
    return b;
  };
  return (ret(after) - ret(before) - cost) / cost;
}

// Gain d'une amélioration (ou création) de radar : buffs donnés aux tours à sa portée + pare-feu Anti-IEM (vague 60+).
function radarGain(S: Game, before: Tower | null, after: Tower, covs: Map<Tower, number[]>): Vec {
  const g = zero(), others = S.towers.filter(r => r !== before);
  const empW = S.wave >= 60 && after.decamo ? (S.wave >= 80 ? .35 : .22) : 0;
  for (const t of S.towers) {
    if (t === before || t.mode === 'support' || isEco(t) || isResBuilding(t.type) || Math.hypot(t.x - after.x, t.y - after.y) > after.range) continue;
    const bfA = buffsAt(others, t.x, t.y), bfB = buffsAt([...others, after], t.x, t.y);
    const a = contrib(t, bfA, covs.get(t)!), b = contrib(t, bfB, covT(t, reach(t, bfB)));
    const alreadyShielded = empW > 0 && others.some(r => r.mode === 'support' && r.decamo && Math.hypot(t.x - r.x, t.y - r.y) <= r.range);
    const empBonus = empW > 0 && !alreadyShielded ? empW : 0;
    b.forEach((x, i) => { g[i] += x - a[i] + x * empBonus; });
  }
  return g;
}

// Emplacements libres (les tours posées en occupent), recalculés quand le nombre de tours change.
let freeN = -1, free: Spot[] = [];
function freeSpots(S: Game) {
  if (freeN !== S.towers.length) { freeN = S.towers.length; free = MI!.spots.filter(s => S.towers.every(t => (t.x - s.x) ** 2 + (t.y - s.y) ** 2 > 35 * 35)); }
  return free;
}

// Emplacements candidats pour une nouvelle tour : les meilleurs pour chaque chemin et au total.
// Mis en cache tant qu'aucune tour n'est posée (et qu'aucun radar ne change).
const spotCache = new Map<string, Spot[]>();
function candidates(S: Game, k: string, gt: Tower): Spot[] {
  const key = k + '|' + S.towers.length + '|' + S.towers.filter(t => t.mode === 'support').map(t => t.up.join('')).join();
  const hit = spotCache.get(key);
  if (hit) return hit;
  let list = freeSpots(S).filter(s => terrainOk(S.m, s.x, s.y, k) && inReach(S, k, s.x, s.y)), out: Spot[];
  if (gt.mode === 'support') {
    // radar : les emplacements qui couvrent le plus de tours de défense
    const def = S.towers.filter(t => t.mode !== 'support' && !isEco(t));
    out = list.map(s => ({ s, n: def.filter(t => (t.x - s.x) ** 2 + (t.y - s.y) ** 2 < gt.range ** 2).length }))
      .filter(o => o.n >= 2).sort((a, b) => b.n - a.n).slice(0, 8).map(o => o.s);
  } else if (gt.range >= 2000) {
    // portée infinie : un emplacement loin du chemin, pour laisser les bons aux autres
    const f = farSpot(S, false, k);
    out = f ? [f] : [];
  } else {
    const scored = list.map(s => {
      const bf = buffsAt(S.towers, s.x, s.y), c = covAt(s, reach(gt, bf));
      return { s, c, tot: c.reduce((a, x) => a + x, 0) + (bf.camo ? 100 : 0) + (bf.armor ? 100 : 0) };
    });
    const pick = new Set<Spot>();
    const top = (f: (o: typeof scored[0]) => number, n: number) => scored.slice().sort((a, b) => f(b) - f(a)).slice(0, n).forEach(o => pick.add(o.s));
    top(o => o.tot, 4);
    for (let q = 0; q < NP && NP > 1; q++) top(o => o.c[q] * 2 - o.tot * .5, 3);
    out = [...pick].filter(s => covAt(s, reach(gt, NOBUF)).some(x => x > 0));
  }
  out = out.filter(s => canPlace(s.x, s.y, k));
  if (spotCache.size > 3000) spotCache.clear();
  spotCache.set(key, out);
  return out;
}

// Emplacement loin du chemin (mines, coffres, tireurs) pour laisser les bons à la défense.
function farSpot(S: Game, offPath = false, k?: string) {
  let best: Spot | null = null, bc = Infinity;
  for (const s of freeSpots(S)) {
    if (!terrainOk(S.m, s.x, s.y, k)) continue;
    const c = covAt(s, 160).reduce((a, x) => a + x, 0); if (c < bc) { bc = c; best = s; }
  }
  return best && (!offPath || bc === 0) && canPlace(best.x, best.y, k) ? best : null;
}

// ---------- Mode Ressources : filières (extracteur -> usine / solaire / convoyeur) et câbles ----------
// Une « filière » fournit un type de ressource : extracteur sur gisement, usine (ou centrale / panneau solaire) à portée.
// Les tours gourmandes se posent à portée de câble d'une usine, d'un convoyeur ou du QG et sont reliées au réseau.
const HUB = { ammo: ['res_iron', 'res_ammo'], fuel: ['res_pump', 'res_fuel'], chem: ['res_pump', 'res_chem'], energy: ['res_uranium', 'res_nuclear'] } as const;
type HubKind = keyof typeof HUB;
const needKinds = (k: string) => Object.keys(TOWER_RES_REQ[k]?.need ?? {}) as HubKind[];
const prods = (S: Game, kd: HubKind) => S.towers.filter(t =>
  kd === 'energy'
    ? t.type === 'res_nuclear' || t.type === 'res_solar' || (t.type === 'res_synth' && (t.synthRecipe ?? 0) === 1)
    : t.type === HUB[kd][1],
);
const hubCost = (kd: HubKind) => kd === 'energy'
  ? priceOf(TOWERS.res_solar.cost)
  : priceOf(TOWERS[HUB[kd][0]].cost) + priceOf(TOWERS[HUB[kd][1]].cost);
const linked = (S: Game, a: Tower, b: Tower) => S.res!.links.some(l => (l.a === a.id && l.b === b.id) || (l.a === b.id && l.b === a.id));
const linkOk = (p: Tower, x: number, y: number) => Math.hypot(p.x - x, p.y - y) <= LINK_MAX_DIST * Math.max(1, p.resRangeMul ?? 1) - 15;
// Un emplacement est à portée si, pour chaque ressource déjà produite, une usine ou un convoyeur/QG relié peut l'alimenter.
function supplyNodes(S: Game, kd: HubKind): Tower[] {
  const base = prods(S, kd);
  if (kd === 'energy' || !base.length) return base;
  return S.towers.filter(t => base.includes(t) || t.type === 'res_conveyor' || RES_BUILDING[t.type]?.storage !== undefined);
}
const inReach = (S: Game, k: string, x: number, y: number) => !S.MD.resources || needKinds(k).every(kd => { const ps = supplyNodes(S, kd); return !ps.length || ps.some(p => linkOk(p, x, y)); });
const hubFail = new Map<HubKind, number>(), hubAt = new Map<HubKind, number>(); // filière impossible (nb de tours), dernière construction (horloge)

// Producteurs dont le surplus part au QG (réserve qui paie les améliorations) ; le QG d'abord, des dépôts ensuite pour les éloignés.
const STORED = ['res_ammo', 'res_fuel', 'res_chem', 'res_uranium'];
const isStore = (t: Tower) => RES_BUILDING[t.type]?.storage !== undefined;
function storage(S: Game) {
  if (leaking || S.wave < 2 || !S.towers.some(t => !isResBuilding(t.type) && !isEco(t))) return;
  const ps = S.towers.filter(t => STORED.includes(t.type)), sts = S.towers.filter(isStore);
  const p = ps.find(q => !sts.some(s => linkOk(s, q.x, q.y)));
  if (!p) return;
  const k = sts.length ? 'res_depot' : 'res_hq', cost = priceOf(TOWERS[k].cost);
  if (S.money - reserve(S) < cost + 100) return;
  let best: Spot | null = null, bd = Infinity;
  for (const s of freeSpots(S)) {
    const d = Math.hypot(s.x - p.x, s.y - p.y);
    if (d < 40 || d > LINK_MAX_DIST - 25 || d >= bd || !canPlace(s.x, s.y, k)) continue;
    bd = d; best = s;
  }
  if (best) placeTower(k, best.x, best.y);
}
// Câbles : relie producteurs -> QG/dépôts -> convoyeurs -> tours, et électricité -> usines (+35 % prod).
function wire(S: Game) {
  const convs = S.towers.filter(t => t.type === 'res_conveyor');
  const factories = S.towers.filter(t => t.type === 'res_fuel' || t.type === 'res_chem' || t.type === 'res_ammo' || t.type === 'res_synth');
  const elecSrcs = S.towers.filter(t => t.type === 'res_nuclear' || t.type === 'res_solar');
  for (const p of S.towers) if (STORED.includes(p.type)) for (const s of S.towers) if (isStore(s) && linkOk(s, p.x, p.y) && !linked(S, p, s)) toggleLink(S, p, s);
  for (const e of elecSrcs) for (const f of factories) if (linkOk(e, f.x, f.y) && !linked(S, e, f)) toggleLink(S, e, f);
  for (const c of convs) {
    for (const p of S.towers) if ((STORED.includes(p.type) || isStore(p)) && linkOk(c, p.x, p.y) && !linked(S, p, c)) toggleLink(S, p, c);
  }
  for (const t of S.towers) {
    for (const kd of needKinds(t.type)) {
      for (const p of prods(S, kd)) if (linkOk(p, t.x, t.y) && !linked(S, p, t)) toggleLink(S, p, t);
      if (kd !== 'energy' && prods(S, kd).length) {
        for (const c of convs) if (linkOk(c, t.x, t.y) && !linked(S, c, t)) toggleLink(S, c, t);
        for (const s of S.towers) if (isStore(s) && linkOk(s, t.x, t.y) && !linked(S, s, t)) toggleLink(S, s, t);
      }
    }
  }
}
// Ressource dont les tours sont à sec (stock moyen sous 30 %) ou réseau électrique sous-dimensionné.
function starved(S: Game): HubKind | null {
  if (S.res && S.res.mwUse > 0 && S.res.eff < (leaking ? 0.7 : 0.92) && S.clock - (hubAt.get('energy') ?? -99) >= 18) return 'energy';
  for (const kd of Object.keys(HUB) as HubKind[]) {
    const cs = S.towers.filter(t => TOWER_RES_REQ[t.type]?.need[kd]);
    if (!cs.length || prods(S, kd).length >= 5 || S.clock - (hubAt.get(kd) ?? -99) < 25) continue; // 25 s : le temps que la nouvelle usine produise
    const fill = cs.reduce((a, t) => a + (t.resBuf?.[kd] ?? 0) / TOWER_RES_REQ[t.type].need[kd]!.max, 0) / cs.length;
    if (fill < (leaking ? .15 : .3)) return kd;
  }
  return null;
}
// Améliore un extracteur ou une usine existante en voie 0 (+40 % prod) quand c'est moins cher qu'un nouveau hub.
function upgradeResNode(S: Game, kd: HubKind): boolean {
  const [ex, fa] = HUB[kd];
  const maxC = hubCost(kd);
  const candidatesUp = S.towers
    .filter(t => (kd === 'energy' ? (t.type === 'res_nuclear' || t.type === 'res_solar' || t.type === ex) : (t.type === fa || t.type === ex)) && !upState(t, 0))
    .map(t => ({ t, cost: priceOf(TOWERS[t.type].paths[0][t.up[0]][1]) }))
    .filter(x => x.cost < maxC && S.money - reserve(S) >= x.cost)
    .sort((a, b) => a.cost - b.cost);
  if (!candidatesUp.length) return false;
  buyUpgrade(candidatesUp[0].t, 0);
  hubAt.set(kd, S.clock);
  return true;
}
// Active/coupe la Surcharge électrique selon la marge du réseau et la batterie.
function maintainRes(S: Game) {
  const R = S.res;
  if (!R) return;
  const elecCombat = S.towers.filter(t => !isResBuilding(t.type) && !!TOWER_RES_REQ[t.type]?.need.energy).length;
  if (!R.overclock && S.running && elecCombat >= 2 && R.mwProd >= Math.max(15, R.mwUse * 1.55) && R.bat > 25) {
    toggleOverclock();
  } else if (R.overclock && (!S.running || R.eff < 0.95 || R.bat < 10)) {
    toggleOverclock();
  }
}
// Sur cartes multi-chemins, pose un Convoyeur Relais vers les voies non couvertes par la production de munitions.
let convClock = -99;
function bridgeLane(S: Game) {
  if (NP <= 1 || leaking || S.wave < 5 || S.clock - convClock < 14) return;
  const convs = S.towers.filter(t => t.type === 'res_conveyor');
  if (convs.length >= 4) return;
  const nodes = supplyNodes(S, 'ammo');
  if (!nodes.length) return;
  const cost = priceOf(TOWERS.res_conveyor.cost);
  if (S.money - reserve(S) < cost + 180) return;
  let uncovQ = -1;
  for (let q = 0; q < NP; q++) {
    const hasCov = freeSpots(S).some(s => covAt(s, 140)[q] > 100 && nodes.some(n => linkOk(n, s.x, s.y)));
    if (!hasCov) { uncovQ = q; break; }
  }
  if (uncovQ < 0) return;
  let best: { src: Tower; s: Spot; sc: number } | null = null;
  for (const s of freeSpots(S)) {
    if (!canPlace(s.x, s.y, 'res_conveyor')) continue;
    const src = nodes.find(n => Math.hypot(n.x - s.x, n.y - s.y) <= LINK_MAX_DIST - 20);
    if (!src) continue;
    const laneCov = covAt(s, 150)[uncovQ];
    const distGain = freeSpots(S).filter(q => covAt(q, 140)[uncovQ] > 80 && Math.hypot(q.x - s.x, q.y - s.y) < LINK_MAX_DIST - 25).length;
    const sc = laneCov + distGain * 40;
    if (distGain > 0 && (!best || sc > best.sc)) best = { src, s, sc };
  }
  if (!best) return;
  const cv = placeTower('res_conveyor', best.s.x, best.s.y);
  if (cv) { toggleLink(S, best.src, cv); convClock = S.clock; }
}
// Construit une usine de la filière (avec son extracteur si aucun n'a de câble libre, ou res_solar pour l'énergie). Renvoie true si fait,
// le prix à réunir si l'argent manque, false si impossible.
function buildHub(S: Game, kd: HubKind): boolean | number {
  const [ex, fa] = HUB[kd], dep = RES_BUILDING[ex].deposit, R = S.res!;
  // Énergie : Panneau Solaire en priorité (pas de gisement requis) si petit besoin ou gisement absent.
  if (kd === 'energy') {
    const wantSolar = prods(S, 'energy').length < 2 || R.mwUse <= 40;
    if (wantSolar) {
      const sCost = priceOf(TOWERS.res_solar.cost);
      const targets = S.towers.filter(t => !isResBuilding(t.type) || t.type === 'res_ammo' || t.type === 'res_fuel' || t.type === 'res_chem');
      let bestS: Spot | null = null, bs = -1;
      for (const s of freeSpots(S)) {
        if (!canPlace(s.x, s.y, 'res_solar') || !terrainOk(S.m, s.x, s.y, 'res_solar')) continue;
        const near = targets.filter(t => Math.hypot(t.x - s.x, t.y - s.y) <= LINK_MAX_DIST - 20).length;
        const sc = near * 100 - covAt(s, 120).reduce((a, x) => a + x, 0) * .05;
        if (sc > bs) { bs = sc; bestS = s; }
      }
      if (bestS) {
        if (S.money - reserve(S) < sCost) return sCost;
        const sol = placeTower('res_solar', bestS.x, bestS.y);
        if (sol) { hubAt.set('energy', S.clock); return true; }
      }
    }
  }
  const free = S.towers.find(t => t.type === ex && R.links.filter(l => l.a === t.id).length < 2); // un extracteur nourrit 2 usines
  const ends: { x: number; y: number }[] = [];
  if (free) ends.push(free);
  else for (const d of R.deposits) {
    if (d.k !== dep || S.towers.filter(t => t.type === ex && Math.hypot(t.x - d.x, t.y - d.y) < 50).length >= 2) continue;
    for (const [dx, dy] of [[0, 0], [40, 0], [-40, 0], [0, 40], [0, -40]]) if (canPlace(d.x + dx, d.y + dy, ex)) { ends.push({ x: d.x + dx, y: d.y + dy }); break; }
  }
  const cost = priceOf(TOWERS[fa].cost) + (free ? 0 : priceOf(TOWERS[ex].cost)), spots = freeSpots(S);
  let best: { e: { x: number; y: number }; s: Spot } | null = null, bv = -1;
  for (const e of ends) for (const s of spots) {
    const d = Math.hypot(e.x - s.x, e.y - s.y);
    if (d < 40 || d > LINK_MAX_DIST - 25 || !canPlace(s.x, s.y, fa) || !terrainOk(S.m, s.x, s.y, fa)) continue;
    // valeur d'un emplacement : les bons postes de tir à portée de câble d'une usine qui y serait
    const v = spots.reduce((a, q) => a + (Math.hypot(q.x - s.x, q.y - s.y) < LINK_MAX_DIST - 40 ? (q.tv ??= covAt(q, 150).reduce((x, y) => x + y, 0)) : 0), 0);
    if (v > bv) { bv = v; best = { e, s }; }
  }
  if (!best) return false;
  if (S.money - reserve(S) < cost) return cost;
  const a = free ?? placeTower(ex, best.e.x, best.e.y), b = a && placeTower(fa, best.s.x, best.s.y);
  if (!a || !b) return false;
  toggleLink(S, a, b); hubAt.set(kd, S.clock);
  return true;
}

// ---------- Zone 2 Annexe Industrielle (Vague 100+) : construction automatique de la chaîne Factorio ----------
type AnnexPlanStep = [Exclude<AnnexBuildingType, 'ax_hub'>, number, number, number, AnnexRecipe?];
const ANNEX_PLAN: AnnexPlanStep[] = [
  // 1. Réacteur Uranium #1 (+95 MW)
  ['ax_miner', 15, 3, 1], ['ax_smelter', 15, 4, 1], ['ax_reactor', 15, 5, 1],
  // 2. Chaîne Munitions Titan (Fer 3,3 + Pétrole 3,9 -> Portail 15,9)
  ['ax_miner', 3, 4, 1], ['ax_smelter', 3, 5, 1], ['ax_belt', 3, 6, 1],
  ['ax_miner', 3, 9, 3], ['ax_smelter', 3, 8, 3],
  ['ax_assembler', 3, 7, 0, 'war_ammo'],
  ...Array.from({ length: 11 }, (_, i): AnnexPlanStep => ['ax_belt', 4 + i, 7, 0]),
  ['ax_belt', 15, 7, 1], ['ax_belt', 15, 8, 1],
  // 3. Chaîne Cellules Plasma (Uranium 16,3 + Silicium 26,3 -> Portail 16,10)
  ['ax_miner', 16, 3, 1], ['ax_smelter', 16, 4, 0],
  ...Array.from({ length: 8 }, (_, i): AnnexPlanStep => ['ax_belt', 17 + i, 4, 0]),
  ['ax_miner', 26, 3, 2], ['ax_smelter', 25, 3, 1],
  ['ax_assembler', 25, 4, 1, 'war_plasma'],
  ...Array.from({ length: 5 }, (_, i): AnnexPlanStep => ['ax_belt', 25, 5 + i, 1]),
  ['ax_belt', 25, 10, 2],
  ...Array.from({ length: 8 }, (_, i): AnnexPlanStep => ['ax_belt', 24 - i, 10, 2]),
  // 4. Réacteur Uranium #2 (+95 MW)
  ['ax_miner', 16, 16, 0], ['ax_smelter', 17, 16, 0], ['ax_reactor', 18, 16, 0],
  // 5. Chaîne Condensateurs Pare-Feu IEM (Silicium 5,15 + Fer 26,15 -> Portail 15,10)
  ['ax_miner', 5, 15, 0], ['ax_smelter', 6, 15, 0],
  ...Array.from({ length: 8 }, (_, i): AnnexPlanStep => ['ax_belt', 7 + i, 15, 0]),
  ['ax_miner', 26, 15, 2], ['ax_smelter', 25, 15, 2],
  ...Array.from({ length: 9 }, (_, i): AnnexPlanStep => ['ax_belt', 24 - i, 15, 2]),
  ['ax_assembler', 15, 15, 3, 'war_shield'],
  ['ax_belt', 15, 14, 3], ['ax_belt', 15, 13, 3], ['ax_belt', 15, 12, 3], ['ax_belt', 15, 11, 3],
];

function stepBotAnnex(S: Game): boolean {
  const A = S.annex;
  if (!A || !A.unlocked) return false;
  for (const [type, gx, gy, dir, recipe] of ANNEX_PLAN) {
    if (annexAt(A, gx, gy) || !canPlaceAnnex(A, type, gx, gy)) continue;
    const cost = ANNEX_DEFS[type].cost;
    if (S.money - reserve(S) < cost + 600) return false;
    const b = placeAnnexBuilding(S, type, gx, gy, dir, cost);
    if (!b) continue;
    if (recipe) b.recipe = recipe;
    return true;
  }
  return false;
}
