// Mode Ressources : gisements, extracteurs, usines, convoyeurs, câbles/conduits, réseau électrique et métas industrielles.
import { H, TAU, W, pathDist, terrainOk } from './data';
import type { Deposit, DepositKind, Game, MapDef, ResKind, ResState, Tower } from './types';

export const LINK_MAX_DIST = 230;
export const DEPOSIT_PLACE_DIST = 50;

export const RES_META: Record<ResKind, { label: string; short: string; color: string }> = {
  energy:  { label: 'Énergie',     short: '⚡', color: '#38bdf8' },
  uranium: { label: 'Uranium',     short: '☢', color: '#4ade80' },
  crude:   { label: 'Pétrole',     short: '🛢', color: '#94a3b8' },
  fuel:    { label: 'Carburant',   short: '⛽', color: '#fb923c' },
  iron:    { label: 'Fer',         short: '⛏', color: '#cbd5e1' },
  ammo:    { label: 'Munitions',   short: '💣', color: '#facc15' },
  chem:    { label: 'Chimie/Cryo', short: '🧪', color: '#a78bfa' },
};

export const SYNTH_RECIPES = [
  { name: 'Pétrochimie', desc: 'Pétrole -> Carburant + Chimie' },
  { name: 'Thermique (MW)', desc: 'Pétrole -> 30 MW électricité' },
  { name: 'Fonderie Export', desc: 'Fer + Pétrole -> Munitions + 12 $/s' },
] as const;

export interface TowerResSpec {
  runway?: boolean;
  mw?: number;
  need: Partial<Record<ResKind, { max: number; use: number }>>;
}

export const TOWER_RES_REQ: Record<string, TowerResSpec> = {
  // Énergie (câbles électriques)
  laser:  { mw: 18, need: { energy: { max: 100, use: 1.6 } } },
  tesla:  { mw: 14, need: { energy: { max: 100, use: 2.2 } } },
  radar:  { mw: 8,  need: { energy: { max: 100, use: 1.5 } } },
  ruche:  { mw: 10, need: { energy: { max: 100, use: 1.8 } } },
  vent:   { mw: 6,  need: { energy: { max: 80, use: 1.0 } } },
  // Aéronautique (piste + carburant + munitions)
  avion:  { runway: true, need: { fuel: { max: 100, use: 1.1 }, ammo: { max: 100, use: 1.1 } } },
  // Naval (munitions + carburant)
  navire: { need: { ammo: { max: 70, use: 1.4 }, fuel: { max: 60, use: 0.5 } } },
  // Balistique & Acier (munitions/bombes)
  mitra:    { need: { ammo: { max: 80, use: 1 } } },
  arbalete: { need: { ammo: { max: 60, use: 1 } } },
  sniper:   { need: { ammo: { max: 45, use: 1.5 } } },
  disque:   { need: { ammo: { max: 60, use: 1 } } },
  herisson: { need: { ammo: { max: 70, use: 1.2 } } },
  usine:    { need: { ammo: { max: 80, use: 1.5 } } },
  harpon:   { need: { ammo: { max: 45, use: 2 } } },
  roquette: { need: { ammo: { max: 50, use: 2 } } },
  mortier:  { need: { ammo: { max: 50, use: 2.5 } } },
  char:     { need: { ammo: { max: 65, use: 1.8 }, fuel: { max: 80, use: 0.9 } } },
  // Carburant & Chimie/Cryo
  flamme: { need: { fuel: { max: 100, use: 0.85 } } },
  glu:    { need: { chem: { max: 80, use: 1.2 } } },
  glacon: { need: { chem: { max: 80, use: 1.2 } } },
  givre:  { need: { chem: { max: 80, use: 1.5 } } },
};

export interface ResBuildingSpec {
  deposit?: DepositKind;
  inKind?: ResKind;
  inRate?: number;
  outKind?: ResKind;
  outRate?: number;
  maxBuf?: number;
  mwOut?: number;
  aura?: number;
  batCap?: number;
  storage?: number;
}

export const RES_BUILDING: Record<string, ResBuildingSpec> = {
  res_uranium:  { deposit: 'uranium', outKind: 'uranium', outRate: 4.5, maxBuf: 45 },
  res_nuclear:  { inKind: 'uranium', inRate: 1.8, outKind: 'energy', mwOut: 45, maxBuf: 40, aura: 115 },
  res_pump:     { deposit: 'oil', outKind: 'crude', outRate: 5.5, maxBuf: 55 },
  res_fuel:     { inKind: 'crude', inRate: 2.4, outKind: 'fuel', outRate: 6.5, maxBuf: 65, aura: 135 },
  res_chem:     { inKind: 'crude', inRate: 2.4, outKind: 'chem', outRate: 6.5, maxBuf: 65, aura: 155 },
  res_iron:     { deposit: 'iron', outKind: 'iron', outRate: 6.5, maxBuf: 55 },
  res_ammo:     { inKind: 'iron', inRate: 2.4, outKind: 'ammo', outRate: 8.5, maxBuf: 85, aura: 165 },
  res_runway:   { aura: 190, maxBuf: 80 },
  res_pylon:    { aura: 110 },
  res_battery:  { batCap: 300 },
  res_hq:       { storage: 200 },
  res_depot:    { storage: 300 },
  res_conveyor: { aura: 95, maxBuf: 60 },
  res_solar:    { outKind: 'energy', mwOut: 22, aura: 115 },
  res_synth:    { inKind: 'crude', maxBuf: 70, aura: 155 },
};

const ALL_STOCKABLE: ResKind[] = ['uranium', 'crude', 'fuel', 'iron', 'ammo', 'chem'];
const STOCKABLE = (k: ResKind | undefined): k is ResKind => !!k && k !== 'energy';
export const storageCap = (S: Game) => S.towers.reduce((a, t) => a + (RES_BUILDING[t.type]?.storage ?? 0) * (t.resCapMul ?? 1), 0);

