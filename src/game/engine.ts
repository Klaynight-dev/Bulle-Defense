// Moteur : état de partie, combat, boucle, rendu de la partie, entrées, sauvegarde, succès.
import { AUD, ctx2d, drawImg, hush, music, play, popSound, SHEET, spr } from './assets';
import {
  ABIL, ABKEYS, ABLABEL, ACHIEVEMENTS, BOSS_TEXT, BOSS_WAVES, BT, DAILY_WAVES, DIFFS, H, HOTKEYS, HOTLABEL, LAB_COST, MAPS, MAST, MODES, PERK_EVERY, PERKS,
  QUEST_TOK, QUEST_XP, QUESTS, TAU, TOWER_KEYS, TOWER_RANK, TOWERS, TRAPS, W,
  buildQueue, dailyOf, dailyXp, isBossWave, mastLvl, pathDist, posAt, pt, questsOf, rankOf, regrowNext, terrainOk, today,
} from './data';
import { blimpSprite, bubbleSprite, buildBg, drawPlane, drawTower, ghostTower, setMarks, shotSprite } from './render';
import {
  canPayRes, canPlaceRes, drawDeposits, drawResOverlay, initResState, initTowerRes,
  payRes, removeLinksOf, resCanFire, resConsume, resRateMul, stepResources, storageCap, toggleLink, upgradeResCost,
} from './resources';
import { botAct, botPerk } from './bot';
import type { Bonus, Enemy, Fx, FxKind, Game, Kind, Profile, QuestKey, ResKind, ResLink, Shot, ShotOpts, Stats2, Tower, Trap } from './types';
import { toast, ui, type MenuKind } from './ui.svelte';
// Turbo : rien n'est dessiné ni entendu, donc ni effets, ni particules, ni textes flottants, ni sons.
let quiet = false;

// ---------- Stockage ----------
export const store = {
  get<T>(k: string, d: T): T { try { return JSON.parse(localStorage.getItem(k) ?? 'null') ?? d; } catch { return d; } },
  set(k: string, v: unknown) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* stockage indisponible */ } },
  del(k: string) { try { localStorage.removeItem(k); } catch { /* stockage indisponible */ } },
};
const STATS0: Stats2 = { pops: 0, blimps: 0, bosses: 0, hydra: 0, cyber: 0, towers: 0, abilities: 0, sold: 0, golds: 0, waves: 0, maxMoney: 0, apocBest: 0,
  t4types: [], mapsWon: [], winModes: [], winDiffs: [], perfect: false, combo: 0 };
const META0 = () => ({ tokens: 0, lab: {}, mast: {}, quest: { day: 0, base: [], done: [] } }); // progression permanente d'un profil neuf
export const profile: Profile = (() => {
  const p = store.get<Partial<Profile> & { pops?: number }>('bd2-profile', {});
  const stats = { ...STATS0, ...(p.stats ?? {}) };
  if (p.pops && !p.stats) stats.pops = p.pops; // profil de la version JavaScript
  // tuto : un joueur qui a déjà posé des tours n'a plus besoin des conseils de départ
  return { best: {}, medals: {}, wins: 0, xp: 0, unlockAll: false, ach: {}, tuto: stats.towers > 20, daily: { last: 0, streak: 0 }, ...META0(), ...p, stats };
})();
export const saveProfile = () => store.set('bd2-profile', profile);

// ---------- Options et raccourcis (stockés à part de la progression) ----------
// calm : pas de tremblement, flashs atténués (suit le réglage « réduire les animations » du système au premier lancement)
const calm0 = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
export const OPT = { floats: true, parts: true, autopause: true, dps: true, tstats: true, live: false, calm: calm0, marks: false, scale: 1,
  ...store.get<object>('bd2-opts', {}) };
export const saveOpts = () => {
  store.set('bd2-opts', OPT); ui.showDps = OPT.dps; ui.showStats = OPT.tstats; ui.showLive = OPT.live;
  setMarks(OPT.marks);
  const root = typeof document !== 'undefined' ? document.documentElement : undefined; // absent dans le banc d'essai
  root?.style.setProperty('--ui', String(OPT.scale)); root?.classList.toggle('calm', OPT.calm);
};
export function toggleLive() { OPT.live = !OPT.live; saveOpts(); play('click'); }
saveOpts();
const DEF_KEYS = { h: [HOTKEYS.slice(), HOTLABEL.slice()], a: [ABKEYS.slice(), ABLABEL.slice()] };
{
  const sk = store.get<{ h?: string[][]; a?: string[][] }>('bd2-keys', {});
  sk.h?.forEach((k, i) => { if (i < HOTKEYS.length && k?.[0]) { HOTKEYS[i] = k[0]; HOTLABEL[i] = k[1]; } });
  sk.a?.forEach((k, i) => { if (i < ABKEYS.length && k?.[0]) { ABKEYS[i] = k[0]; ABLABEL[i] = k[1]; } });
}
const saveKeys = () => { store.set('bd2-keys', { h: HOTKEYS.map((c, i) => [c, HOTLABEL[i]]), a: ABKEYS.map((c, i) => [c, ABLABEL[i]]) }); ui.shop++; };
export function resetKeys() {
  HOTKEYS.splice(0, HOTKEYS.length, ...DEF_KEYS.h[0]); HOTLABEL.splice(0, HOTLABEL.length, ...DEF_KEYS.h[1]);
  ABKEYS.splice(0, ABKEYS.length, ...DEF_KEYS.a[0]); ABLABEL.splice(0, ABLABEL.length, ...DEF_KEYS.a[1]);
  store.del('bd2-keys'); ui.shop++;
}
// Assigne la touche pressée à l'action i ; si une autre action l'utilisait, elle récupère l'ancienne touche (échange). Renvoie une erreur ou null.
export function bindKey(kind: 'h' | 'a', i: number, e: KeyboardEvent): string | null {
  if (/^(Shift|Control|Alt|Meta|Escape|Tab|Space|Delete|Backspace|Enter|Comma|Period|Semicolon|F2$)/.test(e.code) || [',', '.', ';', '?', 'p', 'P'].includes(e.key)) return 'Touche réservée (pause, vitesse, améliorations…)';
  const [codes, labels] = kind === 'h' ? [HOTKEYS, HOTLABEL] : [ABKEYS, ABLABEL];
  for (const [cs, ls] of [[HOTKEYS, HOTLABEL], [ABKEYS, ABLABEL]]) {
    const j = cs.indexOf(e.code);
    if (j >= 0 && !(cs === codes && j === i)) { cs[j] = codes[i]; ls[j] = labels[i]; }
  }
  codes[i] = e.code; labels[i] = e.key.length === 1 ? e.key.toUpperCase() : e.code;
  saveKeys();
  return null;
}
export function resetProfile() {
  store.del('bd2-profile'); store.del('bd2-save');
  Object.assign(profile, { best: {}, medals: {}, wins: 0, xp: 0, unlockAll: false, ach: {}, tuto: false, daily: { last: 0, streak: 0 }, ...META0(),
    stats: { ...STATS0, t4types: [], mapsWon: [], winModes: [], winDiffs: [] } });
  ui.shop++;
}
// ---------- Export / import chiffré (AES-GCM : toute modification du fichier fait échouer le déchiffrement) ----------
// shortcut: la clé est dans le code du jeu, un tricheur motivé peut la retrouver ; pour une vraie garantie, signer côté serveur.
// Clé créée à la demande : crypto.subtle n'existe pas hors HTTPS/localhost et ne doit pas casser le chargement du jeu.
const KEY = () => crypto.subtle.importKey('raw', new TextEncoder().encode('BulleDefense-Klaynight-2026-save'.padEnd(32, '!')), 'AES-GCM', false, ['encrypt', 'decrypt']);
export async function exportProfile() {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new TextEncoder().encode(JSON.stringify({ v: 1, profile, save: store.get('bd2-save', null) }));
  const enc = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await KEY(), data));
  const blob = new Blob([btoa(String.fromCharCode(...iv, ...enc))], { type: 'application/octet-stream' });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `bulle-defense-${new Date().toISOString().slice(0, 10)}.bulle` });
  a.click(); URL.revokeObjectURL(a.href);
}
export async function importProfile(file: File) {
  let d: { v?: number; profile?: Profile; save?: unknown };
  try {
    const raw = Uint8Array.from(atob((await file.text()).trim()), c => c.charCodeAt(0));
    d = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12) }, await KEY(), raw.slice(12))));
  } catch { d = {}; }
  if (d.v !== 1 || !d.profile?.stats) { toast('Import impossible', 'Fichier invalide ou modifié.', 'alert-triangle'); return; }
  store.set('bd2-profile', d.profile);
  if (d.save) store.set('bd2-save', d.save); else store.del('bd2-save');
  location.reload();
}

function checkAchievements() {
  for (const a of ACHIEVEMENTS) {
    if (profile.ach[a.id] || !a.test(profile.stats, profile)) continue;
    profile.ach[a.id] = Date.now(); profile.xp += 100;
    toast('Succès : ' + a.n, a.d + ' (+100 XP)', a.icon); play('win', .7);
    saveProfile();
  }
  quests().forEach((m, i) => {
    if (m.done || m.v < m.n) return;
    profile.quest.done[i] = true; profile.xp += QUEST_XP; profile.tokens += QUEST_TOK;
    toast('Mission accomplie', `${m.txt} (+${QUEST_XP} XP, +${QUEST_TOK} jetons)`, 'check'); play('win', .7);
    saveProfile();
  });
}
// Missions du jour : progression mesurée depuis la première lecture de la journée.
const qVal = (k: QuestKey) => k === 'wins' ? profile.wins : profile.stats[k];
export function quests() {
  const day = today(), q = profile.quest, list = questsOf(day).map(i => QUESTS[i]);
  if (q.day !== day) Object.assign(q, { day, base: list.map(m => qVal(m.k)), done: [false, false, false] });
  return list.map((m, i) => ({ ...m, v: Math.min(m.n, qVal(m.k) - q.base[i]), done: q.done[i] }));
}
// Laboratoire : niveaux permanents, pris en compte au lancement de la partie suivante.
export const lab = (k: string) => profile.lab[k] ?? 0;
export function buyLab(k: string) {
  const c = LAB_COST[lab(k)];
  if (c == null || profile.tokens < c) { play('error'); return; }
  profile.tokens -= c; profile.lab[k] = lab(k) + 1;
  play('upgrade'); saveProfile(); checkAchievements(); ui.shop++;
}

// ---------- État ----------
let S!: Game;
const B0: Bonus = { rate: 1, range: 1, pierce: 0, cash: 1, cost: 1, bonus: 0, blimp: 1 };
let B = { ...B0 };
function calcB() {
  B = { ...B0, rate: 1 - .02 * lab('cadence'), range: 1 + .02 * lab('portee'), cash: 1 + .03 * lab('butin') };
  for (const k of S.perks) PERKS[k].b?.(B);
}
let active = false, uid = 0, selected: Tower | null = null;
const mouse = { x: -99, y: -99, in: false };
let cv!: HTMLCanvasElement, ctx!: CanvasRenderingContext2D;
export const game = () => (active ? S : null);
export const sel = () => (active ? selected : null);
export const priceOf = (c: number) => Math.round(c * (active ? S.D.cost * B.cost : DIFFS[ui.diffSel].cost) / 5) * 5;
// Pendant le défi du jour, toutes les tours sont prêtées : même un débutant peut le gagner, et goûter aux tours à venir.
export const towerOk = (k: string) => {
  if (TOWERS[k].cat === 'logistique') return active && !!S.MD.resources;
  return (profile.unlockAll || (active && !!S.daily) || rankOf(profile.xp) >= TOWER_RANK[k]) && !(active && S.MD.ban?.includes(k));
};
export const towerBanned = (k: string) => active && !!S.MD.ban?.includes(k);
const recKey = () => S.mi + '-' + S.di + (S.mode ? '-' + MODES[S.mode].k : '');
const touch = () => { ui.sel++; hint(); };

function sync() {
  ui.money = S.money; ui.lives = S.lives; ui.maxLives = S.D.lives; ui.wave = S.wave; ui.waves = S.D.waves; ui.freeplay = S.freeplay;
  ui.running = S.running; ui.speed = S.speed; ui.auto = S.auto;
  ui.resMode = !!S.MD.resources;
  ui.wiring = ui.placing === 'wire' || (S.res?.wiringFrom ?? null) !== null;
  if (S.res) {
    ui.resGrid = {
      mwProd: S.res.mwProd, mwUse: S.res.mwUse,
      bat: Math.round(S.res.bat), batMax: S.res.batMax,
      eff: S.res.eff, overclock: S.res.overclock, stock: S.res.stock, cap: Math.round(storageCap(S)),
    };
  }
  hint();
}
// Conseils de prise en main : une étape à la fois, jusqu'à la première amélioration achetée.
let touchUI = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
function hint() {
  if (ui.placing === 'wire') {
    ui.hint = S.res?.wiringFrom != null
      ? 'Clique sur le bâtiment ou la tour cible pour tirer le câble/conduit (Maj+clic pour chaîner, Clic droit pour annuler).'
      : 'Clique sur un bâtiment source (centrale, pompe, pylône, foreuse...) pour commencer le câble.';
    return;
  }
  if (!active || profile.tuto || S.over) { ui.hint = ''; return; }
  ui.hint = ui.placing ? (touchUI ? 'Touche le terrain pour voir la portée, puis touche au même endroit pour poser.' : 'Clique près du chemin pour poser la tour. Clic droit pour annuler.')
    : !S.towers.length ? 'Choisis une tour dans la boutique pour défendre le chemin.'
    : !S.wave && !S.running ? 'Lance la première vague avec le bouton vert' + (touchUI ? '.' : ' (ou Espace).')
    : selected ? "Achète une amélioration dans le panneau de la tour : deux voies, une seule ira jusqu'au bout."
    : S.wave >= 2 ? (touchUI ? 'Touche' : 'Clique') + " une de tes tours pour l'améliorer." : '';
}

