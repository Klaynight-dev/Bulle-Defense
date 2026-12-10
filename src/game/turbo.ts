// Mode Turbo analytique : évalue en < 1 ms la capacité de la défense (tours, améliorations, buffs,
// laboratoire, maîtrise, ressources, Annexe) face à la composition exacte d'une vague et la carte.
import { BT, H, MAST, W, mastLvl, posAt, pt, waveAnomaly, waveGroups } from './data';
import { annexBonuses } from './annex';
import { isResBuilding, resCanFire, resDmgMul, resPierceBonus, resRateMul } from './resources';
import type { Bonus, Game, Kind, MapDef, Tower, TurboEvaluation } from './types';

interface PathSamples {
  m: MapDef;
  pts: { x: number; y: number }[][];
  avgLen: number;
}

const sampleCache = new WeakMap<MapDef, PathSamples>();
function getMapSamples(m: MapDef): PathSamples {
  const hit = sampleCache.get(m);
  if (hit) return hit;
  const step = 16;
  const pts = m.P.map(P => {
    const arr: { x: number; y: number }[] = [];
    for (let d = 0; d < P.len; d += step) {
      const o = posAt(P, d, pt());
      if (o.x >= 0 && o.x <= W && o.y >= 0 && o.y <= H) arr.push({ x: o.x, y: o.y });
    }
    return arr;
  });
  const avgLen = m.P.reduce((a, p) => a + p.len, 0) / Math.max(1, m.P.length);
  const res = { m, pts, avgLen };
  sampleCache.set(m, res);
  return res;
}

function towerCoverage(S: Game, t: Tower, range: number): number {
  if (range >= 2000 && t.mode !== 'mortar') return 1;
  const ms = getMapSamples(S.m);
  if (t.mode === 'plane') {
    if (S.MD.resources && !t.resRunway) return 0;
    return 0.65;
  }
  if (t.mode === 'drone' && t.roam) return 0.92;
  if (t.mode === 'mortar') {
    const tx = t.tx ?? (ms.pts[0][Math.floor(ms.pts[0].length / 2)]?.x ?? W / 2);
    const ty = t.ty ?? (ms.pts[0][Math.floor(ms.pts[0].length / 2)]?.y ?? H / 2);
    const r = Math.max(45, t.blast + 28);
    let hit = 0, tot = 0;
    for (const lane of ms.pts) {
      for (const p of lane) {
        tot++;
        if ((p.x - tx) ** 2 + (p.y - ty) ** 2 <= r * r) hit++;
      }
    }
    return Math.min(1, Math.max(0.18, (hit / Math.max(1, tot)) * 2.2));
  }
  const r2 = range * range;
  let hit = 0, tot = 0;
  for (const lane of ms.pts) {
    for (const p of lane) {
      tot++;
      if ((p.x - t.x) ** 2 + (p.y - t.y) ** 2 <= r2) hit++;
    }
  }
  return tot ? hit / tot : 0;
}

interface TowerContrib {
  id: number;
  dps: number;
  blimpDps: number;
  camoDps: number;
  antiLead: number;
  antiBlack: number;
  antiWhite: number;
  antiPurple: number;
  control: number;
}

