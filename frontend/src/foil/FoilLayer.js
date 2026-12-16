import * as THREE from 'three';
import { rasterize, traceSvg } from './masks.js';
import { createFoilMaterial, createHoloMaterial } from './material.js';
import { removeSheen } from './sheen.js';

const quad = new THREE.PlaneGeometry(1, 1);

function canvasTexture(canvas) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.NoColorSpace; // masks are data, not colour
  t.minFilter = THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  return t;
}

const signature = (el) => {
  const r = el.getBoundingClientRect();
  const text = el.dataset.foil.includes('text') ? el.textContent : '';
  return [el.dataset.foil, Math.round(r.width), Math.round(r.height), text].join('|');
};

// close enough to be built ahead of time, so it is ready before it scrolls in
export const isNear = (r) => r.top < window.innerHeight * 1.8 && r.bottom > -window.innerHeight * 0.8
  && r.left < window.innerWidth * 2.6 && r.right > -window.innerWidth * 1.6;

const isOnScreen = (r) => r.top < window.innerHeight && r.bottom > 0
  && r.left < window.innerWidth && r.right > 0;

/**
 * Mirrors every [data-foil] element in the DOM as a textured quad in an
 * orthographic, pixel-space scene. Quads are re-positioned from the live
 * element rects every frame, so scroll and layout changes stay in sync.
 */
export class FoilLayer {
  constructor(scene, globals, selector = '[data-foil]') {
    this.selector = selector;
    this.scene = scene;
    this.globals = globals;
    this.items = [];
    this.maskScale = 2;
    this.fast = null; // FastPipeline when the optimised shader is selected
    // elements this matches get a canvas of their own (see mount below)
    this.mountable = null;
    this.pending = false; // more elements are waiting to be built
    this.eager = false; // build the far ones too, while there is time
  }