export function newGame(mi: number, di: number, mode = 0, daily = 0, startWave = 1) {
  const m = MAPS[mi], MD = MODES[mode], D0 = DIFFS[di];
  const D = { ...D0, waves: daily ? DAILY_WAVES : D0.waves, lives: Math.floor(D0.lives * (1 + .04 * lab('vies'))), sell: D0.sell + .02 * lab('revente') };
  const actualStart = !daily && mode === 0 && startWave > 1 ? Math.min(startWave, D.waves) : 1;
  let initMoney = MD.money ?? D.money + 50 * lab('depart');
  if (actualStart > 1) {
    let extra = 0;
    for (let w = 1; w < actualStart; w++) extra += 100 + w + Math.min(500, 30 + w * 12);
    initMoney += extra;
    profile.tokens += Math.floor((actualStart - 1) / 10) * (di + 1);
    profile.xp += Math.round((actualStart - 1) * 15 * [1, 1.25, 1.5, 2][di]);
  }
  S = { mi, di, mode, MD, m, D, money: initMoney, lives: D.lives, wave: actualStart - 1, enemies: [], towers: [], projs: [], fx: [], parts: [],
        floats: [], traps: [], timers: [], queue: [], wt: 0, clock: 0, running: false, speed: 1, auto: false, paused: false, over: false,
        freeplay: MD.k === 'apoc', cashF: 0, pops: 0, flash: 0, cmdT: 0, autoT: 0, banner: null, bg: buildBg(m), aim: null, leaked: 0,
        xp0: profile.xp, daily, perks: [], pick: null, tok0: profile.tokens,
        res: MD.resources ? initResState(m, mi) : undefined };
  calcB();
  active = true; ui.active = true; selected = null; ui.placing = null; ui.boss = null; ui.paused = false; combo = 0; shake = 0;
  music(['level1', 'level2', 'level3'][mi % 3]);
  sync(); ui.shop++; ui.waveRev++; touch(); hideMenu();
}
export function saveGame() {
  if (!active || S.over || S.MD.k === 'apoc') return;
  store.set('bd2-save', { mi: S.mi, di: S.di, mode: S.mode, daily: S.daily, money: S.money, lives: S.lives, wave: S.wave, freeplay: S.freeplay, pops: S.pops, leaked: S.leaked, perks: S.perks, pick: S.pick,
    resLinks: S.res?.links.map(l => ({ a: S.towers.findIndex(t => t.id === l.a), b: S.towers.findIndex(t => t.id === l.b), k: l.k })),
    resBat: S.res?.bat, resOc: S.res?.overclock, resStock: S.res?.stock,
    towers: S.towers.map(t => ({ type: t.type, x: t.x, y: t.y, up: t.up, prio: t.prio, spent: t.spent, pops: t.pops, dealt: Math.round(t.dealt), tx: t.tx, ty: t.ty, bank: t.bank, resBuf: t.resBuf })) });
}
interface SavedTower { type: string; x: number; y: number; up: [number, number]; prio: number; spent: number; pops: number; dealt?: number; tx?: number; ty?: number; bank?: number; resBuf?: Partial<Record<ResKind, number>> }
interface Save { mi: number; di: number; mode?: number; daily?: number; money: number; lives: number; wave: number; freeplay: boolean; pops?: number; leaked?: number; perks?: string[]; pick?: string[] | null; towers: SavedTower[]; resLinks?: { a: number; b: number; k: ResKind }[]; resBat?: number; resOc?: boolean; resStock?: Partial<Record<ResKind, number>> }
export const savedGame = () => { const s = store.get<Save | null>('bd2-save', null); return s && MAPS[s.mi] && TOWERS ? s : null; };
export function loadGame() {
  const s = savedGame();
  if (!s) return false;
  newGame(s.mi, s.di, s.mode ?? 0, s.daily ?? 0);
  Object.assign(S, { money: s.money, lives: s.lives, wave: s.wave, freeplay: s.freeplay, pops: s.pops ?? 0, leaked: s.leaked ?? 0,
    perks: (s.perks ?? []).filter(k => PERKS[k]) });
  calcB();
  const pick = (s.pick ?? []).filter(k => PERKS[k]);
  if (pick.length) { S.pick = pick; showMenu('perk'); } // choix resté en attente quand la partie a été quittée
  for (const o of s.towers) {
    if (!TOWERS[o.type]) continue;
    const t = makeTower(o.type, o.x, o.y);
    o.up.forEach((n, p) => { for (let i = 0; i < n; i++) TOWERS[o.type].paths[p][i][3](t); });
    Object.assign(t, { up: [...o.up], prio: o.prio, spent: o.spent, pops: o.pops, dealt: o.dealt ?? 0, tx: o.tx, ty: o.ty, bank: o.bank ?? 0 });
    if (o.resBuf) t.resBuf = { ...o.resBuf };
    if (t.ab) t.abCd = ABIL[t.ab].cd * .5;
    S.towers.push(t);
  }
  if (S.res && s.resLinks) {
    for (const l of s.resLinks) {
      const a = S.towers[l.a], b = S.towers[l.b];
      if (a && b) S.res.links.push({ a: a.id, b: b.id, k: l.k, flow: 0 });
    }
    if (typeof s.resBat === 'number') S.res.bat = s.resBat;
    if (typeof s.resOc === 'boolean') S.res.overclock = s.resOc;
    if (s.resStock) S.res.stock = { ...s.resStock };
  }
  sync(); ui.waveRev++;
  return true;
}

// ---------- Effets ----------
function fx(o: Partial<Fx> & { k: FxKind; t: number }) {
  if (quiet) return;
  if (S.fx.length > (fps < 45 ? 120 : 220) && (o.k === 'pop' || o.k === 'spark' || o.k === 'splat')) return; // en pleine mêlée, les petits effets ne se voient plus
  S.fx.push({ x: 0, y: 0, r: 0, c: '#fff', fill: '', x2: 0, y2: 0, x0: 0, y0: 0, x1: 0, y1: 0, pts: [], T: o.t, ...o });
}
const floatTxt = (x: number, y: number, txt: string, c: string, t = 1.2, big = false) => { if (OPT.floats && !quiet && (big || S.floats.length < 35)) S.floats.push({ x, y, txt, c, t, big }); };
// Tremblement de l'écran (gros éclatements, boss, fuites), coupé en mode calme.
let shake = 0;
const kick = (v: number) => { if (!OPT.calm) shake = Math.max(shake, v); };
// Combo : éclatements enchaînés sans pause de plus de 0,8 s ; annoncé à 50, 100, 200, 400…
let combo = 0, comboT = 0, comboNext = 50;
const COMBO_COL = ['#ffffff', '#ffe066', '#ffb03b', '#ff7a3b', '#ff4fd8', '#9a7bff'];
function comboPop(x: number, y: number) {
  combo++; comboT = .8;
  if (combo < comboNext) return;
  const lvl = Math.min(COMBO_COL.length - 1, Math.log2(comboNext / 50) | 0);
  floatTxt(Math.min(W - 90, Math.max(90, x)), Math.max(40, y - 30), 'Combo ×' + comboNext + ' !', COMBO_COL[lvl], 1.3, true);
  if (comboNext > profile.stats.combo) profile.stats.combo = comboNext;
  play('coin', .35 + .1 * lvl, .1); comboNext *= 2;
}

// ---------- Ennemis ----------
function spawn(t: string, p: number, d: number, camo = false, rg: string | null = null, fort = false): Enemy {
  const B = BT[t];
  const hp = Math.round((fort ? (B.hp > 1 ? B.hp * 2 : t === 'lead' ? 4 : 1) : B.hp) * (B.boss ? S.D.boss : 1));
  const e: Enemy = { id: ++uid, t, hp, maxHp: hp, p, d, camo, rg, rgT: 0, alive: true, frz: 0, hard: false, chill: false,
    slowT: 0, slowF: 1, glueT: 0, glueF: 1, acid: 0, acidT: 0, glueSrc: null, burnT: 0, burnC: 0, burnSrc: null, stunT: 0, pushed: 0,
    fort, bossT: 0, shield: 0, phase: 0, x: 0, y: 0, a: 0 };
  posAt(S.m.P[p], d, e);
  S.enemies.push(e);
  return e;
}
function gainCash(v: number) {
  if (S.MD.noCash) return;
  S.cashF += v * B.cash * (S.MD.cashMul ?? 1) * (S.wave > 100 ? .2 : S.wave > 50 ? .5 : 1);
  const w = Math.floor(S.cashF); S.money += w; S.cashF -= w; cashAcc += w;
}
// Une bulle est « intouchable » quand elle est en phase fantôme ou sous bouclier de boss.
const untouchable = (e: Enemy) => e.phase > 0 || e.shield > 0;
function hit(e: Enemy, dmg: number, kind: Kind | undefined, src: Tower | null, bm = 1): boolean {
  if (!e.alive || dmg <= 0 || !kind) return false;
  if (untouchable(e)) { if (e.shield > 0) blocked(e); return false; }
  if (BT[e.t].immune.includes(kind)) { blocked(e); return false; }
  if (BT[e.t].blimp) dmg *= bm * B.blimp;
  e.rgT = 0;
  while (dmg > 0 && e.alive) {
    if (BT[e.t].immune.includes(kind)) break;
    const d = Math.min(dmg, e.hp); e.hp -= d; dmg -= d;
    if (src) { src.dealt += d; src.dacc += d; }
    if (BT[e.t].boss === 4 && e.alive && e.maxHp > 0) {
      const pctHp = e.hp / e.maxHp;
      const th = pctHp <= .25 ? 3 : pctHp <= .5 ? 2 : pctHp <= .75 ? 1 : 0;
      if (th > (e.emp ?? 0)) {
        e.emp = th;
        fx({ k: 'ring', x: e.x, y: e.y, r: 280, t: .7, c: '#ff3366', fill: 'rgba(255,50,100,.25)' });
        floatTxt(e.x, e.y - 35, th === 3 ? 'SURCHARGE CRITIQUE !' : 'RIPOSTE IEM !', '#ff3366', 1.8, true);
        play('bigboom', .8); kick(12);
        for (const t of S.towers) {
          if ((t.x - e.x) ** 2 + (t.y - e.y) ** 2 <= (260 + 20) ** 2) {
            const hasShield = S.towers.some(r => r.type === 'radar' && r.decamo && (r.x - t.x) ** 2 + (r.y - t.y) ** 2 <= r.range ** 2);
            if (!hasShield) { t.disabledT = 2.5; fx({ k: 'spark', x: t.x, y: t.y, t: .3 }); }
          }
        }
      }
    }
    if (e.hp > 0) break;
    popEnemy(e, src);
  }
  return true;
}
function popEnemy(e: Enemy, src: Tower | null) {
  const B = BT[e.t];
  gainCash(1); S.pops++; profile.stats.pops++; comboPop(e.x, e.y);
  if (src) {
    src.pops++;
    const n = profile.mast[src.type] = (profile.mast[src.type] ?? 0) + 1;
    if (MAST.includes(n)) { toast(`Maîtrise ${mastLvl(n)} : ${src.name}`, '+3 % de cadence pour ce type de tour, définitivement', 'arrow-up'); play('win', .7); }
  }
  const n = B.blimp ? 30 : 5;
  const maxParts = OPT.parts && !quiet ? (fps < 45 ? 120 : 350) : 0;
  for (let i = 0; i < n && S.parts.length < maxParts; i++) {
    const a = Math.random() * TAU, v = 50 + Math.random() * (B.blimp ? 200 : 90);
    S.parts.push({ x: e.x, y: e.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: .35 + Math.random() * .2, c: t2col(e.t) });
  }
  fx({ k: 'pop', x: e.x, y: e.y, t: .12, r: B.r });
  if (B.gold) { const v = 50 + S.wave * 2; if (!S.MD.noCash) { S.money += v; cashAcc += v; } profile.stats.golds++; floatTxt(e.x, e.y - 20, '+' + v + ' $', '#ffe066', 1.4); play('coin'); }
  if (B.boss) {
    profile.stats.bosses++;
    if (B.boss === 3) profile.stats.hydra++;
    if (B.boss === 4) profile.stats.cyber = (profile.stats.cyber ?? 0) + 1;
    S.banner = { txt: B.n + ' vaincu !', t: 2.5 }; S.flash = -.5; kick(16);
  }
  else if (B.blimp) { profile.stats.blimps++; kick(3 + 3 * B.blimp); }
  if (B.blimp) { play('bigboom', .8, .1); fx({ k: 'boom', x: e.x, y: e.y, r: B.r * 1.6, t: .6 }); } else if (e.t === 'ceramic') play('bigpop', .6, .06); else popSound();
  if (!B.kids.length) { e.alive = false; return; }
  const sp = B.blimp ? 16 : 7;
  const kid = (k: string) => B.boss ? soft(k) : k;
  for (let i = 1; i < B.kids.length; i++) spawn(kid(B.kids[i]), e.p, e.d - sp * i, e.camo, e.rg);
  e.t = kid(B.kids[0]); e.hp = e.maxHp = Math.round(BT[e.t].hp * (BT[e.t].boss ? S.D.boss : 1)); e.fort = false; e.phase = 0; e.emp = 0; e.shield = 0; e.bossT = 0;
}
const t2col = (t: string) => t === 'rainbow' ? ['#ff3b3b', '#ffe23b', '#3bd15a', '#2f8ae6'][Math.random() * 4 | 0] : t === 'zebra' ? (Math.random() < .5 ? '#111' : '#fff') : BT[t].c;
let lastBlock = 0;
function blocked(e: Enemy) {
  if (S.clock - lastBlock < .15) return;
  lastBlock = S.clock; play('metal', .35, .2);
  fx({ k: 'spark', x: e.x, y: e.y, t: .15 });
}
function explode(x: number, y: number, r: number, dmg: number, kind: Kind, src: Tower | null, bm = 1, cap = 40, onHit?: (e: Enemy) => void) {
  fx({ k: 'boom', x, y, r, t: .4 });
  play('boom', .45, .07);
  let n = 0;
  near(x, y, r + 60, e => {
    if (n >= cap || !e.alive) return;
    const rr = r + BT[e.t].r * .6;
    if ((e.x - x) ** 2 + (e.y - y) ** 2 < rr * rr && hit(e, dmg, kind, src, bm)) { n++; if (onHit && e.alive) onHit(e); }
  });
}
function applyGlue(e: Enemy, glueT: number, glueF: number, acid: number, blimpOk: boolean, src: Tower | null) {
  if (BT[e.t].blimp && !blimpOk) return;
  if (BT[e.t].boss) return;
  e.glueF = e.glueT > 0 ? Math.min(e.glueF, glueF) : glueF;
  e.glueT = glueT;
  if (acid) e.acid = e.acid ? Math.min(e.acid, acid) : acid;
  e.glueSrc = src;
}
const burn = (e: Enemy, sec: number, src: Tower) => { e.burnT = Math.max(e.burnT, sec); e.burnSrc = src; };

