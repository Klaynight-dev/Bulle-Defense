// Zone 2 Industrielle (Annexe Ressources) débloquée à la vague 100 : grille Factorio 32x20 alimentant le Front de Guerre.
import { H, TAU, W } from './data';
import type { AnnexBonuses, AnnexBuilding, AnnexBuildingType, AnnexDeposit, AnnexRecipe, AnnexRes, AnnexState, Game } from './types';

export const AX_COLS = 32;
export const AX_ROWS = 20;
export const AX_CELL = 32;
export const AX_HUB_X = 15;
export const AX_HUB_Y = 9;
export const DIR_VEC: [number, number][] = [[1, 0], [0, 1], [-1, 0], [0, -1]];
export const DIR_NAME = ['Est (→)', 'Sud (↓)', 'Ouest (←)', 'Nord (↑)'];

export const AX_RES_META: Record<AnnexRes, { label: string; color: string; short: string }> = {
  ore_iron:    { label: 'Minerai de Fer',    color: '#94a3b8', short: 'Fe' },
  ore_silicon: { label: 'Silicium',          color: '#38bdf8', short: 'Si' },
  crude_oil:   { label: 'Pétrole Brut',      color: '#64748b', short: 'Oil' },
  ore_uranium: { label: 'Minerai Uranium',   color: '#4ade80', short: 'U' },
  steel:       { label: 'Acier Blindé',      color: '#e2e8f0', short: 'Ac' },
  chips:       { label: 'Micro-Puces',       color: '#0ea5e9', short: 'Pu' },
  fuel:        { label: 'Carburant Raffiné', color: '#fb923c', short: 'Cb' },
  u235:        { label: 'Uranium Enrichi',   color: '#22c55e', short: 'U+' },
  war_ammo:    { label: 'Munitions Titan',   color: '#facc15', short: 'MT' },
  war_plasma:  { label: 'Cellules Plasma',   color: '#a855f7', short: 'PL' },
  war_shield:  { label: 'Cond. Pare-Feu',    color: '#2dd4bf', short: 'PF' },
  war_gold:    { label: 'Lingots Quantiques',color: '#fbbf24', short: 'OR' },
};

export interface AnnexDef {
  type: AnnexBuildingType;
  name: string;
  cost: number;
  mw: number;
  desc: string;
  color: string;
}

export const ANNEX_DEFS: Record<Exclude<AnnexBuildingType, 'ax_hub'>, AnnexDef> = {
  ax_belt:      { type: 'ax_belt',      name: 'Convoyeur',            cost: 25,   mw: 0,  desc: 'Achemine les ressources dans la direction choisie (Touche R pour pivoter, glisser pour tracer).', color: '#64748b' },
  ax_splitter:  { type: 'ax_splitter',  name: 'Répartiteur',          cost: 120,  mw: 1,  desc: 'Divise le flux entrant vers ses 3 sorties (avant, gauche, droite).', color: '#f59e0b' },
  ax_miner:     { type: 'ax_miner',     name: 'Extracteur',           cost: 600,  mw: 8,  desc: 'Pose-le sur un gisement pour extraire Fer, Silicium, Pétrole ou Uranium.', color: '#38bdf8' },
  ax_smelter:   { type: 'ax_smelter',   name: 'Fonderie / Raffinerie',cost: 1200, mw: 12, desc: 'Raffine automatiquement : Fer->Acier, Silicium->Puces, Pétrole->Carburant, Uranium->U235.', color: '#fb923c' },
  ax_assembler: { type: 'ax_assembler', name: 'Assembleur Militaire', cost: 2500, mw: 18, desc: 'Assemble des modules envoyés au Portail pour booster le Front de Guerre (4 recettes).', color: '#a855f7' },
  ax_reactor:   { type: 'ax_reactor',   name: 'Réacteur Annexe',      cost: 2000, mw: 0,  desc: 'Produit 25 MW de base, ou 95 MW avec du Carburant ou Uranium U235.', color: '#22c55e' },
  ax_droneport: { type: 'ax_droneport', name: 'Station Drone',        cost: 3000, mw: 15, desc: 'Téléporte instantanément les produits reçus directement dans le Portail central.', color: '#2dd4bf' },
};

