// More Christmas gifts to the town: the cricket ground, two shopping malls, the bus station and the
// Grand Prix circuit. Same iso conventions as gifts.ts: u runs to the lower right, v to the lower
// left; the +v (left) and +u (right) faces are the visible ones. z is in tile widths (64 px).
import { COLORS, alpha, mix, type SkyState } from '../theme';
import { box, fillPoly, glassColor, hash, material, projX, projY, wallMat, type Proj } from './iso';
import type { Obj } from './model';
import { drawLights, snowFace, snowMat, snowTop, xmasOn } from './xmas';
import { emit, faceL, faceR, flat, giftProj, glowDot, seg, signL, warm } from './gifts';
import { windowRow } from './services';

const TAU = Math.PI * 2;
const PI = Math.PI;
const ease = (f: number) => f * f * (3 - 2 * f);
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

interface Tone { top: string; l: string; r: string }
const gl = (sky: SkyState, lit: boolean, b = 0.8) => glassColor(sky, lit, b);
const tone = (c: string): Tone => ({ top: c, l: c, r: c });

/** A box turned by `ang` (heading in the u,v plane; 0 = along +u). Draws only the faces the camera sees. */
export function obox(
  ctx: CanvasRenderingContext2D, p: Proj, cu: number, cv: number, len: number, wid: number, ang: number,
  z0: number, z1: number, m: Tone, top = true,
): void {
  const fu = Math.cos(ang), fv = Math.sin(ang), su = -fv, sv = fu;
  const hl = len / 2, hw = wid / 2;
  const cs: [number, number][] = [[hl, hw], [hl, -hw], [-hl, -hw], [-hl, hw]].map(([a, b]) => [cu + fu * a + su * b, cv + fv * a + sv * b]);
  const ns: [number, number][] = [[fu, fv], [-su, -sv], [-fu, -fv], [su, sv]];
  for (let i = 0; i < 4; i++) {
    const [nu, nv] = ns[i];
    if (nu + nv <= 0.001) continue;
    const a = cs[i], b = cs[(i + 1) % 4];
    const pu = Math.max(nu, 0), pv = Math.max(nv, 0);
    fillPoly(ctx, p, [a[0], a[1], z0, b[0], b[1], z0, b[0], b[1], z1, a[0], a[1], z1], mix(m.l, m.r, pu / (pu + pv)));
  }
  if (top) fillPoly(ctx, p, cs.flatMap((c) => [c[0], c[1], z1]), m.top);
}

const softShadow = (ctx: CanvasRenderingContext2D, p: Proj, sky: SkyState, u0: number, u1: number, v0: number, v1: number, a = 0.16) =>
  flat(ctx, p, u0, u1, v0, v1, 0.003, alpha(sky.palette.edge, a));

// ── shared bits ──────────────────────────────────────────────────────────────

/** A pole with a lamp bank; glows at night and throws a cone of light towards (tu, tv). */
export function mast(ctx: CanvasRenderingContext2D, p: Proj, sky: SkyState, u: number, v: number, H: number, detail: number, tu: number, tv: number): void {
  const x = projX(p, u, v), y0 = projY(p, u, v, 0), y1 = projY(p, u, v, H);
  const pole = material(sky, '#8d96a2').base;
  ctx.beginPath();
  ctx.moveTo(x, y0);
  ctx.lineTo(x, y1);
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = pole;
  ctx.stroke();
  const hy = y1 - 2;
  ctx.fillStyle = material(sky, '#4a4f5e').base;
  ctx.fillRect(x - 6, hy - 5, 12, 7);
  const lit = sky.glow > 0.05;
  ctx.fillStyle = lit ? mix('#fff3c9', '#ffffff', 0.4) : mix('#d9d6cc', sky.palette.wall, 0.3);
  if (detail >= 1) for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) ctx.fillRect(x - 5 + c * 3.6, hy - 4 + r * 3, 2.6, 2);
  else ctx.fillRect(x - 5, hy - 4, 10, 5);
  if (!lit || detail < 1) return;
  const cx = projX(p, tu, tv), cy = projY(p, tu, tv, 0);
  const dx = cx - x, dy = cy - hy;
  const nl = Math.hypot(dx, dy) || 1;
  const nx = -dy / nl, ny = dx / nl;
  const g = ctx.createLinearGradient(x, hy, cx, cy);
  g.addColorStop(0, alpha('#fff6d6', 0.2 * sky.glow));
  g.addColorStop(1, alpha('#fff6d6', 0.02 * sky.glow));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(x, hy);
  ctx.lineTo(cx + nx * 34, cy + ny * 17);
  ctx.lineTo(cx - nx * 34, cy - ny * 17);
  ctx.closePath();
  ctx.fill();
  glowDot(ctx, x, hy - 1, detail >= 2 ? 22 : 15, '#fff3c9', 0.7 * sky.glow);
}

