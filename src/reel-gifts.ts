// Christmas presents dropped onto homes in scripted reels (setScript gifts). Same flat style as the
// city: two faces and a top, a ribbon, a soft ground shadow. Pure functions of the frame time.

const WRAP = [
  { top: '#e8604f', l: '#d9473a', r: '#b5382d', ribbon: '#ffd98a' },
  { top: '#5fb57a', l: '#3f9a5d', r: '#2f7d49', ribbon: '#fff4da' },
  { top: '#ffd98a', l: '#f2c14e', r: '#d29d2f', ribbon: '#d9473a' },
  { top: '#7fa9dd', l: '#4f86c6', r: '#3c6ba5', ribbon: '#ffffff' },
];
const FALL = 0.55;

/** Seconds since the drop → height above the ground in present-sizes (falls, then two small bounces). */
function drop(s: number): number {
  if (s < FALL) { const u = s / FALL; return 9 * (1 - u * u); }
  const b = s - FALL;
  if (b < 0.26) return 1.1 * Math.sin((Math.PI * b) / 0.26);
  if (b < 0.42) return 0.35 * Math.sin((Math.PI * (b - 0.26)) / 0.16);
  return 0;
}

/** Draw present `k` (its look and its spot) at ground point (sx, sy), `size` px wide, `s` seconds after it was dropped. */
export function drawGift(ctx: CanvasRenderingContext2D, sx: number, sy: number, size: number, s: number, k: number) {
  if (s < 0) return;
  const c = WRAP[k % WRAP.length], h = drop(s) * size, a = Math.min(1, s / 0.08);
  const w = size / 2, d = size / 4, H = size * 0.72;
  ctx.save();
  ctx.globalAlpha = a;
  // shadow tightens as it lands
  const near = 1 - Math.min(1, h / (9 * size));
  ctx.fillStyle = `rgba(8,12,28,${0.12 + 0.26 * near})`;
  ctx.beginPath();
  ctx.ellipse(sx, sy, w * (0.6 + 0.6 * near), d * (0.6 + 0.6 * near), 0, 0, Math.PI * 2);
  ctx.fill();
  // squash on the landing frame
  const sq = s >= FALL && s < FALL + 0.1 ? 1 - 0.22 * Math.sin((Math.PI * (s - FALL)) / 0.1) : 1;
  ctx.translate(sx, sy - h);
  ctx.scale(1 / Math.sqrt(sq), sq);
  const face = (pts: number[], fill: string) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
    ctx.closePath();
    ctx.fill();
  };
  face([-w, 0, 0, d, 0, d - H, -w, -H], c.l);
  face([w, 0, 0, d, 0, d - H, w, -H], c.r);
  face([-w, -H, 0, d - H, w, -H, 0, -d - H], c.top);
  // ribbon down both faces and over the top, then a bow
  const rb = 0.16;
  face([-w * (0.5 + rb), d * (0.5 - rb), -w * (0.5 - rb), d * (0.5 + rb), -w * (0.5 - rb), d * (0.5 + rb) - H, -w * (0.5 + rb), d * (0.5 - rb) - H], c.ribbon);
  face([w * (0.5 + rb), d * (0.5 - rb), w * (0.5 - rb), d * (0.5 + rb), w * (0.5 - rb), d * (0.5 + rb) - H, w * (0.5 + rb), d * (0.5 - rb) - H], c.ribbon);
  face([-w * (0.5 + rb), d * (0.5 - rb) - H, -w * (0.5 - rb), d * (0.5 + rb) - H, w * (0.5 + rb), -d * (0.5 - rb) - H, w * (0.5 - rb), -d * (0.5 + rb) - H], c.ribbon);
  face([w * (0.5 + rb), d * (0.5 - rb) - H, w * (0.5 - rb), d * (0.5 + rb) - H, -w * (0.5 + rb), -d * (0.5 - rb) - H, -w * (0.5 - rb), -d * (0.5 + rb) - H], c.ribbon);
  ctx.fillStyle = c.ribbon;
  for (const m of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(m * size * 0.15, -H - size * 0.1, size * 0.17, size * 0.1, m * -0.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// ── the stolen tree: what's left on the square (stump, needles), hoofprints leading off, a golden bell ──
const fade = (t: number, from: number | undefined) => (from === undefined ? 0 : Math.max(0, Math.min(1, (t - from) / 0.5)));

/** Draw the clues around the empty spot at ground point (sx, sy); `k` is the camera zoom. */
export function drawClues(ctx: CanvasRenderingContext2D, sx: number, sy: number, k0: number, t: number, c: { stump?: number; hooves?: number; bell?: number }) {
  const k = k0 * 1.4; // a touch bigger than life, so each clue reads on a phone
  const s = fade(t, c.stump), h = fade(t, c.hooves), b = fade(t, c.bell);
  if (s > 0) {
    ctx.globalAlpha = s;
    // a disc of flattened snow and dark needles where the tree stood
    ctx.fillStyle = 'rgba(235,240,250,0.85)';
    ctx.beginPath(); ctx.ellipse(sx, sy + 2 * k, 34 * k, 16 * k, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(40,70,52,0.85)';
    for (let i = 0; i < 26; i++) {
      const a = i * 2.39, r = (8 + ((i * 37) % 23)) * k;
      ctx.save(); ctx.translate(sx + Math.cos(a) * r, sy + 2 * k + Math.sin(a) * r * 0.45); ctx.rotate(a * 1.7);
      ctx.fillRect(-2.4 * k, -0.45 * k, 4.8 * k, 0.9 * k); ctx.restore();
    }
    // the stump
    ctx.fillStyle = '#7a4f2e';
    ctx.beginPath(); ctx.ellipse(sx, sy - 1 * k, 7 * k, 3.2 * k, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillRect(sx - 7 * k, sy - 6 * k, 14 * k, 5 * k);
    ctx.fillStyle = '#c99a63';
    ctx.beginPath(); ctx.ellipse(sx, sy - 6 * k, 7 * k, 3.2 * k, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#a3774a'; ctx.lineWidth = 0.7 * k;
    ctx.beginPath(); ctx.ellipse(sx, sy - 6 * k, 4 * k, 1.8 * k, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = 1;
  }
  if (h > 0) {
    // two lines of hoofprints heading up and off the square, appearing one pair at a time
    const n = 7, shown = Math.ceil(h * n * 2) / 2;
    ctx.fillStyle = 'rgba(38,44,66,0.9)';
    for (let i = 0; i < Math.min(n, shown * 1.0); i++) {
      const d = 30 + i * 17;
      for (const side of [-1, 1]) {
        const x = sx + (d + side * 3) * k * 0.9, y = sy - d * k * 0.45 + side * 4 * k + (i % 2) * 2 * k;
        for (const half of [-1, 1]) { ctx.beginPath(); ctx.ellipse(x + half * 2.2 * k, y, 1.9 * k, 3.0 * k, half * 0.3, 0, Math.PI * 2); ctx.fill(); }
      }
    }
  }
  if (b > 0) {
    // a golden sleigh bell in the snow, catching the light
    const x = sx - 20 * k, y = sy + 9 * k, r = 6.5 * k;
    ctx.globalAlpha = b;
    ctx.fillStyle = 'rgba(255,214,120,0.35)';
    ctx.beginPath(); ctx.arc(x, y - r * 0.4, r * (2.4 + 0.4 * Math.sin(t * 5)), 0, Math.PI * 2); ctx.fill();
    const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.75, r * 0.1, x, y - r * 0.4, r);
    g.addColorStop(0, '#fff3c4'); g.addColorStop(0.5, '#f2c14e'); g.addColorStop(1, '#a87618');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y - r * 0.4, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#5a3d10';
    ctx.fillRect(x - r * 0.6, y - r * 0.32, r * 1.2, r * 0.18);
    ctx.beginPath(); ctx.arc(x, y + r * 0.25, r * 0.16, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#d9473a';
    ctx.fillRect(x - r * 0.18, y - r * 1.65, r * 0.36, r * 0.4);
    ctx.globalAlpha = 1;
  }
}
