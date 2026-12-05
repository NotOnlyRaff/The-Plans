import { WorldPage } from "../missions/worlds/WorldPage";
import type { Sector } from "./sectors";

export function SectorPage({ sector, route }: { sector: Sector; route: string }) {
  return <WorldPage key={sector.id} sector={sector} hash={route} />;
}
