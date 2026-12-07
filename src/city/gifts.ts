// Christmas 2026 gifts to the town: the airport (terminal, control tower, hangar, runway with a
// plane that taxis / takes off / lands), the soccer stadium, Fort Kinsburg and two churches.
// Same iso conventions as objects.ts / services.ts: u runs to the lower right, v to the lower
// left; the +v (left) and +u (right) faces are the visible ones. z is in tile widths (64 px).
import { COLORS, ROOFS, WALLS, alpha, mix, type SkyState } from '../theme';
import { HH, HW, box, fillPoly, glassColor, groundEllipse, hash, material, projX, projY, wallMat, type Proj } from './iso';
import type { Obj } from './model';
import { drawLights, snowFace, snowMat, snowTop, xmasOn } from './xmas';
import { hipRoof, windowRow } from './services';

const TAU = Math.PI * 2;

export const giftProj = (o: Obj): Proj => {
  const gx = o.x + o.w / 2, gy = o.y + o.h / 2;
  return { cx: (gx - gy) * HW, cy: (gx + gy) * HH, s: 64 };
};
const sub = (p: Proj, u: number, v: number): Proj => ({ cx: projX(p, u, v), cy: projY(p, u, v, 0), s: p.s });

// ── little helpers ───────────────────────────────────────────────────────────
/** Flat rectangle on the +v (left) face at depth v. */
export const faceL = (ctx: CanvasRenderingContext2D, p: Proj, v: number, u0: number, u1: number, z0: number, z1: number, c: string) =>
  fillPoly(ctx, p, [u0, v, z0, u1, v, z0, u1, v, z1, u0, v, z1], c);
/** Flat rectangle on the +u (right) face at depth u. */
export const faceR = (ctx: CanvasRenderingContext2D, p: Proj, u: number, v0: number, v1: number, z0: number, z1: number, c: string) =>
  fillPoly(ctx, p, [u, v1, z0, u, v0, z0, u, v0, z1, u, v1, z1], c);
/** Flat rectangle lying on the ground (or at height z). */
export const flat = (ctx: CanvasRenderingContext2D, p: Proj, u0: number, u1: number, v0: number, v1: number, z: number, c: string) =>
  fillPoly(ctx, p, [u0, v0, z, u1, v0, z, u1, v1, z, u0, v1, z], c);
export const seg = (ctx: CanvasRenderingContext2D, p: Proj, a: readonly [number, number, number], b: readonly [number, number, number], color: string, w: number) => {
  ctx.beginPath();
  ctx.moveTo(projX(p, a[0], a[1]), projY(p, a[0], a[1], a[2]));
  ctx.lineTo(projX(p, b[0], b[1]), projY(p, b[0], b[1], b[2]));
  ctx.lineWidth = w;
  ctx.strokeStyle = color;
  ctx.stroke();
};
export function shadowOf(ctx: CanvasRenderingContext2D, p: Proj, sky: SkyState, r: number, a = 0.15): void {
  groundEllipse(ctx, p, 0, 0, 0, r);
  ctx.fillStyle = alpha(sky.palette.edge, a);
  ctx.fill();
}
/** A colour that glows at night (lit windows, signs). */
export const emit = (sky: SkyState, c: string, k = 0.6) => mix(material(sky, c).base, c, k * sky.glow);
export const warm = (sky: SkyState, c: string, k = 0.85) => mix(material(sky, c).base, mix(c, COLORS.glow, 0.5), k * sky.glow);
export const lighten = (c: string, t: number) => mix(c, '#ffffff', t);

