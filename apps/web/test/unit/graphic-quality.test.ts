import { describe, expect, it } from "vitest";
import { createQualityGovernor, getBufferSize, qualityPresets } from "../../src/cosmic/environment/quality";

describe("Qualità grafica", () => {
  it("limita DPR e pixel su un display ad alta densità", () => {
    const high = getBufferSize(3840, 2160, 3, "high");
    const balanced = getBufferSize(3840, 2160, 3, "balanced");
    const eco = getBufferSize(3840, 2160, 3, "eco");

    expect(high.width * high.height).toBeLessThanOrEqual(qualityPresets.high.pixelLimit);
    expect(balanced.width * balanced.height).toBeLessThanOrEqual(qualityPresets.balanced.pixelLimit);
    expect(eco.width * eco.height).toBeLessThanOrEqual(qualityPresets.eco.pixelLimit);
    expect(high.width).toBeGreaterThan(balanced.width);
    expect(balanced.width).toBeGreaterThan(eco.width);
    expect(balanced.width / balanced.height).toBeCloseTo(3840 / 2160, 2);
  });

  it("riduce la qualità solo dopo rallentamenti persistenti", () => {
    const quality = createQualityGovernor("high");
    for (let frame = 0; frame < 20; frame += 1) quality.sample(16.7);
    expect(quality.sample(86)).toBe("high");
    for (let frame = 0; frame < 55; frame += 1) quality.sample(32);
    expect(quality.sample(32)).toBe("balanced");
    for (let frame = 0; frame < 50; frame += 1) quality.sample(32);
    expect(quality.sample(32)).toBe("eco");
  });

  it("risale lentamente fino alla preferenza e ignora le pause della scheda", () => {
    const quality = createQualityGovernor("balanced");
    for (let frame = 0; frame < 40; frame += 1) quality.sample(35);
    expect(quality.sample(900)).toBe("balanced");
    for (let frame = 0; frame < 50; frame += 1) quality.sample(35);
    expect(quality.sample(35)).toBe("eco");
    for (let frame = 0; frame < 130; frame += 1) quality.sample(16.7);
    expect(quality.sample(16.7)).toBe("eco");
    for (let frame = 0; frame < 300; frame += 1) quality.sample(16.7);
    expect(quality.sample(16.7)).toBe("balanced");
  });
});
