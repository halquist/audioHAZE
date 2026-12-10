export default `// Foil shading for page elements, viewed straight-on (orthographic).
//
// A port of the Blender 5.2 Cycles material "iridesence_export" (see
// docs/blender-port.md for the node-by-node mapping). Two layers mixed 50/50:
//
//   A  thin-film metal - one noise drives film thickness (200-900 nm), a bump,
//      and the blend between two Metallic BSDFs with thin film.
//   B  sparkle/contour - Principled BSDF whose base colour and emission come
//      from the "Normal Map -> Layer Weight Facing" trick: Voronoi cells give
//      rainbow diamond sparkles, a stretched noise gives contour lines.
//
// In Blender the motion comes from the camera moving around a curved pouch.
// The page view is fixed, so a virtual "sheet tilt" (uTilt) tips the view
// vector I instead; every facing / reflection term uses I.

precision highp float;

varying vec2 vUv;
varying vec3 vWorld;
uniform vec4 uClip;
uniform vec4 uInk;     // printed colour, a = 1 when there is any
uniform vec2 uInkSpan; // screen px between which it is printed
uniform float uAmount;
uniform vec2 uBar; // player: centre x, top of its drawing (0 = ignore)
uniform vec2 uFade;

// per element
uniform sampler2D uMask;
uniform sampler2D uHeight;
uniform sampler2D uRelief;   // embossed glyph heights (unused when uReliefSign = 0)
uniform float uReliefSign;   // +1 raised, -1 pressed in, 0 none
uniform float uReliefWidth;  // bevel width multiplier
uniform float uReliefSelf;   // 1 when the glyphs themselves are the foil shape
uniform vec2 uTexel;       // 1 / mask texture size
uniform vec2 uQuadPx;      // quad size in css px
uniform float uSeed;
uniform float uFinish;     // 0 foil (A+B), 1 film (A only), 2 sparkle (B only)
uniform float uFilmOffset; // nm

// shared
uniform float uTime;
uniform float uScroll;
uniform vec2 uTilt;
uniform vec3 uLightPos;
uniform vec3 uLightColor;
uniform float uLightIntensity;
uniform float uLightRadius;
uniform float uEnvIntensity;
uniform mat3 uEnvRotation;
uniform float uPatternUnit; // css px per Blender UV unit
uniform float uBevel;

// layer A: thin-film metal
uniform float uFilmNoiseScale;
uniform float uFilmDistortion;
uniform float uFilmFlow;
uniform float uFilmFacing;
uniform vec2 uFilmRange;    // nm, Map Range "To Min / To Max"
uniform vec2 uFilmIOR;      // x: Metallic BSDF.001, y: Metallic BSDF
uniform vec2 uMetalBase;    // base colour (reflectance), same order
uniform float uMetalRoughness;
uniform float uBumpDistance;
uniform float uBumpStrength;

// layer B: sparkle / contour lines
uniform float uVoronoiScale;
uniform float uLineScale;
uniform float uLineAngle;
uniform vec2 uLineStretch;
uniform vec3 uHueNormal;
uniform float uHueDrift;
uniform float uPrincipledMetallic;
uniform float uPrincipledRoughness;
uniform float uEmission;
uniform float uLayerMix;
uniform float uSwirlStrength; // how strongly the contour swirls tint the final colour
uniform float uStarStrength;
uniform sampler2D uImage;     // picture under the foil ([data-foil="image"])
uniform float uHasImage;
uniform float uOverlay;       // how strongly the foil shows over a picture
uniform float uSilver;        // brightness the chrome silver is held at (linear)
uniform float uGloss;         // contrast of the large chrome reflections
uniform float uGlossScale;    // reflections per Blender UV unit
uniform float uGlossFringe;   // pastel rainbow along reflection edges
uniform float uStarSize;      // 1 = Blender's diamond size
uniform float uFilmSaturation; // chroma gain on the interference tint (1 = physical)
uniform float uSaturation;     // final chroma gain; neutral chrome stays neutral

uniform int uDebugView;
uniform float uHeld;    // 1 while a phone's tilt drives the foil
uniform vec2 uViewport; // css px

// Spectral sampling, precomputed in JS (spectral.js): wavelengths in nm and
// CIE 1931 weights converted to linear sRGB, white-balanced to sum to vec3(1).
#define SPECTRAL_SAMPLES 16
uniform float uLambda[SPECTRAL_SAMPLES];
uniform vec3 uCmfRGB[SPECTRAL_SAMPLES];

#define PI 3.14159265359

// ---------------------------------------------------------------- noise

vec3 hash33(vec3 p) {
  p = vec3(dot(p, vec3(127.1, 311.7, 74.7)),
           dot(p, vec3(269.5, 183.3, 246.1)),
           dot(p, vec3(113.5, 271.9, 124.6)));
  return fract(sin(p) * 43758.5453123);
}

// Gradient noise in [-1, 1]
float perlin3(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  #define G(o) dot(hash33(i + o) * 2.0 - 1.0, f - o)
  float n000 = G(vec3(0, 0, 0)), n100 = G(vec3(1, 0, 0));
  float n010 = G(vec3(0, 1, 0)), n110 = G(vec3(1, 1, 0));
  float n001 = G(vec3(0, 0, 1)), n101 = G(vec3(1, 0, 1));
  float n011 = G(vec3(0, 1, 1)), n111 = G(vec3(1, 1, 1));
  #undef G
  return mix(mix(mix(n000, n100, u.x), mix(n010, n110, u.x), u.y),
             mix(mix(n001, n101, u.x), mix(n011, n111, u.x), u.y), u.z) * 1.2;
}

// Blender Noise Texture "Color" output (three decorrelated channels, 0..1)
vec3 noiseColor(vec3 p) {
  return clamp(0.5 + 0.5 * vec3(perlin3(p),
                                perlin3(p + vec3(31.4, -17.2, 9.7)),
                                perlin3(p + vec3(-23.1, 41.7, -5.3))), 0.0, 1.0);
}

// Noise Texture.004: FBM, detail 1 / roughness 0 (= one octave), distortion,
// on Generated coords scaled (1, 1.2). W is animated so the film flows.
float filmNoise(vec2 uv) {
  vec3 p = vec3(uv * vec2(1.0, 1.2) * uFilmNoiseScale, 1.0 + uTime * uFilmFlow);
  p.xy += vec2(perlin3(p + vec3(13.5, 7.1, 3.3)), perlin3(p + vec3(-5.2, 21.7, 11.9))) * uFilmDistortion;
  return clamp(0.5 + 0.5 * perlin3(p), 0.0, 1.0);
}

// Voronoi Texture: 3D, Manhattan, F1, randomness 1. Sampled on the z = 0
// slice, so cells cut at different depths give varied sparkle sizes.
// x: distance, yzw: cell colour
vec4 voronoiManhattan(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  float md = 1e9;
  vec3 cell = vec3(0.0);
  for (int z = -1; z <= 1; z++)
  for (int y = -1; y <= 1; y++)
  for (int x = -1; x <= 1; x++) {
    vec3 g = vec3(x, y, z);
    vec3 r = g + hash33(i + g) - f;
    float d = abs(r.x) + abs(r.y) + abs(r.z);
    if (d < md) { md = d; cell = i + g; }
  }
  return vec4(md, hash33(cell + 71.3));
}

// ---------------------------------------------------------------- Blender node helpers

// Two-stop black -> white Color Ramp
float rampLinear(float x, float a, float b) { return clamp((x - a) / (b - a), 0.0, 1.0); }

// Color Ramp.002 / .005 (cyclic rainbow), linear colours as stored in Blender
vec3 rainbowRamp(float t) {
  t = clamp(t, 0.0, 1.0);
  vec3 c0 = vec3(1.0, 0.0103, 0.0648);
  vec3 c1 = vec3(1.0, 0.8718, 0.0073);
  vec3 c2 = vec3(0.0721, 1.0, 0.0739);
  vec3 c3 = vec3(0.0061, 0.3211, 0.9359);
  vec3 c4 = vec3(0.0084, 0.0196, 0.6606);
  vec3 c5 = vec3(0.4054, 0.0252, 0.7982);
  if (t < 0.1909) return mix(c0, c1, t / 0.1909);
  if (t < 0.4045) return mix(c1, c2, (t - 0.1909) / 0.2136);
  if (t < 0.5705) return mix(c2, c3, (t - 0.4045) / 0.1660);
  if (t < 0.7080) return mix(c3, c4, (t - 0.5705) / 0.1375);
  if (t < 0.8506) return mix(c4, c5, (t - 0.7080) / 0.1426);
  return mix(c5, c0, (t - 0.8506) / 0.1494);
}

// Color Ramp.003: 0 / 1 / 0 / 1 / 0
float ramp003(float t) {
  if (t < 0.2523) return t / 0.2523;
  if (t < 0.4955) return 1.0 - (t - 0.2523) / 0.2432;
  if (t < 0.7545) return (t - 0.4955) / 0.2590;
  return 1.0 - (t - 0.7545) / 0.2455;
}
// Color Ramp.006: 0 / 1 / 0
float ramp006(float t) { return t < 0.5432 ? t / 0.5432 : 1.0 - (t - 0.5432) / 0.4568; }
// Color Ramp.007: 1 / 0 / 1 notch - the contour lines
float ramp007(float t) {
  if (t < 0.3864) return 1.0;
  if (t < 0.5273) return 1.0 - (t - 0.3864) / 0.1409;
  if (t < 0.6682) return (t - 0.5273) / 0.1409;
  return 1.0;
}

// Normal Map node, tangent space, OpenGL convention, strength 1.
// The page's tangent frame is +X / +Y around the (bevelled) normal Ng.
vec3 normalMap(vec3 col, vec3 Ng) {
  vec3 t = normalize(vec3(1.0, 0.0, 0.0) - Ng * Ng.x);
  vec3 b = cross(Ng, t);
  vec3 n = col * 2.0 - 1.0;
  return normalize(t * n.x + b * n.y + Ng * (n.z + 1e-4));
}

// Layer Weight "Facing", blend 0.5
float facing(vec3 N, vec3 I) { return 1.0 - abs(dot(N, I)); }

// ---------------------------------------------------------------- thin film

// Air / film (n2, thickness d nm) / metal of normal reflectance \`backing\`.
// Airy summation, s and p averaged, 16 spectral samples -> linear sRGB.
vec3 thinFilm(float cosI, float d, float n2, float backing) {
  float sinI = sqrt(max(0.0, 1.0 - cosI * cosI));
  float sinT = sinI / n2;
  float cosT = sqrt(max(0.0, 1.0 - sinT * sinT));

  float rs12 = (cosI - n2 * cosT) / (cosI + n2 * cosT);
  float rp12 = (n2 * cosI - cosT) / (n2 * cosI + cosT);
  // With this sign convention rp = -rs at normal incidence, so the metal's
  // p amplitude flips sign too, or Rs and Rp cancel each other's colour.
  float r23s = -sqrt(backing);
  float r23p = sqrt(backing);

  float ks = rs12 * r23s, kp = rp12 * r23p;
  float numS = rs12 * rs12 + backing, denS = 1.0 + ks * ks;
  float numP = rp12 * rp12 + backing, denP = 1.0 + kp * kp;
  float opd = 4.0 * PI * n2 * d * cosT;

  vec3 rgb = vec3(0.0);
  for (int i = 0; i < SPECTRAL_SAMPLES; i++) {
    float c = cos(opd / uLambda[i]);
    float Rs = (numS + 2.0 * ks * c) / (denS + 2.0 * ks * c);
    float Rp = (numP + 2.0 * kp * c) / (denP + 2.0 * kp * c);
    rgb += 0.5 * (Rs + Rp) * uCmfRGB[i];
  }
  return max(rgb, 0.0);
}

// ---------------------------------------------------------------- lighting

float softbox(vec3 r, vec3 axis, float radius, float soft) {
  return smoothstep(cos(radius + soft), cos(radius), dot(r, normalize(axis)));
}

// Procedural studio: broad gradient dome, three soft boxes and a strip light.
// Keep every edge soft - flat elements all reflect nearly the same direction.
vec3 environment(vec3 dir) {
  vec3 r = uEnvRotation * dir;
  // Bright, soft studio (the reference renders read as white-silver).
  vec3 col = mix(vec3(0.16, 0.16, 0.17), vec3(0.55, 0.55, 0.57), smoothstep(-0.7, 0.9, r.y));
  col += vec3(1.00, 0.98, 0.95) * 3.0 * softbox(r, vec3(0.3, 0.5, 0.8), 0.45, 0.50);
  col += vec3(0.90, 0.93, 1.00) * 1.8 * softbox(r, vec3(-0.6, 0.1, 0.78), 0.40, 0.50);
  col += vec3(1.00, 0.95, 0.92) * 1.2 * softbox(r, vec3(0.1, -0.7, 0.7), 0.30, 0.50);
  col += vec3(1.0) * 0.8 * smoothstep(0.3, 0.0, abs(r.y + 0.25)) * smoothstep(-0.1, 0.5, r.z);
  return col;
}

// GGX specular for a sphere light (roughness widened by the light's size).
float sphereLightSpec(vec3 N, vec3 V, float rough) {
  vec3 Lv = uLightPos - vWorld;
  float dist = length(Lv);
  vec3 L = Lv / dist;
  vec3 H = normalize(L + V);
  float NdL = max(dot(N, L), 0.0);
  float NdV = max(dot(N, V), 1e-3);
  float NdH = max(dot(N, H), 0.0);
  float a = clamp(rough * rough + uLightRadius / (2.0 * dist), 1e-3, 1.0);
  float a2 = a * a;
  float dd = NdH * NdH * (a2 - 1.0) + 1.0;
  float D = a2 / (PI * dd * dd);
  float k = a * 0.5;
  float G = NdL / (NdL * (1.0 - k) + k) * NdV / (NdV * (1.0 - k) + k);
  return D * G / (4.0 * NdV);
}

// Held in the hand, the surface stays put and only this moves: a soft glare band
// (and a thinner companion) that follows the light across the screen, bent by
// the surface's own reflection field.
vec3 heldSheen(vec3 col, float field) {
  vec2 s = vec2(vWorld.x, -vWorld.y) / uViewport - 0.5;
  vec2 c = (vec2(uLightPos.x, -uLightPos.y) / uViewport - 0.5) * 1.6;
  float k = dot(s - c, vec2(0.6, 0.8)) + field * 0.12;
  float wide = exp(-pow(k / 0.17, 2.0));
  float thin = exp(-pow((k - 0.36) / 0.045, 2.0));
  vec3 tint = rainbowRamp(fract(k * 2.2 + 0.5));
  // away from the glare the foil sits a little darker, so the sweep reads
  col *= 0.88 + 0.12 * exp(-pow(k / 0.42, 2.0));
  col *= mix(vec3(1.0), 0.45 + 0.85 * tint, exp(-pow((abs(k) - 0.2) / 0.09, 2.0)) * 0.75);
  return mix(col, vec3(1.14), clamp(0.72 * wide + 0.5 * thin, 0.0, 1.0));
}

// Holographic behaviour while held: where a swirl sits is fixed, but its colour
// cycles with the viewing angle and stretches of it fade out and return.
void holoSwirl(inout float h, inout float notch, float n, vec2 pagePx) {
  // palette position (0..3) bounces through pink-violet-blue-green with angle
  // each colour family sits at its own angle, so neighbours don't vanish together
  float phase = n * 1.6 + h * 0.37 + dot(pagePx, vec2(0.0026, 0.0041)) + dot(uTilt, vec2(1.5, -1.2));
  h = 1.5 - 1.5 * cos(2.0 * PI * (h / 6.0 + dot(uTilt, vec2(1.3, 1.0)))); // no sharp reversal
  float visible = smoothstep(0.0, 0.28, 0.5 + 0.5 * cos(2.0 * PI * phase));
  notch = mix(1.0, notch, visible);
}

// Foil laid over a picture (both in linear colour, after tone mapping, so the
// picture keeps its own colours). It only ever adds light, as a print under
// holographic film does: the foil's colour, its glare and a faint silver veil.
vec3 overImage(vec3 foil, vec3 img) {
  float y = dot(foil, vec3(0.2126, 0.7152, 0.0722));
  vec3 colour = foil - min(foil.r, min(foil.g, foil.b)); // swirls, stars, rainbows
  float glare = max(y - 0.55, 0.0) * 0.7;                // bright chrome shapes
  vec3 light = clamp((colour * 0.8 + glare * 0.6 + y * y * 0.03) * uOverlay, 0.0, 1.0);
  // screen in display space: in linear space the shadows lift far too much
  vec3 shown = 1.0 - (1.0 - pow(img, vec3(1.0 / 2.2))) * (1.0 - light * 0.6);
  return pow(shown, vec3(2.2));
}

// ---------------------------------------------------------------- main

// Luminance-preserving chroma gain: greys are untouched, tints get stronger.
vec3 chromaGain(vec3 c, float k) {
  float y = dot(c, vec3(0.2126, 0.7152, 0.0722));
  return max(vec3(y) + (c - vec3(y)) * k, 0.0);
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

  // --- pattern space: one continuous foil sheet across the page, in Blender UV units
  vec2 pagePx = vec2(vWorld.x, uScroll - vWorld.y);
  vec2 uv = vec2(pagePx.x, -pagePx.y) / uPatternUnit;
  // the printed pattern stretches over the membrane's slopes
  if (uReliefSign != 0.0 && uReliefSelf < 0.5) uv += slope * 22.0 / uPatternUnit;

  if (uReliefSign > 1.5) uv += slope * 40.0 / uPatternUnit;

  vec3 I = normalize(vec3(uTilt, 1.0)); // virtual view direction (sheet tilt)
  vec3 lightCol = uLightColor * uLightIntensity;

  // ================= layer A: thin-film metal
  float n = filmNoise(uv);
  float e = 1.0 / uPatternUnit; // one css px in uv units
  vec2 dn = vec2(filmNoise(uv + vec2(e, 0.0)) - n, filmNoise(uv + vec2(0.0, e)) - n) / e;
  vec3 Nbump = normalize(Ng - vec3(dn * uBumpDistance, 0.0));
  vec3 Nm = normalize(mix(Ng, Nbump, uBumpStrength));

  // Map Range(noise + 0.3 * facing, 0.3..0.7 -> 200..900 nm), clamped
  float d = mix(uFilmRange.x, uFilmRange.y, rampLinear(n + uFilmFacing * facing(Ng, I), 0.3, 0.7)) + uFilmOffset;
  // Mix Shader by the same noise between the two Metallic BSDFs
  float filmIOR = mix(uFilmIOR.x, uFilmIOR.y, n);
  float base = mix(uMetalBase.x, uMetalBase.y, n);

  float NdI = max(dot(Nm, I), 1e-3);
  vec3 Hm = normalize(normalize(uLightPos - vWorld) + I);
  vec3 tfEnv = chromaGain(thinFilm(NdI, d, filmIOR, base), uFilmSaturation);
  vec3 tfSpec = chromaGain(thinFilm(max(dot(I, Hm), 0.0), d, filmIOR, base), uFilmSaturation);
  vec3 film = environment(reflect(-I, Nm)) * uEnvIntensity * tfEnv
            + sphereLightSpec(Nm, I, uMetalRoughness) * lightCol * tfSpec;

  // ================= layer B: sparkles + contour lines on a Principled BSDF
  vec4 vor = voronoiManhattan(vec3(uv * uVoronoiScale, 0.0));
  float sparkMask = rampLinear(vor.x / uStarSize, 0.1318, 0.3773);   // Color Ramp.001: 0 at cell centres
  float f1 = facing(normalMap(vor.yzw, Ng), I);
  vec3 sparkCol = rainbowRamp(ramp003(f1));             // Color Ramp.003 -> .002
  float fA = rampLinear(f1, 0.2091, 0.6909);            // Color Ramp.004

  float ca = cos(uLineAngle), sa = sin(uLineAngle);
  vec2 luv = mat2(ca, sa, -sa, ca) * uv * uLineStretch;  // Mapping.002 (rotate) -> .001 (scale)
  // extra warp so the contours curl into the closed loops of the pouch renders
  luv += 0.07 * vec2(perlin3(vec3(uv * 5.0, 7.3)), perlin3(vec3(uv * 5.0, 19.1)));
  // with a phone's tilt the swirl lines flow and merge with the viewing angle
  vec3 Ip = normalize(mix(I, vec3(uTilt * 1.6, 1.0), uHeld));
  float f2 = facing(normalMap(noiseColor(vec3(luv * uLineScale, 0.0)), Ng), Ip);
  float notch = ramp007(f2);

  // Noise Texture.001 has scale 0 in Blender: a constant tilted normal whose
  // facing only changes with view and curvature. uHueDrift adds a faint, slow
  // variation so flat page areas don't all share one hue.
  vec3 hueCol = uHueNormal + uHueDrift * (noiseColor(vec3(luv * 1.5, uTime * 0.03)) - 0.5);
  float f3 = facing(normalMap(clamp(hueCol, 0.0, 1.0), Ng), I);
  vec3 lineHue = rainbowRamp(ramp006(f3));              // Color Ramp.006 -> .005

  // pink <-> violet <-> periwinkle <-> green. Fixed to the page, so a swirl
  // keeps its colour while the light and tilt drift. The triangle wave plus
  // smoothstep dwells on the two ends, pink and green.
  float h = abs(fract(perlin3(vec3(uv * 2.2, 5.2)) * 1.3 + 0.25) * 2.0 - 1.0);
  h = smoothstep(0.12, 0.88, h) * 3.0;
  if (uHeld > 0.5) holoSwirl(h, notch, n, pagePx);
  vec3 swirlHue = mix(vec3(1.0, 0.12, 0.42), vec3(0.5, 0.14, 1.0), clamp(h, 0.0, 1.0));
  swirlHue = mix(swirlHue, vec3(0.18, 0.4, 1.0), clamp(h - 1.0, 0.0, 1.0));
  swirlHue = mix(swirlHue, vec3(0.08, 0.85, 0.34), clamp(h - 2.0, 0.0, 1.0));
  vec3 lines = mix(swirlHue, vec3(n), notch);            // Mix.003
  vec3 C = mix(mix(sparkCol, lines, sparkMask), lines, fA); // Mix -> Mix.002 = Base Color
  float em = mix(mix(0.5, 0.0, sparkMask), 0.0, fA);    // Mix.004 -> Mix.005
  vec3 emission = vec3(em * em) * uEmission;            // drives both Emission Color and Strength

  float NdIg = max(dot(Ng, I), 1e-3);
  vec3 F0 = mix(vec3(0.04), C, uPrincipledMetallic);
  vec3 F = F0 + (1.0 - F0) * pow(1.0 - NdIg, 5.0);
  vec3 Lg = normalize(uLightPos - vWorld);
  vec3 diffuse = C * (1.0 - uPrincipledMetallic) * (0.25 * uEnvIntensity + lightCol * max(dot(Ng, Lg), 0.0) / PI);
  vec3 sparkle = environment(reflect(-I, Ng)) * uEnvIntensity * F
               + sphereLightSpec(Ng, I, uPrincipledRoughness) * lightCol * F
               + diffuse + emission;

  // ================= Mix Shader.002
  vec3 col;
  if (uFinish < 0.5)      col = mix(film, sparkle, uLayerMix);
  else if (uFinish < 1.5) col = film;
  else                    col = sparkle;

  col = chromaGain(col, uSaturation);

  // Glossy studio reflections as seen on a gently curved pouch: big soft-edged
  // light and grey shapes that slide with the virtual tilt. The surface normal
  // (and so the ripple) is left alone.
  {
    vec2 p = mat2(0.87, 0.5, -0.5, 0.87) * uv * uGlossScale * vec2(0.7, 1.9) + uTilt * 0.9 * (1.0 - uHeld);
    p += 0.9 * vec2(perlin3(vec3(p * 0.8, 3.1 + uTime * 0.025)),
                    perlin3(vec3(p * 0.8, 11.7 - uTime * 0.02)));
    float field = perlin3(vec3(p, uSeed + uTime * 0.015));
    float bright = smoothstep(0.035, 0.06, field);
    float dark = smoothstep(-0.11, -0.14, field);
    float core = smoothstep(0.27, 0.3, field);          // grey island inside a highlight
    float shade = mix(1.0, 1.3, bright);
    shade = mix(shade, 0.8, dark);
    shade = mix(shade, 0.9, core);
    // hold the silver at a steady brightness so drift never turns it muddy
    float baseLum = max(dot(col, vec3(0.2126, 0.7152, 0.0722)), 0.05);
    col *= mix(1.0, uSilver / baseLum, min(uGloss, 1.0));
    col *= mix(1.0, shade, uGloss * (1.0 - 0.55 * uHeld));
    float edge = exp(-pow((field - 0.01) / 0.07, 2.0));
    vec3 tint = rainbowRamp(fract(field * 4.0 + p.x * 0.35));
    col *= mix(vec3(1.0), 0.45 + 0.75 * tint, edge * uGlossFringe);
    if (uHeld > 0.5) col = heldSheen(col, field);
  }

  // Lay the swirls and stars over the mix so the film can't dilute them. Hues
  // are normalised and kept below the AgX white rolloff so they stay saturated.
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

  // Debug views: 1 thickness, 2 bumped normal, 3 pattern base colour, 4 environment, 5 facing f1/f2/f3
  if (uDebugView == 1) col = vec3(d / 1000.0);
  else if (uDebugView == 2) col = Nm * 0.5 + 0.5;
  else if (uDebugView == 3) col = C;
  else if (uDebugView == 4) col = environment(reflect(-I, Nm));
  else if (uDebugView == 5) col = vec3(f1, f2, f3);

  gl_FragColor = vec4(col, cov);
  #include <tonemapping_fragment>
  if (uHasImage > 0.5) gl_FragColor.rgb = overImage(gl_FragColor.rgb, texture2D(uImage, vUv).rgb);
  gl_FragColor.rgb *= uAmount; // how much light an overlay adds
  #include <colorspace_fragment>
  if (uInk.a > 0.0 && -vWorld.y > uInkSpan.x && -vWorld.y < uInkSpan.y) gl_FragColor.rgb = uInk.rgb;
  // soften whatever a scroller is cutting off
  if (uFade.x > 0.0) gl_FragColor.a *= smoothstep(uClip.x, uClip.x + uFade.x, vWorld.x);
  if (uFade.y > 0.0) gl_FragColor.a *= smoothstep(uClip.z, uClip.z - uFade.y, vWorld.x);
}
`;
