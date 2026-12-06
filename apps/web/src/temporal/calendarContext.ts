import {isCivilDate} from "./dates";
// Navigation preferences only, following the session-scoped context used by Mission Architect.
const prefix="the-plan.navigation.temporal.";
export function readCalendarScroll(key:string){
 try{return Math.max(0,Number(sessionStorage.getItem(prefix+key))||0);}catch{return 0;}
}
export function saveCalendarScroll(key:string,value:number){
 try{sessionStorage.setItem(prefix+key,String(Math.max(0,value)));}catch{/* Storage is optional. */}
}

export type CalendarOptions={day:string;view:"day"|"week"|"month"|"agenda";area:string;query:string;offset:number;onlyConflicts:boolean;showBacklog:boolean};
export function readCalendarOptions(key:string,storage?:Pick<Storage,"getItem">):Partial<CalendarOptions>{
 try{
  const value=JSON.parse((storage??sessionStorage).getItem(prefix+"options."+key)??"null");
  if(!value||typeof value!=="object")return {};
  return {
   ...(isCivilDate(value.day)?{day:value.day}:{}),
   ...(["day","week","month","agenda"].includes(value.view)?{view:value.view}:{}),
   ...(typeof value.area==="string"&&value.area.length<64?{area:value.area}:{}),
   ...(typeof value.query==="string"&&value.query.length<=200?{query:value.query}:{}),
   ...(Number.isSafeInteger(value.offset)&&value.offset>=0?{offset:value.offset}:{}),
   onlyConflicts:value.onlyConflicts===true,showBacklog:value.showBacklog===true,
  };
 }catch{return {};}
}
export function saveCalendarOptions(key:string,value:CalendarOptions,storage?:Pick<Storage,"setItem">){
 try{(storage??sessionStorage).setItem(prefix+"options."+key,JSON.stringify(value));}catch{/* Optional navigation memory. */}
}
