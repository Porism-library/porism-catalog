/* Animated Porism wordmark for the landing page.
   A bad scan of the word becomes raw OCR text, then crisp type, and a final pass
   flashes PreTeXt source inside the letters. Plays once on load; with reduced
   motion it shows the finished wordmark. Draws into <canvas id="porism-logo">. */
(() => {
const cv = document.getElementById('porism-logo');
if (!cv || !cv.getContext) return;
const ctx = cv.getContext('2d');
cv.closest('.logo')?.classList.add('logo-on');

const WORD = 'Porism', OCR = 'Porisrn';
const SERIF = '500 {s}px "EB Garamond", "Iowan Old Style", Palatino, Georgia, serif';
const MONO = '400 {s}px "IBM Plex Mono", ui-monospace, Menlo, monospace';
const font = (f, s) => f.replace('{s}', s.toFixed(2));

// timeline, seconds
const T = {hold0: 0.8, wave: 0.85, gap: 0.3, pause: 1.0, wave3: 2.3};
const W1 = T.hold0, W2 = W1 + T.wave + T.gap, W3 = W2 + T.wave + T.pause, TOTAL = W3 + T.wave3;

let W = 0, H = 0, dpr = 1, layers = null, colors = null;

const CODE = [
  '<pretext xml:lang="en-US">', '<book xml:id="porism">', '<title>Porism</title>',
  '<chapter xml:id="orders">', '<p>A <term>porism</term> is a corollary.</p>',
  '<theorem><statement><p>', '<m>\\lim_{n\\to\\infty} f(n)/g(n) = 0</m>', '</p></statement></theorem>',
  '<me>\\sum_{k=1}^{\\infty}\\frac{1}{k^2}=\\frac{\\pi^2}{6}</me>', '<figure><image/></figure>',
  '</chapter></book></pretext>'
];

function readColors() {
  // resolve the site's colour variables through a probe element
  const probe = document.createElement('span');
  document.body.appendChild(probe);
  const res = {};
  for (const k of ['ink', 'muted', 'accent', 'paper']) { probe.style.color = `var(--${k})`; res[k] = getComputedStyle(probe).color; }
  probe.remove();
  res.bg = res.paper;
  res.soft = res.bg.replace('rgb(', 'rgba(').replace(')', ', 0.72)');
  return res;
}

function mk() {
  const c = document.createElement('canvas');
  c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
  const x = c.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0);
  return [c, x];
}

// fit a string to the box; returns size
function fitSize(x, f, str, maxW, maxH) {
  x.font = font(f, 100);
  const w = x.measureText(str).width;
  return Math.min(100 * maxW / w, maxH);
}

// --- value noise for the scan
function hash(x, y) { let h = x * 374761393 + y * 668265263; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; }
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const s = t => t * t * (3 - 2 * t);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * s(xf) + (c - a) * s(yf) + (a - b - c + d) * s(xf) * s(yf);
}
const fbm = (x, y) => 0.55 * vnoise(x, y) + 0.3 * vnoise(x * 2.1, y * 2.1) + 0.15 * vnoise(x * 4.3, y * 4.3);

function buildScan(serifSize) {
  const px = Math.max(2, H / 62);               // size of one scan pixel, css px
  const lw = Math.ceil(W / px), lh = Math.ceil(H / px);
  const lc = document.createElement('canvas'); lc.width = lw; lc.height = lh;
  const lx = lc.getContext('2d', {willReadFrequently: true});
  lx.fillStyle = '#000';
  lx.font = font(SERIF, serifSize / px * 1.02);
  lx.textAlign = 'center'; lx.textBaseline = 'alphabetic';
  lx.save(); lx.translate(lw / 2, lh * 0.68); lx.rotate(-0.03); lx.transform(1, 0, -0.04, 1, 0, 0); lx.fillText(WORD, 0, 0); lx.restore();
  const src = lx.getImageData(0, 0, lw, lh);
  // faint mirrored bleed-through from the back of the page
  lx.clearRect(0, 0, lw, lh);
  lx.save(); lx.translate(lw / 2, lh * 0.6); lx.scale(-1, 1); lx.rotate(0.02);
  lx.font = font(SERIF, serifSize / px * 0.5); lx.fillText('THEOREM  IV', 0, 0); lx.restore();
  const ghost = lx.getImageData(0, 0, lw, lh).data;
  // box blur alpha (ink bleed)
  const a = new Float32Array(lw * lh);
  for (let i = 0; i < a.length; i++) a[i] = src.data[i * 4 + 3] / 255;
  const b = new Float32Array(a.length);
  for (let y = 0; y < lh; y++) for (let x = 0; x < lw; x++) {
    let s = 0, n = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= lw || Y >= lh) continue;
      s += a[Y * lw + X]; n++;
    }
    b[y * lw + x] = s / n;
  }
  const out = lx.createImageData(lw, lh), d = out.data;
  for (let y = 0; y < lh; y++) {
    const rowJit = (hash(7, y) - 0.5) * 0.12;     // scanner banding
    for (let x = 0; x < lw; x++) {
      const i = y * lw + x, n = fbm(x / 6, y / 6), r = hash(x, y + 999);
      // paper
      const gutter = Math.max(0, (x / lw - 0.82) / 0.18);
      const edge = Math.max(0, 1 - y / (lh * 0.12)) * 0.25;
      let tone = 0.9 - ghost[i * 4 + 3] / 255 * 0.07 - (n - 0.5) * 0.12 - gutter * gutter * 0.38 - edge + rowJit * 0.15 - r * 0.03;
      let pr = 236 * tone + 8, pg = 228 * tone + 6, pb = 205 * tone;
      // ink: blurred glyph + noise, thresholded, so strokes break and blob
      const n2 = vnoise(x / 2.2, y / 2.2);
      const v = b[i] + (n - 0.5) * 0.9 + (n2 - 0.5) * 0.45 + (r - 0.5) * 0.3 + rowJit;
      let ink = v > 0.58 ? 1 : v > 0.47 ? 0.55 : 0;
      if (r > 0.994) ink = 0.8;                                  // speckles
      if (hash(x * 3, 5) > 0.992 && r > 0.3) ink = Math.max(ink, 0.35); // vertical streaks
      const k = 0.18 + n * 0.2;
      d[i * 4] = pr * (1 - ink) + 40 * k * ink;
      d[i * 4 + 1] = pg * (1 - ink) + 36 * k * ink;
      d[i * 4 + 2] = pb * (1 - ink) + 30 * k * ink;
      d[i * 4 + 3] = 255;
    }
  }
  lx.putImageData(out, 0, 0);
  const [c, x] = mk();
  x.imageSmoothingEnabled = false;
  // rounded paper patch so the scan sits like a clipping
  const r = Math.min(W, H) * 0.04;
  x.save(); x.beginPath(); x.roundRect(0, 0, W, H, r); x.clip();
  x.drawImage(lc, 0, 0, lw * px, lh * px);
  x.restore();
  return c;
}

