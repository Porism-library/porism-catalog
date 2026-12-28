/* How the library chooses its books, as a short animation. A Theon robot in a scout's hat checks old books as
   they arrive on a belt: one is not mathematics, one is a modern reprint, one is still in copyright. The fourth
   passes, a person stamps its rights approval, and Theon surveys it. Every frame is a pure function of the time
   t. Draws into <canvas id="scout-anim">; an optional <button id="scout-toggle"> plays, pauses and replays it.
   It plays once when it scrolls into view. With reduced motion it shows a still until asked to play. The robot
   and the library come from theon.js, which must load first. */
(() => {
const cv = document.getElementById('scout-anim');
if (!cv || !cv.getContext) return;
const btn = document.getElementById('scout-toggle');
const {TAU, clamp, lerp, seg, rnd, INK, TIN, MONO, SERIF, SANS, rr, poly, disc, line, text, tube, elbow, library, lampShade, lightCone, arm, robot} = window.Theon;
const main = cv.getContext('2d');
let c = main;
const use = ctx => { c = window.Theon.on(ctx); };

const VW = 1600, VH = 640, FLOOR = 600, K = 1.3;           // the scene; K: size of the robot and the person
const TOP = FLOOR - 138 * K, RX = 420, BX = 705;           // desk top; where Theon sits; where a book is examined
const GAP = 330, NARROW = 760;                             // spacing on the belt; width a phone shows
const GREEN = '#2e8b57', RED = '#c23a2b';
const CLAUDE = {name: 'Claude', size: 25, color: '#d97757', glow: '#ffb585'};

const BOOKS = [
  {color: '#7d4a63', lines: ['Perpetual', 'Calendar and', 'General', 'Reference', 'Manual'], size: 21, by: 'Goodykoontz', year: '1894', arrive: 3.5, go: 6.7},
  {color: '#35566f', lines: ['Scientific', 'Papers,', 'vol. 1'], size: 27, by: 'Maxwell', year: '1890', arrive: 8.1, go: 13.1},
  {color: '#8f3b32', lines: ['Measure', 'Theory'], size: 31, by: 'Halmos', year: '1950', arrive: 14.6, go: 18.7},
  {color: '#3e6a4f', lines: ['Théorie', 'analytique', 'de la chaleur'], size: 24, by: 'Fourier', year: '1822', arrive: 21.1, go: 1e9}
];
const FLY = 0.95, SHELVE = 1.4;
const TICKS = [['Mathematics', 22], ['Printed in 1822', 22.7], ['Not a reprint', 23.4], ['Readable scan', 24.1]];
const BELL = 25.1, WALK = [25.5, 27.2], SLAM = 28.6, UP = 29.25, LEAVE = [31, 32.6];
const HAT = 32.5, MAP = 33.4, END = 39.5, STILL = 30;
const SAY = [
  [0.4, 3.2, 'So many old books! Which ones can we use?'],
  [3.8, 6.8, 'Calendars, etiquette, epitaphs… This isn’t mathematics.'],
  [8.3, 9.9, 'Maxwell, 1890. Promising!'],
  [10, 13.2, 'Wait. This copy is a reprint from 1965.'],
  [14.8, 16.2, 'Halmos! A classic.'],
  [16.3, 18.9, 'But it’s still in copyright. See you in 2046.'],
  [21.2, 24.7, 'Fourier, 1822. Let’s see…'],
  [24.8, 27.2, 'Human, please!'],
  [29.5, 32.3, 'A person approves every book.'],
  [32.8, 35.1, 'Now I survey it.'],
  [35.2, END + 1, 'Nine chapters, 21 figures. Ready to copy!']
];

const bounce = k => 1 - Math.pow(1 - k, 3) * Math.cos(k * 9);
const jolt = t => t > SLAM && t < SLAM + 0.6 ? Math.exp(-(t - SLAM) * 8) * Math.sin((t - SLAM) * 60) : 0;
const hop = (t, h) => { const a = (t - SLAM) / 0.32; return a > 0 && a < 1 ? -h * 4 * a * (1 - a) : 0; };

// --- books
function book(x, y, s, rot, B) {                            // x, y: middle of the bottom edge
  c.save(); c.translate(x, y); c.scale(s, s); c.rotate(rot);
  const w = 148, h = 190;
  poly([[w / 2 - 4, -h + 5], [w / 2 + 11, -h - 5], [w / 2 + 11, -9], [w / 2 - 4, -1]], '#efe3c4'); for (let i = 1; i < 4; i++) line([[w / 2 - 4 + i * 3.7, -h + 4 - i * 2.4], [w / 2 - 4 + i * 3.7, -4 - i * 1.6]], 'rgba(90,70,40,.4)', 1);
  rr(-w / 2, -h, w, h, 4, B.color);
  c.fillStyle = 'rgba(0,0,0,.22)'; c.fillRect(-w / 2 + 2, -h + 2, 13, h - 4);
  c.beginPath(); c.roundRect(-w / 2 + 22, -h + 9, w - 31, h - 18, 3); c.strokeStyle = 'rgba(240,214,150,.75)'; c.lineWidth = 1.8; c.stroke();
  if (B.lines) {
    const lh = B.size * 1.12, y0 = -h * 0.63 - (B.lines.length - 1) * lh / 2;
    B.lines.forEach((l, i) => text(l, 7, y0 + i * lh, `500 ${B.size}px ${SERIF}`, '#f8e8bf'));
    text(B.by, 7, -47, `500 18px ${SERIF}`, '#f0d696'); text(B.year, 7, -26, `500 19px ${SERIF}`, '#f0d696');
  } else { line([[-20, -h * 0.68], [34, -h * 0.68]], 'rgba(240,214,150,.75)', 4); line([[-8, -h * 0.58], [22, -h * 0.58]], 'rgba(240,214,150,.75)', 4); }
  c.restore();
}
const beltAt = t => { let p = -1.1; BOOKS.forEach((B, i) => { const a = i ? BOOKS[i - 1].go + (i === 3 ? 1.2 : 0.45) : 2.2; p = lerp(p, i, seg(t, a, B.arrive)); }); return p; };
const anon = i => ({color: ['#6d5340', '#3c4f6b', '#8a6a3a', '#5b3a50'][i % 4]});
const BIN = [{x: 96, label: ['Not', 'math']}, {x: 250, label: ['Later', 'reprints']}];
const SHELF = 250;

function flying(i, t) {                                     // a book on its way out: tossed into a crate, or put on the shelf
  const B = BOOKS[i], k = (t - B.go) / (i === 2 ? SHELVE : FLY);
  if (i === 2) {
    if (k <= 0) return; const q = seg(k, 0, 1), y = lerp(TOP, SHELF, q) - Math.sin(q * Math.PI) * 120; if (k < 1) book(lerp(BX, 226, q), y, lerp(1, 0.55, q), -Math.sin(q * Math.PI) * 0.15, B); return;
  }
  if (k <= 0 || k >= 1) return;
  const x = lerp(BX, BIN[i].x, k), y = lerp(TOP - 95, FLOOR - 70, k) - Math.sin(k * Math.PI) * 330 * (1 - 0.25 * k), s = lerp(1, 0.6, k);
  c.save(); c.translate(x, y); c.rotate(-k * TAU * 1.12); book(0, 95 * s, s, 0, B); c.restore();
}
function puff(t, t0, x, y, n, spread, seed) {
  const a = t - t0; if (a < 0 || a > 1.3) return;
  for (let i = 0; i < n; i++) { const d = (rnd(seed + i) - 0.5) * 2, k = 1 - Math.exp(-a * 3); c.globalAlpha = 0.55 * (1 - a / 1.3); disc(x + d * spread * k, y - (8 + rnd(seed + i + 40) * spread * 0.6) * k, 4 + rnd(seed + i + 80) * 6 + a * 8, '#d8cfbd', null); }
  c.globalAlpha = 1;
}
function crates(t) {
  // the shelf for books that must wait
  rr(28, SHELF, 296, 13, 2, '#8a5a38'); for (const x of [48, 292]) poly([[x, SHELF + 13], [x + 12, SHELF + 13], [x, SHELF + 40]], '#64402a');
  [[70, 2031, '#3c4f6b'], [146, 2039, '#6d5340']].forEach(([x, y, col]) => { book(x, SHELF, 0.42, 0, {color: col}); tag(x, SHELF - 40, y); });
  if (t >= BOOKS[2].go + SHELVE) { book(226, SHELF, 0.55, 0, BOOKS[2]); const k = seg(t, BOOKS[2].go + SHELVE + 0.1, BOOKS[2].go + SHELVE + 0.4); if (k) tag(226, SHELF - 46, 2046, k * 1.25); }
  rr(44, SHELF + 17, 264, 33, 4, '#f6ecd0', INK, 2.5); text('Still in copyright', 176, SHELF + 34, `500 27px ${SERIF}`, INK);
  BIN.forEach((b, i) => {
    const land = BOOKS[i].go + FLY, k = t - land, wob = k > 0 && k < 0.5 ? Math.sin(k * 30) * 0.04 * (1 - k * 2) : 0;
    c.save(); c.translate(b.x, FLOOR); c.rotate(wob);
    c.fillStyle = 'rgba(20,10,10,.4)'; c.beginPath(); c.ellipse(0, 2, 84, 9, 0, 0, TAU); c.fill();
    book(-34, -44, 0.52, -0.2, anon(i)); if (k >= 0) book(16, -38, 0.6, 0.16, BOOKS[i]); else book(20, -50, 0.5, 0.12, anon(i + 2));
    rr(-70, -112, 140, 112, 3, '#a26d45'); for (const y of [-76, -38]) line([[-68, y], [68, y]], '#64402a', 3); for (const x of [-58, 58]) rr(x - 7, -112, 14, 112, 1, '#8a5a38', INK, 2);
    rr(-49, -91, 98, 70, 3, '#f6ecd0', INK, 2.5); b.label.forEach((l, j) => text(l, 0, -70 + j * 29, `500 27px ${SERIF}`, INK));
    c.restore(); puff(t, land, b.x, FLOOR - 100, 12, 90, 7 + i * 30);
  });
}
function tag(x, y, year, s = 0.95) { c.save(); c.translate(x, y); c.scale(s, s); rr(-27, -13, 54, 27, 4, '#fff8e4', INK, 2.2); text(String(year), 0, 1.5, `500 20px ${MONO}`, RED); c.restore(); }

// --- furniture
function desk() {
  const x = 520, w = 420, wood = '#8a5a38', dk = '#64402a';
  rr(x + 22, TOP, 20, FLOOR - TOP, 2, dk); rr(x + w - 42, TOP, 20, FLOOR - TOP, 2, dk); rr(x + 42, TOP + 10, w - 84, 40, 0, dk);
  poly([[x + 3, TOP], [x + w - 2, TOP], [x + w - 18, TOP - 30], [x + 24, TOP - 30]], '#a26d45'); rr(x, TOP - 2, w, 16, 3, wood);
}
function belt(t) {
  const x0 = 946, y = TOP, off = -beltAt(t) * GAP;
  for (const x of [1010, 1290, 1570]) rr(x, y + 30, 18, FLOOR - y - 30, 2, '#5d5a60');
  poly([[x0 + 6, y], [VW + 9, y], [VW + 9, y - 28], [x0 + 24, y - 28]], '#4b474f');
  for (let i = -1; i < 26; i++) { const x = x0 + 18 + (((i * 30 + off) % 780) + 780) % 780; line([[x, y - 2], [x + 11, y - 26]], 'rgba(255,255,255,.13)', 3); }
  rr(x0, y - 2, VW - x0 + 20, 36, 16, '#6f6a72');
  for (let x = x0 + 24; x < VW + 20; x += 50) { disc(x, y + 16, 12, '#a9a29a', INK, 2.5); const a = off / 12; line([[x - Math.cos(a) * 8, y + 16 - Math.sin(a) * 8], [x + Math.cos(a) * 8, y + 16 + Math.sin(a) * 8]], INK, 2.5); }
}
function clipboard(t) {
  const born = seg(t, 21.4, 21.8); if (!born || t > MAP + 0.2) return;
  const gone = seg(t, HAT + 0.3, MAP), flat = seg(t, BELL + 0.8, BELL + 1.3) * (1 - bounce(clamp((t - UP) / 0.45)) * (t > UP));
  c.save(); c.translate(860, TOP - 10 + (1 - born) * 60 + hop(t, 20)); c.globalAlpha = born * (1 - gone); c.scale(1, Math.max(0.09, 1 - flat * 0.92));
  rr(-72, -200, 144, 200, 6, '#9a6b42'); rr(-63, -186, 126, 178, 2, '#fffdf6', INK, 2.5); rr(-22, -209, 44, 22, 5, '#b9b4ab', INK, 2.5);
  TICKS.forEach(([s, at], i) => {
    const y = -164 + i * 25, k = clamp((t - at) / 0.2); text(s, -35, y + 1, `500 15px ${SERIF}`, INK, 'left');
    c.strokeStyle = INK; c.lineWidth = 1.8; c.strokeRect(-55, y - 7, 14, 14);
    if (k) line([[-54, y], [lerp(-54, -49, k), lerp(y, y + 6, k)], ...(k > 0.4 ? [[lerp(-49, -38, k), lerp(y + 6, y - 11, k)]] : [])], GREEN, 4);
  });
  if (t >= SLAM) { c.save(); c.translate(0, -38); c.rotate(-0.13); c.globalAlpha *= 0.93; rr(-54, -21, 108, 42, 6, null, RED, 4); text('RIGHTS OK', 0, 1, `800 17.5px ${SANS}`, RED); c.restore(); }
  else { c.setLineDash([5, 5]); rr(-54, -60, 108, 42, 6, null, 'rgba(60,50,60,.45)', 2); c.setLineDash([]); text('Rights', 0, -38, `500 18px ${SERIF}`, 'rgba(60,50,60,.6)'); }
  c.restore(); c.globalAlpha = 1;
}
function bell(t) {
  const k = t - BELL, r = k > 0 && k < 1 ? Math.sin(k * 45) * 0.08 * (1 - k) : 0;
  c.save(); c.translate(588, TOP - 12 + hop(t, 16)); c.rotate(r); rr(-22, -6, 44, 8, 3, '#5d4132', INK, 2.5); c.beginPath(); c.arc(0, -6, 18, Math.PI, 0); c.closePath(); c.fillStyle = '#e0b64a'; c.fill(); c.strokeStyle = INK; c.lineWidth = 3; c.stroke(); rr(-4, -31 + (k > 0 && k < 0.12 ? 4 : 0), 8, 8, 3, '#b08a3e', INK, 2.2); c.restore();
  if (k > 0 && k < 0.7) for (const s of [-1, 1]) for (let i = 0; i < 2; i++) { c.globalAlpha = 1 - k / 0.7; c.beginPath(); c.arc(588, TOP - 22, 30 + i * 13 + k * 25, s > 0 ? -0.7 : Math.PI - 0.1, s > 0 ? 0.1 : Math.PI + 0.7); c.strokeStyle = '#ffe9a8'; c.lineWidth = 3.5; c.stroke(); } c.globalAlpha = 1;
}

// --- the person: jacket, elbow patches, face out of frame
function where(t) { return t < WALK[1] ? lerp(1760, 985, seg(t, ...WALK)) : lerp(985, 1780, Math.pow(clamp((t - LEAVE[0]) / (LEAVE[1] - LEAVE[0])), 1.3)); }
function person(t, front) {
  if (t < WALK[0] || t > LEAVE[1]) return;
  const x = where(t), moving = seg(t, WALK[0], WALK[0] + 0.2) * (1 - seg(t, WALK[1] - 0.3, WALK[1])) + seg(t, LEAVE[0], LEAVE[0] + 0.25), step = x / 38, skin = '#8a5a3c', tweed = '#6f6048', dark = '#574b38';
  const lean = seg(t, WALK[1], WALK[1] + 0.4) * (1 - seg(t, UP + 0.3, UP + 0.8)) * 0.09;
  c.save(); c.translate(x, FLOOR - 452 * K); c.scale(K, K); c.translate(0, 440); c.rotate(-lean); c.translate(0, -440 - Math.abs(Math.sin(step)) * 4 * moving);
  if (!front) {
    const sw = Math.sin(step) * 24 * moving;
    for (const [hx, fx, col] of [[22, 26 - sw, '#2f3542'], [-20, -24 + sw, '#3b4252']]) { tube([[hx, 238], [lerp(hx, fx, 0.55) - 7 * moving, 338], [fx, 432]], 38, col); c.beginPath(); c.roundRect(fx - 38, 432, 58, 20, [14, 9, 4, 4]); c.fillStyle = '#3a2a22'; c.fill(); c.strokeStyle = INK; c.lineWidth = 3; c.stroke(); }
    tube([[62, 56], [74, 140], [52, 196]], 26, dark); disc(50, 204, 12, skin);
    rr(-17, -40, 34, 70, 8, skin);
    c.beginPath(); c.moveTo(-26, 12); c.quadraticCurveTo(-74, 18, -78, 60); c.lineTo(-72, 262); c.lineTo(72, 262); c.lineTo(78, 60); c.quadraticCurveTo(74, 18, 26, 12); c.closePath(); c.fillStyle = tweed; c.fill(); c.strokeStyle = INK; c.lineWidth = 3; c.stroke();
    for (let i = 0; i < 46; i++) line([[-64 + rnd(i) * 128, 40 + rnd(i + 60) * 210], [-60 + rnd(i) * 128, 44 + rnd(i + 60) * 210]], 'rgba(255,235,190,.16)', 2);
    poly([[-24, 10], [24, 10], [-2, 120]], '#f4efe2'); poly([[-7, 24], [7, 24], [9, 84], [0, 100], [-9, 84]], '#1f5f8b', INK, 2.2); poly([[-26, 10], [-46, 34], [-4, 132]], dark, INK, 2.5); poly([[26, 10], [44, 34], [-4, 132]], dark, INK, 2.5);
    rr(20, 140, 40, 7, 2, dark, INK, 2); rr(30, 126, 6, 16, 2, RED, INK, 1.6);
    c.restore(); return;
  }
  c.restore();
  // the stamping arm, in scene coordinates
  const sx = x - 62 * K - lean * 420, sy = FLOOR - 452 * K + 62 * K, rest = [x - 118, 262], high = [x - 150, 60], down = [868, TOP - 143];
  let h = rest; const raise = seg(t, WALK[1] + 0.15, WALK[1] + 0.85), fall = clamp((t - (SLAM - 0.13)) / 0.13), back = seg(t, SLAM + 0.35, UP + 0.2);
  if (t > WALK[1]) { h = [lerp(rest[0], high[0], raise), lerp(rest[1], high[1], raise)]; h = [lerp(h[0], down[0], fall * fall), lerp(h[1], down[1], fall * fall)]; h = [lerp(h[0], x - 14, back), lerp(h[1], 296, back)]; }
  const [ex, ey] = elbow(sx, sy, h[0], h[1], 118, 122, 1);
  c.save(); c.translate(h[0], h[1]);
  rr(-15, -30, 30, 66, 13, '#b5483a'); rr(-10, 32, 20, 38, 3, '#8a5a38'); poly([[-26, 68], [26, 68], [44, 96], [-44, 96]], '#a26d45'); rr(-54, 95, 108, 26, 4, '#8a5a38'); rr(-50, 120, 100, 10, 2, RED, INK, 2.5); c.restore();
  tube([[sx, sy], [ex, ey], [h[0], h[1]]], 27, tweed); disc(ex, ey, 13, '#a9793f', INK, 2.5); tube([[lerp(ex, h[0], 0.82), lerp(ey, h[1], 0.82)], [h[0], h[1]]], 17, '#f4efe2'); disc(h[0], h[1], 17, skin); for (let i = 0; i < 3; i++) line([[h[0] - 15, h[1] - 8 + i * 9], [h[0] + 3, h[1] - 9 + i * 9]], INK, 2);
}

// --- Theon
function scoutHat(y, a = 0) {
  c.save(); c.translate(0, y); c.rotate(a);
  c.beginPath(); c.moveTo(-34, -4); c.quadraticCurveTo(-32, -44, -14, -48); c.quadraticCurveTo(0, -40, 14, -48); c.quadraticCurveTo(32, -44, 34, -4); c.closePath(); c.fillStyle = '#a88452'; c.fill(); c.strokeStyle = INK; c.lineWidth = 3; c.stroke();
  line([[0, -43], [0, -22]], '#7d5f38', 2.5); poly([[-34, -15], [34, -15], [35, -4], [-35, -4]], '#6e2b2b', INK, 2.2);
  c.beginPath(); c.ellipse(0, -2, 72, 9, 0, 0, TAU); c.fillStyle = '#b8935e'; c.fill(); c.strokeStyle = INK; c.lineWidth = 3; c.stroke(); disc(0, -10, 4.5, '#e8c25a', INK, 1.8);
  c.restore();
}
function hardHat(y) {
  c.save(); c.translate(0, y); c.beginPath(); c.moveTo(-46, 0); c.bezierCurveTo(-46, -52, 46, -52, 46, 0); c.closePath(); c.fillStyle = '#f2b632'; c.fill(); c.strokeStyle = INK; c.lineWidth = 3; c.stroke();
  c.beginPath(); c.roundRect(-9, -44, 18, 40, 6); c.fillStyle = '#f8cd64'; c.fill(); c.lineWidth = 2.2; c.stroke(); rr(-54, -6, 122, 9, 4, '#f2b632'); c.restore();
}
function lensIn(hx, hy, a, r, label) {
  c.save(); c.translate(hx, hy); c.rotate(a); line([[0, 6], [0, -24]], INK, 14); line([[0, 6], [0, -24]], '#8a5a38', 8); c.translate(0, -24 - r); c.rotate(-a);
  disc(0, 0, r, label ? '#fbf4df' : 'rgba(205,232,255,.35)', INK, 11); disc(0, 0, r, null, TIN.trim, 5.5);
  if (label) { text('Dover', 0, -14, `500 19px ${SERIF}`, '#5a4a3a'); text('1965', 0, 10, `500 31px ${SERIF}`, RED); }
  c.restore();
}
const cur = t => BOOKS.findIndex(B => t >= B.arrive - 0.3 && t < B.go);
function theon(t) {
  const i = cur(t), s = SAY.find(q => t >= q[0] && t < q[1]), talk = s && t < s[0] + Math.min(1.9, s[1] - s[0] - 0.3), scan = 1 - seg(t, 2.5, 3.1);
  let hand = [92, -150], lens = 0, label = 0, tilt = 0.03, look = [4, 2], wide = 0;
  const reach = (a, b) => seg(t, a, a + 0.35) * (1 - seg(t, b - 0.3, b));
  if (scan) tilt = -0.03 + Math.sin(t * 1.6) * 0.05;
  [0, 1].forEach(j => { const g = BOOKS[j].go, k = seg(t, g - 0.45, g - 0.1) * (1 - seg(t, g + 0.05, g + 0.7)), w = seg(t, g - 0.05, g + 0.18) * (1 - seg(t, g + 0.5, g + 1)); if (k || w) { hand = [lerp(lerp(92, 142, k), 60, w), lerp(lerp(-150, -196, k), -286, w)]; tilt -= 0.14 * w; look = w > 0.3 ? [-3, -4] : look; } });
  { const g = BOOKS[2].go, k = reach(g - 0.4, g + 0.9); if (k) { hand = [lerp(92, lerp(142, 60, seg(t, g, g + 0.5)), k), lerp(-150, lerp(-196, -282, seg(t, g, g + 0.5)), k)]; look = [-2, -4]; } }
  lens = Math.max(reach(4.1, 6.3), reach(8.5, 12.7), reach(15, 17.9), reach(21.6, 24.7)); label = t > 10.2 && t < 12.7;
  if (lens) { const drift = label ? 0 : Math.sin(t * 2.6) * 10; hand = [lerp(92, 137 + drift * 0.4, lens), lerp(-150, (label ? -150 : -168) + drift, lens)]; tilt = 0.03 + 0.08 * lens; look = [5, 3 + drift * 0.15]; }
  { const k = reach(BELL - 0.45, BELL + 0.35), p = seg(t, BELL - 0.12, BELL) * (1 - seg(t, BELL + 0.02, BELL + 0.2)); if (k) hand = [lerp(92, 128, k), lerp(-150, -188, k) + p * 26]; }
  if (t > WALK[0] + 0.4 && t < LEAVE[1] - 0.4) { look = [5, -3]; tilt = -0.07; }
  if (t > SLAM && t < SLAM + 1.1) { wide = 1 - seg(t, SLAM + 0.7, SLAM + 1.1); }
  const map = seg(t, MAP - 0.2, MAP + 0.4) * (1 - seg(t, 36.6, 37)); if (map) { tilt = 0.06 * map; look = [5, 1]; hand = [lerp(92, 116, map), lerp(-150, -196, map)]; }
  const cheer = Math.max(seg(t, 36.9, 37.2), reach(UP + 0.3, LEAVE[0] + 0.7)); if (cheer) { hand = [96, lerp(-160, -262, cheer) + Math.sin(t * 13) * 5 * cheer]; tilt = -0.05 + Math.sin(t * 6) * 0.03; look = [3, -2]; }
  if (talk) tilt += Math.sin(t * 9) * 0.016;
  c.save(); c.translate(RX, FLOOR + hop(t, 24)); c.scale(K, K);
  c.fillStyle = 'rgba(20,10,10,.35)'; c.beginPath(); c.ellipse(20, 1, 92, 8, 0, 0, TAU); c.fill();
  robot('001138', {brand: CLAUDE, wake: 1, tilt, bob: Math.sin(t * 2.2) * 0.8, spin: t * 1.5, rpm: clamp(0.35 + 0.1 * Math.sin(t * 3) + wide * 0.5), look, lid: wide ? 1.25 : (t * 0.29) % 1 < 0.035 ? 0.1 : 1, cart: 0, far: null, head() {
    if (talk) rr(11, -18, 24, 5 + Math.abs(Math.sin(t * 13)) * 6, 3, '#241d2b', null);
    const top = -138, off = seg(t, HAT, HAT + 0.35), on = clamp((t - HAT - 0.3) / 0.35), pop = hop(t, 26);
    if (off < 1) { c.globalAlpha = 1 - off * off; scoutHat(top + pop - off * 90, off * 0.9 + (pop ? pop * -0.004 : 0)); c.globalAlpha = 1; }
    if (on > 0) hardHat(top - (1 - on * on) * 120);
    if (scan > 0.02) { const y = lerp(-20, -47, scan); c.globalAlpha = Math.min(1, scan * 2); for (const [x, col] of [[10, '#3a3540'], [32, '#4a4452']]) { rr(x - 10, y - 12, 34, 24, 5, col); rr(x + 20, y - 15, 24, 30, 5, col); } c.fillStyle = 'rgba(190,225,255,.85)'; c.fillRect(70, y - 10, 5, 20); c.globalAlpha = 1; }
  }, arms() {
    poly([[-30, -219], [34, -219], [20, -203], [6, -208], [-10, -200]], '#c23a2b', INK, 2.5); disc(6, -211, 5, '#e8c25a', INK, 2);   // neckerchief
    if (scan > 0.02) hand = [lerp(92, 78, scan), lerp(-150, -262, scan)];
    arm(56, -190, hand[0], hand[1], TIN.shade, false);
    if (lens > 0.05) { c.save(); c.scale(1, 1); lensIn(hand[0], hand[1], lerp(0.2, 0.62, lens), label ? 37 : 29, label); disc(hand[0], hand[1], 8, TIN.body, INK, 2.5); c.restore(); }
  }});
  c.restore();
  if (i === 0) ['Etiquette', 'Epitaphs', 'Calendars'].forEach((w, j) => {   // what is really inside the first book
    const a = (t - 4.3 - j * 0.45) / 2; if (a <= 0 || a >= 1) return;
    c.save(); c.translate(BX + 30 + [70, 118, 84][j] * a ** 0.6 + 40 * a, TOP - 150 + [20, 74, 124][j] * 1 - 34 * a); c.rotate(-0.12 + j * 0.13 + Math.sin(a * 6) * 0.05); c.globalAlpha = Math.min(1, a * 6, (1 - a) * 4); rr(-52, -17, 104, 34, 3, '#fffdf6', INK, 2.5); text(w, 0, 1, `500 23px ${SERIF}`, INK); c.restore(); c.globalAlpha = 1;
  });
}

// --- the survey: the book unrolls into a map of itself
function survey(t) {
  if (t < HAT + 0.4) return;
  const k = seg(t, HAT + 0.5, HAT + 0.9), x = 590, y = TOP - 12;               // a surveyor's level on the desk
  c.save(); c.globalAlpha = k; c.translate(x, y + (1 - k) * -60); for (const d of [-22, 0, 22]) line([[0, -58], [d, 0]], INK, 7); for (const d of [-22, 0, 22]) line([[0, -58], [d, 0]], '#c89a4a', 3.5);
  rr(-13, -68, 26, 12, 3, '#6f6a72'); rr(-32, -88, 62, 21, 6, '#2f6f8f'); rr(28, -92, 15, 29, 4, '#3a3540'); rr(-42, -84, 12, 13, 3, '#3a3540'); c.restore(); c.globalAlpha = 1;
  const u = seg(t, MAP, MAP + 0.9); if (!u) return;
  const mx = 802, my = 34, mw = 290, mh = 344 * u, clipTo = () => { c.beginPath(); c.rect(mx, my, mw, mh); c.clip(); };
  if (t > MAP + 0.5 && t < 36.4) { c.setLineDash([9, 9]); c.lineDashOffset = -t * 60; line([[x + 46, y - 78], [mx, 90 + ((t - MAP) * 100) % 270]], 'rgba(255,120,90,.85)', 3); c.setLineDash([]); }
  c.fillStyle = 'rgba(20,10,10,.3)'; c.fillRect(mx + 9, my + 9, mw, mh);
  c.save(); clipTo(); c.fillStyle = '#f3e4bd'; c.fillRect(mx, my, mw, 344);
  for (let r = 0; r < 5; r++) for (const [a, b] of [[mx + 215, my + 90], [mx + 80, my + 262]]) { c.beginPath(); c.ellipse(a, b, 22 + r * 19, 13 + r * 13, 0.3, 0, TAU); c.strokeStyle = 'rgba(150,110,50,.28)'; c.lineWidth = 2; c.stroke(); }
  text('Théorie analytique de la chaleur', mx + mw / 2, my + 27, `500 20px ${SERIF}`, INK);
  const pt = q => [mx + 34 + q * 212 + Math.sin(q * 9) * 5, my + 266 - q * 150 + Math.sin(q * 11 + 1) * 34], walk = seg(t, MAP + 0.7, 35.5);
  for (let q = 0; q < walk; q += 0.02) disc(...pt(q), 2.3, '#9a4a35', null);
  for (let j = 0; j < 9; j++) { const q = j / 8, s = clamp((walk - q) * 14 + (j === 8 && walk >= 1 ? 1 : 0)); if (s <= 0) continue; const [a, b] = pt(q), h = 40 * bounce(s); line([[a, b], [a, b - h]], INK, 3); poly([[a + 1, b - h], [a + 27, b - h + 9], [a + 1, b - h + 18]], j % 2 ? '#1f6fa3' : '#c23a2b', INK, 2); text(String(j + 1), a + 9, b - h + 9.5, `600 13px ${SANS}`, '#fff'); disc(a, b, 3.5, INK, null); }
  for (let j = 0; j < 21; j++) { const s = clamp((t - 35.2 - j * 0.045) / 0.15); if (!s) continue; const a = mx + 21 + j * 12.4, b = my + 318; c.save(); c.translate(a, b); c.scale(s, s); rr(-5.5, -8, 11, 16, 1, '#fffdf6', INK, 1.6); line([[-3, 4], [0, -3], [3, 4]], '#1f6fa3', 1.5); c.restore(); }
  c.restore();
  c.strokeStyle = INK; c.lineWidth = 3; c.strokeRect(mx, my, mw, mh);
  for (const q of [my - 8, my + mh - 8]) { rr(mx - 16, q, mw + 32, 17, 8, '#a26d45'); disc(mx - 18, q + 8, 8, '#8a5a38'); disc(mx + mw + 18, q + 8, 8, '#8a5a38'); }
}

function wrap(s, max) { const out = ['']; for (const w of s.split(' ')) { const q = (out.at(-1) + ' ' + w).trim(); if (c.measureText(q).width > max && out.at(-1)) out.push(w); else out[out.length - 1] = q; } return out; }
function bubble(t) {
  const s = SAY.find(q => t >= q[0] && t < q[1]); if (!s) return;
  const k = seg(t, s[0], s[0] + 0.18) * (s[1] > END ? 1 : 1 - seg(t, s[1] - 0.14, s[1])), font = `500 31px ${SANS}`; c.font = font;
  const tight = t > BELL - 0.4, lines = wrap(s[2], tight ? 236 : 400), w = Math.max(...lines.map(l => c.measureText(l).width)) + 44, h = lines.length * 38 + 28, x = 532, y = Math.max(16, (tight ? 172 : 170) - h);
  c.save(); c.globalAlpha = k; c.translate(x, y + h); c.scale(0.9 + 0.1 * k, 0.9 + 0.1 * k); c.translate(-x, -y - h);
  rr(x, y, w, h, 16, '#fffdf6'); c.beginPath(); c.moveTo(x + 24, y + h - 2); c.lineTo(x - 6, y + h + 34); c.lineTo(x + 54, y + h - 2); c.fillStyle = '#fffdf6'; c.fill(); line([[x + 24, y + h], [x - 6, y + h + 34], [x + 54, y + h]], INK, 3);
  lines.forEach((l, i) => text(l, x + 22, y + 33 + i * 38, font, INK, 'left')); c.restore();
}

function action(t) {
  crates(t); lampShadeAt(t);
  person(t, false);
  belt(t); desk();
  const p = beltAt(t);
  for (let j = 7; j >= 0; j--) {                              // the queue on the belt
    const B = BOOKS[j]; if (B && t >= B.go) continue;
    if (j === 3 && t > HAT) { const k = seg(t, HAT + 0.4, MAP); book(BX + 30 * k, TOP - 8, 1, 0, B); continue; }
    const x = BX + (j - p) * GAP; if (x > VW + 100 || j - p < -0.01) continue;
    book(x, TOP - 8 + hop(t, j === 3 ? 18 : 10), j - p > 0.6 ? 0.92 : lerp(1, 0.92, clamp((j - p) / 0.6)), Math.sin(p * 30 + j) * 0.012, B || anon(j));
  }
  if (t < HAT + 0.4) bell(t); clipboard(t); survey(t);
  theon(t); person(t, true);
  puff(t, SLAM, 860, TOP - 10, 18, 150, 90); BOOKS.forEach((B, i) => { if (i < 3) flying(i, t); });
  if (t > SLAM && t < SLAM + 0.35) for (let i = 0; i < 11; i++) { const a = Math.PI + 0.2 + i * 0.275, k = (t - SLAM) / 0.35; c.globalAlpha = 1 - k; line([[860 + Math.cos(a) * (84 + k * 50), TOP - 16 + Math.sin(a) * (40 + k * 50)], [860 + Math.cos(a) * (112 + k * 70), TOP - 16 + Math.sin(a) * (64 + k * 70)]], '#fff3cf', 5); } c.globalAlpha = 1;
  bubble(t);
}
function lampShadeAt() { c.save(); c.translate(760 * (1 - 1.35), 0); c.scale(1.35, 1.35); lampShade(760, 1); lightCone(760, 1); c.restore(); }

// where a narrow frame looks
function camera(t) {
  const home = 330, left = 0; let x = home;
  BOOKS.slice(0, 3).forEach((B, i) => { const k = seg(t, B.go - 0.15, B.go + 0.4) * (1 - seg(t, B.go + (i === 2 ? 2.2 : 1.5) - 0.2, B.go + (i === 2 ? 2.8 : 2) - 0.1)); x = lerp(x, left, k); });
  return x + 30 * seg(t, HAT + 0.4, MAP);
}

// --- canvas plumbing: the library is drawn once
let still = null, scale = 1, now = 0;
function size() {
  const box = cv.getBoundingClientRect(); if (!box.width) return;
  const dpr = Math.min(2, devicePixelRatio || 1); cv.width = Math.round(box.width * dpr); cv.height = Math.round(box.height * dpr); scale = cv.height / VH;
  still = document.createElement('canvas'); still.width = Math.ceil(VW * scale); still.height = cv.height; use(still.getContext('2d'));
  const z = VH / 480 * scale; c.setTransform(z, 0, 0, z, -120 * z, 0); library(); c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = 'rgba(30,20,34,.2)'; c.fillRect(0, 0, still.width, still.height); use(main);
}
function draw(t) {
  if (!still) return;
  const narrow = cv.width / scale < VW - 200, pan = narrow ? Math.round(camera(t) * scale) : 0, j = jolt(t) * 7 * scale;
  use(main); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.drawImage(still, -pan, 0);
  c.setTransform(scale, 0, 0, scale, -pan, j); action(t);
}

// --- playback
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
let playing = false, last = 0;
function label() { if (!btn) return; btn.hidden = false; btn.textContent = playing ? 'Pause' : now >= END ? 'Play again' : 'Play'; }
function tick(ts) {
  if (!playing) return;
  now = Math.min(END, now + Math.min(0.1, (ts - last) / 1000)); last = ts; draw(now);
  cv.dispatchEvent(new Event('timeupdate'));
  if (now >= END) { playing = false; label(); } else requestAnimationFrame(tick);
}
function play() { if (playing) return; if (now >= END) now = 0; playing = true; last = performance.now(); label(); requestAnimationFrame(tick); }
function pause() { playing = false; label(); }
cv.scout = {play, pause, seek(t) { pause(); now = clamp(t, 0, END); draw(now); label(); }, get time() { return now; }, get ready() { return !!still; }, duration: END};
let fresh = true;                                            // a still with reduced motion starts over when played
if (btn) btn.addEventListener('click', () => { if (reduce && fresh) now = 0; fresh = false; playing ? pause() : play(); });
Promise.all([`500 24px ${SERIF}`, `500 21px ${MONO}`].map(f => document.fonts.load(f, 'Theon 0'))).catch(() => {}).then(() => {
  now = reduce ? STILL : 0; size(); draw(now); label();
  new ResizeObserver(() => { size(); draw(now); }).observe(cv);
  if (reduce) return;
  const seen = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { seen.disconnect(); if (fresh) { fresh = false; play(); } } }, {threshold: 0.6});
  seen.observe(cv);
});
})();
