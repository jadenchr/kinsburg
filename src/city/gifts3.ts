// Kinsburg Ice Rink: a Christmas gift in the park beside the stadium. An open-air rink with white
// boards, a big decorated tree, a skate-hire chalet, a cocoa stall, floodlights and strings of
// lights, and skaters going round (anticlockwise, like every public session). Same iso conventions
// as gifts.ts: u runs to the lower right, v to the lower left; the +v (left) and +u (right) faces are
// the visible ones. z is in tile widths (64 px). The footprint is 6 x 6 tiles, so u, v are in -3..3.
import { alpha, mix, type SkyState } from '../theme';
import { box, fillPoly, glassColor, hash, material, projX, projY, wallMat, type Proj } from './iso';
import type { Obj } from './model';
import { drawLights, snowMat, xmasOn } from './xmas';
import { emit, faceL, faceR, flat, giftProj, glowDot, seg, signL } from './gifts';
import { fir, mast, roundTree } from './gifts2';

const TAU = Math.PI * 2;

// ── the ice: a rounded rectangle ─────────────────────────────────────────────
const ICE = { u0: -1.85, u1: 2.55, v0: -1.25, v1: 2.45, r: 0.75 };
const IC = { u: (ICE.u0 + ICE.u1) / 2, v: (ICE.v0 + ICE.v1) / 2 }; // centre of the ice
const BOARD_Z = 0.075;

/** Outline of a rounded rectangle, anticlockwise on screen, as [u, v] points. */
function roundRect(u0: number, u1: number, v0: number, v1: number, r: number, n = 6): [number, number][] {
  const out: [number, number][] = [];
  const corner = (cu: number, cv: number, a0: number) => {
    for (let i = 0; i <= n; i++) {
      const a = a0 + (i / n) * (Math.PI / 2);
      out.push([cu + Math.cos(a) * r, cv + Math.sin(a) * r]);
    }
  };
  corner(u1 - r, v1 - r, 0);
  corner(u0 + r, v1 - r, Math.PI / 2);
  corner(u0 + r, v0 + r, Math.PI);
  corner(u1 - r, v0 + r, 1.5 * Math.PI);
  return out;
}
let OUTLINE: [number, number][] | null = null;
const outline = () => (OUTLINE ??= roundRect(ICE.u0, ICE.u1, ICE.v0, ICE.v1, ICE.r));

function polyAt(ctx: CanvasRenderingContext2D, p: Proj, pts: readonly [number, number][], z: number): void {
  ctx.beginPath();
  pts.forEach(([u, v], i) => {
    const x = projX(p, u, v), y = projY(p, u, v, z);
    if (i) ctx.lineTo(x, y);
    else ctx.moveTo(x, y);
  });
  ctx.closePath();
}

/** The colour of the ice: pale blue by day, glowing cool white under the floodlights at night. */
const iceColor = (sky: SkyState) => mix(material(sky, '#d4ecf5').base, '#cfe8ff', 0.75 * sky.glow);

/** A little wooden chalet with a snowy gable roof (ridge along u). */
function chalet(
  ctx: CanvasRenderingContext2D, p: Proj, sky: SkyState, u0: number, u1: number, v0: number, v1: number, H: number,
  wallC: string, detail: number,
): void {
  const xm = xmasOn();
  const wall = wallMat(sky, wallC);
  flat(ctx, p, u0, u1 + 0.12, v1, v1 + 0.16, 0.003, alpha(sky.palette.edge, 0.16));
  box(ctx, p, u0, u1, v0, v1, 0, H, null, wall.l, wall.r);
  const vm = (v0 + v1) / 2, zr = H + (v1 - v0) * 0.42, e = 0.08;
  const roof = material(sky, '#8a3b2e');
  const snow = snowMat(sky).top;
  // back slope, then the gable end, then the front slope
  fillPoly(ctx, p, [u0 - e, v0 - e, H - 0.02, u1 + e, v0 - e, H - 0.02, u1 + e, vm, zr, u0 - e, vm, zr], xm ? mix(snow, '#9fb2c8', 0.25) : roof.top);
  fillPoly(ctx, p, [u1, v0, H, u1, v1, H, u1, vm, zr], wall.r);
  fillPoly(ctx, p, [u0 - e, vm, zr, u1 + e, vm, zr, u1 + e, v1 + e, H - 0.02, u0 - e, v1 + e, H - 0.02], xm ? snow : roof.l);
  if (xm) faceL(ctx, p, v1 + e + 0.001, u0 - e, u1 + e, H - 0.05, H - 0.02, roof.l); // eave under the snow
  if (detail >= 1 && xm) drawLights(ctx, p, sky, [[u0 - e, v1 + e, H - 0.04, u1 + e, v1 + e, H - 0.04]], 7, detail, 0.9);
}

