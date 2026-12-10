// Rasterises a DOM element into two greyscale canvases:
//   coverage - sharp, anti-aliased shape (text glyphs / filled rect / border ring)
//   height   - blurred copy of coverage, used by the shader as a bevel height field
// Both are drawn in CSS-pixel client coordinates, padded by PAD on every side so
// the blur and edge glints have room to fall off outside the element's box.

import { packPath, drawPackHeight, tornPath, drawTornHeight, strokeTear } from './pack';

export const PAD = 12; // css px of padding around every element quad
const RELIEF_BLUR = 0.8; // css px; width of the embossed letter shoulders

// Word positions come from Ranges, so React's text nodes are never touched.
function drawText(ctx, el) {
  ctx.fillStyle = '#fff';
  ctx.textBaseline = 'alphabetic';
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  const own = getComputedStyle(el);
  if (own.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth) {
    ctx.font = `${own.fontStyle} ${own.fontWeight} ${own.fontSize} ${own.fontFamily}`;
    const box = el.getBoundingClientRect();
    const room = box.width - parseFloat(own.paddingLeft) - parseFloat(own.paddingRight);
    let text = own.textTransform === 'uppercase' ? el.textContent.toUpperCase() : el.textContent;
    while (text && ctx.measureText(`${text}\u2026`).width > room) text = text.slice(0, -1);
    range.selectNodeContents(el);
    const line = range.getClientRects()[0];
    ctx.fillText(`${text.trimEnd()}\u2026`, line.left, line.top + ctx.measureText(text).fontBoundingBoxAscent);
    return;
  }
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const cs = getComputedStyle(node.parentElement);
    ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    if ('letterSpacing' in ctx) ctx.letterSpacing = cs.letterSpacing === 'normal' ? '0px' : cs.letterSpacing;
    for (const word of node.textContent.matchAll(/\S+/g)) {
      range.setStart(node, word.index);
      range.setEnd(node, word.index + word[0].length);
      let text = word[0];
      if (cs.textTransform === 'uppercase') text = text.toUpperCase();
      else if (cs.textTransform === 'lowercase') text = text.toLowerCase();
      const r = range.getBoundingClientRect();
      ctx.fillText(text, r.left, r.top + ctx.measureText(text).fontBoundingBoxAscent);
    }
  }
}

