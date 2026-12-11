// A foil card pack: finely toothed, crimped ends and a puffed middle.
import { soft } from './soft';

const CRIMP = 28; // css px, height of the sealed strip at each end
const TOOTH = 6; // css px, width of one tooth
const DEPTH = 2.5; // css px, how far the teeth are cut
const PINCH = 3; // css px, how far the sides draw in where the seals meet the body

/** The outline: the filled body bows out, the sides pinch in at the seals. */
export function packPath(ctx, x, y, w, h) {
  const n = Math.max(1, Math.round(w / TOOTH));
  const step = w / n;
  const top = y + CRIMP;
  const bottom = y + h - CRIMP;
  const body = bottom - top;

  ctx.beginPath();
  ctx.moveTo(x, y + DEPTH);
  for (let i = 0; i < n; i++) {
    ctx.lineTo(x + (i + 0.5) * step, y - DEPTH);
    ctx.lineTo(x + (i + 1) * step, y + DEPTH);
  }
  ctx.quadraticCurveTo(x + w - 1, top - 8, x + w - PINCH, top);
  ctx.bezierCurveTo(x + w + 0.5, top + body * 0.14, x + w + 0.5, bottom - body * 0.14, x + w - PINCH, bottom);
  ctx.quadraticCurveTo(x + w - 1, bottom + 8, x + w, y + h - DEPTH);
  for (let i = n; i > 0; i--) {
    ctx.lineTo(x + (i - 0.5) * step, y + h + DEPTH);
    ctx.lineTo(x + (i - 1) * step, y + h - DEPTH);
  }
  ctx.quadraticCurveTo(x + 1, bottom + 8, x + PINCH, bottom);
  ctx.bezierCurveTo(x - 0.5, bottom - body * 0.14, x - 0.5, top + body * 0.14, x + PINCH, top);
  ctx.quadraticCurveTo(x + 1, top - 8, x, y + DEPTH);
  ctx.closePath();
}

/** CSS clip-path for print on the filled body of a w x h pack. */
export function labelClip(w, h) {
  const body = h - CRIMP * 2;
  const near = body * 0.14;
  const far = body - near;
  return `path('M ${PINCH} 0 L ${w - PINCH} 0 C ${w + 0.5} ${near} ${w + 0.5} ${far} ${w - PINCH} ${body} `
    + `L ${PINCH} ${body} C -0.5 ${far} -0.5 ${near} ${PINCH} 0 Z')`;
}

// One way of pressing a seal per edition, drawn into the strip (x, y, w, h).
const SEALS = [
  // fine vertical lines
  (ctx, x, y, w, h) => {
    for (let rib = x + 2; rib < x + w - 1; rib += 4) ctx.fillRect(rib, y, 1.6, h);
  },
  // broad flat ridges
  (ctx, x, y, w, h) => {
    for (let rib = x + 4; rib < x + w - 4; rib += 11) ctx.fillRect(rib, y, 6, h);
  },
  // slanted lines
  (ctx, x, y, w, h) => {
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let at = x - h; at < x + w; at += 6) {
      ctx.moveTo(at, y + h);
      ctx.lineTo(at + h * 0.8, y);
    }
    ctx.stroke();
  },
  // rows of zigzags
  (ctx, x, y, w, h) => {
    ctx.lineWidth = 1.8;
    for (let row = y + 5; row < y + h; row += 7) {
      ctx.beginPath();
      for (let i = 0, at = x; at <= x + w + 8; at += 8, i++) ctx.lineTo(at, row + (i % 2 ? -2.5 : 2.5));
      ctx.stroke();
    }
  },
  // loose, uneven wrinkles
  (ctx, x, y, w, h) => {
    let n = 7;
    const random = () => { n = (n * 137 + 71) % 997; return n / 997; };
    for (let at = x + 3; at < x + w; at += 4 + random() * 9) {
      ctx.lineWidth = 1 + random() * 3.5;
      ctx.beginPath();
      ctx.moveTo(at, y);
      ctx.quadraticCurveTo(at + (random() - 0.5) * 14, y + h / 2, at + (random() - 0.5) * 10, y + h);
      ctx.stroke();
    }
  },
];

// packs of one size and edition share a height map, and it is slow to draw where
// the blur is done by hand
const heights = new Map();