  /**
   * Bring the quads in line with the [data-foil] elements now on the page.
   * While busy (scrolling) only what is already showing gets built.
   */
  sync(busy = false) {
    const found = new Set(document.querySelectorAll(this.selector));
    for (const item of [...this.items]) {
      item.around = null; // looked up again, in case the page is laid out differently
      if (!found.has(item.el) || item.key !== signature(item.el)) this.remove(item);
    }
    const have = new Set(this.items.map((item) => item.el));
    let built = 0;
    this.pending = false;
    for (const el of found) {
      if (have.has(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      if (this.mountable && el.closest(this.mountable)) {
        // built only as they come near, one per frame, so nothing stalls
        if (!isNear(r) && !(this.eager && !busy)) continue;
        if (built === 1 || (busy && !isOnScreen(r))) { this.pending = true; continue; }
        built += 1;
      }
      this.add(el);
    }
  }

  add(el) {
    const modes = el.dataset.foil.split(/\s+/);
    let svgImage = null;
    if (modes.includes('svg')) {
      const key = signature(el);
      if (el.foilTrace?.key !== key) {
        const trace = { key, image: null };
        el.foilTrace = trace;
        traceSvg(el).then((image) => { trace.image = image; }).catch(() => {});
      }
      svgImage = el.foilTrace.image;
      if (!svgImage) return; // picked up by a later sync
    }
    const r = rasterize(el, modes, this.maskScale, svgImage);
    const mask = canvasTexture(r.coverage);
    const height = canvasTexture(r.height);
    // "overlay": only light, which the canvas screens over the DOM underneath
    const overlay = modes.includes('overlay');
    this.count = (this.count || 0) + 1;
    const options = {
      mask,
      height,
      relief: r.relief && canvasTexture(r.relief),
      reliefSign: r.reliefSign,
      reliefWidth: r.reliefWidth,
      reliefSelf: r.reliefSelf,
      texel: new THREE.Vector2(1 / r.coverage.width, 1 / r.coverage.height),
      quadSize: new THREE.Vector2(r.quadW, r.quadH),
      seed: (this.count * 0.618034) % 1,
      finish: el.dataset.finish || 'foil',
      filmOffset: parseFloat(el.dataset.film || '0'),
    };
    const material = overlay ? createHoloMaterial(this.globals, options)
      : this.fast ? this.fast.createMaterial(options) : createFoilMaterial(this.globals, options);
    material.uniforms.uClip = { value: new THREE.Vector4(0, 0, 1e5, 1e5) };
    material.uniforms.uFade = { value: new THREE.Vector2() };
    material.uniforms.uBar = { value: new THREE.Vector2() };
    const ink = el.dataset.ink;
    material.uniforms.uInk = {
      value: ink
        ? new THREE.Vector4(...[1, 3, 5].map((i) => parseInt(ink.slice(i, i + 2), 16) / 255), 1)
        : new THREE.Vector4(0, 0, 0, 0), // Vector4() alone has w = 1
    };
    material.uniforms.uInkSpan = { value: new THREE.Vector2() };
    material.uniforms.uAmount = { value: parseFloat(el.dataset.amount || '1') };
    const mesh = new THREE.Mesh(quad, material);
    mesh.frustumCulled = false;
    mesh.visible = false;
    // the art overlay goes under the foil buttons and hearts on the same card
    if (overlay) mesh.renderOrder = -1;
    this.scene.add(mesh);
    const item = { el, mesh, quadW: r.quadW, quadH: r.quadH, key: signature(el) };
    if (this.mountable && el.closest(this.mountable)) this.mount(item);
    this.items.push(item);
  }

  /**
   * A canvas inside the element, which the page scrolls along with it. The shared
   * fixed canvas is redrawn by script, so it trails behind a finger-driven scroll.
   */
  mount(item) {
    const view = document.createElement('canvas');
    view.className = 'foilMount';
    view.setAttribute('aria-hidden', 'true');
    view.width = Math.ceil(item.quadW * this.maskScale);
    view.height = Math.ceil(item.quadH * this.maskScale);
    item.view = view;
    item.drawn = false;
    item.el.appendChild(view);
  }

  remove(item) {
    const { mesh } = item;
    item.view?.remove();
    removeSheen(item);
    delete item.el.dataset.foilDrawn;
    this.fast?.release(item);
    this.scene.remove(mesh);
    const u = mesh.material.uniforms;
    for (const name of ['uMask', 'uImage', 'uHeight', 'uRelief']) u[name].value?.dispose();
    mesh.material.dispose();
    this.items.splice(this.items.indexOf(item), 1);
  }

  clear() {
    for (const item of [...this.items]) this.remove(item);
  }

  /** The elements around an item's own that clip or fade it. */
  around(item) {
    if (!item.around) {
      item.around = [];
      for (let p = item.el.parentElement; p && p !== document.body; p = p.parentElement) {
        const clips = getComputedStyle(p).overflowX !== 'visible';
        if (clips || p.dataset.fadeLeft || p.dataset.fadeRight) item.around.push({ p, clips });
      }
    }
    return item.around;
  }

  /** Place each quad over its element, clipped like the element itself. */
  update(viewW, viewH, behind = false) {
    const nav = document.querySelector('.navBar')?.getBoundingClientRect();
    const bar = document.querySelector('svg#audioBar')?.getBoundingClientRect();
    const flatTop = document.querySelector('.audioBarContainer')?.getBoundingClientRect().top;
    const menu = document.querySelector('.profile-dropdown')?.getBoundingClientRect();
    const drawer = document.querySelector('.navButtons.open')?.getBoundingClientRect();
    const rects = new Map(); // a row clips all of its packs
    const rectOf = (p) => {
      if (!rects.has(p)) rects.set(p, p.getBoundingClientRect());
      return rects.get(p);
    };
    for (const item of this.items) {
      const r = item.el.getBoundingClientRect();
      const seal = r.width * 0.168; // foil left bare at each end, as on the front page packs
      if (item.view) {
        // drawn one at a time by the stage; the page itself does the clipping
        const u = item.mesh.material.uniforms;
        item.rect = r;
        item.mesh.visible = false;
        // lit as though it sat mid-screen, wherever it is: scrolling then changes
        // nothing, so what was drawn earlier is still right when it comes into view
        const mid = viewH * 0.45;
        item.mesh.position.set(viewW / 2, -mid, 0);
        item.mesh.scale.set(item.quadW, item.quadH, 1);
        u.uInkSpan.value.set(mid - r.height / 2 + seal, mid + r.height / 2 - seal);
        u.uClip.value.set(-1e5, -1e5, 1e5, 1e5);
        u.uFade.value.set(0, 0);
        u.uBar.value.set(0, 0);
        continue;
      }
      item.mesh.visible = false;
      if (r.bottom <= 0 || r.top >= viewH || r.right <= 0 || r.left >= viewW) continue;
      // the nav and player are fixed chrome; everything else scrolls under them
      const chrome = behind || item.el.closest('.navBar, .audioBarContainer, #songModal');
      let left = 0;
      let right = viewW;
      let top = chrome || !nav ? 0 : nav.bottom;
      // with the phone on its side the player is a flat strip with no drawn shape
      let bottom = !chrome && bar && !bar.height ? flatTop ?? viewH : viewH;
      const under = !chrome && bar;
      item.mesh.material.uniforms.uBar.value.set(under ? bar.left + bar.width / 2 : 0, under ? bar.top : 0);
      let fadeLeft = 0;
      let fadeRight = 0;
      for (const { p, clips } of this.around(item)) {
        if (p.dataset.fadeLeft) fadeLeft = Number(p.dataset.fadeLeft);
        if (p.dataset.fadeRight) fadeRight = Number(p.dataset.fadeRight);
        if (!clips) continue;
        const c = rectOf(p);
        left = Math.max(left, c.left);
        right = Math.min(right, c.right);
        top = Math.max(top, c.top);
        bottom = Math.min(bottom, c.bottom);
      }
      // the sheen on a cover stops where its pack's title is printed over it
      if (item.mesh.renderOrder < 0) {
        const title = item.el.parentElement.querySelector('.packTitle');
        if (title) bottom = Math.min(bottom, title.getBoundingClientRect().top);
      }
      if (!chrome && drawer) top = Math.max(top, drawer.bottom);
      const underMenu = menu && !chrome
        && r.left < menu.right && r.right > menu.left && r.top < menu.bottom && r.bottom > menu.top;
      const visible = !underMenu && r.bottom > top && r.top < bottom && r.right > left && r.left < right;
      item.mesh.visible = visible;
      if (!visible) continue;
      item.mesh.material.uniforms.uInkSpan.value.set(r.top + seal, r.bottom - seal);
      item.mesh.position.set(r.left + r.width / 2, -(r.top + r.height / 2), 0);
      item.mesh.scale.set(item.quadW, item.quadH, 1);
      item.mesh.material.uniforms.uClip.value.set(left, top, right, bottom);
      item.mesh.material.uniforms.uFade.value.set(fadeLeft, fadeRight);
    }
  }
}
