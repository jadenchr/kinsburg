// The Kinsburg Doomsday cast: one small drawing per role (the `look` in shared/doomsday.mjs).
// All of them are Kinsburg's own characters, made from things in this town: lamps, trams, bricks,
// bells, socks. Keep it that way: nothing borrowed from comics, films or games.
//
// Units: a figure is ~34 units tall, centred on (0, 0), facing right. `t` is the frame time in ms.
import { alpha, mix, type SkyState } from '../theme';

type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2;

function oval(c: Ctx, x: number, y: number, rx: number, ry: number, fill: string, rot = 0) {
  c.beginPath();
  c.ellipse(x, y, rx, ry, rot, 0, TAU);
  c.fillStyle = fill;
  c.fill();
}
function shape(c: Ctx, pts: readonly number[], fill: string) {
  c.beginPath();
  for (let i = 0; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
  c.closePath();
  c.fillStyle = fill;
  c.fill();
}
function stroke(c: Ctx, pts: readonly number[], color: string, w: number) {
  c.beginPath();
  for (let i = 0; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
  c.strokeStyle = color;
  c.lineWidth = w;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.stroke();
}
function rrect(c: Ctx, x: number, y: number, w: number, h: number, r: number, fill: string) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fillStyle = fill;
  c.fill();
}

const SKIN = ['#f1c9a5', '#c98d63', '#8d5a3b', '#e3b08a', '#6b4330'];
const INK = '#2a2433';

/** Head with a face: friendly eyes for heroes, slanted brows for villains. */
function head(c: Ctx, x: number, y: number, r: number, skin: string, mean: boolean) {
  oval(c, x, y, r, r, skin);
  oval(c, x + r * 0.2, y, r * 0.13, r * 0.2, INK);
  oval(c, x + r * 0.68, y, r * 0.12, r * 0.2, INK);
  if (mean) {
    stroke(c, [x, y - r * 0.5, x + r * 0.36, y - r * 0.24], INK, r * 0.14);
    stroke(c, [x + r * 0.86, y - r * 0.5, x + r * 0.58, y - r * 0.24], INK, r * 0.14);
    stroke(c, [x + r * 0.2, y + r * 0.5, x + r * 0.5, y + r * 0.42, x + r * 0.7, y + r * 0.5], INK, r * 0.12);
  } else {
    c.beginPath();
    c.arc(x + r * 0.44, y + r * 0.28, r * 0.28, 0.2, Math.PI - 0.2);
    c.strokeStyle = INK;
    c.lineWidth = r * 0.13;
    c.stroke();
  }
}
/** Arms and legs trailing behind a flying body, with a little kick. */
function limbs(c: Ctx, color: string, boots: string, t: number) {
  const k = Math.sin(t / 170) * 1.6;
  stroke(c, [-3, 8, -8, 12 + k, -12, 12 + k], color, 3);
  stroke(c, [0, 9, -5, 15 - k, -9, 16 - k], color, 3);
  oval(c, -12.5, 12 + k, 2.4, 1.9, boots);
  oval(c, -9.5, 16 - k, 2.4, 1.9, boots);
}
const arm = (c: Ctx, color: string, skin: string, x: number, y: number) => {
  stroke(c, [2, 2, x * 0.55, y * 0.4 + 2, x, y], color, 2.8);
  oval(c, x, y, 1.9, 1.9, skin);
};

type Draw = (c: Ctx, t: number, skin: string, glow: number) => void;

const LOOKS: Record<string, Draw> = {
  // ── heroes ──
  porchlight(c, t, skin, glow) {
    const pulse = 0.8 + 0.2 * Math.sin(t / 260);
    const g = c.createRadialGradient(1, -13, 2, 1, -13, 26);
    g.addColorStop(0, alpha('#ffd977', (0.4 + 0.35 * glow) * pulse));
    g.addColorStop(1, alpha('#ffd977', 0));
    c.fillStyle = g;
    c.fillRect(-26, -40, 54, 54);
    limbs(c, '#3d5a80', '#293f5c', t);
    rrect(c, -6, -3, 13, 14, 5, '#e0a526'); // a mustard raincoat with brass buttons
    for (const y of [1, 4.5, 8]) oval(c, 3, y, 0.9, 0.9, '#fff0c2');
    arm(c, '#e0a526', skin, 13, -3);
    head(c, 1, -9, 6.4, skin, false);
    shape(c, [-9, -11, 11, -11, 6, -20, -4, -20], '#fff0bf'); // the lampshade
    stroke(c, [-9, -11, 11, -11], '#c9812b', 1.4);
    rrect(c, -0.4, -23, 2.8, 3.4, 1, '#c9812b');
  },
  paperwing(c, t, skin) {
    const f = Math.sin(t / 150) * 5;
    shape(c, [-2, -1, -20, -17 - f, -12, 0], '#ffffff');
    shape(c, [-2, -1, -12, 0, -17, 6 - f * 0.4], '#cfdcf0');
    shape(c, [1, -1, 5, -21 - f, 11, -4], '#eef4ff');
    stroke(c, [-2, -1, -12, 0], '#9fb3d4', 0.7);
    limbs(c, '#6b4c8a', '#4b3364', t);
    rrect(c, -5, -3, 11, 13, 4.5, '#8b64b0');
    rrect(c, -8, 4, 8, 6, 1.5, '#a66a3a'); // satchel
    stroke(c, [-4, 4, 5, -3], '#7d4c26', 1.1);
    shape(c, [13, -6, 20, -8, 21, -3, 14, -1], '#ffffff'); // a letter
    stroke(c, [13, -6, 17.5, -4.4, 20, -8], '#d0603f', 0.8);
    arm(c, '#8b64b0', skin, 13, -3);
    head(c, 1, -9, 6.2, skin, false);
    shape(c, [-6, -12, 8, -12, 1, -21], '#f5f8ff'); // a folded paper hat
    shape(c, [1, -12, 8, -12, 1, -21], '#d3deef');
  },
  kiln(c, t) {
    const brick = (x: number, y: number, w: number, h: number) => {
      rrect(c, x, y, w, h, 2, '#b5573c');
      c.save();
      c.beginPath();
      c.rect(x, y, w, h);
      c.clip();
      for (let r = 0; r * 3.2 < h; r++) {
        stroke(c, [x, y + r * 3.2, x + w, y + r * 3.2], '#8d3f2a', 0.6);
        for (let k = r % 2 ? 2.5 : 5; k < w; k += 5) stroke(c, [x + k, y + r * 3.2, x + k, y + (r + 1) * 3.2], '#8d3f2a', 0.6);
      }
      c.restore();
    };
    for (let i = 0; i < 3; i++) {
      const u = (t / 1500 + i / 3) % 1;
      oval(c, -5 - u * 9, -21 - u * 12, 1.5 + u * 3, 1.3 + u * 2.6, alpha('#efe9e4', 0.6 * (1 - u)));
    }
    brick(-12, 9, 8, 8);
    brick(1, 9, 8, 8);
    brick(-12, -7, 23, 18);
    brick(9, -4 + Math.sin(t / 300) * 1.5, 10, 7);
    brick(-7, -17, 15, 11);
    brick(-7, -22, 5, 6);
    rrect(c, 2, -13, 5, 4, 2, '#ffcf6b');
    rrect(c, -4, -13, 4, 4, 2, '#ffcf6b');
    c.beginPath(); // the oven door in its belly, glowing
    c.arc(0, 8, 5.5, Math.PI, 0);
    c.closePath();
    c.fillStyle = mix('#ff9a3c', '#ffd977', 0.5 + 0.5 * Math.sin(t / 200));
    c.fill();
  },
  tramline(c, t, skin, glow) {
    for (const y of [17, 20.5]) {
      const g = c.createLinearGradient(-48, 0, 14, 0);
      g.addColorStop(0, alpha('#49d6b8', 0));
      g.addColorStop(1, alpha('#8df5df', 0.75 + 0.25 * glow));
      c.strokeStyle = g;
      c.lineWidth = 1.4;
      c.beginPath();
      c.moveTo(-48, y - 4);
      c.quadraticCurveTo(-18, y + 2, 14, y);
      c.stroke();
    }
    const slide = ((t / 90) % 9); // sleepers rushing by underneath
    for (let i = 0; i < 5; i++) stroke(c, [-24 + i * 9 - slide, 16.5, -25 + i * 9 - slide, 21], alpha('#49d6b8', 0.2 + i * 0.15), 1.1);
    stroke(c, [-2, 8, -5, 15], '#26424a', 3.4);
    stroke(c, [3, 8, 6, 15], '#26424a', 3.4);
    rrect(c, -8, 14, 7, 3, 1.3, '#c8453b');
    rrect(c, 4, 14, 7, 3, 1.3, '#c8453b');
    rrect(c, -6, -3, 13, 13, 3.5, '#2f8f83');
    rrect(c, -6, 2.5, 13, 2.4, 0, '#f3e6c4');
    arm(c, '#2f8f83', skin, 13, 0);
    head(c, 1, -9, 6.2, skin, false);
    rrect(c, -6, -17.5, 14, 5, 2, '#1e5f57'); // conductor's cap
    rrect(c, 3, -13.5, 8, 1.8, 0.9, '#123f3a');
    oval(c, 2.5, -15, 1.4, 1.4, '#ffd977');
  },
  snowglobe(c, t, skin) {
    limbs(c, '#b23a48', '#7d2430', t);
    rrect(c, -5, -4, 11, 13, 4.5, '#d8505e');
    rrect(c, -5, 0, 11, 2.4, 0, '#ffffff');
    head(c, 0, -8, 5.6, skin, false);
    oval(c, 0, -14, 2.6, 2.3, '#ffffff');
    oval(c, 0, -3, 19, 19, alpha('#bfe6ff', 0.24));
    c.strokeStyle = alpha('#ffffff', 0.85);
    c.lineWidth = 1.2;
    c.beginPath();
    c.arc(0, -3, 19, 0, TAU);
    c.stroke();
    c.beginPath();
    c.arc(0, -3, 15, -2.6, -1.8);
    c.lineWidth = 2;
    c.stroke();
    for (let i = 0; i < 9; i++) {
      const u = (t / 2600 + i * 0.37) % 1, x = Math.sin(i * 2.4 + t / 900) * 12;
      const y = -17 + u * 28;
      if (x * x + (y + 3) ** 2 < 280) oval(c, x, y, 0.9, 0.9, '#ffffff');
    }
    shape(c, [-13, 13, 13, 13, 16, 19, -16, 19], '#8a5a35'); // the wooden base
  },
  belltower(c, t, skin) {
    const u = (t / 1100) % 1;
    for (const k of [u, (u + 0.5) % 1]) {
      c.strokeStyle = alpha('#ffd35c', 0.6 * (1 - k));
      c.lineWidth = 1.3;
      c.beginPath();
      c.ellipse(0, 9, 15 + k * 15, 5 + k * 6, 0, 0, TAU);
      c.stroke();
    }
    const sway = Math.sin(t / 275) * 3;
    oval(c, sway, 15, 2.6, 2.6, '#8f6a1c');
    c.beginPath(); // a bell for a skirt
    c.moveTo(-4, -4);
    c.bezierCurveTo(-11, 0, -9, 9, -15, 13);
    c.lineTo(15, 13);
    c.bezierCurveTo(9, 9, 11, 0, 5, -4);
    c.closePath();
    c.fillStyle = '#d9a52e';
    c.fill();
    stroke(c, [-14, 11.4, 14, 11.4], '#f7d678', 1.6);
    stroke(c, [-8, 5, 8, 5], '#b5831d', 1);
    arm(c, '#7a3f5c', skin, 12, -7);
    head(c, 1, -10, 6, skin, false);
    shape(c, [-7, -13, 9, -13, 1, -25], '#7a3f5c'); // a steeple hat
    oval(c, 1, -25, 1.3, 1.3, '#ffd35c');
  },
  windowbox(c, t, skin) {
    c.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const w = Math.sin(t / 300 + i) * 4;
      c.beginPath();
      c.moveTo(-4, i * 4);
      c.bezierCurveTo(-13, -3 + i * 6 + w, -17, 9 + i * 3 - w, -27, i * 8 - 5 + w);
      c.strokeStyle = '#4d9448';
      c.lineWidth = 2;
      c.stroke();
      oval(c, -16, 2 + i * 5, 3.4, 1.7, '#6cb85f', 0.6 + i);
      oval(c, -27, i * 8 - 5 + w, 2.5, 2.5, ['#f27fa5', '#ffd35c', '#ffffff'][i]);
      oval(c, -27, i * 8 - 5 + w, 1, 1, '#c9812b');
    }
    limbs(c, '#7a5a3c', '#4e3823', t);
    rrect(c, -5, -3, 12, 13, 4.5, '#5da653');
    arm(c, '#5da653', skin, 13, -4);
    head(c, 1, -8, 6.2, skin, false);
    for (let i = 0; i < 4; i++) {
      stroke(c, [-4 + i * 3.5, -16, -5 + i * 4, -22 - (i % 2) * 3], '#4d9448', 1.2);
      oval(c, -5 + i * 4, -23 - (i % 2) * 3, 2.3, 2.3, ['#f27fa5', '#ffd35c', '#e8604c', '#b98be0'][i]);
    }
    shape(c, [-7, -17, 9, -17, 7, -11, -5, -11], '#c8643f'); // a flowerpot hat
    rrect(c, -8, -18, 18, 2.6, 1, '#dd7b52');
  },
  nightbaker(c, t, skin) {
    rrect(c, -18, 10, 37, 6.5, 3.2, '#d9a066'); // the flying rolling pin
    rrect(c, -24, 11.6, 7, 3.2, 1.6, '#a8703c');
    rrect(c, 18, 11.6, 7, 3.2, 1.6, '#a8703c');
    for (let i = 0; i < 4; i++) {
      const u = (t / 900 + i / 4) % 1;
      oval(c, -24 - u * 20, 13 + Math.sin(i * 3 + u * 4) * 4, 1.4 * (1 - u) + 0.5, 1.4 * (1 - u) + 0.5, alpha('#ffffff', 0.8 * (1 - u)));
    }
    stroke(c, [-1, 7, 5, 9, 3, 14], '#35406b', 3.4);
    rrect(c, -6, -4, 13, 14, 4.5, '#35406b');
    rrect(c, -1, -1, 8, 11, 2, '#ffffff');
    c.save();
    c.translate(13, -4);
    c.rotate(-0.7 + Math.sin(t / 240) * 0.2);
    rrect(c, -3, -1.9, 19, 3.8, 1.9, '#d98f3d'); // a warm baguette
    for (const x of [2, 6, 10]) stroke(c, [x, -1, x + 1.6, 1], '#f6cf8c', 0.9);
    c.restore();
    arm(c, '#35406b', skin, 12, -3);
    head(c, 1, -10, 6.2, skin, false);
    rrect(c, -5, -18, 12, 4.4, 1, '#ffffff');
    for (const [x, r] of [[-3.5, 4], [1, 4.8], [5.5, 4]] as const) oval(c, x, -20.5, r, r * 0.9, '#ffffff');
  },

  // ── villains ──
  rust(c, t, skin) {
    const gear = (x: number, y: number, r: number, a: number, col: string) => {
      c.save();
      c.translate(x, y);
      c.rotate(a);
      for (let i = 0; i < 8; i++) {
        c.rotate(TAU / 8);
        c.fillStyle = col;
        c.fillRect(-r * 0.18, -r * 1.25, r * 0.36, r * 0.5);
      }
      oval(c, 0, 0, r, r, col);
      oval(c, 0, 0, r * 0.42, r * 0.42, '#5a3320');
      c.restore();
    };
    stroke(c, [9, -2, 12, -22], '#6d6a70', 1.5); // a parasol of scrap gears
    gear(12, -24, 8, t / 500, '#b4622f');
    gear(0, -26, 4.6, -t / 320, '#8a8790');
    shape(c, [-4, -3, 7, -3, 13, 15, 7, 12, 2, 17, -4, 12, -11, 15], '#9b4a24');
    stroke(c, [-6, 7, 9, 7], '#c98a4f', 1.4);
    for (const x of [-4, 1, 6]) oval(c, x, 7, 0.9, 0.9, '#5a3320');
    arm(c, '#7d3a1c', skin, 10, -3);
    head(c, 1, -9, 6, skin, true);
    oval(c, -4, -12, 4.6, 4.2, '#c9542b');
    oval(c, -7, -8, 2.8, 3.8, '#c9542b');
    oval(c, 1, -14, 5, 2.6, '#c9542b');
  },
  fog(c, t, skin) {
    for (let i = 0; i < 7; i++) {
      const x = -15 + i * 5 + Math.sin(t / 600 + i * 1.7) * 3, y = 11 + Math.sin(t / 480 + i) * 2 + (i % 2) * 3;
      oval(c, x, y, 8, 5, alpha(i % 2 ? '#c6cfdc' : '#e3e8f0', 0.75));
    }
    shape(c, [-5, -3, 7, -3, 14, 13, -12, 13], '#8c98ad');
    for (let i = 0; i < 3; i++) oval(c, -5 + i * 6, 3 + (i % 2) * 2, 6, 3, alpha('#e3e8f0', 0.7));
    arm(c, '#8c98ad', skin, 13, -5);
    oval(c, 0, -10, 8.6, 8.2, '#dfe5ee');
    head(c, 1.5, -8.6, 5.6, skin, true);
    oval(c, -5, -15, 4.4, 4, '#dfe5ee');
    oval(c, 2, -17, 5, 3.6, '#eef1f6');
  },
  pothole(c, t, skin) {
    oval(c, 0, 16, 21, 6.4, '#6a6672'); // he rides his own pothole
    oval(c, 0, 15.6, 17, 4.6, '#17141d');
    for (let i = 0; i < 4; i++) oval(c, Math.cos(t / 400 + i * 1.6) * 20, 16 + Math.sin(t / 400 + i * 1.6) * 6, 1.6, 1.2, '#8d8996');
    shape(c, [-5, -4, 7, -4, 9, 15, -7, 15], '#3a3645');
    rrect(c, -4, 4, 11, 2.6, 0, '#ffd23f');
    arm(c, '#3a3645', skin, 13, -2);
    head(c, 1, -9, 6, skin, true);
    stroke(c, [1, -5.4, 4, -6.2, 8, -5], '#3a2a20', 1.4);
    shape(c, [-3, -14, 5, -14, 2.2, -28, -0.2, -28], '#f07a2a'); // traffic cone
    shape(c, [-1.9, -18.6, 3.9, -18.6, 3.2, -22, -1.2, -22], '#ffffff');
    rrect(c, -7, -15, 16, 2.6, 1, '#d8641b');
  },
  drizzle(c, t, skin) {
    for (let i = 0; i < 8; i++) {
      const u = (t / 620 + i * 0.29) % 1, x = -13 + i * 4;
      stroke(c, [x, -17 + u * 34, x - 1, -13 + u * 34], alpha('#7fb4ea', 0.85 * (1 - u)), 1.2);
    }
    limbs(c, '#31435e', '#1f2c40', t);
    rrect(c, -6, -3, 13, 14, 4, '#4b688f');
    shape(c, [1, -3, 7, -3, 4, 3], '#e7edf5');
    stroke(c, [13, -2, 13, 11, 11, 13, 9, 11], '#2b2b33', 1.5); // furled umbrella
    shape(c, [11.6, -2, 14.4, -2, 13.6, 9, 12.4, 9], '#8f2f4c');
    arm(c, '#4b688f', skin, 13, -2);
    head(c, 1, -8, 6, skin, true);
    for (const [x, y, r] of [[-9, -21, 5.5], [-2, -25, 7.5], [7, -23, 6.5], [12, -20, 4.5], [1, -20, 7]] as const) oval(c, x, y, r, r * 0.78, '#6f7d95');
    oval(c, -2, -27, 4.6, 3, '#8f9cb3');
  },
  unplugger(c, t, skin) {
    const w = Math.sin(t / 260) * 5;
    c.beginPath(); // a long power-cord tail
    c.moveTo(-4, 8);
    c.bezierCurveTo(-16, 20 + w, -22, -4 - w, -33, 5 + w);
    c.strokeStyle = '#24222b';
    c.lineWidth = 2.2;
    c.lineCap = 'round';
    c.stroke();
    rrect(c, -40, 1 + w, 8, 8, 2, '#e9e4da');
    stroke(c, [-40, 3.4 + w, -44, 3.4 + w], '#a9a6b0', 1.6);
    stroke(c, [-40, 6.6 + w, -44, 6.6 + w], '#a9a6b0', 1.6);
    if (Math.floor(t / 130) % 5 < 2) stroke(c, [-45, 1 + w, -49, 4 + w, -46, 6 + w, -51, 10 + w], '#ffe066', 1.2);
    limbs(c, '#4d4360', '#2b2438', t);
    rrect(c, -6, -3, 13, 14, 4.5, '#6b5a8c');
    for (const [x, y] of [[-1, 2], [3.4, 2]] as const) rrect(c, x, y, 1.5, 4, 0.6, '#241d33');
    arm(c, '#6b5a8c', skin, 13, -4);
    head(c, 1, -9, 6.2, skin, true);
    rrect(c, -6.5, -18, 15, 6, 3, '#e9e4da'); // a socket for a hat
    for (const x of [-1.6, 2.6]) rrect(c, x, -23, 1.8, 5.5, 0.6, '#a9a6b0');
  },
  sockthief(c, t, skin) {
    const sway = Math.sin(t / 300) * 2;
    oval(c, -12, 3 + sway, 9.5, 10.5, '#e8dcc4'); // the sack
    stroke(c, [-6, -5 + sway, 3, -3], '#b9a883', 2);
    const sock = (x: number, y: number, a: number, col: string) => {
      c.save();
      c.translate(x, y);
      c.rotate(a);
      rrect(c, -1.8, -6, 3.8, 8, 1.4, col);
      rrect(c, -1.8, 0, 7, 3.6, 1.8, col);
      rrect(c, -1.8, -6, 3.8, 1.8, 0.8, '#ffffff');
      c.restore();
    };
    sock(-14, -9 + sway, -0.4, '#e8604c');
    sock(-8, -10 + sway, 0.3, '#49b3a2');
    limbs(c, '#5b4a3f', '#e8604c', t);
    rrect(c, -5, -3, 12, 13, 4.5, '#f0b84a');
    for (const y of [0, 4, 8]) rrect(c, -5, y, 12, 1.8, 0, '#7a4a8c');
    arm(c, '#f0b84a', skin, 12, -4);
    sock(14, -3, 0.2 + sway * 0.1, '#7a4a8c');
    head(c, 1, -9, 6.2, skin, true);
    oval(c, 0.6, -14, 6.4, 3.6, '#49b3a2'); // one sock for a hat
    sock(-5, -15, 1.2, '#49b3a2');
  },
  mothball(c, t, skin) {
    const f = 0.72 + 0.28 * Math.sin(t / 90);
    for (const s of [-1, 1]) {
      c.save();
      c.translate(0, 1);
      c.scale(s * f, 1);
      oval(c, 13, -8, 11, 9, '#c2a878', -0.5);
      oval(c, 11, 6, 8, 6, '#a88d5e', 0.5);
      oval(c, 14, -8, 4, 4, '#f1e6c8');
      oval(c, 14, -8, 2, 2, '#6b4f7d');
      c.restore();
    }
    for (let i = 0; i < 5; i++) {
      const a = t / 500 + (i * TAU) / 5;
      oval(c, Math.cos(a) * 25, Math.sin(a * 1.3) * 14 - 4, 1.8, 1, '#e8dcc0', a);
    }
    rrect(c, -5, -3, 11, 17, 4.5, '#6b7a52');
    shape(c, [-5, 2, 6, 2, 8, 16, -7, 16], '#f4f1e6');
    head(c, 1, -9, 6, skin, true);
    stroke(c, [-1, -15, -5, -23], '#6b4f3a', 1);
    stroke(c, [4, -15, 8, -23], '#6b4f3a', 1);
    for (const x of [-5, 8]) oval(c, x, -23, 1.7, 2.3, '#c2a878', 0.4);
    c.strokeStyle = '#d8b24a';
    c.lineWidth = 0.9;
    for (const x of [2.2, 5.6]) { c.beginPath(); c.arc(x, -9, 1.9, 0, TAU); c.stroke(); }
  },
  dust(c, t, skin) {
    for (let i = 0; i < 7; i++) {
      const u = (t / 1900 + i / 7) % 1;
      oval(c, -7 - u * 22, 13 - Math.sin(u * 3 + i) * 10, 1 + u * 3, 1 + u * 2.4, alpha('#b9a99a', 0.5 * (1 - u)));
    }
    for (let i = 0; i < 9; i++) { // a ballgown made of feather dusters
      const a = Math.PI * (0.1 + (0.8 * i) / 8) + Math.sin(t / 350 + i) * 0.05;
      oval(c, Math.cos(a) * 11, 3 + Math.sin(a) * 10, 6.4, 3.4, i % 2 ? '#b58bb0' : '#d7b3d0', a);
    }
    rrect(c, -4, -4, 10, 11, 4, '#8a5f88');
    stroke(c, [13, -5, 19, -14], '#8a5a35', 1.6);
    for (let i = 0; i < 5; i++) oval(c, 20 + (i - 2) * 2.2, -18 - (i % 2) * 2, 3, 4, i % 2 ? '#f0e4ee' : '#d7b3d0', (i - 2) * 0.3);
    arm(c, '#8a5f88', skin, 13, -5);
    head(c, 1, -10, 6, skin, true);
    for (const [x, y, r] of [[-4, -15, 4.5], [1, -18, 5.5], [5, -15, 3.8], [0, -23, 3.6]] as const) oval(c, x, y, r, r, '#e9e4e0');
  },
};

