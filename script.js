'use strict';
/* NEON RUSH – IMPOSSIBLE RUN | Vanilla JS, Canvas 2D, Web Audio */
const $ = id => document.getElementById(id);
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
const fmt = n => Math.floor(n).toLocaleString();

/* ---------- Save ---------- */
const SKINS = [
  { n: 'Cyan Runner', c: '#00f0ff', cost: 0 }, { n: 'Magenta Pulse', c: '#ff2bd6', cost: 200 },
  { n: 'Solar Gold', c: '#ffd23f', cost: 400 }, { n: 'Toxic Lime', c: '#7dff3a', cost: 600 },
  { n: 'Ghost White', c: '#ffffff', cost: 800 }];
const ACHS = [
  { id: 'a1', t: 'First Run', d: 'Finish a run', f: r => true },
  { id: 'a2', t: 'Coin Hoarder', d: '50 coins in one run', f: r => r.coins >= 50 },
  { id: 'a3', t: 'Marathon', d: 'Run 500 m', f: r => r.dist >= 500 },
  { id: 'a4', t: 'High Roller', d: 'Score 8,000', f: r => r.score >= 8000 },
  { id: 'a5', t: 'Combo King', d: 'Reach a 30 combo', f: r => r.maxCombo >= 30 },
  { id: 'a6', t: 'Daredevil', d: '6 near misses in one run', f: r => r.near >= 6 },
  { id: 'a7', t: 'Powered Up', d: '3 power-ups in one run', f: r => r.pows >= 3 },
  { id: 'a8', t: 'Millionaire-ish', d: '1,000 lifetime coins', f: r => S.d.totalCoins >= 1000 }];
const Store = {
  key: 'neonrush.v1',
  def: { best: 0, bestCoins: 0, wallet: 0, totalCoins: 0, skin: 0, owned: [0], ach: {}, daily: {}, vol: 60, music: true, mute: false },
  load() { try { return Object.assign({}, this.def, JSON.parse(localStorage.getItem(this.key)) || {}); } catch (e) { return { ...this.def }; } },
  save() { try { localStorage.setItem(this.key, JSON.stringify(S.d)); } catch (e) { } }
};
const S = { d: Store.load() };

/* ---------- Audio (Web Audio API, synthesized) ---------- */
const Snd = {
  ctx: null, master: null, step: 0, timer: null,
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    this.ctx = new AC(); this.master = this.ctx.createGain(); this.master.connect(this.ctx.destination); this.vol();
    this.timer = setInterval(() => this.music(), 140);
  },
  vol() { if (this.master) this.master.gain.value = S.d.mute ? 0 : S.d.vol / 100 * .5; },
  tone(f, d, type = 'square', g = .25, slide = 0, t0 = 0) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime + t0, o = c.createOscillator(), v = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, f + slide), t + d);
    v.gain.setValueAtTime(g, t); v.gain.exponentialRampToValueAtTime(.001, t + d);
    o.connect(v); v.connect(this.master); o.start(t); o.stop(t + d + .02);
  },
  coin() { this.tone(880, .08, 'square', .18); this.tone(1320, .12, 'square', .18, 0, .07); },
  jump() { this.tone(260, .18, 'triangle', .3, 380); },
  slide() { this.tone(300, .2, 'sawtooth', .12, -200); },
  power() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, .12, 'square', .2, 0, i * .07)); },
  crash() { this.tone(180, .6, 'sawtooth', .4, -150); this.tone(90, .7, 'square', .35, -60); },
  click() { this.tone(660, .06, 'square', .15); },
  music() {
    if (!this.ctx || !S.d.music || S.d.mute) return; const bass = [55, 55, 82, 55, 65, 65, 98, 65], arp = [220, 262, 330, 392, 330, 262, 294, 349];
    const s = this.step++, boost = Game.state === 'play' ? 1 : .6;
    if (s % 2 === 0) this.tone(bass[(s >> 1) % 8], .22, 'sawtooth', .16 * boost);
    this.tone(arp[(s + (s >> 4)) % 8] * (s % 16 < 8 ? 1 : 1.5), .1, 'square', .05 * boost);
    if (s % 4 === 0) this.tone(120, .1, 'sine', .3 * boost, -80);
  }
};

