(() => {
'use strict';

/* ========== Setup ========== */
const W = 400, H = 600, GH = 60;               // ukuran logis & tinggi tanah
const cv = document.getElementById('game');
const ctx = cv.getContext('2d');
const DPR = Math.min(window.devicePixelRatio || 1, 2);
cv.width = W * DPR; cv.height = H * DPR;
ctx.scale(DPR, DPR);
ctx.lineJoin = 'round'; ctx.lineCap = 'round';

const $ = id => document.getElementById(id);
const el = {
  start: $('start'), over: $('gameover'), hud: $('hud'), score: $('score'),
  startBest: $('startBest'), finalScore: $('finalScore'), finalBest: $('finalBest'),
  newRecord: $('newRecord'), mute: $('muteBtn')
};

const GRAV = 0.42, JUMP = -7.4, SPEED0 = 2.4, GAP = 172, PW = 62, SPACING = 215, CAP = 26;
const PAL = [
  { a: '#ff9ecb', b: '#ffd9ea', d: '#ff7fb7' },   // permen pink
  { a: '#8fe3c8', b: '#d6f8ec', d: '#5cc9a7' }    // permen mint
];

/* ========== Penyimpanan (aman jika localStorage diblokir) ========== */
const store = {
  get() { try { return +localStorage.getItem('piyoHopBest') || 0; } catch (e) { return 0; } },
  set(v) { try { localStorage.setItem('piyoHopBest', v); } catch (e) {} }
};

/* ========== Audio: Web Audio API (tanpa file eksternal) ========== */
let AC = null, master = null, muted = false, bgmTimer = null, bgmStep = 0, bgmNext = 0;
const MEL = [523,0,659,0,784,0,659,0, 880,0,784,0,659,0,587,0,
             523,0,659,0,784,0,1047,0, 880,0,784,659,587,0,523,0];
const BASS = [131,131,110,110,87,87,98,98];

function initAudio() {
  if (!AC) {
    try {
      AC = new (window.AudioContext || window.webkitAudioContext)();
      master = AC.createGain();
      master.gain.value = muted ? 0 : 0.5;
      master.connect(AC.destination);
    } catch (e) { AC = null; }
  }
  if (AC && AC.state === 'suspended') AC.resume();
}
function tone(f, t0, d, type = 'sine', v = 0.2, f2) {
  if (!AC) return;
  const o = AC.createOscillator(), g = AC.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t0);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + d);
  g.gain.setValueAtTime(v, t0);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + d);
  o.connect(g); g.connect(master);
  o.start(t0); o.stop(t0 + d + 0.02);
}
const SFX = {
  jump() { const t = AC.currentTime; tone(280, t, 0.16, 'sine', 0.28, 720); tone(560, t + 0.02, 0.1, 'triangle', 0.08, 900); },
  score() { const t = AC.currentTime; tone(988, t, 0.12, 'sine', 0.2); tone(1319, t + 0.08, 0.22, 'sine', 0.2); },
  star() { const t = AC.currentTime; [1047, 1319, 1568, 2093].forEach((f, i) => tone(f, t + i * 0.06, 0.18, 'triangle', 0.16)); },
  shield() { const t = AC.currentTime; tone(400, t, 0.3, 'sine', 0.22, 1200); tone(800, t + 0.1, 0.25, 'sine', 0.15, 1600); },
  pop() { const t = AC.currentTime; tone(900, t, 0.12, 'square', 0.1, 200); },
  sad() { const t = AC.currentTime; tone(392, t, 0.25, 'sine', 0.28, 300); tone(294, t + 0.25, 0.5, 'sine', 0.28, 180); }
};
function sfx(n) { if (AC) SFX[n](); }

function bgmStart() {
  if (!AC || bgmTimer) return;
  bgmNext = AC.currentTime + 0.1;
  bgmTimer = setInterval(() => {
    while (bgmNext < AC.currentTime + 0.3) {
      const m = MEL[bgmStep % 32];
      if (m) tone(m, bgmNext, 0.2, 'triangle', 0.08);
      if (bgmStep % 4 === 0) tone(BASS[(bgmStep / 4 | 0) % 8], bgmNext, 0.85, 'sine', 0.11);
      bgmStep++; bgmNext += 0.22;
    }
  }, 100);
}
function toggleMute() {
  initAudio(); bgmStart();
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.5;
  el.mute.classList.toggle('off', muted);
  el.mute.textContent = muted ? '🔇' : '🎵';
}

