// Two WebGL canvases draw foil for the [data-foil] elements:
//   data-foil="text" | "svg" | "fill" | "border" | "fill overlay"
// The front one is screen-blended over the page, so it only ever adds light.
// The back one sits behind the page and paints the elements marked
// data-foil-layer="back", for foil that has content on top of it.
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { FoilLayer } from './FoilLayer';
import { createGlobalUniforms } from './material';
import { FastPipeline } from './fast';
import { createMotion } from './motion';
import './foil.css';

// smoothing factors are tuned per 60 Hz frame; keep them time-based at 30 fps
const ease = (k, dt) => 1 - (1 - k) ** (dt * 60);

/**
 * back: broad foil drawn behind the DOM; otherwise light added on top of it.
 * hidden: when to stop drawing. host: element that is told once foil is on screen.
 */
export function createStage(canvas, { back, selector, hidden, host, readyClass, temporary }) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false });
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
    const dpr = Math.min(window.devicePixelRatio, 2);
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
    globals.uLightPos.value.lerp(lightTarget, ease(held ? 0.3 : 0.08, dt));
    tiltTarget.set((lx - 0.5) * 0.9, -(ly - 0.5) * 0.9);
    globals.uTilt.value.lerp(tiltTarget, ease(held ? 0.3 : 0.06, dt));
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
  const markStale = () => { stale = true; };
  const markScrolled = () => { scrolled = true; };
  const observer = new MutationObserver(markStale);
  observer.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
  document.addEventListener('scroll', markScrolled, true); // body and carousels scroll
  window.addEventListener('resize', resize); // pixel ratio
  const sized = new ResizeObserver(resize);
  sized.observe(canvas);
  const retrace = () => { layer.clear(); stale = true; };
  document.fonts.addEventListener('loadingdone', retrace);
  const poll = window.setInterval(markStale, 500); // size changes that mutate nothing

  const clock = new THREE.Clock();
  let raf = 0;
  let last = 0;
  let drew = true;
  let ready = false;

  function frame(now) {
    raf = requestAnimationFrame(frame);
    // 30 fps while idle, full rate while scrolling so the foil keeps up
    if (!scrolled && now - last < 1000 / 30 - 2) return;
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

    if (stale) {
      stale = false;
      layer.sync();
    }
    motion.update(dt);
    const held = motion.active && !reducedMotion.matches;
    const t = held || reducedMotion.matches ? 0 : clock.getElapsedTime();
    globals.uTime.value = t;
    globals.uHeld.value = held ? 1 : 0;
    globals.uViewport.value.set(viewW, viewH);
    light(t, dt, held);
    layer.update(viewW, viewH, back);

    const visible = layer.items.some((i) => i.mesh.visible);
    layer.fast?.update(layer.items);
    if (visible || drew) renderer.render(scene, camera);
    drew = visible;
    // hide the DOM originals only once the foil has actually been drawn
    if (!ready && visible) {
      ready = true;
      host.classList.add(readyClass);
    }
  }

  resize();
  document.fonts.ready.then(() => { raf = requestAnimationFrame(frame); });

  return () => {
    cancelAnimationFrame(raf);
    observer.disconnect();
    window.clearInterval(poll);
    document.removeEventListener('scroll', markScrolled, true);
    window.removeEventListener('resize', resize);
    sized.disconnect();
    document.fonts.removeEventListener('loadingdone', retrace);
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
