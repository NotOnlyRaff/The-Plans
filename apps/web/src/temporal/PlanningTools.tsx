import {useRef,useState} from "react";
import type {PlanningProposal,TimePreferences,TimePreference} from "@the-plan/contracts";
import {missionRequest,mutateMission,useMissionData} from "../missions/missionClient";
import {leaveEditor,useDraftForm} from "../missions/draftGuard";
import {clock,localValue,printDay,romeDate,romeInstant} from "./dates";
const names={AVAILABLE:"Disponibilità",UNAVAILABLE:"Indisponibilità",REST:"Riposo",FIXED:"Impegno fisso"};
export function PlanningTools({from,to,taskId,rescheduleId,onApplied}:{from:string;to:string;taskId?:string;rescheduleId?:string;onApplied?:()=>void}){
 const preferences=useMissionData<TimePreferences>("/time-preferences?"+new URLSearchParams({from,to}));
 const [message,setMessage]=useState("");
 const [proposal,setProposal]=useState<PlanningProposal>();
 const [selected,setSelected]=useState<number[]>([]);
 const [busy,setBusy]=useState(false);
 const scope=useRef<HTMLDivElement>(null);
 const [editing,setEditing]=useState<TimePreference>();
 const [periodic,setPeriodic]=useState(true);
 const [enabled,setEnabled]=useState(true);
 const [split,setSplit]=useState(false);
 const [dailyCap,setDailyCap]=useState("");
 const [pause,setPause]=useState(15);
 const draft=useDraftForm(async form=>{
  const f=new FormData(form);
  try{
   await mutateMission("/time-preferences"+(editing?"/"+editing.id:""),editing?"PATCH":"POST",{...(editing?{version:editing.version}:{}),kind:f.get("kind"),title:f.get("title"),start:f.get("start"),end:f.get("end"),
    ...(periodic?{weekday:Number(f.get("weekday"))}:{date:f.get("date")})});
   setMessage("Fascia salvata.");setEditing(undefined);form.reset();return true;
  }catch(e){setMessage(String(e));return false;}
 });
 async function suggest(){
  setBusy(true);setMessage("");
  try{const p=await missionRequest<PlanningProposal>("/planning/propose",{method:"POST",body:JSON.stringify({from,to,taskId,rescheduleId,pause,split,maxDailyMinutes:dailyCap?Number(dailyCap):null})});setProposal(p);setSelected(p.suggestions.map((_,i)=>i));}
  catch(e){setMessage(String(e));}finally{setBusy(false);}
 }
 async function apply(){
  if(!proposal||!window.confirm("Salvare soltanto le sessioni selezionate?"))return;
  setBusy(true);
  try{await mutateMission("/planning/apply","POST",{from:proposal.from,to:proposal.to,snapshot:proposal.snapshot,rescheduleId:proposal.rescheduleId,maxDailyMinutes:proposal.maxDailyMinutes,items:proposal.suggestions.filter((_,i)=>selected.includes(i)).map(s=>({taskId:s.taskId,startsAt:s.startsAt,endsAt:s.endsAt,occurrenceKey:s.occurrenceKey,...(s.blockId?{blockId:s.blockId,version:s.version}:{})}))});
   setProposal(undefined);setMessage("Sessioni salvate.");onApplied?.();}
  catch(e){setMessage(String(e));}finally{setBusy(false);}
 }
 return <div ref={scope} className="temporal-planning">
  <details><summary>Routine, disponibilità e riposo</summary>
   <form key={editing?.id??"new"} {...draft} className="temporal-fields">
    <label>Fascia<select name="kind" defaultValue={editing?.kind}>{Object.entries(names).map(([key,title])=><option key={key} value={key}>{title}</option>)}</select></label>
    <label>Nome facoltativo<input name="title" maxLength={160} defaultValue={editing?.title}/></label>
    <label className="temporal-inline"><input type="checkbox" checked={periodic} onChange={e=>setPeriodic(e.target.checked)}/> Ogni settimana</label>
    {periodic?<label>Giorno<select name="weekday" defaultValue={editing?.weekday??1}>{["Lunedì","Martedì","Mercoledì","Giovedì","Venerdì","Sabato","Domenica"].map((n,i)=><option key={n} value={i+1}>{n}</option>)}</select></label>:<label>Eccezione del giorno<input type="date" name="date" defaultValue={editing?.date??from} required/></label>}
    <label>Dalle<input type="time" name="start" defaultValue={editing?.start??"18:00"} required/></label><label>Alle<input type="time" name="end" defaultValue={editing?.end??"20:00"} required/></label>
    <button type="submit">{editing?"Salva fascia":"Aggiungi fascia"}</button>{editing&&<button type="button" onClick={()=>void leaveEditor(()=>setEditing(undefined),scope.current??document)}>Annulla modifica</button>}
   </form>
   {preferences.error&&<p role="alert">{preferences.error}</p>}
   {!preferences.data?.rules.length&&<p>Nessuna disponibilità configurata. Il tempo libero rimane libero.</p>}
   <ul>{preferences.data?.rules.map(r=><li key={r.id}>{names[r.kind]} · {r.title} · {r.date?printDay(r.date):["","Lun","Mar","Mer","Gio","Ven","Sab","Dom"][r.weekday!]} {r.start}–{r.end}
    <button onClick={()=>void leaveEditor(()=>{setEditing(r);setPeriodic(!r.date);},scope.current??document)}>Modifica</button>
    <button aria-label={"Rimuovi fascia "+r.title} onClick={()=>{if(window.confirm("Rimuovere questa fascia?"))void mutateMission("/time-preferences/"+r.id+"?version="+r.version,"DELETE").catch(e=>setMessage(String(e)));}}>Rimuovi</button></li>)}</ul>
   <small>Una fascia su una data specifica sostituisce quelle settimanali dello stesso tipo per quel giorno.</small>
  </details>
  <details open={rescheduleId?true:undefined}><summary>{rescheduleId?"Smart Planning · alternativa alla sessione":"Smart Planning · proposte locali"}</summary>
   <label className="temporal-inline"><input type="checkbox" checked={enabled} onChange={e=>{setEnabled(e.target.checked);setProposal(undefined);}}/> Abilita suggerimenti su richiesta</label>
   {enabled&&<><div className="temporal-fields"><label>Pausa tra sessioni (minuti)<input type="number" min={0} max={120} value={pause} onChange={e=>setPause(Number(e.target.value))}/></label>
    <label>Limite giornaliero, minuti (facoltativo)<input type="number" min={1} max={1440} value={dailyCap} onChange={e=>setDailyCap(e.target.value)}/></label>
    <label className="temporal-inline"><input type="checkbox" checked={split} onChange={e=>setSplit(e.target.checked)}/> Consenti suddivisione della durata in più sessioni</label>
    <button disabled={busy} onClick={()=>void suggest()}>Genera proposta per il periodo</button></div>
    {proposal&&<section aria-label="Proposta non salvata"><h3>Anteprima · nessuna modifica salvata</h3>
     {proposal.suggestions.map((s,i)=><article key={i} className="temporal-proposal"><input aria-label={"Accetta proposta "+s.title} type="checkbox" checked={selected.includes(i)} onChange={e=>setSelected(e.target.checked?[...selected,i]:selected.filter(n=>n!==i))}/>
      <div><strong>{s.title}</strong><br/>{printDay(romeDate(new Date(s.startsAt)))} · {clock(s.startsAt)}–{clock(s.endsAt)}<small>{s.reason}</small>
       <span className="temporal-fields"><label>Inizio<input type="datetime-local" aria-label={"Inizio proposta "+s.title} value={localValue(s.startsAt)} onChange={e=>{try{const value=romeInstant(e.target.value);if(value)setProposal({...proposal,suggestions:proposal.suggestions.map((p,n)=>n===i?{...p,startsAt:value}:p)});}catch(e){setMessage(String(e));}}}/></label>
       <label>Fine<input type="datetime-local" aria-label={"Fine proposta "+s.title} value={localValue(s.endsAt)} onChange={e=>{try{const value=romeInstant(e.target.value);if(value)setProposal({...proposal,suggestions:proposal.suggestions.map((p,n)=>n===i?{...p,endsAt:value}:p)});}catch(e){setMessage(String(e));}}}/></label></span>
      </div></article>)}
     {!proposal.suggestions.length&&<p>Nessuna collocazione prudente disponibile.</p>}
     <details><summary>Missioni escluse ({proposal.excluded.length})</summary><ul>{proposal.excluded.map((e,i)=><li key={i}>{e.title} · {e.reason}</li>)}</ul></details>
     <button disabled={busy||!selected.length} onClick={()=>void apply()}>Conferma selezionate</button>
     <button onClick={()=>{setProposal(undefined);setMessage("Proposta rifiutata. Nessun dato modificato.");}}>Rifiuta proposta</button>
    </section>}</>}
  </details>
  {message&&<p role="status">{message}</p>}
 </div>;
}
