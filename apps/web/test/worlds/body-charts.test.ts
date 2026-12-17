import { describe, expect, it } from "vitest";
import { niceTicks } from "../../src/worlds/body/rooms/charts";

describe("THE BODY · chart ticks", () => {
  it("covers the data range with round steps", () => {
    const ticks = niceTicks(56, 77.6);
    expect(ticks[0]).toBeLessThanOrEqual(56);
    expect(ticks.at(-1)).toBeGreaterThanOrEqual(77.6);
    expect(ticks).toEqual([50, 60, 70, 80]);
  });
  it("handles a single value and empty data without zero-filling", () => {
    expect(niceTicks(20, 20).length).toBeGreaterThan(1);
    expect(niceTicks(Infinity, -Infinity)).toEqual([0, 1]);
  });
});