function buildLayers() {
  const rect = cv.getBoundingClientRect();
  W = rect.width; H = rect.height; dpr = Math.min(3, window.devicePixelRatio || 1);
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  colors = readColors();

  const serifSize = fitSize(ctx, SERIF, WORD, W * 0.8, H * 1.05);
  const base = H * 0.7;

  // stage 1: OCR text
  // each OCR glyph sits centred on the serif glyph it stands for; "rn" splits the m
  const [ocr, ox] = mk();
  ox.font = font(SERIF, serifSize);
  const total = ox.measureText(WORD).width, left = W / 2 - total / 2;
  const xs = [...WORD].map((_, i) => left + ox.measureText(WORD.slice(0, i)).width);
  const ws = [...WORD].map(c => ox.measureText(c).width);
  const serifX = ox.measureText('x').actualBoundingBoxAscent;
  ox.font = font(MONO, 100);
  const monoSize = 100 * serifX / ox.measureText('x').actualBoundingBoxAscent * 1.02;
  ox.font = font(MONO, monoSize); ox.fillStyle = colors.muted; ox.textAlign = 'center';
  const adv = ox.measureText('n').width;
  const F = 1.16;                               // OCR line runs a bit wider than the type
  const put = (c, cx, room) => {
    const k = Math.min(1, room * F * 0.95 / adv);   // squeeze a mono glyph into its (widened) slot
    ox.save(); ox.translate(W / 2 + (cx - W / 2) * F, base); ox.scale(k, 1); ox.fillText(c, 0, 0); ox.restore();
  };
  [...WORD].forEach((c, i) => {
    if (c === 'm') { put('r', xs[i] + ws[i] * 0.25, ws[i] * 0.5); put('n', xs[i] + ws[i] * 0.73, ws[i] * 0.5); }
    else put(c, xs[i] + ws[i] * (c === 'P' ? 0.6 : 0.5), ws[i]);
  });

  // stage 2: crisp type
  const [type, tx] = mk();
  tx.font = font(SERIF, serifSize); tx.fillStyle = colors.ink; tx.textAlign = 'center';
  tx.fillText(WORD, W / 2, base);

  // code inside letters
  const [code, cx] = mk();
  const cs = Math.max(6, H / 24);
  cx.font = font(MONO.replace('400', '500'), cs); cx.textBaseline = 'top';
  for (let row = 0, y = -cs * 0.3; y < H; row++, y += cs * 1.18) {
    let x = -((row * 37) % 23) * cs * 0.6, i = (row * 53) % CODE.length;
    let s = '';
    while (cx.measureText(s).width < W + cs * 20) s += CODE[i++ % CODE.length] + '  ';
    for (const tok of s.split(/(<[^>]+>)/)) {
      if (!tok) continue;
      cx.fillStyle = tok[0] === '<' ? colors.bg : colors.soft;
      cx.fillText(tok, x, y);
      x += cx.measureText(tok).width;
    }
  }
  cx.globalCompositeOperation = 'destination-in';
  cx.font = font(SERIF, serifSize); cx.textAlign = 'center'; cx.textBaseline = 'alphabetic';
  cx.fillStyle = '#000'; cx.fillText(WORD, W / 2, base);
  cx.globalCompositeOperation = 'destination-over';
  cx.fillStyle = colors.accent; cx.fillText(WORD, W / 2, base);
  cx.globalAlpha = 1; cx.globalCompositeOperation = 'source-over';

  const [mask, mx] = mk(), [tmpA, ax] = mk(), [tmpB, bx] = mk();
  layers = {scan: buildScan(serifSize), ocr, type, code, mask, mx, tmpA, ax, tmpB, bx};
}

