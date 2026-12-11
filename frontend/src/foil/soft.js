// Blurred drawing. Safari, and so every iPhone browser, has no canvas filter:
// there the shapes are drawn on a layer of their own and blurred here instead.

// ?blur=js uses the stand-in anywhere, to compare the two
const native = typeof document.createElement('canvas').getContext('2d').filter === 'string'
  && new URLSearchParams(window.location.search).get('blur') !== 'js';

let layer = null;

/**
 * Draw with a Gaussian blur of `sigma` canvas pixels. `draw` is given the context
 * to draw on, which has ctx's transform and styles. Greys only.
 */
export function soft(ctx, sigma, draw) {
  if (native) {
    ctx.filter = `blur(${sigma}px)`;
    draw(ctx);
    ctx.filter = 'none';
    return;
  }
  // a wide blur is done on a smaller picture, which looks the same and is quicker
  const shrink = Math.max(1, Math.floor(sigma / 2));
  layer ??= document.createElement('canvas');
  layer.width = Math.ceil(ctx.canvas.width / shrink);
  layer.height = Math.ceil(ctx.canvas.height / shrink);
  const g = layer.getContext('2d', { willReadFrequently: true });
  g.setTransform(new DOMMatrix().scale(1 / shrink).multiply(ctx.getTransform()));
  for (const style of ['fillStyle', 'strokeStyle', 'lineWidth', 'lineCap', 'lineJoin']) g[style] = ctx[style];
  draw(g);
  blur(g, sigma / shrink);
  ctx.save(); // its clip, alpha and compositing still apply
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(layer, 0, 0, layer.width * shrink, layer.height * shrink);
  ctx.restore();
}

// three box blurs in each direction come very close to a Gaussian
function blur(g, sigma) {
  const radius = Math.round((Math.sqrt(4 * sigma * sigma + 1) - 1) / 2);
  if (radius < 1) return;
  const { width: w, height: h } = g.canvas;
  const image = g.getImageData(0, 0, w, h);
  const { data } = image;
  const alpha = new Float32Array(w * h);
  const grey = new Float32Array(w * h); // premultiplied by alpha
  for (let i = 0; i < alpha.length; i++) {
    alpha[i] = data[i * 4 + 3];
    grey[i] = (data[i * 4] * alpha[i]) / 255;
  }
  const line = new Float32Array(Math.max(w, h));
  const size = 2 * radius + 1;
  const pass = (values, start, step, n) => {
    for (let i = 0; i < n; i++) line[i] = values[start + i * step];
    let sum = 0;
    for (let i = 0; i < radius && i < n; i++) sum += line[i];
    for (let i = 0; i < n; i++) {
      if (i + radius < n) sum += line[i + radius];
      if (i - radius - 1 >= 0) sum -= line[i - radius - 1];
      values[start + i * step] = sum / size; // beyond the edge is empty
    }
  };
  for (const values of [alpha, grey]) {
    for (let times = 0; times < 3; times++) {
      for (let y = 0; y < h; y++) pass(values, y * w, 1, w);
      for (let x = 0; x < w; x++) pass(values, x, w, h);
    }
  }
  for (let i = 0; i < alpha.length; i++) {
    const v = alpha[i] > 0 ? (grey[i] * 255) / alpha[i] : 0;
    data[i * 4] = v;
    data[i * 4 + 1] = v;
    data[i * 4 + 2] = v;
    data[i * 4 + 3] = alpha[i];
  }
  g.putImageData(image, 0, 0);
}
