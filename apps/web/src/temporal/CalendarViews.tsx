import {useEffect,useState} from "react";
import type {CSSProperties,DragEvent,ReactNode} from "react";
import type {RoutineEntry} from "@the-plan/contracts";
import type {CalendarItem,CalendarSelection} from "./TemporalEditor";
import {readCalendarScroll,saveCalendarScroll} from "./calendarContext";
import {dayTimeline,timedLanes} from "./timeGrid";
import {clock,plusDay,printDay,romeDate} from "./dates";
export type CalendarView="day"|"week"|"month"|"agenda";
export function onDay(item:CalendarItem,date:string){
 if(item.record?.endDate)return item.date<=date&&item.record.endDate>=date;
 if(item.start&&item.end)return romeDate(new Date(item.start))<=date&&romeDate(new Date(Date.parse(item.end)-1))>=date;
 return item.date===date;
}

export function CalendarViews({days,view,items,routine,card,select,navigate,drop,contextKey}:{contextKey:string;days:string[];view:CalendarView;items:CalendarItem[];routine:RoutineEntry[];
 card:(item:CalendarItem)=>ReactNode;select:(s:CalendarSelection)=>void;navigate:(date:string,view:CalendarView)=>void;
 drop:(event:DragEvent,date:string,hour?:number,instant?:string)=>void}){
 const [now,setNow]=useState(Date.now);
 useEffect(()=>{const timer=window.setInterval(()=>setNow(Date.now()),60_000);return ()=>window.clearInterval(timer);},[]);
 const grid=view==="day"||view==="week";
 return <div ref={element=>{if(element)element.scrollTop=readCalendarScroll(contextKey);}} onScroll={e=>saveCalendarScroll(contextKey,e.currentTarget.scrollTop)} className={"temporal-days temporal-days--"+view}>
  {days.map(date=>{
   const all=items.filter(i=>onDay(i,date));
   const floating=(grid?all.filter(i=>!i.start||!i.end||i.kind==="deadline"):all).sort((a,b)=>(a.start??"").localeCompare(b.start??""));
   const timed=grid?all.filter(i=>i.start&&i.end&&i.kind!=="deadline"):[];
   const timeline=grid?dayTimeline(date):null,lanes=timeline?timedLanes(timed,timeline):new Map();
   return <section key={date} className="temporal-day" data-date={date} data-today={date===romeDate()} onDragOver={e=>e.preventDefault()} onDrop={e=>drop(e,date)}>
    <header><button onClick={()=>navigate(date,"day")}>{new Intl.DateTimeFormat("it-IT",{weekday:"short",day:"numeric",month:"short",timeZone:"UTC"}).format(new Date(date+"T12:00Z"))}</button><button aria-label={"Crea il "+printDay(date)} onClick={()=>select({date})}>+</button></header>
    <div className={grid?"temporal-floating":undefined}>
    {grid&&<small className="temporal-floating-label">Giornata e scadenze</small>}
    {view==="agenda"?[
     ...floating.map(item=>({key:item.key,start:item.start??"",node:card(item)})),
     ...routine.filter(r=>r.date===date&&r.kind!=="AVAILABLE").map((r,i)=>({key:"routine:"+i,start:r.start,node:<div className="temporal-agenda-routine"><small>{clock(r.start)}–{clock(r.end)} · {r.kind==="REST"?"Riposo":r.kind==="FIXED"?"Impegno fisso":"Indisponibile"}</small><strong>{r.title}</strong></div>})),
    ].sort((a,b)=>a.start.localeCompare(b.start)).map(row=><div key={row.key}>{row.node}</div>):floating.slice(0,view==="month"?3:undefined).map(card)}
    </div>
    {view==="month"&&all.length>3&&<button onClick={()=>navigate(date,"day")}>+{all.length-3} · Mostra tutte</button>}
    {grid&&timeline&&<>{timeline.hours!==24&&<small>Giornata di {timeline.hours} ore · cambio stagionale</small>}<div className="temporal-clock-grid" style={{height:timeline.height,"--time-gutter":timeline.hours===25?"5rem":"2.4rem"} as CSSProperties}>
     {timeline.slots.map((slot,i)=><button key={slot.instant} data-instant={slot.instant} className="temporal-slot" aria-label={"Pianifica il "+printDay(date)+" alle "+slot.label}
      onClick={()=>select({date,instant:slot.instant})} onDragOver={e=>{e.preventDefault();e.currentTarget.dataset.over="true";}}
      onDragLeave={e=>delete e.currentTarget.dataset.over} onDrop={e=>{e.stopPropagation();delete e.currentTarget.dataset.over;drop(e,date,undefined,slot.instant);}}>
      {i%2===0&&<span>{slot.label}</span>}
     </button>)}
     {routine.filter(r=>r.date===date).map((r,i)=>{
      const start=(Date.parse(r.start)-timeline.start)/(timeline.end-timeline.start),end=(Date.parse(r.end)-timeline.start)/(timeline.end-timeline.start);
      return <div key={i} className="temporal-routine-mark" data-kind={r.kind} style={{top:start*100+"%",height:Math.max(1,(end-start)*100)+"%"}} title={r.title+" "+clock(r.start)+"–"+clock(r.end)}>
       <small>{r.title||({AVAILABLE:"Disponibile",REST:"Riposo",FIXED:"Fisso",UNAVAILABLE:"Non disponibile"}[r.kind])}</small>
      </div>;
     })}
     {timed.map(item=>{
      const start=Math.max(timeline.start,Date.parse(item.start!)),end=Math.min(timeline.end,Date.parse(item.end!));
      const lane=lanes.get(item.key)!;
      return <div className="temporal-positioned" key={item.key} style={{top:(start-timeline.start)/(timeline.end-timeline.start)*100+"%",height:Math.max(40,(end-start)/1800000*28)+"px",
       left:`calc(var(--time-gutter) + (100% - var(--time-gutter)) * ${lane.lane/lane.count})`,width:`calc((100% - var(--time-gutter)) / ${lane.count} - .3rem)`} as CSSProperties}>
       {card(item)}
       {item.record&&<button className="temporal-resize" aria-label={"Modifica durata "+item.title} onClick={e=>{if(e.currentTarget.dataset.resized){delete e.currentTarget.dataset.resized;return;}select({date,item});}}
        onPointerDown={e=>{
         e.stopPropagation();const button=e.currentTarget,origin=e.clientY;button.setPointerCapture(e.pointerId);
         const update=(p:PointerEvent)=>{button.textContent=(Math.round((p.clientY-origin)/28)*30>=0?"+":"")+Math.round((p.clientY-origin)/28)*30+" min";};
         const finish=(p:PointerEvent)=>{
          button.removeEventListener("pointermove",update);button.removeEventListener("pointerup",finish);button.removeEventListener("pointercancel",cancel);
          const delta=Math.round((p.clientY-origin)/28)*30;
          button.textContent="⋮";
          if(delta&&item.end){button.dataset.resized="true";const end=new Date(Date.parse(item.end)+delta*60000).toISOString();if(Date.parse(end)>Date.parse(item.start!))select({date,item:{...item,end}});}
         };
         const cancel=()=>{button.removeEventListener("pointermove",update);button.removeEventListener("pointerup",finish);button.removeEventListener("pointercancel",cancel);button.textContent="⋮";};
         button.addEventListener("pointermove",update);button.addEventListener("pointerup",finish);button.addEventListener("pointercancel",cancel);
        }}>⋮</button>}
      </div>;
     })}
     {date===romeDate()&&<div className="temporal-now" style={{top:(now-timeline.start)/(timeline.end-timeline.start)*100+"%"}} aria-label="Orario attuale"/>}
    </div></>}
    {!grid&&!all.length&&<p className="temporal-free">Nessun impegno</p>}
    {view==="agenda"&&<button onClick={()=>select({date:plusDay(date,0)})}>Pianifica qui</button>}
   </section>;
  })}
 </div>;
}
