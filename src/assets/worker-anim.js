/* "Just add AI": how the conversion worker works, as a short animation.
   A row of dormant Theon robots sits in a library. A volunteer plugs a Claude
   cartridge into the first one and a ChatGPT cartridge into the second; each wakes
   and transcribes a dusty book, faster and faster. Every frame is a pure function of the time t, so it can be paused
   and scrubbed. Draws into <canvas id="theon-anim">; an optional
   <button id="theon-toggle"> plays, pauses and replays it. It plays once when it
   scrolls into view. With reduced motion it shows a still until asked to play. */
(() => {
const cv = document.getElementById('theon-anim');
if (!cv || !cv.getContext) return;
const btn = document.getElementById('theon-toggle');
const main = cv.getContext('2d');
let c = main;                                   // current drawing target

const VW = 1700, VH = 480, FLOOR = 452;         // the scene, in scene units
const SERIALS = ['001729', '001138', '196883', 'TK-421', '024601'];
const ROW = [265, 665, 1065, 1347, 1629];       // where each robot sits
const BRANDS = [
  {name: 'Claude', size: 25, color: '#d97757', glow: '#ffb585'},
  {name: 'ChatGPT', size: 18.5, color: '#2f9e83', glow: '#9df0d6'}
];

const SINK = 20, LIFT = 68;                      // how deep a cartridge sits, how high it is held
// timeline, seconds: the volunteer and the two robots that wake
const V = {walk: 0.15, leave1: 3.8, leave2: 8.9, gone: 12.8};
const WAKING = [
  {arrive: 1.75, insert: 2, click: 2.65, boot: 3, up: 4.4, write: 4.9, top: 11.3, stop: 16.1},
  {arrive: 5.8, insert: 6.7, click: 7.35, boot: 7.7, up: 8.9, write: 9.3, top: 13.7, stop: 16.8}
].map((s, i) => ({...s, i, x: ROW[i], serial: SERIALS[i], brand: BRANDS[i]}));
const END = 19.1;
const STILL = 12.1;
const RATE0 = 1.3, RATE1 = 48, STROKES = 3;     // pen strokes per second; strokes per page

const TAU = Math.PI * 2;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, k) => a + (b - a) * k;
const seg = (t, a, b) => { const k = clamp((t - a) / (b - a)); return k * k * (3 - 2 * k); };
const rnd = n => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };

const INK = '#2a2230';
const TIN = {body: '#d9d3c2', shade: '#b5ad9a', dark: '#857d6e', trim: '#b08a3e'};
const BLUE = '#1f5f8b';
const MONO = '"IBM Plex Mono", ui-monospace, Menlo, monospace';
const SERIF = '"EB Garamond", "Iowan Old Style", Palatino, Georgia, serif';
const SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';

// --- writing speed: strokes so far, and when each page is finished
const DT = 1 / 240, STEPS = Math.round(END / DT);
function rate(S, t) {
  if (t < S.write || t > S.stop + 0.4) return 0;
  const r = RATE0 * Math.exp(Math.log(RATE1 / RATE0) * clamp((t - S.write) / (S.top - S.write)));
  return r * (1 - clamp((t - S.stop) / 0.4));
}
for (const S of WAKING) {
  S.phi = [0]; S.spin = [0]; S.pages = [];
  for (let i = 1; i <= STEPS; i++) {
    const t = i * DT, r = rate(S, t);
    S.phi[i] = S.phi[i - 1] + r * DT;
    if (Math.floor(S.phi[i] / STROKES) > Math.floor(S.phi[i - 1] / STROKES)) S.pages.push(t);
    const on = seg(t, S.boot, S.boot + 0.5) * (1 - 0.8 * seg(t, S.stop + 0.4, END));
    S.spin[i] = S.spin[i - 1] + DT * on * (3 + 16 * Math.min(1, r / 12));
  }
}
const at = (table, t) => table[clamp(Math.round(t / DT), 0, STEPS)];
const flight = (S, t) => lerp(0.75, 0.3, clamp((t - S.write) / (S.top - S.write)));

// --- small drawing helpers
function rr(x, y, w, h, r, fill, stroke = INK, lw = 3) {
  c.beginPath(); c.roundRect(x, y, w, h, r);
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw; c.stroke(); }
}
function poly(pts, fill, stroke = INK, lw = 3) {
  c.beginPath(); pts.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath();
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw; c.lineJoin = 'round'; c.stroke(); }
}
function disc(x, y, r, fill, stroke = INK, lw = 3) {
  c.beginPath(); c.arc(x, y, r, 0, TAU);
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw; c.stroke(); }
}
function line(pts, stroke = INK, lw = 3) {
  c.beginPath(); pts.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y));
  c.strokeStyle = stroke; c.lineWidth = lw; c.lineCap = c.lineJoin = 'round'; c.stroke();
}
function text(s, x, y, font, fill, align = 'center') {
  c.font = font; c.fillStyle = fill; c.textAlign = align; c.textBaseline = 'middle'; c.fillText(s, x, y);
}
function tube(pts, w, fill) { line(pts, INK, w + 6); line(pts, fill, w); }
// elbow of a two-part limb; side chooses which way it bends
function elbow(ax, ay, bx, by, l1, l2, side) {
  const d = clamp(Math.hypot(bx - ax, by - ay), 1, l1 + l2 - 0.01), a = Math.atan2(by - ay, bx - ax);
  const k = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1));
  return [ax + l1 * Math.cos(a + side * k), ay + l1 * Math.sin(a + side * k)];
}