/** Text lying on the +v face (reads left to right), `size` = glyph height in tiles. */
export function signL(ctx: CanvasRenderingContext2D, p: Proj, text: string, u: number, v: number, z: number, size: number, color: string): void {
  ctx.save();
  const k = size / 10;
  ctx.transform(32 * k, 16 * k, 0, 64 * k, projX(p, u, v), projY(p, u, v, z));
  ctx.font = '700 10px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = color;
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

/** A soft glowing dot (lamps, lights). */
export function glowDot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, a: number): void {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, alpha(color, a));
  g.addColorStop(1, alpha(color, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
}

/** Closed polygon from [u,v,z] triples with an arc, helper for arch outlines on the +v face. */
function archL(c: number, halfW: number, z0: number, zSpring: number, zTop: number, v: number, n = 6): number[] {
  const pts: number[] = [c - halfW, v, z0, c + halfW, v, z0, c + halfW, v, zSpring];
  for (let i = 1; i < n; i++) {
    const a = (i / n) * Math.PI;
    pts.push(c + halfW * Math.cos(a), v, zSpring + (zTop - zSpring) * Math.sin(a));
  }
  pts.push(c - halfW, v, zSpring);
  return pts;
}

// ── planes ───────────────────────────────────────────────────────────────────
/**
 * A small airliner seen from iso: shadow, wings, fuselage, tail. Position (u,v,z) in the
 * projector's object space, heading (hu,hv) on the ground. Cheap enough to call every frame.
 */
const PLANE_K = 1.4;
export function drawPlane(
  ctx: CanvasRenderingContext2D, p: Proj, sky: SkyState, u: number, v: number, z: number,
  hu: number, hv: number, finColor: string, t: number, a = 1, moving = false,
): void {
  const len = Math.hypot(hu, hv) || 1;
  hu /= len; hv /= len;
  const pu = -hv, pv = hu;
  const P = (aa: number, bb: number, zz: number, ground = false): [number, number] => {
    const uu = u + (hu * aa + pu * bb) * PLANE_K, vv = v + (hv * aa + pv * bb) * PLANE_K;
    return [projX(p, uu, vv), projY(p, uu, vv, ground ? zz : z + zz * PLANE_K)];
  };
  const poly = (pts: [number, number][], color: string) => {
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  };
  const body = material(sky, '#f3f0e8');
  const wing = material(sky, '#dad6cc');
  const fin = material(sky, finColor);
  const dark = material(sky, '#4b5062').base;
  ctx.save();
  ctx.globalAlpha = a;
  // shadow on the ground, shrinking and sliding with height
  {
    const sa = 0.2 * (z > 0.02 ? Math.max(0.35, 1 - z * 0.2) : 1);
    const k = z > 0.02 ? 1 : 1;
    const sh = alpha(sky.palette.edge, sa * Math.max(0.3, 1 - sky.darkness * 0.5));
    poly([P(0.5, 0, 0, true), P(0.25, 0.06 * k, 0, true), P(-0.5, 0.02, 0, true), P(-0.5, -0.02, 0, true), P(0.25, -0.06, 0, true)], sh);
    poly([P(0.1, 0, 0, true), P(-0.2, 0.5 * k, 0, true), P(-0.3, 0.5, 0, true), P(-0.15, 0, 0, true), P(-0.3, -0.5, 0, true), P(-0.2, -0.5, 0, true)], sh);
  }
  const wingPoly = (s: number, zz: number, c: string) =>
    poly([P(0.1, 0.03 * s, zz), P(-0.16, 0.5 * s, zz + 0.012), P(-0.27, 0.5 * s, zz + 0.012), P(-0.14, 0.03 * s, zz)], c);
  // the wing further from the camera goes first
  const farS = P(0, 0.5, 0)[1] < P(0, -0.5, 0)[1] ? 1 : -1;
  wingPoly(farS, 0.05, wing.dark);
  // fuselage: darker belly, lighter back
  const fus = (zz: number, c: string, w: number) =>
    poly([P(0.52, 0, zz), P(0.36, w * 0.8, zz), P(0.1, w, zz), P(-0.3, w * 0.7, zz), P(-0.52, w * 0.18, zz), P(-0.52, -w * 0.18, zz), P(-0.3, -w * 0.7, zz), P(0.1, -w, zz), P(0.36, -w * 0.8, zz)], c);
  fus(0.035, body.dark, 0.062);
  fus(0.085, body.top, 0.058);
  // cockpit windows and a livery stripe
  poly([P(0.4, 0.03, 0.092), P(0.47, 0.012, 0.092), P(0.47, -0.012, 0.092), P(0.4, -0.03, 0.092)], dark);
  ctx.beginPath();
  const s0 = P(0.3, 0, 0.094), s1 = P(-0.34, 0, 0.094);
  ctx.moveTo(s0[0], s0[1]);
  ctx.lineTo(s1[0], s1[1]);
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = fin.base;
  ctx.stroke();
  wingPoly(-farS, 0.05, wing.top);
  // engines under the wings
  for (const s of [1, -1]) {
    const e0 = P(0.06, 0.2 * s, 0.03), e1 = P(-0.13, 0.2 * s, 0.03);
    ctx.beginPath();
    ctx.moveTo(e0[0], e0[1]);
    ctx.lineTo(e1[0], e1[1]);
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.strokeStyle = dark;
    ctx.stroke();
    ctx.lineCap = 'butt';
  }
  // tailplane and fin
  poly([P(-0.38, 0.02, 0.095), P(-0.5, 0.2, 0.1), P(-0.56, 0.2, 0.1), P(-0.48, 0.02, 0.095)], wing.top);
  poly([P(-0.38, -0.02, 0.095), P(-0.5, -0.2, 0.1), P(-0.56, -0.2, 0.1), P(-0.48, -0.02, 0.095)], wing.dark);
  poly([P(-0.3, 0, 0.1), P(-0.5, 0, 0.1), P(-0.55, 0, 0.3), P(-0.46, 0, 0.3)], fin.base);
  // night lights: wing-tip red/green, white tail strobe, a landing light when rolling
  if (sky.glow > 0.05) {
    const g = sky.glow;
    const r = P(-0.2, 0.5, 0.06), l = P(-0.2, -0.5, 0.06);
    glowDot(ctx, r[0], r[1], 5, '#ff5050', 0.9 * g);
    glowDot(ctx, l[0], l[1], 5, '#5dff8a', 0.9 * g);
    if (((t * 0.001) % 1.1) < 0.12) {
      const tl = P(-0.55, 0, 0.3);
      glowDot(ctx, tl[0], tl[1], 7, '#ffffff', g);
    }
    if (moving) {
      const nl = P(0.5, 0, 0.08);
      glowDot(ctx, nl[0], nl[1], 11, '#fff3c4', 0.85 * g);
    }
  }
  ctx.restore();
}

// ── airport: terminal ────────────────────────────────────────────────────────
const JET_BRIDGES = [-2, 0.3, 2.1];

export function drawTerminal(ctx: CanvasRenderingContext2D, o: Obj, sky: SkyState, detail: number): void {
  const p = giftProj(o);
  const pal = sky.palette;
  const U = o.w / 2 - 0.15, VB = -o.h / 2 + 0.2, VF = 1.12, H = 0.46;
  const concrete = wallMat(sky, '#efe8da');
  const plinth = material(sky, '#9aa3ad');
  const roofM = material(sky, '#e9e5dc');
  const vault = material(sky, '#dfe6ec');
  const teal = material(sky, ROOFS[3]);
  shadowOf(ctx, p, sky, Math.max(o.w, o.h) * 0.45, 0.08);

  // back block (check-in) and the glazed hall in front of it
  box(ctx, p, -U, U, VB, 0.35, 0.02, H, null, concrete.l, concrete.r);
  box(ctx, p, -U, U, 0.35, VF, 0.02, H, null, concrete.l, concrete.r);
  if (detail >= 1) {
    windowRow(ctx, p, sky, 'r', U + 0.001, VB, VF, 0.17, 0.33, 5, o.seed);
    // glass front: continuous panels with slim mullions
    const n = 18, a0 = -U + 0.08, a1 = U - 0.08, span = (a1 - a0) / n;
    for (let k = 0; k < n; k++) {
      const c = glassColor(sky, hash(o.seed, k) < 0.85, 0.5 + 0.5 * hash(o.seed, k + 5));
      faceL(ctx, p, VF + 0.001, a0 + span * k + 0.008, a0 + span * (k + 1) - 0.008, 0.1, H - 0.05, c);
    }
    faceL(ctx, p, VF + 0.002, a0, a1, 0.255, 0.268, plinth.base);
  } else {
    faceL(ctx, p, VF + 0.001, -U + 0.08, U - 0.08, 0.1, H - 0.05, glassColor(sky, true, 0.7));
  }
  faceL(ctx, p, VF + 0.001, -U, U, 0.02, 0.09, plinth.l);

  // flat roof slab with an overhang, snow on top
  const RO = 0.12;
  box(ctx, p, -U - RO, U + RO, VB - 0.1, VF + 0.28, H, H + 0.07, roofM.top, roofM.l, roofM.r);
  if (xmasOn()) snowTop(ctx, p, sky, -U - RO, U + RO, VB - 0.1, VF + 0.28, H + 0.07, 0.05);
  if (detail >= 1) {
    for (let k = -2; k <= 2; k++) seg(ctx, p, [k * 1.15, VF + 0.27, 0.02], [k * 1.15, VF + 0.27, H], plinth.dark, 1.4);
  }

  // curved roof over the concourse: a barrel vault along u
  {
    const u0 = -1.95, u1 = 1.95, v0 = -0.05, b = 0.82, rise = 0.27, z0 = H + 0.07, n = 8;
    const vz = (th: number): [number, number] => [v0 + b * Math.cos(th), z0 + rise * Math.sin(th)];
    for (let i = n - 1; i >= 0; i--) {
      const ta = (Math.PI * i) / n, tb = (Math.PI * (i + 1)) / n;
      const [va, za] = vz(ta), [vb, zb] = vz(tb);
      const tm = (ta + tb) / 2;
      const nv = (Math.cos(tm) / b) / Math.hypot(Math.cos(tm) / b, Math.sin(tm) / rise);
      const c = nv > 0 ? mix(vault.top, vault.l, nv) : mix(vault.top, vault.r, -nv * 0.7);
      fillPoly(ctx, p, [u0, va, za, u1, va, za, u1, vb, zb, u0, vb, zb], c);
      if (i === 0 && detail >= 1) {
        // the low clerestory band is glass
        const m = 12, sp = (u1 - u0) / m;
        for (let k = 0; k < m; k++) {
          const gc = glassColor(sky, hash(o.seed, k, 3) < 0.85, hash(o.seed, k, 4));
          fillPoly(ctx, p, [u0 + sp * k + 0.012, va, za + 0.003, u0 + sp * (k + 1) - 0.012, va, za + 0.003, u0 + sp * (k + 1) - 0.012, vb, zb, u0 + sp * k + 0.012, vb, zb], gc);
        }
      }
    }
    // arched end cap on the right
    const cap: number[] = [];
    for (let i = 0; i <= n; i++) {
      const [vv, zz] = vz((Math.PI * i) / n);
      cap.push(u1, vv, zz);
    }
    fillPoly(ctx, p, cap, vault.r);
    if (xmasOn()) {
      const sn = snowMat(sky);
      for (let i = 3; i < 6; i++) {
        const ta = (Math.PI * i) / n, tb = (Math.PI * (i + 1)) / n;
        const [va, za] = vz(ta), [vb, zb] = vz(tb);
        fillPoly(ctx, p, [u0 + 0.04, va, za + 0.002, u1 - 0.04, va, za + 0.002, u1 - 0.04, vb, zb + 0.002, u0 + 0.04, vb, zb + 0.002], sn.top);
      }
    }
  }

  // name sign standing on the canopy
  if (detail >= 1) {
    const sv = VF + 0.24, su0 = -1.15, su1 = 1.15, sz0 = H + 0.075, sz1 = H + 0.2;
    box(ctx, p, su0, su1, sv - 0.03, sv, sz0, sz1, teal.top, teal.l, teal.r);
    if (detail >= 2) signL(ctx, p, 'KINSBURG INTERNATIONAL', 0, sv + 0.001, sz0 + 0.04, 0.052, emit(sky, '#fffaf0', 0.9));
  }

  // jet bridges to the apron
  for (let i = 0; i < JET_BRIDGES.length; i++) {
    const u = JET_BRIDGES[i];
    const vEnd = 2.55;
    const tube = material(sky, '#c9ced4');
    box(ctx, p, u - 0.07, u + 0.07, VF, vEnd, 0.1, 0.22, tube.top, tube.l, tube.r);
    box(ctx, p, u - 0.11, u + 0.11, vEnd - 0.14, vEnd + 0.05, 0.08, 0.25, tube.top, tube.l, tube.r);
    box(ctx, p, u - 0.02, u + 0.02, vEnd - 0.1, vEnd - 0.06, 0, 0.1, null, plinth.l, plinth.r);
    if (detail >= 1) faceL(ctx, p, vEnd + 0.051, u - 0.08, u + 0.08, 0.13, 0.2, glassColor(sky, true, 0.6));
  }
  // parked planes at the gates
  if (detail >= 1) {
    drawPlane(ctx, p, sky, 0.3, 3.4, 0, 0, -1, '#c8463d', 0);
    drawPlane(ctx, p, sky, 2.1, 3.4, 0, 0, -1, '#2f8f87', 0);
  }
  if (xmasOn() && detail >= 1) {
    drawLights(ctx, p, sky, [[-U - RO, VF + 0.29, H + 0.01, U + RO, VF + 0.29, H + 0.01], [U + RO + 0.01, VF + 0.29, H + 0.01, U + RO + 0.01, VB - 0.1, H + 0.01]], o.seed, detail, 1.0);
  }
  void pal;
}

// ── airport: control tower ───────────────────────────────────────────────────
export const TOWER_BEACON_Z = 2.12;
export const TOWER_CAB_Z = 1.95;

export function drawControlTower(ctx: CanvasRenderingContext2D, o: Obj, sky: SkyState, detail: number): void {
  const p = giftProj(o);
  const pal = sky.palette;
  const conc = wallMat(sky, '#ece5d6');
  const red = material(sky, '#c8463d');
  const trim = material(sky, '#8d96a2');
  const slab = material(sky, '#d8d3c8');
  shadowOf(ctx, p, sky, 0.62, 0.15);
  // base building
  box(ctx, p, -0.4, 0.4, -0.4, 0.4, 0, 0.26, conc.top, conc.l, conc.r);
  if (detail >= 1) {
    windowRow(ctx, p, sky, 'l', 0.401, -0.4, 0.4, 0.09, 0.19, 3, o.seed);
    windowRow(ctx, p, sky, 'r', 0.401, -0.4, 0.4, 0.09, 0.19, 3, o.seed + 3);
  }
  box(ctx, p, -0.43, 0.43, -0.43, 0.43, 0.26, 0.3, null, trim.l, trim.r);
  // shaft
  box(ctx, p, -0.15, 0.15, -0.15, 0.15, 0.3, 1.62, null, conc.l, conc.r);
  // red/white aviation bands near the top
  for (const [z0, z1] of [[1.1, 1.24], [1.38, 1.52]] as const) {
    faceL(ctx, p, 0.151, -0.15, 0.15, z0, z1, red.l);
    faceR(ctx, p, 0.151, -0.15, 0.15, z0, z1, red.r);
  }
  if (detail >= 1) {
    for (const z of [0.55, 0.8]) {
      faceL(ctx, p, 0.151, -0.04, 0.04, z, z + 0.1, glassColor(sky, hash(o.seed, z * 9) < 0.6, 0.6));
    }
  }
  // cab: flared base, glass ring, roof slab
  box(ctx, p, -0.3, 0.3, -0.3, 0.3, 1.62, 1.7, trim.top, trim.l, trim.r);
  const gl = glassColor(sky, true, 0.85);
  const glR = mix(gl, pal.edge, 0.25 * (1 - sky.glow));
  box(ctx, p, -0.27, 0.27, -0.27, 0.27, 1.7, 1.93, null, gl, glR);
  if (detail >= 1) {
    const mullion = mix(trim.dark, pal.edge, 0.3);
    for (let k = -1; k <= 1; k++) {
      seg(ctx, p, [k * 0.18, 0.272, 1.7], [k * 0.18, 0.272, 1.93], mullion, 1.1);
      seg(ctx, p, [0.272, k * 0.18, 1.7], [0.272, k * 0.18, 1.93], mullion, 1.1);
    }
    seg(ctx, p, [-0.27, 0.272, 1.815], [0.27, 0.272, 1.815], mullion, 0.8);
  }
  box(ctx, p, -0.36, 0.36, -0.36, 0.36, 1.93, 1.99, slab.top, slab.l, slab.r);
  if (xmasOn()) snowTop(ctx, p, sky, -0.36, 0.36, -0.36, 0.36, 1.99, 0.03);
  // mast and beacon housing
  seg(ctx, p, [0.15, -0.15, 1.99], [0.15, -0.15, 2.18], trim.dark, 1.2);
  seg(ctx, p, [0, 0, 1.99], [0, 0, 2.08], trim.dark, 1.6);
  ctx.beginPath();
  ctx.arc(projX(p, 0, 0), projY(p, 0, 0, TOWER_BEACON_Z - 0.03), 2.4, 0, TAU);
  ctx.fillStyle = emit(sky, '#fff1c4', 0.8);
  ctx.fill();
  if (xmasOn() && detail >= 1) {
    drawLights(ctx, p, sky, [[-0.37, 0.37, 1.95, 0.37, 0.37, 1.95, 0.37, -0.37, 1.95], [-0.44, 0.44, 0.31, 0.44, 0.44, 0.31, 0.44, -0.44, 0.31]], o.seed, detail, 0.85);
  }
}

// ── airport: hangar ──────────────────────────────────────────────────────────
export function drawHangar(ctx: CanvasRenderingContext2D, o: Obj, sky: SkyState, detail: number): void {
  const p = giftProj(o);
  const pal = sky.palette;
  const a = o.w / 2 - 0.2, V = o.h / 2 - 0.15, hw = 0.22, rise = 0.44, n = 10;
  const wall = wallMat(sky, '#d9d2c2');
  const roof = material(sky, '#7d8fa3');
  const trim = material(sky, '#8f98a3');
  shadowOf(ctx, p, sky, Math.max(o.w, o.h) * 0.5, 0.15);
  // foundation
  box(ctx, p, -a - 0.05, a + 0.05, -V - 0.05, V + 0.05, 0, 0.03, trim.top, trim.l, trim.r);
  // right wall
  faceR(ctx, p, a, -V, V, 0.03, hw, wall.r);
  if (detail >= 1) {
    for (let k = 0; k < 4; k++) faceR(ctx, p, a + 0.001, -V + 0.25 + k * 0.65, -V + 0.25 + k * 0.65 + 0.28, 0.11, 0.17, glassColor(sky, hash(o.seed, k) < 0.7, hash(o.seed, k + 2)));
  }
  // curved roof: strips from the left eave over the ridge to the right eave
  const uz = (th: number): [number, number] => [a * Math.cos(th), hw + rise * Math.sin(th)];
  for (let i = n - 1; i >= 0; i--) {
    const ta = (Math.PI * i) / n, tb = (Math.PI * (i + 1)) / n;
    const [ua, za] = uz(ta), [ub, zb] = uz(tb);
    const tm = (ta + tb) / 2;
    const nu = (Math.cos(tm) / a) / Math.hypot(Math.cos(tm) / a, Math.sin(tm) / rise);
    const c = nu > 0 ? mix(roof.top, roof.r, nu * 0.9) : mix(roof.top, roof.l, -nu * 0.9);
    // strip: from the back (v=-V) to the front (v=+V)
    fillPoly(ctx, p, [ua, -V, za, ub, -V, zb, ub, V, zb, ua, V, za], c);
  }
  if (detail >= 1) {
    // ribs across the vault
    for (let k = 1; k < 7; k++) {
      const vv = -V + (k * 2 * V) / 7;
      ctx.beginPath();
      for (let i = 0; i <= n; i++) {
        const [uu, zz] = uz((Math.PI * i) / n);
        const x = projX(p, uu, vv), y = projY(p, uu, vv, zz);
        if (i) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      }
      ctx.strokeStyle = alpha(roof.dark, 0.35);
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }
  }
  if (xmasOn()) {
    const sn = snowMat(sky);
    for (let i = 3; i < 7; i++) {
      const ta = (Math.PI * i) / n, tb = (Math.PI * (i + 1)) / n;
      const [ua, za] = uz(ta), [ub, zb] = uz(tb);
      fillPoly(ctx, p, [ua, -V + 0.03, za + 0.002, ub, -V + 0.03, zb + 0.002, ub, V - 0.03, zb + 0.002, ua, V - 0.03, za + 0.002], i < 5 ? sn.top : sn.r);
    }
  }
  // front end: the arch face with the big door
  const arch: number[] = [-a, V, 0.03, a, V, 0.03];
  for (let i = 0; i <= n; i++) {
    const [uu, zz] = uz((Math.PI * i) / n);
    arch.push(uu, V, zz);
  }
  fillPoly(ctx, p, arch, mix(wall.l, wall.base, 0.5));
  // door opening: dark inside, warm at night
  const dw = 1.05, dz1 = 0.4;
  const inside = mix(material(sky, '#4a4f60').base, COLORS.glow, 0.4 * sky.glow);
  fillPoly(ctx, p, archL(0, dw, 0.03, dz1 - 0.08, dz1 + 0.03, V + 0.002, 8), inside);
  // plane nose peeking out of the hangar: wings, round fuselage, windscreen, engines
  {
    const nv = V + 0.004;
    const body = material(sky, '#f3f0e8');
    const wingC = material(sky, '#d9d5cb').base;
    faceL(ctx, p, nv, -0.9, 0.9, 0.12, 0.16, wingC);
    for (const eu of [-0.38, 0.38]) {
      const ring: number[] = [];
      for (let i = 0; i < 12; i++) ring.push(eu + 0.065 * Math.cos((i / 12) * TAU), nv + 0.001, 0.1 + 0.065 * Math.sin((i / 12) * TAU));
      fillPoly(ctx, p, ring, material(sky, '#5a6070').base);
    }
    const fus: number[] = [];
    for (let i = 0; i < 16; i++) fus.push(0.15 * Math.cos((i / 16) * TAU), nv + 0.002, 0.22 + 0.15 * Math.sin((i / 16) * TAU));
    fillPoly(ctx, p, fus, body.l);
    faceL(ctx, p, nv + 0.003, -0.1, 0.1, 0.27, 0.32, material(sky, '#4b5062').base);
    faceL(ctx, p, nv + 0.003, -0.14, 0.14, 0.2, 0.225, material(sky, '#c8463d').base);
  }
  // sliding door leaves at the sides
  if (detail >= 1) {
    const leaf = material(sky, '#8e9aa8');
    const lf = mix(leaf.l, leaf.base, 0.4);
    faceL(ctx, p, V + 0.003, -a + 0.08, -dw, 0.03, 0.31, lf);
    faceL(ctx, p, V + 0.003, dw, a - 0.08, 0.03, 0.31, lf);
    for (let k = 0; k < 6; k++) {
      const z = 0.07 + k * 0.045;
      seg(ctx, p, [-a + 0.08, V + 0.004, z], [-dw, V + 0.004, z], leaf.dark, 0.7);
      seg(ctx, p, [dw, V + 0.004, z], [a - 0.08, V + 0.004, z], leaf.dark, 0.7);
    }
    // number plate above the door
    if (detail >= 2) signL(ctx, p, 'HANGAR 1', 0, V + 0.003, 0.5, 0.05, emit(sky, '#fff6dc', 0.8));
  }
  // window row above the door glows
  if (detail >= 1 && sky.glow > 0.05) {
    faceL(ctx, p, V + 0.003, -0.32, 0.32, 0.58, 0.6, warm(sky, '#ffe49a', 0.9));
  }
  if (xmasOn() && detail >= 1) {
    const path: number[] = [];
    for (let i = 0; i <= n; i++) {
      const [uu, zz] = uz((Math.PI * i) / n);
      path.push(uu, V + 0.012, zz + 0.012);
    }
    drawLights(ctx, p, sky, [path], o.seed, detail, 0.95);
  }
  void pal;
}

// ── airport: runway ──────────────────────────────────────────────────────────
export const RUNWAY_STAND = { u: -5, v: -5.6 };

export function drawRunway(ctx: CanvasRenderingContext2D, o: Obj, sky: SkyState, detail: number): void {
  const p = giftProj(o);
  const pal = sky.palette;
  const U = o.w / 2 - 0.02, V = o.h / 2;
  const shoulder = material(sky, '#767a83').base;
  const asphalt = material(sky, '#585d69').base;
  const white = mix('#f6f3ea', pal.skyTop, 0.5 * sky.darkness);
  const yellow = mix('#f0c24a', pal.skyTop, 0.4 * sky.darkness);
  // taxiway connecting the apron (v = -2.5) to the runway edge, plus the apron lead-in line
  flat(ctx, p, -5.3, -4.7, -2.55, -V + 0.02, 0.002, asphalt);
  flat(ctx, p, U * -1, U, -V, V, 0.003, shoulder);
  flat(ctx, p, -U, U, -V + 0.13, V - 0.13, 0.004, asphalt);
  seg(ctx, p, [RUNWAY_STAND.u, -2.5, 0.005], [RUNWAY_STAND.u, -V + 0.1, 0.005], yellow, 1.2);
  if (detail >= 1) {
    seg(ctx, p, [RUNWAY_STAND.u, RUNWAY_STAND.v + 0.65, 0.005], [RUNWAY_STAND.u, -2.5, 0.005], yellow, 1.2);
    // taxi line curving onto the runway
    ctx.beginPath();
    const tr = 1.2;
    for (let i = 0; i <= 10; i++) {
      const th = Math.PI - (i / 10) * (Math.PI / 2);
      const uu = RUNWAY_STAND.u + tr + tr * Math.cos(th), vv = -tr + tr * Math.sin(th);
      const x = projX(p, uu, vv), y = projY(p, uu, vv, 0.005);
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
    ctx.strokeStyle = yellow;
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
  // edge lines, centre dashes
  flat(ctx, p, -U + 0.1, U - 0.1, -V + 0.2, -V + 0.24, 0.005, white);
  flat(ctx, p, -U + 0.1, U - 0.1, V - 0.24, V - 0.2, 0.005, white);
  for (let k = -7; k <= 7; k++) flat(ctx, p, k - 0.28, k + 0.28, -0.03, 0.03, 0.005, white);
  // thresholds
  for (const s of [-1, 1]) {
    for (let k = -4; k <= 4; k++) {
      if (k === 0) continue;
      const v = k * 0.22 - Math.sign(k) * 0.0;
      flat(ctx, p, s * (U - 0.78), s * (U - 0.28), v - 0.05, v + 0.05, 0.005, white);
    }
    if (detail >= 1) {
      // touchdown zone bars
      for (const d of [3.7, 5.2]) {
        for (const vv of [-0.42, 0.42]) flat(ctx, p, s * d - 0.22, s * d + 0.22, vv - 0.07, vv + 0.07, 0.005, white);
      }
    }
  }
  // runway numbers painted flat
  if (detail >= 1) {
    for (const [txt, u] of [['09', -U + 1.5], ['27', U - 1.5]] as const) {
      ctx.save();
      const k = 0.62 / 10;
      // reads along the runway (X along u), top of the glyphs toward the far edge (-v)
      ctx.transform(32 * k, 16 * k, -32 * k, 16 * k, projX(p, u - 0.3, 0.3), projY(p, u - 0.3, 0.3, 0.006));
      ctx.font = '700 10px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillStyle = white;
      ctx.fillText(txt, 0, 0);
      ctx.restore();
    }
  }
  // edge lights, threshold lights (green / red)
  const lit = sky.glow > 0.05;
  const lampCol = lit ? mix(mix('#f2efe0', pal.skyTop, 0.2), COLORS.glow, 0.5 * sky.glow) : mix('#e9e6dc', asphalt, 0.35);
  ctx.fillStyle = lampCol;
  for (const s of [-1, 1]) {
    for (let k = -U + 0.5; k <= U - 0.4; k += 1) {
      const x = projX(p, k, s * (V - 0.07)), y = projY(p, k, s * (V - 0.07), 0.01);
      ctx.fillRect(x - 0.9, y - 0.9, 1.8, 1.8);
    }
  }
  const endCols: [number, string][] = [[-U + 0.04, '#58f08a'], [U - 0.04, '#ff5a4a']];
  for (const [u, c] of endCols) {
    ctx.fillStyle = lit ? c : mix(c, asphalt, 0.45);
    for (let v = -1.2; v <= 1.21; v += 0.3) {
      const x = projX(p, u, v), y = projY(p, u, v, 0.01);
      ctx.fillRect(x - 0.9, y - 0.9, 1.8, 1.8);
    }
  }
  if (lit && detail >= 1) {
    for (const s of [-1, 1]) {
      for (let k = -U + 0.5; k <= U - 0.4; k += 1) {
        glowDot(ctx, projX(p, k, s * (V - 0.07)), projY(p, k, s * (V - 0.07), 0.01), detail >= 2 ? 6 : 4.5, COLORS.glow, 0.55 * sky.glow);
      }
    }
    for (const [u, c] of endCols) {
      for (let v = -1.2; v <= 1.21; v += 0.6) glowDot(ctx, projX(p, u, v), projY(p, u, v, 0.01), 5.5, c, 0.6 * sky.glow);
    }
  }
  // wind sock at the apron side
  if (detail >= 1) {
    const su = 5.4, sv = -V + 0.08;
    seg(ctx, p, [su, sv, 0], [su, sv, 0.34], material(sky, '#e6e2d8').base, 1.3);
    const sock = [[su, sv, 0.34], [su + 0.3, sv + 0.04, 0.3], [su + 0.3, sv + 0.04, 0.24], [su, sv, 0.28]];
    fillPoly(ctx, p, sock.flat(), material(sky, '#e8762d').base);
    fillPoly(ctx, p, [su + 0.1, sv + 0.013, 0.325, su + 0.17, sv + 0.025, 0.31, su + 0.17, sv + 0.025, 0.25, su + 0.1, sv + 0.013, 0.27], material(sky, '#f6f3ea').base);
  }
}

// ── airport: plane timeline ──────────────────────────────────────────────────
export const AIRPORT_LOOP = 80; // seconds
const STAND_U = RUNWAY_STAND.u, STAND_V = RUNWAY_STAND.v, TURN_R = 1.2;
const LEG1 = -TURN_R - STAND_V;
const ARC = (TURN_R * Math.PI) / 2;
const TAXI_LEN = LEG1 + ARC;
const sm = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

interface PlanePose { u: number; v: number; z: number; hu: number; hv: number; a: number; moving: boolean }

/** Position at distance s along the taxi route (stand -> line-up), heading toward the runway. */
function taxiAt(s: number): { u: number; v: number; hu: number; hv: number } {
  if (s <= LEG1) return { u: STAND_U, v: STAND_V + s, hu: 0, hv: 1 };
  const th = Math.PI - (s - LEG1) / TURN_R;
  return { u: STAND_U + TURN_R + TURN_R * Math.cos(th), v: -TURN_R + TURN_R * Math.sin(th), hu: Math.sin(th), hv: -Math.cos(th) };
}
const LINEUP_U = STAND_U + TURN_R;
const CLIMB_END = 17, APPROACH_START = 17, FLY_Z = 3.2, TOUCHDOWN_U = 5;

/** The plane's pose at loop time tt (0..80 s), or null while it is away. One plane: lands, turns round, leaves. */
export function planePose(tt: number): PlanePose | null {
  // departure
  if (tt < 3) return { u: STAND_U, v: STAND_V, z: 0, hu: 0, hv: 1, a: 1, moving: false };
  if (tt < 9) {
    const q = taxiAt(sm((tt - 3) / 6) * TAXI_LEN);
    return { ...q, z: 0, a: 1, moving: true };
  }
  if (tt < 11) return { u: LINEUP_U, v: 0, z: 0, hu: 1, hv: 0, a: 1, moving: false };
  if (tt < 19) {
    const k = (tt - 11) / 8;
    return { u: LINEUP_U + (TOUCHDOWN_U - LINEUP_U + 0.4) * k * k, v: 0, z: 0, hu: 1, hv: 0, a: 1, moving: true };
  }
  if (tt < 31) {
    const k = (tt - 19) / 12;
    const u0 = TOUCHDOWN_U + 0.4;
    return { u: u0 + (CLIMB_END - u0) * Math.pow(k, 1.15), v: 0, z: FLY_Z * Math.pow(k, 1.7), hu: 1, hv: 0, a: 1 - sm((k - 0.55) / 0.45), moving: true };
  }
  if (tt < 38) return null;
  // arrival
  if (tt < 50) {
    const k = (tt - 38) / 12;
    return { u: APPROACH_START - (APPROACH_START - TOUCHDOWN_U) * k, v: 0, z: FLY_Z * (1 - k), hu: -1, hv: 0, a: sm(k / 0.35), moving: true };
  }
  if (tt < 60) {
    const k = (tt - 50) / 10;
    return { u: TOUCHDOWN_U - (TOUCHDOWN_U - LINEUP_U) * (1 - (1 - k) * (1 - k)), v: 0, z: 0, hu: -1, hv: 0, a: 1, moving: true };
  }
  if (tt < 67) {
    const q = taxiAt((1 - sm((tt - 60) / 7)) * TAXI_LEN);
    return { u: q.u, v: q.v, z: 0, hu: -q.hu, hv: -q.hv, a: 1, moving: true };
  }
  if (tt < 71) return { u: STAND_U, v: STAND_V, z: 0, hu: 0, hv: -1, a: 1, moving: false };
  if (tt < 75) {
    const phi = -Math.PI / 2 + Math.PI * sm((tt - 71) / 4);
    return { u: STAND_U, v: STAND_V, z: 0, hu: Math.cos(phi), hv: Math.sin(phi), a: 1, moving: false };
  }
  return { u: STAND_U, v: STAND_V, z: 0, hu: 0, hv: 1, a: 1, moving: false };
}

/** Per-frame bits of the runway: the plane. */
export function animRunway(ctx: CanvasRenderingContext2D, o: Obj, sky: SkyState, t: number, scale: number): void {
  if (scale < 0.18) return;
  const q = planePose((t * 0.001) % AIRPORT_LOOP);
  if (!q || q.a < 0.02) return;
  drawPlane(ctx, giftProj(o), sky, q.u, q.v, q.z, q.hu, q.hv, '#c8463d', t, q.a, q.moving);
}

// ── airport: tower beacon and radar ──────────────────────────────────────────
export function animTower(ctx: CanvasRenderingContext2D, o: Obj, sky: SkyState, t: number, scale: number): void {
  const p = giftProj(o);
  const pal = sky.palette;
  // radar bar turning on the cab roof
  if (scale >= 0.3) {
    const a = t * 0.0022;
    const R = 0.2, z = 2.03;
    const c = Math.cos(a) * R, s = Math.sin(a) * R;
    ctx.beginPath();
    ctx.moveTo(projX(p, -c, -s), projY(p, -c, -s, z));
    ctx.lineTo(projX(p, c, s), projY(p, c, s, z));
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.strokeStyle = mix(pal.edge, pal.wall, 0.55);
    ctx.stroke();
    ctx.lineCap = 'butt';
  }
  if (sky.glow < 0.05) return;
  // rotating airport beacon: one white, one green beam
  const lx = projX(p, 0, 0), ly = projY(p, 0, 0, TOWER_BEACON_Z - 0.03);
  const a = t * 0.0016;
  const L = 4.2, spread = 0.2;
  const dir = (ang: number, d: number): [number, number] => [lx + (Math.cos(ang) - Math.sin(ang)) * d * 32, ly + (Math.cos(ang) + Math.sin(ang)) * d * 16];
  [0, 1].forEach((k) => {
    const col = k ? '#7dffa0' : '#fff3c9';
    const ang = a + k * Math.PI;
    const [ax, ay] = dir(ang - spread, L), [bx, by] = dir(ang + spread, L), [mx, my] = dir(ang, L);
    const g = ctx.createLinearGradient(lx, ly, mx, my);
    g.addColorStop(0, alpha(col, 0.6 * sky.glow));
    g.addColorStop(1, alpha(col, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(lx, ly);
    ctx.lineTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.closePath();
    ctx.fill();
  });
  glowDot(ctx, lx, ly, 20, '#fff3c9', 0.75 * sky.glow);
}

// ── stadium ──────────────────────────────────────────────────────────────────
const ST = { OU: 3.32, OV: 2.82, IU: 2.1, IV: 1.42, ZI: 0.05, ZO: 0.5, PU: 1.78, PV: 1.12 };
// seat bands as fractions from the pitch (0) to the outer wall (1): colour, or null for a walkway
const SEAT_BANDS: [number, number, string | null][] = [
  [0, 0.4, '#3d6fa3'], [0.4, 0.47, null], [0.47, 1, '#d9a52b'],
];
const stEdge = (f: number): [number, number, number] => [ST.IU + (ST.OU - ST.IU) * f, ST.IV + (ST.OV - ST.IV) * f, ST.ZI + (ST.ZO - ST.ZI) * f];
/** the corner quad of one stand side for bands f0..f1: 0 = -v, 1 = -u, 2 = +u, 3 = +v */
function standQuad(side: number, f0: number, f1: number): number[] {
  const [a0, b0, z0] = stEdge(f0), [a1, b1, z1] = stEdge(f1);
  switch (side) {
    case 0: return [-a0, -b0, z0, a0, -b0, z0, a1, -b1, z1, -a1, -b1, z1];
    case 1: return [-a0, -b0, z0, -a0, b0, z0, -a1, b1, z1, -a1, -b1, z1];
    case 2: return [a0, -b0, z0, a0, b0, z0, a1, b1, z1, a1, -b1, z1];
    default: return [-a0, b0, z0, a0, b0, z0, a1, b1, z1, -a1, b1, z1];
  }
}

function floodlight(ctx: CanvasRenderingContext2D, p: Proj, sky: SkyState, su: number, sv: number, detail: number): void {
  const pal = sky.palette;
  const Z = 1.38;
  const x0 = projX(p, su, sv), y0 = projY(p, su, sv, 0), y1 = projY(p, su, sv, Z);
  const pole = material(sky, '#8d96a2').base;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x0, y1);
  ctx.lineWidth = 2.6;
  ctx.strokeStyle = pole;
  ctx.stroke();
  if (detail >= 1) {
    // lattice cross-braces
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
      const ya = y0 + (y1 - y0) * (k / 6), yb = y0 + (y1 - y0) * ((k + 1) / 6);
      ctx.moveTo(x0 - 2.2, ya);
      ctx.lineTo(x0 + 2.2, yb);
      ctx.moveTo(x0 + 2.2, ya);
      ctx.lineTo(x0 - 2.2, yb);
    }
    ctx.lineWidth = 0.5;
    ctx.strokeStyle = alpha(pole, 0.8);
    ctx.stroke();
  }
  // lamp bank facing the pitch
  const hx = x0, hy = y1 - 2;
  ctx.fillStyle = material(sky, '#4a4f5e').base;
  ctx.fillRect(hx - 6, hy - 5, 12, 7);
  const lit = sky.glow > 0.05;
  ctx.fillStyle = lit ? mix('#fff3c9', '#ffffff', 0.4) : mix('#d9d6cc', pal.wall, 0.3);
  for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) ctx.fillRect(hx - 5 + c * 3.6, hy - 4 + r * 3, 2.6, 2);
  if (!lit) return;
  // glow and a light cone down onto the pitch
  const cx = projX(p, 0, 0), cy = projY(p, 0, 0, 0);
  const dx = cx - hx, dy = cy - hy;
  const nx = -dy, ny = dx, nl = Math.hypot(nx, ny) || 1;
  const wdt = 36;
  const g = ctx.createLinearGradient(hx, hy, cx, cy);
  g.addColorStop(0, alpha('#fff6d6', 0.22 * sky.glow));
  g.addColorStop(1, alpha('#fff6d6', 0.03 * sky.glow));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(hx, hy);
  ctx.lineTo(cx + (nx / nl) * wdt, cy + (ny / nl) * wdt * 0.5);
  ctx.lineTo(cx - (nx / nl) * wdt, cy - (ny / nl) * wdt * 0.5);
  ctx.closePath();
  ctx.fill();
  glowDot(ctx, hx, hy - 1, detail >= 2 ? 24 : 16, '#fff3c9', 0.7 * sky.glow);
}

export function drawStadium(ctx: CanvasRenderingContext2D, o: Obj, sky: SkyState, detail: number): void {
  const p = giftProj(o);
  const pal = sky.palette;
  const conc = wallMat(sky, '#e6dfcf');
  const concDark = material(sky, '#aaa292');
  const track = material(sky, '#b8664a');
  const fx = ST.OU + 0.12, fy = ST.OV + 0.12;
  shadowOf(ctx, p, sky, 3.7, 0.12);
  // concourse plate under the whole bowl
  fillPoly(ctx, p, [-ST.OU - 0.08, -ST.OV - 0.08, 0.004, ST.OU + 0.08, -ST.OV - 0.08, 0.004, ST.OU + 0.08, ST.OV + 0.08, 0.004, -ST.OU - 0.08, ST.OV + 0.08, 0.004], concDark.base);

  const seatCol = (c: string, side: number) => {
    const m = material(sky, c);
    return side % 3 === 0 ? mix(m.l, m.base, 0.4) : mix(m.r, m.base, 0.4);
  };
  const crowd = (side: number, n: number) => {
    if (detail < 1) return;
    const cols = ['#f1ece0', '#c8463d', '#2f5f8f', '#e0b13a', '#34303c', '#f1ece0'];
    for (let k = 0; k < n; k++) {
      const s = 0.05 + 0.9 * hash(o.seed, side * 100 + k, 1);
      let f = 0.04 + 0.92 * hash(o.seed, side * 100 + k, 2);
      if (f > 0.4 && f < 0.48) f = 0.52;
      if (hash(o.seed, side * 100 + k, 3) < 0.18) continue; // empty seats
      const [a, b, z] = stEdge(f);
      const along = (s - 0.5) * 2;
      // keep dots inside the mitred trapezoid
      const lim = 1 - 0.55 * (1 - f) * 0 - (f * 0.08);
      let u: number, v: number;
      if (side === 0 || side === 3) { u = along * (a - 0.1) * lim; v = (side === 0 ? -b : b); }
      else { v = along * (b - 0.1) * lim; u = (side === 1 ? -a : a); }
      const x = projX(p, u, v), y = projY(p, u, v, z + 0.012);
      ctx.fillStyle = material(sky, cols[Math.floor(hash(o.seed, side * 100 + k, 4) * cols.length)]).base;
      ctx.fillRect(x - 0.9, y - 1.6, 1.8, 1.8);
    }
  };
  const stand = (side: number) => {
    for (const [f0, f1, c] of SEAT_BANDS) {
      fillPoly(ctx, p, standQuad(side, f0, f1), c ? seatCol(c, side) : concDark.base);
    }
    // aisle stairs
    if (detail >= 1) {
      const nSt = side % 3 === 0 ? 6 : 4;
      for (let k = 1; k < nSt; k++) {
        const s = k / nSt;
        const [a0, b0, z0] = stEdge(0), [a1, b1, z1] = stEdge(1);
        const along = (s - 0.5) * 2;
        const pt = (a: number, b: number, z: number): [number, number, number] => (side === 0 || side === 3 ? [along * (a - 0.1), side === 0 ? -b : b, z] : [side === 1 ? -a : a, along * (b - 0.1), z]);
        seg(ctx, p, pt(a0, b0, z0), pt(a1, b1, z1), alpha(concDark.base, 0.55), 0.8);
      }
    }
  };

  // back-left floodlight tower first, then the two stands behind the pitch
  floodlight(ctx, p, sky, -fx, -fy, detail);
  stand(0);
  crowd(0, 90);
  stand(1);
  crowd(1, 60);

  // cantilever roof over the back stand
  {
    const rz = 0.84;
    const roof = material(sky, '#e9edf0');
    const f0 = 0.5, [a0, b0] = stEdge(f0);
    fillPoly(ctx, p, [-ST.OU + 0.2, -ST.OV - 0.02, rz, ST.OU - 0.2, -ST.OV - 0.02, rz, ST.OU - 0.5, -b0, 0.74, -ST.OU + 0.5, -b0, 0.74], roof.top);
    fillPoly(ctx, p, [-ST.OU + 0.2, -ST.OV - 0.02, rz, ST.OU - 0.2, -ST.OV - 0.02, rz, ST.OU - 0.2, -ST.OV - 0.02, rz - 0.04, -ST.OU + 0.2, -ST.OV - 0.02, rz - 0.04], roof.dark);
    fillPoly(ctx, p, [-ST.OU + 0.5, -b0, 0.74, ST.OU - 0.5, -b0, 0.74, ST.OU - 0.5, -b0, 0.71, -ST.OU + 0.5, -b0, 0.71], roof.l);
    if (xmasOn()) fillPoly(ctx, p, [-ST.OU + 0.3, -ST.OV + 0.05, rz + 0.002, ST.OU - 0.3, -ST.OV + 0.05, rz + 0.002, ST.OU - 0.6, -b0 - 0.05, 0.742, -ST.OU + 0.6, -b0 - 0.05, 0.742], snowMat(sky).top);
    void a0;
    // supports
    for (const uu of [-2.6, -0.9, 0.9, 2.6]) seg(ctx, p, [uu, -b0, 0.74], [uu, -b0 + 0.05, stEdge(f0)[2]], roof.dark, 1.2);
  }

  // the ground inside: track ring, pitch
  fillPoly(ctx, p, [-ST.IU, -ST.IV, 0.006, ST.IU, -ST.IV, 0.006, ST.IU, ST.IV, 0.006, -ST.IU, ST.IV, 0.006], track.base);
  const grass = material(sky, '#5f9f4d'), grass2 = material(sky, '#69ab56');
  const nStripe = 10, sw = (ST.PU * 2) / nStripe;
  for (let k = 0; k < nStripe; k++) flat(ctx, p, -ST.PU + sw * k, -ST.PU + sw * (k + 1), -ST.PV, ST.PV, 0.01, k % 2 ? grass2.base : grass.base);
  const white = mix('#f6f3ea', pal.skyTop, 0.45 * sky.darkness);
  ctx.strokeStyle = alpha(white, 0.92);
  ctx.lineWidth = 0.9;
  const path = (pts: number[], close = false) => {
    ctx.beginPath();
    for (let i = 0; i < pts.length; i += 2) {
      const x = projX(p, pts[i], pts[i + 1]), y = projY(p, pts[i], pts[i + 1], 0.012);
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
    if (close) ctx.closePath();
    ctx.stroke();
  };
  const { PU, PV } = ST;
  path([-PU, -PV, PU, -PV, PU, PV, -PU, PV], true);
  path([0, -PV, 0, PV]);
  for (const s of [-1, 1]) {
    path([s * PU, -0.62, s * (PU - 0.42), -0.62, s * (PU - 0.42), 0.62, s * PU, 0.62]);
    path([s * PU, -0.28, s * (PU - 0.14), -0.28, s * (PU - 0.14), 0.28, s * PU, 0.28]);
  }
  groundEllipse(ctx, p, 0, 0, 0.012, 0.3);
  ctx.stroke();
  // goals
  for (const s of [-1, 1]) {
    const gu = s * PU, gz = 0.075, gw = 0.2;
    fillPoly(ctx, p, [gu, -gw, 0.012, gu + s * 0.13, -gw, 0.012, gu + s * 0.13, gw, 0.012, gu, gw, 0.012], alpha('#ffffff', 0.25));
    seg(ctx, p, [gu, -gw, 0.012], [gu, -gw, gz], white, 1.1);
    seg(ctx, p, [gu, gw, 0.012], [gu, gw, gz], white, 1.1);
    seg(ctx, p, [gu, -gw, gz], [gu, gw, gz], white, 1.1);
    seg(ctx, p, [gu, -gw, gz], [gu + s * 0.13, -gw, 0.02], alpha(white, 0.5), 0.6);
    seg(ctx, p, [gu, gw, gz], [gu + s * 0.13, gw, 0.02], alpha(white, 0.5), 0.6);
  }
  // pitch lit by the floodlights at night
  if (sky.glow > 0.05) {
    const cx = projX(p, 0, 0), cy = projY(p, 0, 0, 0.01);
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, 1.9 * 64);
    g.addColorStop(0, alpha('#fff6d6', 0.3 * sky.glow));
    g.addColorStop(1, alpha('#fff6d6', 0));
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, 0.5);
    ctx.translate(-cx, -cy);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, 1.9 * 64, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  // the near stands and their outer walls
  floodlight(ctx, p, sky, fx, -fy, detail);
  floodlight(ctx, p, sky, -fx, fy, detail);
  stand(2);
  crowd(2, 55);
  stand(3);
  crowd(3, 80);
  // outer walls (the +v and +u faces)
  faceL(ctx, p, ST.OV, -ST.OU, ST.OU, 0, ST.ZO, conc.l);
  faceR(ctx, p, ST.OU, -ST.OV, ST.OV, 0, ST.ZO, conc.r);
  if (detail >= 1) {
    faceL(ctx, p, ST.OV + 0.001, -ST.OU, ST.OU, ST.ZO - 0.05, ST.ZO, concDark.l);
    faceR(ctx, p, ST.OU + 0.001, -ST.OV, ST.OV, ST.ZO - 0.05, ST.ZO, concDark.r);
    // arcade of lit concourse openings
    for (let k = 0; k < 14; k++) {
      const u0 = -ST.OU + 0.18 + k * ((ST.OU * 2 - 0.36) / 14);
      faceL(ctx, p, ST.OV + 0.002, u0, u0 + 0.2, 0.07, 0.29, glassColor(sky, hash(o.seed, k, 9) < 0.7, 0.3 + 0.7 * hash(o.seed, k, 10)));
    }
    for (let k = 0; k < 11; k++) {
      const v0 = -ST.OV + 0.15 + k * ((ST.OV * 2 - 0.3) / 11);
      faceR(ctx, p, ST.OU + 0.002, v0, v0 + 0.2, 0.07, 0.29, glassColor(sky, hash(o.seed, k, 11) < 0.7, 0.3 + 0.7 * hash(o.seed, k, 12)));
    }
  }
  // main gate
  if (detail >= 1) {
    const teal = material(sky, ROOFS[3]);
    box(ctx, p, -0.55, 0.55, ST.OV, ST.OV + 0.18, 0, 0.36, teal.top, teal.l, teal.r);
    faceL(ctx, p, ST.OV + 0.181, -0.3, 0.3, 0.03, 0.26, mix(material(sky, '#3b3f4d').base, COLORS.glow, 0.4 * sky.glow));
    if (detail >= 2) signL(ctx, p, 'KINSBURG FC', 0, ST.OV + 0.182, 0.29, 0.045, emit(sky, '#fff4d8', 0.9));
  }
  floodlight(ctx, p, sky, fx, fy, detail);
  if (xmasOn() && detail >= 1) {
    drawLights(ctx, p, sky, [[-ST.OU, ST.OV + 0.012, ST.ZO - 0.02, ST.OU, ST.OV + 0.012, ST.ZO - 0.02, ST.OU + 0.012, ST.OV + 0.012, ST.ZO - 0.02, ST.OU + 0.012, -ST.OV, ST.ZO - 0.02]], o.seed, detail, 1.0);
  }
}

/** Slow-moving players and the ball. */
export function animStadium(ctx: CanvasRenderingContext2D, o: Obj, sky: SkyState, t: number, scale: number): void {
  if (scale < 0.45) return;
  const p = giftProj(o);
  const { PU, PV } = ST;
  const sec = t * 0.001;
  const N = 10; // players per team
  const pos = (team: number, i: number): [number, number] => {
    const hx = (hash(i, team, 21) * 2 - 1) * (PU - 0.25);
    const hy = (hash(i, team, 22) * 2 - 1) * (PV - 0.2);
    const w = 0.25 + 0.15 * hash(i, team, 23);
    const ph = hash(i, team, 24) * TAU;
    return [hx * 0.8 + w * Math.sin(sec * 0.45 + ph) + (team ? -0.1 : 0.1), hy * 0.8 + w * 0.7 * Math.cos(sec * 0.37 + ph * 1.3)];
  };
  const shirt = [material(sky, '#c8463d').base, material(sky, '#f2efe6').base];
  ctx.fillStyle = alpha(sky.palette.edge, 0.22);
  for (let team = 0; team < 2; team++) for (let i = 0; i < N; i++) {
    const [u, v] = pos(team, i);
    ctx.fillRect(projX(p, u, v) - 1.4, projY(p, u, v, 0.012) - 0.2, 3.2, 1.2);
  }
  for (let team = 0; team < 2; team++) {
    ctx.fillStyle = shirt[team];
    for (let i = 0; i < N; i++) {
      const [u, v] = pos(team, i);
      const x = projX(p, u, v), y = projY(p, u, v, 0.012);
      ctx.fillRect(x - 0.9, y - 3.4, 1.8, 2.6);
      ctx.fillStyle = material(sky, '#e8c9a8').base;
      ctx.fillRect(x - 0.7, y - 4.4, 1.4, 1.1);
      ctx.fillStyle = shirt[team];
    }
  }
  // the ball is passed from player to player
  const per = 2.6, k = Math.floor(sec / per), f = sm((sec / per) % 1);
  const pa = pos(k % 2, Math.floor(hash(k, 3, 31) * N)), pb = pos((k + 1) % 2, Math.floor(hash(k + 1, 3, 31) * N));
  const bu = pa[0] + (pb[0] - pa[0]) * f, bv = pa[1] + (pb[1] - pa[1]) * f;
  const bz = 0.012 + 0.05 * Math.sin(Math.PI * f);
  ctx.beginPath();
  ctx.arc(projX(p, bu, bv), projY(p, bu, bv, bz) - 0.6, 1.3, 0, TAU);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 0.5;
  ctx.strokeStyle = alpha(sky.palette.edge, 0.7);
  ctx.stroke();
}

// ── Fort Kinsburg ────────────────────────────────────────────────────────────
const OLIVE = '#6f7c45';
const SAND = '#d5c79c';
const HELI = { u: 2.15, v: -0.5 };
const HELI_HUB_Z = 0.34;

function fence(ctx: CanvasRenderingContext2D, p: Proj, sky: SkyState, a: readonly [number, number], b: readonly [number, number], detail: number, gap?: [number, number]): void {
  const post = material(sky, '#7a7f86').base;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const n = Math.round(len / 0.5);
  const at = (s: number): [number, number] => [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s];
  const inGap = (s: number) => {
    if (!gap) return false;
    const [u, v] = at(s);
    const m = Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]) ? u : v;
    return m > gap[0] && m < gap[1];
  };
  const H = 0.14;
  const run = (s0: number, s1: number) => {
    const [u0, v0] = at(s0), [u1, v1] = at(s1);
    fillPoly(ctx, p, [u0, v0, 0, u1, v1, 0, u1, v1, H, u0, v0, H], alpha(post, 0.2));
    seg(ctx, p, [u0, v0, H], [u1, v1, H], post, 1);
  };
  let start = -1;
  for (let i = 0; i <= n; i++) {
    const g = inGap(i / n);
    if (!g && start < 0) start = i;
    if ((g || i === n) && start >= 0) {
      run(start / n, (g ? i - 1 : i) / n);
      start = -1;
    }
  }
  if (detail >= 1) {
    for (let i = 0; i <= n; i++) {
      if (inGap(i / n)) continue;
      const [u, v] = at(i / n);
      seg(ctx, p, [u, v, 0], [u, v, H + 0.02], post, 1.2);
    }
  }
}

