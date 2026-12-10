export default `// Bakes the view-independent patterns of foil.frag.glsl for one element.
// Compiled after that file's helpers and uniforms.
uniform vec4 uBakeRect; // quad in page css px: left, top, width, height
uniform int uPass;

void main() {
  vec2 page = uBakeRect.xy + vec2(vUv.x, 1.0 - vUv.y) * uBakeRect.zw;
  vec2 uv = vec2(page.x, -page.y) / uPatternUnit;

  if (uPass == 0) {
    float n = filmNoise(uv);
    float e = 1.0 / uPatternUnit;
    vec2 dn = vec2(filmNoise(uv + vec2(e, 0.0)) - n, filmNoise(uv + vec2(0.0, e)) - n) / e;
    float h = abs(fract(perlin3(vec3(uv * 2.2, 5.2)) * 1.3 + 0.25) * 2.0 - 1.0);
    gl_FragColor = vec4(n, dn, smoothstep(0.12, 0.88, h) * 3.0);
    return;
  }
  vec4 vor = voronoiManhattan(vec3(uv * uVoronoiScale, 0.0));
  if (uPass == 1) {
    float ca = cos(uLineAngle), sa = sin(uLineAngle);
    vec2 luv = mat2(ca, sa, -sa, ca) * uv * uLineStretch;
    luv += 0.07 * vec2(perlin3(vec3(uv * 5.0, 7.3)), perlin3(vec3(uv * 5.0, 19.1)));
    gl_FragColor = vec4(noiseColor(vec3(luv * uLineScale, 0.0)), vor.x);
    return;
  }
  gl_FragColor = vec4(vor.yzw, 1.0);
}
`;
