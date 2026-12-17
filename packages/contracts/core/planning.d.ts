export interface TimePreference {
 id:string; date:string|null; weekday:number|null; kind:"AVAILABLE"|"UNAVAILABLE"|"REST"|"FIXED";
 title:string; start:string; end:string; version:number;
}
export interface RoutineEntry {date:string;start:string;end:string;kind:TimePreference["kind"];title:string}
export interface TimePreferences {rules:TimePreference[];entries:RoutineEntry[]}
export interface PlanningSuggestion {taskId:string;title:string;startsAt:string;endsAt:string;occurrenceKey?:string;blockId?:string;version?:number;reason:string}
export interface PlanningProposal {from:string;to:string;pause:number;maxDailyMinutes:number|null;rescheduleId?:string;snapshot:string;suggestions:PlanningSuggestion[];excluded:{taskId:string;title:string;reason:string}[]}
