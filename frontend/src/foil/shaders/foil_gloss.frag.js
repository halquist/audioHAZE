export default `// Tiling version of the chrome-reflection field (period 8 pattern units).
precision highp float;
varying vec2 vUv;

vec3 hash33(vec3 p) {
  p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)));
  return fract(sin(p) * 43758.5453123);
}

// gradient noise that repeats every 'per' cells in x and y
float tnoise(vec3 p, float per) {
  vec3 i = floor(p), f = fract(p);
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  #define G(o) dot(hash33(vec3(mod(i.xy + o.xy, per), i.z + o.z)) * 2.0 - 1.0, f - o)
  float a = mix(mix(G(vec3(0, 0, 0)), G(vec3(1, 0, 0)), u.x), mix(G(vec3(0, 1, 0)), G(vec3(1, 1, 0)), u.x), u.y);
  float b = mix(mix(G(vec3(0, 0, 1)), G(vec3(1, 0, 1)), u.x), mix(G(vec3(0, 1, 1)), G(vec3(1, 1, 1)), u.x), u.y);
  #undef G
  return mix(a, b, u.z) * 1.2;
}

void main() {
  vec2 p = vUv * 8.0;
  p += 0.9 * vec2(tnoise(vec3(p * 0.75, 3.1), 6.0), tnoise(vec3(p * 0.75, 11.7), 6.0));
  gl_FragColor = vec4(vec3(tnoise(vec3(p, 0.4), 8.0)), 1.0);
}
`;