// --- the library (drawn once)
function library() {
  let g = c.createLinearGradient(0, 0, 0, 360);
  g.addColorStop(0, '#3b2a24'); g.addColorStop(1, '#54392c');
  c.fillStyle = g; c.fillRect(0, 0, VW, VH);
  const bay = 229, cols = ['#7b3b34', '#8a6a3a', '#3f5a4c', '#3c4f6b', '#6d5340', '#8f7f62', '#5b3a50', '#a08a5c'];
  let n = 1;
  for (let b = 0; b < 8; b++) {
    const x = b * bay, l = x + 17, w = bay - 26;
    if (b === 2 || b === 5) {                   // tall arched window
      c.fillStyle = '#4a332a'; c.fillRect(x, 0, bay, 362);
      const cx = x + bay / 2 + 4, R = 78;
      const arch = r => { c.beginPath(); c.moveTo(cx - r, 318); c.lineTo(cx - r, 100); c.arc(cx, 100, r, Math.PI, 0); c.lineTo(cx + r, 318); c.closePath(); };
      arch(R + 12); c.fillStyle = '#6b4c3a'; c.fill();
      arch(R); g = c.createLinearGradient(0, 20, 0, 318);
      g.addColorStop(0, '#5f86a8'); g.addColorStop(0.6, '#c9b79a'); g.addColorStop(1, '#e9c592'); c.fillStyle = g; c.fill();
      c.save(); arch(R); c.clip();
      for (let i = -1; i <= 1; i++) line([[cx + i * R / 2, 0], [cx + i * R / 2, 320]], '#5a3f31', i ? 3 : 5);
      for (let y = 100; y < 320; y += 44) line([[cx - R, y], [cx + R, y]], '#5a3f31', 3);
      c.restore();
      c.fillStyle = '#7a5843'; c.fillRect(cx - R - 20, 316, 2 * R + 40, 10);
    } else {
      c.fillStyle = '#2b1d1a'; c.fillRect(l, 0, w, 352);
      for (let y = -12; y < 340; y += 73) {
        let px = l + 3;
        while (px < l + w - 9) {
          const bw = 8 + rnd(n) * 13, bh = 42 + rnd(n + 0.3) * 20, lean = rnd(n + 0.7) > 0.93;
          if (px + bw > l + w - 2) break;
          if (rnd(n + 0.5) > 0.05) {
            c.save(); c.translate(px, y + 64); if (lean) c.rotate(-0.09);
            c.fillStyle = cols[Math.floor(rnd(n + 0.1) * cols.length)]; c.fillRect(0, -bh, bw - 1.2, bh);
            c.fillStyle = 'rgba(235,210,150,.5)'; c.fillRect(1.5, -bh + 7, bw - 4, 2); c.fillRect(1.5, -13, bw - 4, 2);
            c.restore();
          }
          px += bw + (lean ? 5 : 0); n++;
        }
        c.fillStyle = '#7a5843'; c.fillRect(l, y + 64, w, 8);
        c.fillStyle = 'rgba(0,0,0,.3)'; c.fillRect(l, y + 72, w, 4);
      }
    }
    c.fillStyle = '#6b4c3a'; c.fillRect(x - 9, 0, 26, 362);   // pilaster
    c.fillStyle = '#83614a'; c.fillRect(x - 4, 0, 5, 362); c.fillRect(x + 7, 0, 4, 362);
  }
  c.fillStyle = '#5d4132'; c.fillRect(0, 352, VW, 34);
  c.fillStyle = '#7a5843'; c.fillRect(0, 350, VW, 5);
  // rolling ladder
  line([[884, 12], [842, 384]], '#a37a4f', 7); line([[926, 12], [894, 384]], '#a37a4f', 7);
  for (let i = 1; i < 10; i++) { const k = i / 10; line([[lerp(884, 842, k), lerp(12, 384, k)], [lerp(926, 894, k), lerp(12, 384, k)]], '#a37a4f', 5); }
  // floor and runner
  g = c.createLinearGradient(0, 384, 0, VH); g.addColorStop(0, '#6b4630'); g.addColorStop(1, '#8b5f40');
  c.fillStyle = g; c.fillRect(0, 384, VW, VH - 384);
  for (let y = 398, k = 0; y < VH; y += 14 + k * 3, k++) line([[0, y], [VW, y]], 'rgba(40,22,14,.35)', 1.5);
  c.fillStyle = '#6e2b2b'; c.fillRect(0, 426, VW, 42);
  c.fillStyle = '#b08a3e'; c.fillRect(0, 430, VW, 3); c.fillRect(0, 461, VW, 3);
  // quiet the background so the robots stand out
  c.fillStyle = 'rgba(38,24,34,.42)'; c.fillRect(0, 0, VW, VH);
}

