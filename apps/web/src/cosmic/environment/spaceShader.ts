export const vertexShader = `
attribute vec2 aPosition;
void main() {
  gl_Position = vec4(aPosition, 0.0, 1.0);
}
`;

export const fragmentShader = `
precision highp float;

uniform vec2 uResolution;
uniform vec2 uCamera;
uniform float uTime;
uniform float uOctaves;
uniform float uStarDensity;

mat2 turn(float angle) {
  float c = cos(angle);
  float s = sin(angle);
  return mat2(c, -s, s, c);
}

float hash(vec2 p) {
  vec3 h = fract(vec3(p.x, p.y, p.x) * vec3(0.1031, 0.1030, 0.0973));
  h += dot(h, h.yzx + 33.33);
  return fract((h.x + h.y) * h.z);
}

float noise(vec2 p) {
  vec2 cell = floor(p);
  vec2 t = fract(p);
  t *= t * (3.0 - 2.0 * t);
  return mix(
    mix(hash(cell), hash(cell + vec2(1.0, 0.0)), t.x),
    mix(hash(cell + vec2(0.0, 1.0)), hash(cell + vec2(1.0)), t.x),
    t.y
  );
}

float fBm(vec2 p, float octaves) {
  float sum = 0.0;
  float weight = 0.53;
  for (int i = 0; i < 5; i++) {
    if (float(i) >= octaves) break;
    sum += noise(p) * weight;
    p = turn(0.56) * p * 2.08 + 4.12;
    weight *= 0.48;
  }
  return sum;
}

// Two density samples reveal ridges and gaps inside each drifting ribbon.
vec2 cloud(vec2 p, float flow, float seed, vec2 extent, float octaves) {
  vec2 warp = vec2(
    noise(p * 4.3 + vec2(seed, flow * 0.31)),
    noise(p * 4.3 + vec2(flow * 0.18, seed + 8.2))
  ) - 0.5;
  p += warp * vec2(0.14, 0.23);
  float spine = sin(p.x * 4.4 + seed) * 0.082 + sin(p.x * 8.1 - seed) * 0.032;
  vec2 shape = vec2(p.x * extent.x, (p.y - spine) * extent.y);
  float envelope = exp(-dot(shape, shape) * 1.72);
  vec2 domain = p * vec2(6.6, 12.4) + warp * 1.8 + vec2(flow, -flow * 0.26);
  float smoke = fBm(domain + seed, octaves);
  float cavities = noise(p * vec2(7.1, 12.3) + vec2(seed, flow * -0.22));
  float folds = noise(domain * vec2(1.38, 1.02) + smoke * 2.4);
  float ridge = 1.0 - abs(folds * 2.0 - 1.0);
  float density = smoothstep(0.24, 0.68, smoke) * mix(0.18, 1.0, smoothstep(0.19, 0.54, cavities));
  return envelope * vec2(density, pow(ridge, 3.2) * density);
}

vec3 spiral(vec2 p, float radius, float inclination, float tilt, float t, float strength) {
  p = turn(tilt) * p / radius;
  p.y *= inclination;
  float r = length(p);
  if (r > 1.63) return vec3(0.0);

  float angle = atan(p.y, p.x);
  float rotation = t * 0.009 + 1.8;
  float turbulence = noise(p * 5.2 + vec2(t * 0.022, -t * 0.017));
  float pattern = cos(2.0 * (angle - rotation) - 5.45 * log(r + 0.21) + (turbulence - 0.5) * 0.66);
  float arms = pow(0.5 + 0.5 * pattern, 5.6);
  float halo = exp(-r * r * 2.5);
  float tail = (1.0 - smoothstep(0.76, 1.48, r)) * smoothstep(0.06, 0.24, r);
  float lane = (0.32 + 0.68 * noise(p * 14.2)) * (0.72 + 0.28 * turbulence);
  float knots = pow(noise(p * 62.0), 8.0) * 5.0;
  float thinDust = smoothstep(0.22, 0.46, noise(p * 10.1 + 3.48));
  float starlight = arms * tail * lane * thinDust;
  vec3 color = vec3(0.111, 0.150, 0.270) * halo * 0.29;
  color += mix(vec3(0.17, 0.218, 0.362), vec3(0.32, 0.370, 0.49), turbulence) * starlight * (0.73 + knots);
  color += vec3(0.46, 0.365, 0.28) * exp(-r * r * 66.0) * (0.74 + 0.23 * thinDust);
  color += vec3(0.33, 0.34, 0.48) * exp(-r * r * 15.0) * 0.18;
  return color * strength;
}

vec3 stars(vec2 p, float grid, float occupancy, float size, float life, float seed) {
  vec2 local = p * grid;
  vec2 cell = floor(local);
  float chance = hash(cell + seed);
  if (chance > occupancy * uStarDensity) return vec3(0.0);

  vec2 position = 0.16 + 0.68 * vec2(hash(cell + seed + 3.42), hash(cell + seed + 7.24));
  vec2 delta = fract(local) - position;
  float distance = length(delta);
  float amount = hash(cell + seed + 2.25);
  float radius = size * mix(0.52, 1.36, amount * amount);
  float aa = grid / uResolution.y * 0.69;
  float point = 1.0 - smoothstep(max(0.0, radius - aa), radius + aa, distance);
  float glow = (1.0 - smoothstep(radius, radius * 2.75, distance)) * life * 0.16;
  float affinity = hash(cell + seed + 9.18);
  float twinkle = 1.0 - life * (0.22 + 0.20 * sin(uTime * mix(0.16, 0.51, affinity) + amount * 49.0));
  vec3 hue = mix(vec3(0.58, 0.72, 0.92), vec3(0.86, 0.94, 1.0), amount);
  hue = mix(hue, vec3(1.0, 0.79, 0.58), smoothstep(0.86, 1.0, affinity));
  return hue * (point + glow) * mix(0.19, 0.82, amount * amount) * twinkle;
}

void main() {
  vec2 uv = gl_FragCoord.xy / uResolution;
  float aspect = uResolution.x / uResolution.y;
  float portrait = 1.0 - smoothstep(0.62, 1.15, aspect);
  vec2 projection = vec2(max(0.78, aspect), 1.0);
  vec2 plane = (uv - 0.5) * projection;
  vec2 camera = uCamera * vec2(-1.0, 1.0);
  float t = uTime;

  vec3 color = vec3(0.012, 0.022, 0.043);
  color += vec3(0.015, 0.016, 0.044) * exp(-length(plane + vec2(0.29, -0.10)) * 3.4);
  color += vec3(0.008, 0.025, 0.036) * exp(-length(plane - vec2(0.33, 0.11)) * 3.7);

  float clusters = noise(plane * 4.6 + 8.43);
  color += stars(plane + camera * 0.0007, 126.0, 0.023 + clusters * 0.039, 0.067, 0.0, 2.45) * 0.33;

  vec2 farCenter = mix(vec2(0.223, 0.723), vec2(0.237, 0.835), portrait);
  vec2 farGalaxy = (uv - farCenter) * projection + camera * 0.002 - vec2(t * 0.000045, 0.0);
  color += spiral(farGalaxy, mix(0.186, 0.107, portrait), 2.06, -0.62, t, 0.72);

  vec2 smallCenter = mix(vec2(0.815, 0.264), vec2(0.80, 0.218), portrait);
  vec2 smallGalaxy = (uv - smallCenter) * projection + camera * 0.0012;
  vec2 disc = turn(1.06) * smallGalaxy / mix(0.084, 0.063, portrait);
  disc.y *= 2.20;
  float discRadius = length(disc);
  float wake = noise(disc * 5.2 + vec2(t * 0.010, 2.1));
  float dustLane = mix(0.45, 1.0, smoothstep(0.045, 0.22, abs(disc.y + (wake - 0.5) * 0.25)));
  float oldStars = exp(-discRadius * discRadius * 3.2) * (0.47 + wake * 0.53) * dustLane;
  float spheroid = exp(-discRadius * discRadius * 27.0);
  color += vec3(0.19, 0.22, 0.38) * oldStars * 0.55;
  color += vec3(0.35, 0.28, 0.29) * spheroid * 0.38;

  vec2 cloudPlane = plane + camera * 0.006;
  vec2 blue = cloud(turn(0.42) * (cloudPlane + vec2(0.031, -0.106)), t * 0.026, 4.3, vec2(1.15, 2.83), uOctaves);
  vec2 violet = cloud(turn(-0.74) * (cloudPlane - vec2(mix(0.38, 0.15, portrait), -0.229)), -t * 0.019, 6.7, vec2(2.16, 4.53), max(2.0, uOctaves - 1.0));
  vec2 veil = cloud(turn(0.18) * (cloudPlane + vec2(mix(0.31, 0.10, portrait), 0.27)), t * 0.014, 1.48, vec2(1.40, 4.4), max(2.0, uOctaves - 1.0));
  color *= 1.0 - violet.x * 0.26;
  color += blue.x * vec3(0.035, 0.121, 0.172) + blue.y * vec3(0.023, 0.078, 0.103);
  color += violet.x * vec3(0.096, 0.047, 0.182) + violet.y * vec3(0.074, 0.026, 0.104);
  color += veil.x * vec3(0.038, 0.041, 0.089) + veil.y * vec3(0.011, 0.027, 0.045);

  vec2 reactor = (uv - vec2(0.50, mix(0.52, 0.55, portrait))) * projection;
  float light = exp(-dot(reactor, reactor) * 8.0) * (0.92 + 0.08 * sin(t * 0.24));
  color += vec3(0.009, 0.032, 0.051) * light;

  vec3 dust = stars(plane + camera * 0.009 + vec2(t * 0.00014, -t * 0.00010), 95.0, 0.015 + (blue.x + veil.x + violet.x) * 0.034, 0.046, 0.39, 18.37);
  color += dust * (0.11 + light * 0.16) * vec3(0.65, 0.91, 1.0);
  color += stars(plane + camera * 0.017, 53.0, 0.024, 0.074, 0.64, 51.27) * 0.54;
  color += stars(plane + camera * 0.032 + vec2(t * -0.00019, t * 0.00027), 10.5, 0.135, 0.026, 1.0, 83.22) * 0.89;

  gl_FragColor = vec4(color, 1.0);
}
`;
