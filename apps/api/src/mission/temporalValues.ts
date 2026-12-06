import type { TemporalInput } from "@the-plan/contracts";
import { MissionError } from "./db.js";
import { areaIds, boolValue, choice, dateValue, instantValue, intValue, objectValue, stringValue, uuidValue } from "./validation.js";

export function temporalInput(raw: unknown, event: boolean): TemporalInput {
  const b = objectValue(raw);
  const allowed = ["taskId", "projectId", "title", "notes", "areaId", "date", "endDate", "allDay",
    "startsAt", "endsAt", "flexibility", "status", "version", "occurrenceKey", "occurrenceVersion", ...(event ? ["occupancy"] : [])];
  if (Object.keys(b).some((key) => !allowed.includes(key))) throw new MissionError(400, "Campo temporale non riconosciuto.");
  const startsAt = b.startsAt == null ? null : instantValue(b.startsAt);
  const endsAt = b.endsAt == null ? null : instantValue(b.endsAt);
  const date = b.date == null ? null : dateValue(b.date);
  const endDate = b.endDate == null ? null : dateValue(b.endDate);
  if (date ? startsAt || endsAt || (endDate && endDate < date) : !startsAt || (event && !endsAt) || (endsAt && endsAt <= startsAt)) {
    throw new MissionError(400, "Indica un giorno oppure un intervallo con fine successiva all’inizio.");
  }
  if (startsAt && endsAt && Date.parse(endsAt) - Date.parse(startsAt) > 31 * 86400000) throw new MissionError(400, "Intervallo massimo 31 giorni.");
  if(b.occurrenceKey!=null && (event || typeof b.occurrenceKey!=="string" || !/^\d{4}-\d{2}-\d{2}(?:~(?:[1-9]|1\d|2[01]))?$/.test(b.occurrenceKey)))throw new MissionError(400,"Occorrenza non valida per questa pianificazione.");
  if(b.occurrenceKey!=null)dateValue(String(b.occurrenceKey).slice(0,10));
  const allDay = b.allDay === undefined ? false : boolValue(b.allDay, "giornata intera");
  if (allDay && (!event || !date)) throw new MissionError(400, "La giornata intera richiede un evento con data.");
  if (!event && endDate && endDate !== date) throw new MissionError(400, "Una pianificazione senza ora riguarda un solo giorno.");
  if (!date && endDate) throw new MissionError(400, "La data finale richiede una data iniziale.");
  return {
    taskId: b.taskId == null && event ? null : uuidValue(b.taskId),
    projectId: b.projectId == null ? null : uuidValue(b.projectId),
    title: event ? stringValue(b.title, "titolo", 200, true) : "",
    notes: b.notes == null ? "" : stringValue(b.notes, "note", 8000),
    areaId: b.areaId == null ? null : choice(b.areaId, areaIds, "area"),
    date, endDate, startsAt, endsAt, allDay,
    ...(event ? { occupancy: b.occupancy === undefined ? "BUSY" as const : choice(b.occupancy, ["BUSY", "INFO", "REST"] as const, "effetto sulla disponibilità") } : {}),
    occurrenceVersion:b.occurrenceVersion===undefined?undefined:intValue(b.occurrenceVersion,"versione occorrenza",0,2147483647),
    occurrenceKey: b.occurrenceKey == null ? null : stringValue(b.occurrenceKey, "occorrenza", 80, true),
    flexibility: b.flexibility == null ? event ? "FIXED" : "FLEXIBLE" : choice(b.flexibility, ["FIXED", "FLEXIBLE"] as const, "flessibilità"),
    status: b.status == null ? "PLANNED" : choice(b.status, ["PLANNED", "COMPLETED", "CANCELLED"] as const, "stato"),
    version: b.version === undefined ? undefined : intValue(b.version, "versione", 1, 2147483647),
  };
}
