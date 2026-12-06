const civilFormatter=new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Rome",year:"numeric",month:"2-digit",day:"2-digit"});
export const romeDate=(value=new Date())=>civilFormatter.format(value);
export function plusDay(date:string,n:number) {const d=new Date(date+"T12:00Z");d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);}
export function monday(date:string) {const d=new Date(date+"T12:00Z").getUTCDay();return plusDay(date,-((d+6)%7));}
export const printDay = (date:string) => new Intl.DateTimeFormat("it-IT",{dateStyle:"medium",timeZone:"UTC"}).format(new Date(date+"T12:00Z"));
const clockFormatter=new Intl.DateTimeFormat("it-IT",{hour:"2-digit",minute:"2-digit",timeZone:"Europe/Rome"});
export const clock=(instant:string)=>clockFormatter.format(new Date(instant));
export function localValue(instant:string|null|undefined) {
  if (!instant) return "";
  return romeDate(new Date(instant))+"T"+clock(instant);
}
// Enumerate both possible offsets. Reject skipped or ambiguous civil times until the user supplies an offset.
export function romeInstant(civil:string) {
  if (!civil) return null;
  const candidates=["+01:00","+02:00"].map(offset=>new Date(civil+offset).toISOString()).filter(t=>localValue(t)===civil);
  if(candidates.length!==1) throw Error(candidates.length ? "Ora ambigua per il cambio stagionale. Scegli un orario diverso." : "Questo orario non esiste nel fuso Europe/Rome.");
  return candidates[0];
}

export function isCivilDate(value:string|null):value is string {return !!value&&!value.startsWith("0000")&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value+"T12:00Z").toISOString().slice(0,10)===value;}
