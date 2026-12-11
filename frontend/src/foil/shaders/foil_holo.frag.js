export default `// Holographic film over a picture: soft rainbow bands and diamond stars, no thin
// film. It only outputs light, which the canvas screens over the art underneath.
precision highp float;

varying vec2 vUv;
varying vec3 vWorld;
uniform sampler2D uMask;
uniform vec2 uQuadPx;
uniform vec4 uClip;
uniform vec2 uFade;
uniform vec2 uTilt;
uniform float uAmount;

#define TAU 6.28318530718
#define CELL 26.0 // css px between stars

vec3 hue(float t) {
  return clamp(abs(fract(t + vec3(0.0, 0.667, 0.333)) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
}

vec3 hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yxz + 33.33);
  return fract((q.xxy + q.yzz) * q.zyx);
}

// smooth value noise, 0..1
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  float a = hash(i).x;
  float b = hash(i + vec2(1.0, 0.0)).x;
  float c = hash(i + vec2(0.0, 1.0)).x;
  float d = hash(i + vec2(1.0, 1.0)).x;
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

void main() {
  if (vWorld.x < uClip.x || vWorld.x > uClip.z || -vWorld.y < uClip.y || -vWorld.y > uClip.w) discard;
  float cov = texture2D(uMask, vUv).r;
  if (cov < 0.002) discard;
  vec2 p = vec2(vUv.x, 1.0 - vUv.y) * uQuadPx; // fixed to the card

  // diagonal bands that slide with the viewing angle, bent and uneven like
  // pressed film: the bend is broad, with a little ripple on top
  float bend = 0.45 * noise(p / 160.0 + 3.1) + 0.12 * noise(p / 55.0 + 9.7);
  float k = dot(p, vec2(0.6, 0.8)) / 190.0 + bend - dot(uTilt, vec2(1.5, -1.2));
  float soft = mix(3.0, 8.0, noise(p / 130.0 + 5.3)); // some bands wide, some narrow
  float band = pow(0.5 + 0.5 * cos(TAU * k), soft);
  band *= 0.45 + 0.75 * noise(vec2(k * 1.7, dot(p, vec2(-0.8, 0.6)) / 140.0)); // brighter in places
  float thin = pow(0.5 + 0.5 * cos(TAU * (k + 0.36 + 0.08 * noise(p / 90.0 + 1.9))), 24.0);
  thin *= noise(vec2(k * 2.3 + 4.0, dot(p, vec2(-0.8, 0.6)) / 110.0)) * 1.4;
  vec3 light = mix(vec3(0.8), hue(k * 0.9 + 0.15), 0.8) * band * 0.38 + vec3(thin * 0.22);

  // one diamond star to a cell, each catching the light at its own angle
  vec2 cell = floor(p / CELL);
  vec3 h = hash(cell);
  vec2 d = abs(p - (cell + 0.25 + 0.5 * h.xy) * CELL);
  float radius = 4.0 + 4.5 * h.z;
  float star = smoothstep(radius, radius - 1.5, d.x + d.y);
  float catching = pow(0.5 + 0.5 * cos(TAU * (h.x + h.y + dot(uTilt, vec2(1.9, 1.4)))), 3.0);
  light += mix(vec3(1.0), hue(h.z + k * 0.5), 0.75) * star * (0.12 + 0.55 * catching + 0.3 * band);

  float a = cov;
  if (uFade.x > 0.0) a *= smoothstep(uClip.x, uClip.x + uFade.x, vWorld.x);
  if (uFade.y > 0.0) a *= smoothstep(uClip.z, uClip.z - uFade.y, vWorld.x);
  gl_FragColor = vec4(min(light * uAmount, 1.0), a);
}
`;