// Grille spatiale pour les collisions projectiles / ennemis
const GC = 64, GW = Math.ceil(W / GC) + 2, GH = Math.ceil(H / GC) + 2, grid: Enemy[][] = Array.from({ length: GW * GH }, () => []);
const gx = (v: number) => Math.max(0, Math.min(GW - 1, Math.floor(v / GC) + 1)), gy = (v: number) => Math.max(0, Math.min(GH - 1, Math.floor(v / GC) + 1));
function buildGrid() {
  for (const c of grid) c.length = 0;
  for (const e of S.enemies) if (e.alive) grid[gy(e.y) * GW + gx(e.x)].push(e);
}
function near(x: number, y: number, r: number, cb: (e: Enemy) => void) {
  for (let cy = gy(y - r), y1 = gy(y + r); cy <= y1; cy++)
    for (let cx = gx(x - r), x1 = gx(x + r); cx <= x1; cx++) for (const e of grid[cy * GW + cx]) cb(e);
}
// Tampons réutilisés entre les tirs pour éviter les allocations dans la boucle chaude.
const seenIds = new Set<number>(), tmpEnemies: Enemy[] = [], beamHits: [number, Enemy][] = [];

// ---------- Tours ----------
function makeTower(type: string, x: number, y: number): Tower {
  const t = ghostTower(type, x, y);
  t.id = ++uid;
  if (active && S.MD.resources) initTowerRes(t);
  return t;
}
export function upState(t: Tower, p: number): 'max' | 'lock' | 'mode' | 'unique' | null {
  const n = t.up[p] + 1;
  if (n > TOWERS[t.type].paths[p].length) return 'max'; // les bâtiments logistiques n'ont que 3 et 2 niveaux
  if (active && S.MD.maxTier && n > S.MD.maxTier) return 'mode';
  if (n > 2 && t.up[1 - p] > 2) return 'lock';
  if (n === 5 && active && S.towers.some(o => o !== t && o.type === t.type && o.up[p] === 5)) return 'unique';
  return null;
}
export function buyUpgrade(t: Tower | null, p: number) {
  if (!active || !t || upState(t, p)) return;
  const u = TOWERS[t.type].paths[p][t.up[p]], c = priceOf(u[1]), rc = upgradeResCost(S, t, p);
  if (S.money < c) { play('error'); return; }
  if (!canPayRes(S, rc)) { play('error'); floatTxt(t.x, t.y - 24, 'Ressources en stock insuffisantes', '#ff5a5a', 1.3); return; } // le QG doit en avoir reçu assez
  if (S.res) payRes(S, rc);
  S.money -= c; t.spent += c; const hadAb = t.ab;
  u[3](t); t.up[p]++;
  if (t.ab && !hadAb) t.abCd = ABIL[t.ab].cd * .5;
  if (t.up[p] === 4 && !profile.stats.t4types.includes(t.type)) profile.stats.t4types.push(t.type);
  if (!profile.tuto) { profile.tuto = true; saveProfile(); toast("Tu connais l'essentiel", 'Pose, améliore, lance les vagues. Le reste est dans Aide.', 'check'); }
  play('upgrade'); fx({ k: 'ring', x: t.x, y: t.y, r: 30, t: .4, c: '#ffe066' });
  sync(); touch(); checkAchievements();
}
export const sellValue = (t: Tower) => Math.floor(t.spent * S.D.sell) + Math.floor(t.bank ?? 0);
export function sell(t: Tower | null) {
  if (!active || !t || S.MD.noSell) return;
  const v = sellValue(t);
  removeLinksOf(S, t.id);
  S.money += v; S.towers.splice(S.towers.indexOf(t), 1);
  floatTxt(t.x, t.y - 20, '+' + v + ' $', '#ffe066', 1);
  profile.stats.sold++;
  play('sell'); selected = null; sync(); touch();
}
export function withdraw(t: Tower) {
  if (!t.bank) return;
  const v = Math.floor(t.bank); S.money += v; t.bank = 0;
  floatTxt(t.x, t.y - 24, '+' + v + ' $', '#ffe066', 1.4); play('coin'); sync(); touch();
}
export function cyclePrio(t: Tower) { t.prio = (t.prio + 1) % 4; play('click'); touch(); }
export function aimMortar(t: Tower) { S.aim = t; play('click'); }

// Le rayon d'un soutien ne suit pas le bonus de portée : applyBuffs lit t.range directement.
export const eRange = (t: Tower) => t.range * t.bf.range * (active && t.mode !== 'support' ? B.range : 1);
export const eRate = (t: Tower) => t.rate * t.bf.rate * (t.boostT > 0 ? t.boostMul : 1)
  * (active ? (S.cmdT > 0 ? .5 : 1) * B.rate * (1 - .03 * mastLvl(profile.mast[t.type])) * resRateMul(S, t) : 1);
export const eCamo = (t: Tower) => t.camo || t.bf.camo;
export const eKind = (t: Tower): Kind | undefined => t.kind === 'sharp' && t.bf.armor ? 'normal' : t.kind;
export const ePierce = (t: Tower) => t.pierce + t.bf.pierce + (active ? B.pierce : 0);
export const eDmg = (t: Tower) => t.dmg + (t.dmg > 0 ? t.bf.dmg : 0);

function applyBuffs() {
  let sup = false;
  for (const t of S.towers) { const b = t.bf; b.range = 1; b.rate = 1; b.camo = false; b.pierce = 0; b.dmg = 0; b.armor = false; if (t.mode === 'support') sup = true; }
  if (!sup) return;
  for (const r of S.towers) {
    if (r.mode !== 'support') continue;
    if (S.MD.resources && (r.resBuf?.energy ?? 0) <= 0.01) continue;
    const R2 = r.range * r.range;
    for (const t of S.towers) {
      if (t === r || (t.x - r.x) ** 2 + (t.y - r.y) ** 2 > R2) continue;
      t.bf.camo = true;
      if (r.bRate) t.bf.rate = Math.min(t.bf.rate, r.bRate);
      if (r.bPierce) t.bf.pierce = Math.max(t.bf.pierce, r.bPierce);
      if (r.bArmor) t.bf.armor = true;
      if (r.bRange) t.bf.range = Math.max(t.bf.range, r.bRange);
      if (r.bDmg) t.bf.dmg = Math.max(t.bf.dmg, r.bDmg);
    }
    if (r.decamo) near(r.x, r.y, r.range + 60, e => { if (e.camo && (e.x - r.x) ** 2 + (e.y - r.y) ** 2 < R2) e.camo = false; });
  }
}
function target(t: Tower, x: number, y: number, R: number, filter?: (e: Enemy) => boolean, prio = t.prio): Enemy | null {
  const camo = eCamo(t), P = S.m.P, pad = R + 60; // 60 couvre le plus gros rayon de bulle
  let best: Enemy | null = null, bs = -Infinity;
  for (let cy = gy(y - pad), y1 = gy(y + pad); cy <= y1; cy++)
    for (let cx = gx(x - pad), x1 = gx(x + pad); cx <= x1; cx++) for (const e of grid[cy * GW + cx]) {
      if (!e.alive || e.d < 8 || e.phase > 0 || (e.camo && !camo)) continue;
      const dx = e.x - x, dy = e.y - y, dd = dx * dx + dy * dy, rr = R + BT[e.t].r * .5;
      if (dd > rr * rr || (filter && !filter(e))) continue;
      const prog = e.d - P[e.p].len;
      const s = prio === 0 ? prog : prio === 1 ? -prog : prio === 2 ? BT[e.t].rbe * 1e5 + prog : -dd;
      if (s > bs) { bs = s; best = e; }
    }
  return best;
}
export const PRIO = ['Premier', 'Dernier', 'Fort', 'Proche'];

function shoot(o: ShotOpts) {
  const sp = o.speed || 500;
  S.projs.push({ x: o.x, y: o.y, vx: Math.cos(o.ang) * sp, vy: Math.sin(o.ang) * sp, sp, life: o.life, pierce: o.pierce || 1, dmg: o.dmg,
    kind: o.kind, blast: o.blast || 0, bdmg: o.bdmg || o.dmg, frags: o.frags || 0, bm: o.bm || 1, src: o.src,
    spr: o.spr, rot: o.ang, homing: !!o.homing, rad: o.rad || 5, glue: o.glue || null, tgt: o.tgt || null, orb: o.orb || null, ot: 0,
    winch: !!o.winch, slow: o.slow || 0, shatter: !!o.shatter });
}
function towerShot(t: Tower, ang: number, extra: Partial<ShotOpts> = {}) {
  const sp = t.speed || 500;
  let dmg = eDmg(t);
  if (t.critChance && (Math.random() < t.critChance || (t.ab === 'mortel' && t.boostT > 0))) { dmg *= 5; fx({ k: 'spark', x: t.x, y: t.y - 20, t: .2 }); }
  shoot({ x: t.x + Math.cos(ang) * 18, y: t.y + Math.sin(ang) * 18, ang, speed: sp, life: (eRange(t) + 40) / sp, pierce: ePierce(t), dmg,
    kind: eKind(t), blast: t.blast, bdmg: t.kind === 'explo' ? dmg : Math.ceil(dmg / 2), frags: t.frags, bm: t.blimpMul, src: t,
    spr: t.proj, homing: t.homing, winch: t.winch, slow: t.slow, shatter: t.shatter, glue: t.mode === 'proj' && t.kind === 'glue' ? t : null, ...extra });
}

