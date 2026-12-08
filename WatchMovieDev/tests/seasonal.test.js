const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const C=require('../seasonal-core.js');
const calendar=JSON.parse(fs.readFileSync('assets/metadata/seasonal-calendar.json','utf8'));
const at=date=>Date.parse(date+'T12:00:00+07:00');
const halloween=calendar.festivals.find(f=>f.id==='halloween');
test('Halloween begins exactly ten Bangkok calendar days before October 31',()=>{
 assert.equal(C.season(calendar,at('2026-10-20')).active,null);
 assert.equal(C.season(calendar,at('2026-10-21')).active.id,'halloween');
 assert.equal(C.season(calendar,at('2026-10-21')).intensity,.1);
 assert.equal(C.season(calendar,at('2026-10-31')).intensity,1);
 assert.equal(C.season(calendar,at('2026-11-01')).active,null);
});
test('theme grows monotonically, using Thai midnight even when UTC is still yesterday',()=>{
 const levels=Array.from({length:11},(_,i)=>C.season(calendar,at(`2026-10-${21+i}`)).intensity);
 assert.ok(levels.every((v,i)=>!i||v>levels[i-1]));
 assert.equal(C.dateKey(Date.parse('2026-10-20T16:59:59Z')),'2026-10-20');
 assert.equal(C.season(calendar,Date.parse('2026-10-20T17:00:00Z')).active.id,'halloween');
});
test('current festival wins overlapping preparation windows and resets after its last day',()=>{
 assert.equal(C.season(calendar,at('2026-12-25')).active.id,'christmas');
 assert.equal(C.season(calendar,at('2026-12-26')).active.id,'christmas');
 assert.equal(C.season(calendar,at('2026-12-27')).active.id,'new-years-eve');
 assert.equal(C.season(calendar,at('2027-01-01')).active.id,'new-year');
 assert.equal(C.season(calendar,at('2027-01-02')).active.id,'new-year');
});
test('Songkran lasts April 13–15 and second Saturday rule follows the year',()=>{
 const songkran=calendar.festivals.find(f=>f.id==='songkran');assert.equal(C.occurrence(songkran,2027).endDate,'2027-04-15');
 const children=calendar.festivals.find(f=>f.id==='children-day');assert.equal(C.occurrence(children,2026).date,'2026-01-10');assert.equal(C.occurrence(children,2027).date,'2027-01-09');
});
test('Gregorian Easter follows calendar rules; lunar festivals never guess unknown years',()=>{
 const easter=calendar.festivals.find(f=>f.id==='easter');assert.equal(C.occurrence(easter,2026).date,'2026-04-05');assert.equal(C.occurrence(easter,2027).date,'2027-03-28');
 const loy=calendar.festivals.find(f=>f.id==='loy-krathong');assert.equal(C.occurrence(loy,2026).date,'2026-11-24');assert.equal(C.occurrence(loy,2027),null);
 const lunar=calendar.festivals.find(f=>f.id==='lunar-new-year');assert.equal(C.occurrence(lunar,2027).date,'2027-02-06');assert.match(C.occurrence(lunar,2027).sourceUrl,/labour.gov.hk/);assert.equal(C.occurrence(lunar,2028),null);
});
test('festival tracking rolls into next year but reports unknown lunar dates honestly',()=>{
 const h=C.entry({id:'festival:halloween',title:'ฮาโลวีน',category:'important',festivalId:'halloween'});
 assert.equal(C.resolveEntry(h,calendar,at('2026-11-01')).date,'2027-10-31');
 const loy={...h,festivalId:'loy-krathong'};assert.equal(C.resolveEntry(loy,calendar,at('2026-11-25')).date,'');
 assert.equal(C.countdown(C.resolveEntry(loy,calendar,at('2026-11-25')),at('2026-11-25')).status,'pending');
});
test('date-only countdown does not invent hours; unknown dates do not count down',()=>{
 const value=C.countdown({date:'2026-10-31'},at('2026-10-20'));assert.equal(value.label,'อีก 11 วัน');assert.equal(value.hours,undefined);
 assert.equal(C.countdown({date:''},at('2026-10-20')).label,'รอยืนยันวัน');
 assert.equal(C.countdown({date:'2026-10-31'},at('2026-10-31')).label,'วันนี้');
 assert.equal(C.countdown({date:'2026-10-19'},at('2026-10-20')).status,'passed');
});
test('exact countdown interprets explicit time as Bangkok and never becomes negative',()=>{
 const target={date:'2026-10-31',time:'20:00'};
 const value=C.countdown(target,Date.parse('2026-10-31T12:58:59Z'));assert.equal(value.minutes,1);assert.equal(value.seconds,1);
 assert.equal(C.countdown(target,Date.parse('2026-10-31T13:00:01Z')).label,'ถึงกำหนดแล้ว');
});
test('invalid dates, times and unsupported source schemes are rejected',()=>{
 const good={title:'ทดสอบ',category:'anime'};
 for(const patch of [{date:'2026-02-30'},{date:'2026-10-31',time:'24:01'},{time:'12:00'},{sourceUrl:'javascript:alert(1)'},{sourceUrl:'https://user:password@example.com/'},{category:'bad'}]) assert.throws(()=>C.entry({...good,...patch}));
 assert.equal(C.dayNumber('2024-02-29')!==null,true);assert.equal(C.dayNumber('2025-02-29'),null);
});
test('source URLs are canonicalized without fetching pages or executing content',()=>{
 assert.equal(C.safeSource('https://yourcountdown.to/gatto/#part'),'https://yourcountdown.to/gatto');
 assert.equal(C.safeSource('http://yourcountdown.to/gatto'),null);
 const value=C.entry({title:'<img src=x onerror=alert(1)>',category:'animation',sourceUrl:'https://yourcountdown.to/gatto'});assert.equal(value.date,'');assert.match(value.title,/<img/);
});
test('saved schedules and appearance preferences never cross account keys',()=>{
 const entries=[C.entry({id:'a-entry',title:'เรื่องของ A',category:'movie'})];
 const map=new Map([['wm_seasonal_v1:a',JSON.stringify({entries,mode:'off',motion:false})]]),storage={getItem:k=>map.get(k)};
 assert.equal(C.readAccount(storage,'a').entries[0].title,'เรื่องของ A');assert.equal(C.readAccount(storage,'a').mode,'off');assert.equal(C.readAccount(storage,'a').motion,false);
 assert.deepEqual(C.readAccount(storage,'b'),{entries:[],mode:'auto',motion:true});assert.deepEqual(C.readAccount(storage,null),{entries:[],mode:'auto',motion:true});
});
test('corrupt or blocked storage cannot crash countdown startup',()=>{
 assert.deepEqual(C.readAccount({getItem(){throw Error('blocked');}},'a'),{entries:[],mode:'auto',motion:true});
 assert.deepEqual(C.readAccount({getItem:()=>'{bad'},'a'),{entries:[],mode:'auto',motion:true});
 const raw={entries:[null,{title:'bad',category:'unknown'},C.entry({id:'one',title:'ok',category:'anime'}),C.entry({id:'one',title:'duplicate',category:'anime'})]};
 assert.equal(C.readAccount({getItem:()=>JSON.stringify(raw)},'a').entries.length,1);
});
test('recommendations use existing tagged catalog content and avoid franchise duplicates',()=>{
 const {WATCH_DATA}=require('../data.js');const items=C.recommendations(WATCH_DATA,halloween);
 assert.equal(items[0].id,'wednesday');assert.ok(items.some(i=>i.id==='jigokuraku'));assert.equal(items.filter(i=>i.id.startsWith('harry-potter')).length,1);
 assert.ok(items.every(item=>WATCH_DATA.includes(item)));
 assert.deepEqual(C.recommendations([{id:'trailer',tags:['Mystery'],seasons:[]}],halloween),[]);
 assert.deepEqual(C.recommendations(WATCH_DATA,{tags:['no-such-genre']}),[]);
});
test('calendar export keeps day-only dates and explicit Thai times distinct',()=>{
 const day=C.calendarFile({id:'halloween',title:'ฮาโลวีน',date:'2026-10-31'},at('2026-10-20'));
 assert.match(day,/DTSTART;VALUE=DATE:20261031/);assert.match(day,/DTEND;VALUE=DATE:20261101/);
 const exact=C.calendarFile({id:'release',title:'ฉาย',date:'2026-10-31',time:'20:00'},at('2026-10-20'));
 assert.match(exact,/DTSTART:20261031T130000Z/);assert.throws(()=>C.calendarFile({date:''}));
});
test('calendar export escapes content and folds UTF-8 lines within 75 bytes',()=>{
 const output=C.calendarFile({id:'one',title:'ภาษาไทย'.repeat(25)+',semicolon;\\\nEND:VEVENT',date:'2026-10-31'});
 assert.ok(output.split('\r\n').every(line=>Buffer.byteLength(line,'utf8')<=75));
 assert.equal(output.split('\r\n').filter(line=>line==='END:VEVENT').length,1);
 assert.match(output.replace(/\r\n /g,''),/\\,semicolon\\;/);
});
test('every shipped festival has a unique ID, source and supported rule',()=>{
 assert.equal(new Set(calendar.festivals.map(f=>f.id)).size,15);
 for(const festival of calendar.festivals){assert.ok(C.safeSource(festival.sourceUrl));assert.ok(['fixed','dated','weekday','easter'].includes(festival.rule.kind));assert.ok(festival.palette.every(color=>/^#[a-f0-9]{6}$/i.test(color)));}
});