function barracks(
  ctx: CanvasRenderingContext2D, p: Proj, sky: SkyState, detail: number, u0: number, u1: number, v0: number, v1: number, h: number, seed: number, nWin: number,
): void {
  const wall = wallMat(sky, SAND);
  const roof = material(sky, OLIVE);
  const uc = (u0 + u1) / 2, vc = (v0 + v1) / 2;
  box(ctx, p, u0, u1, v0, v1, 0, h, null, wall.l, wall.r);
  if (detail >= 1) {
    windowRow(ctx, p, sky, 'l', v1 + 0.001, u0 + 0.12, u1 - 0.12, h * 0.38, h * 0.82, nWin, seed);
    windowRow(ctx, p, sky, 'r', u1 + 0.001, v0 + 0.08, v1 - 0.08, h * 0.38, h * 0.82, 2, seed + 4);
    faceL(ctx, p, v1 + 0.002, u0, u1, 0, 0.03, material(sky, '#8b8466').base);
  }
  const pb = sub(p, uc, vc);
  hipRoof(ctx, pb, (u1 - u0) / 2 + 0.07, (v1 - v0) / 2 + 0.07, h - 0.01, h + 0.15, (u1 - u0) / 2 - 0.2, roof);
}

function truck(ctx: CanvasRenderingContext2D, p: Proj, sky: SkyState, u: number, v: number, cover: boolean): void {
  const green = material(sky, '#58683b');
  const tarp = material(sky, '#6f7d48');
  const dark = material(sky, '#353a3a').base;
  const L = cover ? 0.58 : 0.42;
  // cargo bed, then cab in front (+u)
  box(ctx, p, u - L / 2, u + L / 2 - 0.2, v - 0.1, v + 0.1, 0.05, cover ? 0.24 : 0.14, tarp.top, tarp.l, tarp.r);
  box(ctx, p, u + L / 2 - 0.19, u + L / 2 + 0.03, v - 0.1, v + 0.1, 0.05, 0.19, green.top, green.l, green.r);
  faceR(ctx, p, u + L / 2 + 0.031, v - 0.07, v + 0.07, 0.13, 0.18, glassColor(sky, false, 0.5));
  for (const du of [-L / 2 + 0.1, L / 2 - 0.12]) {
    groundEllipse(ctx, p, u + du, v + 0.105, 0.05, 0.035);
    ctx.fillStyle = dark;
    ctx.fill();
  }
}