/* ========== State ========== */
let state = 'start', t = 0, gx = 0, speed = SPEED0, score = 0, best = store.get();
let shield = false, inv = 0, shake = 0, overAt = 0;
let bird, pipes = [], items = [], parts = [], clouds = [];
bird = { x: 95, y: H / 2, vy: 0, rot: 0, r: 15, flap: 0 };
for (let i = 0; i < 5; i++) clouds.push({ x: Math.random() * W, y: 40 + Math.random() * 300, s: 0.2 + Math.random() * 0.3, z: 0.7 + Math.random() * 0.6 });
el.startBest.textContent = best;

const bg = ctx.createLinearGradient(0, 0, 0, H);
bg.addColorStop(0, '#bfe6ff'); bg.addColorStop(0.6, '#ffe3f1'); bg.addColorStop(1, '#fff6d6');

function resetGame() {
  pipes = []; items = []; parts = [];
  score = 0; speed = SPEED0; shield = false; inv = 0; shake = 0;
  bird.y = H / 2; bird.vy = 0; bird.rot = 0; bird.flap = 0;
  el.score.textContent = 0;
}
function startGame() {
  initAudio(); bgmStart();
  resetGame();
  state = 'playing';
  el.start.classList.add('hidden'); el.over.classList.add('hidden'); el.hud.classList.remove('hidden');
  flap();
}
function flap() {
  bird.vy = JUMP; bird.flap = 18;
  sfx('jump');
  burst(bird.x - 12, bird.y + 8, 3, 'heart', '#ff9ecb');
}
function die() {
  state = 'over'; overAt = performance.now(); shake = 12;
  sfx('sad');
  burst(bird.x, bird.y, 10, 'star', '#fff1a8');
  const rec = score > best;
  if (rec) { best = score; store.set(best); }
  setTimeout(() => {
    el.finalScore.textContent = score;
    el.finalBest.textContent = best;
    el.newRecord.classList.toggle('hidden', !rec);
    el.startBest.textContent = best;
    el.hud.classList.add('hidden');
    el.over.classList.remove('hidden');
  }, 700);
}
function hurt(ground) {
  if (inv > 0) { if (ground) { bird.y = H - GH - bird.r - 1; bird.vy = JUMP; } return; }
  if (shield) {
    shield = false; inv = 70; sfx('pop');
    burst(bird.x, bird.y, 10, 'star', '#8ed8ff');
    if (ground) { bird.y = H - GH - bird.r - 1; bird.vy = JUMP * 1.1; } else bird.vy = JUMP * 0.6;
    return;
  }
  die();
}

/* ========== Input ========== */
function action() {
  if (state === 'start') startGame();
  else if (state === 'playing') flap();
  else if (state === 'over' && performance.now() - overAt > 700) startGame();
}
cv.addEventListener('pointerdown', e => { e.preventDefault(); action(); });
window.addEventListener('keydown', e => {
  if (e.target.tagName === 'BUTTON') return;
  if (e.code === 'Space' || e.code === 'ArrowUp') { e.preventDefault(); if (!e.repeat) action(); }
});
const bind = (id, fn) => $(id).addEventListener('click', e => { fn(); e.currentTarget.blur(); });
bind('startBtn', startGame);
bind('againBtn', startGame);
bind('musicBtn', toggleMute);
bind('muteBtn', toggleMute);

/* ========== Spawning ========== */
let pipeIdx = 0;
function spawnPipe() {
  const min = 50 + GAP / 2 + 20, max = H - GH - GAP / 2 - 20;
  const p = { x: W + 20, gapY: min + Math.random() * (max - min), passed: false, c: PAL[pipeIdx++ % 2] };
  pipes.push(p);
  const r = Math.random();
  const iy = 90 + Math.random() * (H - GH - 180);
  const ix = p.x + SPACING / 2 + PW / 2;
  if (r < 0.14 && !shield) items.push({ x: ix, y: iy, type: 'shield', r: 16 });
  else if (r < 0.7) items.push({ x: ix, y: iy, type: 'star', r: 14 });
}

