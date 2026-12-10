export default `// Thin-film colour table: x = thickness * cos(angle in film), 0..2500 nm;
// y = film noise n (which sets IOR and metal reflectance).
void main() {
  float n = vUv.y;
  vec3 c = thinFilm(1.0, vUv.x * 2500.0, mix(uFilmIOR.x, uFilmIOR.y, n), mix(uMetalBase.x, uMetalBase.y, n));
  gl_FragColor = vec4(chromaGain(c, uFilmSaturation), 1.0);
}
`;