export function drawBase(ctx: CanvasRenderingContext2D, o: Obj, sky: SkyState, detail: number): void {
  const p = giftProj(o);
  const pal = sky.palette;
  const B = o.w / 2 - 0.25; // fence line
  const ground = material(sky, '#cdbf94');
  const road = material(sky, '#a79d82');
  const olive = material(sky, OLIVE);
  shadowOf(ctx, p, sky, 4.4, 0.1);
  // compound floor and the road from the gate
  fillPoly(ctx, p, [-B - 0.08, -B - 0.08, 0.004, B + 0.08, -B - 0.08, 0.004, B + 0.08, B + 0.08, 0.004, -B - 0.08, B + 0.08, 0.004], ground.base);
  flat(ctx, p, -0.3, 0.3, -1.85, B + 0.1, 0.006, road.base);
  flat(ctx, p, -3.5, 3.5, 1.05, 1.95, 0.006, mix(ground.base, road.base, 0.4)); // motor pool apron
  // painted bays
  if (detail >= 1) {
    for (let k = -3; k <= 0; k++) seg(ctx, p, [k * 0.9 - 0.45 - 0.1, 1.08, 0.007], [k * 0.9 - 0.45 - 0.1, 1.9, 0.007], alpha('#ffffff', 0.5), 0.8);
    // the sand gets a few tufts of grass
    for (let k = 0; k < 14; k++) {
      const u = (hash(o.seed, k, 1) * 2 - 1) * (B - 0.2), v = (hash(o.seed, k, 2) * 2 - 1) * (B - 0.2);
      if (Math.abs(u) < 0.5 || (v > 0.9 && v < 2.1) || (u > 1.1 && u < 3.1 && v > -1.4 && v < 0.4)) continue;
      const x = projX(p, u, v), y = projY(p, u, v, 0.01);
      ctx.fillStyle = material(sky, '#7c8c4e').base;
      ctx.fillRect(x - 2, y - 0.6, 4, 1.2);
    }
  }
  // back fences
  fence(ctx, p, sky, [-B, -B], [B, -B], detail);
  fence(ctx, p, sky, [-B, -B], [-B, B], detail);

  // helipad
  groundEllipse(ctx, p, HELI.u, HELI.v, 0.008, 0.82);
  ctx.fillStyle = material(sky, '#8a8f98').base;
  ctx.fill();
  groundEllipse(ctx, p, HELI.u, HELI.v, 0.01, 0.7);
  ctx.strokeStyle = mix('#f0c24a', pal.skyTop, 0.35 * sky.darkness);
  ctx.lineWidth = 1.4;
  ctx.stroke();
  if (detail >= 1) {
    const hc = mix('#f6f3ea', pal.skyTop, 0.35 * sky.darkness);
    const hu = HELI.u, hv = HELI.v, z = 0.011;
    fillPoly(ctx, p, [hu - 0.22, hv - 0.24, z, hu - 0.15, hv - 0.24, z, hu - 0.15, hv + 0.24, z, hu - 0.22, hv + 0.24, z], hc);
    fillPoly(ctx, p, [hu + 0.15, hv - 0.24, z, hu + 0.22, hv - 0.24, z, hu + 0.22, hv + 0.24, z, hu + 0.15, hv + 0.24, z], hc);
    fillPoly(ctx, p, [hu - 0.15, hv - 0.04, z, hu + 0.15, hv - 0.04, z, hu + 0.15, hv + 0.04, z, hu - 0.15, hv + 0.04, z], hc);
  }

  // buildings, back to front
  barracks(ctx, p, sky, detail, -3.4, -1.0, -3.5, -2.6, 0.28, o.seed, 6);
  barracks(ctx, p, sky, detail, -3.4, -1.3, -1.75, -0.85, 0.28, o.seed + 9, 5);
  // headquarters
  {
    const wall = wallMat(sky, '#e6d9b3');
    const trim = material(sky, '#a39a7a');
    const U = 0.78, v0 = -3.25, v1 = -1.95, H = 0.46;
    box(ctx, p, -U, U, v0, v1, 0, H, null, wall.l, wall.r);
    if (detail >= 1) {
      windowRow(ctx, p, sky, 'l', v1 + 0.001, -U + 0.1, U - 0.1, 0.08, 0.2, 5, o.seed + 20);
      windowRow(ctx, p, sky, 'l', v1 + 0.001, -U + 0.1, U - 0.1, 0.28, 0.4, 5, o.seed + 21);
      windowRow(ctx, p, sky, 'r', U + 0.001, v0 + 0.1, v1 - 0.1, 0.28, 0.4, 3, o.seed + 22);
    }
    box(ctx, p, -U - 0.05, U + 0.05, v0 - 0.05, v1 + 0.05, H, H + 0.06, trim.top, trim.l, trim.r);
    if (xmasOn()) snowTop(ctx, p, sky, -U - 0.05, U + 0.05, v0 - 0.05, v1 + 0.05, H + 0.06, 0.04);
    // portico
    box(ctx, p, -0.2, 0.2, v1, v1 + 0.2, 0.0, 0.26, trim.top, trim.l, trim.r);
    faceL(ctx, p, v1 + 0.201, -0.09, 0.09, 0.02, 0.2, material(sky, '#5a4a32').base);
    if (detail >= 1 && xmasOn()) {
      drawLights(ctx, p, sky, [[-U - 0.05, v1 + 0.06, H + 0.01, U + 0.05, v1 + 0.06, H + 0.01, U + 0.06, v1 + 0.05, H + 0.01, U + 0.06, v0 - 0.05, H + 0.01]], o.seed, detail, 0.95);
    }
  }
  barracks(ctx, p, sky, detail, 1.0, 3.4, -3.5, -2.6, 0.28, o.seed + 31, 6);

  // flagpole in front of HQ
  {
    const fu = 0, fv = -1.45;
    const x = projX(p, fu, fv), y = projY(p, fu, fv, 0), top = projY(p, fu, fv, 1.0);
    ctx.fillStyle = material(sky, '#d6d3cb').base;
    ctx.fillRect(x - 0.7, top, 1.4, y - top);
    ctx.fillStyle = COLORS.gold;
    ctx.beginPath();
    ctx.arc(x, top - 0.5, 1.6, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x + 0.7, top + 1);
    ctx.quadraticCurveTo(x + 8, top, x + 15, top + 3);
    ctx.lineTo(x + 15, top + 10);
    ctx.quadraticCurveTo(x + 8, top + 7, x + 0.7, top + 9);
    ctx.closePath();
    ctx.fillStyle = material(sky, '#c8463d').base;
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x + 0.7, top + 4.5);
    ctx.quadraticCurveTo(x + 8, top + 3.5, x + 15, top + 6.2);
    ctx.lineTo(x + 15, top + 8);
    ctx.quadraticCurveTo(x + 8, top + 5.8, x + 0.7, top + 7);
    ctx.closePath();
    ctx.fillStyle = material(sky, '#f6f3ea').base;
    ctx.fill();
  }

  // the helicopter, rotor drawn separately each frame
  {
    const { u, v } = HELI;
    const body = material(sky, OLIVE);
    const glass = glassColor(sky, false, 0.5);
    const dark = material(sky, '#3a3f35').base;
    // skids
    for (const s of [-1, 1]) {
      seg(ctx, p, [u - 0.28, v + s * 0.12, 0.02], [u + 0.3, v + s * 0.12, 0.02], dark, 1.2);
      seg(ctx, p, [u - 0.12, v + s * 0.12, 0.02], [u - 0.1, v + s * 0.07, 0.1], dark, 0.9);
      seg(ctx, p, [u + 0.14, v + s * 0.12, 0.02], [u + 0.12, v + s * 0.07, 0.1], dark, 0.9);
    }
    // tail boom and fin
    seg(ctx, p, [u - 0.1, v, 0.17], [u - 0.62, v, 0.2], body.dark, 3);
    fillPoly(ctx, p, [u - 0.55, v, 0.2, u - 0.66, v, 0.2, u - 0.68, v, 0.34, u - 0.62, v, 0.34], body.base);
    // cabin
    box(ctx, p, u - 0.2, u + 0.22, v - 0.1, v + 0.1, 0.08, 0.22, body.top, body.l, body.r);
    faceR(ctx, p, u + 0.221, v - 0.08, v + 0.08, 0.13, 0.205, glass);
    faceL(ctx, p, v + 0.101, u + 0.0, u + 0.2, 0.13, 0.2, glass);
    // engine hump and mast
    box(ctx, p, u - 0.1, u + 0.08, v - 0.06, v + 0.06, 0.22, 0.27, body.top, body.l, body.r);
    seg(ctx, p, [u, v, 0.27], [u, v, HELI_HUB_Z], dark, 1.6);
  }

  // trucks and a jeep in the motor pool
  truck(ctx, p, sky, -2.75, 1.5, true);
  truck(ctx, p, sky, -1.75, 1.5, true);
  truck(ctx, p, sky, -0.95, 1.5, false);

  // depot with a roller door
  {
    const wall = wallMat(sky, '#c9bc92');
    const roof = material(sky, '#5d6a3a');
    const u0 = 1.3, u1 = 3.4, v0 = 2.1, v1 = 3.2, H = 0.3;
    box(ctx, p, u0, u1, v0, v1, 0, H, null, wall.l, wall.r);
    faceL(ctx, p, v1 + 0.002, u0 + 0.2, u0 + 0.8, 0.02, 0.22, material(sky, '#7b8666').base);
    faceL(ctx, p, v1 + 0.002, u0 + 1.2, u1 - 0.15, 0.02, 0.22, material(sky, '#7b8666').base);
    if (detail >= 1) {
      for (let k = 0; k < 5; k++) {
        const z = 0.05 + k * 0.04;
        seg(ctx, p, [u0 + 0.2, v1 + 0.004, z], [u0 + 0.8, v1 + 0.004, z], roof.dark, 0.6);
        seg(ctx, p, [u0 + 1.2, v1 + 0.004, z], [u1 - 0.15, v1 + 0.004, z], roof.dark, 0.6);
      }
    }
    box(ctx, p, u0 - 0.06, u1 + 0.06, v0 - 0.06, v1 + 0.08, H, H + 0.05, roof.top, roof.l, roof.r);
    if (xmasOn()) snowTop(ctx, p, sky, u0 - 0.06, u1 + 0.06, v0 - 0.06, v1 + 0.08, H + 0.05, 0.04);
  }

  // front fences with the gate, gatehouse and barrier
  fence(ctx, p, sky, [-B, B], [B, B], detail, [-0.55, 0.55]);
  fence(ctx, p, sky, [B, -B], [B, B], detail);
  {
    const wall = wallMat(sky, '#e6d9b3');
    const roof = material(sky, OLIVE);
    const u0 = -1.25, u1 = -0.75, v0 = B - 0.3, v1 = B + 0.2, H = 0.26;
    box(ctx, p, u0, u1, v0, v1, 0, H, null, wall.l, wall.r);
    if (detail >= 1) {
      faceL(ctx, p, v1 + 0.001, u0 + 0.07, u1 - 0.07, 0.11, 0.21, glassColor(sky, true, 0.7));
      faceR(ctx, p, u1 + 0.001, v0 + 0.08, v1 - 0.08, 0.11, 0.21, glassColor(sky, true, 0.5));
    }
    box(ctx, p, u0 - 0.06, u1 + 0.06, v0 - 0.06, v1 + 0.07, H, H + 0.04, roof.top, roof.l, roof.r);
    if (xmasOn()) snowTop(ctx, p, sky, u0 - 0.06, u1 + 0.06, v0 - 0.06, v1 + 0.07, H + 0.04, 0.03);
    // gate posts and a striped barrier arm
    for (const gu of [-0.58, 0.58]) box(ctx, p, gu - 0.03, gu + 0.03, B + 0.14, B + 0.2, 0, 0.2, olive.top, olive.l, olive.r);
    const arm = [[-0.58, '#c8463d'], [-0.4, '#f6f3ea'], [-0.22, '#c8463d'], [-0.04, '#f6f3ea'], [0.14, '#c8463d'], [0.32, '#f6f3ea']] as const;
    arm.forEach(([a, c], i) => seg(ctx, p, [a, B + 0.17, 0.16], [i === arm.length - 1 ? 0.5 : arm[i + 1][0], B + 0.17, 0.16], material(sky, c).base, 2));
    if (detail >= 1) {
      // sign over the gate
      box(ctx, p, -0.62, 0.62, B + 0.12, B + 0.14, 0.34, 0.46, olive.top, olive.l, olive.r);
      for (const gu of [-0.58, 0.58]) seg(ctx, p, [gu, B + 0.17, 0.2], [gu, B + 0.17, 0.34], olive.dark, 1.4);
      if (detail >= 2) signL(ctx, p, 'FORT KINSBURG', 0, B + 0.141, 0.36, 0.055, emit(sky, '#fff4d8', 0.9));
    }
    // a little Christmas pine beside the gate
    if (xmasOn()) {
      for (const tu of [0.95, 1.2]) {
        const tv = B - 0.2;
        const x = projX(p, tu, tv), y = projY(p, tu, tv, 0);
        seg(ctx, p, [tu, tv, 0], [tu, tv, 0.06], '#5a4630', 2);
        ctx.fillStyle = mix('#1f6b3c', pal.skyTop, 0.4 * sky.darkness);
        ctx.beginPath();
        ctx.moveTo(x, y - 0.5 * 64 * 0.5 - 6);
        ctx.lineTo(x + 6, y - 4);
        ctx.lineTo(x - 6, y - 4);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(x, y - 25);
        ctx.lineTo(x + 4.5, y - 14);
        ctx.lineTo(x - 4.5, y - 14);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = mix(XMAS_STAR, '#ffffff', 0.2);
        ctx.fillRect(x - 0.9, y - 26.5, 1.8, 1.8);
        if (detail >= 1) {
          ctx.fillStyle = sky.glow > 0.05 ? '#ff5a5a' : mix('#e2413c', pal.wall, 0.3);
          ctx.fillRect(x - 2, y - 9, 1.4, 1.4);
          ctx.fillStyle = sky.glow > 0.05 ? '#ffe45c' : mix('#f3c13a', pal.wall, 0.3);
          ctx.fillRect(x + 1, y - 16, 1.4, 1.4);
          ctx.fillRect(x + 2, y - 7, 1.4, 1.4);
        }
      }
    }
  }
  // radio mast at the front-left corner
  {
    const mu = -3.35, mv = 3.25;
    const mat = material(sky, '#8d96a2').base;
    const x = projX(p, mu, mv), y = projY(p, mu, mv, 0), top = projY(p, mu, mv, 1.06);
    ctx.beginPath();
    ctx.moveTo(x - 2.4, y);
    ctx.lineTo(x, top);
    ctx.lineTo(x + 2.4, y);
    ctx.lineWidth = 0.9;
    ctx.strokeStyle = mat;
    ctx.stroke();
    if (detail >= 1) {
      ctx.beginPath();
      for (let k = 1; k < 7; k++) {
        const f = k / 7, yy = y + (top - y) * f, hw = 2.4 * (1 - f);
        ctx.moveTo(x - hw, yy);
        ctx.lineTo(x + hw, yy);
      }
      ctx.lineWidth = 0.5;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(x, top - 1, 1.5, 0, TAU);
    ctx.fillStyle = sky.glow > 0.05 ? '#ff5a4a' : mix('#d94a3d', mat, 0.4);
    ctx.fill();
  }
  fence(ctx, p, sky, [-B, B], [-B, B], detail);
}
const XMAS_STAR = '#ffd94a';

