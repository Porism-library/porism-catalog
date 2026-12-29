/* How the worker's instructions (its "skill") get better, as a short animation. Three Theon robots copy pages and all
   make the same slip: a reference is left as plain text. A fourth, the reviewer, marks each one and sends a note up a
   pneumatic tube. A fifth, in a bow tie, pins the notes up. At the third of a kind the floor manager, a person, asks it
   to draft a rule, approves the draft and announces it, and every robot changes what it does. Every frame is a pure function of the
   time t. Draws into <canvas id="skills-anim">; an optional <button id="skills-toggle"> plays, pauses and replays it.
   It plays once when it scrolls into view. With reduced motion it shows a still until asked to play. The robot and
   the library come from theon.js, which must load first. */
(() => {
const cv = document.getElementById('skills-anim');
if (!cv || !cv.getContext) return;
const btn = document.getElementById('skills-toggle');
const {TAU, clamp, lerp, seg, rnd, INK, TIN, BLUE, MONO, SERIF, SANS, rr, poly, disc, line, text, tube, elbow, library, arm, robot} = window.Theon;
const main = cv.getContext('2d');
let c = main;
const use = ctx => { c = window.Theon.on(ctx); };

const VW = 1700, VH = 640, FLOOR = 600, K = 1.15;          // the scene; K: size of the robots
const TOP = FLOOR - 138 * K, DECK = 398;                   // desk top; floor of the manager's balcony
const GREEN = '#2e8b57', RED = '#c9382b', LINK = '#1c6fb5';
const CLAUDE = {name: 'Claude', size: 25, color: '#d97757', glow: '#ffb585'}, GPT = {name: 'ChatGPT', size: 18.5, color: '#2f9e83', glow: '#9df0d6'};
const CREW = [{x: 75, serial: '001729', brand: CLAUDE}, {x: 365, serial: 'TK-421', brand: GPT}, {x: 655, serial: '024601', brand: CLAUDE}];
const REV = 955, SPOT = 158;                              // the reviewer; where a page stands, right of its robot

// timeline, seconds. Each page: written, sent to the reviewer, judged; a note about it goes up the tube
const FIRST = [{w: 0.4, done: 2.9, go: 3.1, mark: 4.3, note: 5.6}, {w: 0.7, done: 3.4, go: 6.3, mark: 7.3, note: 8.2}, {w: 0.5, done: 3.8, go: 8.9, mark: 9.8, note: 10.6}];
const FLY = 0.75, RISE = 0.85, COUNT = FIRST.map(p => p.note + RISE);
const ASK = COUNT[2] + 0.6, DRAFT = ASK + 1.9, PRINT = DRAFT + 2.3, TICK = PRINT + 1.8, CALL = TICK + 1, HUSH = CALL + 3.3, SLOT = HUSH + 1, WISE = SLOT + 0.5;
const AGAIN = [0, 1, 2].map(i => ({w: FIRST[i].go + 1.1, done: CALL - 0.4, link: WISE + 1.2 + i * 0.2, go: WISE + 2.1 + i * 1.05, mark: WISE + 3.1 + i * 1.05}));
const CLEAN = AGAIN[2].mark, NEW = CLEAN + 3, UPNEW = NEW + 1.7, END = UPNEW + 2.6, STILL = CALL + 1.6;
const WORDS = [[['by ', '§ 5'], ['see ', 'Ch. II'], ['in ', '(14)']], [['in ', '§ 12'], ['see ', 'Ch. IV'], ['by ', '(7)']]];
const RULE = 'Link every reference!';
const SAY = [                                              // from, to, who, words
  [4.4, 6, 'r', '“§ 5” should be a link.'], [7.4, 8.7, 'r', 'Same here.'], [9.9, 11.3, 'r', 'And here!'],
  [ASK, DRAFT + 0.5, 'm', 'Three times? Draft a rule, please.'], [TICK + 0.1, TICK + 1.2, 'm', 'Approved!'],
  [WISE + 0.1, WISE + 1.7, 'c', 'Ohhh!'],
  [AGAIN[0].mark, AGAIN[1].mark - 0.1, 'r', 'Linked.'], [AGAIN[1].mark, AGAIN[2].mark - 0.1, 'r', 'Linked!'], [CLEAN, CLEAN + 2.3, 'r', 'All linked! Lovely.'],
  [NEW + 0.2, UPNEW, 'r', 'Hm. Is this a or α?']
];
const arc = (k, a, b, h) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k) - Math.sin(k * Math.PI) * h];
const hop = t => { const a = (t - CALL - 0.1) / 0.34; return a > 0 && a < 1 ? -20 * 4 * a * (1 - a) : 0; };

