'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{fixture}=require('./chappa_workspace_fixture.cjs');
test('Job consoles keep output and cancellation scoped to the selected target and batch',()=>fixture(async(page,{jobs,caseId})=>{
 const batchId='synthetic-batch';jobs.push(...['alpha','beta'].map((name,i)=>({id:'job-'+name,caseId,batchId,toolId:'subfinder',target:{kind:'domain',value:name+'.example'},status:i?'queued':'running',createdAt:new Date().toISOString(),errors:[],terminalOutput:{stdout:name+' output <img src=x onerror=alert(1)>',stderr:'',exitCode:null}})));
 await page.route('**/api/assimilis/chappa/nose/cancel',async route=>{const body=route.request().postDataJSON();jobs.find(j=>j.id===body.id).status='cancelled';await route.fulfill({json:{ok:true,result:{id:body.id}}});});
 await page.selectOption('[data-workspace-view]','jobs');await page.getByRole('button',{name:'Refresh jobs'}).click();await page.waitForFunction(()=>document.querySelector('[data-job-select] option[value="job-alpha"]'));
 await page.selectOption('[data-job-select]','job-alpha');assert.match(await page.locator('[data-job-console]').innerText(),/^alpha output/);assert.equal(await page.locator('[data-job-console] img').count(),0);
 await page.selectOption('[data-job-select]','job-beta');assert.match(await page.locator('[data-job-console]').innerText(),/^beta output/);assert.doesNotMatch(await page.locator('[data-job-console]').innerText(),/alpha output/);
 await page.getByRole('button',{name:'Cancel this batch'}).click();await page.waitForFunction(()=>document.querySelector('[data-job-state]')?.dataset.status==='cancelled');
 assert.deepEqual(jobs.filter(j=>j.batchId===batchId).map(j=>j.status),['cancelled','cancelled']);assert.equal(jobs.find(j=>j.id==='fixture-run').status,'completed');
 await page.screenshot({path:process.env.TMPDIR+'/chappa-job-consoles.png'});
}));