// --- sweep geometry: a straight diagonal edge
const FADE_IN = () => W * 0.12, HOLD = () => W * 0.08, FADE_OUT = () => W * 0.35;
function frontX(y, p, tail) {
  const S = H * 0.32, m = S + H * 0.05, x0 = -m, x1 = W + m + tail;
  return x0 + p * (x1 - x0) + (0.5 - y / H) * 2 * S;
}
function frontPath(p, tail, left) {
  const path = new Path2D(), step = 4;
  path.moveTo(left ? -20 : W + 20, -20);
  for (let y = -20; y <= H + 20; y += step) path.lineTo(frontX(y, p, tail), y);
  path.lineTo(left ? -20 : W + 20, H + 20);
  path.closePath();
  return path;
}
function edge(p, tail) {
  const path = new Path2D();
  for (let y = -10; y <= H + 10; y += 4) { const x = frontX(y, p, tail); y < -9 ? path.moveTo(x, y) : path.lineTo(x, y); }
  ctx.save();
  ctx.strokeStyle = colors.ink; ctx.globalAlpha = 0.55; ctx.lineWidth = Math.max(1, H * 0.006);
  ctx.stroke(path);
  ctx.restore();
}
const ease = t => t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
const easeLin = t => 0.45 * t + 0.55 * ease(t);

function draw(t) {
  if (!layers) return;
  const L = layers;
  ctx.clearRect(0, 0, W, H);
  const full = l => ctx.drawImage(l, 0, 0, W, H);
  const sweep = (from, to, p) => {
    ctx.save(); ctx.clip(frontPath(p, 0, false)); full(from); ctx.restore();
    ctx.save(); ctx.clip(frontPath(p, 0, true)); full(to); ctx.restore();
    edge(p, 0);
  };
  if (t < W1) { full(L.scan); }
  else if (t < W1 + T.wave) { sweep(L.scan, L.ocr, easeLin((t - W1) / T.wave)); }
  else if (t < W2) { full(L.ocr); }
  else if (t < W2 + T.wave) { sweep(L.ocr, L.type, easeLin((t - W2) / T.wave)); }
  else if (t < W3) { full(L.type); }
  else if (t < TOTAL) {
    const p = easeLin((t - W3) / T.wave3);
    const fi = FADE_IN(), ho = HOLD(), fo = FADE_OUT(), tail = fi + ho + fo;
    // mask: alpha = code strength behind the front
    const {mx, ax, bx} = L;
    mx.clearRect(0, 0, W, H);
    for (let y = 0; y < H; y += 3) {
      const fx = frontX(y + 1.5, p, tail), x0 = fx - tail;
      const g = mx.createLinearGradient(x0, 0, fx, 0);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(fo / tail, 'rgba(0,0,0,1)');
      g.addColorStop((fo + ho) / tail, 'rgba(0,0,0,1)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      mx.fillStyle = g; mx.fillRect(x0, y, tail, 3);
    }
    // dimmed type
    ax.clearRect(0, 0, W, H); ax.drawImage(L.type, 0, 0, W, H);
    ax.globalCompositeOperation = 'destination-out'; ax.globalAlpha = 1;
    ax.drawImage(L.mask, 0, 0, W, H);
    ax.globalCompositeOperation = 'source-over'; ax.globalAlpha = 1;
    // code shown through mask
    bx.clearRect(0, 0, W, H); bx.drawImage(L.code, 0, 0, W, H);
    bx.globalCompositeOperation = 'destination-in'; bx.drawImage(L.mask, 0, 0, W, H);
    bx.globalCompositeOperation = 'source-over';
    full(L.tmpA); full(L.tmpB);   // no boundary line on the code pass
  }
  else full(L.type);
}

// --- playback: once, on page load
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
let start = 0, playing = false, now = TOTAL;
function frame(ts) {
  now = Math.min(TOTAL, (ts - start) / 1000);
  draw(now);
  if (now < TOTAL) requestAnimationFrame(frame); else { playing = false; delete cv.dataset.playing; cv.dispatchEvent(new Event('ended')); }
}

function rebuild() { buildLayers(); if (!playing) draw(now); }
const ro = new ResizeObserver(() => rebuild());
new MutationObserver(rebuild).observe(document.documentElement, {attributes: true, attributeFilter: ['data-theme']});
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', rebuild);

Promise.all([
  document.fonts.load(font(SERIF, 40), WORD),
  document.fonts.load(font(MONO, 40), OCR + '<>/')
]).catch(() => {}).then(() => {
  buildLayers();
  ro.observe(cv);
  if (reduce) { now = TOTAL; draw(TOTAL); }
  else { now = 0; playing = true; cv.dataset.playing = ''; start = performance.now(); requestAnimationFrame(frame); }
});
})();