// --- a page: lines of print around one phrase with a reference in it
function page(x, y, s, rot, [pre, ref], o) {               // x, y: middle of the bottom edge
  c.save(); c.translate(x, y); c.rotate(rot); c.scale(s, s);
  rr(-66, -164, 132, 164, 3, '#fffdf6');
  const p = o.ink ?? 1, bar = (i, yy, w) => { const k = clamp(p * 5 - i); if (k > 0) line([[-52, yy], [-52 + w * k, yy]], '#a7afb9', 5); };
  bar(0, -143, 104); bar(1, -125, 88); bar(3, -48, 104); bar(4, -30, 62);
  const k = clamp(p * 5 - 2);
  if (k > 0) {
    c.save(); c.beginPath(); c.rect(-64, -114, 128 * k, 62); c.clip();
    c.font = `500 29px ${SERIF}`; const a = c.measureText(pre).width + (pre ? 5 : 0), b = c.measureText(ref).width, x0 = -(a + b) / 2, l = o.link || 0;
    if (l) { c.globalAlpha = 0.16 * l; rr(x0 + a - 5, -103, b + 10, 38, 6, LINK, null); c.globalAlpha = 1; }
    text(pre, x0, -84, `500 29px ${SERIF}`, INK, 'left'); text(ref, x0 + a, -84, `500 29px ${SERIF}`, l > 0.5 ? LINK : INK, 'left');
    if (l) line([[x0 + a, -67], [x0 + a + b * l, -67]], LINK, 3);
    c.restore();
    if (o.ring) { c.beginPath(); c.ellipse(x0 + a + b / 2, -84, b / 2 + 9, 24, -0.06, -2.2, -2.2 + TAU * 1.04 * o.ring); c.strokeStyle = RED; c.lineWidth = 4.5; c.lineCap = 'round'; c.stroke(); }
  }
  if (o.ok) { c.save(); c.translate(48, -20); c.scale(o.ok, o.ok); disc(0, 0, 19, GREEN, '#fff', 3); line([[-9, 1], [-2, 8], [10, -7]], '#fff', 5); c.restore(); }
  c.restore();
}
function desk(x) {
  const w = 178, l = x + 72, wood = '#8a5a38', dk = '#64402a';
  rr(l + 14, TOP, 16, FLOOR - TOP, 2, dk); rr(l + w - 30, TOP, 16, FLOOR - TOP, 2, dk); rr(l + 30, TOP + 8, w - 60, 30, 0, dk);
  poly([[l + 3, TOP], [l + w - 2, TOP], [l + w - 14, TOP - 24], [l + 18, TOP - 24]], '#a26d45'); rr(l, TOP - 2, w, 14, 3, wood);
}
const STAND = TOP - 9;
function pages(t) {
  CREW.forEach((r, i) => {
    const a = FIRST[i], b = AGAIN[i], x = r.x + SPOT;
    if (t < a.go) page(x, STAND, 1, -0.02, WORDS[0][i], {ink: seg(t, a.w, a.done)});
    else if (t > a.go + 0.5 && t < b.go) page(x, STAND + 30 * (1 - seg(t, a.go + 0.5, a.go + 0.8)), 1, 0.015, WORDS[1][i], {ink: seg(t, b.w, b.done), link: seg(t, b.link, b.link + 0.4)});
    else if (t >= b.go + 0.4) page(x, STAND, 1, -0.02, [['', '§ 20'], ['cf. ', '(9)'], ['', 'Ch. V']][i], {ink: seg(t, b.go + 0.6, b.go + 2.6), link: 1});
  });
}
function judged(t) {                                        // pages on their way to the reviewer, and the one there
  const all = [...FIRST.map((p, i) => ({...p, i, n: 0})), ...AGAIN.map((p, i) => ({...p, i, n: 1}))], land = [REV + SPOT, STAND];
  let top = -1; all.forEach((p, j) => { if (t >= p.go + FLY) top = j; });
  if (top >= 0 && t < NEW) { const p = all[top]; page(...land, 1, 0.03 - (top % 2) * 0.05, WORDS[p.n][p.i], p.n ? {link: 1, ok: seg(t, p.mark, p.mark + 0.2)} : {ring: seg(t, p.mark, p.mark + 0.4)}); }
  if (t >= NEW - 0.4) { const k = seg(t, NEW - 0.4, NEW); page(land[0], land[1] - (1 - k) * 60, 1, 0, ['let ', 'a'], {ring: seg(t, NEW + 1, NEW + 1.4)}); }
  return () => all.forEach(p => { const k = seg(t, p.go, p.go + FLY); if (t > p.go && k < 1) page(...arc(k, [CREW[p.i].x + SPOT, STAND], land, 150), 1, Math.sin(k * Math.PI) * 0.35, WORDS[p.n][p.i], {link: p.n}); });
}