/* ========== Partikel ========== */
function burst(x, y, n, type, color) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, s = 1 + Math.random() * 2.5;
    parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 1, life: 40 + Math.random() * 20, max: 60, type, color, s: 4 + Math.random() * 5, rot: Math.random() * 6 });
  }
}
function floatText(x, y, text) { parts.push({ x, y, vx: 0, vy: -1, life: 45, max: 45, type: 'txt', text, color: '#fff' }); }

/* ========== Collision ========== */
function circleRect(cx, cy, r, rx, ry, rw, rh) {
  const nx = Math.max(rx, Math.min(cx, rx + rw)), ny = Math.max(ry, Math.min(cy, ry + rh));
  const dx = cx - nx, dy = cy - ny;
  return dx * dx + dy * dy < r * r;
}

/* ========== Update ========== */
function update(dt) {
  t += dt;
  clouds.forEach(c => { c.x -= c.s * dt * (state === 'over' ? 0.3 : 1); if (c.x < -90) { c.x = W + 90; c.y = 40 + Math.random() * 300; } });
  if (state !== 'over') gx = (gx + speed * dt) % 40;
  if (bird.flap > 0) bird.flap -= dt;
  if (inv > 0) inv -= dt;
  if (shake > 0) shake -= dt;

  if (state === 'start') {
    bird.y = H / 2 + Math.sin(t * 0.06) * 12;
    bird.rot = Math.sin(t * 0.06) * 0.12;
  } else if (state === 'playing') {
    speed = SPEED0 + Math.min(1.5, score * 0.04);
    bird.vy = Math.min(bird.vy + GRAV * dt, 10);
    bird.y += bird.vy * dt;
    const target = Math.max(-0.5, Math.min(1.2, bird.vy * 0.09));
    bird.rot += (target - bird.rot) * 0.2 * Math.min(dt, 1.5);
    if (bird.y - bird.r < 0) { bird.y = bird.r; bird.vy = 0; }

    if (!pipes.length || pipes[pipes.length - 1].x < W - SPACING) spawnPipe();
    pipes.forEach(p => p.x -= speed * dt);
    items.forEach(i => i.x -= speed * dt);
    pipes = pipes.filter(p => p.x > -PW - 20);
    items = items.filter(i => i.x > -30);

    const br = bird.r - 3;
    for (const p of pipes) {
      if (!p.passed && p.x + PW < bird.x - bird.r) {
        p.passed = true; score++; addScore(1);
        sfx('score'); burst(bird.x + 10, bird.y, 5, 'star', '#fff1a8');
      }
      const top = p.gapY - GAP / 2, bot = p.gapY + GAP / 2;
      if (circleRect(bird.x, bird.y, br, p.x, 0, PW, top) ||
          circleRect(bird.x, bird.y, br, p.x - 6, top - CAP, PW + 12, CAP) ||
          circleRect(bird.x, bird.y, br, p.x, bot, PW, H) ||
          circleRect(bird.x, bird.y, br, p.x - 6, bot, PW + 12, CAP)) { hurt(false); if (state !== 'playing') return; }
    }
    for (let k = items.length - 1; k >= 0; k--) {
      const i = items[k], dx = i.x - bird.x, dy = i.y - bird.y;
      if (dx * dx + dy * dy < (i.r + bird.r) ** 2) {
        items.splice(k, 1);
        if (i.type === 'star') { score += 5; addScore(0); sfx('star'); burst(i.x, i.y, 8, 'star', '#ffd84d'); burst(i.x, i.y, 4, 'heart', '#ff9ecb'); floatText(i.x, i.y - 10, '+5'); }
        else { shield = true; sfx('shield'); burst(i.x, i.y, 10, 'heart', '#8ed8ff'); floatText(i.x, i.y - 10, 'Perisai!'); }
      }
    }
    if (bird.y + bird.r >= H - GH) hurt(true);
  } else if (state === 'over') {
    if (bird.y + bird.r < H - GH) {
      bird.vy = Math.min(bird.vy + GRAV * dt, 10);
      bird.y += bird.vy * dt; bird.rot += 0.12 * dt;
    } else { bird.y = H - GH - bird.r; bird.rot = 1.4; }
  }

  for (let k = parts.length - 1; k >= 0; k--) {
    const p = parts[k];
    p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt;
    if (p.type !== 'txt') { p.vy += 0.05 * dt; p.rot += 0.1 * dt; }
    if (p.life <= 0) parts.splice(k, 1);
  }
}
function addScore() {
  el.score.textContent = score;
  el.score.classList.remove('pop'); void el.score.offsetWidth; el.score.classList.add('pop');
}