export const ANNEX_ORDER: Exclude<AnnexBuildingType, 'ax_hub'>[] = [
  'ax_belt', 'ax_splitter', 'ax_miner', 'ax_smelter', 'ax_assembler', 'ax_reactor', 'ax_droneport',
];

export const ANNEX_RECIPES: Record<AnnexRecipe, { name: string; inputs: Partial<Record<AnnexRes, number>>; time: number; desc: string }> = {
  war_ammo:   { name: 'Munitions Titan',    inputs: { steel: 1, fuel: 1 },            time: 2.2, desc: '+2,5 % dégâts sur tout le Front par unité livrée (max +150 %)' },
  war_plasma: { name: 'Cellules Plasma',    inputs: { chips: 1, u235: 1 },            time: 2.6, desc: '+2 % cadence Front & refroidissement Laser par unité (max +100 %)' },
  war_shield: { name: 'Condensateurs IEM',  inputs: { chips: 1, steel: 1 },           time: 2.4, desc: 'Stocke des charges Pare-Feu Anti-IEM et réduit le coût de réactivation' },
  war_gold:   { name: 'Lingots Quantiques', inputs: { steel: 1, chips: 1, u235: 1 },  time: 3.0, desc: 'Rapporte immédiatement +600 $ au trésor du Front à chaque livraison' },
};

const SMELT_MAP: Partial<Record<AnnexRes, AnnexRes>> = {
  ore_iron: 'steel',
  ore_silicon: 'chips',
  crude_oil: 'fuel',
  ore_uranium: 'u235',
};

export function initAnnexState(unlocked = false): AnnexState {
  const deposits: AnnexDeposit[] = [
    { k: 'ore_iron',    gx: 3,  gy: 3,  w: 2, h: 2 },
    { k: 'ore_iron',    gx: 26, gy: 14, w: 2, h: 2 },
    { k: 'ore_silicon', gx: 26, gy: 3,  w: 2, h: 2 },
    { k: 'ore_silicon', gx: 4,  gy: 15, w: 2, h: 2 },
    { k: 'crude_oil',   gx: 3,  gy: 9,  w: 2, h: 2 },
    { k: 'crude_oil',   gx: 27, gy: 9,  w: 2, h: 2 },
    { k: 'ore_uranium', gx: 15, gy: 2,  w: 2, h: 2 },
    { k: 'ore_uranium', gx: 15, gy: 16, w: 2, h: 2 },
  ];
  return {
    unlocked,
    deposits,
    buildings: [
      { id: 1, type: 'ax_hub', gx: AX_HUB_X, gy: AX_HUB_Y, dir: 0, inBuf: {}, outBuf: {}, prog: 0, spent: 0 },
    ],
    items: [],
    hubStock: {},
    delivered: { war_ammo: 0, war_plasma: 0, war_shield: 0, war_gold: 0 },
    mwProd: 0,
    mwUse: 0,
    eff: 1,
    nextId: 2,
  };
}

export function annexBonuses(A?: AnnexState): AnnexBonuses {
  if (!A || !A.unlocked) return { dmgMul: 1, rateMul: 1, heatCoolBonus: 0, empShields: 0, rebootDiscount: 0, goldTotal: 0 };
  const ammo = A.delivered.war_ammo || 0;
  const plasma = A.delivered.war_plasma || 0;
  const shield = A.delivered.war_shield || 0;
  const gold = A.delivered.war_gold || 0;
  return {
    dmgMul: 1 + Math.min(1.5, ammo * 0.025),
    rateMul: 1 / (1 + Math.min(1.0, plasma * 0.02)),
    heatCoolBonus: Math.min(0.6, plasma * 0.015),
    empShields: Math.floor(A.hubStock.war_shield ?? 0),
    rebootDiscount: Math.min(0.6, shield * 0.015),
    goldTotal: gold * 600,
  };
}

export function isHubCell(gx: number, gy: number): boolean {
  return gx >= AX_HUB_X && gx <= AX_HUB_X + 1 && gy >= AX_HUB_Y && gy <= AX_HUB_Y + 1;
}

export function annexAt(A: AnnexState, gx: number, gy: number): AnnexBuilding | undefined {
  return A.buildings.find(b => b.type === 'ax_hub' ? isHubCell(gx, gy) : (b.gx === gx && b.gy === gy));
}