function lampShade(x, on) {
  line([[x, -4], [x, 34]], '#1d1518', 3);
  poly([[x - 13, 34], [x + 13, 34], [x + 44, 62], [x - 44, 62]], on ? '#3f9168' : '#2c5a45');
  if (on) { c.globalAlpha = on; c.beginPath(); c.ellipse(x, 63, 38, 6, 0, 0, TAU); c.fillStyle = '#fff1c4'; c.fill(); c.globalAlpha = 1; }
}
function lightCone(x, on) {
  if (!on) return;
  c.save(); c.globalCompositeOperation = 'screen';
  const g = c.createLinearGradient(0, 62, 0, FLOOR);
  g.addColorStop(0, `rgba(255,222,150,${0.5 * on})`); g.addColorStop(1, `rgba(255,200,120,${0.06 * on})`);
  poly([[x - 40, 64], [x + 40, 64], [x + 230, FLOOR], [x - 230, FLOOR]], g, null);
  c.restore();
}

// --- a robot at its desk. Origin: floor under the stool.
function desk(w) {
  const wood = '#8a5a38', dk = '#64402a';
  rr(70, -136, 15, 136, 2, dk); rr(w - 24, -136, 15, 136, 2, dk);
  rr(85, -128, w - 109, 30, 0, dk);
  poly([[56, -138], [w, -138], [w - 12, -166], [76, -166]], '#a26d45');
  rr(54, -140, w - 52, 12, 3, wood);
}
function openBook(x, y, dust, flap, n) {           // an old folio on a stand
  c.save(); c.translate(x, y);
  poly([[-10, 0], [12, 0], [6, -30], [-4, -30]], '#64402a');
  c.transform(1, 0, -0.1, 1, 0, 0);
  poly([[-47, -9], [0, -4], [47, -9], [47, -80], [0, -74], [-47, -80]], '#5b2f28');
  const leaf = (s, fill) => {
    c.beginPath(); c.moveTo(0, -11); c.quadraticCurveTo(s * 20, -21, s * 42, -14);
    c.lineTo(s * 42, -80); c.quadraticCurveTo(s * 20, -87, 0, -76); c.closePath();
    c.fillStyle = fill; c.fill(); c.strokeStyle = INK; c.lineWidth = 2; c.stroke();
    for (let i = 0; i < 6; i++) line([[s * 6, -68 + i * 9], [s * (i % 3 === 2 ? 25 : 36), -72 + i * 9]], 'rgba(70,45,25,.65)', 2);
  };
  leaf(-1, '#dcc79a'); leaf(1, '#e3d0a5');
  for (let i = 0; i < n; i++) {                    // turning leaves
    const k = (flap + i / n) % 1, s = Math.cos(k * Math.PI), lift = Math.sin(k * Math.PI) * 9;
    c.globalAlpha = n > 1 ? 0.6 : 1;
    poly([[0, -11], [s * 42, -14 - lift], [s * 42, -80 - lift], [0, -76]], '#efdfb8', INK, 1.6);
  }
  c.globalAlpha = 1;
  if (dust > 0) {
    c.globalAlpha = dust;
    c.fillStyle = 'rgba(190,182,168,.55)'; c.fillRect(-42, -84, 84, 70);
    for (let i = 0; i < 26; i++) disc(-42 + rnd(i) * 84, -84 + rnd(i + 50) * 70, 1.5 + rnd(i + 9) * 2.5, 'rgba(225,220,208,.75)', null);
    for (const r of [12, 22, 32]) { c.beginPath(); c.moveTo(47, -80 + r); c.quadraticCurveTo(47 - r * 0.45, -80 + r * 0.45, 47 - r, -80); c.strokeStyle = 'rgba(240,240,240,.8)'; c.lineWidth = 1.3; c.stroke(); }
    line([[47, -80], [28, -62]], 'rgba(240,240,240,.8)', 1.3);
    c.globalAlpha = 1;
  }
  c.restore();
}
function sheet(x, y, rot, s, lines, tag) {          // a clean new page, seen flat on
  c.save(); c.translate(x, y); c.rotate(rot); c.scale(s, s);
  rr(-23, -29, 46, 58, 1, '#fffdf6', INK, 2);
  if (tag) text('</>', 0, -14, `500 17px ${MONO}`, BLUE);
  for (let i = 0; i < lines; i++) line([[-16, -1 + i * 8], [i % 3 === 2 ? 4 : 16, -1 + i * 8]], '#7d8ea0', 2.4);
  c.restore();
}
function arm(sx, sy, hx, hy, shade, quill) {
  const [ex, ey] = elbow(sx, sy, hx, hy, 48, 50, 1);
  tube([[sx, sy], [ex, ey], [hx, hy]], 10, shade);
  disc(ex, ey, 7, TIN.dark, INK, 2.5);
  if (quill) {
    c.beginPath(); c.moveTo(hx + 7, hy + 13); c.quadraticCurveTo(hx + 6, hy - 25, hx - 22, hy - 52);
    c.quadraticCurveTo(hx - 24, hy - 18, hx + 4, hy + 2); c.closePath();
    c.fillStyle = '#fbf8ef'; c.fill(); c.strokeStyle = INK; c.lineWidth = 2; c.stroke();
  }
  disc(hx, hy, 8, TIN.body, INK, 2.5);
}
function cartridge(y, brand) {                           // in the head's frame; y = its bottom edge
  rr(-46, y - 72, 92, 72, 5, brand.color);
  for (let i = 0; i < 6; i++) rr(-33 + i * 12, y - 9, 6, 9, 0, '#e8c25a', null);
  rr(-39, y - 66, 78, 31, 3, '#fff6ea', INK, 2);
  text(brand.name, 0, y - 49.5, `500 ${brand.size}px ${SERIF}`, INK);
}
// o: wake 0..1, tilt, bob, spin, rpm 0..1, look [x,y], blink, cart (null or height above seat), far, hands, quill, seed
function robot(serial, o) {
  c.save();
  // stool, legs
  rr(-6, -100, 12, 100, 2, '#64402a'); rr(-38, -8, 76, 8, 3, '#64402a'); rr(-42, -110, 84, 11, 4, '#8a5a38');
  tube([[10, -118], [62, -112], [58, -10]], 14, TIN.shade); rr(46, -14, 38, 14, 5, TIN.dark);
  c.translate(0, o.bob);
  if (o.far) arm(36, -190, o.far[0], o.far[1], TIN.dark, false);
  // neck and torso
  rr(-12, -232, 26, 22, 3, TIN.dark); line([[-10, -224], [12, -224]], INK, 2);
  rr(-52, -217, 104, 112, 14, TIN.body);
  c.save(); c.beginPath(); c.roundRect(-52, -217, 104, 112, 14); c.clip();
  c.fillStyle = TIN.shade; c.fillRect(-52, -217, 13, 112); c.restore();
  rr(-49, -208, 90, 53, 4, TIN.trim, INK, 2.5); rr(-45, -204, 82, 45, 2, '#f6ecd0', null);
  text('Theon', -4, -193, `500 24px ${SERIF}`, INK);
  text(serial, -4, -170.5, `500 21px ${MONO}`, INK);
  // speed gauge
  disc(0, -130, 18, '#fbf6e6', INK, 2.5);
  c.beginPath(); c.arc(0, -130, 13, -0.75, 0.35); c.strokeStyle = '#c8402f'; c.lineWidth = 4; c.stroke();
  const na = lerp(Math.PI * 0.82, Math.PI * 2.1, o.rpm);
  line([[0, -130], [Math.cos(na) * 13, -130 + Math.sin(na) * 13]], INK, 2.5); disc(0, -130, 3, INK, null);
  disc(-36, -118, 3, TIN.dark, null); disc(36, -118, 3, TIN.dark, null);
  // head, tilting about the neck
  c.save(); c.translate(2, -226); c.rotate(o.tilt);
  if (o.cart != null) cartridge(-86 + SINK - o.cart, o.brand);
  line([[-44, -80], [-50, -108]], INK, 4); disc(-50, -111, 6, o.wake > 0.5 ? o.brand.glow : '#7a3b34', INK, 2.5);
  rr(-54, -86, 112, 84, 16, TIN.body);
  c.save(); c.beginPath(); c.roundRect(-54, -86, 112, 84, 16); c.clip(); c.fillStyle = TIN.shade; c.fillRect(-54, -86, 15, 84); c.restore();
  rr(-51, -92, 102, 11, 4, TIN.dark, INK, 2.5);                       // cartridge collar
  if (o.cart == null || o.cart > SINK) rr(-42, -90, 84, 5, 2, '#17121a', null);
  // ear wheel
  c.save(); c.translate(-36, -42); c.rotate(o.spin); disc(0, 0, 14, TIN.trim, INK, 2.5);
  for (let i = 0; i < 6; i++) { c.rotate(TAU / 6); c.fillStyle = INK; c.fillRect(-1.5, -12, 3, 8); } c.restore(); disc(-36, -42, 3.5, INK, null);
  // visor
  rr(-14, -70, 66, 46, 12, '#241d2b', INK, 3);
  const e = o.wake, ex = [6, 33];
  for (const x of ex) {
    if (e < 0.02) { line([[x - 7, -45], [x + 7, -45]], '#5b5164', 3); continue; }
    c.save(); c.shadowColor = o.brand.glow; c.shadowBlur = 14 * e;
    c.beginPath(); c.ellipse(x + o.look[0], -47 + o.look[1], 9, Math.max(1.4, 10 * e * o.lid), 0, 0, TAU); c.fillStyle = o.brand.glow; c.fill(); c.restore();
  }
  line(e > 0.6 ? [[12, -14], [20, -11], [32, -14]] : [[13, -13], [31, -13]], INK, 3);
  c.restore();
  if (o.arms) o.arms();
  c.restore();
}
const asleep = {wake: 0, tilt: 0.13, bob: 0, spin: 0.2, rpm: 0, look: [0, 0], lid: 1, cart: null, far: null};
function cobweb(x, y, s) {
  c.save(); c.translate(x, y); c.scale(s, 1);
  for (const r of [14, 25, 36]) { c.beginPath(); c.moveTo(r, 0); c.quadraticCurveTo(r * 0.5, r * 0.5, 0, r); c.strokeStyle = 'rgba(235,235,235,.5)'; c.lineWidth = 1.4; c.stroke(); }
  line([[0, 0], [26, 26]], 'rgba(235,235,235,.5)', 1.4); c.restore();
}