/** A round deciduous tree sprite. */
export function roundTree(ctx: CanvasRenderingContext2D, p: Proj, sky: SkyState, u: number, v: number, h: number, seed: number): void {
  const x = projX(p, u, v), y = projY(p, u, v, 0), H = h * 64;
  ctx.fillStyle = alpha(sky.palette.edge, 0.16);
  ctx.beginPath();
  ctx.ellipse(x + 2, y, H * 0.32, H * 0.14, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = material(sky, '#6b5239').base;
  ctx.fillRect(x - 1.2, y - H * 0.35, 2.4, H * 0.35);
  const c = material(sky, hash(seed, 1) < 0.5 ? '#4c8d4a' : '#5b9a4b');
  ctx.fillStyle = c.l;
  ctx.beginPath();
  ctx.arc(x, y - H * 0.62, H * 0.33, 0, TAU);
  ctx.fill();
  ctx.fillStyle = c.top;
  ctx.beginPath();
  ctx.arc(x + H * 0.06, y - H * 0.68, H * 0.24, 0, TAU);
  ctx.fill();
  if (xmasOn()) {
    ctx.fillStyle = alpha(snowMat(sky).top, 0.85);
    ctx.beginPath();
    ctx.ellipse(x + H * 0.03, y - H * 0.82, H * 0.2, H * 0.06, 0, 0, TAU);
    ctx.fill();
  }
}

const BULBS = ['#ff5d4f', '#ffd34f', '#6ad0ff', '#ff9de0', '#9eff7a'];
/** A fir tree sprite; decorated with baubles, a star and lights at Christmas. */
export function fir(ctx: CanvasRenderingContext2D, p: Proj, sky: SkyState, u: number, v: number, h: number, detail: number, seed: number): void {
  const x = projX(p, u, v), y = projY(p, u, v, 0), H = h * 64;
  const xm = xmasOn();
  ctx.fillStyle = alpha(sky.palette.edge, 0.18);
  ctx.beginPath();
  ctx.ellipse(x + 3, y, H * 0.3, H * 0.12, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = material(sky, '#6b4a30').base;
  ctx.fillRect(x - 2, y - H * 0.14, 4, H * 0.14);
  const gm = material(sky, '#2f6b43');
  const tiers = 4;
  for (let k = 0; k < tiers; k++) {
    const yb = y - H * (0.1 + 0.2 * k), w = H * 0.3 * (1 - 0.2 * k), hh = H * 0.34;
    ctx.fillStyle = gm.l;
    ctx.beginPath();
    ctx.moveTo(x - w, yb);
    ctx.lineTo(x, yb - hh);
    ctx.lineTo(x, yb);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = gm.r;
    ctx.beginPath();
    ctx.moveTo(x + w, yb);
    ctx.lineTo(x, yb - hh);
    ctx.lineTo(x, yb);
    ctx.closePath();
    ctx.fill();
    if (xm) {
      ctx.fillStyle = alpha(snowMat(sky).top, 0.9);
      ctx.beginPath();
      ctx.moveTo(x - w * 0.42, yb - hh * 0.58);
      ctx.lineTo(x, yb - hh);
      ctx.lineTo(x + w * 0.42, yb - hh * 0.58);
      ctx.lineTo(x, yb - hh * 0.5);
      ctx.closePath();
      ctx.fill();
    }
  }
  if (!xm || detail < 1) return;
  const n = detail >= 2 ? 26 : 14;
  for (let i = 0; i < n; i++) {
    const f = 0.08 + 0.8 * hash(seed, i, 3);
    const w = H * 0.3 * (1 - 0.8 * f) * 1.1;
    const bx = x + (hash(seed, i, 4) * 2 - 1) * w * 0.85, by = y - H * (0.1 + 0.8 * f) - hash(seed, i, 5) * H * 0.04;
    const col = BULBS[i % BULBS.length];
    ctx.fillStyle = emit(sky, col, 0.9);
    ctx.beginPath();
    ctx.arc(bx, by, detail >= 2 ? 1.5 : 1.2, 0, TAU);
    ctx.fill();
    if (sky.glow > 0.05 && detail >= 2) glowDot(ctx, bx, by, 5, col, 0.4 * sky.glow);
  }
  // star
  const sy = y - H * 0.98;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -PI / 2 + (i * PI) / 5, rr = i % 2 === 0 ? 4.2 : 1.8;
    ctx.lineTo(x + Math.cos(a) * rr, sy + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fillStyle = emit(sky, '#ffd84a', 1);
  ctx.fill();
  if (sky.glow > 0.05) glowDot(ctx, x, sy, 14, '#ffe27a', 0.55 * sky.glow);
}

/** A parked car, nose along `ang`. */
function car(ctx: CanvasRenderingContext2D, p: Proj, sky: SkyState, u: number, v: number, ang: number, color: string): void {
  const m = material(sky, color);
  obox(ctx, p, u, v, 0.34, 0.18, ang, 0.012, 0.085, m);
  const roof = material(sky, mix(color, '#ffffff', 0.25));
  const g = gl(sky, false);
  obox(ctx, p, u - Math.cos(ang) * 0.02, v - Math.sin(ang) * 0.02, 0.19, 0.16, ang, 0.085, 0.145, { top: roof.top, l: g, r: g });
}
const CAR_COLS = ['#c8463d', '#2f5f8f', '#e8e2d2', '#34303c', '#e0a53a', '#4b8a5c', '#8f9aa6', '#b7536f'];

/** Two rows of marked bays with a lane between; some are full. Cars point along v. */
function carPark(
  ctx: CanvasRenderingContext2D, p: Proj, sky: SkyState, u0: number, u1: number, vA: number, rows: number, seed: number, detail: number,
  skip?: (u: number, v: number) => boolean,
): void {
  const BW = 0.46, BL = 0.5, LANE = 0.5;
  const line = alpha(mix('#f2efe6', sky.palette.skyTop, 0.5 * sky.darkness), 0.75);
  const n = Math.floor((u1 - u0) / BW);
  const uA = u0 + ((u1 - u0) - n * BW) / 2;
  for (let r = 0; r < rows; r++) {
    const v0 = vA + r * (BL + LANE), v1 = v0 + BL;
    if (detail >= 1) {
      for (let i = 0; i <= n; i++) seg(ctx, p, [uA + i * BW, v0, 0.005], [uA + i * BW, v1, 0.005], line, 0.8);
      seg(ctx, p, [uA, v1, 0.005], [uA + n * BW, v1, 0.005], line, 0.8);
    }
    if (detail < 1) continue;
    for (let i = 0; i < n; i++) {
      const cu = uA + (i + 0.5) * BW, cv = v0 + BL / 2 + 0.02;
      if (hash(seed, i, r + 5) > 0.5 || (skip && skip(cu, cv))) continue;
      car(ctx, p, sky, cu, cv, hash(seed, i, r + 9) < 0.5 ? -PI / 2 : PI / 2, CAR_COLS[Math.floor(hash(seed, i, r + 13) * CAR_COLS.length)]);
    }
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// Kinsburg Cricket Ground
// ═══════════════════════════════════════════════════════════════════════════
const CK = { A: 4.5, B: 3.9, CY: -0.3 };
const PITCH = { U: 0.95, V: 0.15, W: 0.8 };

function ellipsePath(ctx: CanvasRenderingContext2D, p: Proj, cu: number, cv: number, a: number, b: number, n = 56): void {
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const t = (i / n) * TAU, u = cu + Math.cos(t) * a, v = cv + Math.sin(t) * b;
    const x = projX(p, u, v), y = projY(p, u, v, 0.008);
    if (i) ctx.lineTo(x, y);
    else ctx.moveTo(x, y);
  }
  ctx.closePath();
}

function crowdDots(ctx: CanvasRenderingContext2D, p: Proj, sky: SkyState, n: number, seed: number, at: (a: number, b: number) => [number, number, number]): void {
  const cols = ['#f1ece0', '#c8463d', '#2f5f8f', '#e0b13a', '#34303c', '#4b8a5c'];
  for (let k = 0; k < n; k++) {
    if (hash(seed, k, 1) < 0.2) continue;
    const [u, v, z] = at(hash(seed, k, 2), hash(seed, k, 3));
    ctx.fillStyle = material(sky, cols[Math.floor(hash(seed, k, 4) * cols.length)]).base;
    ctx.fillRect(projX(p, u, v) - 0.9, projY(p, u, v, z + 0.012) - 1.6, 1.8, 1.8);
  }
}

export function drawCricket(ctx: CanvasRenderingContext2D, o: Obj, sky: SkyState, detail: number): void {
  const p = giftProj(o);
  const pal = sky.palette;
  const xm = xmasOn();
  const white = wallMat(sky, '#f3efe4');
  const lineCol = mix('#f6f3ea', pal.skyTop, 0.45 * sky.darkness);

  mast(ctx, p, sky, -5.5, -5.5, 1.35, detail, 0, 0);
  mast(ctx, p, sky, 5.5, -5.5, 1.35, detail, 0, 0);

  // ── back stand (-v side): sloped seats in blue and gold sections
  {
    const u0 = -4.5, u1 = 4.5, vF = -4.6, vB = -5.9, zF = 0.04, zB = 0.46;
    const nSec = 6, sw = (u1 - u0) / nSec;
    for (let k = 0; k < nSec; k++) {
      const m = material(sky, k % 2 ? '#d9a52b' : '#3d6fa3');
      fillPoly(ctx, p, [u0 + sw * k, vF, zF, u0 + sw * (k + 1), vF, zF, u0 + sw * (k + 1), vB, zB, u0 + sw * k, vB, zB], mix(m.l, m.base, 0.4));
    }
    fillPoly(ctx, p, [u1, vF, 0, u1, vB, 0, u1, vB, zB, u1, vF, zF], white.r);
    fillPoly(ctx, p, [u0, vF, 0, u1, vF, 0, u1, vF, zF, u0, vF, zF], mix(white.l, white.dark, 0.4));
    if (detail >= 1) crowdDots(ctx, p, sky, 120, o.seed + 1, (a, b) => [u0 + 0.1 + a * (u1 - u0 - 0.2), vF + (vB - vF) * (0.1 + 0.8 * b), zF + (zB - zF) * (0.1 + 0.8 * b)]);
    // scoreboard on top of it
    const sbm = material(sky, '#2c3140');
    box(ctx, p, 1.2, 3.4, -5.98, -5.78, 0.46, 1.0, sbm.top, sbm.l, sbm.r);
    seg(ctx, p, [1.4, -5.85, 0], [1.4, -5.85, 0.46], sbm.dark, 1.4);
    seg(ctx, p, [3.2, -5.85, 0], [3.2, -5.85, 0.46], sbm.dark, 1.4);
    if (detail >= 1) {
      const amber = emit(sky, '#ffcf5a', 0.95);
      for (let r = 0; r < 2; r++) faceL(ctx, p, -5.77, 1.3 + 0.0, 3.3, 0.8 - r * 0.18, 0.86 - r * 0.18 + 0.06, alpha(amber, 0.12 + 0.2 * sky.glow));
      if (detail >= 2) {
        signL(ctx, p, 'KINSBURG 142/3', 2.3, -5.765, 0.86, 0.085, amber);
        signL(ctx, p, 'OVERS 28.4', 2.3, -5.765, 0.68, 0.085, amber);
      }
    }
  }
  // ── left stand (-u side)
  {
    const uF = -4.75, uB = -6.0, v0 = -4.2, v1 = 3.5, zF = 0.04, zB = 0.42;
    const nSec = 5, sw = (v1 - v0) / nSec;
    for (let k = 0; k < nSec; k++) {
      const m = material(sky, k % 2 ? '#d9a52b' : '#3d6fa3');
      fillPoly(ctx, p, [uF, v0 + sw * k, zF, uF, v0 + sw * (k + 1), zF, uB, v0 + sw * (k + 1), zB, uB, v0 + sw * k, zB], mix(m.r, m.base, 0.4));
    }
    fillPoly(ctx, p, [uB, v1, 0, uF, v1, 0, uF, v1, zF, uB, v1, zB], white.l);
    fillPoly(ctx, p, [uF, v0, 0, uF, v1, 0, uF, v1, zF, uF, v0, zF], mix(white.r, white.dark, 0.4));
    if (detail >= 1) crowdDots(ctx, p, sky, 80, o.seed + 2, (a, b) => [uF + (uB - uF) * (0.1 + 0.8 * b), v0 + 0.1 + a * (v1 - v0 - 0.2), zF + (zB - zF) * (0.1 + 0.8 * b)]);
  }

  // ── the field: lush outfield with mowing stripes and a rope
  const g1 = material(sky, '#4f9a45'), g2 = material(sky, '#5eac52');
  ellipsePath(ctx, p, 0, CK.CY, CK.A, CK.B);
  ctx.fillStyle = g1.base;
  ctx.fill();
  ctx.save();
  ellipsePath(ctx, p, 0, CK.CY, CK.A, CK.B);
  ctx.clip();
  const ns = 14, sw = (CK.A * 2 + 0.2) / ns;
  for (let k = 0; k < ns; k += 2) flat(ctx, p, -CK.A - 0.1 + sw * k, -CK.A - 0.1 + sw * (k + 1), CK.CY - CK.B - 0.1, CK.CY + CK.B + 0.1, 0.008, g2.base);
  ctx.restore();
  // the 30-yard ring, faint
  ellipsePath(ctx, p, 0, CK.CY, CK.A * 0.56, CK.B * 0.56);
  ctx.strokeStyle = alpha(lineCol, 0.28);
  ctx.lineWidth = 0.7;
  ctx.stroke();
  // boundary rope
  ellipsePath(ctx, p, 0, CK.CY, CK.A, CK.B);
  ctx.strokeStyle = alpha(lineCol, 0.95);
  ctx.lineWidth = 1.7;
  ctx.stroke();
  if (sky.glow > 0.05) {
    const cx = projX(p, 0, CK.CY), cy = projY(p, 0, CK.CY, 0.01);
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, 3.4 * 64);
    g.addColorStop(0, alpha('#fff6d6', 0.26 * sky.glow));
    g.addColorStop(1, alpha('#fff6d6', 0));
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, 0.5);
    ctx.translate(-cx, -cy);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, 3.4 * 64, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  // ── the pitch with creases and stumps at both ends
  const { U: PU, V: PV, W: PW } = PITCH;
  flat(ctx, p, -PU, PU, -PV, PV, 0.012, material(sky, '#d8c690').base);
  flat(ctx, p, -PU, PU, -PV * 0.55, PV * 0.55, 0.013, alpha(material(sky, '#e6d7a6').base, 0.7));
  for (const s of [-1, 1]) {
    seg(ctx, p, [s * (PW - 0.2), -PV - 0.05, 0.014], [s * (PW - 0.2), PV + 0.05, 0.014], lineCol, 0.8);
    seg(ctx, p, [s * PW, -0.06, 0.014], [s * PU, -0.06, 0.014], alpha(lineCol, 0.5), 0.5);
    for (const dv of [-0.032, 0, 0.032]) seg(ctx, p, [s * PW, dv, 0.012], [s * PW, dv, 0.085], '#f3eee0', 1.1);
    seg(ctx, p, [s * PW, -0.036, 0.087], [s * PW, 0.036, 0.087], '#e0b13a', 1.0);
  }

  // ── the pavilion: white clubhouse, balcony, pitched roof
  {
    const u0 = -2.0, u1 = 2.0, vF = 4.55, vB = 5.65;
    const wall = white;
    // forecourt step
    box(ctx, p, u0 - 0.1, u1 + 0.1, vF - 0.1, vB, 0, 0.04, material(sky, '#cfc8b8').top, material(sky, '#cfc8b8').l, material(sky, '#cfc8b8').r);
    // ground floor
    box(ctx, p, u0, u1, vF, vB, 0.04, 0.5, wall.top, wall.l, wall.r);
    if (detail >= 1) {
      windowRow(ctx, p, sky, 'l', vB + 0.001, u0 + 0.2, u1 - 0.2, 0.14, 0.38, 6, o.seed);
      windowRow(ctx, p, sky, 'r', u1 + 0.001, vF + 0.15, vB - 0.15, 0.14, 0.38, 3, o.seed + 2);
    }
    // balcony slab over the forecourt-facing front (the +v face is at vB)
    const bz = 0.5;
    box(ctx, p, u0 - 0.1, u1 + 0.1, vB, vB + 0.4, bz - 0.04, bz, material(sky, '#e9e4d6').top, material(sky, '#e9e4d6').l, material(sky, '#e9e4d6').r);
    // pillars under the balcony
    for (const uu of [u0 - 0.04, -0.7, 0.7, u1 + 0.04]) seg(ctx, p, [uu, vB + 0.34, 0.04], [uu, vB + 0.34, bz - 0.04], wall.dark, 1.6);
    // upper floor, set back a little
    const uu0 = u0 + 0.35, uu1 = u1 - 0.35, vv0 = vB - 0.6;
    box(ctx, p, uu0, uu1, vv0, vB - 0.05, bz, 0.86, wall.top, wall.l, wall.r);
    if (detail >= 1) {
      windowRow(ctx, p, sky, 'l', vB - 0.049, uu0 + 0.15, uu1 - 0.15, 0.58, 0.8, 5, o.seed + 5);
      windowRow(ctx, p, sky, 'r', uu1 + 0.001, vv0 + 0.1, vB - 0.15, 0.58, 0.8, 2, o.seed + 6);
    }
    // railing
    const rail = material(sky, '#ffffff').base;
    const rz = bz + 0.11;
    const rv = vB + 0.37;
    seg(ctx, p, [u0 - 0.08, rv, rz], [u1 + 0.08, rv, rz], rail, 1.0);
    seg(ctx, p, [u1 + 0.08, rv, rz], [u1 + 0.08, vB, rz], rail, 1.0);
    if (detail >= 1) for (let k = 0; k <= 16; k++) {
      const uu = u0 - 0.08 + (k * (u1 - u0 + 0.16)) / 16;
      seg(ctx, p, [uu, rv, bz], [uu, rv, rz], alpha(rail, 0.85), 0.7);
    }
    // pitched roof along u, ridge over the upper floor
    const roof = material(sky, '#b3473b');
    const eaveV = vB + 0.12, ridgeV = (vv0 + vB) / 2 - 0.1, ez = 0.84, rzr = 1.12;
    fillPoly(ctx, p, [uu1 + 0.12, eaveV, ez, uu1 + 0.12, vv0 - 0.1, ez, uu1 + 0.12, ridgeV, rzr], roof.r);
    fillPoly(ctx, p, [uu0 - 0.12, eaveV, ez, uu1 + 0.12, eaveV, ez, uu1 + 0.12, ridgeV, rzr, uu0 - 0.12, ridgeV, rzr], roof.l);
    if (xm) snowFace(ctx, p, snowMat(sky).l, [uu0 - 0.12, eaveV, ez], [uu1 + 0.12, eaveV, ez], [uu0 - 0.12, ridgeV, rzr], [uu1 + 0.12, ridgeV, rzr], 0.8);
    // gable end tint and a door
    if (detail >= 1) {
      faceL(ctx, p, vB + 0.002, -0.2, 0.2, 0.04, 0.34, mix(material(sky, '#3b3f4d').base, COLORS.glow, 0.5 * sky.glow));
      signL(ctx, p, 'KINSBURG CC', 0, vB + 0.003, 0.4, 0.05, '#3b4a63');
    }
    // flagpole with a pennant
    const fx = 1.55, fvv = ridgeV;
    seg(ctx, p, [fx, fvv, rzr - 0.04], [fx, fvv, rzr + 0.4], '#d8d8d8', 1.0);
    const ph = (pp: number, zz: number): [number, number] => [projX(p, fx + pp, fvv), projY(p, fx + pp, fvv, zz)];
    const fa = ph(0, rzr + 0.38), fb = ph(0.2, rzr + 0.32), fc = ph(0, rzr + 0.26);
    ctx.beginPath();
    ctx.moveTo(fa[0], fa[1]);
    ctx.lineTo(fb[0], fb[1]);
    ctx.lineTo(fc[0], fc[1]);
    ctx.closePath();
    ctx.fillStyle = material(sky, '#c8463d').base;
    ctx.fill();
    if (xm && detail >= 1) {
      drawLights(ctx, p, sky, [
        [u0 - 0.08, rv, bz, u1 + 0.08, rv, bz],
        [uu0 - 0.12, eaveV, ez, uu1 + 0.12, eaveV, ez],
        [u0, vB + 0.01, 0.5, u1, vB + 0.01, 0.5],
      ], o.seed, detail, 1);
    }
  }
  // fir tree beside the pavilion
  fir(ctx, p, sky, 2.9, 5.0, 0.95, detail, o.seed + 7);
  roundTree(ctx, p, sky, -3.0, 5.2, 0.7, o.seed + 8);

  mast(ctx, p, sky, -5.5, 4.4, 1.35, detail, 0, 0);
  mast(ctx, p, sky, 5.5, 4.4, 1.35, detail, 0, 0);
}

/** Players in white, a bowler running in, a batter, and a ball that is sometimes hit. */
export function animCricket(ctx: CanvasRenderingContext2D, o: Obj, sky: SkyState, t: number, scale: number): void {
  if (scale < 0.45) return;
  const p = giftProj(o);
  const sec = t * 0.001;
  const white = material(sky, '#f5f2ea').base;
  const skin = material(sky, '#e8c9a8').base;
  const shadowC = alpha(sky.palette.edge, 0.24);
  const person = (u: number, v: number, body: string, crouch = 0) => {
    const x = projX(p, u, v), y = projY(p, u, v, 0.012);
    ctx.fillStyle = shadowC;
    ctx.fillRect(x - 1.4, y - 0.3, 3.2, 1.2);
    ctx.fillStyle = body;
    ctx.fillRect(x - 1.1, y - 4 + crouch, 2.2, 3.2 - crouch);
    ctx.fillStyle = skin;
    ctx.fillRect(x - 0.9, y - 5.3 + crouch, 1.8, 1.4);
  };
  // fielders spread round the oval, shifting about a little
  const NF = 9;
  for (let i = 0; i < NF; i++) {
    const a = (i / NF) * TAU + hash(i, 5, 51) * 0.5;
    const r = 0.5 + 0.38 * hash(i, 6, 52);
    const u = Math.cos(a) * CK.A * r + 0.1 * Math.sin(sec * 0.4 + i * 1.7);
    const v = CK.CY + Math.sin(a) * CK.B * r + 0.08 * Math.cos(sec * 0.33 + i * 2.1);
    person(u, v, white);
  }
  // wicket keeper and the two umpires
  person(-1.55, 0.05, white, 0.9);
  person(1.0, -0.42, material(sky, '#2d3140').base);

  const T = 9, k = Math.floor(sec / T), ph = sec % T;
  const hit = hash(k, 2, 61) < 0.72;
  const run0 = [3.7, 0.55], run1 = [1.05, 0.1];
  // bowler: runs in over 2.6 s, follows through, walks back
  let bu: number, bv: number;
  if (ph < 2.6) {
    const f = (ph / 2.6) ** 1.4;
    bu = run0[0] + (run1[0] - run0[0]) * f;
    bv = run0[1] + (run1[1] - run0[1]) * f;
  } else if (ph < 3.4) {
    const f = (ph - 2.6) / 0.8;
    bu = run1[0] - 0.35 * f;
    bv = run1[1] - 0.25 * f;
  } else {
    const f = ease(clamp01((ph - 4.2) / 4.4));
    bu = run1[0] - 0.35 + (run0[0] - run1[0] + 0.35) * f;
    bv = run1[1] - 0.25 + (run0[1] - run1[1] + 0.25) * f;
  }
  person(bu, bv, material(sky, '#e8e2cf').base);
  // batter, bat swings at the ball
  const batU = -0.95, batV = 0.14;
  person(batU, batV, white);
  {
    let ang = 0.1;
    if (ph > 2.95 && ph < 3.4) ang = 0.1 + (hit ? 2.4 : 0.9) * ease(clamp01((ph - 2.95) / 0.3)) * (ph < 3.2 ? 1 : 1 - clamp01((ph - 3.2) / 0.2) * 0.4);
    const x = projX(p, batU, batV), y = projY(p, batU, batV, 0.012) - 2.3;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang - 1.0) * 4, y + Math.sin(ang - 1.0) * 3);
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = material(sky, '#d9c08a').base;
    ctx.stroke();
  }
  // ball
  let ball: [number, number, number] | null = null;
  if (ph < 2.6) ball = [bu, bv - 0.04, 0.2];
  else if (ph < 3.3) {
    const f = (ph - 2.6) / 0.7;
    const zz = 0.04 + 0.26 * (1 - f) * Math.abs(Math.cos(f * PI * 1.2));
    ball = [0.9 - 1.75 * f, 0.04 * (1 - f) + 0.02, zz];
  } else if (hit && ph < 5.6) {
    const f = clamp01((ph - 3.3) / 1.8);
    const a = hash(k, 3, 62) * TAU, d = 2.4 + 1.5 * hash(k, 4, 63);
    const dist = d * (1 - (1 - f) * (1 - f));
    const u = -0.8 + Math.cos(a) * dist, v = Math.sin(a) * dist * 0.85;
    ball = [u, v, 0.012 + 0.5 * 4 * f * (1 - f) * (f < 1 ? 1 : 0)];
  } else if (!hit && ph < 4.2) {
    const f = (ph - 3.3) / 0.9;
    ball = [-0.82 - 0.75 * f, 0.02, 0.05 * (1 - f) + 0.02];
  }
  if (ball) {
    const x = projX(p, ball[0], ball[1]), y = projY(p, ball[0], ball[1], ball[2]);
    ctx.fillStyle = alpha(sky.palette.edge, 0.22);
    ctx.fillRect(x - 1, projY(p, ball[0], ball[1], 0.012) - 0.3, 2.2, 1);
    ctx.beginPath();
    ctx.arc(x, y - 0.8, 1.3, 0, TAU);
    ctx.fillStyle = '#d9382f';
    ctx.fill();
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// Shopping malls
// ═══════════════════════════════════════════════════════════════════════════
export function drawMall(ctx: CanvasRenderingContext2D, o: Obj, sky: SkyState, detail: number): void {
  if (o.landmark!.id === 'mall-snowfield') drawSnowfield(ctx, o, sky, detail);
  else drawKinsburgMall(ctx, o, sky, detail);
}

function drawKinsburgMall(ctx: CanvasRenderingContext2D, o: Obj, sky: SkyState, detail: number): void {
  const p = giftProj(o);
  const xm = xmasOn();
  const wall = wallMat(sky, '#efe6d6');
  const band = material(sky, '#2f8f8a');
  const asphalt = material(sky, '#7b808c');
  const WU = 3.85, V0 = -2.9, V1 = -0.4, H = 0.78;

  // car park in front of the mall
  flat(ctx, p, -WU, WU, V1 + 0.05, 2.95, 0.003, asphalt.base);
  carPark(ctx, p, sky, -WU + 0.1, WU - 0.1, 0.75, 2, o.seed, detail, (u, v) => Math.abs(u) < 0.75 && v < 1.4 || (u > 1.5 && u < 2.6 && v < 1.4));
  // zebra to the entrance
  if (detail >= 1) for (let k = 0; k < 6; k++) flat(ctx, p, -0.62 + k * 0.21, -0.62 + k * 0.21 + 0.11, 0.4, 1.4, 0.005, alpha('#f2efe6', 0.7));

  // left wing, behind the atrium
  const wing = (u0: number, u1: number, side: -1 | 1) => {
    softShadow(ctx, p, sky, u0, u1 + 0.1, V1, V1 + 0.14);
    box(ctx, p, u0, u1, V0, V1, 0, H, wall.top, wall.l, wall.r);
    box(ctx, p, u0 - 0.03, u1 + 0.03, V0 - 0.03, V1 + 0.03, H, H + 0.09, band.top, band.l, band.r);
    if (xm) snowTop(ctx, p, sky, u0, u1, V0, V1, H + 0.09, 0.06);
    if (detail >= 1) {
      // continuous shop glazing along the front, lit shops at night
      const n = 6, span = (u1 - u0 - 0.1) / n;
      for (let k = 0; k < n; k++) {
        const a = u0 + 0.05 + span * k;
        const c = gl(sky, hash(o.seed + (side > 0 ? 7 : 0), k, 3) < 0.8, 0.4 + 0.6 * hash(o.seed, k, 5));
        faceL(ctx, p, V1 + 0.002, a + 0.03, a + span - 0.03, 0.08, 0.34, c);
        faceL(ctx, p, V1 + 0.002, a + 0.03, a + span - 0.03, 0.46, 0.64, gl(sky, hash(o.seed, k, 6) < 0.7, 0.3 + 0.7 * hash(o.seed, k, 7)));
      }
      faceL(ctx, p, V1 + 0.003, u0, u1, 0.355, 0.375, band.dark);
      if (side > 0) windowRow(ctx, p, sky, 'r', u1 + 0.001, V0 + 0.3, V1 - 0.1, 0.18, 0.62, 5, o.seed + 3);
    }
    // rooftop plant
    box(ctx, p, u0 + 0.4, u0 + 0.9, V0 + 0.4, V0 + 0.8, H + 0.09, H + 0.2, material(sky, '#a7adb6').top, material(sky, '#a7adb6').l, material(sky, '#a7adb6').r);
  };
  wing(-WU, -1.2, -1);

  // the glass atrium
  {
    const AU = 1.2, AV = -0.1, AH = 1.1;
    const lit = sky.glow > 0.05;
    const glassL = mix(gl(sky, lit, 0.95), '#cfeff2', lit ? 0.0 : 0.25 * (1 - sky.darkness));
    const glassR = mix(glassL, sky.palette.edge, 0.22);
    faceR(ctx, p, AU, V0, AV, 0, AH, glassR);
    faceL(ctx, p, AV, -AU, AU, 0, AH, glassL);
    // sloped glass roof rising to the back
    const roofC = mix(glassL, '#ffffff', 0.25);
    fillPoly(ctx, p, [-AU, AV, AH, AU, AV, AH, AU, -1.6, AH + 0.38, -AU, -1.6, AH + 0.38], roofC);
    fillPoly(ctx, p, [AU, AV, AH, AU, -1.6, AH + 0.38, AU, -1.6, AH, AU, AV, AH], glassR);
    if (xm) fillPoly(ctx, p, [-AU + 0.12, AV - 0.15, AH + 0.012, AU - 0.12, AV - 0.15, AH + 0.012, AU - 0.12, -1.4, AH + 0.35, -AU + 0.12, -1.4, AH + 0.35], alpha(snowMat(sky).top, 0.9));
    // mullions
    const fr = material(sky, '#4d5a66').base;
    if (detail >= 1) {
      for (let k = 0; k <= 8; k++) {
        const uu = -AU + (k * 2 * AU) / 8;
        seg(ctx, p, [uu, AV + 0.001, 0], [uu, AV + 0.001, AH], alpha(fr, 0.8), 0.8);
        seg(ctx, p, [uu, AV, AH], [uu, -1.6, AH + 0.38], alpha(fr, 0.55), 0.6);
      }
      for (const zz of [0.38, 0.72]) seg(ctx, p, [-AU, AV + 0.001, zz], [AU, AV + 0.001, zz], alpha(fr, 0.8), 0.8);
      // glowing interior: escalators and warm light at night
      if (lit) {
        faceL(ctx, p, AV + 0.003, -AU + 0.1, AU - 0.1, 0.1, 0.9, alpha(COLORS.glow, 0.16 * sky.glow));
      }
    }
    // entrance doors
    faceL(ctx, p, AV + 0.004, -0.34, 0.34, 0.0, 0.3, mix(material(sky, '#3a4350').base, COLORS.glow, 0.55 * sky.glow));
    seg(ctx, p, [0, AV + 0.005, 0], [0, AV + 0.005, 0.3], material(sky, '#4d5a66').base, 0.9);
    // coloured signboard
    const sb = mix(material(sky, '#e8553f').base, '#ff7a5c', 0.4 * sky.glow);
    box(ctx, p, -1.12, 1.12, AV, AV + 0.07, 0.72, 1.0, sb, sb, mix(sb, sky.palette.edge, 0.25));
    if (detail >= 1) signL(ctx, p, 'KINSBURG MALL', 0, AV + 0.075, 0.78, 0.14, emit(sky, '#ffffff', 1));
    if (xm && detail >= 1) drawLights(ctx, p, sky, [
      [-AU, AV + 0.01, AH, AU, AV + 0.01, AH],
      [-AU, AV + 0.01, 0.72, AU, AV + 0.01, 0.72],
      [-AU, AV + 0.01, AH, -AU, AV + 0.01, 0.02],
      [AU, AV + 0.01, AH, AU, AV + 0.01, 0.02],
    ], o.seed, detail, 1);
    // entrance canopy
    const cm = material(sky, '#e8553f');
    box(ctx, p, -0.85, 0.85, AV, AV + 0.5, 0.32, 0.36, cm.top, cm.l, cm.r);
    if (xm) snowTop(ctx, p, sky, -0.85, 0.85, AV, AV + 0.5, 0.36, 0.05);
    for (const uu of [-0.8, 0.8]) seg(ctx, p, [uu, AV + 0.46, 0], [uu, AV + 0.46, 0.32], material(sky, '#d7d9de').base, 1.4);
  }
  wing(1.2, WU, 1);
  if (xm && detail >= 1) drawLights(ctx, p, sky, [
    [-WU, V1 + 0.04, H + 0.09, -1.2, V1 + 0.04, H + 0.09],
    [1.2, V1 + 0.04, H + 0.09, WU, V1 + 0.04, H + 0.09],
    [WU + 0.04, V1, H + 0.09, WU + 0.04, V0, H + 0.09],
  ], o.seed + 3, detail, 1);
  // street lamps in the car park
  // the big Christmas tree at the main entrance
  fir(ctx, p, sky, 1.95, 0.5, 1.5, detail, o.seed + 11);
  roundTree(ctx, p, sky, -2.2, 0.45, 0.6, o.seed + 12);
}

function drawSnowfield(ctx: CanvasRenderingContext2D, o: Obj, sky: SkyState, detail: number): void {
  const p = giftProj(o);
  const xm = xmasOn();
  const brick = material(sky, '#b0583f');
  const brickDark = material(sky, '#8e4733');
  const cream = wallMat(sky, '#efe3cb');
  const asphalt = material(sky, '#7b808c');
  const U = 3.3, V0 = -2.4, V1 = -0.55, H = 0.84;
  const AW_COLS = ['#c8463d', '#2f7f6f', '#e0a53a', '#3a5f9a', '#c8463d', '#2f7f6f', '#e0a53a'];

  flat(ctx, p, -U - 0.15, U + 0.15, V1 + 0.2, 2.45, 0.003, asphalt.base);
  carPark(ctx, p, sky, -U, U, 0.45, 2, o.seed, detail, (u, v) => Math.abs(u - 1.5) < 0.5 && v < 1.0);
  softShadow(ctx, p, sky, -U, U + 0.1, V1, V1 + 0.18);

  // the long brick block
  box(ctx, p, -U, U, V0, V1, 0, H, brick.top, brick.l, brick.r);
  box(ctx, p, -U - 0.04, U + 0.04, V0 - 0.04, V1 + 0.04, H, H + 0.07, cream.top, cream.l, cream.r);
  box(ctx, p, -U - 0.03, U + 0.03, V1, V1 + 0.03, 0.51, 0.55, cream.top, cream.l, cream.r);
  if (xm) snowTop(ctx, p, sky, -U, U, V0, V1, H + 0.07, 0.06);
  if (detail >= 2) {
    // brick courses
    for (let z = 0.06; z < H; z += 0.06) {
      seg(ctx, p, [-U, V1 + 0.001, z], [U, V1 + 0.001, z], alpha(brickDark.base, 0.35), 0.5);
      seg(ctx, p, [U + 0.001, V1, z], [U + 0.001, V0, z], alpha(brickDark.base, 0.35), 0.5);
    }
  }
  // shop fronts with striped awnings
  const n = 7, span = (2 * U - 0.2) / n;
  for (let k = 0; k < n; k++) {
    const a = -U + 0.1 + span * k, b = a + span;
    if (k === 3) continue; // the entrance pavilion
    if (detail >= 1) {
      faceL(ctx, p, V1 + 0.002, a + 0.08, b - 0.08, 0.06, 0.34, gl(sky, hash(o.seed, k, 3) < 0.9, 0.5 + 0.5 * hash(o.seed, k, 4)));
      faceL(ctx, p, V1 + 0.003, a + 0.08, b - 0.08, 0.06, 0.34, alpha(warm(sky, '#ffd89a', 1), 0.25 * sky.glow));
      // shop sign band
      faceL(ctx, p, V1 + 0.003, a + 0.1, b - 0.1, 0.4, 0.48, mix(material(sky, '#f4ead2').base, '#ffe8b0', 0.4 * sky.glow));
      // upper windows
      faceL(ctx, p, V1 + 0.002, a + 0.14, b - 0.14, 0.57, 0.74, gl(sky, hash(o.seed, k, 9) < 0.7, 0.3 + 0.7 * hash(o.seed, k, 10)));
    }
    // awning: three stripes sloping out from the wall
    const am = material(sky, AW_COLS[k]);
    const aw = (b - a - 0.04) / 4;
    for (let s = 0; s < 4; s++) {
      const c = s % 2 ? material(sky, '#f4efe4').top : am.top;
      const u0 = a + 0.02 + aw * s, u1 = u0 + aw;
      fillPoly(ctx, p, [u0, V1 + 0.03, 0.37, u1, V1 + 0.03, 0.37, u1, V1 + 0.22, 0.29, u0, V1 + 0.22, 0.29], c);
      fillPoly(ctx, p, [u0, V1 + 0.22, 0.29, u1, V1 + 0.22, 0.29, u1, V1 + 0.22, 0.26, u0, V1 + 0.22, 0.26], s % 2 ? material(sky, '#f4efe4').l : am.l);
    }
  }
  if (detail >= 1) windowRow(ctx, p, sky, 'r', U + 0.001, V0 + 0.2, V1 - 0.1, 0.2, 0.7, 4, o.seed + 6);
  // the entrance pavilion with a gable
  {
    const eu = 0.62, ev = V1 + 0.42, eh = 1.0;
    box(ctx, p, -eu, eu, V0 + 0.4, ev, 0, eh, cream.top, cream.l, cream.r);
    // pediment and slate roof
    const slate = material(sky, '#4a5568');
    fillPoly(ctx, p, [-eu - 0.05, ev, eh, eu + 0.05, ev, eh, 0, ev, eh + 0.3], cream.l);
    fillPoly(ctx, p, [eu + 0.05, ev, eh, eu + 0.05, V0 + 0.4, eh, 0, V0 + 0.4, eh + 0.3, 0, ev, eh + 0.3], slate.r);
    if (xm) fillPoly(ctx, p, [eu + 0.02, ev - 0.05, eh + 0.012, eu + 0.02, V0 + 0.6, eh + 0.012, 0, V0 + 0.6, eh + 0.26, 0, ev - 0.05, eh + 0.26], alpha(snowMat(sky).r, 0.92));
    faceL(ctx, p, ev + 0.002, -0.28, 0.28, 0.0, 0.5, mix(material(sky, '#3a4350').base, COLORS.glow, 0.55 * sky.glow));
    seg(ctx, p, [0, ev + 0.004, 0], [0, ev + 0.004, 0.5], material(sky, '#4d5a66').base, 0.9);
    faceL(ctx, p, ev + 0.002, -0.5, 0.5, 0.6, 0.84, mix(material(sky, '#1f5a52').base, '#2f8f84', 0.5 * sky.glow));
    if (detail >= 1) signL(ctx, p, 'SNOWFIELD', 0, ev + 0.004, 0.66, 0.12, emit(sky, '#ffffff', 1));
    if (xm && detail >= 1) drawLights(ctx, p, sky, [
      [-eu - 0.05, ev + 0.01, eh, 0, ev + 0.01, eh + 0.3, eu + 0.05, ev + 0.01, eh],
      [-eu, ev + 0.01, 0.52, eu, ev + 0.01, 0.52],
    ], o.seed, detail, 1);
  }
  if (xm && detail >= 1) drawLights(ctx, p, sky, [
    [-U, V1 + 0.04, H + 0.07, -0.67, V1 + 0.04, H + 0.07],
    [0.67, V1 + 0.04, H + 0.07, U, V1 + 0.04, H + 0.07],
    [-U, V1 + 0.04, 0.52, -0.67, V1 + 0.04, 0.52],
    [0.67, V1 + 0.04, 0.52, U, V1 + 0.04, 0.52],
  ], o.seed + 4, detail, 1);
  fir(ctx, p, sky, -1.3, 0.12, 1.25, detail, o.seed + 21);
  roundTree(ctx, p, sky, 2.9, 0.12, 0.55, o.seed + 22);
}

// ═══════════════════════════════════════════════════════════════════════════
// Kinsburg Bus Station
// ═══════════════════════════════════════════════════════════════════════════
const BUS_BAYS = [-1.35, -0.45, 0.45, 1.35];
const BAY_V = -0.4;
const BUS_Y = '#f2b632', BUS_R = '#e4572e';

function bus(ctx: CanvasRenderingContext2D, p: Proj, sky: SkyState, u: number, v: number, ang: number, color: string, detail: number): void {
  const m = material(sky, color);
  obox(ctx, p, u + 0.012, v + 0.012, 0.94, 0.38, ang, 0, 0.001, tone(alpha(sky.palette.edge, 0.2)));
  obox(ctx, p, u, v, 0.9, 0.34, ang, 0.03, 0.25, m);
  if (detail >= 1) {
    const g = gl(sky, sky.glow > 0.05, 0.85);
    obox(ctx, p, u, v, 0.86, 0.352, ang, 0.14, 0.21, tone(g), false);
    obox(ctx, p, u, v, 0.904, 0.28, ang, 0.14, 0.21, tone(g), false);
    obox(ctx, p, u, v, 0.4, 0.15, ang, 0.25, 0.285, material(sky, '#c9ced6'));
    obox(ctx, p, u, v, 0.89, 0.345, ang, 0.085, 0.11, tone(material(sky, '#ffffff').l), false);
    if (sky.glow > 0.1) {
      const fu = Math.cos(ang), fv = Math.sin(ang);
      for (const sd of [-1, 1]) glowDot(ctx, projX(p, u + fu * 0.46 - fv * sd * 0.1, v + fv * 0.46 + fu * sd * 0.1), projY(p, u + fu * 0.46 - fv * sd * 0.1, v + fv * 0.46 + fu * sd * 0.1, 0.1), 7, '#fff3c9', 0.5 * sky.glow);
    }
  }
}

export function drawBusStation(ctx: CanvasRenderingContext2D, o: Obj, sky: SkyState, detail: number): void {
  const p = giftProj(o);
  const xm = xmasOn();
  const asphalt = material(sky, '#6f7480');
  const conc = material(sky, '#d8d4c8');
  const teal = material(sky, '#2f8f8a');
  const wall = wallMat(sky, '#efe6d6');
  const line = alpha(mix('#f2efe6', sky.palette.skyTop, 0.5 * sky.darkness), 0.8);

  // bus apron with bay markings
  flat(ctx, p, -4.4, 4.4, -1.0, 2.4, 0.003, asphalt.base);
  if (detail >= 1) {
    for (let k = 0; k <= 4; k++) {
      const uu = -1.8 + k * 0.9;
      seg(ctx, p, [uu, -1.0, 0.005], [uu, 0.15, 0.005], line, 0.9);
    }
    seg(ctx, p, [-1.8, 0.15, 0.005], [1.8, 0.15, 0.005], line, 0.7);
    // exit lanes
    for (const vv of [1.85]) for (let k = 0; k < 8; k++) seg(ctx, p, [-3.9 + k * 1.0, vv, 0.005], [-3.6 + k * 1.0, vv, 0.005], alpha(line, 0.5), 0.7);
  }
  // the platform
  box(ctx, p, -2.5, 2.5, -2.4, -1.0, 0, 0.05, conc.top, conc.l, conc.r);
  if (detail >= 1) faceL(ctx, p, -0.999, -2.5, 2.5, 0.0, 0.05, '#e6b53a');
  flat(ctx, p, -2.5, 2.5, -1.12, -1.04, 0.052, '#e6b53a');

  // ticket hall
  {
    const u0 = -4.3, u1 = -2.65, v0 = -2.4, v1 = -0.75, H = 0.58;
    softShadow(ctx, p, sky, u0, u1 + 0.1, v1, v1 + 0.14);
    box(ctx, p, u0, u1, v0, v1, 0, H, wall.top, wall.l, wall.r);
    box(ctx, p, u0 - 0.1, u1 + 0.1, v0 - 0.1, v1 + 0.12, H, H + 0.05, teal.top, teal.l, teal.r);
    if (xm) snowTop(ctx, p, sky, u0 - 0.1, u1 + 0.1, v0 - 0.1, v1 + 0.12, H + 0.05, 0.05);
    if (detail >= 1) {
      faceL(ctx, p, v1 + 0.002, u0 + 0.12, u0 + 0.62, 0.08, 0.38, gl(sky, true, 0.85));
      faceL(ctx, p, v1 + 0.002, u0 + 0.74, u0 + 0.98, 0.0, 0.32, mix(material(sky, '#3a4350').base, COLORS.glow, 0.55 * sky.glow));
      faceL(ctx, p, v1 + 0.002, u0 + 1.1, u1 - 0.12, 0.08, 0.38, gl(sky, true, 0.7));
      faceR(ctx, p, u1 + 0.001, v0 + 0.2, v1 - 0.2, 0.12, 0.4, gl(sky, hash(o.seed, 1, 1) < 0.8, 0.6));
      signL(ctx, p, 'TICKETS', (u0 + u1) / 2, v1 + 0.003, 0.44, 0.06, emit(sky, '#ffffff', 1));
    }
  }

  // long canopy over the platform and the bay heads
  {
    const u0 = -2.7, u1 = 2.7, vB = -2.4, vF = -0.95, zR = 0.36;
    for (const uu of [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5]) {
      box(ctx, p, uu - 0.025, uu + 0.025, vF - 0.025, vF + 0.025, 0.05, zR, null, material(sky, '#9aa3ae').l, material(sky, '#9aa3ae').r);
    }
    // seating and a few waiting passengers under the roof
    if (detail >= 1) {
      for (const uu of [-1.9, 0.0, 1.9]) box(ctx, p, uu - 0.3, uu + 0.3, -1.9, -1.78, 0.05, 0.1, material(sky, '#8a6a46').top, material(sky, '#8a6a46').l, material(sky, '#8a6a46').r);
      const cols = ['#c8463d', '#2f5f8f', '#e0b13a', '#4b8a5c', '#7b5aa0'];
      for (let k = 0; k < 7; k++) {
        const uu = -2.3 + 4.6 * hash(o.seed, k, 31), vv = -1.55 - 0.5 * hash(o.seed, k, 32);
        const x = projX(p, uu, vv), y = projY(p, uu, vv, 0.05);
        ctx.fillStyle = material(sky, cols[k % cols.length]).base;
        ctx.fillRect(x - 0.9, y - 3.4, 1.8, 2.8);
        ctx.fillStyle = material(sky, '#e8c9a8').base;
        ctx.fillRect(x - 0.7, y - 4.4, 1.4, 1.1);
      }
    }
    box(ctx, p, u0, u1, vB, vF, zR, zR + 0.03, teal.top, teal.l, teal.r);
    // fascia with the name
    faceL(ctx, p, vF + 0.001, u0, u1, zR - 0.07, zR + 0.03, material(sky, '#f4efe4').l);
    faceL(ctx, p, vF + 0.002, u0, u1, zR - 0.07, zR - 0.055, teal.l);
    if (xm) snowTop(ctx, p, sky, u0, u1, vB, vF, zR + 0.03, 0.04);
    if (detail >= 1) {
      signL(ctx, p, 'KINSBURG BUS STATION', 0, vF + 0.003, zR - 0.04, 0.062, emit(sky, '#2f6f6a', 0.3));
      // bay numbers hung from the roof edge
      BUS_BAYS.forEach((bu, i) => {
        faceL(ctx, p, vF + 0.002, bu - 0.07, bu + 0.07, zR - 0.2, zR - 0.09, material(sky, '#2c3140').base);
        signL(ctx, p, String(i + 1), bu, vF + 0.003, zR - 0.18, 0.07, emit(sky, '#ffffff', 1));
      });
    }
    if (xm && detail >= 1) drawLights(ctx, p, sky, [[u0, vF + 0.02, zR - 0.07, u1, vF + 0.02, zR - 0.07]], o.seed, detail, 1);
  }

  // departures board
  {
    const bu0 = 2.85, bu1 = 3.95, bv = -1.75;
    seg(ctx, p, [bu0 + 0.1, bv, 0], [bu0 + 0.1, bv, 0.3], '#6c7480', 1.6);
    seg(ctx, p, [bu1 - 0.1, bv, 0], [bu1 - 0.1, bv, 0.3], '#6c7480', 1.6);
    const bm = material(sky, '#262a36');
    box(ctx, p, bu0, bu1, bv - 0.05, bv, 0.3, 0.74, bm.top, bm.l, bm.r);
    if (detail >= 1) {
      const amber = emit(sky, '#ffcf5a', 0.95);
      faceL(ctx, p, bv + 0.002, bu0 + 0.04, bu1 - 0.04, 0.62, 0.69, material(sky, '#3c4152').base);
      signL(ctx, p, 'DEPARTURES', (bu0 + bu1) / 2, bv + 0.003, 0.635, 0.045, emit(sky, '#ffffff', 1));
      if (detail >= 2) {
        const rows = [['STADIUM', '14:05'], ['AIRPORT', '14:10'], ['EAST', '14:15']];
        rows.forEach(([n, tt], i) => {
          signL(ctx, p, n, bu0 + 0.3, bv + 0.003, 0.52 - i * 0.075, 0.045, amber);
          signL(ctx, p, tt, bu1 - 0.22, bv + 0.003, 0.52 - i * 0.075, 0.045, amber);
        });
      } else {
        for (let i = 0; i < 3; i++) faceL(ctx, p, bv + 0.002, bu0 + 0.08, bu1 - 0.08, 0.5 - i * 0.075, 0.54 - i * 0.075, alpha(emit(sky, '#ffcf5a', 0.9), 0.7));
      }
    }
  }

  // lamp posts that glow at night
  if (detail >= 1) for (const [lu, lv] of [[-3.6, 1.2], [3.8, 1.2], [3.8, -0.4]] as const) {
    seg(ctx, p, [lu, lv, 0], [lu, lv, 0.62], '#6c7480', 1.4);
    ctx.beginPath();
    ctx.arc(projX(p, lu, lv), projY(p, lu, lv, 0.64), 2.1, 0, TAU);
    ctx.fillStyle = emit(sky, '#fff3c9', 1);
    ctx.fill();
    if (sky.glow > 0.05) glowDot(ctx, projX(p, lu, lv), projY(p, lu, lv, 0.62), detail >= 2 ? 22 : 14, '#ffe9a8', 0.45 * sky.glow);
  }

  // parked buses in bays 1, 4 (the one in bay 2 is animated)
  bus(ctx, p, sky, BUS_BAYS[0], BAY_V, -PI / 2, BUS_Y, detail);
  bus(ctx, p, sky, BUS_BAYS[3], BAY_V, -PI / 2, BUS_R, detail);
  fir(ctx, p, sky, -3.45, 0.55, 0.95, detail, o.seed + 31);
  roundTree(ctx, p, sky, 3.6, 2.15, 0.55, o.seed + 32);
}

// (time s, u, v, heading): one 40 s loop for the bus from bay 2
const BUS_KF: [number, number, number, number][] = [
  [0, -0.45, BAY_V, 3 * PI / 2],
  [9, -0.45, BAY_V, 3 * PI / 2],
  [12, -0.45, 0.95, 3 * PI / 2],
  [14.5, 0.45, 1.5, 2 * PI],
  [20.5, 4.0, 1.5, 2 * PI],
  [22.5, 4.0, 2.1, 3 * PI],
  [28.5, 0.45, 2.1, 3 * PI],
  [30.5, -0.45, 1.5, 3.5 * PI],
  [33, -0.45, 0.3, 3.5 * PI],
  [35, -0.45, BAY_V, 3.5 * PI],
  [40, -0.45, BAY_V, 3.5 * PI],
];

export function animBusStation(ctx: CanvasRenderingContext2D, o: Obj, sky: SkyState, t: number, scale: number): void {
  if (scale < 0.3) return;
  const p = giftProj(o);
  const sec = (t * 0.001) % 40;
  let i = 0;
  while (i < BUS_KF.length - 2 && sec >= BUS_KF[i + 1][0]) i++;
  const a = BUS_KF[i], b = BUS_KF[i + 1];
  const f0 = clamp01((sec - a[0]) / (b[0] - a[0]));
  const f = 0.45 * f0 + 0.55 * ease(f0);
  const u = a[1] + (b[1] - a[1]) * f, v = a[2] + (b[2] - a[2]) * f, h = a[3] + (b[3] - a[3]) * f;
  bus(ctx, p, sky, u, v, h, BUS_Y, scale >= 0.9 ? 2 : 1);
  void o;
}

// ═══════════════════════════════════════════════════════════════════════════
// Kinsburg Grand Prix Circuit
// ═══════════════════════════════════════════════════════════════════════════
const HW_TRACK = 0.27;
// control points of the centre line (u, v): long straight on the far side, hairpin, chicane
const CTRL: [number, number][] = [
  [-5.4, -4.7], [-1, -4.7], [3.5, -4.7],
  [6.2, -4.5], [7.3, -3.0],
  [6.9, -1.6], [5.0, -1.0], [2.6, -0.95], [1.2, -0.05], [2.6, 0.9], [5.0, 0.95],
  [6.2, 1.6], [5.4, 2.5], [6.5, 3.3],
  [6.9, 4.8], [5.6, 6.3], [3, 6.9], [-2, 6.9], [-5.4, 6.7],
  [-7.1, 5.2], [-7.2, 2], [-7.1, -1.5], [-6.6, -3.8],
];

interface Track {
  n: number; ds: number; L: number;
  u: Float32Array; v: Float32Array; tu: Float32Array; tv: Float32Array; k: Float32Array;
  /** unit-speed travel time up to each sample (slower in tight corners) */
  cum: Float64Array; lapUnit: number;
  start: number;
}
let TRK: Track | null = null;

function buildTrack(): Track {
  const raw: [number, number][] = [];
  const m = CTRL.length;
  for (let i = 0; i < m; i++) {
    const p0 = CTRL[(i + m - 1) % m], p1 = CTRL[i], p2 = CTRL[(i + 1) % m], p3 = CTRL[(i + 2) % m];
    for (let s = 0; s < 24; s++) {
      const t = s / 24, t2 = t * t, t3 = t2 * t;
      const c = (a: number, b: number, cc: number, d: number) => 0.5 * (2 * b + (-a + cc) * t + (2 * a - 5 * b + 4 * cc - d) * t2 + (-a + 3 * b - 3 * cc + d) * t3);
      raw.push([c(p0[0], p1[0], p2[0], p3[0]), c(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  const cl: number[] = [0];
  for (let i = 1; i <= raw.length; i++) {
    const a = raw[i - 1], b = raw[i % raw.length];
    cl.push(cl[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const L = cl[raw.length];
  const n = 420, ds = L / n;
  const u = new Float32Array(n), v = new Float32Array(n);
  let j = 0;
  for (let i = 0; i < n; i++) {
    const s = i * ds;
    while (j < raw.length - 1 && cl[j + 1] < s) j++;
    const a = raw[j], b = raw[(j + 1) % raw.length];
    const f = (s - cl[j]) / ((cl[j + 1] - cl[j]) || 1);
    u[i] = a[0] + (b[0] - a[0]) * f;
    v[i] = a[1] + (b[1] - a[1]) * f;
  }
  const tu = new Float32Array(n), tv = new Float32Array(n), hd = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = (i + n - 1) % n, b = (i + 1) % n;
    const dx = u[b] - u[a], dy = v[b] - v[a], d = Math.hypot(dx, dy) || 1;
    tu[i] = dx / d;
    tv[i] = dy / d;
    hd[i] = Math.atan2(dy, dx);
  }
  const kr = new Float32Array(n), k = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let d = hd[(i + 1) % n] - hd[i];
    while (d > PI) d -= TAU;
    while (d < -PI) d += TAU;
    kr[i] = d / ds;
  }
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let q = -4; q <= 4; q++) s += kr[(i + q + n) % n];
    k[i] = s / 9;
  }
  const cum = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) cum[i + 1] = cum[i] + ds / (1 / (1 + 0.55 * Math.min(Math.abs(k[i]), 2.2)));
  // start line: on the straight, around u = -1.2
  let start = 0, best = 1e9;
  for (let i = 0; i < n; i++) {
    const d = Math.abs(u[i] + 1.2) + Math.abs(v[i] + 4.7) * 3;
    if (d < best) { best = d; start = i; }
  }
  return { n, ds, L, u, v, tu, tv, k, cum, lapUnit: cum[n], start };
}
const trk = (): Track => (TRK ??= buildTrack());

/** Points beside the centre line at index i, offset d along the left normal. */
const side = (T: Track, i: number, d: number): [number, number] => [T.u[i] - T.tv[i] * d, T.v[i] + T.tu[i] * d];

function strip(ctx: CanvasRenderingContext2D, p: Proj, T: Track, i: number, d0: number, d1: number, z: number, c: string): void {
  const j = (i + 1) % T.n;
  const a0 = side(T, i, d0), a1 = side(T, i, d1), b0 = side(T, j, d0), b1 = side(T, j, d1);
  fillPoly(ctx, p, [a0[0], a0[1], z, b0[0], b0[1], z, b1[0], b1[1], z, a1[0], a1[1], z], c);
}

function loopPath(ctx: CanvasRenderingContext2D, p: Proj, T: Track, d: number, z: number, rev = false): void {
  for (let q = 0; q < T.n; q++) {
    const i = rev ? T.n - 1 - q : q;
    const [uu, vv] = side(T, i, d);
    const x = projX(p, uu, vv), y = projY(p, uu, vv, z);
    if (q) ctx.lineTo(x, y);
    else ctx.moveTo(x, y);
  }
  ctx.closePath();
}

export function drawCircuit(ctx: CanvasRenderingContext2D, o: Obj, sky: SkyState, detail: number): void {
  const p = giftProj(o);
  const pal = sky.palette;
  const xm = xmasOn();
  const T = trk();
  const asphalt = material(sky, '#4d515c');
  const white = mix('#f6f3ea', pal.skyTop, 0.45 * sky.darkness);

  mast(ctx, p, sky, -7.9, -6.3, 1.4, detail, 0, 0);
  mast(ctx, p, sky, 7.9, -6.3, 1.4, detail, 0, 0);

  // ── grandstand behind the main straight, facing the track
  {
    const u0 = -3.5, u1 = 3.1, vF = -5.4, vB = -6.5, zF = 0.05, zB = 0.55;
    const nSec = 6, sw = (u1 - u0) / nSec;
    for (let k = 0; k < nSec; k++) {
      const m = material(sky, k % 2 ? '#e9e5da' : '#c8463d');
      fillPoly(ctx, p, [u0 + sw * k, vF, zF, u0 + sw * (k + 1), vF, zF, u0 + sw * (k + 1), vB, zB, u0 + sw * k, vB, zB], mix(m.l, m.base, 0.4));
    }
    const wl = wallMat(sky, '#e6dfcf');
    fillPoly(ctx, p, [u1, vF, 0, u1, vB, 0, u1, vB, zB, u1, vF, zF], wl.r);
    fillPoly(ctx, p, [u0, vF, 0, u1, vF, 0, u1, vF, zF, u0, vF, zF], mix(wl.l, wl.dark, 0.4));
    if (detail >= 1) crowdDots(ctx, p, sky, 170, o.seed + 1, (a, b) => [u0 + 0.1 + a * (u1 - u0 - 0.2), vF + (vB - vF) * (0.08 + 0.84 * b), zF + (zB - zF) * (0.08 + 0.84 * b)]);
    // the roof on slim posts
    const rm = material(sky, '#f1f1ee');
    const rF = -5.1, rB = -6.7, zRF = 0.8, zRB = 0.98;
    for (let k = 0; k <= 6; k++) {
      const uu = u0 + ((u1 - u0) * k) / 6;
      seg(ctx, p, [uu, rF + 0.06, 0.05], [uu, rF + 0.06, zRF - 0.12], material(sky, '#8d96a2').base, 1.5);
    }
    fillPoly(ctx, p, [u0 - 0.15, rF, zRF - 0.12, u1 + 0.15, rF, zRF - 0.12, u1 + 0.15, rF, zRF, u0 - 0.15, rF, zRF], mix(rm.l, '#d83a30', 0.55));
    fillPoly(ctx, p, [u1 + 0.15, rF, zRF - 0.12, u1 + 0.15, rB, zRB - 0.12, u1 + 0.15, rB, zRB, u1 + 0.15, rF, zRF], rm.r);
    fillPoly(ctx, p, [u0 - 0.15, rF, zRF, u1 + 0.15, rF, zRF, u1 + 0.15, rB, zRB, u0 - 0.15, rB, zRB], rm.top);
    if (xm) fillPoly(ctx, p, [u0 - 0.05, rF - 0.12, zRF + 0.008, u1 + 0.05, rF - 0.12, zRF + 0.008, u1 + 0.05, rB + 0.1, zRB + 0.008, u0 - 0.05, rB + 0.1, zRB + 0.008], alpha(snowMat(sky).top, 0.9));
    if (detail >= 1) signL(ctx, p, 'GRAND PRIX', (u0 + u1) / 2, rF + 0.003, zRF - 0.1, 0.075, emit(sky, '#ffffff', 1));
    if (xm && detail >= 1) drawLights(ctx, p, sky, [[u0 - 0.15, rF + 0.02, zRF - 0.12, u1 + 0.15, rF + 0.02, zRF - 0.12]], o.seed, detail, 1);
  }

  // ── gravel traps on the outside of the sharp corners, red-white kerbs on the inside
  const THR = 0.5;
  for (let i = 0; i < T.n; i++) {
    const kk = T.k[i];
    if (Math.abs(kk) < THR) continue;
    const out = kk > 0 ? -1 : 1; // outside of the turn
    strip(ctx, p, T, i, out * (HW_TRACK + 0.06), out * (HW_TRACK + 0.62), 0.004, material(sky, '#cdb98c').base);
  }
  // ── asphalt: one ring, filled even-odd
  ctx.beginPath();
  loopPath(ctx, p, T, HW_TRACK, 0.006);
  ctx.moveTo(projX(p, ...side(T, 0, -HW_TRACK)), projY(p, ...side(T, 0, -HW_TRACK), 0.006));
  loopPath(ctx, p, T, -HW_TRACK, 0.006);
  ctx.fillStyle = asphalt.base;
  ctx.fill('evenodd');
  // pit lane and its two connectors
  const pitV = -3.75;
  flat(ctx, p, -3.1, 2.3, pitV - 0.11, pitV + 0.11, 0.007, asphalt.base);
  for (const uu of [-3.1, 2.3]) {
    const dir = uu < 0 ? -1 : 1;
    fillPoly(ctx, p, [uu, pitV - 0.11, 0.007, uu + dir * 0.0, pitV + 0.11, 0.007, uu + dir * 0.55, -4.45, 0.007, uu + dir * 0.2, -4.45, 0.007], asphalt.base);
  }
  // edge lines
  ctx.lineWidth = 0.7;
  ctx.strokeStyle = alpha(white, 0.55);
  ctx.beginPath();
  loopPath(ctx, p, T, HW_TRACK - 0.012, 0.008);
  ctx.stroke();
  ctx.beginPath();
  loopPath(ctx, p, T, -(HW_TRACK - 0.012), 0.008);
  ctx.stroke();
  // kerbs
  for (let i = 0; i < T.n; i++) {
    const kk = T.k[i];
    if (Math.abs(kk) < THR) continue;
    const inn = kk > 0 ? 1 : -1;
    strip(ctx, p, T, i, inn * (HW_TRACK - 0.02), inn * (HW_TRACK + 0.075), 0.009, Math.floor(i / 3) % 2 ? '#d23b34' : '#f2efe6');
  }
  // start / finish: a chequered line
  {
    const cols = 8, rows = 2, cw = (HW_TRACK * 2) / cols, rw = 0.075;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const col = (r + c) % 2 ? '#1c1f27' : '#f6f3ea';
      const i0 = T.start, j = (i0 + r) % T.n;
      void j;
      const ua = T.u[i0] + T.tu[i0] * (r * rw - rw), va = T.v[i0] + T.tv[i0] * (r * rw - rw);
      const ub = ua + T.tu[i0] * rw, vb = va + T.tv[i0] * rw;
      const nu = -T.tv[i0], nv = T.tu[i0];
      const d0 = -HW_TRACK + c * cw, d1 = d0 + cw;
      fillPoly(ctx, p, [ua + nu * d0, va + nv * d0, 0.01, ub + nu * d0, vb + nv * d0, 0.01, ub + nu * d1, vb + nv * d1, 0.01, ua + nu * d1, va + nv * d1, 0.01], col);
    }
  }
  // gantry over the start line
  {
    const i0 = T.start, nu = -T.tv[i0], nv = T.tu[i0];
    const au = T.u[i0] - 0.25 * T.tu[i0], av = T.v[i0] - 0.25 * T.tv[i0];
    const post = (d: number): [number, number] => [au + nu * d, av + nv * d];
    const pa = post(-HW_TRACK - 0.1), pb = post(HW_TRACK + 0.1);
    seg(ctx, p, [pa[0], pa[1], 0], [pa[0], pa[1], 0.36], material(sky, '#8d96a2').base, 2);
    seg(ctx, p, [pb[0], pb[1], 0], [pb[0], pb[1], 0.36], material(sky, '#8d96a2').base, 2);
    seg(ctx, p, [pa[0], pa[1], 0.35], [pb[0], pb[1], 0.35], material(sky, '#2c3140').base, 4);
    if (detail >= 1) for (let q = 0; q < 5; q++) {
      const d = -HW_TRACK + (q + 0.5) * ((2 * HW_TRACK) / 5);
      const gx = projX(p, au + nu * d, av + nv * d), gy = projY(p, au + nu * d, av + nv * d, 0.33);
      ctx.beginPath();
      ctx.arc(gx, gy, 1.3, 0, TAU);
      ctx.fillStyle = emit(sky, '#ff4a3a', 1);
      ctx.fill();
      if (sky.glow > 0.05 && detail >= 2) glowDot(ctx, gx, gy, 5, '#ff5a46', 0.5 * sky.glow);
    }
  }

  // ── pit garages: a row of team roofs and a race control tower
  {
    const g0 = -3.0, g1 = 2.2, gv0 = -3.35, gv1 = -2.6, nG = 8, gw = (g1 - g0) / nG;
    const wl = wallMat(sky, '#e9e5da');
    softShadow(ctx, p, sky, g0, g1 + 0.12, gv1, gv1 + 0.14);
    box(ctx, p, g0, g1, gv0, gv1, 0, 0.2, wl.top, wl.l, wl.r);
    const TEAM = ['#d6342c', '#2f6fd0', '#f2c230', '#1f9d8b', '#e8e2d2', '#8e44ad', '#ff8a2a', '#2a3140'];
    for (let k = 0; k < nG; k++) {
      const m = material(sky, TEAM[k]);
      flat(ctx, p, g0 + gw * k + 0.04, g0 + gw * (k + 1) - 0.04, gv0 + 0.06, gv1 - 0.06, 0.205, m.top);
      if (detail >= 1) faceL(ctx, p, gv1 + 0.002, g0 + gw * k + 0.08, g0 + gw * (k + 1) - 0.08, 0.04, 0.15, mix(material(sky, '#2c3140').base, COLORS.glow, 0.35 * sky.glow));
    }
    if (xm) for (let k = 0; k < nG; k += 2) snowTop(ctx, p, sky, g0 + gw * k + 0.05, g0 + gw * (k + 1) - 0.05, gv0 + 0.08, gv1 - 0.08, 0.206, 0.0);
    // race control tower at the west end
    const tm = wallMat(sky, '#f1ece0');
    box(ctx, p, g0, g0 + 0.7, gv0, gv1, 0.2, 0.52, tm.top, tm.l, tm.r);
    if (detail >= 1) faceL(ctx, p, gv1 + 0.002, g0 + 0.06, g0 + 0.64, 0.3, 0.46, gl(sky, true, 0.9));
    box(ctx, p, g0 - 0.06, g0 + 0.76, gv0 - 0.06, gv1 + 0.06, 0.52, 0.56, material(sky, '#2c3140').top, material(sky, '#2c3140').l, material(sky, '#2c3140').r);
    seg(ctx, p, [g0, pitV + 0.15, 0.008], [g1, pitV + 0.15, 0.008], alpha(white, 0.7), 0.8); // pit wall
  }

  // trees round the infield
  roundTree(ctx, p, sky, -3.8, 1.3, 0.6, o.seed + 1);
  roundTree(ctx, p, sky, -4.6, 2.5, 0.75, o.seed + 2);
  roundTree(ctx, p, sky, -2.3, 3.0, 0.55, o.seed + 3);
  roundTree(ctx, p, sky, 3.6, 3.9, 0.7, o.seed + 4);
  roundTree(ctx, p, sky, 1.2, 4.6, 0.6, o.seed + 5);
  roundTree(ctx, p, sky, -1.4, 5.0, 0.8, o.seed + 6);
  fir(ctx, p, sky, 0.2, 2.5, 1.0, detail, o.seed + 9);
  fir(ctx, p, sky, -3.7, -1.5, 1.0, detail, o.seed + 10);

  mast(ctx, p, sky, -7.9, 7.4, 1.4, detail, 0, 0);
  mast(ctx, p, sky, 7.9, 7.4, 1.4, detail, 0, 0);
}

const F1_COLS = ['#d6342c', '#2f6fd0', '#f2c230', '#1f9d8b'];
const F1_RATE = [1.0, 0.975, 0.945, 0.92]; // laps per base lap

/** A small F1 car: floor, wheels, nose, wings, driver. */
function f1(ctx: CanvasRenderingContext2D, p: Proj, sky: SkyState, u: number, v: number, ang: number, color: string, glowOn: boolean): void {
  const fu = Math.cos(ang), fv = Math.sin(ang), su = -fv, sv = fu;
  const at = (a: number, b: number): [number, number] => [u + fu * a + su * b, v + fv * a + sv * b];
  const dark = material(sky, '#22252e');
  const m = material(sky, color);
  obox(ctx, p, u + 0.01, v + 0.01, 0.4, 0.12, ang, 0, 0.001, tone(alpha(sky.palette.edge, 0.22)));
  for (const [a, b] of [[0.1, -0.06], [0.1, 0.06], [-0.1, -0.065], [-0.1, 0.065]] as const) {
    const [wu, wv] = at(a, b);
    obox(ctx, p, wu, wv, 0.075, 0.036, ang, 0, 0.05, dark);
  }
  const rw = at(-0.16, 0);
  obox(ctx, p, rw[0], rw[1], 0.03, 0.15, ang, 0.035, 0.085, m);
  const bd = at(0, 0);
  obox(ctx, p, bd[0], bd[1], 0.3, 0.07, ang, 0.012, 0.05, m);
  const ns = at(0.2, 0);
  obox(ctx, p, ns[0], ns[1], 0.15, 0.036, ang, 0.012, 0.038, m);
  const fw = at(0.27, 0);
  obox(ctx, p, fw[0], fw[1], 0.028, 0.15, ang, 0.006, 0.026, m);
  const dr = at(-0.01, 0);
  obox(ctx, p, dr[0], dr[1], 0.045, 0.04, ang, 0.05, 0.075, tone(material(sky, '#f6f3ea').base));
  if (glowOn) {
    const h = at(0.26, 0);
    glowDot(ctx, projX(p, h[0], h[1]), projY(p, h[0], h[1], 0.03), 6, '#fff3c9', 0.45 * sky.glow);
  }
}

/** Binary search the lap-time table for the travel-time fraction `tau` (0..lapUnit). */
function trackAt(T: Track, tau: number): [number, number, number] {
  let lo = 0, hi = T.n;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (T.cum[mid] <= tau) lo = mid;
    else hi = mid;
  }
  const f = (tau - T.cum[lo]) / ((T.cum[lo + 1] - T.cum[lo]) || 1);
  const j = (lo + 1) % T.n;
  const u = T.u[lo] + (T.u[j] - T.u[lo]) * f, v = T.v[lo] + (T.v[j] - T.v[lo]) * f;
  const tu = T.tu[lo] + (T.tu[j] - T.tu[lo]) * f, tv = T.tv[lo] + (T.tv[j] - T.tv[lo]) * f;
  return [u, v, Math.atan2(tv, tu)];
}

/** Four cars lapping at their own speeds, so they catch and pass each other. */
export function animCircuit(ctx: CanvasRenderingContext2D, o: Obj, sky: SkyState, t: number, scale: number): void {
  if (scale < 0.3) return;
  const T = trk();
  const p = giftProj(o);
  const sec = t * 0.001;
  const BASE_LAP = 16; // seconds for the fastest car
  const cars: { y: number; u: number; v: number; a: number; c: string }[] = [];
  for (let i = 0; i < 4; i++) {
    const lap = (sec / BASE_LAP) * F1_RATE[i] + [0, 0.2, 0.47, 0.71][i];
    const tau = (lap - Math.floor(lap)) * T.lapUnit;
    const [u, v, a] = trackAt(T, tau);
    const wob = 0.075 * Math.sin(sec * 0.9 + i * 2.1);
    const uu = u - Math.sin(a) * wob, vv = v + Math.cos(a) * wob;
    cars.push({ y: uu + vv, u: uu, v: vv, a, c: F1_COLS[i] });
  }
  cars.sort((a, b) => a.y - b.y);
  for (const c of cars) f1(ctx, p, sky, c.u, c.v, c.a, c.c, sky.glow > 0.3 && scale >= 0.8);
  void o;
}