// --- the tube, the drafter's desk and the balcony
const AIDE = 1345, S2 = 0.74, SHEET = [AIDE + SPOT * S2 + 4, DECK - (FLOOR - STAND) * S2];   // the drafter; its board
const PIPE = [[1222, 392], [1222, 72], [1240, 44], [SHEET[0] - 18, 44], [SHEET[0], 62], [SHEET[0], 96]];
const LEN = PIPE.slice(1).map((p, i) => Math.hypot(p[0] - PIPE[i][0], p[1] - PIPE[i][1])), TOTAL = LEN.reduce((a, b) => a + b);
function along(k) { let d = k * TOTAL; for (let i = 0; i < LEN.length; i++) { if (d <= LEN[i] || i === LEN.length - 1) { const q = Math.min(1, d / LEN[i]); return [lerp(PIPE[i][0], PIPE[i + 1][0], q), lerp(PIPE[i][1], PIPE[i + 1][1], q)]; } d -= LEN[i]; } }
function note(x, y, s, rot) { c.save(); c.translate(x, y); c.rotate(rot); c.scale(s, s); rr(-15, -19, 30, 38, 2, '#ffe9a0', INK, 2.4); line([[-8, -9], [8, -9]], RED, 3); line([[-8, 0], [8, 0]], RED, 3); line([[-8, 9], [2, 9]], RED, 3); c.restore(); }
const NOTES = [...FIRST.map(p => p.note), UPNEW];
function pipe(t) {
  line(PIPE, INK, 46); line(PIPE, '#8fa9b5', 40); line(PIPE, '#b9d3dc', 28);
  for (const n of NOTES) { const k = (t - n) / RISE; if (k > 0 && k < 1) { const e = k * k * (3 - 2 * k); note(...along(e), 0.95, k * 5); } }
  line(PIPE.map(([x, y]) => [x - 9, y - 7]), 'rgba(255,255,255,.55)', 4);
  for (const [x, y, w, h] of [[1196, 372, 52, 20], [1196, 210, 52, 13], [SHEET[0] - 26, 88, 52, 16]]) rr(x, y, w, h, 4, '#b08a3e');
}
function balcony() {
  c.fillStyle = 'rgba(24,14,18,.5)'; c.fillRect(1262, DECK, 450, FLOOR - DECK);
  for (const x of [1272, 1660]) rr(x, DECK + 20, 22, FLOOR - DECK - 20, 2, '#64402a');
  poly([[1294, DECK + 22], [1342, DECK + 22], [1294, DECK + 74]], '#64402a');
  rr(1256, DECK, 460, 22, 3, '#8a5a38');
  rr(1532, DECK + 54, 112, 74, 5, '#f6ecd0', INK, 3); text('Floor', 1588, DECK + 77, `500 27px ${SERIF}`, INK); text('manager', 1588, DECK + 106, `500 27px ${SERIF}`, INK);
  rr(1326, DECK + 54, 112, 74, 5, '#f6ecd0', INK, 3); text('Rules', 1382, DECK + 77, `500 27px ${SERIF}`, INK); text('desk', 1382, DECK + 106, `500 27px ${SERIF}`, INK);
}
const SLIPS = ['§ 5', 'Ch. II', '(14)'];
function board(t) {                                         // the notes, pinned up; then the draft of the rule
  const [x, y] = SHEET, w = 128, h = 150, again = t >= SLOT;
  if (t > PRINT + 0.6 && !again) return;
  const draft = seg(t, DRAFT, DRAFT + 0.3), base = h => { rr(x - w / 2, y - h, w, h, 4, '#8a6a4a'); rr(x - w / 2 + 6, y - h + 6, w - 12, h - 12, 2, '#d9b98a', INK, 2); };
  base(h); text('Same slip', x, y - h + 22, `500 24px ${SERIF}`, INK);
  const pin = (i, t0, label) => { const k = seg(t, t0, t0 + 0.2); if (!k) return; c.save(); c.translate(x, lerp(108, y - h + 53 + i * 34, k)); c.rotate((i % 2 ? 1 : -1) * 0.03); rr(-42, -15, 84, 30, 2, '#ffe9a0', INK, 2); text(label, 0, 1, `500 25px ${SERIF}`, RED); disc(34, -10, 4, RED, INK, 1.5); c.restore(); };
  if (again) { pin(0, UPNEW + RISE, 'a, α'); return; }
  SLIPS.forEach((l, i) => pin(i, COUNT[i], l));
  if (draft) {                                              // a clean sheet slides over the board
    const k = seg(t, DRAFT + 0.4, PRINT - 0.2), Y = y - h * draft; c.save(); c.globalAlpha = draft; rr(x - w / 2 + 2, Y, w - 4, h - 2, 3, '#eaf4ff'); c.fillStyle = LINK; c.fillRect(x - w / 2 + 4, Y + 2, w - 8, 26); text('RULE', x, Y + 16, `800 17px ${SANS}`, '#fff');
    ['Link', 'every', 'reference'].forEach((l, i) => { const q = clamp(k * 3 - i); if (!q) return; c.save(); c.beginPath(); c.rect(x - 60, Y + 30 + i * 36, 120 * q, 38); c.clip(); text(l, x, Y + 50 + i * 36, `500 29px ${SERIF}`, INK); c.restore(); }); c.restore();
  }
}
function aide(t) {                                          // the robot at the rules desk, drawn smaller
  c.save(); c.translate(AIDE, DECK); c.scale(S2 / 1, S2 / 1); c.translate(0, -FLOOR); desk(0); c.restore(); board(t);
  c.save(); c.translate(AIDE, DECK); c.scale(S2, S2); c.translate(0, -FLOOR); theon({x: 0, serial: '142857', brand: GPT}, 4, t); c.restore();
}
function card(x, y, s, rot, ok) {                           // the new rule
  c.save(); c.translate(x, y); c.rotate(rot); c.scale(s, s); rr(-58, -36, 116, 72, 5, '#eaf4ff', INK, 3); c.fillStyle = LINK; c.fillRect(-56, -34, 112, 15); text('RULE', 0, -26, `800 12px ${SANS}`, '#fff');
  text('Link every', 0, -4, `500 22px ${SERIF}`, INK); text('reference', 0, 18, `500 22px ${SERIF}`, INK);
  if (ok) { c.globalAlpha = Math.min(1, ok * 2); line([[30, 14], [lerp(30, 40, Math.min(1, ok * 2)), lerp(14, 26, Math.min(1, ok * 2))], ...(ok > 0.5 ? [[lerp(40, 66, ok * 2 - 1), lerp(26, -16, ok * 2 - 1)]] : [])], '#fff', 12); line([[30, 14], [lerp(30, 40, Math.min(1, ok * 2)), lerp(14, 26, Math.min(1, ok * 2))], ...(ok > 0.5 ? [[lerp(40, 66, ok * 2 - 1), lerp(26, -16, ok * 2 - 1)]] : [])], GREEN, 7); }
  c.restore();
}

