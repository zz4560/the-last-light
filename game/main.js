'use strict';
/* The Last Light — a lighthouse point-and-click adventure.
   Original game, written from scratch. Canvas art, WebAudio blips.
   One scene, one puzzle chain: oil the lamp, strike a match, light the light. */
const cv = document.getElementById('game');
const ctx = cv.getContext('2d');
const W = 960, H = 540;

const S = {
  started: false, won: false,
  oil: false, matches: false, selected: null,
  oiled: false, lit: false, litAt: 0,
  dialogue: null,
  message: 'The lamp room of the old lighthouse. Somewhere out at sea, ships are coming in.',
  hover: null, hoverPos: { x: 0, y: 0 }, hoverSlot: null,
  muted: false,
};

/* ---------- hotspots ---------- */
const HOT = [
  { id: 'keeper',  name: 'Bram the Keeper', shape: { t: 'r', x: 600, y: 175, w: 95, h: 255 } },
  { id: 'oil',     name: 'Oil can',         shape: { t: 'c', x: 150, y: 392, r: 48 } },
  { id: 'matches', name: 'Matchbox',        shape: { t: 'c', x: 360, y: 92,  r: 34 } },
  { id: 'lamp',    name: 'The great lens',  shape: { t: 'c', x: 480, y: 240, r: 118 } },
  { id: 'cat',     name: 'Sleeping cat',    shape: { t: 'c', x: 250, y: 428, r: 30 } },
];
const SPARK = { keeper: [647, 178], oil: [150, 326], matches: [360, 56], lamp: [480, 108], cat: [250, 388] };
const SLOT = { oil: { x: 800, y: 478, w: 56, h: 46 }, matches: { x: 864, y: 478, w: 56, h: 46 } };
const MUTE = { x: 928, y: 24, r: 14 };

const DLG_INTRO = 'Evening, friend. The great lamp\u2019s gone dark, and the tide\u2019s bringing ships in by the rocks. The oil can\u2019s by the crate \u2014 matches on the shelf. Light her up, and the coast is safe.';
const DLG_NUDGE = 'The lamp, friend. Oil first, then a flame. The ships won\u2019t wait for us to dawdle.';
const DLG_READY = 'You\u2019ve got the oil and the matches \u2014 good. Pour the oil into the lamp, then strike a light. Mind your fingers.';
const DLG_OILED = 'That\u2019s her drinking again. Now a flame, quick \u2014 the ships are close to the rocks already.';
const DLG_LIT = 'Look at her shine! The ships will see us for twenty miles. You\u2019re a friend of the light now.';

function msg(t) { S.message = t; }
function say(name, text) { S.dialogue = { name, text }; }

/* ---------- audio ---------- */
let AC = null;
function ensureAudio() {
  if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { AC = null; } }
  if (AC && AC.state === 'suspended') AC.resume();
}
function tone(f, d, type, vol, delay, slideTo) {
  if (!AC || S.muted) return;
  const t0 = AC.currentTime + (delay || 0);
  const o = AC.createOscillator(), g = AC.createGain();
  o.type = type || 'sine';
  o.frequency.setValueAtTime(f, t0);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + d);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol || 0.06, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
  o.connect(g); g.connect(AC.destination);
  o.start(t0); o.stop(t0 + d + 0.03);
}
function sfx(n) {
  if (S.muted) return; ensureAudio(); if (!AC) return;
  if (n === 'tick') tone(700, 0.05, 'square', 0.03);
  else if (n === 'pickup') { tone(660, 0.09, 'sine', 0.07); tone(880, 0.12, 'sine', 0.07, 0.08); }
  else if (n === 'pour') tone(420, 0.45, 'sine', 0.06, 0, 170);
  else if (n === 'strike') { tone(1800, 0.08, 'sawtooth', 0.04); tone(1200, 0.12, 'sawtooth', 0.03, 0.05); }
  else if (n === 'win') [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.24, 'sine', 0.07, i * 0.11));
}