function computeTowerContrib(S: Game, t: Tower, B: Bonus, mastMap: Record<string, number>, cov: number): TowerContrib {
  const zero: TowerContrib = { id: t.id, dps: 0, blimpDps: 0, camoDps: 0, antiLead: 0, antiBlack: 0, antiWhite: 0, antiPurple: 0, control: 0 };
  if (t.mode === 'support' || t.mode === 'income' || t.mode === 'bank' || isResBuilding(t.type)) return zero;
  if (S.MD.resources && !resCanFire(S, t)) return zero;
  if (cov <= 0.005) return zero;

  const ab = annexBonuses(S.annex);
  const mast = 1 - 0.03 * mastLvl(mastMap[t.type] ?? 0);
  const r = Math.max(0.05, t.rate * t.bf.rate * B.rate * mast * resRateMul(S, t) * ab.rateMul);
  const dmgBase = Math.max(t.dmg > 0 ? 1 : 0, (t.dmg + (t.dmg > 0 ? t.bf.dmg : 0)) * (B.dmgMul ?? 1) * resDmgMul(S, t) * ab.dmgMul);
  const pierce = t.pierce + t.bf.pierce + B.pierce + resPierceBonus(S, t);
  const multi = t.multi || 1;
  const crit = 1 + 4 * (t.critChance || 0);
  const bm = (t.blimpMul || 1) * B.blimp;
  const kind: Kind | undefined = t.kind === 'sharp' && t.bf.armor ? 'normal' : t.kind;
  const camo = t.camo || t.bf.camo;

  let rawDps = 0;
  let rawBlimp = 0;
  let control = 0;

  switch (t.mode) {
    case 'proj':
      if (t.kind === 'glue') {
        const acidDps = t.acid ? (Math.min(pierce, 4) * (1 / t.acid)) : 0;
        rawDps = acidDps + (1 - t.glueF) * 2.5;
        rawBlimp = t.glueBlimp && t.acid ? 8 / t.acid : 0;
        control = (1 - t.glueF) * (t.glueBlimp ? 0.55 : 0.35) * cov;
      } else {
        const effPierce = Math.min(pierce, 1 + (pierce - 1) * 0.72);
        rawDps = (dmgBase * effPierce * multi * crit) / r;
        rawBlimp = (dmgBase * multi * crit * bm) / r;
        if (t.blast) {
          const bd = t.kind === 'explo' ? dmgBase : Math.ceil(dmgBase / 2);
          rawDps += (bd * 3.2 * multi) / r;
          rawBlimp += (bd * multi * bm) / r;
        }
        if (t.frags) rawDps += (t.frags * 0.45 * multi) / r;
        if (t.homing) rawDps *= 1.12;
        if (t.coax) { rawDps += 14; rawBlimp += 7; }
        if (t.slow) control = (1 - t.slow) * 0.35 * cov;
        if (t.winch) control = Math.max(control, 0.28 * cov);
      }
      break;
    case 'burst':
      rawDps = (dmgBase * pierce * t.burst * 0.32) / r;
      rawBlimp = (dmgBase * t.burst * 0.42 * bm) / r;
      break;
    case 'ring':
      rawDps = (dmgBase * 6.5) / r;
      rawBlimp = (dmgBase * 1.4 * bm) / r;
      if (t.stun) control = Math.min(0.45, t.stun * 0.35) * cov;
      break;
    case 'pulse':
      rawDps = (dmgBase * Math.min(pierce, 10)) / r;
      rawBlimp = t.deep ? (dmgBase * bm) / r : 0;
      control = Math.min(0.55, (t.freeze * 0.25 + (t.chill ? 0.15 : 0)) * (t.deep ? 1.25 : 0.85)) * cov;
      break;
    case 'hitscan':
      rawDps = (dmgBase * Math.min(pierce, 4) * crit) / r;
      rawBlimp = (dmgBase * crit * bm) / r;
      break;
    case 'factory':
      rawDps = (dmgBase * pierce * 0.65) / r + (t.pileBoom ? 4 / r : 0);
      rawBlimp = (dmgBase * pierce * 0.35) / r;
      break;
    case 'mortar':
      rawDps = (dmgBase * 4.8) / r + (t.burn ? 3.2 / r : 0) + (t.stun ? 2.2 / r : 0);
      rawBlimp = (dmgBase * 1.35 * bm) / r;
      if (t.stun) control = Math.min(0.4, t.stun * 0.4) * cov;
      break;
    case 'flame':
      rawDps = (dmgBase * Math.min(pierce, 7)) / r + (t.burn ? (t.burn * Math.min(pierce, 6) * 0.45) / r : 0);
      rawBlimp = (dmgBase * 1.3 * bm) / r;
      break;
    case 'beam': {
      const heatAvg = 1 + t.heatMax * 0.45;
      const multiEff = (1 + (multi - 1) * 0.45) * (t.up[1] >= 2 ? 0.88 : 0.76);
      rawDps = (dmgBase * heatAvg * Math.min(pierce, 4) * multiEff) / r;
      rawBlimp = (dmgBase * (1 + t.heatMax * 0.7) * multiEff * bm) / r;
      break;
    }
    case 'chain':
      rawDps = (dmgBase * pierce * 0.82) / r;
      rawBlimp = (dmgBase * 1.35 * bm) / r;
      break;
    case 'plane':
      rawDps = (dmgBase * pierce * t.burst * 0.28) / r + (t.missiles ? 12 : 0) + (t.bombs ? 10 + (t.up[1] > 3 ? 6 : 0) : 0);
      rawBlimp = (dmgBase * t.burst * 0.25) / r + (t.missiles ? 14 : 0);
      break;
    case 'drone':
      rawDps = (t.drones * dmgBase * Math.min(pierce, 3)) / r;
      rawBlimp = (t.drones * dmgBase * bm) / r;
      break;
    case 'push':
      rawDps = ((t.dmg ? dmgBase * Math.min(pierce, 10) : 0) + (t.push * Math.min(pierce, 10)) / 90) / r;
      rawBlimp = t.pushB ? 4 / r : 0;
      control = Math.min(0.48, (t.push / 180) * (t.pushB ? 1.2 : 0.7)) * cov;
      break;
  }

  if (t.ab) {
    rawDps *= 1.15;
    rawBlimp *= 1.18;
  }

  // Pondération par couverture réelle sur le chemin (une tour au bord du chemin couvre plus longtemps).
  const effCov = Math.min(1.15, 0.22 + cov * 1.35);
  const dps = rawDps * effCov;
  const blimpDps = rawBlimp * Math.min(1.2, 0.25 + cov * 1.35);
  const canCamo = camo || t.mode === 'pulse' || t.mode === 'factory' || t.mode === 'mortar' || t.mode === 'push' || t.mode === 'plane';
  const effKind: Kind = t.mode === 'pulse' && t.deep ? 'normal' : t.mode === 'mortar' ? 'explo' : t.mode === 'chain' ? 'magic' : (kind ?? 'normal');

  return {
    id: t.id,
    dps,
    blimpDps,
    camoDps: canCamo ? dps : 0,
    antiLead: effKind !== 'sharp' ? dps : 0,
    antiBlack: effKind !== 'explo' ? dps : 0,
    antiWhite: effKind !== 'cold' || t.deep ? dps : 0,
    antiPurple: effKind !== 'magic' && effKind !== 'fire' ? dps : 0,
    control,
  };
}

