export const dateToday=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'America/Sao_Paulo'});
export function periodStart(date,frequency){
  if(frequency!=='weekly')return date;
  const d=new Date(date+'T00:00:00Z');
  d.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7));
  return d.toISOString().slice(0,10);
}
export function distinctCheckins(h){
  const dates=[...new Set(h.checkins)].sort();
  const seen=new Set();
  return dates.filter(d=>{const p=periodStart(d,h.frequency);if(seen.has(p))return false;seen.add(p);return true;});
}
export function habitStreak(h,today=dateToday()){
  const dates=distinctCheckins(h).map(x=>periodStart(x,h.frequency)).reverse();
  if(!dates.length)return 0;
  const step=h.frequency==='weekly'?7:1, current=periodStart(today,h.frequency);
  if((Date.parse(current)-Date.parse(dates[0]))/86400000>step)return 0;
  let n=1;for(let i=1;i<dates.length;i++){if((Date.parse(dates[i-1])-Date.parse(dates[i]))/86400000!==step)break;n++;}
  return n;
}
