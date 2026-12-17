import { describe, expect, it } from "vitest";
import { placeSatelliteExpansion } from "../../src/cosmic/satelliteGeometry";

describe("Espansione dei satelliti", () => {
  it("mantiene il diametro e il centro quando c'è spazio", () => {
    expect(placeSatelliteExpansion({
      anchor: { x: 417.6, y: 216 },
      stage: { width: 1440, height: 900 },
      reactor: { x: 720, y: 432, radius: 236.5 },
      neighbors: [{ x: 273.6, y: 477 }],
      desiredDiameter: 172,
    })).toEqual({ diameter: 172, offsetX: 0, offsetY: 0 });
  });

  it.each([390, 320])("separa la sfera dal Core e dal bordo a %d px anche durante la crescita", (width) => {
    const height = 844;
    const anchor = { x: width * 0.12, y: height * 0.49 };
    const reactor = { x: width * 0.5, y: height * 0.45, radius: width * 0.64 * 0.45 };
    const neighbors = [{ x: width * 0.23, y: height * 0.24 }, { x: width * 0.27, y: height * 0.74 }];
    const { diameter, offsetX, offsetY } = placeSatelliteExpansion({
      anchor, stage: { width, height }, reactor, neighbors, desiredDiameter: 124,
    });

    expect(diameter).toBeGreaterThanOrEqual(104);
    for (let step = 0; step <= 20; step += 1) {
      const progress = step / 20;
      const radius = 13 + (diameter / 2 - 13) * progress;
      const x = anchor.x + offsetX * progress;
      const y = anchor.y + offsetY * progress;
      expect(x - radius).toBeGreaterThanOrEqual(0);
      expect(x + radius).toBeLessThanOrEqual(width);
      expect(Math.hypot(x - reactor.x, y - reactor.y)).toBeGreaterThanOrEqual(reactor.radius + radius - 0.01);
      expect(neighbors.every((point) => Math.hypot(x - point.x, y - point.y) >= radius + 13)).toBe(true);
    }
  });
});
