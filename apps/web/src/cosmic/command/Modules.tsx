import { useState, type CSSProperties } from "react";
import { ArrowUpRight, Compass } from "lucide-react";
import type { AreaTaskStats } from "@the-plan/contracts";
import { useMissionData } from "../../missions/missionClient";
import { worldForArea, worldHref } from "../../worlds/registry";
import { Icon } from "../Icon";
import { sectors, sectorHref } from "../sectors";
import "./modules.css";

export default function Modules({areaStats}:{areaStats?:Record<string,AreaTaskStats>}) {
  const [index, select] = useState(0);
  const remote = useMissionData<Record<string,AreaTaskStats>>(areaStats ? null : "/areas/stats");
  const stats = areaStats ?? remote.data;
  const current = sectors[index]!;
  const world = worldForArea(current.id);
  const counts = stats?.[current.id];
  const href = world ? worldHref(world.id) : sectorHref(current);
  return <section className="orbit-map" style={{"--star":current.accent} as CSSProperties}>
    {remote.error && <p role="alert">{remote.error}</p>}
    <div className="orbit-map__scene" role="group" aria-label="Seleziona un mondo">
      <div className="orbit-map__field" aria-hidden="true"><i/><i/><i/></div>
      <div className="orbit-map__core" aria-hidden="true"><Icon name={current.icon} size={34}/></div>
      {sectors.map((sector,i)=>{
        const count=stats?.[sector.id]?.pendingTasks;
        const angle=i*Math.PI/3-Math.PI*2/3;
        return <button key={sector.id} data-sector={sector.id} aria-pressed={i===index}
          style={{"--tint":sector.accent,"--x":(50+Math.cos(angle)*34)+"%","--y":(50+Math.sin(angle)*39)+"%"} as CSSProperties}
          onClick={()=>select(i)}
          onKeyDown={e=>{
            if(!["ArrowUp","ArrowLeft","ArrowDown","ArrowRight"].includes(e.key))return;
            e.preventDefault();
            const next=(i+(["ArrowUp","ArrowLeft"].includes(e.key)?-1:1)+sectors.length)%sectors.length;
            select(next);
            e.currentTarget.parentElement?.querySelectorAll("button")[next]?.focus();
          }}>
          <i aria-hidden="true"><Icon name={sector.icon} size={18}/></i>
          <strong>{worldForArea(sector.id)?.codename.replace(/^THE /,"") ?? sector.title}</strong>
          <span>{count == null ? "—" : count===1 ? "1 attiva" : count+" attive"}</span>
        </button>;
      })}
    </div>
    <div className="orbit-map__launch">
      <div aria-live="polite">
        <strong>{current.title}</strong>
        <span>{!counts ? remote.error ? "Dati non disponibili" : "Caricamento…" : counts.pendingTasks+(counts.pendingTasks===1?" attiva · ":" attive · ")+counts.completedTasks+(counts.completedTasks===1?" completata":" completate")}</span>
      </div>
      <a href={href}>Apri {world?.codename ?? current.title} <ArrowUpRight size={15}/></a>
    </div>
    <footer><a href="#/tasks">Task Matrix</a><a href="#/strategy"><Compass size={16}/> Obiettivi e strategia <ArrowUpRight size={14}/></a></footer>
  </section>;
}
