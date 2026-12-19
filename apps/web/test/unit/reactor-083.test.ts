import { createSseParser } from "../../src/jarvis/aiClient";
import { calendarItems } from "../../src/temporal/calendarItems";
import { describe, expect, it } from "vitest";
import type { CalendarRange, TaskSummary } from "@the-plan/contracts";
import { dayCommitments } from "../../src/cosmic/preview";
import { activeBranches, progressOf } from "../../src/missions/missionHierarchy";

describe("Reattore · contesto operativo", () => {
  it("ricompone CRLF e delta spezzati fra pacchetti SSE", () => {
    const received: string[] = [];
    const parse = createSseParser<{type:string;text:string}>(event=>received.push(event.text));
    const input = 'data: {"type":"delta","text":"caffè"}\r\n\r\ndata: {"type":"delta","text":" ☕"}\n\n';
    for (const char of input) parse(char);
    parse("",true);
    expect(received).toEqual(["caffè"," ☕"]);
  });
  it("mostra una sola occorrenza pianificata e distingue il giorno civile romano", () => {
    const items = calendarItems({
      blocks:[{id:"b",taskId:"a",occurrenceKey:"o",startsAt:"2026-03-29T22:30:00Z"}],
      occurrences:[{key:"o",taskId:"a"}],events:[{id:"e",allDay:true,date:"2026-03-29"}],
      deadlines:[{id:"a",dueOn:"2026-03-30"}]
    } as unknown as CalendarRange);
    expect(items.map(i=>[i.kind,i.date])).toEqual([["block","2026-03-30"],["event","2026-03-29"],["deadline","2026-03-30"]]);
  });
  it("mantiene la posizione dei passi completati fino alla chiusura del ramo", () => {
    const tasks = [
      {id:"p",status:"TODO"}, {id:"f",parentId:"p",status:"COMPLETED"}, {id:"n",parentId:"f",status:"COMPLETED"},
      {id:"a",parentId:"p",status:"WAITING"}, {id:"c",parentId:"p",status:"CANCELLED"},
    ] as TaskSummary[];
    expect(activeBranches(tasks).map(t=>t.id)).toEqual(["p","f","n","a"]);
    tasks[0]!.status="COMPLETED";
    expect(activeBranches(tasks).map(t=>t.id)).toEqual(["a"]);
  });
  it("riserva 100% a tutte le figlie eleggibili", () => {
    expect([0,1,2,3].map(completedChildren=>progressOf({childCount:3,completedChildren})?.percent)).toEqual([0,33,67,100]);
    expect(progressOf({childCount:300,completedChildren:299})?.percent).toBe(99);
    expect(progressOf({childCount:0,completedChildren:0})).toBeNull();
  });
  it("tiene gli impegni di oggi ancora aperti, senza ripetere le missioni già ordinate", () => {
    const range = {
      blocks:[{taskId:"a",taskTitle:"A",startsAt:"2026-03-29T08:30:00Z"}],deadlines:[{id:"b",title:"B",dueAt:null}],occurrences:[],
      events:[
        {id:"sera",title:"Cena",startsAt:"2026-03-29T18:00:00Z",endsAt:"2026-03-29T20:00:00Z"},
        {id:"mattina",title:"Riunione finita",startsAt:"2026-03-29T07:00:00Z",endsAt:"2026-03-29T08:00:00Z"},
        {id:"giorno",title:"Compleanno",allDay:true,date:"2026-03-29"},
        {id:"annullato",title:"Annullato",status:"CANCELLED",allDay:true,date:"2026-03-29"},
      ],
    } as unknown as CalendarRange;
    expect(dayCommitments(range,Date.parse("2026-03-29T09:00:00Z")).map(i=>[i.key,i.at])).toEqual([["giorno",null],["sera","2026-03-29T18:00:00Z"]]);
    expect(dayCommitments(undefined,0)).toEqual([]);
  });
});
