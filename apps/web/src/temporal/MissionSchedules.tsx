import {useState} from "react";
import type {ScheduleBlock} from "@the-plan/contracts";
import {useMissionData} from "../missions/missionClient";
import {clock,printDay,romeDate} from "./dates";
import {TemporalEditor,type CalendarSelection} from "./TemporalEditor";
import "./calendar.css";
/** The Architect edits the same sessions as Calendar; only the presentation is compact. */
export function MissionSchedules({taskId,taskTitle,disabled=false}:{taskId:string;taskTitle:string;disabled?:boolean}){
 const [offset,setOffset]=useState(0);
 const [selection,setSelection]=useState<CalendarSelection|null>(null);
 const records=useMissionData<{records:ScheduleBlock[];hasMore:boolean}>("/tasks/"+taskId+"/schedules?limit=10&offset="+offset);
 return <section className="temporal mission-schedules" aria-label="Sessioni della missione">
  <header><h3>Sessioni pianificate</h3><button disabled={disabled} onClick={()=>setSelection({date:romeDate(),item:{key:"",title:"Pianifica: "+taskTitle,kind:"block",taskId,date:romeDate(),version:0}})}>+ Aggiungi giorno</button></header>
  {records.error&&<p role="alert">{records.error}</p>}
  {records.loading&&<p role="status">Caricamento sessioni…</p>}
  {!records.loading&&!records.data?.records.length&&<p>Nessuna sessione. Puoi scegliere uno o più giorni, anche senza orario.</p>}
  <ul>{records.data?.records.map(b=>{
   const date=b.date??romeDate(new Date(b.startsAt!));
   return <li key={b.id}><button disabled={disabled} onClick={()=>setSelection({date,item:{key:b.id,title:b.taskTitle,date,kind:"block",taskId,areaId:b.areaId,start:b.startsAt,end:b.endsAt,version:b.version,status:b.status,record:b}})}>
    {printDay(date)} · {b.startsAt?clock(b.startsAt)+(b.endsAt?"–"+clock(b.endsAt):" · fine non definita"):"Senza orario"}{b.status==="COMPLETED"?" · Completata":""}
   </button></li>;
  })}</ul>
  {!!offset&&<button onClick={()=>setOffset(Math.max(0,offset-10))}>Precedenti</button>}
  {records.data?.hasMore&&<button onClick={()=>setOffset(offset+10)}>Successive</button>}
  <a href={"#/calendar?task="+taskId}>Apri nel calendario</a>
  {selection&&<TemporalEditor selection={selection} taskId={taskId} onClose={()=>setSelection(null)}/>}
 </section>;
}
