import { StrategicSurface, type StrategicSection } from "../../strategic/StrategicRoom";
import type { StrategicProjectionId, SystemProjectionId } from "./workspaceLayout";

const sections: Record<StrategicProjectionId, StrategicSection> = {
  horizon: "horizon", indicators: "indicators", seasons: "season", reviews: "review", scenarios: "scenarios", "decision-lab": "lab", economic: "economy",
};

/** The same strategic surfaces as the Strategic Room, hosted by the Window Manager. Data and editors are shared, never copied. */
export function StrategicProjection({ id, onOpen }: { id: StrategicProjectionId; onOpen: (id: SystemProjectionId) => void }) {
  return <div className="strat-room cc-strategy">
    <StrategicSurface section={sections[id]} onAnalyze={() => onOpen("scenarios")} />
  </div>;
}
