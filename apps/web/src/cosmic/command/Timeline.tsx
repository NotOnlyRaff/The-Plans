import { useState } from "react";
import { ArrowUpRight, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import type { CalendarRange, TaskSummary } from "@the-plan/contracts";
import { useMissionData, usePagedMissions } from "../../missions/missionClient";
import { TemporalEditor, type CalendarItem, type CalendarSelection } from "../../temporal/TemporalEditor";
import { onDay } from "../../temporal/CalendarViews";
import { calendarItems } from "../../temporal/calendarItems";
import { clock, monday, plusDay, printDay, romeDate } from "../../temporal/dates";
import "../../temporal/calendar.css";
import "./timeline.css";

const kinds = { deadline:"Scadenza", block:"Blocco", event:"Evento", occurrence:"Ricorrenza" };
function time(item: CalendarItem, date: string) {
  if (!item.start) return item.record?.allDay ? "Tutto il giorno" : kinds[item.kind];
  if (item.date < date) return "In corso";
  return clock(item.start) + (item.end ? " – " + clock(item.end) : "");
}

export default function Timeline({onOpenMission}:{onOpenMission:(id:string)=>void}) {
  const [day, setDay] = useState(() => romeDate());
  const [week, setWeek] = useState(false);
  const [selection, select] = useState<CalendarSelection>();
  const [query, search] = useState("");
  const first = week ? monday(day) : day;
  const span = week ? 7 : 1;
  const calendar = useMissionData<CalendarRange>("/calendar?from="+first+"&to="+plusDay(first,span));
  const backlog = usePagedMissions<TaskSummary>("/tasks?active=true&order=importanza&planning=unscheduled");
  const items = calendarItems(calendar.data).filter(i=>i.status?.toLowerCase()!=="cancelled")
    .sort((a,b)=>(a.start ?? (a.kind==="deadline"?"ZZ":"")).localeCompare(b.start ?? (b.kind==="deadline"?"ZZ":"")));
  const conflicts = new Set(calendar.data?.conflicts.flatMap(c=>[c.first,c.second]));
  const results = backlog.data?.filter(t=>t.title.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  function plan(task:TaskSummary) {
    select({date:day,item:{key:"",title:task.title,kind:"block",date:day,version:0,taskId:task.id}});
  }
  return <section className="cc-time">
    <nav aria-label="Intervallo">
      <button aria-pressed={!week && day===romeDate()} onClick={()=>{setDay(romeDate());setWeek(false);}}>Oggi</button>
      <button aria-pressed={week} onClick={()=>setWeek(true)}>Settimana</button>
      <a href={"#/calendar?date="+day+"&view="+(week?"week":"day")}>Calendario <ArrowUpRight size={14}/></a>
    </nav>
    <div className="cc-time__date">
      <button aria-label="Periodo precedente" onClick={()=>setDay(plusDay(day,-span))}><ChevronLeft size={17}/></button>
      <strong>{week ? printDay(first)+" – "+printDay(plusDay(first,6)) : printDay(day)}</strong>
      <button aria-label="Periodo successivo" onClick={()=>setDay(plusDay(day,span))}><ChevronRight size={17}/></button>
      <button aria-label="Nuovo impegno" onClick={()=>select({date:day})}><Plus size={19}/></button>
    </div>
    {calendar.error ? <p role="alert">{calendar.error}</p> : !calendar.data ? <p role="status">Caricamento…</p> :
      Array.from({length:span},(_,i)=>{
        const date=plusDay(first,i);
        const entries=items.filter(item=>onDay(item,date));
        return <section key={date}>
          {week && <button className="cc-time__day" onClick={()=>{setDay(date);setWeek(false);}}>{new Date(date+"T12:00Z").toLocaleDateString("it-IT",{weekday:"long",day:"numeric",month:"long",timeZone:"UTC"})}</button>}
          {!entries.length && <p>Nessun impegno</p>}
          {entries.map(item=>{
            const edit=()=>select({date:item.date,item});
            const label=time(item,date);
            const done=item.status?.toLowerCase()==="completed";
            return <div key={item.key} className="cc-time__row" data-kind={item.kind} data-task={item.taskId}>
              <button onClick={edit} aria-label={"Dettaglio "+kinds[item.kind]+" · "+label}>{label}</button>
              <button onClick={()=>item.taskId ? onOpenMission(item.taskId) : edit()}>
                <small>{label!==kinds[item.kind] ? kinds[item.kind] : ""}{done && " ✓ Completato"}{conflicts.has(item.key) && " · Sovrapposizione"}</small>
                {item.title}
              </button>
            </div>;
          })}
        </section>;
      })}
    <div className="cc-time__backlog">
      <h3>Da pianificare {backlog.data && <span>{backlog.data.length}</span>}</h3>
      {(query || (backlog.data?.length ?? 0)>6) && <input aria-label="Cerca da pianificare" type="search" placeholder="Cerca missione" value={query} onChange={e=>search(e.target.value)}/>}
    </div>
    {backlog.error ? <p role="alert">{backlog.error}</p> : !results ? <p role="status">Caricamento…</p> : !results.length && <p>{query ? "Nessun risultato" : "Nessuna missione da pianificare"}</p>}
    {results?.map(t=><div key={t.id} className="cc-time__task" data-task={t.id}>
      <button onClick={()=>onOpenMission(t.id)}>{t.title}
        <small>{t.dueOn ? "Scade il "+printDay(t.dueOn) : t.dueAt ? "Scade il "+printDay(romeDate(new Date(t.dueAt)))+" · "+clock(t.dueAt) : "Senza data"}</small>
      </button>
      <button onClick={()=>plan(t)}>Pianifica</button>
    </div>)}
    {selection && <TemporalEditor selection={selection} onClose={()=>select(undefined)} onOpenMission={onOpenMission}/>}
  </section>;
}
