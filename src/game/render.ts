// Dessin hors état de partie : sprites pré-rendus des bulles, décor des cartes, tours, icônes.
import { ctx2d, loadedImg, mkCanvas, spr, tile } from './assets';
import { BT, H, MAPS, TAU, TOWERS, W, pathDist } from './data';
import { TDEF, type MapDef, type Tower } from './types';

// ---------- Bulles ----------
const bubCache: Record<string, HTMLCanvasElement> = {};
// Repères pour daltoniens : la force des bulles de couleur (1 rouge → 5 rose) écrite dessus, V pour la violette.
const MARK: Record<string, string> = { red: '1', blue: '2', green: '3', yellow: '4', pink: '5', purple: 'V' };
let marks = false;
export function setMarks(on: boolean) { marks = on; }
export function bubbleSprite(t: string, camo: boolean, rg: boolean) {
  const key = t + +camo + +rg + (marks && MARK[t] ? 'm' : '');
  if (bubCache[key]) return bubCache[key];
  const B = BT[t], r = B.r, S = Math.ceil(r * 2.8 + 10), c = mkCanvas(S, S), g = ctx2d(c);
  g.translate(S / 2, S / 2 - 2);
  const body = () => { g.beginPath(); g.ellipse(0, 0, r, r * 1.15, 0, 0, TAU); };
  body();
  if (t === 'rainbow') {
    const lg = g.createLinearGradient(-r, -r, r, r);
    ['#ff3b3b', '#ff9a1f', '#ffe23b', '#3bd15a', '#2f8ae6', '#a24ae6'].forEach((col, i) => lg.addColorStop(i / 5, col));
    g.fillStyle = lg;
  } else if (t === 'lead' || t === 'gold') {
    const lg = g.createLinearGradient(-r, -r, r, r);
    if (t === 'lead') { lg.addColorStop(0, '#d5dbe1'); lg.addColorStop(.5, '#8f99a4'); lg.addColorStop(1, '#5c646d'); }
    else { lg.addColorStop(0, '#fff3a0'); lg.addColorStop(.5, '#ffc61a'); lg.addColorStop(1, '#b07800'); }
    g.fillStyle = lg;
  } else g.fillStyle = B.c;
  g.fill();
  if (t === 'zebra' || t === 'ceramic' || t === 'swift' || t === 'purple' || camo) {
    g.save(); body(); g.clip();
    if (t === 'zebra') { g.strokeStyle = '#1e1e24'; g.lineWidth = 3.2; for (let i = -3; i <= 3; i++) { g.beginPath(); g.moveTo(-r * 1.5, i * 7 - r); g.lineTo(r * 1.5, i * 7 + r * .4); g.stroke(); } }
    if (t === 'ceramic') {
      g.fillStyle = 'rgba(80,40,10,.35)'; for (let i = 0; i < 14; i++) { g.beginPath(); g.arc(Math.sin(i * 7.3) * r, Math.cos(i * 3.1) * r, 1.6, 0, TAU); g.fill(); }
      g.strokeStyle = 'rgba(255,220,170,.5)'; g.lineWidth = 2; g.beginPath(); g.ellipse(0, 0, r * .62, r * .72, 0, 0, TAU); g.stroke();
    }
    if (t === 'swift') { g.fillStyle = '#ffd34a'; for (const y of [-r * .4, r * .15]) { g.beginPath(); g.moveTo(-r, y); g.lineTo(r * .3, y + 2); g.lineTo(-r, y + 5); g.fill(); } }
    if (t === 'purple') { g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, r * .55, 0, TAU); g.stroke(); }
    if (camo) for (const [ox, oy, rr, col] of [[-.5, .2, .4, '#4e6b25'], [.45, -.3, .35, '#6b5a2a'], [.2, .65, .3, '#2f4a1c'], [-.25, -.7, .3, '#3e5a22'], [.6, .5, .22, '#6b5a2a']] as const) {
      g.fillStyle = col; g.globalAlpha = .8; g.beginPath(); g.arc(ox * r, oy * r, rr * r, 0, TAU); g.fill(); g.globalAlpha = 1;
    }
    g.restore();
  }
  const sh = g.createRadialGradient(-r * .35, -r * .45, 1, 0, 0, r * 1.25);
  sh.addColorStop(0, 'rgba(255,255,255,.55)'); sh.addColorStop(.35, 'rgba(255,255,255,0)'); sh.addColorStop(1, 'rgba(0,0,0,.35)');
  body(); g.fillStyle = sh; g.fill();
  g.lineWidth = t === 'lead' ? 2.5 : 1.5;
  g.strokeStyle = t === 'lead' ? '#3f464d' : t === 'black' ? '#000' : t === 'gold' ? '#8a5a00' : 'rgba(0,0,0,.45)';
  g.stroke();
  g.beginPath(); g.moveTo(0, r * 1.12); g.lineTo(-3, r * 1.15 + 5); g.lineTo(3, r * 1.15 + 5); g.closePath(); g.fillStyle = t === 'rainbow' ? '#a24ae6' : B.c; g.fill();
  g.beginPath(); g.ellipse(-r * .38, -r * .48, r * .17, r * .3, -.5, 0, TAU); g.fillStyle = 'rgba(255,255,255,.75)'; g.fill();
  if (t === 'lead') { g.fillStyle = '#4a525a'; for (const a of [0, 1.57, 3.14, 4.71]) { g.beginPath(); g.arc(Math.cos(a) * r * .7, Math.sin(a) * r * .8, 1.4, 0, TAU); g.fill(); } }
  if (t === 'gold') { g.fillStyle = '#7a4a00'; g.font = `bold ${r}px system-ui`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('$', 0, 1); }
  if (t === 'ghost') { g.fillStyle = '#334'; for (const x of [-r * .3, r * .3]) { g.beginPath(); g.ellipse(x, -r * .1, 2, 3.2, 0, 0, TAU); g.fill(); } }
  if (marks && MARK[t]) {
    g.font = `900 ${Math.round(r * 1.25)}px system-ui`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    g.lineWidth = 3.5; g.strokeStyle = 'rgba(0,0,0,.8)'; g.strokeText(MARK[t], 0, 1); g.fillStyle = '#fff'; g.fillText(MARK[t], 0, 1);
  }
  if (rg) {
    g.strokeStyle = '#ff4fd8'; g.lineWidth = 2; g.setLineDash([3, 3]); g.beginPath(); g.ellipse(0, 0, r + 3, r * 1.15 + 3, 0, 0, TAU); g.stroke(); g.setLineDash([]);
    g.fillStyle = '#ff4fd8'; g.fillRect(r * .55, -r * 1.2, 6, 2); g.fillRect(r * .55 + 2, -r * 1.2 - 2, 2, 6);
  }
  return bubCache[key] = c;
}

