import {describe,it,expect} from "vitest";
import {isCivilDate,localValue,monday,plusDay,romeInstant} from "../../src/temporal/dates";
import {readCalendarOptions,saveCalendarOptions} from "../../src/temporal/calendarContext";
import {dayTimeline,timedLanes} from "../../src/temporal/timeGrid";
import {onDay} from "../../src/temporal/CalendarViews";
import {resolveLocalCommand} from "../../src/cosmic/command/localCommands";
describe("Temporal Command · date e comandi",()=>{
 it("mantiene date civili e settimane lun–dom tra mesi e anni",()=>{
  expect(monday("2027-01-03")).toBe("2026-12-28");
  expect(plusDay("2026-12-31",1)).toBe("2027-01-01");
  expect(isCivilDate("2027-02-29")).toBe(false);expect(isCivilDate("2028-02-29")).toBe(true);
 });
 it("gestisce orari di Roma e rifiuta input locali inesistenti o ambigui",()=>{
  expect(romeInstant("2027-03-28T09:00")).toBe("2027-03-28T07:00:00.000Z");
  expect(localValue("2027-03-28T07:00:00Z")).toBe("2027-03-28T09:00");
  expect(()=>romeInstant("2027-03-28T02:30")).toThrow("non esiste");
  expect(()=>romeInstant("2027-10-31T02:30")).toThrow("ambigua");
 });
 it("mostra l'intervallo oltre mezzanotte senza aggiungere il giorno della fine esclusiva",()=>{
  const item={key:"a",title:"Notte",kind:"event" as const,date:"2027-03-27",start:"2027-03-27T23:00+01:00",end:"2027-03-29T00:00+02:00",version:1};
  expect(onDay(item,"2027-03-28")).toBe(true);expect(onDay(item,"2027-03-29")).toBe(false);
 });
 it("risolve i comandi locali temporali senza produrre azioni di scrittura",()=>{
  expect(resolveLocalCommand(" MOSTRA  settimana ")).toMatchObject({kind:"temporal",view:"week"});
  expect(resolveLocalCommand("mostra attività non pianificate")).toMatchObject({kind:"temporal",view:"backlog"});
  expect(resolveLocalCommand("pianifica task")).toMatchObject({kind:"temporal",view:"plan"});
  expect(resolveLocalCommand("help").message).toContain("mostra conflitti");
 });
 it("rende 46/50 slot e distingue le due 02:30 durante il cambio stagionale",()=>{
  expect(dayTimeline("2027-03-28").slots).toHaveLength(46);
  const autumn=dayTimeline("2027-10-31");
  expect(autumn.slots).toHaveLength(50);
  expect(autumn.slots.filter(s=>s.label.startsWith("02:30")).map(s=>s.instant)).toEqual(["2027-10-31T00:30:00.000Z","2027-10-31T01:30:00.000Z"]);
 });
 it("mantiene a larghezza piena un blocco separato dal gruppo in sovrapposizione",()=>{
  const base={kind:"event" as const,date:"2027-01-01",title:"Test",version:1};
  const items=[{...base,key:"a",start:"2027-01-01T10:00Z",end:"2027-01-01T11:00Z"},{...base,key:"b",start:"2027-01-01T10:30Z",end:"2027-01-01T11:30Z"},{...base,key:"c",start:"2027-01-01T18:00Z",end:"2027-01-01T19:00Z"}];
  const positions=timedLanes(items,dayTimeline(base.date));
  expect(positions.get("a")?.count).toBe(2);expect(positions.get("c")).toEqual({lane:0,count:1});
 });

 it("mantiene filtri e periodo nel contesto di sessione e tollera preferenze corrotte",()=>{
  const values=new Map<string,string>(),storage={getItem:(key:string)=>values.get(key)??null,setItem:(key:string,value:string)=>{values.set(key,value);}};
  const options={day:"2027-01-03",view:"week" as const,area:"musica",query:"Piano",offset:25,onlyConflicts:true,showBacklog:true};
  saveCalendarOptions("page:all",options,storage);expect(readCalendarOptions("page:all",storage)).toEqual(options);
  values.set([...values.keys()][0]!,"{non valido");expect(readCalendarOptions("page:all",storage)).toEqual({});
 });

});