/* ---------- Setup ---------- */
const cv = $('game'), ctx = cv.getContext('2d');
let W = 0, H = 0, DPR = 1, hy = 0, gy = 0, L = 0;
const F = 14, proj = z => F / (F + z);
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2); W = innerWidth; H = innerHeight;
  cv.width = W * DPR; cv.height = H * DPR; ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  hy = H * .36; gy = H * .86; L = Math.min(W * .3, H * .36);
}
addEventListener('resize', resize); resize();
const GY = z => hy + (gy - hy) * proj(z);          // ground y at depth z
const GX = (lane, z) => W / 2 + lane * L * proj(z); // x of lane at depth z

/* ---------- World ---------- */
const stars = Array.from({ length: 70 }, () => ({ x: Math.random(), y: Math.random() * .36, s: rnd(.5, 1.8), p: rnd(0, 6) }));
const skyline = Array.from({ length: 40 }, (_, i) => ({ x: i / 40, w: rnd(.02, .05), h: rnd(.05, .2) }));
const blds = [];
for (let i = 0; i < 16; i++) for (const side of [-1, 1]) blds.push({ side, z: i * 8 + rnd(0, 4), w: rnd(1.6, 3), h: rnd(3, 9), off: rnd(0, 1.2), hue: pick([185, 300, 270, 200]) });

const G = {
  state: 'menu', t: 0, speed: 20, dist: 0, score: 0, coins: 0, combo: 0, comboT: 0, mult: 1, near: 0, pows: 0, maxCombo: 0,
  pl: 0, tl: 0, py: 0, vy: 0, slide: 0, inv: 0, ents: [], parts: [], pw: { magnet: 0, shield: 0, boost: 0, double: 0 },
  nextRow: 60, shake: 0, deadT: 0, roadOff: 0, dailyDone: false, toastT: 0
};
const Game = G;
const PW = {
  magnet: { c: '#ffd23f', d: 8, n: 'MAGNET' }, shield: { c: '#4dffb5', d: 12, n: 'SHIELD' },
  boost: { c: '#ff7a2b', d: 5, n: 'BOOST' }, double: { c: '#ff2bd6', d: 10, n: 'x2 COINS' }
};

function dailyInfo() {
  const k = new Date().toISOString().slice(0, 10); let h = 0; for (const ch of k) h = (h * 31 + ch.charCodeAt(0)) % 9973;
  return { key: k, target: 30 + h % 41, reward: 100 + h % 5 * 20 };
}

function reset() {
  Object.assign(G, { t: 0, speed: 22, dist: 0, score: 0, coins: 0, combo: 0, comboT: 0, mult: 1, near: 0, pows: 0, maxCombo: 0, pl: 0, tl: 0, py: 0, vy: 0, slide: 0, inv: 1.2, ents: [], parts: [], nextRow: 60, shake: 0, deadT: 0, dailyDone: false });
  for (const k in G.pw) G.pw[k] = 0;
  G.pw.shield = 0;
}

/* ---------- Spawning (fair rows) ---------- */
function spawnRow() {
  const z = 110, lanes = [-1, 0, 1], r = Math.random(), diff = Math.min(1, G.dist / 1500);
  let type, used = [];
  if (r < .26) type = 'low'; else if (r < .45) type = 'high'; else if (r < .6) type = 'float';
  else if (r < .85 || diff < .15) type = 'block'; else type = 'laser';
  if (type === 'block') { const n = Math.random() < .3 + diff * .3 ? 2 : 1; used = lanes.sort(() => Math.random() - .5).slice(0, n); }
  else if (type === 'laser') used = [0];
  else used = Math.random() < .6 ? lanes.slice() : [pick(lanes)];   // always passable by jump or slide
  used.forEach(l => G.ents.push({ k: 'ob', t: type, lane: l, base: l, z, ph: rnd(0, 6), f: rnd(2, 3.2), done: 0 }));
  // coin line / power-up in a safe place
  const gap = Math.max(34, G.speed * .95), mid = z + gap / 2;
  const free = type === 'block' ? lanes.filter(l => !used.includes(l)) : lanes, cl = pick(free.length ? free : lanes);
  if (Math.random() < .09) G.ents.push({ k: 'pw', t: pick(Object.keys(PW)), lane: cl, z: mid });
  else for (let i = 0; i < 5; i++) G.ents.push({ k: 'coin', lane: cl, z: mid - 6 + i * 3.2, y: type === 'low' && i > 0 && i < 4 ? 1.7 : .5 });
  G.nextRow = gap;
}