// --- the volunteer. x: where they stand; hand: scene position of the working hand
function volunteer(x, hand, step, moving, spare, cargo) {
  const skin = '#a9714b', shirt = BLUE, sh = '#184a6d';
  c.save(); c.translate(x, 0);
  const sw = Math.sin(step) * 24 * moving, lift = s => Math.max(0, s) * 10 * moving;
  const leg = (hx, fx, up, col) => {
    tube([[hx, 238], [lerp(hx, fx, 0.55) + 7 * moving, 338], [fx, 432 - up]], 38, col);
    c.beginPath(); c.roundRect(fx - 20, 432 - up, 58, 20, [9, 14, 4, 4]); c.fillStyle = '#e9e4d8'; c.fill(); c.strokeStyle = INK; c.lineWidth = 3; c.stroke();
  };
  leg(-22, -26 - sw, lift(-Math.cos(step)), '#36405a'); leg(20, 24 + sw, lift(Math.cos(step)), '#414d6b');
  c.translate(0, -Math.abs(Math.sin(step)) * 4 * moving);
  rr(-17, -30, 34, 60, 8, skin);
  c.beginPath(); c.moveTo(-26, 12); c.quadraticCurveTo(-74, 18, -77, 60); c.lineTo(-68, 246); c.lineTo(68, 246); c.lineTo(77, 60); c.quadraticCurveTo(74, 18, 26, 12); c.quadraticCurveTo(0, 32, -26, 12); c.closePath();
  c.fillStyle = shirt; c.fill(); c.strokeStyle = INK; c.lineWidth = 3; c.stroke();
  line([[24, 212], [-34, 16]], '#123c5a', 7);          // tote strap, under the lettering
  text('VOLUNTEER', -2, 100, `800 17px ${SANS}`, '#fff');
  text('Porism', -2, 125, `500 25px ${SERIF}`, '#bcdcf2');
  // resting arm, with coffee
  tube([[-64, 52], [-70, 130]], 24, sh); tube([[-72, 134], [-44, 192]], 17, skin);
  rr(-42, 170, 30, 33, 4, '#f4efe2'); c.beginPath(); c.arc(-11, 186, 8, -1.4, 1.4); c.strokeStyle = INK; c.lineWidth = 4; c.stroke();
  disc(-40, 190, 11, skin);
  c.restore();
  // a tote with the next cartridge in it
  if (spare) { c.save(); c.translate(x + 62, 239); cartridge(0, BRANDS[1]); c.restore(); }
  if (cargo) cargo();
  poly([[x + 10, 205], [x + 114, 205], [x + 108, 286], [x + 16, 286]], '#e6d9b8');
  text('</>', x + 62, 246, `500 26px ${MONO}`, BLUE);
  // working arm
  const sx = x + 60, sy = 54, [ex, ey] = elbow(sx, sy, hand[0], hand[1], 88, 84, 1);
  tube([[sx, sy], [ex, ey], [hand[0], hand[1]]], 17, skin);
  tube([[sx, sy], [lerp(sx, ex, 0.62), lerp(sy, ey, 0.62)]], 26, sh);
  disc(hand[0], hand[1], 13, skin);
  if (hand[2]) tube([[hand[0] + 2, hand[1] - 1], [hand[0] + 17, hand[1] + 1]], 8, skin);
}

