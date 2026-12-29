/* Theon redraws a figure, as a short animation. A real one: Fig. 87 of Veblen and Young's Projective Geometry (1910).
   The first try has lumpy ovals, the reviewer lays a tracing of the original over it and sends it back, the second try
   matches, and a reader explores the new figure by ear, in the words of our edition. The lines and labels are those of
   the redrawn figure in the book; the ovals are ellipses fitted to the scan. Every frame is a pure function of the
   time t. Draws into <canvas id="redraw-anim">; an optional <button id="redraw-toggle"> plays, pauses and replays it.
   It plays once when it scrolls into view. With reduced motion it shows a still until asked to play. The robot and the
   library come from theon.js, which must load first. */
(() => {
const cv = document.getElementById('redraw-anim');
if (!cv || !cv.getContext) return;
const btn = document.getElementById('redraw-toggle');
const {TAU, clamp, lerp, seg, rnd, INK, TIN, MONO, SERIF, SANS, rr, poly, disc, line, text, tube, elbow, library, arm, robot} = window.Theon;
const main = cv.getContext('2d');
let c = main;
const use = (ctx, flip) => { c = window.Theon.on(ctx, flip); };

const VW = 1600, VH = 640, FLOOR = 600, K = 1.15;          // the scene; K: size of the robots
const DRAWER = 165, REV = 1335;                            // the two robots
const BX = 400, BY = 62, BW = 720, BH = 438, S = 0.82;     // the sheet on the drawing board; scale of the figure on it
const GREEN = '#2e8b57', RED = '#d0392b', LINK = '#1c6fb5';
const CLAUDE = {name: 'Claude', size: 25, color: '#d97757', glow: '#ffb585'}, GPT = {name: 'ChatGPT', size: 18.5, color: '#2f9e83', glow: '#9df0d6'};

// timeline, seconds. Each try: when each part of the figure is drawn
const PIN = 1.5, TOOL = 2.3;
const TRY = [{on: 0, a: [3.1, 3.8], xp: [4, 4.5], x: [4.7, 5.2], C1: [5.5, 7.1], C: [7.3, 8.7], end: 9.2}, {on: 16.1, a: [16.6, 17], xp: [17.1, 17.4], x: [17.5, 17.8], C1: [18, 19.4], C: [19.6, 20.9], end: 21.3}];
const LAY = [10.7, 21.6], LIFT = [14.1, 24], BAD = 11.7, CRUMPLE = 15.1, GOOD = LAY[1] + 0.9, FLIP = 24.4;
const KEYS = [26.3, 30, 33.8], END = 38, STILL = KEYS[1] + 2.9;
const VOICE = [['down', 'a', 'The common tangent a of the two conics, a nearly horizontal line along the bottom.'],
  ['right', 'A', 'The point A on the line a, drawn as a small circle, where both conics touch a.'],
  ['right', 'C1', 'The conic C sub 1 squared, the larger oval, touching a at A and touched by x prime at its upper right.']];
const SAY = [[9.2, 10.7, 'd', 'Perfect!'], [BAD, 14.1, 'r', 'Bumpy polygons, not conics!'], [14.2, 15.2, 'd', 'Oh.'], [GOOD, 24.1, 'r', 'Now it matches!']];

// --- the figure: 854 by 438, y upward
const ELL = {C1: [309.3, 245.9, 219.7, 152.3, 0.082], C: [360.3, 205, 205, 109.1, 0.147]};
const LINES = {a: [[18.5, 91.7], [826.9, 95.7]], xp: [[431.2, 389.4], [823, 65]], x: [[483.8, 317.5], [824, 68]]};
const PTS = {A: [300.5, 93.1], R: [786.2, 95.5]};
function around([cx, cy, a, b, th], u, r = 1) { const p = a * Math.cos(u) * r, q = b * Math.sin(u) * r; return [cx + p * Math.cos(th) - q * Math.sin(th), 438 - cy - p * Math.sin(th) - q * Math.cos(th)]; }
const smooth = e => Array.from({length: 121}, (_, i) => around(e, -Math.PI / 2 - i / 120 * TAU));
function lumpy(e, n, salt) {                                // corners joined by nearly straight strokes
  const v = Array.from({length: n}, (_, i) => around(e, -Math.PI / 2 - (i + (rnd(i + salt) - 0.5) * 0.5) / n * TAU, i ? 1.01 + (rnd(i * 3 + salt) - 0.5) * 0.17 : 1)), out = [];
  for (let i = 0; i < n; i++) { const [p, q, r, s] = [-1, 0, 1, 2].map(d => v[(i + d + n) % n]); for (let j = 0; j < 12; j++) { const k = j / 12, k2 = k * k, k3 = k2 * k, m = 0.2; out.push([0, 1].map(z => (2 * k3 - 3 * k2 + 1) * q[z] + (k3 - 2 * k2 + k) * m * (r[z] - p[z]) + (3 * k2 - 2 * k3) * r[z] + (k3 - k2) * m * (s[z] - q[z]))); } }
  out.push(out[0]); return Object.assign(out, {corners: v.slice(1)});
}
const GOODP = {C1: smooth(ELL.C1), C: smooth(ELL.C)}, BADP = {C1: lumpy(ELL.C1, 9, 4), C: lumpy(ELL.C, 8, 21)};
for (const k in LINES) { const p = LINES[k].map(([x, y]) => [x, 438 - y]); GOODP[k] = BADP[k] = p; }
const PARTS = ['a', 'xp', 'x', 'C1', 'C'];
const upTo = (p, k) => { if (k >= 1) return p; const f = k * (p.length - 1), i = Math.floor(f), q = p[i], r = p[Math.min(i + 1, p.length - 1)]; return [...p.slice(0, i + 1), [lerp(q[0], r[0], f - i), lerp(q[1], r[1], f - i)]]; };
function figure(o) {                                        // o: paths, at(part) 0 to 1, color, w, labels 0 to 1, hi: the part lit up
  for (const k of PARTS) { const p = o.at ? o.at(k) : 1; if (p <= 0) continue; const pts = upTo(o.paths[k], p), lit = o.hi === k; if (lit) line(pts, '#ffc93c', 17); line(pts, lit ? LINK : o.color, lit ? 6.5 : o.w); }
  const l = o.labels ?? 1; if (l <= 0) return;
  for (const k in PTS) { const [x, y] = PTS[k], lit = o.hi === k; if (lit) disc(x, 438 - y, 30, '#ffc93c', null); disc(x, 438 - y, (lit ? 12 : 7) * l, '#fff', lit ? LINK : o.color, lit ? 5 : o.w * 0.8); }
  if (o.bare) return;
  const f = `italic 500 ${38 * l}px ${SERIF}`, sm = `500 ${23 * l}px ${SERIF}`, col = k => o.hi === k ? LINK : o.color;
  text('A', 302, 384, f, col('A')); text('a', 590, 366, f, col('a')); text('x', 620, 254, f, o.color); text('x', 640, 190, f, o.color); text('′', 657, 182, f, o.color);
  text('C', 150, 56, f, col('C1')); text('2', 171, 43, sm, col('C1')); text('1', 168, 71, sm, col('C1')); text('C', 250, 120, f, o.color); text('2', 271, 107, sm, o.color);
}
const onSheet = fn => { c.save(); c.translate(BX + (BW - 854 * S) / 2, BY + 6); c.scale(S, S); fn(); c.restore(); };
const toScene = ([x, y]) => [BX + (BW - 854 * S) / 2 + x * S, BY + 6 + y * S];

// --- the original, cut from the scan: first on the board, then pinned to the shelf
function original(t) {
  const k = seg(t, PIN, PIN + 0.7), s = lerp(1, 0.345, k), x = lerp(BX, 46, k), y = lerp(BY, 12, k);
  c.save(); c.translate(x, y); c.rotate(-0.025 * k); c.scale(s, s);
  rr(0, 0, BW, BH, 3, '#e4dcc0', INK, 3 / s);
  for (let i = 0; i < 26; i++) { c.fillStyle = `rgba(120,95,50,${0.03 + rnd(i) * 0.05})`; c.beginPath(); c.arc(rnd(i + 40) * BW, rnd(i + 80) * BH, 6 + rnd(i + 9) * 46, 0, TAU); c.save(); c.clip(); c.fillRect(2, 2, BW - 4, BH - 4); c.restore(); }
  c.translate((BW - 854 * S) / 2, 6); c.scale(S, S); figure({paths: GOODP, color: '#3a332c', w: lerp(4.4, 6.5, k)}); text('Fig. 87', 427, 462, `500 38px ${SERIF}`, '#3a332c'); c.restore();
  if (k > 0.9) disc(46 + 122, 20, 6, RED, INK, 2);
}
function stand() {
  for (const [a, b] of [[520, 470], [1000, 1050]]) { line([[a, 480], [b, FLOOR]], INK, 20); line([[a, 480], [b, FLOOR]], '#7d4f31', 14); }
  rr(490, 542, 540, 13, 4, '#7d4f31');
}
const frame = () => { rr(BX - 16, BY - 14, BW + 32, BH + 30, 6, '#a26d45'); rr(BX - 24, BY + BH + 8, BW + 48, 16, 5, '#8a5a38'); };
function sheet(i, t) {                                      // one try
  const T = TRY[i], q = seg(t, T.on, T.on + 0.3), fall = i ? 1 - q : 0, cr = i ? 0 : seg(t, CRUMPLE, CRUMPLE + 0.5);
  if (t < T.on || (!i && t > CRUMPLE + 0.5)) return;
  c.save(); if (cr) { c.translate(BX + BW / 2, BY + BH / 2); c.rotate(cr * 1.2); c.scale(1 - cr * 0.9, 1 - cr * 0.84); c.translate(-BX - BW / 2, -BY - BH / 2); }
  c.translate(0, -fall * 520); rr(BX, BY, BW, BH, 2, '#fffdf6');
  for (const [x, y] of [[BX + 6, BY + 6], [BX + BW - 6, BY + 6]]) disc(x, y, 5, '#c9a24a', INK, 2);
  onSheet(() => figure({paths: i ? GOODP : BADP, at: k => clamp((t - T[k][0]) / (T[k][1] - T[k][0])), labels: seg(t, T.end - 0.5, T.end - 0.1), color: INK, w: 5}));
  if (!i && t > BAD) { const b = Math.min(1, (t - BAD) * 3) * (0.82 + 0.18 * Math.sin((t - BAD) * 7)); onSheet(() => { for (const k of ['C1', 'C']) for (const [x, y] of BADP[k].corners) { c.globalAlpha = 0.3 * b; disc(x, y, 30, RED, null); c.globalAlpha = b; disc(x, y, 20, null, RED, 5); } }); c.globalAlpha = 1; }
  if (cr > 0.25) for (let n = 0; n < 16; n++) { c.globalAlpha = cr; line([[BX + rnd(n) * BW, BY + rnd(n + 20) * BH], [BX + rnd(n + 40) * BW, BY + rnd(n + 60) * BH]], '#a9a294', 9); }
  c.restore(); c.globalAlpha = 1;
}
function ball(t) {
  const k = clamp((t - CRUMPLE - 0.5) / 0.65), [x, y] = [lerp(BX + BW / 2, 352, k), lerp(BY + BH / 2, 540, k) - Math.sin(k * Math.PI) * 120];
  if (t < CRUMPLE + 0.5) return; c.save(); c.translate(x, y); c.rotate(k * -9);
  poly(Array.from({length: 11}, (_, i) => { const a = i / 11 * TAU, r = 27 + rnd(i + 3) * 10; return [Math.cos(a) * r, Math.sin(a) * r]; }), '#f3efe2'); line([[-18, -8], [2, 3], [14, -14]], '#a9a294', 3); line([[-10, 16], [2, 3], [20, 10]], '#a9a294', 3); c.restore();
}
function basket() { poly([[314, 536], [390, 536], [380, FLOOR], [324, FLOOR]], '#6f7f86'); for (let i = 1; i < 5; i++) line([[314 + i * 15.2, 538], [324 + i * 11.2, FLOOR - 2]], '#4e5c63', 2.5); rr(309, 530, 86, 10, 4, '#8fa0a8'); }
function tracing(t) {                                       // the reviewer's tracing of the original, on clear film
  for (const i of [0, 1]) {
    const k = seg(t, LAY[i], LAY[i] + 0.75) * (1 - seg(t, LIFT[i], LIFT[i] + 0.55)); if (k <= 0) continue;
    c.save(); c.translate((1 - k) * 800, 0); rr(BX - 6, BY + 4, BW + 12, BH - 12, 4, 'rgba(196,226,244,.34)', '#5d7f95', 3);
    const ok = i ? seg(t, GOOD, GOOD + 0.3) : 0; onSheet(() => figure({paths: GOODP, color: ok > 0.5 ? GREEN : '#2f86c9', w: ok ? 5 + 4 * Math.sin(clamp((t - GOOD) / 0.7) * Math.PI) : 4, bare: true}));
    if (ok) { c.save(); c.translate(BX + BW - 74, BY + 74); c.scale(ok, ok); disc(0, 0, 40, GREEN, '#fff', 5); line([[-19, 1], [-5, 16], [20, -14]], '#fff', 10); c.restore(); }
    c.restore();
  }
}

// --- the other side of the board: the figure on a web page
const lit = t => { let j = -1; KEYS.forEach((k, i) => { if (t >= k) j = i; }); return j; };
function screen(t) {
  rr(BX - 16, BY - 40, BW + 32, BH + 64, 12, '#3b3743'); rr(BX - 4, BY - 6, BW + 8, BH + 16, 4, '#fff');
  for (let i = 0; i < 3; i++) disc(BX + 10 + i * 22, BY - 23, 6, ['#e0705c', '#e8b84a', '#6fb36a'][i], null); text('Fig. 87', BX + BW / 2, BY - 22, `500 25px ${SERIF}`, '#f0ebdf');
  const j = lit(t); onSheet(() => figure({paths: GOODP, color: j < 0 ? INK : '#77727e', w: 5, hi: j < 0 ? null : VOICE[j][1]}));
  if (j < 0) return;
  const words = VOICE[j][2].split(' '), n = Math.ceil(clamp((t - KEYS[j] - 0.15) / 2.7) * words.length), font = `500 26px ${SANS}`; c.font = font;
  rr(BX + 8, BY + BH - 78, BW - 16, 80, 8, '#eaf4ff', '#a9cbe6', 2);
  const all = wrap(VOICE[j][2], BW - 60); let m = n; all.forEach((l, i) => { const w = l.split(' '), show = w.slice(0, Math.max(0, m)).join(' '); m -= w.length; text(show, BX + 28, BY + BH - 56 + i * 35, font, INK, 'left'); });
}
function board(t) {
  const f = clamp((t - FLIP) / 0.7), s = Math.max(0.02, Math.abs(Math.cos(f * Math.PI)));
  c.save(); c.translate(BX + BW / 2, 0); c.scale(s, 1); c.translate(-BX - BW / 2, 0);
  if (f < 0.5) { frame(); sheet(0, t); sheet(1, t); if (t > FLIP) onSheet(() => 0); } else screen(t);
  c.restore();
}

// --- the drafting arm: lazy tongs that reach across the board
const SHOULDER = [DRAWER + 56 * K, FLOOR - 190 * K], REST = [352, 452];
function pen(t) {                                           // where the pen is
  let from = REST, t0 = TOOL;
  for (const T of TRY) for (const k of PARTS) { const [a, b] = T[k], p = (T === TRY[0] ? BADP : GOODP)[k]; if (t < a) { const q = seg(t, Math.max(t0, a - 0.45), a), to = toScene(p[0]); return [lerp(from[0], to[0], q), lerp(from[1], to[1], q)]; } if (t <= b) return toScene(upTo(p, (t - a) / (b - a)).at(-1)); from = toScene(p.at(-1)); t0 = b; if (k === 'C') { const q = seg(t, b, b + 0.5); if (t < b + 0.5) return [lerp(from[0], REST[0], q), lerp(from[1], REST[1], q)]; from = REST; } }
  return REST;
}
function tongs(t) {
  const [sx, sy] = SHOULDER, [px, py] = pen(t), d = Math.hypot(px - sx, py - sy), a = Math.atan2(py - sy, px - sx), n = 9, w = d / n, h = clamp(Math.sqrt(Math.max(0, 118 ** 2 - w * w)) / 2.6, 9, 30), pop = seg(t, TOOL, TOOL + 0.25);
  c.save(); c.translate(sx, sy); c.rotate(a); c.scale(1, pop);
  for (const f of [1, -1]) for (let i = 0; i < n; i++) { const g = i === 0 ? 0.35 : 1, e = i === n - 1 ? 0.35 : 1, up = (i % 2 ? -1 : 1) * f; const p = [[i * w, h * up * g], [(i + 1) * w, -h * up * e]]; line(p, INK, 11); line(p, f > 0 ? TIN.shade : TIN.dark, 6); }
  for (let i = 0; i < n; i++) disc((i + 0.5) * w, 0, 4.5, '#c9a24a', INK, 2);
  c.restore();
  c.save(); c.translate(px, py); c.scale(pop, pop); poly([[0, 0], [7, -17], [13, -46], [27, -42], [18, -13]], '#c9a24a', INK, 2.5); poly([[0, 0], [7, -17], [13, -14]], INK, INK, 1.5); disc(20, -47, 10, TIN.body, INK, 3); c.restore();
}

// --- the reader, seen from behind, with headphones
function reader(t) {
  const k = seg(t, FLIP + 0.3, FLIP + 1.1); if (!k) return; const j = lit(t), press = j >= 0 ? 1 - clamp((t - KEYS[j]) / 0.35) : 0, bob = Math.sin(t * 1.8) * 1.5;
  c.save(); c.translate(0, (1 - k) * 330);
  rr(890, 606, 740, 50, 4, '#8a5a38');
  const key = (x, y, name, pts) => { const on = j >= 0 && VOICE[j][0] === name && press > 0, dy = on ? 6 : 0; rr(x, y + 8, 50, 42, 7, '#57515f'); rr(x, y + dy, 50, 40, 7, on ? '#ffc93c' : '#f3eee2'); poly(pts.map(([a, b]) => [x + 25 + a * 9, y + 20 + dy + b * 9]), INK, null); };
  key(1000, 510, 'up', [[0, -1], [1, 0.8], [-1, 0.8]]); key(944, 556, 'left', [[-1, 0], [0.8, -1], [0.8, 1]]); key(1000, 556, 'down', [[0, 1], [1, -0.8], [-1, -0.8]]); key(1056, 556, 'right', [[1, 0], [-0.8, -1], [-0.8, 1]]);
  const target = i => [VOICE[i][0] === 'down' ? 1034 : 1090, 562], cur = j < 0 ? [1120, 556] : target(j), nx = target(Math.min(j + 1, 2)), go = j < 2 ? seg(t, KEYS[j + 1] - 0.5, KEYS[j + 1] - 0.1) : 0;
  const hand = [lerp(cur[0], nx[0], go), lerp(cur[1], nx[1], go) - 12 * Math.sin(go * Math.PI) + press * 7];
  const X = 1462, skin = '#8d5a3b', wool = '#c2703d', dk = '#a35a2e', hair = '#2b1f1c';
  tube([[X - 98, 560], [1262, 606], [hand[0] + 34, hand[1] + 10]], 40, wool); tube([[hand[0] + 36, hand[1] + 8], [hand[0] + 14, hand[1]]], 20, skin); tube([[hand[0] + 14, hand[1]], [hand[0] - 6, hand[1] + 9]], 9, skin);
  c.translate(0, bob);
  c.beginPath(); c.moveTo(X - 150, 660); c.bezierCurveTo(X - 148, 530, X - 90, 506, X - 34, 492); c.lineTo(X + 34, 492); c.bezierCurveTo(X + 90, 506, X + 148, 530, X + 150, 660); c.closePath(); c.fillStyle = wool; c.fill(); c.strokeStyle = INK; c.lineWidth = 3.5; c.stroke();
  for (let i = -2; i < 3; i++) line([[X + i * 40, 540 + Math.abs(i) * 8], [X + i * 44, 640]], dk, 3);
  rr(X - 24, 452, 48, 48, 8, skin); rr(X - 42, 484, 84, 20, 10, dk);
  disc(X, 344, 30, hair); c.beginPath(); c.ellipse(X, 412, 58, 64, 0, 0, TAU); c.fillStyle = hair; c.fill(); c.strokeStyle = INK; c.lineWidth = 3.5; c.stroke();
  for (let i = -2; i < 3; i++) line([[X + i * 9, 368], [X + i * 20, 400], [X + i * 17, 448]], '#46342e', 2.5);
  c.beginPath(); c.arc(X, 412, 68, Math.PI * 1.02, Math.PI * 1.98); c.strokeStyle = INK; c.lineWidth = 16; c.stroke(); c.strokeStyle = '#3f6fa8'; c.lineWidth = 10; c.stroke();
  rr(X - 82, 388, 28, 54, 11, '#3f6fa8'); rr(X + 54, 388, 28, 54, 11, '#3f6fa8');
  if (j >= 0 && t < KEYS[j] + 3) for (const d of [-1, 1]) for (let i = 0; i < 3; i++) { const g = (t * 1.6 + i / 3) % 1; c.globalAlpha = (1 - g) * 0.9; c.beginPath(); c.arc(X + d * 74, 415, 18 + g * 38, d > 0 ? -0.6 : Math.PI - 0.6, d > 0 ? 0.6 : Math.PI + 0.6); c.strokeStyle = '#ffd97a'; c.lineWidth = 5; c.stroke(); }
  c.globalAlpha = 1; c.restore();
}

// --- the robots
function eyeshade() {
  c.globalAlpha = 0.92; poly([[-10, -82], [54, -82], [90, -62], [86, -56], [48, -66], [-10, -68]], '#2f9e6a'); c.globalAlpha = 1;
  line([[0, -76], [50, -76]], 'rgba(255,255,255,.35)', 3); line([[-54, -75], [-10, -75]], INK, 12); line([[-53, -75], [-10, -75]], '#1f6e49', 7);
}
const smile = () => { line([[12, -14], [20, -11], [32, -14]], TIN.body, 5); c.beginPath(); c.moveTo(9, -17); c.quadraticCurveTo(22, -5, 35, -17); c.strokeStyle = INK; c.lineWidth = 3.2; c.stroke(); };
function drawer(t) {
  const T = TRY.find(q => t > q.a[0] - 0.5 && t < q.C[1] + 0.2), s = SAY.find(q => q[2] === 'd' && t >= q[0] && t < q[1]), sad = seg(t, BAD + 0.4, BAD + 0.9) * (1 - seg(t, 16, 16.6)), proud = (t > 9 && t < BAD + 0.3) || t > GOOD, up = seg(t, 0.2, 0.6) * (1 - seg(t, 2.6, 3));
  let look = [5, 0], tilt = 0.02; if (T) { const [px, py] = pen(t); look = [clamp((px - 300) / 110, 2, 7), clamp((py - 300) / 40, -5, 5)]; tilt = 0.03 + (py - 300) / 3000; }
  if (up) { const k = seg(t, PIN, PIN + 0.6); look = [lerp(6, -2, k), lerp(-1, -7, k)]; tilt = lerp(0, -0.16, k) * up; }
  if (proud && !T) tilt = -0.07 + Math.sin(t * 3) * 0.015; if (sad) { tilt = lerp(tilt, 0.17, sad); look = [lerp(look[0], 3, sad), lerp(look[1], 6, sad)]; }
  if (t > KEYS[0]) { look = [6, 1]; tilt = 0.02; }
  c.save(); c.translate(DRAWER, FLOOR); c.scale(K, K); c.fillStyle = 'rgba(20,10,10,.35)'; c.beginPath(); c.ellipse(20, 1, 92, 8, 0, 0, TAU); c.fill();
  robot('314159', {brand: CLAUDE, wake: 1, tilt, bob: Math.sin(t * 2.2) * 0.8, spin: t * (T ? 4 : 1.4), rpm: clamp(0.25 + (T ? 0.45 : 0) + 0.05 * Math.sin(t * 5)), look, lid: sad > 0.5 ? 0.7 : (t * 0.27) % 1 < 0.03 ? 0.1 : 1, cart: 0, far: null, head() {
    if (proud) smile(); if (s && t < s[0] + 0.7) rr(11, -18, 24, 5 + Math.abs(Math.sin(t * 13)) * 6, 3, '#241d2b', null);
  }, arms() { if (t < TOOL) arm(56, -190, 104, -168 - 16 * seg(t, TOOL - 0.4, TOOL), TIN.shade, true); }});
  c.restore();
  if (t >= TOOL) tongs(t);
  const f = (t - TOOL) / 0.9; if (f > 0 && f < 1) { c.save(); c.translate(DRAWER + 118 - f * 60, FLOOR - 230 - Math.sin(f * 3.1) * 130 + f * 160); c.rotate(-f * 7); c.globalAlpha = 1 - f * f; c.beginPath(); c.moveTo(7, 13); c.quadraticCurveTo(6, -25, -22, -52); c.quadraticCurveTo(-24, -18, 4, 2); c.closePath(); c.fillStyle = '#fbf8ef'; c.fill(); c.strokeStyle = INK; c.lineWidth = 2.5; c.stroke(); c.restore(); }
}
function reviewer(t) {
  const s = SAY.find(q => q[2] === 'r' && t >= q[0] && t < q[1]), happy = t > GOOD; let hold = 0; LAY.forEach((l, i) => { hold = Math.max(hold, seg(t, l - 0.4, l) * (1 - seg(t, LIFT[i] + 0.2, LIFT[i] + 0.7))); });
  const tap = t > BAD && t < 13.6 ? Math.sin((t - BAD) * 9) * 8 : 0, no = t > BAD && t < 13 ? Math.sin((t - BAD) * 8) * 0.05 : 0;
  c.save(); use(main, true); c.translate(REV, FLOOR); c.scale(-K, K); c.fillStyle = 'rgba(20,10,10,.35)'; c.beginPath(); c.ellipse(20, 1, 92, 8, 0, 0, TAU); c.fill();
  robot('196883', {brand: GPT, wake: 1, tilt: (hold ? 0.06 : 0) + no + (happy && t < 24.4 ? Math.sin((t - GOOD) * 8) * 0.05 : 0), bob: Math.sin(t * 2.2 + 2) * 0.8, spin: t * 1.4, rpm: 0.3 + 0.05 * Math.sin(t * 4), look: [5, hold ? 1 : 0], lid: (t * 0.23 + 0.4) % 1 < 0.03 ? 0.1 : 1, cart: 0, far: null, head() {
    if (happy) smile(); if (s && t < s[0] + 1.3) rr(11, -18, 24, 5 + Math.abs(Math.sin(t * 13)) * 6, 3, '#241d2b', null); eyeshade();
  }, arms() { const h = [lerp(98, 150, hold), lerp(-150, -208 + tap, hold)]; arm(56, -190, h[0], h[1], TIN.shade, false); disc(h[0], h[1], 8, TIN.body, INK, 2.5); }});
  use(main); c.restore();
}
function wrap(s, max) { const out = ['']; for (const w of s.split(' ')) { const q = (out.at(-1) + ' ' + w).trim(); if (c.measureText(q).width > max && out.at(-1)) out.push(w); else out[out.length - 1] = q; } return out; }
function bubble(t) {
  const s = SAY.find(q => t >= q[0] && t < q[1]); if (!s) return;
  const k = seg(t, s[0], s[0] + 0.16) * (1 - seg(t, s[1] - 0.12, s[1])), font = `500 32px ${SANS}`; c.font = font;
  const lines = wrap(s[3], 290), w = Math.max(...lines.map(l => c.measureText(l).width)) + 44, h = lines.length * 39 + 26, d = s[2] === 'd';
  const x = d ? 262 : 1314 - w / 2, y = d ? 176 : 154 - h, tail = d ? [240, 292] : [1330, 180];
  c.save(); c.globalAlpha = k; rr(x, y, w, h, 16, '#fffdf6');
  const a = d ? x + 14 : 1326, b = y + h; c.beginPath(); c.moveTo(a, b - 2); c.lineTo(...tail); c.lineTo(a + 30, b - 2); c.fillStyle = '#fffdf6'; c.fill(); line([[a, b], tail, [a + 30, b]], INK, 3);
  lines.forEach((l, i) => text(l, x + 22, y + 33 + i * 39, font, INK, 'left')); c.restore(); c.globalAlpha = 1;
}
function action(t) {
  if (t < FLIP + 0.35) stand(); else { rr(730, 500, 60, 90, 3, '#4a4552'); rr(640, 586, 240, 14, 6, '#3b3743'); }
  board(t); if (t < FLIP) { c.save(); c.beginPath(); c.rect(0, 0, VW, VH); c.clip(); tracing(t); c.restore(); }
  original(t); ball(t); basket(); reviewer(t); drawer(t); reader(t); bubble(t);
}

// where a narrow frame looks
function camera(t) {
  let x = 380; const to = (v, a, b) => { x = lerp(x, v, seg(t, a, b)); };
  to(20, PIN, PIN + 0.6); to(380, 3, 3.7); to(20, 8.8, 9.3); to(720, LAY[0] - 0.1, LAY[0] + 0.7); to(20, 14, 14.4); to(380, 16.2, 16.9); to(720, 21.4, 22.1);
  to(840, FLIP, FLIP + 0.7); to(380, KEYS[0] + 0.1, KEYS[0] + 0.8);
  return x;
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
  const narrow = cv.width / scale < VW - 200, pan = narrow ? Math.round(camera(t) * scale) : 0, j = 0;
  use(main); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.drawImage(still, -pan, 0);
  c.setTransform(scale, 0, 0, scale, -pan, j); action(t);
}

// --- playback
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
let playing = false, last = 0;
function label() { window.Theon.mark(cv, playing); if (!btn) return; btn.hidden = false; btn.textContent = playing ? 'Pause' : now >= END ? 'Play again' : 'Play'; }
function tick(ts) {
  if (!playing) return;
  now = Math.min(END, now + Math.min(0.1, (ts - last) / 1000)); last = ts; draw(now);
  cv.dispatchEvent(new Event('timeupdate'));
  if (now >= END) { playing = false; label(); } else requestAnimationFrame(tick);
}
function play() { if (playing) return; if (now >= END) now = 0; playing = true; last = performance.now(); label(); requestAnimationFrame(tick); }
function pause() { playing = false; label(); }
cv.redraw = {play, pause, seek(t) { pause(); now = clamp(t, 0, END); draw(now); label(); }, get time() { return now; }, get ready() { return !!still; }, duration: END};
let fresh = true;                                            // a still with reduced motion starts over when played
if (btn) btn.addEventListener('click', () => { if (reduce && fresh) now = 0; fresh = false; playing ? pause() : play(); });
Promise.all([`500 24px ${SERIF}`, `500 21px ${MONO}`].map(f => document.fonts.load(f, 'Theon 0'))).catch(() => {}).then(() => {
  now = reduce ? STILL : 0; size(); draw(now); label();
  new ResizeObserver(() => { size(); draw(now); }).observe(cv);
  if (reduce) return;
  window.Theon.autoplay(cv, () => { if (fresh) { fresh = false; play(); } });
});
})();