/** A white silhouette of an inline SVG, as an image that can be drawn to canvas. */
export function traceSvg(el) {
  const svg = el.matches('svg') ? el : el.querySelector('svg'); // or a wrapper of one
  const { width, height } = el.getBoundingClientRect();
  const clone = svg.cloneNode(true);
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', width * 3);
  clone.setAttribute('height', height * 3);
  clone.removeAttribute('class');
  clone.removeAttribute('style');
  const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
  style.textContent = '*:not([fill="none"]){fill:#fff!important}[stroke]:not([stroke="none"]){stroke:#fff!important}';
  clone.appendChild(style);
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(clone))}`;
  return image.decode().then(() => image);
}

function boxPath(ctx, x, y, w, h, radius) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.min(radius, w / 2, h / 2));
}

export function rasterize(el, modes, scale, svgImage, blurPx = 5) {
  const rect = el.getBoundingClientRect();
  const wCss = rect.width + PAD * 2;
  const hCss = rect.height + PAD * 2;
  const w = Math.max(1, Math.ceil(wCss * scale));
  const h = Math.max(1, Math.ceil(hCss * scale));

  const coverage = document.createElement('canvas');
  coverage.width = w;
  coverage.height = h;
  const ctx = coverage.getContext('2d');
  ctx.setTransform(scale, 0, 0, scale, (PAD - rect.left) * scale, (PAD - rect.top) * scale);

  const cs = getComputedStyle(el);
  const rawRadius = cs.borderTopLeftRadius;
  const radius = rawRadius.endsWith('%')
    ? (parseFloat(rawRadius) / 100) * Math.min(rect.width, rect.height) * 2
    : parseFloat(rawRadius) || 0;

  if (modes.includes('fill') || modes.includes('image')) {
    ctx.fillStyle = '#fff';
    boxPath(ctx, rect.left, rect.top, rect.width, rect.height, radius);
    ctx.fill();
  }
  if (modes.includes('pack')) {
    ctx.fillStyle = '#fff';
    if (el.dataset.torn) tornPath(ctx, rect.left, rect.top, rect.width, rect.height, el.dataset.torn);
    else packPath(ctx, rect.left, rect.top, rect.width, rect.height);
    ctx.fill();
  }
  if (modes.includes('border')) {
    const bw = parseFloat(el.dataset.foilWidth || cs.borderTopWidth) || 2;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = bw;
    boxPath(ctx, rect.left + bw / 2, rect.top + bw / 2, rect.width - bw, rect.height - bw, Math.max(0, radius - bw / 2));
    ctx.stroke();
  }
  if (modes.includes('text')) drawText(ctx, el);
  if (svgImage) ctx.drawImage(svgImage, rect.left, rect.top, rect.width, rect.height);

  // Black underneath: the shader reads colour, not alpha, and on a transparent
  // canvas every partly covered edge pixel uploads as pure white (jagged edges).
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'destination-over';
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'source-over';
  ctx.setTransform(scale, 0, 0, scale, (PAD - rect.left) * scale, (PAD - rect.top) * scale);

  // the picture itself, drawn like CSS object-fit: cover
  let picture = null;
  if (modes.includes('image') && el.naturalWidth) {
    picture = document.createElement('canvas');
    picture.width = w;
    picture.height = h;
    const pctx = picture.getContext('2d');
    pctx.setTransform(ctx.getTransform());
    const k = Math.max(rect.width / el.naturalWidth, rect.height / el.naturalHeight);
    const sw = rect.width / k;
    const sh = rect.height / k;
    pctx.drawImage(el, (el.naturalWidth - sw) / 2, (el.naturalHeight - sh) / 2, sw, sh,
      rect.left, rect.top, rect.width, rect.height);
  }

  const height = document.createElement('canvas');
  height.width = w;
  height.height = h;
  const hctx = height.getContext('2d');
  hctx.fillStyle = '#000'; // opaque, so the blur is stored in colour (see relief below)
  hctx.fillRect(0, 0, w, h);
  hctx.filter = `blur(${blurPx * scale}px)`;
  let swell = coverage; // what the bevel is blurred from
  if (el.dataset.torn === 'body') {
    swell = document.createElement('canvas');
    swell.width = w;
    swell.height = h;
    const sctx = swell.getContext('2d');
    sctx.drawImage(coverage, 0, 0);
    sctx.setTransform(ctx.getTransform());
    strokeTear(sctx, rect.left, rect.top, rect.width);
  }
  hctx.drawImage(swell, 0, 0);

  // Embossed lettering: [data-relief="raised"|"sunken"] on the element itself or
  // on a descendant. Its glyphs become a second, tighter height field.
  const targets = el.matches('[data-relief]') ? [el] : [...el.querySelectorAll('[data-relief]')];
  let relief = null;
  let reliefSign = 0;
  let reliefWidth = 1;
  if (targets.length) {
    const glyphs = document.createElement('canvas');
    glyphs.width = w;
    glyphs.height = h;
    const gctx = glyphs.getContext('2d');
    gctx.setTransform(ctx.getTransform());
    for (const t of targets) drawText(gctx, t);
    relief = document.createElement('canvas');
    relief.width = w;
    relief.height = h;
    const rctx = relief.getContext('2d');
    // data-bevel widens the shoulders for large lettering
    reliefWidth = parseFloat(targets[0].dataset.bevel || '1');
    rctx.filter = `blur(${RELIEF_BLUR * reliefWidth * scale}px)`;
    if (el.matches('[data-relief]')) {
      rctx.drawImage(glyphs, 0, 0);
    } else {
      // Membrane: a skin stretched over the letters. A tight blur keeps them
      // readable, a wide one adds the long drape around them.
      // Opaque black first: the texture upload reads colour, not alpha, so a
      // transparent canvas would turn every faint pixel into full height.
      rctx.filter = 'none';
      rctx.fillStyle = '#000';
      rctx.fillRect(0, 0, w, h);
      rctx.globalCompositeOperation = 'lighter';
      for (const [blur, weight] of [[2.2, 0.55], [5, 0.3], [11, 0.15]]) {
        rctx.filter = `blur(${blur * reliefWidth * scale}px)`;
        rctx.globalAlpha = weight;
        rctx.drawImage(glyphs, 0, 0);
      }
    }
    reliefSign = targets[0].dataset.relief === 'sunken' ? -1 : 1;
  }

  // a pack brings its own height map, shaded by the shader's pack branch
  if (modes.includes('pack')) {
    relief = document.createElement('canvas');
    relief.width = w;
    relief.height = h;
    const shape = [relief, rect.left, rect.top, rect.width, rect.height, scale, PAD, Number(el.dataset.pack || 0)];
    if (el.dataset.torn) drawTornHeight(...shape, el.dataset.torn);
    else drawPackHeight(...shape);
    reliefSign = 2;
    reliefWidth = 1;
  }

  return { picture, coverage, height, relief, reliefSign, reliefWidth, reliefSelf: el.matches('[data-relief]') || modes.includes('pack') ? 1 : 0, quadW: wCss, quadH: hCss };
}