/** One character. `seed` picks a skin tone; `k` scales it (1 = about 34 px tall). */
export function drawDoomFigure(c: Ctx, look: string, x: number, y: number, k: number, dir: 1 | -1, tilt: number, t: number, seed: number, sky: SkyState): void {
  const draw = LOOKS[look];
  if (!draw) return;
  c.save();
  c.translate(x, y);
  c.scale(k * dir, k);
  c.rotate(tilt);
  draw(c, t + seed * 137, SKIN[seed % SKIN.length], sky.glow);
  c.restore();
}

/** The Big Dim: a huge grumpy cloud the colour of a power cut. `g` 0..1 how much of it there is. */
export function drawBigDim(c: Ctx, x: number, y: number, k: number, g: number, t: number, hurt: number): void {
  if (g <= 0.01) return;
  c.save();
  c.translate(x + (hurt ? Math.sin(t / 22) * 4 * hurt * k : 0), y);
  c.scale(k * (0.4 + 0.6 * g), k * (0.4 + 0.6 * g));
  c.globalAlpha = Math.min(1, g * 1.4);
  const halo = c.createRadialGradient(0, 0, 20, 0, 0, 130);
  halo.addColorStop(0, alpha('#1b1830', 0.5));
  halo.addColorStop(1, alpha('#1b1830', 0));
  c.fillStyle = halo;
  c.fillRect(-130, -130, 260, 260);
  const puffs = [[-44, 8, 24], [44, 8, 24], [-24, -16, 27], [22, -18, 29], [0, 10, 34], [-60, 18, 15], [61, 18, 15], [0, -28, 22]] as const;
  for (const [pass, col] of [[0, '#2a2644'], [1, '#3d3861']] as const)
    puffs.forEach(([px, py, r], i) => {
      const b = Math.sin(t / 700 + i * 1.3) * 2.5;
      oval(c, px, py + b - pass * 5, r - pass * 5, (r - pass * 5) * 0.86, col);
    });
  // the lights it has swallowed, still glowing inside
  for (let i = 0; i < 9; i++) {
    const a = t / 2600 + i * 0.7;
    oval(c, Math.cos(a) * (18 + i * 4), 8 + Math.sin(a * 1.4) * 12, 1.7, 2.2, alpha('#ffd977', 0.35 + 0.35 * Math.sin(t / 240 + i * 2)));
  }
  // sleepy, cross face
  const blink = Math.floor(t / 130) % 31 === 0 ? 0.15 : 1;
  for (const s of [-1, 1]) {
    oval(c, s * 17, -8, 9, 7.5 * blink, '#f4f0ff');
    oval(c, s * 15, -6, 3.4, 4 * blink, '#1b1830');
    stroke(c, [s * 29, -21, s * 8, -13], '#1b1830', 4);
  }
  c.beginPath();
  if (hurt > 0.1) c.ellipse(0, 14, 6, 8, 0, 0, TAU);
  else c.arc(0, 21, 11, Math.PI + 0.35, -0.35);
  c.strokeStyle = '#1b1830';
  c.fillStyle = '#1b1830';
  c.lineWidth = 3.4;
  if (hurt > 0.1) c.fill();
  else c.stroke();
  c.restore();
}