// Coût en ressources d'une amélioration : tours gourmandes seulement, plus c'est haut plus c'est cher.
export function upgradeResCost(S: Game, t: Tower, p: number): Partial<Record<ResKind, number>> {
  const req = TOWER_RES_REQ[t.type];
  if (!S.MD.resources || !req) return {};
  const amt = Math.round(12 * (t.up[p] + 1) ** 1.4), out: Partial<Record<ResKind, number>> = {};
  for (const k of Object.keys(req.need) as ResKind[]) {
    const kk = k === 'energy' ? 'uranium' : k;
    out[kk] = amt;
  }
  return out;
}
export const canPayRes = (S: Game, c: Partial<Record<ResKind, number>>) =>
  Object.entries(c).every(([k, v]) => (S.res?.stock[k as ResKind] ?? 0) >= v!);
export function payRes(S: Game, c: Partial<Record<ResKind, number>>) {
  for (const [k, v] of Object.entries(c)) S.res!.stock[k as ResKind] = (S.res!.stock[k as ResKind] ?? 0) - v!;
}
const hunger = (t: Tower) => 1 + .25 * (t.up[0] + t.up[1]);

export const isResBuilding = (type: string) => type in RES_BUILDING;

function seeded(s: number) {
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

export function genDeposits(m: MapDef, mi: number): Deposit[] {
  const rnd = seeded(42 + mi * 997);
  const want: [DepositKind, number][] = [
    ['uranium', 22], ['uranium', 22],
    ['oil', 24], ['oil', 24],
    ['iron', 22], ['iron', 22], ['iron', 22],
  ];
  const out: Deposit[] = [];
  for (const [k, r] of want) {
    for (let minGap = 95; minGap >= 60; minGap -= 15) {
      let placed = false;
      for (let tries = 0; tries < 250; tries++) {
        const x = 55 + rnd() * (W - 110);
        const y = 55 + rnd() * (H - 110);
        if (!terrainOk(m, x, y)) continue;
        if (pathDist(m, x, y) < 50) continue;
        if (m.decorObjs?.some(d => Math.hypot(d.x - x, d.y - y) < d.r + 22)) continue;
        if (out.some(o => Math.hypot(o.x - x, o.y - y) < minGap)) continue;
        out.push({ k, x, y, r });
        placed = true;
        break;
      }
      if (placed) break;
    }
  }
  return out;
}

export function initResState(m: MapDef, mi: number): ResState {
  return {
    deposits: genDeposits(m, mi),
    links: [],
    packets: [],
    mwProd: 0,
    mwUse: 0,
    bat: 40,
    batMax: 50,
    eff: 1,
    overclock: false,
    wiringFrom: null,
    stock: {},
    pktT: 0,
  };
}

export function initTowerRes(t: Tower) {
  const req = TOWER_RES_REQ[t.type];
  if (req) {
    t.resBuf = {};
    for (const [k, v] of Object.entries(req.need)) {
      if (v) t.resBuf[k as ResKind] = Math.round(v.max * 0.55);
    }
  }
  const b = RES_BUILDING[t.type];
  if (b) {
    t.resBuf = {};
    if (b.outKind && b.outKind !== 'energy') t.resBuf[b.outKind] = Math.round((b.maxBuf ?? 40) * 0.25);
    if (b.inKind) t.resBuf[b.inKind] = 0;
    if (t.type === 'res_runway') { t.resBuf.fuel = 0; t.resBuf.ammo = 0; }
    if (t.type === 'res_synth') { t.resBuf.iron = 0; t.resBuf.fuel = 0; t.resBuf.chem = 0; t.resBuf.ammo = 0; }
  }
}

export function canPlaceRes(S: Game, k: string, x: number, y: number): boolean {
  const b = RES_BUILDING[k];
  if (!b?.deposit || !S.res) return true;
  return S.res.deposits.some(d => d.k === b.deposit && Math.hypot(d.x - x, d.y - y) <= DEPOSIT_PLACE_DIST);
}

export function maxLinkDist(a: Tower, b: Tower): number {
  const mul = Math.max(a.resRangeMul ?? 1, b.resRangeMul ?? 1);
  return LINK_MAX_DIST * mul;
}

const synthOutputs = (t: Tower): ResKind[] => {
  const r = t.synthRecipe ?? 0;
  return r === 0 ? ['fuel', 'chem'] : r === 2 ? ['ammo'] : [];
};
const synthInputs = (t: Tower): ResKind[] => ((t.synthRecipe ?? 0) === 2 ? ['iron', 'crude'] : ['crude']);

function isElecNode(t: Tower): boolean {
  return (
    t.type === 'res_nuclear' || t.type === 'res_solar' || t.type === 'res_pylon' || t.type === 'res_battery' ||
    t.type === 'res_conveyor' || (t.type === 'res_synth' && (t.synthRecipe ?? 0) === 1) ||
    !!TOWER_RES_REQ[t.type]?.need.energy ||
    t.type === 'res_fuel' || t.type === 'res_chem' || t.type === 'res_ammo'
  );
}

function dominantBufferKind(t: Tower): ResKind | null {
  if (!t.resBuf) return null;
  let best: ResKind | null = null, bv = 0.1;
  for (const k of ALL_STOCKABLE) {
    const v = t.resBuf[k] ?? 0;
    if (v > bv) { bv = v; best = k; }
  }
  return best;
}

export function inferLinkKind(a: Tower, b: Tower): ResKind | null {
  const ba = RES_BUILDING[a.type], bb = RES_BUILDING[b.type];
  const reqA = TOWER_RES_REQ[a.type], reqB = TOWER_RES_REQ[b.type];

  // Stockage <-> Producteur
  if (ba?.storage && STOCKABLE(bb?.outKind)) return bb!.outKind!;
  if (bb?.storage && STOCKABLE(ba?.outKind)) return ba!.outKind!;
  if (ba?.storage && b.type === 'res_synth') return synthOutputs(b)[0] ?? 'fuel';
  if (bb?.storage && a.type === 'res_synth') return synthOutputs(a)[0] ?? 'fuel';

  // Assembleur Polyvalent <-> producteur/consommateur
  if (a.type === 'res_synth') {
    for (const ok of synthOutputs(a)) if (reqB?.need[ok] || bb?.inKind === ok) return ok;
    for (const ik of synthInputs(a)) if (bb?.outKind === ik) return ik;
  }
  if (b.type === 'res_synth') {
    for (const ok of synthOutputs(b)) if (reqA?.need[ok] || ba?.inKind === ok) return ok;
    for (const ik of synthInputs(b)) if (ba?.outKind === ik) return ik;
  }

  // Producteur -> Consommateur direct
  if (ba?.outKind && bb?.inKind === ba.outKind) return ba.outKind;
  if (bb?.outKind && ba?.inKind === bb.outKind) return bb.outKind;
  if (ba?.outKind && reqB?.need[ba.outKind]) return ba.outKind;
  if (bb?.outKind && reqA?.need[bb.outKind]) return bb.outKind;

  // Piste <-> carburant / munitions / stockage / convoyeur
  if (a.type === 'res_runway' && (bb?.outKind === 'fuel' || bb?.outKind === 'ammo' || b.type === 'res_synth' || bb?.storage || b.type === 'res_conveyor')) {
    return bb?.outKind ?? (b.type === 'res_synth' ? (synthOutputs(b)[0] ?? 'fuel') : 'fuel');
  }
  if (b.type === 'res_runway' && (ba?.outKind === 'fuel' || ba?.outKind === 'ammo' || a.type === 'res_synth' || ba?.storage || a.type === 'res_conveyor')) {
    return ba?.outKind ?? (a.type === 'res_synth' ? (synthOutputs(a)[0] ?? 'fuel') : 'fuel');
  }

  // Convoyeur universel : transporte toute ressource stockable
  if (a.type === 'res_conveyor' || b.type === 'res_conveyor') {
    const other = a.type === 'res_conveyor' ? b : a;
    const conv = a.type === 'res_conveyor' ? a : b;
    const ob = RES_BUILDING[other.type];
    const oreq = TOWER_RES_REQ[other.type];
    if (STOCKABLE(ob?.outKind)) return ob!.outKind!;
    if (STOCKABLE(ob?.inKind)) return ob!.inKind!;
    if (oreq) {
      const k = (Object.keys(oreq.need) as ResKind[]).find(STOCKABLE);
      if (k) return k;
    }
    if (other.type === 'res_conveyor' || ob?.storage) return dominantBufferKind(conv) ?? 'ammo';
  }

  // Réseau électrique (inclut panneau solaire, centrale, pylône, batterie, assembleur thermique, convoyeur)
  if (isElecNode(a) && isElecNode(b)) return 'energy';

  // Stockage -> tour consommatrice (redistribution du QG/Dépôt)
  if (ba?.storage && reqB) {
    const k = (Object.keys(reqB.need) as ResKind[]).find(STOCKABLE);
    if (k) return k;
  }
  if (bb?.storage && reqA) {
    const k = (Object.keys(reqA.need) as ResKind[]).find(STOCKABLE);
    if (k) return k;
  }

  return null;
}

export function toggleLink(S: Game, a: Tower, b: Tower): 'added' | 'removed' | 'far' | 'invalid' {
  if (!S.res || a.id === b.id) return 'invalid';
  const idx = S.res.links.findIndex(l => (l.a === a.id && l.b === b.id) || (l.a === b.id && l.b === a.id));
  if (idx >= 0) {
    S.res.links.splice(idx, 1);
    return 'removed';
  }
  if (Math.hypot(a.x - b.x, a.y - b.y) > maxLinkDist(a, b)) return 'far';
  const k = inferLinkKind(a, b);
  if (!k) return 'invalid';

  const ba = RES_BUILDING[a.type], bb = RES_BUILDING[b.type];
  let swap = false;
  if (bb?.outKind === k && ba?.outKind !== k) swap = true;
  else if (b.type === 'res_synth' && synthOutputs(b).includes(k) && a.type !== 'res_synth') swap = true;
  else if (ba?.inKind === k && bb?.inKind !== k) swap = true;
  else if (TOWER_RES_REQ[a.type]?.need[k] && !TOWER_RES_REQ[b.type]?.need[k]) swap = true;
  else if (ba?.storage && STOCKABLE(bb?.outKind)) swap = true;
  else if (a.type === 'res_runway' && (bb?.outKind === 'fuel' || bb?.outKind === 'ammo' || bb?.storage || b.type === 'res_conveyor')) swap = true;
  else if (b.type === 'res_conveyor' && a.type !== 'res_conveyor' && (ba?.inKind === k || !!TOWER_RES_REQ[a.type]?.need[k])) swap = true;

  S.res.links.push({ a: swap ? b.id : a.id, b: swap ? a.id : b.id, k, flow: 0 });
  return 'added';
}

export function removeLinksOf(S: Game, id: number) {
  if (!S.res) return;
  S.res.links = S.res.links.filter(l => l.a !== id && l.b !== id);
  S.res.packets = S.res.packets.filter(p => p.a !== id && p.b !== id);
  if (S.res.wiringFrom === id) S.res.wiringFrom = null;
}

export function resCanFire(S: Game, t: Tower): boolean {
  if (!S.MD.resources) return true;
  const req = TOWER_RES_REQ[t.type];
  if (!req) return true;
  if (req.runway && !t.resRunway) return false;
  if (!t.resBuf) return false;
  for (const k of Object.keys(req.need) as ResKind[]) {
    if ((t.resBuf[k] ?? 0) <= 0.01) return false;
  }
  return true;
}

export function resConsume(S: Game, t: Tower, mult = 1) {
  if (!S.MD.resources || !t.resBuf) return;
  const req = TOWER_RES_REQ[t.type];
  if (!req) return;
  for (const [k, v] of Object.entries(req.need)) {
    if (!v) continue;
    t.resBuf[k as ResKind] = Math.max(0, (t.resBuf[k as ResKind] ?? 0) - v.use * mult * hunger(t));
  }
}

export function resRateMul(S: Game, t: Tower): number {
  if (!S.MD.resources || !S.res) return 1;
  return S.res.overclock && TOWER_RES_REQ[t.type]?.need.energy && (t.resBuf?.energy ?? 0) > 0 ? 0.78 : 1;
}

export function resDmgMul(S: Game, t: Tower): number {
  if (!S.MD.resources || !S.res || !TOWER_RES_REQ[t.type]?.need.ammo) return 1;
  for (const a of S.towers) {
    if (a.type === 'res_ammo' && a.up[0] >= 2) {
      const ar = (RES_BUILDING.res_ammo.aura ?? 165) * (a.resRangeMul ?? 1);
      if (Math.hypot(a.x - t.x, a.y - t.y) <= ar) return 1.2;
      if (S.res.links.some(l => (l.a === a.id && l.b === t.id) || (l.b === a.id && l.a === t.id))) return 1.2;
    }
  }
  return 1;
}

export function resPierceBonus(S: Game, t: Tower): number {
  if (!S.MD.resources || !S.res) return 0;
  return S.res.overclock && S.res.bat > 10 && TOWER_RES_REQ[t.type]?.need.energy && (t.resBuf?.energy ?? 0) > 0 ? 1 : 0;
}

function transferKinds(src: Tower, dst: Tower, linkKind: ResKind): ResKind[] {
  if (src.type === 'res_conveyor' || dst.type === 'res_conveyor' || RES_BUILDING[src.type]?.storage || RES_BUILDING[dst.type]?.storage) {
    const out: ResKind[] = [];
    for (const k of ALL_STOCKABLE) {
      if (dst.type === 'res_conveyor') {
        if ((src.resBuf?.[k] ?? 0) > 0.2 || (RES_BUILDING[src.type]?.storage && linkKind === k)) out.push(k);
      } else if (RES_BUILDING[dst.type]?.storage) {
        if ((src.resBuf?.[k] ?? 0) > 0.2) out.push(k);
      } else if (dst.type === 'res_synth') {
        if (synthInputs(dst).includes(k)) out.push(k);
      } else if (RES_BUILDING[dst.type]?.inKind === k) {
        out.push(k);
      } else if (TOWER_RES_REQ[dst.type]?.need[k]) {
        out.push(k);
      } else if (dst.type === 'res_runway' && (k === 'fuel' || k === 'ammo')) {
        out.push(k);
      }
    }
    return out.length ? out : [linkKind];
  }
  if (src.type === 'res_runway' && dst.type === 'avion') return ['fuel', 'ammo'];
  return [linkKind];
}

export function stepResources(S: Game, dt: number) {
  const R = S.res;
  if (!R) return;
  const byId = new Map<number, Tower>();
  for (const t of S.towers) byId.set(t.id, t);

  // 1. Pistes de décollage pour Escadrille
  const runways = S.towers.filter(t => t.type === 'res_runway');
  for (const t of S.towers) {
    if (t.type === 'avion') {
      t.resRunway = runways.some(rw => Math.hypot(rw.x - t.x, rw.y - t.y) <= (RES_BUILDING.res_runway.aura ?? 190) * (rw.resRangeMul ?? 1));
    }
  }

  // 2. Production des extracteurs, usines et Assembleur Polyvalent
  let thermalMw = 0;
  for (const t of S.towers) {
    const b = RES_BUILDING[t.type];
    if (!b || !t.resBuf) continue;
    const prodMul = t.resProdMul ?? 1;
    const capMul = t.resCapMul ?? 1;
    const maxB = (b.maxBuf ?? 50) * capMul;

    if (t.type === 'res_synth') {
      const rec = t.synthRecipe ?? 0;
      const elecBoost = (t.resBuf.energy ?? 0) > 0 ? 1.3 : 1;
      if (rec === 0) {
        const needC = 2.2 * dt, haveC = t.resBuf.crude ?? 0;
        if (haveC > 0.05 && ((t.resBuf.fuel ?? 0) < maxB - 0.05 || (t.resBuf.chem ?? 0) < maxB - 0.05)) {
          const ratio = Math.min(1, haveC / needC);
          t.resBuf.crude = Math.max(0, haveC - needC * ratio);
          t.resBuf.fuel = Math.min(maxB, (t.resBuf.fuel ?? 0) + 4.5 * prodMul * elecBoost * ratio * dt);
          t.resBuf.chem = Math.min(maxB, (t.resBuf.chem ?? 0) + 4.5 * prodMul * elecBoost * ratio * dt);
          if (elecBoost > 1) t.resBuf.energy = Math.max(0, (t.resBuf.energy ?? 0) - 2.5 * dt);
        }
      } else if (rec === 1) {
        const needC = 2.0 * dt, haveC = t.resBuf.crude ?? 0;
        if (haveC > 0.05) {
          const ratio = Math.min(1, haveC / needC);
          t.resBuf.crude = Math.max(0, haveC - needC * ratio);
          thermalMw += 30 * prodMul * ratio;
        }
      } else {
        const needI = 2.2 * dt, needC = 1.0 * dt;
        const haveI = t.resBuf.iron ?? 0, haveC = t.resBuf.crude ?? 0;
        if (haveI > 0.05 && haveC > 0.05 && (t.resBuf.ammo ?? 0) < maxB - 0.05) {
          const ratio = Math.min(1, haveI / needI, haveC / needC);
          t.resBuf.iron = Math.max(0, haveI - needI * ratio);
          t.resBuf.crude = Math.max(0, haveC - needC * ratio);
          t.resBuf.ammo = Math.min(maxB, (t.resBuf.ammo ?? 0) + 6.0 * prodMul * elecBoost * ratio * dt);
          if (!S.MD.noCash && S.running) {
            S.cashF += 12 * prodMul * ratio * dt;
            const w = Math.floor(S.cashF);
            if (w > 0) { S.money += w; S.cashF -= w; }
          }
          if (elecBoost > 1) t.resBuf.energy = Math.max(0, (t.resBuf.energy ?? 0) - 2.5 * dt);
        }
      }
      continue;
    }

    if (b.deposit && b.outKind && b.outRate) {
      t.resBuf[b.outKind] = Math.min(maxB, (t.resBuf[b.outKind] ?? 0) + b.outRate * prodMul * dt);
    } else if (b.inKind && b.inRate && b.outKind && b.outKind !== 'energy' && b.outRate) {
      const need = b.inRate * dt;
      const have = t.resBuf[b.inKind] ?? 0;
      if (have > 0.05 && (t.resBuf[b.outKind] ?? 0) < maxB - 0.05) {
        const ratio = Math.min(1, have / need);
        const elecBoost = (t.resBuf.energy ?? 0) > 0 ? 1.35 : 1;
        t.resBuf[b.inKind] = Math.max(0, have - need * ratio);
        t.resBuf[b.outKind] = Math.min(maxB, (t.resBuf[b.outKind] ?? 0) + b.outRate * prodMul * elecBoost * ratio * dt);
        if (elecBoost > 1) t.resBuf.energy = Math.max(0, (t.resBuf.energy ?? 0) - 3 * dt);
      }
    }
  }

  // 3. Transferts par câbles/conduits/convoyeurs
  R.pktT = (R.pktT ?? 0) + dt;
  const spawnPackets = R.pktT >= 0.28;
  if (spawnPackets) R.pktT = 0;

  for (const l of R.links) {
    l.flow = Math.max(0, l.flow - dt * 2);
    if (l.k === 'energy') continue;
    const a = byId.get(l.a), b = byId.get(l.b);
    if (!a || !b) continue;
    const speed = (a.type === 'res_conveyor' || b.type === 'res_conveyor')
      ? 24 * Math.max(a.resProdMul ?? 1, b.resProdMul ?? 1)
      : 18;

    const kinds = transferKinds(a, b, l.k);
    for (const rk of kinds) {
      // Source = QG/Dépôt : redistribue le stock vers le consommateur / convoyeur
      if (RES_BUILDING[a.type]?.storage && b.resBuf) {
        const maxB = (RES_BUILDING[b.type]?.maxBuf ?? TOWER_RES_REQ[b.type]?.need[rk]?.max ?? 80) * (b.resCapMul ?? 1);
        const space = maxB - (b.resBuf[rk] ?? 0);
        const avail = R.stock[rk] ?? 0;
        if (space > 0.2 && avail > 0.2) {
          const amt = Math.min(avail, space, speed * dt);
          R.stock[rk] = avail - amt;
          b.resBuf[rk] = (b.resBuf[rk] ?? 0) + amt;
          l.flow = 1;
          if (spawnPackets && R.packets.length < 120) R.packets.push({ a: l.a, b: l.b, k: rk, p: 0 });
        }
        continue;
      }
      if (!a.resBuf) continue;
      // Destination = QG/Dépôt : stocke le surplus
      if (RES_BUILDING[b.type]?.storage) {
        const keep = a.type === 'res_conveyor' ? 0 : (RES_BUILDING[a.type]?.maxBuf ?? 50) * (a.resCapMul ?? 1) * .35;
        const room = storageCap(S) - (R.stock[rk] ?? 0);
        const amt = Math.min((a.resBuf[rk] ?? 0) - keep, room, speed * dt);
        if (amt > 0.05) {
          a.resBuf[rk] = (a.resBuf[rk] ?? 0) - amt;
          R.stock[rk] = (R.stock[rk] ?? 0) + amt;
          l.flow = 1;
          if (spawnPackets && R.packets.length < 120) R.packets.push({ a: l.a, b: l.b, k: rk, p: 0 });
        }
        continue;
      }
      if (!b.resBuf) continue;
      const maxB = (RES_BUILDING[b.type]?.maxBuf ?? TOWER_RES_REQ[b.type]?.need[rk]?.max ?? 80) * (b.resCapMul ?? 1);
      const space = maxB - (b.resBuf[rk] ?? 0);
      const avail = a.resBuf[rk] ?? 0;
      if (space > 0.2 && avail > 0.2) {
        const amt = Math.min(avail, space, speed * dt);
        a.resBuf[rk] = avail - amt;
        b.resBuf[rk] = (b.resBuf[rk] ?? 0) + amt;
        l.flow = 1;
        if (spawnPackets && R.packets.length < 120) R.packets.push({ a: l.a, b: l.b, k: rk, p: 0 });
      }
    }
  }

  // 4. Transferts par aura de proximité (usines, piste -> avion, convoyeur -> voisins)
  for (const src of S.towers) {
    const b = RES_BUILDING[src.type];
    if (!b?.aura || !src.resBuf) continue;
    const auraR = b.aura * (src.resRangeMul ?? 1);
    const outKinds: ResKind[] = src.type === 'res_synth'
      ? synthOutputs(src)
      : src.type === 'res_runway' || src.type === 'res_conveyor'
        ? ALL_STOCKABLE
        : (b.outKind && b.outKind !== 'energy' ? [b.outKind] : []);
    if (!outKinds.length) continue;

    for (const dst of S.towers) {
      if (dst.id === src.id || !dst.resBuf) continue;
      if (Math.hypot(dst.x - src.x, dst.y - src.y) > auraR) continue;
      const dstB = RES_BUILDING[dst.type], dstReq = TOWER_RES_REQ[dst.type];
      for (const kind of outKinds) {
        if (src.type === 'res_runway' && dst.type !== 'avion') continue;
        if (src.type === 'res_conveyor' && dst.type === 'res_conveyor') continue;
        const wants = dstB?.inKind === kind || (dst.type === 'res_synth' && synthInputs(dst).includes(kind)) ||
          !!dstReq?.need[kind] || (dst.type === 'res_runway' && (kind === 'fuel' || kind === 'ammo'));
        if (!wants) continue;
        const maxB = (dstB?.maxBuf ?? dstReq?.need[kind]?.max ?? 80) * (dst.resCapMul ?? 1);
        const space = maxB - (dst.resBuf[kind] ?? 0);
        const avail = src.resBuf[kind] ?? 0;
        if (space > 0.2 && avail > 0.2) {
          const amt = Math.min(avail, space, 16 * dt);
          src.resBuf[kind] = avail - amt;
          dst.resBuf[kind] = (dst.resBuf[kind] ?? 0) + amt;
        }
      }
    }
  }

  // 5. Réseau électrique (centrales nucléaires, panneaux solaires, assembleurs thermiques)
  const adj = new Map<number, number[]>();
  for (const l of R.links) {
    if (l.k !== 'energy') continue;
    if (!adj.has(l.a)) adj.set(l.a, []);
    if (!adj.has(l.b)) adj.set(l.b, []);
    adj.get(l.a)!.push(l.b);
    adj.get(l.b)!.push(l.a);
  }
  const powered = new Set<number>();
  const q: number[] = [];
  let mwProd = thermalMw;
  let batMax = 50;

  for (const t of S.towers) {
    if (t.type === 'res_nuclear' && t.resBuf) {
      const needU = RES_BUILDING.res_nuclear.inRate! * dt;
      const haveU = t.resBuf.uranium ?? 0;
      if (haveU > 0.05) {
        const ratio = Math.min(1, haveU / needU);
        t.resBuf.uranium = Math.max(0, haveU - needU * ratio);
        mwProd += (RES_BUILDING.res_nuclear.mwOut ?? 45) * (t.resProdMul ?? 1) * ratio;
        powered.add(t.id);
        q.push(t.id);
      }
    } else if (t.type === 'res_solar') {
      mwProd += (RES_BUILDING.res_solar.mwOut ?? 22) * (t.resProdMul ?? 1);
      powered.add(t.id);
      q.push(t.id);
    } else if (t.type === 'res_synth' && (t.synthRecipe ?? 0) === 1 && thermalMw > 0) {
      powered.add(t.id);
      q.push(t.id);
    }
  }
  while (q.length) {
    const id = q.shift()!;
    for (const nb of adj.get(id) ?? []) {
      if (!powered.has(nb)) { powered.add(nb); q.push(nb); }
    }
  }
  // Pylônes, centrales, solaires et convoyeurs distribuent aussi l'électricité par aura
  const poweredTowers = new Set<number>(powered);
  for (const id of powered) {
    const src = byId.get(id);
    if (!src) continue;
    const b = RES_BUILDING[src.type];
    if (src.type === 'res_battery') batMax += (b.batCap ?? 300) * (src.resCapMul ?? 1);
    if (src.type === 'res_pylon' || src.type === 'res_nuclear' || src.type === 'res_solar' || src.type === 'res_conveyor') {
      const auraR = (b.aura ?? 110) * (src.resRangeMul ?? 1);
      for (const dst of S.towers) {
        if ((TOWER_RES_REQ[dst.type]?.need.energy || dst.type === 'res_fuel' || dst.type === 'res_chem' || dst.type === 'res_ammo' || dst.type === 'res_synth') &&
            Math.hypot(dst.x - src.x, dst.y - src.y) <= auraR) {
          poweredTowers.add(dst.id);
        }
      }
    }
  }

  let mwUse = 0;
  const ocMul = R.overclock ? 1.5 : 1;
  for (const id of poweredTowers) {
    const t = byId.get(id);
    if (!t || !t.resBuf) continue;
    const req = TOWER_RES_REQ[t.type];
    const isFactory = t.type === 'res_fuel' || t.type === 'res_chem' || t.type === 'res_ammo' || (t.type === 'res_synth' && (t.synthRecipe ?? 0) !== 1);
    const maxE = req?.need.energy?.max ?? (isFactory ? 60 : 0);
    if (!maxE) continue;
    if ((t.resBuf.energy ?? 0) < maxE * 0.99) {
      mwUse += (req?.mw ?? 6) * (req ? ocMul * (1 + .2 * (t.up[0] + t.up[1])) : 1);
    }
  }

  R.mwProd = Math.round(mwProd);
  R.mwUse = Math.round(mwUse);
  R.batMax = Math.round(batMax);
  R.bat = Math.min(R.bat, batMax);

  let eff = 1;
  if (mwUse > mwProd) {
    const deficit = (mwUse - mwProd) * dt;
    if (R.bat >= deficit) {
      R.bat -= deficit;
      eff = 1;
    } else {
      const covered = mwProd + (R.bat / Math.max(dt, 0.001));
      R.bat = 0;
      eff = Math.max(0.15, covered / Math.max(1, mwUse));
    }
  } else if (mwProd > mwUse) {
    R.bat = Math.min(batMax, R.bat + (mwProd - mwUse) * dt);
  }
  R.eff = eff;

  for (const id of poweredTowers) {
    const t = byId.get(id);
    if (!t || !t.resBuf) continue;
    const maxE = TOWER_RES_REQ[t.type]?.need.energy?.max ?? (t.type.startsWith('res_') ? 60 : 0);
    if (maxE && (t.resBuf.energy ?? 0) < maxE) {
      t.resBuf.energy = Math.min(maxE, (t.resBuf.energy ?? 0) + 18 * eff * dt);
    }
  }
  for (const l of R.links) {
    if (l.k === 'energy' && powered.has(l.a) && powered.has(l.b) && mwProd > 0) {
      l.flow = 1;
      if (spawnPackets && R.packets.length < 120) R.packets.push({ a: l.a, b: l.b, k: 'energy', p: 0 });
    }
  }

  // Drain passif du radar et du souffleur quand une vague tourne
  if (S.running) {
    for (const t of S.towers) {
      if ((t.type === 'radar' || t.type === 'vent') && t.resBuf && (t.resBuf.energy ?? 0) > 0) {
        t.resBuf.energy = Math.max(0, (t.resBuf.energy ?? 0) - 1.2 * dt);
      }
    }
  }

  for (let i = R.packets.length - 1; i >= 0; i--) {
    R.packets[i].p += dt * 1.9;
    if (R.packets[i].p >= 1) R.packets.splice(i, 1);
  }
}

export function drawDeposits(g: CanvasRenderingContext2D, S: Game, tm: number, placing: string | null) {
  const R = S.res;
  if (!R) return;
  const wantDep = placing ? RES_BUILDING[placing]?.deposit : undefined;
  for (const d of R.deposits) {
    g.save();
    g.translate(d.x, d.y);
    if (d.k === 'uranium') {
      const pulse = 0.25 + Math.sin(tm * 3) * 0.1;
      g.fillStyle = `rgba(74, 222, 128, ${pulse})`;
      g.beginPath(); g.arc(0, 0, d.r + 6, 0, TAU); g.fill();
      g.fillStyle = '#14532d'; g.strokeStyle = '#4ade80'; g.lineWidth = 2;
      g.beginPath(); g.arc(0, 0, d.r, 0, TAU); g.fill(); g.stroke();
      for (let i = 0; i < 5; i++) {
        const a = i * TAU / 5 + 0.3;
        g.fillStyle = i % 2 ? '#4ade80' : '#86efac';
        g.beginPath();
        g.moveTo(Math.cos(a) * 14, Math.sin(a) * 14);
        g.lineTo(Math.cos(a + 0.35) * 6, Math.sin(a + 0.35) * 6);
        g.lineTo(Math.cos(a - 0.35) * 6, Math.sin(a - 0.35) * 6);
        g.closePath(); g.fill();
      }
    } else if (d.k === 'oil') {
      g.fillStyle = '#0f172a'; g.strokeStyle = '#475569'; g.lineWidth = 2;
      g.beginPath(); g.ellipse(0, 0, d.r + 2, d.r * 0.82, 0.2, 0, TAU); g.fill(); g.stroke();
      g.fillStyle = 'rgba(251, 146, 60, 0.22)';
      g.beginPath(); g.ellipse(-5, -4, d.r * 0.45, d.r * 0.25, -0.4, 0, TAU); g.fill();
      const bx = Math.sin(tm * 2.2) * 5, by = Math.cos(tm * 1.7) * 4;
      g.fillStyle = '#334155'; g.beginPath(); g.arc(bx, by, 3.5, 0, TAU); g.fill();
    } else {
      g.fillStyle = '#334155'; g.strokeStyle = '#94a3b8'; g.lineWidth = 2;
      g.beginPath();
      for (let i = 0; i < 7; i++) {
        const a = i * TAU / 7, rr = d.r * (i % 2 ? 0.85 : 1.05);
        g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#e2e8f0';
      for (const [ox, oy] of [[-7, -4], [6, -6], [2, 7], [-5, 6]]) {
        g.fillRect(ox - 2, oy - 2, 4, 4);
      }
    }
    if (wantDep === d.k) {
      g.strokeStyle = '#fff'; g.lineWidth = 2.5; g.setLineDash([5, 4]);
      g.beginPath(); g.arc(0, 0, DEPOSIT_PLACE_DIST, 0, TAU); g.stroke();
      g.setLineDash([]);
    }
    g.restore();
  }
}

export function drawResOverlay(
  g: CanvasRenderingContext2D,
  S: Game,
  tm: number,
  mouse: { x: number; y: number; in: boolean },
  placing: string | null,
  selected: Tower | null,
) {
  const R = S.res;
  if (!R) return;
  const byId = new Map<number, Tower>();
  for (const t of S.towers) byId.set(t.id, t);

  if (selected && RES_BUILDING[selected.type]?.aura) {
    const ar = RES_BUILDING[selected.type].aura! * (selected.resRangeMul ?? 1);
    g.strokeStyle = 'rgba(250, 204, 21, 0.45)';
    g.fillStyle = 'rgba(250, 204, 21, 0.06)';
    g.lineWidth = 2;
    g.setLineDash([6, 4]);
    g.beginPath(); g.arc(selected.x, selected.y, ar, 0, TAU); g.fill(); g.stroke();
    g.setLineDash([]);
  }
  if (placing && RES_BUILDING[placing]?.aura && mouse.in) {
    g.strokeStyle = 'rgba(56, 189, 248, 0.5)';
    g.lineWidth = 2;
    g.setLineDash([6, 4]);
    g.beginPath(); g.arc(mouse.x, mouse.y, RES_BUILDING[placing].aura!, 0, TAU); g.stroke();
    g.setLineDash([]);
  }

  // Câbles, tuyaux et tapis roulants Factorio
  for (const l of R.links) {
    const a = byId.get(l.a), b = byId.get(l.b);
    if (!a || !b) continue;
    const isBelt = a.type === 'res_conveyor' || b.type === 'res_conveyor' || l.k === 'iron' || l.k === 'uranium' || l.k === 'ammo';
    const isPipe = l.k === 'crude' || l.k === 'fuel' || l.k === 'chem';
    const col = RES_META[l.k].color;

    if (l.k !== 'energy' && isBelt) {
      // Tapis roulant industriel avec chevrons animés
      g.strokeStyle = 'rgba(15, 23, 42, 0.85)';
      g.lineWidth = 9;
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
      g.strokeStyle = '#475569';
      g.lineWidth = 5;
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
      g.strokeStyle = col;
      g.globalAlpha = l.flow > 0 ? 0.9 : 0.45;
      g.lineWidth = 2.5;
      g.setLineDash([6, 8]);
      g.lineDashOffset = -(tm * (l.flow > 0 ? 45 : 10));
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
      g.setLineDash([]);
      g.globalAlpha = 1;
    } else if (isPipe) {
      g.strokeStyle = 'rgba(15, 23, 42, 0.75)';
      g.lineWidth = 8;
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
      g.strokeStyle = col;
      g.globalAlpha = l.flow > 0 ? 0.95 : 0.5;
      g.lineWidth = 4;
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
      g.globalAlpha = 1;
    } else {
      g.strokeStyle = 'rgba(0,0,0,0.45)';
      g.lineWidth = 6;
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
      g.strokeStyle = col;
      g.globalAlpha = l.flow > 0 ? 0.9 : 0.42;
      g.lineWidth = 3;
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
      g.globalAlpha = 1;
    }
  }

  for (const p of R.packets) {
    const a = byId.get(p.a), b = byId.get(p.b);
    if (!a || !b) continue;
    const x = a.x + (b.x - a.x) * p.p, y = a.y + (b.y - a.y) * p.p;
    g.fillStyle = '#fff';
    g.beginPath(); g.arc(x, y, 4.5, 0, TAU); g.fill();
    g.fillStyle = RES_META[p.k].color;
    g.beginPath(); g.arc(x, y, 3, 0, TAU); g.fill();
  }

  if (R.wiringFrom !== null && mouse.in) {
    const src = byId.get(R.wiringFrom);
    if (src) {
      const hover = S.towers.find(t => t.id !== src.id && Math.hypot(t.x - mouse.x, t.y - mouse.y) < 28);
      const tx = hover ? hover.x : mouse.x, ty = hover ? hover.y : mouse.y;
      const inDist = Math.hypot(tx - src.x, ty - src.y) <= maxLinkDist(src, hover ?? src);
      const valid = !hover || (inDist && !!inferLinkKind(src, hover));
      g.strokeStyle = valid ? '#38bdf8' : '#ef4444';
      g.lineWidth = 3;
      g.setLineDash([7, 5]);
      g.beginPath(); g.moveTo(src.x, src.y); g.lineTo(tx, ty); g.stroke();
      g.setLineDash([]);
      g.strokeStyle = 'rgba(56,189,248,0.28)';
      g.lineWidth = 1.5;
      g.beginPath(); g.arc(src.x, src.y, LINK_MAX_DIST * (src.resRangeMul ?? 1), 0, TAU); g.stroke();
    }
  }

  for (const t of S.towers) {
    const req = TOWER_RES_REQ[t.type];
    const b = RES_BUILDING[t.type];
    if (req && t.resBuf) {
      const entries = Object.entries(req.need) as [ResKind, { max: number; use: number }][];
      let iy = 0;
      let missing: string | null = req.runway && !t.resRunway ? '🛫' : null;
      for (const [k, v] of entries) {
        const cur = t.resBuf[k] ?? 0;
        const pct = Math.max(0, Math.min(1, cur / v.max));
        const bw = 28, bx = t.x - bw / 2, by = t.y - 28 - iy * 6;
        g.fillStyle = 'rgba(0,0,0,0.7)';
        g.fillRect(bx - 1, by - 1, bw + 2, 5);
        g.fillStyle = pct > 0.25 ? RES_META[k].color : '#ef4444';
        g.fillRect(bx, by, bw * pct, 3);
        if (cur <= 0.01 && !missing) missing = RES_META[k].short;
        iy++;
      }
      if (missing) {
        const bob = Math.sin(tm * 6) * 2;
        g.fillStyle = 'rgba(220,38,38,0.92)';
        g.beginPath(); g.arc(t.x + 18, t.y - 18 + bob, 9, 0, TAU); g.fill();
        g.fillStyle = '#fff'; g.font = 'bold 11px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(missing, t.x + 18, t.y - 17 + bob);
      }
    } else if (b && t.resBuf) {
      const k = t.type === 'res_conveyor' ? dominantBufferKind(t)
        : t.type === 'res_synth' ? (synthOutputs(t)[0] ?? 'crude')
        : (b.outKind && b.outKind !== 'energy' ? b.outKind : b.inKind);
      if (k) {
        const cur = t.resBuf[k] ?? 0, max = (b.maxBuf ?? 50) * (t.resCapMul ?? 1);
        const pct = Math.max(0, Math.min(1, cur / max));
        const bw = 28, bx = t.x - bw / 2, by = t.y - 28;
        g.fillStyle = 'rgba(0,0,0,0.7)';
        g.fillRect(bx - 1, by - 1, bw + 2, 5);
        g.fillStyle = RES_META[k].color;
        g.fillRect(bx, by, bw * pct, 3);
      }
      // Indicateur de goulot d'étranglement si l'usine n'a pas de matière première
      const needIn = t.type === 'res_synth' ? 'crude' : b.inKind;
      if (needIn && (t.resBuf[needIn] ?? 0) < 0.2) {
        g.fillStyle = 'rgba(234, 88, 12, 0.9)';
        g.beginPath(); g.arc(t.x + 17, t.y - 18, 7.5, 0, TAU); g.fill();
        g.fillStyle = '#fff'; g.font = 'bold 10px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText('!', t.x + 17, t.y - 17.5);
      }
    }
  }
}