function towerAct(t: Tower, dt: number) {
  if (t.disabledT && t.disabledT > 0) {
    t.disabledT -= dt;
    t.beamT = 0; t.heat = 0;
    if (t.disabledT <= 0) {
      t.disabledT = 0;
      floatTxt(t.x, t.y - 15, 'RÉACTIVÉE', '#7ad84a', 1.1);
    }
    return;
  }
  if (t.boostT > 0) t.boostT -= dt;
  if (t.beamT && t.beamT > 0) t.beamT -= dt;
  if (t.ab && t.abCd > 0) t.abCd -= dt;
  if (t.type === 'char') t.body += (((t.ang - t.body + Math.PI * 3) % TAU) - Math.PI) * Math.min(1, dt * 4);
  if (t.mode === 'income' || t.mode === 'support' || t.mode === 'bank' || t.mode.startsWith('res_')) return;
  if (t.mode === 'plane') return planeAct(t, dt);
  if (t.mode === 'drone') return droneAct(t, dt);
  const R = eRange(t);
  if (t.coax && (t.cd2 -= dt) <= 0 && resCanFire(S, t)) {
    const e = target(t, t.x, t.y, R);
    if (e) {
      t.cd2 = .12 * (eRate(t) / t.rate);
      shoot({ x: t.x, y: t.y, ang: Math.atan2(e.y - t.y, e.x - t.x) + (Math.random() - .5) * .1, speed: 650, life: (R + 30) / 650, pierce: 2, dmg: 1,
        kind: t.bf.armor ? 'normal' : 'sharp', src: t, spr: 273 });
      resConsume(S, t, .25);
      play('shoot', .25, .08);
    }
  }
  if ((t.cd -= dt) > 0) return;
  if (!resCanFire(S, t)) return;
  if (t.mode === 'proj') {
    const e = target(t, t.x, t.y, R, t.kind === 'glue' ? x => !(x.glueT > 1 && x.glueF <= t.glueF) && (!BT[x.t].blimp || t.glueBlimp) : undefined);
    if (!e) return;
    t.cd = eRate(t); resConsume(S, t); t.ang = Math.atan2(e.y - t.y, e.x - t.x);
    const n = t.multi || 1;
    for (let i = 0; i < n; i++) {
      if (t.twin) {
        const o = (i - .5) * 14, px = -Math.sin(t.ang) * o, py = Math.cos(t.ang) * o;
        towerShot(t, t.ang, { x: t.x + px + Math.cos(t.ang) * 22, y: t.y + py + Math.sin(t.ang) * 22, tgt: e });
      } else if (t.orbit) {
        const cx = (t.x + e.x) / 2, cy = (t.y + e.y) / 2, r = Math.max(30, Math.hypot(e.x - t.x, e.y - t.y) / 2);
        towerShot(t, t.ang, { life: .9, rad: 7, orb: { cx, cy, r, a0: Math.atan2(t.y - cy, t.x - cx), dir: i ? -1 : 1, T: .9 } });
      } else towerShot(t, t.ang + (i - (n - 1) / 2) * .16, { tgt: e });
    }
    play(t.snd ?? 'shoot', .45);
  } else if (t.mode === 'burst') {
    if (!target(t, t.x, t.y, R)) return;
    t.cd = eRate(t); resConsume(S, t); t.spin += .2;
    for (let i = 0; i < t.burst; i++) towerShot(t, t.spin + i * TAU / t.burst, { life: R / t.speed + .05 });
    play('shoot', .35);
  } else if (t.mode === 'ring') {
    if (!target(t, t.x, t.y, R)) return;
    t.cd = eRate(t); resConsume(S, t);
    let n = 0;
    near(t.x, t.y, R + 60, e => {
      if (!e.alive || n >= 60) return;
      const lim = R + BT[e.t].r;
      if ((e.x - t.x) ** 2 + (e.y - t.y) ** 2 >= lim * lim || !hit(e, eDmg(t), eKind(t), t, t.blimpMul)) return;
      n++;
      if (t.stun && e.alive && !BT[e.t].blimp) e.stunT = Math.max(e.stunT, t.stun);
    });
    if (t.type === 'ver') { fx({ k: 'ring', x: t.x, y: t.y, r: R, t: .3, c: '#c9a46a', fill: 'rgba(217,178,106,.22)' }); play('boom', .25, .2); }
    else fx({ k: 'ring', x: t.x, y: t.y, r: R, t: .25, c: '#ff8a2a', fill: 'rgba(255,120,30,.18)' });
  } else if (t.mode === 'pulse') {
    const cap = ePierce(t);
    tmpEnemies.length = 0;
    near(t.x, t.y, R + 60, e => {
      if (tmpEnemies.length >= cap || !e.alive || e.frz > 0 || e.d <= 8 || BT[e.t].boss) return;
      const lim = R + BT[e.t].r;
      if ((e.x - t.x) ** 2 + (e.y - t.y) ** 2 >= lim * lim) return;
      if (BT[e.t].blimp ? t.deep : t.deep || !BT[e.t].immune.includes('cold')) tmpEnemies.push(e);
    });
    if (!tmpEnemies.length) return;
    t.cd = eRate(t); resConsume(S, t); resConsume(S, t);
    for (const e of tmpEnemies) {
      if (BT[e.t].blimp) { e.slowT = 2; e.slowF = .55; hit(e, eDmg(t), 'normal', t); continue; }
      hit(e, eDmg(t), t.deep ? 'normal' : 'cold', t);
      e.frz = t.freeze; e.chill = t.chill;
    }
    fx({ k: 'ring', x: t.x, y: t.y, r: R, t: .35, c: '#e6fbff', fill: 'rgba(170,235,255,.22)' });
    play('frost', .35, .2);
  } else if (t.mode === 'hitscan') {
    let e = target(t, t.x, t.y, R);
    if (!e) return;
    t.cd = eRate(t); resConsume(S, t); t.ang = Math.atan2(e.y - t.y, e.x - t.x);
    seenIds.clear();
    for (let k = 0; k < ePierce(t) && e; k++) {
      fx({ k: 'line', x: t.x + Math.cos(t.ang) * 20, y: t.y + Math.sin(t.ang) * 20, x2: e.x, y2: e.y, t: .09, c: t.type === 'plante' ? '#7ad84a' : '#fff3b0' });
      seenIds.add(e.id); hit(e, eDmg(t), eKind(t), t, t.blimpMul);
      e = k + 1 < ePierce(t) ? target(t, t.x, t.y, R, x => !seenIds.has(x.id)) : null;
    }
    play(t.snd ?? 'snipe', .4, .08);
  } else if (t.mode === 'factory') {
    pileSpots(t);
    if (!t.spots!.length || !S.running || S.traps.filter(x => x.src === t).length >= 25) return;
    t.cd = eRate(t); resConsume(S, t); dropPile(t);
  } else if (t.mode === 'mortar') {
    if (!S.enemies.some(e => e.d > 8)) return;
    t.cd = eRate(t); resConsume(S, t); fireShell(t);
  } else if (t.mode === 'flame') {
    const e = target(t, t.x, t.y, R);
    if (!e) return;
    t.cd = eRate(t); resConsume(S, t); t.ang = Math.atan2(e.y - t.y, e.x - t.x);
    const cap = ePierce(t), camo = eCamo(t);
    let n = 0;
    near(t.x, t.y, R + 60, o => {
      if (n >= cap || !o.alive || (o.camo && !camo)) return;
      const dx = o.x - t.x, dy = o.y - t.y, dd2 = dx * dx + dy * dy, lim = R + BT[o.t].r;
      if (dd2 > lim * lim) return;
      const da = Math.abs(((Math.atan2(dy, dx) - t.ang + Math.PI * 3) % TAU) - Math.PI);
      if (da > t.cone && dd2 > 484) return;
      if (hit(o, eDmg(t), eKind(t), t, t.blimpMul)) { n++; if (t.burn && o.alive) burn(o, t.burn, t); }
    });
    for (let i = 0; i < 5 && S.parts.length < (OPT.parts ? 400 : 0); i++) {
      const a = t.ang + (Math.random() - .5) * t.cone * 2, v = 170 + Math.random() * 130;
      S.parts.push({ x: t.x + Math.cos(t.ang) * 20, y: t.y + Math.sin(t.ang) * 20, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: R / v, c: ['#ffe27a', '#ffa21a', '#ff5a1a'][i % 3], sz: 8 });
    }
    play('rocket', .12, .3);
  } else if (t.mode === 'beam') {
    seenIds.clear();
    t.beams = [];
    const camo = eCamo(t);
    for (let k = 0; k < (t.multi || 1); k++) {
      const e = target(t, t.x, t.y, R, x => !seenIds.has(x.id));
      if (!e) break;
      seenIds.add(e.id);
      if (k === 0) { t.heat = e.id === t.lastT ? Math.min(t.heatMax, (t.heat || 0) + eRate(t) * 1.5) : 0; t.lastT = e.id; t.ang = Math.atan2(e.y - t.y, e.x - t.x); }
      const a = Math.atan2(e.y - t.y, e.x - t.x), cx = Math.cos(a), cy = Math.sin(a), L = R + 10;
      beamHits.length = 0;
      near(t.x, t.y, L + 60, o => {
        if (!o.alive || (o.camo && !camo)) return;
        const dx = o.x - t.x, dy = o.y - t.y, al = dx * cx + dy * cy;
        if (al >= 0 && al <= L && Math.abs(dx * cy - dy * cx) < BT[o.t].r + 4) beamHits.push([al, o]);
      });
      beamHits.sort((p, q) => p[0] - q[0]);
      const dmg = Math.max(1, Math.floor(eDmg(t) * (1 + (t.heat || 0)))), cap = Math.min(beamHits.length, ePierce(t));
      for (let i = 0; i < cap; i++) hit(beamHits[i][1], dmg, eKind(t), t, t.blimpMul);
      t.beams.push([t.x + cx * L, t.y + cy * L]);
    }
    if (!t.beams.length) { t.heat = 0; return; }
    t.cd = eRate(t); t.beamT = .2; resConsume(S, t);
    play('zap', .1, .35);
  } else if (t.mode === 'push') {
    const cap = ePierce(t);
    tmpEnemies.length = 0;
    near(t.x, t.y, R + 60, e => {
      if (tmpEnemies.length >= cap || !e.alive || e.d <= 8 || BT[e.t].boss) return;
      const lim = R + BT[e.t].r;
      if ((e.x - t.x) ** 2 + (e.y - t.y) ** 2 >= lim * lim) return;
      if (BT[e.t].blimp ? t.pushB : e.pushed < 8) tmpEnemies.push(e);
    });
    if (!tmpEnemies.length) return;
    t.cd = eRate(t); resConsume(S, t); resConsume(S, t);
    for (const e of tmpEnemies) {
      if (BT[e.t].blimp) { e.d = Math.max(0, e.d - 15); posAt(S.m.P[e.p], e.d, e); continue; }
      e.d = Math.max(0, e.d - t.push); e.pushed++; // plafond de 8 poussées : évite de bloquer une bulle à l'infini
      if (t.strip) { e.camo = false; e.rg = null; }
      posAt(S.m.P[e.p], e.d, e);
      if (t.dmg) hit(e, eDmg(t), 'normal', t);
    }
    fx({ k: 'ring', x: t.x, y: t.y, r: R, t: .3, c: 'rgba(230,250,255,.9)', fill: 'rgba(230,250,255,.12)' });
    play('frost', .2, .3);
  } else if (t.mode === 'chain') {
    let cur = target(t, t.x, t.y, R);
    if (!cur) return;
    t.cd = eRate(t); resConsume(S, t);
    const pts: [number, number][] = [[t.x, t.y - 14]];
    seenIds.clear();
    for (let k = 0; k < ePierce(t) && cur; k++) {
      pts.push([cur.x, cur.y]); seenIds.add(cur.id);
      hit(cur, eDmg(t), 'magic', t, t.blimpMul);
      let nb: Enemy | null = null, nd = 95 * 95;
      const cx = cur.x, cy = cur.y;
      near(cx, cy, 155, o => {
        if (!o.alive || seenIds.has(o.id) || o.phase > 0) return;
        const dd = (o.x - cx) ** 2 + (o.y - cy) ** 2;
        if (dd < nd) { nd = dd; nb = o; }
      });
      cur = nb;
    }
    fx({ k: 'zap', pts, t: .14 });
    play('zap', .35, .07);
  }
}
function pileSpots(t: Tower) {
  const R = eRange(t);
  if (t.spots && t.spotsR === R) return;
  t.spotsR = R; t.spots = [];
  for (const P of S.m.P) for (let d = 20; d < P.len; d += 8) {
    const q = posAt(P, d, pt());
    if (q.x > 8 && q.y > 8 && q.x < W - 8 && q.y < H - 8 && Math.hypot(q.x - t.x, q.y - t.y) < R) t.spots.push({ x: q.x, y: q.y, f: d / P.len });
  }
  t.spots.sort((a, b) => b.f - a.f);
}
function dropPile(t: Tower) {
  pileSpots(t);
  const spots = t.spots!;
  if (!spots.length) return;
  const n = t.smart ? Math.max(1, Math.floor(spots.length * .25)) : spots.length, sp = spots[Math.random() * n | 0];
  S.traps.push({ k: 'clous', x: sp.x + (Math.random() - .5) * 14, y: sp.y + (Math.random() - .5) * 14, x0: t.x, y0: t.y, fly: .35, F: .35,
    left: ePierce(t), dmg: eDmg(t), kind: eKind(t) ?? 'sharp', src: t, boom: t.pileBoom, hits: new Set() });
}
function fireShell(t: Tower, spread?: number) {
  if (t.tx == null || t.ty == null) { const P = S.m.P[0], q = posAt(P, P.len * .5, pt()); t.tx = q.x; t.ty = q.y; }
  const a = Math.random() * TAU, r = Math.random() * (spread ?? t.spread), x = t.tx + Math.cos(a) * r, y = t.ty + Math.sin(a) * r;
  t.ang = Math.atan2(y - t.y, x - t.x);
  fx({ k: 'shell', x0: t.x, y0: t.y, x1: x, y1: y, t: .8 });
  S.timers.push({ at: S.clock + .8, fn: () => explode(x, y, t.blast, eDmg(t), 'explo', t, 1, 40, e => {
    if (t.burn) burn(e, t.burn, t);
    if (t.stun && !BT[e.t].boss) e.stunT = Math.max(e.stunT, t.stun);
  }) });
  play('boom', .2, .2);
}
function planeAct(t: Tower, dt: number) {
  const grounded = S.MD.resources && !t.resRunway;
  if (!grounded) {
    t.pa += dt * .9;
    const a = t.pa;
    t.px = Math.max(20, Math.min(W - 20, t.x + 150 * Math.sin(a)));
    t.py = Math.max(20, Math.min(H - 20, t.y + 80 * Math.sin(2 * a)));
    t.hd = Math.atan2(160 * Math.cos(2 * a), 150 * Math.cos(a));
  } else {
    t.px += (t.x - t.px) * Math.min(1, dt * 4);
    t.py += (t.y - t.py) * Math.min(1, dt * 4);
  }
  if (!S.enemies.length || grounded || !resCanFire(S, t)) return;
  if ((t.cd -= dt) <= 0) {
    t.cd = eRate(t); resConsume(S, t);
    for (let i = 0; i < t.burst; i++) shoot({ x: t.px, y: t.py, ang: t.hd + i * TAU / t.burst, speed: t.speed, life: .7, pierce: ePierce(t), dmg: eDmg(t), kind: eKind(t), src: t, spr: t.proj });
    play('shoot', .25, .1);
  }
  if (t.missiles && (t.cd2 -= dt) <= 0) {
    const e = target(t, t.px, t.py, 380);
    if (e) { t.cd2 = .9 * (eRate(t) / t.rate); resConsume(S, t, .5); shoot({ x: t.px, y: t.py, ang: t.hd, speed: 380, life: 2, dmg: 3, kind: 'explo', blast: 35, src: t, spr: 253, homing: true, tgt: e, bm: 2 }); play('rocket', .3, .15); }
  }
  if (t.bombs && (t.cd3 -= dt) <= 0) {
    let any = false; near(t.px, t.py, 70, e => { any ||= e.alive && (e.x - t.px) ** 2 + (e.y - t.py) ** 2 < 70 * 70; });
    if (any) { t.cd3 = 1.3; resConsume(S, t, .5); const x = t.px, y = t.py; S.timers.push({ at: S.clock + .25, fn: () => explode(x, y, 55, 2 + (t.up[1] > 3 ? 2 : 0), 'explo', t) }); }
  }
}
function droneAct(t: Tower, dt: number) {
  const list = t.droneList ??= [];
  while (list.length < t.drones) list.push({ a: 0, x: t.x, y: t.y, cd: Math.random() * .5 });
  const R = eRange(t);
  // Patrouille : chaque drone prend sa propre zone critique (bulle la plus avancée, à plus de 90 px des zones déjà prises) ;
  // s'il y a moins de zones que de drones, ils se répartissent sur les zones trouvées. Sans bulle, retour à la ruche.
  const leads: Enemy[] = [];
  if (t.roam) while (leads.length < list.length) {
    const e = target(t, t.x, t.y, Infinity, x => leads.every(l => (l.x - x.x) ** 2 + (l.y - x.y) ** 2 > 90 * 90), 0);
    if (!e) break;
    leads.push(e);
  }
  const step = 320 * dt;
  list.forEach((d, i) => {
    d.a += dt * 1.6;
    const lead = leads.length ? leads[i % leads.length] : null;
    const a = lead ? d.a * 1.5 + i * 2.4 : d.a + i * TAU / list.length, rad = lead ? 32 : 48;
    const ox = (lead?.x ?? t.x) + Math.cos(a) * rad - d.x, oy = (lead?.y ?? t.y) + Math.sin(a) * rad - d.y, l = Math.hypot(ox, oy);
    if (t.roam && l > step) { d.x += ox / l * step; d.y += oy / l * step; } else { d.x += ox; d.y += oy; }
    if ((d.cd -= dt) > 0) return;
    if (!resCanFire(S, t)) return;
    const e = t.roam ? target(t, d.x, d.y, R) : target(t, t.x, t.y, R);
    if (!e) return;
    d.cd = eRate(t); resConsume(S, t, .35);
    const ang = Math.atan2(e.y - d.y, e.x - d.x);
    shoot({ x: d.x, y: d.y, ang, speed: t.speed, life: (R + 60) / t.speed, pierce: ePierce(t), dmg: eDmg(t), kind: eKind(t), src: t, spr: t.proj, bm: t.blimpMul });
    play('shoot', .15, .12);
  });
}