export function depositAt(A: AnnexState, gx: number, gy: number): AnnexDeposit | undefined {
  return A.deposits.find(d => gx >= d.gx && gx < d.gx + d.w && gy >= d.gy && gy < d.gy + d.h);
}

export function canPlaceAnnex(A: AnnexState, type: Exclude<AnnexBuildingType, 'ax_hub'>, gx: number, gy: number): boolean {
  if (gx < 0 || gy < 0 || gx >= AX_COLS || gy >= AX_ROWS) return false;
  if (isHubCell(gx, gy)) return false;
  if (annexAt(A, gx, gy)) return false;
  if (type === 'ax_miner' && !depositAt(A, gx, gy)) return false;
  return true;
}

export function placeAnnexBuilding(S: Game, type: Exclude<AnnexBuildingType, 'ax_hub'>, gx: number, gy: number, dir: number, cost: number): AnnexBuilding | null {
  const A = S.annex;
  if (!A || !A.unlocked || S.money < cost || !canPlaceAnnex(A, type, gx, gy)) return null;
  S.money -= cost;
  const b: AnnexBuilding = {
    id: A.nextId++,
    type,
    gx,
    gy,
    dir: ((dir % 4) + 4) % 4,
    recipe: type === 'ax_assembler' ? 'war_ammo' : undefined,
    inBuf: {},
    outBuf: {},
    prog: 0,
    splitIdx: 0,
    spent: cost,
  };
  A.buildings.push(b);
  return b;
}

export function removeAnnexBuilding(S: Game, gx: number, gy: number): number {
  const A = S.annex;
  if (!A) return 0;
  const idx = A.buildings.findIndex(b => b.type !== 'ax_hub' && b.gx === gx && b.gy === gy);
  if (idx < 0) return 0;
  const b = A.buildings[idx];
  const refund = Math.floor(b.spent * 0.75);
  S.money += refund;
  A.buildings.splice(idx, 1);
  A.items = A.items.filter(it => it.gx !== gx || it.gy !== gy);
  return refund;
}

function deliverToHub(S: Game, A: AnnexState, res: AnnexRes) {
  A.hubStock[res] = (A.hubStock[res] ?? 0) + 1;
  if (res === 'war_ammo' || res === 'war_plasma' || res === 'war_shield' || res === 'war_gold') {
    A.delivered[res] = (A.delivered[res] ?? 0) + 1;
    if (res === 'war_gold') {
      S.money += 600;
    }
  }
}

function pushOutput(S: Game, A: AnnexState, b: AnnexBuilding, grid: Map<string, AnnexBuilding>, res: AnnexRes): boolean {
  const dirs = b.type === 'ax_splitter'
    ? [b.dir, (b.dir + 1) % 4, (b.dir + 3) % 4]
    : [b.dir];
  const start = b.type === 'ax_splitter' ? (b.splitIdx ?? 0) % dirs.length : 0;

  for (let i = 0; i < dirs.length; i++) {
    const d = dirs[(start + i) % dirs.length];
    const [dx, dy] = DIR_VEC[d];
    const nx = b.gx + dx, ny = b.gy + dy;
    if (nx < 0 || ny < 0 || nx >= AX_COLS || ny >= AX_ROWS) continue;
    const nb = grid.get(nx + ',' + ny);
    if (!nb) continue;

    if (nb.type === 'ax_hub') {
      deliverToHub(S, A, res);
      if (b.type === 'ax_splitter') b.splitIdx = (start + i + 1) % dirs.length;
      return true;
    }
    if (nb.type === 'ax_belt' || nb.type === 'ax_splitter') {
      const busy = A.items.some(it => it.gx === nx && it.gy === ny && it.p < 0.48);
      if (!busy && A.items.length < 280) {
        A.items.push({ k: res, gx: nx, gy: ny, p: 0.02, dir: nb.dir });
        if (b.type === 'ax_splitter') b.splitIdx = (start + i + 1) % dirs.length;
        return true;
      }
      continue;
    }
    if (nb.type === 'ax_droneport') {
      deliverToHub(S, A, res);
      if (b.type === 'ax_splitter') b.splitIdx = (start + i + 1) % dirs.length;
      return true;
    }
    // Machine consommatrice
    if (acceptsInput(nb, res)) {
      const cur = nb.inBuf[res] ?? 0;
      if (cur < 10) {
        nb.inBuf[res] = cur + 1;
        if (b.type === 'ax_splitter') b.splitIdx = (start + i + 1) % dirs.length;
        return true;
      }
    }
  }
  return false;
}