/** Height map of the pack: grey level is how far the foil stands off the page. */
export function drawPackHeight(canvas, x, y, w, h, scale, pad, edition = 0) {
  const key = [canvas.width, canvas.height, w, h, scale, pad, edition % SEALS.length].join();
  let drawn = heights.get(key);
  if (!drawn) {
    drawn = document.createElement('canvas');
    drawn.width = canvas.width;
    drawn.height = canvas.height;
    pressPack(drawn, x, y, w, h, scale, pad, edition);
    heights.set(key, drawn);
    if (heights.size > 10) heights.delete(heights.keys().next().value);
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(drawn, 0, 0);
}

function pressPack(canvas, x, y, w, h, scale, pad, edition) {
  const ctx = canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(scale, 0, 0, scale, (pad - x) * scale, (pad - y) * scale);

  const top = y + CRIMP;
  const bottom = y + h - CRIMP;

  ctx.save();
  packPath(ctx, x, y, w, h);
  ctx.clip();
  ctx.fillStyle = '#303030';
  ctx.fillRect(x, y - DEPTH, w, h + 2 * DEPTH);

  // the seals: fine pressed lines
  ctx.fillStyle = '#393939';
  ctx.strokeStyle = ctx.fillStyle;
  for (const from of [y - DEPTH, bottom]) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, from, w, CRIMP + DEPTH);
    ctx.clip();
    soft(ctx, 0.6 * scale, (g) => SEALS[edition % SEALS.length](g, x, from, w, CRIMP + DEPTH));
    ctx.restore();
  }

  // the filled body: a steep rounded shoulder, then a dome
  const block = (inset, blur, level) => {
    ctx.fillStyle = level;
    soft(ctx, blur * scale, (g) => {
      g.beginPath();
      g.roundRect(x + inset, top + inset - 3, w - inset * 2, bottom - top - (inset - 3) * 2, 16);
      g.fill();
    });
  };
  block(4, 3, '#8c8c8c');
  block(10, 4, '#cdcdcd');
  block(26, 18, '#ffffff');

  // folds running from the body's corners out to the corners of each seal
  ctx.lineCap = 'round';
  for (const [cx, sx] of [[x + 14, x], [x + w - 14, x + w]]) {
    for (const [cy, sy] of [[top + 8, y + 5], [bottom - 8, y + h - 5]]) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
      ctx.lineWidth = 3.5;
      soft(ctx, 1.4 * scale, (g) => {
        g.beginPath();
        g.moveTo(cx, cy);
        g.lineTo(sx, sy);
        g.stroke();
      });
    }
  }

  // where each seal is welded
  ctx.fillStyle = '#1c1c1c';
  soft(ctx, scale, (g) => {
    g.fillRect(x + PINCH, top - 6, w - PINCH * 2, 1.8);
    g.fillRect(x + PINCH, bottom + 4, w - PINCH * 2, 1.8);
  });
  ctx.restore();
}

// ---- an opened pack, seen from the back ----
// A fin seal runs down the middle. Pulling it splits the top open along two
// clean lines, and one panel peels over to the right. Sizes scale with width.
const BASE = 250; // css px, width of a front page pack
const TEETH = Math.round(BASE / TOOTH);
const SPLIT_LEFT = 7; // tooth where the top seal parts
const SPLIT_RIGHT = 34; // tooth the peeled panel hinges on
export const OPENING_DEPTH = 0.46; // of the width: how far down the pack is open
const FLAP_SPREAD = 1.12; // the flap's element is this much wider than the pack

/** Corners of the opening (a, c, b) and the loose tip of the peeled panel (d). */
function opening(x, y, w) {
  const step = w / TEETH;
  const a = [x + SPLIT_LEFT * step, y];
  const b = [x + SPLIT_RIGHT * step, y];
  const c = [x + w * 0.5, y + w * OPENING_DEPTH];
  // the panel is the film that covered the opening, pulled out past the edge
  const d = [x + w * 1.07, y + w * 0.36];
  return { a, b, c, d };
}

// film tears in smooth, barely curved lines
function openingEdges(ctx, { a, b, c }, w) {
  ctx.quadraticCurveTo(a[0] + w * 0.085, a[1] + w * 0.17, c[0], c[1]);
  ctx.quadraticCurveTo(b[0] - w * 0.1, b[1] + w * 0.19, b[0], b[1]);
}

