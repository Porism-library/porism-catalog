/* Theon, the robot who works for Porism, and the library it works in: drawing code shared by the
   animations (the *-anim.js files). Load this script once, before them. Every function draws into
   the canvas context last given to `Theon.on(ctx)`. */
window.Theon = (() => {
let c = null, mirrored = false;                 // drawing target; mirrored: the scene is flipped, so keep lettering readable
const VW = 1700, VH = 480, FLOOR = 452;         // the library, in scene units
const SINK = 20;                                // how deep a cartridge sits in the head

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
  c.font = font; c.fillStyle = fill; c.textAlign = align; c.textBaseline = 'middle';
  if (!mirrored) { c.fillText(s, x, y); return; }
  c.save(); c.translate(x, y); c.scale(-1, 1); c.fillText(s, 0, 0); c.restore();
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

// --- the robot. Origin: floor under the stool.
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
// o: wake 0..1, tilt, bob, spin, rpm 0..1, look [x,y], lid, cart (null or height above seat), far, head (draws on the head)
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
  if (o.head) o.head();
  c.restore();
  if (o.arms) o.arms();
  c.restore();
}
// --- one at a time
// Say whether an animation is playing; the others wait for it.
function mark(cv, on) {
  if (on === 'playing' in cv.dataset) return;
  if (on) cv.dataset.playing = ''; else { delete cv.dataset.playing; cv.dispatchEvent(new Event('ended')); }
}
// Start an animation once most of it is in view, but not while another (or the wordmark) is playing on the same
// screen: two at once is distracting. It then starts when that one ends, is paused or scrolls away.
function autoplay(cv, start) {
  const inView = (el, part) => { const r = el.getBoundingClientRect(); return r.height > 0 && Math.min(r.bottom, innerHeight) - Math.max(r.top, 0) >= part * r.height; };
  const check = () => {
    if (!inView(cv, 0.6) || [...document.querySelectorAll('canvas[data-playing]')].some(o => o !== cv && inView(o, 0.25))) return;
    seen.disconnect(); removeEventListener('scroll', check); document.removeEventListener('ended', check, true); start();
  };
  const seen = new IntersectionObserver(check, {threshold: [0, 0.6, 0.65]});
  seen.observe(cv); addEventListener('scroll', check, {passive: true}); document.addEventListener('ended', check, true);
}
return {
  mark, autoplay, VW, VH, FLOOR, SINK, TAU, clamp, lerp, seg, rnd, INK, TIN, BLUE, MONO, SERIF, SANS, rr, poly, disc, line, text, tube, elbow, library, lampShade, lightCone, arm, cartridge, robot,
  on(ctx, flip = false) { c = ctx; mirrored = flip; return ctx; }
};
})();