function acceptsInput(b: AnnexBuilding, res: AnnexRes): boolean {
  if (b.type === 'ax_hub' || b.type === 'ax_droneport') return true;
  if (b.type === 'ax_smelter') return res in SMELT_MAP;
  if (b.type === 'ax_reactor') return res === 'u235' || res === 'fuel';
  if (b.type === 'ax_assembler') {
    const rec = ANNEX_RECIPES[b.recipe ?? 'war_ammo'];
    return res in rec.inputs;
  }
  return false;
}

export function stepAnnex(S: Game, dt: number) {
  const A = S.annex;
  if (!A || !A.unlocked) return;

  const grid = new Map<string, AnnexBuilding>();
  for (const b of A.buildings) {
    if (b.type === 'ax_hub') {
      for (let ox = 0; ox < 2; ox++) for (let oy = 0; oy < 2; oy++) grid.set((b.gx + ox) + ',' + (b.gy + oy), b);
    } else {
      grid.set(b.gx + ',' + b.gy, b);
    }
  }

  // 1. Bilan électrique de l'Annexe
  let mwProd = 30; // générateur de secours du Portail
  let mwUse = 0;
  for (const b of A.buildings) {
    if (b.type === 'ax_hub') continue;
    if (b.type === 'ax_reactor') {
      const hasFuel = (b.inBuf.u235 ?? 0) > 0.05 || (b.inBuf.fuel ?? 0) > 0.05;
      if ((b.inBuf.u235 ?? 0) > 0.05) {
        b.inBuf.u235 = Math.max(0, (b.inBuf.u235 ?? 0) - 0.16 * dt);
        mwProd += 95;
      } else if ((b.inBuf.fuel ?? 0) > 0.05) {
        b.inBuf.fuel = Math.max(0, (b.inBuf.fuel ?? 0) - 0.25 * dt);
        mwProd += 65;
      } else {
        mwProd += hasFuel ? 65 : 25;
      }
    } else {
      mwUse += ANNEX_DEFS[b.type].mw;
    }
  }
  A.mwProd = Math.round(mwProd);
  A.mwUse = Math.round(mwUse);
  A.eff = mwUse <= 0 ? 1 : Math.max(0.2, Math.min(1, mwProd / mwUse));

  // 2. Production des machines
  for (const b of A.buildings) {
    if (b.type === 'ax_miner') {
      const dep = depositAt(A, b.gx, b.gy);
      if (!dep) continue;
      b.prog += 1.6 * A.eff * dt;
      if (b.prog >= 1) {
        const cur = b.outBuf[dep.k] ?? 0;
        if (cur < 6) {
          b.outBuf[dep.k] = cur + 1;
          b.prog -= 1;
        } else b.prog = 1;
      }
      for (const [rk, cnt] of Object.entries(b.outBuf) as [AnnexRes, number][]) {
        if (cnt >= 1 && pushOutput(S, A, b, grid, rk)) b.outBuf[rk] = cnt - 1;
      }
    } else if (b.type === 'ax_smelter') {
      const inKey = (Object.keys(SMELT_MAP) as AnnexRes[]).find(k => (b.inBuf[k] ?? 0) >= 1);
      if (inKey) {
        const outKey = SMELT_MAP[inKey]!;
        if ((b.outBuf[outKey] ?? 0) < 6) {
          b.prog += 1.15 * A.eff * dt;
          if (b.prog >= 1) {
            b.inBuf[inKey] = (b.inBuf[inKey] ?? 1) - 1;
            b.outBuf[outKey] = (b.outBuf[outKey] ?? 0) + 1;
            b.prog -= 1;
          }
        }
      }
      for (const [rk, cnt] of Object.entries(b.outBuf) as [AnnexRes, number][]) {
        if (cnt >= 1 && pushOutput(S, A, b, grid, rk)) b.outBuf[rk] = cnt - 1;
      }
    } else if (b.type === 'ax_assembler') {
      const recK = b.recipe ?? 'war_ammo';
      const rec = ANNEX_RECIPES[recK];
      const ready = Object.entries(rec.inputs).every(([k, req]) => (b.inBuf[k as AnnexRes] ?? 0) >= req!);
      if (ready && (b.outBuf[recK] ?? 0) < 4) {
        b.prog += (1 / rec.time) * A.eff * dt;
        if (b.prog >= 1) {
          for (const [k, req] of Object.entries(rec.inputs)) b.inBuf[k as AnnexRes] = (b.inBuf[k as AnnexRes] ?? 0) - req!;
          b.outBuf[recK] = (b.outBuf[recK] ?? 0) + 1;
          b.prog -= 1;
        }
      }
      for (const [rk, cnt] of Object.entries(b.outBuf) as [AnnexRes, number][]) {
        if (cnt >= 1 && pushOutput(S, A, b, grid, rk)) b.outBuf[rk] = cnt - 1;
      }
    }
  }

  // 3. Avance des items sur les convoyeurs & répartiteurs
  const speed = 2.4 * (0.5 + 0.5 * A.eff);
  for (let i = A.items.length - 1; i >= 0; i--) {
    const it = A.items[i];
    const cell = grid.get(it.gx + ',' + it.gy);
    if (!cell || (cell.type !== 'ax_belt' && cell.type !== 'ax_splitter')) {
      A.items.splice(i, 1);
      continue;
    }
    it.dir = cell.dir;
    it.p += speed * dt;
    if (it.p < 1) continue;

    if (cell.type === 'ax_splitter') {
      if (pushOutput(S, A, cell, grid, it.k)) {
        A.items.splice(i, 1);
      } else {
        it.p = 0.98;
      }
      continue;
    }

    const [dx, dy] = DIR_VEC[cell.dir];
    const nx = it.gx + dx, ny = it.gy + dy;
    const nb = grid.get(nx + ',' + ny);
    if (!nb) { it.p = 0.98; continue; }

    if (nb.type === 'ax_hub' || nb.type === 'ax_droneport') {
      deliverToHub(S, A, it.k);
      A.items.splice(i, 1);
    } else if (nb.type === 'ax_belt' || nb.type === 'ax_splitter') {
      const blocked = A.items.some((o, j) => j !== i && o.gx === nx && o.gy === ny && o.p < 0.45);
      if (!blocked) {
        it.gx = nx;
        it.gy = ny;
        it.p = 0;
        it.dir = nb.dir;
      } else {
        it.p = 0.98;
      }
    } else if (acceptsInput(nb, it.k) && (nb.inBuf[it.k] ?? 0) < 10) {
      nb.inBuf[it.k] = (nb.inBuf[it.k] ?? 0) + 1;
      A.items.splice(i, 1);
    } else {
      it.p = 0.98;
    }
  }
}

