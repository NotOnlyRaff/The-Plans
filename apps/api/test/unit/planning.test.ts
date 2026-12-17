import {describe,it,expect} from "vitest";
import {allocate,dailyLoad,expandPreferences,freeSlots,occupiedSlots,type TimePreference} from "../../src/mission/planning.js";
import {expandRecurrence,occurrenceView,parseRecurrenceRule} from "../../src/mission/recurrence.js";
describe("Routine e unione temporale",()=>{
 it("sottrae vincoli e non conta due volte le sovrapposizioni",()=>{
  const result=freeSlots([{start:"2027-01-01T10:00Z",end:"2027-01-01T12:00Z"},{start:"2027-01-01T11:00Z",end:"2027-01-01T13:00Z"}],[{start:"2027-01-01T11:30Z",end:"2027-01-01T12:30Z"}]);
  expect(result.reduce((n,r)=>n+(r.end-r.start)/60000,0)).toBe(120);
 });
 it("suddivide solo su richiesta, rispetta il limite e non consuma slot quando la proposta non riesce",()=>{
  const slots=[{start:Date.parse("2035-01-01T18:00Z"),end:Date.parse("2035-01-01T19:00Z")},{start:Date.parse("2035-01-02T18:00Z"),end:Date.parse("2035-01-02T19:00Z")}];
  const before=JSON.stringify(slots);
  expect(allocate(slots,90*60000,15,0,Infinity,new Map(),60,false)).toBeNull();
  expect(allocate(slots,90*60000,15,0,Infinity,new Map(),30,true)).toBeNull();
  const split=allocate(slots,90*60000,15,0,Infinity,new Map(),60,true)!;
  expect(split.chunks).toHaveLength(2);expect(split.chunks.map(r=>(r.end-r.start)/60000)).toEqual([60,30]);
  expect(JSON.stringify(slots)).toBe(before);
 });
 it("misura correttamente le giornate DST di 23 e 25 ore",()=>{
  expect(dailyLoad([{start:"2027-03-27T23:00Z",end:"2027-03-28T22:00Z"}],"2027-03-28","2027-03-29").get("2027-03-28")).toBe(23*60);
  expect(dailyLoad([{start:"2027-10-30T22:00Z",end:"2027-10-31T23:00Z"}],"2027-10-31","2027-11-01").get("2027-10-31")).toBe(25*60);
 });
 it("conserva l'ora locale durante DST e dà precedenza all'eccezione del giorno",()=>{
  const rule:TimePreference={id:"test",date:null,weekday:7,kind:"AVAILABLE",title:"",start:"09:00",end:"11:00",version:1};
  const rows=expandPreferences([rule],"2027-03-21","2027-03-29");
  expect(rows.map(r=>r.start)).toEqual(["2027-03-21T08:00:00.000Z","2027-03-28T07:00:00.000Z"]);
  const changed=expandPreferences([rule,{...rule,date:"2027-03-28",weekday:null,start:"10:00"}],"2027-03-28","2027-03-29");
  expect(changed).toHaveLength(1);expect(changed[0]!.start).toBe("2027-03-28T08:00:00.000Z");
 });
 it("non trasforma un'occorrenza senza orario in un'occupazione di 24 ore",()=>{
  const rule=parseRecurrenceRule({kind:"once",anchorDate:"2035-01-01"});
  const occurrence={...occurrenceView(expandRecurrence(rule,"2035-01-01","2035-01-01")[0]!),taskId:"t",taskTitle:"Senza orario",areaId:null,estimatedMinutes:60};
  expect(occupiedSlots({calendar:{blocks:[],events:[],conflicts:[],busyIntervals:[],frequencies:[],deadlines:[],occupiedMinutes:0,occurrences:[occurrence]},routine:[],tasks:[],dependencies:[],recurring:[],moving:null,allocations:[],snapshot:""})).toEqual([]);
 });

});