export function tornPath(ctx, x, y, width, h, part) {
  const w = part === 'flap' ? width / FLAP_SPREAD : width;
  const k = w / BASE;
  const step = w / TEETH;
  const depth = DEPTH * k;
  const cut = opening(x, y, w);
  const { a, b, c, d } = cut;
  const tooth = (i) => {
    ctx.lineTo(x + (i + 0.5) * step, y - depth);
    ctx.lineTo(x + (i + 1) * step, y + depth);
  };
  ctx.beginPath();
  if (part === 'flap') {
    ctx.moveTo(c[0], c[1]);
    ctx.lineTo(b[0], b[1]);
    // its free end still carries a piece of the top seal, same pitch of teeth
    const len = Math.hypot(d[0] - b[0], d[1] - b[1]);
    const [ux, uy] = [(d[0] - b[0]) / len, (d[1] - b[1]) / len];
    const n = Math.round(len / step);
    const at = (t, out) => ctx.lineTo(b[0] + ux * t + uy * out, b[1] + uy * t - ux * out);
    for (let i = 0; i < n; i++) {
      at(((i + 0.5) * len) / n, depth);
      at(((i + 1) * len) / n, -depth);
    }
    ctx.quadraticCurveTo(c[0] + w * 0.2, c[1] - w * 0.04, c[0], c[1]);
  } else {
    const bottom = y + h - CRIMP * k;
    const pinch = PINCH * k;
    ctx.moveTo(x, y + depth);
    for (let i = 0; i < SPLIT_LEFT; i++) tooth(i);
    ctx.lineTo(a[0], a[1]);
    openingEdges(ctx, cut, w);
    for (let i = SPLIT_RIGHT; i < TEETH; i++) tooth(i);
    // sides bowed out by the cards still in there
    ctx.quadraticCurveTo(x + w - 2, y + CRIMP * k - 8, x + w - pinch, y + CRIMP * k);
    ctx.bezierCurveTo(x + w + 7, y + h * 0.3, x + w + 7, y + h * 0.72, x + w - pinch, bottom);
    ctx.quadraticCurveTo(x + w - 2, bottom + 8 * k, x + w, y + h - depth);
    for (let i = TEETH; i > 0; i--) {
      ctx.lineTo(x + (i - 0.5) * step, y + h + depth);
      ctx.lineTo(x + (i - 1) * step, y + h - depth);
    }
    ctx.quadraticCurveTo(x + 2, bottom + 8 * k, x + pinch, bottom);
    ctx.bezierCurveTo(x - 7, y + h * 0.72, x - 7, y + h * 0.3, x + pinch, y + CRIMP * k);
    ctx.quadraticCurveTo(x + 2, y + CRIMP * k - 8, x, y + depth);
  }
  ctx.closePath();
}

/** Widens a mask along the torn lines, so no rounded bevel is shaded there. */
export function strokeTear(ctx, x, y, w) {
  const cut = opening(x, y, w);
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 22;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(cut.a[0], cut.a[1]);
  openingEdges(ctx, cut, w);
  ctx.stroke();
}

function line(ctx, sigma, [ax, ay], [bx, by], width, colour) {
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  soft(ctx, sigma, (g) => {
    g.beginPath();
    g.moveTo(ax, ay);
    g.lineTo(bx, by);
    g.stroke();
  });
}

