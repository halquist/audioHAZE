// The optimised render path. foil.frag.glsl stays the reference look; this
// bakes whatever does not depend on view or time, and shades with lookups.
import * as THREE from 'three';
import vertexShader from './shaders/foil.vert';
import reference from './shaders/foil.frag';
import fastMain from './shaders/foil_fast.frag';
import bakeMain from './shaders/foil_bake.frag';
import lutMain from './shaders/foil_lut.frag';
import glossShader from './shaders/foil_gloss.frag';
import { createFoilMaterial } from './material.js';

// helpers and uniforms of the reference shader, without its main()
const common = reference.slice(0, reference.indexOf('void main()'));

const screenVertex = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorld;
void main() {
  vUv = uv;
  vWorld = vec3(0.0);
  gl_Position = vec4(position.xy * 2.0, 0.0, 1.0);
}`;

const MAX_BAKE_SCALE = 1.25; // baked texels per css px

const target = (w, h, extra = {}) => new THREE.WebGLRenderTarget(w, h, {
  type: THREE.HalfFloatType,
  depthBuffer: false,
  ...extra,
});

export class FastPipeline {
  constructor(renderer, globals) {
    this.renderer = renderer;
    this.globals = globals;
    this.camera = new THREE.Camera();
    this.scene = new THREE.Scene();
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(1, 1));
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);

    const pass = (fragmentShader, uniforms = {}) => new THREE.ShaderMaterial({
      vertexShader: screenVertex, fragmentShader, uniforms, depthTest: false, depthWrite: false,
    });
    this.bakeMat = pass(common + bakeMain, {
      ...globals,
      uTime: { value: 0 },
      uBakeRect: { value: new THREE.Vector4() },
      uPass: { value: 0 },
    });
    this.lutMat = pass(common + lutMain, { ...globals });
    this.lut = target(256, 16);
    this.gloss = target(512, 512, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
    this.draw(pass(glossShader), this.gloss);
    this.lutKey = '';
    this.bakeKey = '';
  }

  draw(material, rt) {
    this.quad.material = material;
    this.renderer.setRenderTarget(rt);
    this.renderer.render(this.scene, this.camera);
    this.renderer.setRenderTarget(null);
  }

  createMaterial(options) {
    const material = createFoilMaterial(this.globals, options);
    material.fragmentShader = common + fastMain;
    material.vertexShader = vertexShader;
    Object.assign(material.uniforms, {
      uBake0: { value: null },
      uBake1: { value: null },
      uBake2: { value: null },
      uFilmLut: { value: this.lut.texture },
      uGlossTex: { value: this.gloss.texture },
    });
    return material;
  }

  /** Call once per frame before rendering: refresh whatever the GUI changed. */
  update(items) {
    const g = this.globals;
    const lutKey = [g.uFilmIOR.value.x, g.uFilmIOR.value.y, g.uMetalBase.value.x, g.uMetalBase.value.y,
      g.uFilmSaturation.value].join();
    if (lutKey !== this.lutKey) {
      this.draw(this.lutMat, this.lut);
      this.lutKey = lutKey;
    }
    const bakeKey = [g.uPatternUnit.value, g.uFilmNoiseScale.value, g.uFilmDistortion.value,
      g.uVoronoiScale.value, g.uLineScale.value, g.uLineAngle.value,
      g.uLineStretch.value.x, g.uLineStretch.value.y].join();
    if (bakeKey !== this.bakeKey) {
      for (const item of items) item.dirty = true;
      this.bakeKey = bakeKey;
    }
    for (const item of items) {
      if (item.mesh.material.userData.holo) continue; // has no patterns to bake
      if (item.mesh.visible && (item.dirty || !item.bake)) this.bake(item);
    }
  }

  bake(item) {
    const scale = Math.min(window.devicePixelRatio, MAX_BAKE_SCALE);
    item.bake ??= [0, 1, 2].map(() => target(Math.ceil(item.quadW * scale), Math.ceil(item.quadH * scale)));
    const r = item.el.getBoundingClientRect();
    // where it first was: baking again later must give the same pattern
    item.home ??= { x: r.left + window.scrollX, y: r.top + window.scrollY };
    this.bakeMat.uniforms.uBakeRect.value.set(
      item.home.x + (r.width - item.quadW) / 2,
      item.home.y + (r.height - item.quadH) / 2,
      item.quadW,
      item.quadH,
    );
    item.bake.forEach((rt, i) => {
      this.bakeMat.uniforms.uPass.value = i;
      this.draw(this.bakeMat, rt);
      item.mesh.material.uniforms[`uBake${i}`].value = rt.texture;
    });
    item.dirty = false;
  }

  release(item) {
    item.bake?.forEach((rt) => rt.dispose());
    item.bake = null;
  }
}
