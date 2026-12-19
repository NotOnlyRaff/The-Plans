import {useCallback,useEffect,useRef,useState} from "react";
import type {CalendarRange,CalendarEvent,ScheduleBlock,TaskSummary,TemporalInput} from "@the-plan/contracts";
import {announceMissionChange,missionRequest,mutateMission,useMissionData,versionConflict} from "../missions/missionClient";
import {discardDraft,leaveEditor,saveDraft,useDraftForm} from "../missions/draftGuard";
import {ConflictPanel} from "../missions/ConflictPanel";
import {sectors} from "../cosmic/sectors";
import {localValue,plusDay,romeDate,romeInstant} from "./dates";
export type CalendarItem={key:string;title:string;kind:"block"|"event"|"occurrence"|"deadline";date:string;start?:string|null;end?:string|null;taskId?:string|null;areaId?:string|null;version:number;status?:string;record?:ScheduleBlock|CalendarEvent;occurrenceKey?:string;windowStart?:string|null;windowEnd?:string|null};
export type CalendarSelection={date:string;hour?:number;instant?:string;item?:CalendarItem};
/** Sprint 09.3 · un nuovo tentativo dopo una risposta persa non crea un secondo blocco identico della stessa missione. */
async function alreadySaved(body:Partial<TemporalInput>){
 const day=body.date??(body.startsAt?romeDate(new Date(body.startsAt)):null);
 if(!day)return false;
 const range=await missionRequest<CalendarRange>("/calendar?"+new URLSearchParams({from:day,to:plusDay(day,1),taskId:body.taskId!}));
 return range.blocks.some(b=>b.status!=="CANCELLED"&&(b.date??null)===(body.date??null)&&(b.startsAt?Date.parse(b.startsAt):null)===(body.startsAt?Date.parse(body.startsAt):null)&&(b.endsAt?Date.parse(b.endsAt):null)===(body.endsAt?Date.parse(body.endsAt):null));
}
export function TemporalEditor({selection,taskId,areaId,onClose,onOpenMission,onFindAlternative}:{selection:CalendarSelection;taskId?:string;areaId?:string;onClose:()=>void;onFindAlternative?:(item:CalendarItem)=>void;onOpenMission?:(id:string)=>void}){
 const {date,item,hour,instant:targetInstant}=selection;
 const [kind,setKind]=useState<CalendarItem["kind"]|"new-task">(item?.kind??(taskId?"block":"event"));
 const [timed,setTimed]=useState(!!item?.start||hour!==undefined||!!targetInstant);
 const [conflict,setConflict]=useState<{version:number;cancelled?:boolean}>();
 const expectedVersion=useRef(item?.version??0);
 const formRef=useRef<HTMLFormElement>(null);
 const [message,setMessage]=useState("");
 const [query,setQuery]=useState("");
 const [offset,setOffset]=useState(0);
 const [chosen,setChosen]=useState(taskId??item?.taskId??"");
 const dialog=useRef<HTMLDialogElement>(null);
 const picker=useMissionData<TaskSummary[]>(kind==="block"&&!taskId&&!item?.taskId?"/tasks?"+new URLSearchParams({q:query,limit:"25",offset:String(offset)}):null);
 const shiftedStart=targetInstant?localValue(targetInstant):hour!==undefined?date+"T"+String(Math.floor(hour)).padStart(2,"0")+":"+(hour%1?"30":"00"):item?.start?date+localValue(item.start).slice(10):date+"T09:00";
 const targetEnd=targetInstant?new Date(Date.parse(targetInstant)+(item?.start&&item.end?Date.parse(item.end)-Date.parse(item.start):3600000)).toISOString():undefined;
 const shiftedEnd=(()=>{
  if(targetEnd)return localValue(targetEnd);
  if(item?.start&&!item.end&&item.record)return "";
  if(item?.end&&item?.start){
   try{return localValue(new Date(Date.parse(shiftedStart===localValue(item.start)?item.start:romeInstant(shiftedStart)!)+(Date.parse(item.end)-Date.parse(item.start))).toISOString());}
   catch{return date+localValue(item.end).slice(10);}
  }
  return date+"T"+String(Math.min(Math.floor(hour??9)+1,23)).padStart(2,"0")+":"+(hour!==undefined&&hour%1?"30":"00");
 })();
 useEffect(()=>{dialog.current?.showModal();},[]);
 const close=()=>void leaveEditor(onClose,dialog.current??document);
 function openTask(){if(item?.taskId)void leaveEditor(()=>{onClose();if(onOpenMission)onOpenMission(item.taskId!);else location.hash="#/task/"+item.taskId;},dialog.current??document);}
 const draft=useDraftForm(async form=>{
  const f=new FormData(form);const text=(name:string)=>String(f.get(name)??"");
  try{
   if(kind==="deadline"){openTask();return true;}
   // Existing absolute instants are preserved when unchanged, including ambiguous autumn times.
   const instant=(name:string,original?:string|null)=>{const selected=name==="start"?targetInstant:targetEnd;if(selected&&text(name)===localValue(selected))return selected;return original&&text(name)===localValue(original)?original:romeInstant(text(name));};
   const startsAt=timed?instant("start",item?.start):null;
   const endsAt=timed?instant("end",item?.end):null;
   if(startsAt&&endsAt&&Date.parse(endsAt)<=Date.parse(startsAt))throw Error("La fine deve seguire l’inizio.");
   if(startsAt&&endsAt){
    const existing=await missionRequest<CalendarRange>("/calendar?"+new URLSearchParams({from:startsAt,to:endsAt}));
    // Un nuovo tentativo dopo una risposta persa non segnala come sovrapposto il blocco identico già salvato.
    const same=kind==="block"&&!item?.record&&chosen?new Set(existing.blocks.filter(b=>b.taskId===chosen&&b.status!=="CANCELLED"&&b.startsAt&&b.endsAt&&Date.parse(b.startsAt)===Date.parse(startsAt)&&Date.parse(b.endsAt)===Date.parse(endsAt)).map(b=>b.id)):new Set<string>();
    const overlap=existing.busyIntervals.some(b=>b.id!==item?.key&&!same.has(b.id)&&Date.parse(b.startsAt)<Date.parse(endsAt)&&Date.parse(b.endsAt)>Date.parse(startsAt));
    if(overlap&&!window.confirm("Sovrapposizione con un impegno. Mantieni questo orario?"))return false;
   }
   if(kind==="occurrence"){
    await mutateMission("/schedule-blocks","POST",{taskId:item!.taskId,occurrenceKey:item!.occurrenceKey,occurrenceVersion:expectedVersion.current,
     date:timed?null:text("date"),startsAt,endsAt,flexibility:"FLEXIBLE",status:item!.status==="completed"?"COMPLETED":"PLANNED"});
   }else{
    const body:Partial<TemporalInput>={taskId:chosen||null,title:text("title"),notes:text("notes"),date:timed?null:text("date"),
     startsAt,endsAt,endDate:!timed&&kind==="event"?(text("endDate")||null):null,
     allDay:!timed&&f.has("allDay"),areaId:kind==="event"?(text("areaId")||null):null,...(kind==="event"?{occupancy:text("occupancy") as TemporalInput["occupancy"]}:{}),
     flexibility:text("flexibility") as TemporalInput["flexibility"],...(item?.record?{version:expectedVersion.current,occurrenceKey:("occurrenceKey" in item.record ? item.record.occurrenceKey : undefined)}:{})};
    if(kind==="new-task")await mutateMission("/calendar/quick-task","POST",{task:{title:text("title"),areaId:text("areaId")||null},schedule:body});
    else if(kind==="block"&&!item?.record&&body.taskId&&await alreadySaved(body))announceMissionChange();
    else await mutateMission((kind==="event"?"/calendar-events":"/schedule-blocks")+(item?.record?"/"+item.key:""),item?.record?"PATCH":"POST",body);
   }
   onClose();return true;
  }catch(e){
   if(versionConflict(e)){const current=e.details.current as {version?:number;status?:string}|undefined;const occurrence=e.details.occurrence as {version?:number;status?:string}|undefined;if(current?.version||occurrence?.version!==undefined)setConflict({version:current?.version??occurrence!.version!,cancelled:current?.status==="CANCELLED"});}
   setMessage(e instanceof Error?e.message:"Salvataggio non riuscito. Le modifiche sono conservate.");return false;
  }
 });
 const attachDraft=draft.ref;
 const attach=useCallback((form:HTMLFormElement|null)=>{formRef.current=form;attachDraft(form);},[attachDraft]);
 async function remove(){
  if(!window.confirm("Rimuovere soltanto questa pianificazione? La missione rimane disponibile."))return;
  try{if(item?.record)await mutateMission((item.kind==="event"?"/calendar-events/":"/schedule-blocks/")+item.key+"?version="+item.version,"DELETE");onClose();}
  catch(e){setMessage(String(e));}
 }
 async function complete(){
  try{
   if(item?.kind==="occurrence")await mutateMission("/tasks/"+item.taskId+"/occurrences/"+encodeURIComponent(item.occurrenceKey!),"PATCH",{status:"completed",expectedVersion:item.version});
   else if(item?.record)await mutateMission((item.kind==="event"?"/calendar-events/":"/schedule-blocks/")+item.key,"PATCH",{status:"COMPLETED",version:item.version});
   onClose();
  }catch(e){setMessage(String(e));}
 }
 return <dialog ref={dialog} className="temporal temporal-editor" aria-label="Dettaglio temporale" onCancel={e=>{e.preventDefault();close();}}>
  <form {...draft} ref={attach}>
   <header><h2>{item?.title??"Nuovo impegno"}</h2><button type="button" onClick={close} aria-label="Chiudi dettaglio">×</button></header>
   {kind==="deadline"?<p>La scadenza si modifica nella missione e rimane indipendente dalle sessioni.</p>:<>
    {!item&&!taskId&&<label>Tipo<select value={kind} onChange={e=>setKind(e.target.value as typeof kind)}><option value="event">Evento</option><option value="new-task">Nuova missione</option><option value="block">Sessione di una missione</option></select></label>}
    {(kind==="event"||kind==="new-task")&&<label>Titolo<input name="title" defaultValue={item?.title} required maxLength={200}/></label>}
    {(kind==="event"||kind==="new-task")&&<label>Area<select name="areaId" defaultValue={item?.areaId??areaId??""}><option value="">Nessuna area</option>{sectors.map(s=><option key={s.id} value={s.id}>{s.title}</option>)}</select></label>}
    {kind==="block"&&!taskId&&!item?.taskId&&<fieldset><legend>Scegli missione</legend>
     <input type="search" aria-label="Cerca missione esistente" value={query} onChange={e=>{setQuery(e.target.value);setOffset(0);}}/>
     <select required aria-label="Missione" value={chosen} onChange={e=>setChosen(e.target.value)}><option value="">Seleziona…</option>{picker.data?.map(t=><option key={t.id} value={t.id}>{t.title}</option>)}</select>
     <button type="button" disabled={!offset} onClick={()=>setOffset(offset-25)}>Precedenti</button><button type="button" disabled={(picker.data?.length??0)<25} onClick={()=>setOffset(offset+25)}>Successive</button>
     {picker.error&&<p role="alert">{picker.error}</p>}
    </fieldset>}
    {item?.windowStart&&<p>Sessione della frequenza: {item.windowStart} → {item.windowEnd}. Le altre sessioni rimangono invariate.</p>}
    {targetInstant&&<small>Ora selezionata: {new Intl.DateTimeFormat("it-IT",{dateStyle:"medium",timeStyle:"long",timeZone:"Europe/Rome"}).format(new Date(targetInstant))}</small>}
    <label>Giorno<input type="date" name="date" defaultValue={date} required disabled={timed}/></label>
    <label className="temporal-inline"><input type="checkbox" checked={timed} onChange={e=>setTimed(e.target.checked)}/> Assegna un orario</label>
    {timed?<div className="temporal-fields"><label>Inizio · Europe/Rome<input type="datetime-local" name="start" defaultValue={shiftedStart} required/></label>
     <label>Fine<input type="datetime-local" name="end" defaultValue={shiftedEnd} required={kind==="event"}/></label></div>:
     kind==="event"&&<><label className="temporal-inline"><input type="checkbox" name="allDay" defaultChecked={item?.record?.allDay}/> Giornata intera</label>
      <label>Fino al giorno (facoltativo)<input type="date" name="endDate" defaultValue={item?.record?.endDate??""}/></label></>}
    {kind!=="occurrence"&&<label>Flessibilità<select name="flexibility" defaultValue={item?.record?.flexibility??(kind==="event"?"FIXED":"FLEXIBLE")}><option value="FLEXIBLE">Flessibile</option><option value="FIXED">Fisso</option></select></label>}
    {kind==="event"&&<label>Effetto sulla disponibilità<select name="occupancy" defaultValue={item?.record?.occupancy??"BUSY"}><option value="BUSY">Impegno: occupa il tempo (giornata intera = tutto il giorno)</option><option value="INFO">Solo informativo: non occupa tempo</option><option value="REST">Riposo protetto: non occupato, nessuna attività proposta</option></select></label>}
    {kind==="event"&&<label>Nota<textarea name="notes" defaultValue={(item?.record && "notes" in item.record ? item.record.notes : "")}/></label>}
   </>}
   {message&&<p role="alert">{message}</p>}
   {conflict&&<ConflictPanel title="La pianificazione è cambiata altrove" busy={false}
    overwriteLabel="Applica la mia modifica sulla versione attuale" discardLabel="Scarta la mia modifica e aggiorna"
    onOverwrite={conflict.cancelled?undefined:()=>{expectedVersion.current=conflict.version;setConflict(undefined);void saveDraft(formRef.current);}}
    onDiscard={()=>{discardDraft(formRef.current);announceMissionChange();onClose();}}
    onContinue={()=>setConflict(undefined)}/>}
   <footer>{kind!=="deadline"&&<button type="submit">{kind==="occurrence"?"Salva solo questa occorrenza":"Conferma e salva"}</button>}
    {item?.taskId&&<button type="button" onClick={openTask}>{kind==="occurrence"?"Apri missione / modifica serie":"Apri missione"}</button>}
    {onFindAlternative&&item?.kind==="block"&&item.record?.flexibility==="FLEXIBLE"&&item.record.status==="PLANNED"&&<button type="button" onClick={()=>void leaveEditor(()=>onFindAlternative(item),dialog.current??document)}>Suggerisci un altro orario</button>}
    {item?.record&&<button type="button" onClick={()=>void leaveEditor(()=>void remove(),dialog.current??document)}>Rimuovi sessione</button>}
    {item&&(item.record||item.kind==="occurrence")&&<button type="button" onClick={()=>void leaveEditor(()=>void complete(),dialog.current??document)}>Completa solo questa sessione</button>}
    <button type="button" onClick={close}>Annulla</button></footer>
  </form>
 </dialog>;
}
