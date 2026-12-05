import { getBufferSize, qualityPresets } from "./quality";
import type { GraphicQuality } from "./quality";

type Color = readonly [red: number, green: number, blue: number];

function hash(x: number, y: number) {
  const seed = Math.imul(x, 374_761_393) + Math.imul(y, 668_265_263);
  const mixed = Math.imul(seed ^ (seed >>> 13), 1_274_126_177);
  return ((mixed ^ (mixed >>> 16)) >>> 0) / 4_294_967_296;
}

function smooth(from: number, to: number, value: number) {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

function noise(x: number, y: number) {
  const left = Math.floor(x);
  const top = Math.floor(y);
  const u = smooth(0, 1, x - left);
  const v = smooth(0, 1, y - top);
  const upper = hash(left, top) * (1 - u) + hash(left + 1, top) * u;
  const lower = hash(left, top + 1) * (1 - u) + hash(left + 1, top + 1) * u;
  return upper * (1 - v) + lower * v;
}

function fractal(x: number, y: number, octaves: number) {
  let value = 0;
  let amplitude = 0.53;
  for (let octave = 0; octave < octaves; octave += 1) {
    value += noise(x, y) * amplitude;
    const previousX = x;
    x = x * 1.63 - y * 1.4 + 10;
    y = previousX * 1.4 + y * 1.63 + 13;
    amplitude *= 0.48;
  }
  return value;
}

interface Galaxy {
  x: number;
  y: number;
  radius: number;
  squash: number;
  angle: number;
  brightness: number;
  pitch: number;
}

function galaxyLight(galaxy: Galaxy, u: number, v: number, aspect: number) {
  const x = (u - galaxy.x) * aspect;
  const y = v - galaxy.y;
  const cosine = Math.cos(galaxy.angle);
  const sine = Math.sin(galaxy.angle);
  const major = (x * cosine + y * sine) / galaxy.radius;
  const minor = (-x * sine + y * cosine) / (galaxy.radius * galaxy.squash);
  const radius = Math.hypot(major, minor);

  if (radius > 1.45) return [0, 0] as const;
  const cut = 1 - smooth(0.76, 1.45, radius);
  const angle = Math.atan2(minor, major) - Math.log(radius + 0.055) * galaxy.pitch;
  const grain = noise(major * 23 + 43, minor * 23 + 62);
  const arms = (0.5 + 0.5 * Math.cos(angle * 2)) ** 4;
  const disc = Math.exp(-radius * 3.2);
  const core = Math.exp(-radius * 11.5);
  return [
    cut * (0.27 * disc + arms * disc * (0.49 + grain * 0.68)) * galaxy.brightness,
    core * galaxy.brightness,
  ] as const;
}

function cloudLight(u: number, v: number, octaves: number) {
  const drift = noise(u * 3.4 + 21, v * 3.4 + 8) - 0.5;
  const material = fractal(u * 8 + drift * 2.4 + 4, v * 10 + drift * 1.3, octaves);
  const primaryY = 0.67 - u * 0.36 + drift * 0.18 + Math.sin(u * 8.4) * 0.054;
  const mainDistance = (v - primaryY) / (0.10 + material * 0.15);
  const gas = Math.exp(-mainDistance * mainDistance - ((u - 0.51) / 0.69) ** 4);
  const fold = fractal(u * 15 + material * 3, v * 23 - material * 1.2 + 11, octaves);
  const filament = (1 - Math.abs(fold - 0.49) * 2) ** 5;
  const primary = gas * smooth(0.27, 0.67, material) * (0.55 + filament * 0.74);

  const violetX = (u - 0.77) / 0.32;
  const violetY = (v - 0.71 + (u - 0.77) * 0.27 + drift * 0.24) / 0.17;
  const violetNoise = fractal(u * 11 + drift * 2 + 32, v * 14 + 5, octaves);
  const violet = Math.exp(-(violetX * violetX + violetY * violetY)) * smooth(0.20, 0.71, violetNoise);

  const hazeY = (v - 0.38 - u * 0.21 + material * 0.16) / 0.28;
  const haze = Math.exp(-hazeY * hazeY - ((u - 0.5) / 0.82) ** 4) * smooth(0.33, 0.74, fold);
  return [primary, violet, haze] as const;
}

function paintSpace(context: CanvasRenderingContext2D, width: number, height: number, quality: GraphicQuality, galaxies: readonly Galaxy[]) {
  const aspect = width / height;
  const sampleWidth = Math.max(1, Math.min(420, Math.round(width * 0.48)));
  const sampleHeight = Math.max(1, Math.round(sampleWidth / aspect));
  const layer = document.createElement("canvas");
  layer.width = sampleWidth;
  layer.height = sampleHeight;
  const raster = layer.getContext("2d");
  if (!raster) return;

  const image = raster.createImageData(sampleWidth, sampleHeight);
  const cloudOctaves = qualityPresets[quality].octaves;
  for (let row = 0; row < sampleHeight; row += 1) {
    const v = (row + 0.5) / sampleHeight;
    for (let column = 0; column < sampleWidth; column += 1) {
      const u = (column + 0.5) / sampleWidth;
      const [primary, violet, haze] = cloudLight(u, v, cloudOctaves);
      const coreX = (u - 0.5) * Math.max(aspect, 0.9);
      const coreY = v - 0.48;
      const reactorLight = Math.exp(-(coreX * coreX * 16 + coreY * coreY * 26));
      const lens = Math.hypot((u - 0.5) / 0.61, (v - 0.49) / 0.65);
      const light = 1 - 0.85 * smooth(0.47, 1.12, lens);
      let red = 3 + primary * 16 + violet * 39 + haze * 13 + reactorLight * 3;
      let green = 7 + primary * 48 + violet * 22 + haze * 22 + reactorLight * 12;
      let blue = 17 + primary * 66 + violet * 70 + haze * 46 + reactorLight * 19;

      for (const galaxy of galaxies) {
        const [disc, core] = galaxyLight(galaxy, u, v, aspect);
        red += disc * 61 + core * 154;
        green += disc * 83 + core * 139;
        blue += disc * 120 + core * 124;
      }

      const index = (row * sampleWidth + column) * 4;
      image.data[index] = red * light;
      image.data[index + 1] = green * light;
      image.data[index + 2] = blue * light;
      image.data[index + 3] = 255;
    }
  }

  raster.putImageData(image, 0, 0);
  context.drawImage(layer, 0, 0, width, height);
}

function shine(context: CanvasRenderingContext2D, x: number, y: number, size: number, alpha: number, color: Color) {
  const rgb = color.join(" ");
  context.fillStyle = `rgb(${rgb} / ${alpha})`;
  context.fillRect(x - size / 2, y - size / 2, size, size);
  if (size < 1.4) return;

  const radius = size * 4.3;
  const gradient = context.createRadialGradient(x, y, 0, x, y, radius);
  gradient.addColorStop(0, `rgb(${rgb} / ${alpha * 0.28})`);
  gradient.addColorStop(1, `rgb(${rgb} / 0)`);
  context.fillStyle = gradient;
  context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

function paintStars(context: CanvasRenderingContext2D, width: number, height: number, density: number) {
  const count = Math.round(density * Math.min(1450, Math.max(460, width * height / 1080)));
  const cool = [166, 204, 242] as const;
  const warm = [247, 214, 160] as const;

  for (let index = 0; index < count; index += 1) {
    const u = hash(index, 71);
    const v = hash(index, 79);
    const distance = Math.hypot((u - 0.5) / 0.72, (v - 0.5) / 0.76);
    const energy = hash(index, 33) ** 2.8;
    const distant = index > count * 0.14;
    const near = index < count * 0.014;
    const size = distant ? 0.26 + energy * 0.72 : near ? 1 + energy * 1.3 : 0.55 + energy * 0.95;
    const cyan = near && Math.hypot(u - 0.5, v - 0.48) < 0.27;
    shine(context, u * width, v * height, size, (0.11 + energy * 0.63) * (1 - distance * 0.57),
      cyan ? [159, 228, 246] : hash(index, 77) < 0.12 ? warm : cool);
  }

  for (let index = 0; index < Math.round(265 * density); index += 1) {
    const u = hash(index, 126);
    const v = 0.69 - u * 0.36 + (hash(index, 127) - 0.5) * 0.22;
    if (hash(Math.floor(u * 11), Math.floor(v * 9)) < 0.34) continue;
    shine(context, u * width, v * height, 0.44 + hash(index, 129) * 0.5, 0.09, cool);
  }
}

function paintClusters(context: CanvasRenderingContext2D, width: number, height: number, galaxy: Galaxy, density: number) {
  const cosine = Math.cos(galaxy.angle);
  const sine = Math.sin(galaxy.angle);
  const count = Math.round(195 * density * galaxy.brightness);
  for (let index = 0; index < count; index += 1) {
    const radius = 0.12 + hash(index, 56) * 0.91;
    const arm = (index % 2) * Math.PI + Math.log(radius + 0.055) * galaxy.pitch;
    const angle = arm + (hash(index, 59) - 0.5) * 0.62;
    const major = radius * Math.cos(angle) * galaxy.radius * height;
    const minor = radius * Math.sin(angle) * galaxy.radius * galaxy.squash * height;
    const x = galaxy.x * width + major * cosine - minor * sine;
    const y = galaxy.y * height + major * sine + minor * cosine;
    shine(context, x, y, 0.38 + hash(index, 61) * 0.59, galaxy.brightness * (1 - radius * 0.68) * 0.37, [178, 200, 247]);
  }
}

export function drawFallback(canvas: HTMLCanvasElement, quality: GraphicQuality) {
  const { width, height } = canvas.getBoundingClientRect();
  if (width <= 0 || height <= 0) return;

  const context = canvas.getContext("2d", { alpha: false });
  if (!context) return;

  const size = getBufferSize(width, height, window.devicePixelRatio || 1, quality);
  canvas.width = size.width;
  canvas.height = size.height;
  context.setTransform(size.width / width, 0, 0, size.height / height, 0, 0);
  context.fillStyle = "#030711";
  context.fillRect(0, 0, width, height);

  const compact = width < 670;
  const galaxies: readonly Galaxy[] = [
    { x: 0.22, y: compact ? 0.19 : 0.25, radius: compact ? 0.155 : 0.22, squash: 0.46, angle: -0.36, brightness: 0.92, pitch: 1.57 },
    { x: compact ? 0.77 : 0.82, y: 0.76, radius: compact ? 0.08 : 0.13, squash: 0.31, angle: 0.45, brightness: 0.5, pitch: -1.32 },
  ];

  paintSpace(context, width, height, quality, galaxies);
  const { starDensity } = qualityPresets[quality];
  paintStars(context, width, height, starDensity);
  for (const galaxy of galaxies) paintClusters(context, width, height, galaxy, starDensity);
}