export function drawAnnex(
  g: CanvasRenderingContext2D,
  S: Game,
  tm: number,
  mouse: { x: number; y: number; in: boolean },
  placing: string | null,
  rotDir: number,
  sel: AnnexBuilding | null,
) {
  const A = S.annex;
  if (!A) return;

  // Sol industriel en dalles pierre/béton chaud, cohérent avec le bois/laiton du jeu
  g.fillStyle = '#25211c';
  g.fillRect(0, 0, W, H);
  for (let r = 0; r < AX_ROWS; r++) {
    for (let c = 0; c < AX_COLS; c++) {
      if ((r + c) % 2 === 0) {
        g.fillStyle = '#2b2620';
        g.fillRect(c * AX_CELL + 1, r * AX_CELL + 1, AX_CELL - 2, AX_CELL - 2);
      }
    }
  }
  g.strokeStyle = 'rgba(214, 180, 124, 0.08)';
  g.lineWidth = 1;
  for (let c = 0; c <= AX_COLS; c++) {
    g.beginPath(); g.moveTo(c * AX_CELL, 0); g.lineTo(c * AX_CELL, H); g.stroke();
  }
  for (let r = 0; r <= AX_ROWS; r++) {
    g.beginPath(); g.moveTo(0, r * AX_CELL); g.lineTo(W, r * AX_CELL); g.stroke();
  }

  // Gisements 2x2 détaillés
  const wantMiner = placing === 'ax_miner';
  for (const d of A.deposits) {
    const x = d.gx * AX_CELL, y = d.gy * AX_CELL, w = d.w * AX_CELL, h = d.h * AX_CELL;
    const cx = x + w / 2, cy = y + h / 2;
    const meta = AX_RES_META[d.k];
    g.fillStyle = '#1b1713';
    g.strokeStyle = wantMiner ? '#ffd84a' : meta.color;
    g.lineWidth = wantMiner ? 2.8 : 2;
    g.beginPath(); g.roundRect(x + 3, y + 3, w - 6, h - 6, 9); g.fill(); g.stroke();

    // Motif spécifique par type de gisement
    g.save();
    g.translate(cx, cy);
    if (d.k === 'ore_uranium') {
      const pulse = 0.25 + 0.12 * Math.sin(tm * 3 + d.gx);
      g.fillStyle = `rgba(74, 222, 128, ${pulse})`;
      g.beginPath(); g.arc(0, 0, 22, 0, TAU); g.fill();
      for (let i = 0; i < 5; i++) {
        const a = i * TAU / 5 + 0.2;
        g.fillStyle = i % 2 ? '#4ade80' : '#86efac';
        g.beginPath(); g.moveTo(Math.cos(a) * 18, Math.sin(a) * 18); g.lineTo(Math.cos(a + 0.3) * 6, Math.sin(a + 0.3) * 6); g.lineTo(Math.cos(a - 0.3) * 6, Math.sin(a - 0.3) * 6); g.closePath(); g.fill();
      }
    } else if (d.k === 'crude_oil') {
      g.fillStyle = '#0f172a';
      g.beginPath(); g.ellipse(0, 2, 22, 16, 0.15, 0, TAU); g.fill();
      g.fillStyle = 'rgba(251, 146, 60, 0.28)';
      g.beginPath(); g.ellipse(-6, -3, 9, 5, -0.3, 0, TAU); g.fill();
      g.fillStyle = '#475569';
      g.beginPath(); g.arc(Math.sin(tm * 2) * 5, Math.cos(tm * 1.6) * 4, 3.5, 0, TAU); g.fill();
    } else if (d.k === 'ore_silicon') {
      for (const [ox, oy, sz] of [[-10, -8, 8], [8, -6, 7], [0, 8, 9], [-12, 8, 6]]) {
        g.fillStyle = '#38bdf8'; g.strokeStyle = '#bae6fd'; g.lineWidth = 1;
        g.beginPath(); g.moveTo(ox, oy - sz); g.lineTo(ox + sz * 0.7, oy); g.lineTo(ox, oy + sz); g.lineTo(ox - sz * 0.7, oy); g.closePath(); g.fill(); g.stroke();
      }
    } else {
      for (const [ox, oy, sz] of [[-10, -7, 9], [9, -8, 8], [2, 8, 10], [-11, 9, 7]]) {
        g.fillStyle = '#64748b'; g.strokeStyle = '#cbd5e1'; g.lineWidth = 1.2;
        g.beginPath(); g.roundRect(ox - sz / 2, oy - sz / 2, sz, sz, 2); g.fill(); g.stroke();
      }
    }
    g.restore();

    g.fillStyle = 'rgba(20, 15, 10, 0.85)';
    g.beginPath(); g.roundRect(cx - 22, y + h - 16, 44, 13, 4); g.fill();
    g.fillStyle = meta.color; g.font = 'bold 9.5px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(meta.short, cx, y + h - 9.5);
  }

  // Convoyeurs & Répartiteurs d'abord
  for (const b of A.buildings) {
    if (b.type === 'ax_belt' || b.type === 'ax_splitter') {
      drawAxBuilding(g, b, tm, b === sel);
    }
  }
  // Items sur convoyeurs
  for (const it of A.items) {
    const [dx, dy] = DIR_VEC[it.dir];
    const cx = (it.gx + 0.5 + (it.p - 0.5) * dx) * AX_CELL;
    const cy = (it.gy + 0.5 + (it.p - 0.5) * dy) * AX_CELL;
    const m = AX_RES_META[it.k];
    g.fillStyle = '#1b140d';
    g.beginPath(); g.arc(cx, cy, 6.5, 0, TAU); g.fill();
    g.fillStyle = m.color;
    g.beginPath(); g.arc(cx, cy, 4.5, 0, TAU); g.fill();
  }
  // Bâtiments & Hub
  for (const b of A.buildings) {
    if (b.type !== 'ax_belt' && b.type !== 'ax_splitter') {
      drawAxBuilding(g, b, tm, b === sel);
    }
  }

  // Fantôme de placement sur la grille
  if (mouse.in && placing?.startsWith('ax_')) {
    const gx = Math.floor(mouse.x / AX_CELL), gy = Math.floor(mouse.y / AX_CELL);
    if (gx >= 0 && gy >= 0 && gx < AX_COLS && gy < AX_ROWS) {
      const ok = placing === 'ax_delete'
        ? !!A.buildings.find(b => b.type !== 'ax_hub' && b.gx === gx && b.gy === gy)
        : canPlaceAnnex(A, placing as Exclude<AnnexBuildingType, 'ax_hub'>, gx, gy);
      const x = gx * AX_CELL, y = gy * AX_CELL;
      g.fillStyle = ok ? 'rgba(255, 216, 74, 0.25)' : 'rgba(239, 68, 68, 0.32)';
      g.strokeStyle = ok ? '#ffd84a' : '#ef4444';
      g.lineWidth = 2;
      g.fillRect(x + 1, y + 1, AX_CELL - 2, AX_CELL - 2);
      g.strokeRect(x + 1, y + 1, AX_CELL - 2, AX_CELL - 2);
      if (placing !== 'ax_delete') {
        drawDirArrow(g, x + AX_CELL / 2, y + AX_CELL / 2, rotDir, ok ? '#fff' : '#fca5a5');
      }
    }
  }
}