export function evaluateWave(S: Game, waveNum: number, B: Bonus, mastMap: Record<string, number>): TurboEvaluation {
  const groups = waveGroups(waveNum);
  const anom = waveAnomaly(waveNum);
  const ms = getMapSamples(S.m);
  const ab = annexBonuses(S.annex);

  let genDps = 0, blimpDps = 0, camoDps = 0, leadDps = 0, blackDps = 0, whiteDps = 0, purpleDps = 0, ctrl = 0;
  let combatCount = 0;
  const contribs: TowerContrib[] = [];

  for (const t of S.towers) {
    const r = t.mode === 'support' ? t.range : t.range * t.bf.range * B.range;
    const cov = towerCoverage(S, t, r);
    const c = computeTowerContrib(S, t, B, mastMap, cov);
    contribs.push(c);
    if (c.dps > 0 || c.blimpDps > 0) combatCount++;
    genDps += c.dps;
    blimpDps += c.blimpDps;
    camoDps += c.camoDps;
    leadDps += c.antiLead;
    blackDps += c.antiBlack;
    whiteDps += c.antiWhite;
    purpleDps += c.antiPurple;
    ctrl += c.control;
  }

  const ctrlMul = 1 + Math.min(0.85, ctrl);
  const ctrlBlimpMul = 1 + Math.min(0.4, ctrl * 0.5);

  const waveHpMul = waveNum >= 80 ? 1 + (waveNum - 80) * 0.035 : 1;
  const waveSpdMul = waveNum > 80 ? 1 + Math.min(0.45, (waveNum - 80) * 0.008) : 1;
  const fast = (S.MD.fastBubbles ? 1.4 : 1) * waveSpdMul * (anom?.speedMul ?? 1);
  const anomHpMul = anom?.hpMul ?? 1;

  // Temps de traversée et demande de puissance selon les propriétés exactes de chaque groupe
  let totalRbe = 0;
  let totalWork = 0;
  let camoWork = 0;
  let leadWork = 0;
  let blackWork = 0;
  let whiteWork = 0;
  let purpleWork = 0;
  let blimpWork = 0;
  let empCount = 0;
  let goldCount = 0;
  let maxCross = 8;

  for (const g of groups) {
    const info = BT[g.t];
    const f = g.fort ? 2 : 1;
    const bossMul = info.boss ? S.D.boss : 1;
    const hpScaled = info.hp * f * bossMul * waveHpMul * (info.blimp ? anomHpMul : 1);
    const rbeScaled = Math.max(info.rbe, hpScaled + (info.rbe - info.hp));
    const groupRbe = rbeScaled * g.c;
    totalRbe += groupRbe;

    const speedPx = Math.max(8, 50 * info.s * fast);
    const crossSec = ms.avgLen / speedPx;
    maxCross = Math.max(maxCross, crossSec);
    // Un ennemi plus rapide laisse moins de temps pour le détruire : le travail requis/s augmente avec la vitesse.
    const timeWindow = Math.max(4, crossSec + Math.min(18, g.c * (info.blimp ? 1.4 : 0.25)));
    const reqDps = groupRbe / timeWindow;
    const rgMul = g.rg ? 1.25 : 1;
    const unitWork = reqDps * rgMul * (info.ghost ? 1.25 : 1);

    totalWork += unitWork;
    if (g.camo || g.t === 'ddt') camoWork += unitWork;
    if (info.immune.includes('sharp')) leadWork += unitWork;
    if (info.immune.includes('explo')) blackWork += unitWork;
    if (info.immune.includes('cold')) whiteWork += unitWork;
    if (info.immune.includes('magic') || info.immune.includes('fire')) purpleWork += unitWork;
    if (info.blimp) {
      const shieldBonus = info.boss === 2 ? 1.45 : info.boss === 5 ? 1.3 : info.boss === 6 ? 1.35 : 1;
      blimpWork += (hpScaled * g.c * shieldBonus) / Math.max(6, crossSec * 0.9);
    }
    if (g.t === 'drone_emp' || g.t === 'saboteur' || info.boss === 4 || info.boss === 5) empCount += g.c;
    if (info.gold) goldCount += g.c;
  }

  // Pénalité IEM si unités IEM sans protection Radar / Annexe
  const radars = S.towers.filter(t => t.type === 'radar' && t.decamo);
  const shieldedTowers = radars.length
    ? S.towers.filter(t => t.mode !== 'support' && radars.some(r => (r.x - t.x) ** 2 + (r.y - t.y) ** 2 <= r.range ** 2)).length
    : 0;
  const shieldRatio = combatCount ? Math.min(1, shieldedTowers / combatCount + ab.empShields * 0.12 + (B.empResist ?? 0)) : 0;
  const empPenalty = empCount > 0 ? Math.max(0.65, 1 - Math.min(0.35, empCount * 0.03) * (1 - shieldRatio)) : 1;

  const powerGeneral = genDps * ctrlMul * empPenalty;
  const powerBlimp = blimpDps * ctrlBlimpMul * empPenalty;
  const powerCamo = camoDps * ctrlMul * empPenalty;
  const powerLead = leadDps * ctrlMul * empPenalty;
  const powerBlack = blackDps * ctrlMul * empPenalty;
  const powerWhite = whiteDps * ctrlMul * empPenalty;
  const powerPurple = purpleDps * ctrlMul * empPenalty;

  // Comparaison par axe de menace
  const checks: { name: string; ratio: number; advice: string }[] = [];
  if (combatCount === 0) {
    checks.push({ name: 'Aucune défense', ratio: 0, advice: 'Pose au moins une tour offensive près du chemin.' });
  } else {
    checks.push({
      name: 'Puissance globale',
      ratio: totalWork > 0 ? powerGeneral / totalWork : 2,
      advice: 'Ajoute des dégâts de zone ou améliore tes tours principales.',
    });
    if (camoWork > 0.5) {
      checks.push({
        name: 'Camouflage',
        ratio: powerCamo / camoWork,
        advice: 'Ajoute une Station radar ou des améliorations de détection camouflage.',
      });
    }
    if (leadWork > 0.5) {
      checks.push({
        name: 'Blindage',
        ratio: powerLead / leadWork,
        advice: 'Il manque des tours perçant le blindage (Roquette, Flamme, Tesla, Obus blindés).',
      });
    }
    if (blackWork > 0.5) {
      checks.push({
        name: 'Anti-explosif',
        ratio: powerBlack / blackWork,
        advice: 'Les bulles noires/Furtifs résistent aux explosions : ajoute du tir normal ou énergie.',
      });
    }
    if (whiteWork > 0.5) {
      checks.push({
        name: 'Anti-gel',
        ratio: powerWhite / whiteWork,
        advice: 'Les bulles blanches résistent au gel : ajoute des dégâts directs.',
      });
    }
    if (purpleWork > 0.5) {
      checks.push({
        name: 'Anti-magie',
        ratio: powerPurple / purpleWork,
        advice: 'Les Bastions/Violettes bloquent la magie et le feu : ajoute des dégâts physiques ou normaux.',
      });
    }
    if (blimpWork > 0.5) {
      checks.push({
        name: 'Dirigeables / Boss',
        ratio: powerBlimp / blimpWork,
        advice: 'Renforce les dégâts anti-dirigeables (Lance-harpon, Canon laser, Chasseur).',
      });
    }
    if (empCount > 0 && shieldRatio < 0.45) {
      checks.push({
        name: 'Défense IEM',
        ratio: Math.min(checks[0].ratio, 0.72 + shieldRatio * 0.6),
        advice: 'Ajoute une Station radar « Brouilleur » pour protéger tes tours du sabotage IEM.',
      });
    }
  }

  checks.sort((a, b) => a.ratio - b.ratio);
  const weakest = checks[0];
  const margin = Math.min(3.5, weakest.ratio);
  const marginPct = Math.round((margin - 1) * 100);
  const pass = margin >= 1.0;

  let estimatedLivesLost = 0;
  if (!pass) {
    if (margin <= 0.05) estimatedLivesLost = Math.max(1, Math.round(totalRbe));
    else {
      const leakFrac = Math.min(1, (1.0 - margin) / 0.65);
      estimatedLivesLost = Math.max(1, Math.round(totalRbe * leakFrac * 0.55));
    }
  }

  const wouldLose = estimatedLivesLost >= S.lives;
  const cashMul = S.MD.noCash ? 0 : B.cash * (S.MD.cashMul ?? 1) * (waveNum > 100 ? 0.2 : waveNum > 50 ? 0.5 : 1);
  const popCash = Math.round(totalRbe * cashMul + goldCount * (50 + waveNum * 2) * (S.MD.noCash ? 0 : 1));
  const waveBonus = S.MD.noBonus || S.MD.noCash ? 0 : 100 + waveNum + B.bonus;
  const mineIncome = S.towers.reduce((a, t) => a + (t.mode === 'income' ? t.income : 0), 0);
  const estCash = popCash + waveBonus + mineIncome;

  const sumPower = contribs.reduce((a, c) => a + c.dps + c.blimpDps * 0.5, 0) || 1;
  const towerShares = contribs.map(c => ({ id: c.id, share: (c.dps + c.blimpDps * 0.5) / sumPower }));

  return {
    wave: waveNum,
    pass,
    wouldLose,
    margin,
    marginPct,
    estimatedLivesLost,
    weakestLink: pass ? 'Aucun' : weakest.name,
    advice: pass
      ? (margin >= 1.45 ? 'Défense largement au-dessus du niveau requis.' : 'Ça passe, mais garde une réserve pour la suite.')
      : weakest.advice,
    powerScore: Math.round(powerGeneral),
    threatScore: Math.round(Math.max(1, totalWork)),
    totalRbe: Math.round(totalRbe),
    estCash,
    towerShares,
  };
}
