'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{fixture}=require('./chappa_workspace_fixture.cjs');
test('Sidebar and popup use real runtime states, not static installed catalogue flags',()=>fixture(async(page,{calls})=>{
 const ready=page.locator('[data-catalog-tool="information_gathering.Subfinder"]');
 assert.match(await ready.innerText(),/Ready/);
 const nmap=page.locator('[data-catalog-tool="information_gathering.NMAP"]');assert.doesNotMatch(await nmap.innerText(),/Ready/);
 await page.locator('[data-tool-expand="information_gathering.Subfinder"]').click();
 const popup=page.locator('[data-tool-details]');assert.match(await popup.innerText(),/Installed.*Yes/s);assert.match(await popup.innerText(),/separate.*process.*target/is);assert.match(await popup.innerText(),/passive|public-source/i);
 await page.keyboard.press('Escape');await ready.click();
 assert.equal(await page.locator('[data-fuse-run]').isDisabled(),false,'reviewed catalogue tool routes to its actual adapter');
 assert.equal(calls.filter(c=>c.path.endsWith('/investigate')).length,0,'selection prepares a run rather than executing without a target');
 await page.locator('[data-fuse-target]').fill('alpha.example,beta.example');await page.getByRole('button',{name:'Batch',exact:true}).click();await page.locator('[data-fuse-run-all]').click();
 await page.waitForFunction(()=>document.querySelector('[data-workspace-view]').value==='jobs');
 const sent=calls.find(c=>c.path.endsWith('/investigateMany'));assert.equal(sent.body.toolId,'subfinder');assert.deepEqual(sent.body.targets,['alpha.example','beta.example']);
 assert.ok(await page.locator('[data-job-console]').isVisible());assert.match(await page.locator('[data-job-console]').innerText(),/fixture|Synthetic/);
}));
