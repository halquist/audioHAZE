import * as THREE from 'three';
import vertexShader from './shaders/foil.vert';
import fragmentShader from './shaders/foil.frag';
import holoShader from './shaders/foil_holo.frag';
import { spectralTables } from './spectral.js';

// Uniforms shared by every foil element. Each material spreads this object into
// its own uniforms, so the {value} objects are shared: change one, all update.
// Defaults mirror the Blender material "iridesence_export" (node names noted).
export function createGlobalUniforms() {
  const spectral = spectralTables(16);
  return {
    uTime: { value: 0 },
    uScroll: { value: 0 },
    uHeld: { value: 0 },
    uSilver: { value: 0.74 },
    uOverlay: { value: 1.1 },
    uViewport: { value: new THREE.Vector2(1, 1) },
    uLambda: { value: spectral.lambda },
    uCmfRGB: { value: spectral.weights },

    // Virtual sheet tilt: stands in for the camera orbiting the object in Blender.
    uTilt: { value: new THREE.Vector2() },

    // Sphere light, in page-pixel world space (x right, y up, z out of the page).
    uLightPos: { value: new THREE.Vector3(0, 0, 500) },
    uLightColor: { value: new THREE.Color(1, 0.98, 0.95) },
    uLightIntensity: { value: 1.0 },
    uLightRadius: { value: 220 }, // px

    // Procedural studio environment ("reflection space").
    uEnvIntensity: { value: 1.15 },
    uEnvRotation: { value: new THREE.Matrix3() },

    // Pattern space: css px per Blender UV / Generated unit (the pouch was ~1 unit).
    uPatternUnit: { value: 520 },
    uBevel: { value: 7.0 },

    // Layer A - Noise Texture.004 -> Map Range -> Metallic BSDF (x2), Bump
    uFilmNoiseScale: { value: 2.0 },             // "Value" node feeding Noise.004 Scale
    uFilmDistortion: { value: 1.0 },
    uFilmFlow: { value: 0.04 },                  // W drift per second (static in Blender)
    uFilmFacing: { value: 0.3 },                 // Math: Layer Weight.004 Facing x 0.3
    uFilmRange: { value: new THREE.Vector2(250, 1150) }, // nm; Blender 200-900, thicker end gives silver/chrome zones
    uFilmIOR: { value: new THREE.Vector2(1.33, 1.5) },   // Metallic BSDF.001, Metallic BSDF
    uMetalBase: { value: new THREE.Vector2(0.525, 0.73) },
    uMetalRoughness: { value: 0.1 },             // was the rust roughness texture
    uBumpDistance: { value: 0.4 },              // Blender 8.9; kept to a subtle ripple for the page
    uBumpStrength: { value: 0.5 },

    // Layer B - Voronoi / noise "facing" patterns -> Principled BSDF.001
    uVoronoiScale: { value: 18.2 },
    uLineScale: { value: 5.0 },                  // Blender 9.3; fewer, larger swirls
    uLineAngle: { value: 0.698 },                // Mapping.002 rotation Z (rad)
    uLineStretch: { value: new THREE.Vector2(0.55, 1.0) }, // Blender (0.3, 1); rounder loops
    uHueNormal: { value: new THREE.Vector3(0.5, 0.9, 0.79) }, // Noise.001 at scale 0; tuned so lines rest in violet/blue
    uHueDrift: { value: 0.25 },
    uPrincipledMetallic: { value: 0.632 },
    uPrincipledRoughness: { value: 0.245 },
    uEmission: { value: 1.0 },
    uLayerMix: { value: 0.5 },                   // Mix Shader.002
    uSwirlStrength: { value: 0.3 },              // not in Blender: swirl overlay
    uStarStrength: { value: 0.1 },               // not in Blender: star overlay
    uGloss: { value: 1.0 },
    uGlossScale: { value: 1.6 },
    uGlossFringe: { value: 0.4 },
    uStarSize: { value: 1.0 },
    uFilmSaturation: { value: 1.0 },             // not in Blender: stronger interference colour
    uSaturation: { value: 1.0 },                // not in Blender: final colour intensity

    // 0 final, 1 thickness, 2 normal, 3 pattern colour, 4 environment, 5 facing
    uDebugView: { value: 0 },
  };
}

const FINISH = { foil: 0, film: 1, sparkle: 2 };

// The film over the card's picture (data-foil="... overlay").
export function createHoloMaterial(globals, { mask, height, quadSize }) {
  return new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader: holoShader,
    uniforms: {
      uTilt: globals.uTilt,
      uMask: { value: mask },
      uHeight: { value: height },
      uImage: { value: null },
      uRelief: { value: null },
      uQuadPx: { value: quadSize },
    },
    userData: { holo: true },
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
}

export function createFoilMaterial(globals, { mask, height, relief, reliefSign, reliefWidth, reliefSelf, texel, quadSize, seed, finish, filmOffset, image }) {
  return new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {
      ...globals,
      uMask: { value: mask },
      uImage: { value: image },
      uHasImage: { value: image ? 1 : 0 },
      uHeight: { value: height },
      uRelief: { value: relief },
      uReliefSign: { value: reliefSign },
      uReliefWidth: { value: reliefWidth },
      uReliefSelf: { value: reliefSelf },
      uTexel: { value: texel },
      uQuadPx: { value: quadSize },
      uSeed: { value: seed },
      uFinish: { value: FINISH[finish] ?? 0 },
      uFilmOffset: { value: filmOffset },
    },
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
}