// ---------- Dirigeables et boss (orientés vers la droite) ----------
export function blimpSprite(t: string) {
  const key = 'b' + t;
  if (bubCache[key]) return bubCache[key];
  const B = BT[t], a = B.r * 1.2, b = B.r * .58, c = mkCanvas(Math.ceil(a * 2.9), Math.ceil(b * 3.4)), g = ctx2d(c);
  g.translate(c.width / 2 + a * .1, c.height / 2);
  g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(6, 10, a, b, 0, 0, TAU); g.fill();
  g.fillStyle = B.dark;
  for (const s of [-1, 1]) { g.beginPath(); g.moveTo(-a * .7, 0); g.lineTo(-a * 1.25, s * b * 1.35); g.lineTo(-a * 1.05, 0); g.closePath(); g.fill(); }
  if (B.boss === 1) for (let i = -3; i <= 3; i++) { g.beginPath(); g.moveTo(i * a * .22 - 6, -b * .9); g.lineTo(i * a * .22, -b * 1.35); g.lineTo(i * a * .22 + 6, -b * .9); g.fill(); g.beginPath(); g.moveTo(i * a * .22 - 6, b * .9); g.lineTo(i * a * .22, b * 1.35); g.lineTo(i * a * .22 + 6, b * .9); g.fill(); }
  if (B.boss === 3) for (const s of [-1, 0, 1]) { g.beginPath(); g.ellipse(a * .95, s * b * .6, b * .42, b * .3, s * .4, 0, TAU); g.fill(); }
  const lg = g.createLinearGradient(0, -b, 0, b); lg.addColorStop(0, B.light); lg.addColorStop(.45, B.c); lg.addColorStop(1, B.dark);
  g.beginPath(); g.ellipse(0, 0, a, b, 0, 0, TAU); g.fillStyle = lg; g.fill();
  g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = 2.5; g.stroke();
  g.save(); g.clip(); g.fillStyle = 'rgba(255,255,255,.18)';
  for (const x of [-a * .45, 0, a * .45]) g.fillRect(x - 3, -b, 6, b * 2);
  if (B.blimp >= 2) { g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(-a, -3, a * 2, 6); }
  if (B.boss === 2) { g.strokeStyle = '#eaffff'; g.lineWidth = 3; g.beginPath(); g.moveTo(-a * .6, -b * .6); g.lineTo(-a * .2, 0); g.lineTo(-a * .4, 0); g.lineTo(0, b * .6); g.stroke(); }
  if (B.boss === 4) {
    g.strokeStyle = '#00f0ff'; g.lineWidth = 2.5; g.beginPath();
    g.moveTo(-a * .6, -b * .4); g.lineTo(-a * .1, -b * .4); g.lineTo(a * .2, 0); g.lineTo(a * .5, 0);
    g.moveTo(-a * .6, b * .4); g.lineTo(-a * .1, b * .4); g.lineTo(a * .2, 0);
    g.stroke();
    g.fillStyle = '#00f0ff'; g.beginPath(); g.arc(0, 0, 7, 0, TAU); g.fill();
  }
  if (B.blimp === 4 && !B.boss) {
    g.strokeStyle = '#818cf8'; g.lineWidth = 3; g.beginPath();
    g.moveTo(-a * .5, -b * .5); g.lineTo(a * .4, 0); g.lineTo(-a * .5, b * .5);
    g.stroke();
    g.fillStyle = '#c7d2fe'; g.beginPath(); g.arc(a * .25, 0, 5, 0, TAU); g.fill();
  }
  if (t === 'ddt') {
    // Furtif Noir : chevrons furtifs sombres et réacteurs rouges
    g.fillStyle = '#0f172a';
    for (const px of [-a * .4, 0, a * .35]) {
      g.beginPath(); g.moveTo(px - 6, -b * .7); g.lineTo(px + 6, 0); g.lineTo(px - 6, b * .7); g.closePath(); g.fill();
    }
    g.fillStyle = '#ef4444';
    g.beginPath(); g.arc(-a * .68, -b * .32, 3, 0, TAU); g.arc(-a * .68, b * .32, 3, 0, TAU); g.fill();
  }
  if (t === 'titan_shield') {
    // Bastion Prismatique : facettes violettes et cœur cristallin
    g.strokeStyle = '#e9d5ff'; g.lineWidth = 2.5;
    g.beginPath(); g.moveTo(-a * .45, 0); g.lineTo(0, -b * .7); g.lineTo(a * .45, 0); g.lineTo(0, b * .7); g.closePath(); g.stroke();
    g.fillStyle = '#f3e8ff'; g.beginPath(); g.arc(0, 0, 6, 0, TAU); g.fill();
  }
  if (t === 'phantom_blimp') {
    // Spectre Astral : anneaux spectraux
    g.strokeStyle = 'rgba(199,210,254,.75)'; g.lineWidth = 2;
    g.beginPath(); g.ellipse(0, 0, a * .65, b * .65, 0, 0, TAU); g.stroke();
  }
  if (t === 'behemoth') {
    // Dreadnought Apex : plaques blindées et double cœur ardent
    g.strokeStyle = '#fecaca'; g.lineWidth = 3;
    for (const x of [-a * .35, a * .35]) { g.beginPath(); g.moveTo(x, -b * .8); g.lineTo(x, b * .8); g.stroke(); }
    g.fillStyle = '#ef4444'; g.beginPath(); g.arc(a * .2, 0, 8, 0, TAU); g.fill();
    g.fillStyle = '#fef08a'; g.beginPath(); g.arc(a * .2, 0, 3.5, 0, TAU); g.fill();
  }
  if (B.boss === 5) {
    g.strokeStyle = '#fca5a5'; g.lineWidth = 3;
    for (const y of [-b * .45, b * .45]) {
      g.beginPath(); g.moveTo(-a * .7, y); g.lineTo(a * .4, y * .35); g.stroke();
    }
    g.fillStyle = '#ff2a2a'; g.beginPath(); g.arc(0, 0, 10, 0, TAU); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(0, 0, 4, 0, TAU); g.fill();
  }
  if (B.boss === 6) {
    // Singularité : noyau noir cerclé d'un disque d'accrétion rose/or
    g.strokeStyle = '#f43f5e'; g.lineWidth = 3.5;
    g.beginPath(); g.ellipse(0, 0, a * .72, b * .72, .2, 0, TAU); g.stroke();
    g.strokeStyle = '#fde047'; g.lineWidth = 1.8;
    g.beginPath(); g.ellipse(0, 0, a * .48, b * .48, -.2, 0, TAU); g.stroke();
    g.fillStyle = '#030712'; g.beginPath(); g.arc(0, 0, 12, 0, TAU); g.fill();
    g.strokeStyle = '#fb7185'; g.lineWidth = 2; g.stroke();
  }
  g.restore();
  g.fillStyle = B.dark; g.beginPath(); g.roundRect(-a * .25, -b * .28, a * .5, b * .56, 5); g.fill();
  g.fillStyle = '#ffe9a8'; for (const x of [-a * .15, 0, a * .15]) { g.beginPath(); g.arc(x, 0, 2.2, 0, TAU); g.fill(); }
  if (B.blimp >= 3 || B.boss) {
    g.fillStyle = B.boss ? '#ff4040' : '#ffe14a'; g.font = `bold ${b * .9}px system-ui`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(B.boss ? '☠' : '★', a * .62, 0);
  }
  return bubCache[key] = c;
}

