import type { CalendarRange } from "@the-plan/contracts";
import type { CalendarItem } from "./TemporalEditor";
import { romeDate } from "./dates";

export function calendarItems(data?: CalendarRange): CalendarItem[] {
 return [
  ...(data?.blocks.map(b=>({key:b.id,title:b.taskTitle,kind:"block" as const,date:b.date??romeDate(new Date(b.startsAt!)),start:b.startsAt,end:b.endsAt,taskId:b.taskId,areaId:b.areaId,version:b.version,status:b.status,record:b}))??[]),
  ...(data?.events.map(e=>({key:e.id,title:e.title,kind:"event" as const,date:e.date??romeDate(new Date(e.startsAt!)),start:e.startsAt,end:e.endsAt,taskId:e.taskId,areaId:e.areaId,version:e.version,status:e.status,record:e}))??[]),
  ...(data?.occurrences.filter(o=>!data?.blocks.some(b=>b.taskId===o.taskId&&b.occurrenceKey===o.key)).map(o=>({key:o.taskId+":"+o.key,title:o.taskTitle,kind:"occurrence" as const,date:o.scheduledDate??o.windowStart!,start:o.scheduledAt,end:o.scheduledAt&&o.estimatedMinutes?new Date(Date.parse(o.scheduledAt)+o.estimatedMinutes*60000).toISOString():null,taskId:o.taskId,areaId:o.areaId,version:o.version,status:o.status,occurrenceKey:o.key,windowStart:o.windowStart,windowEnd:o.windowEnd}))??[]),
  ...(data?.deadlines.map(t=>({key:"due:"+t.id,title:t.title,kind:"deadline" as const,date:t.dueOn??romeDate(new Date(t.dueAt!)),start:t.dueAt,taskId:t.id,areaId:t.areaId,version:0,status:t.status}))??[]),
 ];
}