/** Rotor and the blinking beacons. */
export function animBase(ctx: CanvasRenderingContext2D, o: Obj, sky: SkyState, t: number, scale: number): void {
  const p = giftProj(o);
  const hx = projX(p, HELI.u, HELI.v), hy = projY(p, HELI.u, HELI.v, HELI_HUB_Z);
  if (scale >= 0.25) {
    const R = 0.66;
    const a = t * 0.0032;
    // blur disc, then two blades
    ctx.beginPath();
    ctx.ellipse(hx, hy, R * 64 * 0.7071, R * 64 * 0.3536, 0, 0, TAU);
    ctx.fillStyle = alpha(sky.palette.edge, 0.07);
    ctx.fill();
    ctx.lineCap = 'round';
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = material(sky, '#2f3329').base;
    for (let b = 0; b < 2; b++) {
      const ang = a + b * Math.PI;
      const u = HELI.u + Math.cos(ang) * R, v = HELI.v + Math.sin(ang) * R;
      ctx.beginPath();
      ctx.moveTo(hx, hy);
      ctx.lineTo(projX(p, u, v), projY(p, u, v, HELI_HUB_Z));
      ctx.stroke();
    }
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.arc(hx, hy, 1.6, 0, TAU);
    ctx.fillStyle = material(sky, '#3a3f35').base;
    ctx.fill();
  }
  if (sky.glow > 0.05 && (t * 0.001) % 1.4 < 0.18) {
    glowDot(ctx, hx, hy - 8, 8, '#ff4a3a', 0.9 * sky.glow);
    const mx = projX(p, -3.35, 3.25), my = projY(p, -3.35, 3.25, 1.06) - 1;
    glowDot(ctx, mx, my, 9, '#ff4a3a', 0.9 * sky.glow);
  }
}