export function drawTornHeight(canvas, x, y, width, h, scale, pad, edition, part) {
  const w = part === 'flap' ? width / FLAP_SPREAD : width;
  const k = w / BASE;
  const cut = opening(x, y, w);
  const { a, b, c, d } = cut;
  const ctx = canvas.getContext('2d');
  let sigma = 0; // of the blur for what is drawn next
  const blur = (px) => { sigma = px * scale; };
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(scale, 0, 0, scale, (pad - x) * scale, (pad - y) * scale);
  ctx.lineCap = 'round';
  if (part !== 'flap') {
    // level film carries on past the torn lines
    ctx.strokeStyle = '#383838';
    ctx.lineWidth = 22;
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    openingEdges(ctx, cut, w);
    ctx.stroke();
  }
  ctx.save();
  tornPath(ctx, x, y, width, h, part);
  ctx.clip();
  ctx.fillStyle = part === 'flap' ? '#9a9a9a' : '#383838';
  ctx.fillRect(x - 10, y - 10, width + 20, h + 20);
  const seal = SEALS[edition % SEALS.length];
  const press = (from, length, tall) => {
    ctx.save();
    ctx.translate(...from);
    return () => {
      ctx.beginPath();
      ctx.rect(0, -4, length, tall + 4);
      ctx.clip();
      ctx.scale(k, k);
      ctx.fillStyle = part === 'flap' ? '#a4a4a4' : '#424242';
      ctx.strokeStyle = ctx.fillStyle;
      soft(ctx, 0.9 * scale, (g) => seal(g, 0, 0, length / k, tall / k));
      ctx.restore();
    };
  };

  if (part === 'flap') {
    const len = Math.hypot(d[0] - b[0], d[1] - b[1]);
    const paint = press(b, len, CRIMP * k * 0.8);
    ctx.rotate(Math.atan2(d[1] - b[1], d[0] - b[0]));
    paint();
    // folded sharply at the hinge, with creases fanning from the pull
    blur(2);
    line(ctx, sigma, b, c, 12, 'rgba(255, 255, 255, 0.55)');
    blur(1.4);
    line(ctx, sigma, c, d, 4, 'rgba(255, 255, 255, 0.35)');
    line(ctx, sigma, c, [b[0] + (d[0] - b[0]) * 0.4, b[1] + (d[1] - b[1]) * 0.4], 5, 'rgba(255, 255, 255, 0.45)');
    line(ctx, sigma, c, [b[0] + (d[0] - b[0]) * 0.75, b[1] + (d[1] - b[1]) * 0.75], 3, 'rgba(0, 0, 0, 0.4)');
  } else {
    press([x, y], w, (CRIMP + DEPTH) * k)();
    press([x, y + h - CRIMP * k], w, (CRIMP + DEPTH) * k)();

    // the stack of cards still inside pushes the film out
    const top = c[1] - 20;
    const tall = y + h - CRIMP * k - 10 - top;
    for (const [inset, spread, level] of [[6, 5, '#808080'], [18, 4, '#c4c4c4'], [44, 24, '#ffffff']]) {
      blur(spread);
      ctx.fillStyle = level;
      soft(ctx, sigma, (g) => {
        g.beginPath();
        g.roundRect(x + inset, top + inset, w - inset * 2, tall - inset * 2, 22);
        g.fill();
      });
    }

    // the fin seal, pressed flat to one side, with its fine cross ribs
    const fin = 15 * k;
    blur(1);
    soft(ctx, sigma, (g) => {
      g.fillStyle = '#d8d8d8';
      g.fillRect(c[0] - fin / 2, c[1], fin, y + h - c[1]);
      g.fillStyle = '#a0a0a0';
      for (let ry = c[1] + 6; ry < y + h; ry += 3.5 * k) g.fillRect(c[0] - fin / 2 + 2, ry, fin - 4, 1.3 * k);
    });
    line(ctx, sigma, [c[0] + fin / 2 + 2, c[1] + 4], [c[0] + fin / 2 + 2, y + h - CRIMP * k], 3, 'rgba(0, 0, 0, 0.6)');

    // the shade the peeled panel throws
    blur(7);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.75)';
    soft(ctx, sigma, (g) => {
      g.beginPath();
      g.moveTo(c[0] + 6, c[1] + 6);
      g.lineTo(d[0] + 12, d[1] + 16);
      g.lineTo(b[0] + 10, b[1] + 6);
      g.closePath();
      g.fill();
    });

    // straight creases from where the pull stopped
    blur(1.6);
    for (const [to, width] of [
      [[x + 6, y + w * 0.42], 3], [[x + w * 0.12, y + w * 0.66], 4], [[x + w - 6, y + w * 0.56], 3],
      [[x + w * 0.84, y + w * 0.72], 4], [[x + 8, y + w * 0.12], 3],
    ]) line(ctx, sigma, c, to, width, 'rgba(255, 255, 255, 0.35)');
    line(ctx, sigma, a, [x + w * 0.04, y + w * 0.3], 3, 'rgba(0, 0, 0, 0.35)');
    for (const [ax, bx] of [[22, 3], [w - 22, w - 3]]) {
      line(ctx, sigma, [x + ax, y + h - CRIMP * k - 26], [x + bx, y + h - CRIMP * k + 6], 4, 'rgba(255, 255, 255, 0.5)');
    }
    ctx.fillStyle = '#1c1c1c'; // the weld above the bottom seal
    soft(ctx, scale, (g) => g.fillRect(x + PINCH * k, y + h - CRIMP * k - 3, w - PINCH * k * 2, 2.5));
  }
  ctx.restore();
}
