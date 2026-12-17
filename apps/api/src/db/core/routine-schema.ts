import {sql} from "drizzle-orm";
import {check,date,index,integer,text,time,uuid} from "drizzle-orm/pg-core";
import {thePlan} from "../namespace.js";
export const timePreferences=thePlan.table("time_preferences",{
 id:uuid().defaultRandom().primaryKey(),weekday:integer(),date:date(),kind:text().notNull(),title:text().notNull().default(""),
 start:time().notNull(),end:time().notNull(),version:integer().notNull().default(1),
},t=>[
 check("time_preference_day",sql`(${t.date} is not null and ${t.weekday} is null) or (${t.date} is null and ${t.weekday} is not null and ${t.weekday} between 1 and 7)`),
 check("time_preference_kind",sql`${t.kind} in ('AVAILABLE','UNAVAILABLE','REST','FIXED')`),
 check("time_preference_order",sql`${t.end} > ${t.start}`),
 index("time_preference_date_idx").on(t.date,t.weekday),
]);
