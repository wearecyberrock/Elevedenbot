const test=require('node:test'),assert=require('node:assert/strict');
test('initiative is opt-in, creates one zero-tool local plan job, verifies state and can pause it',async()=>{
 const create=require('../static/assimilis-initiative.js');const jobs=[];const calls=[];
 const api=async(path,opts={})=>{const body=opts.body?JSON.parse(opts.body):{};calls.push({path,body});
  if(path==='/api/crons')return {jobs};
  if(path.endsWith('/create')){const j={...body,id:'fixture-job',enabled:true};jobs.push(j);return {ok:true,job:j};}
  const j=jobs.find(j=>j.id===body.job_id);if(path.endsWith('/pause'))j.enabled=false;
  if(path.endsWith('/resume'))j.enabled=true;
  if(path.endsWith('/update'))Object.assign(j,body);
  return {ok:true,job:j};
 };
 const c=create(api);assert.equal((await c.status()).enabled,false);assert.equal(calls.length,1);
 await c.enable([{role:'user',content:'Build Assimilis WebUI first'}]);
 assert.ok(!jobs[0].prompt.includes('Shakir'),'a client planning prompt must not assume creator identity');
 assert.equal(jobs.length,1);assert.deepEqual(jobs[0].enabled_toolsets,[]);assert.equal(jobs[0].deliver,'local');assert.ok(jobs[0].prompt.includes('Build Assimilis WebUI first'));assert.equal(jobs[0].enabled,true);
 await c.enable([]);assert.equal(jobs.length,1);
 await c.disable();assert.equal(jobs[0].enabled,false);assert.equal((await c.status()).enabled,false);
});