function drawDirArrow(g: CanvasRenderingContext2D, cx: number, cy: number, dir: number, col: string) {
  g.save();
  g.translate(cx, cy);
  g.rotate(dir * Math.PI / 2);
  g.strokeStyle = col;
  g.lineWidth = 2.2;
  g.beginPath();
  g.moveTo(-5, -4); g.lineTo(4, 0); g.lineTo(-5, 4);
  g.stroke();
  g.restore();
}

function drawAxBuilding(g: CanvasRenderingContext2D, b: AnnexBuilding, tm: number, sel: boolean) {
  const x = b.gx * AX_CELL, y = b.gy * AX_CELL, cx = x + AX_CELL / 2, cy = y + AX_CELL / 2;
  if (b.type === 'ax_hub') {
    const w = AX_CELL * 2, h = AX_CELL * 2, hx = x + w / 2, hy = y + h / 2;
    g.fillStyle = '#261d14'; g.strokeStyle = sel ? '#fff' : '#ffd84a'; g.lineWidth = 3;
    g.beginPath(); g.roundRect(x + 2, y + 2, w - 4, h - 4, 10); g.fill(); g.stroke();
    // 4 bouches d'entrée cardinales
    g.fillStyle = '#8c6d46';
    g.fillRect(hx - 8, y, 16, 5); g.fillRect(hx - 8, y + h - 5, 16, 5);
    g.fillRect(x, hy - 8, 5, 16); g.fillRect(x + w - 5, hy - 8, 5, 16);
    g.strokeStyle = `rgba(255, 216, 74, ${0.45 + 0.3 * Math.sin(tm * 4)})`;
    g.lineWidth = 2.5;
    g.beginPath(); g.arc(hx, hy, 19, 0, TAU); g.stroke();
    g.fillStyle = '#1b140d';
    g.beginPath(); g.arc(hx, hy, 14, 0, TAU); g.fill();
    g.fillStyle = '#ffd84a'; g.font = 'bold 10px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('PORTAIL', hx, hy);
    return;
  }

  if (b.type === 'ax_belt') {
    g.fillStyle = '#3b3329';
    g.fillRect(x + 2, y + 2, AX_CELL - 4, AX_CELL - 4);
    g.strokeStyle = '#5c4e3e'; g.lineWidth = 1;
    g.strokeRect(x + 2.5, y + 2.5, AX_CELL - 5, AX_CELL - 5);
    const phase = (tm * 2.4) % 1;
    g.save();
    g.translate(cx, cy);
    g.rotate(b.dir * Math.PI / 2);
    g.strokeStyle = '#e2b857'; g.lineWidth = 2;
    for (let o = -10; o <= 10; o += 10) {
      const px = ((o + phase * 10 + 15) % 24) - 12;
      g.beginPath(); g.moveTo(px - 3, -5); g.lineTo(px + 2, 0); g.lineTo(px - 3, 5); g.stroke();
    }
    g.restore();
    if (sel) { g.strokeStyle = '#fff'; g.lineWidth = 2; g.strokeRect(x + 1, y + 1, AX_CELL - 2, AX_CELL - 2); }
    return;
  }

  const def = ANNEX_DEFS[b.type];
  g.fillStyle = '#1e1710';
  g.strokeStyle = sel ? '#fff' : def.color;
  g.lineWidth = sel ? 2.5 : 2;
  g.beginPath(); g.roundRect(x + 2, y + 2, AX_CELL - 4, AX_CELL - 4, 5); g.fill(); g.stroke();

  if (b.type === 'ax_miner') {
    // Tête de forage rotative
    g.save(); g.translate(cx, cy - 2); g.rotate(tm * 3);
    g.strokeStyle = '#38bdf8'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(-7, 0); g.lineTo(7, 0); g.moveTo(0, -7); g.lineTo(0, 7); g.stroke();
    g.restore();
    g.fillStyle = '#e0f2fe'; g.beginPath(); g.arc(cx, cy - 2, 3, 0, TAU); g.fill();
  } else if (b.type === 'ax_smelter') {
    // Double creuset incandescent
    for (const ox of [-5, 5]) {
      g.fillStyle = '#fb923c'; g.beginPath(); g.arc(cx + ox, cy - 3, 4.2, 0, TAU); g.fill();
      g.fillStyle = '#fef08a'; g.beginPath(); g.arc(cx + ox, cy - 3, 2, 0, TAU); g.fill();
    }
  } else if (b.type === 'ax_assembler') {
    const rec = b.recipe ?? 'war_ammo';
    g.fillStyle = AX_RES_META[rec].color;
    g.beginPath(); g.arc(cx, cy - 3, 6.5, 0, TAU); g.fill();
    g.fillStyle = '#1e1710'; g.font = 'bold 8px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(AX_RES_META[rec].short, cx, cy - 3);
  } else if (b.type === 'ax_reactor') {
    g.fillStyle = '#22c55e';
    g.beginPath(); g.arc(cx - 5, cy - 1, 5, 0, TAU); g.arc(cx + 5, cy - 1, 5, 0, TAU); g.fill();
    g.fillStyle = '#dcfce7'; g.beginPath(); g.arc(cx, cy + 5, 3, 0, TAU); g.fill();
  } else if (b.type === 'ax_droneport') {
    g.strokeStyle = '#2dd4bf'; g.lineWidth = 2;
    g.beginPath(); g.arc(cx, cy, 8, 0, TAU); g.stroke();
    g.fillStyle = '#99f6e4'; g.beginPath(); g.arc(cx, cy, 3, 0, TAU); g.fill();
  } else if (b.type === 'ax_splitter') {
    // Flèches des 3 sorties
    for (const d of [b.dir, (b.dir + 1) % 4, (b.dir + 3) % 4]) {
      const [dx, dy] = DIR_VEC[d];
      drawDirArrow(g, cx + dx * 7, cy + dy * 7, d, '#fbbf24');
    }
    return;
  }

  // Barre de progression discrète en bas de machine
  if (b.prog > 0.02 && (b.type === 'ax_miner' || b.type === 'ax_smelter' || b.type === 'ax_assembler')) {
    g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(x + 5, y + AX_CELL - 6, AX_CELL - 10, 3);
    g.fillStyle = def.color; g.fillRect(x + 5, y + AX_CELL - 6, (AX_CELL - 10) * Math.min(1, b.prog), 3);
  }

  if (b.type !== 'ax_reactor' && b.type !== 'ax_droneport') {
    drawDirArrow(g, cx, cy + 7, b.dir, '#f5ead4');
  }
}
