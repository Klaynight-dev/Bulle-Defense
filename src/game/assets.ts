// Sprites (planche Kenney, tuiles 64 px sur 23 colonnes) et sons.
export const SHEET = new Image();
SHEET.src = 'assets/img/tilesheet.png';

const tileXY = (n: number) => [((n - 1) % 23) * 64, Math.floor((n - 1) / 23) * 64];
export function mkCanvas(w: number, h: number) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
export const ctx2d = (c: HTMLCanvasElement) => c.getContext('2d')!;

const tileCache: Record<string, HTMLCanvasElement> = {}, plain: HTMLCanvasElement[] = []; // plain : tuiles sans teinte, par numéro (évite de fabriquer une clé texte à chaque dessin)
// Tuile seule (éventuellement teintée) dans un canvas 64x64, réutilisable par drawImage et createPattern.
export function tile(n: number, tint?: string, a = .5) {
  if (!tint && plain[n]) return plain[n];
  const key = n + (tint || '');
  if (tileCache[key]) return tileCache[key];
  const c = mkCanvas(64, 64), g = ctx2d(c), [sx, sy] = tileXY(n);
  g.drawImage(SHEET, sx, sy, 64, 64, 0, 0, 64, 64);
  if (tint) { g.globalCompositeOperation = 'source-atop'; g.globalAlpha = a; g.fillStyle = tint; g.fillRect(0, 0, 64, 64); }
  return tileCache[key] = tint ? c : plain[n] = c;
}
export function spr(g: CanvasRenderingContext2D, n: number, x: number, y: number, ang = 0, s = 1, tint?: string) {
  const c = tile(n, tint), d = 64 * s, h = 32 * s;
  if (!ang) { g.drawImage(c, x - h, y - h, d, d); return; }
  g.save(); g.translate(x, y); g.rotate(ang);
  g.drawImage(c, -h, -h, d, d);
  g.restore();
}

const EXTRA: Record<string, string> = {
  smoke: 'assets/fx/smoke_04.png', fire: 'assets/fx/fire_01.png', star: 'assets/fx/star_08.png',
  glow: 'assets/fx/circle_05.png', spark: 'assets/fx/spark_04.png', magic: 'assets/fx/magic_03.png',
  cannonball: 'assets/pirate/cannonBall.png',
  rts01: 'assets/rts/s01.png', rts02: 'assets/rts/s02.png', rts03: 'assets/rts/s03.png', rts05: 'assets/rts/s05.png', rts06: 'assets/rts/s06.png', rts07: 'assets/rts/s07.png', rts10: 'assets/rts/s10.png', rts11: 'assets/rts/s11.png', rts12: 'assets/rts/s12.png', rts14: 'assets/rts/s14.png', rts15: 'assets/rts/s15.png', // Sci-Fi RTS (Kenney) : bâtiments logistiques
  ship1: 'assets/pirate/ship1.png', ship2: 'assets/pirate/ship2.png', ship3: 'assets/pirate/ship3.png', // bateau de la tour Navire, par niveau
  boom1: 'assets/pirate/explosion1.png', boom2: 'assets/pirate/explosion2.png', boom3: 'assets/pirate/explosion3.png',
};
const IMGS: Record<string, HTMLImageElement> = {};
for (const [k, src] of Object.entries(EXTRA)) { const im = new Image(); im.src = src; IMGS[k] = im; }
/** Image haute résolution déjà chargée, sinon null. */
export const loadedImg = (k: string) => (IMGS[k]?.complete && IMGS[k].naturalWidth ? IMGS[k] : null);
/** Dessine un sprite haute résolution depuis `public/assets/{fx,pirate}` (retourne false si pas encore chargé). */
export function drawImg(g: CanvasRenderingContext2D, k: string, x: number, y: number, sz: number, ang = 0, add = false) {
  const im = IMGS[k];
  if (!im?.complete || !im.naturalWidth) return false;
  g.save();
  if (add) g.globalCompositeOperation = 'lighter';
  g.translate(x, y);
  if (ang) g.rotate(ang);
  g.drawImage(im, -sz / 2, -sz / 2, sz, sz);
  g.restore();
  return true;
}

// ---------- Audio : effets en Web Audio (un <audio> rejoué à chaque tir bloquait le rendu) ----------
const SFX_LIST: Record<string, number> = {
  pop1: 6, pop2: 6, pop3: 6, bigpop: 3, shoot: 5, zap: 3, snipe: 3, boom: 4, bigboom: 2, metal: 2, frost: 2, glue: 3,
  rocket: 4, click: 2, upgrade: 2, place: 2, error: 2, wave: 1, ability: 2, coin: 3, leak: 2, win: 1, lose: 1, sell: 2,
};
const MUSIC: Record<string, string> = { title: 'title', level1: 'level1', level2: 'level2', level3: 'level3' };
const saved = (() => { try { return JSON.parse(localStorage.getItem('bd2-audio') || '{}'); } catch { return {}; } })();
export const AUD = { sfx: (saved.sfx ?? .55) as number, mus: (saved.mus ?? .35) as number };
const ac = typeof AudioContext === 'undefined' ? null : new AudioContext();
const bufs: Record<string, AudioBuffer> = {}, playing: Record<string, number> = {}, last: Record<string, number> = {};
let musicEl: HTMLAudioElement | null = null, track = '';

if (ac) for (const k of Object.keys(SFX_LIST)) {
  playing[k] = 0;
  fetch('assets/sfx/' + k + '.ogg').then(r => r.arrayBuffer()).then(b => ac.decodeAudioData(b)).then(d => { bufs[k] = d; }).catch(() => {});
}
export const hush = { on: false }; // Turbo : aucun son
export function play(k: string, vol = 1, gap = .05) {
  if (hush.on || !ac || !AUD.sfx || !bufs[k] || playing[k] >= SFX_LIST[k]) return; // plafond = ancienne taille du pool
  const now = ac.currentTime;
  if (now - (last[k] || 0) < gap) return;
  last[k] = now;
  if (ac.state === 'suspended') ac.resume().catch(() => {});
  const src = ac.createBufferSource(), g = ac.createGain();
  src.buffer = bufs[k]; g.gain.value = Math.min(1, AUD.sfx * vol);
  src.connect(g).connect(ac.destination);
  playing[k]++; src.onended = () => { playing[k]--; };
  src.start();
}
export const popSound = () => play('pop' + (1 + Math.floor(Math.random() * 3)), .7, .035);
export function music(t: string) {
  if (track === t && musicEl) { setMusicVolume(AUD.mus); return; }
  musicEl?.pause();
  track = t;
  musicEl = new Audio('assets/music/' + MUSIC[t] + '.ogg'); musicEl.loop = true; musicEl.volume = AUD.mus;
  if (AUD.mus) musicEl.play().catch(() => {}); // bloqué tant que le joueur n'a pas cliqué : relancé au premier clic
}
export function setMusicVolume(v: number) {
  AUD.mus = v;
  if (!musicEl) return;
  musicEl.volume = v;
  if (v && musicEl.paused) musicEl.play().catch(() => {});
}
export function saveAudio() { try { localStorage.setItem('bd2-audio', JSON.stringify(AUD)); } catch { /* stockage indisponible */ } }
addEventListener('pointerdown', () => { if (ac?.state === 'suspended') ac.resume().catch(() => {}); if (musicEl && AUD.mus && musicEl.paused) musicEl.play().catch(() => {}); });