// --- the floor manager: waistcoat, bow tie, face out of frame
function manager(t) {
  const x = 1618, S = 0.86, y0 = DECK - 452 * S, X = v => x + v * S, Y = v => y0 + v * S, skin = '#d9a47c', shirt = '#f2ede0', vest = '#34466b';
  const calling = seg(t, CALL - 0.5, CALL - 0.1) * (1 - seg(t, HUSH, HUSH + 0.4)), sway = Math.sin(t * 1.7) * 1.5 + calling * Math.sin(t * 16) * 1.6;
  for (const [hx, fx, col] of [[22, 30, '#4a4038'], [-20, -22, '#574b41']]) { tube([[X(hx), Y(238)], [X((hx + fx) / 2 - 2), Y(338)], [X(fx), Y(430)]], 33, col); c.beginPath(); c.roundRect(X(fx) - 33, Y(432), 50, 17, [12, 8, 3, 3]); c.fillStyle = '#2b211d'; c.fill(); c.strokeStyle = INK; c.lineWidth = 3; c.stroke(); }
  c.save(); c.translate(sway, 0);
  // far arm: thumb in the waistcoat, or raised while speaking
  const fh = [lerp(X(38), X(104), calling), lerp(Y(170), Y(18) + Math.sin(t * 9) * 5 * calling, calling)], [gx, gy] = elbow(X(64), Y(56), fh[0], fh[1], 70, 66, calling > 0.5 ? 1 : -1);
  const farArm = () => { tube([[X(64), Y(56)], [gx, gy], fh], 21, shirt); disc(...fh, 11, skin); };
  if (calling > 0.05) farArm();
  rr(X(-17), Y(-60), 34 * S, 90 * S, 6, skin);
  c.beginPath(); c.moveTo(X(-26), Y(12)); c.quadraticCurveTo(X(-74), Y(18), X(-78), Y(60)); c.lineTo(X(-70), Y(250)); c.lineTo(X(70), Y(250)); c.lineTo(X(78), Y(60)); c.quadraticCurveTo(X(74), Y(18), X(26), Y(12)); c.closePath(); c.fillStyle = shirt; c.fill(); c.strokeStyle = INK; c.lineWidth = 3; c.stroke();
  poly([[-44, 16], [-4, 120], [-4, 256], [-34, 272], [-71, 250], [-62, 70]].map(([a, b]) => [X(a), Y(b)]), vest); poly([[44, 16], [-4, 120], [-4, 256], [26, 272], [71, 250], [62, 70]].map(([a, b]) => [X(a), Y(b)]), vest);
  for (const b of [150, 184, 218]) disc(X(4), Y(b), 3.6, '#e0b64a', INK, 1.6);
  c.beginPath(); c.moveTo(X(4), Y(186)); c.quadraticCurveTo(X(28), Y(218), X(50), Y(188)); c.strokeStyle = '#e0b64a'; c.lineWidth = 3; c.stroke();
  poly([[-26, 14], [0, 26], [-26, 40]].map(([a, b]) => [X(a), Y(b)]), RED, INK, 2.4); poly([[26, 14], [0, 26], [26, 40]].map(([a, b]) => [X(a), Y(b)]), RED, INK, 2.4); disc(X(0), Y(27), 5, RED, INK, 2.2);
  if (calling <= 0.05) farArm();
  // near arm: takes the printed card, ticks it, then holds the microphone
  const got = seg(t, PRINT + 0.7, PRINT + 1.1), held = t < HUSH + 0.2, rest = [X(-86), Y(196)], slot = [SHEET[0] + 58, 214], read = [1540, 214], mic = [1534, 150];
  let h = rest; const reach = seg(t, PRINT + 0.2, PRINT + 0.6);
  h = [lerp(h[0], slot[0], reach), lerp(h[1], slot[1], reach)]; h = [lerp(h[0], read[0], got), lerp(h[1], read[1], got)];
  const m = seg(t, TICK + 0.5, CALL - 0.1); h = [lerp(h[0], mic[0], m), lerp(h[1], mic[1], m)]; const done = seg(t, HUSH + 0.2, HUSH + 0.8); h = [lerp(h[0], rest[0], done), lerp(h[1], rest[1], done)];
  const [ex, ey] = elbow(X(-62), Y(58), h[0], h[1], 84, 84, -1);
  tube([[X(-62), Y(58)], [ex, ey], h], 21, shirt); line([[lerp(X(-62), ex, 0.6) - 9, lerp(Y(58), ey, 0.6)], [lerp(X(-62), ex, 0.6) + 10, lerp(Y(58), ey, 0.6) + 2]], RED, 6);
  if (t > PRINT + 0.6 && t < TICK + 0.8) card(h[0] - 62, h[1] - 34, 1.3 - 0.9 * seg(t, TICK + 0.5, TICK + 0.8), -0.05, seg(t, TICK, TICK + 0.4));
  if (m > 0.05 && done < 0.9) { c.globalAlpha = Math.min(m, 1 - done); line([[h[0], h[1] + 40], [h[0], h[1] - 20]], INK, 11); line([[h[0], h[1] + 40], [h[0], h[1] - 20]], '#c9a24a', 6); rr(h[0] - 17, h[1] - 66, 34, 50, 15, '#8d8a96'); for (const q of [-54, -44, -34]) line([[h[0] - 12, h[1] + q], [h[0] + 12, h[1] + q]], INK, 3); rr(h[0] - 18, h[1] + 36, 36, 9, 4, '#c9a24a'); c.globalAlpha = 1; }
  disc(h[0], h[1], 12, skin); c.restore();
}