function puff(t, t0, x, y, n, spread, seed) {
  const a = t - t0; if (a < 0 || a > 1.6) return;
  for (let i = 0; i < n; i++) {
    const d = (rnd(seed + i) - 0.5) * 2, k = 1 - Math.exp(-a * 2.5);
    c.globalAlpha = 0.5 * (1 - a / 1.6);
    disc(x + d * spread * k, y - (15 + rnd(seed + i + 40) * spread * 0.8) * k, 3 + rnd(seed + i + 80) * 6 + a * 7, '#cfc6b4', null);
  }
  c.globalAlpha = 1;
}

// --- one frame of the moving part of the scene
function headPoint(X, tilt, bob, x, y) {               // from the head's frame to the scene
  const s = Math.sin(tilt), k = Math.cos(tilt);
  return [X + 2 + x * k - y * s, FLOOR - 226 + bob + x * s + y * k];
}
const cartLift = (S, t) => t < S.insert ? LIFT + Math.sin(t * 5) * 1.5 * (t > S.arrive ? 1 : 0)
  : LIFT * (1 - Math.pow(clamp((t - S.insert) / (S.click - S.insert)), 2.2));
function station(S, t) {
  const X = S.x;
  const lamp = t < S.boot ? 0 : t < S.boot + 0.45 ? (Math.floor((t - S.boot) * 16) % 2 ? 0.25 : 0.8) : 1;
  const wake = t < S.boot + 0.2 ? 0 : t < S.boot + 0.65 ? (Math.floor((t - S.boot) * 13) % 2 ? 0.1 : 0.4) : seg(t, S.boot + 0.65, S.boot + 1.1) * 0.6 + 0.4;
  const r = rate(S, t), fast = clamp(Math.log(Math.max(r, RATE0) / RATE0) / Math.log(RATE1 / RATE0));
  const done = seg(t, S.stop + 0.4, S.stop + 1.1);
  const whir = seg(t, S.boot, S.boot + 0.4) * (1 - seg(t, S.boot + 0.9, S.up)) * 0.7 + fast * (r > 0 ? 1 : 0);
  const jit = whir * Math.sin(t * 97) * 1.7, press = seg(t, S.click - 0.2, S.click) * (1 - seg(t, S.click, S.click + 0.25)) * 4;
  const tilt = lerp(asleep.tilt, 0.05, seg(t, S.boot + 0.5, S.up)) - 0.07 * done + whir * Math.sin(t * 83) * 0.008
    - 0.09 * Math.sin(clamp((t - S.boot - 0.5) / 0.9) * Math.PI);
  const bob = press + jit;

  if (lamp < 1 && S.i === 0) { const g = c.createLinearGradient(380, 0, 640, 0), a = 0.2 * (1 - lamp); g.addColorStop(0, `rgba(24,14,34,${a})`); g.addColorStop(1, 'rgba(24,14,34,0)'); c.fillStyle = g; c.fillRect(0, 0, 640, VH); }
  lampShade(X + 150, lamp); lightCone(X + 150, lamp);

  // where the pen is
  const penAt = u => {
    const p = at(S.phi, u), s = p % 1, row = Math.floor(p) % STROKES;
    const x = lerp(93, 137, s < 0.82 ? s / 0.82 : (1 - s) / 0.18), y = -170 + row * 6 + Math.sin(s * 40) * 2.2;
    return [x, y - (s >= 0.82 ? 4 : 0)];
  };
  const rest = [92, -147], ready = [94, -178];
  const up = seg(t, S.up - 0.3, S.write);
  const hold = t < S.write ? [lerp(rest[0], ready[0], up), lerp(rest[1], ready[1], up) - Math.sin(up * Math.PI) * 16] : null;
  const cartUp = cartLift(S, t);
  const placed = t >= S.click;
  const carried = t < S.arrive;                     // cartridge still travels with the volunteer

  c.save(); c.translate(X, FLOOR);
  c.fillStyle = 'rgba(20,10,10,.35)'; c.beginPath(); c.ellipse(140, 1, 225, 9, 0, 0, TAU); c.fill();
  const pageF = at(S.phi, t) / STROKES, far = t > S.write + 0.5 && !done;
  const look = done ? [2, -1] : t < S.up ? [0, 0] : t < S.write ? [4, 4] : Math.floor(at(S.phi, t) / 2) % 2 && r < 12 ? [6, -1] : [3, 5];
  const blink = t > END - 0.75 && t < END - 0.6 ? 0.1 : 1;
  robot(S.serial, {wake, tilt, bob, look, brand: S.brand, lid: blink * (1 - 0.35 * fast * (r > 0)), spin: 0.2 + at(S.spin, t), rpm: clamp(whir * 0.98 + (r > 0 ? Math.sin(t * 61) * 0.025 : 0)),
    cart: placed ? 0 : carried ? null : cartUp, far: null});
  if (t < S.boot + 0.6) { c.globalAlpha = 1 - seg(t, S.boot, S.boot + 0.5); cobweb(-7, -98, -0.9); c.globalAlpha = 1; }
  desk(335);

  // the source and the turning leaves
  const flaps = r > 14 ? 4 : 1, fk = pageF % 1, turning = t > S.write && r > 0 && (r > 14 || fk > 0.7);
  openBook(212, -146 + jit * 0.5, 1 - seg(t, S.write - 0.4, S.write + 2.2), r > 14 ? t * 9 : (fk - 0.7) / 0.3, turning ? flaps : 0);
  puff(t, S.write - 0.4, 212, -200, 14, 70, 3);
  S.pages.forEach((p, i) => { if (i < 5 || i % 9 === 0) puff(t, p - 0.15, 212, -205, 5, 60, 100 + i * 7); });

  // the finished pile, then pages in the air
  let landed = 0; for (const p of S.pages) if (t >= p + flight(S, p)) landed++;
  const pileX = 295, th = 1.95, sway = y => Math.sin(y * 0.03 + 1) * y * 0.035 + jit * y * 0.006;
  for (let i = 0; i < landed; i++) {
    const y = i * th, x = pileX + (rnd(i) - 0.5) * 7 + sway(y);
    poly([[x - 33, -143 - y], [x + 25, -143 - y], [x + 33, -157 - y], [x - 23, -157 - y]], '#fffdf6', i % 3 ? 'rgba(42,34,48,.45)' : INK, 1.5);
  }
  // page being written, on the desk
  if (t > S.up - 0.4) {
    poly([[84, -141], [142, -141], [152, -163], [98, -163]], '#fffdf6', INK, 2);
    const k = r > 14 ? 1 : fk;
    for (let i = 0; i < 3; i++) { const q = clamp(k * 3 - i); if (q > 0) line([[101 - i * 4, -157 + i * 6], [lerp(101 - i * 4, 143 - i * 3, q), -157 + i * 6]], '#4d6f8c', 2); }
  }
  S.pages.forEach((p, i) => {
    const f = flight(S, p), k = (t - p) / f; if (k <= 0 || k >= 1) return;
    const top = -143 - i * th, peak = Math.min(-300, top - 60) - rnd(i + 5) * 45;
    const x = lerp(118, pileX, k), y = (1 - k) * (1 - k) * -155 + 2 * k * (1 - k) * (2 * peak + 230) + k * k * top;
    sheet(x, Math.max(y, -FLOOR + 34), (rnd(i) - 0.5) * 2.4 * Math.sin(k * Math.PI) + k * TAU * (i % 2 ? 1 : 0) * (r > 14 ? 1 : 0), lerp(0.75, 1, Math.sin(k * Math.PI)), 3, true);
  });

  // arms: at speed, several exposures blur together
  const shoulder = [56, -190 + bob];
  if (far) {
    const n = r > 14 ? 4 : 1;
    for (let i = 0; i < n; i++) {
      const k = r > 14 ? (t * 9 + i / n) % 1 : clamp((fk - 0.7) / 0.3), x = lerp(185, 168, Math.sin(k * Math.PI));
      c.globalAlpha = n > 1 ? 0.4 : 1;
      const hx = Math.min(x, 172), hy = -196 - Math.sin(k * Math.PI) * 22;
      const [ex, ey] = elbow(52, -200 + bob, hx, hy, 68, 72, -1);
      tube([[52, -200 + bob], [ex, ey], [hx, hy]], 9, TIN.shade); disc(hx, hy, 7, TIN.body, INK, 2.5);
    }
    c.globalAlpha = 1;
  }
  if (r < 7) {
    const p = hold || penAt(t), q = [lerp(p[0], 100, done), lerp(p[1], -205, done)];
    arm(shoulder[0], shoulder[1], q[0], q[1], TIN.shade, t > S.up - 0.1);
    if (done) for (let i = 0; i < 9; i++) {         // the pen is smoking
      const a = ((t * 0.9 + i / 9) % 1); c.globalAlpha = 0.5 * done * (1 - a);
      disc(q[0] + 8 + Math.sin(a * 7 + i) * 6 * a, q[1] + 10 - a * 95, 3 + a * 9, '#e8e2d6', null);
    }
    c.globalAlpha = 1;
  } else {
    const n = Math.round(lerp(4, 10, fast)), shutter = lerp(0.02, 0.05, fast);
    for (let i = n - 1; i >= 0; i--) {
      const p = penAt(t - i / n * shutter), wild = fast * fast * 13;
      c.globalAlpha = i ? 0.24 : 0.6;
      arm(shoulder[0], shoulder[1], p[0] + (rnd(i + Math.floor(t * 60)) - 0.5) * wild, p[1] - rnd(i * 3 + Math.floor(t * 60)) * wild * 1.6, TIN.shade, true);
    }
    c.globalAlpha = 1;
    // speed marks, and steam from the ear wheel
    const m = seg(fast, 0.75, 1);
    for (let i = 0; i < 9; i++) {
      const a = -2.7 + i * 0.29 + rnd(Math.floor(t * 24) + i) * 0.12, r0 = 46 + rnd(Math.floor(t * 24) * 3 + i) * 12;
      c.globalAlpha = m * 0.8; line([[118 + Math.cos(a) * r0, -165 + Math.sin(a) * r0 * 0.9], [118 + Math.cos(a) * (r0 + 17), -165 + Math.sin(a) * (r0 + 17) * 0.9]], '#fff3cf', 3);
    }
    for (let i = 0; i < 12; i++) {
      const a = (t * 1.6 + i / 12) % 1; c.globalAlpha = m * 0.55 * (1 - a);
      disc(-56 - a * 75, -272 - a * 42 + Math.sin(i * 5) * 9 * a, 4 + a * 14, '#f1ece0', null);
    }
    c.globalAlpha = 1;
  }
  c.restore();
  if (lamp < 1 && S.i > 0) {                        // unlit until its turn
    const a = 0.27 * (1 - lamp), g = c.createLinearGradient(X - 90, 0, X + 400, 0);
    g.addColorStop(0, 'rgba(24,14,34,0)'); g.addColorStop(0.12, `rgba(24,14,34,${a})`); g.addColorStop(0.82, `rgba(24,14,34,${a})`); g.addColorStop(1, 'rgba(24,14,34,0)');
    c.fillStyle = g; c.fillRect(X - 90, 0, 490, VH);
  }
}
function helper(t) {                                // the volunteer: where they are and what they hold
  const A = WAKING[0], B = WAKING[1], stand = 187;
  const x = lerp(lerp(-340, A.x - stand, seg(t, V.walk, A.arrive)), B.x - stand, seg(t, V.leave1, B.arrive - 0.2)) + (VW + 420 - B.x) * Math.pow(clamp((t - V.leave2) / (V.gone - V.leave2)), 1.25);
  if (t >= V.gone) return;
  const second = t > A.click + 1, S = second ? B : A, grab = V.leave1 - 0.1;
  const goal = lift => headPoint(S.x, asleep.tilt, 0, -50, -86 + SINK - lift - 28);
  const carry = [x + 128, 118], bag = [x + 12, 211];
  let hand, cargo = null;
  if (t < S.arrive && (!second || t >= grab)) {     // on the way, cartridge in hand
    const from = second ? seg(t, grab, grab + 0.7) : 1, k = seg(t, S.arrive - 0.6, S.arrive), g = goal(LIFT);
    hand = [lerp(lerp(bag[0], carry[0], from), g[0], k), lerp(lerp(bag[1], carry[1], from), g[1], k), 1];
    cargo = () => { c.save(); c.translate(hand[0], hand[1]); c.rotate(asleep.tilt * k); c.translate(50, 28); cartridge(0, S.brand); c.restore(); };
  } else if (t >= S.arrive && t < S.click) hand = [...goal(cartLift(S, t)), 1];
  else {
    const k = seg(t, S.click + 0.15, S.click + 0.8), g = goal(0), to = second ? [x + 98, 221] : bag;
    hand = [lerp(g[0], to[0], k), lerp(g[1], to[1], k), k < 0.15];
    if (second && t < grab) hand = [...bag, 0];
  }
  const ramp = (a, b) => seg(t, a, a + 0.25) * (1 - seg(t, b - 0.35, b));
  volunteer(x, hand, x / 34, ramp(V.walk, A.arrive) + ramp(V.leave1, B.arrive - 0.2) + seg(t, V.leave2, V.leave2 + 0.3), t < grab, cargo);
}
function click(S, t) {
  const k = (t - S.click) / 0.4; if (k <= 0 || k >= 1) return;
  for (let i = 0; i < 7; i++) {
    const a = -2.75 + i * 0.4, [hx, hy] = headPoint(S.x, asleep.tilt, 0, 0, -90), q = 62 + k * 22;
    c.globalAlpha = 1 - k; line([[hx + Math.cos(a) * q, hy + Math.sin(a) * q], [hx + Math.cos(a) * (q + 14), hy + Math.sin(a) * (q + 14)]], '#fff3cf', 4);
  }
  c.globalAlpha = 1;
}
function action(t) {                                // the volunteer works in front of a robot, but walks behind the desks
  if (t >= V.leave2) helper(t);
  station(WAKING[1], t);
  if (t >= V.leave1 && t < V.leave2) helper(t);
  station(WAKING[0], t);
  if (t < V.leave1) helper(t);
  for (const S of WAKING) click(S, t);
}