// ── churches ─────────────────────────────────────────────────────────────────
const GLASS = ['#3f7de0', '#d94f4f', '#e8b422', '#4fa86a'];

function stainedGlass(sky: SkyState, c: string): string {
  const day = mix(material(sky, c).base, '#ffffff', 0.04);
  return mix(day, lighten(c, 0.3), sky.glow * 0.9);
}

export function drawChurch(ctx: CanvasRenderingContext2D, o: Obj, sky: SkyState, detail: number): void {
  const p = giftProj(o);
  const pal = sky.palette;
  const stone = o.landmark!.id.indexOf('nicholas') >= 0;
  const wall = wallMat(sky, stone ? '#c7bda8' : '#f6f3ee');
  const trim = wallMat(sky, stone ? '#e4dccb' : '#e8e0d0');
  const roof = material(sky, stone ? ROOFS[0] : '#b3553f');
  const door = material(sky, '#5a3d2a');
  shadowOf(ctx, p, sky, 1.5, 0.09);
  // plinth and the path to the door
  box(ctx, p, -0.6, 0.6, -1.4, 0.85, 0, 0.05, trim.top, trim.l, trim.r);
  flat(ctx, p, -0.15, 0.15, 1.42, 1.5, 0.004, material(sky, '#c9bd9c').base);

  // nave
  const U = 0.5, v0 = -1.3, v1 = 0.78, H = 0.38, RZ = 0.7;
  box(ctx, p, -U, U, v0, v1, 0.05, H, null, wall.l, wall.r);
  // buttresses and stained-glass windows on the right wall
  const wins = [-0.98, -0.5, -0.02, 0.46];
  if (detail >= 1) {
    for (let k = 0; k < wins.length; k++) {
      const c = wins[k];
      // window: frame, glass, leading
      const fr: number[] = [];
      const arch = (halfW: number, z0: number, zs: number, zt: number, plane: number) => {
        const pts: number[] = [plane, c + halfW, z0, plane, c - halfW, z0, plane, c - halfW, zs];
        for (let i = 1; i < 6; i++) {
          const a = (i / 6) * Math.PI;
          pts.push(plane, c - halfW * Math.cos(a), zs + (zt - zs) * Math.sin(a));
        }
        pts.push(plane, c + halfW, zs);
        return pts;
      };
      fr.push(...arch(0.115, 0.1, 0.27, 0.35, U + 0.0008));
      fillPoly(ctx, p, fr, trim.base);
      const gcol = GLASS[Math.floor(hash(o.seed, k, 7) * GLASS.length)];
      const gcol2 = GLASS[(Math.floor(hash(o.seed, k, 7) * GLASS.length) + 2) % GLASS.length];
      fillPoly(ctx, p, arch(0.088, 0.115, 0.27, 0.33, U + 0.0016), stainedGlass(sky, gcol));
      // lower pane a second colour
      fillPoly(ctx, p, [U + 0.002, c + 0.088, 0.115, U + 0.002, c - 0.088, 0.115, U + 0.002, c - 0.088, 0.19, U + 0.002, c + 0.088, 0.19], stainedGlass(sky, gcol2));
      seg(ctx, p, [U + 0.003, c, 0.115], [U + 0.003, c, 0.35], alpha(wall.dark, 0.7), 0.8);
      seg(ctx, p, [U + 0.003, c - 0.09, 0.19], [U + 0.003, c + 0.09, 0.19], alpha(wall.dark, 0.7), 0.8);
      seg(ctx, p, [U + 0.003, c - 0.09, 0.26], [U + 0.003, c + 0.09, 0.26], alpha(wall.dark, 0.7), 0.8);
    }
    for (const b of [-1.24, -0.74, -0.26, 0.22, 0.74]) box(ctx, p, U, U + 0.05, b - 0.035, b + 0.035, 0.05, 0.31, trim.top, trim.l, trim.r);
  }
  // front gable end of the nave, then the roof
  fillPoly(ctx, p, [-U, v1, H, U, v1, H, 0, v1, RZ], wall.l);
  const E0: [number, number, number] = [U + 0.08, v1 + 0.06, H - 0.02], E1: [number, number, number] = [U + 0.08, v0 - 0.06, H - 0.02];
  const R0: [number, number, number] = [0, v1 + 0.06, RZ], R1: [number, number, number] = [0, v0 - 0.06, RZ];
  fillPoly(ctx, p, [...E0, ...E1, ...R1, ...R0], roof.r);
  if (detail >= 1) {
    for (const f of [0.33, 0.66]) seg(ctx, p, [U + 0.08 * (1 - f), v1 + 0.06, H - 0.02 + (RZ - H + 0.02) * f], [U + 0.08 * (1 - f), v0 - 0.06, H - 0.02 + (RZ - H + 0.02) * f], alpha(roof.dark, 0.5), 0.7);
  }
  seg(ctx, p, R0, R1, roof.dark, 1.3);
  if (xmasOn()) snowFace(ctx, p, snowMat(sky).r, E0, E1, R0, R1, 0.8);
  // left roof edge (overhang over the gable) as a thin fascia
  seg(ctx, p, [-U - 0.07, v1 + 0.06, H - 0.02], [0, v1 + 0.06, RZ], roof.dark, 1.6);
  if (xmasOn()) seg(ctx, p, [0.005, v1 + 0.06, RZ + 0.004], [-U - 0.05, v1 + 0.06, H], snowMat(sky).top, 1.3);

  // the tower
  const T = 0.34, Td = 0.34, vt = 1.08;
  const tp = sub(p, 0, vt);
  box(ctx, tp, -T, T, -Td, Td, 0.05, 1.2, null, wall.l, wall.r);
  // entrance: arched double door
  fillPoly(ctx, tp, archL(0, 0.12, 0.05, 0.25, 0.34, Td + 0.001, 6), trim.base);
  fillPoly(ctx, tp, archL(0, 0.095, 0.05, 0.25, 0.32, Td + 0.002, 6), door.l);
  if (detail >= 1) {
    seg(ctx, tp, [0, Td + 0.003, 0.05], [0, Td + 0.003, 0.32], door.dark, 0.8);
    // rose window, glowing at night
    const rc = [0, Td + 0.002, 0.62] as const, rr = 0.1;
    const ring: number[] = [];
    for (let i = 0; i < 20; i++) ring.push(rc[0] + rr * Math.cos((i / 20) * TAU), rc[1], rc[2] + rr * Math.sin((i / 20) * TAU));
    fillPoly(ctx, tp, ring, trim.base);
    const ring2: number[] = [];
    for (let i = 0; i < 20; i++) ring2.push(rc[0] + (rr - 0.02) * Math.cos((i / 20) * TAU), rc[1] + 0.001, rc[2] + (rr - 0.02) * Math.sin((i / 20) * TAU));
    fillPoly(ctx, tp, ring2, stainedGlass(sky, '#d94f4f'));
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI;
      seg(ctx, tp, [rc[0] + 0.08 * Math.cos(a), rc[1] + 0.002, rc[2] + 0.08 * Math.sin(a)], [rc[0] - 0.08 * Math.cos(a), rc[1] + 0.002, rc[2] - 0.08 * Math.sin(a)], stainedGlass(sky, '#3f7de0'), 1.4);
    }
    // little side windows on the tower
    faceR(ctx, tp, T + 0.001, -0.07, 0.07, 0.42, 0.6, glassColor(sky, true, 0.8));
    // belfry louvres on both visible faces
    const louv = mix(material(sky, '#3b3f4d').base, COLORS.glow, 0.25 * sky.glow);
    for (const du of [-0.14, 0.14]) {
      fillPoly(ctx, tp, archL(du, 0.06, 0.9, 1.04, 1.1, Td + 0.001, 5), louv);
    }
    for (const dv of [-0.14, 0.14]) {
      faceR(ctx, tp, T + 0.001, dv - 0.06, dv + 0.06, 0.9, 1.06, louv);
    }
  }
  // wreath on the door, a red bow and berries
  if (xmasOn() && detail >= 1) {
    const wx = projX(tp, 0, Td + 0.01), wy = projY(tp, 0, Td + 0.01, 0.2);
    ctx.beginPath();
    ctx.ellipse(wx, wy, 5, 5.3, 0, 0, TAU);
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = mix('#1f6b3c', pal.skyTop, 0.35 * sky.darkness);
    ctx.stroke();
    ctx.fillStyle = sky.glow > 0.05 ? '#ff4a4a' : '#d6382f';
    for (const [dx, dy] of [[-3.5, -2], [3.5, 1], [-1, 4.5], [2.5, -4]]) ctx.fillRect(wx + dx - 0.7, wy + dy - 0.7, 1.4, 1.4);
    ctx.beginPath();
    ctx.moveTo(wx, wy + 5);
    ctx.lineTo(wx - 3.2, wy + 8);
    ctx.lineTo(wx - 1.2, wy + 5.6);
    ctx.lineTo(wx + 1.2, wy + 5.6);
    ctx.lineTo(wx + 3.2, wy + 8);
    ctx.closePath();
    ctx.fillStyle = '#d6382f';
    ctx.fill();
  }
  box(ctx, tp, -T - 0.04, T + 0.04, -Td - 0.04, Td + 0.04, 1.2, 1.26, trim.top, trim.l, trim.r);
  if (xmasOn()) snowTop(ctx, tp, sky, -T - 0.04, T + 0.04, -Td - 0.04, Td + 0.04, 1.26, 0.04);
  // spire
  const S = T - 0.02, Sd = Td - 0.02, Z0 = 1.26, Z1 = 2.18;
  fillPoly(ctx, tp, [-S, Sd, Z0, S, Sd, Z0, 0, 0, Z1], roof.l);
  fillPoly(ctx, tp, [S, Sd, Z0, S, -Sd, Z0, 0, 0, Z1], roof.r);
  if (xmasOn()) {
    const sn = snowMat(sky);
    snowFace(ctx, tp, sn.l, [-S, Sd, Z0], [S, Sd, Z0], [0, 0, Z1], [0, 0, Z1], 0.5);
    snowFace(ctx, tp, sn.r, [S, Sd, Z0], [S, -Sd, Z0], [0, 0, Z1], [0, 0, Z1], 0.5);
  }
  if (detail >= 1) {
    for (const f of [0.35, 0.65]) {
      const z = Z0 + (Z1 - Z0) * f, k = 1 - f;
      seg(ctx, tp, [-S * k, Sd * k, z], [S * k, Sd * k, z], alpha(roof.dark, 0.45), 0.7);
      seg(ctx, tp, [S * k, Sd * k, z], [S * k, -Sd * k, z], alpha(roof.dark, 0.45), 0.7);
    }
  }
  // cross
  {
    const x = projX(tp, 0, 0), y = projY(tp, 0, 0, Z1);
    ctx.strokeStyle = emit(sky, COLORS.gold, 0.5);
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.moveTo(x, y + 1);
    ctx.lineTo(x, y - 12);
    ctx.moveTo(x - 4, y - 8);
    ctx.lineTo(x + 4, y - 8);
    ctx.stroke();
  }
  // string lights along the eaves
  if (xmasOn() && detail >= 1) {
    drawLights(ctx, p, sky, [
      [U + 0.09, v1 + 0.07, H - 0.015, U + 0.09, v0 - 0.07, H - 0.015],
      [-U - 0.08, v1 + 0.07, H - 0.015, 0, v1 + 0.07, RZ - 0.01],
    ], o.seed, detail, 0.9);
    drawLights(ctx, tp, sky, [[-T - 0.05, Td + 0.05, 1.195, T + 0.05, Td + 0.05, 1.195, T + 0.05, -Td - 0.05, 1.195]], o.seed + 3, detail, 0.85);
  }
  // soft glow around the lit windows
  if (sky.glow > 0.05 && detail >= 2) {
    for (const c of wins) glowDot(ctx, projX(p, U, c), projY(p, U, c, 0.22), 15, '#ffc95c', 0.22 * sky.glow);
    glowDot(ctx, projX(tp, 0, Td), projY(tp, 0, Td, 0.62), 15, '#ffc95c', 0.2 * sky.glow);
  }
  void WALLS;
}