/* ========== Gambar ========== */
function heart(x, y, s, c) {
  ctx.fillStyle = c; ctx.beginPath();
  ctx.moveTo(x, y + s * 0.35);
  ctx.bezierCurveTo(x - s, y - s * 0.3, x - s * 0.5, y - s, x, y - s * 0.45);
  ctx.bezierCurveTo(x + s * 0.5, y - s, x + s, y - s * 0.3, x, y + s * 0.35);
  ctx.fill();
}
function star(x, y, r, fill, rot = 0, stroke) {
  ctx.fillStyle = fill; ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = rot + i * Math.PI / 5 - Math.PI / 2, rr = i % 2 ? r * 0.5 : r;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath(); ctx.fill();
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
}
function circle(x, y, r, fill) { ctx.fillStyle = fill; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); }
function face(x, y, s) {
  circle(x - 7 * s, y, 2.4 * s, '#7a4f6b'); circle(x + 7 * s, y, 2.4 * s, '#7a4f6b');
  ctx.strokeStyle = '#7a4f6b'; ctx.lineWidth = 1.8 * s; ctx.beginPath();
  ctx.arc(x, y + 2 * s, 3.5 * s, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
  ctx.globalAlpha = 0.6; circle(x - 12 * s, y + 4 * s, 3 * s, '#ff9ecb'); circle(x + 12 * s, y + 4 * s, 3 * s, '#ff9ecb'); ctx.globalAlpha = 1;
}

function drawClouds() {
  clouds.forEach(c => {
    ctx.save(); ctx.translate(c.x, c.y); ctx.scale(c.z, c.z); ctx.globalAlpha = 0.9;
    circle(0, 0, 22, '#fff'); circle(26, -10, 28, '#fff'); circle(54, 0, 22, '#fff');
    ctx.fillRect(0, 0, 54, 22);
    face(26, 4, 0.9);
    ctx.restore();
  });
}
function drawGround() {
  ctx.fillStyle = '#bff0d8'; ctx.fillRect(0, H - GH, W, GH);
  ctx.fillStyle = '#8fe3c8'; ctx.fillRect(0, H - GH, W, 12);
  for (let x = -gx; x < W + 40; x += 40) {
    circle(x + 20, H - GH + 34, 5, '#ffc2dd'); circle(x + 20, H - GH + 34, 2, '#fff1a8');
    circle(x + 4, H - GH + 48, 3, '#fff');
  }
}
function drawPipe(p) {
  const top = p.gapY - GAP / 2, bot = p.gapY + GAP / 2, c = p.c;
  const body = (y, h) => {
    ctx.fillStyle = c.a; ctx.fillRect(p.x, y, PW, h);
    ctx.fillStyle = c.b;
    for (let sx = 8; sx < PW; sx += 20) ctx.fillRect(p.x + sx, y, 9, h);
    ctx.strokeStyle = c.d; ctx.lineWidth = 3; ctx.strokeRect(p.x, y - 3, PW, h + 6);
  };
  const cap = (y) => {
    ctx.fillStyle = c.a; ctx.beginPath(); ctx.roundRect(p.x - 6, y, PW + 12, CAP, 13); ctx.fill();
    ctx.strokeStyle = c.d; ctx.lineWidth = 3; ctx.stroke();
    face(p.x + PW / 2, y + CAP / 2 - 1, 0.85);
  };
  body(-4, top - CAP + 4); cap(top - CAP);
  body(bot + CAP, H - bot - CAP); cap(bot);
}
function drawItem(i) {
  const bob = Math.sin(t * 0.08 + i.x) * 4;
  if (i.type === 'star') {
    star(i.x, i.y + bob, i.r + 2, '#fff1a8', Math.sin(t * 0.05) * 0.2, '#f5b942');
    face(i.x, i.y + bob, 0.7);
  } else {
    ctx.globalAlpha = 0.55; circle(i.x, i.y + bob, i.r + 2, '#bfe6ff'); ctx.globalAlpha = 1;
    ctx.strokeStyle = '#8ed8ff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(i.x, i.y + bob, i.r + 2, 0, 7); ctx.stroke();
    heart(i.x, i.y + bob + 1, 9, '#ff9ecb');
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(i.x - 8, i.y + bob - 8, 4, 2, -0.7, 0, 7); ctx.fill();
  }
}
function drawBird() {
  const b = bird;
  ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.rot);
  if (inv > 0 && Math.floor(t / 4) % 2) ctx.globalAlpha = 0.5;
  // jambul kepala
  ctx.fillStyle = '#ffd84d';
  [-6, 0, 6].forEach((dx, i) => { ctx.beginPath(); ctx.ellipse(dx, -17 - (i === 1 ? 3 : 0), 3, 6, (i - 1) * 0.4, 0, 7); ctx.fill(); });
  // badan
  ctx.strokeStyle = '#f7c95c'; ctx.lineWidth = 2.5;
  circle(0, 0, 17, '#ffe98a'); ctx.beginPath(); ctx.arc(0, 0, 17, 0, 7); ctx.stroke();
  // sayap mengepak
  const wa = Math.sin(t * (b.flap > 0 ? 0.9 : 0.25)) * 0.7;
  ctx.save(); ctx.translate(-6, 3); ctx.rotate(wa - 0.3);
  ctx.fillStyle = '#ffb6d5'; ctx.beginPath(); ctx.ellipse(-4, 0, 11, 6, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = '#ff9ecb'; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
  // paruh, mata, pipi
  ctx.fillStyle = '#ffab6e'; ctx.beginPath(); ctx.moveTo(14, -2); ctx.lineTo(24, 2); ctx.lineTo(14, 6); ctx.closePath(); ctx.fill();
  circle(8, -5, 3.4, '#5a3a4f'); circle(9, -6.2, 1.2, '#fff');
  ctx.globalAlpha *= 0.6; circle(10, 6, 3.6, '#ff9ecb'); ctx.globalAlpha = 1;
  ctx.restore();
  if (shield) {
    const p = 1 + Math.sin(t * 0.15) * 0.05;
    ctx.save(); ctx.translate(b.x, b.y); ctx.scale(p, p);
    ctx.globalAlpha = 0.35; circle(0, 0, 27, '#bfe6ff'); ctx.globalAlpha = 1;
    ctx.strokeStyle = '#8ed8ff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, 27, 0, 7); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(-12, -14, 6, 3, -0.7, 0, 7); ctx.fill();
    ctx.restore();
  }
}
function drawParts() {
  parts.forEach(p => {
    ctx.globalAlpha = Math.max(0, Math.min(1, p.life / 25));
    if (p.type === 'heart') heart(p.x, p.y, p.s, p.color);
    else if (p.type === 'star') star(p.x, p.y, p.s, p.color, p.rot);
    else { ctx.font = '900 20px "Chalkboard SE","Comic Sans MS",sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 4; ctx.strokeStyle = '#ff7fb7'; ctx.strokeText(p.text, p.x, p.y); ctx.fillStyle = '#fff'; ctx.fillText(p.text, p.x, p.y); }
    ctx.globalAlpha = 1;
  });
}
function draw() {
  ctx.save();
  if (shake > 0) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
  ctx.fillStyle = bg; ctx.fillRect(-10, -10, W + 20, H + 20);
  drawClouds();
  pipes.forEach(drawPipe);
  items.forEach(drawItem);
  drawGround();
  drawBird();
  drawParts();
  ctx.restore();
}

/* ========== Game loop ========== */
let last = performance.now();
function loop(now) {
  const dt = Math.min(2.5, (now - last) / 16.667);
  last = now;
  update(dt); draw();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
})();