// --- the announcement
function horn(x, dir, t) {
  const on = t > CALL && t < HUSH ? 1 : 0, b = on ? 1 + 0.06 * Math.sin(t * 38) : 1;
  line([[x, 0], [x, 46]], INK, 9); line([[x, 0], [x, 46]], '#6f6a72', 4);
  c.save(); c.translate(x, 60); c.scale(dir * b, b); rr(-22, -15, 26, 30, 6, '#6f6a72'); poly([[2, -11], [44, -33], [44, 33], [2, 11]], '#b08a3e'); c.beginPath(); c.ellipse(44, 0, 9, 33, 0, 0, TAU); c.fillStyle = '#5d4524'; c.fill(); c.strokeStyle = INK; c.lineWidth = 3; c.stroke(); c.restore();
}
function announce(t) {
  horn(176, 1, t); horn(916, -1, t);
  const k = seg(t, CALL, CALL + 0.22) * (1 - seg(t, HUSH - 0.2, HUSH)); if (!k) return;
  c.save(); c.translate(545, 84); c.scale(k, k); c.rotate(Math.sin(t * 5) * 0.008);
  const pts = []; for (let i = 0; i < 44; i++) { const a = i / 44 * TAU, r = (i % 2 ? 1 : 1.13) + Math.sin(i * 7 + Math.floor(t * 9)) * 0.015, q = 0.62, px = Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** q, py = Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** q; pts.push([px * 282 * r, py * 66 * r]); }
  poly(pts, '#fff4cf', INK, 4); text('NEW RULE', 0, -30, `800 25px ${SANS}`, RED); text(RULE, 0, 14, `500 54px ${SERIF}`, INK); c.restore();
}
function delivery(t) {                                      // a card for every head
  [...CREW.map(r => r.x), REV].forEach((x, i) => {
    const t0 = HUSH - 0.1 + (3 - i) * 0.08, k = seg(t, t0, SLOT - 0.15); if (t < t0 || t > SLOT + 0.3) return;
    const [a, b] = arc(k, [1514, 150], [x + 2, 128], 60), sink = seg(t, SLOT - 0.1, SLOT + 0.2);
    c.save(); c.beginPath(); c.rect(0, 0, VW, FLOOR - 398); c.clip(); card(a, b + sink * 105, 0.8, (1 - k) * -5, 0); c.restore();
  });
}