/* ---------- Helpers ---------- */
function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(G.toastT); G.toastT = setTimeout(() => t.classList.remove('show'), 900); }
function burst(x, y, c, n = 14, sp = 220) { for (let i = 0; i < n; i++) { const a = rnd(0, 6.28), v = rnd(30, sp); G.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(.3, .8), max: .8, c, s: rnd(2, 5) }); } }
const pX = () => GX(G.pl, 0), pY = () => gy - G.py * L * .9;

function addCoins(n) {
  const dbl = G.pw.double > 0 ? 2 : 1; G.coins += n * dbl; G.combo++; G.comboT = 3; G.maxCombo = Math.max(G.maxCombo, G.combo);
  G.mult = 1 + Math.min(4, Math.floor(G.combo / 8)); G.score += 10 * G.mult * dbl; Snd.coin();
  if ([10, 25, 50, 100].includes(G.combo)) { toast('COMBO ' + G.combo + '!'); burst(pX(), pY() - 60, '#ffd23f', 30, 320); }
  const d = dailyInfo(); if (!G.dailyDone && G.coins >= d.target && S.d.daily.done !== d.key) { G.dailyDone = true; toast('DAILY COMPLETE! +' + d.reward); }
}
function givePower(t) {
  G.pw[t] = PW[t].d; G.pows++; Snd.power(); toast(PW[t].n + '!'); burst(pX(), pY() - 60, PW[t].c, 26, 300);
  if (Math.random() < .2) { const b = 20 + Math.floor(Math.random() * 4) * 10; G.coins += b; setTimeout(() => toast('LUCKY BONUS +' + b), 700); }
}
function crash() {
  G.state = 'dead'; G.deadT = 0; G.shake = 1; Snd.crash(); burst(pX(), pY() - 50, SKINS[S.d.skin].c, 50, 420); burst(pX(), pY() - 50, '#ff2bd6', 30, 360);
}

/* ---------- Update ---------- */
function update(dt) {
  const play = G.state === 'play', dead = G.state === 'dead';
  G.t += dt;
  if (G.state === 'menu') G.speed = 16;
  if (play) {
    const boost = G.pw.boost > 0;
    G.speed = Math.min(55, 22 + G.dist * .014) * (boost ? 1.45 : 1);
    G.pl += (G.tl - G.pl) * Math.min(1, dt * 16);
    G.vy -= 26 * dt; G.py += G.vy * dt; if (G.py <= 0) { G.py = 0; G.vy = 0; }
    if (G.slide > 0) G.slide -= dt;
    if (G.inv > 0) G.inv -= dt;
    for (const k in G.pw) if (G.pw[k] > 0 && !(k === 'shield' && G.pw[k] > 90)) G.pw[k] = Math.max(0, G.pw[k] - dt);
    if (G.comboT > 0) { G.comboT -= dt; if (G.comboT <= 0) { G.combo = 0; G.mult = 1; } }
    G.dist += G.speed * dt * .25; G.score += G.speed * dt * .5 * G.mult;
    G.nextRow -= G.speed * dt; if (G.nextRow <= 0) spawnRow();
    // trail
    if (Math.random() < .8) G.parts.push({ x: pX() + rnd(-8, 8), y: pY() - rnd(0, 40), vx: rnd(-20, 20), vy: rnd(20, 80), life: .5, max: .5, c: boost ? '#ff7a2b' : SKINS[S.d.skin].c, s: rnd(2, 4) });
  }
  if (play || G.state === 'menu') {
    const step = G.speed * dt; G.roadOff = (G.roadOff + step) % 12;
    blds.forEach(b => { b.z -= step; if (b.z < -6) { b.z += 128; b.h = rnd(3, 9); b.hue = pick([185, 300, 270, 200]); } });
  }
  if (play) {
    const step = G.speed * dt, invul = G.inv > 0 || G.pw.boost > 0;
    for (const e of G.ents) {
      const prev = e.z; e.z -= step;
      if (e.k === 'ob' && e.t === 'laser') e.lane = e.base + Math.sin(G.t * e.f + e.ph);
      if (e.k === 'coin' && G.pw.magnet > 0 && e.z < 22 && e.z > -1) e.lane += (G.pl - e.lane) * Math.min(1, dt * 7);
      if (e.dead) continue;
      const overlap = e.z < .6 && e.z + step > -.9, near = Math.abs(e.lane - G.pl);
      if (e.k === 'coin' && overlap && near < .65) { e.dead = 1; addCoins(1); }
      else if (e.k === 'pw' && overlap && near < .7) { e.dead = 1; givePower(e.t); }
      else if (e.k === 'ob') {
        if (overlap && near < .62) {
          const hit = e.t === 'block' || ((e.t === 'low' || e.t === 'laser') && G.py < .85) || ((e.t === 'high' || e.t === 'float') && G.slide <= 0);
          if (hit) {
            if (G.pw.boost > 0) { e.dead = 1; burst(GX(e.lane, 1), gy - 40, '#ff7a2b', 20); }
            else if (G.pw.shield > 0) { G.pw.shield = 0; G.inv = 1.5; e.dead = 1; burst(pX(), pY() - 50, '#4dffb5', 30, 320); Snd.power(); toast('SHIELD BROKEN'); }
            else if (G.inv <= 0) { crash(); return; }
          }
        }
        if (!e.done && e.z < -.9) {
          e.done = 1; if (near >= .62 && near < 1.25 && e.t !== 'laser') { G.near++; G.score += 50 * G.mult; toast('NEAR MISS +' + 50 * G.mult); }
        }
      }
    }
    G.ents = G.ents.filter(e => e.z > -6 && !e.dead);
  }
  if (dead) {
    G.deadT += dt; G.speed *= .93; G.shake *= .94; if (G.deadT > 1.1) endRun();
  }
  G.parts.forEach(p => { p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; });
  G.parts = G.parts.filter(p => p.life > 0);
  if (play) updateHud();
}