/* ---------- helpers ---------- */
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function wrap(text, maxW) {
  const words = text.split(' ');
  const lines = [];
  let line = '';
  for (const w of words) {
    const t = line ? line + ' ' + w : w;
    if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; }
    else line = t;
  }
  if (line) lines.push(line);
  return lines;
}
function inCircle(p, c) { const dx = p.x - c.x, dy = p.y - c.y; return dx * dx + dy * dy <= c.r * c.r; }
function inRect(p, r) { return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h; }
function hit(p) {
  for (const h of HOT) {
    if (h.shape.t === 'c') { if (inCircle(p, h.shape)) return h; }
    else if (inRect(p, h.shape)) return h;
  }
  return null;
}
function slotAt(p) {
  if (S.oil && inRect(p, SLOT.oil)) return 'oil';
  if (S.matches && inRect(p, SLOT.matches)) return 'matches';
  return null;
}
function pos(e) {
  const r = cv.getBoundingClientRect();
  return { x: (e.clientX - r.left) * (W / r.width), y: (e.clientY - r.top) * (H / r.height) };
}

/* ---------- actions ---------- */
function talk() {
  sfx('tick');
  let line = DLG_INTRO;
  if (S.lit) line = DLG_LIT;
  else if (S.oiled) line = DLG_OILED;
  else if (S.oil && S.matches) line = DLG_READY;
  else if (S.dialogue && S.dialogue.text === DLG_INTRO) line = DLG_NUDGE;
  say('Bram the Keeper', line);
}
function act(id) {
  if (id === 'keeper') { talk(); return; }
  if (id === 'oil') {
    if (S.oil) msg('The oil can is already in your pack.');
    else { S.oil = true; sfx('pickup'); msg('Picked up the oil can. It sloshes, half full.'); }
    return;
  }
  if (id === 'matches') {
    if (S.matches) msg('The matchbox is already in your pack.');
    else { S.matches = true; sfx('pickup'); msg('Picked up the matchbox. Three matches left.'); }
    return;
  }
  if (id === 'cat') { sfx('tick'); msg('A lighthouse cat, asleep on the warm floorboards. Even she knows the lamp is out.'); return; }
  if (id === 'lamp') {
    if (S.lit) { msg('The lamp burns bright and steady. The beam sweeps the sea.'); return; }
    if (S.selected === 'oil') {
      if (S.oiled) msg('The reservoir is already full.');
      else { S.oiled = true; S.selected = null; sfx('pour'); msg('You pour oil into the lamp\u2019s reservoir. It glugs, full again.'); }
      return;
    }
    if (S.selected === 'matches') {
      if (!S.oiled) { sfx('tick'); msg('The lamp is dry \u2014 it needs oil first.'); }
      else {
        S.lit = true; S.litAt = performance.now(); S.selected = null;
        sfx('strike'); sfx('win');
        msg('You strike a match\u2026 the wick catches! The lamp flares to life.');
      }
      return;
    }
    if (S.oiled) msg('The lamp is full of oil. It only needs a flame \u2014 a match would do.');
    else msg('The great Fresnel lens. The lamp beneath it is dark and dry \u2014 it needs oil, and a flame.');
    return;
  }
}
function restart() {
  S.oil = false; S.matches = false; S.selected = null;
  S.oiled = false; S.lit = false; S.won = false;
  S.dialogue = null;
  S.message = 'The lamp room of the old lighthouse. Somewhere out at sea, ships are coming in.';
  sfx('tick');
}