// --- the robots
function eyeshade() {
  c.globalAlpha = 0.92; poly([[-10, -82], [54, -82], [90, -62], [86, -56], [48, -66], [-10, -68]], '#2f9e6a'); c.globalAlpha = 1;
  line([[0, -76], [50, -76]], 'rgba(255,255,255,.35)', 3); line([[-54, -75], [-10, -75]], INK, 12); line([[-53, -75], [-10, -75]], '#1f6e49', 7);
}
const smile = () => { line([[12, -14], [20, -11], [32, -14]], TIN.body, 5); c.beginPath(); c.moveTo(9, -17); c.quadraticCurveTo(22, -5, 35, -17); c.strokeStyle = INK; c.lineWidth = 3.2; c.stroke(); };
function theon(r, i, t) {                                   // i: 0 to 2 the crew, 3 the reviewer
  const isRev = i === 3, isAide = i === 4, up = isAide ? 0 : seg(t, CALL + 0.05, CALL + 0.3) * (1 - seg(t, SLOT + 0.2, SLOT + 0.5)), flash = !isAide && t > SLOT + 0.1 ? Math.exp(-(t - SLOT - 0.1) * 1.6) : 0;
  const s = SAY.find(q => t >= q[0] && t < q[1] && (isRev ? q[2] === 'r' : q[2] === 'c')), talk = s && t < s[0] + Math.min(1.3, s[1] - s[0] - 0.2);
  let writing = 0, hand = [100, -152], look = [4, 3], tilt = 0.08, fast = 1;
  if (isAide) {
    const p = [...COUNT, UPNEW + RISE].find(q => t > q - 0.5 && t < q + 0.8), ask = t > ASK && t < DRAFT, w = t > DRAFT + 0.4 && t < PRINT - 0.2;
    look = [5, 1]; if (p) { const k = seg(t, p - 0.4, p) * (1 - seg(t, p + 0.4, p + 0.8)); look = [5, -3]; hand = [lerp(100, 116, k), lerp(-152, -225, k)]; }
    if (ask) { look = [7, -6]; tilt = -0.08 + Math.sin(clamp(t - ASK - 1.2, 0, 0.6) / 0.6 * TAU * 1.5) * 0.07; }
    if (w) { writing = 1; hand = [106 + Math.sin(t * 15) * 9, -200 + (t - DRAFT) * 16 + Math.sin(t * 5) * 8]; look = [5, 3]; tilt = 0.12; }
    const g = seg(t, PRINT - 0.1, PRINT + 0.3) * (1 - seg(t, PRINT + 0.8, PRINT + 1.2)); if (g) { hand = [lerp(hand[0], 138, g), lerp(hand[1], -228, g)]; } if (t > PRINT && t < HUSH) { look = [7, -6]; tilt = -0.06; }
  } else if (!isRev) {
    const a = FIRST[i], b = AGAIN[i];
    if (t > a.w && t < a.done) writing = 1; else if (t > b.w && t < CALL) writing = 1; else if (t > b.link - 0.2 && t < b.link + 0.5) writing = 1; else if (t > b.go + 0.6 && t < b.go + 2.6) { writing = 1; fast = 2.2; }
    if (writing) hand = [100 + Math.sin(t * 9 * fast + i) * 9, -178 + Math.sin(t * 2.3 * fast + i * 2) * 20];
    for (const p of [a, b]) { const k = seg(t, p.go - 0.25, p.go) * (1 - seg(t, p.go + 0.2, p.go + 0.6)); if (k) { hand = [lerp(hand[0], 118, k), lerp(hand[1], -250, k)]; look = [5, -2]; } }
  } else {
    const p = [...FIRST, ...AGAIN, {mark: NEW + 1, note: UPNEW}].find(q => t > q.mark - 0.6 && t < (q.note || q.mark) + 0.7);
    look = p ? [5, 3] : [5, 0]; tilt = p ? 0.12 : 0.02;
    if (p) { const k = seg(t, p.mark - 0.5, p.mark - 0.1); hand = [lerp(100, 128 + Math.sin((t - p.mark) * 14) * 9 * (t > p.mark && t < p.mark + 0.4), k), lerp(-152, -205 + Math.cos((t - p.mark) * 14) * 7 * (t > p.mark && t < p.mark + 0.4), k)]; }
    if (p && p.note && t > p.note - 0.5) { const k = seg(t, p.note - 0.5, p.note - 0.1) * (1 - seg(t, p.note + 0.2, p.note + 0.6)); hand = [lerp(hand[0], 150, k), lerp(hand[1], -192, k)]; look = [6, -3]; }
  }
  if (up) { tilt = lerp(tilt, -0.17, up); look = [lerp(look[0], 3, up), lerp(look[1], -7, up)]; hand = [lerp(hand[0], 96, up), lerp(hand[1], -150, up)]; }
  const nod = isAide ? 0 : seg(t, WISE, WISE + 0.2) * (1 - seg(t, WISE + 1, WISE + 1.2)); if (nod) { tilt = 0.02 + Math.sin((t - WISE) * 13) * 0.08 * nod; look = [4, 0]; }
  const brand = flash > 0.03 ? {...r.brand, glow: flash > 0.3 ? '#8fd0ff' : r.brand.glow} : r.brand, happy = isAide ? t > TICK : t > WISE;
  c.save(); c.translate(r.x, FLOOR + hop(t - i * 0.05)); c.scale(K, K);
  c.fillStyle = 'rgba(20,10,10,.35)'; c.beginPath(); c.ellipse(20, 1, 92, 8, 0, 0, TAU); c.fill();
  robot(r.serial, {brand, wake: 1, tilt: tilt + (talk ? Math.sin(t * 9) * 0.02 : 0), bob: Math.sin(t * 2.2 + i) * 0.8, spin: t * (1.4 + writing * fast * 2) + i, rpm: clamp(0.25 + writing * 0.2 * fast + flash * 0.4 + 0.05 * Math.sin(t * 5 + i)), look, lid: up ? 1.25 : (t * 0.27 + i * 0.31) % 1 < 0.03 ? 0.1 : 1, cart: 0, far: null, head() {
    if (happy) smile(); if (talk) rr(11, -18, 24, 5 + Math.abs(Math.sin(t * 13)) * 6, 3, '#241d2b', null);
    if (isRev) eyeshade();
  }, arms() {
    arm(56, -190, hand[0], hand[1], TIN.shade, !isRev && (!isAide || writing > 0));
    if (isAide) { poly([[-20, -233], [4, -223], [-20, -212]], RED, INK, 2.5); poly([[28, -233], [4, -223], [28, -212]], RED, INK, 2.5); disc(4, -223, 5.5, RED, INK, 2.5); }
    if (isRev) { c.save(); c.translate(hand[0], hand[1]); c.rotate(-0.5); rr(-22, -5, 44, 9, 1, RED, INK, 2.2); poly([[22, -5], [35, 0], [22, 4]], '#ecd2a4', INK, 2.2); c.restore(); disc(hand[0], hand[1], 8, TIN.body, INK, 2.5); }
  }});
  c.restore();
}