// ---------- Unités originales (Méca, Drone IEM, Égide, Parasite, Saboteur) ----------
export function unitSprite(t: string, camo: boolean, rg: boolean) {
  const key = 'u' + t + +camo + +rg;
  if (bubCache[key]) return bubCache[key];
  const B = BT[t], r = B.r, S = Math.ceil(r * 2.8 + 14), c = mkCanvas(S, S), g = ctx2d(c);
  g.translate(S / 2, S / 2);
  if (t === 'drone_emp') {
    for (const [ox, oy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      g.strokeStyle = '#0f172a'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, 0); g.lineTo(ox * r * .85, oy * r * .85); g.stroke();
      g.fillStyle = '#38bdf8'; g.beginPath(); g.arc(ox * r * .85, oy * r * .85, r * .34, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(224,242,254,.8)'; g.lineWidth = 1.5; g.stroke();
    }
    g.fillStyle = '#0369a1'; g.strokeStyle = '#e0f2fe'; g.lineWidth = 2;
    g.beginPath(); g.arc(0, 0, r * .55, 0, TAU); g.fill(); g.stroke();
    g.fillStyle = '#00f0ff'; g.beginPath(); g.arc(0, 0, r * .24, 0, TAU); g.fill();
  } else if (t === 'mecha') {
    g.fillStyle = '#334155'; g.strokeStyle = '#0f172a'; g.lineWidth = 2.5;
    g.beginPath();
    for (let i = 0; i < 8; i++) { const a = i * TAU / 8 + TAU / 16; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#64748b'; g.beginPath(); g.roundRect(-r * .65, -r * .55, r * 1.3, r * 1.1, 4); g.fill(); g.stroke();
    g.fillStyle = '#cbd5e1'; g.fillRect(-r * .8, -r * .25, r * .25, r * .5); g.fillRect(r * .55, -r * .25, r * .25, r * .5);
    g.fillStyle = '#ef4444'; g.fillRect(-r * .38, -r * .14, r * .76, r * .24);
  } else if (t === 'aegis') {
    g.fillStyle = 'rgba(139,92,246,.22)'; g.strokeStyle = '#ddd6fe'; g.lineWidth = 2;
    g.beginPath(); for (let i = 0; i < 6; i++) { const a = i * TAU / 6; g.lineTo(Math.cos(a) * (r + 3), Math.sin(a) * (r + 3)); } g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#5b21b6'; g.beginPath(); for (let i = 0; i < 6; i++) { const a = i * TAU / 6; g.lineTo(Math.cos(a) * r * .72, Math.sin(a) * r * .72); } g.closePath(); g.fill();
    g.fillStyle = '#c4b5fd'; g.beginPath(); g.arc(0, 0, r * .32, 0, TAU); g.fill();
  } else if (t === 'parasite') {
    g.fillStyle = '#3f6212'; g.strokeStyle = '#d9f99d'; g.lineWidth = 2;
    g.beginPath(); g.ellipse(0, 0, r, r * .78, 0, 0, TAU); g.fill(); g.stroke();
    g.fillStyle = '#a3e635'; g.beginPath(); g.arc(r * .35, 0, r * .32, 0, TAU); g.fill();
    g.strokeStyle = '#bef264'; g.lineWidth = 2;
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(-r * .5, s * r * .4); g.lineTo(-r * 1.05, s * r * .85); g.stroke(); }
  } else {
    // saboteur
    g.fillStyle = '#1e1b18'; g.strokeStyle = '#fb923c'; g.lineWidth = 2.5;
    g.beginPath(); g.moveTo(r * 1.05, 0); g.lineTo(-r * .8, -r * .8); g.lineTo(-r * .45, 0); g.lineTo(-r * .8, r * .8); g.closePath();
    g.fill(); g.stroke();
    g.fillStyle = '#f97316'; g.beginPath(); g.arc(0, 0, r * .35, 0, TAU); g.fill();
    g.fillStyle = '#fed7aa'; g.beginPath(); g.arc(r * .3, 0, 2.5, 0, TAU); g.fill();
  }
  if (camo) {
    g.fillStyle = 'rgba(78,107,37,.45)'; g.beginPath(); g.arc(-r * .3, -r * .2, r * .45, 0, TAU); g.fill();
  }
  if (rg) {
    g.strokeStyle = '#ff4fd8'; g.lineWidth = 2; g.setLineDash([3, 3]); g.beginPath(); g.arc(0, 0, r + 4, 0, TAU); g.stroke(); g.setLineDash([]);
  }
  return bubCache[key] = c;
}

// ---------- Décor des cartes ----------
function seeded(s: number) { return () => (s = (s * 16807) % 2147483647) / 2147483647; }
export function buildBg(m: MapDef) {
  const c = mkCanvas(W, H), g = ctx2d(c), rnd = seeded(11 + MAPS.indexOf(m) * 97);
  g.fillStyle = g.createPattern(tile(m.ground), 'repeat')!; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 220; i++) {
    g.fillStyle = rnd() < .5 ? 'rgba(0,0,0,.035)' : 'rgba(255,255,255,.045)';
    g.beginPath(); g.arc(rnd() * W, rnd() * H, 10 + rnd() * 40, 0, TAU); g.fill();
  }
  // Taches de terrain (eau, herbe, sable) : union de cercles, bordure puis remplissage
  for (const z of m.zones) {
    const blob = (pad: number) => { g.beginPath(); for (const [x, y, r] of z.c) { g.moveTo(x + r + pad, y); g.arc(x, y, r + pad, 0, TAU); } };
    if (z.k === 'eau') {
      blob(7); g.fillStyle = '#d9c08a'; g.fill();
      blob(2); g.fillStyle = '#2f7fb8'; g.fill();
      blob(-6); g.fillStyle = '#3d9bd6'; g.fill();
      g.strokeStyle = 'rgba(255,255,255,.4)'; g.lineWidth = 2;
      for (const [x, y, r] of z.c) for (let i = 0; i < 3; i++) {
        const px = x + (rnd() - .5) * r, py = y + (rnd() - .5) * r;
        g.beginPath(); g.arc(px, py, 7, Math.PI * 1.15, Math.PI * 1.85); g.stroke();
      }
    } else {
      blob(3); g.fillStyle = 'rgba(0,0,0,.18)'; g.fill();
      blob(0); g.fillStyle = g.createPattern(tile(z.k === 'herbe' ? 158 : 161), 'repeat')!; g.fill();
    }
  }
  g.lineCap = g.lineJoin = 'round';
  for (const P of m.P) {
    const line = () => { g.beginPath(); P.pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); };
    line(); g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = 62; g.stroke();
    line(); g.strokeStyle = m.edge; g.lineWidth = 56; g.stroke();
    line(); g.strokeStyle = g.createPattern(tile(m.road), 'repeat')!; g.lineWidth = 46; g.stroke();
    line(); g.strokeStyle = 'rgba(255,255,255,.12)'; g.lineWidth = 2; g.setLineDash([10, 18]); g.stroke(); g.setLineDash([]);
    const end = P.pts[P.pts.length - 1];
    if (end[0] > 0 && end[0] < W && end[1] > 0 && end[1] < H) {
      g.fillStyle = '#1d140c'; g.beginPath(); g.arc(end[0], end[1], 30, 0, TAU); g.fill();
      g.strokeStyle = m.edge; g.lineWidth = 6; g.stroke();
    }
  }
  if (!m.decorObjs) {
    m.decorObjs = [];
    for (let i = 0; i < 600 && m.decorObjs.length < 22; i++) {
      const x = 30 + rnd() * (W - 60), y = 30 + rnd() * (H - 60), s = .55 + rnd() * .4, n = m.decor[Math.floor(rnd() * m.decor.length)], rot = rnd() * TAU;
      if (pathDist(m, x, y) < 62 || m.decorObjs.some(d => Math.hypot(d.x - x, d.y - y) < 70)) continue;
      if (m.zones.some(z => z.c.some(([a, b, r]) => Math.hypot(a - x, b - y) < r + 26 * s + 6))) continue; // les taches restent libres
      m.decorObjs.push({ x, y, s, n, rot, r: 26 * s });
    }
  }
  for (const d of m.decorObjs) {
    g.fillStyle = 'rgba(0,0,0,.2)'; g.beginPath(); g.ellipse(d.x + 5, d.y + 7, 24 * d.s, 18 * d.s, 0, 0, TAU); g.fill();
    spr(g, d.n, d.x, d.y, d.rot, d.s * 1.1);
  }
  return c;
}

// ---------- Tours ----------
interface Look { base?: number; top?: number; tint?: string; spin?: boolean; soldier?: number; fixed?: boolean }
const TV: Record<string, Look> = {
  mitra: { base: 181, top: 204 }, herisson: { base: 182, spin: true }, roquette: { base: 181, top: 205 },
  givre: { base: 183, fixed: true }, sniper: { base: 184, soldier: 246 }, glu: { base: 182, top: 250 },
  tesla: { base: 183, fixed: true }, avion: { base: 184 }, char: {}, radar: { base: 184, fixed: true },
  mine: { base: 183, fixed: true },
  disque: { base: 182 }, flamme: { base: 182, top: 251 }, usine: { base: 183, fixed: true },
  mortier: { base: 181, top: 207 }, harpon: { base: 184 }, laser: { base: 183 },
  vent: { base: 184, fixed: true }, ruche: { base: 183, fixed: true },
  glacon: { base: 182 }, arbalete: { base: 184 }, coffre: { base: 183, fixed: true },
  navire: {}, ver: { fixed: true }, plante: {},
  res_uranium: { fixed: true }, res_nuclear: { fixed: true }, res_pump: { fixed: true }, res_fuel: { fixed: true },
  res_chem: { fixed: true }, res_iron: { fixed: true }, res_ammo: { fixed: true }, res_runway: { fixed: true },
  res_pylon: { fixed: true }, res_battery: { fixed: true }, res_hq: { fixed: true }, res_depot: { fixed: true },
  res_conveyor: { fixed: true }, res_solar: { fixed: true }, res_synth: { fixed: true },
};

