export type GraphicQuality = "high" | "balanced" | "eco";

interface QualityPreset {
  pixelRatio: number;
  resolutionScale: number;
  pixelLimit: number;
  frameRate: number;
  octaves: number;
  starDensity: number;
}

export const qualityPresets = {
  high: {
    pixelRatio: 1.75,
    resolutionScale: 0.87,
    pixelLimit: 1_550_000,
    frameRate: 60,
    octaves: 5,
    starDensity: 1.15,
  },
  balanced: {
    pixelRatio: 1.35,
    resolutionScale: 0.70,
    pixelLimit: 800_000,
    frameRate: 48,
    octaves: 4,
    starDensity: 1,
  },
  eco: {
    pixelRatio: 1,
    resolutionScale: 0.53,
    pixelLimit: 380_000,
    frameRate: 30,
    octaves: 3,
    starDensity: 0.6,
  },
} as const satisfies Record<GraphicQuality, QualityPreset>;

export function getBufferSize(width: number, height: number, devicePixelRatio: number, quality: GraphicQuality) {
  const preset = qualityPresets[quality];
  const requestedScale = Math.min(devicePixelRatio, preset.pixelRatio) * preset.resolutionScale;
  const boundedScale = Math.min(requestedScale, Math.sqrt(preset.pixelLimit / (width * height)));

  return {
    width: Math.max(1, Math.floor(width * boundedScale)),
    height: Math.max(1, Math.floor(height * boundedScale)),
  };
}

const qualityOrder = ["eco", "balanced", "high"] as const;
const slowFrameThreshold = 25;
const fastFrameThreshold = 19;
const slowSampleLimit = 45;
const fastSampleLimit = 180;

export function createQualityGovernor(preference: GraphicQuality) {
  const ceiling = qualityOrder.indexOf(preference);
  let level = ceiling;
  let averageFrameMs = 1000 / 60;
  let slow = 0;
  let fast = 0;

  return {
    sample(frameTimeMs: number): GraphicQuality {
      if (!Number.isFinite(frameTimeMs) || frameTimeMs <= 0 || frameTimeMs > 250) {
        slow = 0;
        fast = 0;
        return qualityOrder[level] ?? preference;
      }

      averageFrameMs += (frameTimeMs - averageFrameMs) * 0.08;
      slow = averageFrameMs > slowFrameThreshold ? slow + 1 : 0;
      fast = averageFrameMs < fastFrameThreshold ? fast + 1 : 0;

      if (level > 0 && slow >= slowSampleLimit) {
        level -= 1;
        slow = 0;
      } else if (level < ceiling && fast >= fastSampleLimit) {
        level += 1;
        fast = 0;
      }

      return qualityOrder[level] ?? preference;
    },
  };
}