function wrap(s, max) { const out = ['']; for (const w of s.split(' ')) { const q = (out.at(-1) + ' ' + w).trim(); if (c.measureText(q).width > max && out.at(-1)) out.push(w); else out[out.length - 1] = q; } return out; }
function bubble(t) {
  const s = SAY.find(q => t >= q[0] && t < q[1]); if (!s) return;
  const k = seg(t, s[0], s[0] + 0.16) * (s[1] > END ? 1 : 1 - seg(t, s[1] - 0.12, s[1])), font = `500 31px ${SANS}`; c.font = font;
  const lines = wrap(s[3], s[2] === 'm' ? 600 : 340), w = Math.max(...lines.map(l => c.measureText(l).width)) + 44, h = lines.length * 38 + 26;
  const one = (x, bottom, tail) => {
    const y = bottom - h; c.save(); c.globalAlpha = k; rr(x, y, w, h, 16, '#fffdf6');
    const base = tail[1] < y ? y + 2 : bottom - 2, edge = tail[1] < y ? y : bottom, a = clamp(tail[0], x + 22, x + w - 52);
    c.beginPath(); c.moveTo(a, base); c.lineTo(...tail); c.lineTo(a + 30, base); c.fillStyle = '#fffdf6'; c.fill(); line([[a, edge], tail, [a + 30, edge]], INK, 3);
    lines.forEach((l, i) => text(l, x + 22, y + 32 + i * 38, font, INK, 'left')); c.restore(); c.globalAlpha = 1;
  };
  if (s[2] === 'r') one(Math.min(960, 1192 - w), 172, [995, 196]);
  else if (s[2] === 'm') {                                 // the speaker's head is above the frame
    const x = 1552 - w, y = 6; c.save(); c.globalAlpha = k; poly([[x + w - 6, y + 14], [x + w + 62, -6], [x + w - 6, y + 48]], '#fffdf6'); rr(x, y, w, h, 16, '#fffdf6'); poly([[x + w - 5, y + 17], [x + w + 14, y + 13], [x + w - 5, y + 43]], '#fffdf6', null);
    lines.forEach((l, i) => text(l, x + 22, y + 32 + i * 38, font, INK, 'left')); c.restore();
  }
  else CREW.forEach((r, i) => one(r.x + 30, 166 - (i % 2) * 14, [r.x + 48, 196]));
}
function action(t) {
  balcony(); aide(t); pipe(t); manager(t);
  announce(t);
  CREW.forEach((r, i) => { desk(r.x); }); desk(REV); pages(t); const flying = judged(t);
  for (let i = 0; i < 4; i++) theon(i < 3 ? CREW[i] : {x: REV, serial: '196883', brand: CLAUDE}, i, t);
  for (const n of NOTES) { const k = seg(t, n - 0.75, n - 0.45); if (k && t < n) { const q = seg(t, n - 0.4, n); note(lerp(1127, 1222, q), lerp(368, 388, q) - Math.sin(q * Math.PI) * 30, k, 0.1); } }
  delivery(t); flying(); bubble(t);
}