// Tourelles dessinées à la main (même style plat que la planche Kenney), canon vers le haut, centrées sur 64x64.
type G = CanvasRenderingContext2D;
const fill = (g: G, f: string, s = 'rgba(0,0,0,.45)', lw = 2) => { g.fillStyle = f; g.fill(); if (lw) { g.strokeStyle = s; g.lineWidth = lw; g.stroke(); } };
const line = (g: G, s: string, lw: number, ...p: number[]) => { g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.strokeStyle = s; g.lineWidth = lw; g.stroke(); };
const circ = (g: G, x: number, y: number, r: number) => { g.beginPath(); g.arc(x, y, r, 0, TAU); };
const rect = (g: G, x: number, y: number, w: number, h: number, r = 3) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
const poly = (g: G, n: number, r: number, rot = 0, x = 0, y = 0) => { g.beginPath(); for (let i = 0; i < n; i++) { const a = rot + i * TAU / n; g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } g.closePath(); };
const shine = (g: G, x: number, y: number, r: number) => { g.beginPath(); g.ellipse(x - r * .35, y - r * .4, r * .32, r * .17, -.6, 0, TAU); g.fillStyle = 'rgba(255,255,255,.4)'; g.fill(); };
const TOP: Record<string, (g: G, v?: string) => void> = {
  navire: (g, v = 'base') => {
    if (v === 'base') {
      const im = loadedImg('ship1');
      if (im) { g.drawImage(im, -17, -29, 34, 58); return; }
      g.beginPath(); g.moveTo(0, -29); g.quadraticCurveTo(16, -12, 13, 19); g.lineTo(-13, 19); g.quadraticCurveTo(-16, -12, 0, -29); g.closePath(); fill(g, '#8a5a2b', '#3a2614');
      rect(g, -9, -8, 18, 20, 3); fill(g, '#d9c08a', '#6b4a2b', 1.5);
      for (const x of [-5, 5]) { rect(g, x - 2.5, -22, 5, 14, 2); fill(g, '#3b3b42'); }
      circ(g, 0, 2, 5); fill(g, '#3b3b42'); line(g, '#fff', 2, 0, -3, 0, 14);
      g.beginPath(); g.moveTo(1, 0); g.lineTo(9, 5); g.lineTo(1, 10); g.closePath(); fill(g, '#e04a3a', '', 0);
      return;
    }
    if (v.startsWith('navL')) {
      // Voie gauche (Cuirassé / Torpilleur / Armada) : coque blindée acier & canons de bordée
      const tier = +v.slice(4);
      const hull = tier >= 5 ? '#1e293b' : tier >= 4 ? '#334155' : '#475569';
      const trim = tier >= 5 ? '#fbbf24' : tier >= 4 ? '#d97706' : '#94a3b8';
      g.beginPath(); g.moveTo(0, -30); g.lineTo(15, -13); g.lineTo(15, 22); g.lineTo(-15, 22); g.lineTo(-15, -13); g.closePath();
      fill(g, hull, '#0f172a', 2.2);
      rect(g, -10, -14, 20, 31, 3); fill(g, '#64748b', trim, 1.5);
      // Canons de bordée saillants
      const ports = tier >= 5 ? [-10, -2, 6, 14] : [-8, 2, 12];
      for (const py of ports) for (const s of [-1, 1]) {
        rect(g, s > 0 ? 12 : -19, py - 2, 7, 4, 1); fill(g, '#1f2937', trim, 1);
      }
      // Tubes lance-torpilles sur L3+
      if (tier >= 3) {
        for (const s of [-1, 1]) { rect(g, s * 7 - 2.5, -23, 5, 11, 1.5); fill(g, '#dc2626', '#450a0a', 1); }
      }
      // Tourelles lourdes
      circ(g, 0, -9, tier >= 4 ? 7 : 5.5); fill(g, '#1f2937', trim, 1.5);
      for (const ox of tier >= 4 ? [-2.5, 0, 2.5] : [-2, 2]) {
        rect(g, ox - 1, -24, 2, 14, 1); fill(g, '#cbd5e1', '', 0);
      }
      if (tier >= 4) {
        circ(g, 0, 10, 6.5); fill(g, '#1f2937', trim, 1.5);
        rect(g, -3, 10, 6, 12, 1); fill(g, '#cbd5e1', '', 0);
        // Pavillon amiral rouge et or
        rect(g, -5, -1, 10, 5, 1); fill(g, '#dc2626', '#fbbf24', 1);
      }
      return;
    }
    // Voie droite (Vigie / Porte-canons / Flotte fantôme) : coque fine rapide, voiles & radar ou aura spectrale
    const tier = +v.slice(4);
    const ghost = tier >= 5;
    const hull = ghost ? '#1e1b4b' : tier >= 4 ? '#0f172a' : '#7c4d25';
    const edge = ghost ? '#38bdf8' : tier >= 4 ? '#38bdf8' : '#3a2310';
    const sail = ghost ? 'rgba(56,189,248,.72)' : tier >= 3 ? '#e0f2fe' : '#fff8e7';
    if (ghost) {
      circ(g, 0, 0, 27); g.fillStyle = 'rgba(56,189,248,.18)'; g.fill();
    }
    g.beginPath(); g.moveTo(0, -31); g.quadraticCurveTo(13, -10, 10, 23); g.lineTo(-10, 23); g.quadraticCurveTo(-13, -10, 0, -31); g.closePath();
    fill(g, hull, edge, 2);
    // Tourelles rapides proue & poupe
    circ(g, 0, -14, 4.5); fill(g, ghost ? '#38bdf8' : '#334155', edge, 1.2);
    rect(g, -1.5, -25, 3, 11, 1); fill(g, ghost ? '#a5f3fc' : '#e2e8f0', '', 0);
    if (tier >= 4) {
      circ(g, 0, 13, 4.5); fill(g, ghost ? '#a855f7' : '#334155', edge, 1.2);
    }
    // Voiles triangulaires élancées / ailes spectrales
    g.beginPath(); g.moveTo(0, -10); g.lineTo(18, 6); g.lineTo(0, 3); g.lineTo(-18, 6); g.closePath();
    fill(g, sail, ghost ? '#a855f7' : '#64748b', 1.3);
    if (tier >= 3) {
      g.beginPath(); g.moveTo(0, 4); g.lineTo(13, 17); g.lineTo(0, 14); g.lineTo(-13, 17); g.closePath();
      fill(g, sail, ghost ? '#38bdf8' : '#64748b', 1.2);
    }
    // Mât radar / vigie
    circ(g, 0, -1, 4); fill(g, ghost ? '#e0f2fe' : '#fbbf24', edge, 1.2);
  },
  ver: g => {
    g.beginPath(); g.ellipse(0, 4, 21, 17, 0, 0, TAU); fill(g, '#c9a46a', '#8a6a3a');
    for (const [x, y, r] of [[-13, 10, 3], [11, 12, 2.5], [14, -4, 2]]) { circ(g, x, y, r); fill(g, '#a8844a', '', 0); }
    circ(g, 0, -1, 12); fill(g, '#d9785a', '#7a3a2a'); circ(g, 0, -1, 7); fill(g, '#3a1410', '', 0);
    for (let i = 0; i < 8; i++) { const a = i * TAU / 8; g.beginPath(); g.moveTo(Math.cos(a) * 7, -1 + Math.sin(a) * 7); g.lineTo(Math.cos(a + .2) * 3, -1 + Math.sin(a + .2) * 3); g.lineTo(Math.cos(a + .4) * 7, -1 + Math.sin(a + .4) * 7); fill(g, '#fff4d6', '', 0); }
  },
  plante: g => {
    for (let i = 0; i < 5; i++) { g.save(); g.rotate(i * TAU / 5 + .6); g.beginPath(); g.ellipse(0, 15, 6, 11, 0, 0, TAU); fill(g, '#3f9a3a', '#1f5a1c', 1.5); g.restore(); }
    for (const s of [-1, 1]) { g.beginPath(); g.ellipse(s * 7, -9, 8, 15, s * .35, 0, TAU); fill(g, '#d8433a', '#7a1d1d', 1.5); }
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { circ(g, s * 2.5, -19 + i * 6, 1.6); fill(g, '#fff4d6', '', 0); }
    circ(g, 0, 5, 6); fill(g, '#2f7a2a'); shine(g, 0, 5, 6);
  },
  herisson: g => { poly(g, 8, 17, TAU / 16); fill(g, '#8b5fbf'); for (let i = 0; i < 8; i++) { circ(g, Math.cos(i * TAU / 8) * 12, Math.sin(i * TAU / 8) * 12, 2.5); fill(g, '#5b3a85', '', 0); } circ(g, 0, 0, 7); fill(g, '#b48ae0'); shine(g, 0, 0, 7); },
  givre: g => {
    poly(g, 6, 19, -Math.PI / 2); fill(g, '#bfeeff', '#3d93bd');
    for (let i = 0; i < 6; i++) { g.save(); g.rotate(i * TAU / 6); line(g, '#fff', 2.5, 0, 0, 0, -14); line(g, '#fff', 2, -4, -12, 0, -8, 4, -12); g.restore(); }
    circ(g, 0, 0, 4); fill(g, '#fff', '#3d93bd', 1.5);
  },
  tesla: g => { circ(g, 0, 0, 18); fill(g, '#3a3f4a'); for (const r of [15, 11, 7.5]) { circ(g, 0, 0, r); g.strokeStyle = '#d98a3a'; g.lineWidth = 2.5; g.stroke(); } circ(g, 0, 0, 5); fill(g, '#cfe8ff'); },
  radar: g => { circ(g, 0, 0, 19); fill(g, '#3f6b3a'); for (const r of [14, 8]) { circ(g, 0, 0, r); g.strokeStyle = '#7fcf5a'; g.lineWidth = 2; g.stroke(); } circ(g, 0, 0, 3); fill(g, '#e6ffe0', '', 0); },
  mine: g => {
    g.beginPath(); g.ellipse(0, 2, 20, 17, 0, 0, TAU); fill(g, '#8a6239');
    g.beginPath(); g.ellipse(0, -3, 10, 8, 0, Math.PI, 0); g.lineTo(10, 3); g.lineTo(-10, 3); g.closePath(); fill(g, '#2b1d12', '#c08a4a', 3);
    for (const [x, y, r] of [[-11, 9, 4], [5, 11, 3.5], [13, 4, 3]]) { circ(g, x, y, r); fill(g, '#ffd23a', '#a87a00', 1.5); }
  },
  disque: g => {
    g.beginPath(); for (let i = 0; i < 24; i++) { const a = i * TAU / 24, r = i % 2 ? 9.5 : 13; g.lineTo(Math.cos(a) * r, -12 + Math.sin(a) * r); } g.closePath(); fill(g, '#d7dde3', '#6b747c');
    circ(g, 0, -12, 3); fill(g, '#6b747c', '', 0);
    rect(g, -15, -6, 30, 24, 7); fill(g, '#e0503a'); circ(g, 0, 6, 4); fill(g, '#9c2f20', '', 0); shine(g, 0, 4, 12);
  },
  usine: g => {
    rect(g, 9, -24, 7, 16, 1); fill(g, '#6b4a2a'); rect(g, 8, -26, 9, 4, 1); fill(g, '#3b3b42');
    g.beginPath(); g.moveTo(-19, -6); for (let i = 0; i < 3; i++) { g.lineTo(-19 + i * 12, -15); g.lineTo(-7 + i * 12, -6); } g.closePath(); fill(g, '#a8692a');
    rect(g, -19, -6, 38, 23, 2); fill(g, '#c98a3a');
    for (let i = 0; i < 3; i++) { rect(g, -14 + i * 10, 0, 7, 6, 1); fill(g, '#ffe28a', '#7a5020', 1); }
  },
  harpon: g => {
    rect(g, -4, -24, 8, 22, 2); fill(g, '#5a6a78');
    g.beginPath(); g.moveTo(0, -33); g.lineTo(-7, -21); g.lineTo(7, -21); g.closePath(); fill(g, '#cfd8e0', '#4a5560');
    rect(g, -13, -6, 26, 22, 7); fill(g, '#2f5f8f'); circ(g, 0, 7, 5); g.strokeStyle = '#d9c08a'; g.lineWidth = 2.5; g.stroke(); shine(g, 0, 3, 12);
  },
  laser: (g, v = '') => {
    const prism = v.includes('P');
    const death = v.includes('D');
    const col = death ? '#a855f7' : '#ff3a7a';
    const core = death ? '#f3e8ff' : '#ffb3cf';
    if (prism) {
      for (const ox of [-9, 9]) { rect(g, ox - 2, -23, 4, 15, 2); fill(g, '#334155', col, 1.2); }
    }
    rect(g, -5, -29, 10, 26, 3); fill(g, death ? '#1e1b4b' : '#454a57', '#0f172a', 1.8);
    for (const y of [-22, -14]) { rect(g, -6, y, 12, 3, 1); fill(g, col, '', 0); }
    circ(g, 0, -29, prism ? 5.5 : 4); fill(g, core, col, 1.5);
    poly(g, 6, 16, 0, 0, 2); fill(g, death ? '#1e1b4b' : '#2c2f38');
    circ(g, 0, 2, 6); fill(g, col); shine(g, 0, 2, 6);
  },
  vent: g => { circ(g, 0, 0, 19); fill(g, '#9fb3c2'); circ(g, 0, 0, 15); fill(g, '#2d3a44', '#6d8090'); },
  ruche: g => {
    poly(g, 6, 20); fill(g, '#f2c12e', '#a87a00');
    for (let i = 0; i < 7; i++) { const a = i * TAU / 6 + TAU / 12, d = i < 6 ? 9 : 0; poly(g, 6, 4.8, 0, Math.cos(a) * d, Math.sin(a) * d); fill(g, i < 6 ? '#e0a81e' : '#5a3a00', '#a87a00', 1.5); }
  },
  glacon: g => {
    rect(g, -6, -26, 12, 22, 4); fill(g, '#bfeeff', '#3d93bd');
    g.beginPath(); g.moveTo(0, -34); g.lineTo(-5, -27); g.lineTo(0, -21); g.lineTo(5, -27); g.closePath(); fill(g, '#fff', '#3d93bd', 1.5);
    circ(g, 0, 3, 15); fill(g, '#5fb3d9'); poly(g, 6, 6, 0, 0, 3); fill(g, '#e8faff', '#3d93bd', 1.5); shine(g, 0, 3, 15);
  },
  arbalete: g => {
    circ(g, 0, 8, 8); fill(g, '#6b4420');
    rect(g, -4, -20, 8, 34, 3); fill(g, '#8a5a2b');
    g.beginPath(); g.moveTo(-21, -8); g.quadraticCurveTo(0, -28, 21, -8); g.strokeStyle = '#3a2614'; g.lineWidth = 4.5; g.stroke();
    line(g, '#eee', 1.2, -21, -8, 0, -2, 21, -8);
    line(g, '#c9ced3', 2, 0, -2, 0, -27); g.beginPath(); g.moveTo(0, -31); g.lineTo(-3.5, -25); g.lineTo(3.5, -25); g.closePath(); fill(g, '#c9ced3', '#555', 1);
  },
  coffre: g => {
    rect(g, -18, -18, 36, 36, 5); fill(g, '#7d8790', '#3a4048'); rect(g, -13, -13, 26, 26, 3); fill(g, '#959fa8', '#5a636c', 1.5);
    for (const [x, y] of [[-16, -16], [12, -16], [-16, 12], [12, 12]]) { rect(g, x, y, 4, 4, 1); fill(g, '#d9a43a', '', 0); }
    circ(g, 0, 0, 7); fill(g, '#d9a43a', '#7a5a10'); line(g, '#7a5a10', 2, 0, 0, 0, -6); line(g, '#3a4048', 3, 9, -8, 9, 8);
  },
  res_uranium: g => {
    poly(g, 6, 19); fill(g, '#1f2937', '#4ade80');
    rect(g, -11, -11, 22, 22, 4); fill(g, '#14532d', '#4ade80', 1.5);
    circ(g, 0, 0, 7); fill(g, '#4ade80', '#052e16');
    for (let i = 0; i < 3; i++) { const a = i * TAU / 3 - Math.PI / 2; line(g, '#052e16', 2.5, 0, 0, Math.cos(a) * 6, Math.sin(a) * 6); }
  },
  res_nuclear: g => {
    rect(g, -20, -18, 40, 36, 5); fill(g, '#334155', '#0f172a');
    for (const x of [-10, 10]) { circ(g, x, -2, 9); fill(g, '#cbd5e1', '#475569'); circ(g, x, -2, 5); fill(g, '#0f172a', '', 0); }
    rect(g, -14, 10, 28, 6, 2); fill(g, '#38bdf8', '#0284c7', 1);
    circ(g, 0, -12, 4); fill(g, '#4ade80', '#052e16', 1);
  },
  res_pump: g => {
    rect(g, -18, -14, 36, 28, 4); fill(g, '#1e293b', '#475569');
    rect(g, -16, -4, 32, 8, 2); fill(g, '#fb923c', '#7c2d12');
    circ(g, 0, 0, 8); fill(g, '#0f172a', '#94a3b8');
    rect(g, -3, -18, 6, 16, 2); fill(g, '#64748b');
  },
  res_fuel: g => {
    rect(g, -20, -16, 40, 32, 4); fill(g, '#431407', '#9a3412');
    for (const x of [-10, 10]) { circ(g, x, -2, 8); fill(g, '#fb923c', '#7c2d12'); shine(g, x, -2, 6); }
    rect(g, -15, 9, 30, 5, 2); fill(g, '#fdba74', '', 0);
  },
  res_chem: g => {
    rect(g, -19, -17, 38, 34, 5); fill(g, '#2e1065', '#6d28d9');
    for (const [x, c] of [[-8, '#a78bfa'], [8, '#38bdf8']] as const) {
      circ(g, x, -2, 7.5); fill(g, c, '#1e1b4b', 1.5); shine(g, x, -2, 6);
    }
    rect(g, -12, 9, 24, 5, 2); fill(g, '#c4b5fd', '', 0);
  },
  res_iron: g => {
    poly(g, 8, 19); fill(g, '#475569', '#1e293b');
    rect(g, -12, -10, 24, 20, 3); fill(g, '#64748b', '#cbd5e1', 1.5);
    line(g, '#e2e8f0', 3, -7, -5, 7, 5); line(g, '#e2e8f0', 3, 7, -5, -7, 5);
  },
  res_ammo: g => {
    rect(g, -20, -16, 40, 32, 4); fill(g, '#3f3f46', '#18181b');
    rect(g, -16, -12, 32, 10, 2); fill(g, '#facc15', '#854d0e', 1.5);
    for (const x of [-10, 0, 10]) {
      rect(g, x - 3, 2, 6, 11, 2); fill(g, '#d97706', '#451a03', 1);
      rect(g, x - 2, 0, 4, 3, 1); fill(g, '#fef08a', '', 0);
    }
  },
  res_runway: g => {
    rect(g, -26, -14, 52, 28, 3); fill(g, '#1e293b', '#475569');
    for (let x = -18; x <= 14; x += 10) { rect(g, x, -1.5, 6, 3, 1); fill(g, '#f8fafc', '', 0); }
    for (const x of [-22, 22]) { rect(g, x - 1.5, -10, 3, 20, 1); fill(g, '#facc15', '', 0); }
  },
  res_pylon: g => {
    circ(g, 0, 0, 14); fill(g, '#1e293b', '#38bdf8');
    line(g, '#38bdf8', 2.5, -10, -10, 10, 10); line(g, '#38bdf8', 2.5, 10, -10, -10, 10);
    circ(g, 0, 0, 5); fill(g, '#facc15', '#0284c7', 1.5);
  },
  res_battery: g => {
    rect(g, -17, -18, 34, 36, 4); fill(g, '#0f172a', '#38bdf8');
    rect(g, -11, -12, 22, 24, 2); fill(g, '#1e293b', '#0284c7', 1);
    for (let y = -8; y <= 6; y += 7) { rect(g, -8, y, 16, 4, 1); fill(g, '#4ade80', '', 0); }
  },
  res_conveyor: g => {
    poly(g, 8, 16); fill(g, '#1e293b', '#94a3b8');
    rect(g, -10, -10, 20, 20, 3); fill(g, '#334155', '#475569', 1.5);
    line(g, '#facc15', 2.5, -5, -4, 0, 0, -5, 4);
    line(g, '#facc15', 2.5, 2, -4, 7, 0, 2, 4);
  },
  res_solar: g => {
    rect(g, -20, -16, 40, 32, 4); fill(g, '#0f172a', '#38bdf8');
    for (const x of [-15, 2]) {
      rect(g, x, -12, 13, 24, 2); fill(g, '#1d4ed8', '#93c5fd', 1.2);
      line(g, 'rgba(147,197,253,.55)', 1, x, 0, x + 13, 0);
      line(g, 'rgba(147,197,253,.55)', 1, x + 6.5, -12, x + 6.5, 12);
    }
  },
  res_synth: (g, v = '0') => {
    rect(g, -20, -18, 40, 36, 5); fill(g, '#1e293b', '#f59e0b');
    const col = v === '1' ? '#38bdf8' : v === '2' ? '#facc15' : '#a78bfa';
    circ(g, 0, -2, 9); fill(g, col, '#0f172a', 1.5); shine(g, 0, -2, 7);
    rect(g, -14, 9, 28, 5, 2); fill(g, '#fb923c', '#7c2d12', 1);
  },
};
// Bâtiments logistiques : sprites Kenney (Sci-Fi RTS) ; le tracé à la main reste en secours le temps du chargement.
const RTS: Record<string, string> = {'res_uranium': 'rts01', 'res_iron': 'rts02', 'res_pump': 'rts03', 'res_nuclear': 'rts05', 'res_ammo': 'rts06', 'res_fuel': 'rts07', 'res_hq': 'rts10', 'res_chem': 'rts11', 'res_pylon': 'rts12', 'res_depot': 'rts14', 'res_battery': 'rts15'};
for (const [type, key] of Object.entries(RTS)) {
  const old = TOP[type];
  TOP[type] = (g, v) => {
    const im = v === key && loadedImg(key);
    if (im) { g.drawImage(im, -26, -26, 52, 52); return; }
    if (old) old(g); else { rect(g, -18, -18, 36, 36, 5); fill(g, '#475569', '#1e293b'); }
  };
}
const topCache: Record<string, HTMLCanvasElement> = {};
// Sprites pré-rendus en double résolution (128 px pour 64 px affichés) : nets même quand la tour grossit avec ses améliorations.
// `variant` : image à utiliser (navire) ; pas gardé en cache tant qu'elle n'est pas chargée.
function drawTop(g: G, type: string, x: number, y: number, ang: number, s: number, variant = '') {
  const key = type + variant;
  let c = topCache[key];
  if (!c) {
    c = mkCanvas(128, 128); const q = ctx2d(c); q.scale(2, 2); q.translate(32, 32); q.lineJoin = 'round'; q.lineCap = 'round'; TOP[type](q, variant);
    if (!variant || loadedImg(variant)) topCache[key] = c;
  }
  const d = 64 * s, h = 32 * s;
  if (!ang) { g.drawImage(c, x - h, y - h, d, d); return; }
  g.save(); g.translate(x, y); g.rotate(ang); g.drawImage(c, -h, -h, d, d); g.restore();
}
let teslaGlow: HTMLCanvasElement | null = null;
function getTeslaGlow() {
  if (teslaGlow) return teslaGlow;
  const c = teslaGlow = mkCanvas(28, 28), g = ctx2d(c);
  const gl = g.createRadialGradient(14, 14, 1, 14, 14, 13);
  gl.addColorStop(0, '#ffffff'); gl.addColorStop(.4, 'rgba(120,200,255,.9)'); gl.addColorStop(1, 'rgba(60,140,255,0)');
  g.fillStyle = gl; g.beginPath(); g.arc(14, 14, 13, 0, TAU); g.fill();
  return c;
}
export function drawTower(g: CanvasRenderingContext2D, t: Tower, x: number, y: number, tm: number, sel = false) {
  const pop = t.popAnim && t.popAnim > 0 ? 1 + Math.sin((t.popAnim / 0.22) * Math.PI) * 0.16 : 1;
  const v = TV[t.type], s = (.7 + .025 * (t.up[0] + t.up[1])) * pop, lvl = Math.max(t.up[0], t.up[1]);
  if (lvl >= 3) {
    // Socle tactique octogonal gravé selon la spécialisation (voie gauche ambre, droite cyan, T5 or)
    const accent = lvl === 5 ? '#ffd84a' : t.up[0] >= 3 ? '#ff9d2e' : '#38bdf8';
    g.save();
    g.translate(x, y);
    poly(g, 8, (lvl === 5 ? 29 : 25) + (lvl === 5 ? Math.sin(tm * 3) * 1.2 : 0), TAU / 16);
    g.fillStyle = lvl === 5 ? 'rgba(255,216,74,.22)' : t.up[0] >= 3 ? 'rgba(255,157,46,.18)' : 'rgba(56,189,248,.18)';
    g.fill();
    g.strokeStyle = accent;
    g.lineWidth = lvl === 5 ? 2.4 : 1.6;
    g.stroke();
    g.restore();
  }
  if (sel) { g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 29, 0, TAU); g.stroke(); }
  g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(x + 3, y + 6, 22 * s, 16 * s, 0, 0, TAU); g.fill();
  if (t.type === 'char') {
    spr(g, t.twin ? 270 : 269, x, y, t.body, s * 1.05);
    spr(g, t.twin ? 293 : 292, x, y, t.ang, s * 1.05);
  } else {
    if (v.base) spr(g, v.base, x, y, 0, s);
    if (t.type === 'avion') { g.fillStyle = '#fff'; g.font = 'bold 18px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('H', x, y + 1); }
    else if (v.soldier) {
      spr(g, v.soldier, x, y, t.ang, s * 1.35);
      if (t.up[0] >= 3) {
        // Canon railgun allongé sur le Tireur d'élite voie gauche
        g.save(); g.translate(x, y); g.rotate(t.ang);
        g.fillStyle = t.up[0] === 5 ? '#38bdf8' : '#334155'; g.fillRect(10 * s, -2, 18 * s, 4);
        g.restore();
      }
    } else if (v.spin) {
      g.save(); g.translate(x, y); g.rotate(tm * (t.mode === 'ring' ? 4 : 1));
      g.fillStyle = t.mode === 'ring' ? '#ff7a1a' : t.proj === 'fire' ? '#e8692a' : '#5b3a85';
      const n = t.burst || 8;
      for (let i = 0; i < n; i++) { g.rotate(TAU / n); g.beginPath(); g.moveTo(14 * s, -3); g.lineTo(26 * s, 0); g.lineTo(14 * s, 3); g.fill(); }
      g.restore();
      drawTop(g, t.type, x, y, tm, s);
    } else if (TOP[t.type]) {
      let variant = RTS[t.type] ?? '';
      if (t.type === 'navire') {
        variant = t.up[0] >= 2 && t.up[0] >= t.up[1] ? 'navL' + t.up[0] : t.up[1] >= 2 ? 'navR' + t.up[1] : 'base';
      } else if (t.type === 'laser') {
        variant = (t.multi >= 3 ? 'P' : '') + (t.up[1] >= 4 ? 'D' : '');
      } else if (t.type === 'res_synth') {
        variant = String(t.synthRecipe ?? 0);
      }
      drawTop(g, t.type, x, y, v.fixed ? 0 : t.ang + Math.PI / 2, s, variant);
    } else if (v.top) {
      let top = v.top;
      if (t.type === 'roquette' && t.homing) top = 206;
      if (t.type === 'mitra' && t.multi > 1) top = 251;
      spr(g, top, x, y, v.fixed ? 0 : t.ang + Math.PI / 2, s, t.type === 'mitra' && t.multi > 1 ? '#7d8790' : v.tint);
    }
    if (t.type === 'tesla') {
      const r = 11 + Math.sin(tm * 9) * 2 + (t.up[0] >= 4 ? 2 : 0);
      g.drawImage(getTeslaGlow(), x - r, y - r, r * 2, r * 2);
    }
    if (t.type === 'laser' && ((t.overheat ?? 0) > 0.05 || (t.coolT ?? 0) > 0)) {
      const hp = t.coolT && t.coolT > 0 ? 1 : Math.min(1, (t.overheat ?? 0) / Math.max(0.5, t.heatMax));
      g.strokeStyle = t.coolT && t.coolT > 0 ? '#38bdf8' : hp > 0.7 ? '#ef4444' : '#fb923c';
      g.lineWidth = 3;
      g.beginPath(); g.arc(x, y, 22, -Math.PI / 2, -Math.PI / 2 + TAU * hp); g.stroke();
    }
    if (t.type === 'radar') {
      g.save(); g.translate(x, y); g.rotate(tm * 2);
      g.strokeStyle = '#e6ffe0'; g.lineWidth = 3; g.beginPath(); g.arc(0, 0, 11, -.9, .9); g.stroke();
      g.beginPath(); g.moveTo(0, 0); g.lineTo(11, 0); g.stroke(); g.restore();
    }
    if (t.type === 'vent') {
      g.save(); g.translate(x, y); g.rotate(tm * 9); g.fillStyle = 'rgba(255,255,255,.85)';
      for (let i = 0; i < 3; i++) { g.rotate(TAU / 3); g.beginPath(); g.ellipse(7, 0, 8, 3.5, 0, 0, TAU); g.fill(); }
      g.restore();
    }
    if (t.type === 'mine') for (let i = 0; i <= Math.min(5, t.up[0] + t.up[1]); i++) spr(g, 273, x - 14 + i * 6, y + 12 - (i % 2) * 4, 0, .5);
    if (t.type === 'res_runway') {
      const idx = Math.floor(tm * 5) % 4;
      for (let i = 0; i < 4; i++) {
        const bx = x - 16 + i * 10.5;
        g.fillStyle = i === idx ? '#38bdf8' : 'rgba(56,189,248,0.28)';
        for (const by of [y - 10, y + 10]) { g.beginPath(); g.arc(bx, by, 2.2, 0, TAU); g.fill(); }
      }
    }
  }
  if (t.up[0] || t.up[1]) g.drawImage(pips(t.up), x - 34, y + 20);
  if (t.sabotaged || (t.disabledT && t.disabledT > 0)) {
    const pulse = 25 + Math.sin(tm * 8) * 3;
    g.strokeStyle = t.sabotaged ? '#ef4444' : '#00f0ff';
    g.lineWidth = 2.5;
    g.beginPath(); g.arc(x, y, pulse, 0, TAU); g.stroke();
    g.fillStyle = t.sabotaged ? 'rgba(239,68,68,.22)' : 'rgba(0,240,255,.18)';
    g.fill();
    if (t.sabotaged && t.rebootCost) {
      g.fillStyle = '#0f172a';
      g.beginPath(); g.roundRect(x - 24, y - 34, 48, 15, 4); g.fill();
      g.strokeStyle = '#ef4444'; g.lineWidth = 1.2; g.stroke();
      g.fillStyle = '#fef08a'; g.font = 'bold 10px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(`⚡${t.rebootCost}$`, x, y - 26);
    } else {
      g.fillStyle = '#00f0ff'; g.font = 'bold 13px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('⚡', x, y - 22);
    }
  }
}
// Pastilles d'amélioration pré-rendues : 1 drawImage au lieu de 20 tracés par tour et par image.
// Cases vides = niveaux encore achetables ; une voie bloquée par l'autre (> 2) n'affiche que 2 cases.
const pipCache: Record<string, HTMLCanvasElement> = {};
function pips(up: [number, number]) {
  const k = up[0] * 10 + up[1];
  if (pipCache[k]) return pipCache[k];
  const c = mkCanvas(68, 11), q = ctx2d(c);
  q.beginPath(); q.roundRect(.5, .5, 67, 10, 5); q.fillStyle = 'rgba(20,14,8,.72)'; q.fill();
  q.strokeStyle = 'rgba(255,255,255,.18)'; q.lineWidth = 1; q.stroke();
  for (let p = 0; p < 2; p++) {
    const max = up[1 - p] > 2 ? 2 : 5;
    for (let i = 0; i < max; i++) {
      const px = 3 + p * 33 + i * 6, on = i < up[p];
      q.beginPath(); q.roundRect(px, 3, 5, 5, 1.5);
      q.fillStyle = !on ? 'rgba(255,255,255,.16)' : i === 4 ? '#ffe14a' : p ? '#3cc8ff' : '#ffaa28'; q.fill();
      if (on) { q.fillStyle = 'rgba(255,255,255,.55)'; q.fillRect(px + 1, 3.5, 3, 1); }
    }
  }
  return pipCache[k] = c;
}
export function drawPlane(g: CanvasRenderingContext2D, t: Tower) {
  const big = t.kind === 'normal';
  g.globalAlpha = .3; spr(g, 294, t.px + 14, t.py + 18, t.hd, .85); g.globalAlpha = 1;
  spr(g, big ? 272 : 271, t.px, t.py, t.hd, big ? 1.05 : .9);
}

