const fmt=n=>Number(n.toFixed(4)).toLocaleString('en-US',{maximumFractionDigits:4});
function lesson(topic,value,unit,steps) {
  const format=n=>fmt(n)+(unit==='°'?'°':unit?' '+unit:'');
  return {topic,concept:topic,answer:format(value),alternatives:[value+1,value*2,value+5,value+10].map(format),steps};
}
function clock({hour,minute}) {
  if(!Number.isInteger(hour)||hour<1||hour>12||!Number.isInteger(minute)||minute<0||minute>59)return null;
  const h=hour%12*30+minute*.5,m=minute*6,d=Math.abs(h-m),angle=Math.min(d,360-d);
  const steps=[['Place the hands',`At ${hour}:${String(minute).padStart(2,'0')}, measure clockwise from twelve.`],
    ['Locate the minute hand',`At 6° per minute the minute hand is at ${m}°.`]];
  if(minute)steps.push(['Advance the hour hand',`It advances half a degree every minute: ${hour%12*30}° + ${minute*.5}° = ${h}°.`],['Compare the hands',`Their absolute separation is |${h} − ${m}| = ${d}°.`]);
  steps.push(['Trace the smaller angle',`The two arcs are ${d}° and ${360-d}°. The smaller is ${angle}°.`]);
  return lesson('Clock angles',angle,'°',steps);
}
const weekdays=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
function calendar({date,days=0}) {
  if(typeof date!=='string'||!/^\d{4}-\d\d-\d\d$/.test(date)||!Number.isInteger(days)||Math.abs(days)>3660)return null;
  const start=new Date(date+'T00:00:00Z');
  if(!Number.isFinite(+start)||start.toISOString().slice(0,10)!==date||start.getUTCFullYear()<1000||start.getUTCFullYear()>9000)return null;
  const [year,month,day]=date.split('-').map(Number);
  const completed=year-1, leapYears=Math.floor(completed/4)-Math.floor(completed/100)+Math.floor(completed/400);
  const leap=year%4===0&&(year%100!==0||year%400===0);
  const lengths=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31].slice(0,month-1);
  const monthDays=lengths.reduce((s,n)=>s+n,0);
  const total=completed%7+leapYears%7+monthDays%7+day;
  const remainder=((total+days)%7+7)%7;
  const name=weekdays[remainder], end=new Date(+start+days*86400000).toISOString().slice(0,10);
  const steps=[
    ['Discard complete weeks','Use odd days: every block of seven leaves the weekday unchanged. In the Gregorian calendar, use Sunday = 0 through Saturday = 6; 1 January, year 1 was Monday.',0,'Divide by 7 and keep the remainder'],
    ['Count the completed years',`Before ${year} there are ${completed} completed years. Each contributes one odd day because 365 = 52 × 7 + 1.`,1,`${completed} mod 7 = ${completed%7}`],
    ['Add the leap days',`Each leap year contributes one extra day. Count multiples of 4, subtract centuries, then restore multiples of 400.`,2,`${Math.floor(completed/4)} − ${Math.floor(completed/100)} + ${Math.floor(completed/400)} = ${leapYears}; remainder ${leapYears%7}`],
    ['Add the months and date',`Count only completed months of ${year}, then add the day of the month. February has ${leap?29:28} days this year.`,3,`${lengths.join(' + ')||'0'} = ${monthDays}; use ${monthDays%7} + ${day}`],
  ];
  if(days)steps.push(['Find the starting weekday',`Combine the year, leap, month and date counts. Remainder ${total%7} means ${weekdays[total%7]}.`,4,`${completed%7} + ${leapYears%7} + ${monthDays%7} + ${day} = ${total}`],
    ['Apply the elapsed days',`Move ${Math.abs(days)%7} weekday positions ${days<0?'backward':'forward'}. Complete weeks can be ignored.`,5,`(${total%7} ${days<0?'−':'+'} ${Math.abs(days)%7} + 7) mod 7 = ${remainder}`]);
  steps.push(['Read the remainder and verify',`${days?'The shifted date':'The date'} ${end} has remainder ${remainder}, which means ${name}. Use the highlighted calendar square to check.`,6,days?`${remainder} → ${name}`:`(${completed%7} + ${leapYears%7} + ${monthDays%7} + ${day}) mod 7 = ${remainder}`]);
  return {topic:'Calendar',concept:'Gregorian odd-days method',answer:name,alternatives:weekdays.filter(n=>n!==name),steps};
}
const direct=/^what (?:weekday|day of the week) (?:is|was|will be) (\d{4}-\d\d-\d\d)\?$/i;
function read(q) {
  let m=q.match(/^what is the smaller angle at (\d{1,2}):(\d\d)\?$/i);
  if(m)return {kind:'clock',hour:+m[1],minute:+m[2]};
  m=q.match(direct);
  if(m)return {kind:'calendar',date:m[1],days:0};
  m=q.match(/^what weekday is (\d+) days? (after|before) (\d{4}-\d\d-\d\d)\?$/i);
  return m?{kind:'calendar',date:m[3],days:+m[1]*(m[2].toLowerCase()==='before'?-1:1)}:null;
}
module.exports={read,builders:{clock,calendar}};