/* ---------- input ---------- */
cv.addEventListener('pointerdown', (e) => {
  ensureAudio();
  const p = pos(e);
  if (!S.started) { S.started = true; sfx('tick'); return; }
  if (S.won) { restart(); return; }
  if (inCircle(p, MUTE)) { S.muted = !S.muted; return; }
  if (S.dialogue) {
    const h = hit(p);
    if (h && h.id === 'keeper') { talk(); return; }
    S.dialogue = null;
    const sl = slotAt(p);
    if (sl) { S.selected = (S.selected === sl ? null : sl); sfx('tick'); }
    return;
  }
  const sl = slotAt(p);
  if (sl) { S.selected = (S.selected === sl ? null : sl); sfx('tick'); return; }
  const h = hit(p);
  if (h) { act(h.id); return; }
  S.selected = null;
});
cv.addEventListener('pointermove', (e) => {
  const p = pos(e);
  S.hoverPos = p;
  S.hover = hit(p);
  S.hoverSlot = slotAt(p);
  const overMute = inCircle(p, MUTE);
  cv.style.cursor = (S.hover || S.hoverSlot || overMute || !S.started || S.won) ? 'pointer' : 'default';
});
cv.addEventListener('pointerleave', () => { S.hover = null; S.hoverSlot = null; cv.style.cursor = 'default'; });
window.addEventListener('keydown', (e) => {
  if (e.key === 'm' || e.key === 'M') S.muted = !S.muted;
  if (e.key === 'r' || e.key === 'R') { if (S.started) restart(); }
});

/* ---------- drawing ---------- */
const STARS = [];
for (let i = 0; i < 46; i++) {
  const left = i % 2 === 0;
  STARS.push({
    x: left ? 55 + Math.random() * 160 : 745 + Math.random() * 160,
    y: 60 + Math.random() * 120, r: 0.8 + Math.random() * 1.4,
    a: 0.4 + Math.random() * 0.6, ph: Math.random() * 6.28,
  });
}

function drawWindow(x, y, w, h, t) {
  const ay = y + w / 2; // centre of the arch semicircle; arch top sits at y
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x, y + h);
  ctx.lineTo(x, ay);
  ctx.arc(x + w / 2, ay, w / 2, Math.PI, 0);
  ctx.lineTo(x + w, y + h);
  ctx.closePath();
  ctx.clip();
  const sky = ctx.createLinearGradient(0, y, 0, y + h);
  sky.addColorStop(0, '#1b1740'); sky.addColorStop(0.55, '#4b2a5e'); sky.addColorStop(0.82, '#c65f3c'); sky.addColorStop(1, '#e8964f');
  ctx.fillStyle = sky; ctx.fillRect(x, y, w, h);
  for (const s of STARS) {
    if (s.x < x || s.x > x + w) continue;
    ctx.globalAlpha = s.a * (0.6 + 0.4 * Math.sin(t * 0.002 + s.ph));
    ctx.fillStyle = '#fff8e0';
    ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, 6.29); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // sea
  const sea = ctx.createLinearGradient(0, y + h - 70, 0, y + h);
  sea.addColorStop(0, '#274b6d'); sea.addColorStop(1, '#12283f');
  ctx.fillStyle = sea; ctx.fillRect(x, y + h - 70, w, 70);
  ctx.strokeStyle = 'rgba(220,235,255,0.35)'; ctx.lineWidth = 1.5;
  for (let i = 0; i < 3; i++) {
    const wy = y + h - 52 + i * 18;
    ctx.beginPath();
    for (let wx = x; wx <= x + w; wx += 8) {
      const yy = wy + Math.sin(wx * 0.05 + t * 0.0016 + i * 2) * 2.5;
      wx === x ? ctx.moveTo(wx, yy) : ctx.lineTo(wx, yy);
    }
    ctx.stroke();
  }
  // distant ship
  const bob = Math.sin(t * 0.0008) * 2;
  const sx = x + w * 0.62, sy = y + h - 58 + bob;
  ctx.fillStyle = '#0d1526';
  ctx.fillRect(sx - 26, sy - 8, 52, 9);
  ctx.fillRect(sx - 4, sy - 30, 3, 22);
  ctx.fillRect(sx + 8, sy - 22, 3, 14);
  ctx.fillStyle = '#ffd98a';
  ctx.beginPath(); ctx.arc(sx - 18, sy - 4, 1.8, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.arc(sx + 14, sy - 4, 1.8, 0, 6.29); ctx.fill();
  ctx.restore();
  // frame + mullions
  ctx.strokeStyle = '#8a6a3f'; ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(x, y + h); ctx.lineTo(x, ay);
  ctx.arc(x + w / 2, ay, w / 2, Math.PI, 0);
  ctx.lineTo(x + w, y + h); ctx.closePath(); ctx.stroke();
  ctx.lineWidth = 3; ctx.strokeStyle = '#8a6a3f';
  ctx.beginPath(); ctx.moveTo(x + w / 2, y); ctx.lineTo(x + w / 2, y + h); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x, y + h * 0.55); ctx.lineTo(x + w, y + h * 0.55); ctx.stroke();
}

