import {useEffect,useRef,useState,type CSSProperties,type DragEvent} from "react";
import type {CalendarRange,TaskSummary,TimePreferences} from "@the-plan/contracts";
import {useMissionData} from "../missions/missionClient";
import {sectors} from "../cosmic/sectors";
import {clock,isCivilDate,monday,plusDay,romeDate} from "./dates";
import {TemporalEditor,type CalendarItem,type CalendarSelection} from "./TemporalEditor";
import {CalendarViews,type CalendarView} from "./CalendarViews";
import {PlanningTools} from "./PlanningTools";
import {leaveEditor} from "../missions/draftGuard";
import {replaceRoute} from "../missions/useGuardedRoute";
import {readCalendarOptions,saveCalendarOptions} from "./calendarContext";
import "./calendar.css";
export type TemporalCommand="day"|"week"|"month"|"backlog"|"conflicts"|"plan";
export const temporalCommandEvent="the-plan:temporal-command";
export function Calendar({taskId,areaId:fixedArea,onOpenMission,compact=false}:{taskId?:string;areaId?:string;onOpenMission?:(id:string)=>void;compact?:boolean}){
 const scope=useRef<HTMLElement>(null);
 const page=location.hash.startsWith("#/calendar");
 const memoryKey=(page?"page":"workspace")+":"+(taskId??fixedArea??"all");
 const saved=readCalendarOptions(memoryKey);
 const params=new URLSearchParams(location.hash.split("?")[1]);
 if(!isCivilDate(params.get("date")))params.delete("date");
 const [localDay,setDay]=useState(params.get("date")??saved.day??romeDate());
 const day=page?(params.get("date")??saved.day??localDay):localDay;
 const [localView,setView]=useState<CalendarView>(()=>["day","week","month","agenda"].includes(params.get("view")??"")?params.get("view") as CalendarView:(compact||innerWidth<600)&&saved.view!=="day"?"agenda":saved.view??"week");
 const view=page&&["day","week","month","agenda"].includes(params.get("view")??"")?params.get("view") as CalendarView:localView;
 const [localArea,setArea]=useState(fixedArea??params.get("area")??saved.area??"");
 const area=fixedArea??(page?(params.get("area")??saved.area??""):localArea);
 const [alternative,setAlternative]=useState<{id:string;title:string}>();
 const [selection,setSelection]=useState<CalendarSelection|null>(null);
 const [query,setQuery]=useState(params.get("q")??saved.query??"");
 const [offset,setOffset]=useState(params.has("q")?0:saved.offset??0);
 const [showBacklog,setBacklog]=useState(saved.showBacklog??false);
 const [onlyConflicts,setConflicts]=useState(saved.onlyConflicts??false);
 useEffect(()=>{saveCalendarOptions(memoryKey,{day,view,area,query,offset,showBacklog,onlyConflicts});},[memoryKey,day,view,area,query,offset,showBacklog,onlyConflicts]);
 const start=view==="week"?monday(day):view==="month"?monday(day.slice(0,7)+"-01"):day;
 const end=plusDay(start,view==="month"?42:view==="week"?7:view==="agenda"?14:1);
 const days=Array.from({length:view==="month"?42:view==="week"?7:view==="agenda"?14:1},(_,i)=>plusDay(start,i));
 const calendar=useMissionData<CalendarRange>("/calendar?"+new URLSearchParams({from:start,to:end,...(area?{areaId:area}:{}),...(taskId?{taskId}:{})}));
 const routine=useMissionData<TimePreferences>(!taskId?"/time-preferences?"+new URLSearchParams({from:start,to:end}):null);
 const tasks=useMissionData<TaskSummary[]>(showBacklog?"/tasks?"+new URLSearchParams({q:query,limit:"25",offset:String(offset),planning:"unscheduled",...(area?{areaId:area}:{})}):null);
 useEffect(()=>{
  if(taskId)return;
  const command=(event:Event)=>{
   // The window manager opens/focuses the same module first. No command mutates data.
   if(event.target!==window)return;
   const value=(event as CustomEvent<TemporalCommand>).detail;
   if(["day","week","month"].includes(value)){setDay(romeDate());setView(value as CalendarView);}
   else if(value==="backlog")setBacklog(true);
   else if(value==="conflicts")setConflicts(true);
   else if(value==="plan")setSelection({date:romeDate(),item:{key:"",title:"Pianifica missione",kind:"block",date:romeDate(),version:0}});
  };
  window.addEventListener(temporalCommandEvent,command);return ()=>window.removeEventListener(temporalCommandEvent,command);
 },[taskId]);
 function navigate(date:string,nextView=view,nextArea=area){
  if(location.hash.startsWith("#/calendar")){void leaveEditor(()=>replaceRoute("#/calendar?"+new URLSearchParams({date,view:nextView,area:nextArea,...(taskId?{task:taskId}:{})})));return;}
  setDay(date);setView(nextView);setArea(nextArea);
 }
 function step(direction:number){
  if(view!=="month")return navigate(plusDay(day,direction*(view==="week"?7:1)));
  const d=new Date(day.slice(0,7)+"-01T12:00Z");d.setUTCMonth(d.getUTCMonth()+direction);navigate(d.toISOString().slice(0,10));
 }
 const items:CalendarItem[]=[
  ...(calendar.data?.blocks.map(b=>({key:b.id,title:b.taskTitle,kind:"block" as const,date:b.date??romeDate(new Date(b.startsAt!)),start:b.startsAt,end:b.endsAt,taskId:b.taskId,areaId:b.areaId,version:b.version,status:b.status,record:b}))??[]),
  ...(calendar.data?.events.map(e=>({key:e.id,title:e.title,kind:"event" as const,date:e.date??romeDate(new Date(e.startsAt!)),start:e.startsAt,end:e.endsAt,taskId:e.taskId,areaId:e.areaId,version:e.version,status:e.status,record:e}))??[]),
  ...(calendar.data?.occurrences.filter(o=>!calendar.data?.blocks.some(b=>b.taskId===o.taskId&&b.occurrenceKey===o.key)).map(o=>({key:o.taskId+":"+o.key,title:o.taskTitle,kind:"occurrence" as const,date:o.scheduledDate??o.windowStart!,start:o.scheduledAt,end:o.scheduledAt&&o.estimatedMinutes?new Date(Date.parse(o.scheduledAt)+o.estimatedMinutes*60000).toISOString():null,taskId:o.taskId,areaId:o.areaId,version:o.version,status:o.status,occurrenceKey:o.key,windowStart:o.windowStart,windowEnd:o.windowEnd}))??[]),
  ...(calendar.data?.deadlines.map(t=>({key:"due:"+t.id,title:t.title,kind:"deadline" as const,date:t.dueOn??romeDate(new Date(t.dueAt!)),start:t.dueAt,taskId:t.id,areaId:t.areaId,version:0,status:t.status}))??[]),
 ];
 const conflictIds=new Set(calendar.data?.conflicts.flatMap(c=>[c.first,c.second]));
 function drop(event:DragEvent,date:string,hour?:number,instant?:string){
  event.preventDefault();
  const item=items.find(i=>i.key===event.dataTransfer.getData("text/plan-item"));
  const id=event.dataTransfer.getData("text/plan-task");
  if(item?.record?.flexibility==="FIXED"&&!window.confirm("Questo impegno è fisso. Vuoi modificarne manualmente l’orario?"))return;
  if(item){
   setSelection({date,hour,instant,item});
  }else if(id)setSelection({date,hour,instant,item:{key:"",title:"Pianifica missione",taskId:id,date,kind:"block",version:0}});
 }
 function card(item:CalendarItem){
  const accent=sectors.find(s=>s.id===item.areaId)?.accent??"#85dbe9";
  return <button key={item.key} draggable={item.kind!=="deadline"} onDragStart={e=>e.dataTransfer.setData("text/plan-item",item.key)}
   className="temporal-item" data-title={item.title} data-kind={item.kind} data-done={["COMPLETED","completed","skipped"].includes(item.status??"")}
   aria-label={item.title+" · "+(sectors.find(s=>s.id===item.areaId)?.title??"Tutte le aree")} title={item.title+(item.start?" · "+clock(item.start)+(item.end?"–"+clock(item.end):""):"")}
   style={{"--temporal-accent":accent} as CSSProperties} onClick={()=>setSelection({date:item.date,item})}>
   <small>{item.kind==="deadline"?"Scadenza":item.kind==="event"?"Evento":item.kind==="occurrence"?"Ricorrenza":"Missione"}
    {item.start?" · "+clock(item.start)+(item.end?"–"+clock(item.end)+(item.kind==="occurrence"?" (stima)":""):""):item.record?.allDay?" · Giornata intera":" · Senza orario"}{item.record?.occupancy==="REST"?" · Riposo protetto":item.record?.occupancy==="INFO"?" · Informativo":""}</small>
   <strong>{item.title}</strong>{item.record&&"taskStatus" in item.record&&item.record.taskStatus==="CANCELLED"&&<span>Missione annullata</span>}{conflictIds.has(item.key)&&<span>Sovrapposizione</span>}
   {["COMPLETED","completed"].includes(item.status??"")&&<small>Completata</small>}
  </button>;
 }
 const flexible=items.filter(i=>i.kind==="occurrence"&&i.windowStart&&!i.start&&!calendar.data?.occurrences.find(o=>o.key===i.occurrenceKey&&o.taskId===i.taskId)?.scheduledDate);
 return <section ref={scope} className="temporal" data-compact={compact} aria-label="Temporal Command">
  <div className="temporal-toolbar">
   <button onClick={()=>step(-1)} aria-label="Periodo precedente">‹</button><button onClick={()=>navigate(romeDate())}>Oggi</button>
   <button onClick={()=>step(1)} aria-label="Periodo successivo">›</button>
   <label>Data<input type="date" value={day} onChange={e=>e.target.value&&navigate(e.target.value)}/></label>
   <label>Vista<select value={view} onChange={e=>navigate(day,e.target.value as CalendarView)}><option value="day">Giorno</option><option value="week">Settimana</option><option value="month">Mese</option><option value="agenda">Agenda</option></select></label>
   {!fixedArea&&<label>Area<select value={area} onChange={e=>{navigate(day,view,e.target.value);setOffset(0);}}><option value="">Tutte</option>{sectors.map(s=><option key={s.id} value={s.id}>{s.title}</option>)}</select></label>}
   <label>Cerca<input type="search" maxLength={200} value={query} onChange={e=>{setQuery(e.target.value);setOffset(0);}} placeholder="Titolo di un impegno"/></label>
   <button onClick={()=>setSelection({date:day})}>+ Crea</button><label className="temporal-inline"><input type="checkbox" checked={onlyConflicts} onChange={e=>setConflicts(e.target.checked)}/> Conflitti ({calendar.data?.conflicts.length??0})</label>
  </div>
  {calendar.loading&&<p role="status">Caricamento calendario…</p>}{calendar.error&&<p role="alert">{calendar.error}</p>}
  {calendar.data&&<p className="temporal-summary">{calendar.data.occupiedMinutes} min occupati · intervalli sovrapposti contati una sola volta</p>}
  {!!calendar.data?.frequencies.length&&<details><summary>Frequenze nel periodo · {calendar.data.frequencies.reduce((n,f)=>n+f.unplanned,0)} sessioni da distribuire</summary>
   {calendar.data.frequencies.map(f=><p className="temporal-summary" key={f.taskId+f.windowStart}>{f.title} · {f.windowStart} → {f.windowEnd}<br/>{f.completed}/{f.required} completate · {f.planned} pianificate · {f.unplanned} da distribuire</p>)}
  </details>}
  {flexible.length>0&&<details><summary>Sessioni flessibili da distribuire ({flexible.length})</summary>{flexible.map(card)}</details>}
  <CalendarViews key={view} contextKey={(taskId??"all")+":"+area+":"+view} days={days} view={view} items={items.filter(i=>!flexible.includes(i)&&i.title.toLocaleLowerCase("it-IT").includes(query.toLocaleLowerCase("it-IT"))&&(!onlyConflicts||conflictIds.has(i.key)))} routine={routine.data?.entries??[]} card={card} select={setSelection} navigate={navigate} drop={drop}/>
  {!taskId&&<details className="temporal-backlog" open={showBacklog} onToggle={e=>setBacklog(e.currentTarget.open)}><summary>Missioni senza pianificazione</summary>
   <input type="search" aria-label="Cerca missioni" value={query} onChange={e=>{setQuery(e.target.value);setOffset(0);}}/>
   {tasks.error&&<p role="alert">{tasks.error}</p>}
   <ul>{tasks.data?.map(t=><li key={t.id} draggable onDragStart={e=>e.dataTransfer.setData("text/plan-task",t.id)}>
    <button onClick={()=>setSelection({date:day,item:{key:"",kind:"block",date:day,title:t.title,taskId:t.id,version:0}})}>{t.title}</button><small>{t.status==="BLOCKED"||t.status==="WAITING"?"Non disponibile":t.priority}</small>
    {onOpenMission?<button onClick={()=>onOpenMission(t.id)}>Apri missione</button>:<a href={"#/task/"+t.id}>Apri missione</a>}
   </li>)}</ul><button disabled={!offset} onClick={()=>setOffset(Math.max(0,offset-25))}>Precedenti</button><button disabled={(tasks.data?.length??0)<25} onClick={()=>setOffset(offset+25)}>Successive</button>
  </details>}
  {alternative&&<p role="status">Alternativa per {alternative.title} · il blocco attuale resta invariato fino alla conferma. <button onClick={()=>setAlternative(undefined)}>Annulla ricerca alternativa</button></p>}
  <PlanningTools key={alternative?.id??"ordinary"} from={start} to={end} taskId={taskId} rescheduleId={alternative?.id} onApplied={()=>setAlternative(undefined)}/>
  {selection&&<TemporalEditor key={(selection.item?.key??"new")+selection.date+selection.hour} selection={selection} taskId={taskId} areaId={area} onClose={()=>setSelection(null)} onFindAlternative={item=>{void leaveEditor(()=>{setSelection(null);setAlternative({id:item.key,title:item.title});},scope.current?.querySelector(".temporal-planning")??document);}} onOpenMission={onOpenMission}/>}
 </section>;
}
