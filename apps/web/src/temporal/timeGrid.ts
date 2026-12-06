import type {CalendarItem} from "./TemporalEditor";
import {clock,plusDay,romeInstant} from "./dates";
export const slotPixels=28;
export function dayTimeline(date:string){
 const start=Date.parse(romeInstant(date+"T00:00")!),end=Date.parse(romeInstant(plusDay(date,1)+"T00:00")!);
 const slots=Array.from({length:(end-start)/1800000},(_,i)=>new Date(start+i*1800000).toISOString());
 const labels=slots.map(clock),counts=new Map<string,number>();
 for(const label of labels)counts.set(label,(counts.get(label)??0)+1);
 const zone=new Intl.DateTimeFormat("it-IT",{hour:"2-digit",minute:"2-digit",timeZone:"Europe/Rome",timeZoneName:"shortOffset"});
 return {start,end,hours:(end-start)/3600000,height:slots.length*slotPixels,slots:slots.map((instant,i)=>({instant,label:(counts.get(labels[i]!)??0)>1?zone.format(new Date(instant)):labels[i]!}))};
}
/** Separate overlap groups: a busy evening cannot narrow an unrelated morning appointment. */
export function timedLanes(items:CalendarItem[],day:{start:number;end:number}){
 const result=new Map<string,{lane:number;count:number}>();
 const ordered=items.map(item=>({item,start:Math.max(day.start,Date.parse(item.start!)),end:Math.min(day.end,Date.parse(item.end!))})).sort((a,b)=>a.start-b.start);
 let group:typeof ordered=[],until=0;
 function commit(){
  const ends:number[]=[],lanes:number[]=[];
  for(const entry of group){let lane=ends.findIndex(e=>e<=entry.start);if(lane<0)lane=ends.length;ends[lane]=entry.end;lanes.push(lane);}
  group.forEach((entry,i)=>result.set(entry.item.key,{lane:lanes[i]!,count:ends.length}));
 }
 for(const entry of ordered){if(group.length&&entry.start>=until){commit();group=[];until=0;}group.push(entry);until=Math.max(until,entry.end);}
 if(group.length)commit();
 return result;
}