// --- canvas plumbing: the library and the sleeping robots are drawn once
let still = null, sleepers = null, scale = 1, now = 0;
function build() {
  const box = cv.getBoundingClientRect(); if (!box.width) return;
  const dpr = Math.min(2, devicePixelRatio || 1);
  cv.width = Math.round(box.width * dpr); cv.height = Math.round(box.height * dpr);
  scale = cv.height / VH;
  const layer = () => { const k = document.createElement('canvas'); k.width = Math.ceil(VW * scale); k.height = cv.height; c = k.getContext('2d'); c.setTransform(scale, 0, 0, scale, 0, 0); return k; };
  const dim = () => { const g = c.createLinearGradient(985, 0, 1090, 0); g.addColorStop(0, 'rgba(24,14,34,0)'); g.addColorStop(1, 'rgba(24,14,34,.27)'); c.fillStyle = g; c.fillRect(985, 0, VW, VH); };
  still = layer(); library(); dim();
  sleepers = layer();
  ROW.forEach((x, i) => {
    if (i < WAKING.length) return;
    lampShade(x + 125, 0);
    c.save(); c.translate(x, FLOOR);
    c.fillStyle = 'rgba(20,10,10,.35)'; c.beginPath(); c.ellipse(95, 1, 160, 9, 0, 0, TAU); c.fill();
    robot(SERIALS[i], {...asleep, tilt: 0.1 + rnd(i) * 0.09});
    if (i % 2) cobweb(-7, -98, -0.9);
    desk(228); openBook(168, -146, 1, 0, 0);
    arm(56, -190, 92, -147, TIN.shade, false);
    c.restore();
  });
  c.globalCompositeOperation = 'source-atop'; dim();
  c = main;
}
function draw(t) {
  if (!still) return;
  // a narrow frame shows one robot, and follows the volunteer to the second
  const spare = VW - cv.width / scale, pan = Math.round(Math.min(Math.max(0, spare), 415 * seg(t, V.leave1 + 0.3, WAKING[1].arrive + 0.2)) * scale) * (spare > 300 ? 1 : 0);
  c = main; c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.drawImage(still, -pan, 0);
  c.setTransform(scale, 0, 0, scale, -pan, 0); action(t);
  c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(sleepers, -pan, 0);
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
cv.theon = {play, pause, seek(t) { pause(); now = clamp(t, 0, END); draw(now); label(); }, get time() { return now; }, duration: END};
let fresh = true;                                   // a still with reduced motion starts over when played
if (btn) btn.addEventListener('click', () => { if (reduce && fresh) now = 0; fresh = false; playing ? pause() : play(); });

Promise.all([`500 24px ${SERIF}`, `500 21px ${MONO}`].map(f => document.fonts.load(f, 'Theon 0'))).catch(() => {}).then(() => {
  now = reduce ? STILL : 0;
  build(); draw(now); label();
  new ResizeObserver(() => { build(); draw(now); }).observe(cv);
  if (reduce) return;
  const seen = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { seen.disconnect(); if (fresh) { fresh = false; play(); } } }, {threshold: 0.6});
  seen.observe(cv);
});
})();