// ---------- Capacités ----------
export function abilityGroups() {
  const groups: { k: string; towers: Tower[]; ready: boolean; frac: number; type: string }[] = [];
  if (!active) return groups;
  for (const t of S.towers) {
    if (!t.ab) continue;
    let g = groups.find(x => x.k === t.ab);
    if (!g) groups.push(g = { k: t.ab, towers: [], ready: false, frac: 1, type: t.type });
    g.towers.push(t);
    const f = Math.max(0, t.abCd) / ABIL[t.ab].cd;
    g.frac = Math.min(g.frac, f); g.ready ||= f <= 0;
  }
  return groups;
}
export function useAbilityGroup(k: string) {
  const t = S.towers.filter(x => x.ab === k).sort((a, b) => a.abCd - b.abCd)[0];
  if (t) useAbility(t);
}
function useAbility(t: Tower) {
  if (!active || S.over || !t.ab || t.abCd > 0) return;
  t.abCd = ABIL[t.ab].cd; play('ability');
  profile.stats.abilities++;
  S.banner = { txt: ABIL[t.ab].n + ' !', t: 1.4 };
  switch (t.ab) {
    case 'rafale': t.boostT = 8; t.boostMul = .25; break;
    case 'tempete': t.boostT = 10; t.boostMul = .2; break;
    case 'solaire': t.boostT = 6; t.boostMul = .25; break;
    case 'mortel': t.boostT = 10; t.boostMul = 1; break;
    case 'lames':
      for (let w = 0; w < 3; w++) S.timers.push({ at: S.clock + w * .25, fn: () => {
        for (let i = 0; i < 24; i++) shoot({ x: t.x, y: t.y, ang: i * TAU / 24 + w * .13, speed: 450, life: .9, pierce: 6, dmg: 2, kind: 'normal', src: t, spr: 'blade' });
        play('shoot');
      } });
      break;
    case 'orbitale':
      for (const e of S.enemies) if (e.alive && BT[e.t].blimp) { fx({ k: 'beam', x: e.x, y: e.y, t: .5 }); hit(e, 1000, 'magic', t); }
      play('bigboom'); break;
    case 'glaciaire': for (const e of S.enemies) if (!BT[e.t].boss) { e.frz = 6; e.hard = true; } S.flash = -.6; play('frost'); break;
    case 'zero':
      for (const e of S.enemies) { if (!BT[e.t].boss) { e.frz = 4; e.hard = true; } hit(e, 3, 'normal', t); }
      S.flash = -.6; play('frost'); break;
    case 'ravitaillement': { const v = 400 + 20 * S.wave; S.money += v; floatTxt(t.x, t.y - 30, '+' + v + ' $', '#ffe066', 1.5); play('coin'); break; }
    case 'maree': for (const e of S.enemies) if (!BT[e.t].boss) { e.glueT = 10; e.glueF = .3; e.acid = 1; e.glueSrc = t; } play('glue'); break;
    case 'bombard':
      for (const P of S.m.P) for (let d = 0; d < P.len; d += 45) {
        const p = posAt(P, d, pt());
        S.timers.push({ at: S.clock + d / 900, fn: () => explode(p.x, p.y, 48, 10, 'explo', t, 1, 60) });
      }
      break;
    case 'salve':
      for (let i = 0; i < 10; i++) S.timers.push({ at: S.clock + i * .12, fn: () => {
        const e = target(t, t.x, t.y, 9999, undefined, 2);
        if (e) { t.ang = Math.atan2(e.y - t.y, e.x - t.x); explode(e.x, e.y, 40, eDmg(t), 'normal', t, 2, 20); }
      } });
      break;
    case 'commandement': S.cmdT = 10; break;
    case 'disque': shoot({ x: t.x, y: t.y, ang: 0, life: 4, pierce: 400, dmg: 3, kind: 'normal', src: t, spr: 'bigdisc', rad: 22, orb: { cx: t.x, cy: t.y, r: 110, a0: 0, dir: 1, T: 4, loops: 4 } }); break;
    case 'fournaise':
      for (const e of S.enemies) if (e.alive && (e.x - t.x) ** 2 + (e.y - t.y) ** 2 < 180 * 180) { hit(e, 6, 'fire', t, 3); if (e.alive) burn(e, 4, t); }
      fx({ k: 'ring', x: t.x, y: t.y, r: 180, t: .6, c: '#ff7a1a', fill: 'rgba(255,120,30,.3)' }); play('bigboom'); break;
    case 'tapis': for (let i = 0; i < 15; i++) dropPile(t); break;
    case 'barrage': for (let i = 0; i < 24; i++) S.timers.push({ at: S.clock + i * .1, fn: () => fireShell(t, 70) }); break;
    case 'remorquage': {
      let b: Enemy | null = null;
      for (const e of S.enemies) if (e.alive && BT[e.t].blimp && BT[e.t].blimp < 3 && (!b || BT[e.t].rbe > BT[b.t].rbe)) b = e;
      if (!b) { t.abCd = 0; break; }
      fx({ k: 'line', x: t.x, y: t.y, x2: b.x, y2: b.y, t: .4, c: '#cfd8e0' });
      b.d = 0; posAt(S.m.P[b.p], 0, b); break;
    }
    case 'ouragan': for (const e of S.enemies) if (!BT[e.t].boss) { e.d = Math.max(0, e.d - (BT[e.t].blimp ? 60 : 250)); posAt(S.m.P[e.p], e.d, e); } S.flash = -.4; play('frost'); break;
    case 'nuee':
      for (let i = 0; i < 12; i++) shoot({ x: t.x, y: t.y, ang: i * TAU / 12, speed: 360, life: 3, dmg: 6, kind: 'explo', blast: 35, bm: 3, src: t, spr: 274, homing: true });
      play('rocket'); break;
    case 'bourse': S.money += 1500; floatTxt(t.x, t.y - 30, '+1500 $', '#ffe066', 1.5); play('coin'); break;
    case 'marche': t.bank = Math.min(t.cap, (t.bank ?? 0) * 2); floatTxt(t.x, t.y - 30, 'Coffre x2', '#ffe066', 1.5); play('coin'); touch(); break;
  }
  sync();
}

// ---------- Vagues ----------
export function startWave() {
  if (!active || S.running || S.over) return;
  if (S.paused) { S.paused = false; ui.paused = false; }
  S.wave++; S.queue = buildQueue(S.wave, S.m.P.length).reverse(); S.wt = 0; S.running = true;
  S.banner = { txt: isBossWave(S.wave) ? 'Vague ' + S.wave + ' — BOSS !' : 'Vague ' + S.wave, t: isBossWave(S.wave) ? 2.6 : 1.6 };
  play(isBossWave(S.wave) ? 'bigboom' : 'wave'); sync(); ui.waveRev++;
}
function waveRewards() {
  const bonus = S.MD.noBonus || S.MD.noCash ? 0 : 100 + S.wave + B.bonus; S.money += bonus;
  profile.stats.waves++;
  if (S.wave % 10 === 0) { profile.tokens += S.di + 1; floatTxt(W / 2, H / 2 + 74, `+${S.di + 1} jeton${S.di ? 's' : ''}`, '#9ad8ff', 1.8, true); }
  for (const t of S.towers) {
    if (t.income && t.mode === 'income') { S.money += t.income; floatTxt(t.x, t.y - 24, '+' + t.income + ' $', '#ffe066', 1.4); play('coin', .6); }
    if (t.mode === 'bank') { t.bank = Math.min(t.cap, ((t.bank ?? 0) + t.income) * (1 + t.interest)); floatTxt(t.x, t.y - 24, Math.floor(t.bank) + ' $', '#ffd27a', 1.4); }
    if (t.heal) { S.lives += t.heal; floatTxt(t.x + 10, t.y - 6, '+' + t.heal + ' vies', '#ff8a8a', 1.4); }
  }
  floatTxt(W / 2, H / 2 + 40, `Vague ${S.wave} terminée` + (bonus ? `  +${bonus} $` : ''), '#ffffff', 1.8, true);
  const k = recKey();
  if (!S.daily && S.wave > (profile.best[k] || 0)) profile.best[k] = S.wave; // le défi du jour (30 vagues) ne compte pas dans les records
  if (S.MD.k === 'apoc') profile.stats.apocBest = Math.max(profile.stats.apocBest, S.wave);
  const r0 = rankOf(profile.xp);
  profile.xp += Math.round((10 + 2 * S.wave) * [1, 1.25, 1.5, 2][S.di] * (1 + .05 * lab('xp')));
  const r1 = rankOf(profile.xp);
  if (r1 > r0) {
    const news = TOWER_KEYS.filter(t => TOWER_RANK[t] > r0 && TOWER_RANK[t] <= r1).map(t => TOWERS[t].name);
    S.banner = { txt: `Rang ${r1} !`, t: 2.5 };
    if (news.length && !profile.unlockAll) toast('Rang ' + r1, news.join(', ') + (news.length > 1 ? ' débloquées' : ' débloquée'), 'unlock');
    play('win'); ui.shop++;
  }
  saveProfile(); checkAchievements(); touch();
  if (S.wave % PERK_EVERY === 0 && (S.freeplay || S.wave < S.D.waves)) offerPerks();
}
// Bonus de vague : 3 tirés au hasard ; le jeu reste en pause jusqu'au choix (le Turbo prend le premier, l'IA choisit).
function offerPerks() {
  const pool = Object.keys(PERKS).filter(k => !(PERKS[k].cash && S.MD.noCash) && (!PERKS[k].b || S.perks.filter(p => p === k).length < 3));
  S.pick = pool.sort(() => Math.random() - .5).slice(0, 3);
  if (bot || ui.turbo) choosePerk(bot ? botPerk(S) : 0); else showMenu('perk');
}
export function choosePerk(i: number) {
  const k = active ? S.pick?.[i] : null;
  if (!k) return;
  S.pick = null; S.perks.push(k);
  if (k === 'vies') S.lives += Math.ceil(S.D.lives * .15);
  if (k === 'magot') S.money += 300 + 40 * S.wave;
  calcB(); play('upgrade'); S.banner = { txt: PERKS[k].n + ' !', t: 1.6 };
  hideMenu(); saveGame(); sync(); ui.shop++;
}
// Apocalypse : la vague suivante part dès que la précédente a fini d'apparaître.
function apocNext() {
  waveRewards();
  S.wave++; S.queue = buildQueue(S.wave, S.m.P.length).reverse(); S.wt = 0;
  play('wave'); sync(); ui.waveRev++;
}
function endWave() {
  S.running = false;
  waveRewards();
  S.traps = [];
  saveGame();
  if (!S.freeplay && S.wave >= S.D.waves) return endGame(true);
  // Le boss est un test de préparation : on prévient deux vagues avant, le temps d'investir dans les dégâts aux dirigeables.
  for (const n of [2, 1]) {
    const w = S.wave + n, b = BOSS_WAVES[w]?.find(([t]) => BT[t].boss)?.[0];
    if (b && (S.freeplay || w <= S.D.waves)) toast(n === 2 ? `Boss dans 2 vagues : ${BT[b].n}` : `Boss à la prochaine vague : ${BT[b].n}`,
      BOSS_TEXT[BT[b].boss] + ' Prévois des dégâts contre les dirigeables (x2 et plus).', 'crown');
  }
  if (S.auto) S.autoT = 1.2;
  sync(); ui.waveRev++;
}
function endGame(win: boolean) {
  S.over = true; S.running = false; ui.placing = null; selected = null; ui.boss = null;
  const st = profile.stats;
  if (win && S.daily) {
    profile.wins++;
    const d = profile.daily, day = today();
    if (S.daily === day && d.last !== day) { // récompense une fois par jour, seulement pour le défi du jour même
      d.streak = d.last === day - 1 ? d.streak + 1 : 1; d.last = day;
      const xp = dailyXp(d.streak); profile.xp += xp; profile.tokens += 5;
      toast('Défi du jour réussi !', `+${xp} XP · +5 jetons · série de ${d.streak} jour${d.streak > 1 ? 's' : ''}`, 'crown');
    }
    play('win');
  } else if (win) {
    profile.wins++; profile.medals[recKey()] = true; profile.tokens += 5 * (S.di + 1);
    if (!st.winDiffs.includes(S.di)) st.winDiffs.push(S.di);
    if (!st.winModes.includes(S.MD.k)) st.winModes.push(S.MD.k);
    if (!st.mapsWon.includes(S.mi)) st.mapsWon.push(S.mi);
    if (S.leaked === 0) st.perfect = true;
    play('win');
  } else play('lose');
  saveProfile(); store.del('bd2-save'); checkAchievements();
  sync(); touch(); showMenu(win ? 'victory' : 'defeat');
}
export function continueFreeplay() { S.over = false; S.freeplay = true; hideMenu(); sync(); ui.waveRev++; saveGame(); }
export const restart = () => { store.del('bd2-save'); newGame(S.mi, S.di, S.mode, S.daily); };
export function playDaily() { const d = dailyOf(today()); store.del('bd2-save'); newGame(d.mi, d.di, d.mode, today()); }
export function quitToMenu() { if (active && !S.over) saveGame(); active = false; ui.active = false; selected = null; ui.placing = null; showMenu('main'); }
export function cycleSpeed() {
  if (!active) return;
  const speeds = [1, 2, 3, 5];
  const idx = speeds.indexOf(S.speed);
  S.speed = speeds[(idx + 1) % speeds.length];
  play('click');
  sync();
}
export function toggleTacticalPause() {
  if (!active || S.over) return;
  if (ui.menu === 'pause') { hideMenu(); return; }
  S.paused = !S.paused;
  ui.paused = S.paused;
  play('click');
  sync();
}
export function toggleAuto() { if (!active) return; S.auto = !S.auto; play('click'); if (S.auto && !S.running) startWave(); sync(); }

// ---------- Boss ----------
// Ce que libère un boss descend de 2 crans en Facile, 1 en Moyen (Cuirassé → Dirigeable → céramique).
const soft = (t: string, n = S.D.boss < .5 ? 2 : S.D.boss < .7 ? 1 : 0): string => n ? soft(BT[t].kids[0] ?? t, n - 1) : t;
function bossAct(e: Enemy, dt: number): number {
  const B = BT[e.t];
  e.bossT += dt;
  if (B.boss === 1 && e.bossT > 5) {
    e.bossT = 0;
    for (let i = 1; i <= 3; i++) spawn(soft('ceramic'), e.p, e.d - 30 - i * 12);
    fx({ k: 'ring', x: e.x, y: e.y, r: 70, t: .4, c: '#c2a6ff' });
  }
  if (B.boss === 2) {
    if (e.shield > 0) e.shield -= dt;
    if (e.bossT > 7) { e.bossT = 0; e.shield = 2.5; play('frost', .6); }
    return e.shield > 0 ? 2.5 : 1;
  }
  if (B.boss === 3 && e.bossT > 6) {
    e.bossT = 0;
    for (let i = 1; i <= 2; i++) spawn(soft('d1'), e.p, e.d - 40 - i * 20);
    fx({ k: 'ring', x: e.x, y: e.y, r: 90, t: .5, c: '#ff4040' });
  }
  if (B.boss === 4 && e.bossT > 6.5) {
    e.bossT = 0;
    fx({ k: 'ring', x: e.x, y: e.y, r: 240, t: .6, c: '#00f0ff', fill: 'rgba(0,240,255,.2)' });
    play('zap', .7);
    floatTxt(e.x, e.y - 30, 'IMPULSION IEM !', '#00f0ff', 1.5, true);
    for (const t of S.towers) {
      if ((t.x - e.x) ** 2 + (t.y - e.y) ** 2 <= (240 + 20) ** 2) {
        const isShielded = S.towers.some(r => r.type === 'radar' && r.decamo && (r.x - t.x) ** 2 + (r.y - t.y) ** 2 <= r.range ** 2);
        if (isShielded) {
          floatTxt(t.x, t.y - 18, 'PARE-FEU !', '#7ad84a', 1.2);
        } else {
          t.disabledT = 3.5;
          fx({ k: 'spark', x: t.x, y: t.y, t: .4 });
        }
      }
    }
  }
  return 1;
}