function drawStar4(x, y, r, alpha) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = '#ffd98a';
  ctx.beginPath();
  ctx.moveTo(x, y - r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r, y); ctx.quadraticCurveTo(x, y, x, y - r);
  ctx.fill();
  ctx.restore();
}

function drawOilCan(x, y, s) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.fillStyle = '#a33327';
  rr(-16, -12, 32, 26, 4); ctx.fill();
  ctx.fillStyle = '#7e241b';
  ctx.beginPath(); ctx.moveTo(14, -8); ctx.lineTo(26, -16); ctx.lineTo(26, -10); ctx.lineTo(14, -2); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#5e1a12'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(-8, -12); ctx.quadraticCurveTo(-2, -22, 10, -12); ctx.stroke();
  ctx.fillStyle = '#e8b64c';
  ctx.beginPath(); ctx.arc(-6, 2, 4, 0, 6.29); ctx.fill();
  ctx.restore();
}
function drawMatchbox(x, y, s) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.fillStyle = '#c8a24a';
  rr(-15, -9, 30, 18, 2); ctx.fill();
  ctx.fillStyle = '#8a2f24';
  ctx.fillRect(-15, -3, 30, 6);
  ctx.fillStyle = '#3d2c17';
  ctx.font = 'bold 8px Georgia, serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('MATCHES', 0, -6);
  ctx.restore();
}