// ═══════════════════════════════════════════════════════════════════════════
export function drawIceRink(ctx: CanvasRenderingContext2D, o: Obj, sky: SkyState, detail: number): void {
  const p = giftProj(o);
  const xm = xmasOn();
  const pts = outline();

  // paving round the rink
  flat(ctx, p, -2.9, 2.95, -2.9, 2.95, 0.002, material(sky, '#cfc8ba').base);
  if (detail >= 1) {
    const joint = alpha(sky.palette.edge, 0.08);
    for (let k = -2; k <= 2; k++) {
      seg(ctx, p, [k + 0.5, -2.9, 0.003], [k + 0.5, 2.95, 0.003], joint, 0.6);
      seg(ctx, p, [-2.9, k + 0.5, 0.003], [2.95, k + 0.5, 0.003], joint, 0.6);
    }
  }

  // the Christmas tree stands in the back corner, behind everything else
  fir(ctx, p, sky, -2.35, -2.3, 1.85, detail, o.seed + 3);

  // name board on two posts behind the ice
  {
    const bu0 = -1.25, bu1 = 1.25, bv = -2.05, z0 = 0.5, z1 = 0.74;
    seg(ctx, p, [bu0 + 0.12, bv, 0], [bu0 + 0.12, bv, z0], '#6c7480', 1.6);
    seg(ctx, p, [bu1 - 0.12, bv, 0], [bu1 - 0.12, bv, z0], '#6c7480', 1.6);
    const bm = material(sky, '#1f4f8f');
    box(ctx, p, bu0, bu1, bv - 0.05, bv, z0, z1, bm.top, bm.l, bm.r);
    if (detail >= 1) {
      faceL(ctx, p, bv + 0.002, bu0 + 0.03, bu1 - 0.03, z0 + 0.03, z0 + 0.045, emit(sky, '#9fd8ff', 0.9));
      signL(ctx, p, 'KINSBURG ICE RINK', 0, bv + 0.003, z0 + 0.155, 0.085, emit(sky, '#ffffff', 1));
      if (xm) drawLights(ctx, p, sky, [[bu0, bv + 0.01, z1, bu1, bv + 0.01, z1]], o.seed + 9, detail, 1);
    }
  }

  // skate-hire chalet at the back right
  chalet(ctx, p, sky, 0.55, 2.55, -2.85, -1.95, 0.42, '#b98a5a', detail);
  if (detail >= 1) {
    const vf = -1.95;
    faceL(ctx, p, vf + 0.002, 0.7, 1.45, 0.1, 0.32, glassColor(sky, true, 0.9)); // serving hatch
    faceL(ctx, p, vf + 0.002, 0.7, 1.45, 0.08, 0.1, material(sky, '#6b4a30').base);
    faceL(ctx, p, vf + 0.002, 1.65, 1.95, 0.0, 0.3, material(sky, '#5a3d28').base); // door
    faceL(ctx, p, vf + 0.002, 2.1, 2.4, 0.14, 0.3, glassColor(sky, true, 0.75));
    signL(ctx, p, 'SKATE HIRE', 1.55, vf + 0.003, 0.37, 0.06, emit(sky, '#fff4d8', 0.9));
    // skates hanging by their laces beside the hatch
    if (detail >= 2) for (let k = 0; k < 4; k++) {
      const x = projX(p, 0.75 + k * 0.2, vf + 0.01), y = projY(p, 0.75 + k * 0.2, vf + 0.01, 0.06);
      ctx.fillStyle = material(sky, k % 2 ? '#f2efe6' : '#2c3140').base;
      ctx.fillRect(x - 1, y - 2.5, 2, 2.5);
      ctx.fillStyle = material(sky, '#c9d2dc').base;
      ctx.fillRect(x - 1.3, y, 2.6, 0.6);
    }
    if (sky.glow > 0.05) glowDot(ctx, projX(p, 1.07, vf), projY(p, 1.07, vf, 0.2), detail >= 2 ? 20 : 13, '#ffd98a', 0.45 * sky.glow);
  }

  // cocoa stall on the left, facing the ice
  {
    const u0 = -2.85, u1 = -2.25, v0 = 0.25, v1 = 1.35;
    chalet(ctx, p, sky, u0, u1, v0, v1, 0.36, '#c9584a', detail);
    if (detail >= 1) {
      faceR(ctx, p, u1 + 0.001, v0 + 0.15, v1 - 0.15, 0.1, 0.28, glassColor(sky, true, 0.95));
      faceR(ctx, p, u1 + 0.002, v0 + 0.1, v1 - 0.1, 0.08, 0.1, material(sky, '#f2efe6').base);
      if (sky.glow > 0.05) glowDot(ctx, projX(p, u1, (v0 + v1) / 2), projY(p, u1, (v0 + v1) / 2, 0.2), detail >= 2 ? 18 : 12, '#ffcf7a', 0.45 * sky.glow);
    }
    // a little queue for hot chocolate
    if (detail >= 1) {
      const cols = ['#2f5f8f', '#e0b13a', '#7b5aa0', '#4b8a5c'];
      for (let k = 0; k < 3; k++) {
        const uu = -2.0 + 0.05 * k, vv = 0.55 + k * 0.3 + 0.08 * hash(o.seed, k, 41);
        const x = projX(p, uu, vv), y = projY(p, uu, vv, 0);
        ctx.fillStyle = alpha(sky.palette.edge, 0.2);
        ctx.fillRect(x - 1.4, y - 0.3, 3, 1.1);
        ctx.fillStyle = material(sky, cols[Math.floor(hash(o.seed, k, 42) * cols.length)]).base;
        ctx.fillRect(x - 1.1, y - 4, 2.2, 3.4);
        ctx.fillStyle = material(sky, '#e8c9a8').base;
        ctx.fillRect(x - 0.9, y - 5.3, 1.8, 1.4);
        ctx.fillStyle = material(sky, '#c8463d').base;
        ctx.fillRect(x - 1, y - 5.9, 2, 0.8);
      }
    }
  }

  // ── the ice ──
  polyAt(ctx, p, pts, 0.01);
  ctx.fillStyle = iceColor(sky);
  ctx.fill();
  if (detail >= 1) {
    ctx.save();
    polyAt(ctx, p, pts, 0.01);
    ctx.clip();
    // soft reflections of the floodlights / sky
    const sheen = alpha('#ffffff', 0.22 + 0.18 * sky.glow);
    for (const [a, b] of [[-0.6, 0.35], [0.9, 0.3], [2.1, 0.22]] as const) {
      fillPoly(ctx, p, [ICE.u0 + a, ICE.v0, 0.01, ICE.u0 + a + b, ICE.v0, 0.01, ICE.u0 + a + b + 1.6, ICE.v1, 0.01, ICE.u0 + a + 1.6, ICE.v1, 0.01], sheen);
    }
    // skate marks: faint loops round the rink
    ctx.lineWidth = 0.6;
    ctx.strokeStyle = alpha('#ffffff', 0.55);
    for (let k = 0; k < 5; k++) {
      const a = 1.1 + 0.18 * k, b = 0.9 + 0.17 * k;
      ctx.beginPath();
      for (let i = 0; i <= 40; i++) {
        const t = (i / 40) * TAU;
        const u = IC.u + Math.cos(t) * a, v = IC.v + Math.sin(t) * b;
        const x = projX(p, u, v), y = projY(p, u, v, 0.011);
        if (i) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      }
      ctx.stroke();
    }
    // centre circle and a red line, like a real rink
    ctx.strokeStyle = alpha(emit(sky, '#d23a3a', 0.4), 0.7);
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i <= 32; i++) {
      const t = (i / 32) * TAU;
      const x = projX(p, IC.u + Math.cos(t) * 0.42, IC.v + Math.sin(t) * 0.42), y = projY(p, IC.u + Math.cos(t) * 0.42, IC.v + Math.sin(t) * 0.42, 0.011);
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
    ctx.stroke();
    seg(ctx, p, [IC.u, ICE.v0, 0.011], [IC.u, ICE.v1, 0.011], alpha(emit(sky, '#d23a3a', 0.4), 0.55), 1);
    ctx.restore();
  }

  // ── the boards, back to front: the inside of the far boards, the outside of the near ones ──
  const segs: { a: [number, number]; b: [number, number]; d: number; c: string }[] = [];
  const white = material(sky, '#f6f4ee');
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const du = b[0] - a[0], dv = b[1] - a[1];
    const len = Math.hypot(du, dv) || 1;
    const nu = dv / len, nv = -du / len; // outward normal (the outline runs anticlockwise on screen)
    const s = nu + nv;
    if (Math.abs(s) < 0.02) continue;
    const pu = Math.max(s > 0 ? nu : -nu, 0), pv = Math.max(s > 0 ? nv : -nv, 0);
    const c = mix(white.l, white.r, pu / (pu + pv || 1));
    segs.push({ a, b, d: a[0] + a[1] + b[0] + b[1], c });
  }
  segs.sort((x, y) => x.d - y.d);
  for (const s of segs) fillPoly(ctx, p, [s.a[0], s.a[1], 0, s.b[0], s.b[1], 0, s.b[0], s.b[1], BOARD_Z, s.a[0], s.a[1], BOARD_Z], s.c);
  // blue capping rail along the top, with a kick strip
  polyAt(ctx, p, pts, BOARD_Z);
  ctx.lineWidth = detail >= 1 ? 1.6 : 1.1;
  ctx.strokeStyle = material(sky, '#2f6fd0').base;
  ctx.stroke();
  if (detail >= 1) {
    ctx.beginPath();
    pts.forEach(([u, v], i) => {
      if (u + v < IC.u + IC.v) return; // only the near boards show their kick strip
      const x = projX(p, u, v), y = projY(p, u, v, 0.012);
      if (i && pts[i - 1][0] + pts[i - 1][1] >= IC.u + IC.v) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    });
    ctx.lineWidth = 1;
    ctx.strokeStyle = material(sky, '#f2c230').base;
    ctx.stroke();
  }

  // benches along the front for lacing up skates
  if (detail >= 1) {
    const wood = material(sky, '#8a6a46');
    for (const [u, v] of [[-2.55, 2.0], [0.2, 2.75], [1.4, 2.75]] as const) {
      const along = v > 2.5;
      const hu = along ? 0.32 : 0.07, hv = along ? 0.07 : 0.32;
      box(ctx, p, u - hu, u + hu, v - hv, v + hv, 0.045, 0.075, wood.top, wood.l, wood.r);
    }
  }

  // floodlights at the two side corners, aimed at the ice (one at the front would stand in the middle of the view)
  const masts: [number, number][] = [[2.8, -2.7], [-2.75, 2.75]];
  for (const [u, v] of masts) mast(ctx, p, sky, u, v, 1.05, detail, IC.u, IC.v);

  // strings of lights from the top of the tree out to the masts
  if (xm && detail >= 1) {
    const top: [number, number, number] = [-2.35, -2.3, 1.55];
    drawLights(ctx, p, sky, masts.map(([u, v]) => [top[0], top[1], top[2], (top[0] + u) / 2, (top[1] + v) / 2, 0.95, u, v, 1.0]), o.seed + 21, detail, 1);
  }
  roundTree(ctx, p, sky, -2.6, -0.55, 0.6, o.seed + 5);
}

