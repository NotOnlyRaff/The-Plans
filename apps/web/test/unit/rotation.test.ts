import { describe, expect, it } from "vitest";
import { principles } from "../../src/cosmic/principles";
import { createRotation, currentQuoteId, nextQuote, previousQuote, shuffleCycle } from "../../src/cosmic/rotation";

describe("Rotazione dei principi", () => {
  it("mostra ogni frase una sola volta nel ciclo e cambia frase al rinnovo", () => {
    const ids = ["uno", "due", "tre", "quattro"];
    const firstCycle = shuffleCycle(ids, () => 0.999);
    const secondCycle = ["quattro", "uno", "tre", "due"];
    let rotation = createRotation(firstCycle);
    const seen: (string | undefined)[] = [];

    for (let draw = 0; draw < ids.length * 2; draw += 1) {
      seen.push(currentQuoteId(rotation));
      rotation = nextQuote(rotation, secondCycle);
    }

    expect(new Set(seen.slice(0, 4))).toEqual(new Set(ids));
    expect(new Set(seen.slice(4, 8))).toEqual(new Set(ids));
    expect(seen[3]).not.toEqual(seen[4]);
  });

  it("consente di ripercorrere la cronologia prima di attingere alle frasi rimanenti", () => {
    const order = ["a", "b", "c"];
    const first = createRotation(order, "b");
    const second = nextQuote(first, order);

    expect(currentQuoteId(first)).toBe("b");
    expect(currentQuoteId(previousQuote(second))).toBe("b");
    expect(nextQuote(previousQuote(second), order)).toEqual(second);
    expect(currentQuoteId(nextQuote(second, order))).toBe("c");
  });

  it("gestisce una raccolta vuota o con una sola frase", () => {
    const empty = createRotation([]);
    const single = createRotation(["a"]);

    expect(currentQuoteId(nextQuote(empty, []))).toBeUndefined();
    expect(nextQuote(single, ["a"])).toBe(single);
    expect(previousQuote(single)).toBe(single);
  });

  it("preferisce un tema diverso tra gli estratti rimanenti del ciclo", () => {
    const order = ["a", "b", "c", "d"];
    const themes = new Map([["a", "primo"], ["b", "primo"], ["c", "secondo"], ["d", "secondo"]]);
    let rotation = createRotation(order);
    const drawn = [currentQuoteId(rotation)];
    for (let index = 1; index < order.length; index += 1) {
      rotation = nextQuote(rotation, order, themes);
      drawn.push(currentQuoteId(rotation));
    }

    expect(drawn).toEqual(["a", "c", "b", "d"]);
  });

  it("usa soltanto estratti letterali presenti nel testo integrale", () => {
    for (const principle of principles) {
      for (const excerpt of principle.excerpts) {
        expect(principle.text).toContain(excerpt.text);
      }
    }
  });
});
