// Two WebGL canvases draw foil for the [data-foil] elements:
//   data-foil="text" | "svg" | "fill" | "border" | "fill overlay"
// The front one is screen-blended over the page, so it only ever adds light.
// The back one sits behind the page and paints the elements marked
// data-foil-layer="back", for foil that has content on top of it.
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { FoilLayer, isNear } from './FoilLayer';
import { createGlobalUniforms } from './material';
import { FastPipeline } from './fast';
import { createMotion } from './motion';
import { addSheen, moveSheen } from './sheen';
import './foil.css';

// smoothing factors are tuned per 60 Hz frame; keep them time-based at 30 fps
const ease = (k, dt) => 1 - (1 - k) ** (dt * 60);

/**
 * back: broad foil drawn behind the DOM; otherwise light added on top of it.
 * hidden: when to show the plain page instead. paused: when to hold the picture still.
 * host: element that is told once foil is on screen.
 */
export function createStage(canvas, { back, selector, hidden, paused, host, readyClass, temporary }) {
  // How foil gets to the elements with canvases of their own:
  //  'direct'  drawn side by side on this canvas, then copied out of it (fast in Chrome)
  //  'bitmap'  drawn off screen one at a time, each finished picture handed over whole
  //  'shared'  packs and lettering stay on this canvas, as on a desktop
  //  'still'   as 'bitmap', but each is painted once and a band of light slides
  //            over it as the phone tilts (sheen.js)
  // Firefox for Android takes several ms for every copy, whichever way (100 ms a
  // frame copying out, 46 handing over), and copying out now and then showed one
  // element another's foil. Even without copies it cannot repaint a screenful
  // fast enough, so on phones it gets 'still'. ?copy= picks one, to compare.
  const phone = window.matchMedia('(hover: none), (max-width: 700px)').matches;
  const firefox = /firefox/i.test(navigator.userAgent);
  const copy = new URLSearchParams(window.location.search).get('copy')
    ?? (firefox ? (phone ? 'still' : 'bitmap') : 'direct');
  const still = copy === 'still';
  const once = still || (firefox && copy === 'shared'); // canvases painted once
  const handOver = (copy === 'bitmap' || once) && typeof OffscreenCanvas === 'function'
    && 'transferToImageBitmap' in OffscreenCanvas.prototype;
  const surface = handOver ? new OffscreenCanvas(1, 1) : canvas;
  const screen = handOver ? canvas.getContext('bitmaprenderer') : null;
  const renderer = new THREE.WebGLRenderer({ canvas: surface, alpha: true, antialias: false });
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.NeutralToneMapping;

  // CSS-pixel units, origin at the viewport's top-left corner (page y is -y)
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(0, 1, 0, -1, -1000, 1000);
  const globals = createGlobalUniforms();
  if (back) {
    // card packs with black lettering: silver chrome with strong colour
    globals.uPatternUnit.value = 360;
    globals.uSaturation.value = 1.6;
    globals.uFilmSaturation.value = 1.6;
    globals.uSwirlStrength.value = 0.6;
    globals.uSilver.value = 0.55;
  } else {
    // the front elements are small, so the pattern is tighter and stronger
    globals.uPatternUnit.value = 240;
    globals.uSaturation.value = 2.0;
    globals.uFilmSaturation.value = 2.0;
    globals.uSwirlStrength.value = 0.55;
    globals.uSilver.value = 0.36;
    globals.uEnvIntensity.value = 0.85;
    globals.uGloss.value = 0.6;
  }
  const layer = new FoilLayer(scene, globals, selector);
  // ?shader=full shows the reference shader, for comparison
  const full = new URLSearchParams(window.location.search).get('shader') === 'full';
  if (!full) layer.fast = new FastPipeline(renderer, globals);

  // Phones and Firefox: packs and lettering get canvases of their own, which the
  // page scrolls itself. Firefox scrolls ahead of a shared canvas, which then lags
  // behind the packs. Play buttons always do: solid foil on top of the artwork.
  // the top bar's buttons too: foil plates the page's own canvas would hide behind the bar
  layer.mountable = '.playButton, .navBar [data-foil]';
  const mounted = (phone || firefox) && copy !== 'shared';
  if (mounted) {
    layer.mountable += ', .mainFrontPageContent';
    // painted once, the song page's foil needs canvases that scroll with it too
    if (still || firefox) layer.mountable += ', .tornPack, #songTitle';
    // the film over the song page's picture too (redrawn live even when 'still'):
    // on the shared canvas it trails the card as the page scrolls
    layer.mountable += ', .cardArt';
    document.documentElement.classList.add('foil-mounted');
  }

  const motion = createMotion();
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const lightTarget = new THREE.Vector3();
  const envEuler = new THREE.Euler();
  const envMat4 = new THREE.Matrix4();
  const tiltTarget = new THREE.Vector2();

  let viewW = 0;
  let viewH = 0;
  // Draw at the size the canvas really has on screen. On phones that can differ from
  // window.innerHeight as the toolbars slide, which stretched the foil down the page.
  function resize() {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    // the packs are drawn at 1.5 px per css px; the small lettering stays sharp
    const dpr = back ? 1.5 : Math.min(window.devicePixelRatio, 2);
    if (!width || !height) return; // hidden
    if (width === viewW && height === viewH && dpr === layer.maskScale) return;
    // a height change alone leaves the elements as they were (sync catches any that resize)
    const retraced = width !== viewW || dpr !== layer.maskScale;
    viewW = width;
    viewH = height;
    renderer.setPixelRatio(dpr);
    renderer.setSize(viewW, viewH, false);
    camera.right = viewW;
    camera.bottom = -viewH;
    camera.updateProjectionMatrix();
    if (retraced) layer.clear();
    layer.maskScale = dpr;
    stale = true;
    scrolled = true; // redraw at once
  }

  function light(t, dt, held) {
    // a held phone leaves the light in the room; otherwise it drifts by itself
    const lx = held ? 0.5 + 0.5 * motion.x : 0.5 + 0.42 * Math.sin(t * 0.23);
    const ly = held ? 0.45 + 0.5 * motion.y : 0.45 + 0.38 * Math.sin(t * 0.31 + 1.3);
    lightTarget.set(lx * viewW, -ly * viewH, 520);
    globals.uLightPos.value.lerp(lightTarget, ease(held ? 0.45 : 0.08, dt));
    tiltTarget.set((lx - 0.5) * 0.9, -(ly - 0.5) * 0.9);
    globals.uTilt.value.lerp(tiltTarget, ease(held ? 0.45 : 0.06, dt));
    const px = globals.uLightPos.value.x / viewW - 0.5;
    const py = -globals.uLightPos.value.y / viewH - 0.5;
    if (held) envEuler.set(py * 0.45, px * 0.6, 0);
    else {
      envEuler.set(
        py * 0.3 + 0.25 * Math.sin(t * 0.085),
        px * 0.3 + 0.7 * Math.sin(t * 0.1),
        0.15 * Math.sin(t * 0.05),
      );
    }
    envMat4.makeRotationFromEuler(envEuler);
    globals.uEnvRotation.value.setFromMatrix4(envMat4);
  }

  // what is on the page changes with routes, loading data and hover state
  let stale = true;
  let scrolled = true;
  const markStale = (changes) => {
    // showing and hiding the highlights changes nothing that is drawn, nor does the
    // player, which is busy for as long as a song plays and has no foil in it
    if (Array.isArray(changes) && changes.every(({ target }) => (
      (target.closest ? target : target.parentElement)?.closest('.foilSheen, .audioBarContainer')
    ))) return;
    stale = true;
  };
  let lastScroll = -1e9;
  const markScrolled = () => {
    scrolled = true;
    lastScroll = performance.now();
    stale = true; // more may have come near
  };
  const observer = new MutationObserver(markStale);
  observer.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
  document.addEventListener('scroll', markScrolled, true); // body and carousels scroll
  window.addEventListener('resize', resize); // pixel ratio
  const sized = new ResizeObserver(resize);
  sized.observe(canvas);
  const retrace = () => { layer.clear(); stale = true; };
  document.fonts.addEventListener('loadingdone', retrace);
  const poll = window.setInterval(markStale, 500); // size changes that mutate nothing

  let elapsed = 0; // seconds of drifting light
  let raf = 0;
  let last = 0;
  let drew = true;
  let ready = false;
  let previous = 0;
  let live = false; // a 'still' stage with something to redraw after all
  let interval = 16; // ms between the browser's frames, averaged
  let slowUntil = 0;

  // ?fps shows what the packs' stage is managing, for tuning on a real phone
  const meter = back && !temporary && new URLSearchParams(window.location.search).has('fps')
    ? document.body.appendChild(document.createElement('div')) : null;
  if (meter) meter.style.cssText = 'position:fixed;left:0;bottom:80px;z-index:999;background:#000;color:#0f0;font:12px monospace;padding:4px;pointer-events:none';
  let frames = 0;
  let spent = 0;
  let meterAt = 0;
  let longest = 0; // ms, the worst gap between the browser's frames
  let counted = 0; // sensor readings at the last report
  function measure(now) {
    frames += 1;
    spent += performance.now() - now;
    if (now - meterAt < 1000) return;
    meter.textContent = `${copy}: foil ${Math.round((frames * 1000) / (now - meterAt))} fps, `
      + `${(spent / frames).toFixed(1)} ms each, screen ${Math.round(1000 / interval)} fps, `
      + `longest gap ${Math.round(longest)} ms, `
      + `tilt ${Math.round(((motion.readings - counted) * 1000) / (now - meterAt))} readings/s`;
    counted = motion.readings;
    longest = 0;
    frames = 0;
    spent = 0;
    meterAt = now;
  }

  // The parts of an item's canvas that can be seen, as [x, y, w, h] in css px. A
  // pack's label is opaque, so only the rim of foil around it is worth drawing.
  function strips(item) {
    const W = item.quadW;
    const H = item.quadH;
    const label = item.el.dataset.foil === 'pack' && item.el.querySelector('.bladeContent');
    if (!label) return [[0, 0, W, H]];
    const l = label.getBoundingClientRect();
    const x = (W - item.rect.width) / 2 + l.left - item.rect.left;
    const y = (H - item.rect.height) / 2 + l.top - item.rect.top;
    // tucked a little under the label, whose sides pinch in at the ends
    const x0 = Math.ceil(x + 4);
    const x1 = Math.floor(x + l.width - 4);
    const y0 = Math.ceil(y + 2);
    const y1 = Math.floor(y + l.height - 2);
    return [[0, 0, W, y0], [0, y1, W, H - y1], [0, y0, x0, y1 - y0], [x1, y0, W - x1, y1 - y0]];
  }

  // Foil only changes when the light or the element moves. A held phone that is
  // still (give or take the sensor's jitter) has nothing new to draw.
  const wokenAt = new THREE.Vector3();
  let awakeUntil = 0;
  let shownKey = '';
  function isAwake(now) {
    const at = globals.uLightPos.value;
    if (at.distanceTo(wokenAt) > 2.5) {
      wokenAt.copy(at);
      awakeUntil = now + 400; // then keep drawing, so a slow turn stays smooth
    }
    return now < awakeUntil;
  }

  // Render each element alone into its own patch of the stage's canvas and copy them
  // out, as many to a canvas-full as fit. What is showing is kept up to date,
  // scrolling or not; of the rest that is near, one a frame is caught up while the
  // phone is still or scrolling, so nothing arrives with an old reflection.
  function drawMounted(now, awake) {
    const items = layer.items.filter((i) => i.view);
    const lit = globals.uLightPos.value;
    let copied = false;
    // what the shared canvas shows, to restore after drawing the others alone
    const shown = layer.items.filter((i) => !i.view).map((i) => [i.mesh, i.mesh.visible]);
    const due = [];
    let waiting = null;
    for (const item of items) {
      const r = item.rect;
      if (!r) continue;
      if (!isNear(r)) {
        layer.fast?.release(item); // give back its textures
        if (!layer.eager || item.litAt) continue;
      }
      const fixed = once && !item.mesh.material.userData.holo; // painted once
      if (item.litAt && (fixed || (!awake && item.litAt.distanceTo(lit) <= 2.5))) continue;
      const showing = r.bottom > 0 && r.top < viewH && r.right > 0 && r.left < viewW;
      if (!item.litAt || showing) due.push(item);
      else if (!waiting || item.drawnAt < waiting.drawnAt) waiting = item;
    }
    if (waiting && (!awake || now - lastScroll < 200 || !due.length)) due.push(waiting);

    let page = [];
    let nextX = 0;
    let nextY = 0;
    let row = 0;
    const copyOut = () => {
      if (!page.length) return;
      const dpr = renderer.getPixelRatio();
      for (const { item, parts, k, left, top } of page) {
        if (handOver) { // the whole canvas is this element's picture
          item.view.getContext('bitmaprenderer').transferFromImageBitmap(surface.transferToImageBitmap());
        } else {
          const ctx = item.view.getContext('2d');
          ctx.clearRect(0, 0, item.view.width, item.view.height);
          for (const [x, y, pw, ph] of parts) {
            ctx.drawImage(canvas, (left + x * k) * dpr, (top + y * k) * dpr, pw * k * dpr, ph * k * dpr,
              x * dpr, y * dpr, pw * dpr, ph * dpr);
          }
        }
        if (!item.drawn) {
          item.drawn = true;
          item.el.dataset.foilDrawn = '';
        }
      }
      page = [];
      nextX = 0;
      nextY = 0;
      row = 0;
    };

    for (const item of due) {
      item.litAt = (item.litAt ?? new THREE.Vector3()).copy(lit);
      item.drawnAt = now;
      for (const other of layer.items) other.mesh.visible = other === item;
      layer.fast?.update([item]);
      // shrunk to fit if it is bigger than the screen (a pack on a phone held sideways)
      const k = Math.min(1, viewW / item.quadW, viewH / item.quadH);
      const w = item.quadW * k;
      const h = item.quadH * k;
      if (handOver) renderer.setSize(w, h, false);
      else if (nextX + w > viewW) { // next row
        nextX = 0;
        nextY += row;
        row = 0;
      }
      if (!handOver && nextY + h > viewH) copyOut(); // full
      const left = handOver ? 0 : nextX;
      const top = handOver ? 0 : nextY;
      const tall = handOver ? h : viewH; // of the canvas being drawn on
      nextX += Math.ceil(w / 2) * 2 + 2;
      row = Math.max(row, Math.ceil(h / 2) * 2 + 2);
      camera.left = item.mesh.position.x - item.quadW / 2;
      camera.right = camera.left + item.quadW;
      camera.top = item.mesh.position.y + item.quadH / 2;
      camera.bottom = camera.top - item.quadH;
      camera.updateProjectionMatrix();
      renderer.setViewport(left, tall - top - h, w, h);
      renderer.setScissorTest(true);
      const parts = strips(item);
      for (const [x, y, pw, ph] of parts) {
        renderer.setScissor(left + x * k, tall - top - (y + ph) * k, pw * k, ph * k);
        renderer.render(scene, camera);
      }
      item.mesh.visible = false;
      page.push({ item, parts, k, left, top });
      if (handOver) copyOut(); // one to a picture
      if (still && !item.mesh.material.userData.holo) {
        addSheen(item);
        layer.fast?.release(item); // it will not be painted again
      }
      copied = true;
    }
    copyOut();
    if (copied) { // put the camera back for whatever stays on the shared canvas
      for (const item of items) item.mesh.visible = false;
      for (const [mesh, visible] of shown) mesh.visible = visible;
      camera.left = 0;
      camera.right = viewW;
      camera.top = 0;
      camera.bottom = -viewH;
      camera.updateProjectionMatrix();
      renderer.setViewport(0, 0, viewW, viewH);
      renderer.setScissorTest(false);
    }
    return copied;
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const gap = now - previous;
    previous = now;
    if (gap < 1000) longest = Math.max(longest, gap);
    if (gap < 100) interval += (gap - interval) * 0.05;
    if (interval > 22) slowUntil = now + 10000; // this phone cannot keep 60 up
    // 30 fps, except that the shared canvas has to keep up with a mouse scroll.
    // Foil on canvases of its own scrolls with the page, which then needs the time
    // for the scrolling. A phone follows a tilt at 60 when it is not scrolling.
    const quick = phone && motion.active && now > slowUntil && now - lastScroll > 200;
    if (((mounted && !live) || !scrolled) && now - last < 1000 / (quick ? 60 : 30) - 2) return;
    // paused, it only looks now and then for anything new or moved
    const holding = Boolean(paused?.());
    if (holding && (!stale || now - last < 250)) return;
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    scrolled = false;

    // a modal covers the page: show the plain DOM instead
    // (the back canvas stays: a modal simply lies on top of it)
    const covered = Boolean(hidden?.());
    // only on change: writing the style again would count as a DOM mutation
    const display = covered ? 'none' : '';
    if (canvas.style.display !== display) canvas.style.display = display;
    if (covered) return;

    // painted once, everything can be got ready ahead, between scrolls
    const eager = still && now - lastScroll > 500;
    if (eager && !layer.eager) stale = true;
    layer.eager = eager;
    if (stale) {
      layer.sync(now - lastScroll < 160);
      stale = layer.pending;
    }
    globals.uViewport.value.set(viewW, viewH);
    if (!holding) {
      motion.update(dt);
      const held = motion.active && !reducedMotion.matches;
      elapsed += dt;
      const t = held || reducedMotion.matches ? 0 : elapsed;
      globals.uTime.value = t;
      globals.uHeld.value = held ? 1 : 0;
      light(t, dt, held);
    }
    layer.update(viewW, viewH, back);

    // 'still' only repaints for a change of layout, except for the film over the
    // song page's picture: that is cheap enough to run live
    live = layer.items.some((i) => i.mesh.material.userData.holo);
    const awake = !holding && (!still || live) && isAwake(now);
    if (still) {
      for (const item of layer.items) {
        const r = item.rect;
        if (r) {
          moveSheen(item, globals.uTilt.value,
            r.bottom > -150 && r.top < viewH + 150 && r.right > -100 && r.left < viewW + 100);
        }
      }
    }
    const copied = layer.mountable ? drawMounted(now, awake) : false;
    const visible = layer.items.some((i) => i.mesh.visible);
    layer.fast?.update(layer.items.filter((i) => !i.view));
    // what the shared canvas would show; unchanged and unlit, it can stay as it is
    const key = layer.items.filter((i) => !i.view && i.mesh.visible).map(({ mesh }) => [
      mesh.id, mesh.position.x, mesh.position.y,
      ...mesh.material.uniforms.uClip.value.toArray(), ...mesh.material.uniforms.uFade.value.toArray(),
    ].join()).join(';') + `|${viewW}x${viewH}x${layer.maskScale}`;
    // (copying out of this canvas draws over it, so it is repainted after that)
    const spoiled = copied && !handOver;
    if ((visible || drew || spoiled) && (awake || spoiled || key !== shownKey)) {
      if (handOver) renderer.setSize(viewW, viewH, false); // it was sized to an element
      renderer.render(scene, camera);
      if (handOver) screen.transferFromImageBitmap(surface.transferToImageBitmap());
    }
    shownKey = key;
    drew = visible;
    for (const item of layer.items) {
      if (!item.view && item.mesh.visible && !('foilDrawn' in item.el.dataset)) item.el.dataset.foilDrawn = '';
    }
    // hide the DOM originals only once the foil has actually been drawn
    if (!ready && (visible || copied)) {
      ready = true;
      host.classList.add(readyClass);
    }
    if (meter) measure(now);
  }

  resize();
  document.fonts.ready.then(() => { raf = requestAnimationFrame(frame); });

  return () => {
    cancelAnimationFrame(raf);
    motion.stop();
    observer.disconnect();
    window.clearInterval(poll);
    document.removeEventListener('scroll', markScrolled, true);
    window.removeEventListener('resize', resize);
    sized.disconnect();
    document.fonts.removeEventListener('loadingdone', retrace);
    meter?.remove();
    layer.clear();
    renderer.dispose();
    if (temporary) renderer.forceContextLoss(); // browsers cap live contexts
    host.classList.remove(readyClass);
  };
}

export default function FoilStage() {
  const backRef = useRef(null);
  const frontRef = useRef(null);
  useEffect(() => {
    const stops = [];
    try {
      const host = document.documentElement;
      stops.push(createStage(backRef.current, {
        back: true, host, readyClass: 'foil-back-ready',
        selector: '[data-foil][data-foil-layer="back"]',
        // an open song leaves the packs dark and blurred behind it
        paused: () => document.getElementById('songModal'),
      }));
      stops.push(createStage(frontRef.current, {
        back: false, host, readyClass: 'foil-ready',
        selector: '[data-foil]:not([data-foil-layer])',
        hidden: () => document.querySelector('#modal, #songModal'),
      }));
    } catch (error) {
      // without WebGL the site keeps its ordinary panels, text and borders
      console.warn('Foil disabled:', error);
    }
    return () => stops.forEach((stop) => stop());
  }, []);
  return (
    <>
      <canvas ref={backRef} className='foilCanvas foilCanvasBack' aria-hidden='true' />
      <canvas ref={frontRef} className='foilCanvas' aria-hidden='true' />
    </>
  );
}
