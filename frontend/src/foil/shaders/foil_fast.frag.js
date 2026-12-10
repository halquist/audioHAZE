export default `// Fast variant of foil.frag.glsl (which stays the reference). Compiled after the
// helpers and uniforms of that file. Same look, but:
//   - static patterns (film noise, Voronoi, contour noise, swirl hue) come from
//     textures baked once per element (foil_bake.frag.glsl)
//   - the 16-sample thin film comes from a lookup table (foil_lut.frag.glsl)
//   - the chrome reflections come from one tiling noise texture
// The film noise no longer flows over time.
uniform sampler2D uBake0;     // n, dn.x, dn.y, swirl hue position
uniform sampler2D uBake1;     // contour noise colour, Voronoi distance
uniform sampler2D uBake2;     // Voronoi cell colour
uniform sampler2D uFilmLut;   // x: effective thickness, y: film noise n
uniform sampler2D uGlossTex;  // tiling reflection field

vec3 filmTint(float cosI, float d, float n) {
  float n2 = mix(uFilmIOR.x, uFilmIOR.y, n);
  float cosT = sqrt(max(0.0, 1.0 - (1.0 - cosI * cosI) / (n2 * n2)));
  // the film's phase depends on d * cosT, so the table only needs those two axes
  return texture2D(uFilmLut, vec2(d * cosT / 2500.0, n)).rgb;
}

void main() {
  if (uBar.y > 0.0 && -vWorld.y > uBar.y + mix(15.0, 52.0, smoothstep(246.0, 302.0, abs(vWorld.x - uBar.x)))) discard;
  if (vWorld.x < uClip.x || vWorld.x > uClip.z || -vWorld.y < uClip.y || -vWorld.y > uClip.w) discard;
  float cov = texture2D(uMask, vUv).r;
  if (cov < 0.002) discard;

  // --- geometric normal: bevel from the blurred mask (stands in for the pouch's curvature)
  vec2 texelPx = uTexel * uQuadPx;
  float hL = texture2D(uHeight, vUv - vec2(uTexel.x, 0.0)).r;
  float hR = texture2D(uHeight, vUv + vec2(uTexel.x, 0.0)).r;
  float hD = texture2D(uHeight, vUv - vec2(0.0, uTexel.y)).r;
  float hU = texture2D(uHeight, vUv + vec2(0.0, uTexel.y)).r;
  vec2 grad = vec2(hR - hL, hU - hD) / (2.0 * texelPx);
  // embossed lettering: slope of the glyph height field, sampled 1 css px apart
  vec2 px = max(uReliefWidth, 1.0) / uQuadPx; // sample step follows the bevel width
  float rC = 0.0;
  vec2 slope = vec2(0.0);
  if (uReliefSign != 0.0) {
    rC = texture2D(uRelief, vUv).r;
    // the membrane samples wider so its slopes stay smooth
    vec2 o = px * (uReliefSelf > 0.5 ? 1.0 : 2.5);
    slope = uReliefSign * vec2(
      texture2D(uRelief, vUv + vec2(o.x, 0.0)).r - texture2D(uRelief, vUv - vec2(o.x, 0.0)).r,
      texture2D(uRelief, vUv + vec2(0.0, o.y)).r - texture2D(uRelief, vUv - vec2(0.0, o.y)).r);
  }
  vec3 Ng = normalize(vec3(-grad * uBevel - slope * (uReliefSelf > 0.5 ? 2.5 : 1.4), 1.0));

  vec2 pagePx = vec2(vWorld.x, uScroll - vWorld.y);
  vec2 uv = vec2(pagePx.x, -pagePx.y) / uPatternUnit;
  vec2 bakeUv = vUv;
  if (uReliefSign != 0.0 && uReliefSelf < 0.5) {
    uv += slope * 22.0 / uPatternUnit;
    bakeUv += slope * 22.0 / uQuadPx;
  }
  vec4 b0 = texture2D(uBake0, bakeUv);
  vec4 b1 = texture2D(uBake1, bakeUv);
  vec3 vorCol = texture2D(uBake2, bakeUv).rgb;

  if (uReliefSign > 1.5) uv += slope * 40.0 / uPatternUnit;

  vec3 I = normalize(vec3(uTilt, 1.0));
  vec3 lightCol = uLightColor * uLightIntensity;

  // layer A: thin-film metal
  float n = b0.r;
  vec3 Nbump = normalize(Ng - vec3(b0.gb * uBumpDistance, 0.0));
  vec3 Nm = normalize(mix(Ng, Nbump, uBumpStrength));
  float d = mix(uFilmRange.x, uFilmRange.y, rampLinear(n + uFilmFacing * facing(Ng, I), 0.3, 0.7)) + uFilmOffset;
  vec3 Hm = normalize(normalize(uLightPos - vWorld) + I);
  vec3 film = environment(reflect(-I, Nm)) * uEnvIntensity * filmTint(max(dot(Nm, I), 1e-3), d, n)
            + sphereLightSpec(Nm, I, uMetalRoughness) * lightCol * filmTint(max(dot(I, Hm), 0.0), d, n);

  // layer B: sparkles + contour lines
  float sparkMask = rampLinear(b1.a / uStarSize, 0.1318, 0.3773);
  float f1 = facing(normalMap(vorCol, Ng), I);
  vec3 sparkCol = rainbowRamp(ramp003(f1));
  float fA = rampLinear(f1, 0.2091, 0.6909);
  vec3 Ip = normalize(mix(I, vec3(uTilt * 1.6, 1.0), uHeld));
  float notch = ramp007(facing(normalMap(b1.rgb, Ng), Ip));
  float h = b0.a;
  if (uHeld > 0.5) holoSwirl(h, notch, n, pagePx);
  vec3 swirlHue = mix(vec3(1.0, 0.12, 0.42), vec3(0.5, 0.14, 1.0), clamp(h, 0.0, 1.0));
  swirlHue = mix(swirlHue, vec3(0.18, 0.4, 1.0), clamp(h - 1.0, 0.0, 1.0));
  swirlHue = mix(swirlHue, vec3(0.08, 0.85, 0.34), clamp(h - 2.0, 0.0, 1.0));
  vec3 lines = mix(swirlHue, vec3(n), notch);
  vec3 C = mix(mix(sparkCol, lines, sparkMask), lines, fA);
  float em = mix(mix(0.5, 0.0, sparkMask), 0.0, fA);

  float NdIg = max(dot(Ng, I), 1e-3);
  vec3 F0 = mix(vec3(0.04), C, uPrincipledMetallic);
  vec3 F = F0 + (1.0 - F0) * pow(1.0 - NdIg, 5.0);
  vec3 Lg = normalize(uLightPos - vWorld);
  vec3 diffuse = C * (1.0 - uPrincipledMetallic) * (0.25 * uEnvIntensity + lightCol * max(dot(Ng, Lg), 0.0) / PI);
  vec3 sparkle = environment(reflect(-I, Ng)) * uEnvIntensity * F
               + sphereLightSpec(Ng, I, uPrincipledRoughness) * lightCol * F
               + diffuse + vec3(em * em) * uEmission;

  vec3 col;
  if (uFinish < 0.5)      col = mix(film, sparkle, uLayerMix);
  else if (uFinish < 1.5) col = film;
  else                    col = sparkle;
  col = chromaGain(col, uSaturation);

  // chrome reflections (same shaping as the reference, field from a texture)
  {
    vec2 p = mat2(0.87, 0.5, -0.5, 0.87) * uv * uGlossScale * vec2(0.7, 1.9) + uTilt * 0.9 * (1.0 - uHeld);
    vec2 q = p + uSeed * vec2(3.1, 5.7) + uTime * vec2(0.021, -0.013);
    float field = texture2D(uGlossTex, q / 8.0).r;
    float shade = mix(1.0, 1.3, smoothstep(0.035, 0.06, field));
    shade = mix(shade, 0.8, smoothstep(-0.11, -0.14, field));
    shade = mix(shade, 0.9, smoothstep(0.27, 0.3, field));
    float baseLum = max(dot(col, vec3(0.2126, 0.7152, 0.0722)), 0.05);
    col *= mix(1.0, uSilver / baseLum, min(uGloss, 1.0));
    col *= mix(1.0, shade, uGloss * (1.0 - 0.55 * uHeld));
    float k = (field - 0.01) / 0.07;
    vec3 tint = rainbowRamp(fract(field * 4.0 + p.x * 0.35));
    col *= mix(vec3(1.0), 0.45 + 0.75 * tint, exp(-k * k) * uGlossFringe);
    if (uHeld > 0.5) col = heldSheen(col, field);
  }

  // swirls and stars on top
  if (uFinish < 0.5 || uFinish > 1.5) {
    float swirl = smoothstep(0.0, 0.55, 1.0 - notch) * mix(1.0, sparkMask, 1.0 - fA);
    col = mix(col, swirlHue * 0.9 + 0.08, clamp(swirl * uSwirlStrength, 0.0, 1.0));
    vec3 starHue = chromaGain(sparkCol / max(max(sparkCol.r, max(sparkCol.g, sparkCol.b)), 1e-3), 1.8);
    float star = (1.0 - sparkMask) * (1.0 - fA);
    col = mix(col, starHue * 0.9, clamp(star * uStarStrength, 0.0, 1.0));
  }

  // Card pack: soft key light over the bulge, glints along the ribs and creases.
  if (uReliefSign > 1.5) {
    float lit = dot(-slope, normalize(vec2(-0.6, 0.8)));
    col *= 1.0 + clamp(lit * 4.5, -0.65, 0.0);
    col += clamp(lit * 2.6, 0.0, 0.55);
    col *= 0.7 + 0.42 * rC;
    vec3 key = normalize(vec3(-0.35, 0.55, 0.75));
    col += 0.7 * pow(max(dot(Ng, key), 0.0), 40.0);
    col *= 1.0 - 0.45 * smoothstep(0.15, 0.7, -Ng.y);
    col = max(col, 0.0);
  } else
  // Emboss shading from a fixed top-left key, so the relief reads on any colour.
  if (uReliefSign != 0.0) {
    vec2 L = normalize(vec2(-0.6, 0.8));
    float lit = dot(-slope, L);            // >0 on slopes facing the key
    if (uReliefSelf < 0.5) {
      // Membrane: only broad, soft light and shade; no rims or hard shadows.
      float diff = clamp(lit * 2.4, -1.0, 1.0);
      col *= 1.0 + 0.68 * min(diff, 0.0);
      col = mix(col, vec3(1.12), 0.75 * max(diff, 0.0));
      col += 0.25 * pow(max(diff, 0.0), 4.0);           // satin glint on the crest
      // stretched skin: crowns a touch lighter, hollows a touch deeper
      col *= 1.0 + (uReliefSign > 0.0 ? 0.08 : -0.22) * smoothstep(0.1, 0.9, rC);
      // soft contact shade: below raised forms, and under the lip of hollows
      float near = texture2D(uRelief, vUv + L * px * (uReliefSign > 0.0 ? 7.0 : -7.0)).r;
      col *= 1.0 - 0.35 * clamp(near - rC, 0.0, 1.0);
    } else {
      // Free-standing letters on black: chiselled face, lit rim, deep shoulder.
      col *= 1.0 + 1.5 * min(lit, 0.0);
      col += 1.1 * max(lit, 0.0);
      float under = clamp(rC - texture2D(uRelief, vUv - L * px * 3.0).r, 0.0, 1.0);
      float rim = clamp(rC - texture2D(uRelief, vUv + L * px * 1.5).r, 0.0, 1.0);
      float wide = clamp(rC - texture2D(uRelief, vUv - L * px * 5.0).r, 0.0, 1.0);
      float high = clamp(rC - texture2D(uRelief, vUv + L * px * 3.5).r, 0.0, 1.0);
      col = mix(col, vec3(1.05), 0.3 * rC) * (1.0 - 0.6 * under) + 0.45 * rim;
      col = chromaGain(col, 1.4) * 0.78 * (1.0 - 0.6 * wide) + 0.55 * high;
    }
    col = max(col, 0.0);
  }

  gl_FragColor = vec4(col, cov);
  #include <tonemapping_fragment>
  if (uHasImage > 0.5) gl_FragColor.rgb = overImage(gl_FragColor.rgb, texture2D(uImage, vUv).rgb);
  gl_FragColor.rgb *= uAmount; // how much light an overlay adds
  #include <colorspace_fragment>
  // flat print between the two seals; the film's folds still catch light through it
  if (uInk.a > 0.0 && -vWorld.y > uInkSpan.x && -vWorld.y < uInkSpan.y) {
    float fold = dot(-slope, normalize(vec2(-0.6, 0.8)));
    gl_FragColor.rgb = uInk.rgb * (1.0 + clamp(fold * 3.0, -0.6, 0.8)) + clamp(fold * 0.55, 0.0, 0.22);
  }
  // soften whatever a scroller is cutting off
  if (uFade.x > 0.0) gl_FragColor.a *= smoothstep(uClip.x, uClip.x + uFade.x, vWorld.x);
  if (uFade.y > 0.0) gl_FragColor.a *= smoothstep(uClip.z, uClip.z - uFade.y, vWorld.x);
}
`;
