import { useState } from "react";
import type { GraphicQuality } from "./environment/quality";

const storageKey = "the-plan.graphics-quality";

function isGraphicQuality(value: string | null): value is GraphicQuality {
  return value === "high" || value === "balanced" || value === "eco";
}

function readQuality(): GraphicQuality {
  try {
    const saved = window.localStorage.getItem(storageKey);
    if (isGraphicQuality(saved)) return saved;
  } catch {
    // Graphics preferences still work for the current page.
  }
  return "balanced";
}

export function useGraphicsQuality() {
  const [quality, setQuality] = useState(readQuality);

  function applyQuality(value: string) {
    if (!isGraphicQuality(value)) return;
    setQuality(value);
    try {
      window.localStorage.setItem(storageKey, value);
    } catch {
      // Private or sandboxed storage may be unavailable.
    }
  }

  return { quality, applyQuality };
}

export function GraphicsQuality({ quality, onChange }: {
  quality: GraphicQuality;
  onChange: (quality: string) => void;
}) {
  return (
    <label className="graphics-quality">
      <span className="sr-only">Qualità grafica</span>
      <select value={quality} onChange={(event) => onChange(event.currentTarget.value)}>
        <option value="high">High</option>
        <option value="balanced">Balanced</option>
        <option value="eco">Eco</option>
      </select>
    </label>
  );
}
