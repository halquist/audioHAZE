import * as THREE from 'three';

// CIE 1931 2-degree observer, multi-lobe Gaussian fit (Wyman, Sloan, Shirley 2013).
const lobe = (x, mu, s1, s2) => {
  const t = (x - mu) / (x < mu ? s1 : s2);
  return Math.exp(-0.5 * t * t);
};
function cieXYZ(l) {
  return [
    1.056 * lobe(l, 599.8, 37.9, 31.0) + 0.362 * lobe(l, 442.0, 16.0, 26.7) - 0.065 * lobe(l, 501.1, 20.4, 26.2),
    0.821 * lobe(l, 568.8, 46.9, 40.5) + 0.286 * lobe(l, 530.9, 16.3, 31.1),
    1.217 * lobe(l, 437.0, 11.8, 36.0) + 0.681 * lobe(l, 459.0, 26.0, 13.8),
  ];
}
const XYZ_TO_SRGB = [
  [3.2406, -1.5372, -0.4986],
  [-0.9689, 1.8758, 0.0415],
  [0.0557, -0.204, 1.057],
];
const toRGB = (v) => XYZ_TO_SRGB.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);

/**
 * Wavelengths and per-sample linear-sRGB weights for spectral integration in
 * the shader: rgb = sum_i R(lambda_i) * weights[i]. White-balanced so a flat
 * R = 1 spectrum integrates to exactly rgb(1, 1, 1).
 * Must match SPECTRAL_SAMPLES in foil.frag.glsl.
 */
export function spectralTables(samples = 16, min = 380, max = 730) {
  const lambda = [];
  const rgb = [];
  const white = [0, 0, 0];
  for (let i = 0; i < samples; i++) {
    const l = min + ((i + 0.5) * (max - min)) / samples;
    const c = toRGB(cieXYZ(l));
    lambda.push(l);
    rgb.push(c);
    for (let k = 0; k < 3; k++) white[k] += c[k];
  }
  return {
    lambda,
    weights: rgb.map((c) => new THREE.Vector3(c[0] / white[0], c[1] / white[1], c[2] / white[2])),
  };
}