/* ---------- Draw ---------- */
function drawSky() {
  const g = ctx.createLinearGradient(0, 0, 0, hy); g.addColorStop(0, '#04010c'); g.addColorStop(1, '#2d0a55');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, hy + 2);
  stars.forEach(s => { ctx.globalAlpha = .4 + .6 * Math.abs(Math.sin(G.t + s.p)); ctx.fillStyle = '#fff'; ctx.fillRect(s.x * W, s.y * H, s.s, s.s); });
  ctx.globalAlpha = 1;
  const r = Math.min(W, H) * .2, cx = W / 2, cy = hy - r * .25;
  const sg = ctx.createLinearGradient(0, cy - r, 0, cy + r); sg.addColorStop(0, '#ffe14d'); sg.addColorStop(.5, '#ff2bd6'); sg.addColorStop(1, '#6a1bff');
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, hy); ctx.clip(); ctx.fillStyle = sg; ctx.shadowColor = '#ff2bd6'; ctx.shadowBlur = 50;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, 6.3); ctx.fill(); ctx.shadowBlur = 0; ctx.fillStyle = '#2d0a55';
  for (let i = 0; i < 6; i++) ctx.fillRect(cx - r, cy + r * (.05 + i * .17), r * 2, 2 + i * 1.6); ctx.restore();
  ctx.fillStyle = '#0b0420'; const sh = H * .5;
  skyline.forEach(b => ctx.fillRect(b.x * W, hy - b.h * sh * .6, b.w * W, b.h * sh * .6 + 2));
}
function drawBlds() {
  blds.slice().sort((a, b) => b.z - a.z).forEach(b => {
    if (b.z < 0) return; const p = proj(b.z), s = L * p, x = W / 2 + b.side * (2.1 + b.off) * L * p, w = b.w * s, h = b.h * s, y = GY(b.z);
    const lx = b.side < 0 ? x - w : x; ctx.fillStyle = `hsl(${b.hue},60%,8%)`; ctx.fillRect(lx, y - h, w, h);
    ctx.strokeStyle = `hsla(${b.hue},100%,60%,${Math.min(1, p * 3)})`; ctx.lineWidth = Math.max(1, 2 * p); ctx.strokeRect(lx, y - h, w, h);
    ctx.fillStyle = `hsla(${b.hue},100%,70%,${.25 + .5 * p})`;
    for (let i = 1; i < 6; i++) for (let j = 0; j < 3; j++) if ((i * 7 + j * 3 + Math.floor(b.z / 9)) % 3) ctx.fillRect(lx + w * (.15 + j * .28), y - h + h * i / 6.5, w * .16, h * .04);
  });
}
function drawRoad() {
  const g = ctx.createLinearGradient(0, hy, 0, H); g.addColorStop(0, '#12062c'); g.addColorStop(1, '#070212');
  ctx.fillStyle = g; ctx.fillRect(0, hy, W, H - hy);
  const edge = 1.5; ctx.fillStyle = '#100524'; ctx.beginPath(); ctx.moveTo(GX(-edge, 0), gy); ctx.lineTo(GX(-edge, 140), hy); ctx.lineTo(GX(edge, 140), hy); ctx.lineTo(GX(edge, 0), gy); ctx.fill();
  ctx.lineWidth = 3; ctx.shadowBlur = 14; [[-edge, '#00f0ff'], [edge, '#ff2bd6']].forEach(([l, c]) => { ctx.strokeStyle = ctx.shadowColor = c; ctx.beginPath(); ctx.moveTo(GX(l, 0), gy); ctx.lineTo(GX(l, 140), hy); ctx.stroke(); });
  ctx.shadowBlur = 0; ctx.strokeStyle = 'rgba(0,240,255,.35)'; ctx.lineWidth = 1.5;
  [-.5, .5].forEach(l => { ctx.beginPath(); ctx.moveTo(GX(l, 0), gy); ctx.lineTo(GX(l, 140), hy); ctx.stroke(); });
  ctx.strokeStyle = 'rgba(138,43,255,.55)'; for (let z = -G.roadOff; z < 140; z += 12) { if (z < 0) continue; const y = GY(z); ctx.beginPath(); ctx.moveTo(GX(-edge, z), y); ctx.lineTo(GX(edge, z), y); ctx.stroke(); }
}
function box(lane, z, h0, h1, wd, col, fill) {
  const p = proj(z), s = L * p, x = GX(lane, z) - wd * s / 2, yb = GY(z) - h0 * s * .9, yt = GY(z) - h1 * s * .9;
  ctx.fillStyle = fill || col + '33'; ctx.strokeStyle = col; ctx.shadowColor = col; ctx.shadowBlur = p > .3 ? 16 : 6; ctx.lineWidth = Math.max(1.5, 3 * p);
  ctx.fillRect(x, yt, wd * s, yb - yt); ctx.strokeRect(x, yt, wd * s, yb - yt); ctx.shadowBlur = 0; return { x, yt, w: wd * s, h: yb - yt, s };
}
function drawEnt(e) {
  if (e.z < -3 || e.z > 125) return; const p = proj(e.z), s = L * p;
  ctx.globalAlpha = Math.min(1, (125 - e.z) / 30);
  if (e.k === 'coin') {
    const cx = GX(e.lane, e.z), cy = GY(e.z) - e.y * s * .9, r = s * .22, sq = Math.abs(Math.cos(G.t * 5 + e.z));
    ctx.fillStyle = '#ffd23f'; ctx.shadowColor = '#ffb300'; ctx.shadowBlur = 12; ctx.beginPath(); ctx.ellipse(cx, cy, r * (.35 + .65 * sq), r, 0, 0, 6.3); ctx.fill(); ctx.shadowBlur = 0;
  } else if (e.k === 'pw') {
    const c = PW[e.t].c, cx = GX(e.lane, e.z), cy = GY(e.z) - (1 + Math.sin(G.t * 4) * .15) * s * .9, r = s * .42;
    ctx.strokeStyle = c; ctx.fillStyle = c + '44'; ctx.lineWidth = Math.max(2, 4 * p); ctx.shadowColor = c; ctx.shadowBlur = 22;
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(G.t * 2); ctx.beginPath(); for (let i = 0; i < 6; i++) ctx.lineTo(Math.cos(i * 1.047) * r, Math.sin(i * 1.047) * r); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
    ctx.shadowBlur = 0; ctx.fillStyle = '#fff'; ctx.font = `900 ${Math.max(8, r * 1.0)}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText({ magnet: 'M', shield: 'S', boost: '»', double: '2x' }[e.t], cx, cy);
  } else {
    if (e.t === 'low') { const b = box(e.lane, e.z, 0, .9, .95, '#ff2bd6'); ctx.fillStyle = '#ff2bd6'; for (let i = 0; i < 3; i++) ctx.fillRect(b.x + b.w * (.12 + i * .3), b.yt + b.h * .35, b.w * .16, b.h * .3); }
    else if (e.t === 'high') { box(e.lane, e.z, 0, 2.3, .12, '#00f0ff'); box(e.lane + .43, e.z, 0, 2.3, .12, '#00f0ff'); box(e.lane - .43, e.z, 0, 2.3, .12, '#00f0ff'); box(e.lane, e.z, 1.1, 2.3, .95, '#8a2bff', 'rgba(138,43,255,.3)'); }
    else if (e.t === 'float') box(e.lane, e.z, 1.1, 1.9, .85, '#8a2bff', 'rgba(138,43,255,.4)');
    else if (e.t === 'block') { const b = box(e.lane, e.z, 0, 2.2, .9, '#ff3b5c', 'rgba(255,59,92,.28)'); ctx.strokeStyle = '#ff3b5c'; ctx.beginPath(); ctx.moveTo(b.x, b.yt); ctx.lineTo(b.x + b.w, b.yt + b.h); ctx.moveTo(b.x + b.w, b.yt); ctx.lineTo(b.x, b.yt + b.h); ctx.stroke(); }
    else { box(e.lane, e.z, .15, .55, .9, '#ffe14d', `rgba(255,${120 + Math.sin(G.t * 30) * 80 | 0},40,.6)`); }
  }
  ctx.globalAlpha = 1;
}
function drawPlayer() {
  if (G.state === 'dead' && G.deadT > .15) return;
  const c = G.pw.boost > 0 ? '#ff7a2b' : SKINS[S.d.skin].c, x = pX(), y = pY(), u = L * .9, run = G.t * 14, sl = G.slide > 0, air = G.py > .05;
  if (G.inv > 0 && G.state === 'play' && Math.floor(G.t * 20) % 2) ctx.globalAlpha = .4;
  ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.beginPath(); ctx.ellipse(x, gy, u * .28 / (1 + G.py * .4), u * .07, 0, 0, 6.3); ctx.fill();
  ctx.strokeStyle = c; ctx.shadowColor = c; ctx.shadowBlur = 18; ctx.lineWidth = Math.max(3, u * .06); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.fillStyle = c + '55';
  ctx.beginPath();
  if (sl) { // sliding pose
    ctx.ellipse(x, y - u * .22, u * .42, u * .17, -.1, 0, 6.3); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.arc(x + u * .38, y - u * .32, u * .12, 0, 6.3); ctx.fill(); ctx.stroke();
  } else {
    const lean = (G.tl - G.pl) * .35, sw = air ? .7 : Math.sin(run) * .7;
    ctx.save(); ctx.translate(x, y); ctx.rotate(lean);
    ctx.beginPath(); ctx.roundRect(-u * .17, -u * 1.0, u * .34, u * .55, u * .08); ctx.fill(); ctx.stroke();            // torso
    ctx.beginPath(); ctx.arc(0, -u * 1.22, u * .15, 0, 6.3); ctx.fill(); ctx.stroke();                                   // head
    ctx.beginPath(); ctx.moveTo(-u * .08, -u * .45); ctx.lineTo(-u * .08 + Math.sin(sw) * u * .25, -u * .02 - (air ? u * .12 : 0)); ctx.moveTo(u * .08, -u * .45); ctx.lineTo(u * .08 - Math.sin(sw) * u * .25, -u * .02); ctx.stroke(); // legs
    ctx.beginPath(); ctx.moveTo(-u * .17, -u * .92); ctx.lineTo(-u * .3, -u * (air ? 1.2 : .68) + Math.sin(sw) * u * .1); ctx.moveTo(u * .17, -u * .92); ctx.lineTo(u * .3, -u * (air ? 1.2 : .68) - Math.sin(sw) * u * .1); ctx.stroke(); // arms
    ctx.restore();
  }
  ctx.shadowBlur = 0; ctx.globalAlpha = 1;
  if (G.pw.shield > 0) { ctx.strokeStyle = '#4dffb5'; ctx.shadowColor = '#4dffb5'; ctx.shadowBlur = 20; ctx.lineWidth = 3; ctx.globalAlpha = .6 + Math.sin(G.t * 8) * .3; ctx.beginPath(); ctx.arc(x, y - u * .6, u * .8, 0, 6.3); ctx.stroke(); ctx.globalAlpha = 1; ctx.shadowBlur = 0; }
  if (G.pw.magnet > 0) { ctx.strokeStyle = '#ffd23f88'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y - u * .6, u * (1 + (G.t * 2 % 1)), 0, 6.3); ctx.stroke(); }
}
function render() {
  ctx.save(); if (G.shake > .02) ctx.translate(rnd(-1, 1) * G.shake * 14, rnd(-1, 1) * G.shake * 14);
  drawSky(); drawBlds(); drawRoad();
  const list = G.ents.slice().sort((a, b) => b.z - a.z); let pd = false;
  for (const e of list) { if (!pd && e.z <= 0) { drawPlayer(); pd = true; } drawEnt(e); }
  if (!pd) drawPlayer();
  if (G.pw.boost > 0) { ctx.strokeStyle = 'rgba(255,160,80,.35)'; ctx.lineWidth = 2; for (let i = 0; i < 14; i++) { const a = i * .45 + G.t, x = W / 2 + Math.cos(a * 9) * W * .5; ctx.beginPath(); ctx.moveTo(x, hy + 40); ctx.lineTo(x + (x - W / 2) * .6, H); ctx.stroke(); } }
  G.parts.forEach(p => { ctx.globalAlpha = Math.max(0, p.life / p.max); ctx.fillStyle = p.c; ctx.fillRect(p.x, p.y, p.s, p.s); }); ctx.globalAlpha = 1;
  const fg = ctx.createLinearGradient(0, hy - 30, 0, hy + 110); fg.addColorStop(0, 'rgba(138,43,255,0)'); fg.addColorStop(.4, 'rgba(255,43,214,.22)'); fg.addColorStop(1, 'rgba(5,3,12,0)'); ctx.fillStyle = fg; ctx.fillRect(0, hy - 30, W, 140);
  const vg = ctx.createRadialGradient(W / 2, H / 2, H * .35, W / 2, H / 2, H * .95); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.55)'); ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

/* ---------- HUD & screens ---------- */
let hudT = 0;
function updateHud() {
  if (performance.now() - hudT < 70) return; hudT = performance.now();
  $('hScore').textContent = fmt(G.score); $('hCoins').textContent = G.coins; $('hDist').textContent = fmt(G.dist) + 'm';
  $('hSpeed').textContent = Math.round(G.speed * 3.6) + ' km/h'; $('hCombo').textContent = 'x' + G.mult + (G.combo ? ' (' + G.combo + ')' : '');
  $('powers').innerHTML = Object.keys(PW).filter(k => G.pw[k] > 0).map(k => `<div class="pw" style="--col:${PW[k].c}">${PW[k].n}<u style="width:${Math.min(100, G.pw[k] / PW[k].d * 100)}%"></u></div>`).join('');
}
function show(id) { document.querySelectorAll('.screen').forEach(s => s.classList.add('hidden')); if (id) $(id).classList.remove('hidden'); $('hud').classList.toggle('hidden', id !== null); }
function menu() {
  G.state = 'menu'; G.ents = []; G.parts = []; $('mBest').textContent = fmt(S.d.best); $('mCoins').textContent = fmt(S.d.bestCoins); $('mWallet').textContent = fmt(S.d.wallet); show('menu');
}
function start() { Snd.init(); reset(); G.state = 'play'; show(null); updateHud(); }
function endRun() {
  G.state = 'over'; const score = Math.floor(G.score), isBest = score > S.d.best, d = dailyInfo();
  let bonus = '', gain = G.coins;
  if (isBest) S.d.best = score; S.d.bestCoins = Math.max(S.d.bestCoins, G.coins); S.d.totalCoins += G.coins;
  if (G.dailyDone && S.d.daily.done !== d.key) { S.d.daily = { done: d.key }; gain += d.reward; bonus += `Daily challenge complete: +${d.reward} coins. `; }
  S.d.wallet += gain;
  const run = { coins: G.coins, dist: G.dist, score, maxCombo: G.maxCombo, near: G.near, pows: G.pows };
  ACHS.forEach(a => { if (!S.d.ach[a.id] && a.f(run)) { S.d.ach[a.id] = 1; bonus += `Achievement: ${a.t}. `; } });
  Store.save(); G.last = score;
  $('oScore').textContent = fmt(score); $('oHigh').textContent = fmt(S.d.best); $('oCoins').textContent = G.coins; $('oDist').textContent = fmt(G.dist) + 'm';
  $('oBest').classList.toggle('hidden', !isBest); $('oTitle').textContent = isBest ? 'NEW RECORD' : 'GAME OVER'; $('oBonus').textContent = bonus; show('over');
}
function lockerRender() {
  const d = dailyInfo(), done = S.d.daily.done === d.key; $('lWallet').textContent = fmt(S.d.wallet);
  $('daily').innerHTML = `<b>Daily challenge:</b> collect ${d.target} coins in one run for +${d.reward} coins. ${done ? '<b style="color:#4dffb5">Completed today.</b>' : ''}`;
  $('skins').innerHTML = SKINS.map((s, i) => { const own = S.d.owned.includes(i); return `<button class="skin ${S.d.skin === i ? 'sel' : ''}" data-i="${i}"><i style="background:${s.c};box-shadow:0 0 12px ${s.c}"></i>${s.n}<br>${own ? (S.d.skin === i ? 'EQUIPPED' : 'OWNED') : s.cost + ' coins'}</button>`; }).join('');
  $('achs').innerHTML = ACHS.map(a => `<div class="ach ${S.d.ach[a.id] ? 'got' : ''}"><b>${a.t}</b><br>${a.d}</div>`).join('');
}
function pause() { if (G.state !== 'play') return; G.state = 'pause'; show('pause'); $('hud').classList.remove('hidden'); }
function resume() { if (G.state === 'pause') { G.state = 'play'; show(null); } }

/* ---------- Input ---------- */
function act(a) {
  if (G.state !== 'play') return;
  if (a === 'L') G.tl = Math.max(-1, G.tl - 1); else if (a === 'R') G.tl = Math.min(1, G.tl + 1);
  else if (a === 'U' && G.py <= .05) { G.vy = 9.5; G.slide = 0; Snd.jump(); }
  else if (a === 'D') { G.slide = .75; if (G.py > .05) G.vy = -14; Snd.slide(); }
}
addEventListener('keydown', e => {
  const m = { ArrowLeft: 'L', a: 'L', A: 'L', ArrowRight: 'R', d: 'R', D: 'R', ArrowUp: 'U', w: 'U', W: 'U', ' ': 'U', ArrowDown: 'D', s: 'D', S: 'D' }[e.key];
  if (m) { e.preventDefault(); if (!e.repeat) act(m); }
  if ((e.key === 'Escape' || e.key === 'p' || e.key === 'P') && !e.repeat) G.state === 'play' ? pause() : resume();
});
let tx = 0, ty = 0;
addEventListener('touchstart', e => { tx = e.touches[0].clientX; ty = e.touches[0].clientY; }, { passive: true });
addEventListener('touchend', e => {
  const t = e.changedTouches[0], dx = t.clientX - tx, dy = t.clientY - ty; if (Math.hypot(dx, dy) < 28) return;
  act(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'R' : 'L') : (dy < 0 ? 'U' : 'D'));
}, { passive: true });
document.addEventListener('visibilitychange', () => document.hidden && pause());
document.addEventListener('click', e => { if (e.target.closest('button')) { Snd.init(); Snd.click(); } });
$('btnPlay').onclick = start; $('btnRetry').onclick = start; $('btnMenu').onclick = menu; $('btnQuit').onclick = menu;
$('btnPause').onclick = pause; $('btnResume').onclick = resume;
$('btnHow').onclick = () => show('how'); $('btnSettings').onclick = () => show('settings'); $('btnLocker').onclick = () => { lockerRender(); show('locker'); };
document.querySelectorAll('.back').forEach(b => b.onclick = menu);
$('skins').onclick = e => {
  const b = e.target.closest('.skin'); if (!b) return; const i = +b.dataset.i, s = SKINS[i];
  if (!S.d.owned.includes(i)) { if (S.d.wallet < s.cost) { b.textContent = 'Need ' + (s.cost - S.d.wallet) + ' more coins'; return; } S.d.wallet -= s.cost; S.d.owned.push(i); }
  S.d.skin = i; Store.save(); lockerRender();
};
$('vol').oninput = e => { S.d.vol = +e.target.value; Snd.vol(); Store.save(); };
$('musicOn').onchange = e => { S.d.music = e.target.checked; Store.save(); };
$('mute').onchange = e => { S.d.mute = e.target.checked; Snd.vol(); Store.save(); };
$('btnReset').onclick = () => { if (confirm('Erase all saved progress?')) { localStorage.removeItem(Store.key); S.d = Store.load(); $('vol').value = S.d.vol; $('musicOn').checked = S.d.music; $('mute').checked = S.d.mute; menu(); } };
$('btnShare').onclick = async () => {
  const text = `I scored ${fmt(G.last)} in NEON RUSH – IMPOSSIBLE RUN (${fmt(G.dist)} m, ${G.coins} coins). Can you beat me?`;
  try { if (navigator.share) await navigator.share({ title: 'NEON RUSH', text }); else { await navigator.clipboard.writeText(text); $('btnShare').textContent = 'COPIED!'; setTimeout(() => $('btnShare').textContent = 'SHARE SCORE', 1500); } } catch (e) { }
};

/* ---------- Loop ---------- */
$('vol').value = S.d.vol; $('musicOn').checked = S.d.music; $('mute').checked = S.d.mute;
let last = performance.now();
function loop(now) {
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  if (G.state !== 'pause' && G.state !== 'over') update(dt); else G.t += dt * .2;
  render(); requestAnimationFrame(loop);
}
menu(); requestAnimationFrame(loop);