// ── skaters ──────────────────────────────────────────────────────────────────
const COATS = ['#c8463d', '#2f5f8f', '#e0b13a', '#4b8a5c', '#7b5aa0', '#e07a3a', '#2c8f9a', '#f2efe6', '#b7536f', '#34303c'];
const HATS = ['#c8463d', '#f2efe6', '#2f6fd0', '#e0b13a', '#4b8a5c'];
const N_SKATERS = 24;

export function animIceRink(ctx: CanvasRenderingContext2D, o: Obj, sky: SkyState, t: number, scale: number): void {
  if (scale < 0.4) return;
  const p = giftProj(o);
  const sec = t * 0.001;
  const skin = material(sky, '#e8c9a8').base;
  const legs = material(sky, '#2c3140').base;
  const shade = alpha(sky.palette.edge, 0.2);
  const maxA = (ICE.u1 - ICE.u0) / 2 - 0.3, maxB = (ICE.v1 - ICE.v0) / 2 - 0.3;

  interface S { u: number; v: number; coat: string; hat: string; k: number; lean: number; arms: number }
  const list: S[] = [];
  for (let i = 0; i < N_SKATERS; i++) {
    const h1 = hash(o.seed, i, 71), h2 = hash(o.seed, i, 72), h3 = hash(o.seed, i, 73);
    // couples: every fourth skater holds hands with the one before, a touch further out
    const couple = i % 4 === 3;
    const j = couple ? i - 1 : i;
    const r = 0.45 + 0.5 * hash(o.seed, j, 74) + (couple ? 0.09 : 0);
    const w = 0.32 + 0.22 * hash(o.seed, j, 75); // laps per… radians per second
    const ang = hash(o.seed, j, 76) * TAU + sec * w + (couple ? -0.06 : 0);
    // anticlockwise on screen: u, v go round the other way
    const u = IC.u + Math.cos(-ang) * maxA * r + 0.05 * Math.sin(sec * 0.9 + i);
    const v = IC.v + Math.sin(-ang) * maxB * r;
    list.push({ u, v, coat: COATS[Math.floor(h1 * COATS.length)], hat: HATS[Math.floor(h2 * HATS.length)], k: i % 7 === 5 ? 0.85 : 1.15, lean: Math.sin(sec * 3.1 + i * 1.3) * 0.5, arms: h3 < 0.3 ? 1 : 0 });
  }
  // one figure skater spinning in the centre circle
  const spin = { u: IC.u, v: IC.v, coat: '#d43b6a', hat: '', k: 0.95, lean: 0, arms: 2 };
  list.push(spin);
  list.sort((a, b) => a.u + a.v - (b.u + b.v));

  for (const s of list) {
    const x = projX(p, s.u, s.v), y = projY(p, s.u, s.v, 0.012);
    const k = s.k;
    ctx.fillStyle = shade;
    ctx.fillRect(x - 1.6 * k, y - 0.3, 3.4 * k, 1.2);
    if (scale >= 0.8 && sky.glow < 0.6) {
      // a faint reflection on the ice
      ctx.fillStyle = alpha(s === spin ? '#d43b6a' : s.coat, 0.18);
      ctx.fillRect(x - 1 * k, y + 0.6, 2 * k, 2.2 * k);
    }
    const lx = s.lean * 0.6;
    ctx.fillStyle = legs;
    ctx.fillRect(x - 1 * k, y - 2.2 * k, 0.9 * k, 2.2 * k);
    ctx.fillRect(x + 0.2 * k + lx * 0.3, y - 2.2 * k, 0.9 * k, 2.2 * k);
    ctx.fillStyle = material(sky, s.coat).base;
    ctx.fillRect(x - 1.2 * k + lx, y - 5 * k, 2.4 * k, 2.9 * k);
    if (s.arms === 2) {
      // spinning: arms out, turning
      const a = sec * 9;
      const ax = Math.cos(a) * 3.2, ay = Math.sin(a) * 1.1;
      ctx.beginPath();
      ctx.moveTo(x - ax, y - 4.2 - ay);
      ctx.lineTo(x + ax, y - 4.2 + ay);
      ctx.lineWidth = 0.9;
      ctx.strokeStyle = material(sky, s.coat).base;
      ctx.stroke();
    } else if (s.arms === 1 && scale >= 0.8) {
      ctx.fillRect(x - 2.6 * k + lx, y - 4.6 * k, 5.2 * k, 0.7 * k); // arms out for balance
    }
    ctx.fillStyle = skin;
    ctx.fillRect(x - 0.9 * k + lx, y - 6.3 * k, 1.8 * k, 1.4 * k);
    if (s.hat) {
      ctx.fillStyle = material(sky, s.hat).base;
      ctx.fillRect(x - 1 * k + lx, y - 6.9 * k, 2 * k, 0.8 * k);
      if (scale >= 0.8) {
        ctx.fillStyle = material(sky, '#f2efe6').base;
        ctx.fillRect(x - 0.4 * k + lx, y - 7.4 * k, 0.8 * k, 0.6 * k); // bobble
      }
    }
    if (scale >= 0.8 && s !== spin) {
      ctx.fillStyle = material(sky, s.hat || '#c8463d').base;
      ctx.fillRect(x - 1.2 * k + lx, y - 5.1 * k, 2.4 * k, 0.6 * k); // scarf
    }
  }
}