// ---------- Mise à jour ----------
// Filtre sur place : pas de nouveau tableau à chaque image (moins de travail pour le ramasse-miettes).
let dpsT = 0, cashAcc = 0, popsLast = 0, frames = 0, fpsT = 0, fps = 0;
function keep<T>(a: T[], f: (x: T) => boolean) { let j = 0; for (let i = 0; i < a.length; i++) if (f(a[i])) a[j++] = a[i]; a.length = j; }
function update(dt: number) {
  S.clock += dt;
  if (S.cmdT > 0) S.cmdT -= dt;
  if (combo && (comboT -= dt) <= 0) { combo = 0; comboNext = 50; }
  for (let i = S.timers.length - 1; i >= 0; i--) if (S.timers[i].at <= S.clock) { const f = S.timers[i].fn; S.timers.splice(i, 1); f(); }
  if (!S.running && S.autoT > 0 && (S.autoT -= dt) <= 0) startWave();
  if (bot) botAct(S, dt);
  if (S.running) {
    S.wt += dt;
    while (S.queue.length && S.queue[S.queue.length - 1].time <= S.wt) { const q = S.queue.pop()!; spawn(q.t, q.p, 0, q.camo, q.rg ? q.t : null, q.fort); }
    if (S.MD.k === 'apoc' && !S.queue.length && S.wt > 3) apocNext();
  }
  const fast = S.MD.fastBubbles ? 1.4 : 1;
  let boss: Enemy | null = null;
  for (const e of S.enemies) {
    if (!e.alive) continue;
    const B = BT[e.t];
    let m = 1;
    if (B.boss) { m *= bossAct(e, dt); if (!boss || BT[e.t].hp > BT[boss.t].hp) boss = e; }
    if (B.ghost) { e.bossT += dt; e.phase = e.bossT % 3.2 > 2.2 ? 1 : 0; }
    if (e.frz > 0) { e.frz -= dt; if ((!B.blimp || e.hard) && !B.boss) m = 0; if (e.frz <= 0) { e.hard = false; if (e.chill) { e.slowT = 2.5; e.slowF = .5; } } }
    if (e.slowT > 0) { e.slowT -= dt; m = Math.min(m, B.boss ? Math.max(.7, e.slowF) : e.slowF); }
    if (e.glueT > 0) {
      e.glueT -= dt; m = Math.min(m, e.glueF);
      if (e.acid && (e.acidT += dt) >= e.acid) { e.acidT = 0; hit(e, B.blimp ? 8 : 1, 'normal', e.glueSrc); }
      if (e.glueT <= 0) { e.acid = 0; e.glueF = 1; }
    }
    if (e.burnT > 0) { e.burnT -= dt; if ((e.burnC += dt) >= 1) { e.burnC = 0; hit(e, 1, 'fire', e.burnSrc); } }
    if (e.stunT > 0) { e.stunT -= dt; m = 0; }
    if (!e.alive) continue;
    if (e.rg && !BT[e.t].blimp && (e.rgT += dt) > 3) { const n = regrowNext(e.t, e.rg); if (n) { e.t = n; e.hp = e.maxHp = BT[n].hp; } e.rgT = 0; }
    const P = S.m.P[e.p];
    e.d += 50 * BT[e.t].s * m * fast * dt;
    if (e.d >= P.len) {
      e.alive = false;
      const loss = Math.max(1, Math.round(BT[e.t].rbe - (BT[e.t].hp - e.hp))); // arrondi : le bonus anti-dirigeable donne des PV décimaux
      S.lives -= loss; S.leaked += loss; S.flash = .45; play('leak', .7, .1); kick(loss > 50 ? 10 : 4);
      floatTxt(Math.min(W - 40, Math.max(40, e.x)), Math.min(H - 20, Math.max(30, e.y)), '-' + loss + ' vies', '#ff5a5a');
      continue;
    }
    posAt(P, e.d, e);
  }
  if (!boss) { if (ui.boss) ui.boss = null; }
  else if (!ui.boss || ui.boss.name !== BT[boss.t].n) ui.boss = { name: BT[boss.t].n, hp: boss.hp, max: boss.maxHp, shield: boss.shield > 0 };
  else { const u = ui.boss, sh = boss.shield > 0; if (u.hp !== boss.hp) u.hp = boss.hp; if (u.max !== boss.maxHp) u.max = boss.maxHp; if (u.shield !== sh) u.shield = sh; }
  if (S.lives <= 0) { S.lives = 0; return endGame(false); }
  buildGrid();
  if (S.MD.resources) stepResources(S, dt);
  applyBuffs();
  for (const t of S.towers) towerAct(t, dt);
  if ((dpsT += dt) >= 1) { // stats lissées sur ~2 s de jeu
    let sum = 0;
    for (const t of S.towers) { t.dps = t.dps * .5 + t.dacc * .5 / dpsT; t.dacc = 0; sum += t.dps; }
    if (popsLast > S.pops) popsLast = 0; // nouvelle partie
    const L = ui.live, top = S.towers.filter(t => t.dps >= .05).sort((a, b) => b.dps - a.dps).slice(0, 3);
    Object.assign(L, {
      pps: L.pps * .5 + (S.pops - popsLast) * .5 / dpsT, cps: L.cps * .5 + cashAcc * .5 / dpsT, fps,
      en: S.enemies.reduce((n, e) => n + (e.alive ? 1 : 0), 0), towers: S.towers.length, dealt: S.towers.reduce((n, t) => n + t.dealt, 0),
      top: top.map(t => ({ id: t.id, name: t.name, dps: t.dps, share: sum ? t.dps / sum : 0 })),
    });
    popsLast = S.pops; cashAcc = 0; dpsT = 0; ui.dps = Math.round(sum); ui.sel++;
  }

  for (const s of S.projs) {
    if (s.homing) {
      if (!s.tgt || !s.tgt.alive) {
        let nd = 1e9; s.tgt = null;
        near(s.x, s.y, 240, e => { if (!e.alive || e.phase > 0) return; const dd = (e.x - s.x) ** 2 + (e.y - s.y) ** 2; if (dd < nd) { nd = dd; s.tgt = e; } });
        if (!s.tgt) for (const e of S.enemies) { if (!e.alive || e.phase > 0) continue; const dd = (e.x - s.x) ** 2 + (e.y - s.y) ** 2; if (dd < nd) { nd = dd; s.tgt = e; } }
      }
      if (s.tgt) {
        const want = Math.atan2(s.tgt.y - s.y, s.tgt.x - s.x);
        const da = ((want - s.rot + Math.PI * 3) % TAU) - Math.PI;
        s.rot += Math.max(-8 * dt, Math.min(8 * dt, da));
        s.vx = Math.cos(s.rot) * s.sp; s.vy = Math.sin(s.rot) * s.sp;
      }
    }
    if (s.orb) {
      const o = s.orb, a = o.a0 + o.dir * TAU * (o.loops || 1) * Math.min(1, (s.ot += dt) / o.T);
      s.x = o.cx + Math.cos(a) * o.r; s.y = o.cy + Math.sin(a) * o.r; s.rot += dt * 18;
    } else { s.x += s.vx * dt; s.y += s.vy * dt; }
    if ((s.life -= dt) <= 0 || (!s.orb && (s.x < -30 || s.y < -30 || s.x > W + 30 || s.y > H + 30))) { s.life = 0; continue; }
    outer: for (let cy = gy(s.y - 60), y1 = gy(s.y + 60); cy <= y1; cy++)
      for (let cx = gx(s.x - 60), x1 = gx(s.x + 60); cx <= x1; cx++)
        for (const e of grid[cy * GW + cx]) { collide(s, e); if (s.life <= 0) break outer; }
  }
  keep(S.projs, s => s.life > 0);

  for (const tr of S.traps) {
    if (tr.fly > 0) { tr.fly -= dt; continue; }
    near(tr.x, tr.y, 40, e => {
      if (tr.left <= 0 || !e.alive || e.phase > 0 || (e.x - tr.x) ** 2 + (e.y - tr.y) ** 2 > (16 + BT[e.t].r) ** 2) return;
      if (tr.k === 'bombe') { explode(tr.x, tr.y, 75, 4, 'explo', null, 1, 50); tr.left = 0; return; }
      if (tr.hits.has(e.id)) return;
      tr.hits.add(e.id);
      if (tr.k === 'colle') { if (!BT[e.t].blimp) { applyGlue(e, 5, .4, 0, false, null); tr.left--; } return; }
      if (hit(e, tr.dmg, tr.kind, tr.src)) tr.left--;
    });
    if (tr.left <= 0 && tr.boom) explode(tr.x, tr.y, 50, 3, 'explo', tr.src, 1, 30);
  }
  keep(S.traps, t => t.left > 0);
  keep(S.enemies, e => e.alive);

  for (const p of S.parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= .96; p.vy *= .96; p.t -= dt; }
  keep(S.parts, p => p.t > 0);
  for (const f of S.fx) f.t -= dt;
  keep(S.fx, f => f.t > 0);
  for (const f of S.floats) { f.y -= 28 * dt; f.t -= dt; }
  keep(S.floats, f => f.t > 0);
  if (S.running && !S.queue.length && !S.enemies.length) endWave();
}
function collide(s: Shot, e: Enemy) {
  if (s.life <= 0 || !e.alive || s.hits?.has(e.id) || e.phase > 0) return;
  const rr = BT[e.t].r + s.rad;
  if ((e.x - s.x) ** 2 + (e.y - s.y) ** 2 > rr * rr) return;
  if (s.pierce > 1) (s.hits ??= new Set()).add(e.id);
  if (s.glue) {
    const g = s.glue;
    applyGlue(e, g.glueT, g.glueF, g.acid, g.glueBlimp, g);
    if (--s.pierce <= 0) s.life = 0;
    fx({ k: 'splat', x: e.x, y: e.y, t: .3 });
    return;
  }
  if (s.blast) {
    if (s.kind !== 'explo') hit(e, s.dmg, s.kind, s.src, s.bm);
    explode(s.x, s.y, s.blast, s.bdmg, 'explo', s.src, s.bm);
    for (let i = 0; i < s.frags; i++) shoot({ x: s.x, y: s.y, ang: i * TAU / s.frags, speed: 380, life: .25, pierce: 1, dmg: 1, kind: 'sharp', src: s.src, spr: 'spike' });
    s.life = 0; return;
  }
  const ok = hit(e, s.dmg, s.kind, s.src, s.bm);
  if (ok && e.alive && s.winch && BT[e.t].blimp && !BT[e.t].boss) { e.slowT = 3; e.slowF = .5; }
  if (ok && e.alive && s.slow) { e.slowT = 2; e.slowF = BT[e.t].blimp ? Math.max(s.slow + .3, .6) : s.slow; }
  if (s.shatter && s.frags) {
    for (let i = 0; i < s.frags; i++) shoot({ x: s.x, y: s.y, ang: s.rot + (i - 2) * .5, speed: 380, life: .25, pierce: 1, dmg: 1, kind: s.kind, src: s.src, spr: 'ice', slow: s.slow });
    s.frags = 0;
  }
  if (!ok || --s.pierce <= 0) s.life = 0; // une pointe rebondit sur le blindage
}

// ---------- Placement ----------
export function canPlace(x: number, y: number, k?: string) {
  if (x < 18 || y < 18 || x > W - 18 || y > H - 18) return false;
  if (!terrainOk(S.m, x, y, k)) return false;
  if (pathDist(S.m, x, y) < 40) return false;
  if (S.m.decorObjs!.some(d => Math.hypot(d.x - x, d.y - y) < d.r + 14)) return false;
  if (S.MD.resources && k && !canPlaceRes(S, k, x, y)) return false;
  return S.towers.every(t => Math.hypot(t.x - x, t.y - y) > 34);
}
const onPath = (x: number, y: number) => pathDist(S.m, x, y) < 20 && x > 0 && y > 0 && x < W && y < H;
export function toggleWireTool(fromId?: number) {
  if (!active || !S.MD.resources || !S.res) return;
  if (fromId !== undefined) {
    ui.placing = 'wire';
    S.res.wiringFrom = fromId;
  } else {
    ui.placing = ui.placing === 'wire' ? null : 'wire';
    S.res.wiringFrom = null;
  }
  play('click'); sync(); touch();
}
export function disconnectTower(t: Tower) {
  if (!active || !S.res) return;
  removeLinksOf(S, t.id);
  play('click'); sync(); touch();
}
export function toggleOverclock() {
  if (!active || !S.res) return;
  S.res.overclock = !S.res.overclock;
  play('click'); sync();
}
export function towerLinksCount(t: Tower): number {
  return S.res ? S.res.links.filter(l => l.a === t.id || l.b === t.id).length : 0;
}
export function selectPlace(k: string | null) {
  pv = null;
  if (active && S.res) S.res.wiringFrom = null;
  if (!active || S.over || !k) { ui.placing = null; sync(); return; }
  if (k === 'wire') return toggleWireTool();
  const trap = k.startsWith('trap:'), cost = trap ? TRAPS[k.slice(5)].cost : TOWERS[k].cost;
  if (S.money < priceOf(cost) || (!trap && !towerOk(k))) { play('error'); return; }
  ui.placing = ui.placing === k ? null : k; selected = null; play('click'); sync(); touch();
}
export function placeTower(k: string, x: number, y: number): Tower | null {
  const c = priceOf(TOWERS[k].cost);
  if (S.money < c || !canPlace(x, y, k)) return null;
  S.money -= c;
  const t = makeTower(k, x, y); t.spent = c; S.towers.push(t);
  profile.stats.towers++;
  play('place'); fx({ k: 'ring', x, y, r: 26, t: .3, c: '#fff' });
  return t;
}
export function placeTrap(k: Trap['k'], x: number, y: number) {
  const c = priceOf(TRAPS[k].cost);
  if (S.money < c || !onPath(x, y)) return false;
  S.money -= c;
  S.traps.push({ k, x, y, left: k === 'clous' ? 20 : k === 'colle' ? 30 : 1, hits: new Set(), dmg: 1, kind: 'sharp', src: null, boom: false, x0: x, y0: y, fly: 0, F: 1 });
  play('place');
  return true;
}

// ---------- IA (débloquée par le succès secret « konami », logique dans bot.ts) ----------
let bot = false;
export function toggleBot() {
  if (!active || !profile.ach.konami) return;
  bot = ui.bot = !bot; play('click');
  if (bot && !S.auto) toggleAuto();
}

