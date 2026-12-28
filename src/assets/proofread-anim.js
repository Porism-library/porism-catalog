/* How the proofreading works, as a video call. One Theon robot shares its screen and copies three pages from
   their scans; a second joins, reads the copy against the scan, and corrects four mistakes. The pages, the
   copies and the mistakes are real: they come from the book repositories, before and after the AI review.
   Every frame is a pure function of the time t. Draws into <canvas id="proofread-anim" data-assets="...">,
   where data-assets is the folder with pages.json and the pictures; an optional <button id="proofread-toggle">
   plays, pauses and replays it. It plays once when it scrolls into view. With reduced motion it shows a still
   until asked to play. The robot comes from theon.js, which must load first. */
(() => {
const cv = document.getElementById('proofread-anim');
if (!cv || !cv.getContext) return;
const btn = document.getElementById('proofread-toggle');
const {TAU, clamp, lerp, seg, rnd, INK, TIN, MONO, SERIF, SANS, rr, poly, disc, line, text, arm, robot} = window.Theon;
let c = cv.getContext('2d');

const COPYIST = {serial: '001729', brand: {name: 'Claude', size: 25, color: '#d97757', glow: '#ffb585'}, ink: '#2f7fc1'};
const READER = {serial: '196883', brand: {name: 'Claude', size: 25, color: '#d97757', glow: '#ffb585'}, ink: '#2e8b57'};
const BAD = '#d23a2a', GOOD = '#2e8b57';

// timeline, seconds
const COPY = [[1.6, 5.4], [5.8, 6.9], [7.2, 8.1]];        // when each page is copied
const JOIN = 8.5, BACK = 9.9;
const READ = [                                            // when each page is read; stops: [arrive, leave] per mistake
  {from: 10.2, stops: [[12, 17]], to: 17.8},
  {from: 18.3, stops: [[19.9, 24.9]], to: 25.2},
  {from: 25.7, stops: [[26.9, 31.7], [32.8, 34.6]], to: 34.9}
];
const LAST = 35.1, END = 38.5, STILL = 15.6, FLIP = 0.3;
const fixAt = (p, i) => READ[p].stops[i][0] + (i ? 0.8 : 2.9);
const SAY = [
  [0.4, 5.6, 0, 'I’ll copy these three pages from their scans.'],
  [5.7, 8.3, 0, 'And two more…'],
  [8.8, 11.6, 1, 'Hi! I’ll check every line against the scan.'],
  [12.4, 17.1, 1, 'That blot is a 3, not a 1. The integrals in (122) need a 3 there too.'],
  [20.3, 25, 1, 'The copy jumped from one “certain” to the next, and lost six words.'],
  [27.3, 31.8, 1, 'This is an italic a, the same a as in the equation. Not a Greek α.'],
  [32.9, 34.8, 1, 'The same slip again.'],
  [35.2, 36.7, 1, 'Four mistakes found, four fixed.'],
  [36.8, END + 1, 0, 'Good catch!']
];

// where things go: a wide layout, and a tall one for phones
const WIDE = {W: 1600, H: 900, bar: 46, scan: [14, 58, 636, 828], copy: [660, 58, 636, 828], tiles: [[1310, 58, 276, 196], [1310, 266, 276, 196]],
  list: [1310, 484, 276, 132], cap: [70, 764, 1170, 104], capFont: 33, lens: 128};
const TALL = {W: 760, H: 1240, bar: 50, scan: [12, 236, 736, 400], copy: [12, 646, 736, 400], tiles: [[12, 60, 240, 166], [262, 60, 240, 166]],
  list: null, minis: [520, 60, 218, 166], cap: [12, 1058, 736, 168], capFont: 37, lens: 112};
let L = WIDE;

let pages = null;
const pic = {};

// --- reading position: u runs 0..1 down a page, each printed line taking an equal share
function place(P, u) {
  const total = P.blocks.reduce((n, b) => n + b.n, 0); let k = clamp(u) * total, i = 0;
  while (i < P.blocks.length - 1 && k >= P.blocks[i].n) k -= P.blocks[i++].n;
  const b = P.blocks[i], p = clamp(k / b.n), at = n => { const q = Math.min(n - 1e-6, p * n), j = Math.floor(q); return [j, q - j]; };
  const [sj, sx] = at(b.n), h = (b.s[1] - b.s[0]) / b.n, [cj, cx] = at(b.l.length), l = b.l[cj];
  return {i, p, sy: lerp(b.s[0], b.s[1], p), cy: lerp(b.c[0], b.c[1], p),
    s: [6, b.s[0] + sj * h, P.scan[0] - 12, h], sx: lerp(6, P.scan[0] - 6, sx),
    c: [l[2], l[0], l[3] - l[2], l[1] - l[0]], cj, cx: lerp(l[2], l[3], cx)};
}
const uOf = (P, block, p) => { let n = 0, t = 0; P.blocks.forEach((b, i) => { if (i < block) n += b.n; t += b.n; }); return (n + P.blocks[block].n * p) / t; };

// what is on screen at time t
function state(t) {
  const S = {page: 0, u: 0, mode: 'copy', err: null, slide: 0};
  if (t < BACK) {
    let p = 0; while (p < 2 && t >= COPY[p + 1][0] - FLIP) p++;
    const k = clamp((t - COPY[p][0]) / (COPY[p][1] - COPY[p][0]));
    S.page = p; S.u = p ? k : lerp(k, k * k, 0.65); S.slide = p ? seg(t, COPY[p][0] - FLIP, COPY[p][0]) : 1; S.busy = k > 0 && k < 1;
    return S;
  }
  let p = 0; while (p < 2 && t >= READ[p + 1].from - FLIP) p++;
  const R = READ[p], P = pages[p]; S.mode = 'read'; S.page = p; S.slide = seg(t, R.from - FLIP, R.from);
  let u0 = 0, t0 = R.from;
  for (let i = 0; i <= R.stops.length; i++) {
    const m = P.mistakes[i], stop = R.stops[i], u1 = m ? uOf(P, m.block, m.u) : 1, t1 = stop ? stop[0] : R.to;
    if (t < t1 || !stop) { S.u = lerp(u0, u1, i ? seg(t, t0, t1) : Math.pow(clamp((t - t0) / (t1 - t0)), 0.85)); S.busy = t > t0 && t < t1; return S; }
    if (t < stop[1]) { S.u = u1; S.err = {i, m, k: t - stop[0], left: stop[1] - t, fix: fixAt(p, i)}; return S; }
    u0 = u1; t0 = stop[1];
  }
}

// --- the shared screen
function box(b, pad, stroke, lw, fill, r = 5) { c.beginPath(); c.roundRect(b[0] - pad, b[1] - pad, b[2] + 2 * pad, b[3] + 2 * pad, r); if (fill) { c.fillStyle = fill; c.fill(); } if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw; c.stroke(); } }
function cursor(x, y, s, who, kind) {               // a pointer with its owner's number, as on a shared screen
  c.save(); c.translate(x, y); c.scale(s, s);
  if (kind === 'quill') {
    c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(2, -26, 30, -52); c.quadraticCurveTo(34, -22, 6, -8); c.closePath();
    c.fillStyle = '#fbf8ef'; c.fill(); c.strokeStyle = INK; c.lineWidth = 2; c.stroke(); line([[0, 0], [20, -34]], INK, 1.5);
  } else poly([[0, 0], [0, 24], [6, 18.5], [11, 28], [16, 25.5], [11.5, 16.5], [19, 16]], who.ink, '#fff', 2);
  const x0 = kind === 'quill' ? 8 : 18, y0 = kind === 'quill' ? 8 : 26;
  rr(x0, y0, 76, 23, 5, who.ink, null); text(who.serial, x0 + 38, y0 + 12.5, `500 17px ${MONO}`, '#fff');
  c.restore();
}
function pane(r, side, S, t) {
  const P = pages[S.page], isScan = side === 'scan', [w, h] = isScan ? P.scan : P.copy, pos = place(P, S.u);
  const head = 34, x = r[0], y = r[1] + head, W = r[2], H = r[3] - head;
  c.save(); c.beginPath(); c.roundRect(r[0], r[1], r[2], r[3], 7); c.clip();
  c.fillStyle = isScan ? '#cfc6ae' : '#fff'; c.fillRect(...r);
  const E = S.err, zoom = E ? seg(E.k, 0, 0.6) * seg(E.left, 0, 0.5) : 0;
  const spot = E && (isScan ? E.m.scan : E.m.wrong);
  // camera: the reading line sits a little above the middle; it moves in on a mistake
  const z = lerp(1, E && !E.m.lens ? 1.45 : 1.7, zoom), s = W / w * z;
  const roomy = L === TALL ? 0 : 118;                // what the captions cover
  const midY = lerp(H * 0.42, H * (E && E.m.lens ? 0.24 : 0.62), zoom);
  const fy = isScan ? pos.sy : pos.cy, sy = spot ? spot[1] + spot[3] / 2 : 0, sx = spot ? spot[0] + spot[2] / 2 : 0;
  let oy = midY - lerp(fy, sy, zoom) * s, ox = lerp(0, W / 2 - sx * s, zoom);
  oy = Math.min(lerp(0, 40, zoom), Math.max(oy, H - roomy - h * s - 10 - (E && E.m.lens ? zoom * 400 : 0))); ox = clamp(ox, W - w * s, 0);
  c.save(); c.beginPath(); c.rect(x, y, W, H); c.clip();
  c.translate(x + (1 - S.slide) * W, y); c.translate(ox, oy); c.scale(s, s);

  if (isScan) c.drawImage(pic[P.id + '-scan'], 0, 0, w, h);
  else {
    const im = pic[P.id + '-copy'];
    if (S.mode === 'copy') {                          // only what has been copied so far
      if (S.u > 0) {
        const b = P.blocks[pos.i], l = b.l, top = j => j ? (l[j - 1][1] + l[j][0]) / 2 : b.c[0] - 4;
        c.save(); c.beginPath();
        if (S.u >= 1) c.rect(0, 0, w, h);
        else { c.rect(0, 0, w, top(pos.cj)); c.rect(0, top(pos.cj), pos.cx, (pos.cj < l.length - 1 ? top(pos.cj + 1) : b.c[1] + 4) - top(pos.cj)); }
        c.clip(); c.drawImage(im, 0, 0, w, im.height / 2); c.restore();
      }
    } else {
      c.drawImage(im, 0, 0, w, im.height / 2);
      P.mistakes.forEach((m, i) => {                  // corrected passages
        const k = seg(t, fixAt(S.page, i), fixAt(S.page, i) + 0.2); if (!k) return;
        c.globalAlpha = k; c.drawImage(pic[`${P.id}-fix${i}`], 0, m.y[0], w, m.y[1] - m.y[0]); c.globalAlpha = 1;
      });
    }
  }
  // the line being copied or read
  if (S.busy || (E && zoom < 1)) {
    const who = S.mode === 'copy' ? COPYIST : READER, b = isScan ? pos.s : pos.c;
    c.globalAlpha = 0.2 * (1 - zoom); box(b, 3, null, 0, who.ink); c.globalAlpha = 1;
  }
  if (S.mode === 'read') {                            // the part already checked
    c.fillStyle = GOOD; c.globalAlpha = 0.75; const e = isScan ? pos.sy : pos.cy; c.fillRect(isScan ? 3 : 9, 0, 5, e); c.globalAlpha = 1;
    P.mistakes.forEach((m, i) => {                    // a mark stays on what was corrected
      if (E && E.i === i || t < fixAt(S.page, i) || isScan) return;
      box(m.right, 3, null, 0, 'rgba(46,139,87,.28)', 2);
    });
  }
  if (E) {
    const fixed = t >= E.fix, fk = seg(t, E.fix, E.fix + 0.45), col = fixed ? GOOD : BAD, pulse = fixed ? 0 : Math.max(0, Math.sin(E.k * 7)) * 2.5 * (E.k < 1.4);
    c.globalAlpha = seg(E.k, 0.05, 0.3);
    if (isScan) box(E.m.scan, 3 + pulse, col, 2.4, fixed ? 'rgba(46,139,87,.16)' : 'rgba(210,58,42,.13)');
    else if (E.m.wrong[2] >= 1) box(fixed ? E.m.right : E.m.wrong, 3 + pulse, col, 2.4, fixed ? 'rgba(46,139,87,.16)' : 'rgba(210,58,42,.13)');
    else if (!fixed) {                                // words are missing: a caret where they belong
      const [a, b] = [E.m.wrong[0], E.m.wrong[1] + E.m.wrong[3]];
      line([[a - 9, b + 7], [a, b - 5], [a + 9, b + 7]], BAD, 3.2); line([[a, b - 5], [a, b - 24 - pulse]], BAD, 2);
    } else { const m = E.m.right; box([m[0], m[1], m[2] * fk, m[3]], 2, col, 2.4, 'rgba(46,139,87,.16)'); }
    c.globalAlpha = 1;
  } else if (S.busy) {
    const [px, py] = isScan ? [pos.sx, pos.s[1] + pos.s[3]] : [pos.cx, pos.c[1] + pos.c[3]];
    if (S.mode === 'copy' ? !isScan : true) cursor(Math.min(px, w - 70 / s), py - 4, 1 / s, S.mode === 'copy' ? COPYIST : READER, S.mode === 'copy' ? 'quill' : 'arrow');
  }
  c.restore();

  // the magnifier
  if (E && E.m.lens) {
    const g = seg(E.k, 0.4, 0.85) * seg(E.left, 0, 0.35), R = L.lens * g;
    if (g > 0.01) {
      const bx = x + ox + sx * s, by = y + oy + sy * s, X = clamp(bx, x + L.lens + 16, x + W - L.lens - 16), Y = by + L.lens + (L === TALL ? 42 : 74);
      const fk = seg(t, E.fix, E.fix + 0.25), col = fk ? GOOD : BAD, half = spot[3] / 2 * s + 6;
      c.globalAlpha = g; line([[bx, by + half], [X, Y - R]], col, 3.5); c.globalAlpha = 1;
      c.save(); c.beginPath(); c.arc(X, Y, R, 0, TAU); c.clip();
      const show = n => c.drawImage(pic[n], X - R, Y - R, 2 * R, 2 * R), id = `${P.id}-lens${E.i}`;
      if (isScan) show(id); else { show(id + '-a'); if (fk) { c.globalAlpha = fk; show(id + '-b'); c.globalAlpha = 1; } }
      c.restore();
      disc(X, Y, R, null, INK, 9); disc(X, Y, R, null, col, 5);
    }
  }
  c.fillStyle = '#ece8df'; c.fillRect(r[0], r[1], r[2], head); c.fillStyle = 'rgba(0,0,0,.14)'; c.fillRect(r[0], r[1] + head - 1.5, r[2], 1.5);
  text(isScan ? `Scan: ${P.author}, ${P.year}, p. ${P.page}` : 'Transcription', r[0] + 14, r[1] + 18, `600 ${L === TALL ? 23 : 20}px ${SANS}`, '#4b4550', 'left');
  c.restore();
}

// --- the callers
function eyeshade() {                                // the proofreader's green visor
  c.globalAlpha = 0.92; poly([[-10, -82], [54, -82], [88, -62], [84, -57], [48, -66], [-10, -68]], '#2f9e6a'); line([[-54, -75], [-10, -75]], '#1f6e49', 7); c.globalAlpha = 1;
  c.save(); c.translate(-34, -62); c.rotate(-0.22);   // red pencil behind the ear
  rr(-36, -5, 58, 10, 1, '#cf3f30', INK, 2.2); poly([[22, -5], [36, 0], [22, 5]], '#ecd2a4', INK, 2.2); poly([[31, -2], [36, 0], [31, 2]], '#cf3f30', null); rr(-43, -5, 9, 10, 2, '#e8a7a0', INK, 2.2);
  c.restore();
}
function tile(r, who, S, t) {
  const me = who === READER ? 1 : 0, born = me ? seg(t, JOIN, JOIN + 0.45) : 1; if (!born) return;
  const talk = SAY.find(s => t >= s[0] && t < s[1] && s[2] === me), speaking = talk && t < talk[0] + Math.min(2.6, talk[1] - talk[0] - 0.4);
  const [x, y, w, h] = r;
  c.save(); c.translate(x + w / 2, y + h / 2); c.scale(born, born); c.translate(-w / 2, -h / 2);
  c.save(); c.beginPath(); c.roundRect(0, 0, w, h, 10); c.clip();
  // a corner of the library behind each one
  c.fillStyle = me ? '#3f3a35' : '#4a332a'; c.fillRect(0, 0, w, h);
  const cols = ['#7b3b34', '#8a6a3a', '#3f5a4c', '#3c4f6b', '#6d5340', '#8f7f62', '#5b3a50'];
  for (let row = 0, n = 1 + me * 60; row < 3; row++) {
    const base = 62 + row * 74; let px = 6;
    while (px < w - 8) { const bw = 9 + rnd(n) * 13, bh = 38 + rnd(n + 0.3) * 18; c.fillStyle = cols[Math.floor(rnd(n + 0.1) * 7)]; c.fillRect(px, base - bh, bw - 1.5, bh); c.fillStyle = 'rgba(235,210,150,.4)'; c.fillRect(px + 1.5, base - bh + 7, bw - 4.5, 2); px += bw; n++; }
    c.fillStyle = '#7a5843'; c.fillRect(0, base, w, 7);
  }
  c.fillStyle = 'rgba(38,24,34,.5)'; c.fillRect(0, 0, w, h);
  const g = c.createRadialGradient(w * 0.55, h * 0.4, 10, w * 0.55, h * 0.4, w * 0.6); g.addColorStop(0, 'rgba(255,222,150,.32)'); g.addColorStop(1, 'rgba(255,222,150,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h);
  // the robot, turned to face the shared screen
  const working = S.busy && (me ? S.mode === 'read' : S.mode === 'copy'), fast = !me && working ? clamp(S.page ? 1 : (t - COPY[0][0]) / 3.6) : 0;
  const k = h / 172, E = me && S.err, pos = place(pages[S.page], S.u), sweep = working ? (me ? pos.sx / pages[S.page].scan[0] : pos.cx / pages[S.page].copy[0]) : 0.5;
  const hello = me ? seg(t, JOIN + 0.4, JOIN + 0.7) * (1 - seg(t, JOIN + 1.9, JOIN + 2.2)) : seg(t, JOIN + 0.7, JOIN + 1) * (1 - seg(t, JOIN + 1.8, JOIN + 2.1));
  const nod = (speaking ? Math.sin(t * 9) * 0.018 : 0) + (t > LAST ? Math.sin((t - LAST) * 7) * 0.05 * (1 - seg(t, LAST + 1.2, LAST + 2)) : 0) + (!me && S.err && t > S.err.fix ? Math.sin(clamp((t - S.err.fix - 0.2) / 0.7) * TAU) * 0.06 : 0);
  const lean = E ? 0.1 * seg(E.k, 0.1, 0.5) * seg(E.left, 0, 0.4) : 0, jit = fast * Math.sin(t * 97) * 1.6;
  c.save(); c.translate(w * 0.5, h + 206 * k); c.scale(-k, k); window.Theon.on(c, true);
  const lens = E ? seg(E.k, 0.15, 0.5) * seg(E.left, 0, 0.4) : 0;
  robot(who.serial, {brand: who.brand, wake: 1, tilt: 0.02 + nod + lean + jit * 0.006, bob: jit + lean * 20 + Math.sin(t * 2 + me) * 0.8, spin: t * (working ? 7 : 1.2), rpm: 0.4,
    look: [lerp(5, -3, sweep) + (E ? 2 : 0), working ? 3 : hello ? -1 : 2], lid: (t * 0.31 + me * 0.4) % 1 < 0.035 ? 0.1 : 1 - 0.3 * fast, cart: 0, far: null, head: () => {
      if (me) eyeshade();
      if (speaking) { rr(11, -18, 24, 5 + Math.abs(Math.sin(t * 13)) * 6, 3, '#241d2b', null); }
    },
    arms: () => {
      if (hello) { const a = Math.sin(t * 14) * 0.32, hy = lerp(-150, -248, hello); arm(56, -190, 90, hy, TIN.shade, false); c.save(); c.translate(90, hy); c.rotate(a); for (const q of [-0.75, -0.25, 0.25, 0.75]) line([[0, -4], [Math.sin(q) * 25, -Math.cos(q) * 25]], INK, 10.5); for (const q of [-0.75, -0.25, 0.25, 0.75]) line([[0, -4], [Math.sin(q) * 25, -Math.cos(q) * 25]], TIN.body, 6); disc(0, 0, 11, TIN.body, INK, 2.5); disc(0, -3, 7, TIN.body, null); c.restore(); }
      else if (lens) { const hx = lerp(96, 82, lens), hy = lerp(-170, -226, lens); arm(56, -190, hx, hy, TIN.shade, false); line([[hx, hy - 6], [hx - 6, hy - 24]], '#64402a', 8); disc(hx - 14, hy - 47, 25, 'rgba(200,230,255,.3)', INK, 8); disc(hx - 14, hy - 47, 25, null, TIN.trim, 4); }
      else if (!me && working) { const n = fast > 0.5 ? 4 : 1; for (let i = 0; i < n; i++) { c.globalAlpha = n > 1 ? 0.45 : 1; const a = t * (6 + 24 * fast) - i * 0.5; arm(56, -190, 86 + Math.sin(a) * 12, -206 + Math.cos(a * 1.7) * 5, TIN.shade, true); } c.globalAlpha = 1; }
    }});
  c.restore(); window.Theon.on(c, false);
  // name tag
  const f = L === TALL ? 20 : 19; c.font = `600 ${f}px ${SANS}`; const nw = c.measureText('Theon ' + who.serial).width;
  rr(0, h - 31, nw + 22, 31, [0, 8, 0, 10], 'rgba(20,16,24,.86)', null); text('Theon ' + who.serial, 11, h - 15, `600 ${f}px ${SANS}`, '#fff', 'left');
  c.restore();
  c.beginPath(); c.roundRect(0, 0, w, h, 10); c.strokeStyle = speaking ? '#7fd34e' : 'rgba(255,255,255,.18)'; c.lineWidth = speaking ? 5 : 2; c.stroke();
  c.restore();
  if (!me && t > LAST + 1.6) for (let i = 0; i < 3; i++) {   // hearts, as people send in a call
    const a = (t - LAST - 1.6 - i * 0.35) / 1.5; if (a <= 0 || a >= 1) continue;
    c.save(); c.translate(x + 40 + i * 22 + Math.sin(a * 6 + i) * 7, y + h - 40 - a * 110); const q = 1.1 + 0.5 * Math.sin(Math.min(1, a * 3) * Math.PI / 2); c.scale(q, q); c.globalAlpha = 1 - a * a;
    c.beginPath(); c.moveTo(0, 9); c.bezierCurveTo(-16, -3, -8, -14, 0, -6); c.bezierCurveTo(8, -14, 16, -3, 0, 9); c.fillStyle = '#e8506a'; c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.stroke(); c.restore(); c.globalAlpha = 1;
  }
}

// how far each page has come
function progress(S, t) {
  pages.forEach((P, i) => {
    const copied = t >= BACK ? 1 : i < S.page ? 1 : i === S.page ? S.u : 0, read = t < BACK ? 0 : i < S.page ? 1 : i === S.page ? S.u : 0, on = i === S.page;
    let x, y, w, h;
    if (L.list) {
      [x, y, w] = L.list; h = L.list[3]; y += i * (h + 5);
      rr(x, y, w, h - 4, 8, on ? '#4a4354' : '#332e3b', on ? '#8f86a0' : null, 2); w = 78; x += 12; y += 11; h -= 26;
    } else { const [mx, my, mw, mh] = L.minis; w = 68; h = mh - 44; x = mx + i * (mw - w) / 2; y = my + 22; if (on) rr(x - 6, y - 6, w + 12, h + 12, 6, '#4a4354', '#8f86a0', 2); }
    rr(x, y, w, h, 2, '#fff', null);
    for (let j = 0; j < 8; j++) { const q = clamp(copied * 8 - j), ly = y + 11 + j * (h - 20) / 7.4; if (q) line([[x + 9, ly], [lerp(x + 9, x + w - (j % 3 === 2 ? 26 : 9), q), ly]], j < read * 8 - 0.01 ? GOOD : '#9aa3b2', 4); }
    if (L.list) {
      const tx = x + w + 14; text(P.author.split(' ')[0] + (P.author.includes('&') ? ' &' : ''), tx, y + 16, `600 21px ${SANS}`, '#f3eff7', 'left');
      if (P.author.includes('&')) text(P.author.split('& ')[1], tx, y + 40, `600 21px ${SANS}`, '#f3eff7', 'left'); else text(String(P.year), tx, y + 40, `500 20px ${SANS}`, '#b9b1c4', 'left');
      if (read < 1) text(t < BACK ? (copied >= 1 ? 'Copied' : on ? 'Copying…' : 'Waiting') : on ? 'Checking…' : 'Copied', tx, y + 78, `500 20px ${SANS}`, '#b9b1c4', 'left');
      else { const n = P.mistakes.length; text(`${n} fix${n > 1 ? 'es' : ''}`, tx + 28, y + 78, `600 20px ${SANS}`, '#8fe0ad', 'left'); disc(tx + 9, y + 77, 10, GOOD, null); line([[tx + 4, y + 77], [tx + 8, y + 81], [tx + 14, y + 72]], '#fff', 2.8); }
    } else if (read >= 1) { disc(x + w - 4, y + h - 4, 17, GOOD, '#fff', 2.5); line([[x + w - 12, y + h - 4], [x + w - 6, y + h + 2], [x + w + 4, y + h - 11]], '#fff', 4); }
  });
}
function wrap(s, font, max) {
  c.font = font; const out = ['']; for (const w of s.split(' ')) { const q = (out.at(-1) + ' ' + w).trim(); if (c.measureText(q).width > max && out.at(-1)) out.push(w); else out[out.length - 1] = q; } return out;
}
function caption(t) {
  const s = SAY.find(q => t >= q[0] && t < q[1]); if (!s) return;
  const [x, y, w, h] = L.cap, who = s[2] ? READER : COPYIST, f = `500 ${L.capFont}px ${SANS}`, lh = L.capFont * 1.27;
  const lines = wrap(s[3], f, w - 40), tall = L === TALL, bh = lines.length * lh + 48, wide = tall ? w : Math.max(300, ...lines.map(q => c.measureText(q).width)) + 48, bx = x + (w - wide) / 2, by = tall ? y : y + h - bh;
  c.globalAlpha = seg(t, s[0], s[0] + 0.2) * (s[1] > END ? 1 : 1 - seg(t, s[1] - 0.15, s[1]));
  rr(bx, by, wide, tall ? h : bh, 10, 'rgba(22,17,27,.93)', null);
  text('Theon ' + who.serial, bx + 24, by + 22, `600 ${tall ? 24 : 21}px ${SANS}`, s[2] ? '#8fe0ad' : '#9dcdf5', 'left');
  lines.forEach((q, i) => text(q, bx + 24, by + 38 + lh * (i + 0.5), f, '#fff', 'left'));
  c.globalAlpha = 1;
}
function draw(t) {
  if (!pages) return;
  const k = cv.width / L.W; window.Theon.on(c); c.setTransform(k, 0, 0, k, 0, 0); c.globalAlpha = 1;
  c.fillStyle = '#221d29'; c.fillRect(0, 0, L.W, L.H);
  const S = state(t);
  c.font = `600 21px ${SANS}`; const msg = 'Theon 001729 is sharing their screen', mw = c.measureText(msg).width;
  rr(L.W / 2 - mw / 2 - 40, 8, mw + 80, 34, 8, '#2c8a4b', null); disc(L.W / 2 - mw / 2 - 18, 25, 6, '#c9f5d3', null); text(msg, L.W / 2 + 8, 26, `600 21px ${SANS}`, '#fff');
  pane(L.scan, 'scan', S, t); pane(L.copy, 'copy', S, t);
  progress(S, t); tile(L.tiles[0], COPYIST, S, t); tile(L.tiles[1], READER, S, t);
  caption(t);
}

// --- playback
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
let playing = false, last = 0, now = 0, wanted = false;
function size() {
  const box = cv.getBoundingClientRect(); if (!box.width) return;
  L = box.height > box.width ? TALL : WIDE;
  const dpr = Math.min(2, devicePixelRatio || 1); cv.width = Math.round(box.width * dpr); cv.height = Math.round(box.height * dpr);
}
function label() { if (!btn) return; btn.hidden = !pages; btn.textContent = playing ? 'Pause' : now >= END ? 'Play again' : 'Play'; }
function tick(ts) {
  if (!playing) return;
  now = Math.min(END, now + Math.min(0.1, (ts - last) / 1000)); last = ts; draw(now);
  cv.dispatchEvent(new Event('timeupdate'));
  if (now >= END) { playing = false; label(); } else requestAnimationFrame(tick);
}
function play() { if (playing) return; if (!pages) { wanted = true; return; } if (now >= END) now = 0; playing = true; last = performance.now(); label(); requestAnimationFrame(tick); }
function pause() { playing = wanted = false; label(); }
cv.proofread = {play, pause, seek(t) { pause(); now = clamp(t, 0, END); draw(now); label(); }, get time() { return now; }, get ready() { return !!pages; }, duration: END};
let fresh = true;                                   // a still with reduced motion starts over when played
if (btn) btn.addEventListener('click', () => { if (reduce && fresh) now = 0; fresh = false; playing ? pause() : play(); });

async function load() {                              // the pictures come only when the reader gets near
  const base = (cv.dataset.assets || '').replace(/\/?$/, '/');
  const list = await (await fetch(base + 'pages.json')).json(), names = [];
  for (const P of list) {
    names.push(P.id + '-scan', P.id + '-copy');
    P.mistakes.forEach((m, i) => { names.push(`${P.id}-fix${i}`); if (m.lens) names.push(`${P.id}-lens${i}`, `${P.id}-lens${i}-a`, `${P.id}-lens${i}-b`); });
  }
  await Promise.all([...names.map(n => { const im = pic[n] = new Image(); im.src = `${base}${n}.webp`; return im.decode(); }),
    ...[`500 24px ${SERIF}`, `500 21px ${MONO}`].map(f => document.fonts.load(f, 'Theon 0').catch(() => {}))]);
  pages = list; if (reduce) now = STILL; size(); draw(now); label();
  new ResizeObserver(() => { size(); draw(now); }).observe(cv);
  if (wanted) play();
}
const near = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { near.disconnect(); load().catch(e => console.error('proofread-anim:', e)); } }, {rootMargin: '600px'});
near.observe(cv);
if (!reduce) {
  const seen = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { seen.disconnect(); if (fresh) { fresh = false; play(); } } }, {threshold: 0.6});
  seen.observe(cv);
}
})();
