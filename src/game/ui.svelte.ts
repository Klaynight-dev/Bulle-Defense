// Pont réactif entre le moteur (TypeScript pur, 60 i/s) et les composants Svelte.
import type { TurboEvaluation } from './types';
// Le moteur garde son état en objets simples ; il ne pousse ici que des valeurs primitives
// et des compteurs de révision que les composants lisent pour se rafraîchir.
export type MenuKind = 'loading' | 'main' | 'maps' | 'saves' | 'pause' | 'victory' | 'defeat' | 'options' | 'help' | 'credits' | 'achievements' | 'bestiary' | 'perk' | 'lab';

export const ui = $state({
  menu: 'loading' as MenuKind | null,
  active: false,
  money: 0, lives: 0, maxLives: 0, wave: 0, waves: 0, waveProg: 0, freeplay: false, running: false, paused: false, speed: 1, auto: false, bot: false, turbo: false, dps: 0, showDps: true, showStats: true, showLive: false,
  live: { pps: 0, cps: 0, fps: 0, en: 0, towers: 0, dealt: 0, top: [] as { id: number; name: string; dps: number; share: number }[] },
  placing: null as string | null,
  touchPreview: false,
  hover: null as string | null,
  sel: 0,    // révision de la tour sélectionnée (sélection, amélioration, cible)
  shop: 0,   // révision de la boutique (rang, mode de jeu)
  tick: 0,   // horloge d'interface (~7 Hz) : recharges des capacités
  waveRev: 0,
  savesRev: 0,
  mapSel: 0, diffSel: 1, modeSel: 0,
  boss: null as null | { name: string; hp: number; max: number; shield: boolean; bossNum?: number },
  hint: '',  // conseil de prise en main affiché sur le terrain (vide : rien)
  resMode: false,
  wiring: false,
  resGrid: { mwProd: 0, mwUse: 0, bat: 0, batMax: 0, eff: 1, overclock: false, stock: {} as Record<string, number>, cap: 0 },
  view: 'front' as 'front' | 'annex',
  annexUnlocked: false,
  annexRot: 0,
  annexSel: null as number | null,
  annexStats: {
    mwProd: 0, mwUse: 0, eff: 1, dmgMul: 1, rateMul: 1, empShields: 0, rebootDiscount: 0, goldTotal: 0,
    delivered: { war_ammo: 0, war_plasma: 0, war_shield: 0, war_gold: 0 },
  },
  sabotagedCount: 0,
  rebootAllCost: 0,
  anomaly: null as null | { k: string; n: string; desc: string; tag?: string; color?: string },
  turboEval: null as TurboEvaluation | null,
  turboLast: null as null | { wave: number; pass: boolean; marginPct: number; livesLost: number; cash: number; reason: string },
});

export interface Toast { id: number; title: string; text: string; icon: string }
export const toasts: Toast[] = $state([]);
let tid = 0;
export function toast(title: string, text: string, icon = 'star') {
  const id = ++tid;
  if (toasts.length >= 3) toasts.shift(); // 3 notifications max à l'écran
  toasts.push({ id, title, text, icon });
  setTimeout(() => { const i = toasts.findIndex(x => x.id === id); if (i >= 0) toasts.splice(i, 1); }, 4500);
}