// Code Konami : ↑ ↑ ↓ ↓ ← → ← → B A, n'importe où dans le jeu.
const KONAMI = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a'];
let kIdx = 0;
function onKonami(e: KeyboardEvent) {
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  kIdx = k === KONAMI[kIdx] ? kIdx + 1 : k === KONAMI[0] ? 1 : 0;
  if (kIdx < KONAMI.length) return;
  kIdx = 0; ui.placing = null;
  if (profile.ach.konami) { toast('Code déjà trouvé', "L'IA t'attend dans la barre de contrôle.", 'sparkles'); return; }
  profile.ach.konami = Date.now(); profile.xp += 100;
  toast('Succès secret : Code Konami', "IA débloquée : bouton « IA » en partie (+100 XP)", 'sparkles'); play('win', .7);
  saveProfile(); ui.shop++;
}

// Mode développeur : taper « devmode » débloque le Turbo (simulation à plein régime, sans affichage).
const DEV = 'devmode';
let dIdx = 0;
function onDevmode(e: KeyboardEvent) {
  if (e.key.length !== 1) return;
  const k = e.key.toLowerCase();
  dIdx = k === DEV[dIdx] ? dIdx + 1 : k === DEV[0] ? 1 : 0;
  if (dIdx < DEV.length) return;
  dIdx = 0; ui.placing = null; // les lettres ont pu armer des raccourcis de tours
  if (profile.ach.devmode) { toast('Mode développeur', 'Le bouton Turbo est déjà dans la barre de contrôle.', 'sparkles'); return; }
  profile.ach.devmode = Date.now(); profile.xp += 100;
  toast('Succès secret : Mode développeur', 'Turbo débloqué : bouton « Turbo » en partie (+100 XP)', 'sparkles'); play('win', .7);
  saveProfile(); ui.shop++;
}
export function toggleTurbo() {
  if (!active || !profile.ach.devmode) return;
  ui.turbo = !ui.turbo; play('click');
}

// Au doigt, rien ne survole : une première touche montre la tour et sa portée, une seconde au même endroit la pose.
let pv: { x: number; y: number } | null = null;
function clickBoard(x: number, y: number, shift: boolean) {
  if (S.aim) { S.aim.tx = x; S.aim.ty = y; S.aim = null; play('click'); return; }
  const placing = ui.placing;
  if (placing === 'wire' && S.res) {
    const hitT = S.towers.find(t => Math.hypot(t.x - x, t.y - y) < 28);
    if (!hitT) {
      if (S.res.wiringFrom !== null) S.res.wiringFrom = null;
      else ui.placing = null;
      sync(); touch(); return;
    }
    if (S.res.wiringFrom === null) {
      S.res.wiringFrom = hitT.id; play('click'); sync(); touch(); return;
    }
    const src = S.towers.find(t => t.id === S.res!.wiringFrom);
    if (src && src.id !== hitT.id) {
      const res = toggleLink(S, src, hitT);
      if (res === 'added' || res === 'removed') {
        play(res === 'added' ? 'place' : 'click');
        S.res.wiringFrom = shift ? hitT.id : null;
      } else {
        play('error');
        floatTxt(hitT.x, hitT.y - 24, res === 'far' ? 'Trop loin !' : 'Incompatible', '#ff5a5a', 1.1);
      }
    } else {
      S.res.wiringFrom = null;
    }
    sync(); touch(); return;
  }
  if (placing && touchUI && (!pv || Math.hypot(pv.x - x, pv.y - y) > 22)) {
    pv = { x, y }; Object.assign(mouse, pv, { in: true }); play('click'); return;
  }
  pv = null;
  if (placing?.startsWith('trap:')) {
    const k = placing.slice(5) as Trap['k'];
    if (placeTrap(k, x, y)) { if (!shift || S.money < priceOf(TRAPS[k].cost)) ui.placing = null; } else play('error');
  } else if (placing) {
    const t = placeTower(placing, x, y);
    if (t) { if (!shift || S.money < priceOf(TOWERS[placing].cost)) { ui.placing = null; selected = t; } }
    else play('error');
  } else {
    selected = S.towers.find(t => Math.hypot(t.x - x, t.y - y) < 24) || S.towers.find(t => t.mode === 'plane' && Math.hypot(t.px - x, t.py - y) < 26) || null;
    if (selected) play('click');
  }
  sync(); touch();
}

// ---------- Rendu de la partie ----------
let sorted: Tower[] = [], sortedN = -1, sortedOf: Tower[] | null = null; // tours triées de haut en bas, retriées quand la liste change
const blimpsDraw: Enemy[] = [];
function draw(now: number) {
  const tm = now / 1000, g = ctx, shaking = shake > .4;
  if (shaking) { g.save(); g.translate((Math.random() - .5) * shake, (Math.random() - .5) * shake); shake *= .86; } else shake = 0;
  g.drawImage(S.bg, 0, 0);
  if (S.MD.resources) drawDeposits(g, S, tm, ui.placing);
  for (const tr of S.traps) {
    g.save();
    if (tr.fly > 0) { const q = 1 - tr.fly / tr.F; g.translate((tr.x0 - tr.x) * (1 - q), (tr.y0 - tr.y) * (1 - q) - Math.sin(q * Math.PI) * 40); }
    if (tr.k === 'clous') {
      g.fillStyle = '#555';
      for (let i = 0; i < 9; i++) { const a = i * 2.4; g.beginPath(); g.arc(tr.x + Math.cos(a) * 9 * (i % 3) / 2, tr.y + Math.sin(a) * 9 * (i % 3) / 2, 2.6, 0, TAU); g.fill(); }
      g.fillStyle = '#ddd'; for (let i = 0; i < tr.left; i += 4) g.fillRect(tr.x - 9 + i, tr.y + 13, 2, 2);
    } else if (tr.k === 'colle') {
      g.fillStyle = 'rgba(120,220,60,.7)'; g.beginPath(); g.ellipse(tr.x, tr.y, 18, 11, .3, 0, TAU); g.fill();
    } else {
      g.fillStyle = '#333'; g.beginPath(); g.arc(tr.x, tr.y, 10, 0, TAU); g.fill();
      g.fillStyle = Math.sin(tm * 8) > 0 ? '#ff3b3b' : '#7a1d1d'; g.beginPath(); g.arc(tr.x, tr.y, 3.5, 0, TAU); g.fill();
    }
    g.restore();
  }
  const s = selected;
  if (s && eRange(s) > 0 && eRange(s) < 2000) {
    g.beginPath(); g.arc(s.x, s.y, eRange(s), 0, TAU);
    g.fillStyle = s.mode === 'support' ? 'rgba(120,255,120,.1)' : 'rgba(255,255,255,.12)'; g.fill();
    g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 1.5; g.stroke();
  }
  if (sortedN !== S.towers.length || sortedOf !== S.towers) { sortedN = S.towers.length; sortedOf = S.towers; sorted = [...S.towers].sort((a, b) => a.y - b.y); }
  for (const t of sorted) drawTower(g, t, t.x, t.y, tm, t === s);
  blimpsDraw.length = 0;
  for (const e of S.enemies) {
    const B = BT[e.t];
    if (B.blimp) { blimpsDraw.push(e); continue; }
    if (e.phase > 0) g.globalAlpha = .3;
    const c = bubbleSprite(e.t, e.camo, !!e.rg);
    g.drawImage(c, e.x - c.width / 2, e.y - c.height / 2 + 2);
    g.globalAlpha = 1;
    if (e.fort) { g.strokeStyle = '#d7dde3'; g.lineWidth = 3; g.beginPath(); g.ellipse(e.x, e.y, B.r + 2, B.r * 1.15 + 2, 0, 0, TAU); g.stroke(); }
    if (e.t === 'ceramic' && e.hp < e.maxHp) {
      g.strokeStyle = 'rgba(40,20,5,.8)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(e.x - 6, e.y - 8); g.lineTo(e.x, e.y - 1); g.lineTo(e.x - 3, e.y + 6);
      if (e.hp < e.maxHp / 2) { g.moveTo(e.x, e.y - 1); g.lineTo(e.x + 7, e.y + 2); }
      g.stroke();
    }
    if (e.frz > 0) { g.fillStyle = 'rgba(190,240,255,.55)'; g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.beginPath(); g.rect(e.x - B.r - 2, e.y - B.r * 1.2 - 2, B.r * 2 + 4, B.r * 2.4 + 4); g.fill(); g.stroke(); }
    else if (e.slowT > 0) { g.strokeStyle = 'rgba(170,230,255,.9)'; g.lineWidth = 2; g.beginPath(); g.arc(e.x, e.y, B.r + 3, 0, TAU); g.stroke(); }
    if (e.glueT > 0) { g.fillStyle = e.acid ? 'rgba(170,240,40,.6)' : 'rgba(120,220,60,.55)'; g.beginPath(); g.arc(e.x - 3, e.y + 3, B.r * .6, 0, TAU); g.arc(e.x + 4, e.y - 2, B.r * .45, 0, TAU); g.fill(); }
    if (e.burnT > 0) spr(g, 296, e.x + 4, e.y - B.r, 0, .3);
    if (e.stunT > 0) { g.fillStyle = '#ffe066'; for (let i = 0; i < 3; i++) { const a = tm * 6 + i * 2.1; g.beginPath(); g.arc(e.x + Math.cos(a) * 10, e.y - B.r - 6 + Math.sin(a) * 3, 2, 0, TAU); g.fill(); } }
  }
  for (const e of blimpsDraw) {
    const B = BT[e.t], c = blimpSprite(e.t);
    g.save(); g.translate(e.x, e.y); g.rotate(e.a);
    g.drawImage(c, -c.width / 2 - B.r * .12, -c.height / 2);
    if (e.fort) { g.strokeStyle = '#d7dde3'; g.lineWidth = 4; g.beginPath(); g.ellipse(0, 0, B.r * 1.25, B.r * .65, 0, 0, TAU); g.stroke(); }
    if (e.glueT > 0) { g.fillStyle = 'rgba(120,220,60,.45)'; g.beginPath(); g.ellipse(0, 0, B.r, B.r * .5, 0, 0, TAU); g.fill(); }
    if (e.frz > 0 || e.slowT > 0) { g.fillStyle = 'rgba(190,240,255,.35)'; g.beginPath(); g.ellipse(0, 0, B.r * 1.2, B.r * .6, 0, 0, TAU); g.fill(); }
    if (e.shield > 0) { g.strokeStyle = `rgba(120,240,255,${.6 + .3 * Math.sin(tm * 12)})`; g.lineWidth = 5; g.beginPath(); g.ellipse(0, 0, B.r * 1.5, B.r * .95, 0, 0, TAU); g.stroke(); }
    g.restore();
    if (!B.boss) {
      const w = B.r * 1.6;
      g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(e.x - w / 2 - 1, e.y - B.r - 13, w + 2, 7);
      g.fillStyle = e.hp / e.maxHp > .5 ? '#5ee05e' : e.hp / e.maxHp > .25 ? '#f2d03b' : '#ff4b4b';
      g.fillRect(e.x - w / 2, e.y - B.r - 12, w * e.hp / e.maxHp, 5);
    }
  }
  for (const p of S.projs) drawShot(g, p);
  for (const t of S.towers) {
    if (t.mode === 'plane') drawPlane(g, t);
    if (t.droneList) for (const d of t.droneList) {
      g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(d.x + 6, d.y + 8, 7, 4, 0, 0, TAU); g.fill();
      g.fillStyle = t.dmg > 3 ? '#c94a2a' : '#f2c12e'; g.strokeStyle = '#3a2a00'; g.lineWidth = 1.5;
      g.beginPath(); g.arc(d.x, d.y, 6, 0, TAU); g.fill(); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,.7)'; g.beginPath(); g.moveTo(d.x - 9, d.y - 5); g.lineTo(d.x + 9, d.y - 5); g.stroke();
    }
    if (t.beamT && t.beamT > 0 && t.beams) for (const [bx, by] of t.beams) {
      const w = 3 + (t.heat || 0) * 2;
      g.strokeStyle = 'rgba(255,50,120,.35)'; g.lineWidth = w * 2.5; g.beginPath(); g.moveTo(t.x, t.y); g.lineTo(bx, by); g.stroke();
      g.strokeStyle = '#ffd6e6'; g.lineWidth = w * .6; g.stroke();
    }
  }
  const aimT = S.aim || (s?.mode === 'mortar' ? s : null);
  if (aimT) {
    const ax = S.aim ? mouse.x : aimT.tx ?? -99, ay = S.aim ? mouse.y : aimT.ty ?? -99;
    g.strokeStyle = '#ff4040'; g.lineWidth = 2.5;
    g.beginPath(); g.arc(ax, ay, 16, 0, TAU); g.moveTo(ax - 24, ay); g.lineTo(ax + 24, ay); g.moveTo(ax, ay - 24); g.lineTo(ax, ay + 24); g.stroke();
  }
  drawFx(g);
  if (S.MD.resources) drawResOverlay(g, S, tm, mouse, ui.placing, s);
  for (const p of S.parts) { g.globalAlpha = Math.min(1, p.t * 3); g.fillStyle = p.c; const z = p.sz || 4; g.fillRect(p.x - z / 2, p.y - z / 2, z, z); }
  g.globalAlpha = 1;
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  let lastBig: boolean | undefined;
  for (const f of S.floats) {
    g.globalAlpha = Math.min(1, f.t * 2);
    if (f.big !== lastBig) { lastBig = f.big; g.font = `800 ${f.big ? 26 : 16}px system-ui`; }
    g.lineWidth = 4; g.strokeStyle = 'rgba(0,0,0,.75)'; g.strokeText(f.txt, f.x, f.y); g.fillStyle = f.c; g.fillText(f.txt, f.x, f.y);
  }
  g.globalAlpha = 1;
  const placing = ui.placing;
  if (mouse.in && placing && placing !== 'wire') {
    if (placing.startsWith('trap:')) {
      const ok = onPath(mouse.x, mouse.y);
      g.globalAlpha = .7; g.fillStyle = ok ? '#fff' : '#f33'; g.beginPath(); g.arc(mouse.x, mouse.y, 12, 0, TAU); g.fill(); g.globalAlpha = 1;
    } else {
      const ok = canPlace(mouse.x, mouse.y, placing), ghost = ghostTower(placing, mouse.x, mouse.y), need = TOWERS[placing].terrain;
      if (need) { // montre où la tour peut aller
        g.strokeStyle = `rgba(255,240,120,${.55 + .3 * Math.sin(tm * 6)})`; g.lineWidth = 3; g.setLineDash([8, 6]);
        for (const z of S.m.zones) if (z.k === need) for (const [zx, zy, zr] of z.c) { g.beginPath(); g.arc(zx, zy, zr, 0, TAU); g.stroke(); }
        g.setLineDash([]);
      }
      if (ghost.range > 0 && ghost.range < 2000) {
        g.beginPath(); g.arc(mouse.x, mouse.y, eRange(ghost), 0, TAU);
        g.fillStyle = ok ? 'rgba(255,255,255,.15)' : 'rgba(255,0,0,.2)'; g.fill();
        g.strokeStyle = ok ? 'rgba(255,255,255,.5)' : 'rgba(255,60,60,.6)'; g.stroke();
      }
      if (placing === 'avion') {
        g.strokeStyle = 'rgba(255,255,255,.35)'; g.setLineDash([6, 6]); g.beginPath();
        for (let a = 0; a <= TAU + .01; a += .1) g.lineTo(mouse.x + 150 * Math.sin(a), mouse.y + 80 * Math.sin(2 * a));
        g.stroke(); g.setLineDash([]);
      }
      g.globalAlpha = ok ? .8 : .4; drawTower(g, ghost, mouse.x, mouse.y, tm); g.globalAlpha = 1;
    }
  }
  if (S.banner && (S.banner.t -= 1 / 60) > 0) {
    g.globalAlpha = Math.min(1, S.banner.t * 2); g.font = '900 44px system-ui';
    const bw = g.measureText(S.banner.txt).width; if (bw > W - 60) g.font = `900 ${Math.floor(44 * (W - 60) / bw)}px system-ui`;
    g.lineWidth = 7; g.strokeStyle = '#2a1a00'; g.strokeText(S.banner.txt, W / 2, ui.boss ? 110 : 70); g.fillStyle = '#ffd84a'; g.fillText(S.banner.txt, W / 2, ui.boss ? 110 : 70);
    g.globalAlpha = 1;
  }
  if (shaking) g.restore();
  const fl = OPT.calm ? .3 : 1; // flashs plein écran atténués en mode calme
  if (S.flash > 0) { g.fillStyle = `rgba(255,0,0,${S.flash * .35 * fl})`; g.fillRect(0, 0, W, H); S.flash -= 1 / 60; }
  if (S.flash < 0) { g.fillStyle = `rgba(180,240,255,${-S.flash * .5 * fl})`; g.fillRect(0, 0, W, H); S.flash = Math.min(0, S.flash + 1 / 60); }
  if (S.cmdT > 0) { g.strokeStyle = `rgba(255,220,60,${.4 + .2 * Math.sin(tm * 8)})`; g.lineWidth = 8; g.strokeRect(4, 4, W - 8, H - 8); }
  if (S.paused && !S.over) { g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, 0, W, H); }
}
function drawShot(g: CanvasRenderingContext2D, s: Shot) {
  const k = s.spr;
  if (typeof k === 'number') { spr(g, k, s.x, s.y, s.rot + Math.PI / 2, k >= 252 && k <= 253 ? .55 : .5); return; }
  if (k === 'fire') { spr(g, 297, s.x, s.y, s.rot + Math.PI / 2, .35); return; }
  const c = shotSprite(k, s.kind), hw = c.width / 2, hh = c.height / 2;
  if (!s.rot || k === 'glue') { g.drawImage(c, s.x - hw, s.y - hh); return; }
  g.save(); g.translate(s.x, s.y); g.rotate(s.rot); g.drawImage(c, -hw, -hh); g.restore();
}
function drawFx(g: CanvasRenderingContext2D) {
  for (const f of S.fx) {
    const p = 1 - f.t / f.T;
    g.globalAlpha = Math.max(0, 1 - p);
    if (f.k === 'boom') {
      drawImg(g, 'smoke', f.x, f.y, f.r * (1.2 + 1.1 * p), f.x);
      const bk = p < .33 ? 'boom3' : p < .66 ? 'boom2' : 'boom1';
      if (!drawImg(g, bk, f.x, f.y, f.r * (1.1 + .8 * p), f.x)) spr(g, 21, f.x, f.y, f.x, f.r / 26 * (.6 + .7 * p));
      if (p < .55) drawImg(g, 'fire', f.x, f.y, f.r * (1.3 - .4 * p), f.y, true);
    } else if (f.k === 'pop') {
      if (!drawImg(g, 'star', f.x, f.y, (f.r + 6 + p * 8) * 2.2, f.x + p * 2, true)) {
        g.fillStyle = '#fff'; g.beginPath();
        for (let i = 0; i < 16; i++) { const a = i * TAU / 16, rr = (i % 2 ? .5 : 1) * (f.r + 4 + p * 6); g.lineTo(f.x + Math.cos(a) * rr, f.y + Math.sin(a) * rr); }
        g.fill();
      }
    } else if (f.k === 'ring') {
      g.beginPath(); g.arc(f.x, f.y, f.r * (.4 + .6 * p), 0, TAU);
      if (f.fill) { g.fillStyle = f.fill; g.fill(); drawImg(g, 'magic', f.x, f.y, f.r * (.9 + 1.1 * p), p * 1.5, true); }
      g.strokeStyle = f.c; g.lineWidth = 3; g.stroke();
    } else if (f.k === 'line') {
      g.strokeStyle = f.c; g.lineWidth = 2.5; g.beginPath(); g.moveTo(f.x, f.y); g.lineTo(f.x2, f.y2); g.stroke();
    } else if (f.k === 'zap') {
      for (const [w, c] of [[5, 'rgba(80,160,255,.6)'], [2, '#eaf6ff']] as const) {
        g.strokeStyle = c; g.lineWidth = w; g.beginPath();
        f.pts.forEach((q, i) => {
          if (!i) { g.moveTo(q[0], q[1]); return; }
          const o = f.pts[i - 1];
          g.lineTo((o[0] + q[0]) / 2 + (Math.random() - .5) * 14, (o[1] + q[1]) / 2 + (Math.random() - .5) * 14); g.lineTo(q[0], q[1]);
        });
        g.stroke();
      }
    } else if (f.k === 'beam') {
      g.fillStyle = 'rgba(255,240,150,.7)'; g.fillRect(f.x - 10 * (1 - p), 0, 20 * (1 - p), f.y);
      drawImg(g, 'glow', f.x, f.y, 70 + 30 * p, 0, true);
      if (!drawImg(g, 'fire', f.x, f.y, 90 + 40 * p, p * 3, true)) spr(g, 21, f.x, f.y, 0, 2 + p);
    } else if (f.k === 'shell') {
      g.globalAlpha = 1;
      const x = f.x0 + (f.x1 - f.x0) * p, y = f.y0 + (f.y1 - f.y0) * p;
      g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(x, y, 6, 3, 0, 0, TAU); g.fill();
      if (!drawImg(g, 'cannonball', x, y - Math.sin(p * Math.PI) * 140, 22 + Math.sin(p * Math.PI) * 16)) spr(g, 275, x, y - Math.sin(p * Math.PI) * 140, 0, .5 + Math.sin(p * Math.PI) * .4);
    } else if (f.k === 'spark') {
      if (!drawImg(g, 'spark', f.x, f.y, 32 + p * 16, f.x, true)) {
        g.strokeStyle = '#fff6b0'; g.lineWidth = 2;
        for (let i = 0; i < 4; i++) { const a = i * 1.57 + .7; g.beginPath(); g.moveTo(f.x, f.y); g.lineTo(f.x + Math.cos(a) * 10, f.y + Math.sin(a) * 10); g.stroke(); }
      }
    } else if (f.k === 'splat') { g.fillStyle = '#7ad84a'; g.beginPath(); g.arc(f.x, f.y, 8 + p * 8, 0, TAU); g.fill(); }
  }
  g.globalAlpha = 1;
}

