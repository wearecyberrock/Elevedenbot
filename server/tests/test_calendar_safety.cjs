const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const src=fs.readFileSync(path.join(__dirname,'../deployment/hes.js'),'utf8');
function helper(name){const start=src.indexOf(' function '+name+'(');assert.ok(start>=0,'missing helper '+name);const end=src.indexOf('\n function ',start+1);return src.slice(start,end);}
test('calendar wall-clock conversion round-trips DST and refuses missing times',()=>{const c={Intl,Date};vm.createContext(c);vm.runInContext(helper('zoneParts')+'\n'+helper('zoneEpoch')+'\nthis.convert=zoneEpoch;this.parts=zoneParts;',c);for(const [date,minutes]of [['2026-03-08',180],['2026-11-01',60]]){const epoch=c.convert(date,minutes,'America/New_York');assert.equal(c.parts(epoch,'America/New_York').date,date);assert.equal(c.parts(epoch,'America/New_York').minutes,minutes);}assert.throws(()=>c.convert('2026-03-08',120,'America/New_York'),/does not exist|daylight/i);});
test('calendar CSV neutralizes formula-leading text rather than relying on quoting',()=>{const c={};vm.createContext(c);vm.runInContext(helper('csvCell')+'\nthis.cell=csvCell;',c);for(const text of ['=1+1',' +SUM(1,2)','\t@SUM(1)','\r-1+2'])assert.ok(c.cell(text).startsWith('"\''));assert.equal(c.cell('hello "there"'),'"hello ""there"""');});
test('calendar chip heights use the grid wall clock across daylight-saving changes and midnight',()=>{const c={Intl,Date,Number,Math};vm.createContext(c);vm.runInContext('const num=Number;\n'+helper('zoneParts')+'\n'+helper('zoneEpoch')+'\n'+helper('calSpan')+'\nthis.at=zoneEpoch;this.span=calSpan;',c);const tz='America/New_York';
 const chip=(day,startMin,endDay,endMin)=>c.span({start:c.at(day,startMin,tz),end:c.at(endDay,endMin,tz),_min:startMin},day,tz);
 assert.equal(chip('2027-03-14',60,'2027-03-14',240),180,'spring forward: 01:00-04:00 is drawn to the 04:00 line (2 hours elapsed)');
 assert.equal(chip('2026-11-01',30,'2026-11-01',150),120,'fall back: 00:30-02:30 is drawn to the 02:30 line');
 const first130=c.at('2026-11-01',90,tz);assert.equal(c.span({start:first130,end:first130+45*60,_min:90},'2026-11-01',tz),45,'a repeated hour falls back to elapsed time');
 assert.equal(chip('2026-11-05',23*60,'2026-11-06',60),60,'past midnight the chip stops at the end of its day');
 assert.equal(c.span({start:c.at('2026-11-05',600,tz),_min:600},'2026-11-05',tz),30,'no end time: a half-hour chip');
});