function drawScene(t) {
  // back wall
  const wall = ctx.createLinearGradient(0, 0, 0, 460);
  wall.addColorStop(0, '#6b4a2f'); wall.addColorStop(1, '#46301e');
  ctx.fillStyle = wall; ctx.fillRect(0, 0, W, 460);
  ctx.strokeStyle = 'rgba(0,0,0,0.18)'; ctx.lineWidth = 1;
  for (let x = 40; x < W; x += 80) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 460); ctx.stroke(); }
  // ceiling beam
  ctx.fillStyle = '#33220f'; ctx.fillRect(0, 0, W, 22);
  ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(0, 22, W, 4);
  // windows
  drawWindow(40, 48, 190, 250, t);
  drawWindow(730, 48, 190, 250, t);
  // wall clock
  ctx.fillStyle = '#e8dcc0'; ctx.beginPath(); ctx.arc(480, 66, 26, 0, 6.29); ctx.fill();
  ctx.strokeStyle = '#8a6a3f'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(480, 66, 26, 0, 6.29); ctx.stroke();
  ctx.strokeStyle = '#2b2018'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(480, 66); ctx.lineTo(480, 50); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(480, 66); ctx.lineTo(492, 70); ctx.stroke();
  // shelf + matchbox
  ctx.fillStyle = '#5a3d22'; ctx.fillRect(300, 104, 120, 10);
  ctx.fillStyle = '#4a3018'; ctx.fillRect(312, 114, 8, 12); ctx.fillRect(400, 114, 8, 12);
  if (!S.matches) drawMatchbox(360, 92, 1);
  // floor
  ctx.fillStyle = '#3a2716'; ctx.fillRect(0, 430, W, 30);
  ctx.strokeStyle = 'rgba(0,0,0,0.3)';
  for (let x = 0; x < W; x += 64) { ctx.beginPath(); ctx.moveTo(x, 430); ctx.lineTo(x - 12, 460); ctx.stroke(); }
  ctx.beginPath(); ctx.moveTo(0, 445); ctx.lineTo(W, 445); ctx.stroke();
  // crate + oil can
  ctx.fillStyle = '#6d4a26'; ctx.fillRect(95, 388, 110, 66);
  ctx.strokeStyle = '#4a3018'; ctx.lineWidth = 2;
  ctx.strokeRect(95, 388, 110, 66);
  ctx.beginPath(); ctx.moveTo(95, 410); ctx.lineTo(205, 410); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(95, 432); ctx.lineTo(205, 432); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(150, 388); ctx.lineTo(150, 454); ctx.stroke();
  if (!S.oil) drawOilCan(150, 372, 1);
  // sleeping cat
  const cx = 250, cy = 436;
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath(); ctx.ellipse(cx, cy + 8, 26, 6, 0, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#8a8f96';
  ctx.beginPath(); ctx.ellipse(cx, cy, 24, 13, 0, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.arc(cx + 18, cy - 8, 9, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.moveTo(cx + 12, cy - 15); ctx.lineTo(cx + 14, cy - 22); ctx.lineTo(cx + 18, cy - 15); ctx.fill();
  ctx.beginPath(); ctx.moveTo(cx + 20, cy - 16); ctx.lineTo(cx + 23, cy - 23); ctx.lineTo(cx + 26, cy - 15); ctx.fill();
  ctx.strokeStyle = '#5d6167'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(cx - 22, cy - 4); ctx.quadraticCurveTo(cx - 34, cy + 6, cx - 20, cy + 10); ctx.stroke();
  ctx.strokeStyle = '#3d3f44'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(cx + 15, cy - 8); ctx.lineTo(cx + 19, cy - 8); ctx.stroke();
  // lens pedestal + reservoir
  ctx.fillStyle = '#7a5a28';
  ctx.beginPath(); ctx.moveTo(436, 352); ctx.lineTo(524, 352); ctx.lineTo(540, 430); ctx.lineTo(420, 430); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#5e451d'; ctx.fillRect(414, 430, 132, 12);
  ctx.fillStyle = '#8a6a2f'; ctx.fillRect(446, 356, 68, 8);
  // reservoir gauge
  ctx.fillStyle = '#2b2018'; ctx.fillRect(452, 388, 56, 14);
  ctx.fillStyle = S.oiled ? '#e8b64c' : '#554433';
  ctx.fillRect(454, 390, S.oiled ? 52 : 10, 10);
  // the great lens
  const lx = 480, ly = 240;
  if (S.lit) {
    const glow = ctx.createRadialGradient(lx, ly, 20, lx, ly, 220);
    glow.addColorStop(0, 'rgba(255,214,120,0.55)'); glow.addColorStop(1, 'rgba(255,214,120,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(lx, ly, 220, 0, 6.29); ctx.fill();
  }
  ctx.fillStyle = '#8a6a2f';
  ctx.beginPath(); ctx.arc(lx, ly, 118, 0, 6.29); ctx.fill();
  ctx.fillStyle = S.lit ? '#ffe9a8' : '#b9c4c9';
  ctx.beginPath(); ctx.arc(lx, ly, 106, 0, 6.29); ctx.fill();
  ctx.strokeStyle = S.lit ? 'rgba(255,240,180,0.9)' : 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 3;
  for (const r of [28, 52, 76, 98]) { ctx.beginPath(); ctx.arc(lx, ly, r, 0, 6.29); ctx.stroke(); }
  ctx.strokeStyle = 'rgba(90,60,20,0.5)'; ctx.lineWidth = 2;
  for (let a = 0; a < 12; a++) {
    const an = (a / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(lx + Math.cos(an) * 28, ly + Math.sin(an) * 28);
    ctx.lineTo(lx + Math.cos(an) * 104, ly + Math.sin(an) * 104);
    ctx.stroke();
  }
  ctx.fillStyle = S.lit ? '#fff6d0' : '#eef4f6';
  ctx.beginPath(); ctx.arc(lx, ly, 20, 0, 6.29); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.arc(lx, ly, 96, Math.PI * 1.15, Math.PI * 1.45); ctx.stroke();
  // rotating beam
  if (S.lit) {
    const ang = t * 0.00025;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const off of [0, Math.PI]) {
      ctx.save();
      ctx.translate(lx, ly); ctx.rotate(ang + off);
      const bg = ctx.createLinearGradient(0, 0, 900, 0);
      bg.addColorStop(0, 'rgba(255,226,140,0.34)'); bg.addColorStop(1, 'rgba(255,226,140,0)');
      ctx.fillStyle = bg;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(900, -46); ctx.lineTo(900, 46); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }
  // keeper Bram
  const bob = Math.sin(t * 0.0015) * 1.5;
  const kx = 647, ky = 200 + bob;
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath(); ctx.ellipse(kx, 432, 42, 8, 0, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#1f2733';
  ctx.fillRect(kx - 22, 356, 18, 68);
  ctx.fillRect(kx + 4, 356, 18, 68);
  ctx.fillStyle = '#14100c';
  ctx.fillRect(kx - 24, 418, 22, 10); ctx.fillRect(kx + 2, 418, 22, 10);
  ctx.fillStyle = '#232f45';
  ctx.beginPath(); ctx.moveTo(kx - 34, 250); ctx.lineTo(kx + 34, 250); ctx.lineTo(kx + 44, 366); ctx.lineTo(kx - 44, 366); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#e8b64c';
  for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.arc(kx, 272 + i * 24, 3, 0, 6.29); ctx.fill(); }
  ctx.fillStyle = '#232f45';
  ctx.beginPath(); ctx.moveTo(kx - 34, 256); ctx.lineTo(kx - 52, 318); ctx.lineTo(kx - 42, 324); ctx.lineTo(kx - 24, 268); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(kx + 34, 256); ctx.lineTo(kx + 56, 312); ctx.lineTo(kx + 48, 320); ctx.lineTo(kx + 24, 268); ctx.closePath(); ctx.fill();
  // lantern in his left hand
  const lgx = kx + 56, lgy = 322 + bob;
  ctx.strokeStyle = '#8a6a2f'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(kx + 50, 312); ctx.lineTo(lgx, lgy - 12); ctx.stroke();
  const lg = ctx.createRadialGradient(lgx, lgy, 2, lgx, lgy, 30);
  lg.addColorStop(0, 'rgba(255,200,100,0.8)'); lg.addColorStop(1, 'rgba(255,200,100,0)');
  ctx.fillStyle = lg; ctx.beginPath(); ctx.arc(lgx, lgy, 30, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#8a6a2f'; ctx.fillRect(lgx - 8, lgy - 12, 16, 24);
  ctx.fillStyle = '#ffd98a'; ctx.fillRect(lgx - 5, lgy - 8, 10, 16);
  // head + beard + cap
  ctx.fillStyle = '#e8b58a';
  ctx.beginPath(); ctx.arc(kx, ky + 22, 25, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#f2f2ee';
  ctx.beginPath(); ctx.moveTo(kx - 22, ky + 26); ctx.quadraticCurveTo(kx - 20, ky + 62, kx, ky + 62); ctx.quadraticCurveTo(kx + 20, ky + 62, kx + 22, ky + 26); ctx.quadraticCurveTo(kx, ky + 38, kx - 22, ky + 26); ctx.fill();
  ctx.fillStyle = '#e8b58a';
  ctx.beginPath(); ctx.arc(kx - 9, ky + 24, 2.4, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.arc(kx + 9, ky + 24, 2.4, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#232f45';
  ctx.beginPath(); ctx.arc(kx, ky + 4, 26, Math.PI, 0); ctx.fill();
  ctx.fillRect(kx - 30, ky + 2, 60, 6);
  // warm light spill when lit
  if (S.lit) {
    const spill = ctx.createRadialGradient(lx, ly, 60, lx, ly, 480);
    spill.addColorStop(0, 'rgba(255,200,110,0.10)'); spill.addColorStop(1, 'rgba(255,200,110,0)');
    ctx.fillStyle = spill; ctx.fillRect(0, 0, W, 460);
  }
  // hotspot sparkles
  for (const h of HOT) {
    if ((h.id === 'oil' && S.oil) || (h.id === 'matches' && S.matches)) continue;
    const sp = SPARK[h.id];
    const a = 0.45 + 0.35 * Math.sin(t * 0.003 + h.id.length);
    drawStar4(sp[0], sp[1], 7 + Math.sin(t * 0.003) * 1.5, a);
  }
  // hover outline + label
  if (S.hover && S.started && !S.won) {
    const h = S.hover;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,217,138,0.95)'; ctx.lineWidth = 3;
    ctx.shadowColor = '#ffd98a'; ctx.shadowBlur = 12;
    if (h.shape.t === 'c') { ctx.beginPath(); ctx.arc(h.shape.x, h.shape.y, h.shape.r + 4, 0, 6.29); ctx.stroke(); }
    else { rr(h.shape.x - 4, h.shape.y - 4, h.shape.w + 8, h.shape.h + 8, 10); ctx.stroke(); }
    ctx.restore();
    const label = h.name;
    ctx.font = '13px Verdana, sans-serif';
    const lw = ctx.measureText(label).width + 18;
    const lx2 = Math.min(Math.max(S.hoverPos.x + 14, 8), W - lw - 8);
    const ly2 = Math.max(S.hoverPos.y - 34, 30);
    ctx.fillStyle = 'rgba(20,16,12,0.9)';
    rr(lx2, ly2, lw, 24, 6); ctx.fill();
    ctx.fillStyle = '#ffe9b0'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(label, lx2 + 9, ly2 + 13);
  }
}

function drawBottomBar(t) {
  ctx.fillStyle = '#2e1f14'; ctx.fillRect(0, 460, W, 80);
  ctx.fillStyle = '#8a6a3f'; ctx.fillRect(0, 460, W, 3);
  // message line (hidden on the title screen so it cannot clash with "Click to begin")
  if (S.started) {
    const text = S.hoverSlot ? (S.hoverSlot === 'oil' ? 'Oil can \u2014 click to select it' : 'Matchbox \u2014 click to select it') : S.message;
    ctx.font = 'italic 15px Georgia, serif';
    ctx.fillStyle = '#e8dcc0'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    const lines = wrap(text, 740);
    lines.slice(0, 2).forEach((ln, i) => ctx.fillText(ln, 16, 490 + i * 19));
  }
  // inventory slots
  ctx.font = '11px Verdana, sans-serif'; ctx.textAlign = 'center';
  ctx.fillStyle = '#a8906a';
  ctx.fillText('INVENTORY', 860, 472);
  for (const key of ['oil', 'matches']) {
    const sl = SLOT[key];
    const picked = S[key];
    ctx.fillStyle = picked ? '#4a3620' : '#241a10';
    rr(sl.x, sl.y, sl.w, sl.h, 6); ctx.fill();
    ctx.strokeStyle = S.selected === key ? '#ffd98a' : '#6b5232';
    ctx.lineWidth = S.selected === key ? 3 : 1.5;
    rr(sl.x, sl.y, sl.w, sl.h, 6); ctx.stroke();
    if (picked) {
      if (key === 'oil') drawOilCan(sl.x + 28, sl.y + 25, 0.85);
      else drawMatchbox(sl.x + 28, sl.y + 24, 0.95);
    }
  }
  // mute button
  ctx.fillStyle = 'rgba(20,16,12,0.75)';
  ctx.beginPath(); ctx.arc(MUTE.x, MUTE.y, MUTE.r, 0, 6.29); ctx.fill();
  ctx.strokeStyle = '#8a6a3f'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(MUTE.x, MUTE.y, MUTE.r, 0, 6.29); ctx.stroke();
  ctx.fillStyle = S.muted ? '#8a6a3f' : '#ffe9b0';
  ctx.font = '13px Verdana, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(S.muted ? '\u2715' : '\u266A', MUTE.x, MUTE.y + 1);
}

function drawDialogue() {
  if (!S.dialogue) return;
  ctx.fillStyle = 'rgba(10,8,6,0.45)'; ctx.fillRect(0, 0, W, 460);
  ctx.fillStyle = '#f2e3c0';
  rr(90, 330, 780, 122, 10); ctx.fill();
  ctx.strokeStyle = '#8a6a3f'; ctx.lineWidth = 2.5;
  rr(90, 330, 780, 122, 10); ctx.stroke();
  ctx.fillStyle = '#5e451d'; ctx.font = 'bold 16px Georgia, serif';
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillText(S.dialogue.name, 112, 360);
  ctx.font = '17px Georgia, serif'; ctx.fillStyle = '#2b2018';
  const lines = wrap(S.dialogue.text, 736);
  lines.slice(0, 3).forEach((ln, i) => ctx.fillText(ln, 112, 388 + i * 22));
  ctx.font = '12px Verdana, sans-serif'; ctx.fillStyle = '#8a6a3f'; ctx.textAlign = 'right';
  ctx.fillText('click to continue \u25BC', 848, 440);
}

function drawTitle(t) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, 'rgba(16,12,40,0.92)'); g.addColorStop(1, 'rgba(40,20,16,0.94)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // lighthouse silhouette
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.beginPath(); ctx.moveTo(452, 330); ctx.lineTo(468, 180); ctx.lineTo(492, 180); ctx.lineTo(508, 330); ctx.closePath(); ctx.fill();
  ctx.fillRect(460, 158, 40, 24);
  ctx.fillStyle = '#ffd98a';
  ctx.beginPath(); ctx.arc(480, 170, 8, 0, 6.29); ctx.fill();
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.25 + 0.1 * Math.sin(t * 0.002);
  ctx.fillStyle = '#ffe9a8';
  ctx.beginPath(); ctx.moveTo(480, 170); ctx.lineTo(760, 120); ctx.lineTo(760, 220); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe9b0'; ctx.font = 'bold 52px Georgia, serif';
  ctx.fillText('THE LAST LIGHT', 480, 400);
  ctx.font = 'italic 20px Georgia, serif'; ctx.fillStyle = '#d8c9a8';
  ctx.fillText('A lighthouse tale', 480, 434);
  ctx.font = '16px Georgia, serif'; ctx.fillStyle = '#fff3d0';
  const pulse = 0.6 + 0.4 * Math.sin(t * 0.003);
  ctx.globalAlpha = pulse;
  ctx.fillText('Click to begin', 480, 486);
  ctx.globalAlpha = 1;
  ctx.font = '13px Verdana, sans-serif'; ctx.fillStyle = '#a8906a';
  ctx.fillText('Click hotspots to interact  \u2022  Click an inventory item to select it, then click where to use it  \u2022  M mute  \u2022  R restart', 480, 518);
}

function drawWin() {
  ctx.fillStyle = 'rgba(8,10,28,0.78)'; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd98a'; ctx.font = 'bold 44px Georgia, serif';
  ctx.fillText('THE LIGHT IS LIT', 480, 220);
  ctx.font = 'italic 19px Georgia, serif'; ctx.fillStyle = '#f2e3c0';
  ctx.fillText('The beam sweeps the sea. The ships see it and steer clear of the rocks.', 480, 262);
  ctx.fillText('Bram clasps your shoulder. \u201cYou\u2019re a friend of the light now.\u201d', 480, 292);
  ctx.font = 'bold 24px Georgia, serif'; ctx.fillStyle = '#fff3d0';
  ctx.fillText('You win!', 480, 342);
  ctx.font = '15px Georgia, serif'; ctx.fillStyle = '#d8c9a8';
  const pulse = 0.6 + 0.4 * Math.sin(performance.now() * 0.003);
  ctx.globalAlpha = pulse;
  ctx.fillText('Click to play again', 480, 392);
  ctx.globalAlpha = 1;
}

function frame(t) {
  drawScene(t);
  drawBottomBar(t);
  drawDialogue();
  if (!S.started) drawTitle(t);
  if (S.won) drawWin();
  if (S.lit && !S.won && performance.now() - S.litAt > 2500) S.won = true;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

/* debug hook for automated testing */
window.__game = {
  S,
  centers: {
    keeper: [647, 300], oil: [150, 392], matches: [360, 92],
    lamp: [480, 240], cat: [250, 428],
    oilSlot: [828, 501], matchSlot: [892, 501],
  },
  state: () => (!S.started ? 'title' : S.won ? 'won' : 'playing'),
};