// ---------- Menus ----------
export function showMenu(kind: MenuKind) {
  ui.menu = kind;
  if (active) { S.paused = true; ui.paused = true; }
  if (kind === 'main') { music('title'); active = false; ui.active = false; selected = null; ui.placing = null; ui.boss = null; ui.paused = false; }
}
// Tant qu'un bonus de vague attend d'être choisi, fermer un menu ramène au choix.
export function hideMenu() { ui.menu = active && S.pick ? 'perk' : null; if (active) { S.paused = !!ui.menu; ui.paused = S.paused; } }
export const openPause = () => { if (active && !S.over) showMenu('pause'); };

// ---------- Entrées et boucle ----------
function canvasPos(ev: MouseEvent) { const r = cv.getBoundingClientRect(); return { x: (ev.clientX - r.left) * W / r.width, y: (ev.clientY - r.top) * H / r.height }; }
function onKey(e: KeyboardEvent) {
  if ((e.target as HTMLElement).tagName === 'INPUT' || !active) return;
  if (e.key === 'p' || e.key === 'P') {
    if (S.over || ui.menu) return;
    e.preventDefault();
    toggleTacticalPause();
    return;
  }
  if (e.key === 'Escape') {
    if (S.over) return;
    if (ui.menu) hideMenu();
    else if (ui.placing || selected || S.aim || S.res?.wiringFrom != null) { ui.placing = null; selected = null; S.aim = null; if (S.res) S.res.wiringFrom = null; sync(); touch(); }
    else showMenu('pause');
    return;
  }
  if (ui.menu === 'perk') return choosePerk(+e.key - 1);
  if (ui.menu || S.over) return;
  if (e.code === 'F2') { e.preventDefault(); toggleLive(); return; }
  if (e.key === ' ') {
    e.preventDefault();
    if (S.paused) { S.paused = false; ui.paused = false; play('click'); sync(); return; }
    if (!S.running) startWave(); else cycleSpeed(); return;
  }
  const ai = ABKEYS.indexOf(e.code);
  if (ai >= 0) { const g = abilityGroups()[ai]; if (g) useAbilityGroup(g.k); return; }
  if (e.key === ',' || e.key === '?') return buyUpgrade(selected, 0);
  if (e.key === '.' || e.key === ';') return buyUpgrade(selected, 1);
  if ((e.key === 'Delete' || e.key === 'Backspace') && selected) { e.preventDefault(); return sell(selected); }
  if (e.key === 'Tab' && selected) { e.preventDefault(); cyclePrio(selected); return; }
  const i = HOTKEYS.indexOf(e.code);
  if (i >= 0 && TOWER_KEYS[i]) selectPlace(TOWER_KEYS[i]);
}

let last = performance.now(), uiClock = 0, achClock = 0, fpsLast = last;
function loop(now: number) {
  const dt = Math.min(1 / 30, (now - last) / 1000); last = now;
  if (active) {
    if (S.over || ui.menu) ui.turbo = false;
    quiet = hush.on = ui.turbo && !S.paused;
    if (quiet) {
      // Turbo : pas fixes de 1/30 s pendant ~12 ms par image, aucun rendu (le canvas reste figé)
      const t0 = performance.now();
      while (!S.over && performance.now() - t0 < 12) update(1 / 30);
    } else {
      if (!S.paused && !S.over) for (let i = 0; i < S.speed && !S.over; i++) update(dt);
      draw(now);
    }
    if (S.money !== ui.money || S.lives !== ui.lives) sync();
    if ((uiClock += dt) > .15) { uiClock = 0; ui.tick++; }
    frames++; if ((fpsT += (now - fpsLast) / 1000) >= 1) { fps = Math.round(frames / fpsT); frames = 0; fpsT = 0; } fpsLast = now;
    if ((achClock += dt) > 1) { achClock = 0; profile.stats.maxMoney = Math.max(profile.stats.maxMoney, S.money); checkAchievements(); }
  } else {
    const th = MAPS[ui.mapSel].thumb;
    if (th) ctx.drawImage(th, 0, 0);
  }
  requestAnimationFrame(loop);
}

// Branche le moteur sur le canvas ; appelé une fois par App.svelte.
export function attach(canvas: HTMLCanvasElement) {
  cv = canvas; ctx = canvas.getContext('2d', { alpha: false }) ?? ctx2d(canvas); // opaque : le GPU n'a pas à mélanger avec la page
  cv.addEventListener('pointerdown', ev => { const t = ev.pointerType === 'touch'; if (t !== touchUI) { touchUI = t; hint(); } });
  cv.addEventListener('pointermove', ev => { Object.assign(mouse, canvasPos(ev)); mouse.in = true; });
  cv.addEventListener('pointerleave', ev => { if (ev.pointerType !== 'touch') mouse.in = false; }); // au doigt, l'aperçu reste après la touche
  cv.addEventListener('contextmenu', ev => { ev.preventDefault(); ui.placing = null; selected = null; if (active) { S.aim = null; if (S.res) S.res.wiringFrom = null; sync(); } touch(); });
  cv.addEventListener('click', ev => { if (active && !S.over && !ui.menu) { const p = canvasPos(ev); clickBoard(p.x, p.y, ev.shiftKey); } });

  let bgWorker: Worker | null = null;
  try {
    const b = new Blob([`let t=null;self.onmessage=e=>{if(e.data==='start'){if(!t)t=setInterval(()=>self.postMessage('t'),33);}else if(t){clearInterval(t);t=null;}};`], { type: 'application/javascript' });
    bgWorker = new Worker(URL.createObjectURL(b));
    bgWorker.onmessage = () => {
      if (typeof document !== 'undefined' && document.hidden && !OPT.autopause && active && !S.paused && !S.over) {
        for (let i = 0; i < S.speed && !S.over; i++) update(1 / 30);
      }
    };
  } catch { /* sans worker */ }

  const onVisibility = () => {
    if (typeof document === 'undefined') return;
    if (document.hidden) {
      if (OPT.autopause && active && !S.over && !ui.menu && !ui.turbo) {
        showMenu('pause');
      } else if (!OPT.autopause && active && !S.paused && !S.over) {
        bgWorker?.postMessage('start');
      }
    } else {
      bgWorker?.postMessage('stop');
      last = performance.now();
    }
  };
  document.addEventListener('visibilitychange', onVisibility);
  addEventListener('blur', () => { if (OPT.autopause && active && !S.over && !ui.menu && !ui.turbo) showMenu('pause'); });
  addEventListener('keydown', onKey);
  addEventListener('keydown', onKonami);
  addEventListener('keydown', onDevmode);
  const boot = () => {
    for (const m of MAPS) m.thumb = buildBg(m);
    showMenu('main');
    requestAnimationFrame(loop);
  };
  if (SHEET.complete && SHEET.naturalWidth) boot();
  else { SHEET.onload = boot; SHEET.onerror = () => { ui.menu = 'loading'; }; }
}
export { AUD };

// ---------- Accès de test (exposé uniquement avec ?debug, voir main.ts) ----------
export const debug = {
  step(dt: number) { if (active && !S.over) update(dt); },
  place(type: string, x: number, y: number) { const t = makeTower(type, x, y); t.spent = 100; S.towers.push(t); return t; },
  ability: (t: Tower) => useAbility(t),
  draw: () => draw(performance.now()),
  select(t: Tower | null) { selected = t; touch(); },
};