export function paintLiveTowerIcon(c: HTMLCanvasElement, t: Tower) {
  const g = ctx2d(c);
  g.setTransform(c.width / 64, 0, 0, c.height / 64, 0, 0);
  g.clearRect(0, 0, 64, 64);
  if (t.type === 'avion') {
    spr(g, 184, 32, 32, 0, .8);
    spr(g, t.kind === 'normal' ? 272 : 271, 32, 30, -Math.PI / 2, .85);
    return;
  }
  const savedAng = t.ang, savedBody = t.body;
  t.ang = -Math.PI / 2; t.body = -Math.PI / 2;
  drawTower(g, t, 32, 30, 0);
  t.ang = savedAng; t.body = savedBody;
}

// Tour « fantôme » sans état de partie : sert à l'aperçu de placement et aux icônes.
let ghostId = -1;
export function ghostTower(type: string, x = 0, y = 0): Tower {
  return { ...TDEF, ...TOWERS[type].base, type, name: TOWERS[type].name, id: ghostId--, x, y, up: [0, 0], spent: 0, pops: 0, dealt: 0, dps: 0, dacc: 0, prio: 0,
    cd: .2, cd2: 0, cd3: 0, ang: -Math.PI / 2, body: -Math.PI / 2, abCd: 0, boostT: 0, boostMul: 1,
    bf: { range: 1, rate: 1, camo: false, pierce: 0, dmg: 0, armor: false }, pa: Math.random() * TAU, px: x, py: y, hd: 0, spin: 0 };
}