// where a narrow frame looks
function camera(t) {
  const R = 832, M = VW - 760; let x = 20; const to = (v, a, b) => { x = lerp(x, v, seg(t, a, b)); };
  to(R, 3.1, 4); FIRST.forEach((p, i) => { to(M, p.note, p.note + 0.5); if (i < 2) to(R, COUNT[i] + 0.3, COUNT[i] + 0.7); });
  to(165, CALL - 0.4, CALL + 0.1); to(20, SLOT + 0.4, WISE + 0.6); to(R, AGAIN[0].go, AGAIN[0].go + 0.8); to(M, UPNEW, UPNEW + 0.5);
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
cv.skills = {play, pause, seek(t) { pause(); now = clamp(t, 0, END); draw(now); label(); }, get time() { return now; }, get ready() { return !!still; }, duration: END};
let fresh = true;                                            // a still with reduced motion starts over when played
if (btn) btn.addEventListener('click', () => { if (reduce && fresh) now = 0; fresh = false; playing ? pause() : play(); });
Promise.all([`500 24px ${SERIF}`, `500 21px ${MONO}`].map(f => document.fonts.load(f, 'Theon 0'))).catch(() => {}).then(() => {
  now = reduce ? STILL : 0; size(); draw(now); label();
  new ResizeObserver(() => { size(); draw(now); }).observe(cv);
  if (reduce) return;
  window.Theon.autoplay(cv, () => { if (fresh) { fresh = false; play(); } });
});
})();