// ---------- Projectiles procéduraux pré-rendus ----------
const shotCache: Record<string, HTMLCanvasElement> = {};
export function shotSprite(k = 'spike', kind?: string): HTMLCanvasElement {
  const key = (k === 'disc' || k === 'bigdisc') && kind === 'normal' ? k + 'N' : k;
  if (shotCache[key]) return shotCache[key];
  const sz = k === 'bigdisc' ? 50 : k === 'harpoon' || k === 'bolt' ? 40 : 22;
  const c = shotCache[key] = mkCanvas(sz, sz), g = ctx2d(c);
  g.translate(sz / 2, sz / 2);
  if (k === 'glue') {
    g.fillStyle = '#7ad84a'; g.beginPath(); g.arc(0, 0, 5, 0, TAU); g.fill(); g.strokeStyle = '#3d7a1f'; g.lineWidth = 1.5; g.stroke();
  } else if (k === 'disc' || k === 'bigdisc') {
    const r = k === 'disc' ? 7 : 22;
    g.fillStyle = kind === 'normal' ? '#d8433a' : '#c9d2da'; g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fill();
    g.strokeStyle = '#333'; g.lineWidth = 1.5; g.stroke();
    g.fillStyle = '#333'; g.beginPath(); g.arc(0, 0, r * .3, 0, TAU); g.fill(); g.fillStyle = '#fff'; g.fillRect(r * .4, -1, r * .5, 2);
  } else if (k === 'harpoon' || k === 'bolt') {
    g.strokeStyle = k === 'bolt' ? '#5a3a1a' : '#6b4a2b'; g.lineWidth = k === 'bolt' ? 2.5 : 3;
    g.beginPath(); g.moveTo(k === 'bolt' ? -12 : -18, 0); g.lineTo(6, 0); g.stroke();
    g.fillStyle = '#cfd8e0'; g.beginPath(); g.moveTo(14, 0); g.lineTo(4, -5); g.lineTo(4, 5); g.fill();
    if (k === 'bolt') { g.fillStyle = '#e04a3a'; g.fillRect(-13, -3, 4, 6); }
  } else if (k === 'ice') {
    g.fillStyle = '#c8f2ff'; g.strokeStyle = '#4ab8e0'; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(9, 0); g.lineTo(0, -4); g.lineTo(-7, 0); g.lineTo(0, 4); g.closePath(); g.fill(); g.stroke();
  } else {
    g.fillStyle = k === 'blade' ? '#dfe6ee' : '#3b3b42';
    g.beginPath(); g.moveTo(8, 0); g.lineTo(-5, -3); g.lineTo(-5, 3); g.closePath(); g.fill();
    if (k === 'blade') { g.strokeStyle = '#6c7884'; g.lineWidth = 1; g.stroke(); }
  }
  return c;
}

// ---------- Icônes pour l'interface (canvas haute densité) ----------
export function paintTowerIcon(c: HTMLCanvasElement, type: string) {
  const g = ctx2d(c);
  g.setTransform(c.width / 64, 0, 0, c.height / 64, 0, 0);
  g.clearRect(0, 0, 64, 64);
  if (type === 'avion') { spr(g, 184, 32, 32, 0, .8); spr(g, 271, 32, 30, -Math.PI / 2, .85); }
  else drawTower(g, ghostTower(type, 32, 30), 32, 30, 0);
}
export function paintBubbleIcon(c: HTMLCanvasElement, t: string, camo = false, rg = false) {
  const g = ctx2d(c), w = c.width, h = c.height;
  g.clearRect(0, 0, w, h);
  const b = BT[t].blimp ? blimpSprite(t) : BT[t].unit ? unitSprite(t, camo, rg) : bubbleSprite(t, camo, rg);
  const s = BT[t].blimp ? (w - 2) / b.width : Math.min(1, (h - 2) / b.height) * w / 30;
  g.drawImage(b, w / 2 - b.width * s / 2, h / 2 - b.height * s / 2, b.width * s, b.height * s);
}
